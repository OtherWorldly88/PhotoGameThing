// Photo images, made on the server so a full photo never reaches a player who hasn't earned it.
// - Fake placeholder photos (safe party snapshots built from the game's own art) stand in for the host's set while we test.
// - Teasers behind locked doors are blurred here, so the browser only ever gets the blur.
// - Every copy a player sees has their name burned into the pixels, and pieces they haven't found are fogged out.
import sharp from 'sharp';
// The free host has 512 MB for everything. libvips keeps its own cache of decoded images and runs a thread per core;
// neither pays off here (we cache the finished pictures ourselves), and both let memory pile up between requests.
sharp.cache(false);
sharp.concurrency(1);
type Layer = NonNullable<Parameters<ReturnType<typeof sharp>['composite']>[0]>[number];
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ART = fileURLToPath(new URL('../client/public/art/', import.meta.url));
export const W = 1200;
export const H = 900;
/** Width of the small copies used for thumbnails on the board. */
export const THUMB_W = 420;

/** Where a photo's pixels come from: a placeholder, or a photo the host uploaded (kept in memory only, never on disk). */
export type PhotoSource = { kind: 'fake'; tier: number; variant: number } | { kind: 'upload'; id: string };

const uploads = new Map<string, Buffer>();
/** The moving version of an animated GIF or WebP upload, as a small animated WebP. Its still first frame is in `uploads`. */
const motions = new Map<string, Buffer>();
const MOTION_SIDE = 480;
const MOTION_FRAMES = 60;
/** An animation leaves alone whatever changes less than this allows, so a lower one leaves smears behind a slow fade. */
export const MOTION_QUALITY = 84;
const MOTION_PIXELS = 24_000_000;
export const hasMotion = (src: PhotoSource) => src.kind === 'upload' && motions.has(src.id);
/** Forget an uploaded photo (the host removed it, or the party is over). */
export function dropUpload(id: string) {
  uploads.delete(id);
  motions.delete(id);
  for (const k of [...cache.keys()]) if (k.includes(`|u:${id}|`)) forget(k);
}
/**
 * Take the host's upload and make it a 1200×900 picture: the whole photo, uncropped, over a blurred copy of itself.
 * With `plain` it keeps its own shape instead. Returns null if it isn't an image. EXIF (location, camera) is dropped.
 */
export function acceptUpload(id: string, bytes: Buffer, opts: { motion?: boolean; plain?: boolean } = {}): Promise<Buffer | null> {
  // one photo at a time: a phone photo decodes to ~100 MB, so several at once would run the server out of memory
  const job = uploadLine.then(async () => {
    const still = await makeUpload(id, bytes, opts.plain);
    if (still && opts.motion) await makeMotion(id, bytes);
    return still;
  });
  uploadLine = job.catch(() => null);
  return job;
}
let uploadLine: Promise<unknown> = Promise.resolve();
async function makeUpload(id: string, bytes: Buffer, plain = false): Promise<Buffer | null> {
  try {
    // shrink while decoding (JPEG and WebP decode straight at a smaller size), so the full-size photo is never held in memory
    const { data, info } = await sharp(bytes, { limitInputPixels: 60_000_000 })
      .rotate()
      .resize(W, H, { fit: 'inside' })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
    if (plain) {
      const out = await sharp(data, raw).webp({ quality: 86 }).toBuffer();
      uploads.set(id, out);
      return out;
    }
    const back = await sharp(data, raw).resize(W, H, { fit: 'cover' }).blur(30).modulate({ brightness: 0.6 }).png({ compressionLevel: 0 }).toBuffer();
    const out = await sharp(back)
      .composite([{ input: data, ...raw, left: Math.round((W - info.width) / 2), top: Math.round((H - info.height) / 2) }])
      .webp({ quality: 86 })
      .toBuffer();
    uploads.set(id, out);
    return out;
  } catch {
    return null;
  }
}
/**
 * Keeps an animated upload moving: up to 60 frames, shrunk to fit 480 pixels, so it stays small in memory. If it can't be
 * read as an animation the still picture is used on its own.
 */
async function makeMotion(id: string, bytes: Buffer) {
  try {
    const { pages = 1, width = 1, height = 1 } = await sharp(bytes).metadata();
    // a very large one keeps fewer frames, because all of them are in memory at once
    const keep = Math.min(pages, MOTION_FRAMES, Math.floor(MOTION_PIXELS / (width * height)));
    if (keep < 2) return;
    const out = await sharp(bytes, { animated: true, pages: keep, limitInputPixels: MOTION_PIXELS })
      .resize(MOTION_SIDE, MOTION_SIDE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: MOTION_QUALITY, effort: 2 })
      .toBuffer();
    if (uploads.has(id)) motions.set(id, out);
  } catch {
    /* too big or not a real animation: the still stands in */
  }
}
/**
 * An animated upload. The owner gets it as it is. A winner's copy has their name put into every frame, in the same place each
 * time so it sits still like one layer, because a name laid over it in the browser is not in the file they can save.
 */
export function motionImage(src: PhotoSource, watermark: string | null = null): Promise<Buffer> {
  const b = src.kind === 'upload' ? motions.get(src.id) : undefined;
  if (!b) return Promise.reject(new Error('no animation'));
  if (!watermark) return Promise.resolve(b);
  return remember(`motion|${srcKey(src)}|${watermark}`, async () => {
    const meta = await sharp(b, { animated: true }).metadata();
    const w = meta.width ?? MOTION_SIDE;
    const h = meta.pageHeight ?? meta.height ?? MOTION_SIDE;
    // a tiled layer as tall as one frame lands on every frame alike
    return sharp(b, { animated: true })
      .composite([{ input: watermarkSvg(watermark, w, h, 0.5), tile: true }])
      .webp({ quality: MOTION_QUALITY, effort: 2, loop: meta.loop ?? 0, delay: meta.delay })
      .toBuffer();
  }, 40);
}
/** A small preview of an upload for the host's lobby. */
export function uploadThumb(id: string) {
  const b = uploads.get(id);
  if (!b) return null;
  return remember(`thumb|u:${id}|`, () => sharp(b).resize(240, 180).webp({ quality: 70 }).toBuffer());
}
const srcKey = (src: PhotoSource) => (src.kind === 'upload' ? `u:${src.id}` : `${src.tier}|${src.variant}`);

const BGS = ['bg_livingroom', 'bg_gallery', 'bg_house'];
const CHARS = ['fox', 'cat', 'witch', 'traveller', 'bear', 'ghost', 'moss', 'owl', 'frog', 'raccoon', 'bunny', 'punk', 'sloth', 'tux', 'dragon', 'mushroom', 'beanie', 'sheep'];
const SCENES = ['Party snapshot', 'Caught on camera', 'Behind the curtain', 'After midnight', 'Say cheese', 'The last dance'];
// a warmer, deeper tint the higher the tier goes
const TINTS = ['#3b6fd6', '#2fa38a', '#d69a2f', '#d6602f', '#c2306b', '#7a2fd6'];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cache = new Map<string, Promise<Buffer>>();
const sizes = new Map<string, number>();
let cachedBytes = 0;
/** Finished pictures are kept up to this many bytes in all; the least recently used go first. */
const CACHE_BYTES = 48 * 1024 * 1024;
function forget(key: string) {
  cache.delete(key);
  cachedBytes -= sizes.get(key) ?? 0;
  sizes.delete(key);
}
function trim(max: number) {
  while (cache.size > 1 && (cache.size > max || cachedBytes > CACHE_BYTES)) forget(cache.keys().next().value!);
}
function remember(key: string, make: () => Promise<Buffer>, max = 300) {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit); // keep recently used ones
    return hit;
  }
  const p = make().then(
    (b) => {
      if (cache.get(key) === p) {
        sizes.set(key, b.length);
        cachedBytes += b.length;
        trim(max);
      }
      return b;
    },
    (e) => {
      if (cache.get(key) === p) forget(key);
      throw e;
    },
  );
  cache.set(key, p);
  trim(max);
  return p;
}

/** A safe placeholder photo: a room of the house with 1 to 6 of the game's characters, one more for each tier. */
async function fakeBase(src: Extract<PhotoSource, { kind: 'fake' }>): Promise<Buffer> {
  const { tier, variant } = src;
  const seed = tier * 7 + variant * 13;
  const bg = await sharp(join(ART, `${BGS[seed % BGS.length]}.webp`)).resize(W, H, { fit: 'cover' }).toBuffer();
  const n = Math.min(6, tier);
  const cw = Math.min(260, Math.floor((W - 120) / n));
  const layers: Layer[] = [
    { input: Buffer.from(`<svg width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${TINTS[tier - 1]}" opacity="0.35"/></svg>`), blend: 'over' },
  ];
  for (let i = 0; i < n; i++) {
    const c = CHARS[(seed + i * 5) % CHARS.length];
    const h = 330 + ((seed + i) % 3) * 40;
    const img = await sharp(join(ART, `char_${c}.webp`)).resize({ height: h, width: cw, fit: 'inside' }).toBuffer();
    const meta = await sharp(img).metadata();
    const x = Math.round(60 + i * cw + (cw - (meta.width ?? cw)) / 2);
    layers.push({ input: img, left: Math.max(0, x), top: H - 90 - (meta.height ?? h) });
  }
  const stars = '★'.repeat(tier);
  const title = SCENES[(variant + tier) % SCENES.length];
  layers.push({
    input: Buffer.from(
      `<svg width="${W}" height="${H}">
        <rect x="0" y="0" width="${W}" height="110" fill="#000" opacity="0.45"/>
        <text x="40" y="72" font-family="Georgia, serif" font-size="54" fill="#ffe7a8">${stars}</text>
        <text x="${W - 40}" y="70" text-anchor="end" font-family="Georgia, serif" font-size="40" fill="#fff">${esc(title)}</text>
        <rect x="0" y="${H - 70}" width="${W}" height="70" fill="#000" opacity="0.45"/>
        <text x="${W / 2}" y="${H - 25}" text-anchor="middle" font-family="sans-serif" font-size="28" fill="#fff" opacity="0.85">Placeholder photo · tier ${tier} · #${variant + 1}</text>
      </svg>`,
    ),
  });
  return sharp(bg).composite(layers).webp({ quality: 82 }).toBuffer();
}

export function baseImage(src: PhotoSource): Promise<Buffer> {
  if (src.kind === 'upload') {
    const b = uploads.get(src.id);
    return b ? Promise.resolve(b) : Promise.reject(new Error('upload gone'));
  }
  return remember(`base|${src.tier}|${src.variant}`, () => fakeBase(src), 400);
}

/** Text tiled across the picture, burned into the pixels. */
export function watermarkSvg(text: string, w: number, h: number, scale = 1) {
  const t = esc(text.slice(0, 40));
  const rows: string[] = [];
  for (let y = -h; y < h * 2; y += 150 * scale) for (let x = -w; x < w * 2; x += 420 * scale) rows.push(`<text x="${x}" y="${y}">${t}</text>`);
  return Buffer.from(
    `<svg width="${w}" height="${h}"><g transform="rotate(-24 ${w / 2} ${h / 2})" font-family="sans-serif" font-size="${34 * scale}" font-weight="bold" fill="#fff" stroke="#000" stroke-width="${scale}" opacity="0.22">${rows.join('')}</g></svg>`,
  );
}

/** Fog over the pieces of a cut photo this viewer hasn't found yet. */
function fogSvg(of: number, shown: number[]) {
  const parts: string[] = [];
  for (let i = 0; i < of; i++) {
    if (shown.includes(i)) continue;
    const x = Math.round((i * W) / of);
    const w = Math.round(W / of);
    parts.push(`<rect x="${x}" y="0" width="${w}" height="${H}" fill="#1d1a26"/><text x="${x + w / 2}" y="${H / 2 + 40}" text-anchor="middle" font-family="Georgia, serif" font-size="140" fill="#5b5470">?</text>`);
  }
  return Buffer.from(`<svg width="${W}" height="${H}">${parts.join('')}</svg>`);
}

/** The photo as one viewer may see it: missing pieces fogged, their name burned in (unless the host approved a clean copy). */
export function viewImage(src: PhotoSource, opts: { pieces?: { of: number; shown: number[] }; watermark: string | null; small?: boolean }): Promise<Buffer> {
  const key = `view|${srcKey(src)}|${opts.pieces ? `${opts.pieces.of}:${[...opts.pieces.shown].sort().join('')}` : 'all'}|${opts.watermark ?? ''}`;
  // thumbnails are a shrunken copy of the same watermarked picture, so the full-size photo only travels when someone opens it
  if (opts.small) return remember(`${key}|small`, async () => sharp(await viewImage(src, { ...opts, small: false })).resize(THUMB_W).webp({ quality: 72 }).toBuffer());
  return remember(key, async () => {
    const layers: Layer[] = [];
    if (opts.pieces && opts.pieces.shown.length < opts.pieces.of) layers.push({ input: fogSvg(opts.pieces.of, opts.pieces.shown) });
    if (opts.watermark) layers.push({ input: watermarkSvg(opts.watermark, W, H) });
    const base = await baseImage(src);
    return layers.length ? sharp(base).composite(layers).webp({ quality: 82 }).toBuffer() : base;
  });
}

/** The whole photo, blurred enough that it stays a tease. For prizes whose owner only gives a blurred version. */
export function blurredImage(src: PhotoSource, watermark: string | null) {
  return remember(`blurred|${srcKey(src)}|${watermark ?? ''}`, async () => {
    const base = sharp(await baseImage(src)).blur(16);
    return (watermark ? base.composite([{ input: watermarkSvg(watermark, W, H) }]) : base).webp({ quality: 70 }).toBuffer();
  });
}

/** Teaser sizes are all the same square, whatever the door holds, so the picture gives nothing away but colour. */
const TEASE = 420;
/**
 * A heavy blur of one region of a photo. Every locked door gets one: a piece shows its own slice, a whole photo a slice of
 * itself, and an empty door a slice of a decoy photo from the same tier. It clears a little as keyholes turn.
 */
export function teaserImage(src: PhotoSource, centerX: number, level: number) {
  const key = `tease|${srcKey(src)}|${Math.round(centerX * 100)}|${level}`;
  return remember(key, async () => {
    const side = H;
    const left = Math.max(0, Math.min(W - side, Math.round(centerX * W - side / 2)));
    const sigma = [48, 38, 28, 20][Math.max(0, Math.min(3, level))];
    const base = await baseImage(src);
    return sharp(base)
      .extract({ left, top: 0, width: side, height: side })
      .resize(TEASE, TEASE)
      .blur(sigma)
      .modulate({ saturation: 0.75 + level * 0.1 })
      .webp({ quality: 60 })
      .toBuffer();
  });
}

/** How far along a lock is, in four steps, so a teaser changes only now and then. */
export const teaserLevel = (done: number, total: number) => (total ? Math.min(3, Math.floor((done / total) * 4)) : 0);
