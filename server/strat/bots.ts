// Simple computer players, for practising alone and for checking the balance. They only ever look at what a person on their
// side could see, and choose one action at a time.
import { inCamp, inSight, isHiddenScout, neighbours, unitAt, xOf, yOf } from '../../shared/strat/board.ts';
import { strikes } from '../../shared/strat/combat.ts';
import type { Rules } from '../../shared/strat/config.ts';
import { steps, type Step } from '../../shared/strat/movement.ts';
import { rangeOf } from '../../shared/strat/structures.ts';
import { reclaimable } from '../../shared/strat/territory.ts';
import type { Action, Board, Side, Unit } from '../../shared/strat/types.ts';

const away = (a: number, b: number, size: number) => Math.abs(xOf(a, size) - xOf(b, size)) + Math.abs(yOf(a, size) - yOf(b, size));
/** How far a tile is from the nearest goal. Everything is far away from the camp. */
const nearest = (goals: number[], size: number) => (from: number) => (from < 0 ? Infinity : Math.min(...goals.map((g) => away(from, g, size))));

/** The next thing to do, or null to end the turn. `points` is what this player can still spend. */
export function botMove(b: Board, side: Side, r: Rules, points: number, rnd: () => number = Math.random): Action | null {
  const options: { score: number; a: Action }[] = [];
  const add = (score: number, a: Action) => options.push({ score: score + rnd() * 0.9, a });
  const foes = b.units.filter((u) => u.side !== side && !isHiddenScout(u));
  for (const u of b.units.filter((x) => x.side === side)) {
    for (const s of strikes(b, u, r)) {
      if (s.cost > points) continue;
      if (s.outcome === 'win') add(9, { t: 'attack', unit: u.id, at: s.target.at });
      else if (s.outcome === 'wound') add(6, { t: 'attack', unit: u.id, at: s.target.at });
      else if (s.outcome === 'both' && side === 'defender') add(5, { t: 'attack', unit: u.id, at: s.target.at });
    }
    for (const s of steps(b, u, r)) {
      if (s.cost > points) continue;
      const score = side === 'attacker' ? attackStep(b, u, s, r) : defendStep(b, u, s, foes);
      if (score > 0) add(score, { t: 'move', unit: u.id, to: s.to });
    }
  }
  if (side === 'defender' && points >= r.cost.reclaim)
    for (const at of reclaimable(b)) add(4 + neighbours(at, b.size).filter((n) => b.tiles[n].owner === 'defender').length * 0.5, { t: 'reclaim', at });
  options.sort((x, y) => y.score - x.score);
  return options[0]?.a ?? null;
}

function attackStep(b: Board, u: Unit, s: Step, r: Rules): number {
  if (s.to < 0 || s.trap) return 0; // shuffling about in the camp gets nowhere
  const flag = b.units.find((e) => e.kind === 'flag');
  if (flag && !inCamp(u) && !s.outcome && away(s.to, flag.at, b.size) < away(u.at, flag.at, b.size)) return 7.5 - away(s.to, flag.at, b.size) * 0.1;
  if (flag?.at === s.to) return 20;
  if (s.blast) return b.tiles[s.to].owner === 'defender' ? 8 : 0;
  if (s.outcome === 'win') return 8.5;
  if (s.outcome === 'both') return 3;
  if (s.outcome) return 0;
  const inTowerSight = b.units.some((e) => e.side === 'defender' && inSight(b, e.at, rangeOf(b, e, r), false).includes(s.to)) ? 2 : 0;
  if (u.kind === 'bomber') {
    const goals = b.tiles.map((t, at) => (t.structure && t.owner === 'defender' ? at : -1)).filter((at) => at >= 0);
    if (!goals.length) return s.captures ? 3 : 0;
    const near = nearest(goals, b.size);
    return near(s.to) < near(u.at) ? 4.5 - near(s.to) * 0.2 - inTowerSight : 0;
  }
  const forward = inCamp(u) ? 1 : yOf(s.to, b.size) - yOf(u.at, b.size);
  if (u.kind === 'scout') return b.tiles[s.to].owner === 'defender' && forward >= 0 ? 3.5 : forward > 0 ? 2 : 0;
  if (s.captures) return 5 + (u.kind === 'knight' ? 0.5 : 0) - inTowerSight;
  // otherwise walk towards land still to be taken
  const goals = b.tiles.map((t, at) => (t.owner === 'defender' && t.structure !== 'wall' ? at : -1)).filter((at) => at >= 0);
  const near = nearest(goals, b.size);
  return near(s.to) < near(u.at) ? 2.5 : 0;
}

function defendStep(b: Board, u: Unit, s: Step, foes: Unit[]): number {
  if (s.outcome === 'win') return 8;
  if (s.outcome === 'both') return u.kind === 'knight' ? 4.8 : 0;
  if (s.outcome) return 0;
  if (b.tiles[u.at].structure === 'tower') return 0;
  // walking onto lost land takes it back for less than reclaiming it from afar
  if (s.captures) return 5.2;
  const near = nearest(foes.filter((f) => !inCamp(f)).map((f) => f.at), b.size);
  const closer = near(s.to) < near(u.at);
  if (u.kind === 'knight' && closer && !unitAt(b, s.to)) return near(u.at) <= 4 ? 4.2 : 1.5;
  return 0;
}
