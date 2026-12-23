// The pieces on the board: busts in a shield for the units, and stonework for the structures. Stand-ins until painted art replaces
// them, all in this one file so only the insides of these components have to change.
import type { ReactNode } from 'react';
import type { Kind, Side } from '../../../shared/strat/types.ts';

const INK = '#2c1d16';
const line = { stroke: INK, strokeWidth: 3.2, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;
const CLOTH: Record<Side, [string, string, string]> = { attacker: ['#b5322e', '#7d1d22', '#e0675a'], defender: ['#2f5fa8', '#1c3b70', '#6d9ad6'] };

const face = (
  <>
    <path d="M37 40q0 -16 13 -16t13 16v8q0 13 -13 13t-13 -13z" fill="#e8b98f" {...line} />
    <path d="M56 28q6 4 6 14v7q0 8 -6 10q3 -14 0 -31z" fill="#c48c62" />
    <circle cx="45" cy="44" r="2" fill={INK} />
    <circle cx="55" cy="44" r="2" fill={INK} />
    <path d="M50 46l-1.5 5h3M46 55q4 2.5 8 0" fill="none" {...line} strokeWidth={1.8} />
  </>
);

/** Shoulders and a cloak in the side's colour. */
const body = ([mid, dark, light]: [string, string, string]) => (
  <>
    <path d="M17 88q0 -25 22 -28h22q22 3 22 28z" fill={mid} {...line} />
    <path d="M64 61q18 5 18 26H66q3 -14 -2 -26z" fill={dark} />
    <path d="M23 80q2 -11 12 -15" fill="none" stroke={light} strokeWidth={3} strokeLinecap="round" />
  </>
);

const FIGURES: Record<Kind, (c: [string, string, string]) => ReactNode> = {
  flag: (c) => (
    <>
      <path d="M20 84q10 -16 30 -14q22 -4 32 14z" fill="#6f8f45" {...line} />
      <path d="M34 80V6" stroke={INK} strokeWidth={9} strokeLinecap="round" />
      <path d="M34 80V6" stroke="#a5672f" strokeWidth={4.5} strokeLinecap="round" />
      <circle cx="34" cy="5" r="5" fill="#f0cf73" {...line} strokeWidth={2.4} />
      <path d="M37 12q14 -7 25 0t25 -1l-9 15l9 16q-13 6 -25 0t-25 1z" fill={c[0]} {...line} />
      <path d="M37 33q14 -6 25 0t21 1l4 8q-13 6 -25 0t-25 1z" fill={c[1]} />
      <path d="M51 34l-1 -12l6 5l5 -8l5 8l6 -5l-1 12z" fill="#f0cf73" {...line} strokeWidth={2} />
    </>
  ),
  scout: (c) => (
    <>
      {body(['#6b7a45', '#46522c', '#97a767'])}
      {face}
      <path d="M50 12q-22 2 -21 32q1 14 8 20q-3 -14 0 -26q6 -9 13 -9t13 9q3 12 0 26q7 -6 8 -20q1 -30 -21 -32z" fill={c[0]} {...line} />
      <path d="M56 14q14 6 13 29q-1 10 -5 16q2 -12 -1 -22q-3 -6 -6 -8z" fill={c[1]} />
      <path d="M36 66q14 9 28 0l3 8q-17 9 -34 0z" fill={c[0]} {...line} />
      <g transform="translate(73 70) rotate(28)">
        <rect x="-5" y="-17" width="10" height="25" rx="2" fill="#b98a45" {...line} />
        <rect x="-7" y="6" width="14" height="8" rx="2" fill="#e5c16e" {...line} />
      </g>
    </>
  ),
  knight: (c) => (
    <>
      <path d="M17 88q0 -25 22 -28h22q22 3 22 28z" fill="#9aa3ab" {...line} />
      <path d="M32 88l5 -26h26l5 26z" fill={c[0]} {...line} />
      <path d="M50 66v18M42 74h16" stroke="#f0cf73" strokeWidth={4.5} strokeLinecap="round" />
      <path d="M18 80q-1 -15 14 -17M82 80q1 -15 -14 -17" fill="none" stroke="#dde3e6" strokeWidth={3} strokeLinecap="round" />
      <path d="M50 15q-20 1 -20 24v17q8 9 20 9t20 -9V39q0 -23 -20 -24z" fill="#b9c2c9" {...line} />
      <path d="M57 17q12 5 12 22v16q-5 6 -12 7z" fill="#7e8890" />
      <path d="M33 40h34M50 40v24" stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <path d="M41 50v6M45 51v7M55 51v7M59 50v6" stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <path d="M49 16q-3 -13 12 -12q17 1 20 17q-12 -8 -20 -4q-6 2 -12 -1z" fill={c[2]} {...line} />
    </>
  ),
  archer: (c) => (
    <>
      <path d="M78 20q14 28 -4 62" fill="none" stroke={INK} strokeWidth={8} strokeLinecap="round" />
      <path d="M78 20q14 28 -4 62" fill="none" stroke="#a5672f" strokeWidth={4} strokeLinecap="round" />
      <path d="M78 20L74 82" stroke="#f3e8cf" strokeWidth={1.6} />
      <g {...line} strokeWidth={2.4}>
        <path d="M24 60L15 30M31 58L25 26" />
        <path d="M15 30l-5 -4l4 -9l6 8zM25 26l-4 -5l5 -8l5 9z" fill={c[2]} />
      </g>
      {body(c)}
      <path d="M22 66L60 88" stroke="#7a4b25" strokeWidth={6} />
      {face}
      <path d="M36 42q-3 -8 2 -14q12 4 26 0q3 6 0 14q4 -2 4 -12q0 -14 -18 -14t-18 14q0 9 4 12z" fill="#8a4b22" {...line} strokeWidth={2.4} />
      <path d="M24 30q8 -19 27 -18q21 1 27 12q-13 0 -21 5q-16 -4 -33 1z" fill="#54733a" {...line} />
      <path d="M58 16q8 -13 20 -12q-4 11 -14 15z" fill={c[2]} {...line} strokeWidth={2.4} />
    </>
  ),
  bomber: (c) => (
    <>
      {body(['#8b5a32', '#5c3719', '#b98352'])}
      <path d="M34 62l-4 26M66 62l4 26" stroke={c[0]} strokeWidth={7} />
      {face}
      <path d="M35 51q0 21 15 21t15 -21q-6 6 -15 3q-9 3 -15 -3z" fill="#b0522a" {...line} strokeWidth={2.4} />
      <path d="M30 37q-1 -22 20 -22t20 22z" fill={c[0]} {...line} />
      <path d="M57 16q12 5 12 20h-9z" fill={c[1]} />
      <path d="M29 38h42" stroke="#5c3719" strokeWidth={6} strokeLinecap="round" />
      <circle cx="42" cy="37" r="7.5" fill="#bfe0df" {...line} />
      <circle cx="58" cy="37" r="7.5" fill="#bfe0df" {...line} />
      <path d="M39 35l3 -3M55 35l3 -3" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" />
      <circle cx="74" cy="74" r="14" fill="#34313a" {...line} />
      <path d="M66 69q3 -5 8 -5" stroke="#8c8894" strokeWidth={3} strokeLinecap="round" fill="none" />
      <path d="M81 62q3 -8 9 -8" fill="none" stroke="#e5c16e" strokeWidth={3} strokeLinecap="round" />
      <path d="M90 47l2 5l5 1l-4 4l1 5l-5 -3l-4 3l1 -5l-4 -4l5 -1z" fill="#f7b731" stroke="#c44d1c" strokeWidth={1.6} />
    </>
  ),
};

/** A unit's portrait. Attackers stand in a round red frame and defenders in a blue shield, so colour is never the only difference. */
export function UnitArt({ kind, side }: { kind: Kind; side: Side }) {
  const c = CLOTH[side];
  const id = `${side}-frame`;
  const frame = side === 'attacker' ? 'M50 4A46 46 0 1 1 49.9 4Z' : 'M6 8Q50 0 94 8V54Q92 82 50 97Q8 82 6 54Z';
  return (
    <svg viewBox="0 0 100 100" className="st-art" aria-hidden="true">
      <defs>
        <clipPath id={id}>
          <path d={frame} />
        </clipPath>
        <radialGradient id={`${id}-bg`} cx=".38" cy=".25" r=".9">
          <stop offset="0" stopColor="#fff3d2" />
          <stop offset="1" stopColor={c[2]} />
        </radialGradient>
      </defs>
      <path d={frame} fill={`url(#${id}-bg)`} />
      <g clipPath={`url(#${id})`}>
        <g transform="translate(0 8)">{FIGURES[kind](c)}</g>
      </g>
      <path d={frame} fill="none" stroke={INK} strokeWidth={8} />
      <path d={frame} fill="none" stroke={c[0]} strokeWidth={4} />
    </svg>
  );
}

const STONE = ['#a9a294', '#979081', '#b8b1a2', '#8c8577'];
/** The walls touching this one, which decide the way it runs. */
export interface Joins {
  up: boolean;
  down: boolean;
  side: boolean;
}
/** A stretch of wall running up and down the board, seen from above with its walkway. It ends in a face if nothing carries it on. */
function WallAlong({ from, to, foot }: { from: number; to: number; foot: boolean }) {
  const end = foot ? 60 : to;
  const every = (gap: number, first: number) => Array.from({ length: 8 }, (_, i) => first + i * gap).filter((y) => y >= from - 1 && y < end - 6);
  return (
    <g>
      <rect x="28" y={from} width="54" height={(foot ? 95 : to) - from} fill="#1b2412" opacity=".4" />
      <rect x="25" y={from} width="50" height={end - from} fill="#6d6659" />
      <rect x="37" y={from} width="26" height={end - from} fill="#a9a294" />
      {every(12.5, 6).map((y) => (
        <path key={y} d={`M37 ${y}h26`} stroke="#7d7668" strokeWidth="1.8" />
      ))}
      <path d={`M25 ${from}V${end}M75 ${from}V${end}`} {...line} />
      {[22, 62].map((x) =>
        every(25, 3).map((y) => (
          <g key={`${x}${y}`}>
            <rect x={x} y={y} width="16" height="16" rx="2" fill="#c4bdae" {...line} strokeWidth={2.6} />
            <path d={`M${x + 3} ${y + 4}h10`} stroke="#e5dfd0" strokeWidth="3" strokeLinecap="round" />
          </g>
        )),
      )}
      {foot && (
        <>
          <rect x="25" y="58" width="50" height="34" rx="3" fill="#6d6659" {...line} />
          {[0, 1].map((r) => [0, 1].map((n) => <rect key={`${r}${n}`} x={27.5 + n * (r ? 16 : 26)} y={67 + r * 11.5} width={(r ? !n : n) ? 19 : r ? 28 : 24} height="10" rx="2.5" fill={STONE[(r * 3 + n) % 4]} stroke="#5a5347" strokeWidth="1.4" />))}
          {[23, 43, 63].map((x) => (
            <rect key={x} x={x} y="50" width="14" height="17" rx="2" fill="#c4bdae" {...line} strokeWidth={2.6} />
          ))}
        </>
      )}
    </g>
  );
}
export function WallArt({ joins = { up: false, down: false, side: false } }: { joins?: Joins }) {
  const rows = [0, 1, 2, 3];
  const { up, down, side } = joins;
  if ((up || down) && !side)
    return (
      <svg viewBox="0 0 100 100" className="st-art along" aria-hidden="true">
        <WallAlong from={up ? 0 : 6} to={100} foot={!down} />
        {!up && <path d="M25 6h50" {...line} />}
      </svg>
    );
  return (
    <svg viewBox="0 0 100 100" className={`st-art ${up || down ? 'corner' : ''}`} aria-hidden="true">
      {up && <WallAlong from={0} to={26} foot={false} />}
      <rect x="4" y="80" width="94" height="17" rx="4" fill="#1b2412" opacity=".45" />
      <rect x="3" y="22" width="94" height="68" rx="3" fill="#6d6659" {...line} />
      {rows.map((r) =>
        [-1, 0, 1, 2].map((n) => {
          const x = Math.max(4.5, 4.5 + n * 31 + (r % 2 ? 15 : 0));
          const end = Math.min(95.5, 4.5 + n * 31 + (r % 2 ? 15 : 0) + 29);
          return end - x > 3 ? <rect key={`${r}${n}`} x={x} y={36 + r * 13.2} width={end - x} height="11.4" rx="2.5" fill={STONE[(r * 3 + n + 5) % 4]} stroke="#5a5347" strokeWidth="1.4" /> : null;
        }),
      )}
      {[3, 28, 53, 78].map((x) => (
        <g key={x}>
          <rect x={x} y="10" width="19" height="25" rx="2" fill="#c4bdae" {...line} strokeWidth={2.6} />
          <path d={`M${x + 3} 15h13`} stroke="#e5dfd0" strokeWidth="3" strokeLinecap="round" />
        </g>
      ))}
      <path d="M12 88q6 -12 14 -5q8 -9 14 5zM70 89q8 -10 18 -1z" fill="#5c8136" />
      {down && <WallAlong from={34} to={100} foot={false} />}
    </svg>
  );
}
/** A tower seen from above, with room on top for whoever holds it. */
export function TowerArt({ side }: { side: Side }) {
  return (
    <svg viewBox="0 0 100 100" className="st-art" aria-hidden="true">
      <ellipse cx="54" cy="57" rx="46" ry="42" fill="#1b2412" opacity=".45" />
      <circle cx="50" cy="50" r="45" fill="#7b7466" {...line} />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x="42" y="3.5" width="16" height="14" rx="2" fill={STONE[(i % 2) * 2]} {...line} strokeWidth={2.4} transform={`rotate(${i * 30} 50 50)`} />
      ))}
      <circle cx="50" cy="50" r="31" fill="#a87b45" {...line} />
      <path d="M22 38h56M20 50h60M22 62h56M32 27h36M32 73h36" stroke="#7c5529" strokeWidth="2" />
      <path d="M78 14V-2l18 6l-18 7" fill={CLOTH[side][0]} {...line} strokeWidth={2.4} transform="translate(0 6)" />
    </svg>
  );
}
export function TrapArt() {
  return (
    <svg viewBox="0 0 100 100" className="st-art" aria-hidden="true">
      <ellipse cx="52" cy="84" rx="32" ry="9" fill="#1b2412" opacity=".45" />
      <circle cx="48" cy="58" r="28" fill="#34313a" {...line} />
      <path d="M31 50q4 -13 16 -14" fill="none" stroke="#8c8894" strokeWidth="5" strokeLinecap="round" />
      <rect x="57" y="25" width="16" height="11" rx="2" fill="#55515c" {...line} transform="rotate(35 65 30)" />
      <path d="M69 26q6 -13 17 -8" fill="none" stroke="#e5c16e" strokeWidth="4" strokeLinecap="round" />
      <path d="M88 8l2 6l6 1l-5 4l2 6l-6 -3l-5 4l1 -7l-5 -4l7 -1z" fill="#f7b731" stroke="#c44d1c" strokeWidth="2" />
    </svg>
  );
}
