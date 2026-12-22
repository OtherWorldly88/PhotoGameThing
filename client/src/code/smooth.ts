type Point = [number, number];

/** Points at even distances along a line, so slow, crowded parts of a stroke don't count for more. */
function spaced(points: Point[], step: number): Point[] {
  const out: Point[] = [points[0]];
  let need = step;
  for (let i = 1; i < points.length; i++) {
    let [x, y] = points[i - 1];
    const [tx, ty] = points[i];
    let left = Math.hypot(tx - x, ty - y);
    while (left >= need) {
      x += ((tx - x) * need) / left;
      y += ((ty - y) * need) / left;
      left -= need;
      need = step;
      out.push([x, y]);
    }
    need -= left;
  }
  return out;
}

/** Average each point with its neighbours. A loop wraps around; an open line keeps its two ends where they are. */
function average(p: Point[], weights: number[], loop: boolean): Point[] {
  const n = p.length;
  const at = (i: number): Point => {
    if (loop) return p[((i % n) + n) % n];
    // past an end, mirror the line through that end
    const end = i < 0 ? p[0] : p[n - 1];
    const inner = i < 0 ? p[Math.min(-i, n - 1)] : p[Math.max(2 * (n - 1) - i, 0)];
    return i >= 0 && i < n ? p[i] : [2 * end[0] - inner[0], 2 * end[1] - inner[1]];
  };
  return p.map((_, i) => {
    let x = p[i][0] * weights[0];
    let y = p[i][1] * weights[0];
    for (let k = 1; k < weights.length; k++) {
      const a = at(i - k);
      const b = at(i + k);
      x += (a[0] + b[0]) * weights[k];
      y += (a[1] + b[1]) * weights[k];
    }
    return [x, y];
  });
}

/** Take the shake out of a hand-drawn line. `amount` is roughly the size of wobble to remove, in the same units as the points. */
export function smooth(points: Point[], amount: number, loop: boolean): Point[] {
  if (amount <= 0 || points.length < 3) return points;
  const step = amount / 3;
  const line = spaced(loop ? [...points, points[0]] : points, step);
  if (!loop) line.push(points[points.length - 1]);
  if (line.length < 4) return points;
  const reach = Math.min(9, Math.floor((line.length - 1) / 2));
  const raw = Array.from({ length: reach + 1 }, (_, k) => Math.exp(-((k / 3) ** 2) / 2));
  const total = raw.reduce((s, v, k) => s + (k ? 2 * v : v), 0);
  const weights = raw.map((v) => v / total);
  // averaging alone pulls curves inwards, so add back what a second pass would lose
  const once = average(line, weights, loop);
  const twice = average(once, weights, loop);
  return once.map(([x, y], i) => [2 * x - twice[i][0], 2 * y - twice[i][1]]);
}
