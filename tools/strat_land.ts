// Draws the countryside that lies over a Stratehoe picture, as client/public/art/strat_land.webp: node tools/strat_land.ts
// Stand-in art made from shapes and noise, until painted terrain replaces it under the same name.
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const S = 1200;
let seed = 20261222;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const between = (a: number, b: number) => a + rnd() * (b - a);
const f = (n: number) => n.toFixed(1);

const noise = (id: string, freq: string, matrix: string, s = 7) =>
  `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="4" seed="${s}"/><feColorMatrix values="${matrix}"/></filter>`;

/** The road winds from the attackers' side up to the far edge; nothing else grows on it. */
const roadX = (y: number) => 600 + Math.sin(y / 170) * 150 + Math.sin(y / 71) * 30;
const road = Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${f(roadX(i * 30))} ${i * 30}`).join('');
const pond = { x: 235, y: 300, rx: 105, ry: 66 };
const clear = (x: number, y: number, room: number) => Math.abs(x - roadX(y)) > 52 + room && ((x - pond.x) / (pond.rx + room)) ** 2 + ((y - pond.y) / (pond.ry + room)) ** 2 > 1.2;

const tufts: string[] = [];
for (let i = 0; i < 1500; i++) {
  const [x, y, h] = [rnd() * S, rnd() * S, between(6, 13)];
  if (!clear(x, y, 0)) continue;
  tufts.push(`<path d="M${f(x)} ${f(y)}q-3 -${f(h * 0.6)} -5 -${f(h)}M${f(x)} ${f(y)}q0 -${f(h * 0.7)} 1 -${f(h * 1.2)}M${f(x)} ${f(y)}q3 -${f(h * 0.6)} 6 -${f(h * 0.9)}" stroke="${['#4f7030', '#86a34c', '#5f8038', '#a5b862'][Math.floor(rnd() * 4)]}"/>`);
}
const flowers: string[] = [];
for (let i = 0; i < 170; i++) {
  const [x, y] = [rnd() * S, rnd() * S];
  if (clear(x, y, 6)) flowers.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(between(2, 3.4))}" fill="${['#f7ecc9', '#e9b949', '#d98a8f', '#c9b2e0'][Math.floor(rnd() * 4)]}"/>`);
}
const stones: string[] = [];
for (let i = 0; i < 46; i++) {
  const [x, y, r] = [rnd() * S, rnd() * S, between(6, 15)];
  if (!clear(x, y, 4)) continue;
  stones.push(`<g transform="translate(${f(x)} ${f(y)})"><ellipse cx="3" cy="${f(r * 0.5)}" rx="${f(r * 1.2)}" ry="${f(r * 0.5)}" fill="#26331a" opacity=".35"/><path d="M${f(-r)} ${f(r * 0.4)}Q${f(-r)} ${f(-r * 0.7)} 0 ${f(-r * 0.8)}Q${f(r)} ${f(-r * 0.6)} ${f(r)} ${f(r * 0.4)}Z" fill="#a39c8b" stroke="#574f43" stroke-width="2"/><path d="M${f(-r * 0.6)} ${f(-r * 0.2)}Q${f(-r * 0.2)} ${f(-r * 0.7)} ${f(r * 0.3)} ${f(-r * 0.5)}" stroke="#cfc8b6" stroke-width="2.5" fill="none"/></g>`);
}
/** A round tree seen from above and a little to the south, lit from the top left. */
const tree = (x: number, y: number, r: number) => {
  const [dark, mid, light] = rnd() < 0.25 ? ['#7c5a22', '#a87f30', '#cfa848'] : ['#2f4f27', '#46713a', '#6f9a4d'];
  const blob = (cx: number, cy: number, br: number, fill: string) => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(br)}" fill="${fill}"/>`;
  const crown = Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * 6.283) * r * 0.62, Math.sin((i / 8) * 6.283) * r * 0.56]);
  return `<g transform="translate(${f(x)} ${f(y)})"><ellipse cx="${f(r * 0.3)}" cy="${f(r * 0.75)}" rx="${f(r * 1.1)}" ry="${f(r * 0.55)}" fill="#1c2814" opacity=".4"/>
    <g stroke="#22351b" stroke-width="5">${crown.map(([a, b]) => blob(a, b, r * 0.46, dark)).join('')}</g>${crown.map(([a, b]) => blob(a, b, r * 0.45, dark)).join('')}
    ${blob(-r * 0.12, -r * 0.14, r * 0.68, mid)}${Array.from({ length: 7 }, () => blob(-r * 0.25 + between(-0.35, 0.35) * r, -r * 0.3 + between(-0.3, 0.3) * r, between(0.1, 0.22) * r, light)).join('')}</g>`;
};
const trees: { x: number; y: number; r: number }[] = [];
for (const [cx, cy, n, spread] of [[1010, 190, 15, 150], [150, 700, 12, 125], [1050, 760, 11, 120], [420, 90, 8, 100], [330, 1060, 8, 100], [880, 1080, 5, 80], [860, 470, 5, 70]])
  for (let i = 0, tries = 0; i < n && tries < 400; tries++) {
    const t = { x: cx + between(-1, 1) * spread, y: cy + between(-1, 1) * spread, r: between(26, 42) };
    if (!clear(t.x, t.y, t.r) || trees.some((o) => Math.hypot(o.x - t.x, o.y - t.y) < (o.r + t.r) * 0.72)) continue;
    trees.push(t);
    i++;
  }
trees.sort((a, b) => a.y - b.y);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
<defs>
  ${noise('patches', '0.004', '0 0 0 0 0.24  0 0 0 0 0.36  0 0 0 0 0.13  1.9 0 0 0 -0.75')}
  ${noise('sun', '0.006', '0 0 0 0 0.80  0 0 0 0 0.78  0 0 0 0 0.42  0 2 0 0 -0.95', 21)}
  ${noise('grain', '0.09', '0 0 0 0 0.12  0 0 0 0 0.17  0 0 0 0 0.05  0 0 1.4 0 -0.52', 4)}
  <filter id="rough"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="5"/><feDisplacementMap in="SourceGraphic" scale="26"/></filter>
</defs>
<rect width="${S}" height="${S}" fill="#7a9a48"/>
<rect width="${S}" height="${S}" filter="url(#patches)"/><rect width="${S}" height="${S}" filter="url(#sun)"/>
<g filter="url(#rough)" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <path d="${road}" stroke="#5d6b34" stroke-width="104"/><path d="${road}" stroke="#a5824f" stroke-width="84"/><path d="${road}" stroke="#c6a267" stroke-width="62"/>
  <path d="${road}" stroke="#a88552" stroke-width="5" transform="translate(-15 0)"/><path d="${road}" stroke="#a88552" stroke-width="5" transform="translate(16 0)"/>
  <ellipse cx="${pond.x}" cy="${pond.y}" rx="${pond.rx + 14}" ry="${pond.ry + 13}" fill="#a88f58"/><ellipse cx="${pond.x}" cy="${pond.y}" rx="${pond.rx}" ry="${pond.ry}" fill="#3f7f8d"/>
  <ellipse cx="${pond.x - 10}" cy="${pond.y - 10}" rx="${pond.rx * 0.75}" ry="${pond.ry * 0.62}" fill="#5fa3a8"/>
</g>
<path d="M190 285q22 -9 44 0M245 312q20 -8 40 0M205 330q14 -6 28 0" stroke="#d5ecdf" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>
<rect width="${S}" height="${S}" filter="url(#grain)" opacity=".55"/>
<g fill="none" stroke-width="2" stroke-linecap="round" opacity=".8">${tufts.join('')}</g>
${flowers.join('')}${stones.join('')}${trees.map((t) => tree(t.x, t.y, t.r)).join('')}
</svg>`;
await sharp(Buffer.from(svg)).webp({ quality: 80 }).toFile(fileURLToPath(new URL('../client/public/art/strat_land.webp', import.meta.url)));
