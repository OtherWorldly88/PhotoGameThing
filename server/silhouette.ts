// Black and white silhouettes: of an uploaded photo, and of a Body code.
import sharp from 'sharp';
import { figure } from '../shared/figure.ts';

const SIDE = 420;
/** Size of the owner's plain copy, big enough to draw on. */
const SOURCE_SIDE = 640;

/** A small, upright, plain copy of an upload, kept to make silhouettes from. */
export const silhouetteSource = (bytes: Buffer) =>
  sharp(bytes, { limitInputPixels: 60_000_000 }).rotate().flatten({ background: '#fff' }).resize(SOURCE_SIDE, SOURCE_SIDE, { fit: 'inside' }).toColourspace('srgb').webp({ quality: 85 }).toBuffer();

/** The value that best splits a 0–255 histogram in two (Otsu's method). */
function split(values: Uint8Array) {
  const hist = new Array<number>(256).fill(0);
  let total = 0;
  for (const v of values) {
    hist[v]++;
    total += v;
  }
  let below = 0;
  let sumBelow = 0;
  let best = -1;
  let at = 127;
  for (let t = 0; t < 255; t++) {
    below += hist[t];
    sumBelow += t * hist[t];
    const above = values.length - below;
    if (!below || !above) continue;
    const gap = sumBelow / below - (total - sumBelow) / above;
    const score = below * above * gap * gap;
    if (score > best) {
      best = score;
      at = t;
    }
  }
  return at;
}

/** Blacken every light patch that the outside background can't reach. */
function fillInside(value: Uint8Array, w: number, h: number, t: number) {
  const outside = new Uint8Array(w * h);
  const todo: number[] = [];
  const visit = (i: number) => {
    if (outside[i] || value[i] > t) return;
    outside[i] = 1;
    todo.push(i);
  };
  for (let x = 0; x < w; x++) (visit(x), visit((h - 1) * w + x));
  for (let y = 0; y < h; y++) (visit(y * w), visit(y * w + w - 1));
  while (todo.length) {
    const i = todo.pop()!;
    const x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }
  for (let i = 0; i < value.length; i++) if (!outside[i]) value[i] = 255;
}

/**
 * The photo in solid black and white. Against a plain background, whatever differs from the background turns black, a true
 * silhouette. Against a busy one it splits light from dark. `level` 0 to 3 lets in a little more of the outline.
 */
export async function photoSilhouette(source: Buffer, level: number): Promise<Buffer> {
  const sigma = [14, 10, 7, 5][Math.max(0, Math.min(3, level))];
  const { data, info } = await sharp(source).removeAlpha().resize(SIDE, SIDE, { fit: 'inside' }).blur(sigma).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: ch } = info;
  const rgb = (i: number) => (ch >= 3 ? [data[i * ch], data[i * ch + 1], data[i * ch + 2]] : [data[i * ch], data[i * ch], data[i * ch]]);
  // the background is judged from the top edge and the upper sides; people usually run off the bottom
  const edge: number[][] = [];
  for (let x = 0; x < w; x += 4) edge.push(rgb(x));
  for (let y = 0; y < h * 0.6; y += 4) edge.push(rgb(y * w), rgb(y * w + w - 1));
  const back = [0, 1, 2].map((c) => edge.map((p) => p[c]).sort((a, b) => a - b)[edge.length >> 1]);
  const away = (p: number[]) => Math.min(255, Math.hypot(p[0] - back[0], p[1] - back[1], p[2] - back[2]));
  const plain = edge.filter((p) => away(p) < 30).length > edge.length * 0.85;
  const value = new Uint8Array(w * h);
  for (let i = 0; i < value.length; i++) {
    const p = rgb(i);
    value[i] = plain ? away(p) : 255 - Math.round(p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11);
  }
  // on a plain background even faint differences belong to the subject, so split lower and fill any gaps inside it
  const t = plain ? Math.max(24, split(value) * 0.5) : split(value);
  if (plain) fillInside(value, w, h, t);
  // a short ramp around the split keeps the edges smooth
  const out = Buffer.alloc(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, 128 - (value[i] - t) * 24));
  return framed(sharp(out, { raw: { width: w, height: h, channels: 1 } }));
}
/** The cover made from a proper outline of the person: slightly rounded off at level 0, the real edge by level 3. */
export async function outlineSilhouette({ data, w, h }: Shape, level: number): Promise<Buffer> {
  const sigma = [5, 3, 1.5, 0.5][Math.max(0, Math.min(3, level))];
  const soft = await sharp(data, { raw: { width: w, height: h, channels: 1 } }).blur(sigma).toColourspace('b-w').raw().toBuffer();
  return framed(sharp(Buffer.from(soft.map((v) => Math.max(0, Math.min(255, 128 - (v - 110) * 12)))), { raw: { width: w, height: h, channels: 1 } }));
}
/** Every silhouette goes out in the same 4:3 white frame. */
const framed = (s: ReturnType<typeof sharp>) => s.resize(SIDE, (SIDE * 3) / 4, { fit: 'contain', background: '#fff' }).webp({ quality: 80 }).toBuffer();

/**
 * A silhouette the owner drew: anything they painted turns black, the rest white. Only the painted shape is read, so no
 * part of the photo can come through. Returns null if it isn't a picture or nothing is painted.
 */
export async function drawnSilhouette(bytes: Buffer): Promise<Buffer | null> {
  const shape = await readShape(bytes);
  if (!shape) return null;
  const { data, w, h } = shape;
  return framed(sharp(Buffer.from(data.map((v) => 255 - v)), { raw: { width: w, height: h, channels: 1 } }));
}
export interface Shape {
  data: Buffer;
  w: number;
  h: number;
}
/** The painted part of a picture, small. Null if it isn't a picture or nothing is painted. */
export async function readShape(bytes: Buffer): Promise<Shape | null> {
  try {
    const { data, info } = await sharp(bytes, { limitInputPixels: 4_000_000 })
      .ensureAlpha()
      .extractChannel('alpha')
      .resize(SIDE, SIDE, { fit: 'inside' })
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (!data.some((v) => v > 127)) return null;
    return { data, w: info.width, h: info.height };
  } catch {
    return null;
  }
}

/** A Body code as a standing figure. Drawn here, so a guesser's browser gets a picture and never the letters. */
export function codeSilhouette(letters: string): Promise<Buffer> {
  const { paths, box } = figure([...letters]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" width="${box[2] * 5}" height="${box[3] * 5}"><rect x="0" y="0" width="300" height="200" fill="#fff"/>${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 85 }).toBuffer();
}
