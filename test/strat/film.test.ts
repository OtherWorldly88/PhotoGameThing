// Moving photos: what each player is sent of an animation under the board.
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import sharp from 'sharp';
import { PLAIN } from '../../shared/strat/layout.ts';
import { filmRow, filmWhole, makeFilm, type Film } from '../../server/strat/film.ts';
import { StratRoom, type Member } from '../../server/strat/room.ts';
import { createDecipheriv } from 'node:crypto';
import { acceptUpload, hasMotion } from '../../server/photos.ts';

/** A GIF that is a different plain colour in each frame. */
export async function gif(colours: string[], delay: number, w = 120, h = 120) {
  const shots = await Promise.all(colours.map((background) => sharp({ create: { width: w, height: h, channels: 3, background } }).raw().toBuffer()));
  return sharp(Buffer.concat(shots), { raw: { width: w, height: h * colours.length, channels: 3, pageHeight: h } }).gif({ delay: colours.map(() => delay), loop: 0 }).toBuffer();
}
function unlock(sealed: Buffer, key: string, kind = 0) {
  const nonce = Buffer.alloc(12);
  nonce[0] = kind;
  const d = createDecipheriv('aes-128-gcm', Buffer.from(key, 'base64'), nonce);
  d.setAuthTag(sealed.subarray(-16));
  return Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]);
}
const near = (a: number[], b: number[], by = 40) => a.every((v, i) => Math.abs(v - b[i]) <= by);
const COVER = [77, 91, 52];
async function pixels(b: Buffer) {
  const { data, info } = await sharp(b, { animated: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { info, at: (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)] };
}

/** Newcomers watch first, so they ask to attack and the host says yes. */
function letIn(room: StratRoom, host: Member, ...them: Member[]) {
  for (const m of them) {
    assert.equal(room.do(m, { t: 'askJoin', side: 'attacker' }), null);
    assert.equal(room.do(host, { t: 'letIn', id: m.id, yes: true }), null);
  }
}

describe('a moving photo', () => {
  let film: Film;
  const src = { kind: 'upload', id: 'g1' } as const;
  before(async () => {
    await acceptUpload('g1', await gif(['#f00', '#0f0', '#00f'], 200), { plain: true, motion: true });
    // over tiles A3 to D6 of a board of 10
    film = (await makeFilm(0, [{ id: 'p', x: 0, y: 2, w: 4, h: 4, ...PLAIN, src }], 10, () => true))!;
  });
  it('plays in the tiles it lies under, and only there', () => {
    assert.equal(film.frames, 3);
    assert.equal(film.ms, 200);
    assert.deepEqual(film.rows.map(Boolean), [false, false, true, true, true, true, false, false, false, false]);
    assert.equal(film.moving.filter(Boolean).length, 16);
  });
  it('is painted over in every frame where a tile is covered', async () => {
    const t = film.tile;
    const open = Array.from({ length: 10 }, (_, x) => x === 1);
    const { info, at } = await pixels((await filmRow(film, 3, open, null))!);
    assert.deepEqual([info.width, info.height], [t * 10, t * 3]);
    const colours = [[255, 0, 0], [0, 255, 0], [0, 0, 255]];
    for (let f = 0; f < 3; f++)
      for (let x = 0; x < 10; x++) {
        for (const [dx, dy] of [[t / 2, t / 2], [4, 4], [t - 5, t - 5]]) {
          const got = at(x * t + dx, f * t + dy);
          assert.ok(near(got, x === 1 ? colours[f] : COVER), `frame ${f}, tile ${x}: ${got}`);
        }
      }
  });
  it("has the player's name in every frame of the strip and of the whole image", async () => {
    const all = Array.from({ length: 10 }, () => true);
    const [plain, named] = [await pixels((await filmRow(film, 3, all, null))!), await pixels((await filmRow(film, 3, all, 'Ann Ann Ann · ABCD'))!)];
    const whole = await pixels(film.whole);
    const wholeNamed = await pixels(await filmWhole(film, 'Ann · ABCD'));
    assert.deepEqual([whole.info.pages, wholeNamed.info.pages], [3, 3]);
    const marked = (a: typeof plain, b: typeof plain, from: number, h: number, w: number) => {
      let n = 0;
      for (let y = from; y < from + h; y += 2) for (let x = 0; x < w; x += 2) if (!near(a.at(x, y), b.at(x, y), 25)) n++;
      return n;
    };
    const px = film.tile * 10;
    for (let f = 0; f < 3; f++) {
      assert.ok(marked(plain, named, f * film.tile, film.tile, film.tile * 4) > 20, `strip frame ${f}`);
      assert.ok(marked(whole, wholeNamed, f * px, px, px) > 200, `whole frame ${f}`);
    }
  });
  it('stops being made when it is no longer wanted, and a still photo never starts', async () => {
    assert.equal(await makeFilm(0, [{ id: 'p', x: 0, y: 0, w: 4, h: 4, ...PLAIN, src }], 10, () => false), null);
    await acceptUpload('s1', await sharp({ create: { width: 90, height: 90, channels: 3, background: '#123' } }).png().toBuffer(), { plain: true, motion: true });
    assert.equal(hasMotion({ kind: 'upload', id: 's1' }), false);
  });
  it('lets two of different lengths each play a whole number of times', async () => {
    await acceptUpload('g2', await gif(['#fff', '#000'], 100), { plain: true, motion: true });
    const both = (await makeFilm(0, [{ id: 'a', x: 0, y: 0, w: 5, h: 5, ...PLAIN, src }, { id: 'b', x: 5, y: 0, w: 5, h: 5, ...PLAIN, turn: 30, src: { kind: 'upload', id: 'g2' } }], 10, () => true))!;
    assert.equal(both.frames * both.ms, 600);
    const { at } = await pixels((await filmRow(both, 2, Array.from({ length: 10 }, () => true), null))!);
    const second = Array.from({ length: both.frames }, (_, f) => (at(both.tile * 7, f * both.tile + 9)[0] > 128 ? 'w' : 'b')).join('');
    assert.equal(second, 'wbwbwb');
  });
});

describe('a moving photo in a room', () => {
  it('gives attackers only the rows and tiles they hold, and the photo by itself once they have won and opened it', async () => {
    const room = new StratRoom('ABCD', null);
    const dee = room.add('Dee', null, 'd1');
    const ann = room.add('Ann', null, 'd2');
    assert.ok(typeof dee !== 'string' && typeof ann !== 'string');
    letIn(room, dee, ann);
    await acceptUpload('g3', await gif(['#f00', '#0f0'], 100), { plain: true, motion: true });
    room.addPhoto('g3', dee.id);
    assert.equal(room.do(dee, { t: 'start' }), null);
    assert.equal(room.view(dee).photos[0].moves, true);
    room.tick();
    assert.equal(room.view(dee).film, null, 'not before the battle: the photos can still be moved');
    const g = room.game!;
    g.phase = 'battle';
    for (const end = Date.now() + 20_000; !room.view(dee).film && Date.now() < end; await new Promise((r) => setTimeout(r, 30))) room.tick();
    const n = room.rules.board;
    assert.equal(room.view(dee).film!.tiles.length, n * n);
    assert.equal(room.pack(dee.imgKey), null, 'only for attackers');
    assert.deepEqual([room.view(ann).film, room.view(ann).movie], [null, null], 'nothing uncovered, so no word that anything moves');
    assert.equal(room.filmRow(ann.imgKey, 0), null);
    assert.equal(room.movie(ann.imgKey), null);
    assert.equal(room.filmRow('knobody', 0), null);

    g.board.tiles[n + 2].owner = 'attacker';
    const seen = room.view(ann).film!;
    assert.deepEqual([seen.tiles, Object.keys(seen.rows)], [[n + 2], ['1']]);
    assert.equal(room.filmRow(ann.imgKey, 0), null);
    const { info, at } = await pixels((await room.filmRow(ann.imgKey, 1))!);
    const t = info.width / n;
    for (let x = 0; x < n; x++) assert.equal(near(at(Math.floor((x + 0.5) * t), Math.floor(t / 2)), COVER), x !== 2, `tile ${x}`);

    g.phase = 'over';
    g.winner = 'attacker';
    // a watcher wins nothing: only what was uncovered, and none of the photos
    const zed = room.add('Zed', null, 'd3');
    assert.ok(typeof zed !== 'string');
    assert.deepEqual([room.view(zed).prize, room.view(zed).film!.tiles, room.view(zed).movie, room.movie(zed.imgKey)], [[], [n + 2], null, null]);
    const photo = room.view(dee).photos[0].id;
    room.do(zed, { t: 'viewing', id: photo });
    assert.deepEqual([room.opened(zed.imgKey, photo, false), room.sealed(zed.imgKey, photo, false), room.pack(zed.imgKey)], [null, null, null]);
    const covered = await pixels((await room.picture(zed.imgKey))!);
    assert.ok(near(covered.at(covered.info.width - 4, covered.info.height - 4), COVER), 'the rest stays covered');
    // blurred on the board, and moving once it is opened
    assert.deepEqual([room.view(ann).film, room.view(ann).movie, room.movie(ann.imgKey), room.filmRow(ann.imgKey, 1)], [null, null, null, null]);
    assert.equal((await sharp((await room.movie(dee.imgKey))!).metadata()).pages, 2);
    const { id, movie } = room.view(ann).prize[0];
    assert.match(movie!, /\/v[a-f0-9]+\.webp$/);
    assert.equal(room.opened(ann.imgKey, id, true), null, 'not open yet');
    assert.equal(room.view(ann).prize[0].key, null);
    assert.equal(room.sealed(dee.imgKey, id, false), null, 'only for winners');
    assert.equal(room.do(ann, { t: 'viewing', id }), null);
    // the copy fetched ahead of time opens with the key, which only comes with opening the photo
    const locked = (await room.sealed(ann.imgKey, id, true))!;
    assert.ok(unlock(locked, room.view(ann).prize[0].key!, 1).equals((await room.opened(ann.imgKey, id, true))!));
    const clip = await pixels((await room.opened(ann.imgKey, id, true))!);
    assert.equal(clip.info.pages, 2);
    const h = clip.info.pageHeight!;
    assert.ok(near(clip.at(9, 9), [255, 0, 0], 70) && near(clip.at(9, h + 9), [0, 255, 0], 70), 'each frame in turn');
    // taken back: the animation goes with the photo
    assert.equal(room.do(dee, { t: 'dropPhoto', id: room.view(dee).photos[0].id }), null);
    assert.deepEqual([ann.viewing, room.view(ann).prize, room.opened(ann.imgKey, id, true)], [null, [], null]);
  });
});

describe('the small copy of a photo beside comments', () => {
  it('shows that photo even where another lies on top: clear for defenders, blurred for winners, and nothing for anyone else', async () => {
    const room = new StratRoom('ABCD', null);
    const [dee, dot, ann, zed] = ['Dee', 'Dot', 'Ann', 'Zed'].map((name, i) => room.add(name, null, `d${i}`)) as Member[];
    letIn(room, dee, ann);
    room.do(dee, { t: 'setup', settings: { teams: true } });
    room.do(dot, { t: 'askJoin', side: 'defender' });
    room.do(dee, { t: 'letIn', id: dot.id, yes: true });
    // half red and half blue, so a blur shows, and plain green laid over all of it
    const halves = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#f00' } }).composite([{ input: { create: { width: 100, height: 200, channels: 3, background: '#00f' } }, left: 100, top: 0 }]).png().toBuffer();
    await acceptUpload('m1', halves, { plain: true });
    await acceptUpload('m2', await sharp({ create: { width: 200, height: 200, channels: 3, background: '#0f0' } }).png().toBuffer(), { plain: true });
    room.addPhoto('m1', dee.id);
    room.addPhoto('m2', dee.id);
    assert.equal(room.do(dee, { t: 'start' }), null);
    const [under, over] = room.view(dee).photos.map((p) => p.id);
    const box = { x: 2, y: 2, w: 4, h: 4 };
    for (const id of [under, over]) assert.equal(room.do(dee, { t: 'placePhoto', id, box }), null);
    assert.equal(room.do(dee, { t: 'stackPhoto', id: over, to: 'front' }), null);
    room.game!.phase = 'battle';
    assert.equal(room.mini(ann.imgKey, under), null, 'not before they have won');
    room.game!.phase = 'over';
    room.game!.winner = 'attacker';
    const board = await pixels((await room.picture(dee.imgKey))!);
    const tile = board.info.width / room.rules.board;
    assert.ok(near(board.at(Math.floor(tile * 3), Math.floor(tile * 4)), [0, 255, 0], 70), 'covered on the board');
    /** How long the red gives way to blue along the middle, or null if either is missing. */
    const change = async (m: Member) => {
      const { info, at } = await pixels((await room.mini(m.imgKey, under))!);
      const y = Math.floor(info.height / 2);
      if (!near(at(4, y), [255, 0, 0], 70) || !near(at(info.width - 5, y), [0, 0, 255], 70)) return null;
      return Array.from({ length: info.width }, (_, x) => at(x, y)).filter(([r]) => r > 40 && r < 215).length;
    };
    assert.ok((await change(dee))! <= 4, 'clear for its owner');
    assert.notEqual(await change(dot), null, 'and for a teammate');
    assert.ok((await change(ann))! > 12, 'blurred for a winner');
    assert.equal(room.mini(zed.imgKey, under), null, 'not for a watcher');
    assert.equal(room.mini('knobody', under), null);
    assert.match(room.view(ann).prize[0].mini, /\/b[a-f0-9]+x\d+\.webp$/);
  });
});

describe('a board sent ahead', () => {
  it('opens one tile at a time, with keys only for the tiles that player holds', async () => {
    const room = new StratRoom('ABCD', null);
    const [dee, ann, bob] = ['Dee', 'Ann', 'Bob'].map((n, i) => room.add(n, null, `d${i}`));
    assert.ok(typeof dee !== 'string' && typeof ann !== 'string' && typeof bob !== 'string');
    letIn(room, dee, ann, bob);
    await acceptUpload('s2', await sharp({ create: { width: 200, height: 200, channels: 3, background: '#e01010' } }).png().toBuffer(), { plain: true, motion: true });
    room.addPhoto('s2', dee.id);
    room.do(dee, { t: 'start' });
    room.tick();
    assert.equal(room.view(ann).pack, null, 'not while the photos can still be moved');
    const g = room.game!;
    g.phase = 'battle';
    for (const end = Date.now() + 20_000; !(room.view(ann).pack && room.view(bob).pack) && Date.now() < end; await new Promise((r) => setTimeout(r, 30))) room.tick();
    assert.deepEqual([room.view(ann).pack!.keys, room.view(dee).pack], [{}, null]);
    const n = room.rules.board;
    const bytes = (await room.pack(ann.imgKey))!;
    const long = bytes.length / (n * n);
    assert.ok(Number.isInteger(long), 'every tile is as long as the next');
    const tile = (at: number) => bytes.subarray(at * long, (at + 1) * long);

    g.board.tiles[5].owner = 'attacker';
    const { keys } = room.view(ann).pack!;
    assert.deepEqual(Object.keys(keys), ['5']);
    const plain = unlock(tile(5), keys[5]);
    const { at } = await pixels(plain.subarray(4, 4 + plain.readUInt32BE(0)));
    assert.ok(at(3, 3)[0] > 150 && at(3, 3)[1] < 90, `the photo: ${at(3, 3)}`);
    assert.throws(() => unlock(tile(6), keys[5]), 'one key does not open the next');
    assert.throws(() => unlock(tile(5), room.view(bob).pack!.keys[5]), "nor another player's");

    // a photo that is taken back takes the locked copies with it
    room.do(dee, { t: 'dropPhoto', id: room.view(dee).photos[0].id });
    assert.deepEqual([room.view(ann).pack, room.pack(ann.imgKey)], [null, null]);
  });
});
