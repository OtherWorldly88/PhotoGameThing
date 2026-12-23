// The picture under the board. Covered tiles are painted out here, on the server, so an attacker's browser never receives them.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';
import { baseImage, watermarkSvg, type PhotoSource } from '../photos.ts';
import { drawnSize, type Look, type Piece } from '../../shared/strat/layout.ts';

const ART = fileURLToPath(new URL('../../client/public/art/', import.meta.url));
const BUILT_IN = ['bg_house', 'bg_livingroom', 'bg_gallery'];
const SIDE = 1000;
const COVER = '#4d5b34';

/** One photo as it looks in its frame of `w` by `h` pixels. */
async function framed(photo: Buffer, w: number, h: number, look: Look): Promise<Buffer> {
  const src = look.turn || look.flip ? await sharp(await sharp(photo).flop(look.flip).toBuffer()).rotate(look.turn).toBuffer() : photo;
  if (look.fit === 'whole') {
    const back = await sharp(src).resize(w, h, { fit: 'cover' }).blur(30).modulate({ brightness: 0.6 }).png({ compressionLevel: 0 }).toBuffer();
    const front = await sharp(src).resize(w, h, { fit: 'inside' }).toBuffer();
    return sharp(back).composite([{ input: front }]).webp({ quality: 90 }).toBuffer();
  }
  // the part of the photo that shows, cut out before it is resized so a big zoom takes no more memory
  const { width: iw, height: ih } = await sharp(src).metadata();
  const drawn = drawnSize(iw / ih, { w, h }, look.zoom);
  const [cw, ch] = [Math.max(1, Math.min(iw, Math.round(iw / drawn.w))), Math.max(1, Math.min(ih, Math.round(ih / drawn.h)))];
  return sharp(src).extract({ left: Math.round((iw - cw) * look.cx), top: Math.round((ih - ch) * look.cy), width: cw, height: ch }).resize(w, h, { fit: 'fill' }).webp({ quality: 90 }).toBuffer();
}

/** The whole picture as a square of whole-pixel tiles, so every photo lines up exactly with the tiles it was laid on. */
export async function squarePicture(under: number, pieces: (Piece & { src: PhotoSource })[], size: number): Promise<Buffer> {
  const tile = Math.floor(SIDE / size);
  const px = tile * size;
  const src = join(ART, `${BUILT_IN[under] ?? BUILT_IN[0]}.webp`);
  const layers: { input: Buffer; left: number; top: number }[] = [];
  // one after another: the free host has little memory
  for (const p of pieces) {
    const [left, top] = [Math.round(p.x * tile), Math.round(p.y * tile)];
    layers.push({ input: await framed(await baseImage(p.src), Math.round((p.x + p.w) * tile) - left, Math.round((p.y + p.h) * tile) - top, p), left, top });
  }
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
