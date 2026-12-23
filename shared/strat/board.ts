// The grid itself: where tiles are, what is next to what, and who stands where.
import type { Rules } from './config.ts';
import type { Board, Side, Tile, Unit } from './types.ts';

/** Rows of the camp above the board, where the attackers begin. They are numbered on upwards from the top row: -1, then -2. */
export const CAMP_ROWS = 2;

export const xOf = (at: number, size: number) => ((at % size) + size) % size;
export const yOf = (at: number, size: number) => Math.floor(at / size);
/** Columns are letters and rows are numbers counted from the attackers' edge, so A1 is the top left. */
export const tileName = (at: number, size: number) => `${String.fromCharCode(65 + xOf(at, size))}${yOf(at, size) + 1}`;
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

/** The attackers' Scouts are never shown to the defence. A defender's unit that walks into one finds it the hard way. */
export const isHiddenScout = (u: Unit) => u.side === 'attacker' && u.kind === 'scout';
export const inCamp = (u: Unit) => u.at < 0;
export const isCampSpot = (at: unknown, size: number): at is number => Number.isInteger(at) && (at as number) < 0 && (at as number) >= -CAMP_ROWS * size;
export const campSpots = (size: number) => Array.from({ length: CAMP_ROWS * size }, (_, i) => i - CAMP_ROWS * size);
/** Where a unit could step to from where it is. From either row of the camp it can march in at the top of its own column. */
export function within(b: Board, u: Unit): number[] {
  if (!inCamp(u)) return neighbours(u.at, b.size);
  const x = xOf(u.at, b.size);
  const near = [u.at - b.size, u.at + b.size, ...(x > 0 ? [u.at - 1] : []), ...(x < b.size - 1 ? [u.at + 1] : [])];
  return [x, ...near.filter((at) => isCampSpot(at, b.size))];
}

export const unitAt = (b: Board, at: number): Unit | undefined => b.units.find((u) => u.at === at);
export const unitById = (b: Board, id: string): Unit | undefined => b.units.find((u) => u.id === id);
/** Rows the defence must leave empty while setting up, so the way in can't be blocked before the battle starts. */
export const isLanding = (at: number, r: Pick<Rules, 'board' | 'landingRows'>) => yOf(at, r.board) < r.landingRows;
export const held = (b: Board, side: Side) => b.tiles.filter((t) => t.owner === side).length;

export function newBoard(r: Rules): Board {
  const tiles = Array.from({ length: r.board * r.board }, (): Tile => ({ owner: 'defender', structure: null, trap: false }));
  return { size: r.board, tiles, units: [] };
}

/** The tiles up to `far` away, diagonals included, whatever stands between. */
export function around(at: number, size: number, far: number): number[] {
  const [x, y] = [xOf(at, size), yOf(at, size)];
  const out: number[] = [];
  for (let ty = Math.max(0, y - far); ty <= Math.min(size - 1, y + far); ty++)
    for (let tx = Math.max(0, x - far); tx <= Math.min(size - 1, x + far); tx++) if (tx !== x || ty !== y) out.push(ty * size + tx);
  return out;
}

const DIAGONALS = [
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
] as const;

/** Tiles an arrow can reach: straight along a row, column or diagonal, never past a wall. */
export function inSight(b: Board, from: number, range: number, unitsBlock: boolean): number[] {
  const out: number[] = [];
  for (const d of [...STEPS, ...DIAGONALS])
    for (let n = 1; n <= range; n++) {
      const at = step(from, b.size, d, n);
      if (at === null || b.tiles[at].structure === 'wall') break;
      out.push(at);
      if (unitsBlock && unitAt(b, at)) break;
    }
  return out;
}
