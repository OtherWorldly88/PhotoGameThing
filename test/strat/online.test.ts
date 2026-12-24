// Plays over real connections against a real server: rooms, sides, hidden information, the picture, and dropping out.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { io, type Socket } from 'socket.io-client';
import { botMove } from '../../server/strat/bots.ts';
import { steps } from '../../shared/strat/movement.ts';
import { chatCommand, type StratMsg, type StratView } from '../../shared/strat/room.ts';
import type { Action, Side } from '../../shared/strat/types.ts';

const PORT = 3977;
const URL_ = `http://localhost:${PORT}`;
let server: ChildProcess;
const open: Socket[] = [];

class Player {
  sock: Socket;
  view!: StratView;
  seat!: { code: string; token: string };
  err = '';
  gone = '';
  states = 0;
  raw: string[] = [];
  constructor() {
    this.sock = io(`${URL_}/strat`, { transports: ['websocket'], forceNew: true, extraHeaders: { 'x-forwarded-for': `10.0.0.${open.length}` } });
    open.push(this.sock);
    this.sock.on('state', (v: StratView) => ((this.view = v), this.states++, this.raw.push(JSON.stringify(v))));
    this.sock.on('joined', (s) => (this.seat = s));
    this.sock.on('err', (e) => (this.err = e));
    this.sock.on('gone', (e) => (this.gone = e));
  }
  send(m: StratMsg) {
    this.err = '';
    this.sock.emit('msg', m);
  }
  act(a: Action) {
    this.send({ t: 'act', a });
  }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: () => unknown, label: string, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(15)) if (what()) return;
  assert.fail(`never happened: ${label}`);
}
const avatar = 'fox' as const;

/** Newcomers watch first: this one asks to play, and the host lets them. */
async function letIn(dee: Player, p: Player, side: Side = 'attacker') {
  p.send({ t: 'askJoin', side });
  await until(() => dee.view.members.some((m) => m.id === p.view.you && m.asking === side), 'asked');
  dee.send({ t: 'letIn', id: p.view.you, yes: true });
  await until(() => p.view.side === side, 'let in');
}
async function room(...names: string[]) {
  const dee = new Player();
  dee.send({ t: 'create', name: 'Dee', avatar, device: 'dev-dee' });
  await until(() => dee.view, 'room opens');
  const team: Player[] = [];
  for (const name of names) {
    const p = new Player();
    p.send({ t: 'join', code: dee.seat.code, name, avatar, device: `dev-${name}` });
    await until(() => p.view, `${name} joins`);
    await letIn(dee, p);
    team.push(p);
  }
  await until(() => dee.view.members.length === names.length + 1, 'all here');
  return { dee, team };
}
/** The front knights of the attackers' camp, ready to march into columns next to each other. */
const front = (p: Player) => p.view.board!.units.filter((u) => u.kind === 'knight' && u.at < 0 && u.at >= -p.view.board!.size).sort((a, b) => a.at - b.at);
async function toBattle(dee: Player, team: Player[]) {
  dee.send({ t: 'start' });
  await until(() => dee.view.phase === 'prep' && team.every((p) => p.view.phase === 'prep'), 'setting up');
  dee.act({ t: 'suggest' });
  team[0].act({ t: 'suggest' });
  await until(() => dee.view.board!.units.length > 0 && team.every((p) => p.view.board!.units.length > 0), 'both sides set up');
  dee.act({ t: 'ready', on: true });
  for (const p of team) p.act({ t: 'ready', on: true });
  await until(() => team.every((p) => p.view.phase === 'battle'), 'battle');
}

before(async () => {
  server = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT: String(PORT), STRAT_BOT_MS: '5', TRUST_PROXY: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => server.stdout!.once('data', r));
});
after(() => {
  for (const s of open) s.close();
  server.kill();
});

describe('playing online', () => {
  it('fits the board to the number of attackers, and the shared code lookup finds the room', async () => {
    const { dee, team } = await room('Ann', 'Bob');
    assert.deepEqual(await (await fetch(`${URL_}/where/${dee.seat.code}`)).json(), { game: 'strat' });
    team[0].send({ t: 'start' });
    await until(() => team[0].err, 'only the host starts');
    await toBattle(dee, team);
    assert.equal(team[0].view.board!.size, 14);
    assert.equal(team[0].view.members.find((m) => m.name === 'Ann')!.ap, Math.floor(team[0].view.rules.attackerAp / 2));
  });

  it('never sends attackers a trap, a hidden unit, team-only news to the defender, or word of a hidden move', async () => {
    const { dee, team } = await room('Ann');
    const [ann] = team;
    await toBattle(dee, team);
    const secret = dee.view.board!.units.filter((u) => u.side === 'defender').map((u) => u.id);
    assert.ok(secret.length > 5 && dee.view.board!.tiles.some((t) => t.trap));
    assert.ok(ann.view.board!.tiles.some((t) => t.structure), 'structures do show');
    ann.send({ t: 'chat', text: 'psst, go left', team: true });
    await until(() => ann.view.chat.some((c) => c.text.includes('psst')), 'team chat');
    ann.act({ t: 'endTurn', on: true });
    await until(() => dee.view.turn === 'defender', 'defender turn');
    await wait(80);
    const before = ann.states;
    const walker = dee.view.board!.units.find((u) => u.side === 'defender' && steps(dee.view.board!, u, dee.view.rules).some((s) => !s.captures && !s.outcome))!;
    const to = steps(dee.view.board!, walker, dee.view.rules).find((s) => !s.captures && !s.outcome)!.to;
    dee.act({ t: 'move', unit: walker.id, to });
    await until(() => dee.view.board!.units.find((u) => u.id === walker.id)?.at === to, 'moved');
    await wait(120);
    assert.equal(ann.states, before, 'a hidden move sends attackers nothing at all');
    const seen = ann.raw.join('\n');
    assert.ok(!seen.includes('"trap":true'));
    for (const id of secret) assert.ok(!seen.includes(id));
    assert.ok(!dee.raw.join('\n').includes('psst'));
    for (const v of ann.raw.map((x) => JSON.parse(x) as StratView)) if (v.turn === 'defender') assert.ok(v.ap.shared === 0 && v.members.every((m) => !m.ap) && !Object.keys(v.held).length);
  });

  it('refuses a move by the wrong side or on a unit a teammate holds', async () => {
    const { dee, team } = await room('Ann', 'Bob');
    const [ann, bob] = team;
    await toBattle(dee, team);
    const u = ann.view.board!.units.find((x) => x.kind === 'knight' && steps(ann.view.board!, x, ann.view.rules).length)!;
    ann.act({ t: 'hold', unit: u.id });
    await until(() => bob.view.held[u.id] === ann.view.you, 'Bob sees the hold');
    const to = steps(ann.view.board!, u, ann.view.rules)[0].to;
    bob.act({ t: 'move', unit: u.id, to });
    await until(() => /teammate/.test(bob.err), 'Bob refused');
    dee.act({ t: 'reclaim', at: 99 });
    await until(() => /attackers' turn/.test(dee.err), 'Dee refused');
    // two of the same move at once: only one can count
    ann.act({ t: 'letGo' });
    await until(() => !Object.keys(bob.view.held).length, 'let go');
    const points = ann.view.members.reduce((s, m) => s + m.ap, 0) + ann.view.ap.shared;
    ann.act({ t: 'move', unit: u.id, to });
    bob.act({ t: 'move', unit: u.id, to });
    await until(() => bob.err || ann.err, 'one refused');
    const now = ann.view.members.reduce((s, m) => s + m.ap, 0) + ann.view.ap.shared;
    assert.ok(points - now <= 2);
    // rubbish does not break the room
    for (const a of [null, {}, { t: 'move' }, { t: 'move', unit: 'x', to: 'y' }, { t: 'give', to: '__proto__', n: 1 }]) ann.act(a as Action);
    await wait(50);
    ann.send({ t: 'chat', text: 'still here' });
    await until(() => bob.view.chat.some((c) => c.text === 'still here'), 'room is fine');
  });

  it('only ever sends the uncovered part of the picture', async () => {
    const { dee, team } = await room('Ann');
    const [ann] = team;
    const red = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#ff0000' } }).jpeg().toBuffer();
    const post = (url: string) => fetch(URL_ + url, { method: 'POST', body: new Uint8Array(red) });
    assert.equal(ann.view.uploadUrl, undefined);
    assert.equal((await post(dee.view.uploadUrl!)).status, 400, 'needs the box ticked');
    assert.equal((await post(`${dee.view.uploadUrl}?ok=1`)).status, 200);
    await until(() => dee.view.photos.length === 1, 'photo in');
    assert.equal(ann.view.picture, null);
    const myKey = async (p: Player) => p.view.picture!.split('/')[4];
    await toBattle(dee, team);
    const look = async (p: Player) => {
      const { data, info } = await sharp(Buffer.from(await (await fetch(URL_ + p.view.picture)).arrayBuffer())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      return (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
    };
    const hidden = await look(ann);
    for (let i = 0; i < 996; i += 9) assert.ok(hidden(i, (i * 7) % 996)[0] < 130, 'nothing shows at the start');
    for (const k of front(ann).slice(0, 2)) ann.act({ t: 'move', unit: k.id, to: k.at + 12 });
    await until(() => ann.view.land.held === 2, 'two tiles taken');
    const seen = await look(ann);
    let covered = 0;
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        const mine = ann.view.board!.tiles[y * 12 + x].owner === 'attacker';
        for (const [dx, dy] of [[6, 6], [41, 41], [76, 76], [6, 76]]) {
          const [r, g] = seen(x * 83 + dx, y * 83 + dy);
          if (mine) assert.ok(r > g + 60, `open tile ${x},${y} shows the photo`);
          else assert.ok(r < 130 && g > r - 40, `covered tile ${x},${y} shows nothing (${r},${g})`);
        }
        if (!mine) covered++;
      }
    assert.equal(covered, 142);
    const [r, g] = (await look(dee))(500, 100);
    assert.ok(r > 200 && g < 40, 'the defender sees it all');
    // someone who isn't in the room gets nothing
    assert.equal((await fetch(`${URL_}/img/strat/${dee.seat.code}/kabcdef/n1x8x0.webp`)).status, 404);
    assert.ok(await myKey(ann));
    // the photo goes when its owner says so, even now
    dee.send({ t: 'dropPhoto', id: dee.view.photos[0].id });
    await until(() => !dee.view.photos.length, 'photo pulled');
  });

  it('plays team against team, each defender with photos of their own laid out on the board', async () => {
    const { dee, team } = await room('Ann', 'Eve');
    const [ann, eve] = team;
    eve.send({ t: 'side', id: eve.view.you, side: 'defender' });
    await until(() => eve.err, 'only in teams');
    dee.send({ t: 'setup', settings: { teams: true } });
    await until(() => eve.view.settings.teams, 'teams');
    eve.send({ t: 'side', id: eve.view.you, side: 'defender' });
    await until(() => eve.view.uploadUrl, 'Eve defends');
    const flat = (background: string) => sharp({ create: { width: 600, height: 300, channels: 3, background } }).png().toBuffer();
    for (const [p, colour] of [[dee, '#ff0000'], [eve, '#0000ff']] as const) assert.equal((await fetch(`${URL_}${p.view.uploadUrl}?ok=1`, { method: 'POST', body: new Uint8Array(await flat(colour)) })).status, 200);
    await until(() => dee.view.photos.length === 2 && eve.view.photos.length === 2, 'both photos');
    assert.deepEqual(ann.view.photos, []);
    const thumb = dee.view.photos[0].thumb;
    assert.equal((await fetch(URL_ + thumb)).status, 200);
    dee.send({ t: 'start' });
    await until(() => dee.view.phase === 'prep' && eve.view.phase === 'prep', 'setting up');
    const [red, blue] = [dee.view.photos.find((p) => p.mine)!, dee.view.photos.find((p) => !p.mine)!];
    for (const box of [{ x: 9, y: 0, w: 4, h: 4 }, { x: -1, y: 0, w: 2, h: 2 }, { x: 0, y: 0, w: 0, h: 1 }, { x: 0.3, y: 0, w: 1, h: 1 }]) {
      dee.send({ t: 'placePhoto', id: red.id, box });
      await until(() => dee.err, 'off the board');
    }
    ann.send({ t: 'placePhoto', id: red.id, box: { x: 0, y: 0, w: 12, h: 12 } });
    await until(() => ann.err, 'attackers may not');
    dee.send({ t: 'placePhoto', id: red.id, box: { x: 0, y: 0, w: 12, h: 12 } });
    eve.send({ t: 'placePhoto', id: blue.id, box: { x: 6, y: 0, w: 3, h: 2 } });
    await until(() => dee.view.photos.some((p) => p.w === 3), 'laid out');
    dee.act({ t: 'suggest' });
    ann.act({ t: 'suggest' });
    await until(() => ann.view.board!.units.length, 'army');
    for (const p of [dee, eve, ann]) p.act({ t: 'ready', on: true });
    await until(() => ann.view.phase === 'battle', 'battle');
    for (const k of front(ann)) if ([5, 6].includes(k.at + 12)) ann.act({ t: 'move', unit: k.id, to: k.at + 12 });
    await until(() => ann.view.land.held === 2, 'two tiles taken');
    const { data, info } = await sharp(Buffer.from(await (await fetch(URL_ + ann.view.picture)).arrayBuffer())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => [...data.subarray((y * 83 + 14) * info.width * 3 + (x * 83 + 14) * 3).subarray(0, 3)];
    assert.ok(at(5, 0)[0] > 150 && at(5, 0)[2] < 130, `red beside it ${at(5, 0)}`);
    assert.ok(at(6, 0)[2] > 150 && at(6, 0)[0] < 130, `blue where Eve put hers ${at(6, 0)}`);
    assert.ok(at(6, 1)[2] < 130, 'and covered below the front line');
    assert.ok(!ann.raw.join('').includes(red.id), 'attackers never learn the layout');
    // one defender leaving does not end the battle, and they can't come back to attack
    eve.send({ t: 'leave' });
    await until(() => dee.view.members.length === 2 && dee.view.photos.length === 1, 'Eve and her photo are gone');
    assert.equal(dee.view.phase, 'battle');
    const back = new Player();
    back.send({ t: 'join', code: dee.seat.code, name: 'Evelyn', avatar, device: 'dev-Eve' });
    await until(() => back.view, 'back');
    assert.equal(back.view.side, 'watcher');
    assert.deepEqual(back.view.canAsk, ['defender']);
    await letIn(dee, back, 'defender');
  });

  it('lets only the host end the game, before the battle or during it', async () => {
    const { dee, team } = await room('Ann');
    const [ann] = team;
    dee.send({ t: 'start' });
    await until(() => ann.view.phase === 'prep', 'setting up');
    ann.send({ t: 'endGame' });
    await until(() => ann.err, 'not for Ann');
    dee.send({ t: 'endGame' });
    await until(() => ann.view.phase === 'lobby', 'back in the room');
    await toBattle(dee, team);
    dee.send({ t: 'endGame' });
    await until(() => ann.view.phase === 'over', 'over');
    assert.equal(ann.view.winner, null);
    assert.match(ann.view.why, /ended the game/);
    assert.equal(ann.view.board!.tiles.filter((t) => t.owner === 'attacker').length, 0, 'nothing more is uncovered');
  });

  it('reads /t and /m at the start of a message as team and main chat', () => {
    assert.deepEqual(chatCommand('/t go left'), { team: true, text: 'go left' });
    assert.deepEqual(chatCommand('/M hi all'), { team: false, text: 'hi all' });
    for (const text of ['hello', 'go /t left', '/tower', '/t']) assert.deepEqual(chatCommand(text), { team: null, text });
  });

  it('has newcomers watch, seeing nothing hidden, until the host lets them play', async () => {
    const { dee, team } = await room('Ann');
    const [ann] = team;
    dee.send({ t: 'start' });
    await until(() => ann.view.phase === 'prep', 'setting up');
    const zed = new Player();
    zed.send({ t: 'join', code: dee.seat.code, name: 'Zed', avatar, device: 'dev-Zed' });
    await until(() => zed.view, 'Zed watches');
    assert.deepEqual([zed.view.side, zed.view.canAsk], ['watcher', ['attacker']]);
    dee.act({ t: 'suggest' });
    ann.act({ t: 'suggest' });
    await until(() => dee.view.board!.units.length && ann.view.board!.units.length, 'both sides set up');
    await wait(80);
    assert.equal(zed.view.board!.units.length, 0, 'nobody sees a setup');
    const secret = dee.view.board!.units.map((u) => u.id);
    ann.send({ t: 'chat', text: 'psst, go left', team: true });
    dee.act({ t: 'ready', on: true });
    ann.act({ t: 'ready', on: true });
    await until(() => zed.view.phase === 'battle', 'a watcher holds nobody up');
    assert.ok(zed.view.board!.units.length && zed.view.board!.units.every((u) => u.side === 'attacker'));
    assert.deepEqual([zed.view.photos, zed.view.uploadUrl, zed.view.pack], [[], undefined, null]);
    zed.act({ t: 'endTurn', on: true });
    await until(() => zed.err, 'only players act');
    zed.send({ t: 'chat', text: 'hello', team: true });
    await until(() => dee.view.chat.some((c) => c.text === 'hello' && !c.team), 'a watcher talks to everyone');
    zed.send({ t: 'letIn', id: zed.view.you, yes: true });
    await until(() => zed.err, 'nobody lets themselves in');
    zed.send({ t: 'askJoin', side: 'defender' });
    await until(() => zed.err, 'one defender is enough');

    zed.send({ t: 'askJoin', side: 'attacker' });
    await until(() => dee.view.members.some((m) => m.asking), 'asked');
    dee.send({ t: 'letIn', id: zed.view.you, yes: false });
    await until(() => zed.view.turnedDown, 'not now');
    assert.equal(zed.view.side, 'watcher');
    const seen = zed.raw.join('\n');
    assert.ok(!seen.includes('"trap":true') && !seen.includes('psst'));
    for (const id of secret) assert.ok(!seen.includes(id));
    await letIn(dee, zed);
    const u = zed.view.board!.units[0];
    zed.act({ t: 'hold', unit: u.id });
    await until(() => ann.view.held[u.id] === zed.view.you, 'Zed plays');
    // nobody joins for the photos once it is over
    const late = new Player();
    late.send({ t: 'join', code: dee.seat.code, name: 'Late', avatar, device: 'dev-late' });
    await until(() => late.view, 'Late watches');
    dee.send({ t: 'endGame' });
    await until(() => late.view.phase === 'over', 'over');
    assert.deepEqual(late.view.canAsk, []);
    late.send({ t: 'askJoin', side: 'attacker' });
    await until(() => late.err, 'too late');
  });

  it('keeps a seat, and the battle, through a dropped connection', async () => {
    const { dee, team } = await room('Ann', 'Bob');
    const [ann, bob] = team;
    await toBattle(dee, team);
    const u = ann.view.board!.units.find((x) => x.side === 'attacker')!;
    ann.act({ t: 'hold', unit: u.id });
    await until(() => bob.view.held[u.id], 'held');
    ann.sock.close();
    await until(() => !bob.view.held[u.id], 'freed when Ann drops');
    assert.equal(bob.view.members.find((m) => m.name === 'Ann')!.connected, false);
    const thief = new Player();
    thief.send({ t: 'join', code: dee.seat.code, name: 'Ann', avatar, device: 'someone-else' });
    await until(() => thief.err, "another device can't take the seat");
    const back = new Player();
    back.send({ t: 'resume', ...ann.seat });
    await until(() => back.view?.phase === 'battle', 'back in the battle');
    assert.equal(back.view.you, ann.view.you);
    dee.send({ t: 'leave' });
    await until(() => back.view.phase === 'over', 'no defender, no battle');
    assert.equal(back.view.winner, null);
    assert.equal(back.view.picture, null);
  });

  it('lets the attackers open the photos one by one once they have won, and tells only the defenders who has which open', async () => {
    const { dee, team } = await room('Ann', 'Bob');
    const [ann, bob] = team;
    dee.send({ t: 'setup', settings: { tune: { board: 8, share: 30, attackerAp: 150 } } });
    await until(() => ann.view.rules.board === 8, 'a small board');
    const lines = Array.from({ length: 20 }, (_, i) => `<rect x="${i * 20}" width="10" height="400" fill="#fff"/>`).join('');
    const striped = await sharp(Buffer.from(`<svg width="400" height="400"><rect width="400" height="400"/>${lines}</svg>`)).png().toBuffer();
    for (let i = 0; i < 2; i++) assert.equal((await fetch(`${URL_}${dee.view.uploadUrl}?ok=1`, { method: 'POST', body: new Uint8Array(striped) })).status, 200);
    await until(() => dee.view.photos.length === 2, 'two photos');
    await toBattle(dee, team);
    const [red, blue] = dee.view.photos;
    ann.send({ t: 'viewing', id: red.id });
    await until(() => ann.err, 'not before they have won');
    assert.deepEqual(ann.view.prize, []);
    // walk in and take what is needed, going round whatever is in the way
    for (let i = 0; i < 400 && ann.view.phase === 'battle'; i++) {
      const p = ann.view.turn === 'defender' ? dee : i % 2 ? ann : bob;
      const v = p.view;
      const points = v.members.find((m) => m.id === v.you)!.ap + v.ap.shared;
      const a = p === dee ? null : botMove(v.board!, 'attacker', v.rules, points, () => 0.5);
      const was = p.states;
      p.act(a ?? { t: 'endTurn', on: true });
      await until(() => p.states > was || p.err || ann.view.phase === 'over', 'an answer');
      await until(() => ann.view.turn === bob.view.turn && ann.view.turn === dee.view.turn, 'all told');
    }
    await until(() => ann.view.phase === 'over' && dee.view.phase === 'over', 'over');
    assert.equal(ann.view.winner, 'attacker');
    // the photos are blurred until they are opened, and a copy is only sent to someone who is known to have it open
    const get = (url: string) => fetch(`${URL_}${url}`);
    assert.equal(ann.view.prize.length, 2);
    assert.deepEqual([ann.view.film, ann.view.movie, dee.view.prize], [null, null, []]);
    const prize = (id: string) => ann.view.prize.find((p) => p.id === id)!;
    assert.equal((await get(prize(red.id).still)).status, 404, 'not open yet');
    const middle = async (url: string, share: number) => {
      const { data, info } = await sharp(Buffer.from(await (await get(url)).arrayBuffer())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      let least = 255;
      let most = 0;
      // a striped photo: how far apart its light and dark lines still are
      for (let x = Math.round(info.width * share); x < Math.round(info.width * (share + 0.1)); x++) {
        const v = data[(Math.floor(info.height / 2) * info.width + x) * 3];
        [least, most] = [Math.min(least, v), Math.max(most, v)];
      }
      return most - least;
    };
    assert.ok((await middle(ann.view.picture!, 0.2)) < 40, 'blurred on the board');
    assert.ok((await middle(dee.view.picture!, 0.2)) > 150, 'clear for its owner');
    assert.ok((await middle(prize(red.id).mini, 0.4)) < 100, 'blurred beside comments too');
    assert.ok((await middle(red.mini, 0.4)) > 150, 'where its owner sees it clear');
    ann.send({ t: 'viewing', id: red.id });
    const annTo = (p: Player) => p.view.members.find((m) => m.name === 'Ann')!.viewing;
    await until(() => annTo(dee)?.now === red.id, 'Dee sees which one Ann is looking at');
    assert.equal(annTo(ann)!.now, red.id);
    assert.equal(annTo(bob), undefined);
    assert.ok((await middle(prize(red.id).still, 0.4)) > 100, 'clear once open');
    assert.equal((await get(prize(blue.id).still)).status, 404, 'but not the other one');
    assert.equal((await get(bob.view.prize[0].still)).status, 404, 'nor for anyone else');
    // the chat beside the open photo is the room's own, and marks what is said about it
    ann.send({ t: 'chat', text: 'lovely', photo: red.id });
    await until(() => bob.view.chat.some((c) => c.text === 'lovely' && c.photo === red.id) && dee.view.chat.some((c) => c.photo === red.id), 'a comment on the photo');
    ann.send({ t: 'chat', text: 'not open', photo: blue.id });
    bob.send({ t: 'chat', text: 'nor mine', photo: red.id });
    await until(() => dee.view.chat.some((c) => c.text === 'not open') && dee.view.chat.some((c) => c.text === 'nor mine'), 'said');
    assert.equal(dee.view.chat.filter((c) => c.photo).length, 1, 'only for the photo they have open');
    ann.send({ t: 'viewing', id: blue.id });
    await until(() => annTo(dee)?.now === blue.id, 'on to the next');
    assert.equal((await get(prize(red.id).still)).status, 404);
    ann.send({ t: 'viewing', id: null });
    await until(() => annTo(dee)?.now === null, 'and that she stopped');
    assert.deepEqual(annTo(dee)!.seen, [red.id, blue.id]);
    dee.send({ t: 'viewing', id: red.id });
    await until(() => dee.err, 'only attackers');
    ann.send({ t: 'viewing', id: red.id });
    await until(() => annTo(dee)?.now === red.id, 'open again');
    dee.send({ t: 'dropPhoto', id: red.id });
    await until(() => annTo(dee)?.now === null && ann.view.prize.length === 1, 'taken back while it was open');
  });

  it('plays a whole practice battle against the computer, on either side', async () => {
    for (const side of ['attacker', 'defender'] as const) {
      const me = new Player();
      me.send({ t: 'solo', name: 'Sol', avatar, side });
      await until(() => me.view?.phase === 'prep', 'setting up');
      assert.equal(me.view.side, side);
      me.act({ t: 'suggest' });
      me.act({ t: 'ready', on: true });
      await until(() => me.view.phase === 'battle', 'battle');
      for (let round = 1; me.view.phase === 'battle' && round < 40; round++) {
        await until(() => me.view.phase === 'over' || me.view.turn === side, 'my turn', 20_000);
        if ((me.view.phase as string) === 'over') break;
        const was = me.view.round;
        me.act({ t: 'endTurn', on: true });
        await until(() => me.view.phase === 'over' || me.view.turn !== side || me.view.round > was, 'turn passes');
      }
      assert.equal(me.view.phase, 'over');
      assert.ok(me.view.winner);
    }
  });
});
