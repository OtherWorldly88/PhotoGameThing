// The picture under the board. Covered tiles are painted out here, on the server, so an attacker's browser never receives them.
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';
import { baseImage, hasMotion, motionImage, watermarkSvg, type PhotoSource } from '../photos.ts';
import { around, drawnSize, wholeSize, type Look, type Piece } from '../../shared/strat/layout.ts';

const ART = fileURLToPath(new URL('../../client/public/art/', import.meta.url));
const BUILT_IN = ['bg_house', 'bg_livingroom', 'bg_gallery'];
const SIDE = 1000;
const BLUR = 22;
export const COVER = '#4d5b34';

/** One photo as it looks in its frame of `w` by `h` pixels. */
export async function framed(photo: Buffer, w: number, h: number, look: Look): Promise<Buffer> {
  let src = photo;
  const { crop } = look;
  if (crop.w < 1 || crop.h < 1) {
    const { width: iw, height: ih } = await sharp(photo).metadata();
    const [cw, ch] = [Math.max(1, Math.round(iw * crop.w)), Math.max(1, Math.round(ih * crop.h))];
    src = await sharp(photo).extract({ left: Math.min(iw - cw, Math.round(iw * crop.x)), top: Math.min(ih - ch, Math.round(ih * crop.y)), width: cw, height: ch }).webp({ quality: 95 }).toBuffer();
  }
  if (look.flip) src = await sharp(src).flop().webp({ quality: 95 }).toBuffer();
  const { width: iw, height: ih } = await sharp(src).metadata();
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  if (look.fit === 'whole') {
    const back = await sharp(await filled(src, iw, ih, w, h, { ...look, zoom: 1, cx: 0.5, cy: 0.5 })).blur(30).modulate({ brightness: 0.6 }).png({ compressionLevel: 0 }).toBuffer();
    const size = wholeSize(iw / ih, { w, h }, look.turn);
    const flat = await sharp(src).resize(Math.max(1, Math.floor(size.w)), Math.max(1, Math.floor(size.h)), { fit: 'fill' }).png({ compressionLevel: 0 }).toBuffer();
    // rounding can leave the turned photo a pixel too big for its frame
    const front = look.turn ? await sharp(await sharp(flat).rotate(look.turn, { background: clear }).png({ compressionLevel: 0 }).toBuffer()).resize(w, h, { fit: 'inside', withoutEnlargement: true }).toBuffer() : flat;
    return sharp(back).composite([{ input: front }]).webp({ quality: 90 }).toBuffer();
  }
  return filled(src, iw, ih, w, h, look);
}
/** A photo that fills its frame. At an angle, it fills the larger box around the frame, is turned, and has the frame cut from its middle. */
async function filled(src: Buffer, iw: number, ih: number, w: number, h: number, look: Look): Promise<Buffer> {
  const box = around({ w, h }, look.turn);
  const straight = look.turn % 90 === 0;
  const [bw, bh] = [Math.round(box.w) + (straight ? 0 : 4), Math.round(box.h) + (straight ? 0 : 4)];
  // the part of the photo that shows, cut out before it is resized so a big zoom takes no more memory
  const drawn = drawnSize(iw / ih, { w: bw, h: bh }, look.zoom);
  const [cw, ch] = [Math.max(1, Math.min(iw, Math.round(iw / drawn.w))), Math.max(1, Math.min(ih, Math.round(ih / drawn.h)))];
  const flat = sharp(src).extract({ left: Math.round((iw - cw) * look.cx), top: Math.round((ih - ch) * look.cy), width: cw, height: ch }).resize(bw, bh, { fit: 'fill' });
  if (!look.turn) return flat.webp({ quality: 90 }).toBuffer();
  const { data, info } = await sharp(await flat.png({ compressionLevel: 0 }).toBuffer()).rotate(look.turn).png({ compressionLevel: 0 }).toBuffer({ resolveWithObject: true });
  return sharp(data).extract({ left: Math.max(0, Math.round((info.width - w) / 2)), top: Math.max(0, Math.round((info.height - h) / 2)), width: Math.min(w, info.width), height: Math.min(h, info.height) }).resize(w, h, { fit: 'fill' }).webp({ quality: 90 }).toBuffer();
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
  if (hasMotion(src)) return motionImage(src, watermark);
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

/** The whole picture for the attackers who won it, too blurred to make anything out until they open a photo. */
export const blurredPicture = (square: Buffer): Promise<Buffer> => sharp(square).blur(BLUR).webp({ quality: 70 }).toBuffer();

/** One photo by itself, small enough to sit beside a comment, so another photo laid over it never shows instead.
 * Blurred, it gives away no more than the blurred board of `size` tiles does. */
export async function miniPhoto(p: Piece & { src: PhotoSource }, size: number, watermark: string | null, blurred: boolean): Promise<Buffer> {
  const long = 144;
  const { w, h } = frameSize(p, long);
  const small = sharp(await framed(await baseImage(p.src), w, h, p));
  if (blurred) return small.blur((BLUR * long) / ((SIDE / size) * Math.max(p.w, p.h))).webp({ quality: 70 }).toBuffer();
  return small.composite(watermark ? [{ input: watermarkSvg(watermark, w, h, 0.5) }] : []).webp({ quality: 80 }).toBuffer();
}

/** The pixels of a photo's frame when it is opened by itself. */
export function frameSize(p: Piece, longest: number) {
  const k = longest / Math.max(p.w, p.h);
  return { w: Math.max(1, Math.round(p.w * k)), h: Math.max(1, Math.round(p.h * k)) };
}
/** One photo as it lay in its frame, cropped and turned as the defender left it, with the viewer's name across it. */
export async function prizePhoto(p: Piece & { src: PhotoSource }, watermark: string): Promise<Buffer> {
  const { w, h } = frameSize(p, 1100);
  return sharp(await framed(await baseImage(p.src), w, h, p))
    .composite([{ input: watermarkSvg(watermark, w, h, 0.8) }])
    .webp({ quality: 84 })
    .toBuffer();
}
