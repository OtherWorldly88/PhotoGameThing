// HTTP + Socket.IO server. In dev, Vite serves the client and proxies /socket.io here.
// In production (`npm run build` then `npm start`) this also serves the built client.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { Server, type Socket } from 'socket.io';
import { Game, MAX_GUESTS, type Player } from './game.ts';
import { botsOnTrade, runBots } from './bots.ts';
import { MAX_UPLOADS, type ClientMsg } from '../shared/types.ts';
import { acceptUpload, dropUpload } from './photos.ts';
import { crackTheCode } from './code.ts';
import { stratehoe } from './strat/index.ts';
import { onlineList } from './online.ts';

// hosts like Render hand us the port in PORT; locally we default to 3001
const PORT = Number(process.env.PORT ?? process.env.BCD_PORT ?? 3001);
// behind a host's proxy every connection comes from the proxy. The proxy appends the real address as the LAST
// X-Forwarded-For entry; anything before it was sent by the browser and can be made up. Used for rate limits only.
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
function clientIp(headers: Record<string, string | string[] | undefined>, fallback: string | undefined) {
  const fwd = headers['x-forwarded-for'];
  const last = (Array.isArray(fwd) ? fwd.join(',') : fwd)?.split(',').pop()?.trim();
  return (TRUST_PROXY && last) || fallback || null;
}
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const DIST = fileURLToPath(new URL('../dist/client/', import.meta.url));
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
};

/** Built files, compressed once each: the outline tool shrinks from 14 MB to 4. */
const zipped = new Map<string, Promise<Buffer>>();
const zip = promisify(gzip);

const http = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    if (await crackHttp(req, res, url)) return; // the second game, Crack the Code
    if (await stratHttp(req, res, url)) return; // the third, Stratehoe
    // the front door asks which game a code belongs to, so one code box serves every game
    const where = url.pathname.match(/^\/where\/([A-Za-z]{4})$/);
    if (where) {
      const c = where[1].toUpperCase();
      const ip = clientIp(req.headers, req.socket.remoteAddress) ?? '?';
      if (!allow(`where|${ip}`, 30, 60_000)) {
        res.writeHead(429, { 'Content-Type': 'application/json' }).end('{"game":null}');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ game: games.has(c) ? 'house' : crackHttp.has(c) ? 'code' : stratHttp.has(c) ? 'strat' : null }));
      return;
    }
    // the host adds a photo: POST /upload/<party>/<host key>?tier=N with the image bytes as the body
    const up = url.pathname.match(/^\/upload\/([A-Z]{4})\/(k[a-z0-9]+)$/);
    if (up && req.method === 'POST') {
      const [, code, key] = up;
      const game = games.get(code);
      const reply = (status: number, msg: string) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: msg || undefined }));
      if (!game || key !== game.hostImgKey) return void reply(403, 'Only the host can add photos.');
      // during the game the host only adds a photo the party traded for
      const tradeId = url.searchParams.get('trade');
      if (game.phase !== 'lobby' && !(tradeId && game.trade?.id === tradeId && game.trade.status === 'waiting')) return void reply(409, 'Photos are locked in once the party starts.');
      if (game.uploads.length >= MAX_UPLOADS + (tradeId ? 30 : 0)) return void reply(409, `That's the most a party can hold (${MAX_UPLOADS}).`);
      if (!allow(`up|${code}`, 120, 60_000)) return void reply(429, 'Too many at once. Wait a moment.');
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const c of req) {
        size += (c as Buffer).length;
        if (size > MAX_UPLOAD_BYTES) return void reply(413, 'That photo is too big (15 MB at most).');
        chunks.push(c as Buffer);
      }
      const id = `u${Math.random().toString(36).slice(2, 11)}`;
      const ok = await acceptUpload(id, Buffer.concat(chunks));
      if (!ok) return void reply(415, "That file isn't a photo we can read.");
      if (tradeId && game.phase !== 'lobby') {
        if (!game.addTradeUpload(tradeId, id)) {
          dropUpload(id);
          return void reply(409, 'That trade-in is already done.');
        }
        broadcast(game);
        return void reply(200, '');
      }
      if (!game.addUpload(id, Number(url.searchParams.get('tier')))) {
        dropUpload(id);
        return void reply(409, 'The party has started.');
      }
      broadcast(game);
      return void reply(200, '');
    }
    // photos and teasers, made per viewer: /img/<party>/<viewer key>/<p|t>/<id>.webp
    const img = url.pathname.match(/^\/img\/([A-Z]{4})\/(k[a-z0-9]+)\/([ptu])\/([a-z0-9]+)\.webp$/);
    if (img) {
      const [, code, key, kind, id] = img;
      if (!allow(`img|${clientIp(req.headers, req.socket.remoteAddress)}`, 120, 10_000)) {
        res.writeHead(429).end();
        return;
      }
      const out = games.get(code)?.image(key, kind, id, url.searchParams.get('dl') === '1', url.searchParams.get('s') === '1');
      if (!out) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not yours to see.');
        return;
      }
      const body = await out;
      res.writeHead(200, {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, no-store', // a removed player keeps nothing; the server caches the images instead
        'X-Content-Type-Options': 'nosniff',
        ...(url.searchParams.get('dl') === '1' ? { 'Content-Disposition': `attachment; filename="photo-${id}.webp"` } : {}),
      });
      res.end(body);
      return;
    }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    if (path.includes('..')) throw new Error('bad path');
    let file = join(DIST, path || 'index.html');
    const s = await stat(file).catch(() => null);
    if (!s || s.isDirectory()) file = join(DIST, 'index.html');
    let body: Buffer = await readFile(file);
    // pages are checked for updates on every visit; built files have a new name whenever they change, so they can be kept; art is kept for a day
    const keep = /[/\\]assets[/\\]/.test(file) ? 'public, max-age=31536000, immutable' : /[/\\]art[/\\]/.test(file) ? 'public, max-age=86400' : 'no-cache';
    const head: Record<string, string> = { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': keep };
    if (keep.includes('immutable') && /\.(js|css|wasm)$/.test(file) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      let small = zipped.get(file);
      if (!small) zipped.set(file, (small = zip(body)));
      body = await small;
      head['Content-Encoding'] = 'gzip';
      head.Vary = 'Accept-Encoding';
    }
    res.writeHead(200, head);
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not built yet. In development, open the Vite address (npm run dev) instead.');
  }
});

const io = new Server(http, { cors: { origin: true } });
const games = new Map<string, Game>();

/** A simple rate limit: at most `max` hits per `ms` for each key. */
const buckets = new Map<string, { n: number; since: number }>();
const LEADER_MSGS = new Set(['start', 'addBots', 'settings', 'regenHouse', 'kick']);

function allow(key: string, max: number, ms: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now - b.since > ms) {
    buckets.set(key, { n: 1, since: now });
    return true;
  }
  b.n++;
  return b.n <= max;
}

// Crack the Code runs beside the house party on the same server, in its own Socket.IO namespace
const crackHttp: ReturnType<typeof crackTheCode> = crackTheCode(io, { allow, clientIp, page: join(DIST, 'code.html'), taken: (c) => games.has(c) || stratHttp.has(c) });
const stratHttp = stratehoe(io, { allow, clientIp, page: join(DIST, 'stratehoe.html'), taken: (c) => games.has(c) || crackHttp.has(c) });

onlineList(io, {
  allow,
  clientIp,
  games: {
    code: crackHttp.online,
    strat: stratHttp.online,
    house: {
      open: () =>
        [...games.values()].map((g) => {
          // whoever answers the door: the homeowner, or the guest who leads a party with a bot homeowner
          const leader = g.botHost ? g.player(g.leaderId ?? '') : undefined;
          const here = g.botHost ? !!leader?.connected : g.hostConnected;
          return {
            code: g.code,
            people: [
              ...(!g.botHost && g.hostConnected ? [{ name: g.hostName, avatar: null, host: true }] : []),
              ...g.players.filter((p) => !p.isBot && p.connected && !p.banned).map((p) => ({ name: p.name, avatar: p.avatar, ...(p === leader ? { host: true } : {}) })),
            ],
            host: g.botHost ? (leader?.name ?? '') : g.hostName,
            state: g.phase === 'lobby' ? 'setup' : g.phase === 'ended' ? 'over' : 'playing',
            closed: g.botHost && !g.leaderId ? 'Playing alone with bots' : g.phase !== 'lobby' ? 'Already started' : g.players.length >= MAX_GUESTS ? 'Full' : here ? null : 'The host is away',
          };
        }),
      seat: (code, token) => {
        const g = games.get(code);
        if (!g) return null;
        if (token === g.hostToken) return { host: true };
        const p = g.players.find((x) => x.token === token && !x.banned);
        return p ? { host: p.id === g.leaderId } : null;
      },
      bars: (code, device) => !!games.get(code)?.bannedIds.has(`d:${device}`),
    },
  },
});

/** Forget a party only once nobody at all has been connected to it for 45 minutes. A finished party stays open like any other. */
setInterval(() => {
  const now = Date.now();
  for (const [code, game] of games) {
    const here = [...seats.values()].some((s) => s.game === game);
    if (here) game.emptySince = null;
    else game.emptySince ??= now;
    const idle = game.emptySince !== null && now - game.emptySince > 45 * 60_000;
    if (idle) {
      game.dispose();
      games.delete(code);
    }
  }
  for (const [k, b] of buckets) if (now - b.since > 60_000) buckets.delete(k);
}, 60_000).unref();

interface Seat {
  game: Game;
  kind: 'host' | 'player';
  playerId?: string;
}
const seats = new Map<string, Seat>(); // socket id -> seat

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) {
    const c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join('');
    if (!games.has(c) && !crackHttp.has(c) && !stratHttp.has(c)) return c;
  }
}

const pending = new Set<Game>();
function broadcast(game: Game) {
  if (pending.has(game)) return;
  pending.add(game);
  setTimeout(() => {
    pending.delete(game);
    for (const [sid, seat] of seats) {
      if (seat.game !== game) continue;
      const sock = io.sockets.sockets.get(sid);
      if (!sock) continue;
      const p = seat.playerId ? game.player(seat.playerId) : undefined;
      if (seat.kind === 'player' && (!p || p.banned)) {
        sock.emit('kicked');
        seats.delete(sid);
        continue;
      }
      sock.emit('state', game.view(seat.kind === 'host' ? { kind: 'host' } : { kind: 'player', p: p! }));
    }
  }, 30);
}

function wire(game: Game) {
  game.onChange = () => broadcast(game);
  game.onPhase = () => runBots(game);
  game.onTrade = () => botsOnTrade(game);
  // keep host live-view timers ticking
  const tick = setInterval(() => {
    if (game.disposed) return clearInterval(tick);
    if (game.phase !== 'lobby' && game.phase !== 'ended') broadcast(game);
  }, 5000);
}

function seatFor(socket: Socket): { seat: Seat; player?: Player } | null {
  const seat = seats.get(socket.id);
  if (!seat) return null;
  return { seat, player: seat.playerId ? seat.game.player(seat.playerId) : undefined };
}

function updateConnected(game: Game) {
  const live = new Set([...seats.values()].filter((s) => s.game === game).map((s) => s.playerId ?? 'host'));
  game.hostConnected = live.has('host');
  for (const p of game.players) if (!p.isBot) p.connected = live.has(p.id);
  // someone leaving may mean everyone left is now done
  game.checkAllReady();
}

io.on('connection', (socket) => {
  const ip = clientIp(socket.handshake.headers, socket.handshake.address);
  socket.on('msg', (m: ClientMsg) => {
    try {
      if (!m || typeof m !== 'object') return;
      // flood protection: plenty for real play, too little for a script
      if (!allow(`msg|${socket.id}`, 40, 5_000)) return socket.emit('err', 'Slow down a little.');
      if ((m.t === 'chat' || m.t === 'comment' || m.t === 'claim') && !allow(`chat|${socket.id}`, 8, 10_000)) return socket.emit('err', 'Slow down a little.');
      if ((m.t === 'createGame' || m.t === 'soloGame' || m.t === 'partyGame' || m.t === 'joinGame') && !allow(`new|${ip}`, 10, 60_000)) return socket.emit('err', 'Too many tries. Wait a minute.');
      const device = typeof (m as { device?: unknown }).device === 'string' ? String((m as { device: string }).device).slice(0, 40) : null;
      if (m.t === 'createGame') {
        const code = newCode();
        const game = new Game(code, String(m.name ?? '').slice(0, 18) || 'The Homeowner');
        games.set(code, game);
        wire(game);
        seats.set(socket.id, { game, kind: 'host' });
        socket.emit('joined', { code, token: game.hostToken, role: 'host' });
        updateConnected(game);
        broadcast(game);
        return;
      }
      if (m.t === 'soloGame') {
        // practice as a guest: a bot homeowner, 8 bot guests and you, started at once
        const code = newCode();
        const game = new Game(code, 'The Homeowner (bot)');
        game.botHost = true;
        games.set(code, game);
        wire(game);
        const p = game.addPlayer(String(m.name ?? '') || 'You', m.avatar, false, { device, ip });
        if (typeof p === 'string') return socket.emit('err', p);
        game.act({ kind: 'host' }, { t: 'addBots', count: 8 });
        game.settings.speed = 'normal'; // full timers; phases still move on as soon as you're ready
        const err = game.act({ kind: 'host' }, { t: 'start' });
        if (err) return socket.emit('err', err);
        seats.set(socket.id, { game, kind: 'player', playerId: p.id });
        socket.emit('joined', { code, token: p.token, role: 'player' });
        updateConnected(game);
        broadcast(game);
        return;
      }
      if (m.t === 'partyGame') {
        // a guest-led party: a bot homeowner, you as the first guest, friends join with the code, bots fill the rest
        const code = newCode();
        const game = new Game(code, 'The Homeowner (bot)');
        game.botHost = true;
        games.set(code, game);
        wire(game);
        const p = game.addPlayer(String(m.name ?? '') || 'You', m.avatar, false, { device, ip });
        if (typeof p === 'string') return socket.emit('err', p);
        game.leaderId = p.id;
        game.settings.speed = 'normal';
        seats.set(socket.id, { game, kind: 'player', playerId: p.id });
        socket.emit('joined', { code, token: p.token, role: 'player' });
        updateConnected(game);
        broadcast(game);
        return;
      }
      if (m.t === 'joinGame') {
        const game = games.get(String(m.code ?? '').toUpperCase().trim());
        if (!game) return socket.emit('err', 'No party with that code.');
        const p = game.addPlayer(String(m.name ?? ''), m.avatar, false, { device, ip });
        if (typeof p === 'string') return socket.emit('err', p);
        seats.set(socket.id, { game, kind: 'player', playerId: p.id });
        socket.emit('joined', { code: game.code, token: p.token, role: 'player' });
        updateConnected(game);
        broadcast(game);
        return;
      }
      if (m.t === 'resume') {
        const game = games.get(String(m.code ?? '').toUpperCase());
        if (!game) return socket.emit('resumeFailed');
        if (m.token === game.hostToken) seats.set(socket.id, { game, kind: 'host' });
        else {
          const p = game.players.find((x) => x.token === m.token);
          if (!p || p.banned) return socket.emit('resumeFailed');
          seats.set(socket.id, { game, kind: 'player', playerId: p.id });
        }
        socket.emit('joined', { code: game.code, token: m.token, role: seats.get(socket.id)!.kind });
        updateConnected(game);
        broadcast(game);
        return;
      }
      const s = seatFor(socket);
      if (!s) return socket.emit('err', 'Join a party first.');
      const { seat, player } = s;
      // the leader of a guest-led party does the homeowner's setup in the lobby. A bot homeowner can't moderate, so the
      // leader can also remove a player at any time and pull a photo they can see (never one behind a locked door).
      const leads = !!player && seat.game.leaderId === player.id && !player.banned;
      const pullable = () => {
        const r = m.t === 'pull' ? seat.game.room(String(m.roomId)) : undefined;
        return !!r && r.status !== 'locked' && seat.game.roomVisibleTo(r, player!);
      };
      const asLeader =
        leads && (m.t === 'kick' ? m.playerId !== player!.id : m.t === 'startNow' ? true : m.t === 'pull' ? pullable() : seat.game.phase === 'lobby' && LEADER_MSGS.has(m.t));
      const err =
        seat.kind === 'host' || asLeader
          ? seat.game.act({ kind: 'host' }, m, asLeader ? 'the party leader' : 'the host')
          : player
            ? seat.game.act({ kind: 'player', p: player }, m)
            : 'You are not at this party.';
      if (err) socket.emit('err', err);
      broadcast(seat.game);
    } catch (e) {
      console.error(e);
      socket.emit('err', 'Something went wrong on the server.');
    }
  });

  socket.on('disconnect', () => {
    const seat = seats.get(socket.id);
    seats.delete(socket.id);
    if (!seat) return;
    if (seat.playerId) {
      const p = seat.game.player(seat.playerId);
      const tile = seat.game.live.get(seat.playerId);
      if (p && tile) seat.game.live.set(p.id, { ...tile, screen: 'away', since: Date.now() });
    }
    updateConnected(seat.game);
    broadcast(seat.game);
  });
});

// One bad move in one party must not take every party down with it: log it and keep serving.
process.on('uncaughtException', (e) => console.error('uncaughtException', e));
process.on('unhandledRejection', (e) => console.error('unhandledRejection', e));

http.listen(PORT, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n!.address);
  console.log(`Behind Closed Doors server on http://localhost:${PORT}`);
  if (lan.length) console.log(`On your home network: ${lan.map((a) => `http://${a}:5173 (dev) or :${PORT} (built)`).join(', ')}`);
});
