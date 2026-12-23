// The online list: who is in the funhouse right now, which game and room they are in, and asking to be let into one.
import type { Avatar } from './types.ts';

export type OnlineGame = 'house' | 'code' | 'strat';
export const GAME_NAMES: Record<OnlineGame, string> = { house: 'Behind Closed Doors', code: 'Crack the Code', strat: 'Stratehoe' };

export interface OnlinePerson {
  name: string;
  /** null for a homeowner, who has no look in the house party */
  avatar: Avatar | null;
  host?: boolean;
  you?: boolean;
}
export interface OnlineRoom {
  /** stands in for the room code, which is only told to people who are let in */
  id: string;
  game: OnlineGame;
  people: OnlinePerson[];
  state: 'setup' | 'playing' | 'over';
  /** why nobody can ask to join it now, or null when they can */
  closed: string | null;
  /** you are in it */
  mine: boolean;
  /** what became of your own request */
  asked: 'waiting' | 'no' | null;
}
export interface OnlineView {
  /** people at the front doors, in no room yet */
  lobby: OnlinePerson[];
  rooms: OnlineRoom[];
  /** for a host: who is asking to come into their room */
  requests: { id: string; name: string; avatar: Avatar }[];
  /** a host said yes: where to go */
  letIn: { id: string; game: OnlineGame; code: string; host: string } | null;
}
export type OnlineMsg =
  | { t: 'hello'; tab: string; name: string; avatar: Avatar; device?: string; seat: { game: OnlineGame; code: string; token: string } | null }
  | { t: 'ask'; room: string }
  | { t: 'cancel'; room: string }
  | { t: 'answer'; id: string; yes: boolean }
  /** the one who was let in has gone there, or chose to stay */
  | { t: 'done'; id: string };
