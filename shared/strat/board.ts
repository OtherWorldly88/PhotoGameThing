// The grid itself: where tiles are, what is next to what, and who stands where.
import type { Rules } from './config.ts';
import type { Board, Side, Tile, Unit } from './types.ts';

export const xOf = (at: number, size: number) => at % size;
export const yOf = (at: number, size: number) => Math.floor(at / size);
/** Columns are letters and rows are numbers counted from the attackers' edge, so A1 is the bottom left. */
export const tileName = (at: number, size: number) => `${String.fromCharCode(65 + xOf(at, size))}${size - yOf(at, size)}`;
export const onBoard = (b: Board, at: unknown): at is number => Number.isInteger(at) && (at as number) >= 0 && (at as number) < b.tiles.length;

const STEPS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** The tile `n` steps away in a direction, or null past the edge. */
function step(at: number, size: number, [dx, dy]: readonly [number, number], n: number) {
  const x = xOf(at, size) + dx * n;
  const y = yOf(at, size) + dy * n;
  return x < 0 || y < 0 || x >= size || y >= size ? null : y * size + x;
}
/** Up, right, down and left. Diagonals never count as next to each other. */
export function neighbours(at: number, size: number): number[] {
  return STEPS.map((d) => step(at, size, d, 1)).filter((t) => t !== null);
}
export const isNext = (a: number, b: number, size: number) => neighbours(a, size).includes(b);

export const unitAt = (b: Board, at: number): Unit | undefined => b.units.find((u) => u.at === at);
export const unitById = (b: Board, id: string): Unit | undefined => b.units.find((u) => u.id === id);
export const isAttackerRow = (at: number, r: Pick<Rules, 'board' | 'attackerRows'>) => yOf(at, r.board) >= r.board - r.attackerRows;
export const held = (b: Board, side: Side) => b.tiles.filter((t) => t.owner === side).length;

export function newBoard(r: Rules): Board {
  const tiles = Array.from({ length: r.board * r.board }, (_, at): Tile => ({ owner: isAttackerRow(at, r) ? 'attacker' : 'defender', structure: null, trap: false }));
  return { size: r.board, tiles, units: [] };
}

/** Tiles an arrow can reach: straight along a row or column, never past a wall. */
export function inSight(b: Board, from: number, range: number, unitsBlock: boolean): number[] {
  const out: number[] = [];
  for (const d of STEPS)
    for (let n = 1; n <= range; n++) {
      const at = step(from, b.size, d, n);
      if (at === null || b.tiles[at].structure === 'wall') break;
      out.push(at);
      if (unitsBlock && unitAt(b, at)) break;
    }
  return out;
}
