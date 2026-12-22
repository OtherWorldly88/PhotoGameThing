// Crack the Code: rules, charts and the shapes sent between server and client.
// The charts are the "Anatomy code charts": every letter of a code is one square of a 5×5 chart.
import type { Avatar } from './types.ts';

/** Square letters in reading order. There is no O, so it can't be mistaken for a zero. */
export const LETTERS = 'ABCDEFGHIJKLMNPQRSTUVWXYZ';
export const rowOf = (l: string) => Math.floor(LETTERS.indexOf(l) / 5);
export const colOf = (l: string) => LETTERS.indexOf(l) % 5;

/** A heading: the name, and a short explanation if it needs one. */
export type Head = [name: string, note?: string];
export interface Grid {
  title: string;
  note: string;
  rows: Head[];
  cols: Head[];
}
export type ChartId = 'body' | 'breast' | 'vulva' | 'penis';
export interface Chart {
  name: string;
  /** Four grids. The fourth letter is optional. */
  grids: [Grid, Grid, Grid, Grid];
}

export const CHARTS: Record<ChartId, Chart> = {
  body: {
    name: 'Body',
    grids: [
      {
        title: 'Height and build',
        note: 'Across: height. Down: build.',
        cols: [['Under 155 cm'], ['155–165 cm'], ['165–175 cm'], ['175–185 cm'], ['Over 185 cm']],
        rows: [['Very slim', 'BMI under 18.5'], ['Slim to medium', 'BMI 18.5–25'], ['Medium to full', 'BMI 25–30'], ['Full', 'BMI 30–35'], ['Very full', 'BMI over 35']],
      },
      {
        title: 'Shape and proportions',
        note: 'Across: leg length. Down: shoulders, waist and hips from the front.',
        cols: [['Short legs', 'long torso'], ['Shorter legs'], ['Balanced', 'legs half of height'], ['Longer legs'], ['Long legs', 'short torso']],
        rows: [['Straight', 'all similar'], ['Pear', 'hips wider'], ['Wedge', 'shoulders wider'], ['Hourglass', 'narrow waist'], ['Round', 'waist widest']],
      },
      {
        title: 'Muscle and frame',
        note: 'Across: bone size, measured around the wrist. Down: muscle.',
        cols: [['Very fine', 'under 14 cm'], ['Fine', '14–15.5 cm'], ['Medium', '15.5–17 cm'], ['Large', '17–18.5 cm'], ['Very large', 'over 18.5 cm']],
        rows: [['Soft', 'little shows'], ['Light', 'some shape'], ['Toned', 'clear shape'], ['Muscular', 'well developed'], ['Very muscular', 'heavily developed']],
      },
      {
        title: 'Side profile',
        note: 'Standing relaxed, seen from the side. Across: seat. Down: belly.',
        cols: [['Flat seat'], ['Slight seat'], ['Rounded seat'], ['Full seat'], ['Very full seat']],
        rows: [['Flat belly'], ['Slight curve'], ['Rounded belly'], ['Full belly'], ['Very full belly']],
      },
    ],
  },
  breast: {
    name: 'Breast',
    grids: [
      {
        title: 'Shape and size',
        note: 'Across: size, bust minus under-bust. Down: shape.',
        cols: [['Very small', 'under 12 cm'], ['Small', '12–16 cm'], ['Medium', '16–20 cm'], ['Large', '20–26 cm'], ['Very large', 'over 26 cm']],
        rows: [['Round', 'even top and bottom'], ['Teardrop', 'fuller below'], ['Bell', 'narrow top'], ['Cone', 'narrow base'], ['Shallow', 'wide, sits flat']],
      },
      {
        title: 'Nipple height and direction',
        note: 'Across: direction. Down: height against the fold under the breast.',
        cols: [['Forward', 'straight ahead'], ['Up'], ['Down'], ['Outward', 'toward arm'], ['Inward', 'to breastbone']],
        rows: [['High', 'above the fold'], ['Above, full below', 'hangs past the fold'], ['Level', 'at the fold'], ['Below', 'some is lower still'], ['Lowest', 'at the bottom']],
      },
      {
        title: 'Areola and nipple size',
        note: 'Straight across, at rest and not cold. Across: nipple. Down: areola.',
        cols: [['Turned in', 'dips inward'], ['Flat', 'does not rise'], ['Small', 'under 1 cm'], ['Medium', '1–1.5 cm'], ['Large', 'over 1.5 cm']],
        rows: [['Very small', 'under 2.5 cm'], ['Small', '2.5–3.5 cm'], ['Medium', '3.5–4.5 cm'], ['Large', '4.5–6 cm'], ['Very large', 'over 6 cm']],
      },
      {
        title: 'Areola outline and spacing',
        note: 'Across: spacing at the breastbone, in fingers. Down: outline.',
        cols: [['Touching', 'no gap'], ['Close', '1 finger'], ['Average', '2 fingers'], ['Wide', '3 fingers'], ['Very wide', '4 or more']],
        rows: [['Round', 'even circle'], ['Oval', 'longer one way'], ['Uneven', 'irregular edge'], ['Raised', 'stands out'], ['Faint', 'blends in']],
      },
    ],
  },
  vulva: {
    name: 'Vulva',
    grids: [
      {
        title: 'Outer and inner lips',
        note: 'Across: how far the inner lips reach. Down: outer lips.',
        cols: [['Hidden', 'inside'], ['Level', 'just visible'], ['Short', 'under 2 cm past'], ['Medium', '2–4 cm past'], ['Long', 'over 4 cm past']],
        rows: [['Flat', 'barely raised'], ['Slim', 'thin and low'], ['Medium', 'gently rounded'], ['Full', 'padded'], ['Very full', 'very rounded']],
      },
      {
        title: 'Inner lip shape',
        note: 'Across: where it is widest. Down: the edge.',
        cols: [['Even', 'same all along'], ['Top', 'near the hood'], ['Middle', 'halfway'], ['Bottom', 'low down'], ['Top and bottom', 'dips in the middle']],
        rows: [['Smooth', 'straight edge'], ['Slightly wavy', 'a few curves'], ['Wavy', 'clear curves'], ['Ruffled', 'many small folds'], ['Scalloped', 'deep folds']],
      },
      {
        title: 'Hood and glans',
        note: 'Across: how much of the glans shows. Down: hood length.',
        cols: [['Covered', 'hidden'], ['Tip shows', 'peeks out'], ['Half shows'], ['Shows, small', 'under 5 mm'], ['Shows, large', '5 mm or more']],
        rows: [['Very short', 'under 1 cm'], ['Short', '1–1.5 cm'], ['Medium', '1.5–2.5 cm'], ['Long', '2.5–3.5 cm'], ['Very long', 'over 3.5 cm']],
      },
      {
        title: 'Colour and opening',
        note: 'Across: how the outer lips sit. Down: inner lip colour against nearby skin.',
        cols: [['Closed', 'lips touch'], ['Nearly closed', 'thin gap'], ['Slightly open'], ['Open'], ['Wide open']],
        rows: [['Pinker', 'lighter'], ['Same', 'matches'], ['Darker', 'a little'], ['Much darker', 'clearly'], ['Dark edge', 'along the rim']],
      },
    ],
  },
  penis: {
    name: 'Penis',
    grids: [
      {
        title: 'Length and girth',
        note: 'Measured erect. Across: length. Down: around the middle.',
        cols: [['Under 10 cm'], ['10–12 cm'], ['12–14.5 cm'], ['14.5–17 cm'], ['Over 17 cm']],
        rows: [['Under 10 cm', 'around'], ['10–11 cm', 'around'], ['11–12.5 cm', 'around'], ['12.5–14 cm', 'around'], ['Over 14 cm', 'around']],
      },
      {
        title: 'Curve when erect',
        note: 'Slightly is 10–30°, clearly is over 30°. Your left is on the left.',
        cols: [['Clearly left'], ['Slightly left'], ['Straight'], ['Slightly right'], ['Clearly right']],
        rows: [['Clearly up'], ['Slightly up'], ['Straight'], ['Slightly down'], ['Clearly down']],
      },
      {
        title: 'Foreskin and glans',
        note: 'At rest. Across: shape of the head. Down: foreskin.',
        cols: [['Narrow', 'slimmer than shaft'], ['Tapered', 'cone shaped'], ['Rounded', 'dome shaped'], ['Wide', 'wider than shaft'], ['Flared', 'wide rim']],
        rows: [['None', 'circumcised or stays back'], ['Partial', 'covers the rim'], ['Half', 'covers half'], ['Full', 'covers the glans'], ['Long', 'past the tip']],
      },
      {
        title: 'Scrotum',
        note: 'At rest, as seen in a mirror. Across: how it hangs. Down: level or not.',
        cols: [['Tight', 'held close'], ['High'], ['Medium'], ['Low'], ['Very low']],
        rows: [['Level', 'both the same'], ['Left a little lower'], ['Left clearly lower'], ['Right a little lower'], ['Right clearly lower']],
      },
    ],
  },
};
export const CHART_IDS = Object.keys(CHARTS) as ChartId[];

/**
 * Every guess marks each letter as in Wordle: right, in the code but in another place, or not there. On top of that the
 * host picks an extra hint for wrong letters: 'steps' tells how many squares away the right one is, 'warm' tells when it is
 * in the same row or column of its chart, and 'exact' gives none.
 */
export type Clues = 'steps' | 'warm' | 'exact';
export const CLUES: Clues[] = ['steps', 'warm', 'exact'];
/** 'near' = this letter is in the code, but in another place. */
export type Mark = 'hit' | 'near' | 'miss';
/** The guess-the-word game uses the whole alphabet and a real word. */
export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const WORD_LENGTH = 5;
export const TRACKS = ['quiz', 'dungeon', 'club', 'boss'] as const;
export type Track = (typeof TRACKS)[number];
export const TRACK_NAMES: Record<Track, string> = { quiz: 'Quiz show', dungeon: 'Dungeon', club: 'Club night', boss: 'Boss fight' };
export interface CodeSettings {
  charts: ChartId[];
  /** Use the optional fourth letter of each chart. */
  fourth: boolean;
  clues: Clues;
  /** null = the suggested number for the clues in use */
  rounds: number | null;
  /** Seconds to vote each round. 0 = no timer. */
  timer: number;
  /** A blurred prize gets a little clearer as letters are found. */
  tease: boolean;
  /** How the prize photo looks while it is locked. */
  cover: 'blur' | 'silhouette';
  /** The silhouette the room gets as a clue: made from the Body letters, or drawn by hand over the photo. */
  clue: 'none' | 'figure' | 'drawn';
  /** Guess the word: the computer picks a real word, so nobody knows it and the host guesses with the room. */
  mystery: boolean;
  /** The music that plays while the room guesses. */
  music: Track;
  /** Word game only: the host typed the word, so they know it and don't guess. */
  ownWord: boolean;
  /** What winners get: the real photo, or only a blurred version of it. */
  reward: 'clear' | 'blurred';
}
/** Text faces typed in chat become emojis. */
const EMOTICONS: Record<string, string> = {
  ':)': '🙂', ':-)': '🙂', ':D': '😀', ':-D': '😀', 'XD': '😆', 'xD': '😆', ';)': '😉', ';-)': '😉', ':P': '😛', ':-P': '😛', ':p': '😛',
  ':(': '🙁', ':-(': '🙁', ":'(": '😢', ':O': '😮', ':o': '😮', ':-O': '😮', ':*': '😘', ':-*': '😘', '<3': '❤️', '</3': '💔', ':|': '😐',
  ':/': '😕', ':-/': '😕', '>:)': '😈', '>:(': '😠', 'B)': '😎', '8)': '😎', 'O:)': '😇', ':3': '😺', '^_^': '😊', '^^': '😊', '-_-': '😑',
  'o_O': '😳', 'O_o': '😳', ':$': '😳', ';P': '😜', ';p': '😜',
};
export const withEmojis = (text: string) =>
  text
    .split(/(\s+)/)
    .map((part) => EMOTICONS[part] ?? part)
    .join('');
/** Emojis for the room chat and the chat on a prize photo. One sent on its own shows large, like a sticker. */
export const EMOJIS = ['😀', '😂', '😍', '😘', '😏', '😮', '🥵', '🙈', '😈', '🤔', '😭', '👏', '👍', '👀', '🙌', '🔥', '❤️', '💯', '🎉', '🏆', '💋', '🍑', '🍆', '✨'];
export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 25;
/**
 * Rounds that make a close game. The room makes one guess per round, however many people vote, so this depends only on the
 * clues. The word game gets Wordle's six.
 */
export const suggestRounds = (s: Pick<CodeSettings, 'clues' | 'mystery'>) => (s.mystery ? 6 : { steps: 5, warm: 6, exact: 20 }[s.clues]);
/** Choices for the round timer, in seconds. 0 = no timer. */
export const TIMERS = [30, 60, 90, 120, 180, 0];

export interface Slot {
  /** 'word' = a letter of the word in the guess-the-word game */
  chart: ChartId | 'word';
  /** 0 to 3: which grid of the chart */
  n: number;
}
/** The host guesses along when the computer picked the word. */
export const hostPlays = (s: Pick<CodeSettings, 'mystery' | 'ownWord'>) => s.mystery && !s.ownWord;
export const lettersOf = (s: Pick<CodeSettings, 'mystery'>) => (s.mystery ? ALPHABET : LETTERS);
export const slotsOf = (s: Pick<CodeSettings, 'charts' | 'fourth' | 'mystery'>): Slot[] =>
  s.mystery
    ? Array.from({ length: WORD_LENGTH }, (_, n) => ({ chart: 'word' as const, n }))
    : CHART_IDS.filter((c) => s.charts.includes(c)).flatMap((chart) => Array.from({ length: s.fourth ? 4 : 3 }, (_, n) => ({ chart, n })));
/** Only for a chart's letters, not for the word game. */
export const gridOf = (s: Slot) => CHARTS[s.chart as ChartId].grids[s.n];
export const describe = (s: Slot, letter: string) => {
  if (s.chart === 'word') return letter;
  const g = gridOf(s);
  return `${g.rows[rowOf(letter)][0]} / ${g.cols[colOf(letter)][0]}`;
};

/** Squares between two letters on a chart, counting across plus down. 0 to 8. */
export const stepsBetween = (a: string, b: string) => Math.abs(rowOf(a) - rowOf(b)) + Math.abs(colOf(a) - colOf(b));
export const sameLine = (a: string, b: string) => rowOf(a) === rowOf(b) || colOf(a) === colOf(b);

/** Wordle's marks. A letter that is in the code twice can be marked twice, and no more often than that. */
export function markGuess(guess: string, code: string): Mark[] {
  const marks: Mark[] = [...guess].map((l, i) => (l === code[i] ? 'hit' : 'miss'));
  const spare = [...code].filter((_, i) => marks[i] !== 'hit');
  [...guess].forEach((l, i) => {
    const at = marks[i] === 'hit' ? -1 : spare.indexOf(l);
    if (at < 0) return;
    spare.splice(at, 1);
    marks[i] = 'near';
  });
  return marks;
}
/** The extra hint for each letter of a guess, as the settings ask. The word game has none. */
export function hintsOf(guess: string, code: string, s: Pick<CodeSettings, 'clues' | 'mystery'>): Pick<CodeGuess, 'steps' | 'lines'> {
  if (s.mystery || s.clues === 'exact') return {};
  const pairs = [...guess].map((l, i) => [l, code[i]] as const);
  return s.clues === 'steps' ? { steps: pairs.map(([a, b]) => stepsBetween(a, b)) } : { lines: pairs.map(([a, b]) => a !== b && sameLine(a, b)) };
}

/** The letters that still fit every clue so far, for one place in the code. */
export function stillPossible(slot: number, guesses: Pick<CodeGuess, 'letters' | 'marks' | 'steps' | 'lines'>[], alphabet = LETTERS): string[] {
  return [...alphabet].filter((l) =>
    guesses.every((g) => {
      const x = g.letters[slot];
      if (g.marks[slot] === 'hit') return l === x;
      if (l === x) return false;
      if (g.steps && stepsBetween(x, l) !== g.steps[slot]) return false;
      if (g.lines && sameLine(x, l) !== g.lines[slot]) return false;
      // a letter that was guessed and only ever came up grey is nowhere in the code
      const at = [...g.letters].flatMap((c, i) => (c === l ? [i] : []));
      return !at.length || at.some((i) => g.marks[i] !== 'miss');
    }),
  );
}
export const validCode = (s: unknown, length: number, alphabet = LETTERS): s is string => typeof s === 'string' && s.length === length && [...s].every((l) => alphabet.includes(l));

export interface CodeMember {
  id: string;
  name: string;
  avatar: Avatar;
  connected: boolean;
  keeper: boolean;
  owner: boolean;
  /** Finished voting this round. */
  done: boolean;
  /** has a letter in every place, or said they're done */
  voted: boolean;
  /** Their vote so far this round, for the votes panel. null while there is none. */
  vote: (string | null)[] | null;
  /** After a game: has asked to host the next one. */
  wantsHost: boolean;
}
/** The room's guess for one round: the letter with the most votes in each place. */
export interface CodeGuess {
  round: number;
  letters: string;
  marks: Mark[];
  /** With the 'steps' clues: how many squares each letter is from the right one. */
  steps?: number[];
  /** With the 'warm' clues: a wrong letter whose right one is in the same row or column. */
  lines?: boolean[];
  /** Votes behind each letter. 0 means nobody voted there and it was picked at random. */
  votes: number[];
}
export interface CodePrize {
  id: string;
  from: string;
  mine: boolean;
  thumb: string;
  /** null until you claim it */
  full: string | null;
  /** winners only ever get a blurred version of this one */
  blurred: boolean;
  /** it moves when opened */
  animated: boolean;
  /** Only the photo's owner gets this. */
  winners?: PrizeWinner[];
}
export interface CodeChat {
  id: number;
  name: string;
  avatar: Avatar | null;
  text: string;
  by: string | null;
  /** a comment on this prize photo, made while it was open */
  photo?: string;
}
export interface Voter {
  name: string;
  avatar: Avatar;
}
export interface PrizeWinner extends Voter {
  state: 'viewing' | 'claimed' | 'waiting';
}
export interface CodeView {
  code: string;
  you: string;
  isKeeper: boolean;
  solo: boolean;
  phase: 'lobby' | 'play' | 'over';
  settings: CodeSettings;
  suggested: number;
  round: number;
  rounds: number;
  members: CodeMember[];
  guesses: CodeGuess[];
  /** Milliseconds left in the round, or null while no timer is running. */
  /** everyone has voted, so the round is about to close */
  closing: boolean;
  endsIn: number | null;
  /** Who is voting for what, for each place in the code. */
  tally: Record<string, Voter[]>[];
  /** The letters winning right now; null where nobody has voted. */
  leading: (string | null)[];
  myVote: (string | null)[] | null;
  /** Last round you had these letters right, but the room's guess went another way. Only you are told. */
  outvoted: { slot: number; letter: string }[];
  /** Word game: extra words the host has allowed on top of the dictionary. */
  allowed: string[];
  chat: CodeChat[];
  hasPhoto: boolean;
  /** The hidden prize while the code is still locked. The code holder also sees it while setting up. */
  teaser: string | null;
  /** how the hidden prize is drawn, so it can be framed differently from a clue */
  teaserKind: 'blur' | 'silhouette' | null;
  /** The silhouette the photo's owner drew as a clue. The code holder also sees it while setting up. */
  drawnClue: string | null;
  /** The silhouette drawn from the Body code, if it is part of the game. */
  figure: string | null;
  /** The keeper's own preview of the photo, and where to upload it. */
  myPhoto?: string | null;
  /** The code holder's photo at drawing size. */
  drawOn: string | null;
  /** the photo's black and white cover uses a proper outline of the person */
  outlined: boolean;
  /** the code holder's photo is an animation, and winners will see it move */
  animated: boolean;
  uploadUrl?: string;
  /** The keeper sees the code; everyone does once it is cracked or the keeper shows it. */
  secret: string | null;
  codeShown: boolean;
  won: boolean | null;
  photoShown: boolean;
  prizes: CodePrize[];
}
export type CodeMsg =
  | { t: 'create' | 'solo'; name: string; avatar: Avatar; device?: string }
  | { t: 'join'; code: string; name: string; avatar: Avatar; device?: string }
  | { t: 'resume'; code: string; token: string }
  | { t: 'setup'; settings: Partial<CodeSettings> }
  | { t: 'start'; secret: string }
  | { t: 'vote'; letters: (string | null)[]; done: boolean }
  | { t: 'chat'; text: string }
  | { t: 'handover' | 'kick'; id: string }
  | { t: 'volunteer'; on: boolean }
  | { t: 'allowWord'; word: string }
  | { t: 'comment'; id: string; text: string }
  | { t: 'pull' | 'claimPrize'; id: string }
  | { t: 'viewing'; id: string | null }
  | { t: 'reveal' | 'moreTime' | 'extra' | 'stop' | 'showCode' | 'showPhoto' | 'again' | 'claim' | 'removePhoto' | 'dropDrawing' | 'handoverRandom' | 'leave' };

export interface PastedCode {
  /** Up to 4 letters for each chart that had any. */
  letters: Partial<Record<ChartId, (string | null)[]>>;
  /** Charts where left and right differed. A game code has one side, so the left was used. */
  sided: ChartId[];
}
/**
 * Reads what the chart page copies. "Copy full code" gives `A | Body HCMG | Breast L GKNC · R HKNC | Vulva Both MHLF | Penis –`;
 * a single chart's "Copy code" gives just `HCMG`, `Both MHLF` or the two sides, which go to the one chart in `charts`.
 * Returns a message for the player if it can't be read.
 */
export function readChartCode(text: string, charts: ChartId[]): PastedCode | string {
  const clean = text.replace(/[\u2010-\u2015\u2212_]/g, '-').trim();
  const names = [...clean.matchAll(/\b(body|breast|vulva|penis)\b/gi)];
  const parts: [ChartId, string][] = names.map((m, i) => [m[1].toLowerCase() as ChartId, clean.slice(m.index + m[0].length, names[i + 1]?.index)]);
  if (!parts.length) {
    if (!/[a-z]/i.test(clean)) return 'There are no letters in that code.';
    if (charts.length !== 1) return 'That code doesn\'t say which chart it is for. Use "Copy full code" on the chart page, or keep one chart selected.';
    parts.push([charts[0], clean]);
  }
  const out: PastedCode = { letters: {}, sided: [] };
  for (const [chart, part] of parts) {
    // one code, or one per side; "Both", "L", "R" and separators are only labels
    const codes = part
      .replace(/\bboth\b/gi, ' ')
      .split(/[\s|\u00b7:,;]+/)
      .filter((w) => w && !/^([lr]|-+)$/i.test(w))
      .map((w) => w.toUpperCase());
    if (!codes.length) continue; // not picked on the chart page
    const bad = codes.find((c) => c.length < 3 || c.length > 4 || ![...c].every((l) => l === '-' || LETTERS.includes(l)));
    if (bad) return `"${bad.slice(0, 20)}" isn't a code from the ${CHARTS[chart].name} chart.`;
    if (codes.length > 1 && codes[0] !== codes[1]) out.sided.push(chart);
    out.letters[chart] = [0, 1, 2, 3].map((i) => (codes[0][i] && codes[0][i] !== '-' ? codes[0][i] : null));
  }
  return Object.keys(out.letters).length ? out : 'There are no letters in that code.';
}
