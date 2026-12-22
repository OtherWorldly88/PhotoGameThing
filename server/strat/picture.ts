// The picture under the board. Covered tiles are painted out here, on the server, so an attacker's browser never receives them.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';
import { baseImage, watermarkSvg, type PhotoSource } from '../photos.ts';
import type { Fit } from '../../shared/strat/room.ts';

const ART = fileURLToPath(new URL('../../client/public/art/', import.meta.url));
const BUILT_IN = ['bg_house', 'bg_livingroom', 'bg_gallery'];
const SIDE = 1000;
const COVER = '#4d5b34';

/** The whole picture as a square of whole-pixel tiles, so every piece lines up exactly with its tile. */
export async function squarePicture(from: PhotoSource | number, fit: Fit, size: number): Promise<Buffer> {
  const px = Math.floor(SIDE / size) * size;
  const src = typeof from !== 'number' ? await baseImage(from) : BUILT_IN[from] ? join(ART, `${BUILT_IN[from]}.webp`) : await baseImage({ kind: 'fake', tier: 5, variant: 2 });
  if (fit === 'fill') return sharp(src).resize(px, px, { fit: 'cover' }).webp({ quality: 88 }).toBuffer();
  const back = await sharp(src).resize(px, px, { fit: 'cover' }).blur(30).modulate({ brightness: 0.6 }).png({ compressionLevel: 0 }).toBuffer();
  const front = await sharp(src).resize(px, px, { fit: 'inside' }).toBuffer();
  return sharp(back).composite([{ input: front }]).webp({ quality: 88 }).toBuffer();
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
