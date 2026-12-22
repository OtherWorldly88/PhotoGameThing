// One Stratehoe room: who is in it, which side they are on, the clock, the chat and the picture. The rules are in shared/strat.
import { randomBytes, randomInt } from 'node:crypto';
import { AVATARS, type Avatar } from '../../shared/types.ts';
import { withEmojis } from '../../shared/code.ts';
import { held } from '../../shared/strat/board.ts';
import { MAX_ATTACKERS, rulesFor, TUNE_LIMITS, type Rules, type Tune } from '../../shared/strat/config.ts';
import { act, beginBattle, endTurn, finish, newGame, releaseHolds, settlePrep, settleTurn, standDown } from '../../shared/strat/engine.ts';
import { pointsFor } from '../../shared/strat/points.ts';
import { suggestDefence } from '../../shared/strat/prep.ts';
import { PICTURES, TURN_TIMERS, type StratChat, type StratMsg, type StratSettings, type StratView } from '../../shared/strat/room.ts';
import { tilesToWin } from '../../shared/strat/territory.ts';
import type { Actor, GameState, Side } from '../../shared/strat/types.ts';
import { boardFor, logFor, pointsView } from '../../shared/strat/view.ts';
import { dropUpload, type PhotoSource } from '../photos.ts';
import { botMove } from './bots.ts';
import { coveredPicture, squarePicture } from './picture.ts';

/** A dropped connection keeps its place in the turn this long before the team carries on without it. */
const GRACE_MS = 20_000;
/** Someone away this long is taken out. They can join again with the room link. */
const AWAY_MS = Number(process.env.AWAY_KICK_MS) || 5 * 60_000;
/** Setting up gets at least this long, whatever the turn timer. */
const PREP_SECONDS = 300;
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
}

export class StratRoom {
  readonly code: string;
  /** the side the computer plays, in a practice room */
  readonly solo: Side | null;
  members: Member[] = [];
  hostId = '';
  defenderId = '';
  settings: StratSettings = { turnSeconds: 180, picture: 0, fit: 'fill', tune: {} };
  game: GameState | null = null;
  rules: Rules = rulesFor(1);
  photo: { src: PhotoSource & { kind: 'upload' }; ownerId: string } | null = null;
  uploading = false;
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
  private clockFor = '';
  private botAt = 0;

  constructor(code: string, solo: Side | null) {
    this.code = code;
    this.solo = solo;
  }

  member(id: string) {
    return this.members.find((m) => m.id === id);
  }
  sideOf(m: Member): Side {
    if (this.solo) return this.solo === 'attacker' ? 'defender' : 'attacker';
    return m.id === this.defenderId ? 'defender' : 'attacker';
  }
  private attackers() {
    return this.members.filter((m) => this.sideOf(m) === 'attacker');
  }
  /** Attackers who count towards the turn. A short drop-out still counts, so a blink of the connection changes nothing. */
  private here() {
    if (this.solo === 'attacker') return [BOT];
    return this.attackers()
      .filter((m) => m.connected || Date.now() - m.awaySince < GRACE_MS)
      .map((m) => m.id);
  }
  say(text: string, by: Member | null = null, team = false) {
    this.chat.push({ id: ++this.chatId, name: by?.name ?? '', avatar: by?.avatar ?? null, text, by: by?.id ?? null, ...(team ? { team } : {}) });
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
    if (this.members.length > MAX_ATTACKERS) return `This room is full: one defender and ${MAX_ATTACKERS} attackers.`;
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
    };
    this.members.push(m);
    if (!this.hostId) {
      this.hostId = m.id;
      this.defenderId = this.solo ? '' : m.id;
    } else {
      this.say(`${m.name} joined.`);
      // someone who comes in during a battle can use the team's shared points, and gets their own from the next turn
      if (this.game && this.game.phase !== 'over') this.game.team.push(m.id);
    }
    return m;
  }
  remove(m: Member) {
    this.members = this.members.filter((x) => x !== m);
    this.copies.delete(m.id);
    const g = this.game;
    const wasDefender = m.id === this.defenderId;
    if (g && g.phase !== 'over') {
      g.team = g.team.filter((id) => id !== m.id);
      g.ready = g.ready.filter((id) => id !== m.id);
      standDown(g, m.id);
      delete g.ap.by[m.id];
      if (wasDefender) finish(g, null, `${m.name} left, so the battle has no defender.`);
      else if (!this.solo && !this.attackers().length) finish(g, null, 'Every attacker has left.');
      else this.settle();
    }
    if (this.photo?.ownerId === m.id) this.dropPhoto(); // their photo leaves with them
    if (this.hostId === m.id) {
      const next = this.members.find((x) => x.connected) ?? this.members[0];
      this.hostId = next?.id ?? '';
      if (next) this.say(`${next.name} is the host now.`);
    }
    // after a battle the seat stays empty until the next one is set up, so nobody changes sides on the ending
    if (wasDefender) this.defenderId = g ? '' : this.hostId;
    this.syncClock();
  }
  dropPhoto() {
    if (this.photo) dropUpload(this.photo.src.id);
    this.photo = null;
    this.newPicture();
  }
  setPhoto(id: string, ownerId: string) {
    this.dropPhoto();
    this.photo = { src: { kind: 'upload', id }, ownerId };
  }
  private newPicture() {
    this.pictureNo++;
    this.square = null;
    this.copies.clear();
  }
  dispose() {
    this.dropPhoto();
  }

  private begin() {
    const team = this.solo === 'attacker' ? [BOT] : this.attackers().map((m) => m.id);
    this.rules = rulesFor(team.length, this.settings.tune);
    this.game = newGame(this.rules, team);
    this.newPicture();
    this.clockFor = '';
    if (this.solo === 'defender') {
      suggestDefence(this.game.board, this.rules);
      this.game.defenderReady = true;
    } else if (this.solo) this.game.ready = [BOT];
    this.syncClock();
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
      const online = this.solo === 'attacker' ? [BOT] : this.attackers().filter((m) => m.connected).map((m) => m.id);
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
        if (text) this.say(text, me, m.team === true && this.sideOf(me) === 'attacker');
        return null;
      }
      case 'setup':
        return lobby ? this.setup(me, m.settings ?? {}) : 'The battle has started.';
      case 'defender': {
        if (!host) return 'Only the host can choose the defender.';
        if (!lobby || this.solo) return 'The battle has started.';
        const to = this.member(m.id);
        if (!to?.connected) return "They aren't here right now.";
        if (this.uploading) return 'A photo is still uploading.';
        if (to.id === this.defenderId) return null;
        this.defenderId = to.id;
        if (this.photo) this.dropPhoto(); // never leave someone's photo in another person's hands
        this.say(`${to.name} will defend.`);
        return null;
      }
      case 'dropPhoto':
        // allowed at any time: a built-in picture takes its place, even in the middle of a battle
        if (this.photo?.ownerId !== me.id) return 'You can only take back your own photo.';
        this.dropPhoto();
        return null;
      case 'start':
        if (!host) return 'Only the host can start.';
        if (!lobby) return 'The battle has started.';
        if (this.uploading) return 'A photo is still uploading.';
        if (!this.member(this.defenderId)?.connected) return "The defender isn't here right now.";
        if (!this.attackers().some((x) => x.connected)) return 'Wait for at least one attacker.';
        for (const x of this.attackers().filter((y) => !y.connected)) this.remove(x); // the board is sized for the people here
        this.begin();
        return null;
      case 'again':
        if (this.game?.phase !== 'over') return 'Finish this battle first.';
        if (this.solo) this.begin();
        else if (!host) return 'Only the host can start another.';
        else {
          this.game = null;
          this.defenderId ||= this.hostId;
          this.syncClock();
        }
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
        const e = act(this.game, { side: this.sideOf(me), id: me.id }, m.a, this.rules, this.here());
        this.syncClock();
        return e;
      }
      default:
        return 'Unknown move.';
    }
  }

  private setup(me: Member, s: Partial<StratSettings>): string | null {
    const next = { ...this.settings };
    if (s.picture !== undefined || s.fit !== undefined) {
      if (me.id !== this.defenderId) return 'Only the defender chooses the picture.';
      if (Number.isInteger(s.picture) && PICTURES[s.picture!]) next.picture = s.picture!;
      if (s.fit === 'fill' || s.fit === 'whole') next.fit = s.fit;
      this.settings = next;
      this.newPicture();
    }
    if (s.turnSeconds !== undefined || s.tune !== undefined) {
      if (me.id !== this.hostId) return 'Only the host changes the rules.';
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

  /** Which tiles of the picture someone may see, or null for none of it yet. The defender's own copy is whole. */
  private shownTo(m: Member): boolean[] | 'all' | null {
    if (this.sideOf(m) === 'defender') return 'all';
    const g = this.game;
    if (!g || g.phase === 'prep') return null;
    // without its defender there is nothing left to win
    if (!this.solo && !this.member(this.defenderId)) return null;
    if (g.phase === 'over' && g.winner === 'attacker' && this.rules.win.showPicture) return g.board.tiles.map(() => true);
    return g.board.tiles.map((t) => t.owner === 'attacker');
  }
  picture(imgKey: string): Promise<Buffer> | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    const shown = me && this.shownTo(me);
    if (!me || !shown) return null;
    const size = this.game ? this.rules.board : 8;
    const squareKey = `${this.pictureNo}|${size}`;
    if (this.square?.key !== squareKey) this.square = { key: squareKey, image: squarePicture(this.photo?.src ?? this.settings.picture, this.settings.fit, size) };
    const square = this.square.image;
    if (shown === 'all') return square;
    const copyKey = `${squareKey}|${shown.map(Number).join('')}`;
    let copy = this.copies.get(me.id);
    if (copy?.key !== copyKey) this.copies.set(me.id, (copy = { key: copyKey, image: square.then((s) => coveredPicture(s, size, shown, `${me.name} · ${this.code}`)) }));
    return copy.image;
  }

  view(me: Member): StratView {
    const g = this.game;
    const side = this.sideOf(me);
    const rules = g ? this.rules : rulesFor(Math.max(1, this.attackers().length), this.settings.tune);
    const ap = g ? pointsView(g, side) : null;
    const mine = side === 'defender' && !this.solo && me.id === this.defenderId;
    return {
      code: this.code,
      you: me.id,
      side,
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
        side: this.sideOf(m),
        ready: !!g && g.phase === 'prep' && (this.sideOf(m) === 'defender' ? g.defenderReady : g.ready.includes(m.id)),
        ap: ap?.by[m.id] ?? 0,
        passed: !!g?.passed.includes(m.id),
        done: !!g?.done.includes(m.id),
      })),
      defenderName: this.solo === 'defender' ? 'The computer' : (this.member(this.defenderId)?.name ?? (this.solo ? me.name : 'Nobody')),
      rules,
      board: g ? boardFor(g, side) : null,
      turn: g?.turn ?? 'attacker',
      round: g?.round ?? 1,
      ap: { defender: ap?.defender ?? null, shared: ap?.shared ?? 0 },
      held: g && side === 'attacker' ? Object.fromEntries(Object.entries(g.held).map(([u, h]) => [u, h.by])) : {},
      land: { held: g ? held(g.board, 'attacker') : rules.board * rules.attackerRows, need: g ? tilesToWin(g.board, rules) : Math.ceil(rules.board ** 2 * rules.win.share), total: rules.board ** 2 },
      defenderReady: !!g?.defenderReady,
      picture: this.shownTo(me) ? `/img/strat/${this.code}/${me.imgKey}/n${this.pictureNo}x${rules.board}x${side === 'defender' ? 0 : (g?.landNo ?? 0)}.webp` : null,
      ownPhoto: mine && !!this.photo,
      uploadUrl: mine ? `/upload/strat/${this.code}/${me.imgKey}` : undefined,
      endsIn: this.endsAt === null ? null : Math.max(0, this.endsAt - Date.now()),
      winner: g?.winner ?? null,
      why: g?.why ?? '',
      log: g ? logFor(g, side) : [],
      chat: this.chat.filter((c) => !c.team || side === 'attacker'),
    };
  }
}
