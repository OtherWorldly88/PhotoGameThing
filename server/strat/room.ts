// One Stratehoe room: who is in it, which side they are on, the clock, the chat and the picture. The rules are in shared/strat.
import { randomBytes, randomInt } from 'node:crypto';
import { AVATARS, type Avatar } from '../../shared/types.ts';
import { withEmojis } from '../../shared/code.ts';
import { held } from '../../shared/strat/board.ts';
import { MAX_ATTACKERS, MAX_DEFENDERS, rulesFor, TUNE_LIMITS, type Rules, type Tune } from '../../shared/strat/config.ts';
import { act, beginBattle, endTurn, finish, newGame, releaseHolds, settlePrep, settleTurn, standDown } from '../../shared/strat/engine.ts';
import { boxFits, cleanLook, evenLayout, PLAIN, type Piece } from '../../shared/strat/layout.ts';
import { pointsFor } from '../../shared/strat/points.ts';
import { suggestArmy, suggestDefence } from '../../shared/strat/prep.ts';
import { MAX_WATCHERS, PHOTOS_EACH, PHOTOS_MAX, PICTURES, TURN_TIMERS, type StratChat, type StratMsg, type StratPack, type StratSettings, type StratView } from '../../shared/strat/room.ts';
import { tilesToWin } from '../../shared/strat/territory.ts';
import type { Actor, GameState, Here, Seat, Side } from '../../shared/strat/types.ts';
import { boardFor, logFor, turnView } from '../../shared/strat/view.ts';
import { dropUpload, hasMotion, type PhotoSource } from '../photos.ts';
import { botMove } from './bots.ts';
import { filmPhoto, filmRow, filmWhole, makeFilm, nameClip, queued, type Film } from './film.ts';
import { keyFor, newSecret, seal, sealedTiles } from './sealed.ts';
import { blurredPicture, coveredPicture, miniPhoto, photoThumb, prizePhoto, squarePicture } from './picture.ts';

/** How much of the winners' moving photos one room makes ready ahead of time. The rest are made when they are opened: the free host has little memory. */
const CLIPS_AHEAD = 40 * 1024 * 1024;
/** A dropped connection keeps its place in the turn this long before the team carries on without it. */
const GRACE_MS = 20_000;
/** Someone away this long is taken out. They can join again with the room link. */
const AWAY_MS = Number(process.env.AWAY_KICK_MS) || 5 * 60_000;
/** Setting up gets at least this long, whatever the turn timer. */
const PREP_SECONDS = 420;
export const BOT_MS = Number(process.env.STRAT_BOT_MS) || 900;
const BOT = 'bot';
export const key = (prefix: string) => prefix + randomBytes(12).toString('hex');

export interface Member {
  id: string;
  token: string;
  imgKey: string;
  name: string;
  avatar: Avatar;
  device: string | null;
  connected: boolean;
  awaySince: number;
  /** away past the grace time, with their points handed back */
  stoodDown: boolean;
  side: Seat;
  /** the side a watcher has asked the host to play on, and whether the last request was turned down */
  asking: Side | null;
  turnedDown: boolean;
  uploading: boolean;
  /** the photo they have open after winning, and every one they have opened */
  viewing: string | null;
  viewed: string[];
}
interface Photo extends Piece {
  src: PhotoSource & { kind: 'upload' };
  ownerId: string;
}

interface Pack {
  secret: Buffer;
  made: Buffer | null;
  told: boolean;
}
interface Rolling {
  key: string;
  made: Film | null;
  /** whether the players have been told it is ready */
  told: boolean;
}

export class StratRoom {
  readonly code: string;
  /** the side the computer plays, in a practice room */
  readonly solo: Side | null;
  members: Member[] = [];
  hostId = '';
  settings: StratSettings = { turnSeconds: 180, teams: false, picture: 0, tune: {} };
  game: GameState | null = null;
  rules: Rules = rulesFor(1);
  /** from bottom to top */
  photos: Photo[] = [];
  /** true once a defender has placed something by hand, so new photos no longer rearrange the rest */
  private arranged = false;
  /** the board size the photos are laid out for */
  private laidFor = rulesFor(1).board;
  /** which side each device has played in this battle: someone who has seen the defences can't come back as an attacker */
  private played = new Map<string, Side>();
  endsAt: number | null = null;
  emptySince: number | null = null;
  banned = new Set<string>();
  kicked = new Set<string>();
  private chat: StratChat[] = [];
  private chatId = 0;
  /** goes up with each new picture or battle, so an old copy is never shown for a new one */
  private pictureNo = 0;
  private square: { key: string; image: Promise<Buffer> } | null = null;
  private copies = new Map<string, { key: string; image: Promise<Buffer> }>();
  /** the moving board, made once the photos are fixed. Until it is ready everyone sees the still one. */
  private film: Rolling | null = null;
  private filmCopies = new Map<string, { key: string; image: Promise<Buffer | null> }>();
  /** by player: the board they are sent ahead of time, locked */
  private packs = new Map<string, Pack>();
  private secret = newSecret();
  /** the picture the winners' copies have been made ready for */
  private aheadFor = -1;
  private clipRoom = 0;
  private clockFor = '';
  private botAt = 0;

  constructor(code: string, solo: Side | null) {
    this.code = code;
    this.solo = solo;
  }

  member(id: string) {
    return this.members.find((m) => m.id === id);
  }
  private on(side: Side) {
    return this.members.filter((m) => m.side === side);
  }
  /** Players who count towards the turn. A short drop-out still counts, so a blink of the connection changes nothing. */
  private here(graceMs = GRACE_MS): Here {
    const ids = (side: Side) => (this.solo === side ? [BOT] : this.on(side).filter((m) => m.connected || Date.now() - m.awaySince < graceMs).map((m) => m.id));
    return { attacker: ids('attacker'), defender: ids('defender') };
  }
  private inBattle() {
    return !!this.game && this.game.phase !== 'over';
  }
  /** The sides a watcher could play on now. Whoever has already played in this battle can only go back to their own side. */
  private openSides(m: Member): Side[] {
    if (m.side !== 'watcher' || this.solo || this.game?.phase === 'over') return [];
    const before = this.inBattle() && m.device ? this.played.get(m.device) : undefined;
    const most = { attacker: MAX_ATTACKERS, defender: this.settings.teams ? MAX_DEFENDERS : 1 };
    return (['attacker', 'defender'] as const).filter((s) => this.on(s).length < most[s] && (!before || s === before));
  }
  private letIn(m: Member, side: Side): string | null {
    if (!this.openSides(m).includes(side)) return this.game?.phase === 'over' ? 'Wait until the next battle is being set up.' : 'There is no space for them on that side.';
    Object.assign(m, { side, asking: null, turnedDown: false });
    // a watcher's copies are not a player's
    this.copies.delete(m.id);
    if (this.inBattle() && m.device) this.played.set(m.device, side);
    this.say(`${m.name} joined the ${side === 'attacker' ? 'attackers' : 'defenders'}.`);
    return null;
  }
  say(text: string, by: Member | null = null, team = false, photo?: string) {
    this.chat.push({ id: ++this.chatId, name: by?.name ?? '', avatar: by?.avatar ?? null, text, by: by?.id ?? null, ...(team && by && by.side !== 'watcher' ? { team: by.side } : {}), ...(photo ? { photo } : {}) });
    if (this.chat.length > 150) this.chat.shift();
  }

  add(name: string, avatar: unknown, device: string | null): Member | string {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 18);
    if (!clean) return 'Type your name first.';
    if (device && this.banned.has(device)) return 'You were removed from this room.';
    const same = this.members.find((m) => m.name.toLowerCase() === clean.toLowerCase());
    // only the device that had the seat gets it back: the defender's seat shows everything that is hidden
    if (same && !same.connected && same.device && same.device === device) {
      this.say(`${same.name} is back.`);
      return same;
    }
    if (same) return 'Someone here already has that name.';
    // whoever opens the room defends it. Everyone after them watches until the host lets them play.
    const side: Seat = this.solo === 'defender' ? 'attacker' : this.members.length ? 'watcher' : 'defender';
    if (side === 'watcher' && this.members.filter((x) => x.side === 'watcher').length >= MAX_WATCHERS) return 'There is no space left in this room.';
    const m: Member = {
      id: key('m'),
      token: key('t'),
      imgKey: key('k'),
      name: clean,
      avatar: AVATARS.includes(avatar as Avatar) ? (avatar as Avatar) : AVATARS[0],
      device,
      connected: true,
      awaySince: 0,
      stoodDown: false,
      side,
      asking: null,
      turnedDown: false,
      uploading: false,
      viewing: null,
      viewed: [],
    };
    this.members.push(m);
    if (!this.hostId) {
      this.hostId = m.id;
    } else this.say(`${m.name} is watching.`);
    return m;
  }
  remove(m: Member) {
    this.members = this.members.filter((x) => x !== m);
    this.copies.delete(m.id);
    this.packs.delete(m.id);
    for (const k of [...this.filmCopies.keys()]) if (k.startsWith(m.id)) this.filmCopies.delete(k);
    const g = this.game;
    if (g && g.phase !== 'over') {
      g.ready = g.ready.filter((id) => id !== m.id);
      standDown(g, m.id);
      delete g.ap.by[m.id];
      if (!this.solo && !this.on('defender').length) finish(g, null, `${m.name} left, so the battle has no defender.`);
      else if (!this.solo && !this.on('attacker').length) finish(g, null, 'Every attacker has left.');
      else this.settle();
    }
    this.dropPhotosOf(m.id); // their photos leave with them
    if (this.hostId === m.id) {
      const next = this.members.find((x) => x.connected && x.side !== 'watcher') ?? this.members.find((x) => x.connected) ?? this.members[0];
      this.hostId = next?.id ?? '';
      if (next) this.say(`${next.name} is the host now.`);
    }
    if (!g) this.needDefender();
    this.syncClock();
  }
  /** Someone has to defend. After a battle this waits until the next is set up, so nobody changes sides on the ending. */
  private needDefender() {
    if (this.solo || this.on('defender').length) return;
    const m = this.member(this.hostId);
    if (m) Object.assign(m, { side: 'defender', asking: null, turnedDown: false });
  }
  private dropPhotosOf(ownerId: string, id?: string) {
    const gone = this.photos.filter((p) => p.ownerId === ownerId && (!id || p.id === id));
    if (!gone.length) return false;
    for (const p of gone) dropUpload(p.src.id);
    this.photos = this.photos.filter((p) => !gone.includes(p));
    for (const m of this.members) if (gone.some((p) => p.id === m.viewing)) m.viewing = null;
    if (!this.photos.length) this.arranged = false;
    // once the battle has begun the others stay where they were put
    if (!this.arranged && (!this.game || this.game.phase === 'prep')) this.layOut();
    this.newPicture();
    return true;
  }
  /** Why this player can't add a photo now, or null if they can. */
  whyNoPhoto(me: Member): string | null {
    if (me.side !== 'defender' || !this.member(me.id)) return 'Only a defender can add photos.';
    if (this.game && this.game.phase !== 'prep') return 'Photos are fixed once the battle starts.';
    if (this.photos.filter((p) => p.ownerId === me.id).length >= PHOTOS_EACH) return `You can add ${PHOTOS_EACH} photos at most.`;
    if (this.photos.length >= PHOTOS_MAX) return `A board can hold ${PHOTOS_MAX} photos at most.`;
    return null;
  }
  addPhoto(uploadId: string, ownerId: string) {
    const n = this.laidFor;
    const quarter = { w: Math.ceil(n / 2), h: Math.ceil(n / 2), x: Math.floor(n / 4), y: Math.floor(n / 4) };
    this.photos.push({ id: key('p'), src: { kind: 'upload', id: uploadId }, ownerId, ...PLAIN, ...quarter });
    if (!this.arranged) this.layOut();
    this.newPicture();
  }
  private layOut() {
    const boxes = evenLayout(this.photos.length, this.laidFor);
    this.photos.forEach((p, i) => Object.assign(p, boxes[i]));
  }
  private newPicture() {
    this.pictureNo++;
    this.square = null;
    this.film = null;
    this.copies.clear();
    this.filmCopies.clear();
    this.packs.clear();
    this.secret = newSecret();
  }
  dispose() {
    this.film = null;
    for (const p of this.photos) dropUpload(p.src.id);
    this.photos = [];
  }

  private begin() {
    this.rules = this.rulesNow();
    this.game = newGame(this.rules);
    for (const m of this.members) Object.assign(m, { viewing: null, viewed: [] });
    this.played = new Map(this.members.flatMap((m) => (m.device && m.side !== 'watcher' ? [[m.device, m.side] as const] : [])));
    // a layout made for another board size can't be kept
    if (this.laidFor !== this.rules.board) {
      this.laidFor = this.rules.board;
      this.arranged = false;
    }
    if (!this.arranged) this.layOut();
    this.newPicture();
    this.clockFor = '';
    if (this.solo === 'defender') suggestDefence(this.game.board, this.rules);
    if (this.solo === 'attacker') suggestArmy(this.game.board, this.rules);
    if (this.solo) this.game.ready = [BOT];
    this.syncClock();
  }
  private rulesNow() {
    return rulesFor(this.solo ? 1 : this.on('attacker').length, this.on('defender').length, this.settings.tune);
  }
  startSolo() {
    this.settings = { ...this.settings, turnSeconds: 0, picture: randomInt(PICTURES.length) };
    this.begin();
  }
  private settle() {
    if (!this.game) return;
    settlePrep(this.game, this.rules, this.here());
    settleTurn(this.game, this.rules, this.here());
  }
  /** Restarts the clock whenever a new turn or stage begins. */
  private syncClock() {
    const g = this.game;
    const now = g ? `${g.phase}|${g.turn}|${g.round}` : '';
    if (now === this.clockFor) return;
    this.clockFor = now;
    this.botAt = Date.now() + BOT_MS;
    const seconds = !g || g.phase === 'over' || !this.settings.turnSeconds ? 0 : g.phase === 'prep' ? Math.max(PREP_SECONDS, this.settings.turnSeconds) : this.settings.turnSeconds;
    this.endsAt = seconds ? Date.now() + seconds * 1000 : null;
  }

  /** Called about once a second. True if there is something new to show. */
  tick(now = Date.now()): boolean {
    let changed = false;
    for (const m of this.members) {
      if (m.connected) m.stoodDown = false;
      else if (!m.stoodDown && now - m.awaySince >= GRACE_MS) {
        m.stoodDown = true;
        if (this.game) standDown(this.game, m.id);
        this.settle();
        changed = true;
      }
    }
    if (this.members.some((m) => m.connected))
      for (const m of this.members.filter((x) => !x.connected && now - x.awaySince > AWAY_MS)) {
        this.say(`${m.name} was away too long and left the room.`);
        this.remove(m);
        changed = true;
      }
    const g = this.game;
    if (g && g.phase !== 'over') {
      const online = this.here(0);
      if (releaseHolds(g, this.rules, online, now)) changed = true;
      if (this.endsAt !== null && now >= this.endsAt) {
        if (g.phase === 'prep') beginBattle(g, this.rules, this.here());
        else endTurn(g, this.rules, this.here());
        changed = true;
      }
      if (this.solo && g.phase === 'battle' && g.turn === this.solo && now >= this.botAt) {
        this.botAt = now + BOT_MS;
        this.botTurn(g, this.solo);
        changed = true;
      }
    }
    this.syncClock();
    if (this.packUp()) changed = true;
    if (this.rollFilm()) changed = true;
    this.getAhead();
    return changed;
  }
  private botTurn(g: GameState, side: Side) {
    const me: Actor = { side, id: BOT };
    const a = botMove(boardFor(g, side), side, this.rules, pointsFor(g, me));
    if (!a || act(g, me, a, this.rules, this.here())) endTurn(g, this.rules, this.here());
  }

  /** Returns a message for the player if they can't do that. */
  do(me: Member, m: StratMsg): string | null {
    const host = me.id === this.hostId;
    const lobby = !this.game;
    switch (m.t) {
      case 'chat': {
        const text = withEmojis(String(m.text ?? '').trim().slice(0, 300));
        // only about the photo they really have open
        const about = typeof m.photo === 'string' && m.photo === me.viewing && this.wonBy(me) ? m.photo : undefined;
        if (text) this.say(text, me, m.team === true && !this.solo, about);
        return null;
      }
      case 'setup':
        return lobby ? this.setup(me, m.settings ?? {}) : 'The battle has started.';
      case 'askJoin': {
        if (me.side !== 'watcher') return 'You are already playing.';
        if (m.side === null) {
          me.asking = null;
          return null;
        }
        if (!this.openSides(me).includes(m.side)) return this.game?.phase === 'over' ? 'Wait until the next battle is being set up.' : "You can't join that side right now.";
        // there is nobody for the host to ask
        if (host) return this.letIn(me, m.side);
        me.asking = m.side;
        me.turnedDown = false;
        return null;
      }
      case 'letIn': {
        if (!host) return 'Only the host can let people play.';
        const who = this.member(m.id);
        if (!who?.asking) return 'They are no longer asking.';
        if (m.yes === true) return this.letIn(who, who.asking);
        Object.assign(who, { asking: null, turnedDown: true });
        return null;
      }
      case 'side': {
        if (!lobby || this.solo) return 'The battle has started.';
        const to = this.member(m.id);
        if (!to?.connected) return "They aren't here right now.";
        if (m.side !== 'attacker' && m.side !== 'defender') return 'Pick a side.';
        if (!host && (to !== me || !this.settings.teams)) return this.settings.teams ? 'You can only choose your own side.' : 'Only the host can choose the defender.';
        if (to.side === 'watcher') return 'They have to ask to play first.';
        if (to.side === m.side) return null;
        if (this.members.some((x) => x.uploading)) return 'A photo is still uploading.';
        if (this.settings.teams) {
          if (this.on(m.side).length >= (m.side === 'attacker' ? MAX_ATTACKERS : MAX_DEFENDERS)) return 'That side is full.';
        } else {
          if (m.side === 'attacker') return 'Make someone else the defender instead.';
          for (const x of this.on('defender')) this.toSide(x, 'attacker');
        }
        this.toSide(to, m.side);
        this.say(`${to.name} will ${m.side === 'defender' ? 'defend' : 'attack'}.`);
        return null;
      }
      case 'viewing':
        if (m.id === null) {
          me.viewing = null;
          return null;
        }
        if (!this.wonBy(me) || !this.photos.some((p) => p.id === m.id)) return 'There is no photo to open.';
        me.viewing = m.id;
        if (!me.viewed.includes(m.id)) me.viewed.push(m.id);
        return null;
      case 'dropPhoto':
        // allowed at any time: whatever lies under it shows instead, even in the middle of a battle
        return this.dropPhotosOf(me.id, String(m.id)) ? null : 'You can only take back your own photos.';
      case 'placePhoto':
      case 'stackPhoto':
      case 'evenPhotos': {
        if (me.side !== 'defender') return 'Only the defenders arrange the photos.';
        if (this.game?.phase !== 'prep') return 'Photos are arranged while you set up the board.';
        if (this.game.ready.includes(me.id)) return 'You said you were ready. Take that back to change your setup.';
        if (m.t === 'evenPhotos') this.layOut();
        else {
          const p = this.photos.find((x) => x.id === m.id);
          if (!p) return 'That photo is gone.';
          if (m.t === 'stackPhoto') {
            const rest = this.photos.filter((q) => q !== p);
            this.photos = m.to === 'back' ? [p, ...rest] : [...rest, p];
            this.arranged = true;
            this.newPicture();
            return null;
          }
          if (!m.box || !boxFits(m.box, this.laidFor)) return 'That does not fit on the board.';
          const { x, y, w, h } = m.box;
          Object.assign(p, { x, y, w, h, ...cleanLook(m.look, p) });
        }
        this.arranged = m.t === 'placePhoto';
        this.newPicture();
        return null;
      }
      case 'start':
        if (!host) return 'Only the host can start.';
        if (!lobby) return 'The battle has started.';
        if (this.members.some((x) => x.uploading)) return 'A photo is still uploading.';
        if (!this.on('defender').some((x) => x.connected)) return 'Wait for a defender.';
        if (!this.on('attacker').some((x) => x.connected)) return 'Wait for at least one attacker.';
        for (const x of this.members.filter((y) => !y.connected)) this.remove(x); // the board is sized for the people here
        this.begin();
        return null;
      case 'again':
        if (this.game?.phase !== 'over') return 'Finish this battle first.';
        if (this.solo) this.begin();
        else if (!host) return 'Only the host can start another.';
        else {
          this.game = null;
          this.needDefender();
          this.syncClock();
        }
        return null;
      case 'endGame':
        if (!host) return 'Only the host can end the game.';
        if (!this.game || this.game.phase === 'over') return 'There is no game to end.';
        if (this.game.phase === 'prep' && !this.solo) {
          this.game = null;
          this.needDefender();
          this.say(`${me.name} stopped the game before the battle.`);
        } else finish(this.game, null, `${me.name} ended the game.`);
        this.syncClock();
        return null;
      case 'kick': {
        if (!host) return 'Only the host can remove people.';
        const who = this.member(m.id);
        if (!who || who === me) return null;
        // clearing away a stale entry of someone who dropped out must not lock their device out
        if (who.device && who.connected && !this.members.some((x) => x !== who && x.device === who.device)) this.banned.add(who.device);
        this.kicked.add(who.id);
        this.say(`${who.name} was removed.`);
        this.remove(who);
        return null;
      }
      case 'act': {
        if (!this.game) return 'The battle has not started.';
        if (!m.a || typeof m.a !== 'object') return "That didn't work. Try again.";
        if (me.side === 'watcher') return 'You are watching. Ask to play first.';
        const e = act(this.game, { side: me.side, id: me.id }, m.a, this.rules, this.here());
        this.syncClock();
        return e;
      }
      default:
        return 'Unknown move.';
    }
  }

  /** Changing to the attack takes that player's photos off the board: they are for the other side to uncover. */
  private toSide(m: Member, side: Side) {
    m.side = side;
    if (side === 'attacker') this.dropPhotosOf(m.id);
  }

  private setup(me: Member, s: Partial<StratSettings>): string | null {
    const next = { ...this.settings };
    if (s.picture !== undefined) {
      if (me.side !== 'defender') return 'Only a defender chooses the picture.';
      if (Number.isInteger(s.picture) && PICTURES[s.picture!]) next.picture = s.picture!;
      this.settings = next;
      this.newPicture();
    }
    if (s.turnSeconds !== undefined || s.tune !== undefined || s.teams !== undefined) {
      if (me.id !== this.hostId) return 'Only the host changes the rules.';
      if (typeof s.teams === 'boolean' && s.teams !== next.teams) {
        if (this.members.some((x) => x.uploading)) return 'A photo is still uploading.';
        if (!s.teams) {
          if (this.on('attacker').length + this.on('defender').length > MAX_ATTACKERS + 1) return `One defender can face ${MAX_ATTACKERS} attackers at most, and there are too many of you.`;
          const keep = this.on('defender').find((x) => x.id === this.hostId) ?? this.on('defender')[0];
          for (const x of this.on('defender')) if (x !== keep) this.toSide(x, 'attacker');
        }
        next.teams = s.teams;
      }
      if (TURN_TIMERS.includes(s.turnSeconds!)) next.turnSeconds = s.turnSeconds!;
      if (s.tune && typeof s.tune === 'object') {
        next.tune = {};
        for (const [k, [min, max]] of Object.entries(TUNE_LIMITS) as [keyof Tune, [number, number]][]) {
          const v = s.tune[k];
          if (Number.isInteger(v)) next.tune[k] = Math.max(min, Math.min(max, v!));
        }
      }
      this.settings = next;
    }
    return null;
  }

  /** The attackers have won, and the whole image is open to them. */
  private wonImage() {
    return this.game?.phase === 'over' && this.game.winner === 'attacker' && this.rules.win.showPicture;
  }
  /** Whether this player won the photos. They get the picture blurred, and open the photos on it one at a time. */
  private wonBy(m: Member) {
    return m.side === 'attacker' && this.wonImage() && this.photos.length > 0;
  }
  /** Which tiles of the picture someone may see, or null for none of it yet. The defender's own copy is whole. */
  private shownTo(m: Member): boolean[] | 'all' | null {
    if (m.side === 'defender') return 'all';
    const g = this.game;
    if (!g || g.phase === 'prep') return null;
    // without its defender there is nothing left to win
    if (!this.solo && !this.on('defender').length) return null;
    // watchers haven't won anything: they keep to what was uncovered
    if (this.wonImage() && m.side === 'attacker') return g.board.tiles.map(() => true);
    return g.board.tiles.map((t) => t.owner === 'attacker');
  }
  private allTiles(size: number) {
    return Array.from({ length: size * size }, () => true);
  }
  /** A small copy of one photo, for the defenders to arrange. */
  thumb(imgKey: string, id: string): Promise<Buffer> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    const p = this.photos.find((x) => x.id === id);
    if (me?.side !== 'defender' || !p) return null;
    return photoThumb(p.src, p.ownerId === me.id ? null : `${me.name} · ${this.code}`);
  }
  /** One photo to show beside a comment about it: clear for the defenders, blurred for the attackers who won it. */
  mini(imgKey: string, id: string): Promise<Buffer | null> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    const p = this.photos.find((x) => x.id === id);
    if (!me || !p || (me.side !== 'defender' && !this.wonBy(me))) return null;
    const defending = me.side === 'defender';
    const name = defending && p.ownerId !== me.id ? `${me.name} · ${this.code}` : null;
    return this.filmCopy(`${me.id}|mini|${id}`, `${this.pictureNo}|${this.laidFor}|${defending}`, () => miniPhoto(p, this.laidFor, name, !defending));
  }
  private miniUrl(me: Member, id: string) {
    return `/img/strat/${this.code}/${me.imgKey}/b${id.slice(1)}x${this.pictureNo}.webp`;
  }
  /** Starts on the moving board when the battle begins. True once, when it is ready. */
  private rollFilm(): boolean {
    if (!this.game || this.game.phase === 'prep') return false;
    if (!this.film) {
      const film: Rolling = { key: `${this.pictureNo}`, made: null, told: false };
      this.film = film;
      if (this.photos.some((p) => hasMotion(p.src)))
        makeFilm(this.settings.picture, this.photos.map((p) => ({ ...p })), this.laidFor, () => this.film === film).then(
          (made) => (film.made = made),
          (e) => console.error('moving board failed', e),
        );
      return false;
    }
    if (!this.film.made || this.film.told) return false;
    return (this.film.told = true);
  }
  /** The moving tiles someone may see, or null if there are none. */
  private movingFor(me: Member): { film: Film; key: string; open: boolean[] } | null {
    const shown = this.shownTo(me);
    const film = this.film?.made;
    if (!film || !shown || this.wonBy(me)) return null;
    const open = film.moving.map((moves, at) => moves && (shown === 'all' || shown[at]));
    return open.some(Boolean) ? { film, key: this.film!.key, open } : null;
  }
  private nameOn(me: Member) {
    return me.side === 'defender' && this.photos.every((p) => p.ownerId === me.id) ? null : `${me.name} · ${this.code}`;
  }
  private filmCopy(slot: string, key: string, make: () => Promise<Buffer | null>) {
    let copy = this.filmCopies.get(slot);
    if (copy?.key !== key) this.filmCopies.set(slot, (copy = { key, image: make() }));
    return copy.image;
  }
  /** One row of the moving board, with everything this player may not see painted over. */
  filmRow(imgKey: string, y: number): Promise<Buffer | null> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    const now = me && this.movingFor(me);
    const open = now?.open.slice(y * now.film.size, (y + 1) * now.film.size);
    if (!me || !now || !open?.some(Boolean)) return null;
    return this.filmCopy(`${me.id}|${y}`, `${now.key}|${open.map(Number).join('')}|${this.nameOn(me)}`, () => filmRow(now.film, y, open, this.nameOn(me)));
  }
  /** One photo that an attacker has won, as it lay in its frame. Only while it is open, so the defenders always know who is looking. */
  opened(imgKey: string, id: string, moving: boolean): Promise<Buffer | null> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    const p = this.photos.find((x) => x.id === id);
    if (!me || !p || me.viewing !== id || !this.wonBy(me) || (moving && !hasMotion(p.src))) return null;
    return this.prizeFor(me, p, moving);
  }
  /** The same photo, locked, for any winner to fetch before they open it. */
  sealed(imgKey: string, id: string, moving: boolean): Promise<Buffer | null> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    const p = this.photos.find((x) => x.id === id);
    if (!me || !p || !this.wonBy(me) || (moving && !hasMotion(p.src))) return null;
    const key = this.prizeKey(me, id);
    return this.prizeFor(me, p, moving).then((image) => image && seal(image, key, moving ? 1 : 0));
  }
  private prizeKey(me: Member, id: string) {
    return keyFor(this.secret, `${me.id}|${id}`);
  }
  private prizeFor(me: Member, p: Photo, moving: boolean): Promise<Buffer | null> {
    const name = `${me.name} · ${this.code}`;
    if (!moving) return this.filmCopy(`${me.id}|still|${p.id}`, p.id, () => prizePhoto(p, name));
    // the ones made ahead of time are kept, and past those only the last one asked for
    const ahead = `${me.id}|clip|${p.id}`;
    return this.filmCopy(this.filmCopies.has(ahead) || this.clipRoom > 0 ? ahead : `${me.id}|clip`, p.id, async () => {
      const clean = await this.filmCopy(`clip|${p.id}`, p.id, () => filmPhoto({ ...p }, () => this.photos.includes(p)));
      const clip = clean && (await nameClip(clean, name));
      this.clipRoom -= clip?.length ?? 0;
      return clip;
    });
  }
  /** Locks each attacker's copy of the board for them to fetch in the background. True when one has just become ready. */
  private packUp(): boolean {
    if (this.game?.phase !== 'battle') return false;
    let news = false;
    for (const m of this.on('attacker')) {
      const has = this.packs.get(m.id);
      if (!has) {
        const pack: Pack = { secret: newSecret(), made: null, told: false };
        this.packs.set(m.id, pack);
        const size = this.laidFor;
        const wanted = () => this.packs.get(m.id) === pack;
        queued(async () => (wanted() ? sealedTiles(await this.wholeSquare(), size, `${m.name} · ${this.code}`, pack.secret, wanted) : null)).then(
          (made) => (pack.made = made),
          (e) => console.error('locking the board failed', e),
        );
      } else if (has.made && !has.told) news = has.told = true;
    }
    return news;
  }
  pack(imgKey: string): Promise<Buffer> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    const made = me && this.packs.get(me.id)?.made;
    return made ? Promise.resolve(made) : null;
  }
  private packView(me: Member): StratPack | null {
    const pack = this.packs.get(me.id);
    const shown = this.shownTo(me);
    if (me.side !== 'attacker' || !pack?.told || !shown || shown === 'all' || this.wonImage()) return null;
    const keys: Record<number, string> = {};
    shown.forEach((open, at) => void (open && (keys[at] = keyFor(pack.secret, at).toString('base64'))));
    return { url: `/img/strat/${this.code}/${me.imgKey}/t${this.pictureNo}.webp`, keys };
  }
  /** Makes what the attackers get if they win while the battle is still on, one thing at a time. */
  private getAhead() {
    if (this.game?.phase !== 'battle' || !this.photos.length || this.aheadFor === this.pictureNo) return;
    // the battle itself comes first: every locked board and the moving one
    if (this.on('attacker').some((m) => !this.packs.get(m.id)?.told) || (this.photos.some((p) => hasMotion(p.src)) && !this.film?.told)) return;
    const no = (this.aheadFor = this.pictureNo);
    this.clipRoom = CLIPS_AHEAD;
    const work = async () => {
      await this.blurred();
      for (const moving of [false, true])
        for (const p of [...this.photos])
          for (const m of this.on('attacker')) {
            if (this.pictureNo !== no) return;
            if (moving && (!hasMotion(p.src) || this.clipRoom <= 0)) continue;
            await this.prizeFor(m, p, moving);
          }
    };
    work().catch((e) => console.error('getting the photos ready failed', e));
  }
  /** The whole image, moving, for the defenders. */
  movie(imgKey: string): Promise<Buffer | null> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    const now = me?.side === 'defender' && this.wonImage() ? this.movingFor(me) : null;
    if (!me || !now || now.open.some((open, at) => now.film.moving[at] && !open)) return null;
    return this.filmCopy(`${me.id}|all`, `${now.key}|${this.nameOn(me)}`, () => filmWhole(now.film, this.nameOn(me)));
  }
  private filmView(me: Member): Pick<StratView, 'film' | 'movie'> {
    const now = this.movingFor(me);
    if (!now) return { film: null, movie: null };
    const { size, frames, ms } = now.film;
    const base = `/img/strat/${this.code}/${me.imgKey}`;
    const rows: Record<number, string> = {};
    for (let y = 0; y < size; y++) {
      const open = now.open.slice(y * size, (y + 1) * size);
      if (open.some(Boolean)) rows[y] = `${base}/r${now.key}x${y}x${parseInt(open.map(Number).join(''), 2)}.webp`;
    }
    return { film: { frames, ms, rows, tiles: now.open.flatMap((open, at) => (open ? [at] : [])) }, movie: me.side === 'defender' && this.wonImage() ? `${base}/m${now.key}.webp` : null };
  }
  private wholeSquare(): Promise<Buffer> {
    const key = `${this.pictureNo}|${this.laidFor}`;
    if (this.square?.key !== key) this.square = { key, image: squarePicture(this.settings.picture, this.photos.map((p) => ({ ...p })), this.laidFor) };
    return this.square.image;
  }
  private blurred(): Promise<Buffer> {
    const square = this.wholeSquare();
    const key = this.square!.key;
    let copy = this.copies.get('blurred');
    if (copy?.key !== key) this.copies.set('blurred', (copy = { key, image: square.then(blurredPicture) }));
    return copy.image;
  }
  picture(imgKey: string): Promise<Buffer> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    const shown = me && this.shownTo(me);
    if (!me || !shown) return null;
    const size = this.laidFor;
    const square = this.wholeSquare();
    const squareKey = this.square!.key;
    // a defender's own photos are clean; with anyone else's on the board, the copy has their name across it
    if (this.wonBy(me)) return this.blurred();
    if (shown === 'all' && this.photos.every((p) => p.ownerId === me.id)) return square;
    const open = shown === 'all' ? this.allTiles(size) : shown;
    const copyKey = `${squareKey}|${open.map(Number).join('')}`;
    let copy = this.copies.get(me.id);
    if (copy?.key !== copyKey) this.copies.set(me.id, (copy = { key: copyKey, image: square.then((s) => coveredPicture(s, size, open, `${me.name} · ${this.code}`)) }));
    return copy.image;
  }

  view(me: Member): StratView {
    const g = this.game;
    const side = me.side;
    const rules = g ? this.rules : this.rulesNow();
    const turn = g && turnView(g, side);
    const defending = side === 'defender';
    return {
      code: this.code,
      you: me.id,
      side,
      canAsk: this.openSides(me),
      turnedDown: me.turnedDown,
      host: me.id === this.hostId,
      solo: this.solo,
      phase: g?.phase ?? 'lobby',
      settings: this.settings,
      members: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        connected: m.connected,
        host: m.id === this.hostId,
        side: m.side,
        asking: m.asking,
        ready: g?.phase === 'prep' && g.ready.includes(m.id),
        ap: turn?.ap.by[m.id] ?? 0,
        passed: !!turn?.passed.includes(m.id),
        done: !!turn?.done.includes(m.id),
        ...(m.viewed.length && (defending || m === me) ? { viewing: { now: m.connected ? m.viewing : null, seen: m.viewed } } : {}),
      })),
      defenderNames: this.solo === 'defender' ? ['The computer'] : this.on('defender').map((m) => m.name),
      rules,
      board: g ? boardFor(g, side) : null,
      turn: g?.turn ?? 'attacker',
      round: g?.round ?? 1,
      ap: { shared: turn?.ap.shared ?? 0 },
      held: Object.fromEntries(Object.entries(turn?.held ?? {}).map(([u, h]) => [u, h.by])),
      land: { held: g ? held(g.board, 'attacker') : 0, need: g ? tilesToWin(g.board, rules) : Math.ceil(rules.board ** 2 * rules.win.share), total: rules.board ** 2 },
      picture: this.shownTo(me) ? `/img/strat/${this.code}/${me.imgKey}/n${this.pictureNo}x${this.laidFor}x${defending ? 0 : (g?.landNo ?? 0)}.webp` : null,
      pack: this.packView(me),
      ...this.filmView(me),
      photos: defending
        ? this.photos.map(({ src, ownerId, ...p }) => ({ ...p, from: this.member(ownerId)?.name ?? '', mine: ownerId === me.id, moves: hasMotion(src), thumb: `/img/strat/${this.code}/${me.imgKey}/${p.id}.webp`, mini: this.miniUrl(me, p.id) }))
        : [],
      prize: this.wonBy(me)
        ? this.photos.map(({ id, x, y, w, h, src }) => {
            const at = `/img/strat/${this.code}/${me.imgKey}`;
            const [n, moves] = [`${id.slice(1)}.webp`, hasMotion(src)];
            return { id, x, y, w, h, mini: this.miniUrl(me, id), still: `${at}/o${n}`, movie: moves ? `${at}/v${n}` : null, sealed: { still: `${at}/s${n}`, movie: moves ? `${at}/w${n}` : null }, key: me.viewing === id ? this.prizeKey(me, id).toString('base64') : null };
          })
        : [],
      uploadUrl: defending && (!g || g.phase === 'prep') ? `/upload/strat/${this.code}/${me.imgKey}` : undefined,
      endsIn: this.endsAt === null ? null : Math.max(0, this.endsAt - Date.now()),
      winner: g?.winner ?? null,
      why: g?.why ?? '',
      log: g ? logFor(g, side) : [],
      chat: this.chat.filter((c) => !c.team || c.team === side),
    };
  }
}
