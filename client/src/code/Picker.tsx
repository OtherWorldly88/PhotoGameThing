import { useEffect, useRef, useState } from 'react';
import { CHARTS, LETTERS, colOf, describe, gridOf, rowOf, type Mark, type Slot, type Voter } from '../../../shared/code.ts';
import { Face } from './Face.tsx';
import { SquarePicture } from './Figure.tsx';
import { play, revealAt } from './sound.ts';

export type Draft = (string | null)[];
export const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

const MARK_WORD: Record<Mark, string> = { hit: 'right', near: 'close', miss: 'wrong' };
const away = (n: number) => `${n} square${n === 1 ? '' : 's'} away`;

/** One letter of a code. Marks carry a sign as well as a colour, so they don't rely on colour alone. */
export function Tile({ slot, letter, mark, steps, delay = 0 }: { slot: Slot; letter: string | null; mark?: Mark | null; steps?: number; delay?: number }) {
  return (
    <span
      className={`cc-tile n${slot.n} ${mark ?? (letter ? 'filled' : '')}`}
      style={mark ? { animationDelay: `${delay}s` } : undefined}
      title={letter ? describe(slot, letter) : undefined}
      aria-label={letter ? `${letter}${mark ? `, ${steps ? away(steps) : MARK_WORD[mark]}` : ''}` : 'empty'}
    >
      {letter ?? ''}
      {mark && (mark !== 'miss' || !!steps) && (
        <i className="cc-sign" aria-hidden="true">
          {mark === 'hit' ? '✓' : steps || '~'}
        </i>
      )}
    </span>
  );
}

/** Splits a code into its body parts, keeping each letter's place in the whole code. */
export function byChart(slots: Slot[]) {
  const groups: { name: string; items: { slot: Slot; i: number }[] }[] = [];
  slots.forEach((slot, i) => {
    if (slot.n === 0) groups.push({ name: CHARTS[slot.chart].name, items: [] });
    groups[groups.length - 1].items.push({ slot, i });
  });
  return groups;
}

export function CodeRow({ slots, letters, marks, steps, votes }: { slots: Slot[]; letters: string | (string | null)[]; marks?: Mark[] | null; steps?: number[]; votes?: number[] }) {
  const groups = byChart(slots);
  return (
    <span className="cc-row">
      {groups.map((g) => (
        <span key={g.name} className="cc-group">
          {groups.length > 1 && <small>{g.name}</small>}
          <span className="cc-tiles">
            {g.items.map(({ slot, i }) => (
              <span key={i} className="cc-voted">
                <Tile slot={slot} letter={letters[i] ?? null} mark={marks?.[i]} steps={marks ? steps?.[i] : undefined} delay={revealAt(i, slots.length)} />
                {votes && <small>{votes[i] ? `${votes[i]} vote${votes[i] === 1 ? '' : 's'}` : 'random'}</small>}
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * Pick a code: the letters along the top, and the 5×5 chart for the one you're on. Tapping a square fills the letter and
 * moves on. Typing works too. `possible` crosses out squares the clues rule out; `votes` names who is voting for one.
 */
export function Picker({
  slots,
  draft,
  onChange,
  onEnter,
  possible,
  votes,
}: {
  slots: Slot[];
  draft: Draft;
  onChange: (d: Draft) => void;
  onEnter?: () => void;
  possible?: string[][];
  votes?: (slot: number, letter: string) => Voter[];
}) {
  const [at, setAt] = useState(() => Math.max(0, draft.findIndex((l) => !l)));
  const active = Math.min(at, slots.length - 1);
  const slot = slots[active];
  const grid = gridOf(slot);

  const put = (letter: string) => {
    play('pick');
    const next = draft.map((l, i) => (i === active ? letter : l));
    onChange(next);
    // on to the next empty letter, or stay put when all are filled
    const order = slots.map((_, i) => (active + 1 + i) % slots.length);
    const empty = order.find((i) => !next[i]);
    if (empty !== undefined) setAt(empty);
  };

  // typing a code works anywhere on the page, except while writing in a text box
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const el = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    const l = e.key.toUpperCase();
    if (l.length === 1 && LETTERS.includes(l)) put(l);
    else if (e.key === 'Backspace') {
      const i = draft[active] ? active : Math.max(0, active - 1);
      onChange(draft.map((x, j) => (j === i ? null : x)));
      setAt(i);
    } else if (e.key === 'ArrowLeft') setAt(Math.max(0, active - 1));
    else if (e.key === 'ArrowRight') setAt(Math.min(slots.length - 1, active + 1));
    else if (e.key === 'Enter' && el.tagName !== 'BUTTON') onEnter?.();
    else return;
    if (e.key === 'Backspace' || e.key.startsWith('Arrow')) e.preventDefault();
  };
  useEffect(() => {
    // keys belong to a pop-up while one is open
    const k = (e: KeyboardEvent) => {
      if (!document.querySelector('.modal')) keys.current(e);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const groups = byChart(slots);
  return (
    <div className="cc-picker">
      <div className="cc-row cc-draft">
        {groups.map((g) => (
          <span key={g.name} className="cc-group">
            {groups.length > 1 && <small>{g.name}</small>}
            <span className="cc-tiles">
              {g.items.map(({ slot: s, i }) => (
                <button key={i} type="button" className={`cc-slot ${i === active ? 'on' : ''}`} onClick={() => setAt(i)} aria-label={`Letter ${i + 1}: ${gridOf(s).title}`} aria-pressed={i === active}>
                  <Tile slot={s} letter={draft[i]} />
                </button>
              ))}
            </span>
          </span>
        ))}
      </div>
      <div className={`cc-chart n${slot.n}`}>
        <div className="cc-chart-head">
          <b>
            {CHARTS[slot.chart].name}: {grid.title}
          </b>
          <span>{draft[active] ? `${draft[active]} is ${describe(slot, draft[active]!).toLowerCase()}` : grid.note}</span>
        </div>
        <div className="cc-grid">
          <span />
          {grid.cols.map((c, i) => (
            <span key={i} className="cc-head col">
              <b>{c[0]}</b>
              {c[1] && <small>{c[1]}</small>}
            </span>
          ))}
          {grid.rows.map((r, y) => [
            <span key={`r${y}`} className="cc-head">
              <b>{r[0]}</b>
              {r[1] && <small>{r[1]}</small>}
            </span>,
            ...[...LETTERS].slice(y * 5, y * 5 + 5).map((l) => {
              const out = possible && !possible[active].includes(l);
              const who = votes?.(active, l) ?? [];
              const names = who.map((v) => v.name).join(', ');
              return (
                <button
                  key={l}
                  type="button"
                  className={`cc-cell ${slot.chart === 'body' ? 'pic' : ''} ${draft[active] === l ? 'on' : ''} ${out ? 'out' : ''}`}
                  onClick={() => put(l)}
                  title={who.length ? `Votes: ${names}` : undefined}
                  aria-label={`${l}: ${grid.rows[rowOf(l)][0]}, ${grid.cols[colOf(l)][0]}${out ? ', ruled out' : ''}${who.length ? `, votes: ${names}` : ''}`}
                >
                  {slot.chart === 'body' ? (
                    <>
                      <span className="cc-corner">{l}</span>
                      <SquarePicture grid={slot.n} letter={l} />
                    </>
                  ) : (
                    l
                  )}
                  {who.length > 0 && (
                    <span className="cc-voters">
                      {who.slice(0, who.length > 3 ? 2 : 3).map((v, i) => (
                        <Face key={i} avatar={v.avatar} size={26} />
                      ))}
                      {who.length > 3 && <b>+{who.length - 2}</b>}
                    </span>
                  )}
                </button>
              );
            }),
          ])}
        </div>
      </div>
    </div>
  );
}
