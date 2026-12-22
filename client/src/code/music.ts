// The thinking music for the guessing rounds: an original eight-bar tune, played by the browser from simple tones.
const BEAT = 0.5; // 120 beats a minute
const BARS = 8;
export const LOOP_SECONDS = BARS * 4 * BEAT;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** One line per bar: [beat, note]. */
const TUNE: [number, number][][] = [
  [[0, 71], [0.5, 74], [1.5, 71], [2.5, 67], [3, 69]],
  [[0, 71], [1, 67], [2.5, 64], [3, 66]],
  [[0, 67], [0.5, 69], [1.5, 72], [2.5, 76], [3, 74]],
  [[0, 72], [1, 69], [2, 66]],
  [[0, 71], [0.5, 74], [1.5, 79], [2.5, 74], [3, 71]],
  [[0, 75], [1, 71], [2.5, 78], [3, 75]],
  [[0, 76], [0.5, 79], [1.5, 76], [2.5, 72], [3, 69]],
  [[0, 66], [1, 69], [2, 74]],
];
/** Bass on beats 1 and 3, and the chord plucked on 2 and 4. */
const HARMONY: { bass: [number, number]; chord: number[] }[] = [
  { bass: [43, 50], chord: [59, 62, 67] },
  { bass: [40, 47], chord: [59, 64, 67] },
  { bass: [45, 52], chord: [60, 64, 69] },
  { bass: [38, 45], chord: [60, 66, 69] },
  { bass: [43, 50], chord: [59, 62, 67] },
  { bass: [47, 42], chord: [59, 63, 69] },
  { bass: [48, 43], chord: [60, 64, 67] },
  { bass: [50, 45], chord: [60, 66, 69] },
];

function pluck(ctx: BaseAudioContext, out: AudioNode, at: number, midi: number, len: number, vol: number, wave: OscillatorType) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.value = hz(midi);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + len + 0.02);
}

/** A drum hit: a tone that drops fast in pitch. */
function thump(ctx: BaseAudioContext, out: AudioNode, at: number, from: number, to: number, len: number, vol: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + len);
  gain.gain.setValueAtTime(vol, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + len + 0.02);
}
/** A short burst of hiss, for hi-hats and snares. */
function hiss(ctx: BaseAudioContext, out: AudioNode, at: number, len: number, vol: number, from: number) {
  const buffer = ctx.createBuffer(1, Math.ceil(len * ctx.sampleRate), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // the same hiss every time, so the loop is identical on every run
  let seed = 12345;
  for (let i = 0; i < data.length; i++) data[i] = (((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1) * (1 - i / data.length) ** 2;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const high = ctx.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = from;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(high).connect(gain).connect(out);
  src.start(at);
}

interface Song {
  /** seconds per beat */
  beat: number;
  bars: number;
  /** how bright the whole song is */
  cutoff: number;
  /** turns a busier song down so they all sound about as loud */
  level: number;
  /** draws one bar, four beats long, starting at `start` */
  bar: (ctx: BaseAudioContext, out: AudioNode, start: number, bar: number, beat: number) => void;
}

const QUIZ: Song = {
  beat: BEAT,
  bars: BARS,
  cutoff: 2600,
  level: 1,
  bar(ctx, out, start, bar, beat) {
    const { bass, chord } = HARMONY[bar];
    pluck(ctx, out, start, bass[0], 0.55, 0.34, 'triangle');
    pluck(ctx, out, start + 2 * beat, bass[1], 0.55, 0.3, 'triangle');
    for (const b of [1, 3]) for (const note of chord) pluck(ctx, out, start + b * beat, note, 0.16, 0.07, 'triangle');
    for (const [b, note] of TUNE[bar]) {
      pluck(ctx, out, start + b * beat, note, 0.42, 0.2, 'triangle');
      pluck(ctx, out, start + b * beat, note + 12, 0.2, 0.05, 'sine');
    }
  },
};

/** Slow and low, in a minor key: a drone, a plodding bass and a few lonely notes with long tails. */
const DUNGEON_ROOTS = [45, 45, 41, 43, 45, 45, 48, 44];
const DUNGEON_TUNE: [number, number][][] = [
  [[0, 69], [1.5, 72], [3, 71]],
  [[0, 69], [2, 64]],
  [[0, 65], [1.5, 69], [3, 72]],
  [[0, 71], [2, 67]],
  [[0, 76], [1.5, 72], [3, 69]],
  [[0, 71], [1, 72], [2, 69]],
  [[0, 67], [1.5, 72], [3, 76]],
  [[0, 75], [2, 71]],
];
const DUNGEON: Song = {
  beat: 60 / 84,
  bars: 8,
  cutoff: 1500,
  level: 0.62,
  bar(ctx, out, start, bar, beat) {
    const root = DUNGEON_ROOTS[bar];
    pluck(ctx, out, start, root - 12, beat * 4, 0.3, 'sawtooth');
    pluck(ctx, out, start, root, beat * 4, 0.12, 'triangle');
    for (const b of [0, 1.5, 2, 3.5]) pluck(ctx, out, start + b * beat, root + (b === 2 ? 7 : 0), 0.5, 0.22, 'triangle');
    thump(ctx, out, start, 70, 38, 0.5, 0.5);
    thump(ctx, out, start + 2.5 * beat, 60, 36, 0.4, 0.3);
    for (const [b, note] of DUNGEON_TUNE[bar]) {
      pluck(ctx, out, start + b * beat, note, 1.4, 0.2, 'sine');
      pluck(ctx, out, start + (b + 0.5) * beat, note, 0.9, 0.06, 'sine'); // an echo
    }
  },
};

/** Four on the floor: kick on every beat, hats between, a bouncing bass and chord stabs. */
const CLUB_CHORDS = [
  [45, 60, 64, 69],
  [45, 60, 64, 69],
  [41, 60, 65, 69],
  [41, 60, 65, 69],
  [36, 60, 64, 67],
  [36, 60, 64, 67],
  [43, 59, 62, 67],
  [43, 59, 62, 68],
];
const CLUB_HOOK: [number, number][][] = [
  [[0.5, 76], [1.5, 76], [2.5, 72], [3.5, 74]],
  [[0.5, 76], [1.5, 72], [3, 69]],
  [[0.5, 77], [1.5, 77], [2.5, 72], [3.5, 74]],
  [[0.5, 77], [1.5, 72], [3, 69]],
  [[0.5, 79], [1.5, 79], [2.5, 76], [3.5, 72]],
  [[0.5, 76], [1.5, 72], [3, 67]],
  [[0.5, 74], [1.5, 74], [2.5, 71], [3.5, 74]],
  [[0.5, 76], [1.5, 74], [2.5, 71], [3.5, 68]],
];
const CLUB: Song = {
  beat: 60 / 122,
  bars: 8,
  cutoff: 5200,
  level: 0.52,
  bar(ctx, out, start, bar, beat) {
    const [root, ...chord] = CLUB_CHORDS[bar];
    for (let b = 0; b < 4; b++) {
      thump(ctx, out, start + b * beat, 150, 45, 0.22, 0.75);
      hiss(ctx, out, start + (b + 0.5) * beat, 0.07, 0.16, 7000);
      pluck(ctx, out, start + (b + 0.5) * beat, root, 0.2, 0.3, 'sawtooth');
      pluck(ctx, out, start + (b + 0.75) * beat, root + 12, 0.1, 0.12, 'sawtooth');
    }
    hiss(ctx, out, start + 1 * beat, 0.14, 0.2, 2000);
    hiss(ctx, out, start + 3 * beat, 0.14, 0.2, 2000);
    for (const b of [0.75, 2.25, 3.25]) for (const note of chord) pluck(ctx, out, start + b * beat, note, 0.18, 0.06, 'sawtooth');
    for (const [b, note] of CLUB_HOOK[bar]) pluck(ctx, out, start + b * beat, note, 0.22, 0.14, 'square');
  },
};

/** Fast and tense: a galloping bass, pounding drums and a climbing minor lead. */
const BOSS_ROOTS = [40, 40, 43, 42, 40, 40, 45, 47];
const BOSS_LEAD: number[][] = [
  [64, 67, 71, 67, 64, 67, 71, 76],
  [75, 71, 67, 71, 75, 71, 67, 64],
  [67, 71, 74, 71, 67, 71, 74, 79],
  [78, 74, 69, 74, 78, 74, 69, 66],
  [64, 67, 71, 76, 79, 76, 71, 67],
  [76, 75, 76, 71, 76, 75, 76, 67],
  [69, 72, 76, 81, 76, 72, 69, 72],
  [71, 75, 78, 83, 78, 75, 71, 75],
];
const BOSS: Song = {
  beat: 60 / 152,
  bars: 8,
  cutoff: 4200,
  level: 0.52,
  bar(ctx, out, start, bar, beat) {
    const root = BOSS_ROOTS[bar];
    for (let i = 0; i < 8; i++) {
      const at = start + (i * beat) / 2;
      // gallop: long, short, short
      pluck(ctx, out, at, root, 0.14, 0.3, 'sawtooth');
      if (i % 2) pluck(ctx, out, at + beat / 4, root, 0.08, 0.22, 'sawtooth');
      pluck(ctx, out, at, BOSS_LEAD[bar][i], 0.16, 0.13, 'square');
      hiss(ctx, out, at, 0.04, 0.08, 8000);
    }
    for (const b of [0, 1.5, 2]) thump(ctx, out, start + b * beat, 160, 42, 0.2, 0.7);
    for (const b of [1, 3]) {
      hiss(ctx, out, start + b * beat, 0.16, 0.3, 1500);
      thump(ctx, out, start + b * beat, 220, 120, 0.1, 0.25);
    }
    if (bar % 4 === 3) for (let i = 0; i < 4; i++) hiss(ctx, out, start + (3 + i / 4) * beat, 0.08, 0.26, 1500);
    pluck(ctx, out, start, root + 24, beat * 4, 0.05, 'sawtooth');
  },
};

const SONGS = { quiz: QUIZ, dungeon: DUNGEON, club: CLUB, boss: BOSS };
export type SongName = keyof typeof SONGS;

/** Draws a song once into a buffer that loops without a gap: played twice, keeping the second time, so last notes ring over the join. */
export async function thinkingMusic(rate: number, name: SongName = 'quiz'): Promise<AudioBuffer> {
  const song = SONGS[name];
  const seconds = song.bars * 4 * song.beat;
  const half = Math.round(seconds * rate);
  const ctx = new OfflineAudioContext(1, half * 2, rate);
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = song.cutoff;
  const level = ctx.createGain();
  level.gain.value = song.level;
  soft.connect(level).connect(ctx.destination);
  // the bar length is taken from the buffer, so the loop point lands exactly on a sample
  const bar = half / rate / song.bars;
  for (let i = 0; i < song.bars * 2; i++) song.bar(ctx, soft, i * bar, i % song.bars, bar / 4);
  const both = await ctx.startRendering();
  const loop = ctx.createBuffer(1, half, rate);
  loop.copyToChannel(both.getChannelData(0).slice(half, half * 2), 0);
  return loop;
}
