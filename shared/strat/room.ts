// What browsers and the server say to each other about a Stratehoe room.
import type { Avatar } from '../types.ts';
import type { Rules, Tune } from './config.ts';
import type { Action, Board, Seat, Side } from './types.ts';

import type { Box, Look, Piece } from './layout.ts';
import type { SeenLog } from './view.ts';

/** Seconds for each turn. 0 is no timer. */
export const TURN_TIMERS = [0, 60, 120, 180, 300];
/** Pictures that come with the game. One lies under everything and shows wherever no photo does. */
export const PICTURES = ['The haunted house', 'The living room', 'The gallery'];
/** Photos one defender can add, and the most a room holds. */
export const PHOTOS_EACH = 6;
export const PHOTOS_MAX = 15;
/** People who can watch one room at a time. */
export const MAX_WATCHERS = 10;

export interface StratSettings {
  turnSeconds: number;
  /** several defenders, or just one */
  teams: boolean;
  /** which built-in picture lies under the photos */
  picture: number;
  tune: Partial<Tune>;
}

export interface StratMember {
  id: string;
  name: string;
  avatar: Avatar;
  connected: boolean;
  host: boolean;
  side: Seat;
  /** a watcher who has asked the host to play on this side */
  asking: Side | null;
  ready: boolean;
  /** their own action points this turn, when their side is playing and you may know */
  ap: number;
  passed: boolean;
  done: boolean;
  /** after the attackers have won: the photo this one has open, and all they have opened. Only the defenders and they themselves are told. */
  viewing?: { now: string | null; seen: string[] };
}
export interface StratChat {
  id: number;
  name: string;
  avatar: Avatar | null;
  text: string;
  by: string | null;
  /** only this side can read it */
  team?: Side;
  /** said by a winner while they had this photo open */
  photo?: string;
}
/** A message that starts with /t is for the sender's team, and one with /m for everyone. Null if it says neither. */
export function chatCommand(raw: string): { team: boolean | null; text: string } {
  const m = raw.match(/^\s*\/([tm])\s/i);
  return m ? { team: m[1].toLowerCase() === 't', text: raw.slice(m[0].length) } : { team: null, text: raw };
}
export interface StratPhoto extends Piece {
  from: string;
  mine: boolean;
  /** an animation, which plays on the board */
  moves: boolean;
  /** a small copy, for arranging. Defenders only. */
  thumb: string;
  /** a tiny copy as it lies in its frame, to show beside comments */
  mini: string;
}

/** A photo the attackers have won. It stays blurred until they open it. */
export interface StratPrize extends Box {
  id: string;
  /** a tiny blurred copy, to show beside comments */
  mini: string;
  /** the clear photo, which the server only sends while they are known to have it open */
  still: string;
  /** the same, moving, if it is an animation */
  movie: string | null;
  /** both again, locked, to fetch ahead of time */
  sealed: { still: string; movie: string | null };
  /** opens the locked ones, while they have it open */
  key: string | null;
}

/** The whole board, fetched in the background and locked tile by tile. */
export interface StratPack {
  url: string;
  /** by tile, for the ones this player may see */
  keys: Record<number, string>;
}

/** The part of the board that moves, as far as this player may see it. */
export interface StratFilm {
  frames: number;
  /** how long each frame shows */
  ms: number;
  tiles: number[];
  /** by row of the board: a strip as wide as the board, with the frames one under the other */
  rows: Record<number, string>;
}

export interface StratView {
  code: string;
  you: string;
  side: Seat;
  /** for a watcher: the sides they can ask to play on now, and whether the host has just said no */
  canAsk: Side[];
  turnedDown: boolean;
  host: boolean;
  /** who the computer plays in a practice game */
  solo: Side | null;
  phase: 'lobby' | 'prep' | 'battle' | 'over';
  settings: StratSettings;
  members: StratMember[];
  /** everyone defending, or the computer */
  defenderNames: string[];
  rules: Rules;
  board: Board | null;
  turn: Side;
  round: number;
  ap: { shared: number };
  /** unit id to the teammate holding it */
  held: Record<string, string>;
  land: { held: number; need: number; total: number };
  /** the picture as this player may see it, or null when they may not see any yet */
  picture: string | null;
  /** for attackers during the battle, once it is ready: the same picture sent ahead, so a tile shows the moment it is won */
  pack: StratPack | null;
  /** moving photos on the board, once they are ready. Null if nothing you can see moves. */
  film: StratFilm | null;
  /** the whole moving image, for the defenders once the attackers have won */
  movie: string | null;
  /** the photos and where they lie, in order from bottom to top. Empty for attackers. */
  photos: StratPhoto[];
  /** the photos an attacker can open after winning, in the same order. The picture they lie on is blurred. */
  prize: StratPrize[];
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
  | { t: 'chat'; text: string; team?: boolean; photo?: string }
  | { t: 'setup'; settings: Partial<StratSettings> }
  | { t: 'askJoin'; side: Side | null }
  | { t: 'letIn'; id: string; yes: boolean }
  | { t: 'side'; id: string; side: Side }
  | { t: 'dropPhoto'; id: string }
  | { t: 'placePhoto'; id: string; box: Box; look?: Partial<Look> }
  | { t: 'stackPhoto'; id: string; to: 'front' | 'back' }
  | { t: 'evenPhotos' }
  | { t: 'viewing'; id: string | null }
  | { t: 'start' }
  | { t: 'again' }
  | { t: 'endGame' }
  | { t: 'kick'; id: string }
  | { t: 'act'; a: Action };
