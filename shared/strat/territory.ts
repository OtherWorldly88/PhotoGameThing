// Who holds which tile, the defender's reclaiming, and how close the attackers are to winning.
import { held, isHiddenScout, neighbours, unitAt } from './board.ts';
import type { Rules } from './config.ts';
import type { Board } from './types.ts';

/** Why a tile can't be reclaimed, or null when it can. Only land joins up: a structure on its own does not. */
export function whyNotReclaim(b: Board, at: number): string | null {
  if (b.tiles[at].owner === 'defender') return 'That tile is already yours.';
  // a Scout holds nothing. To refuse here would also tell the defence where it is.
  const there = unitAt(b, at);
  if (there?.side === 'attacker' && !isHiddenScout(there)) return 'An attacker is standing there. Drive them off first.';
  if (!neighbours(at, b.size).some((n) => b.tiles[n].owner === 'defender')) return 'That tile does not touch your land.';
  return null;
}
export const reclaimable = (b: Board) => b.tiles.map((_, at) => at).filter((at) => whyNotReclaim(b, at) === null);
export const tilesToWin = (b: Board, r: Rules) => Math.ceil(b.tiles.length * r.win.share);
export const attackersHoldEnough = (b: Board, r: Rules) => held(b, 'attacker') >= tilesToWin(b, r);
