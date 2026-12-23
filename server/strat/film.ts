// Moving photos on the board. An animated photo is played by the tiles it lies under: each row of the board is one strip of
// frames, one under the other, that the browser steps through. Every row a player gets has the tiles they may not see painted
// over in every frame, and their name across the rest.
import sharp from 'sharp';
import type { Piece } from '../../shared/strat/layout.ts';
import { baseImage, hasMotion, MOTION_QUALITY, motionImage, watermarkSvg, type PhotoSource } from '../photos.ts';
import { COVER, framed, frameSize, squarePicture } from './picture.ts';

/** How wide the moving board is at most, and how many frames it has: together they decide the memory this takes. */
const FILM_SIDE = 500;
const FILM_FRAMES = 40;
/** With several animations, the shared loop is no longer than this. */
const LONGEST_MS = 10_000;

export interface Film {
  size: number;
  /** pixels along the side of one tile */
  tile: number;
  frames: number;
  /** how long each frame shows */
  ms: number;
  /** the tiles that something moving lies under */
  moving: boolean[];
  /** by row of the board, without anyone's name: null where nothing moves */
  rows: (Buffer | null)[];
  /** the whole board as one animation, without anyone's name */
  whole: Buffer;
}
type Laid = Piece & { src: PhotoSource };

/** One at a time over the whole server: each holds all its frames in memory while it works. */
let line: Promise<unknown> = Promise.resolve();
export function queued<T>(job: () => Promise<T>): Promise<T> {
  const p = line.then(job);
  line = p.catch(() => null);
  return p;
}

export function touched(pieces: Piece[], size: number): boolean[] {
  return Array.from({ length: size * size }, (_, at) => {
    const [x, y] = [at % size, Math.floor(at / size)];
    return pieces.some((p) => p.x < x + 1 && p.x + p.w > x && p.y < y + 1 && p.y + p.h > y);
  });
}

interface Timing {
  /** when each frame of the animation ends */
  ends: number[];
  long: number;
}
async function timing(src: PhotoSource): Promise<Timing> {
  const { delay = [], pages = 1 } = await sharp(await motionImage(src)).metadata();
  const ends: number[] = [];
  let long = 0;
  // browsers play a frame with next to no time of its own at a tenth of a second
  for (let i = 0; i < pages; i++) ends.push((long += (delay[i] ?? 100) > 10 ? (delay[i] ?? 100) : 100));
  return { ends, long };
}
/** An animated photo in its frame of `w` by `h` pixels, at each of `frames` even moments, played through `times` times. Null if no longer wanted. */
async function framesOf(p: Laid, w: number, h: number, time: Timing, frames: number, times: number, wanted: () => boolean): Promise<Buffer[] | null> {
  const { data, info } = await sharp(await motionImage(p.src), { animated: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const tall = info.pageHeight ?? info.height;
  const bytes = info.width * tall * info.channels;
  const made = new Map<number, Buffer>();
  const used: Buffer[] = [];
  for (let f = 0; f < frames; f++) {
    if (!wanted()) return null;
    const now = ((f * times) / frames) % 1;
    const i = Math.max(0, time.ends.findIndex((end) => end > now * time.long));
    if (!made.has(i)) {
      const one = await sharp(data.subarray(i * bytes, (i + 1) * bytes), { raw: { width: info.width, height: tall, channels: info.channels } }).png({ compressionLevel: 0 }).toBuffer();
      made.set(i, await framed(one, w, h, p));
    }
    used.push(made.get(i)!);
  }
  return used;
}

/** Makes the moving board, or null if nothing on it moves or `wanted` turns false on the way. */
export function makeFilm(under: number, pieces: Laid[], size: number, wanted: () => boolean): Promise<Film | null> {
  return queued(async () => {
    const live = pieces.filter((p) => hasMotion(p.src));
    if (!live.length || !wanted()) return null;
    const timings = new Map<Laid, Timing>();
    for (const p of live) timings.set(p, await timing(p.src));
    const longest = Math.max(...[...timings.values()].map((t) => t.long));
    const total = live.length > 1 ? Math.min(longest, LONGEST_MS) : longest;
    const quickest = Math.min(...[...timings.values()].map((t) => t.long / t.ends.length));
    const frames = Math.max(2, Math.min(FILM_FRAMES, Math.round(total / quickest)));
    const ms = Math.max(20, Math.round(total / frames));

    const tile = Math.floor(FILM_SIDE / size);
    const px = tile * size;
    const box = (p: Piece) => {
      const [left, top] = [Math.round(p.x * tile), Math.round(p.y * tile)];
      return { left, top, w: Math.round((p.x + p.w) * tile) - left, h: Math.round((p.y + p.h) * tile) - top };
    };
    // every photo as it lies in its frame: once for a still one, and once for each frame that is used of a moving one
    const looks = new Map<Laid, Buffer[]>();
    for (const p of pieces) {
      const { w, h } = box(p);
      const time = timings.get(p);
      if (!time) {
        looks.set(p, [await framed(await baseImage(p.src), w, h, p)]);
        continue;
      }
      // each plays a whole number of times in the shared loop, so nothing jumps when it starts over
      const used = await framesOf(p, w, h, time, frames, Math.max(1, Math.round(total / time.long)), wanted);
      if (!used) return null;
      looks.set(p, used);
    }

    const back = await sharp(await squarePicture(under, [], size)).resize(px, px).png({ compressionLevel: 0 }).toBuffer();
    const shot = px * px * 3;
    const all = Buffer.allocUnsafe(shot * frames);
    for (let f = 0; f < frames; f++) {
      if (!wanted()) return null;
      const layers = pieces.map((p) => ({ input: looks.get(p)![f % looks.get(p)!.length], left: box(p).left, top: box(p).top }));
      (await sharp(back).composite(layers).removeAlpha().raw().toBuffer()).copy(all, f * shot);
    }
    const moving = touched(live, size);
    const rows: (Buffer | null)[] = [];
    const strip = px * tile * 3;
    for (let y = 0; y < size; y++) {
      if (!moving.slice(y * size, (y + 1) * size).some(Boolean)) {
        rows.push(null);
        continue;
      }
      const cut = Buffer.concat(Array.from({ length: frames }, (_, f) => all.subarray(f * shot + y * strip, f * shot + (y + 1) * strip)));
      rows.push(await sharp(cut, { raw: { width: px, height: tile * frames, channels: 3 } }).webp({ quality: 86, effort: 2 }).toBuffer());
    }
    const whole = await sharp(all, { raw: { width: px, height: px * frames, channels: 3, pageHeight: px } })
      .webp({ quality: MOTION_QUALITY, effort: 2, loop: 0, delay: Array.from({ length: frames }, () => ms) })
      .toBuffer();
    return { size, tile, frames, ms, moving, rows, whole };
  });
}

/** One row of the moving board for one player. Tiles not in `shown` (one for each tile of the row) are painted over. */
export async function filmRow(film: Film, y: number, shown: boolean[], watermark: string | null): Promise<Buffer | null> {
  const row = film.rows[y];
  if (!row) return null;
  const px = film.tile * film.size;
  const covers = shown.map((open, x) => (open ? '' : `<rect x="${x * film.tile}" y="0" width="${film.tile}" height="${film.tile}"/>`)).join('');
  // each layer is as tall as one frame, and repeats down the strip
  const layers = [{ input: Buffer.from(`<svg width="${px}" height="${film.tile}" shape-rendering="crispEdges" fill="${COVER}">${covers}</svg>`), tile: true, left: 0, top: 0 }];
  if (watermark) {
    const name = await sharp(watermarkSvg(watermark, px, px, 0.5)).extract({ left: 0, top: y * film.tile, width: px, height: film.tile }).png().toBuffer();
    layers.unshift({ input: name, tile: true, left: 0, top: 0 });
  }
  return sharp(row).composite(layers).webp({ quality: 78, effort: 2 }).toBuffer();
}

/** An animation with a player's name put into every frame. */
export function nameClip(clip: Buffer, watermark: string): Promise<Buffer> {
  return queued(async () => {
    const { width = 1, pageHeight, height = 1, delay } = await sharp(clip, { animated: true }).metadata();
    return sharp(clip, { animated: true })
      .composite([{ input: watermarkSvg(watermark, width, pageHeight ?? height, 0.5), tile: true, left: 0, top: 0 }])
      .webp({ quality: MOTION_QUALITY, effort: 2, loop: 0, delay })
      .toBuffer();
  });
}
/** The whole moving board, with a player's name in every frame if there is one. */
export const filmWhole = (film: Film, watermark: string | null): Promise<Buffer> => (watermark ? nameClip(film.whole, watermark) : Promise.resolve(film.whole));

/** One animated photo by itself, as it lay in its frame, without anyone's name. Null if it is no longer wanted. */
export function filmPhoto(p: Laid, wanted: () => boolean): Promise<Buffer | null> {
  return queued(async () => {
    if (!wanted()) return null;
    const time = await timing(p.src);
    const frames = Math.min(FILM_FRAMES, time.ends.length);
    const { w, h } = frameSize(p, FILM_SIDE);
    const shots = await framesOf(p, w, h, time, frames, 1, wanted);
    if (!shots) return null;
    const all: Buffer[] = [];
    for (const shot of shots) all.push(await sharp(shot).removeAlpha().raw().toBuffer());
    const ms = Math.max(20, Math.round(time.long / frames));
    return sharp(Buffer.concat(all), { raw: { width: w, height: h * frames, channels: 3, pageHeight: h } })
      .webp({ quality: MOTION_QUALITY, effort: 2, loop: 0, delay: Array.from({ length: frames }, () => ms) })
      .toBuffer();
  });
}
