// Every balance number in Stratehoe lives in this file. Nothing here is final: values marked PROVISIONAL stand in for a rule
// that has not been decided yet, and can be changed without touching the rest of the game.
import type { Kind, Soldier, Structure } from './types.ts';

export interface UnitRules {
  name: string;
  /** PROVISIONAL. The higher rank wins a fight; equal ranks both fall. */
  rank: number;
  captures: boolean;
  moves: boolean;
  /** Whether it can start a fight. One that can't is lost if it walks into a hidden enemy. */
  fights: boolean;
  /** Tiles it can shoot. 0 means it only fights the tile next to it. */
  range: number;
  /** How far around it it finds hidden units and traps, diagonals included. */
  sight: number;
  /** Goes off when it walks into an enemy, and both are lost. An enemy that gets to it first brings it down safely. */
  explodes?: true;
  /** PROVISIONAL. What a bomb trap does to it. */
  trap: 'destroyed' | 'survives';
}

/** The numbers that depend on how many people attack. */
export interface MatchRules {
  board: number;
  /** the army suggested to the attackers. Its price is what they can spend. */
  army: Record<Soldier, number>;
  /** PROVISIONAL. What the defender can spend before the battle. */
  budget: number;
  /** PROVISIONAL. The most of each thing the defender can build, so the board can't be sealed off. */
  limits: Record<Item, number>;
  /** PROVISIONAL. The attackers' action points each turn, shared out between them. */
  attackerAp: number;
}

/** What the defender can place: the flag, two units, two structures and a trap. */
export type Item = 'flag' | 'knight' | 'archer' | 'trap' | Structure;
export const ITEMS: Item[] = ['flag', 'knight', 'archer', 'wall', 'tower', 'trap'];
/** What the attackers can pick for their army. */
export const KINDS: Soldier[] = ['knight', 'archer', 'scout', 'bomber'];
export const MAX_ATTACKERS = 5;
export const MAX_DEFENDERS = 5;

/** The attackers get this many action points for each one the defence gets. */
export const POINTS_RATIO = 2;

export interface Rules extends MatchRules {
  defenderAp: number;
  units: Record<Kind, UnitRules>;
  /** PROVISIONAL. Rank added when the first kind attacks the second. Empty: rank alone decides. */
  matchups: Partial<Record<Kind, Partial<Record<Kind, number>>>>;
  /**
   * `retake` is a defender's unit stepping onto land the attackers hold, and `reclaim` taking it back from afar. `again` is added for each time
   * the same unit has already fought or shot this turn. */
  cost: { again: number; move: number; enterEnemyLand: number; ranged: number; melee: number; retake: number; reclaim: number };
  /** PROVISIONAL preparation prices, the same for both sides. Walls must stay cheaper than towers. */
  price: Record<Item | Kind, number>;
  /** PROVISIONAL. What the attackers can spend on their army, and the most of each kind they can take. */
  armyBudget: number;
  armyLimits: Record<Soldier, number>;
  tower: {
    /** PROVISIONAL. Added to a unit's rank when it is attacked in a tower its own side holds. */
    defence: number;
    range: number;
  };
  /** PROVISIONAL. An arrow that only equals its target's rank still brings it down. A weaker one wounds. */
  arrowsWinTies: boolean;
  /** PROVISIONAL. Whether units (of either side) stop an arrow. Walls always do. */
  unitsBlockArrows: boolean;
  /** PROVISIONAL. A defender's unit that has been seen slips back out of sight when it next moves. */
  hideAgainOnMove: boolean;
  /** PROVISIONAL. Rows at the top that must be left empty while setting up. The defence can move there once the battle starts. */
  landingRows: number;
  win: {
    /** The attackers win on holding this share of the board, or on reaching the flag. Against a flag walled into a corner, careful computer players get to 40% within 18 rounds in about half their games, and hardly ever got to 50% within 15. */
    share: number;
    /** PROVISIONAL TEST CONDITION. The defender wins by lasting this many rounds. */
    rounds: number;
    /** The attackers see the whole picture when they win. */
    showPicture: boolean;
  };
  /** A selected unit is let go after this many seconds without an action. */
  holdSeconds: number;
}

// A suggested defence has about as many units as the suggested army. Tuned by letting computer players play each other (npm run simulate:strat) until the attackers won roughly half the games, then again with more careful ones against a flag walled into a corner.
// Real players will differ: this is a starting point for playtests, nothing more.
export const MATCHES: Record<number, MatchRules> = {
  1: { board: 12, army: { scout: 3, knight: 10, archer: 4, bomber: 3 }, budget: 73, limits: { flag: 1, knight: 14, archer: 6, wall: 8, tower: 3, trap: 5 }, attackerAp: 26 },
  2: { board: 14, army: { scout: 3, knight: 13, archer: 5, bomber: 4 }, budget: 98, limits: { flag: 1, knight: 17, archer: 8, wall: 9, tower: 4, trap: 7 }, attackerAp: 41 },
  3: { board: 16, army: { scout: 4, knight: 16, archer: 6, bomber: 5 }, budget: 118, limits: { flag: 1, knight: 20, archer: 11, wall: 11, tower: 5, trap: 9 }, attackerAp: 55 },
  4: { board: 18, army: { scout: 4, knight: 19, archer: 7, bomber: 5 }, budget: 134, limits: { flag: 1, knight: 24, archer: 13, wall: 13, tower: 6, trap: 11 }, attackerAp: 68 },
  5: { board: 20, army: { scout: 5, knight: 22, archer: 8, bomber: 5 }, budget: 153, limits: { flag: 1, knight: 28, archer: 14, wall: 15, tower: 7, trap: 13 }, attackerAp: 90 },
};

/** PROVISIONAL. How many more of each kind than suggested the attackers may take. */
const SPARE: Record<Soldier, number> = { knight: 1, archer: 1, scout: 2, bomber: 2 };

const COMMON: Omit<Rules, keyof MatchRules | 'defenderAp' | 'armyBudget' | 'armyLimits'> = {
  units: {
    scout: { name: 'Scout', rank: 1, captures: true, moves: true, fights: false, range: 0, sight: 1, trap: 'destroyed' },
    knight: { name: 'Knight', rank: 3, captures: true, moves: true, fights: true, range: 0, sight: 0, trap: 'destroyed' },
    archer: { name: 'Archer', rank: 2, captures: true, moves: true, fights: true, range: 1, sight: 0, trap: 'destroyed' },
    flag: { name: 'Flag', rank: 0, captures: false, moves: false, fights: false, range: 0, sight: 0, trap: 'survives' },
    // whether a Bomber can take land is not settled: it "follows the normal movement rules", so it does for now
    bomber: { name: 'Bomber', rank: 0, captures: true, moves: true, fights: false, explodes: true, range: 0, sight: 0, trap: 'destroyed' },
  },
  matchups: {},
  cost: { again: 1, move: 1, enterEnemyLand: 2, ranged: 1, melee: 1, retake: 1, reclaim: 2 },
  price: { flag: 0, knight: 3, archer: 3, wall: 1, tower: 3, trap: 2, scout: 2, bomber: 2 },
  tower: { defence: 1, range: 2 },
  arrowsWinTies: true,
  unitsBlockArrows: false,
  hideAgainOnMove: true,
  landingRows: 1,
  win: { share: 0.4, rounds: 18, showPicture: true },
  holdSeconds: 30,
};

/** The few numbers a host can change for one room, to try out a different balance. */
export interface Tune {
  /** tiles along each side */
  board: number;
  attackerAp: number;
  defenderAp: number;
  budget: number;
  armyBudget: number;
  /** percent of the board */
  share: number;
  rounds: number;
}
export const TUNE_LIMITS: Record<keyof Tune, [number, number]> = { board: [8, 24], attackerAp: [2, 150], defenderAp: [1, 60], budget: [6, 300], armyBudget: [6, 300], share: [30, 95], rounds: [3, 60] };

/** PROVISIONAL. What each defender after the first changes, in team against team, so everyone has something to do. */
export const EXTRA_DEFENDER = { attackerAp: 2, budget: 0 };

/** PROVISIONAL. The same match on another size of board: armies and defences grow with its width, the attackers' points with its area. */
function resized(m: MatchRules, board = m.board): MatchRules {
  const k = board / m.board;
  if (k === 1) return m;
  const by = <T extends string>(o: Record<T, number>) => Object.fromEntries(Object.entries<number>(o).map(([id, n]) => [id, Math.max(1, Math.floor(n * k))])) as Record<T, number>;
  return { board, army: by(m.army), limits: { ...by(m.limits), flag: 1 }, budget: Math.round(m.budget * k), attackerAp: Math.round(m.attackerAp * k * k) };
}

export function rulesFor(attackers: number, defenders = 1, tune: Partial<Tune> = {}): Rules {
  const n = Math.max(1, Math.min(MAX_ATTACKERS, attackers));
  const m = resized(MATCHES[n], tune.board);
  const extra = Math.max(0, Math.min(MAX_DEFENDERS, defenders) - 1);
  const attackerAp = m.attackerAp + extra * EXTRA_DEFENDER.attackerAp;
  return {
    ...COMMON,
    ...m,
    attackerAp: tune.attackerAp ?? attackerAp,
    defenderAp: tune.defenderAp ?? Math.max(1, Math.round(attackerAp / POINTS_RATIO)),
    budget: tune.budget ?? m.budget + extra * EXTRA_DEFENDER.budget,
    armyBudget: tune.armyBudget ?? KINDS.reduce((sum, k) => sum + m.army[k] * COMMON.price[k], 0),
    armyLimits: Object.fromEntries(KINDS.map((k) => [k, m.army[k] + SPARE[k]])) as Record<Soldier, number>,
    win: { ...COMMON.win, share: tune.share ? tune.share / 100 : COMMON.win.share, rounds: tune.rounds ?? COMMON.win.rounds },
  };
}
