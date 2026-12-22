// @ts-nocheck
// The pictures inside the chart squares. The four classes are the drawing code of the "Anatomy
// code charts" page, kept as it is there so a square looks the same in both places; only `squareArt` below is new.
// Each draw(grid, row, col) returns named SVG paths; 'M0 0' means that part is not drawn.

class BodyArt {
circ(x, y, r, ry) { const q = ry || r; return `M${x - r} ${y}a${r} ${q} 0 1 0 ${2 * r} 0a${r} ${q} 0 1 0 ${-2 * r} 0Z`; }
blank() { return { back: '', body: '', head: '', over: '', ruler: '' }; }
mix(list) { const o = this.blank(); list.forEach((x) => Object.keys(o).forEach((k) => { o[k] += x[k] || ''; })); Object.keys(o).forEach((k) => { if (!o[k]) o[k] = 'M0 0'; }); return o; }
smooth(P) { const f = (v) => +v.toFixed(1), n = P.length, m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = m(P[n - 1], P[0]); let d = `M${f(s[0])} ${f(s[1])}`; for (let i = 0; i < n; i++) { const q = m(P[i], P[(i + 1) % n]); d += `Q${f(P[i][0])} ${f(P[i][1])} ${f(q[0])} ${f(q[1])}`; } return d + 'Z'; }
rule(x, y, u) { let d = `M${x} ${y}V${+(y - 200 * u).toFixed(1)}`; for (let i = 0; i <= 20; i++) d += `M${x} ${+(y - i * 10 * u).toFixed(1)}h${i % 5 ? 2.5 : 5}`; return { ruler: d }; }
front(cx, yF, H, o) {
const B = o.b, MU = o.mu, FR = o.fr, f = (v) => +v.toFixed(1), lim = [0.8, 0.92, 1.05, 1.22, 1.4][B];
const S = [[1, 1.08, 0.97], [0.93, 1, 1.14], [1.12, 1, 0.9], [1.05, 0.85, 1.08], [0.98, 1.3, 1.02]][o.shape];
const sh = 0.125 * [0.92, 0.97, 1.02, 1.08, 1.14][B] * S[0] * [0.97, 1, 1.03, 1.08, 1.13][MU] * [0.93, 0.97, 1, 1.04, 1.08][FR];
const wa = 0.085 * [0.8, 0.92, 1.08, 1.28, 1.5][B] * S[1], hp = 0.105 * [0.85, 0.95, 1.05, 1.2, 1.38][B] * S[2] * [0.96, 0.98, 1, 1.02, 1.05][FR];
const c = [0.43, 0.45, 0.47, 0.49, 0.51][o.lr], yw = c + (0.82 - c) * 0.42, yh = c + (0.82 - c) * 0.1, yk = c * 0.53;
const nw = 0.03 * [0.92, 1, 1.06, 1.16, 1.28][MU] * (0.9 + lim * 0.1), fm = [0.94, 0.97, 1, 1.04, 1.08][FR];
const kw = 0.03 * lim * [0.97, 1, 1.03, 1.07, 1.12][MU] * fm, ca = kw * 1.12 * [0.95, 1, 1.06, 1.14, 1.22][MU], aw = 0.017 * [0.8, 0.9, 1, 1.12, 1.25][FR] * (0.85 + lim * 0.15);
const kc = Math.max(hp * 0.46, kw + 0.004), ac = Math.max(hp * 0.4, aw + 0.004);
const R = [[nw, 0.872], [nw, 0.845], [sh * 0.55, 0.823], [sh, 0.8], [sh * 0.97, 0.765], [Math.max(sh * 0.86, wa * 0.98), 0.72], [wa * 1.01, yw + 0.045], [wa, yw], [(wa + hp) / 2 + 0.003, (yw + yh) / 2], [hp, yh], [hp * 0.99, c - 0.03], [kc + kw * 1.35, yk + 0.12], [kc + kw, yk], [kc + ca, yk - 0.1], [ac + aw, 0.06], [ac + aw + 0.004, 0.02], [ac + aw + 0.024, 0], [ac - aw - 0.004, 0], [ac - aw, 0.05], [kc - ca * 0.8, yk - 0.1], [kc - kw, yk], [Math.max(0.006, kc - kw * 1.5), yk + 0.1], [0.008, c - 0.03]];
const pt = (q, v) => [cx + q * v[0] * H, yF - v[1] * H], all = R.map((v) => pt(1, v)).concat([pt(1, [0, c])], R.slice().reverse().map((v) => pt(-1, v)));
const ua = 0.026 * lim * [0.9, 1, 1.1, 1.25, 1.4][MU], wr = 0.0135 * [0.8, 0.9, 1, 1.12, 1.25][FR] * (0.9 + lim * 0.1), xw = Math.max(sh, hp + 0.025, wa + 0.02) + 0.014, xe = (sh + xw) / 2 + 0.006;
const A = [[sh * 0.8, 0.8], [sh, 0.808], [sh + ua * 1.2, 0.775], [xe + ua, 0.63], [xw + wr + 0.003, 0.5], [xw + 0.02, 0.445], [xw + 0.008, 0.39], [xw - 0.013, 0.42], [xw - wr, 0.5], [xe - ua * 0.8, 0.63], [sh * 0.84, 0.72]];
return { back: this.smooth(A.map((v) => pt(1, v))) + this.smooth(A.map((v) => pt(-1, v))), body: this.smooth(all), head: this.circ(cx, f(yF - 0.937 * H), f(0.05 * H), f(0.064 * H)), m: { sh, c, wa, hp, yw, yk, kc, kw } };
}
side(cx, yF, H, o) {
const f = (v) => +v.toFixed(1), t = [0.85, 0.95, 1.05, 1.2, 1.38][o.b], bl = [0, 0.015, 0.035, 0.06, 0.09][o.belly], st = [0, 0.012, 0.025, 0.04, 0.055][o.seat];
const P = [[0.028, 0.872], [0.03, 0.84], [0.06 * t, 0.78], [0.075 * t, 0.72], [0.068 * t + bl * 0.3, 0.69], [0.062 * t + bl * 0.78, 0.64], [0.058 * t + bl, 0.59], [0.055 * t + bl * 0.9, 0.55], [0.052 * t + bl * 0.45, 0.51], [0.05 * t, 0.47], [0.055 * t, 0.4], [0.04 * t, 0.28], [0.034 * t, 0.25], [0.036 * t, 0.14], [0.028, 0.05], [0.085, 0.012], [0.085, 0], [-0.035, 0], [-0.034, 0.05], [-0.05 * t, 0.17], [-0.032 * t, 0.27], [-0.055 * t, 0.4], [-0.06 * t - st * 0.55, 0.44], [-0.066 * t - st, 0.48], [-0.064 * t - st * 0.92, 0.52], [-0.058 * t - st * 0.45, 0.56], [-0.045 * t, 0.62], [-0.07 * t, 0.74], [-0.062 * t, 0.8], [-0.03, 0.845], [-0.028, 0.872]];
const A = [[-0.03 * t, 0.8], [0.02 * t, 0.8], [0.03 * t, 0.7], [0.022, 0.52], [0.026, 0.44], [0.012, 0.39], [-0.008, 0.42], [-0.012, 0.52], [-0.032 * t, 0.7]];
const pt = (v) => [cx + v[0] * H, yF - v[1] * H];
return { body: this.smooth(P.map(pt)), head: this.circ(f(cx + 0.012 * H), f(yF - 0.937 * H), f(0.055 * H), f(0.064 * H)), over: this.smooth(A.map(pt)) };
}
draw(g, r, c) {
const o = { b: 2, shape: 0, lr: 2, mu: 1, fr: 2 };
if (g === 0) return this.mix([this.front(56, 112, [148, 160, 170, 180, 192][c] * 0.5, { ...o, b: r }), this.rule(22, 112, 0.5)]);
if (g === 1) return this.mix([this.front(60, 112, 96, { ...o, shape: r, lr: c })]);
if (g === 2) return this.mix([this.front(60, 112, 96, { ...o, mu: r, fr: c })]);
return this.mix([this.side(60, 112, 96, { b: 2, belly: r, seat: c })]);
}
}

class BreastArt {
circ(x, y, r, ry) { const q = ry || r; return `M${x - r} ${y}a${r} ${q} 0 1 0 ${2 * r} 0a${r} ${q} 0 1 0 ${-2 * r} 0Z`; }
mir(f) { return f(1) + f(-1); }
torso() {
const T = 'M51 -4C51 6 51 10 48 13C42 17 30 17 22 21C13 25 10 34 9 46L6 126H114L111 46C110 34 107 25 98 21C90 17 78 17 72 13C69 10 69 6 69 -4Z';
const gap = this.mir((q) => { const x = (v) => 60 + q * v; return `M${x(35)} 58C${x(33)} 74 ${x(31)} 92 ${x(33)} 126H${x(41)}C${x(40)} 100 ${x(38)} 76 ${x(35)} 58Z`; });
const bones = this.mir((q) => { const x = (v) => 60 + q * v; return `M${x(4)} 23C${x(10)} 18 ${x(20)} 22 ${x(31)} 20M${x(4)} 23C${x(3)} 25 ${x(2)} 26 ${x(1)} 26`; });
return { torso: T, gapfill: gap, bones };
}
one(q, cx, w, top, bot, p) {
const x = (v) => (cx + q * v).toFixed(1), h = bot - top, y = (v) => (top + h * v).toFixed(1);
const lo = `C${x(w)} ${y(p.m + (1 - p.m) * p.k)} ${x(w * p.b + 1)} ${y(1)} ${x(1)} ${y(1)}C${x(-w * p.b)} ${y(1)} ${x(-w)} ${y(p.m + (1 - p.m) * p.k)} ${x(-w)} ${y(p.m)}`;
const start = `M${x(w * p.t)} ${y(0)}C${x(w * (p.t + p.o))} ${y(p.m * 0.35)} ${x(w)} ${y(p.m * 0.6)} ${x(w)} ${y(p.m)}`;
const inner = `C${x(-w)} ${y(p.m - 0.12)} ${x(-w * 0.97)} ${y(p.m - 0.2)} ${x(-w * p.i)} ${y(p.m - 0.3)}`;
return { body: `${start}${lo}${inner}C${x(-w * 0.4)} ${y(0.02)} ${x(w * 0.3)} ${y(-0.06)} ${x(w * p.t)} ${y(0)}Z`, edge: start + lo + inner,
shade: `M${x(w)} ${y(p.m)}${lo}C${x(-w * 0.8)} ${y(p.m + (1 - p.m) * 0.62)} ${x(-w * 0.5)} ${y(0.87)} ${x(0)} ${y(0.88)}C${x(w * 0.45)} ${y(0.88)} ${x(w * 0.82)} ${y(p.m + (1 - p.m) * 0.55)} ${x(w)} ${y(p.m)}Z` };
}
pair(gap, w, top, bot, p) {
const cs = [1, -1].map((q) => [q, 60 + q * (w + gap / 2)]), bs = cs.map(([q, c]) => this.one(q, c, w, top, bot, p));
return { cs, body: bs[0].body + bs[1].body, shade: bs[0].shade + bs[1].shade, edge: bs[0].edge + bs[1].edge };
}
draw(g, r, c) {
const N = 'M0 0', o = { torso: N, gapfill: N, bones: N, body: N, shade: N, edge: N, areola: N, dots: N, ring: N, nip: N, hi: N, dash: N, line: N, ao: 1 };
const put = (x, y, R, n) => { o.areola += this.circ(x, y, R); o.nip += this.circ(x, y, n); o.hi += this.circ(x - n * 0.3, y - n * 0.35, n * 0.3); };
if (g === 0) {
Object.assign(o, this.torso());
const w = [11.5, 14, 17, 20, 23][c] * [1, 0.97, 1.04, 0.84, 1.12][r];
const p = [{ t: 0.86, o: 0.16, m: 0.52, k: 0.56, b: 0.56, i: 0.8 }, { t: 0.52, o: 0.12, m: 0.66, k: 0.56, b: 0.56, i: 0.72 }, { t: 0.3, o: 0.02, m: 0.76, k: 0.6, b: 0.66, i: 0.6 }, { t: 0.8, o: 0.12, m: 0.42, k: 0.42, b: 0.24, i: 0.82 }, { t: 0.98, o: 0.03, m: 0.42, k: 0.56, b: 0.6, i: 0.96 }][r];
const H = w * [1.75, 2.2, 2.15, 2.25, 1.0][r], bot = [65, 70, 76, 83, 91][c] - [2, 0, 0, 1, 9][r];
const P = this.pair([9, 7, 5, 3, 2][c] + (r === 3 ? 5 : 0), w, bot - H, bot, p); Object.assign(o, P);
P.cs.forEach(([q, x]) => put(x + q * w * 0.1, bot - H * [0.38, 0.3, 0.27, 0.2, 0.42][r], 2.6 + w * 0.13, 0.9 + w * 0.05));
} else if (g === 1) {
Object.assign(o, this.torso());
const f = 70, bot = f + [2, 15, 13, 20, 22][r], y = f + [-13, -8, 0, 9, 17][r], w = 17;
const P = this.pair(4, w, 37, bot, { t: [0.84, 0.7, 0.66, 0.56, 0.5][r], o: 0.12, m: [0.55, 0.64, 0.64, 0.7, 0.74][r], k: 0.56, b: 0.58, i: 0.75 }); Object.assign(o, P);
o.dash = `M20 ${f}H100`;
P.cs.forEach(([q, cx]) => {
const dx = [0, 0, 0, q, -q][c], dy = [0, -1, 1, 0, 0][c], x = cx + dx * (c === 4 ? 3 : 7), rx = dx ? 3.8 : 5, ry = dy ? 3.9 : 5, nx = x + dx * 2, ny = y + dy * 2;
o.areola += this.circ(x, y, rx, ry); o.nip += this.circ(nx, ny, 1.9); o.hi += this.circ(nx - 0.6, ny - 0.7, 0.6);
if (c) { const ax = nx + dx * 3.4, ay = ny + dy * 3.4, ex = nx + dx * (c === 4 ? 10 : 12), ey = ny + dy * 12; o.line += `M${ax} ${ay}L${ex} ${ey}M${ex - dx * 3.6 - dy * 3} ${ey - dy * 3.6 - dx * 3}L${ex} ${ey}L${ex - dx * 3.6 + dy * 3} ${ey - dy * 3.6 + dx * 3}`; }
});
} else if (g === 2) {
const R = [7, 10.5, 14, 18.5, 25][r], y = 66, x = 60;
Object.assign(o, this.one(1, 60, 47, 8, 108, { t: 0.8, o: 0.16, m: 0.58, k: 0.56, b: 0.56, i: 0.8 }));
o.areola = this.circ(x, y, R);
const n = [3.6, 3.6, 2.8, 4.4, 6.4][c];
if (R - n > 3) for (let i = 0; i < 11; i++) { const q = i * 0.571 + 0.2, z = n + (R - n) * (i % 2 ? 0.72 : 0.55); o.dots += this.circ(+(x + z * Math.cos(q)).toFixed(1), +(y + z * Math.sin(q)).toFixed(1), 0.55 + R * 0.018); }
if (c === 0) { o.ring = this.circ(x, y, n + 0.6, n * 0.8); o.nip = `M${x - n} ${y}Q${x} ${y - 2.2} ${x + n} ${y}Q${x} ${y + 2.4} ${x - n} ${y}Z`; }
else if (c === 1) o.ring = this.circ(x, y, n) + `M${x - 1.4} ${y}H${x + 1.4}`;
else { o.nip = this.circ(x, y, n); o.hi = this.circ(x - n * 0.32, y - n * 0.36, n * 0.28); o.ring = `M${x - n * 0.9} ${y + n * 0.95}Q${x} ${y + n * 1.75} ${x + n * 0.9} ${y + n * 0.95}`; }
} else {
Object.assign(o, this.torso());
const w = 15.5, y = 64, P = this.pair([0, 4, 9, 14, 20][c], w, 41, 78, { t: 0.84, o: 0.15, m: 0.55, k: 0.56, b: 0.56, i: 0.8 }); Object.assign(o, P);
P.cs.forEach(([q, x]) => {
let d = this.circ(x, y, 6.5);
if (r === 1) d = this.circ(x, y, 4.8, 7.8);
if (r === 2) { d = ''; for (let i = 0; i < 48; i++) { const a = i / 48 * 2 * Math.PI, z = 6.4 + 0.9 * Math.sin(3 * a + 1) + 0.6 * Math.cos(5 * a) + 0.35 * Math.sin(8 * a); d += (i ? 'L' : 'M') + (x + q * z * Math.cos(a)).toFixed(1) + ' ' + (y + z * Math.sin(a)).toFixed(1); } d += 'Z'; }
o.areola += d; o.nip += this.circ(x, y, 1.9); o.hi += this.circ(x - 0.6, y - 0.7, 0.6);
if (r === 3) { o.ring += this.circ(x, y, 6.5) + `M${x - 5.6} ${y + 5.6}Q${x} ${y + 10.4} ${x + 5.6} ${y + 5.6}`; o.hi += `M${x - 4.8} ${y - 1.6}Q${x - 3.6} ${y - 5} ${x} ${y - 5.2}Q${x - 2.6} ${y - 3.8} ${x - 4.8} ${y - 1.6}Z`; }
});
if (r === 4) o.ao = 0.35;
}
return o;
}
prof(r) {
return [
{ prof: 'M5 2C6 9 9 12 16 15C30 20 37 28 37 37C37 49 27 57 7 58C6 62 6 66 6 70', pn: 'M36 34L41 34.5Q42.500 37 41 39.500L36.500 40Z' },
{ prof: 'M5 2C6 10 12 18 22 26C32 34 37 38 37 45C37 54 27 60 7 58C6 62 6 66 6 70', pn: 'M36 42L41 42.500Q42.500 45 41 47.500L36.500 48Z' },
{ prof: 'M5 2C6 12 9 22 18 29C31 36 38 42 37 51C36 61 22 66 13 63C8 61 7 57 7 55C6 60 6 66 6 70', pn: 'M36 47L41 48.500Q42 51 40.500 53.500L35.500 53Z' },
{ prof: 'M5 2C6 12 10 18 17 24L35 38Q38 41 35 44C26 52 16 56 7 57C6 62 6 66 6 70', pn: 'M35 37.500L40.500 39Q42 41 40.500 43.500L35 44.500Z' },
{ prof: 'M5 2C6 10 8 14 12 20C18 28 21 33 21 39C21 48 15 54 7 56C6 61 6 66 6 70', pn: 'M20.500 36L25.500 36.500Q27 39 25.500 41.500L20.500 42Z' }][r];
}
}

class VulvaArt {
circ(x, y, r, ry) { const q = ry || r; return `M${x - r} ${y}a${r} ${q} 0 1 0 ${2 * r} 0a${r} ${q} 0 1 0 ${-2 * r} 0Z`; }
vulva(S, M) {
const f = (v) => +v.toFixed(1), N = 'M0 0', g = [0.5, 1.5, 3, 5, 7.5][M.g];
const o = { crease: '', outer: '', shade: '', cleft: N, open: N, inner: '', glans: N, hi: N, hood: N, folds: N };
const edge = (q, v) => `C${f(60 + q * v * 0.9)} 26 ${f(60 + q * v)} 44 ${f(60 + q * v)} 62C${f(60 + q * v)} 82 ${f(60 + q * v * 0.55)} 99 60 101`;
const back = (q, v) => `C${f(60 + q * v * 0.55)} 99 ${f(60 + q * v)} 82 ${f(60 + q * v)} 62C${f(60 + q * v)} 44 ${f(60 + q * v * 0.9)} 26 60 22`;
const a = 23, L = [8, 13, 20, 30, 40][M.hood], v = M.gl, r = [3, 3, 3, 2.2, 4.2][v], hw = f(Math.max(3.4, r * 0.85 + 1.9) + L * 0.03), yb = a + L;
const yg = f(yb + [0, -r * 0.45, 0, r + 0.2, r + 0.2][v]), bend = [2.2, -1, -1.8, -2.2, -2.6][v], top = f(Math.max(yb - 1, v ? yg : 0));
o.hood = `M60 ${a}C${f(60 + hw * 0.9)} ${a + 2} ${f(60 + hw * 1.12)} ${f(a + L * 0.72)} ${f(60 + hw * 0.7)} ${yb}Q60 ${f(yb + bend)} ${f(60 - hw * 0.7)} ${yb}C${f(60 - hw * 1.12)} ${f(a + L * 0.72)} ${f(60 - hw * 0.9)} ${a + 2} 60 ${a}Z`;
if (v) { o.glans = this.circ(60, yg, r); o.hi = this.circ(f(60 - r * 0.3), f(yg + r * 0.35), f(r * 0.25)); }
S.forEach((s, n) => {
const q = n ? -1 : 1, W = [8, 11.5, 15.5, 20, 25][s.W], p = [0, 2.2, 5.5, 9.5, 13.5][s.p];
o.crease += `M${60 + q * 50} 2C${60 + q * 44} 40 ${60 + q * 30} 84 ${60 + q * 14} 118`;
o.outer += `M60 22${edge(q, g + W)}${back(q, g)}Z`;
if (s.W > 0) o.shade += `M60 22${edge(q, g + W)}${back(q, g + W - (W - 6) * 0.3)}Z`;
if (p) {
const y0 = top, y1 = 90 + p * 0.4, amp = [0, 0.05, 0.1, 0.13, 0.26][s.e], fr = [0, 3, 5, 9, 6][s.e], pts = [];
for (let i = 0; i <= 120; i++) {
const t = i / 120, sn = Math.sin(Math.PI * t), b = [Math.pow(sn, 0.3), Math.sin(Math.PI * Math.pow(t, 0.55)), sn, Math.sin(Math.PI * Math.pow(t, 1.8)), Math.pow(sn, 0.3) * (0.7 - 0.3 * Math.cos(4 * Math.PI * t))][s.k];
const wv = s.e === 4 ? 1 + amp * (2 * Math.abs(Math.sin(Math.PI * fr * t)) - 1) : 1 + amp * Math.sin(2 * Math.PI * fr * t + 1);
const base = 0.5 + Math.max(0, g - 1.5) * 0.75 * Math.pow(sn, 0.7), y = f(y0 + (y1 - y0) * t);
pts.push([f(60 + q * (base + p * Math.max(0, b) * wv)), y, f(60 + q * base)]);
}
const d = pts.map((v, i) => (i ? 'L' : 'M') + v[0] + ' ' + v[1]).join('') + pts.slice().reverse().filter((v, i) => i % 6 === 0).map((v) => 'L' + v[2] + ' ' + v[1]).join('');
o.inner += d + 'Z';
}
});
o.cleft = `M60 22${edge(1, g)}${back(-1, g)}Z`;
if (M.g >= 2) o.open = this.circ(60, 80, f(g * 0.42), 4.5);
const col = [['#ecb9ae', '#a8645a', 0.8], ['#e6bca6', '#9c6a55', 0.8], ['#c98a78', '#6b2f25', 0.8], ['#8f5a4c', '#4a2018', 0.8], ['#dba592', '#7a4033', 2.2]][M.col];
o.lipFill = col[0]; o.lipEdge = col[1]; o.lipW = col[2];
return o;
}
draw(g, r, c) {
const S = { W: 2, p: 2, k: 2, e: 0 }, M = { g: 1, hood: 2, gl: 1, col: 2 };
if (g === 0) { S.W = r; S.p = c; }
if (g === 1) { S.p = 3; S.e = r; S.k = c; }
if (g === 2) { M.hood = r; M.gl = c; }
if (g === 3) { M.col = r; M.g = c; }
const o = this.vulva([S, S], M); if (g === 2) o.lipW = o.lipW * 0.7; return o;
}
}

class PenisArt {
circ(x, y, r, ry) { const q = ry || r; return `M${x - r} ${y}a${r} ${q} 0 1 0 ${2 * r} 0a${r} ${q} 0 1 0 ${-2 * r} 0Z`; }
blank() { return { base: '', scro: '', shaft: '', glans: '', fore: '', lines: '', marks: '', ruler: '' }; }
rule(x, y, u) { let d = `M${x} ${y}V${+(y - 20 * u).toFixed(1)}`; for (let i = 0; i <= 20; i++) d += `M${x} ${+(y - i * u).toFixed(1)}h${i % 5 ? 2.5 : 5}`; return { ruler: d }; }
mix(list) { const o = this.blank(); list.forEach((x) => Object.keys(o).forEach((k) => { o[k] += x[k] || ''; })); Object.keys(o).forEach((k) => { if (!o[k]) o[k] = 'M0 0'; }); return o; }
gl(gs, w) { const gw = w * [0.92, 1.0, 1.1, 1.24, 1.36][gs], gh = w * [1.0, 1.0, 0.9, 0.9, 0.85][gs], p = [1.3, 1.6, 2.2, 2.2, 1.5][gs], b = [0.75, 0.65, 0.5, 0.5, 0.6][gs]; return { gw, gh, half: (t) => gw / 2 * Math.pow(Math.max(0, 1 - Math.pow(t, p)), b) }; }
erect(side, x0, y0, len, w, bend, gs) {
const f = (v) => +v.toFixed(1), n = 20, da = bend * Math.PI / 180 / n, ds = len / n, A = [], B = [], o = this.blank();
let x = x0, y = y0, a = (side ? 0 : -90) * Math.PI / 180;
for (let i = 0; i <= n; i++) { const nx = -Math.sin(a) * w / 2, ny = Math.cos(a) * w / 2; A.push(f(x + nx) + ' ' + f(y + ny)); B.push(f(x - nx) + ' ' + f(y - ny)); if (i < n) { a += da; x += Math.cos(a) * ds; y += Math.sin(a) * ds; } }
const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, G = this.gl(gs, w), P = [], Q = [];
for (let i = 0; i <= 14; i++) { const t = i / 14, h = G.half(t), d = t * G.gh; P.push(f(x + ux * d + vx * h) + ' ' + f(y + uy * d + vy * h)); Q.push(f(x + ux * d - vx * h) + ' ' + f(y + uy * d - vy * h)); }
o.shaft = 'M' + A.join('L') + 'L' + B.reverse().join('L') + 'Z';
o.glans = 'M' + P.join('L') + 'L' + Q.reverse().join('L') + 'Z';
o.marks = `M${f(x + ux * (G.gh - 1.2))} ${f(y + uy * (G.gh - 1.2))}L${f(x + ux * (G.gh - 4))} ${f(y + uy * (G.gh - 4))}`;
if (side) { o.scro = this.circ(f(x0 + 7), f(y0 + w / 2 + 9), 9, 11); o.base = `M${f(x0 - 12)} ${f(y0 - 40)}H${f(x0 - 3)}C${f(x0 + 2)} ${f(y0 - 26)} ${f(x0 + 1)} ${f(y0 - 12)} ${x0} ${f(y0 - w / 2 - 1)}V${f(y0 + w / 2 + 1)}C${f(x0 - 1)} ${f(y0 + w / 2 + 14)} ${f(x0 - 4)} ${f(y0 + w / 2 + 24)} ${f(x0 - 6)} ${f(y0 + w / 2 + 31)}H${f(x0 - 12)}Z`; }
else o.base = this.circ(x0, f(y0 + 6), f(w / 2 + 9), 8);
return o;
}
rest(cx, y0, len, w, fs, gs, sc) {
const f = (v) => +v.toFixed(1), o = this.blank(), yC = y0 + len, G = this.gl(gs, w), yT = yC + G.gh, P = [], Q = [];
o.shaft = `M${f(cx - w / 2)} ${f(y0)}V${f(yC)}H${f(cx + w / 2)}V${f(y0)}Z`;
for (let i = 0; i <= 14; i++) { const t = i / 14, h = G.half(t), y = f(yC + t * G.gh); P.push(f(cx - h) + ' ' + y); Q.push(f(cx + h) + ' ' + y); }
o.glans = 'M' + P.join('L') + 'L' + Q.reverse().join('L') + 'Z';
if (fs < 3) o.marks += `M${cx} ${f(yT - 1)}V${f(yT - 4)}`;
if (fs === 0) o.lines += `M${f(cx - w / 2)} ${f(yC - 3)}Q${cx} ${f(yC - 0.5)} ${f(cx + w / 2)} ${f(yC - 3)}`;
if (fs > 0) {
const yE = yC + G.gh * [0, 0.3, 0.55, 1.03, 1.38][fs], L = [], R = [];
for (let i = 0; i <= 30; i++) { const y = y0 + (yE - y0) * i / 30, t = (y - yC) / G.gh, h = t < 0 ? w / 2 + 0.5 : t <= 1 ? Math.max(G.half(t) + 1.1, 3.3) : Math.max(2.4, 3.3 - (t - 1) * 2); L.push(f(cx - h) + ' ' + f(y)); R.push(f(cx + h) + ' ' + f(y)); }
o.fore = 'M' + L.join('L') + `Q${cx} ${f(yE + 2.6)} ` + R.reverse().join('L') + 'Z';
if (fs >= 3) o.marks += this.circ(cx, f(yE + 0.4), 1.5, 0.8);
if (fs === 4) o.lines += `M${f(cx - 1.8)} ${f(yT + 1.5)}V${f(yE - 1)}M${f(cx + 1.8)} ${f(yT + 1.5)}V${f(yE - 1)}`;
}
if (sc) {
const yS = f(y0 + 1), yL = f(yS + sc.drop + sc.dl), yR = f(yS + sc.drop + sc.dr), yM = f(Math.min(yL, yR) - 2.5), k = f(yS + sc.drop * 0.35), yA = f(Math.max(yS + 6, (fs > 2 ? yC + G.gh * 1.4 : yT) + 3));
o.scro = `M${cx - 13} ${yS}C${cx - 21} ${k} ${cx - 25} ${f(yL - 13)} ${cx - 24} ${f(yL - 5)}C${cx - 23} ${f(yL + 5)} ${cx - 6} ${f(yL + 6)} ${cx} ${yM}C${cx + 6} ${f(yR + 6)} ${cx + 23} ${f(yR + 5)} ${cx + 24} ${f(yR - 5)}C${cx + 25} ${f(yR - 13)} ${cx + 21} ${k} ${cx + 13} ${yS}Z`;
if (yM > yA) o.lines += `M${cx} ${yA}V${yM}`;
o.base = this.circ(cx, f(y0 - 3), 27, 8);
}
return o;
}
hang(r, c, k) { return { drop: [16, 22, 29, 37, 46][c] * k, dl: [0, 4, 10, 0, 0][r] * k, dr: [0, 0, 0, 4, 10][r] * k }; }
draw(g, r, c) {
const B = [-48, -20, 0, 20, 48];
if (g === 0) { const w = [13.2, 14.5, 16.3, 18.5, 21.1][r]; return this.mix([this.erect(0, 76, 104, [39.6, 48.4, 58.3, 69.3, 81.4][c] - this.gl(2, w).gh, w, 0, 2), this.rule(30, 104, 4.4)]); }
if (g === 1) return this.mix([this.erect(0, 27, 100, 36, 10, B[c], 2), this.erect(1, 74, 60, 31, 10, B[r], 2)]);
if (g === 2) return this.mix([this.rest(60, 0, 50, 22, r, c, null)]);
return this.mix([this.rest(60, 30, 20, 12, 2, 2, this.hang(r, c, 1))]);
}
}

export type ArtChart = 'body' | 'breast' | 'vulva' | 'penis';
export interface ArtLayer {
  d: string;
  fill?: string;
  fillOpacity?: number;
  stroke?: string;
  strokeWidth?: number;
  dash?: string;
}
export interface ArtLabel {
  x: number;
  y: number;
  size: number;
  text: string;
}
export interface SquareArt {
  /** viewBox */
  box: string;
  layers: ArtLayer[];
  /** ruler numbers, where the square is drawn to scale */
  labels: ArtLabel[];
}

const INK = '#3a2620';
const DARK = '#1b2a30';
/** The gap between arm and body shows the square's own background. */
const PAPER = 'var(--cell-bg, #fff)';
const BOXES: Record<ArtChart, string[]> = {
  body: ['0 2 82 116', '25 6 70 110', '25 6 70 110', '25 6 70 110'],
  breast: ['9 5 102 102', '15 19 90 90', '6 4 108 108', '15 19 90 90'],
  vulva: ['14 16 92 92', '14 16 92 92', '32 18 56 56', '14 16 92 92'],
  penis: ['0 0 120 120', '0 0 120 120', '24 22 72 72', '14 12 92 92'],
};

const body = new BodyArt();
const breast = new BreastArt();
const vulva = new VulvaArt();
const penis = new PenisArt();

function layersOf(chart: ArtChart, grid: number, row: number, col: number): ArtLayer[] {
  if (chart === 'body') {
    const o = body.draw(grid, row, col);
    return [
      { d: o.back, fill: '#ebbba2', stroke: INK, strokeWidth: 1.2 },
      { d: o.body, fill: '#f0c9b2', stroke: INK, strokeWidth: 1.2 },
      { d: o.head, fill: '#f0c9b2', stroke: INK, strokeWidth: 1.2 },
      { d: o.over, fill: '#ebbba2', stroke: INK, strokeWidth: 1.2 },
      { d: o.ruler, stroke: DARK, strokeWidth: 1 },
    ];
  }
  if (chart === 'breast') {
    const o = breast.draw(grid, row, col);
    return [
      { d: o.torso, fill: '#f0c9b2', stroke: INK, strokeWidth: 1.5 },
      { d: o.gapfill, fill: PAPER, stroke: INK, strokeWidth: 1.3 },
      { d: o.bones, stroke: '#b97f66', strokeWidth: 1.3 },
      { d: o.body, fill: '#f6d6c3' },
      { d: o.shade, fill: '#dca68b', fillOpacity: 0.65 },
      { d: o.edge, stroke: INK, strokeWidth: 1.5 },
      { d: o.areola, fill: '#c98270', fillOpacity: o.ao },
      { d: o.dots, fill: '#a9604f' },
      { d: o.ring, stroke: '#8a4638', strokeWidth: 0.9 },
      { d: o.nip, fill: '#9c5041', stroke: '#6b2f25', strokeWidth: 0.7 },
      { d: o.hi, fill: '#e3a898' },
      { d: o.dash, stroke: DARK, strokeWidth: 1.1, dash: '3 3' },
      { d: o.line, stroke: DARK, strokeWidth: 1.7 },
    ];
  }
  if (chart === 'vulva') {
    const o = vulva.draw(grid, row, col);
    // the hood close-up is drawn larger, so its lines are thinner
    const [s1, s2] = grid === 2 ? [0.9, 0.65] : [1.3, 0.9];
    return [
      { d: o.crease, stroke: '#c9957c', strokeWidth: s1 },
      { d: o.outer, fill: '#f6d6c3', stroke: INK, strokeWidth: s1 },
      { d: o.shade, fill: '#dca68b', fillOpacity: 0.6 },
      { d: o.cleft, fill: '#c98876', stroke: INK, strokeWidth: s2 },
      { d: o.open, fill: '#8a4a40' },
      { d: o.inner, fill: o.lipFill, stroke: o.lipEdge, strokeWidth: o.lipW },
      { d: o.glans, fill: '#d98a86', stroke: '#6b2f25', strokeWidth: s2 },
      { d: o.hi, fill: '#f2c4be' },
      { d: o.hood, fill: '#e7b7a2', stroke: INK, strokeWidth: s2 },
      { d: o.folds, stroke: INK, strokeWidth: s2 },
    ];
  }
  const o = penis.draw(grid, row, col);
  return [
    { d: o.scro, fill: '#e3b29a', stroke: INK, strokeWidth: 1.3 },
    { d: o.shaft, fill: '#f4d0bb', stroke: INK, strokeWidth: 1.3 },
    { d: o.glans, fill: '#dda093', stroke: INK, strokeWidth: 1.3 },
    { d: o.fore, fill: '#efc4ae', stroke: INK, strokeWidth: 1.3 },
    { d: o.lines, stroke: '#8a5646', strokeWidth: 0.9 },
    { d: o.marks, fill: '#6b2f25', stroke: '#6b2f25', strokeWidth: 0.9 },
    { d: o.base, fill: '#f0c9b2', stroke: INK, strokeWidth: 1.3 },
    { d: o.ruler, stroke: DARK, strokeWidth: 1 },
  ];
}

/** Height and build, and Length and girth, are drawn against a ruler in centimetres. */
const HEIGHTS: ArtLabel[] = [
  { x: 19, y: 91, size: 11, text: '50' },
  { x: 19, y: 66, size: 11, text: '100' },
  { x: 19, y: 41, size: 11, text: '150' },
];
const RULER: ArtLabel[] = [
  { x: 25, y: 86.5, size: 13, text: '5' },
  { x: 25, y: 64.5, size: 13, text: '10' },
  { x: 25, y: 42.5, size: 13, text: '15' },
  { x: 25, y: 116, size: 10, text: 'cm' },
];

const cache = new Map<string, SquareArt>();
/** The picture for one square: `row` and `col` are 0 to 4. */
export function squareArt(chart: ArtChart, grid: number, row: number, col: number): SquareArt {
  const key = `${chart}${grid}${row}${col}`;
  let art = cache.get(key);
  if (!art) {
    art = {
      box: BOXES[chart][grid],
      layers: layersOf(chart, grid, row, col).filter((l) => l.d && l.d !== 'M0 0'),
      labels: grid !== 0 ? [] : chart === 'penis' ? RULER : chart === 'body' ? HEIGHTS : [],
    };
    cache.set(key, art);
  }
  return art;
}

/** Breast shapes are also shown from the side, next to the row's name. */
export function breastProfile(row: number): { outline: string; nipple: string } {
  const p = breast.prof(row);
  return { outline: p.prof, nipple: p.pn };
}
