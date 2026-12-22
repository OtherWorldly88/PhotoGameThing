// Crack the Code: one player sets a code from the anatomy charts, the rest of the room guesses it together.
// The code and the clear photo stay on the server until the room has earned them.
import { randomBytes, randomInt } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Server, Socket } from 'socket.io';
import { AVATARS, type Avatar } from '../shared/types.ts';
import {
  CHART_IDS,
  LETTERS,
  MAX_ROUNDS,
  MIN_ROUNDS,
  markGuess,
  slotsOf,
  suggestRounds,
  validCode,
  type CodeGuess,
  type CodeMsg,
  type CodeSettings,
  type CodeView,
} from '../shared/code.ts';
import { acceptUpload, dropUpload, teaserImage, uploadThumb, viewImage, type PhotoSource } from './photos.ts';
import { codeSilhouette, photoSilhouette, silhouetteSource } from './silhouette.ts';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_MEMBERS = 40;
/** Won photos kept per room. The oldest goes first, so one room can't fill the server's memory. */
const MAX_PRIZES = 8;
/** A dropped connection holds the round this long before everyone else's clues are shown without them. */
const AWAY_GRACE_MS = 20_000;
const EMPTY_ROOM_MS = 45 * 60_000;

const key = (prefix: string) => prefix + randomBytes(12).toString('hex');

interface Member {
  id: string;
  token: string;
  imgKey: string;
  name: string;
  avatar: Avatar;
  device: string | null;
  connected: boolean;
  awaySince: number;
}
interface Photo {
  id: string;
  src: PhotoSource;
  ownerId: string;
  from: string;
  /** a small copy to make silhouettes from; practice photos have none */
  small?: Buffer;
  silhouettes?: Map<number, Promise<Buffer>>;
}
interface Prize extends Photo {
  winners: Set<string>;
  seenBy: Set<string>;
}

export class CodeRoom {
  readonly code: string;
  readonly solo: boolean;
  members: Member[] = [];
  ownerId = '';
  /** null only in solo play, where the computer holds the code */
  keeperId: string | null = null;
  phase: CodeView['phase'] = 'lobby';
  settings: CodeSettings = { charts: ['body'], fourth: false, clues: 'exact', rounds: null, tease: true, cover: 'blur', figure: false };
  rounds = 0;
  round = 1;
  secret = '';
  guesses: CodeGuess[] = [];
  won: boolean | null = null;
  crackedBy: string | null = null;
  codeShown = false;
  /** a fresh name for each game's body silhouette, so browsers never show an old one */
  figureId = '';
  private figureImage: Promise<Buffer> | null = null;
  photo: Photo | null = null;
  photoShown = false;
  prizes: Prize[] = [];
  chat: CodeView['chat'] = [];
  banned = new Set<string>();
  uploading = false;
  emptySince: number | null = null;
  private chatId = 0;

  constructor(code: string, solo: boolean) {
    this.code = code;
    this.solo = solo;
  }

  member(id: string | null | undefined) {
    return this.members.find((m) => m.id === id);
  }
  guessers() {
    return this.members.filter((m) => m.id !== this.keeperId);
  }
  get slots() {
    return slotsOf(this.settings);
  }
  get suggested() {
    return suggestRounds(this.guessers().filter((m) => m.connected).length, this.settings.clues);
  }
  say(text: string, by: Member | null = null) {
    this.chat.push({ id: ++this.chatId, name: by?.name ?? '', text, by: by?.id ?? null });
    if (this.chat.length > 150) this.chat.shift();
  }

  add(name: string, avatar: unknown, device: string | null): Member | string {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 18);
    if (!clean) return 'Type your name first.';
    if (device && this.banned.has(device)) return 'You were removed from this room.';
    if (this.members.length >= MAX_MEMBERS) return 'This room is full.';
    if (this.members.some((m) => m.name.toLowerCase() === clean.toLowerCase())) return 'Someone here already has that name.';
    const m: Member = {
      id: key('m'),
      token: key('t'),
      imgKey: key('k'),
      name: clean,
      avatar: AVATARS.includes(avatar as Avatar) ? (avatar as Avatar) : AVATARS[0],
      device,
      connected: true,
      awaySince: 0,
    };
    this.members.push(m);
    if (!this.ownerId) {
      this.ownerId = m.id;
      if (!this.solo) this.keeperId = m.id;
    } else this.say(`${m.name} joined.`);
    return m;
  }

  startSolo() {
    this.settings = { charts: ['body'], fourth: false, clues: 'warm', rounds: null, tease: true, cover: 'blur', figure: false };
    this.dropPhoto();
    this.photo = { id: key('p'), src: { kind: 'fake', tier: randomInt(1, 7), variant: randomInt(0, 6) }, ownerId: '', from: 'the computer' };
    this.begin(this.slots.map(() => LETTERS[randomInt(LETTERS.length)]).join(''));
  }
  private begin(secret: string) {
    this.secret = secret;
    this.rounds = this.settings.rounds ?? this.suggested;
    this.round = 1;
    this.guesses = [];
    this.won = null;
    this.crackedBy = null;
    this.codeShown = false;
    this.photoShown = false;
    this.figureId = this.settings.figure && this.settings.charts.includes('body') ? key('p') : '';
    this.figureImage = null;
    this.phase = 'play';
    this.say(`The code is set. ${this.rounds} round${this.rounds === 1 ? '' : 's'} to crack it.`);
  }

  private pendingGuesses() {
    return this.guesses.filter((g) => !g.marks);
  }
  /** Show the clues once everyone still here has a guess in. `force` is the keeper not waiting any longer. */
  checkRound(force = false) {
    if (this.phase !== 'play') return;
    const pending = this.pendingGuesses();
    if (!pending.length) return;
    const waiting = this.guessers().some((m) => !pending.some((g) => g.by === m.id) && (m.connected || Date.now() - m.awaySince < AWAY_GRACE_MS));
    if (waiting && !force) return;
    for (const g of pending) g.marks = markGuess(g.letters, this.secret, this.settings.clues);
    const winners = pending.filter((g) => g.letters === this.secret);
    if (winners.length) {
      this.phase = 'over';
      this.won = true;
      this.codeShown = true;
      this.crackedBy = winners.map((g) => g.name).join(' and ');
      this.say(`${this.crackedBy} cracked the code!`);
      this.awardPhoto();
    } else if (this.round >= this.rounds) {
      this.phase = 'over';
      this.won = false;
      this.say('Out of rounds. The code holds.');
    } else this.round++;
  }
  /** The photo becomes a prize for everyone who was guessing. */
  private awardPhoto() {
    if (!this.photo) return;
    this.prizes.push({ ...this.photo, small: undefined, silhouettes: undefined, winners: new Set(this.guessers().map((m) => m.id)), seenBy: new Set() });
    this.photo = null;
    this.photoShown = true;
    if (this.prizes.length > MAX_PRIZES) this.dropPrize(this.prizes[0]);
  }
  private dropPrize(p: Prize) {
    this.prizes = this.prizes.filter((x) => x !== p);
    if (p.src.kind === 'upload') dropUpload(p.src.id);
  }
  dropPhoto() {
    if (this.photo?.src.kind === 'upload') dropUpload(this.photo.src.id);
    this.photo = null;
  }
  private setKeeper(m: Member) {
    if (this.photo && this.photo.ownerId !== m.id) this.dropPhoto(); // never leave someone's photo in another person's hands
    this.keeperId = m.id;
    this.phase = 'lobby';
    this.guesses = [];
    this.secret = '';
    this.say(`${m.name} sets the next code.`);
  }
  remove(m: Member) {
    this.members = this.members.filter((x) => x !== m);
    this.guesses = this.guesses.filter((g) => g.marks || g.by !== m.id);
    // their photos leave with them
    for (const p of this.prizes.filter((x) => x.ownerId === m.id)) this.dropPrize(p);
    if (this.photo?.ownerId === m.id) this.dropPhoto();
    if (this.ownerId === m.id) this.ownerId = (this.members.find((x) => x.connected) ?? this.members[0])?.id ?? '';
    this.checkRound();
  }
  dispose() {
    this.dropPhoto();
    for (const p of [...this.prizes]) this.dropPrize(p);
  }

  /** Returns a message for the player if the move isn't allowed. */
  act(me: Member, m: CodeMsg): string | null {
    const keeper = me.id === this.keeperId;
    const needKeeper = 'Only the person holding the code can do that.';
    switch (m.t) {
      case 'chat': {
        const text = String(m.text ?? '').trim().slice(0, 300);
        if (text) this.say(text, me);
        return null;
      }
      case 'setup': {
        if (!keeper) return needKeeper;
        if (this.phase !== 'lobby') return 'The game has started.';
        const s = m.settings ?? {};
        const next = { ...this.settings };
        if (Array.isArray(s.charts)) next.charts = CHART_IDS.filter((c) => s.charts!.includes(c));
        if (!next.charts.length) return 'Keep at least one chart.';
        if (typeof s.fourth === 'boolean') next.fourth = s.fourth;
        if (s.clues === 'warm' || s.clues === 'exact') next.clues = s.clues;
        if (s.rounds === null) next.rounds = null;
        else if (Number.isInteger(s.rounds)) next.rounds = Math.max(MIN_ROUNDS, Math.min(MAX_ROUNDS, s.rounds!));
        if (typeof s.tease === 'boolean') next.tease = s.tease;
        if (s.cover === 'blur' || s.cover === 'silhouette') next.cover = s.cover;
        if (typeof s.figure === 'boolean') next.figure = s.figure;
        this.settings = next;
        return null;
      }
      case 'start': {
        if (!keeper) return needKeeper;
        if (this.phase !== 'lobby') return 'The game has started.';
        if (!validCode(m.secret, this.slots.length)) return 'Pick a square for every letter of your code.';
        if (this.uploading) return 'Your photo is still uploading.';
        if (!this.guessers().some((x) => x.connected)) return 'Wait for at least one other player.';
        this.begin(m.secret);
        return null;
      }
      case 'guess': {
        if (this.phase !== 'play') return 'There is no code to guess right now.';
        if (keeper) return 'You already know the code.';
        if (!validCode(m.letters, this.slots.length)) return 'Fill in every letter first.';
        this.guesses = this.guesses.filter((g) => g.marks || g.by !== me.id);
        this.guesses.push({ by: me.id, name: me.name, round: this.round, letters: m.letters, marks: null });
        this.checkRound();
        return null;
      }
      case 'reveal':
        if (!keeper) return needKeeper;
        if (this.phase !== 'play' || !this.pendingGuesses().length) return 'Nobody has guessed yet this round.';
        this.checkRound(true);
        return null;
      case 'extra':
        if (!keeper) return needKeeper;
        if (this.phase === 'lobby' || this.won || this.codeShown || this.photoShown) return "It's too late for another round.";
        if (this.rounds >= MAX_ROUNDS) return 'That is as many rounds as a game can have.';
        this.rounds++;
        if (this.phase === 'over') {
          this.phase = 'play';
          this.won = null;
          this.round++;
        }
        this.say(`${me.name} gives you one more round.`);
        return null;
      case 'stop':
        if (!keeper) return needKeeper;
        if (this.phase !== 'play') return null;
        this.guesses = this.guesses.filter((g) => g.marks);
        this.phase = 'over';
        this.won = false;
        this.say(`${me.name} ended the game.`);
        return null;
      case 'showCode':
        if (!keeper) return needKeeper;
        if (this.phase === 'over') this.codeShown = true;
        return null;
      case 'showPhoto':
        if (!keeper) return needKeeper;
        if (this.phase === 'over' && this.photo) {
          this.awardPhoto();
          this.say(`${me.name} shows the photo anyway.`);
        }
        return null;
      case 'removePhoto':
        if (!keeper) return needKeeper;
        this.dropPhoto();
        return null;
      case 'pull': {
        const p = this.prizes.find((x) => x.id === m.id);
        if (!p || p.ownerId !== me.id) return 'You can only take back your own photo.';
        this.dropPrize(p);
        this.say(`${me.name} took a photo back.`);
        return null;
      }
      case 'again':
        if (this.solo) {
          this.startSolo();
          return null;
        }
        if (!keeper) return needKeeper;
        if (this.phase === 'over') this.setKeeper(me);
        return null;
      case 'handover': {
        if (!keeper) return needKeeper;
        if (this.phase === 'play') return 'Finish this code first.';
        const to = this.member(m.id);
        if (!to?.connected) return "They aren't here right now.";
        this.setKeeper(to);
        return null;
      }
      case 'claim': {
        if (this.solo) return null;
        if (this.phase === 'play') return 'Finish this code first.';
        if (this.member(this.keeperId)?.connected) return 'The code holder is still here.';
        this.setKeeper(me);
        return null;
      }
      case 'kick': {
        if (!keeper && me.id !== this.ownerId) return needKeeper;
        const who = this.member(m.id);
        if (!who || who === me) return null;
        if (who.id === this.ownerId) return "You can't remove the person who opened the room.";
        if (who.id === this.keeperId && this.phase === 'play') return 'Finish this code first.';
        if (who.device) this.banned.add(who.device);
        this.remove(who);
        this.say(`${who.name} was removed.`);
        return null;
      }
      default:
        return 'Unknown move.';
    }
  }

  view(me: Member): CodeView {
    const keeper = me.id === this.keeperId;
    const img = (kind: string, id: string, extra = '') => `/img/crack/${this.code}/${me.imgKey}/${kind}/${id}.webp${extra}`;
    const pending = new Set(this.pendingGuesses().map((g) => g.by));
    return {
      code: this.code,
      you: me.id,
      isKeeper: keeper,
      solo: this.solo,
      phase: this.phase,
      settings: this.settings,
      suggested: this.suggested,
      round: this.round,
      rounds: this.rounds,
      members: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        connected: m.connected,
        keeper: m.id === this.keeperId,
        owner: m.id === this.ownerId,
        locked: pending.has(m.id),
      })),
      guesses: this.guesses,
      chat: this.chat,
      hasPhoto: !!this.photo,
      teaser: this.photo && (keeper || this.phase !== 'lobby') ? img('t', this.photo.id, `?l=${this.teaseLevel()}${this.settings.cover}`) : null,
      figure: this.figureId && this.phase !== 'lobby' ? img('f', this.figureId) : null,
      myPhoto: keeper ? (this.photo ? img('m', this.photo.id) : null) : undefined,
      uploadUrl: keeper ? `/upload/crack/${this.code}/${me.imgKey}` : undefined,
      secret: this.phase !== 'lobby' && (keeper || this.codeShown) ? this.secret : null,
      codeShown: this.codeShown,
      won: this.won,
      crackedBy: this.crackedBy,
      photoShown: this.photoShown,
      prizes: this.prizes
        .filter((p) => p.ownerId === me.id || p.winners.has(me.id))
        .map((p) => ({
          id: p.id,
          from: p.from,
          mine: p.ownerId === me.id,
          thumb: img('p', p.id, '?s=1'),
          full: img('p', p.id),
          seenBy: p.ownerId === me.id ? [...p.seenBy] : undefined,
        })),
    };
  }

  /** 0 (all blur) to 3, by the share of letters anyone has found. Never clear, however far they get. */
  teaseLevel() {
    if (!this.settings.tease || !this.secret || this.phase === 'lobby') return 0;
    const n = this.slots.length;
    let found = 0;
    for (let i = 0; i < n; i++) if (this.guesses.some((g) => g.marks?.[i] === 'hit')) found++;
    return Math.min(3, Math.floor((found / n) * 4));
  }

  private cover(photo: Photo): Promise<Buffer> {
    const level = this.teaseLevel();
    if (this.settings.cover !== 'silhouette' || !photo.small) return teaserImage(photo.src, 0.5, level);
    photo.silhouettes ??= new Map();
    let made = photo.silhouettes.get(level);
    if (!made) photo.silhouettes.set(level, (made = photoSilhouette(photo.small, level)));
    return made;
  }

  image(imgKey: string, kind: string, id: string, small: boolean): { body: Promise<Buffer>; seen: boolean } | null {
    const me = this.members.find((m) => m.imgKey === imgKey);
    if (!me) return null;
    if (kind === 'f') {
      if (!this.figureId || id !== this.figureId || this.phase === 'lobby') return null;
      // Body is always the first chart in a code
      this.figureImage ??= codeSilhouette(this.secret.slice(0, this.settings.fourth ? 4 : 3));
      return { body: this.figureImage, seen: false };
    }
    if (this.photo?.id === id) {
      if (kind === 't' && (this.phase !== 'lobby' || this.photo.ownerId === me.id)) return { body: this.cover(this.photo), seen: false };
      if (kind === 'm' && this.photo.ownerId === me.id && this.photo.src.kind === 'upload') {
        const body = uploadThumb(this.photo.src.id);
        return body ? { body, seen: false } : null;
      }
      return null;
    }
    const p = this.prizes.find((x) => x.id === id);
    if (kind !== 'p' || !p || (p.ownerId !== me.id && !p.winners.has(me.id))) return null;
    const seen = !small && p.ownerId !== me.id && !p.seenBy.has(me.name);
    if (seen) p.seenBy.add(me.name);
    return { body: viewImage(p.src, { watermark: p.ownerId === me.id ? null : `${me.name} · ${this.code}`, small }), seen };
  }
}

interface Deps {
  allow: (key: string, max: number, ms: number) => boolean;
  clientIp: (headers: Record<string, string | string[] | undefined>, fallback: string | undefined) => string | null;
}

/** Wires the game to its own Socket.IO namespace. Returns the handler for its photo requests (true = handled). */
export function crackTheCode(io: Server, { allow, clientIp }: Deps) {
  const nsp = io.of('/crack');
  const rooms = new Map<string, CodeRoom>();
  const seats = new Map<string, { room: CodeRoom; memberId: string }>();

  const send = (room: CodeRoom) => {
    for (const [sid, seat] of seats) {
      if (seat.room !== room) continue;
      const m = room.member(seat.memberId);
      const sock = nsp.sockets.get(sid);
      if (m) sock?.emit('state', room.view(m));
      else {
        seats.delete(sid);
        sock?.emit('gone', 'You were removed from that room.');
      }
    }
  };
  const newCode = () => {
    for (;;) {
      const c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(24)]).join('');
      if (!rooms.has(c)) return c;
    }
  };
  const presence = (room: CodeRoom) => {
    const here = new Set([...seats.values()].filter((s) => s.room === room).map((s) => s.memberId));
    for (const m of room.members) {
      if (m.connected && !here.has(m.id)) m.awaySince = Date.now();
      m.connected = here.has(m.id);
    }
    room.emptySince = here.size ? null : (room.emptySince ?? Date.now());
  };
  setInterval(() => {
    for (const [code, room] of rooms) {
      if (room.emptySince !== null && Date.now() - room.emptySince > EMPTY_ROOM_MS) {
        room.dispose();
        rooms.delete(code);
      } else if (room.emptySince === null && room.phase === 'play' && room.members.some((m) => !m.connected)) {
        const before = room.phase + room.round;
        room.checkRound();
        if (room.phase + room.round !== before) send(room);
      }
    }
  }, 5_000).unref();

  nsp.on('connection', (socket: Socket) => {
    const ip = clientIp(socket.handshake.headers, socket.handshake.address);
    const err = (text: string) => socket.emit('err', text);
    const sit = (room: CodeRoom, m: Member) => {
      const old = seats.get(socket.id);
      seats.set(socket.id, { room, memberId: m.id });
      if (old && old.room !== room) {
        presence(old.room);
        send(old.room);
      }
      socket.emit('joined', { code: room.code, token: m.token });
      presence(room);
      send(room);
    };
    socket.on('msg', (m: CodeMsg) => {
      try {
        if (!m || typeof m !== 'object') return;
        if (!allow(`cc|${socket.id}`, 40, 5_000) || (m.t === 'chat' && !allow(`ccchat|${socket.id}`, 8, 10_000))) return err('Slow down a little.');
        if (m.t === 'create' || m.t === 'solo' || m.t === 'join') {
          if (!allow(`ccnew|${ip}`, 20, 60_000)) return err('Too many tries. Wait a minute.');
          const device = typeof m.device === 'string' ? m.device.slice(0, 40) : null;
          const room = m.t === 'join' ? rooms.get(String(m.code ?? '').toUpperCase().trim()) : new CodeRoom(newCode(), m.t === 'solo');
          if (!room || (m.t === 'join' && room.solo)) return err('No room with that code.');
          const who = room.add(String(m.name ?? ''), m.avatar, device);
          if (typeof who === 'string') return err(who);
          rooms.set(room.code, room);
          if (m.t === 'solo') room.startSolo();
          return sit(room, who);
        }
        if (m.t === 'resume') {
          if (!allow(`ccres|${ip}`, 60, 60_000)) return err('Too many tries. Wait a minute.');
          const room = rooms.get(String(m.code ?? '').toUpperCase());
          const who = room?.members.find((x) => x.token === m.token);
          if (!room || !who) return socket.emit('gone', 'That room has closed. Start or join a new one.');
          return sit(room, who);
        }
        const seat = seats.get(socket.id);
        const me = seat?.room.member(seat.memberId);
        if (!seat || !me) return err('Join a room first.');
        if (m.t === 'leave') {
          seats.delete(socket.id);
          seat.room.say(`${me.name} left.`);
          seat.room.remove(me);
          presence(seat.room);
        } else {
          const e = seat.room.act(me, m);
          if (e) err(e);
        }
        send(seat.room);
      } catch (e) {
        console.error(e);
        err('Something went wrong on the server.');
      }
    });
    socket.on('disconnect', () => {
      const seat = seats.get(socket.id);
      seats.delete(socket.id);
      if (!seat) return;
      presence(seat.room);
      send(seat.room);
    });
  });

  return async function handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const up = url.pathname.match(/^\/upload\/crack\/([A-Z]{4})\/(k[a-f0-9]+)$/);
    if (up && req.method === 'POST') {
      const reply = (status: number, msg = '') => {
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: msg || undefined }));
        return true;
      };
      const room = rooms.get(up[1]);
      const me = room?.members.find((m) => m.imgKey === up[2]);
      const ready = () => !!room && !!me && room.keeperId === me.id && room.phase === 'lobby';
      if (!room || !me || !ready()) return reply(403, 'Only the person setting the code can add a photo, before the game starts.');
      if (url.searchParams.get('ok') !== '1') return reply(400, 'Tick the box about your photo first.');
      if (room.uploading) return reply(409, 'One photo at a time.');
      if (!allow(`ccup|${me.id}`, 20, 60_000)) return reply(429, 'Too many at once. Wait a moment.');
      room.uploading = true;
      try {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const c of req) {
          size += (c as Buffer).length;
          if (size > MAX_UPLOAD_BYTES) return reply(413, 'That photo is too big (15 MB at most).');
          chunks.push(c as Buffer);
        }
        const id = key('u');
        const bytes = Buffer.concat(chunks);
        if (!(await acceptUpload(id, bytes))) return reply(415, "That file isn't a photo we can read.");
        const small = await silhouetteSource(bytes);
        // the room may have moved on, or closed, while the photo was coming in
        if (!ready() || rooms.get(room.code) !== room || !room.member(me.id)) {
          dropUpload(id);
          return reply(409, 'Too late, the game moved on.');
        }
        room.dropPhoto();
        room.photo = { id: key('p'), src: { kind: 'upload', id }, ownerId: me.id, from: me.name, small };
        return reply(200);
      } finally {
        room.uploading = false;
        send(room);
      }
    }
    const im = url.pathname.match(/^\/img\/crack\/([A-Z]{4})\/(k[a-f0-9]+)\/([ptmf])\/(p[a-f0-9]+)\.webp$/);
    if (!im) return false;
    if (!allow(`img|${clientIp(req.headers, req.socket.remoteAddress)}`, 120, 10_000)) {
      res.writeHead(429).end();
      return true;
    }
    const room = rooms.get(im[1]);
    const out = room?.image(im[2], im[3], im[4], url.searchParams.get('s') === '1');
    if (!room || !out) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not yours to see.');
      return true;
    }
    if (out.seen) send(room);
    const body = await out.body;
    res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
    return true;
  };
}
