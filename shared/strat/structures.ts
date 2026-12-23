// Walls and towers. A tower helps whoever holds its tile; a wall blocks everyone, whoever holds it.
import { inCamp, inSight } from './board.ts';
import type { Rules } from './config.ts';
import type { Board, Unit } from './types.ts';

export const blocksWay = (b: Board, at: number) => b.tiles[at].structure === 'wall';
export const inOwnTower = (b: Board, u: Unit) => !inCamp(u) && b.tiles[u.at].structure === 'tower' && b.tiles[u.at].owner === u.side;
export const defenceBonus = (b: Board, u: Unit, r: Rules) => (inOwnTower(b, u) ? r.tower.defence : 0);
export const rangeOf = (b: Board, u: Unit, r: Rules) => {
  const own = r.units[u.kind].range;
  return own && inOwnTower(b, u) ? own + r.tower.range : own;
};
/** Every tile a unit could shoot, which is also as far as an attacking Archer sees. From a tower it shoots over walls. */
export const inRange = (b: Board, u: Unit, r: Rules) => (inCamp(u) ? [] : inSight(b, u.at, rangeOf(b, u, r), r.unitsBlockArrows, inOwnTower(b, u)));
/** A Bomber goes off on any tile with a structure, and clears everything on it. The tile keeps its owner. */
export function blowUp(b: Board, at: number) {
  const t = b.tiles[at];
  const lost = { structure: t.structure, trap: t.trap, units: b.units.filter((u) => u.at === at) };
  t.structure = null;
  t.trap = false;
  delete t.found;
  b.units = b.units.filter((u) => u.at !== at);
  return lost;
}
