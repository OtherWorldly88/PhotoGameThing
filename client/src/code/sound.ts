import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { CodeView, Mark } from '../../../shared/code.ts';

// Every sound is made in the browser from simple tones, so there are no files to load or license.
export type SoundName = 'pick' | 'done' | 'join' | 'chat' | 'start' | 'tick' | 'hurry' | 'win' | 'lose' | Mark;

interface Note {
  /** seconds after the sound starts */
  at: number;
  hz: number;
  /** slide to this pitch by the end */
  to?: number;
  len: number;
  vol: number;
  wave?: OscillatorType;
}
const SOUNDS: Record<SoundName, Note[]> = {
  pick: [{ at: 0, hz: 520, to: 640, len: 0.07, vol: 0.35, wave: 'triangle' }],
  done: [
    { at: 0, hz: 440, len: 0.09, vol: 0.4, wave: 'triangle' },
    { at: 0.07, hz: 660, len: 0.12, vol: 0.4, wave: 'triangle' },
  ],
  join: [
    { at: 0, hz: 392, len: 0.1, vol: 0.35 },
    { at: 0.09, hz: 523, len: 0.16, vol: 0.35 },
  ],
  chat: [{ at: 0, hz: 880, to: 780, len: 0.09, vol: 0.22 }],
  start: [
    { at: 0, hz: 262, len: 0.16, vol: 0.4, wave: 'triangle' },
    { at: 0.13, hz: 392, len: 0.16, vol: 0.4, wave: 'triangle' },
    { at: 0.26, hz: 523, len: 0.32, vol: 0.45, wave: 'triangle' },
  ],
  tick: [{ at: 0, hz: 1000, len: 0.035, vol: 0.22, wave: 'square' }],
  hurry: [{ at: 0, hz: 1400, len: 0.06, vol: 0.3, wave: 'square' }],
  hit: [
    { at: 0, hz: 659, len: 0.16, vol: 0.45, wave: 'triangle' },
    { at: 0.04, hz: 988, len: 0.24, vol: 0.4 },
  ],
  near: [{ at: 0, hz: 494, len: 0.16, vol: 0.4, wave: 'triangle' }],
  miss: [{ at: 0, hz: 175, to: 120, len: 0.16, vol: 0.6, wave: 'triangle' }],
  win: [
    ...[523, 659, 784, 1047].map((hz, i) => ({ at: i * 0.12, hz, len: 0.22, vol: 0.45, wave: 'triangle' as const })),
    ...[523, 784, 1047].map((hz) => ({ at: 0.52, hz, len: 0.9, vol: 0.25, wave: 'triangle' as const })),
  ],
  lose: [
    { at: 0, hz: 392, len: 0.24, vol: 0.4, wave: 'triangle' },
    { at: 0.22, hz: 330, len: 0.24, vol: 0.4, wave: 'triangle' },
    { at: 0.44, hz: 262, to: 196, len: 0.6, vol: 0.45, wave: 'triangle' },
  ],
};

/** Put one sound on an audio graph, `delay` seconds from now. */
export function schedule(ctx: BaseAudioContext, out: AudioNode, name: SoundName, delay = 0) {
  for (const n of SOUNDS[name]) {
    const t = ctx.currentTime + delay + n.at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = n.wave ?? 'sine';
    osc.frequency.setValueAtTime(n.hz, t);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t + n.len);
    // a short fade at both ends, so nothing clicks
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(n.vol, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + n.len + 0.02);
  }
}

const KEY = 'crack-sound';
let on = true;
try {
  on = localStorage.getItem(KEY) !== 'off';
} catch {
  /* private browsing: sound starts on each time */
}
const listeners = new Set<() => void>();
let audio: { ctx: AudioContext; out: AudioNode } | null = null;

/** Browsers only allow sound after a tap or key press, so the audio starts there. */
function wake() {
  if (!on) return;
  if (!audio) {
    if (typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    const out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
    audio = { ctx, out };
  }
  if (audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {});
}
window.addEventListener('pointerdown', wake);
window.addEventListener('keydown', wake);

export function play(name: SoundName, delay = 0) {
  // while the browser holds audio back, skip the sound rather than let old ones pile up
  if (on && audio?.ctx.state === 'running') schedule(audio.ctx, audio.out, name, delay);
}
export function setSound(v: boolean) {
  on = v;
  try {
    localStorage.setItem(KEY, v ? 'on' : 'off');
  } catch {
    /* not remembered, still applies now */
  }
  if (v) wake();
  else audio?.ctx.suspend().catch(() => {});
  listeners.forEach((l) => l());
}
export const useSoundOn = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => on,
  );

/** Plays what changed since the last update from the server. */
export function useGameSounds(view: CodeView) {
  const last = useRef(view);
  useEffect(() => {
    const was = last.current;
    last.current = view;
    if (was === view || was.code !== view.code) return;
    if (view.phase === 'play' && was.phase !== 'play' && !view.guesses.length) return play('start');
    if (view.guesses.length > was.guesses.length) {
      // one note per letter, in time with the tiles turning over, then the ending
      const marks = view.guesses[view.guesses.length - 1].marks;
      marks.forEach((m, i) => play(m, i * 0.09));
      if (view.phase === 'over') play(view.won ? 'win' : 'lose', marks.length * 0.09 + 0.3);
      return;
    }
    if (view.phase === 'over' && was.phase === 'play') return play('lose');
    const doneBefore = new Set(was.members.filter((m) => m.voted).map((m) => m.id));
    if (view.members.some((m) => m.voted && !doneBefore.has(m.id))) play('done');
    else if (view.members.length > was.members.length) play('join');
    else {
      const seen = was.chat[was.chat.length - 1]?.id ?? 0;
      if (view.chat.some((c) => c.id > seen && c.by && c.by !== view.you)) play('chat');
    }
  }, [view]);
}
