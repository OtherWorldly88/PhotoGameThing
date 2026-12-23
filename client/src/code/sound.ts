import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { CodeView, Mark } from '../../../shared/code.ts';
import { thinkingMusic, type SongName } from './music.ts';

// Every sound is made in the browser from simple tones, so there are no files to load or license.
export type SoundName = 'pick' | 'done' | 'join' | 'chat' | 'send' | 'start' | 'tick' | 'round' | 'yourturn' | 'hurry' | 'win' | 'lose' | Mark;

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
  pick: [{ at: 0, hz: 520, to: 760, len: 0.1, vol: 0.85, wave: 'triangle' }],
  done: [
    { at: 0, hz: 440, len: 0.09, vol: 0.4, wave: 'triangle' },
    { at: 0.07, hz: 660, len: 0.12, vol: 0.4, wave: 'triangle' },
  ],
  join: [
    { at: 0, hz: 392, len: 0.1, vol: 0.35 },
    { at: 0.09, hz: 523, len: 0.16, vol: 0.35 },
  ],
  chat: [
    { at: 0, hz: 1175, len: 0.09, vol: 0.5 },
    { at: 0.08, hz: 1568, len: 0.2, vol: 0.45 },
  ],
  send: [{ at: 0, hz: 880, to: 1320, len: 0.09, vol: 0.4, wave: 'triangle' }],
  start: [
    { at: 0, hz: 262, len: 0.16, vol: 0.4, wave: 'triangle' },
    { at: 0.13, hz: 392, len: 0.16, vol: 0.4, wave: 'triangle' },
    { at: 0.26, hz: 523, len: 0.32, vol: 0.45, wave: 'triangle' },
  ],
  tick: [{ at: 0, hz: 1000, len: 0.045, vol: 0.45, wave: 'square' }],
  hurry: [{ at: 0, hz: 1400, len: 0.07, vol: 0.55, wave: 'square' }],
  // a two-note bell: time's up, here come the clues
  round: [
    { at: 0, hz: 784, len: 0.3, vol: 0.5, wave: 'triangle' },
    { at: 0.16, hz: 587, len: 0.4, vol: 0.5, wave: 'triangle' },
  ],
  // a short horn call: it's your turn
  yourturn: [
    { at: 0, hz: 392, len: 0.16, vol: 0.6, wave: 'triangle' },
    { at: 0.15, hz: 523, len: 0.16, vol: 0.6, wave: 'triangle' },
    { at: 0.3, hz: 784, len: 0.5, vol: 0.65, wave: 'triangle' },
    { at: 0.3, hz: 392, len: 0.5, vol: 0.14, wave: 'sawtooth' },
  ],
  hit: [
    { at: 0, hz: 659, len: 0.2, vol: 0.55, wave: 'triangle' },
    { at: 0.04, hz: 988, len: 0.28, vol: 0.45 },
  ],
  near: [{ at: 0, hz: 440, len: 0.2, vol: 0.85, wave: 'triangle' }],
  miss: [
    { at: 0, hz: 165, to: 104, len: 0.22, vol: 0.95, wave: 'triangle' },
    { at: 0, hz: 110, to: 82, len: 0.18, vol: 0.12, wave: 'sawtooth' },
  ],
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

/** When each letter's clue turns over at the end of a round, in seconds. Long codes go faster, so none drags on. */
export const revealAt = (i: number, letters: number) => 0.5 + i * Math.min(0.24, 1.8 / letters);

/** Put one sound on an audio graph, `delay` seconds from now. `pitch` 2 is an octave up. */
export function schedule(ctx: BaseAudioContext, out: AudioNode, name: SoundName, delay = 0, pitch = 1) {
  for (const n of SOUNDS[name]) {
    const t = ctx.currentTime + delay + n.at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = n.wave ?? 'sine';
    osc.frequency.setValueAtTime(n.hz * pitch, t);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to * pitch, t + n.len);
    // a short fade at both ends, so nothing clicks
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(n.vol, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + n.len + 0.02);
  }
}

/** A yes/no choice this browser remembers. */
function remembered(key: string) {
  let on = true;
  try {
    on = localStorage.getItem(key) !== 'off';
  } catch {
    /* private browsing: it starts on each time */
  }
  const listeners = new Set<() => void>();
  return {
    get: () => on,
    set(v: boolean) {
      on = v;
      try {
        localStorage.setItem(key, v ? 'on' : 'off');
      } catch {
        /* not remembered, still applies now */
      }
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}
const sound = remembered('crack-sound');
const music = remembered('crack-music');
export const setSound = sound.set;
export const setMusic = music.set;
export const useSoundOn = () => useSyncExternalStore(sound.subscribe, sound.get);
export const useMusicOn = () => useSyncExternalStore(music.subscribe, music.get);

const MUSIC_LEVEL = 0.32;
let audio: { ctx: AudioContext; out: AudioNode; music: GainNode } | null = null;
const tunes = new Map<SongName, Promise<AudioBuffer>>();
let song: SongName = 'quiz';
let playingSong: SongName | null = null;
const tuneFor = (ctx: BaseAudioContext, name: SongName) => {
  if (!tunes.has(name)) tunes.set(name, thinkingMusic(ctx.sampleRate, name));
  return tunes.get(name)!;
};
let playing: AudioBufferSourceNode | null = null;
let wanted = false;
let gameOn = false;
let audition = false;
/** Lets the host hear the chosen song while setting up, even with their own music switched off. */
export function auditionMusic(on: boolean, name: SongName) {
  audition = on;
  song = name;
  wanted = audition || gameOn;
  wake();
}

/** Browsers only allow sound after a tap or key press, so the audio starts there. */
function wake() {
  if (!audio) {
    if (typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    // evens out moments when several sounds land together, so they can be loud without crackling
    const out = ctx.createDynamicsCompressor();
    out.connect(ctx.destination);
    const quiet = ctx.createGain();
    quiet.gain.value = 0;
    quiet.connect(ctx.destination);
    audio = { ctx, out, music: quiet };
    if (music.get()) void tuneFor(ctx, song); // ready before the first round
  }
  if (audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {});
  void tuneIn();
}
window.addEventListener('pointerdown', wake);
window.addEventListener('keydown', wake);

export function play(name: SoundName, delay = 0, pitch = 1) {
  // while the browser holds audio back, skip the sound rather than let old ones pile up
  if (sound.get() && audio?.ctx.state === 'running') schedule(audio.ctx, audio.out, name, delay, pitch);
}

/** Starts or fades out the thinking music, to match what is wanted now. */
async function tuneIn() {
  if (!audio) return;
  const { ctx, music: level } = audio;
  if (!wanted) {
    level.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    playing?.stop(ctx.currentTime + 0.8);
    playing = null;
    return;
  }
  if (playing && playingSong !== song) {
    // the host chose another song
    playing.stop(ctx.currentTime + 0.3);
    playing = null;
  }
  if (playing) return;
  const name = song;
  const buffer = await tuneFor(ctx, name);
  if (!wanted || playing || name !== song) return;
  playingSong = name;
  playing = ctx.createBufferSource();
  playing.buffer = buffer;
  playing.loop = true;
  playing.connect(level);
  playing.start();
  level.gain.cancelScheduledValues(ctx.currentTime);
  level.gain.setTargetAtTime(MUSIC_LEVEL, ctx.currentTime, 0.3);
}
/** Turns the music down while the clues are read out. */
function hush(seconds: number) {
  if (!audio || !playing) return;
  const { ctx, music: level } = audio;
  level.gain.cancelScheduledValues(ctx.currentTime);
  level.gain.setTargetAtTime(MUSIC_LEVEL * 0.15, ctx.currentTime, 0.05);
  level.gain.setTargetAtTime(MUSIC_LEVEL, ctx.currentTime + seconds, 0.3);
}
/** The thinking music plays through the guessing rounds, and stops for the ending or when this player leaves. */
export function useThinkingMusic(on: boolean, name: SongName = 'quiz') {
  const allowed = useMusicOn();
  useEffect(() => {
    song = name;
    gameOn = on && allowed;
    wanted = gameOn || audition;
    void tuneIn();
    return () => {
      gameOn = false;
      wanted = audition;
      void tuneIn();
    };
  }, [on, allowed, name]);
}

/** Plays what changed since the last update from the server. */
export function useGameSounds(view: CodeView) {
  const last = useRef(view);
  useEffect(() => {
    const was = last.current;
    last.current = view;
    if (was === view || was.code !== view.code) return;
    if (view.phase === 'play' && was.phase !== 'play' && !view.guesses.length) return play('start');
    if (view.guesses.length > was.guesses.length) {
      // a bell, then one note per letter as its tile turns over. Each right letter sounds higher than the one before.
      const marks = view.guesses[view.guesses.length - 1].marks;
      const end = revealAt(marks.length, marks.length) + 0.2;
      hush(end);
      play('round');
      let right = 0;
      marks.forEach((m, i) => play(m, revealAt(i, marks.length), m === 'hit' ? 2 ** (Math.min(right++, 7) / 6) : 1));
      if (view.phase === 'over') play(view.won ? 'win' : 'lose', end);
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
