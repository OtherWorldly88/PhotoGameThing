// Bomb traps: hidden, set off by the first attacker to step on them, then gone.
import type { Rules } from './config.ts';
import type { Board, Unit } from './types.ts';

/** Sets off a trap under an arriving unit. Null when there is none, or it is the unit's own side's. */
export function springTrap(b: Board, u: Unit, at: number, r: Rules): 'destroyed' | 'survives' | null {
  if (!b.tiles[at].trap || u.side === 'defender') return null;
  b.tiles[at].trap = false;
  return r.units[u.kind].trap;
}
