// The board. It only draws what it is given and says which tile was tapped; what a tap means is decided in Battle.tsx and Prepare.tsx.
import type { CSSProperties, KeyboardEvent } from 'react';
import { inCamp, neighbours, tileName, unitAt, xOf, yOf } from '../../../shared/strat/board.ts';
import type { Rules } from '../../../shared/strat/config.ts';
import type { Board as Grid, LogKind } from '../../../shared/strat/types.ts';
import { TowerArt, TrapArt, UnitArt, WallArt } from './Pieces.tsx';

export type Mark = 'step' | 'take' | 'fight' | 'risk' | 'blast' | 'shoot' | 'reclaim' | 'place';
export interface Hint {
  mark: Mark;
  cost?: number;
  /** read out for people who can't see the colours */
  label: string;
}
export interface Burst {
  id: number;
  at: number;
  kind: LogKind;
}

const BURSTS: Partial<Record<LogKind, string>> = { fight: '⚔️', shot: '🏹', trap: '💥', blast: '💥', capture: '🚩', reclaim: '🛡️' };

export function Board({
  board,
  rules,
  picture,
  whole = false,
  hints = {},
  selected = null,
  heldBy = {},
  bursts = [],
  zoom,
  landing = 0,
  onTile,
}: {
  board: Grid;
  rules: Rules;
  picture: string | null;
  /** lay the whole picture bare, for the defender's own look */
  whole?: boolean;
  hints?: Record<number, Hint>;
  selected?: number | null;
  /** unit id to the name of the teammate using it */
  heldBy?: Record<string, string>;
  bursts?: Burst[];
  zoom: boolean;
  /** rows to mark as the attackers' way in, while the defence sets up */
  landing?: number;
  onTile?: (at: number) => void;
}) {
  const { size, tiles, units } = board;
  const cell = 100 / size;
  const spot = (at: number): CSSProperties => ({ left: `${xOf(at, size) * cell}%`, top: `${yOf(at, size) * cell}%`, width: `${cell}%`, height: `${cell}%` });
  const edge = (at: number) => `${xOf(at, size) * (100 / (size - 1))}% ${yOf(at, size) * (100 / (size - 1))}%`;
  // the front line, drawn along every edge between the two sides' land
  const front: string[] = [];
  tiles.forEach((t, at) => {
    const [x, y] = [xOf(at, size), yOf(at, size)];
    if (x + 1 < size && tiles[at + 1].owner !== t.owner) front.push(`M${x + 1} ${y}V${y + 1}`);
    if (y + 1 < size && tiles[at + size].owner !== t.owner) front.push(`M${x} ${y + 1}H${x + 1}`);
  });
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const from = Number((e.target as HTMLElement).dataset.at);
    const to = { ArrowUp: from - size, ArrowDown: from + size, ArrowLeft: from - 1, ArrowRight: from + 1 }[e.key];
    if (to === undefined || !neighbours(from, size).includes(to)) return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLElement>(`[data-at="${to}"]`)?.focus();
  };
  return (
    <div className={`st-scroll ${zoom ? 'zoomed' : ''}`}>
      <div className="st-board" style={{ '--n': size } as CSSProperties} onKeyDown={keys} role="group" aria-label={`Board, ${size} by ${size}`}>
        <div className="st-tiles">
          {tiles.map((t, at) => {
            const u = unitAt(board, at);
            const hint = hints[at];
            const open = whole || t.owner === 'attacker';
            const about = [
              tileName(at, size),
              t.owner === 'attacker' ? "attackers' land" : "defender's land",
              t.structure,
              t.trap && 'bomb trap',
              u && `${u.side === 'attacker' ? "attackers'" : "defender's"} ${rules.units[u.kind].name}`,
              hint?.label,
            ];
            return (
              <button
                key={at}
                type="button"
                data-at={at}
                tabIndex={at === (selected ?? 0) ? 0 : -1}
                className={`st-tile ${t.owner} ${open ? 'open' : ''} ${selected === at ? 'on' : ''} ${hint ? `m-${hint.mark}` : ''}`}
                aria-label={about.filter(Boolean).join(', ')}
                onClick={() => onTile?.(at)}
              >
                {open && picture && <span className="st-photo" style={{ backgroundImage: `url(${picture})`, backgroundSize: `${size * 100}%`, backgroundPosition: edge(at) }} />}
                {t.structure === 'wall' && <WallArt />}
                {t.structure === 'tower' && <TowerArt side={t.owner} />}
                {t.trap && (
                  <span className="st-trap">
                    <TrapArt />
                  </span>
                )}
                {xOf(at, size) === 0 && <small className="st-row">{yOf(at, size) + 1}</small>}
                {yOf(at, size) === size - 1 && <small className="st-col">{String.fromCharCode(65 + xOf(at, size))}</small>}
              </button>
            );
          })}
        </div>
        <svg className="st-front" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <path d={front.join('')} className="under" />
          <path d={front.join('')} />
        </svg>
        {landing > 0 && (
          <span className="st-landing" style={{ height: `${landing * cell}%` }} aria-hidden="true">
            Attackers march in here. Leave it empty.
          </span>
        )}
        {units.filter((u) => !inCamp(u)).map((u) => (
          <span
            key={u.id}
            className={`st-unit ${tiles[u.at].structure === 'tower' ? 'in-tower' : ''} ${heldBy[u.id] ? 'held' : ''} ${u.side === 'defender' && !u.seen ? 'unseen' : ''} ${selected === u.at ? 'on' : ''}`}
            style={spot(u.at)}
          >
            <UnitArt kind={u.kind} side={u.side} />
            {heldBy[u.id] && <b className="st-holder">{heldBy[u.id]}</b>}
          </span>
        ))}
        {Object.entries(hints).map(([at, h]) => (
          <span key={at} className={`st-hint m-${h.mark}`} style={spot(Number(at))} aria-hidden="true">
            {h.cost !== undefined && <b>{h.mark === 'blast' ? `💥${h.cost}` : h.mark === 'fight' || h.mark === 'risk' ? `⚔${h.cost}` : h.mark === 'shoot' ? `🏹${h.cost}` : h.cost}</b>}
          </span>
        ))}
        {bursts.map((b) =>
          BURSTS[b.kind] ? (
            <span key={b.id} className={`st-burst b-${b.kind}`} style={spot(b.at)} aria-hidden="true">
              {BURSTS[b.kind]}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
