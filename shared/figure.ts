// The standing figure from the Body chart, as plain outlines to fill in one colour. Every height is drawn to the same
// scale inside the same frame, so a taller code gives a taller figure.
import { colOf, rowOf } from './code.ts';

type Point = [number, number];
const FLOOR = 112;
/** Frames for the front view alone, and with the side view next to it. */
export const FIGURE_BOX = { front: [20, 8, 104, 108], both: [24, 8, 172, 108] } as const;

const f = (v: number) => +v.toFixed(1);
const circle = (x: number, y: number, rx: number, ry: number) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
/** The chart leaves a sliver between head and shoulders; solid black needs them joined. */
const neckPath = (cx: number, H: number, half: number) => `M${f(cx - half * H)} ${f(FLOOR - 0.9 * H)}h${f(2 * half * H)}v${f(0.075 * H)}h${f(-2 * half * H)}Z`;
/** A closed curve through the midpoints, with the given points as handles. */
function smooth(p: Point[]) {
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const s = mid(p[p.length - 1], p[0]);
  let d = `M${f(s[0])} ${f(s[1])}`;
  p.forEach((v, i) => {
    const q = mid(v, p[(i + 1) % p.length]);
    d += `Q${f(v[0])} ${f(v[1])} ${f(q[0])} ${f(q[1])}`;
  });
  return d + 'Z';
}

interface Body {
  build: number;
  shape: number;
  legs: number;
  muscle: number;
  frame: number;
}
/** Proportions are shares of the figure's height, as in the chart. */
function front(cx: number, H: number, { build: B, shape, legs, muscle: M, frame: F }: Body): string[] {
  const limb = [0.8, 0.92, 1.05, 1.22, 1.4][B];
  const S = [[1, 1.08, 0.97], [0.93, 1, 1.14], [1.12, 1, 0.9], [1.05, 0.85, 1.08], [0.98, 1.3, 1.02]][shape];
  const shoulder = 0.125 * [0.92, 0.97, 1.02, 1.08, 1.14][B] * S[0] * [0.97, 1, 1.03, 1.08, 1.13][M] * [0.93, 0.97, 1, 1.04, 1.08][F];
  const waist = 0.085 * [0.8, 0.92, 1.08, 1.28, 1.5][B] * S[1];
  const hip = 0.105 * [0.85, 0.95, 1.05, 1.2, 1.38][B] * S[2] * [0.96, 0.98, 1, 1.02, 1.05][F];
  const crotch = [0.43, 0.45, 0.47, 0.49, 0.51][legs];
  const yWaist = crotch + (0.82 - crotch) * 0.42;
  const yHip = crotch + (0.82 - crotch) * 0.1;
  const yKnee = crotch * 0.53;
  const neck = 0.03 * [0.92, 1, 1.06, 1.16, 1.28][M] * (0.9 + limb * 0.1);
  const knee = 0.03 * limb * [0.97, 1, 1.03, 1.07, 1.12][M] * [0.94, 0.97, 1, 1.04, 1.08][F];
  const calf = knee * 1.12 * [0.95, 1, 1.06, 1.14, 1.22][M];
  const ankle = 0.017 * [0.8, 0.9, 1, 1.12, 1.25][F] * (0.85 + limb * 0.15);
  const kc = Math.max(hip * 0.46, knee + 0.004);
  const ac = Math.max(hip * 0.4, ankle + 0.004);
  const half: Point[] = [
    [neck, 0.872], [neck, 0.845], [shoulder * 0.55, 0.823], [shoulder, 0.8], [shoulder * 0.97, 0.765],
    [Math.max(shoulder * 0.86, waist * 0.98), 0.72], [waist * 1.01, yWaist + 0.045], [waist, yWaist],
    [(waist + hip) / 2 + 0.003, (yWaist + yHip) / 2], [hip, yHip], [hip * 0.99, crotch - 0.03],
    [kc + knee * 1.35, yKnee + 0.12], [kc + knee, yKnee], [kc + calf, yKnee - 0.1], [ac + ankle, 0.06],
    [ac + ankle + 0.004, 0.02], [ac + ankle + 0.024, 0], [ac - ankle - 0.004, 0], [ac - ankle, 0.05],
    [kc - calf * 0.8, yKnee - 0.1], [kc - knee, yKnee], [Math.max(0.006, kc - knee * 1.5), yKnee + 0.1], [0.008, crotch - 0.03],
  ];
  const at = (side: number) => ([x, y]: Point): Point => [cx + side * x * H, FLOOR - y * H];
  const upperArm = 0.026 * limb * [0.9, 1, 1.1, 1.25, 1.4][M];
  const wrist = 0.0135 * [0.8, 0.9, 1, 1.12, 1.25][F] * (0.9 + limb * 0.1);
  const xWrist = Math.max(shoulder, hip + 0.025, waist + 0.02) + 0.014;
  const xElbow = (shoulder + xWrist) / 2 + 0.006;
  const arm: Point[] = [
    [shoulder * 0.8, 0.8], [shoulder, 0.808], [shoulder + upperArm * 1.2, 0.775], [xElbow + upperArm, 0.63],
    [xWrist + wrist + 0.003, 0.5], [xWrist + 0.02, 0.445], [xWrist + 0.008, 0.39], [xWrist - 0.013, 0.42],
    [xWrist - wrist, 0.5], [xElbow - upperArm * 0.8, 0.63], [shoulder * 0.84, 0.72],
  ];
  const body = [...half.map(at(1)), at(1)([0, crotch]), ...[...half].reverse().map(at(-1))];
  return [smooth(arm.map(at(1))), smooth(arm.map(at(-1))), smooth(body), neckPath(cx, H, neck), circle(cx, FLOOR - 0.937 * H, 0.05 * H, 0.064 * H)];
}

function side(cx: number, H: number, build: number, belly: number, seat: number): string[] {
  const t = [0.85, 0.95, 1.05, 1.2, 1.38][build];
  const b = [0, 0.015, 0.035, 0.06, 0.09][belly];
  const s = [0, 0.012, 0.025, 0.04, 0.055][seat];
  const body: Point[] = [
    [0.028, 0.872], [0.03, 0.84], [0.06 * t, 0.78], [0.075 * t, 0.72], [0.068 * t + b * 0.3, 0.69], [0.062 * t + b * 0.78, 0.64],
    [0.058 * t + b, 0.59], [0.055 * t + b * 0.9, 0.55], [0.052 * t + b * 0.45, 0.51], [0.05 * t, 0.47], [0.055 * t, 0.4],
    [0.04 * t, 0.28], [0.034 * t, 0.25], [0.036 * t, 0.14], [0.028, 0.05], [0.085, 0.012], [0.085, 0], [-0.035, 0], [-0.034, 0.05],
    [-0.05 * t, 0.17], [-0.032 * t, 0.27], [-0.055 * t, 0.4], [-0.06 * t - s * 0.55, 0.44], [-0.066 * t - s, 0.48],
    [-0.064 * t - s * 0.92, 0.52], [-0.058 * t - s * 0.45, 0.56], [-0.045 * t, 0.62], [-0.07 * t, 0.74], [-0.062 * t, 0.8],
    [-0.03, 0.845], [-0.028, 0.872],
  ];
  return [smooth(body.map(([x, y]) => [cx + x * H, FLOOR - y * H])), neckPath(cx, H, 0.027), circle(cx + 0.012 * H, FLOOR - 0.937 * H, 0.055 * H, 0.064 * H)];
}

/** Outlines for a Body code of 3 or 4 letters. Letters not picked yet are drawn as average. */
export function figure(letters: (string | null | undefined)[]) {
  const at = (i: number, row: number, col: number) => (letters[i] ? [rowOf(letters[i]!), colOf(letters[i]!)] : [row, col]);
  const [build, tall] = at(0, 2, 2);
  const [shape, legs] = at(1, 0, 2);
  const [muscle, frame] = at(2, 1, 2);
  const both = letters.length > 3;
  const H = [148, 160, 170, 180, 192][tall] * 0.5;
  const paths = front(both ? 74 : 72, H, { build, shape, legs, muscle, frame });
  if (both) paths.push(...side(152, H, build, ...(at(3, 1, 1) as [number, number])));
  return { paths, box: both ? FIGURE_BOX.both : FIGURE_BOX.front };
}

/** The picture for one square of the Body chart: only that square's own feature changes, the rest is average. */
export function bodySquare(grid: number, letter: string) {
  if (grid === 3) return { paths: side(152, 96, 2, rowOf(letter), colOf(letter)), box: [130, 12, 44, 102] };
  const { paths } = figure([null, null, null].map((_, i) => (i === grid ? letter : null)));
  return { paths, box: [47, 12, 50, 102] };
}
