// Wires Stratehoe rooms to their own Socket.IO namespace and photo addresses, beside the other games on the same server.
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Server, Socket } from 'socket.io';
import { MAX_WATCHERS, type StratMsg } from '../../shared/strat/room.ts';
import type { RoomSource } from '../online.ts';
import { acceptUpload, dropUpload } from '../photos.ts';
import { BOT_MS, key, StratRoom, type Member } from './room.ts';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const EMPTY_ROOM_MS = 45 * 60_000;

interface Deps {
  allow: (key: string, max: number, ms: number) => boolean;
  /** the built page, to tell open tabs which version is current */
  page: string;
  /** codes other games are using, so one code never means two rooms */
  taken?: (code: string) => boolean;
  clientIp: (headers: Record<string, string | string[] | undefined>, fallback: string | undefined) => string | null;
}

/** Returns the handler for this game's photo requests (true = handled), which also knows which codes are open. */
export function stratehoe(io: Server, { allow, clientIp, page, taken }: Deps) {
  let version: string | null = null;
  try {
    version = readFileSync(page, 'utf8').match(/\/assets\/stratehoe-[\w-]+\.js/)?.[0] ?? null;
  } catch {
    /* not built: in development Vite reloads pages by itself */
  }
  const nsp = io.of('/strat');
  const rooms = new Map<string, StratRoom>();
  const seats = new Map<string, { room: StratRoom; memberId: string; last: string }>();

  /** Sends each player their own view, and nothing at all when it hasn't changed: a message with no news in it is itself a clue. */
  const send = (room: StratRoom) => {
    for (const [sid, seat] of seats) {
      if (seat.room !== room) continue;
      const m = room.member(seat.memberId);
      const sock = nsp.sockets.get(sid);
      if (!m) {
        seats.delete(sid);
        sock?.emit('gone', room.kicked.has(seat.memberId) ? 'You were removed from that room.' : 'You left that room. You can join it again.');
        continue;
      }
      const view = room.view(m);
      const now = JSON.stringify({ ...view, endsIn: view.endsIn === null });
      if (now === seat.last) continue;
      seat.last = now;
      sock?.emit('state', view);
    }
  };
  const newCode = () => {
    for (;;) {
      const c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(24)]).join('');
      if (!rooms.has(c) && !taken?.(c)) return c;
    }
  };
  const presence = (room: StratRoom) => {
    const here = new Set([...seats.values()].filter((s) => s.room === room).map((s) => s.memberId));
    for (const m of room.members) {
      if (m.connected && !here.has(m.id)) {
        m.awaySince = Date.now();
        m.viewing = null;
      }
      m.connected = here.has(m.id);
    }
    room.emptySince = here.size ? null : (room.emptySince ?? Date.now());
  };
  setInterval(() => {
    for (const [code, room] of rooms) {
      if (room.emptySince !== null) {
        // a battle with nobody watching waits as it is
        if (Date.now() - room.emptySince > EMPTY_ROOM_MS) {
          room.dispose();
          rooms.delete(code);
        }
      } else if (room.tick()) send(room);
    }
  }, Math.min(300, BOT_MS)).unref();

  nsp.on('connection', (socket: Socket) => {
    const ip = clientIp(socket.handshake.headers, socket.handshake.address);
    const err = (text: string) => socket.emit('err', text);
    if (version) socket.emit('version', version);
    const sit = (room: StratRoom, m: Member) => {
      const old = seats.get(socket.id);
      seats.set(socket.id, { room, memberId: m.id, last: '' });
      if (old && old.room !== room) {
        presence(old.room);
        send(old.room);
      }
      socket.emit('joined', { code: room.code, token: m.token });
      presence(room);
      send(room);
    };
    socket.on('msg', (m: StratMsg) => {
      try {
        if (!m || typeof m !== 'object') return;
        if (!allow(`st|${socket.id}`, 60, 5_000) || (m.t === 'chat' && !allow(`stchat|${socket.id}`, 8, 10_000))) return err('Slow down a little.');
        if (m.t === 'create' || m.t === 'solo' || m.t === 'join') {
          if (!allow(`stnew|${ip}`, 20, 60_000)) return err('Too many tries. Wait a minute.');
          const device = typeof m.device === 'string' ? m.device.slice(0, 40) : null;
          // the message names the side the player takes, so the computer gets the other one
          const room = m.t === 'join' ? rooms.get(String(m.code ?? '').toUpperCase().trim()) : new StratRoom(newCode(), m.t === 'solo' ? (m.side === 'defender' ? 'attacker' : 'defender') : null);
          if (!room || (m.t === 'join' && room.solo)) return err('No room with that code.');
          const who = room.add(String(m.name ?? ''), m.avatar, device);
          if (typeof who === 'string') return err(who);
          rooms.set(room.code, room);
          if (m.t === 'solo') room.startSolo();
          return sit(room, who);
        }
        if (m.t === 'resume') {
          if (!allow(`stres|${ip}`, 60, 60_000)) return err('Too many tries. Wait a minute.');
          const room = rooms.get(String(m.code ?? '').toUpperCase());
          const who = room?.members.find((x) => x.token === m.token);
          if (!room || !who) return socket.emit('gone', 'That room has closed. Start or join a new one.');
          return sit(room, who);
        }
        const seat = seats.get(socket.id);
        const me = seat?.room.member(seat.memberId);
        if (!seat || !me) return err('Join a room first.');
        if (m.t === 'leave') {
          seats.delete(socket.id);
          seat.room.say(`${me.name} left.`);
          seat.room.remove(me);
          presence(seat.room);
        } else {
          const e = seat.room.do(me, m);
          if (e) err(e);
        }
        send(seat.room);
      } catch (e) {
        console.error(e);
        err('Something went wrong on the server.');
      }
    });
    socket.on('disconnect', () => {
      const seat = seats.get(socket.id);
      seats.delete(socket.id);
      if (!seat) return;
      presence(seat.room);
      send(seat.room);
    });
  });

  /** Whether a room with this code is open (practice rooms can't be joined, so they don't count). */
  handle.has = (code: string) => !!rooms.get(code) && !rooms.get(code)!.solo;
  /** For the list of who is online. */
  handle.online = {
    open: () =>
      [...rooms.values()].map((r) => {
        const host = r.member(r.hostId);
        const phase = r.game?.phase;
        return {
          code: r.code,
          people: r.members.filter((m) => m.connected).map((m) => ({ name: m.name, avatar: m.avatar, ...(m === host && !r.solo ? { host: true } : {}) })),
          host: host?.name ?? '',
          state: !phase ? 'setup' : phase === 'over' ? 'over' : 'playing',
          closed: r.solo ? 'Practising alone' : r.members.filter((m) => m.side === 'watcher').length >= MAX_WATCHERS ? 'Full' : host?.connected ? null : 'The host is away',
        };
      }),
    seat: (code, token) => {
      const r = rooms.get(code);
      const m = r?.members.find((x) => x.token === token);
      return m ? { host: m.id === r!.hostId } : null;
    },
    bars: (code, device) => !!rooms.get(code)?.banned.has(device),
  } satisfies RoomSource;
  return handle;

  async function handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const up = url.pathname.match(/^\/upload\/strat\/([A-Z]{4})\/(k[a-f0-9]+)$/);
    if (up && req.method === 'POST') {
      const reply = (status: number, msg = '') => {
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: msg || undefined }));
        return true;
      };
      const room = rooms.get(up[1]);
      const me = room?.members.find((m) => m.imgKey === up[2]);
      if (!room || !me) return reply(403, 'Only a defender can add photos.');
      const no = room.whyNoPhoto(me);
      if (no) return reply(409, no);
      if (url.searchParams.get('ok') !== '1') return reply(400, 'Tick the box about your photo first.');
      if (me.uploading) return reply(409, 'One photo at a time.');
      if (!allow(`stup|${me.id}`, 20, 60_000)) return reply(429, 'Too many at once. Wait a moment.');
      me.uploading = true;
      try {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const c of req) {
          size += (c as Buffer).length;
          if (size > MAX_UPLOAD_BYTES) return reply(413, 'That photo is too big (15 MB at most).');
          chunks.push(c as Buffer);
        }
        const id = key('u');
        if (!(await acceptUpload(id, Buffer.concat(chunks), { plain: true, motion: true }))) return reply(415, "That file isn't a photo we can read.");
        // things may have moved on while the photo was coming in
        const late = rooms.get(room.code) === room ? room.whyNoPhoto(me) : 'That room has closed.';
        if (late) {
          dropUpload(id);
          return reply(409, late);
        }
        room.addPhoto(id, me.id);
        return reply(200);
      } finally {
        me.uploading = false;
        send(room);
      }
    }
    const im = url.pathname.match(/^\/img\/strat\/([A-Z]{4})\/(k[a-f0-9]+)\/(p[a-f0-9]+|[nx\d]+|r[x\d]+|m[x\d]+|[ovsw][a-f0-9]+|b[a-f0-9]+x\d+|t\d+)\.webp$/);
    if (!im) return false;
    // a moving board comes in rows, so it needs more requests than a still one
    const row = im[3][0] === 'r';
    if (!allow(`${row ? 'film' : 'img'}|${clientIp(req.headers, req.socket.remoteAddress)}`, row ? 600 : 120, 10_000)) {
      res.writeHead(429).end();
      return true;
    }
    const from = rooms.get(im[1]);
    const kind = im[3][0];
    const body = await (kind === 'p' ? from?.thumb(im[2], im[3]) : row ? from?.filmRow(im[2], Number(im[3].split('x')[1])) : kind === 'm' ? from?.movie(im[2]) : kind === 'b' ? from?.mini(im[2], `p${im[3].slice(1).split('x')[0]}`) : kind === 't' ? from?.pack(im[2]) : kind === 's' || kind === 'w' ? from?.sealed(im[2], `p${im[3].slice(1)}`, kind === 'w') : kind === 'o' || kind === 'v' ? from?.opened(im[2], `p${im[3].slice(1)}`, kind === 'v') : from?.picture(im[2]));
    if (!body) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not yours to see.');
      return true;
    }
    res.writeHead(200, { 'Content-Type': 'tsw'.includes(kind) ? 'application/octet-stream' : 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
    return true;
  }
}
