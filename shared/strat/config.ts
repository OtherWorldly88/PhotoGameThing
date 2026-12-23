// Every balance number in Stratehoe lives in this file. Nothing here is final: values marked PROVISIONAL stand in for a rule
// that has not been decided yet, and can be changed without touching the rest of the game.
import type { Kind, Structure } from './types.ts';

export interface UnitRules {
  name: string;
  /** PROVISIONAL. The higher rank wins a fight; equal ranks both fall. */
  rank: number;
  captures: boolean;
  /** Whether it can start a fight. One that can't is lost if it walks into a hidden enemy. */
  fights: boolean;
  /** Tiles it can shoot. 0 means it only fights the tile next to it. */
  range: number;
  /** PROVISIONAL. What a bomb trap does to it. */
  trap: 'destroyed' | 'survives';
}

/** The numbers that depend on how many people attack. */
export interface MatchRules {
  board: number;
  army: Record<Kind, number>;
  /** PROVISIONAL. What the defender can spend before the battle. */
  budget: number;
  /** PROVISIONAL. The most of each thing the defender can build, so the board can't be sealed off. */
  limits: Record<Item, number>;
  /** PROVISIONAL. Action points each turn. The attackers' are shared out between them. */
  attackerAp: number;
  defenderAp: number;
}

/** What the defender can place: two units, two structures and a trap. */
export type Item = 'knight' | 'archer' | 'trap' | Structure;
export const ITEMS: Item[] = ['knight', 'archer', 'wall', 'tower', 'trap'];
export const MAX_ATTACKERS = 5;
export const MAX_DEFENDERS = 5;

export interface Rules extends MatchRules {
  units: Record<Kind, UnitRules>;
  /** PROVISIONAL. Rank added when the first kind attacks the second. Empty: rank alone decides. */
  matchups: Partial<Record<Kind, Partial<Record<Kind, number>>>>;
  cost: { move: number; enterEnemyLand: number; ranged: number; melee: number; reclaim: number };
  /** PROVISIONAL preparation prices. Walls must stay cheaper than towers. */
  price: Record<Item, number>;
  tower: {
    /** PROVISIONAL. Added to a unit's rank when it is attacked in a tower its own side holds. */
    defence: number;
    range: number;
  };
  /** PROVISIONAL. An arrow that only equals its target's rank still brings it down. */
  arrowsWinTies: boolean;
  /** PROVISIONAL. Whether units (of either side) stop an arrow. Walls always do. */
  unitsBlockArrows: boolean;
  /** PROVISIONAL. A defender's unit that has been seen slips back out of sight when it next moves. */
  hideAgainOnMove: boolean;
  /** PROVISIONAL. Rows at the top that must be left empty while setting up. The defence can move there once the battle starts. */
  landingRows: number;
  win: {
    /** PROVISIONAL TEST CONDITION. The attackers win on holding this share of the board. */
    share: number;
    /** PROVISIONAL TEST CONDITION. The defender wins by lasting this many rounds. */
    rounds: number;
    /** The attackers see the whole picture when they win. */
    showPicture: boolean;
  };
  /** A selected unit is let go after this many seconds without an action. */
  holdSeconds: number;
}

// Tuned by letting computer players play each other (npm run simulate:strat) until the attackers won roughly half the games.
// Real players will differ: this is a starting point for playtests, nothing more.
export const MATCHES: Record<number, MatchRules> = {
  1: { board: 8, army: { scout: 2, knight: 6, archer: 3, bomber: 3 }, budget: 42, limits: { knight: 7, archer: 4, wall: 5, tower: 2, trap: 3 }, attackerAp: 12, defenderAp: 3 },
  2: { board: 10, army: { scout: 3, knight: 8, archer: 4, bomber: 4 }, budget: 62, limits: { knight: 10, archer: 5, wall: 7, tower: 3, trap: 5 }, attackerAp: 20, defenderAp: 4 },
  3: { board: 12, army: { scout: 4, knight: 11, archer: 5, bomber: 4 }, budget: 80, limits: { knight: 13, archer: 6, wall: 8, tower: 4, trap: 7 }, attackerAp: 30, defenderAp: 5 },
  4: { board: 14, army: { scout: 4, knight: 14, archer: 6, bomber: 4 }, budget: 98, limits: { knight: 16, archer: 8, wall: 10, tower: 5, trap: 9 }, attackerAp: 40, defenderAp: 7 },
  5: { board: 16, army: { scout: 5, knight: 17, archer: 6, bomber: 4 }, budget: 114, limits: { knight: 20, archer: 9, wall: 12, tower: 6, trap: 11 }, attackerAp: 50, defenderAp: 8 },
};

const COMMON: Omit<Rules, keyof MatchRules> = {
  units: {
    scout: { name: 'Scout', rank: 1, captures: false, fights: false, range: 0, trap: 'destroyed' },
    knight: { name: 'Knight', rank: 3, captures: true, fights: true, range: 0, trap: 'destroyed' },
    archer: { name: 'Archer', rank: 2, captures: true, fights: true, range: 1, trap: 'destroyed' },
    // whether a Bomber can take land is not settled: it "follows the normal movement rules", so it does for now
    bomber: { name: 'Bomber', rank: 0, captures: true, fights: false, range: 0, trap: 'destroyed' },
  },
  matchups: {},
  cost: { move: 1, enterEnemyLand: 2, ranged: 1, melee: 1, reclaim: 1 },
  price: { knight: 3, archer: 3, wall: 1, tower: 3, trap: 2 },
  tower: { defence: 1, range: 2 },
  arrowsWinTies: true,
  unitsBlockArrows: false,
  hideAgainOnMove: true,
  landingRows: 1,
  win: { share: 0.45, rounds: 15, showPicture: true },
  holdSeconds: 30,
};

/** The few numbers a host can change for one room, to try out a different balance. */
export interface Tune {
  attackerAp: number;
  defenderAp: number;
  budget: number;
  /** percent of the board */
  share: number;
  rounds: number;
}
export const TUNE_LIMITS: Record<keyof Tune, [number, number]> = { attackerAp: [2, 60], defenderAp: [1, 60], budget: [6, 300], share: [30, 95], rounds: [3, 60] };

/** PROVISIONAL. What each defender after the first changes, in team against team, so everyone has something to do. */
export const EXTRA_DEFENDER = { defenderAp: 2, attackerAp: 2, budget: -4 };

export function rulesFor(attackers: number, defenders = 1, tune: Partial<Tune> = {}): Rules {
  const n = Math.max(1, Math.min(MAX_ATTACKERS, attackers));
  const m = MATCHES[n];
  const extra = Math.max(0, Math.min(MAX_DEFENDERS, defenders) - 1);
  return {
    ...COMMON,
    ...m,
    attackerAp: tune.attackerAp ?? m.attackerAp + extra * EXTRA_DEFENDER.attackerAp,
    defenderAp: tune.defenderAp ?? m.defenderAp + extra * EXTRA_DEFENDER.defenderAp,
    budget: tune.budget ?? m.budget + extra * EXTRA_DEFENDER.budget,
    win: { ...COMMON.win, share: tune.share ? tune.share / 100 : COMMON.win.share, rounds: tune.rounds ?? COMMON.win.rounds },
  };
}
