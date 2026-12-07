import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { ClientMsg, GameView } from '../../shared/types.ts';

// Each browser tab is its own seat, so you can test with several tabs.
const KEY = 'bcd-seat';
export interface Seat {
  code: string;
  token: string;
  role: 'host' | 'player';
}

let socket: Socket | null = null;
let state: GameView | null = null;
let error: { text: string; at: number } | null = null;
let kicked = false;
let lost = false;
let skew = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function getSeat(): Seat | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}
export function leaveSeat() {
  sessionStorage.removeItem(KEY);
  // drop the old connection so the old party's updates stop arriving
  socket?.disconnect();
  socket = null;
  state = null;
  connect();
  emit();
}

function connect() {
  if (socket) return socket;
  socket = io({ transports: ['websocket', 'polling'] });
  socket.on('connect', () => {
    const seat = getSeat();
    if (seat) socket!.emit('msg', { t: 'resume', code: seat.code, token: seat.token } satisfies ClientMsg);
  });
  // The free host puts the server to sleep after 15 quiet minutes, which would end the party for everyone. A small
  // request every few minutes from each open tab keeps it awake for as long as anyone is at a party.
  setInterval(() => {
    if (getSeat()) fetch('/?awake=' + Date.now(), { method: 'HEAD', cache: 'no-store' }).catch(() => {});
  }, 4 * 60_000);
  socket.on('joined', (j: Seat) => {
    sessionStorage.setItem(KEY, JSON.stringify(j));
    kicked = false;
    lost = false;
  });
  socket.on('resumeFailed', () => {
    sessionStorage.removeItem(KEY);
    lost = !!state;
    state = null;
    emit();
  });
  socket.on('kicked', () => {
    sessionStorage.removeItem(KEY);
    state = null;
    kicked = true;
    emit();
  });
  socket.on('state', (v: GameView) => {
    skew = v.serverNow - Date.now();
    state = v;
    emit();
  });
  socket.on('err', (text: string) => {
    error = { text, at: Date.now() };
    emit();
  });
  return socket;
}

/** This browser's own id. A host who removes someone blocks it, so they can't just rejoin. */
function deviceId() {
  try {
    let d = localStorage.getItem('bcd-device');
    if (!d) localStorage.setItem('bcd-device', (d = Math.random().toString(36).slice(2) + Date.now().toString(36)));
    return d;
  } catch {
    return undefined;
  }
}

export function send(m: ClientMsg) {
  if (m.t === 'joinGame' || m.t === 'soloGame' || m.t === 'partyGame') m = { ...m, device: deviceId() };
  connect().emit('msg', m);
}

export function useGame() {
  const [, force] = useState(0);
  useEffect(() => {
    connect();
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { view: state, error, kicked, lost, clearError: () => ((error = null), emit()) };
}

/** Server clock offset, so countdowns match across devices. */
export function useNow(every = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now + (Math.abs(skew) > 1500 ? skew : 0);
}
