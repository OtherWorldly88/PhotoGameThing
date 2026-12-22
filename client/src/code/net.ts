import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { CodeMsg, CodeView } from '../../../shared/code.ts';

// Each browser tab is its own seat, so one person can test with several tabs.
const KEY = 'crack-seat';
const TRIED = 'crack-reloaded-for';

let socket: Socket | null = null;
let view: CodeView | null = null;
/** When the round closes, by this device's clock. */
let endsAt: number | null = null;
let notice: string | null = null;
let gone: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function hasSeat() {
  return !!sessionStorage.getItem(KEY);
}

function connect() {
  if (socket) return socket;
  socket = io('/crack', { transports: ['websocket', 'polling'] });
  socket.on('connect', () => {
    const seat = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (seat) socket!.emit('msg', { t: 'resume', ...seat } satisfies CodeMsg);
  });
  // a tab left open through an update would keep running the old game, so it loads the new one, once per version
  socket.on('version', (now: string) => {
    const mine = document.querySelector('script[type=module][src^="/assets/"]')?.getAttribute('src');
    if (!mine || mine === now || sessionStorage.getItem(TRIED) === now) return;
    sessionStorage.setItem(TRIED, now);
    location.reload();
  });
  socket.on('joined', (seat: { code: string; token: string }) => {
    sessionStorage.setItem(KEY, JSON.stringify(seat));
    gone = null;
  });
  socket.on('gone', (why: string) => {
    sessionStorage.removeItem(KEY);
    view = null;
    gone = why;
    emit();
  });
  socket.on('state', (v: CodeView) => {
    if (!hasSeat()) return; // a last update for a room this tab just left
    view = v;
    endsAt = v.endsIn === null ? null : Date.now() + v.endsIn;
    emit();
  });
  socket.on('err', (text: string) => {
    notice = text;
    emit();
  });
  // the free host sleeps after 15 quiet minutes, which would close every room; open tabs keep it awake
  setInterval(() => {
    if (hasSeat()) fetch('/?awake=' + Date.now(), { method: 'HEAD', cache: 'no-store' }).catch(() => {});
  }, 4 * 60_000);
  return socket;
}

/** This browser's own id, shared with the house party, so someone who was removed can't just rejoin. */
function deviceId() {
  try {
    let d = localStorage.getItem('bcd-device');
    if (!d) localStorage.setItem('bcd-device', (d = Math.random().toString(36).slice(2) + Date.now().toString(36)));
    return d;
  } catch {
    return undefined;
  }
}

export function send(m: CodeMsg) {
  if (m.t === 'create' || m.t === 'solo' || m.t === 'join') m = { ...m, device: deviceId() };
  connect().emit('msg', m);
}
export function leave() {
  send({ t: 'leave' });
  sessionStorage.removeItem(KEY);
  view = null;
  emit();
}
export function dismiss() {
  notice = null;
  emit();
}

/** Seconds left to vote, counted on this device from what the server last said. Null when there is no timer. */
export function useSecondsLeft() {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, []);
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

export function useCode() {
  const [, force] = useState(0);
  useEffect(() => {
    connect();
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { view, notice, gone };
}
