// The list of who is online, over real connections: who shows where, and asking a host to be let in.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, describe, it } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { OnlineGame, OnlineMsg, OnlineView } from '../shared/online.ts';

const PORT = 3978;
const URL_ = `http://localhost:${PORT}`;
const SPACE: Record<OnlineGame, string> = { house: '/', code: '/crack', strat: '/strat' };
let server: ChildProcess;
const open: Socket[] = [];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: () => unknown, label: string, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(15)) if (what()) return;
  assert.fail(`never happened: ${label}`);
}
const connect = (space: string) => {
  const s = io(`${URL_}${space}`, { transports: ['websocket'], forceNew: true, extraHeaders: { 'x-forwarded-for': `10.1.0.${open.length}` } });
  open.push(s);
  return s;
};

/** One person: their tab on the online list, and their seat in a game if they have one. */
class Person {
  view!: OnlineView;
  err = '';
  sock: Socket;
  game?: Socket;
  seat?: { code: string; token: string };
  name: string;
  tab: string;
  constructor(name: string, tab = `tab-${name}`) {
    this.name = name;
    this.tab = tab;
    this.sock = connect('/online');
    this.sock.on('online', (v) => (this.view = v));
    this.sock.on('err', (e) => (this.err = e));
  }
  send(m: OnlineMsg) {
    this.err = '';
    this.sock.emit('msg', m);
  }
  hello(seat: { game: OnlineGame; code: string; token: string } | null = null) {
    this.send({ t: 'hello', tab: this.tab, name: this.name, avatar: 'fox', device: `dev-${this.name}`, seat });
  }
  async play(game: OnlineGame, m: object) {
    this.game = connect(SPACE[game]);
    this.game.on('joined', (s) => (this.seat = s));
    this.game.emit('msg', { name: this.name, avatar: 'fox', device: `dev-${this.name}`, ...m });
    await until(() => this.seat, `${this.name} sits`);
    this.hello({ game, code: this.seat!.code, token: this.seat!.token });
    await until(() => this.view?.rooms.some((r) => r.mine), `${this.name} is listed`);
  }
  /** the room this person is in, as they see it */
  get mine() {
    return this.view.rooms.find((r) => r.mine)!;
  }
}
const roomOf = (p: Person, host: string) => p.view?.rooms.find((r) => r.people.some((x) => x.name === host && x.host));

describe('who is online', () => {
  before(async () => {
    server = spawn('node', ['server/index.ts'], { env: { ...process.env, PORT: String(PORT), TRUST_PROXY: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise<void>((r) => server.stdout!.on('data', (d) => String(d).includes('server on') && r()));
  });
  after(() => {
    for (const s of open) s.disconnect();
    server.kill();
  });

  for (const [game, create, joinT] of [
    ['code', 'create', 'join'],
    ['strat', 'create', 'join'],
    ['house', 'partyGame', 'joinGame'],
  ] as const) {
    it(`lets someone in to a ${game} room when its host says yes`, async () => {
      const host = new Person(`H-${game}`);
      await host.play(game, { t: create });
      const ann = new Person(`A-${game}`);
      ann.hello();
      await until(() => roomOf(ann, host.name), 'the room is listed');
      const room = roomOf(ann, host.name)!;
      assert.equal(room.game, game);
      assert.equal(room.closed, null);
      assert.ok(ann.view.lobby.some((p) => p.name === ann.name && p.you));
      assert.ok(!JSON.stringify(ann.view).includes(host.seat!.code), 'the code stays private');

      ann.send({ t: 'ask', room: room.id });
      await until(() => host.view.requests.length === 1, 'the host is asked');
      await until(() => roomOf(ann, host.name)!.asked === 'waiting', 'waiting');
      host.send({ t: 'answer', id: host.view.requests[0].id, yes: true });
      await until(() => ann.view.letIn, 'let in');
      assert.equal(ann.view.letIn!.code, host.seat!.code);
      await ann.play(game, { t: joinT, code: ann.view.letIn!.code });
      await until(() => !ann.view.letIn && host.mine.people.length === 2, 'both are in the room');
      assert.ok(!ann.view.lobby.some((p) => p.name === ann.name));
    });
  }

  it('keeps requests to the host, and only the host can answer', async () => {
    const host = new Person('Hal');
    await host.play('code', { t: 'create' });
    const guest = new Person('Gus');
    await guest.play('code', { t: 'join', code: host.seat!.code });
    const ann = new Person('Ann');
    ann.hello();
    await until(() => roomOf(ann, 'Hal'), 'listed');
    const id = roomOf(ann, 'Hal')!.id;
    ann.send({ t: 'ask', room: id });
    await until(() => host.view.requests.length === 1, 'asked');
    assert.equal(guest.view.requests.length, 0);
    guest.send({ t: 'answer', id: host.view.requests[0].id, yes: true });
    await until(() => guest.err, 'refused');
    // someone who claims the room without its token is nobody there
    const liar = new Person('Liar');
    liar.hello({ game: 'code', code: host.seat!.code, token: 'made-up' });
    await until(() => liar.view, 'liar listed');
    assert.equal(liar.view.requests.length, 0);
    assert.ok(!liar.view.rooms.some((r) => r.mine));

    host.send({ t: 'answer', id: host.view.requests[0].id, yes: false });
    await until(() => roomOf(ann, 'Hal')!.asked === 'no', 'told no');
    assert.equal(ann.view.letIn, null);
    ann.send({ t: 'ask', room: id });
    await until(() => ann.err, "can't ask again at once");
  });

  it('keeps a request through a reload, and lets it be cancelled', async () => {
    const host = new Person('Hetty');
    await host.play('strat', { t: 'create' });
    const ann = new Person('Amy', 'tab-amy');
    ann.hello();
    await until(() => roomOf(ann, 'Hetty'), 'listed');
    ann.send({ t: 'ask', room: roomOf(ann, 'Hetty')!.id });
    await until(() => host.view.requests.length === 1, 'asked');
    ann.sock.disconnect();
    await wait(1800);
    assert.equal(host.view.requests.length, 1);
    const again = new Person('Amy', 'tab-amy');
    again.hello();
    await until(() => roomOf(again, 'Hetty')?.asked === 'waiting', 'still waiting');
    again.send({ t: 'cancel', room: roomOf(again, 'Hetty')!.id });
    await until(() => host.view.requests.length === 0, 'cancelled');
  });

  it("doesn't let anyone ask into a practice game, a started party or a room that removed them", async () => {
    const solo = new Person('Sol');
    await solo.play('code', { t: 'solo' });
    const host = new Person('Hugo');
    await host.play('code', { t: 'create' });
    const bad = new Person('Bad');
    await bad.play('code', { t: 'join', code: host.seat!.code });
    let id = '';
    host.game!.on('state', (v) => (id = v.members.find((m: { name: string }) => m.name === 'Bad')?.id ?? id));
    host.game!.emit('msg', { t: 'chat', text: 'hi' });
    await until(() => id, 'the host sees them');
    host.game!.emit('msg', { t: 'kick', id });
    await until(() => host.mine.people.length === 1, 'removed');
    bad.hello();
    await until(() => bad.view.lobby.some((p) => p.you), 'back at the door');
    bad.send({ t: 'ask', room: roomOf(bad, 'Hugo')!.id });
    await until(() => /removed/.test(bad.err), 'refused');
    assert.equal(host.view.requests.length, 0);

    const alone = bad.view.rooms.find((r) => r.people.some((p) => p.name === 'Sol'))!;
    assert.equal(alone.closed, 'Practising alone');
    bad.send({ t: 'ask', room: alone.id });
    await until(() => /practising/.test(bad.err), 'refused');

    const party = new Person('Pat');
    await party.play('house', { t: 'soloGame' });
    assert.deepEqual(party.mine.people.map((p) => p.name), ['Pat'], 'bots are not people');
    assert.ok(party.mine.closed);
  });

  it('drops people who leave', async () => {
    const eve = new Person('Eve');
    eve.hello();
    const bob = new Person('Bob');
    bob.hello();
    await until(() => bob.view?.lobby.some((p) => p.name === 'Eve'), 'Eve is there');
    eve.sock.disconnect();
    await until(() => !bob.view.lobby.some((p) => p.name === 'Eve'), 'Eve has gone');
  });
});
