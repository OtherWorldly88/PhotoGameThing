// How the defenders' photos sit on the board: each has a frame somewhere on it, and later photos lie over earlier ones.
export type Fit = 'fill' | 'whole';
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** How a photo is shown inside its frame. */
export interface Look {
  /** trim the photo to fill its frame, or show all of it with soft bars */
  fit: Fit;
  /** quarter turns clockwise, in degrees */
  turn: 0 | 90 | 180 | 270;
  /** mirrored left to right, before it is turned */
  flip: boolean;
  /** how far a filling photo is enlarged past just filling its frame */
  zoom: number;
  /** which part of an enlarged or trimmed photo shows: 0 is its left or top edge, 1 its right or bottom */
  cx: number;
  cy: number;
}
export interface Piece extends Box, Look {
  /** the photo's id */
  id: string;
}
export const PLAIN: Look = { fit: 'fill', turn: 0, flip: false, zoom: 1, cx: 0.5, cy: 0.5 };
export const MAX_ZOOM = 4;
/** Frames can sit between tiles, in steps of a quarter of one. */
export const STEP = 0.25;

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
export const boxFits = (b: Box, size: number) => [b?.x, b?.y, b?.w, b?.h].every((v) => Number.isInteger(v / STEP)) && b.w >= 1 && b.h >= 1 && b.x >= 0 && b.y >= 0 && b.x + b.w <= size && b.y + b.h <= size;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
/** A look sent by a browser, with anything missing or out of range left as it was. */
export function cleanLook(l: Partial<Look> | undefined, was: Look): Look {
  const num = (v: unknown, min: number, max: number, old: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : old);
  return {
    fit: l?.fit === 'fill' || l?.fit === 'whole' ? l.fit : was.fit,
    turn: ([0, 90, 180, 270] as const).find((t) => t === l?.turn) ?? was.turn,
    flip: typeof l?.flip === 'boolean' ? l.flip : was.flip,
    zoom: num(l?.zoom, 1, MAX_ZOOM, was.zoom),
    cx: num(l?.cx, 0, 1, was.cx),
    cy: num(l?.cy, 0, 1, was.cy),
  };
}

/** How big a photo (already turned, `ratio` wide for each 1 high) is drawn against its frame, where 1 is the frame's own width and height. */
export function drawnSize(ratio: number, frame: { w: number; h: number }, zoom: number) {
  const r = ratio / (frame.w / frame.h);
  return { w: Math.max(1, r) * zoom, h: Math.max(1, 1 / r) * zoom };
}

export const moved = (b: Box, dx: number, dy: number, n: number): Box => ({ ...b, x: clamp(b.x + dx, 0, n - b.w), y: clamp(b.y + dy, 0, n - b.h) });

/**
 * Pulls an edge or a corner of a frame: `hx` and `hy` say which (-1 left or top, 1 right or bottom, 0 neither), and `step` is
 * what it snaps to. An edge changes one side only. A corner keeps the frame's shape. The opposite side never moves.
 */
export function pulled(b: Box, hx: number, hy: number, dx: number, dy: number, n: number, step: number): Box {
  const snap = (v: number) => Math.round(v / step) * step;
  const [right, bottom] = [b.x + b.w, b.y + b.h];
  const [mostW, mostH] = [hx < 0 ? right : n - b.x, hy < 0 ? bottom : n - b.y];
  let [w, h] = [b.w, b.h];
  if (hx && hy) {
    const least = Math.max(1 / b.w, 1 / b.h);
    const k = clamp(Math.max((b.w + hx * dx) / b.w, (b.h + hy * dy) / b.h), least, Math.min(mostW / b.w, mostH / b.h));
    [w, h] = [b.w * k, b.h * k];
  } else if (hx) w += hx * dx;
  else h += hy * dy;
  if (hx) w = clamp(hx < 0 ? right - snap(right - w) : snap(b.x + w) - b.x, 1, mostW);
  if (hy) h = clamp(hy < 0 ? bottom - snap(bottom - h) : snap(b.y + h) - b.y, 1, mostH);
  return { x: hx < 0 ? right - w : b.x, y: hy < 0 ? bottom - h : b.y, w, h };
}
/** The frame changed to the photo's own proportions, about as big as it was and centred on the same spot. */
export function shapedTo(ratio: number, b: Box, n: number): Box {
  const to = (v: number) => Math.max(1, Math.floor(v / STEP) * STEP);
  const w = Math.min(n, n * ratio, Math.sqrt(b.w * b.h * ratio));
  const [fw, fh] = [to(w), to(Math.min(n, w / ratio))];
  const mid = (at: number, len: number, now: number) => clamp(Math.round((at + (len - now) / 2) / STEP) * STEP, 0, n - now);
  return { x: mid(b.x, b.w, fw), y: mid(b.y, b.h, fh), w: fw, h: fh };
}
