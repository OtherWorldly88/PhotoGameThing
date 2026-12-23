// Who wins a fight. There is no luck: the higher rank wins and equal ranks both fall. A Bomber takes the other one with it.
import { inCamp, inSight, isHiddenScout, isNext, unitAt } from './board.ts';
import type { Rules } from './config.ts';
import { defenceBonus, rangeOf } from './structures.ts';
import type { Board, Unit } from './types.ts';

export type Outcome = 'win' | 'lose' | 'both' | 'wound';

const attackRank = (u: Unit, target: Unit, r: Rules) => r.units[u.kind].rank + (r.matchups[u.kind]?.[target.kind] ?? 0);
const defenceRank = (b: Board, target: Unit, r: Rules) => r.units[target.kind].rank + defenceBonus(b, target, r);

/** Hand to hand: walking into an enemy's tile, or striking one next to you. */
export function fight(b: Board, u: Unit, target: Unit, r: Rules): Outcome {
  // anyone who reaches the flag has it
  if (target.kind === 'flag') return 'win';
  if (r.units[u.kind].explodes || r.units[target.kind].explodes) return 'both';
  if (!r.units[u.kind].fights) return 'lose';
  const d = attackRank(u, target, r) - defenceRank(b, target, r);
  return d > 0 ? 'win' : d < 0 ? 'lose' : 'both';
}
/** An arrow. The archer is never hurt by its own shot. One that can't bring its target down wounds it, and the next one will. */
export function shoot(b: Board, u: Unit, target: Unit, r: Rules): Outcome {
  const d = attackRank(u, target, r) - defenceRank(b, target, r);
  return target.hurt || d > 0 || (d === 0 && r.arrowsWinTies) ? 'win' : 'wound';
}

export interface Strike {
  target: Unit;
  ranged: boolean;
  cost: number;
  outcome: Outcome;
}
/** Enemies this unit can attack from where it stands. Neither side ever gets one it can't see. */
export function strikes(b: Board, u: Unit, r: Rules): Strike[] {
  if (!r.units[u.kind].fights || inCamp(u)) return [];
  // the flag has to be reached: it can't be shot or struck down
  const known = (e: Unit) => e.kind !== 'flag' && e.side !== u.side && (e.side === 'attacker' ? !isHiddenScout(e) : e.seen);
  const range = rangeOf(b, u, r);
  if (range)
    return inSight(b, u.at, range, r.unitsBlockArrows)
      .map((at) => unitAt(b, at))
      .filter((e) => e !== undefined)
      .filter(known)
      .map((target) => ({ target, ranged: true, cost: r.cost.ranged, outcome: shoot(b, u, target, r) }));
  return b.units.filter((e) => known(e) && !inCamp(e) && isNext(u.at, e.at, b.size)).map((target) => ({ target, ranged: false, cost: r.cost.melee, outcome: fight(b, u, target, r) }));
}
