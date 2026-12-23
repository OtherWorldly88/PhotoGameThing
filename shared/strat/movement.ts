// Where a unit may step, and what the step costs. Browsers use this to light up tiles; the server uses it to decide.
import { isCampSpot, unitAt, within } from './board.ts';
import { fight, type Outcome } from './combat.ts';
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
}
export type NoStep = 'far' | 'wall' | 'friend' | 'cantFight';
export const NO_STEP: Record<NoStep, string> = {
  far: 'Units move one tile at a time: up, down, left or right.',
  wall: 'A wall blocks the way. Only a Bomber can bring it down.',
  friend: 'One of your own is already standing there.',
  cantFight: 'That unit cannot start a fight.',
};

export function stepTo(b: Board, u: Unit, to: number, r: Rules): Step | NoStep {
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
  if (known && !k.fights && !blast) return 'cantFight';
  const takes = tile.owner !== u.side && k.captures;
  return { to, cost: takes ? r.cost.enterEnemyLand : r.cost.move, captures: takes && !blast, blast, outcome: known && !blast ? fight(b, u, known, r) : undefined };
}
export function steps(b: Board, u: Unit, r: Rules): Step[] {
  return within(b, u)
    .map((to) => stepTo(b, u, to, r))
    .filter((s) => typeof s !== 'string');
}
