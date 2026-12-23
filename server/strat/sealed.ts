// Pictures sent ahead of time. A player's browser can fetch them in the background, but can't open them until the server hands over
// the key: for the board there is one key for each tile, and for a won photo one that comes when it is opened.
import { createCipheriv, createHmac, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { watermarkSvg } from '../photos.ts';

export const newSecret = () => randomBytes(32);
/** The key for one thing, worked out from a secret so none have to be kept. */
export const keyFor = (secret: Buffer, what: string | number) => createHmac('sha256', secret).update(String(what)).digest().subarray(0, 16);

/** AES-GCM, as browsers open it. Each key seals one thing of each `kind`, so the kind is all the nonce has to tell apart. */
export function seal(plain: Buffer, key: Buffer, kind = 0): Buffer {
  const nonce = Buffer.alloc(12);
  nonce[0] = kind;
  const c = createCipheriv('aes-128-gcm', key, nonce);
  return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
}

/**
 * A player's copy of the board with their name on it, cut into tiles that are each sealed with a key of their own. All are padded
 * to the same length, so not even their sizes tell what lies where. Null if it is no longer wanted.
 */
export async function sealedTiles(square: Buffer, size: number, watermark: string, secret: Buffer, wanted: () => boolean): Promise<Buffer | null> {
  const { width: px = 0 } = await sharp(square).metadata();
  const { data } = await sharp(square).composite([{ input: watermarkSvg(watermark, px, px, 0.8) }]).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const side = px / size;
  const tiles: Buffer[] = [];
  for (let at = 0; at < size * size; at++) {
    if (!wanted()) return null;
    const raw = Buffer.allocUnsafe(side * side * 3);
    for (let y = 0; y < side; y++) data.copy(raw, y * side * 3, ((Math.floor(at / size) * side + y) * px + (at % size) * side) * 3, ((Math.floor(at / size) * side + y) * px + ((at % size) + 1) * side) * 3);
    tiles.push(await sharp(raw, { raw: { width: side, height: side, channels: 3 } }).webp({ quality: 82, effort: 2 }).toBuffer());
  }
  const long = 4 + Math.max(...tiles.map((t) => t.length));
  return Buffer.concat(
    tiles.map((t, at) => {
      const plain = Buffer.alloc(long);
      plain.writeUInt32BE(t.length);
      t.copy(plain, 4);
      return seal(plain, keyFor(secret, at));
    }),
  );
}
