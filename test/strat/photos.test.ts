// Photos in their frames: the sums behind sizing them, and what the server paints.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { boxFits, cleanLook, PLAIN, pulled, shapedTo, type Look } from '../../shared/strat/layout.ts';
import { squarePicture } from '../../server/strat/picture.ts';
import { acceptUpload } from '../../server/photos.ts';

describe('sizing a frame', () => {
  const box = { x: 2, y: 4, w: 4, h: 2 };
  it('by a corner keeps its shape and leaves the opposite corner alone', () => {
    assert.deepEqual(pulled(box, 1, 1, 2, 0, { w: 12, h: 12 }, 1), { x: 2, y: 4, w: 6, h: 3 });
    assert.deepEqual(pulled(box, -1, -1, -2, 0, { w: 12, h: 12 }, 1), { x: 0, y: 3, w: 6, h: 3 });
  });
  it('by an edge changes that side only', () => {
    assert.deepEqual(pulled(box, 1, 0, 3, 5, { w: 12, h: 12 }, 1), { x: 2, y: 4, w: 7, h: 2 });
    assert.deepEqual(pulled(box, 0, -1, 9, -1.3, { w: 12, h: 12 }, 0.25), { x: 2, y: 2.75, w: 4, h: 3.25 });
  });
  it('always ends in a frame the server accepts', () => {
    for (let i = 0; i < 3000; i++) {
      const r = (n: number) => Math.floor(Math.random() * n);
      const w = 1 + r(45) / 4;
      const h = 1 + r(45) / 4;
      const b = { x: r((12 - w) * 4 + 1) / 4, y: r((12 - h) * 4 + 1) / 4, w, h };
      const got = pulled(b, r(3) - 1, r(3) - 1 || 1, Math.random() * 30 - 15, Math.random() * 30 - 15, { w: 12, h: 12 }, i % 2 ? 1 : 0.25);
      assert.ok(boxFits(got, 12), JSON.stringify([b, got]));
      assert.ok(boxFits(shapedTo(0.2 + Math.random() * 4, b, 12), 12));
    }
  });
  it('ignores a look that makes no sense', () => {
    assert.deepEqual(cleanLook({ turn: NaN, crop: { x: 0.9, y: -4, w: 0.5, h: 7 }, zoom: NaN, cx: 9, flip: 'yes', fit: 'odd' } as unknown as Look, PLAIN), { ...PLAIN, crop: { x: 0.5, y: 0, w: 0.5, h: 1 }, cx: 1 });
  });
});

describe('painting a photo', () => {
  /** A photo in four colours: red, green over blue, yellow. */
  const quarters = async () => {
    const [w, h] = [400, 400];
    const block = (background: string, left: number, top: number) => ({ input: { create: { width: 200, height: 200, channels: 3 as const, background } }, left, top });
    return sharp({ create: { width: w, height: h, channels: 3, background: '#000' } }).composite([block('#f00', 0, 0), block('#0f0', 200, 0), block('#00f', 0, 200), block('#ff0', 200, 200)]).png().toBuffer();
  };
  const paint = async (look: Partial<Look>) => {
    await acceptUpload('u1', await quarters(), { plain: true });
    const pic = await squarePicture(0, [{ id: 'p', x: 0, y: 0, w: 10, h: 10, ...PLAIN, ...look, src: { kind: 'upload', id: 'u1' } }], 10);
    const { data, info } = await sharp(pic).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => {
      const [r, g, b] = data.subarray((y * info.width + x) * 3);
      return r > 128 ? (g > 128 ? 'yellow' : 'red') : g > 128 ? 'green' : b > 128 ? 'blue' : 'dark';
    };
    return [at(250, 250), at(750, 250), at(250, 750), at(750, 750)].join(' ');
  };
  it('plain, turned, mirrored, and mirrored before it is turned', async () => {
    assert.equal(await paint({}), 'red green blue yellow');
    assert.equal(await paint({ turn: 90 }), 'blue red yellow green');
    assert.equal(await paint({ flip: true }), 'green red yellow blue');
    assert.equal(await paint({ flip: true, turn: 90 }), 'yellow green blue red');
  });
  it('cropped, before anything else happens to it', async () => {
    assert.equal(await paint({ crop: { x: 0.5, y: 0, w: 0.5, h: 0.5 } }), 'green green green green');
    assert.equal(await paint({ crop: { x: 0, y: 0, w: 0.5, h: 1 }, fit: 'fill' }), 'red red blue blue');
    assert.equal(await paint({ crop: { x: 0, y: 0, w: 1, h: 0.5 }, flip: true, turn: 90 }), 'green green red red');
  });
  it('at any angle, with no empty corners', async () => {
    assert.equal(await paint({ turn: 20 }), 'red green blue yellow');
    assert.equal(await paint({ turn: 100 }), 'blue red yellow green');
    for (const fit of ['fill', 'whole'] as const)
      for (const turn of [1, 33, 45, 91, 200, 359]) {
        await acceptUpload('u2', await sharp({ create: { width: 300, height: 170, channels: 3, background: '#fff' } }).png().toBuffer(), { plain: true });
        const pic = await squarePicture(0, [{ id: 'p', x: 1.25, y: 2, w: 6.5, h: 3, ...PLAIN, fit, turn, src: { kind: 'upload', id: 'u2' } }], 10);
        const { data, info } = await sharp(pic).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        for (const [x, y] of [[130, 205], [770, 205], [130, 495], [770, 495], [450, 350]]) assert.ok(data[(y * info.width + x) * 3] > 120, `${fit} ${turn} at ${x},${y}`);
      }
  });
  it('enlarged, showing the part that was chosen', async () => {
    assert.equal(await paint({ zoom: 2, cx: 0, cy: 0 }), 'red red red red');
    assert.equal(await paint({ zoom: 2, cx: 1, cy: 0 }), 'green green green green');
  });
});
