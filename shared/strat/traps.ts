// Bomb traps: hidden, set off by the first attacker to step on them, then gone.
import { around, inCamp } from './board.ts';
import type { Rules } from './config.ts';
import type { Board, Unit } from './types.ts';

/** Sets off a trap under an arriving unit. Null when there is none, or it is the unit's own side's. */
export function springTrap(b: Board, u: Unit, at: number, r: Rules): 'destroyed' | 'survives' | null {
  if (!b.tiles[at].trap || u.side === 'defender') return null;
  b.tiles[at].trap = false;
  delete b.tiles[at].found;
  return r.units[u.kind].trap;
}

/** What the attackers' Scouts have just found around them: hidden units, the flag among them, and traps. Marks it all as seen. */
export function scoutAround(b: Board, r: Rules): { units: Unit[]; traps: number[] } {
  const near = new Set(b.units.filter((u) => u.side === 'attacker' && !inCamp(u) && r.units[u.kind].sight).flatMap((u) => around(u.at, b.size, r.units[u.kind].sight)));
  const units = b.units.filter((u) => u.side === 'defender' && !u.seen && near.has(u.at));
  const traps = [...near].filter((at) => b.tiles[at].trap && !b.tiles[at].found);
  for (const u of units) u.seen = true;
  for (const at of traps) b.tiles[at].found = true;
  return { units, traps };
}
