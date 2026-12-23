// The online list, beside the games on the same server. Rooms and the people in them come from the games themselves, so a
// browser can't claim to be somewhere it isn't. Browsers only say who is waiting at a front door, and prove a seat with its token.
import { randomBytes } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import type { OnlineGame, OnlineMsg, OnlinePerson, OnlineRoom, OnlineView } from '../shared/online.ts';
import { AVATARS, type Avatar } from '../shared/types.ts';

/** What each game tells the list about one of its open rooms. */
export interface OpenRoom {
  code: string;
  /** the people connected now, without bots */
  people: OnlinePerson[];
  host: string;
  state: OnlineRoom['state'];
  closed: string | null;
}
export interface RoomSource {
  open: () => OpenRoom[];
  /** who a seat's token belongs to, or null */
  seat: (code: string, token: string) => { host: boolean } | null;
  /** whether the room removed this device */
  bars: (code: string, device: string) => boolean;
}
interface Deps {
  allow: (key: string, max: number, ms: number) => boolean;
  clientIp: (headers: Record<string, string | string[] | undefined>, fallback: string | undefined) => string | null;
  games: Record<OnlineGame, RoomSource>;
}
interface Visitor {
  tab: string;
  name: string;
  avatar: Avatar;
  device: string;
  seat: { game: OnlineGame; code: string; token: string } | null;
  last: string;
}
interface Ask {
  id: string;
  tab: string;
  device: string;
  name: string;
  avatar: Avatar;
  game: OnlineGame;
  code: string;
  state: 'waiting' | 'no' | 'yes';
  /** when it was answered */
  at: number;
  /** when the asker's tab was last connected */
  seen: number;
}

const LOOK_MS = 1_500;
/** a reload or a moment without signal doesn't lose a request */
const TAB_GRACE_MS = 30_000;
/** after a no, the same person can't ask the same room again for this long */
const NO_MS = 60_000;
const YES_MS = 10 * 60_000;
const MAX_WAITING = 10;

const id = () => randomBytes(8).toString('hex');
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function onlineList(io: Server, { allow, clientIp, games }: Deps) {
  const nsp = io.of('/online');
  const visitors = new Map<string, Visitor>(); // by socket
  let asks: Ask[] = [];
  /** the public id of each room, by game and code */
  const ids = new Map<string, string>();

  const look = () => {
    const rooms = (Object.keys(games) as OnlineGame[]).flatMap((game) =>
      games[game]
        .open()
        .filter((r) => r.people.length)
        .map((r) => {
          const k = `${game}|${r.code}`;
          if (!ids.has(k)) ids.set(k, id());
          return { ...r, game, id: ids.get(k)! };
        }),
    );
    return rooms;
  };
  const seatOf = (v: Visitor) => (v.seat ? games[v.seat.game].seat(v.seat.code, v.seat.token) : null);
  const inRoom = (v: Visitor, game: OnlineGame, code: string) => v.seat?.game === game && v.seat.code === code && !!seatOf(v);

  const tidy = (rooms: ReturnType<typeof look>) => {
    const now = Date.now();
    const tabs = new Set([...visitors.values()].map((v) => v.tab));
    asks = asks.filter((a) => {
      if (tabs.has(a.tab)) a.seen = now;
      if (now - a.seen > TAB_GRACE_MS) return false;
      if ([...visitors.values()].some((v) => v.tab === a.tab && inRoom(v, a.game, a.code))) return false; // came in another way
      if (a.state === 'no') return now - a.at < NO_MS;
      const room = rooms.find((r) => r.game === a.game && r.code === a.code);
      if (a.state === 'yes') return !!room && now - a.at < YES_MS;
      return !!room && !room.closed;
    });
  };
  /** Sends everyone their own list, and nothing when it hasn't changed. */
  const send = () => {
    if (!visitors.size && !asks.length) return void ids.clear();
    const rooms = look();
    tidy(rooms);
    const open = new Set(rooms.map((r) => `${r.game}|${r.code}`));
    for (const k of [...ids.keys()]) if (!open.has(k)) ids.delete(k);

    // someone with a second tab at the front door is only shown in their room
    const who = (v: Visitor) => `${v.device}|${v.name}`;
    const seated = new Set([...visitors.values()].filter(seatOf).map(who));
    const front = new Map<string, Visitor>();
    for (const v of visitors.values()) if (!seated.has(who(v)) && !front.has(who(v))) front.set(who(v), v);

    for (const [sid, v] of visitors) {
      const host = seatOf(v)?.host ? v.seat : null;
      const mine = asks.filter((a) => a.tab === v.tab);
      const yes = mine.find((a) => a.state === 'yes');
      const view: OnlineView = {
        lobby: [...front].map(([k, p]) => ({ name: p.name, avatar: p.avatar, ...(k === who(v) ? { you: true } : {}) })),
        rooms: rooms.map((r) => {
          const state = mine.find((a) => a.game === r.game && a.code === r.code)?.state;
          return { id: r.id, game: r.game, people: r.people, state: r.state, closed: r.closed, mine: inRoom(v, r.game, r.code), asked: state === 'waiting' || state === 'no' ? state : null };
        }),
        requests: host ? asks.filter((a) => a.state === 'waiting' && a.game === host.game && a.code === host.code).map((a) => ({ id: a.id, name: a.name, avatar: a.avatar })) : [],
        letIn: yes ? { id: yes.id, game: yes.game, code: yes.code, host: rooms.find((r) => r.game === yes.game && r.code === yes.code)?.host ?? '' } : null,
      };
      const now = JSON.stringify(view);
      if (now === v.last) continue;
      v.last = now;
      nsp.sockets.get(sid)?.emit('online', view);
    }
  };
  setInterval(send, LOOK_MS).unref();

  nsp.on('connection', (socket: Socket) => {
    const ip = clientIp(socket.handshake.headers, socket.handshake.address);
    socket.on('msg', (m: OnlineMsg) => {
      try {
        if (!m || typeof m !== 'object') return;
        const err = (why: string) => socket.emit('err', why);
        if (!allow(`on|${socket.id}`, 30, 5_000)) return err('Slow down a little.');
        if (m.t === 'hello') {
          const name = text(m.name, 18);
          const tab = text(m.tab, 40);
          if (!name || !tab) return;
          const s = m.seat;
          const seat = s && Object.hasOwn(games, s.game) && typeof s.code === 'string' && typeof s.token === 'string' ? { game: s.game, code: s.code, token: s.token } : null;
          visitors.set(socket.id, { tab, name, avatar: AVATARS.includes(m.avatar) ? m.avatar : AVATARS[0], device: text(m.device, 40), seat, last: '' });
          return send();
        }
        const me = visitors.get(socket.id);
        if (!me) return;
        if (m.t === 'ask') {
          if (!allow(`onask|${ip}`, 12, 60_000)) return err('Too many requests. Wait a minute.');
          const rooms = look();
          tidy(rooms);
          const room = rooms.find((r) => r.id === m.room);
          if (!room) return err('That room has closed.');
          if (inRoom(me, room.game, room.code)) return;
          if (room.closed) return err(`You can't join that room now: ${room.closed.toLowerCase()}.`);
          if (me.device && games[room.game].bars(room.code, me.device)) return err('You were removed from that room.');
          const here = asks.filter((a) => a.game === room.game && a.code === room.code);
          if (here.some((a) => a.tab === me.tab || (me.device && a.device === me.device && a.name === me.name))) return err('You already asked. Give them a moment.');
          if (here.filter((a) => a.state === 'waiting').length >= MAX_WAITING) return err('Too many people are asking to join that room. Try again soon.');
          asks.push({ id: id(), tab: me.tab, device: me.device, name: me.name, avatar: me.avatar, game: room.game, code: room.code, state: 'waiting', at: 0, seen: Date.now() });
        } else if (m.t === 'cancel') {
          asks = asks.filter((a) => !(a.tab === me.tab && a.state === 'waiting' && ids.get(`${a.game}|${a.code}`) === m.room));
        } else if (m.t === 'answer') {
          const ask = asks.find((a) => a.id === m.id && a.state === 'waiting');
          if (!ask || !inRoom(me, ask.game, ask.code) || !seatOf(me)!.host) return err('They are no longer asking.');
          ask.state = m.yes === true ? 'yes' : 'no';
          ask.at = Date.now();
        } else if (m.t === 'done') {
          asks = asks.filter((a) => !(a.id === m.id && a.tab === me.tab && a.state === 'yes'));
        }
        send();
      } catch (e) {
        console.error(e);
        socket.emit('err', 'Something went wrong on the server.');
      }
    });
    socket.on('disconnect', () => {
      if (visitors.delete(socket.id)) send();
    });
  });
}
