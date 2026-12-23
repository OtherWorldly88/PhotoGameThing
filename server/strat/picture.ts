// The picture under the board. Covered tiles are painted out here, on the server, so an attacker's browser never receives them.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';
import { baseImage, watermarkSvg, type PhotoSource } from '../photos.ts';
import type { Fit, Piece } from '../../shared/strat/layout.ts';

const ART = fileURLToPath(new URL('../../client/public/art/', import.meta.url));
const BUILT_IN = ['bg_house', 'bg_livingroom', 'bg_gallery'];
const SIDE = 1000;
const COVER = '#4d5b34';

/** One photo cut to a rectangle of pixels. */
async function cut(src: Buffer, w: number, h: number, fit: Fit): Promise<Buffer> {
  if (fit === 'fill') return sharp(src).resize(w, h, { fit: 'cover' }).webp({ quality: 90 }).toBuffer();
  const back = await sharp(src).resize(w, h, { fit: 'cover' }).blur(30).modulate({ brightness: 0.6 }).png({ compressionLevel: 0 }).toBuffer();
  const front = await sharp(src).resize(w, h, { fit: 'inside' }).toBuffer();
  return sharp(back).composite([{ input: front }]).webp({ quality: 90 }).toBuffer();
}

/** The whole picture as a square of whole-pixel tiles, so every photo lines up exactly with the tiles it was laid on. */
export async function squarePicture(under: number, pieces: (Piece & { src: PhotoSource })[], size: number): Promise<Buffer> {
  const tile = Math.floor(SIDE / size);
  const px = tile * size;
  const src = join(ART, `${BUILT_IN[under] ?? BUILT_IN[0]}.webp`);
  const layers: { input: Buffer; left: number; top: number }[] = [];
  // one after another: the free host has little memory
  for (const p of pieces) layers.push({ input: await cut(await baseImage(p.src), p.w * tile, p.h * tile, p.fit), left: p.x * tile, top: p.y * tile });
  return sharp(src).resize(px, px, { fit: 'cover' }).composite(layers).webp({ quality: 88 }).toBuffer();
}
/** A small copy of one photo, for arranging it. A teammate's copy has their name across it. */
export async function photoThumb(src: PhotoSource, watermark: string | null): Promise<Buffer> {
  const { data, info } = await sharp(await baseImage(src)).resize(480, 480, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
  return sharp(data).composite(watermark ? [{ input: watermarkSvg(watermark, info.width, info.height, 0.5) }] : []).webp({ quality: 78 }).toBuffer();
}

/** The picture with every tile not in `shown` painted over, and the viewer's name across what is left. */
export async function coveredPicture(square: Buffer, size: number, shown: boolean[], watermark: string): Promise<Buffer> {
  const px = Math.floor(SIDE / size) * size;
  const tile = px / size;
  const covers = shown.map((open, at) => (open ? '' : `<rect x="${(at % size) * tile}" y="${Math.floor(at / size) * tile}" width="${tile}" height="${tile}"/>`)).join('');
  const svg = Buffer.from(`<svg width="${px}" height="${px}" shape-rendering="crispEdges" fill="${COVER}">${covers}</svg>`);
  return sharp(square)
    .composite([{ input: watermarkSvg(watermark, px, px, 0.8) }, { input: svg }])
    .webp({ quality: 82 })
    .toBuffer();
}
