// The board. It only draws what it is given and says which tile was tapped; what a tap means is decided in Battle.tsx and Prepare.tsx.
import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { CAMP_ROWS, campSpots, inCamp, tileName, unitAt, xOf, yOf } from '../../../shared/strat/board.ts';
import type { Rules } from '../../../shared/strat/config.ts';
import type { Board as Grid, LogKind, Unit } from '../../../shared/strat/types.ts';
import type { StratFilm, StratPack } from '../../../shared/strat/room.ts';
import { Face } from '../code/Face.tsx';
import type { Avatar } from '../../../shared/types.ts';
import { useFilm, usePack, usePlay, useStill } from './film.ts';
import { TowerArt, TrapArt, UnitArt, WallArt } from './Pieces.tsx';

export type Mark = 'step' | 'take' | 'fight' | 'risk' | 'blast' | 'shoot' | 'reclaim' | 'place';
export interface Hint {
  mark: Mark;
  cost?: number;
  /** read out for people who can't see the colours */
  label: string;
}
/** Choices shown on the board itself, beside a tile. */
export interface Menu {
  at: number;
  title: string;
  about?: string;
  items: { label: string; main?: boolean; onClick: () => void }[];
  onClose: () => void;
}
/** The player who last used a unit. */
export interface Mover {
  name: string;
  avatar: Avatar;
  /** it was in that side's latest turn, so the name is written out */
  fresh: boolean;
}
export interface Burst {
  id: number;
  at: number;
  kind: LogKind;
}

const BURSTS: Partial<Record<LogKind, string>> = { fight: '⚔️', shot: '🏹', trap: '💥', blast: '💥', capture: '🚩', reclaim: '🛡️', spot: '👁️', over: '🏁' };

export function Board({
  board,
  rules,
  picture,
  pack = null,
  uncut = false,
  film = null,
  whole = false,
  hints = {},
  selected = null,
  heldBy = {},
  movers = {},
  bursts = [],
  reach = [],
  zoom,
  landing = 0,
  camping = false,
  menu,
  onTile,
}: {
  board: Grid;
  rules: Rules;
  picture: string | null;
  /** the tiles sent ahead, locked until they are won */
  pack?: StratPack | null;
  /** the picture has nothing painted over: the defenders' own copy */
  uncut?: boolean;
  /** the tiles that move */
  film?: StratFilm | null;
  /** lay the whole picture bare, for the defender's own look */
  whole?: boolean;
  hints?: Record<number, Hint>;
  selected?: number | null;
  /** unit id to the name of the teammate using it */
  heldBy?: Record<string, string>;
  /** unit id to whoever last used it, where a side has several players */
  movers?: Record<string, Mover>;
  bursts?: Burst[];
  /** tiles an archer can shoot */
  reach?: number[];
  zoom: boolean;
  /** rows to mark as the attackers' way in, while the defence sets up */
  landing?: number;
  /** show the camp even while it is empty, for the attackers to fill */
  camping?: boolean;
  menu?: Menu | null;
  onTile?: (at: number) => void;
}) {
  const { size, tiles, units } = board;
  const cell = 100 / size;
  const ground = useRef<HTMLDivElement>(null);
  const won = usePack(pack, size);
  // with the tiles already here, there is no picture to wait for
  const still = useStill(won ? null : picture, uncut ? null : tiles.flatMap((t, at) => (whole || t.owner === 'attacker' ? [at] : [])));
  const reels = useFilm(film, size);
  usePlay(film, ground);
  // the camp is drawn as rows of its own above the board, for as long as anyone is in it
  const camp = camping || units.some(inCamp);
  const spot = (at: number): CSSProperties =>
    at < 0
      ? { left: `${xOf(at, size) * cell}%`, top: `${((yOf(at, size) + CAMP_ROWS) * 100) / CAMP_ROWS}%`, width: `${cell}%`, height: `${100 / CAMP_ROWS}%` }
      : { left: `${xOf(at, size) * cell}%`, top: `${yOf(at, size) * cell}%`, width: `${cell}%`, height: `${cell}%` };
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
    if (to === undefined || (xOf(to, size) !== xOf(from, size) && yOf(to, size) !== yOf(from, size))) return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLElement>(`[data-at="${to}"]`)?.focus();
  };
  const piece = (u: Unit) => (
    <span
      key={u.id}
      className={`st-unit ${tiles[u.at]?.structure === 'tower' ? 'in-tower' : ''} ${heldBy[u.id] ? 'held' : ''} ${u.side === 'defender' && !u.seen ? 'unseen' : ''} ${selected === u.at ? 'on' : ''}`}
      style={spot(u.at)}
    >
      <UnitArt kind={u.kind} side={u.side} />
      {u.hurt && <i className="st-hurt">🩸</i>}
      {movers[u.id] && (
        <span className="st-mover">
          <Face avatar={movers[u.id].avatar} size={18} />
        </span>
      )}
      {heldBy[u.id] ? <b className="st-holder">{heldBy[u.id]}</b> : movers[u.id]?.fresh && <b className={`st-holder ${u.side}`}>{movers[u.id].name}</b>}
    </span>
  );
  const wall = (at: number) => tiles[at]?.structure === 'wall';
  const marks = Object.entries(hints);
  const sign = ([at, h]: [string, Hint]) => (
    <span key={`h${at}`} className={`st-hint m-${h.mark}`} style={spot(Number(at))} aria-hidden="true">
      {h.cost !== undefined && <b>{h.mark === 'blast' ? `💥${h.cost}` : h.mark === 'fight' || h.mark === 'risk' ? `⚔${h.cost}` : h.mark === 'shoot' ? `🏹${h.cost}` : h.cost}</b>}
    </span>
  );
  return (
    <div className={`st-scroll ${zoom ? 'zoomed' : ''}`} style={{ '--n': size, '--rows': camp ? size + CAMP_ROWS : size } as CSSProperties} onKeyDown={keys}>
      {camp && (
        <div className="st-camp" role="group" aria-label="The attackers' camp, above the board">
          <div className="st-tiles">
            {campSpots(size).map((at) => {
              const u = unitAt(board, at);
              const label = [`Camp ${String.fromCharCode(65 + xOf(at, size))}, ${yOf(at, size) === -1 ? 'front' : 'back'}`, u && `attackers' ${rules.units[u.kind].name}`, hints[at]?.label];
              return <button key={at} type="button" data-at={at} tabIndex={at === (selected ?? 0) ? 0 : -1} className={`st-tile ${selected === at ? 'on' : ''} ${hints[at] ? `m-${hints[at].mark}` : ''}`} aria-label={label.filter(Boolean).join(', ')} onClick={() => onTile?.(at)} />;
            })}
          </div>
          {units.filter(inCamp).map(piece)}
          {marks.filter(([at]) => Number(at) < 0).map(sign)}
        </div>
      )}
      <div className="st-board" role="group" aria-label={`Board, ${size} by ${size}`}>
        <div className="st-tiles" ref={ground}>
          {tiles.map((t, at) => {
            const u = unitAt(board, at);
            const hint = hints[at];
            const open = whole || t.owner === 'attacker';
            const reel = open && film ? reels.get(yOf(at, size)) : undefined;
            const src = won?.get(at);
            const photo: CSSProperties | null = !open
              ? null
              : src
                ? { backgroundImage: `url(${src})`, backgroundSize: '100% 100%' }
                : !won && still && (!still.tiles || still.tiles.has(at))
                  ? { backgroundImage: `url(${still.src})`, backgroundSize: `${size * 100}%`, backgroundPosition: edge(at) }
                  : null;
            const about = [
              tileName(at, size),
              t.owner === 'attacker' ? "attackers' land" : "defender's land",
              t.structure,
              t.trap && (t.found ? 'bomb trap, seen by a Scout' : 'bomb trap'),
              u && `${u.side === 'attacker' ? "attackers'" : "defender's"} ${rules.units[u.kind].name}${u.hurt ? ', wounded' : ''}${movers[u.id] ? `, last moved by ${movers[u.id].name}` : ''}`,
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
                {photo && <span className="st-photo" style={photo} />}
                {reel?.tiles.has(at) && <span className="st-photo st-film" style={{ backgroundImage: `url(${reel.src})`, backgroundSize: `${size * 100}% ${film!.frames * 100}%`, backgroundPositionX: `${xOf(at, size) * (100 / (size - 1))}%` }} />}
                {t.structure === 'wall' && <WallArt joins={{ up: wall(at - size), down: wall(at + size), side: (xOf(at, size) > 0 && wall(at - 1)) || (xOf(at, size) < size - 1 && wall(at + 1)) }} />}
                {t.structure === 'tower' && <TowerArt side={t.owner} />}
                {t.trap && (
                  <span className={`st-trap ${t.found ? 'found' : ''}`}>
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
        {reach.map((at) => (
          <span key={`r${at}`} className="st-reach" style={spot(at)} aria-hidden="true" />
        ))}
        {units.filter((u) => !inCamp(u)).map(piece)}
        {marks.filter(([at]) => Number(at) >= 0).map(sign)}
        {menu && menu.at >= 0 && <Choices menu={menu} size={size} />}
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

/** The bubble of choices. It opens towards the middle of the board, so it never runs off an edge. */
function Choices({ menu, size }: { menu: Menu; size: number }) {
  const [x, y] = [xOf(menu.at, size), yOf(menu.at, size)];
  const pc = (v: number) => `${(v * 100) / size}%`;
  const across: CSSProperties = x < size / 3 ? { left: pc(x) } : x >= (size * 2) / 3 ? { right: pc(size - 1 - x) } : { left: pc(x + 0.5), transform: 'translateX(-50%)' };
  const down: CSSProperties = y < size / 2 ? { top: pc(y + 1.15) } : { bottom: pc(size - y + 0.15) };
  return (
    <div className="st-menu" style={{ ...across, ...down }} role="dialog" aria-label={menu.title}>
      <span>
        <b>{menu.title}</b>
        <button type="button" className="st-menu-x" aria-label="Never mind" onClick={menu.onClose}>
          ×
        </button>
      </span>
      {menu.about && <small>{menu.about}</small>}
      {menu.items.map((i) => (
        <button key={i.label} type="button" className={`btn small ${i.main ? 'primary' : ''}`} onClick={i.onClick}>
          {i.label}
        </button>
      ))}
    </div>
  );
}
