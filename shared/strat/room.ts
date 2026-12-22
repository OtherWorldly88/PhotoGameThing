// What browsers and the server say to each other about a Stratehoe room.
import type { Avatar } from '../types.ts';
import type { Rules, Tune } from './config.ts';
import type { Action, Board, Side } from './types.ts';
import type { SeenLog } from './view.ts';

/** Seconds for each turn. 0 is no timer. */
export const TURN_TIMERS = [0, 60, 120, 180, 300];
/** Pictures that come with the game, for a defender with no photo of their own to hand. */
export const PICTURES = ['The haunted house', 'The living room', 'The gallery', 'A party snapshot'];
export type Fit = 'fill' | 'whole';

export interface StratSettings {
  turnSeconds: number;
  /** which built-in picture, used when the defender hasn't added a photo */
  picture: number;
  /** fill the board and trim the sides, or show the whole photo with soft bars */
  fit: Fit;
  tune: Partial<Tune>;
}

export interface StratMember {
  id: string;
  name: string;
  avatar: Avatar;
  connected: boolean;
  host: boolean;
  side: Side;
  ready: boolean;
  /** an attacker's own action points this turn */
  ap: number;
  passed: boolean;
  done: boolean;
}
export interface StratChat {
  id: number;
  name: string;
  avatar: Avatar | null;
  text: string;
  by: string | null;
  /** only the attackers can read it */
  team?: boolean;
}

export interface StratView {
  code: string;
  you: string;
  side: Side;
  host: boolean;
  /** who the computer plays in a practice game */
  solo: Side | null;
  phase: 'lobby' | 'prep' | 'battle' | 'over';
  settings: StratSettings;
  members: StratMember[];
  defenderName: string;
  rules: Rules;
  board: Board | null;
  turn: Side;
  round: number;
  ap: { defender: number | null; shared: number };
  /** unit id to the attacker holding it. Attackers only. */
  held: Record<string, string>;
  land: { held: number; need: number; total: number };
  defenderReady: boolean;
  /** the picture as this player may see it, or null when they may not see any yet */
  picture: string | null;
  ownPhoto: boolean;
  uploadUrl?: string;
  endsIn: number | null;
  winner: Side | null;
  why: string;
  log: SeenLog[];
  chat: StratChat[];
}

export type StratMsg =
  | { t: 'create'; name: string; avatar: Avatar; device?: string }
  | { t: 'solo'; name: string; avatar: Avatar; side: Side; device?: string }
  | { t: 'join'; code: string; name: string; avatar: Avatar; device?: string }
  | { t: 'resume'; code: string; token: string }
  | { t: 'leave' }
  | { t: 'chat'; text: string; team?: boolean }
  | { t: 'setup'; settings: Partial<StratSettings> }
  | { t: 'defender'; id: string }
  | { t: 'dropPhoto' }
  | { t: 'start' }
  | { t: 'again' }
  | { t: 'kick'; id: string }
  | { t: 'act'; a: Action };
