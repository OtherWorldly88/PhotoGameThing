// Bomb traps: hidden, set off by the first attacker to step on them, then gone.
import { around, inCamp, inSight, unitAt } from './board.ts';
import type { Rules } from './config.ts';
import { rangeOf } from './structures.ts';
import type { Board, Unit } from './types.ts';

/** Sets off a trap under an arriving unit. Null when there is none, or it is the unit's own side's. */
export function springTrap(b: Board, u: Unit, at: number, r: Rules): 'destroyed' | 'survives' | null {
  if (!b.tiles[at].trap || u.side === 'defender') return null;
  b.tiles[at].trap = false;
  delete b.tiles[at].found;
  return r.units[u.kind].trap;
}

/**
 * What the attackers have just uncovered. Scouts find hidden units and traps around them, and Archers the units they could shoot.
 * A unit stays in sight until it moves. A trap shows only for as long as a Scout is beside it.
 */
export function uncover(b: Board, r: Rules): { units: { unit: Unit; by: Unit }[]; traps: number[] } {
  const units: { unit: Unit; by: Unit }[] = [];
  const near = new Set<number>();
  for (const by of b.units.filter((u) => u.side === 'attacker' && !inCamp(u))) {
    const scouted = around(by.at, b.size, r.units[by.kind].sight);
    for (const at of scouted) near.add(at);
    for (const at of [...scouted, ...inSight(b, by.at, rangeOf(b, by, r), r.unitsBlockArrows)]) {
      const unit = unitAt(b, at);
      if (unit?.side !== 'defender' || unit.seen) continue;
      unit.seen = true;
      units.push({ unit, by });
    }
  }
  const traps: number[] = [];
  b.tiles.forEach((t, at) => {
    if (t.trap && near.has(at)) {
      if (!t.found) traps.push(at);
      t.found = true;
    } else delete t.found;
  });
  return { units, traps };
}
