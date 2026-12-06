// Photo images, made on the server so a full photo never reaches a player who hasn't earned it.
// - Fake placeholder photos (safe party snapshots built from the game's own art) stand in for the host's set while we test.
// - Teasers behind locked doors are blurred here, so the browser only ever gets the blur.
// - Every copy a player sees has their name burned into the pixels, and pieces they haven't found are fogged out.
import sharp from 'sharp';
type Layer = NonNullable<Parameters<ReturnType<typeof sharp>['composite']>[0]>[number];
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ART = fileURLToPath(new URL('../client/public/art/', import.meta.url));
export const W = 1200;
export const H = 900;

/** Where a photo's pixels come from. Today only fakes; host uploads would add { kind: 'file', path }. */
export type PhotoSource = { kind: 'fake'; tier: number; variant: number };

const BGS = ['bg_livingroom', 'bg_gallery', 'bg_house'];
const CHARS = ['fox', 'cat', 'witch', 'traveller', 'bear', 'ghost', 'moss', 'owl', 'frog', 'raccoon', 'bunny', 'punk', 'sloth', 'tux', 'dragon', 'mushroom', 'beanie', 'sheep'];
const SCENES = ['Party snapshot', 'Caught on camera', 'Behind the curtain', 'After midnight', 'Say cheese', 'The last dance'];
// a warmer, deeper tint the higher the tier goes
const TINTS = ['#3b6fd6', '#2fa38a', '#d69a2f', '#d6602f', '#c2306b', '#7a2fd6'];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cache = new Map<string, Promise<Buffer>>();
function remember(key: string, make: () => Promise<Buffer>, max = 300) {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit); // keep recently used ones
    return hit;
  }
  const p = make().catch((e) => {
    cache.delete(key);
    throw e;
  });
  cache.set(key, p);
  if (cache.size > max) cache.delete(cache.keys().next().value!);
  return p;
}

/** A safe placeholder photo: a room of the house with 1 to 6 of the game's characters, one more for each tier. */
async function fakeBase(src: PhotoSource): Promise<Buffer> {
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

export function baseImage(src: PhotoSource) {
  return remember(`base|${src.tier}|${src.variant}`, () => fakeBase(src), 400);
}

/** Text tiled across the picture, burned into the pixels. */
function watermarkSvg(text: string, w: number, h: number) {
  const t = esc(text.slice(0, 40));
  const rows: string[] = [];
  for (let y = -h; y < h * 2; y += 150) for (let x = -w; x < w * 2; x += 420) rows.push(`<text x="${x}" y="${y}">${t}</text>`);
  return Buffer.from(
    `<svg width="${w}" height="${h}"><g transform="rotate(-24 ${w / 2} ${h / 2})" font-family="sans-serif" font-size="34" font-weight="bold" fill="#fff" stroke="#000" stroke-width="1" opacity="0.22">${rows.join('')}</g></svg>`,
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
export function viewImage(src: PhotoSource, opts: { pieces?: { of: number; shown: number[] }; watermark: string | null }) {
  const key = `view|${src.tier}|${src.variant}|${opts.pieces ? `${opts.pieces.of}:${[...opts.pieces.shown].sort().join('')}` : 'all'}|${opts.watermark ?? ''}`;
  return remember(key, async () => {
    const layers: Layer[] = [];
    if (opts.pieces && opts.pieces.shown.length < opts.pieces.of) layers.push({ input: fogSvg(opts.pieces.of, opts.pieces.shown) });
    if (opts.watermark) layers.push({ input: watermarkSvg(opts.watermark, W, H) });
    const base = await baseImage(src);
    return layers.length ? sharp(base).composite(layers).webp({ quality: 82 }).toBuffer() : base;
  });
}

/** Teaser sizes are all the same square, whatever the door holds, so the picture gives nothing away but colour. */
const TEASE = 420;
/**
 * A heavy blur of one region of a photo. Every locked door gets one: a piece shows its own slice, a whole photo a slice of
 * itself, and an empty door a slice of a decoy photo from the same tier. It clears a little as keyholes turn.
 */
export function teaserImage(src: PhotoSource, centerX: number, level: number) {
  const key = `tease|${src.tier}|${src.variant}|${Math.round(centerX * 100)}|${level}`;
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
