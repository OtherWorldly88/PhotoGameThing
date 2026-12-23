// Before the battle: the defender spends a budget in secret while the attackers pick theirs and form up off the board.
import { campSpots, isCampSpot, isLanding, neighbours, onBoard, unitAt, xOf, yOf } from './board.ts';
import { ITEMS, KINDS, type Item, type Rules } from './config.ts';
import type { Board, Soldier } from './types.ts';

export type Rng = () => number;
/** Ids are random so that one can't tell an attacker how many units came before it. */
export const newId = () => `u${globalThis.crypto.randomUUID().slice(0, 13)}`;

export function placed(b: Board): Record<Item, number> {
  const n: Record<Item, number> = { flag: 0, knight: 0, archer: 0, wall: 0, tower: 0, trap: 0 };
  for (const u of b.units) if (u.side === 'defender') n[u.kind as 'flag' | 'knight' | 'archer']++;
  for (const t of b.tiles) {
    if (t.structure) n[t.structure]++;
    if (t.trap) n.trap++;
  }
  return n;
}
export const spent = (b: Board, r: Rules) => {
  const n = placed(b);
  return ITEMS.reduce((sum, i) => sum + n[i] * r.price[i], 0);
};

/** Puts one thing on the board for the defender, or says why it can't go there. */
export function place(b: Board, item: Item, at: number, r: Rules): string | null {
  if (!ITEMS.includes(item) || !onBoard(b, at)) return "That can't go there.";
  if (isLanding(at, r)) return 'Leave the top row empty. The attackers come in there.';
  const t = b.tiles[at];
  const n = placed(b);
  if (item === 'flag') {
    if (t.structure || t.trap || unitAt(b, at)) return 'The flag needs an empty tile.';
    // there is only one, so planting it again moves it
    b.units = [...b.units.filter((u) => u.kind !== 'flag'), { id: newId(), side: 'defender', kind: 'flag', at, seen: false }];
    return null;
  }
  if (n[item] >= r.limits[item]) return `You can have ${r.limits[item]} of those at most.`;
  if (spent(b, r) + r.price[item] > r.budget) return "You don't have enough left for that.";
  if (unitAt(b, at)?.kind === 'flag') return 'The flag stands alone on its tile.';
  if (item === 'wall') {
    if (t.structure || t.trap || unitAt(b, at)) return 'A wall needs an empty tile.';
    t.structure = 'wall';
  } else if (t.structure === 'wall') return 'Nothing else fits on a wall.';
  else if (item === 'tower') {
    if (t.structure) return 'There is already a tower there.';
    t.structure = 'tower';
  } else if (item === 'trap') {
    if (t.trap) return 'There is already a trap there.';
    t.trap = true;
  } else {
    if (unitAt(b, at)) return 'Only one unit fits on a tile.';
    b.units.push({ id: newId(), side: 'defender', kind: item, at, seen: false });
  }
  return null;
}
export const hasFlag = (b: Board) => b.units.some((u) => u.kind === 'flag');
/** The flag alone can't hold the land. */
export const hasGuard = (b: Board) => b.units.some((u) => u.side === 'defender' && u.kind !== 'flag');
export function clearTile(b: Board, at: number) {
  if (!onBoard(b, at)) return;
  b.tiles[at].structure = null;
  b.tiles[at].trap = false;
  b.units = b.units.filter((u) => u.at !== at || u.side === 'attacker');
}
export function clearDefence(b: Board) {
  b.tiles.forEach((_, at) => clearTile(b, at));
}

function shuffled<T>(list: T[], rng: Rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Plants the flag, if nobody has, somewhere in the back rows. */
export function plantFlag(b: Board, r: Rules, rng: Rng = Math.random) {
  if (hasFlag(b)) return;
  const spots = shuffled(b.tiles.map((_, at) => at), rng);
  spots.sort((a, c) => Number(yOf(a, b.size) < b.size * 0.7) - Number(yOf(c, b.size) < b.size * 0.7));
  for (const at of spots) if (!place(b, 'flag', at, r)) return;
  // every tile is taken: something small makes way
  const at = spots.find((x) => !isLanding(x, r))!;
  clearTile(b, at);
  place(b, 'flag', at, r);
}

/** Fills whatever budget is left with a sensible mix, leaving what is already placed alone. */
export function suggestDefence(b: Board, r: Rules, rng: Rng = Math.random) {
  const rows = r.board - r.landingRows;
  // 0 is the far edge and 1 the front line, next to the attackers
  const free = (from: number, to: number) =>
    shuffled(
      b.tiles.map((_, at) => at).filter((at) => {
        const y = b.size - 1 - Math.floor(at / b.size);
        return y >= Math.floor(from * rows) && y < Math.ceil(to * rows) && !unitAt(b, at) && !b.tiles[at].structure && !b.tiles[at].trap;
      }),
      rng,
    );
  const put = (item: Item, n: number, from: number, to: number) => {
    for (const at of free(from, to).slice(0, n)) if (place(b, item, at, r)) return;
  };
  plantFlag(b, r, rng);
  // a Knight and a trap beside the flag, whoever planted it
  const beside = shuffled(neighbours(b.units.find((u) => u.kind === 'flag')!.at, b.size), rng).filter((at) => !unitAt(b, at) && !b.tiles[at].structure && !b.tiles[at].trap);
  for (const [i, item] of (['knight', 'trap'] as const).entries()) if (beside[i] !== undefined) place(b, item, beside[i], r);
  // an archer in every tower, the rest spread from the front line back
  put('tower', Math.max(1, r.limits.tower - 1), 0.4, 0.85);
  b.tiles.forEach((t, at) => void (t.structure === 'tower' && !unitAt(b, at) && place(b, 'archer', at, r)));
  put('wall', Math.ceil(r.limits.wall * 0.6), 0.4, 1);
  put('trap', Math.ceil(r.limits.trap * 0.6) - 1, 0.3, 1);
  put('knight', Math.ceil(r.limits.knight * 0.7), 0.35, 1);
  put('archer', 2, 0.3, 0.8);
  put('knight', r.limits.knight, 0, 1);
  put('archer', r.limits.archer, 0, 1);
  put('trap', r.limits.trap, 0, 1);
  put('wall', r.limits.wall, 0, 1);
}

export function recruited(b: Board): Record<Soldier, number> {
  const n: Record<Soldier, number> = { knight: 0, archer: 0, scout: 0, bomber: 0 };
  for (const u of b.units) if (u.side === 'attacker') n[u.kind as Soldier]++;
  return n;
}
export const armyCost = (b: Board, r: Rules) => {
  const n = recruited(b);
  return KINDS.reduce((sum, k) => sum + n[k] * r.price[k], 0);
};
/** Puts one unit in the attackers' camp, or says why not. Another kind already standing there makes way for it. */
export function recruit(b: Board, kind: Soldier, at: number, r: Rules): string | null {
  if (!KINDS.includes(kind)) return "That can't go there.";
  if (!isCampSpot(at, b.size)) return 'Your army forms up in the camp above the board.';
  const old = unitAt(b, at);
  const others = { ...b, units: b.units.filter((u) => u !== old) };
  if (recruited(others)[kind] >= r.armyLimits[kind]) return `You can have ${r.armyLimits[kind]} of those at most.`;
  if (armyCost(others, r) + r.price[kind] > r.armyBudget) return "You don't have enough left for that.";
  b.units = [...others.units, { id: newId(), side: 'attacker', kind, at, seen: true }];
  return null;
}
export function dismiss(b: Board, at: number) {
  b.units = b.units.filter((u) => u.side !== 'attacker' || u.at !== at);
}
export function dismissAll(b: Board) {
  b.units = b.units.filter((u) => u.side !== 'attacker');
}
/** An army needs somebody who can take land, or it has lost before it starts. */
export const canAttack = (b: Board, r: Rules) => b.units.some((u) => u.side === 'attacker' && r.units[u.kind].captures);

/** Fills whatever the attackers have left with the suggested army, from the middle of the front row outwards. */
export function suggestArmy(b: Board, r: Rules) {
  const mid = (b.size - 1) / 2;
  const spots = campSpots(b.size)
    .filter((at) => !unitAt(b, at))
    .sort((a, c) => yOf(c, b.size) - yOf(a, b.size) || Math.abs(xOf(a, b.size) - mid) - Math.abs(xOf(c, b.size) - mid) || a - c);
  const fill = (kind: Soldier, most: number) => {
    while (spots.length && recruited(b)[kind] < most && !recruit(b, kind, spots[0], r)) spots.shift();
  };
  const order: Soldier[] = ['knight', 'scout', 'archer', 'bomber'];
  for (const kind of order) fill(kind, r.army[kind]);
  for (const kind of order) fill(kind, r.armyLimits[kind]);
}
