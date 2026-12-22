// Black and white silhouettes: of an uploaded photo, and of a Body code.
import sharp from 'sharp';
import { figure } from '../shared/figure.ts';

const SIDE = 420;
/** Size of the owner's plain copy, big enough to draw on. */
const SOURCE_SIDE = 640;

/** A small, upright, plain copy of an upload, kept to make silhouettes from. */
export const silhouetteSource = (bytes: Buffer) =>
  sharp(bytes, { limitInputPixels: 60_000_000 }).rotate().flatten({ background: '#fff' }).resize(SOURCE_SIDE, SOURCE_SIDE, { fit: 'inside' }).toColourspace('srgb').webp({ quality: 85 }).toBuffer();

/** A shape in black on white. */
export const shapeSilhouette = ({ data, w, h }: Shape) => framed(sharp(Buffer.from(data.map((v) => 255 - v)), { raw: { width: w, height: h, channels: 1 } }));
/** Every silhouette goes out in the same 4:3 white frame. */
const framed = (s: ReturnType<typeof sharp>) => s.resize(SIDE, (SIDE * 3) / 4, { fit: 'contain', background: '#fff' }).webp({ quality: 80 }).toBuffer();

/**
 * A silhouette the owner drew: anything they painted turns black, the rest white. Only the painted shape is read, so no
 * part of the photo can come through. Returns null if it isn't a picture or nothing is painted.
 */
export async function drawnSilhouette(bytes: Buffer): Promise<Buffer | null> {
  const shape = await readShape(bytes);
  return shape && shapeSilhouette(shape);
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
