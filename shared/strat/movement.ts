// Where a unit may step, and what the step costs. Browsers use this to light up tiles; the server uses it to decide.
import { isCampSpot, unitAt, within } from './board.ts';
import { againCost, fight, type Outcome } from './combat.ts';
import type { Rules } from './config.ts';
import { blocksWay } from './structures.ts';
import type { Board, Unit } from './types.ts';

export interface Step {
  to: number;
  cost: number;
  /** the tile changes hands if the unit survives */
  captures: boolean;
  /** how the fight would go, when an enemy the mover can see is standing there */
  outcome?: Outcome;
  /** a Bomber would go off here */
  blast: boolean;
  /** a bomb trap the mover's side knows of is waiting there */
  trap?: boolean;
}
export type NoStep = 'still' | 'far' | 'wall' | 'friend' | 'cantFight';
export const NO_STEP: Record<NoStep, string> = {
  still: 'The flag stays where it was planted.',
  far: 'Units move in a straight line: up, down, left or right, with nothing in the way.',
  wall: 'A wall blocks the way. Only a Bomber can bring it down.',
  friend: 'One of your own is already standing there.',
  cantFight: 'That unit cannot start a fight.',
};

export function stepTo(b: Board, u: Unit, to: number, r: Rules): Step | NoStep {
  if (!r.units[u.kind].moves) return 'still';
  if (!within(b, u).includes(to)) return 'far';
  if (isCampSpot(to, b.size)) return unitAt(b, to) ? 'friend' : { to, cost: r.cost.move, captures: false, blast: false };
  const tile = b.tiles[to];
  const blast = u.kind === 'bomber' && tile.structure !== null;
  if (blocksWay(b, to) && !blast) return 'wall';
  const there = unitAt(b, to);
  if (there?.side === u.side) return 'friend';
  const k = r.units[u.kind];
  // an unseen enemy is no reason to refuse the step: that would give it away
  const known = there && (u.side === 'defender' || there.seen) ? there : undefined;
  if (known && known.kind !== 'flag' && !k.fights && !k.explodes && !blast) return 'cantFight';
  const takes = tile.owner !== u.side && k.captures;
  // storming someone in plain sight is an attack too. Reaching the flag is not.
  const storm = known && known.kind !== 'flag' && !blast ? againCost(u, r) : 0;
  return { to, cost: storm + (!takes ? r.cost.move : u.side === 'attacker' ? r.cost.enterEnemyLand : r.cost.retake), captures: takes && !blast, blast, outcome: known && !blast ? fight(b, u, known, r) : undefined, ...(u.side === 'attacker' && tile.trap && tile.found ? { trap: true } : {}) };
}
export function steps(b: Board, u: Unit, r: Rules): Step[] {
  return within(b, u)
    .map((to) => stepTo(b, u, to, r))
    .filter((s) => typeof s !== 'string');
}

/** A straight walk of one or more steps. `to`, `captures` and the rest are about its last tile, `cost` is for all of it. */
export interface March extends Step {
  path: number[];
}
/**
 * Everywhere a unit can go in a straight line, as far as `points` last. Only the first tile can hold a fight, a blast or a known
 * trap: past that, a march goes over ground that looks empty. What is hidden there is found on the way.
 */
export function marches(b: Board, u: Unit, r: Rules, points = Infinity): March[] {
  const out = new Map<number, March>();
  const keep = (m: March) => {
    if (m.cost <= points && m.cost < (out.get(m.to)?.cost ?? Infinity)) out.set(m.to, m);
  };
  const plain = (s: Step) => !s.blast && !s.outcome && !s.trap && unitAt(b, s.to)?.kind !== 'flag';
  for (const first of steps(b, u, r)) {
    let last: March = { ...first, path: [first.to] };
    keep(last);
    const ahead = isCampSpot(u.at, b.size) && !isCampSpot(first.to, b.size) ? b.size : first.to - u.at;
    while (plain(last) && last.cost < points) {
      const next = stepTo(b, { ...u, at: last.to }, last.to + ahead, r);
      if (typeof next === 'string' || !plain(next)) break;
      last = { ...next, cost: last.cost + next.cost, path: [...last.path, next.to] };
      keep(last);
    }
  }
  return [...out.values()];
}
