// How the defenders' photos sit on the board: each one covers a rectangle of whole tiles, and later ones lie over earlier ones.
export type Fit = 'fill' | 'whole';
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Piece extends Box {
  /** the photo's id */
  id: string;
  /** trim the photo to fill its rectangle, or show all of it with soft bars */
  fit: Fit;
}

/** Shares the board out evenly, in rows: two photos side by side, four in quarters, five as three over two. */
export function evenLayout(count: number, size: number): Box[] {
  if (!count) return [];
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const cut = (i: number, n: number) => Math.round((i * size) / n);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, count - row * cols);
    const col = i - row * cols;
    return { x: cut(col, inRow), y: cut(row, rows), w: cut(col + 1, inRow) - cut(col, inRow), h: cut(row + 1, rows) - cut(row, rows) };
  });
}
export const boxFits = (b: Box, size: number) => [b?.x, b?.y, b?.w, b?.h].every(Number.isInteger) && b.w >= 1 && b.h >= 1 && b.x >= 0 && b.y >= 0 && b.x + b.w <= size && b.y + b.h <= size;
