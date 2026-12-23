// Before the battle: the defender spends a budget in secret while the attackers line up their army.
import { isAttackerRow, onBoard, unitAt, unitById } from './board.ts';
import { ITEMS, type Item, type Rules } from './config.ts';
import type { Board, Kind, Unit } from './types.ts';

export type Rng = () => number;
/** Ids are random so that one can't tell an attacker how many units came before it. */
export const newId = () => `u${globalThis.crypto.randomUUID().slice(0, 13)}`;

export function placed(b: Board): Record<Item, number> {
  const n: Record<Item, number> = { knight: 0, archer: 0, wall: 0, tower: 0, trap: 0 };
  for (const u of b.units) if (u.side === 'defender') n[u.kind as 'knight' | 'archer']++;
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
  if (isAttackerRow(at, r)) return 'The attackers start there.';
  const t = b.tiles[at];
  const n = placed(b);
  if (n[item] >= r.limits[item]) return `You can have ${r.limits[item]} of those at most.`;
  if (spent(b, r) + r.price[item] > r.budget) return "You don't have enough left for that.";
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

/** Fills whatever budget is left with a sensible mix, leaving what is already placed alone. */
export function suggestDefence(b: Board, r: Rules, rng: Rng = Math.random) {
  const rows = r.board - r.attackerRows;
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
  // an archer in every tower, the rest spread from the front line back
  put('tower', Math.max(1, r.limits.tower - 1), 0.4, 0.85);
  b.tiles.forEach((t, at) => void (t.structure === 'tower' && !unitAt(b, at) && place(b, 'archer', at, r)));
  put('wall', Math.ceil(r.limits.wall * 0.6), 0.4, 1);
  put('trap', Math.ceil(r.limits.trap * 0.6), 0.3, 1);
  put('knight', Math.ceil(r.limits.knight * 0.7), 0.35, 1);
  put('archer', 2, 0.3, 0.8);
  put('knight', r.limits.knight, 0, 1);
  put('trap', r.limits.trap, 0, 1);
  put('wall', r.limits.wall, 0, 1);
}

/** Lines the attackers up: knights and archers in front, bombers and scouts between them, all of them movable. */
export function lineUp(b: Board, r: Rules) {
  const mid = (r.board - 1) / 2;
  const slots = b.tiles
    .map((_, at) => at)
    .filter((at) => isAttackerRow(at, r))
    .sort((a, c) => Math.floor(c / r.board) - Math.floor(a / r.board) || Math.abs((a % r.board) - mid) - Math.abs((c % r.board) - mid) || a - c);
  const order: Kind[] = ['knight', 'scout', 'archer', 'bomber'];
  let i = 0;
  for (const kind of order) for (let n = 0; n < r.army[kind]; n++) b.units.push({ id: newId(), side: 'attacker', kind, at: slots[i++], seen: true } satisfies Unit);
}
/** Moves one attacker within the starting rows, trading places with whoever is there. */
export function arrange(b: Board, id: string, to: number, r: Rules): string | null {
  const u = unitById(b, id);
  if (!u || u.side !== 'attacker') return 'That unit is gone.';
  if (!onBoard(b, to) || !isAttackerRow(to, r)) return 'Your army starts on the top rows.';
  const other = unitAt(b, to);
  if (other) other.at = u.at;
  u.at = to;
  return null;
}
