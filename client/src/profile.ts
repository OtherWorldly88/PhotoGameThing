import { AVATARS, type Avatar } from '../../shared/types.ts';

/** Who you are across every game in the funhouse: picked once at the front door, remembered on this device. */
export interface Profile {
  name: string;
  avatar: Avatar;
}
const KEY = 'funhouse-profile';
const ADULT = 'funhouse-adult';

export function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (p && typeof p.name === 'string' && AVATARS.includes(p.avatar)) return { name: p.name.slice(0, 18), avatar: p.avatar };
  } catch {
    /* private mode or a damaged entry: start fresh */
  }
  return { name: '', avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)] };
}
export function saveProfile(p: Profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ name: p.name.trim(), avatar: p.avatar }));
  } catch {
    /* nothing to do */
  }
}
/** The age box is asked again on each visit, but not again when moving between games in the same tab. */
export function isAdult() {
  try {
    return sessionStorage.getItem(ADULT) === '1';
  } catch {
    return false;
  }
}
export function setAdult(v: boolean) {
  try {
    if (v) sessionStorage.setItem(ADULT, '1');
    else sessionStorage.removeItem(ADULT);
  } catch {
    /* nothing to do */
  }
}
export type GameId = 'house' | 'code' | 'strat';
/** Which game a room code belongs to, or null when no room has it. */
export async function whereIs(code: string): Promise<GameId | null> {
  try {
    const r = await fetch(`/where/${encodeURIComponent(code)}`, { cache: 'no-store' });
    return ((await r.json()) as { game: GameId | null }).game;
  } catch {
    return null;
  }
}
/** This browser's own id, the same in every game. A host who removes someone blocks it, so they can't just rejoin. */
export function deviceId() {
  try {
    let d = localStorage.getItem('bcd-device');
    if (!d) localStorage.setItem('bcd-device', (d = Math.random().toString(36).slice(2) + Date.now().toString(36)));
    return d;
  } catch {
    return undefined;
  }
}
const LET_IN = 'funhouse-let-in';
/** A host said yes to this tab, so its next page walks straight into that room. */
export function markLetIn(code: string) {
  sessionStorage.setItem(LET_IN, code);
}
export function takeLetIn(code: string) {
  const yes = sessionStorage.getItem(LET_IN) === code;
  if (yes) sessionStorage.removeItem(LET_IN);
  return yes;
}
