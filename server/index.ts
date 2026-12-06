// HTTP + Socket.IO server. In dev, Vite serves the client and proxies /socket.io here.
// In production (`npm run build` then `npm start`) this also serves the built client.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { Server, type Socket } from 'socket.io';
import { Game, type Player } from './game.ts';
import { runBots } from './bots.ts';
import type { ClientMsg } from '../shared/types.ts';

const PORT = Number(process.env.BCD_PORT ?? 3001);
const DIST = fileURLToPath(new URL('../dist/client/', import.meta.url));
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

const http = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    if (path.includes('..')) throw new Error('bad path');
    let file = join(DIST, path || 'index.html');
    const s = await stat(file).catch(() => null);
    if (!s || s.isDirectory()) file = join(DIST, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not built yet. In development, open the Vite address (npm run dev) instead.');
  }
});

const io = new Server(http, { cors: { origin: true } });
const games = new Map<string, Game>();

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
    if (!games.has(c)) return c;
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
  // keep host live-view timers ticking
  const tick = setInterval(() => {
    if (!games.has(game.code)) return clearInterval(tick);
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
}

io.on('connection', (socket) => {
  socket.on('msg', (m: ClientMsg) => {
    try {
      if (!m || typeof m !== 'object') return;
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
        games.set(code, game);
        wire(game);
        const p = game.addPlayer(String(m.name ?? '') || 'You', m.avatar);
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
      if (m.t === 'joinGame') {
        const game = games.get(String(m.code ?? '').toUpperCase().trim());
        if (!game) return socket.emit('err', 'No party with that code.');
        const p = game.addPlayer(String(m.name ?? ''), m.avatar);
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
      const err =
        seat.kind === 'host'
          ? seat.game.act({ kind: 'host' }, m)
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

http.listen(PORT, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n!.address);
  console.log(`Behind Closed Doors server on http://localhost:${PORT}`);
  if (lan.length) console.log(`On your home network: ${lan.map((a) => `http://${a}:5173 (dev) or :${PORT} (built)`).join(', ')}`);
});
