// The referee. Holds the whole game in memory and builds a filtered view for each client,
// so locks, hands, roles and stolen photos only reach the people allowed to see them.
import {
  LITE_BLURBS,
  LITE_ROUNDS,
  LITE_PHASE_SECONDS,
  LITE_MAX_PER_TIER,
  MAX_UPLOADS,
  LITE_GUEST_FACTOR,
  LITE_LOCK_SHARE,
  LITE_PICKY,
  LITE_FLOOR_POINTS,
  TRADE_COST,
  TRADE_BONUS,
  BRIEFING_MAX_SECONDS,
  TRADE_MAX_TIER,
  TRADE_HOST_SECONDS,
  type TradeView,
  type FeedItem,
  type RevealView,
  type RoomSetup,
  type HoleView,
  type Reward,
  COMMENTS_PER_PHOTO,
  type PhotoComment,
  GREEDY_ROLES,
  isGreedy,
  KEYHOLES_PER_PICK,
  LIFT_PICKS,
  type GreedyAct,
  AVATARS,
  FLOOR_KEYS,
  FLOOR_POINTS,
  GAGS,
  HAND_MAX,
  MASTER_MIN_PLAYERS,
  EXTRA_KEY_PER_HIDDEN_FLOOR,
  PARTING_LINES_PER_DAY,
  PHASE_INFO,
  ROLES,
  ROUNDS,
  SHAPES,
  SPEED_FACTOR,
  countKeys,
  emptyKeys,
  lockText,
  type Avatar,
  type Channel,
  type ChatMsg,
  type ClientMsg,
  type EndReveal,
  type GagId,
  type GameView,
  type KeyCount,
  type LiveTile,
  type MorningItem,
  type NightChoice,
  type Note,
  type KeyEvent,
  type DownloadRequest,
  type Phase,
  type Place,
  type PlayerView,
  type RoleId,
  type RoomStatus,
  type RoomView,
  type SaveAttempt,
  type Settings,
  type Shape,
  type Tally,
} from '../shared/types.ts';
import { DEFAULT_TIER_PHOTOS, LITE_TIER_PHOTOS, defaultSettings, houseFor, validateRooms } from './setup.ts';
import { dropUpload, teaserImage, uploadThumb, teaserLevel, viewImage, type PhotoSource } from './photos.ts';

export interface Player {
  id: string;
  token: string;
  name: string;
  avatar: Avatar;
  isBot: boolean;
  connected: boolean;
  role: RoleId | null;
  hand: Shape[];
  notebook: Note[];
  keyLog: KeyEvent[];
  facts: { round: number; roomId: string; shape: Shape; fits: boolean; exact?: number }[];
  peeks: { round: number; roomId: string; full: boolean }[];
  out: boolean;
  night: NightChoice | null;
  power: Place | string | null;
  lastGuard: string | null;
  volunteered: boolean | null;
  pickVote: string | null;
  doorVote: string | null;
  ready: boolean;
  partingLeft: number;
  collect: { roomId: string; keys: Shape[]; swipe?: boolean } | null;
  gact: GreedyAct | null;
  picks: number;
  lastJailed: string | null;
  botIndex: number;
  reward: Reward | null; // lite: last night's prize
  turnedToday: string | null; // lite: room where they turned today's key, or 'hold'
  banned: boolean;
  removed: boolean; // taken out by the host or the party leader while still inside (not voted out)
  imgKey: string; // lets this player's browser fetch the images made for them
  device: string | null; // the browser's own id, so a removed player can't simply rejoin
  ip: string | null;
}

export interface Room {
  id: string;
  floor: number;
  name: string;
  plate: string;
  photos: { id: string; hue: number; src: PhotoSource }[];
  gag: GagId;
  lock: KeyCount;
  status: RoomStatus;
  holder: null | 'wall' | 'stash' | 'pulled' | 'traded' | `p:${string}`;
  takenBy: string[];
  frame: number | null;
  lockRevealed: boolean;
  picked: number; // keyholes the Lockpicker has picked so far
  clues: { shape: Shape; count: number; fake?: boolean }[]; // public clues found in rooms below (some forged)
  holes: { shape: Shape | null; done: boolean; seen: boolean; jam?: boolean }[]; // lite: null takes any key; seen = shape public; jam = stuck until the tiers below are found
  known: Record<string, number[]>; // lite: which picky keyholes each player has seen
  piece: { idx: number; of: number } | null; // lite: this room holds one piece of a cut photo
  decoyHue: number;
  decoy: PhotoSource; // lite: the photo an empty door pretends to hold in its teaser
  teaserX: number; // lite: which part of the photo the teaser shows (0..1 across)
  tradeIn?: boolean; // lite: not a door; a photo the party got by trading others in
  worth?: number; // lite: a trade-in's points (what was given up, plus a bonus)
}

const rand = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const shuffle = <T>(a: T[]): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const uid = (p: string) => `${p}${Math.random().toString(36).slice(2, 9)}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const placeKey = (p: Place) => (p.kind === 'wall' ? 'wall' : p.roomId);

export function randomLock(floor: number, size = FLOOR_KEYS[floor - 1]): KeyCount {
  const n = size;
  // at least two shapes and no shape more than n-1 times, so research always matters
  for (;;) {
    const lock = emptyKeys();
    for (let i = 0; i < n; i++) lock[rand(SHAPES)]++;
    const used = SHAPES.filter((s) => lock[s] > 0).length;
    if ((used >= 2 || n < 2) && SHAPES.every((s) => lock[s] <= Math.max(2, n - 2))) return lock;
  }
}

export function covers(have: KeyCount, need: KeyCount) {
  return SHAPES.every((s) => have[s] >= need[s]);
}

function rolesFor(guests: number, mode: 'lite' | 'advanced' = 'advanced'): { greedy: RoleId[]; coop: RoleId[] } {
  if (mode === 'lite') {
    const greedy: RoleId[] = Array(guests >= 8 ? 2 : 1).fill('lockpicker');
    const specials: RoleId[] = ['locksmith', 'butler', 'locksmith', 'butler'];
    const coop: RoleId[] = Array.from({ length: guests - greedy.length }, (_, i) => (i < 2 || (i < 4 && guests >= 10 + 2 * (i - 2)) ? specials[i] : 'guest'));
    return { greedy, coop };
  }
  // Roles by party size (guess). Housekeeper, Confidant and Chaperone come later, so their seats are Guests.
  const greedies = guests >= 13 ? 3 : guests >= 6 ? 2 : 1;
  const collector = guests >= 9 ? 1 : 0;
  const greedy: RoleId[] = [...GREEDY_ROLES.slice(0, greedies), ...Array(collector).fill('collector')];
  const coopCount = guests - greedy.length;
  const specials: RoleId[] = ['locksmith', 'butler', 'nightowl'];
  if (guests >= 8) specials.push('eavesdropper');
  if (guests >= 13) specials.push('locksmith');
  const coop: RoleId[] = Array.from({ length: coopCount }, (_, i) => specials[i] ?? 'guest');
  return { greedy, coop };
}

/** the most guests one party holds */
export const MAX_GUESTS = 13;

export class Game {
  code: string;
  hostToken = uid('h');
  hostName: string;
  hostConnected = true;
  settings: Settings = defaultSettings();
  phase: Phase = 'lobby';
  round = 0;
  endsAt: number | null = null;
  /** In a guest-led party (bot homeowner) the player who opened it sets it up and starts it. */
  leaderId: string | null = null;
  paused = false;
  pausedLeft = 0;
  players: Player[] = [];
  rooms: Room[] = [];
  /** Set once the party is cleared away, so its bots and timers stop and the party can be freed. */
  disposed = false;
  chat: ChatMsg[] = [];
  bowl: { roomId: string | null; contributions: Map<string, Shape[]> } = { roomId: null, contributions: new Map() };
  bowlRoomTonight: string | null = null; // room whose bowl resolves next morning
  forgedTonight: { roomId: string; shape: Shape; count: number }[] = [];
  lockSizes: number[] = [...FLOOR_KEYS];
  /** Locks someone picked last night: everyone sees the scratches in the morning. */
  scratched: string[] = [];
  lastScratched: string[] = [];
  question: string | null = null;
  morning: MorningItem[] = [];
  morningRound = 0;
  live = new Map<string, LiveTile>();
  /** Who looked at what. opens/ms come from the player's browser; served is counted here, each time the full-size photo is sent to them. */
  viewLog = new Map<string, { playerId: string; photoId: string; opens: number; ms: number; openedAt: number | null; served: number; servedAt: number | null }>();
  saveAttempts: SaveAttempt[] = [];
  downloads: DownloadRequest[] = [];
  comments: PhotoComment[] = [];
  end: EndReveal | null = null;
  letInTonight = new Set<string>();
  /** What bots have said out loud at the table, so other bots can "listen". */
  botBowl: Map<Shape, number> | null = null;
  claims: { round: number; by: string; roomId: string; shape?: Shape; fits?: boolean; exact?: number; full?: boolean }[] = [];
  liftedTonight: string[] = [];
  /** Lite: public door moments, days in a row with a door opened, and tonight's public morning lines. */
  feed: FeedItem[] = [];
  openedToday = false;
  hostImgKey = uid('k');
  /** Devices and addresses the host removed: they can't rejoin this party. */
  bannedIds = new Set<string>();
  /** The host's own photos (pixels live in photos.ts memory only), each with the tier the host gave it. */
  uploads: { id: string; tier: number }[] = [];
  /** When the last person left this party, so the server can forget it. */
  emptySince: number | null = null;
  liteMorning: MorningItem[] = [];
  /** Lite: the last key reveal at the door of the day. */
  reveal: RevealView | null = null;
  justCompleted: string | null = null;
  /** Lite: tiers already found, so each one loosens the locks above it just once. */
  tiersDone = new Set<number>();
  /** Lite: today's trade-in (or one still waiting for the host's photo). */
  trade: {
    id: string;
    round: number;
    by: string;
    photoIds: string[];
    labels: string[];
    tier: number;
    votes: Map<string, boolean>;
    worth: number;
    status: TradeView['status'];
    roomId?: string;
    passedAt?: number;
    newPhotoId?: string;
  } | null = null;
  tradesDone = 0;
  /** Who paused the game, and the people asking to pause (or, while paused, to resume). */
  pausedBy: 'host' | 'party' | null = null;
  /**
   * The opening hold: the first night's clock waits until every person at the party is past their role card and
   * walkthrough, or the host (or party leader) starts the game. A safety cap ends it if someone never comes back.
   */
  briefing = false;
  briefed = new Set<string>();
  private briefLeft = 0;
  private briefTimer: NodeJS.Timeout | null = null;
  pauseVotes = new Set<string>();
  /** No person is hosting (a solo or guest-led party): the house fills trade-ins by itself. */
  botHost = false;
  private tradeTimer: NodeJS.Timeout | null = null;
  onTrade: () => void = () => {};
  private timer: NodeJS.Timeout | null = null;
  private autoTimer: NodeJS.Timeout | null = null;
  onChange: () => void = () => {};
  onPhase: (phase: Phase) => void = () => {};

  constructor(code: string, hostName: string) {
    this.code = code;
    this.hostName = hostName || 'The Homeowner';
  }

  // ---------- helpers ----------
  lite() {
    return this.settings.mode === 'lite';
  }
  maxRounds() {
    return this.lite() ? LITE_ROUNDS : ROUNDS;
  }
  masterRoom() {
    return this.rooms.find((r) => r.floor === 6 && r.name === 'Master bedroom') ?? [...this.rooms.filter((r) => r.floor === 6)].sort((a, b) => b.photos.length - a.photos.length)[0];
  }
  /** Lite: a tier counts as found once one of its photos is out of its locked rooms (whole), on either board. */
  tierFound(f: number) {
    const photoRooms = this.rooms.filter((r) => r.floor === f && r.photos.length);
    if (!photoRooms.length) return true;
    const ids = [...new Set(photoRooms.flatMap((r) => r.photos.map((ph) => ph.id)))];
    return ids.some((id) => this.rooms.filter((r) => r.photos.some((ph) => ph.id === id)).every((r) => r.status !== 'locked'));
  }
  /** Lite: tiers below the top with no photo found yet. */
  missingTiers() {
    return [1, 2, 3, 4, 5].filter((f) => !this.tierFound(f));
  }
  /** Lite: the master bedroom stays sealed until a photo from every tier below it has been found. Returns how many tiers are missing. */
  sealedFor(r: Room) {
    if (!this.lite() || r !== this.masterRoom()) return 0;
    return this.missingTiers().length;
  }
  /** Lite: keyholes one lockpick turns. Bigger parties have bigger locks, so picks grow with them. */
  pickPower() {
    if (!this.lite()) return KEYHOLES_PER_PICK;
    const h = this.players.length - rolesFor(this.players.length, 'lite').greedy.length;
    if (h <= 3) return 1; // tiny parties: one keyhole per lockpick
    return Math.max(KEYHOLES_PER_PICK, Math.ceil(h / 4));
  }
  /** Lite: lockpicks a Lockpicker starts with. A lone Lockpicker in a mid-sized party gets one more. */
  startPicks() {
    const n = this.players.length;
    return n >= 6 && rolesFor(n, 'lite').greedy.length === 1 ? 3 : 2;
  }
  holesLeft(r: Room) {
    return r.holes.filter((h) => !h.done).length;
  }
  liteLock(floor: number) {
    const size = this.lockSizes[floor - 1];
    const picky = Math.min(LITE_PICKY[floor - 1], size - 1);
    const holes: Room['holes'] = Array.from({ length: size }, (_, i) => ({ shape: i < picky ? rand(SHAPES) : null, done: false, seen: false }));
    shuffle(holes);
    // one jammed keyhole for each tier below (floors 2 to 5): it clicks free when that tier is found. Keys can't turn it.
    if (floor >= 2 && floor <= 5) for (let f = 1; f < floor; f++) holes.push({ shape: null, done: false, seen: false, jam: true });
    return holes;
  }
  /** Lite: keyholes a key could still turn (not jammed). */
  freeLeft(r: Room) {
    return r.holes.filter((h) => !h.done && !h.jam).length;
  }
  jamsLeft(r: Room) {
    return r.holes.filter((h) => !h.done && h.jam).length;
  }
  floorPoints(f: number) {
    return (this.lite() ? LITE_FLOOR_POINTS : FLOOR_POINTS)[f - 1];
  }
  pushFeed(kind: FeedItem['kind'], roomId: string, text: string) {
    this.feed.push({ id: uid('f'), kind, roomId, text, ts: Date.now() });
    if (this.feed.length > 30) this.feed.splice(0, this.feed.length - 30);
    this.sys(text, 'main', 'event');
  }
  /** Lite: how a lock stands, for near-miss lines like "2 of 3! One more Heart and it opens." */
  lockStatus(r: Room) {
    const done = r.holes.filter((h) => h.done).length;
    const left = r.holes.filter((h) => !h.done);
    const base = `${done} of ${r.holes.length}!`;
    const jams = left.filter((h) => h.jam).length;
    if (jams) return `${done} of ${r.holes.length} keyholes turned. ${plural(jams, 'jammed keyhole')} ${jams === 1 ? 'waits' : 'wait'} for the tiers below to be found.`;
    if (left.length === 1) {
      const h = left[0];
      return `${base} ${h.shape && h.seen ? `One more ${h.shape} and it opens.` : h.shape ? 'One picky keyhole left and it opens.' : 'One more key and it opens.'}`;
    }
    if (left.length === 2) return `${base} Just two more keys.`;
    return `${done} of ${r.holes.length} keyholes turned.`;
  }
  /** Lite: fill the best open keyhole for this key. Returns false if no keyhole takes it. */
  fillHole(r: Room, shape: Shape | 'any' | 'pick') {
    // jammed keyholes only give way to lockpicks
    const open = r.holes.filter((h) => !h.done && (shape === 'pick' || !h.jam));
    const h =
      shape === 'any' || shape === 'pick'
        ? open.find((x) => x.shape) ?? open[0]
        : open.find((x) => x.shape === shape) ?? open.find((x) => !x.shape);
    if (!h) return null;
    h.done = true;
    h.seen = true;
    h.jam = false;
    return h;
  }
  /** Lite: the party turned the last keyhole. */
  liteOpen(r: Room, how: string) {
    r.lockRevealed = true;
    if (!r.photos.length) {
      r.status = 'emptyOpened';
      this.pushFeed('open', r.id, `${how} The ${r.name} swings open on an empty room, and ${GAGS[r.gag].toLowerCase()}`);
      return;
    }
    r.status = 'opened';
    this.hangOnWall(r);
    this.openedToday = true;
    if (r.piece) {
      const g = this.pieceRooms(r.photos[0].id);
      const found = g.filter((x) => x.holder === 'wall' || x.holder === 'pulled').length;
      this.pushFeed('open', r.id, `${how} The ${r.name} opens: piece ${found} of ${r.piece.of} of a ${'★'.repeat(r.floor)} photo goes on the board.`);
      this.announceComplete(g);
    } else this.pushFeed('open', r.id, `${how} The ${r.name} bursts open! ${plural(r.photos.length, 'photo')} for the board.`);
  }
  /** Lite: say so when the last piece of a cut photo lands on the board. */
  announceComplete(g: Room[]) {
    if (!this.completeOn(g, (x) => x.holder === 'wall' || x.holder === 'pulled')) return false;
    this.sys(`The ${'★'.repeat(g[0].floor)} photo is complete! All ${g.length} pieces are on the board: +${this.bonus(g)} bonus points.`, 'main', 'event');
    this.justCompleted = g[0].photos[0].id;
    return true;
  }
  /** Lite: every night everyone gets a little prize. Rarer prizes are flashier. */
  giveReward(p: Player): MorningItem | null {
    const locked = this.rooms.filter((r) => r.status === 'locked' && r.holes.length && !this.sealedFor(r));
    const table: [Reward['kind'], number][] = [
      ['key', 45],
      ['hint', 24],
      ['keys', 18],
      ['lucky', 13],
    ];
    let roll = Math.random() * table.reduce((a, [, w]) => a + w, 0);
    let kind: Reward['kind'] = 'key';
    for (const [k, w] of table) if ((roll -= w) < 0) {
      kind = k;
      break;
    }
    if ((kind === 'key' || kind === 'keys') && p.hand.length >= HAND_MAX) kind = 'hint';
    const luckyRooms = locked.filter((r) => this.holesLeft(r) >= 2 && this.freeLeft(r) >= 1);
    if (kind === 'lucky' && !luckyRooms.length) kind = 'hint';
    const hintRooms = locked.filter((r) => r.holes.some((h, i) => h.shape && !h.done && !h.seen && !this.knowsHole(p, r, i)));
    if (kind === 'hint' && !hintRooms.length) kind = p.hand.length < HAND_MAX ? 'key' : 'lucky';
    if (kind === 'lucky' && !luckyRooms.length) return null;
    let text = '';
    let item: MorningItem | null = null;
    const rarity: Reward['rarity'] = kind === 'lucky' ? 'epic' : kind === 'keys' ? 'rare' : 'common';
    if (kind === 'key' || kind === 'keys') {
      const got: Shape[] = [];
      for (let i = 0; i < (kind === 'keys' ? 2 : 1); i++) {
        const sh = rand(SHAPES);
        if (this.giveKey(p, sh, HAND_MAX, 'a night-time prize')) got.push(sh);
      }
      text = got.length > 1 ? `Two keys! ${got.join(' and ')}.` : `A ${got[0]} key.`;
    } else if (kind === 'hint') {
      const r = rand(hintRooms);
      const i = this.peekHole(p, r);
      text = i === null ? `A whisper about the ${r.name}, but you knew it already.` : `A whisper: one picky keyhole of the ${r.name} takes a ${r.holes[i].shape}.`;
    } else if (kind === 'lucky') {
      const r = rand(luckyRooms);
      this.fillHole(r, 'any');
      text = `Lucky click! A keyhole of the ${r.name} lock turned for you.`;
      item = { kind: 'info', roomId: r.id, text: `Lucky click! A keyhole of the ${r.name} lock turned by itself, thanks to ${p.name}. ${this.lockStatus(r)}` };
    }
    p.reward = { round: this.round, kind, rarity, text };
    this.note(p, `Tonight's prize: ${text}`, 'good');
    return item;
  }
  knowsHole(p: Player, r: Room, i: number) {
    return (r.known[p.id] ?? []).includes(i);
  }
  /** Lite: a peek shows one picky keyhole. Different players tend to see different ones, so the party has to pool what they saw. */
  peekHole(p: Player, r: Room): number | null {
    const mine = r.known[p.id] ?? [];
    const cands = r.holes.map((h, i) => i).filter((i) => r.holes[i].shape && !r.holes[i].done && !r.holes[i].seen && !mine.includes(i));
    if (!cands.length) return null;
    const order = this.players.indexOf(p) + this.rooms.indexOf(r) + mine.length;
    const i = cands[order % cands.length];
    r.known[p.id] = [...mine, i];
    return i;
  }
  peekText(r: Room, i: number | null) {
    const picky = r.holes.filter((h) => h.shape).length;
    const base = `The ${r.name} lock has ${plural(r.holes.length, 'keyhole')}: ${picky} picky, the rest take any key.`;
    if (i === null) return `${base} You already know every picky keyhole you can see from here.`;
    return `${base} One picky keyhole takes a ${r.holes[i].shape}. Ask the others what they saw.`;
  }
  pickyText(r: Room) {
    const picky = r.holes.filter((h) => h.shape && !h.done).map((h) => h.shape!);
    const n = r.holes.length;
    return picky.length
      ? `the ${r.name} lock has ${plural(n, 'keyhole')}. ${picky.length === 1 ? `The picky one takes a ${picky[0]}` : `Its picky ones take ${picky.join(' and ')}`}; the rest take any key.`
      : `every keyhole left in the ${r.name} lock takes any key.`;
  }
  get party() {
    return this.players.filter((p) => !p.out);
  }
  player(id: string) {
    return this.players.find((p) => p.id === id);
  }
  room(id: string) {
    return this.rooms.find((r) => r.id === id);
  }
  tierName(floor: number) {
    return this.settings.tiers[floor - 1] || `Floor ${floor}`;
  }
  /** In the game everyone, host included, sees a tier only as stars; the names stay in the lobby setup. */
  tierLabel(floor: number, _isHost: boolean) {
    return '★'.repeat(floor);
  }
  /** Every floor is open from the start; height is paid for in extra keys instead. */
  openFloor() {
    return 6;
  }
  researchFloor() {
    return 6;
  }
  /** A floor counts as found once any of its photo rooms has been opened (by anyone), or if it holds no photos. */
  floorFound(f: number) {
    const photoRooms = this.rooms.filter((r) => r.floor === f && r.photos.length);
    return !photoRooms.length || photoRooms.some((r) => r.status === 'opened' || r.status === 'stolen' || r.holder === 'pulled');
  }
  /** Any-shape keys a lock needs on top of its shapes: one per lower floor with nothing found yet. */
  extraKeys(r: Room) {
    if (this.lite()) return 0;
    let n = 0;
    for (let f = 1; f < r.floor; f++) if (!this.floorFound(f)) n += EXTRA_KEY_PER_HIDDEN_FLOOR;
    // everyone turns one key, so a lock never needs more keys than there are honest players left
    const lockKeys = SHAPES.reduce((t, s) => t + r.lock[s], 0);
    return Math.max(0, Math.min(n, this.honestLeft() - lockKeys));
  }
  /** Players still at the party who are not Greedies or the Collector. */
  honestLeft() {
    return this.party.filter((p) => !isGreedy(p.role) && p.role !== 'collector').length;
  }
  /** Keys per lock, by floor, scaled to the party: each player turns one key, so small parties get small locks. */
  sizeLocks() {
    const n = this.players.length;
    if (this.lite()) {
      // locks grow steeply with the tier: about half the party's keys on the ground floor, two days' worth at the top
      const h = Math.max(2, n - rolesFor(n, 'lite').greedy.length);
      // a small party has few keys a day and little slack for a wrong one, so its locks are eased further
      const ease = h <= 4 ? 0.7 : h === 5 ? 0.8 : h === 6 ? 0.9 : 1;
      this.lockSizes = LITE_LOCK_SHARE.map((x, i) => Math.max(i === 5 ? 3 : 2, Math.round(h * x * ease)));
      return;
    }
    const honest = Math.max(2, n - rolesFor(n).greedy.length);
    const sizes = FLOOR_KEYS.slice(0, 5).map((k) => Math.max(2, Math.round((k * n) / 10)));
    sizes.push(Math.max(3, Math.floor(n / 2) + 1));
    this.lockSizes = sizes.map((s) => Math.min(s, honest));
  }
  /** Keyholes in a lock: the keys it takes, without the extra keys for unfound floors below. */
  keyholes(r: Room) {
    return this.keysNeeded(r);
  }
  lockSize(floor: number) {
    return this.lockSizes[floor - 1];
  }
  keysNeeded(r: Room) {
    if (this.lite()) return r.holes.length;
    return SHAPES.reduce((t, s) => t + r.lock[s], 0) + this.extraKeys(r);
  }
  /** Right shapes, and enough keys of fitting shapes to cover the extra keys too. Wrong shapes snap and count for nothing. */
  opensWith(have: KeyCount, r: Room) {
    return covers(have, r.lock) && SHAPES.reduce((t, s) => t + (r.lock[s] ? have[s] : 0), 0) >= this.keysNeeded(r);
  }
  /** Every room opened holds a note about a lock on the floor above. Public if the party opened it, private if a thief did. */
  findClue(r: Room, publicClue: boolean): string | null {
    for (let f = r.floor + 1; f <= 6; f++) {
      const targets = this.rooms.filter((x) => x.floor === f && x.status === 'locked' && x.clues.length < 4);
      if (!targets.length) continue;
      const t = rand(targets);
      const fresh = SHAPES.filter((s) => !t.clues.some((c) => c.shape === s));
      const shape = rand(fresh.length ? fresh : [...SHAPES]);
      const count = t.lock[shape];
      if (publicClue) {
        t.clues.push({ shape, count });
        this.claims.push({ round: this.round, by: 'house', roomId: t.id, shape, fits: count > 0, exact: count });
      }
      return `Inside the ${r.name} there's a note: "The ${t.name} lock takes ${count ? plural(count, shape) : `no ${shape}s`}."`;
    }
    return null;
  }
  /** What a Butler's guard covers: in a quick party a whole floor, otherwise one door (or the photo board). */
  guardKey(p: Place) {
    if (p.kind === 'wall') return 'wall';
    const r = this.lite() ? this.room(p.roomId) : null;
    return r ? `floor:${r.floor}` : p.roomId;
  }
  /** The main chat is quiet at night, except on the first night, when new players need to be able to ask. */
  chatOpen() {
    return this.isDay() || this.phase === 'lobby' || this.phase === 'ended' || (this.phase === 'night' && this.round === 1);
  }
  isDay() {
    return ['morning', 'talk', 'pick', 'bowl', 'plan'].includes(this.phase);
  }
  points(r: Room) {
    if (r.worth !== undefined) return r.photos.length ? r.worth : 0;
    return r.photos.length * this.floorPoints(r.floor); // points per photo (or per piece)
  }
  /** Lite: the rooms holding the pieces of one cut photo. */
  pieceRooms(photoId: string) {
    return this.rooms.filter((r) => r.piece && r.photos[0]?.id === photoId);
  }
  /** Lite: cut photos as groups of rooms. */
  pieceGroups() {
    const m = new Map<string, Room[]>();
    for (const r of this.rooms) if (r.piece) m.set(r.photos[0].id, [...(m.get(r.photos[0].id) ?? []), r]);
    return [...m.values()];
  }
  /** Bonus for a whole cut photo held together: as much again as its pieces. */
  bonus(group: Room[]) {
    return group.reduce((a, r) => a + this.points(r), 0);
  }
  completeOn(group: Room[], where: (r: Room) => boolean) {
    return group.length > 0 && group.every(where);
  }
  wallPoints() {
    const onWall = (r: Room) => r.holder === 'wall' || r.holder === 'pulled';
    const base = this.rooms.filter(onWall).reduce((a, r) => a + this.points(r), 0);
    return base + this.pieceGroups().filter((g) => this.completeOn(g, onWall)).reduce((a, g) => a + this.bonus(g), 0);
  }
  stashPoints() {
    const inStash = (r: Room) => r.holder === 'stash';
    const base = this.rooms.filter(inStash).reduce((a, r) => a + this.points(r), 0);
    return base + this.pieceGroups().filter((g) => this.completeOn(g, inStash)).reduce((a, g) => a + this.bonus(g), 0);
  }
  note(p: Player, text: string, tone: Note['tone'] = 'info', roomId?: string) {
    p.notebook.push({ round: this.round, text, tone, roomId });
  }
  sys(text: string, channel: Channel = 'main', kind?: ChatMsg['kind']) {
    this.pushChat({ id: uid('m'), channel, from: 'system', fromName: 'House', text, ts: Date.now(), kind });
  }
  pushChat(m: ChatMsg) {
    this.chat.push(m);
    if (this.chat.length > 600) this.chat.splice(0, this.chat.length - 600);
  }
  giveKey(p: Player, shape: Shape, cap = HAND_MAX, why = 'found') {
    if (p.hand.length >= cap) return false;
    p.hand.push(shape);
    this.logKeys(p, [shape], true, why);
    return true;
  }
  /** The game ends once the master bedroom (the top-floor room with the top tier's photos) is open. */
  masterOpen() {
    const m = this.rooms.find((r) => r.floor === 6 && r.name === 'Master bedroom') ?? [...this.rooms.filter((r) => r.floor === 6)].sort((a, b) => b.photos.length - a.photos.length)[0];
    return !!m && m.status !== 'locked';
  }
  /** The Lockpicker's lockpicks: kept apart from their keys. */
  givePick(p: Player, n: number, why: string) {
    for (let i = 0; i < n && p.picks < HAND_MAX; i++) {
      p.picks++;
      this.logKeys(p, ['Lockpick'], true, why);
    }
  }
  /** Keep each player's key history so the pockets tray can say where every key came from. */
  logKeys(p: Player, shapes: (Shape | 'Lockpick')[], gain: boolean, why: string) {
    for (const shape of shapes) p.keyLog.push({ round: this.round, shape, gain, why });
    if (p.keyLog.length > 60) p.keyLog.splice(0, p.keyLog.length - 60);
  }
  takeKeys(hand: Shape[], keys: Shape[]): boolean {
    const copy = [...hand];
    for (const k of keys) {
      const i = copy.indexOf(k);
      if (i < 0) return false;
      copy.splice(i, 1);
    }
    hand.splice(0, hand.length, ...copy);
    return true;
  }
  /** The Greedy whose pocket holds a stashed room's photos: the last one who took it. */
  pocketOf(r: Room): string | null {
    return r.holder === 'stash' ? r.takenBy[r.takenBy.length - 1] ?? null : null;
  }
  hangOnWall(r: Room) {
    r.holder = 'wall';
    if (r.frame === null) {
      const used = new Set(this.rooms.map((x) => x.frame).filter((f) => f !== null));
      for (let i = 0; i < 24; i++)
        if (!used.has(i)) {
          r.frame = i;
          break;
        }
    }
  }
  changed() {
    this.onChange();
  }
  /** Stop every timer, so a forgotten party leaves nothing running. */
  dispose() {
    this.disposed = true;
    for (const u of this.uploads) dropUpload(u.id);
    this.uploads = [];
    if (this.timer) clearTimeout(this.timer);
    if (this.autoTimer) clearTimeout(this.autoTimer);
    if (this.tradeTimer) clearTimeout(this.tradeTimer);
    if (this.briefTimer) clearTimeout(this.briefTimer);
    this.timer = this.autoTimer = this.tradeTimer = this.briefTimer = null;
    this.onChange = () => {};
    this.onTrade = () => {};
    this.onPhase = () => {};
  }

  // ---------- the opening hold ----------
  /** The people the hold waits for: real players who are connected and haven't finished their walkthrough. */
  briefingWaiting() {
    return this.players.filter((p) => !p.isBot && !p.banned && p.connected && !this.briefed.has(p.id));
  }
  private startBriefing() {
    this.briefed.clear();
    if (!this.players.some((p) => !p.isBot && !p.banned)) return; // bots need no walkthrough
    this.briefing = true;
    if (this.briefTimer) clearTimeout(this.briefTimer);
    this.briefTimer = setTimeout(() => this.endBriefing('The wait ran out.'), BRIEFING_MAX_SECONDS * 1000);
  }
  checkBriefing() {
    if (this.briefing && !this.briefingWaiting().length && this.players.some((p) => !p.isBot && p.connected)) this.endBriefing('Everyone is ready.');
  }
  /** Start the first night's clock. */
  endBriefing(why: string) {
    if (!this.briefing) return;
    this.briefing = false;
    if (this.briefTimer) clearTimeout(this.briefTimer);
    this.briefTimer = null;
    if (this.phase === 'night' && this.briefLeft > 0) {
      this.endsAt = Date.now() + this.briefLeft;
      if (!this.paused) this.timer = setTimeout(() => this.advance(), this.briefLeft);
      else this.pausedLeft = this.briefLeft;
    }
    this.briefLeft = 0;
    if (this.phase !== 'ended') this.sys(`${why} Night 1 begins.`, 'main', 'event');
    this.checkAllReady();
    this.changed();
  }

  // ---------- pause by vote ----------
  /** The real people still at the party: bots never block a pause. */
  pauseVoters() {
    return this.party.filter((p) => !p.isBot);
  }
  pauseNeed() {
    return Math.floor(this.pauseVoters().length / 2) + 1;
  }
  /** A player asks to pause (or, while paused, to resume). A majority of the people at the party flips it. Tap again to take it back. */
  private votePause(p: Player): string | null {
    if (this.phase === 'lobby' || this.phase === 'ended' || this.phase === 'volunteer') return 'Nothing to pause right now.';
    if (p.out || p.isBot) return 'Only guests still at the party can vote.';
    if (this.pauseVotes.has(p.id)) this.pauseVotes.delete(p.id);
    else this.pauseVotes.add(p.id);
    const voters = this.pauseVoters();
    const n = voters.filter((q) => this.pauseVotes.has(q.id)).length;
    if (n >= this.pauseNeed()) {
      const to = !this.paused;
      this.pauseVotes.clear();
      this.pausedBy = to ? 'party' : null;
      this.sys(to ? 'The party voted to pause the game.' : 'The party voted to play on.', 'main', 'event');
      this.setPaused(to);
    } else if (this.pauseVotes.has(p.id)) this.sys(`${p.name} asks to ${this.paused ? 'resume' : 'pause'} the game (${n} of ${this.pauseNeed()}).`, 'main', 'event');
    return null;
  }

  // ---------- tiers and trade-ins (lite) ----------
  /**
   * Lite: a newly found tier frees one jammed keyhole in every lock above it, shows the party one picky keyhole on
   * the floor just above (a note left in the room), and gives everyone a key.
   */
  updateTiers(silent = false) {
    if (!this.lite()) return;
    for (let f = 1; f <= 5; f++) {
      if (this.tiersDone.has(f) || !this.tierFound(f)) continue;
      this.tiersDone.add(f);
      let freed = 0;
      for (const r of this.rooms.filter((x) => x.status === 'locked' && x.floor > f)) {
        const j = r.holes.find((h) => h.jam && !h.done);
        if (!j) continue;
        j.done = true;
        j.jam = false;
        j.seen = true;
        freed++;
      }
      if (silent) continue;
      const hints: string[] = [];
      for (const r of this.rooms.filter((x) => x.status === 'locked' && x.floor === f + 1)) {
        const h = r.holes.find((x) => x.shape && !x.done && !x.seen);
        if (!h) continue;
        h.seen = true;
        hints.push(`the ${r.name} takes a ${h.shape}`);
      }
      for (const p of this.party) this.giveKey(p, rand(SHAPES), HAND_MAX, `the ${'★'.repeat(f)} tier was found`);
      this.sys(
        `${'★'.repeat(f)} found! ${freed ? `Every lock above loosens: ${plural(freed, 'jammed keyhole')} clicked free. ` : ''}${hints.length ? `A note in the room says ${hints.length > 1 ? `${hints.slice(0, -1).join(', ')} and ${hints[hints.length - 1]}` : hints[0]}. ` : ''}Everyone finds a key.`,
        'main',
        'event',
      );
    }
  }
  /** Lite: whole photos on the guest board that could be traded in (a cut photo only once complete), below the top tiers. */
  tradeable() {
    const out: { photoId: string; floor: number; label: string }[] = [];
    const seen = new Set<string>();
    for (const r of this.rooms) {
      if (r.holder !== 'wall' || !r.photos.length || r.floor >= TRADE_MAX_TIER) continue;
      for (const ph of r.photos) {
        if (seen.has(ph.id)) continue;
        seen.add(ph.id);
        const rooms = this.rooms.filter((x) => x.photos.some((q) => q.id === ph.id));
        if (rooms.every((x) => x.holder === 'wall')) out.push({ photoId: ph.id, floor: r.floor, label: `${r.tradeIn ? 'Trade-in' : rooms.map((x) => x.name).join(' + ')} ${'★'.repeat(r.floor)}` });
      }
    }
    return out;
  }
  canTrade() {
    if (!this.lite() || !['morning', 'pick', 'plan'].includes(this.phase)) return false;
    const t = this.trade;
    if (t && (t.status === 'voting' || t.status === 'waiting' || (t.status === 'done' && t.round === this.round))) return false;
    return this.tradeable().length >= TRADE_COST;
  }
  private proposeTrade(p: Player, ids: string[]): string | null {
    if (!this.lite()) return 'Not in this game.';
    if (p.out) return 'You are on the porch.';
    if (!['morning', 'pick', 'plan'].includes(this.phase)) return 'Trade-ins are put to the party by day.';
    const t = this.trade;
    if (t && (t.status === 'voting' || t.status === 'waiting')) return 'A trade-in is already on the table.';
    if (t && t.status === 'done' && t.round === this.round) return 'The party already traded today. Try again tomorrow.';
    const uniq = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
    if (uniq.length !== TRADE_COST) return `Pick ${TRADE_COST} photos from the board to trade in.`;
    const all = this.tradeable();
    const pick = uniq.map((id) => all.find((x) => x.photoId === id));
    if (pick.some((x) => !x)) return `Only whole photos on the guest board below ${'★'.repeat(TRADE_MAX_TIER)} can be traded in.`;
    const tier = Math.min(TRADE_MAX_TIER, Math.max(...pick.map((x) => x!.floor)) + 1);
    const labels = pick.map((x) => x!.label);
    const worth = this.tradeWorth(uniq, tier);
    this.trade = { id: uid('t'), round: this.round, by: p.id, photoIds: uniq, labels, tier, votes: new Map([[p.id, true]]), worth, status: 'voting' };
    this.sys(`${p.name} proposes a trade-in: give up ${labels.join(' and ')} for a brand-new ${'★'.repeat(tier)} photo from the host, worth ${plural(worth, 'point')}. Vote yes or no on the photo board.`, 'main', 'event');
    this.checkTrade();
    this.onTrade();
    return null;
  }
  private voteTrade(p: Player, yes: boolean): string | null {
    const t = this.trade;
    if (!t || t.status !== 'voting') return 'There is no trade-in to vote on.';
    if (p.out) return 'You are on the porch.';
    t.votes.set(p.id, !!yes);
    this.checkTrade();
    return null;
  }
  /**
   * What a trade-in's new photo is worth: every point the party gives up (piece bonuses included), plus the new
   * tier's points (TRADE_BONUS). So a trade always leaves the guest board ahead.
   */
  tradeWorth(photoIds: string[], tier: number) {
    const rooms = this.rooms.filter((r) => r.photos.some((ph) => photoIds.includes(ph.id)));
    const given = rooms.reduce((a, r) => a + this.points(r), 0) + this.pieceGroups().filter((g) => g.every((r) => rooms.includes(r))).reduce((a, g) => a + this.bonus(g), 0);
    return Math.max(this.floorPoints(tier), given + Math.ceil(this.floorPoints(tier) * TRADE_BONUS));
  }
  tradeNeed() {
    return Math.floor(this.party.length / 2) + 1;
  }
  /** Pass the trade-in once most of the party says yes; drop it once that can't happen. */
  checkTrade() {
    const t = this.trade;
    if (!t || t.status !== 'voting') return;
    const party = this.party;
    const need = this.tradeNeed();
    const yes = party.filter((q) => t.votes.get(q.id) === true).length;
    const no = party.filter((q) => t.votes.get(q.id) === false).length;
    const all = this.tradeable();
    if (t.photoIds.some((id) => !all.some((x) => x.photoId === id))) {
      t.status = 'failed';
      this.sys('The trade-in is off: one of its photos left the board.', 'main', 'event');
    } else if (yes >= need) this.passTrade();
    else if (no > party.length - need) {
      t.status = 'failed';
      this.sys(`The party voted the trade-in down (${yes} yes, ${no} no). Nothing was traded.`, 'main', 'event');
    }
  }
  private passTrade() {
    const t = this.trade!;
    t.status = 'waiting';
    t.passedAt = Date.now();
    t.worth = this.tradeWorth(t.photoIds, t.tier); // the board as it stands now
    for (const id of t.photoIds)
      for (const r of this.rooms.filter((x) => x.photos.some((q) => q.id === id))) {
        r.holder = 'traded';
        r.frame = null; // off the board; its frame is free for the new photo
      }
    const nr: Room = {
      id: uid('tr'),
      floor: t.tier,
      name: `Trade-in ${'★'.repeat(t.tier)}`,
      plate: '',
      photos: [],
      gag: 'clown',
      lock: emptyKeys(),
      status: 'opened',
      holder: null,
      takenBy: [],
      frame: null,
      lockRevealed: true,
      picked: 0,
      clues: [],
      holes: [],
      known: {},
      piece: null,
      decoyHue: 0,
      decoy: { kind: 'fake', tier: t.tier, variant: 0 },
      teaserX: 0.5,
      tradeIn: true,
      worth: t.worth,
    };
    this.rooms.push(nr);
    t.roomId = nr.id;
    this.tradesDone++;
    this.sys(`Trade-in agreed! ${t.labels.join(' and ')} leave the board. ${this.botHost ? 'A' : 'The host is adding a'} brand-new ${'★'.repeat(t.tier)} photo${this.botHost ? ' arrives' : ''}.`, 'main', 'event');
    if (this.botHost) this.fillTrade(t.id, this.spareFor(t.tier)?.id ?? null);
    else {
      if (this.tradeTimer) clearTimeout(this.tradeTimer);
      this.tradeTimer = setTimeout(() => {
        this.tradeTimer = null;
        if (this.trade?.id === t.id && t.status === 'waiting') {
          this.fillTrade(t.id, this.spareFor(t.tier)?.id ?? null);
          this.changed();
        }
      }, TRADE_HOST_SECONDS * 1000);
    }
  }
  /** The host's photos not used anywhere in the house yet, for a tier. */
  spares(tier: number) {
    const used = new Set(this.rooms.flatMap((r) => r.photos.map((ph) => (ph.src.kind === 'upload' ? ph.src.id : ''))));
    return this.uploads.filter((u) => u.tier === tier && !used.has(u.id));
  }
  spareFor(tier: number) {
    return this.spares(tier)[0] ?? null;
  }
  /** Put the traded-for photo on the board: one of the host's photos, or a placeholder. */
  fillTrade(id: string, uploadId: string | null): string | null {
    const t = this.trade;
    if (!t || t.id !== id || t.status !== 'waiting') return 'That trade-in is already done.';
    if (uploadId && !this.uploads.some((u) => u.id === uploadId)) return 'That photo is not one of yours.';
    const nr = this.room(t.roomId!);
    if (!nr) return 'That trade-in is gone.';
    const src: PhotoSource = uploadId ? { kind: 'upload', id: uploadId } : { kind: 'fake', tier: t.tier, variant: 30 + this.tradesDone };
    nr.photos = [{ id: uid('ph'), hue: Math.floor(Math.random() * 360), src }];
    this.hangOnWall(nr);
    t.status = 'done';
    t.newPhotoId = nr.photos[0].id;
    if (this.tradeTimer) clearTimeout(this.tradeTimer);
    this.tradeTimer = null;
    this.pushFeed('open', nr.id, `Trade-in delivered! A brand-new ${'★'.repeat(t.tier)} photo goes on the board.`);
    this.updateTiers();
    return null;
  }
  /** The host uploaded a photo for the trade-in during the game. */
  addTradeUpload(tradeId: string, uploadId: string): boolean {
    const t = this.trade;
    if (!t || t.id !== tradeId || t.status !== 'waiting') return false;
    this.uploads.push({ id: uploadId, tier: t.tier });
    return this.fillTrade(tradeId, uploadId) === null;
  }
  tradeView(): TradeView | null {
    const t = this.trade;
    if (!t) return null;
    const party = this.party;
    return {
      id: t.id,
      round: t.round,
      by: this.player(t.by)?.name ?? '?',
      photoIds: t.photoIds,
      labels: t.labels,
      tier: t.tier,
      worth: t.worth,
      yes: party.filter((q) => t.votes.get(q.id) === true).map((q) => q.name),
      no: party.filter((q) => t.votes.get(q.id) === false).map((q) => q.name),
      need: this.tradeNeed(),
      status: t.status,
      newPhotoId: t.newPhotoId,
    };
  }

  // ---------- lobby ----------
  addPlayer(name: string, avatar: Avatar | null, isBot = false, who: { device?: string | null; ip?: string | null } = {}): Player | string {
    if (this.phase !== 'lobby') return 'The party has already started.';
    if (who.device && this.bannedIds.has(`d:${who.device}`)) return 'The host removed you from this party.';
    if (this.players.length >= MAX_GUESTS) return `The house is full (${MAX_GUESTS} guests).`;
    const clean = name.trim().slice(0, 18) || 'Guest';
    let finalName = clean;
    let n = 2;
    while (this.players.some((p) => p.name.toLowerCase() === finalName.toLowerCase()) || finalName === this.hostName)
      finalName = `${clean} ${n++}`;
    const taken = new Set(this.players.map((p) => p.avatar));
    const av = avatar && (AVATARS as readonly string[]).includes(avatar) && !taken.has(avatar) ? avatar : AVATARS.find((a) => !taken.has(a)) ?? rand(AVATARS);
    const p: Player = {
      id: uid('p'),
      token: uid('t'),
      name: finalName,
      avatar: av,
      isBot,
      connected: true,
      role: null,
      hand: [],
      notebook: [],
      keyLog: [],
      facts: [],
      peeks: [],
      out: false,
      night: null,
      power: null,
      lastGuard: null,
      volunteered: null,
      pickVote: null,
      doorVote: null,
      ready: false,
      partingLeft: PARTING_LINES_PER_DAY,
      collect: null,
      gact: null,
      picks: 0,
      lastJailed: null,
      reward: null,
      turnedToday: null,
      banned: false,
      removed: false,
      imgKey: uid('k'),
      device: who.device ?? null,
      ip: who.ip ?? null,
      botIndex: this.players.filter((x) => x.isBot).length,
    };
    this.players.push(p);
    this.changed();
    return p;
  }

  setSettings(s: Partial<Settings>) {
    if (this.phase !== 'lobby') return;
    if (s.tiers && s.tiers.length === 6) this.settings.tiers = s.tiers.map((t, i) => t.slice(0, 24) || this.settings.tiers[i]);
    if (s.speed) this.settings.speed = s.speed;
    if (typeof s.keysPerDay === 'number') this.settings.keysPerDay = Math.max(1, Math.min(3, Math.round(s.keysPerDay)));
    if (typeof s.rating === 'string') this.settings.rating = s.rating.slice(0, 80);
    if ((s.mode === 'lite' || s.mode === 'advanced') && s.mode !== this.settings.mode) {
      this.settings.mode = s.mode;
      this.settings.tierPhotos = [...(s.mode === 'lite' ? LITE_TIER_PHOTOS : DEFAULT_TIER_PHOTOS)];
      this.settings.rooms = houseFor(s.mode, this.settings.tierPhotos);
      this.settings.photoCount = this.settings.tierPhotos.reduce((a, b) => a + b, 0);
      this.houseFromUploads(); // the host's photos keep their tiers in the new house
    }
    if (s.rooms) {
      this.settings.rooms = s.rooms.map((r) => ({
        ...r,
        name: r.name.slice(0, 24) || 'Room',
        plate: r.plate.slice(0, 32) || 'Mystery',
        photos: Math.max(0, Math.min(r.floor === 6 ? 10 : 3, Math.round(r.photos))),
      }));
      this.settings.photoCount = this.settings.rooms.reduce((a, r) => a + r.photos, 0);
      this.settings.tierPhotos = [1, 2, 3, 4, 5, 6].map((f) => this.settings.rooms.filter((r) => r.floor === f).reduce((a, r) => a + r.photos, 0));
    }
    this.changed();
  }

  /** How many of the host's photos each tier holds, capped to what the house can show. */
  uploadCounts() {
    return [1, 2, 3, 4, 5, 6].map((f) => {
      const n = this.uploads.filter((u) => u.tier === f).length;
      return this.lite() && f < 6 ? Math.min(LITE_MAX_PER_TIER, n) : Math.min(10, n);
    });
  }
  /** Rebuild the house around the host's photos. A tier with none yet keeps one placeholder, so every floor has a photo. */
  houseFromUploads() {
    if (!this.uploads.length) return;
    this.regenHouse(this.uploadCounts().map((n) => n || 1));
  }
  addUpload(id: string, tier: number) {
    if (this.phase !== 'lobby' || this.uploads.length >= MAX_UPLOADS) return false;
    this.uploads.push({ id, tier: Math.max(1, Math.min(6, Math.round(tier) || 1)) });
    this.houseFromUploads();
    return true;
  }

  regenHouse(tierPhotos: number[]) {
    if (this.phase !== 'lobby') return;
    this.settings.tierPhotos = [0, 1, 2, 3, 4, 5].map((i) => Math.max(0, Math.min(10, Math.round(tierPhotos[i] ?? 0))));
    this.settings.rooms = houseFor(this.settings.mode, this.settings.tierPhotos);
    this.settings.photoCount = this.settings.rooms.reduce((a, r) => a + r.photos, 0);
    this.changed();
  }

  start(): string | null {
    if (this.phase !== 'lobby') return 'Already started.';
    if (this.players.length < 5) return 'You need at least 5 guests (add bots to fill seats).';
    const err = validateRooms(this.settings.rooms, this.settings.mode);
    if (err) return err;
    const gags = Object.keys(GAGS) as GagId[];
    this.sizeLocks();
    const groups = new Map<string, { id: string; hue: number; src: PhotoSource }>();
    // placeholder photos: each tier gets its own run of fake snapshots; empty doors borrow a decoy from the same tier
    const used = [0, 0, 0, 0, 0, 0, 0];
    // the host's photos go first, shuffled within their tier; placeholders fill any gaps
    const mine = [1, 2, 3, 4, 5, 6].map((f) => shuffle(this.uploads.filter((u) => u.tier === f).map((u) => u.id)));
    const fake = (floor: number): PhotoSource => {
      const id = mine[floor - 1].shift();
      return id ? { kind: 'upload', id } : { kind: 'fake', tier: floor, variant: used[floor]++ };
    };
    // an empty door's teaser is a slice of another photo from its tier, so it looks like the rest
    const decoyFor = (floor: number): PhotoSource => {
      const pool = this.uploads.filter((u) => u.tier === floor);
      return pool.length ? { kind: 'upload', id: rand(pool).id } : { kind: 'fake', tier: floor, variant: 20 + Math.floor(Math.random() * 6) };
    };
    const one = (floor: number) => ({ id: uid('ph'), hue: Math.floor(Math.random() * 360), src: fake(floor) });
    const photoFor = (r: RoomSetup) => {
      if (!r.piece || !this.lite()) return Array.from({ length: r.photos }, () => one(r.floor));
      if (!groups.has(r.piece.group)) groups.set(r.piece.group, one(r.floor));
      return [groups.get(r.piece.group)!];
    };
    this.rooms = this.settings.rooms.map((r) => ({
      id: r.id,
      floor: r.floor,
      name: r.name,
      plate: r.plate,
      photos: photoFor(r),
      piece: this.lite() && r.piece ? { idx: r.piece.idx, of: r.piece.of } : null,
      decoyHue: Math.floor(Math.random() * 360),
      decoy: decoyFor(r.floor),
      teaserX: r.piece ? (r.piece.idx + 0.5) / r.piece.of : 0.25 + Math.random() * 0.5,
      gag: r.gag === 'random' ? rand(gags) : r.gag,
      lock: randomLock(r.floor, this.lockSizes[r.floor - 1]),
      status: 'locked',
      holder: null,
      takenBy: [],
      frame: null,
      lockRevealed: false,
      picked: 0,
      clues: [],
      holes: this.lite() ? this.liteLock(r.floor) : [],
      known: {},
    }));
    this.tiersDone = new Set();
    this.trade = null;
    this.updateTiers(true);
    this.sys(this.lite() ? `The set is locked. ${plural(this.rooms.length, 'door')}; every floor below the top has empty doors.` : `The set is locked. ${plural(this.rooms.length, 'door')} on six floors. Some rooms are empty.`);
    this.beginPhase('volunteer');
    return null;
  }

  private assignRoles() {
    const guests = this.players;
    const { greedy, coop } = rolesFor(guests.length, this.settings.mode);
    const shuffled = [...guests].sort(() => Math.random() - 0.5);
    const yes = shuffled.filter((p) => p.volunteered);
    const no = shuffled.filter((p) => !p.volunteered);
    const greedyPlayers = [...yes, ...no].slice(0, greedy.length);
    const greedyRoles = [...greedy].sort(() => Math.random() - 0.5);
    greedyPlayers.forEach((p, i) => (p.role = greedyRoles[i]));
    const rest = shuffled.filter((p) => !greedyPlayers.includes(p));
    const coopRoles = [...coop].sort(() => Math.random() - 0.5);
    rest.forEach((p, i) => (p.role = coopRoles[i] ?? 'guest'));
    for (const p of this.players) {
      p.hand = [];
      p.picks = 0;
      for (let i = 0; i < 2; i++) this.giveKey(p, rand(SHAPES), HAND_MAX, 'dealt at the door');
      if (p.role === 'lockpicker') this.givePick(p, this.lite() ? this.startPicks() : 3, 'dealt at the door');
      this.note(p, `You are the ${ROLES[p.role!].name}. ${(this.lite() && LITE_BLURBS[p.role!]) || ROLES[p.role!].blurb}`, 'info');
      if (isGreedy(p.role)) {
        const mates = this.players.filter((q) => isGreedy(q.role) && q !== p).map((q) => `${q.name} (${ROLES[q.role!].name})`);
        this.note(p, mates.length ? `Your fellow Greedies: ${mates.join(', ')}.` : 'You are the only Greedy.', 'info');
      }
    }
    this.sys(`Roles are dealt. In play: ${this.rolesInPlay().map((r) => ROLES[r].name).join(', ')}.`);
  }

  rolesInPlay(): RoleId[] {
    return this.players
      .map((p) => p.role)
      .filter((r): r is RoleId => !!r)
      .sort();
  }

  // ---------- phases ----------
  beginPhase(phase: Phase) {
    this.phase = phase;
    if (this.timer) clearTimeout(this.timer);
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.timer = null;
    for (const p of this.players) p.ready = false;
    // every phase has a clock; when it runs out the game moves on by itself (and sooner, once everyone is done)
    const base = this.lite() && phase !== 'volunteer' ? (LITE_PHASE_SECONDS[phase] ?? 0) : PHASE_INFO[phase].seconds;
    const secs = base * SPEED_FACTOR[this.settings.speed];
    if (phase === 'ended' || phase === 'lobby' || secs <= 0) this.endsAt = null;
    else {
      const ms = Math.max(5, secs) * 1000;
      if (this.briefing) {
        // held: the clock starts when the walkthroughs are done
        this.endsAt = null;
        this.briefLeft = ms;
      } else {
        this.endsAt = Date.now() + ms;
        if (!this.paused) this.timer = setTimeout(() => this.advance(), ms);
        else this.pausedLeft = ms;
      }
    }
    if (phase === 'night' && this.trade) {
      if (this.trade.status === 'voting') {
        this.trade.status = 'failed';
        this.sys('The trade-in vote ran out at nightfall. Nothing was traded.', 'main', 'event');
      }
      if (this.trade.status !== 'waiting') this.trade = null;
    }
    if (phase === 'night') {
      for (const p of this.players) {
        p.night = null;
        p.collect = null;
        p.power = null;
        p.gact = null;
      }
      this.sys(!this.lite() && this.round >= this.maxRounds() ? 'The last night falls. The main chat goes quiet.' : this.round === 1 ? 'Night 1 falls. The main chat stays open tonight, so ask if you are not sure what to do. From night 2 it goes quiet.' : `Night ${this.round} falls. The main chat goes quiet.`);
    }
    if (phase === 'talk') {
      for (const p of this.players) p.partingLeft = PARTING_LINES_PER_DAY;
    }
    if (phase === (this.lite() ? 'morning' : 'pick')) for (const p of this.players) p.pickVote = null;
    if (phase === 'pick' && this.lite()) {
      for (const p of this.players) p.turnedToday = null;
      this.openedToday = false;
    }
    if (phase === 'plan') for (const p of this.players) p.doorVote = null;
    if (phase === 'bowl') this.botBowl = null;
    if (phase === 'bowl') this.sys(`Everyone gathers at the ${this.room(this.bowl.roomId!)?.name} door. Turn your keys in the lock, in secret.`);
    this.onPhase(phase);
    this.changed();
  }

  advance() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    switch (this.phase) {
      case 'volunteer':
        this.assignRoles();
        this.round = 1;
        this.startBriefing();
        this.beginPhase('night');
        break;
      case 'night':
        this.resolveNight();
        this.beginPhase('morning');
        break;
      case 'morning':
        if (this.lite()) {
          if (this.masterOpen()) {
            this.sys('The master bedroom is open! The party is over: time to count the photos.');
            this.finish();
          } else if (!this.rooms.some((r) => r.status === 'locked' && r.photos.length && r.holder !== 'pulled')) this.finish();
          else {
            this.chooseDoorOfDay();
            this.beginPhase('pick');
          }
          break;
        }
        if (this.masterOpen()) {
          this.sys('The master bedroom is open! The party is over: time to count the photos.');
          this.finish();
        } else if (this.round >= this.maxRounds() || !this.rooms.some((r) => r.status === 'locked' && r.photos.length && r.holder !== 'pulled')) {
          this.finish();
        } else this.beginPhase('talk');
        break;
      case 'talk':
        this.beginPhase('pick');
        break;
      case 'pick':
        if (this.lite()) {
          this.revealDoorOfDay();
          this.updateTiers();
          if (this.masterOpen()) {
            this.sys('The master bedroom is open! The party is over: time to count the photos.');
            this.finish();
          } else if (!this.rooms.some((r) => r.status === 'locked' && r.photos.length && r.holder !== 'pulled')) this.finish();
          else this.beginPhase('plan');
          break;
        }
        this.resolvePick();
        if (this.bowl.roomId) this.beginPhase('bowl');
        else this.beginPhase('plan');
        break;
      case 'bowl':
        this.beginPhase('plan');
        break;
      case 'plan':
        this.resolveDoor();
        if ((this.phase as Phase) === 'ended') return;
        this.round++;
        this.beginPhase('night');
        break;
      default:
        break;
    }
  }

  setPaused(paused: boolean) {
    if (paused === this.paused || !this.endsAt) {
      this.paused = paused;
      this.changed();
      return;
    }
    this.paused = paused;
    if (paused) {
      this.pausedLeft = Math.max(1000, this.endsAt - Date.now());
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
    } else {
      this.endsAt = Date.now() + this.pausedLeft;
      this.timer = setTimeout(() => this.advance(), this.pausedLeft);
    }
    this.changed();
  }

  /** Move on once everyone still at the party (and still connected) has acted. */
  checkAllReady() {
    if (this.autoTimer) clearTimeout(this.autoTimer);
    if (this.briefing) return void this.checkBriefing(); // nothing moves until the walkthroughs are done
    const ph = this.phase;
    if (!['volunteer', 'night', 'morning', 'talk', 'pick', 'bowl', 'plan'].includes(ph)) return;
    const who = (ph === 'volunteer' ? this.players : this.party).filter((p) => p.isBot || p.connected);
    if (!who.length) return; // nobody here: wait for them to come back
    if (who.every((p) => p.ready)) {
      this.autoTimer = setTimeout(() => {
        if (this.phase === ph && !this.paused) this.advance();
      }, 1200);
      return;
    }
  }

  // ---------- night ----------
  private resolveNight() {
    if (this.lite()) return this.resolveNightLite();
    const party = this.party;
    const openF = this.openFloor();
    // where everyone went
    const place = new Map<string, string>();
    // the Jailer goes first: whoever they lock in loses their whole night
    const jailed = new Set<string>();
    for (const j of party.filter((q) => q.role === 'jailer')) {
      const a = j.gact?.kind === 'jail' ? j.gact : null;
      const v = a ? this.player(a.targetId) : null;
      if (!a || !v || v.out || v.id === j.id || isGreedy(v.role)) {
        j.lastJailed = null;
        continue;
      }
      jailed.add(v.id);
      j.lastJailed = v.id;
      this.note(j, `You locked ${v.name} in their room. Their night is lost.`, 'good');
      this.note(v, 'Someone locked you in your room last night. You lost your whole night: no try, no peek, no power.', 'bad');
    }
    const picker = (p: Player) => p.role === 'lockpicker' && (p.gact?.kind === 'pick' || p.gact?.kind === 'lift') && !jailed.has(p.id);

    for (const p of party) {
      // draw the nightly key
      if (!this.giveKey(p, rand(SHAPES), HAND_MAX, 'drawn at night')) this.note(p, 'Your hands were full, so you drew no key tonight.', 'info');
      if (p.role === 'lockpicker') this.givePick(p, 1, 'made at night');
      if (jailed.has(p.id)) {
        p.night = null;
        p.collect = null;
        p.power = null;
        if (p.role !== 'jailer') p.gact = null;
        continue;
      }
      if (picker(p)) {
        const g = p.gact as { kind: 'pick' | 'lift'; roomId: string };
        place.set(p.id, g.kind === 'lift' ? 'wall' : g.roomId);
        continue;
      }
      if (p.role === 'collector' && p.collect) {
        place.set(p.id, p.collect.swipe ? 'wall' : p.collect.roomId);
        continue;
      }
      if (!p.night) {
        p.night = { kind: 'linger' };
        this.note(p, 'You dozed off by the gallery wall.', 'info');
      }
      if (p.night.kind === 'linger') {
        place.set(p.id, 'wall');
        if (p.role === 'lockpicker') this.givePick(p, 1, 'found by the photo board');
        if (this.giveKey(p, rand(SHAPES), HAND_MAX, 'found by the photo board')) this.note(p, 'You lingered by the gallery wall and found a party favour: 1 extra key.', 'good');
        else this.note(p, 'You lingered by the wall, but your hands were full.', 'info');
      } else place.set(p.id, p.night.roomId);
    }

    // the Butler's post
    const guards = new Map<string, Player>();
    for (const p of party.filter((q) => q.role === 'butler' && q.power && typeof q.power !== 'string')) {
      const k = placeKey(p.power as Place);
      guards.set(k, p);
      p.lastGuard = k;
    }
    for (const p of party.filter((q) => q.role === 'butler' && !q.power)) p.lastGuard = null;
    const theftTried = new Set<string>();

    // the Lockpicker: no keys needed
    const team = this.players.filter((p) => isGreedy(p.role) && !p.out);
    const teamNote = (text: string, tone: Note['tone'], roomId?: string) => team.forEach((t) => this.note(t, text, tone, roomId));
    for (const actor of party.filter(picker)) {
      const g = actor.gact as { kind: 'pick' | 'lift'; roomId: string };
      const r = this.room(g.roomId);
      if (actor.picks < (g.kind === 'lift' ? LIFT_PICKS : 1)) {
        teamNote(`${actor.name} had no lockpicks left tonight.`, 'bad');
        continue;
      }
      if (g.kind === 'lift') {
        theftTried.add('wall');
        if (!r || r.holder !== 'wall') teamNote(`${actor.name} went to the board, but that frame had nothing to lift.`, 'bad');
        else if (guards.has('wall')) teamNote(`${actor.name} went to lift the ${r.name} photos, but the Butler was standing by the board.`, 'bad');
        else {
          actor.picks -= LIFT_PICKS;
          this.logKeys(actor, Array(LIFT_PICKS).fill('Lockpick'), false, `lockpick used on the ${r.name} frame`);
          r.holder = 'stash';
          r.takenBy.push(actor.id);
          this.liftedTonight.push(r.id);
          teamNote(`${actor.name} lifted the ${r.name} photos off the board. They are in the stash.`, 'good', r.id);
        }
      } else {
        theftTried.add(g.roomId);
        if (!r || r.status !== 'locked') teamNote(`${actor.name} found that door could not be picked tonight.`, 'bad');
        else if (guards.has(r.id)) teamNote(`${actor.name} crept to the ${r.name}, but the Butler was standing at the door.`, 'bad', r.id);
        else {
          actor.picks--;
          const need = this.keyholes(r);
          r.picked = Math.min(need, r.picked + KEYHOLES_PER_PICK);
          this.logKeys(actor, ['Lockpick'], false, `lockpick broke in the ${r.name} lock`);
          if (r.picked >= need) {
            // every keyhole picked: the lock turns, extra keys or not
            const have = { ...r.lock };
            const s0 = SHAPES.find((x) => r.lock[x] > 0)!;
            have[s0] += this.extraKeys(r);
            this.greedyOpen(r, actor, have, 0, 'stash', teamNote);
          }
          else {
            teamNote(`${actor.name} picked ${KEYHOLES_PER_PICK} keyholes of the ${r.name} lock before the lockpick broke: ${r.picked} of ${need} done.`, 'info', r.id);
            this.scratched.push(r.id);
          }
        }
      }
    }
    // the Forger: fake notes that look like real clues
    this.forgedTonight = [];
    for (const f of party.filter((q) => q.role === 'forger' && q.gact?.kind === 'forge' && !jailed.has(q.id))) {
      const g = f.gact as { kind: 'forge'; roomId: string; shape: Shape; count: number };
      const r = this.room(g.roomId);
      if (!r || r.status !== 'locked' || r.clues.length >= 4) {
        this.note(f, 'Your fake note had nowhere to go tonight.', 'bad');
        continue;
      }
      const count = Math.max(0, Math.min(9, Math.round(g.count)));
      r.clues.push({ shape: g.shape, count, fake: true });
      this.forgedTonight.push({ roomId: r.id, shape: g.shape, count });
      teamNote(`${f.name} planted a fake note: "The ${r.name} lock takes ${count ? plural(count, g.shape) : `no ${g.shape}s`}."`, 'info', r.id);
    }
    for (const c of party.filter((p) => p.role === 'collector' && p.collect?.swipe)) {
      // the Collector swipes a photo off the board and pockets it
      const r = this.room(c.collect!.roomId);
      theftTried.add('wall');
      if (!r || r.holder !== 'wall') this.note(c, 'By the time you got to the photo board, that frame was already empty.', 'bad');
      else if (guards.has('wall')) this.note(c, `You reached for the ${r.name} photos, but the Butler was standing by the board.`, 'bad', r.id);
      else {
        r.holder = `p:${c.id}`;
        r.takenBy.push(c.id);
        this.liftedTonight.push(r.id);
        this.note(c, `You swiped the ${r.name} photos off the board. They're in your private collection.`, 'good', r.id);
      }
    }
    for (const c of party.filter((p) => p.role === 'collector' && p.collect && !p.collect.swipe)) {
      const r = this.room(c.collect!.roomId);
      const mine = (t: string, tone: Note['tone'], roomId?: string) => this.note(c, t, tone, roomId);
      theftTried.add(c.collect!.roomId);
      if (!r || r.status !== 'locked' || r.floor > openF) mine('That door could not be opened tonight.', 'bad');
      else if (guards.has(r.id)) mine(`The Butler was standing at the ${r.name} door. You kept your keys.`, 'bad', r.id);
      else if (!this.takeKeys(c.hand, c.collect!.keys)) mine('You did not hold the keys you planned to use.', 'bad');
      else if ((this.logKeys(c, c.collect!.keys, false, `used on the ${r.name}`), true)) this.greedyOpen(r, c, countKeys(c.collect!.keys), c.collect!.keys.length, `p:${c.id}`, mine);
    }

    // tries and peeks
    for (const p of party) {
      if (jailed.has(p.id)) continue;
      if (picker(p) || (p.role === 'collector' && p.collect)) {
        if (picker(p)) this.note(p, 'You did the job tonight, so you made no try. Stay quiet or invent a result.', 'info');
        continue;
      }
      const n = p.night!;
      if (n.kind === 'try') {
        const r = this.room(n.roomId);
        if (!r) continue;
        const count = r.lock[n.shape];
        if (p.role === 'locksmith') {
          this.note(p, `The ${r.name} lock takes exactly ${plural(count, n.shape)}.`, count ? 'good' : 'bad', r.id);
          p.facts.push({ round: this.round, roomId: r.id, shape: n.shape, fits: count > 0, exact: count });
        } else {
          this.note(p, count ? `${n.shape}s fit the ${r.name} lock.` : `${n.shape}s do not fit the ${r.name} lock.`, count ? 'good' : 'bad', r.id);
          p.facts.push({ round: this.round, roomId: r.id, shape: n.shape, fits: count > 0 });
        }
        // a key that doesn't fit snaps in the lock
        if (!count && this.takeKeys(p.hand, [n.shape])) {
          this.logKeys(p, [n.shape], false, `snapped in the ${r.name} lock`);
          this.note(p, `Your ${n.shape} key snapped in the ${r.name} lock. It's gone.`, 'bad', r.id);
        }
      } else if (n.kind === 'peek') {
        const r = this.room(n.roomId);
        if (!r) continue;
        const full = r.photos.length > 0 && r.status === 'locked' && r.holder !== 'pulled';
        this.note(p, full ? `You peeked through the ${r.name} keyhole: there are photos inside.` : `You peeked through the ${r.name} keyhole: the room is empty.`, full ? 'good' : 'bad', r.id);
        p.peeks.push({ round: this.round, roomId: r.id, full });
      }
    }

    // Night Owl
    for (const o of party.filter((q) => q.role === 'nightowl' && q.power && typeof q.power !== 'string' && !jailed.has(q.id))) {
      const k = placeKey(o.power as Place);
      const seen = party.filter((q) => q !== o && place.get(q.id) === k).map((q) => q.name);
      const where = k === 'wall' ? 'the gallery wall' : `the ${this.room(k)?.name} door`;
      this.note(o, seen.length ? `You watched ${where}. You saw: ${seen.join(', ')}.` : `You watched ${where}. Nobody came.`, 'info', k === 'wall' ? undefined : k);
    }
    // Butler
    for (const [k, b] of guards) {
      const where = k === 'wall' ? 'the gallery wall' : `the ${this.room(k)?.name} door`;
      this.note(b, theftTried.has(k) ? `You stood guard at ${where}. Someone tried to steal there, and you stopped them.` : `You stood guard at ${where}. A quiet night.`, theftTried.has(k) ? 'good' : 'info');
      // a Butler at a half-picked lock fixes it: the Lockpicker has to start over
      const gr = k === 'wall' ? null : this.room(k);
      if (gr && gr.picked > 0 && gr.status === 'locked') {
        gr.picked = 0;
        this.note(b, `Someone had been picking the ${gr.name} lock. You fixed it, so they have to start over.`, 'good', gr.id);
        this.players.filter((q) => q.role === 'lockpicker' && !q.out).forEach((q) => this.note(q, `The Butler fixed the ${gr.name} lock. Your picking there is undone.`, 'bad', gr.id));
      }
    }
    // Eavesdropper
    for (const e of party.filter((q) => q.role === 'eavesdropper' && typeof q.power === 'string' && !jailed.has(q.id))) {
      const t = this.player(e.power as string);
      const keys = t ? this.bowl.contributions.get(t.id) : undefined;
      if (t && keys) this.note(e, `You listened in: ${t.name} turned ${lockText(countKeys(keys)) || 'nothing'} in the lock.`, 'info');
      else this.note(e, 'That player turned nothing in the lock.', 'info');
    }
    this.resolveBowl();
  }

  /** Lite night: a prize for everyone, peeks, the Locksmith's light touch, the Butler, and the Lockpicker. */
  private resolveNightLite() {
    const party = this.party;
    const items: MorningItem[] = [];
    for (const p of party) p.reward = null;
    const guards = new Map<string, Player>();
    for (const b of party.filter((q) => q.role === 'butler' && q.power && typeof q.power !== 'string')) {
      const k = this.guardKey(b.power as Place);
      guards.set(k, b);
      b.lastGuard = k;
    }
    for (const b of party.filter((q) => q.role === 'butler' && !q.power)) b.lastGuard = null;
    const stopped = new Set<string>();
    // a Butler guards a whole floor: every door on it is safe tonight
    const guardAt = (roomIdOrWall: string) => (roomIdOrWall === 'wall' ? 'wall' : this.guardKey({ kind: 'room', roomId: roomIdOrWall }));
    // the Lockpicker goes first, so they can snatch a lock the party nearly finished
    for (const p of party.filter((q) => q.role === 'lockpicker')) {
      this.givePick(p, 1, 'made at night');
      const g = p.gact;
      if (!g || (g.kind !== 'pick' && g.kind !== 'lift')) continue;
      const r = this.room(g.roomId);
      const key = g.kind === 'lift' ? 'wall' : g.roomId;
      if (!r) continue;
      if (guards.has(guardAt(key))) {
        stopped.add(guardAt(key));
        this.note(p, `The Butler was standing ${key === 'wall' ? 'by the photo board' : `guard on that floor, so you could not reach the ${r.name} door`}. You kept your lockpicks.`, 'bad', r.id);
        continue;
      }
      if (g.kind === 'lift') {
        if (r.holder !== 'wall' || r.tradeIn || p.picks < LIFT_PICKS) continue;
        p.picks -= LIFT_PICKS;
        this.logKeys(p, Array(LIFT_PICKS).fill('Lockpick'), false, `lockpicks used on the ${r.name} frame`);
        r.holder = 'stash';
        r.takenBy.push(p.id);
        items.push({ kind: 'lifted', roomId: r.id, text: `An empty frame! The ${r.name} photos were lifted off the board in the night.` });
        this.note(p, `You lifted the ${r.name} photos into your stash.`, 'good', r.id);
        continue;
      }
      if (r.status !== 'locked' || p.picks < 1 || this.sealedFor(r)) continue;
      // lockpicks break one after another until the lock turns or they run out
      let n = 0;
      while (p.picks > 0 && this.holesLeft(r)) {
        p.picks--;
        this.logKeys(p, ['Lockpick'], false, `lockpick broke in the ${r.name} lock`);
        for (let i = 0; i < this.pickPower(); i++) if (this.fillHole(r, 'pick')) n++;
      }
      if (!this.holesLeft(r) && !r.photos.length) {
        r.status = 'emptyOpened';
        r.lockRevealed = true;
        this.note(p, `You picked the last keyhole of the ${r.name}... and it was empty.`, 'bad', r.id);
        items.push({ kind: 'info', roomId: r.id, text: `The ${r.name} door stands open: someone picked it in the night, and it was empty all along.` });
      } else if (!this.holesLeft(r)) {
        r.status = 'stolen';
        r.holder = 'stash';
        r.takenBy.push(p.id);
        r.lockRevealed = true;
        this.note(p, `You picked the last keyhole of the ${r.name}! ${plural(r.photos.length, 'photo')} went into your stash.`, 'good', r.id);
        items.push({ kind: 'letIn', roomId: r.id, text: `A photo was stolen! The ${r.name} door stands open: a Lockpicker turned the last keyhole in the night and took what was inside.` });
        this.pushFeed('steal', r.id, `Stolen! The ${r.name} was picked open in the night.`);
      } else {
        this.note(p, `You picked ${plural(n, 'keyhole')} of the ${r.name} lock. ${this.holesLeft(r)} left.`, 'info', r.id);
        items.push({ kind: 'info', roomId: r.id, text: `Fresh scratches on the ${r.name} lock: ${plural(n, 'keyhole')} picked in the night. ${this.lockStatus(r)}` });
      }
    }
    for (const p of party) {
      if (p.turnedToday === 'hold' && this.giveKey(p, rand(SHAPES), HAND_MAX, 'held your keys yesterday')) this.note(p, 'You held your keys yesterday, so you found an extra one tonight.', 'good');
      if (p.role !== 'lockpicker' || !p.gact) {
        if (!p.night) p.night = { kind: 'linger' };
        const c = p.night;
        if (c.kind === 'linger') {
          if (this.giveKey(p, rand(SHAPES), HAND_MAX, 'found by the photo board')) this.note(p, 'You stayed by the photo board and found a key.', 'good');
        } else {
          const r = this.room(c.roomId);
          if (r && r.status === 'locked') {
            const i = this.peekHole(p, r);
            const full = r.photos.length > 0;
            p.peeks.push({ round: this.round, roomId: r.id, full });
            this.note(p, `You peeked through the ${r.name} keyhole: ${full ? (r.piece ? `there's a piece of a photo inside (1 of ${r.piece.of}).` : 'there are photos inside!') : 'the room looks empty.'} ${this.peekText(r, i)}`, full ? 'good' : 'bad', r.id);
            if (p.role === 'locksmith' && this.holesLeft(r) > 1 && this.freeLeft(r) >= 1 && !this.sealedFor(r)) {
              this.fillHole(r, 'any');
              this.note(p, `Your light touch turned a keyhole of the ${r.name} lock.`, 'good', r.id);
              items.push({ kind: 'info', roomId: r.id, text: `Click! A keyhole of the ${r.name} lock turned in the night. Someone has a light touch. ${this.lockStatus(r)}` });
            }
          }
        }
      }
      const it = this.giveReward(p);
      if (it) items.push(it);
    }
    for (const [k, b] of guards) {
      const where = k === 'wall' ? 'the photo board' : k.startsWith('floor:') ? `the whole of floor ${k.slice(6)}` : `the ${this.room(k)?.name} door`;
      this.note(b, stopped.has(k) ? `You stood guard at ${where}. A Lockpicker came, and you scared them off.` : `You stood guard at ${where}. A quiet night.`, stopped.has(k) ? 'good' : 'info');
    }
    this.morning = items;
    this.morningRound = this.round;
    for (const it of items) this.sys(it.text, 'main', 'event');
    this.updateTiers();
  }

  /** Lite: turn one key in a lock, by day. It stays turned. A key with no keyhole to fit comes back. */
  private turnKey(p: Player, roomId: string, shape: Shape): string | null {
    if (!this.lite()) return 'Not in this game.';
    if (this.phase !== 'pick' || p.out) return 'Keys are turned during the day, at the door of the day.';
    const mine = this.bowl.contributions.get(p.id) ?? [];
    const max = this.settings.keysPerDay ?? 1;
    if (p.turnedToday === 'hold') return 'You chose to hold your keys today.';
    if (mine.length >= max) return max === 1 ? 'You already turned your key today.' : `You already turned ${max} keys today.`;
    if (p.ready && mine.length) return 'You already said you were done.';
    if (roomId !== this.bowl.roomId) return 'Today everyone turns their key at the door of the day.';
    const r = this.room(roomId);
    if (!r || r.status !== 'locked') return 'That door is already open.';
    if (!SHAPES.includes(shape) || !p.hand.includes(shape)) return "You don't hold that key.";
    // the key goes into the lock out of sight; the reveal shows who turned what
    this.takeKeys(p.hand, [shape]);
    this.bowl.contributions.set(p.id, [...mine, shape]);
    p.turnedToday = r.id;
    // with several keys a day the player stays in until they are out of turns or keys, or press Done
    p.ready = mine.length + 1 >= max || !p.hand.length;
    this.checkAllReady();
    this.changed();
    return null;
  }

  /** Lite: keep your keys today. Everyone sees you held, and you find an extra key tonight. */
  private holdKey(p: Player): string | null {
    if (!this.lite() || this.phase !== 'pick' || p.out) return 'You can only hold your keys at the door of the day.';
    if (p.turnedToday) return 'You already made your choice today.';
    p.turnedToday = 'hold';
    p.ready = true;
    this.checkAllReady();
    this.changed();
    return null;
  }

  /** Lite: choose the door of the day from the morning vote (or the nearest-to-open door if nobody voted). */
  private chooseDoorOfDay() {
    const ok = (id: string) => {
      const r = this.room(id);
      return !!r && r.status === 'locked' && !this.sealedFor(r);
    };
    const tally = this.pickTally().filter((t) => t.id !== 'none' && ok(t.id));
    const top = tally.length ? Math.max(...tally.map((t) => t.votes)) : 0;
    let pick: string | null = top ? rand(tally.filter((t) => t.votes === top)).id : null;
    if (!pick) {
      const near = this.rooms
        .filter((r) => r.status === 'locked' && !this.sealedFor(r))
        .sort((a, b) => Number(this.jamsLeft(a) > 0) - Number(this.jamsLeft(b) > 0) || this.holesLeft(a) / a.holes.length - this.holesLeft(b) / b.holes.length);
      pick = near[0]?.id ?? null;
    }
    this.bowl = { roomId: pick, contributions: new Map() };
    if (pick) this.sys(`The door of the day: the ${this.room(pick)!.name}${top ? ` (${plural(top, 'vote')})` : ''}. Everyone turns one key in it, in secret.`);
  }

  /** Lite: reveal the keys one at a time, with who turned each. Keys that fit a picky keyhole go first. */
  private revealDoorOfDay() {
    const rid = this.bowl.roomId;
    const r = rid ? this.room(rid) : null;
    if (!r) {
      this.reveal = null;
      return;
    }
    const startDone = r.holes.filter((h) => h.done).length;
    const keys = [...this.bowl.contributions.entries()].flatMap(([pid, ks]) => ks.map((k) => ({ pid, k })));
    const pickyFor = (k: Shape) => r.holes.some((h) => !h.done && h.shape === k);
    keys.sort((a, b) => Number(pickyFor(b.k)) - Number(pickyFor(a.k)) || Math.random() - 0.5);
    const steps: RevealView['steps'] = [];
    for (const { pid, k } of keys) {
      const hole = this.holesLeft(r) > 0 ? this.fillHole(r, k) : null;
      const ok = !!hole;
      const done = r.holes.filter((h) => h.done).length;
      const p = this.player(pid);
      steps.push({ shape: k, by: p?.name ?? '?', ok, done, picky: !!hole?.shape });
      if (p && !ok) {
        p.hand.push(k);
        this.note(p, `Your ${k} key didn't turn in the ${r.name}. It came back to you.`, 'bad', r.id);
      } else if (p) this.logKeys(p, [k], false, `turned in the ${r.name} lock`);
    }
    const opened = !this.holesLeft(r);
    const held = this.party.filter((p) => p.turnedToday === 'hold').map((p) => p.name);
    const nobody = this.party.filter((p) => !this.bowl.contributions.has(p.id) && p.turnedToday !== 'hold').map((p) => p.name);
    this.justCompleted = null;
    if (opened) this.liteOpen(r, `${plural(keys.length, 'key')} turned!`);
    this.reveal = { id: uid('rv'), round: this.round, roomId: r.id, total: r.holes.length, startDone, steps, opened, nobody, held, empty: opened && !r.photos.length, gag: opened && !r.photos.length ? r.gag : undefined, completed: !!this.justCompleted && r.photos[0]?.id === this.justCompleted };
    if (!opened) {
      const left = this.holesLeft(r);
      const pickyLeft = r.holes.filter((h) => !h.done && h.shape).length;
      this.sys(`The ${r.name} didn't open today. ${this.lockStatus(r)}${pickyLeft ? ` ${plural(pickyLeft, 'picky keyhole')} still need${pickyLeft === 1 ? 's' : ''} the right shape.` : left ? ' Any keys will do now.' : ''}`, 'main', 'event');
    }
    if (steps.length) this.sys(`At the ${r.name}: ${steps.map((st) => `${st.by} turned a ${st.shape}${st.ok ? '' : ' (it bounced)'}`).join(', ')}.`, 'main', 'event');
    if (held.length) this.sys(`Held their keys today: ${held.join(', ')}.`, 'main', 'event');
    if (nobody.length) this.sys(`Did nothing at the door today: ${nobody.join(', ')}.`, 'main', 'event');
    this.bowl = { roomId: r.id, contributions: new Map() };
  }

  private greedyOpen(
    r: Room,
    who: Player,
    have: KeyCount,
    used: number,
    holder: Room['holder'],
    tell: (t: string, tone: Note['tone'], roomId?: string) => void,
  ) {
    if (!this.opensWith(have, r)) {
      tell(`${who.name} tried the ${r.name} lock with ${plural(used, 'key')}, but it would not turn. The keys are used up.`, 'bad', r.id);
      return;
    }
    if (!r.photos.length) {
      tell(`${who.name} opened the ${r.name}... and ${GAGS[r.gag]} The room is empty.${used ? ' The keys are used up.' : ''}`, 'bad', r.id);
      return;
    }
    r.status = 'stolen';
    r.holder = holder;
    r.takenBy.push(who.id);
    r.lockRevealed = true;
    this.letInTonight.add(r.id);
    tell(`${who.name} let themselves into the ${r.name} and took ${plural(r.photos.length, 'photo')}.`, 'good', r.id);
    const clue = this.findClue(r, false);
    if (clue) tell(clue, 'good', r.id);
  }

  /** After a try at the door: keys that fit go back to their owners, wrong ones snap. */
  private returnKeys(r: Room, contributors: [string, Shape[]][], all: boolean) {
    for (const [pid, ks] of contributors) {
      const p = this.player(pid);
      if (!p) continue;
      const fit = all ? ks : ks.filter((s) => r.lock[s] > 0);
      const snapped = all ? [] : ks.filter((s) => !r.lock[s]);
      p.hand.push(...fit);
      if (fit.length) this.logKeys(p, fit, true, `back from the ${r.name} lock`);
      if (snapped.length) this.note(p, `${lockText(countKeys(snapped))} snapped in the ${r.name} lock. Gone.`, 'bad', r.id);
      else if (fit.length) this.note(p, `Your keys came back from the ${r.name} lock.`, 'info', r.id);
    }
  }

  private resolveBowl() {
    const items: MorningItem[] = [];
    const rid = this.bowl.roomId;
    if (rid) {
      const r = this.room(rid)!;
      const all: Shape[] = [];
      for (const ks of this.bowl.contributions.values()) all.push(...ks);
      const contributors = [...this.bowl.contributions.entries()].filter(([, ks]) => ks.length > 0);
      if (this.letInTonight.has(rid)) {
        for (const [pid, ks] of contributors) {
          const p = this.player(pid);
          if (p) {
            p.hand.push(...ks);
            this.logKeys(p, ks, true, `back from the ${r.name} lock`);
          }
        }
        items.push({ kind: 'letIn', roomId: rid, text: `A photo was stolen! The ${r.name} door already stands open: a Greedy let themselves in during the night and took what was inside. Everyone got their keys back. The lock was ${lockText(r.lock)}.` });
      } else if (r.status !== 'locked') {
        items.push({ kind: 'info', roomId: rid, text: `The ${r.name} was already open.` });
        this.returnKeys(r, contributors, true);
      } else {
        const masterOk = true; // one key each, so a big lock already needs many players
        const needed = this.keysNeeded(r);
        if (this.opensWith(countKeys(all), r) && masterOk) {
          r.lockRevealed = true;
          if (r.photos.length && r.holder !== 'pulled') {
            r.status = 'opened';
            this.hangOnWall(r);
            items.push({ kind: 'opened', roomId: rid, text: `Opened! The ${r.name} door swings open. ${plural(r.photos.length, 'photo')} go on the photo board for everyone. The lock was ${lockText(r.lock)}.` });
          } else {
            r.status = 'emptyOpened';
            items.push({ kind: 'emptyGag', roomId: rid, gag: r.gag, text: `The ${r.name} door opens on an empty room, and ${GAGS[r.gag].toLowerCase()} The lock was ${lockText(r.lock)}.` });
          }
          const clue = this.findClue(r, true);
          if (clue) items.push({ kind: 'info', roomId: rid, text: clue });
        } else {
          const why = !masterOk && this.opensWith(countKeys(all), r) ? ` Top-floor locks need keys from at least ${MASTER_MIN_PLAYERS} players.` : '';
          const extra = this.extraKeys(r);
          const need = extra ? ` It needed ${needed} fitting keys, ${extra} more than usual because the floors below are still hiding their photos.` : '';
          items.push({ kind: 'wouldNotTurn', roomId: rid, text: `Would not turn. ${plural(contributors.length, 'player')} turned ${plural(all.length, 'key')} in the ${r.name} lock, but not the right ones.${need}${why}` });
        }
        this.returnKeys(r, contributors, false);
      }
    } else if (this.round > 1) items.push({ kind: 'noPick', text: 'No door was tried last night.' });

    for (const id of this.scratched) {
      const t = this.room(id);
      if (t && t.status === 'locked') items.push({ kind: 'info', roomId: id, text: `Fresh scratches on the ${t.name} lock. Someone has been picking it.` });
    }
    this.lastScratched = this.scratched;
    this.scratched = [];
    // forged notes turn up looking just like real ones
    for (const f of this.forgedTonight) {
      const t = this.room(f.roomId);
      if (!t) continue;
      this.claims.push({ round: this.round, by: 'house', roomId: t.id, shape: f.shape, fits: f.count > 0, exact: f.count });
      const opened = this.rooms.filter((x) => x.status === 'opened' || x.status === 'emptyOpened');
      const src = (rid && opened.find((x) => x.id === rid)) || (opened.length ? rand(opened) : null);
      const what = `"The ${t.name} lock takes ${f.count ? plural(f.count, f.shape) : `no ${f.shape}s`}."`;
      items.push({ kind: 'info', roomId: t.id, text: src ? `Inside the ${src.name} there's a note: ${what}` : `A note was slipped under the front door: ${what}` });
    }
    this.forgedTonight = [];

    for (const id of this.liftedTonight) {
      const r = this.room(id)!;
      items.push({ kind: 'lifted', roomId: id, text: `An empty frame! The ${r.name} photos were taken off the photo board in the night.` });
    }
    for (const id of this.letInTonight) {
      if (id === rid) continue;
      const r = this.room(id)!;
      items.push({ kind: 'letIn', roomId: id, text: `A photo was stolen! The ${r.name} door stands open: a Greedy let themselves in during the night and took what was inside. The lock was ${lockText(r.lock)}.` });
    }
    this.liftedTonight = [];
    this.letInTonight.clear();
    this.bowl = { roomId: null, contributions: new Map() };
    this.morning = items;
    this.morningRound = this.round;
    for (const it of items) this.sys(it.text, 'main', 'event');
  }

  // ---------- day ----------
  private resolvePick() {
    const tally = this.pickTally().filter((t) => t.id !== 'none');
    const none = this.pickTally().find((t) => t.id === 'none')?.votes ?? 0;
    const top = tally.length ? Math.max(...tally.map((t) => t.votes)) : 0;
    if (!top || none >= top) {
      this.bowl = { roomId: null, contributions: new Map() };
      this.sys('The party picks no room tonight.');
      return;
    }
    const best = tally.filter((t) => t.votes === top);
    const pick = rand(best).id;
    this.bowl = { roomId: pick, contributions: new Map() };
    this.sys(`The party picks the ${this.room(pick)!.name} (${plural(top, 'vote')}). ${best.length > 1 ? 'A tie, settled by a coin toss.' : ''}`);
  }

  private resolveDoor() {
    const tally = this.doorTally().filter((t) => t.id !== 'none');
    const need = Math.floor(this.party.length / 2) + 1;
    const top = tally.sort((a, b) => b.votes - a.votes)[0];
    if (top && top.votes >= need) this.showOut(this.player(top.id)!);
    this.checkGreediesGone();
    if (this.phase !== 'ended' && this.greediesHaveParity()) {
      this.sys('Too many innocent guests shown out: the party has lost its nerve, and the Lockpickers win.', 'main', 'event');
      this.finish();
    }
  }

  /** Every Greedy shown out (by a vote or by the host): the Guests win, and the party takes a victory lap. */
  checkGreediesGone() {
    if (this.phase === 'lobby' || this.phase === 'ended' || this.round < 1) return;
    const greedies = this.players.filter((p) => isGreedy(p.role));
    if (!greedies.length || !greedies.every((p) => p.out)) return;
    if (greedies.some((p) => p.removed)) {
      // a removal is not a catch: no victory lap and no automatic win, the boards are simply counted
      this.sys('With a player removed there is nobody left to catch, so the party ends here and the boards are counted.', 'main', 'event');
      this.finish();
      return;
    }
    this.sys(this.lite() ? 'Every Lockpicker has been shown out!' : 'Every Greedy has been shown out!');
    if (this.lite()) this.victoryLap();
    this.finish();
  }

  /** Lite: with the thieves gone, every door still locked swings open so the room sees every photo. */
  victoryLap() {
    const opened: string[] = [];
    for (const r of this.rooms.filter((x) => x.status === 'locked')) {
      r.lockRevealed = true;
      for (const h of r.holes) h.done = true;
      if (!r.photos.length) {
        r.status = 'emptyOpened';
        continue;
      }
      r.status = 'opened';
      if (r.holder !== 'pulled') this.hangOnWall(r);
      opened.push(r.name);
    }
    if (opened.length) this.sys(`Victory lap! With the Lockpickers gone, the last doors swing open: ${opened.join(', ')}. Every photo is on the board.`, 'main', 'event');
  }

  /** quiet: the host or party leader removed them. Nobody learns their role, and it is not the party's catch or mistake. */
  showOut(p: Player, quiet = false) {
    p.out = true;
    const returned: string[] = [];
    for (const r of this.rooms) {
      const mine = r.holder === `p:${p.id}` || this.pocketOf(r) === p.id;
      if (mine) {
        this.hangOnWall(r);
        returned.push(r.name);
      }
    }
    if (!quiet && isGreedy(p.role) && this.players.filter((q) => isGreedy(q.role)).every((q) => q.out)) {
      for (const r of this.rooms.filter((x) => x.holder === 'stash')) {
        this.hangOnWall(r);
        returned.push(r.name);
      }
    }
    if (this.lite() && returned.length) for (const g of this.pieceGroups()) if (g.some((r) => returned.includes(r.name))) this.announceComplete(g);
    const back = returned.length ? ` Their pockets are emptied, and these go back on the guest board: ${returned.join(', ')}.` : '';
    if (quiet) {
      if (back) this.sys(`${p.name} has left the party.${back}`);
      return;
    }
    this.sys(`The party shows ${p.name} out of the front door. They were the ${ROLES[p.role!].name}.${back} They move to the front porch.`);
    if (this.lite() && !isGreedy(p.role)) this.wrongShowOut();
  }

  /**
   * Lite: showing out an innocent guest costs the party. While everyone watches the front door, the Lockpickers slip
   * into the door closest to opening and empty it, and each gets a spare lockpick.
   */
  private wrongShowOut() {
    const lps = this.party.filter((q) => isGreedy(q.role) && !q.out);
    if (!lps.length) return;
    for (const q of lps) this.givePick(q, 1, 'cover from a wrong show-out');
    const done = (r: Room) => (r.holes.length - this.holesLeft(r)) / Math.max(1, r.holes.length);
    const target = this.rooms
      .filter((r) => r.status === 'locked' && r.photos.length && r.floor < 6 && !this.sealedFor(r))
      .sort((a, b) => done(b) - done(a) || this.points(b) - this.points(a))[0];
    if (!target) return;
    for (const h of target.holes) h.done = true;
    target.status = 'stolen';
    target.holder = 'stash';
    target.takenBy.push(rand(lps).id);
    target.lockRevealed = true;
    this.pushFeed('steal', target.id, `Stolen! The ${target.name} was emptied while everyone watched the front door.`);
    this.sys(`Wrong guest! While everyone watched the front door, someone slipped into the ${target.name} and emptied it onto the Greedy board.`, 'main', 'event');
    this.updateTiers();
  }

  /**
   * Lite: the party has a limited number of wrong guesses. Show out one more innocent guest than there are Lockpickers
   * (2 with one Lockpicker, 3 with two), or let the Lockpickers match everyone left inside, and the Lockpickers win.
   */
  greediesHaveParity() {
    if (!this.lite()) return false;
    const inside = this.party.filter((q) => !q.out);
    const g = inside.filter((q) => isGreedy(q.role)).length;
    if (!g) return false;
    const wrong = this.players.filter((q) => q.out && !q.removed && !isGreedy(q.role)).length;
    const lps = this.players.filter((q) => isGreedy(q.role)).length;
    return wrong >= lps + 1 || g >= inside.length - g;
  }
  /** Lite: how many more innocent guests the party can show out before the Lockpickers win. */
  wrongLeft() {
    const lps = this.players.filter((q) => isGreedy(q.role)).length;
    const wrong = this.players.filter((q) => q.out && !q.removed && !isGreedy(q.role)).length;
    return Math.max(0, lps + 1 - wrong);
  }

  pickTally(): Tally[] {
    return this.tally(this.party.map((p) => [p, p.pickVote]));
  }
  doorTally(): Tally[] {
    return this.tally(this.party.map((p) => [p, p.doorVote]));
  }
  private tally(entries: [Player, string | null][]): Tally[] {
    const m = new Map<string, Tally>();
    for (const [p, v] of entries) {
      if (!v) continue;
      const t = m.get(v) ?? { id: v, votes: 0, voters: [] };
      t.votes++;
      t.voters.push(p.name);
      m.set(v, t);
    }
    return [...m.values()].sort((a, b) => b.votes - a.votes);
  }

  finish() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.briefTimer) clearTimeout(this.briefTimer);
    this.briefTimer = null;
    this.briefing = false;
    const wall = this.wallPoints();
    const stash = this.stashPoints();
    const winners: string[] = [];
    const lines: string[] = [];
    const pps = this.players.filter((p) => isGreedy(p.role));
    if (this.lite()) {
      const m = this.masterRoom();
      if (pps.length && pps.every((p) => p.out && !p.removed)) {
        winners.push('Guests');
        lines.push('Every Lockpicker was shown out, so the Guests win.');
      } else if (this.greediesHaveParity()) {
        winners.push('Greedies');
        lines.push('The party showed out too many innocent guests. The Lockpickers win.');
      } else if (wall >= LITE_GUEST_FACTOR * stash && wall > 0) {
        winners.push('Guests');
        lines.push(`${m && m.status === 'stolen' ? 'The Lockpickers picked the master bedroom, but the' : 'The'} guest board (${wall} points) is at least ${LITE_GUEST_FACTOR === 2 ? 'twice' : `${LITE_GUEST_FACTOR} times`} the Greedy board (${stash}). The Guests win!`);
      } else {
        winners.push('Greedies');
        lines.push(`The guest board (${wall} points) needed ${LITE_GUEST_FACTOR === 2 ? 'twice' : `${LITE_GUEST_FACTOR} times`} the Greedy board (${stash}). The Lockpickers win.`);
      }
    } else if (pps.length && pps.every((p) => p.out && !p.removed)) {
      winners.push('Guests');
      lines.push('Every Greedy was shown out, so the Guests win.');
    } else if (wall > 2 * stash) {
      winners.push('Guests');
      lines.push(`The wall holds ${wall} points, more than twice the Greedies' ${stash}. The Guests win.`);
    } else {
      winners.push('Greedies');
      lines.push(`The Greedies hold ${stash} points against the wall's ${wall}. The Greedies win.`);
    }
    for (const c of this.players.filter((p) => p.role === 'collector')) {
      const pts = this.rooms.filter((r) => r.holder === `p:${c.id}`).reduce((a, r) => a + this.points(r), 0);
      if (pts >= 4 && !c.out) {
        winners.push(`Collector (${c.name})`);
        lines.push(`${c.name} the Collector held ${pts} points and was never shown out: a solo win.`);
      } else lines.push(`${c.name} the Collector ended with ${pts} points${c.out ? ' and was shown out' : ''}.`);
    }
    this.end = {
      winners,
      wallPoints: wall,
      stashPoints: stash,
      lines,
      roles: this.players.map((p) => ({ playerId: p.id, name: p.name, role: p.role ?? 'guest', out: p.out })),
      thefts: this.rooms
        .filter((r) => r.takenBy.length)
        .map((r) => ({ roomId: r.id, roomName: r.name, by: r.takenBy.map((id) => this.player(id)?.name ?? '?') })),
    };
    this.sys(`The party is over. ${lines.join(' ')}`);
    this.beginPhase('ended');
  }

  // ---------- actions ----------
  act(actor: { kind: 'host' } | { kind: 'player'; p: Player }, m: ClientMsg, by = 'the host'): string | null {
    if (actor.kind === 'host') return this.hostAct(m, by);
    const p = actor.p;
    if (p.banned) return 'You were removed from this party.';
    const inParty = !p.out;
    const ph = this.phase;
    switch (m.t) {
      case 'volunteer':
        if (ph !== 'volunteer') return 'Too late to answer.';
        p.volunteered = !!m.yes;
        p.ready = true;
        this.checkAllReady();
        break;
      case 'briefed':
        // this player is past their role card and walkthrough
        this.briefed.add(p.id);
        this.checkBriefing();
        break;
      case 'turnKey':
        return this.turnKey(p, m.roomId, m.shape);
      case 'holdKey':
        return this.holdKey(p);
      case 'tradePropose': {
        const e = this.proposeTrade(p, m.photoIds);
        if (e) return e;
        break;
      }
      case 'tradeVote': {
        const e = this.voteTrade(p, m.yes);
        if (e) return e;
        break;
      }
      case 'pauseVote': {
        const e = this.votePause(p);
        if (e) return e;
        break;
      }
      case 'claim': {
        // tell the table what you saw at a door (true or not). It goes in the chat and on the door's card.
        if (!this.lite() || !this.isDay() || !inParty) return 'You can tell the table what you saw during the day.';
        const r = this.room(m.roomId);
        if (!r || r.status !== 'locked') return 'Pick a locked door.';
        if (m.shape !== null && !SHAPES.includes(m.shape)) return 'No such key.';
        this.claims = this.claims.filter((c) => !(c.by === p.id && c.roomId === r.id && c.round === this.round));
        this.claims.push({ round: this.round, by: p.id, roomId: r.id, full: !!m.full });
        if (m.full && m.shape) this.claims.push({ round: this.round, by: p.id, roomId: r.id, shape: m.shape, fits: true });
        this.pushChat({
          id: uid('m'),
          channel: 'main',
          from: p.id,
          fromName: p.name,
          text: m.full ? `I peeked into the ${r.name}: there's something inside.${m.shape ? ` One picky keyhole takes a ${m.shape}.` : ''}` : `I peeked into the ${r.name}: it looks empty.`,
          ts: Date.now(),
        });
        break;
      }
      case 'night': {
        if (ph !== 'night' || !inParty) return 'You can only do that at night.';
        const c = m.choice;
        if (this.lite() && c.kind === 'try') return 'Peek at the lock or stay by the photo board.';
        if (c.kind !== 'linger') {
          const r = this.room(c.roomId);
          if (!r) return 'No such room.';
          if (r.floor > this.researchFloor()) return 'That floor is too far up to research yet.';
          if (c.kind === 'try' && !SHAPES.includes(c.shape)) return 'Pick a key shape.';
          if (c.kind === 'try' && !p.hand.includes(c.shape)) return `You don't hold a ${c.shape} key.`;
        }
        p.night = c;
        p.ready = true;
        this.checkAllReady();
        break;
      }
      case 'power': {
        if (ph !== 'night' || !inParty) return 'Powers are used at night.';
        if (p.role === 'butler') {
          const t = m.target as Place | null;
          if (t && typeof t !== 'string') {
            const k = this.guardKey(t);
            const master = this.lite() && k === this.guardKey({ kind: 'room', roomId: this.masterRoom()?.id ?? '' }); // the master bedroom's floor may be guarded every night
            if (k === p.lastGuard && !master) return this.lite() ? 'You cannot guard the same floor two nights running.' : 'You cannot guard the same place two nights running.';
            p.power = t;
          } else p.power = null;
        } else if (p.role === 'nightowl') p.power = (m.target as Place) ?? null;
        else if (p.role === 'eavesdropper') p.power = typeof m.target === 'string' ? m.target : null;
        else return 'Your role has no such power.';
        break;
      }
      case 'greedyAct': {
        if (!isGreedy(p.role) || !inParty) return 'Only Greedies do that.';
        if (ph !== 'night') return 'Greedies work at night.';
        const g = m.act;
        if (!g) {
          p.gact = null;
          break;
        }
        if ((g.kind === 'pick' || g.kind === 'lift') && p.role !== 'lockpicker') return 'Only the Lockpicker does that.';
        if (g.kind === 'jail' && p.role !== 'jailer') return 'Only the Jailer does that.';
        if (g.kind === 'forge' && p.role !== 'forger') return 'Only the Forger does that.';
        if (g.kind === 'pick' || g.kind === 'lift') {
          if (p.picks < (g.kind === 'lift' ? LIFT_PICKS : 1)) return g.kind === 'lift' ? `Lifting a photo takes ${LIFT_PICKS} lockpicks.` : 'You have no lockpicks. You get a new one each night.';
          const r = this.room(g.roomId);
          if (!r) return 'No such room.';
          if (g.kind === 'lift' && r.holder !== 'wall') return 'That photo is not on the board.';
          if (g.kind === 'lift' && r.tradeIn) return 'A trade-in photo is pinned to the board. It can\'t be lifted.';
          if (g.kind === 'pick' && (r.status !== 'locked')) return 'That lock is too good to pick.';
        }
        if (g.kind === 'jail') {
          const v = this.player(g.targetId);
          if (!v || v.out || v.id === p.id || isGreedy(v.role)) return 'Pick a guest who is not a Greedy.';
          if (v.id === p.lastJailed) return 'You locked them in last night. Pick someone else.';
        }
        if (g.kind === 'forge') {
          const r = this.room(g.roomId);
          if (!r || r.status !== 'locked') return 'Pick a locked door.';
          if (!SHAPES.includes(g.shape)) return 'No such key.';
        }
        p.gact = g;
        const r = 'roomId' in g ? this.room(g.roomId) : null;
        const text =
          g.kind === 'pick'
            ? `${p.name} will pick the ${r!.name} lock tonight.`
            : g.kind === 'lift'
              ? `${p.name} will lift the ${r!.name} photos off the board tonight.`
              : g.kind === 'jail'
                ? `${p.name} will lock ${this.player(g.targetId)?.name} in their room tonight.`
                : `${p.name} will plant a fake note: the ${r!.name} lock takes ${g.count ? plural(g.count, g.shape) : `no ${g.shape}s`}.`;
        this.pushChat({ id: uid('m'), channel: 'side', from: 'system', fromName: 'Plan', text, ts: Date.now() });
        // picking or lifting is the Lockpicker's whole night, so that is their choice made
        if (g.kind === 'pick' || g.kind === 'lift') {
          p.ready = true;
          this.checkAllReady();
        }
        break;
      }
      case 'collect': {
        if (p.role !== 'collector' || !inParty) return 'Only the Collector does that.';
        if (ph !== 'night') return 'The Collector works at night.';
        if (m.plan?.swipe) {
          const r = this.room(m.plan.roomId);
          if (!r || r.holder !== 'wall') return 'That photo is not on the board.';
          m.plan = { roomId: r.id, keys: [], swipe: true };
        } else if (m.plan) {
          const r = this.room(m.plan.roomId);
          if (!r || r.status !== 'locked' || r.floor > this.openFloor()) return 'That door is not open tonight.';
          const copy = [...p.hand];
          if (!this.takeKeys(copy, m.plan.keys)) return "You don't hold those keys.";
        }
        p.collect = m.plan;
        p.ready = true;
        this.checkAllReady();
        break;
      }
      case 'chat': {
        const text = m.text.trim().slice(0, 400);
        if (!text) return null;
        if (m.channel === 'main') {
          if (p.out) {
            if (!this.isDay() && !this.chatOpen()) return 'The main chat is quiet at night.';
            if (p.partingLeft <= 0) return 'You have used your parting line for today.';
            p.partingLeft--;
            this.pushChat({ id: uid('m'), channel: 'main', from: p.id, fromName: p.name, text, ts: Date.now(), kind: 'parting' });
            break;
          }
          if (!this.chatOpen()) return 'The main chat goes quiet at night.';
        } else if (m.channel === 'side') {
          if (!isGreedy(p.role) || p.out) return 'Only Greedies see the Greedy Chat.';
        } else if (m.channel === 'porch') {
          if (!p.out && ph !== 'ended') return 'Only players who were shown out sit on the porch.';
        }
        this.pushChat({ id: uid('m'), channel: m.channel, from: p.id, fromName: p.name, text, ts: Date.now() });
        break;
      }
      case 'giveKey': {
        if (!this.isDay() || !inParty) return 'Keys change hands during the day.';
        const to = this.player(m.to);
        if (!to || to.out || to === p) return 'Pick another player at the party.';
        if (to.hand.length >= HAND_MAX) return `${to.name}'s hands are full.`;
        if (!this.takeKeys(p.hand, [m.shape])) return "You don't hold that key.";
        this.logKeys(p, [m.shape], false, `given to ${to.name}`);
        this.giveKey(to, m.shape, HAND_MAX, `from ${p.name}`);
        this.sys(`${p.name} handed a key to ${to.name}.`);
        this.note(to, `${p.name} handed you a ${m.shape} key.`, 'good');
        break;
      }
      case 'pickVote': {
        if (this.lite() ? ph !== 'morning' : ph !== 'pick') return this.lite() ? 'The door of the day is chosen in the morning.' : 'Voting happens during the pick.';
        if (!inParty) return 'You are on the porch.';
        if (m.roomId !== 'none') {
          const r = this.room(m.roomId);
          if (!r || r.status !== 'locked' || r.floor > this.openFloor()) return 'That room is not open for the pick.';
        }
        if (this.lite() && m.roomId !== 'none' && this.sealedFor(this.room(m.roomId)!)) return 'The master bedroom is still sealed.';
        p.pickVote = m.roomId;
        // a vote is the choice for this phase: once everyone has voted, the day moves on (the clock is the backstop)
        p.ready = true;
        this.checkAllReady();
        break;
      }
      case 'bowl': {
        if (ph !== 'bowl' || !inParty) return 'You can only turn keys at the door after the vote.';
        if (!m.shapes.length) return null;
        const prev = this.bowl.contributions.get(p.id) ?? [];
        if (prev.length || m.shapes.length > 1) return 'You can only turn one key in the lock.';
        if (!this.takeKeys(p.hand, m.shapes)) return "You don't hold that key.";
        this.bowl.contributions.set(p.id, [...prev, ...m.shapes]);
        this.logKeys(p, m.shapes, false, `left in the ${this.room(this.bowl.roomId!)?.name ?? 'door'} lock overnight`);
        if (!prev.length) this.sys(`${p.name} turned something in the lock.`);
        break;
      }
      case 'comment': {
        const text = m.text.trim().slice(0, 200);
        if (!text) return null;
        if (!this.canSeePhoto(p, m.photoId)) return 'You can only comment on a photo you can see.';
        if (this.comments.filter((c) => c.photoId === m.photoId && c.playerId === p.id).length >= COMMENTS_PER_PHOTO) return `You can leave up to ${COMMENTS_PER_PHOTO} comments on a photo.`;
        this.comments.push({ id: uid('c'), photoId: m.photoId, playerId: p.id, playerName: p.name, text, ts: Date.now(), favourite: false });
        break;
      }
      case 'downloadRequest': {
        if (!this.canSeePhoto(p, m.photoId)) return 'You can only ask for a photo you can see.';
        if (this.downloads.some((d) => d.playerId === p.id && d.photoId === m.photoId && d.status !== 'declined')) return null;
        const room = this.rooms.find((r) => r.photos.some((ph) => ph.id === m.photoId));
        const idx = room ? room.photos.findIndex((ph) => ph.id === m.photoId) : 0;
        this.downloads.push({ id: uid('d'), playerId: p.id, playerName: p.name, photoId: m.photoId, label: room ? `${room.name} · photo ${idx + 1}` : 'a photo', status: 'pending', ts: Date.now() });
        break;
      }
      case 'ready':
        if (!inParty && ph !== 'volunteer') return null;
        p.ready = true;
        this.checkAllReady();
        break;
      case 'doorVote': {
        if (ph !== 'plan' || !inParty) return 'The front door vote happens during the plan.';
        if (m.playerId !== 'none') {
          const t = this.player(m.playerId);
          if (!t || t.out) return 'Pick a player still at the party.';
        }
        p.doorVote = m.playerId;
        p.ready = true; // voting (for someone or for nobody) is the choice for this phase
        this.checkAllReady();
        break;
      }
      case 'screen':
        this.live.set(p.id, { ...m.tile, playerId: p.id, since: Date.now() });
        break;
      case 'photoOpen': {
        if (!this.canSeePhoto(p, m.photoId)) return null;
        const key = `${p.id}|${m.photoId}`;
        const row = this.viewLog.get(key) ?? { playerId: p.id, photoId: m.photoId, opens: 0, ms: 0, openedAt: null, served: 0, servedAt: null };
        if (m.open && row.openedAt === null) {
          row.opens++;
          row.openedAt = Date.now();
        } else if (!m.open && row.openedAt !== null) {
          row.ms += Date.now() - row.openedAt;
          row.openedAt = null;
        }
        this.viewLog.set(key, row);
        break;
      }
      case 'saveAttempt':
        this.saveAttempts.push({ playerId: p.id, photoId: m.photoId, kind: m.kind.slice(0, 30), ts: Date.now() });
        if (this.saveAttempts.length > 300) this.saveAttempts.shift();
        break;
      default:
        return 'Unknown action.';
    }
    this.changed();
    return null;
  }

  private hostAct(m: ClientMsg, by = 'the host'): string | null {
    switch (m.t) {
      case 'settings':
        this.setSettings(m.settings);
        return null;
      case 'regenHouse':
        this.regenHouse(m.tierPhotos);
        return null;
      case 'uploadTier': {
        const u = this.uploads.find((x) => x.id === m.id);
        if (!u || this.phase !== 'lobby') return null;
        u.tier = Math.max(1, Math.min(6, Math.round(m.tier) || 1));
        this.houseFromUploads();
        return null;
      }
      case 'uploadRemove': {
        if (this.phase !== 'lobby') return 'Photos are locked in once the party starts.';
        this.uploads = this.uploads.filter((x) => x.id !== m.id);
        dropUpload(m.id);
        if (this.uploads.length) this.houseFromUploads();
        else this.regenHouse(this.lite() ? LITE_TIER_PHOTOS : DEFAULT_TIER_PHOTOS);
        return null;
      }
      case 'addBots': {
        const names = ['Ivy', 'Ana', 'Hana', 'Ben', 'Gus', 'Cy', 'Fay', 'Dee', 'Eli', 'Mo', 'Pip', 'Rue', 'Tam'];
        for (let i = 0; i < m.count; i++) {
          const free = names.filter((n) => !this.players.some((p) => p.name === n));
          const r = this.addPlayer(free[0] ?? 'Bot', null, true);
          if (typeof r === 'string') return r;
        }
        return null;
      }
      case 'kick': {
        const p = this.player(m.playerId);
        if (!p) return null;
        // a real ban: the seat is closed and this browser can't join again. Not by address: friends on the same Wi-Fi
        // share one, and a kick must not lock them all out.
        p.banned = true;
        if (p.device) this.bannedIds.add(`d:${p.device}`);
        // before roles are dealt there is nothing to undo: the seat simply goes
        if (this.phase === 'lobby' || this.phase === 'volunteer') {
          this.players = this.players.filter((x) => x !== p);
          if (this.phase === 'volunteer') {
            this.sys(`${p.name} was removed by ${by}.`);
            this.checkAllReady();
          }
        } else {
          if (!p.out) {
            p.removed = true;
            this.showOut(p, true);
          }
          for (const [k, row] of this.viewLog) if (row.playerId === p.id && row.openedAt !== null) this.viewLog.set(k, { ...row, openedAt: null });
          this.sys(`${p.name} was removed by ${by}.`);
          this.checkGreediesGone();
          if (this.phase !== 'ended') this.checkAllReady();
        }
        this.changed();
        return null;
      }
      case 'start':
        return this.start();
      case 'startNow':
        this.endBriefing(`${by[0].toUpperCase() + by.slice(1)} started the game.`);
        return null;
      case 'skip':
        if (this.briefing) this.endBriefing(`${by[0].toUpperCase() + by.slice(1)} started the game.`);
        else if (this.phase !== 'lobby' && this.phase !== 'ended') this.advance();
        return null;
      case 'pause':
        if (this.phase === 'lobby' || this.phase === 'ended') return null;
        if (m.paused !== this.paused) this.sys(m.paused ? 'The host paused the game.' : 'The host resumed the game.', 'main', 'event');
        this.pausedBy = m.paused ? 'host' : null;
        this.pauseVotes.clear();
        this.setPaused(m.paused);
        return null;
      case 'endGame':
        if (this.phase !== 'lobby' && this.phase !== 'ended') this.finish();
        return null;
      case 'pull': {
        const r = this.room(m.roomId);
        if (!r || !r.photos.length) return 'Nothing to pull there.';
        for (const ph of r.photos) for (const [k, row] of this.viewLog) if (row.photoId === ph.id && row.openedAt !== null) this.viewLog.set(k, { ...row, openedAt: null });
        r.holder = 'pulled';
        if (r.status === 'locked') r.status = 'opened';
        this.sys(`${by === 'the host' ? 'The Homeowner' : by[0].toUpperCase() + by.slice(1)} pulled the ${r.name} photos. They count as if they were on the wall.`);
        this.changed();
        return null;
      }
      case 'question': {
        const text = m.text.trim().slice(0, 240);
        if (!text) return null;
        this.question = text;
        this.pushChat({ id: uid('m'), channel: 'main', from: 'host', fromName: this.hostName, text, ts: Date.now(), kind: 'question' });
        this.changed();
        return null;
      }
      case 'tradeFill': {
        const e = this.fillTrade(String(m.id), m.uploadId ? String(m.uploadId) : null);
        if (!e) this.changed();
        return e;
      }
      case 'downloadAnswer': {
        const d = this.downloads.find((x) => x.id === m.id);
        if (!d || d.status !== 'pending') return null;
        d.status = m.approve ? 'approved' : 'declined';
        const p = this.player(d.playerId);
        if (p) this.note(p, m.approve ? `The Homeowner said yes: you can download ${d.label} without the watermark.` : `The Homeowner said no to downloading ${d.label}.`, m.approve ? 'good' : 'info');
        this.changed();
        return null;
      }
      case 'favComment': {
        const c = this.comments.find((x) => x.id === m.id);
        if (!c) return 'That comment is gone.';
        if (this.comments.some((x) => x.photoId === c.photoId && x.favourite)) return 'You already picked a favourite on this photo.';
        const p = this.player(c.playerId);
        if (!p || p.out) return 'That guest has left the party.';
        const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
        if (!this.giveKey(p, shape, HAND_MAX, "host's favourite comment")) return `${p.name}'s hands are full.`;
        c.favourite = true;
        const room = this.rooms.find((r) => r.photos.some((ph) => ph.id === c.photoId));
        // a favourite on a stolen photo is announced in the Greedy Chat only: the main chat would name a Greedy to the room
        const hidden = !!room && room.holder !== 'wall';
        this.pushChat({ id: uid('m'), channel: hidden ? 'side' : 'main', from: 'host', fromName: this.hostName, text: `loved ${p.name}'s comment on the ${room?.name ?? 'photo'} and gave them a key.`, ts: Date.now(), kind: 'award' });
        this.note(p, `The Homeowner loved your comment "${c.text.slice(0, 60)}" and gave you a ${shape} key.`, 'good');
        this.changed();
        return null;
      }
      case 'award': {
        const p = this.player(m.playerId);
        if (!p || p.out) return 'Pick a player still at the party.';
        if (!this.giveKey(p, m.shape, HAND_MAX, 'from the host')) return `${p.name}'s hands are full.`;
        this.pushChat({ id: uid('m'), channel: 'main', from: 'host', fromName: this.hostName, text: `gave ${p.name} a key for their answer.`, ts: Date.now(), kind: 'award' });
        this.note(p, `The Homeowner liked your answer and gave you a ${m.shape} key.`, 'good');
        this.changed();
        return null;
      }
      case 'chat': {
        const text = m.text.trim().slice(0, 400);
        if (!text || m.channel !== 'main') return null;
        if (!this.chatOpen()) return 'The main chat is quiet at night.';
        this.pushChat({ id: uid('m'), channel: 'main', from: 'host', fromName: this.hostName, text, ts: Date.now() });
        this.changed();
        return null;
      }
      default:
        return null;
    }
  }

  canSeePhoto(p: Player, photoId: string) {
    return this.rooms.some((x) => x.photos.some((ph) => ph.id === photoId) && x.status !== 'locked' && this.roomVisibleTo(x, p));
  }
  roomVisibleTo(r: Room, p: Player | null) {
    if (!p) return r.holder !== 'pulled'; // host sees all but pulled
    if (p.banned) return false;
    if (r.holder === 'wall') return true;
    if (r.holder === 'stash') return isGreedy(p.role);
    if (r.holder === `p:${p.id}`) return true;
    return false;
  }

  // ---------- images ----------
  /** Which pieces of a cut photo this viewer can see (the host sees them all). */
  piecesFor(photoId: string, me: Player | null) {
    const g = this.pieceRooms(photoId);
    if (!g.length || !me) return undefined;
    return { of: g[0].piece!.of, shown: g.filter((x) => x.status !== 'locked' && this.roomVisibleTo(x, me)).map((x) => x.piece!.idx) };
  }
  /**
   * An image for the browser holding this key, or null if they may not have it. 'p' is a photo (watermarked with the
   * viewer's name, unfound pieces fogged); 't' is the blurred teaser behind a locked door.
   */
  image(key: string, kind: string, id: string, clean: boolean, small = false): Promise<Buffer> | null {
    const isHost = key === this.hostImgKey;
    const me = isHost ? null : this.players.find((x) => x.imgKey === key);
    if (!isHost && (!me || me.banned)) return null;
    if (kind === 'p') {
      const room = this.rooms.find((r) => r.photos.some((ph) => ph.id === id));
      const ph = room?.photos.find((x) => x.id === id);
      if (!room || !ph) return null;
      if (me && !this.canSeePhoto(me, id)) return null;
      const approved = !!me && clean && this.downloads.some((d) => d.playerId === me.id && d.photoId === id && d.status === 'approved');
      const thumb = small && !approved && !isHost;
      if (me && !thumb) {
        // the server's own record: a full-size copy went to this player's browser, whatever their browser reports
        const k = `${me.id}|${id}`;
        const row = this.viewLog.get(k) ?? { playerId: me.id, photoId: id, opens: 0, ms: 0, openedAt: null, served: 0, servedAt: null };
        row.served++;
        row.servedAt = Date.now();
        this.viewLog.set(k, row);
        this.changed();
      }
      return viewImage(ph.src, { pieces: this.piecesFor(id, me ?? null), watermark: isHost || approved ? null : `${me!.name} · ${this.code}`, small: thumb });
    }
    if (kind === 'u') return isHost && this.uploads.some((u) => u.id === id) ? uploadThumb(id) : null;
    if (kind === 't') {
      const r = this.room(id);
      if (!r || !this.lite()) return null;
      // a room that was emptied keeps only its heaviest blur, for the "STOLEN" card
      if (r.status !== 'locked') return r.photos.length ? teaserImage(r.photos[0].src, r.teaserX, 0) : null;
      return teaserImage(r.photos[0]?.src ?? r.decoy, r.teaserX, teaserLevel(r.holes.filter((h) => h.done).length, r.holes.length));
    }
    return null;
  }

  // ---------- views ----------
  view(viewer: { kind: 'host' } | { kind: 'player'; p: Player }): GameView {
    const isHost = viewer.kind === 'host';
    const me = viewer.kind === 'player' ? viewer.p : null;
    const imgBase = `/img/${this.code}/${isHost ? this.hostImgKey : me!.imgKey}`;
    const ended = this.phase === 'ended';
    const openF = this.openFloor();
    const rooms: RoomView[] = this.rooms.map((r) => {
      const known = r.status !== 'locked';
      const see = this.roomVisibleTo(r, me);
      let where: RoomView['where'] = 'none';
      if (r.holder === 'wall') where = 'wall';
      else if (r.holder === 'pulled') where = 'pulled';
      else if (r.holder === 'traded') where = 'traded';
      else if (r.holder && r.status === 'opened') where = 'lifted';
      else if (r.status === 'stolen') where = 'greedy';
      return {
        id: r.id,
        floor: r.floor,
        name: r.name,
        plate: r.plate,
        status: r.status,
        keysNeeded: this.keysNeeded(r),
        extraKeys: this.extraKeys(r),
        lock: r.lockRevealed || ended ? r.lock : undefined,
        clues: r.clues.map((c) => ({ shape: c.shape, count: c.count })),
        empty: known || isHost || ended ? r.photos.length === 0 : undefined,
        gag: r.status === 'emptyOpened' || isHost || ended ? r.gag : undefined,
        where,
        frame: r.frame ?? undefined,
        photos: see
          ? r.photos.map((ph, i) => {
              const pieces = r.piece && !isHost ? this.piecesFor(ph.id, me) : undefined;
              return {
                id: ph.id,
                roomId: r.id,
                label: r.piece ? `Half photo · piece in the ${r.name}` : `${r.name} · photo ${i + 1} of ${r.photos.length}`,
                floor: r.floor,
                tierName: this.tierLabel(r.floor, isHost),
                hue: ph.hue,
                // the version changes when a new piece turns up, so the browser fetches the fuller picture
                src: isHost || r.status !== 'locked' ? `${imgBase}/p/${ph.id}.webp?v=${pieces ? pieces.shown.join('') : 'all'}` : undefined,
                pieces,
              };
            })
          : undefined,
        points: this.floorPoints(r.floor), // per photo; the photo count stays hidden until it opens
        takenBy: ended || isHost ? r.takenBy.map((id) => this.player(id)?.name ?? '?') : undefined,
        pickedTonight: this.bowl.roomId === r.id && (this.lite() ? this.phase === 'pick' || this.phase === 'plan' : this.phase !== 'pick'),
        holes: r.holes.length
          ? r.holes.map((h, i): HoleView => ({
              done: h.done,
              shape: !h.shape ? 'any' : h.done || h.seen || isHost || ended || (me && this.knowsHole(me, r, i)) ? h.shape : '?',
              jammed: h.jam && !h.done ? true : undefined,
            }))
          : undefined,
        sealed: this.sealedFor(r) ? this.missingTiers() : undefined,
        teaser: this.lite() && r.status === 'locked' ? `${imgBase}/t/${r.id}.webp?v=${teaserLevel(r.holes.filter((h) => h.done).length, r.holes.length)}` : undefined,
        stolenTeaser: this.lite() && r.photos.length && (r.holder === 'stash' || r.status === 'stolen') ? `${imgBase}/t/${r.id}.webp?v=stolen` : undefined,
        said: this.lite()
          ? this.claims
              .filter((c) => c.roomId === r.id && c.by !== 'house' && (c.full !== undefined || c.shape))
              .map((c) => ({ by: this.player(c.by)?.name ?? '?', round: c.round, full: c.full, shape: c.shape }))
          : undefined,
        tradeIn: r.tradeIn || undefined,
      };
    });
    const players: PlayerView[] = this.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isBot: p.isBot,
      connected: p.isBot || p.connected,
      out: p.out,
      revealedRole: p.out || ended ? p.role ?? undefined : undefined,
      inBowl: (this.bowl.contributions.get(p.id)?.length ?? 0) > 0,
      ready: p.ready,
    }));
    const canSide = isGreedy(me?.role) && !me!.out;
    const chat = this.chat.filter((c) => {
      if (c.channel === 'main') return true;
      if (c.channel === 'side') return canSide;
      if (c.channel === 'porch') return isHost || !!me?.out || ended;
      return false;
    });
    const view: GameView = {
      code: this.code,
      you: isHost ? 'host' : 'player',
      phase: this.phase,
      round: this.round,
      endsAt: this.paused ? null : this.endsAt,
      leaderId: this.leaderId,
      paused: this.paused,
      settings: isHost ? this.settings : { ...this.settings, rooms: [], tiers: this.settings.tiers.map((_, i) => this.tierLabel(i + 1, false)) },
      floors: [1, 2, 3, 4, 5, 6].map((f) => ({
        floor: f,
        tierName: this.tierLabel(f, isHost),
        openForPick: this.phase !== 'lobby' && f <= openF,
        openForResearch: this.phase !== 'lobby' && f <= this.researchFloor(),
        found: this.floorFound(f),
        extraKeys: this.lite() ? 0 : [1, 2, 3, 4, 5].filter((g) => g < f && !this.floorFound(g)).length * EXTRA_KEY_PER_HIDDEN_FLOOR,
        // lite players don't get this count: it would tell them which doors are empty without peeking
        photoRoomsLeft: this.lite() && !isHost ? -1 : this.rooms.filter((r) => r.floor === f && r.photos.length && r.status === 'locked' && r.holder !== 'pulled').length,
      })),
      rooms,
      players,
      hostName: this.hostName,
      hostConnected: this.hostConnected,
      chat: chat.slice(-250),
      bowl: { roomId: this.bowl.roomId, contributors: [...this.bowl.contributions.entries()].filter(([, k]) => k.length).map(([id]) => id) },
      pickTally: this.pickTally(),
      doorTally: this.doorTally(),
      question: this.question,
      morning: this.morning,
      morningRound: this.morningRound,
      wallPoints: this.wallPoints(),
      mode: this.settings.mode,
      feed: this.feed.slice(-8),
      reveal: this.reveal,
      wrongLeft: this.lite() ? this.wrongLeft() : 0,
      greedyPoints: this.lite() ? this.stashPoints() : 0,
      tiersFound: this.lite() ? [1, 2, 3, 4, 5, 6].filter((f) => this.rooms.some((r) => r.floor === f && r.photos.length) && this.tierFound(f)) : [],
      pausedBy: this.paused ? this.pausedBy ?? 'host' : null,
      briefing: this.briefing ? { waiting: this.briefingWaiting().map((p) => p.name), me: !!me && this.briefed.has(me.id) } : null,
      pauseVotes: this.pauseVoters().filter((q) => this.pauseVotes.has(q.id)).map((q) => q.name),
      pauseNeed: this.pauseNeed(),
      trade: this.lite() ? this.tradeView() : null,
      canTrade: !!me && !me.out && this.canTrade(),
      turned: Object.fromEntries(this.players.filter((p) => p.turnedToday).map((p) => [p.id, p.turnedToday!])),
      comments: this.comments.filter((c) => {
        const r = this.rooms.find((x) => x.photos.some((ph) => ph.id === c.photoId));
        return !!r && this.roomVisibleTo(r, isHost ? null : me ?? null);
      }),
      rolesInPlay: this.phase === 'lobby' || this.phase === 'volunteer' ? [] : this.rolesInPlay(),
      me: me
        ? {
            id: me.id,
            role: me.role,
            hand: me.hand,
            keyLog: me.keyLog,
            downloads: this.downloads.filter((d) => d.playerId === me.id),
            notebook: me.notebook,
            night: me.night,
            power: me.power,
            lastGuard: me.lastGuard,
            partners: isGreedy(me.role) ? this.players.filter((q) => isGreedy(q.role) && q !== me).map((q) => q.id) : [],
            stash: isGreedy(me.role)
              ? {
                  roomIds: this.rooms.filter((r) => r.holder === 'stash').map((r) => r.id),
                  pockets: Object.fromEntries(this.rooms.filter((r) => r.holder === 'stash').map((r) => [r.id, this.pocketOf(r) ?? ''])),
                  acts: this.players.filter((q) => isGreedy(q.role) && !q.out && q.gact).map((q) => ({ playerId: q.id, act: q.gact! })),
                }
              : null,
            greedyAct: me.gact,
            picks: me.picks,
            picked: me.role === 'lockpicker' ? Object.fromEntries(this.rooms.filter((r) => r.picked > 0 && r.status === 'locked').map((r) => [r.id, r.picked])) : {},
            lastJailed: me.lastJailed,
            collection: this.rooms.filter((r) => r.holder === `p:${me.id}`).map((r) => r.id),
            collect: me.collect,
            volunteered: me.volunteered,
            pickVote: me.pickVote,
            keysTurned: this.bowl.contributions.get(me.id)?.length ?? 0,
            doorVote: me.doorVote,
            partingLeft: me.partingLeft,
            out: me.out,
            reward: me.reward,
          }
        : null,
      host: isHost
        ? {
            live: this.players.map((p) => this.live.get(p.id) ?? { playerId: p.id, screen: p.isBot ? 'house' : 'away', since: Date.now() }),
            viewLog: [...this.viewLog.values()].map((v) => ({ playerId: v.playerId, photoId: v.photoId, opens: v.opens, ms: v.ms + (v.openedAt ? Date.now() - v.openedAt : 0), open: v.openedAt !== null, served: v.served, servedAt: v.servedAt })),
            saveAttempts: this.saveAttempts.slice(-60),
            downloads: this.downloads.slice(-40),
            roles: this.players.map((p) => ({ playerId: p.id, role: p.role, out: p.out })),
            uploads: this.phase === 'lobby' ? this.uploads.map((u) => ({ ...u, thumb: `${imgBase}/u/${u.id}.webp` })) : [],
            uploadUrl: `/upload/${this.code}/${this.hostImgKey}`,
            tradeAsk:
              this.trade?.status === 'waiting'
                ? {
                    id: this.trade.id,
                    tier: this.trade.tier,
                    secondsLeft: Math.max(0, Math.round(((this.trade.passedAt ?? Date.now()) + TRADE_HOST_SECONDS * 1000 - Date.now()) / 1000)),
                    spares: this.spares(this.trade.tier).map((u) => ({ id: u.id, thumb: `${imgBase}/u/${u.id}.webp` })),
                  }
                : null,
            holders: this.rooms
              .filter((r) => r.holder === 'stash' || r.holder?.startsWith('p:'))
              .map((r) => ({ roomId: r.id, holder: r.holder === 'stash' ? `${this.player(this.pocketOf(r) ?? '')?.name ?? '?'}'s pocket (Greedy board)` : this.player(r.holder!.slice(2))?.name ?? '?' })),
          }
        : null,
      end: ended ? this.end : null,
      serverNow: Date.now(),
    };
    return view;
  }
}
