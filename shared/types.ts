// Shared types and constants for Behind Closed Doors.
// Numbers marked (guess) in the design doc live here so playtests can tune them.

export const SHAPES = ['Heart', 'Star', 'Moon', 'Flame'] as const;
export type Shape = (typeof SHAPES)[number];
export type KeyCount = Record<Shape, number>;

/** The game ends when the master bedroom opens. This is only a safety cap in case it never does. */
export const ROUNDS = 12;
export const HAND_MAX = 5;
export const FLOOR_KEYS = [3, 3, 4, 4, 5, 7]; // keys in each lock, floors 1..6 (guess)
export const FLOOR_POINTS = [1, 2, 3, 4, 5, 8]; // points per room, floors 1..6 (guess)
export const EXTRA_KEY_PER_HIDDEN_FLOOR = 1; // any-shape keys a lock needs for each lower floor with no photos found yet
export const MASTER_MIN_PLAYERS = 4; // master bedroom bowl needs keys from 4+ players
export const DEFAULT_TIERS = ['Dressed', 'No shirt', 'No pants', 'No bra', 'No panties', 'Fully nude'];
export const PARTING_LINES_PER_DAY = 1;

/** Lite mode (the default): fewer roles, keyholes that stay turned, nightly rewards, no day limit. */
export type GameMode = 'lite' | 'advanced';
/** Lite has no day limit: the party ends when the master bedroom opens. This is only a safety cap. */
export const LITE_ROUNDS = 40;
/** Quick party phase clocks (seconds at normal pace). A phase also ends early once everyone is done. */
/** Most uploaded photos a party can hold, and most per tier the quick-party house uses (the master bedroom takes up to 10). */
export const MAX_UPLOADS = 60;
export const LITE_MAX_PER_TIER = 6;
export const LITE_PHASE_SECONDS: Partial<Record<Phase, number>> = { night: 180, morning: 180, pick: 150, plan: 150 };
/** Lite: the Guests win when the master bedroom opens if their board holds at least this many times the Greedy board's points. */
export const LITE_GUEST_FACTOR = 2;
/** Lite difficulty by tier (floor 1..6). Locks grow steeply: keyholes per honest player, and how many are picky. */
export const LITE_LOCK_SHARE = [0.4, 0.6, 0.85, 1.15, 1.5, 2.1];
export const LITE_PICKY = [1, 2, 3, 3, 4, 5];
/** Lite points per photo by tier: higher tiers are worth far more. */
export const LITE_FLOOR_POINTS = [1, 2, 4, 6, 9, 15];
/** Lite trade-ins: the party gives up this many board photos for one brand-new photo one tier above the best of them. */
export const TRADE_COST = 2;
/** The new photo is worth everything given up plus this share of its tier's points (rounded up), so trading always pays. */
export const TRADE_BONUS = 1;
/** Highest tier a trade-in can bring (the master bedroom's tier can't be bought). */
export const TRADE_MAX_TIER = 5;
/** Seconds the host has to add the traded-for photo before the house fills in a placeholder. */
export const TRADE_HOST_SECONDS = 180;
/** The longest the first night waits for walkthroughs before it starts anyway (so one idle tab can't hold a party forever). */
export const BRIEFING_MAX_SECONDS = 300;
/** Lite role text, where it differs from the advanced game. */
export const LITE_BLURBS: Partial<Record<RoleId, string>> = {
  guest: 'Peek at locks at night (you see one picky keyhole), pool clues in the morning, vote for the door of the day, then turn a key in it or hold yours. Keyholes stay turned. A little prize every night.',
  locksmith: 'When you peek at a lock at night, your light touch also turns one of its keyholes for free. Nobody learns it was you.',
  butler: 'Each night, stand guard at one door or the photo board. No Lockpicker can pick or lift there tonight. Not the same place two nights running, except the master bedroom.',
  lockpicker: 'You hold keys like everyone else, plus lockpicks: 1 to start and 1 more each night. Lockpicks turn keyholes of any lock at night. If you turn the last keyhole, the photos go into your pocket and onto the Greedy board. Lifting a photo off the board takes 3 lockpicks. Everyone sees who turned which key by day, so blend in.',
};

export type RoleId =
  | 'guest'
  | 'locksmith'
  | 'butler'
  | 'nightowl'
  | 'eavesdropper'
  | 'lockpicker'
  | 'jailer'
  | 'forger'
  | 'collector';
export type Side = 'party' | 'greedies' | 'collector';
export const GREEDY_ROLES: RoleId[] = ['lockpicker', 'jailer', 'forger'];
export const isGreedy = (r: RoleId | null | undefined) => !!r && ROLES[r].side === 'greedies';
/** One lockpick opens this many keyholes before it breaks. The Lockpicker uses one pick a night. */
export const KEYHOLES_PER_PICK = 2;
/** Lifting a photo off the board costs this many lockpicks. */
export const LIFT_PICKS = 3;

export const ROLES: Record<RoleId, { name: string; side: Side; blurb: string }> = {
  guest: { name: 'Guest', side: 'party', blurb: 'No power beyond your keys and your try. Talk, share, and turn your keys at the door.' },
  locksmith: {
    name: 'Locksmith',
    side: 'party',
    blurb: 'When you try a key shape in a lock, you learn exactly how many of that shape it takes.',
  },
  butler: {
    name: 'Butler',
    side: 'party',
    blurb:
      'Each night, stand guard at one door or the gallery wall. Nobody can steal there tonight. You learn if someone tried. Not the same place two nights running.',
  },
  nightowl: {
    name: 'Night Owl',
    side: 'party',
    blurb: 'Each night, watch one door or the gallery wall and learn the names of everyone who went there.',
  },
  eavesdropper: {
    name: 'Eavesdropper',
    side: 'party',
    blurb: "Each night, pick one player who turned keys at today's door and learn exactly which keys they used.",
  },
  lockpicker: {
    name: 'Lockpicker',
    side: 'greedies',
    blurb: 'A Greedy. You hold keys like everyone else, plus lockpicks: 3 to start, 1 more each night, and 1 more when you stay by the photo board. Each night, use one lockpick to pick 2 keyholes of a locked door, even the master bedroom. Picked keyholes stay picked, and once every keyhole is done the photos go to the stash. Or spend 3 lockpicks to lift a photo off the board. You go there instead of making a try.',
  },
  jailer: {
    name: 'Jailer',
    side: 'greedies',
    blurb: 'A Greedy. Each night, lock one player in their room: they lose their whole night (no try, no peek, no power). Not the same player two nights running.',
  },
  forger: {
    name: 'Forger',
    side: 'greedies',
    blurb: 'A Greedy. Each night, plant a fake note about a lock ("The Gym lock takes 2 Moons"). It looks exactly like a real clue.',
  },
  collector: {
    name: 'Collector',
    side: 'collector',
    blurb:
      'You work alone. At night you may open a room alone with keys from your own hand, or swipe a photo off the board. Either way the photos are yours. Win by holding 4+ points without being shown out.',
  },
};

export type Phase = 'lobby' | 'volunteer' | 'night' | 'morning' | 'talk' | 'pick' | 'bowl' | 'plan' | 'ended';

export const PHASE_INFO: Record<Phase, { label: string; seconds: number; hint: string }> = {
  lobby: { label: 'Lobby', seconds: 0, hint: 'The host is setting up the house.' },
  volunteer: { label: 'Before the party', seconds: 15, hint: 'Answer in secret. Everyone sees this screen.' },
  night: { label: 'Night', seconds: 60, hint: 'Go to one place. Try a lock, peek through a keyhole, or linger by the wall.' },
  morning: { label: 'Morning', seconds: 30, hint: "Yesterday's door opens, or doesn't. Your results arrive in private." },
  talk: { label: 'Table talk', seconds: 180, hint: 'Share what you learned, work out locks, hand over keys, argue.' },
  pick: { label: 'The pick', seconds: 45, hint: 'Vote for the one room the party will try to open tonight.' },
  bowl: { label: 'At the door', seconds: 45, hint: 'Turn your keys in the lock, in secret. Everyone sees who turned something, not what.' },
  plan: {
    label: 'The plan & the front door',
    seconds: 120,
    hint: 'Agree who researches what tonight. You may vote to show one player out.',
  },
  ended: { label: 'The party is over', seconds: 0, hint: '' },
};

export type Speed = 'normal' | 'fast' | 'manual';
export const SPEED_FACTOR: Record<Speed, number> = { normal: 1, fast: 0.25, manual: 0 };

export type GagId = 'clown' | 'cat' | 'chicken';
export const GAGS: Record<GagId, string> = {
  clown: 'A clown on a spring!',
  cat: 'A very startled cat!',
  chicken: 'A rubber chicken!',
};

export const AVATARS = [
  'fox',
  'cat',
  'witch',
  'traveller',
  'bear',
  'ghost',
  'moss',
  'owl',
  'frog',
  'raccoon',
  'bunny',
  'punk',
  'sloth',
  'tux',
  'dragon',
  'mushroom',
  'beanie',
  'sheep',
  'monkey',
  'dapper_monkey',
  'gorilla',
  'boss_gorilla',
  'diva_cat',
  'party_cat',
  'gent_raccoon',
  'cozy_bunny',
  'pig',
  'glam_cat',
  'glam_bunny',
  'glam_fox',
  'glam_witch',
  'glam_owl',
  'glam_raccoon',
  'glam_pig',
  'leather_fox',
  'harness_gorilla',
  'leather_raccoon',
  'leather_pig',
  'suit_man',
  'masked_wolf',
  'masked_pig',
  'fedora_gorilla',
  'denim_cat',
  'pink_pig',
  'sunny_bunny',
  'latex_wolf',
  'cozy_otter',
  'sailor_otter',
  'glam_otter',
  'tux_otter',
  'kangaroo',
  'autumn_witch',
  'moon_witch',
  'swamp_witch',
  'holiday_goblin',
] as const;
export type Avatar = (typeof AVATARS)[number];

// ---------- Lobby setup ----------

export interface RoomSetup {
  id: string;
  floor: number; // 1..6
  name: string;
  plate: string; // name plate; "Mystery" allowed
  photos: number; // 0 = empty room
  gag: GagId | 'random';
  piece?: { group: string; idx: number; of: number }; // lite: this room holds one piece of a photo cut into `of` pieces
}

export interface Settings {
  photoCount: number; // total photos in the set
  tierPhotos: number[]; // photos the host added in each tier, floor 1 first
  tiers: string[]; // 6 tier names, floor 1 first
  rooms: RoomSetup[];
  speed: Speed;
  rating: string;
  events: boolean; // stub: house events come later
  keysPerDay: number; // quick party: keys each player may turn at the door of the day (1 to 3)
  mode: GameMode;
}

// ---------- Views sent to clients ----------

export type Place = { kind: 'room'; roomId: string } | { kind: 'wall' };

export type NightChoice =
  | { kind: 'try'; roomId: string; shape: Shape }
  | { kind: 'peek'; roomId: string }
  | { kind: 'linger' };

export type RoomStatus = 'locked' | 'opened' | 'emptyOpened' | 'stolen';

export interface PhotoView {
  id: string;
  roomId: string;
  label: string; // "Study · photo 1 of 2"
  floor: number;
  tierName: string;
  hue: number; // fallback colour
  src?: string; // the image, made for this viewer on the server (watermarked, unfound pieces fogged)
  pieces?: { of: number; shown: number[] }; // lite: a cut photo, and which pieces this viewer can see
}

export interface PhotoComment {
  id: string;
  photoId: string;
  playerId: string;
  playerName: string;
  text: string;
  ts: number;
  favourite: boolean;
}

export const COMMENTS_PER_PHOTO = 3;

/** Lite: one keyhole of a lock. shape 'any' takes any key; '?' is a picky keyhole whose shape you don't know yet. */
export interface HoleView {
  shape: Shape | 'any' | '?';
  done: boolean;
  jammed?: boolean; // stuck until every tier below this floor is found; keys can't turn it (lockpicks can force it)
}

/** Lite: a trade-in the party is voting on, waiting for the host, or just finished. */
export interface TradeView {
  id: string;
  round: number;
  by: string; // proposer's name
  photoIds: string[];
  labels: string[]; // what goes, e.g. "Study ★"
  tier: number; // the tier of the new photo
  worth: number; // points the new photo will be worth on the guest board
  yes: string[];
  no: string[];
  need: number; // yes votes needed
  status: 'voting' | 'waiting' | 'done' | 'failed';
  newPhotoId?: string;
}

/** Lite: a public moment at a door, shown as a toast. */
export interface FeedItem {
  id: string;
  kind: 'click' | 'bounce' | 'open' | 'steal' | 'lucky';
  roomId: string;
  text: string;
  ts: number;
}

/** Lite: the keys turned at the door of the day, revealed one at a time. */
export interface RevealView {
  id: string;
  round: number;
  roomId: string;
  total: number;
  startDone: number;
  steps: { shape: Shape; by: string; ok: boolean; done: number; picky: boolean }[];
  opened: boolean;
  nobody: string[];
  held: string[]; // chose to hold their keys today
  empty: boolean; // the door opened on an empty room
  gag?: GagId; // what jumps out of an empty room
  completed: boolean; // the last piece of a photo
}

/** Lite: the little prize each player gets every night. */
export interface Reward {
  round: number;
  kind: 'key' | 'keys' | 'hint' | 'lucky';
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  text: string;
}

export interface RoomView {
  id: string;
  floor: number;
  name: string;
  plate: string;
  status: RoomStatus;
  keysNeeded: number; // its shapes plus extraKeys
  extraKeys: number; // any-shape keys on top, one per lower floor with no photos found yet
  lock?: KeyCount; // shown to all once the door opens
  clues: { shape: Shape; count: number }[]; // notes the party found in rooms below
  empty?: boolean; // known once opened (host always knows)
  gag?: GagId; // known once opened empty (host always knows)
  where?: 'wall' | 'lifted' | 'greedy' | 'pulled' | 'traded' | 'none'; // where the photos are now (public part)
  frame?: number; // gallery wall frame index
  photos?: PhotoView[]; // only if this viewer may see them
  points: number;
  takenBy?: string[]; // names, end reveal / host only
  pickedTonight?: boolean;
  holes?: HoleView[]; // lite only
  sealed?: number[]; // lite: the master bedroom is sealed until a photo from each of these tiers is found
  stolenTeaser?: string; // lite: the heaviest blur of a photo the Greedies took, for the "STOLEN" card
  teaser?: string; // lite: a blurred glimpse behind a locked door, made on the server (empty doors show a decoy)
  said?: { by: string; round: number; full?: boolean; shape?: Shape }[]; // lite: what players told the table about this door
  tradeIn?: boolean; // lite: not a door, a photo the party got by trading others in
}

export interface FloorView {
  floor: number;
  tierName: string;
  openForPick: boolean;
  openForResearch: boolean;
  found: boolean; // a photo on this floor has been found (or it holds none)
  extraKeys: number; // any-shape keys added to each lock on this floor right now
  photoRoomsLeft: number; // rooms on this floor still holding photos behind locked doors
}

export interface PlayerView {
  id: string;
  name: string;
  avatar: Avatar;
  isBot: boolean;
  connected: boolean;
  out: boolean;
  revealedRole?: RoleId;
  inBowl: boolean; // put something in today's bowl
  ready: boolean; // finished this phase's action (night/pick/bowl/plan)
}

export type Channel = 'main' | 'side' | 'porch';
export interface ChatMsg {
  id: string;
  channel: Channel;
  from: string; // player id, 'host' or 'system'
  fromName: string;
  text: string;
  ts: number;
  kind?: 'question' | 'parting' | 'award' | 'event';
}

export interface Note {
  round: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
  roomId?: string;
}

export interface MorningItem {
  kind: 'opened' | 'wouldNotTurn' | 'letIn' | 'emptyGag' | 'lifted' | 'shownOut' | 'relocked' | 'info' | 'noPick';
  text: string;
  roomId?: string;
  gag?: GagId;
}

export interface Tally {
  id: string; // room id / player id / 'none'
  votes: number;
  voters: string[]; // voter names (votes are public)
}

export interface StashView {
  roomIds: string[];
  /** Whose pocket each stolen room's photos sit in. Showing that Greedy out puts them back on the guest board. */
  pockets: Record<string, string>; // roomId -> playerId
  acts: { playerId: string; act: GreedyAct }[]; // what each Greedy plans tonight
}

/** A Greedy's own night move. */
export type GreedyAct =
  | { kind: 'pick'; roomId: string }
  | { kind: 'lift'; roomId: string }
  | { kind: 'jail'; targetId: string }
  | { kind: 'forge'; roomId: string; shape: Shape; count: number };

/** One line in a player's key history: where a key came from or went. */
export interface KeyEvent {
  round: number;
  shape: Shape | 'Lockpick';
  gain: boolean;
  why: string;
}

export interface DownloadRequest {
  id: string;
  playerId: string;
  playerName: string;
  photoId: string;
  label: string;
  status: 'pending' | 'approved' | 'declined';
  ts: number;
}

export interface MeView {
  id: string;
  role: RoleId | null;
  hand: Shape[];
  keyLog: KeyEvent[];
  downloads: DownloadRequest[];
  notebook: Note[];
  night: NightChoice | null;
  power: Place | string | null; // butler/nightowl place, eavesdropper target id
  lastGuard: string | null;
  partners: string[]; // Greedy teammates
  greedyAct: GreedyAct | null;
  picks: number; // the Lockpicker's lockpicks (2 to start, 1 more each night)
  picked: Record<string, number>; // keyholes the Lockpicker has already picked, by room
  lastJailed: string | null; // who the Jailer locked in last night
  stash: StashView | null;
  collection: string[]; // room ids held by the collector
  collect: { roomId: string; keys: Shape[]; swipe?: boolean } | null; // collector's night plan: open a door alone, or swipe a photo off the board
  volunteered: boolean | null;
  pickVote: string | null;
  keysTurned: number; // quick party: keys this player has turned at the door of the day so far
  doorVote: string | null;
  partingLeft: number;
  out: boolean;
  reward: Reward | null; // lite: last night's prize
}

export interface LiveTile {
  playerId: string;
  screen: 'house' | 'living' | 'gallery' | 'photo' | 'chat' | 'room' | 'lobby' | 'away';
  photoId?: string;
  zoom?: { x: number; y: number; scale: number };
  since: number;
}

export interface ViewLogRow {
  playerId: string;
  photoId: string;
  opens: number;
  ms: number;
  open: boolean;
  served: number; // full-size copies the server sent to this player (counted on the server)
  servedAt: number | null;
}

export interface SaveAttempt {
  playerId: string;
  photoId: string;
  kind: string;
  ts: number;
}

export interface HostExtra {
  live: LiveTile[];
  viewLog: ViewLogRow[];
  saveAttempts: SaveAttempt[];
  holders: { roomId: string; holder: string }[]; // who holds stolen photos
  roles: { playerId: string; role: RoleId | null; out: boolean }[]; // the host sees who is who
  uploads: { id: string; tier: number; thumb: string }[]; // the host's own photos, by tier (lobby)
  uploadUrl: string; // where the host's browser posts new photos
  downloads: DownloadRequest[];
  /** Lite: a trade-in passed and the host should add a photo of this tier now. */
  tradeAsk: { id: string; tier: number; secondsLeft: number; spares: { id: string; thumb: string }[] } | null;
}

export interface EndReveal {
  winners: string[];
  wallPoints: number;
  stashPoints: number;
  lines: string[];
  roles: { playerId: string; name: string; role: RoleId; out: boolean }[];
  thefts: { roomId: string; roomName: string; by: string[] }[];
}

export interface GameView {
  code: string;
  you: 'host' | 'player' | 'none';
  phase: Phase;
  round: number;
  endsAt: number | null;
  paused: boolean;
  settings: Settings;
  floors: FloorView[];
  rooms: RoomView[];
  players: PlayerView[];
  hostName: string;
  leaderId: string | null; // in a guest-led party, the guest who sets up and starts it
  hostConnected: boolean;
  chat: ChatMsg[];
  bowl: { roomId: string | null; contributors: string[] };
  pickTally: Tally[];
  doorTally: Tally[];
  question: string | null;
  morning: MorningItem[];
  morningRound: number;
  wallPoints: number;
  comments: PhotoComment[];
  mode: GameMode;
  feed: FeedItem[]; // lite
  reveal: RevealView | null; // lite
  wrongLeft: number; // lite: innocent guests the party can still show out before the Lockpickers win
  greedyPoints: number; // lite: points on the Greedy board (public: everyone sees which doors were stolen)
  tiersFound: number[]; // lite: tiers with a photo found (on either board)
  turned: Record<string, string>; // lite: who turned a key (room id) or held ('hold') today. Public.
  pausedBy: 'host' | 'party' | null; // who paused the game
  /** The opening hold: night 1 waits for these players to finish their walkthrough. me = this viewer is done. */
  briefing: { waiting: string[]; me: boolean } | null;
  pauseVotes: string[]; // names asking to pause (or, while paused, to resume)
  pauseNeed: number; // votes it takes: most of the people still at the party
  trade: TradeView | null; // lite: today's trade-in
  canTrade: boolean; // lite: a trade-in may be proposed right now
  rolesInPlay: RoleId[];
  me: MeView | null;
  host: HostExtra | null;
  end: EndReveal | null;
  serverNow: number;
}

// ---------- Client -> server messages ----------

export type ClientMsg =
  | { t: 'createGame'; name: string }
  | { t: 'soloGame'; name: string; avatar: Avatar; device?: string }
  | { t: 'partyGame'; name: string; avatar: Avatar; device?: string } // a guest-led party: bot homeowner, friends join by code
  | { t: 'joinGame'; code: string; name: string; avatar: Avatar; device?: string }
  | { t: 'resume'; code: string; token: string }
  | { t: 'settings'; settings: Partial<Settings> }
  | { t: 'regenHouse'; tierPhotos: number[] }
  | { t: 'uploadTier'; id: string; tier: number } // host: move an uploaded photo to another tier
  | { t: 'uploadRemove'; id: string }
  | { t: 'addBots'; count: number }
  | { t: 'kick'; playerId: string }
  | { t: 'start' }
  | { t: 'skip' }
  | { t: 'startNow' } // host or party leader: end the opening hold and start night 1
  | { t: 'pause'; paused: boolean }
  | { t: 'endGame' }
  | { t: 'pull'; roomId: string }
  | { t: 'volunteer'; yes: boolean }
  | { t: 'night'; choice: NightChoice }
  | { t: 'power'; target: Place | string | null }
  | { t: 'greedyAct'; act: GreedyAct | null }
  | { t: 'collect'; plan: { roomId: string; keys: Shape[]; swipe?: boolean } | null }
  | { t: 'chat'; channel: Channel; text: string }
  | { t: 'question'; text: string }
  | { t: 'award'; playerId: string; shape: Shape }
  | { t: 'giveKey'; to: string; shape: Shape }
  | { t: 'pickVote'; roomId: string }
  | { t: 'bowl'; shapes: Shape[] }
  | { t: 'ready' }
  | { t: 'downloadRequest'; photoId: string }
  | { t: 'downloadAnswer'; id: string; approve: boolean }
  | { t: 'doorVote'; playerId: string }
  | { t: 'screen'; tile: Omit<LiveTile, 'playerId' | 'since'> }
  | { t: 'photoOpen'; photoId: string; open: boolean }
  | { t: 'saveAttempt'; photoId: string; kind: string }
  | { t: 'comment'; photoId: string; text: string }
  | { t: 'favComment'; id: string }
  | { t: 'turnKey'; roomId: string; shape: Shape }
  | { t: 'holdKey' }
  | { t: 'claim'; roomId: string; full: boolean; shape: Shape | null }
  | { t: 'tradePropose'; photoIds: string[] }
  | { t: 'tradeVote'; yes: boolean }
  | { t: 'briefed' } // this player is past their role card and walkthrough
  | { t: 'pauseVote' } // ask to pause (or resume); a majority of the people at the party flips it
  | { t: 'tradeFill'; id: string; uploadId: string | null }; // host: use a spare upload (or a placeholder) for a trade-in

export function emptyKeys(): KeyCount {
  return { Heart: 0, Star: 0, Moon: 0, Flame: 0 };
}

export function countKeys(keys: Shape[]): KeyCount {
  const c = emptyKeys();
  for (const k of keys) c[k]++;
  return c;
}

export function lockText(lock: KeyCount): string {
  const parts = SHAPES.filter((s) => lock[s] > 0).map((s) => `${lock[s]} ${s}${lock[s] > 1 ? 's' : ''}`);
  return parts.join(' and ');
}
