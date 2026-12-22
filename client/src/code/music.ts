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

/** Draws the tune once into a buffer that loops without a gap: played twice, keeping the second time, so last notes ring over the join. */
export async function thinkingMusic(rate: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.round(LOOP_SECONDS * 2 * rate), rate);
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 2600;
  soft.connect(ctx.destination);
  for (let bar = 0; bar < BARS * 2; bar++) {
    const start = bar * 4 * BEAT;
    const { bass, chord } = HARMONY[bar % BARS];
    pluck(ctx, soft, start, bass[0], 0.55, 0.34, 'triangle');
    pluck(ctx, soft, start + 2 * BEAT, bass[1], 0.55, 0.3, 'triangle');
    for (const beat of [1, 3]) for (const note of chord) pluck(ctx, soft, start + beat * BEAT, note, 0.16, 0.07, 'triangle');
    for (const [beat, note] of TUNE[bar % BARS]) {
      pluck(ctx, soft, start + beat * BEAT, note, 0.42, 0.2, 'triangle');
      pluck(ctx, soft, start + beat * BEAT, note + 12, 0.2, 0.05, 'sine');
    }
  }
  const both = await ctx.startRendering();
  const half = Math.round(LOOP_SECONDS * rate);
  const loop = ctx.createBuffer(1, half, rate);
  loop.copyToChannel(both.getChannelData(0).slice(half, half * 2), 0);
  return loop;
}
