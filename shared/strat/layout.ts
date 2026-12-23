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
  /** the part of the photo that is used, as shares of its width and height */
  crop: Box;
  /** degrees clockwise. The frame stays straight; the photo turns inside it. */
  turn: number;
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
/** Photos with the number players know them by after the battle: along the board from the top left, like reading. */
export const numbered = <T extends Box & { id: string }>(photos: T[]): (T & { no: number })[] =>
  [...photos].sort((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1)).map((p, i) => ({ ...p, no: i + 1 }));
export const PLAIN: Look = { fit: 'fill', crop: { x: 0, y: 0, w: 1, h: 1 }, turn: 0, flip: false, zoom: 1, cx: 0.5, cy: 0.5 };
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
/** The least of a photo's width or height a crop can leave. */
export const LEAST_CROP = 0.05;
function cleanCrop(c: Box | undefined): Box | null {
  if (!c || ![c.x, c.y, c.w, c.h].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const [w, h] = [clamp(c.w, LEAST_CROP, 1), clamp(c.h, LEAST_CROP, 1)];
  return { x: clamp(c.x, 0, 1 - w), y: clamp(c.y, 0, 1 - h), w, h };
}
/** A look sent by a browser, with anything missing or out of range left as it was. */
export function cleanLook(l: Partial<Look> | undefined, was: Look): Look {
  const num = (v: unknown, min: number, max: number, old: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : old);
  return {
    fit: l?.fit === 'fill' || l?.fit === 'whole' ? l.fit : was.fit,
    crop: cleanCrop(l?.crop) ?? was.crop,
    turn: typeof l?.turn === 'number' && Number.isFinite(l.turn) ? ((l.turn % 360) + 360) % 360 : was.turn,
    flip: typeof l?.flip === 'boolean' ? l.flip : was.flip,
    zoom: num(l?.zoom, 1, MAX_ZOOM, was.zoom),
    cx: num(l?.cx, 0, 1, was.cx),
    cy: num(l?.cy, 0, 1, was.cy),
  };
}

type Size = { w: number; h: number };
/** A photo's width over its height once it is cropped. */
export const croppedRatio = (ratio: number, crop: Box) => (ratio * crop.w) / crop.h;
/** The straight box that just holds another one turned by `turn` degrees. A photo that fills this fills the frame at that angle. */
export function around({ w, h }: Size, turn: number): Size {
  const [c, s] = [Math.abs(Math.cos((turn * Math.PI) / 180)), Math.abs(Math.sin((turn * Math.PI) / 180))];
  return { w: w * c + h * s, h: w * s + h * c };
}
/** The size at which a whole photo, turned, just fits inside its frame. */
export function wholeSize(ratio: number, frame: Size, turn: number): Size {
  const box = around({ w: ratio, h: 1 }, turn);
  const k = Math.min(frame.w / box.w, frame.h / box.h);
  return { w: ratio * k, h: k };
}
/** How big a filling photo (`ratio` wide for each 1 high) is drawn against its frame, where 1 is the frame's own width and height. */
export function drawnSize(ratio: number, frame: Size, zoom: number) {
  const r = ratio / (frame.w / frame.h);
  return { w: Math.max(1, r) * zoom, h: Math.max(1, 1 / r) * zoom };
}

export const moved = (b: Box, dx: number, dy: number, n: number): Box => ({ ...b, x: clamp(b.x + dx, 0, n - b.w), y: clamp(b.y + dy, 0, n - b.h) });

/**
 * Pulls an edge or a corner of a frame: `hx` and `hy` say which (-1 left or top, 1 right or bottom, 0 neither), and `step` is
 * what it snaps to. An edge changes one side only. A corner keeps the frame's shape, unless it is `free`. The opposite side
 * never moves. `area` is the space there is, and `min` the smallest a side can be.
 */
export function pulled(b: Box, hx: number, hy: number, dx: number, dy: number, area: Size, step: number, { min = 1, free = false } = {}): Box {
  const snap = (v: number) => Math.round(v / step) * step;
  const [right, bottom] = [b.x + b.w, b.y + b.h];
  const [mostW, mostH] = [hx < 0 ? right : area.w - b.x, hy < 0 ? bottom : area.h - b.y];
  let [w, h] = [b.w, b.h];
  if (hx && hy && !free) {
    const least = Math.max(min / b.w, min / b.h);
    const k = clamp(Math.max((b.w + hx * dx) / b.w, (b.h + hy * dy) / b.h), least, Math.min(mostW / b.w, mostH / b.h));
    [w, h] = [b.w * k, b.h * k];
  } else {
    w += hx * dx;
    h += hy * dy;
  }
  if (hx) w = clamp(hx < 0 ? right - snap(right - w) : snap(b.x + w) - b.x, min, mostW);
  if (hy) h = clamp(hy < 0 ? bottom - snap(bottom - h) : snap(b.y + h) - b.y, min, mostH);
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
