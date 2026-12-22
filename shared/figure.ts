// The standing figure from the Body chart, as plain outlines to fill in one colour. Every height is drawn to the same
// scale inside the same frame, so a taller code gives a taller figure.
import { colOf, rowOf } from './code.ts';

type Point = [number, number];
const FLOOR = 112;
/** Frames for the front view alone, and with the side view next to it. */
export const FIGURE_BOX = { front: [20, 8, 104, 108], both: [24, 8, 172, 108] } as const;

const f = (v: number) => +v.toFixed(2);
/** A closed curve that passes through every point. */
function curve(p: Point[]) {
  const n = p.length;
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [p[(i + n - 1) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]];
    // handles no longer than a third of their own stretch, so close points next to far ones don't make loops
    const span = Math.hypot(c[0] - b[0], c[1] - b[1]) / 3;
    const pull = (from: Point, to: Point): Point => {
      const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
      return [((to[0] - from[0]) / len) * span, ((to[1] - from[1]) / len) * span];
    };
    const h1 = pull(a, c);
    const h2 = pull(b, e);
    d += `C${f(b[0] + h1[0])} ${f(b[1] + h1[1])} ${f(c[0] - h2[0])} ${f(c[1] - h2[1])} ${f(c[0])} ${f(c[1])}`;
  }
  return d + 'Z';
}

/** Where the legs end, by leg length. */
const CROTCH = [0.4, 0.435, 0.47, 0.505, 0.54];

interface Body {
  build: number;
  shape: number;
  legs: number;
  muscle: number;
  frame: number;
}
/**
 * Proportions are shares of the figure's height. The steps between letters are larger than on the chart's own drawings, so
 * that each letter can be told apart in a small black shape.
 */
function front(cx: number, H: number, { build: B, shape, legs, muscle: M, frame: F }: Body): string[] {
  const limb = [0.72, 0.88, 1.05, 1.28, 1.55][B] * [0.9, 0.95, 1, 1.06, 1.12][F];
  const S = [[1, 1.08, 0.96], [0.87, 0.95, 1.26], [1.22, 1, 0.83], [1.1, 0.74, 1.18], [0.94, 1.45, 1.02]][shape];
  const shoulder = 0.125 * [0.88, 0.95, 1.02, 1.1, 1.2][B] * S[0] * [0.94, 0.98, 1.04, 1.13, 1.24][M] * [0.9, 0.95, 1, 1.06, 1.12][F];
  const waist = 0.085 * [0.74, 0.89, 1.08, 1.36, 1.68][B] * S[1];
  const hip = 0.105 * [0.79, 0.92, 1.05, 1.24, 1.47][B] * S[2] * [0.94, 0.97, 1, 1.04, 1.08][F];
  const crotch = CROTCH[legs];
  const neck = 0.03 * [0.9, 0.98, 1.08, 1.22, 1.38][M] * (0.85 + limb * 0.15);
  const thin = 0.85 + limb * 0.15;
  const knee = 0.029 * (0.35 + limb * 0.65) * [0.97, 1, 1.03, 1.07, 1.12][M] * [0.94, 0.97, 1, 1.04, 1.08][F];
  const calf = knee * 1.14 * [0.93, 0.98, 1.05, 1.12, 1.2][M];
  const ankle = 0.0165 * [0.7, 0.85, 1, 1.2, 1.42][F] * thin;
  const kneeX = Math.max(hip * 0.5, knee + 0.006);
  const ankleX = Math.max(hip * 0.46, ankle + 0.012);
  const yHip = crotch + 0.045;
  const yWaist = crotch + (0.82 - crotch) * 0.45;
  const yKnee = crotch * 0.57;
  const upperArm = 0.024 * limb * [0.86, 0.98, 1.18, 1.48, 1.82][M];
  const foreArm = upperArm * 0.86;
  const wrist = 0.0125 * [0.7, 0.85, 1, 1.22, 1.45][F] * thin;
  // arms hang a little away from the widest part of the body
  const xWrist = Math.max(shoulder + 0.045, hip + 0.045, waist + 0.055) + wrist;
  const xElbow = Math.max(shoulder + 0.012, waist + 0.02 + upperArm, (shoulder + xWrist) / 2);
  const armpit = Math.min(shoulder * 0.86, shoulder + 0.012 - upperArm);
  const chest = Math.max(armpit * 0.97, waist * 0.98);
  // one side from the top of the head to between the legs, all in one line
  const half: Point[] = [
    [0.026, 0.993], [0.044, 0.967], [0.048, 0.937], [0.043, 0.905], [Math.max(0.031, neck * 1.02), 0.882], [neck, 0.866], [neck * (1.02 + 0.12 * M), 0.848],
    [neck + (shoulder - neck) * 0.4, 0.829 + 0.004 * M], [shoulder * 0.82, 0.816], [shoulder + upperArm * 0.12, 0.797],
    [shoulder + upperArm * 0.62, 0.755], [(shoulder + xElbow) / 2 + upperArm * 0.95, 0.695], [xElbow + foreArm * 0.9, 0.635],
    [xElbow + (xWrist - xElbow) * 0.3 + foreArm * 0.98, 0.59], [xWrist + wrist, 0.487], [xWrist + 0.019, 0.455], [xWrist + 0.019, 0.42],
    [xWrist + 0.01, 0.392], [xWrist - 0.002, 0.39], [xWrist - 0.01, 0.42], [xWrist - 0.019, 0.44], [xWrist - wrist, 0.487],
    [xElbow + (xWrist - xElbow) * 0.3 - foreArm * 0.85, 0.585], [xElbow - foreArm * 0.9, 0.64], [(armpit + xElbow) / 2 - upperArm * 0.45, 0.705],
    [armpit, 0.748], [chest, 0.715], [(chest * 0.35 + waist * 0.65), (0.715 + yWaist) / 2], [waist, yWaist], [waist * 0.45 + hip * 0.55, (yWaist + yHip) / 2 + 0.005],
    [hip, yHip], [hip * 0.985, crotch - 0.02], [kneeX * 0.5 + (hip - 0.01) * 0.25 + knee * 1.0 + hip * 0.18, (crotch + yKnee) / 2 + 0.01], [kneeX + knee, yKnee + 0.015],
    [kneeX + knee * 0.96, yKnee - 0.02], [(kneeX * 2 + ankleX) / 3 + calf, yKnee * 0.74], [ankleX + ankle * 1.25, 0.09], [ankleX + ankle, 0.045],
    [ankleX + ankle + 0.013, 0.014], [ankleX + ankle + 0.012, 0.001], [ankleX - 0.006, 0], [ankleX - ankle * 1.15, 0.016], [ankleX - ankle, 0.045],
    [ankleX - ankle * 1.1, 0.09], [(kneeX * 2 + ankleX) / 3 - calf * 0.85, yKnee * 0.72], [kneeX - knee * 0.9, yKnee - 0.02], [kneeX - knee * 0.95, yKnee + 0.02],
    [Math.max(0.004, (kneeX - knee) * 0.45), (crotch + yKnee) / 2 + 0.02], [0.003, crotch - 0.012],
  ];
  const at = (side: number) => ([x, y]: Point): Point => [cx + side * x * H, FLOOR - y * H];
  return [curve([at(1)([0, 1]), ...half.map(at(1)), at(1)([0, crotch]), ...[...half].reverse().map(at(-1))])];
}

/** From the side: belly and seat, plus the build, muscle and leg length seen from the front. */
function side(cx: number, H: number, { build, muscle, legs }: Pick<Body, 'build' | 'muscle' | 'legs'>, belly: number, seat: number): string[] {
  const t = [0.78, 0.91, 1.05, 1.26, 1.5][build];
  const b = [0, 0.018, 0.042, 0.075, 0.115][belly];
  const s = [-0.008, 0.008, 0.026, 0.047, 0.072][seat];
  const strong = [0.94, 0.98, 1.05, 1.15, 1.27][muscle];
  // legs and body share the height differently for each leg length
  const crotch = CROTCH[legs];
  const lift = (y: number) => (y <= 0.47 ? (y * crotch) / 0.47 : y < 0.82 ? crotch + ((y - 0.47) * (0.82 - crotch)) / 0.35 : y);
  // facing right, all in one line from the top of the head down the front and back up behind
  const body: Point[] = [
    [0.008, 1], [0.035, 0.99], [0.05, 0.965], [0.05, 0.945], [0.061, 0.925], [0.052, 0.914], [0.05, 0.89], [0.04, 0.877], [0.022, 0.87], [0.026, 0.845],
    [0.05 * t * strong, 0.805], [0.07 * t * strong, 0.755], [0.069 * t * strong + b * 0.2, 0.71], [0.06 * t + b * 0.65, 0.655], [0.055 * t + b, 0.6], [0.053 * t + b * 0.9, 0.555],
    [0.05 * t + b * 0.4, 0.512], [0.052 * t, 0.47], [0.054 * t, 0.41], [0.044 * t * strong, 0.32], [0.038 * t, 0.275], [0.03 * t, 0.235], [0.026 * t, 0.16],
    [0.02, 0.07], [0.034, 0.042], [0.078, 0.018], [0.09, 0.006], [0.082, 0], [-0.03, 0], [-0.038, 0.014], [-0.027, 0.055], [-0.034 * t, 0.11],
    [-0.048 * t * strong, 0.185], [-0.033 * t, 0.26], [-0.037 * t, 0.3], [-0.052 * t, 0.39], [-0.055 * t - s * 0.35, 0.435], [-0.063 * t - s * 0.85, 0.468],
    [-0.064 * t - s, 0.505], [-0.055 * t - s * 0.62, 0.553], [-0.04 * t, 0.615], [-0.052 * t * strong, 0.69], [-0.064 * t * strong, 0.76], [-0.053 * t * strong, 0.81], [-0.03, 0.845],
    [-0.03, 0.872], [-0.046, 0.9], [-0.053, 0.94], [-0.04, 0.98],
  ];
  return [curve(body.map(([x, y]) => [cx + x * H, FLOOR - lift(y) * H]))];
}

/** Outlines for a Body code of 3 or 4 letters. Letters not picked yet are drawn as average. */
export function figure(letters: (string | null | undefined)[]) {
  const at = (i: number, row: number, col: number) => (letters[i] ? [rowOf(letters[i]!), colOf(letters[i]!)] : [row, col]);
  const [build, tall] = at(0, 2, 2);
  const [shape, legs] = at(1, 0, 2);
  const [muscle, frame] = at(2, 1, 2);
  const both = letters.length > 3;
  const H = [136, 152, 168, 184, 200][tall] * 0.5;
  const paths = front(both ? 74 : 72, H, { build, shape, legs, muscle, frame });
  if (both) paths.push(...side(152, H, { build, muscle, legs }, ...(at(3, 1, 1) as [number, number])));
  return { paths, box: both ? FIGURE_BOX.both : FIGURE_BOX.front };
}

/** The picture for one square of the Body chart: only that square's own feature changes, the rest is average. */
export function bodySquare(grid: number, letter: string) {
  if (grid === 3) return { paths: side(152, 96, { build: 2, muscle: 1, legs: 2 }, rowOf(letter), colOf(letter)), box: [130, 12, 44, 102] };
  const { paths } = figure([null, null, null].map((_, i) => (i === grid ? letter : null)));
  return { paths, box: [47, 12, 50, 102] };
}
