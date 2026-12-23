import type { Item } from './config.ts';

export type Side = 'attacker' | 'defender';
/** Where someone in a room sits. Watchers play for neither side. */
export type Seat = Side | 'watcher';
/** The units that move and fight. */
export type Soldier = 'scout' | 'knight' | 'archer' | 'bomber';
/** The defence's flag stands on the board like a unit, but never moves. */
export type Kind = Soldier | 'flag';
export type Structure = 'wall' | 'tower';

export interface Tile {
  owner: Side;
  structure: Structure | null;
  /** a live bomb trap. Never sent to attackers. */
  trap: boolean;
  /** a trap with a Scout beside it, so the attackers can see it */
  found?: boolean;
}
export interface Unit {
  id: string;
  side: Side;
  kind: Kind;
  /** its tile, as row * size + column, or below 0 for an attacker still in the camp above the board */
  at: number;
  /** hit by an arrow that could not bring it down. The next one will. */
  hurt?: boolean;
  /** a defender's unit the attackers can currently see */
  seen: boolean;
  /** how often it has fought or shot this turn: each time makes the next dearer */
  attacks?: number;
  /** who last moved or attacked with it, and when. `shown` is false if the attackers didn't see a defender's unit do so. */
  moved?: { by: string; round: number; shown: boolean };
}
export interface Board {
  size: number;
  tiles: Tile[];
  units: Unit[];
}

export type LogKind = 'info' | 'move' | 'capture' | 'reclaim' | 'fight' | 'shot' | 'trap' | 'blast' | 'spot' | 'turn' | 'over';
export interface LogEntry {
  text: string;
  kind: LogKind;
  at?: number;
  /** who may read it: a hidden move is only in the defender's own history */
  to: 'all' | Side;
  /** the player who did it */
  by?: string;
}

export interface GameState {
  phase: 'prep' | 'battle' | 'over';
  board: Board;
  /** players of either side who are ready to begin, while everyone sets up */
  ready: string[];
  turn: Side;
  round: number;
  /** points of the side whose turn it is */
  ap: {
    /** points anyone on the team can use: what was left over, or passed back */
    shared: number;
    by: Record<string, number>;
  };
  passed: string[];
  /** players who asked to end the team's turn */
  done: string[];
  /** which player is holding which unit */
  held: Record<string, { by: string; since: number }>;
  winner: Side | null;
  why: string;
  log: LogEntry[];
  /** goes up whenever land changes hands, so browsers fetch the new picture */
  landNo: number;
}

/** The players of each side who are connected, by id. */
export type Here = Record<Side, string[]>;

/** Who is acting. */
export interface Actor {
  side: Side;
  id: string;
}

export type Action =
  // setting up
  | { t: 'place'; item: Item | Kind; at: number }
  | { t: 'clear'; at: number }
  | { t: 'clearAll' }
  | { t: 'suggest' }
  | { t: 'ready'; on: boolean }
  // the battle
  | { t: 'hold'; unit: string }
  | { t: 'letGo' }
  | { t: 'move'; unit: string; to: number }
  | { t: 'attack'; unit: string; at: number }
  | { t: 'reclaim'; at: number }
  | { t: 'give'; to: string; n: number }
  | { t: 'pass' }
  | { t: 'endTurn'; on: boolean };
