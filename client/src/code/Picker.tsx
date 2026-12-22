import { useEffect, useRef, useState } from 'react';
import { ALPHABET, CHARTS, LETTERS, colOf, describe, gridOf, rowOf, type ChartId, type Mark, type Slot, type Voter } from '../../../shared/code.ts';
import { Face } from './Face.tsx';
import { BreastProfile, SquareArtPicture } from './Figure.tsx';
import { play, revealAt } from './sound.ts';

export type Draft = (string | null)[];
export const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

const MARK_WORD: Record<Mark, string> = { hit: 'right', near: 'in another place', miss: 'wrong' };
const away = (n: number) => `${n} square${n === 1 ? '' : 's'} away`;

/** One letter of a code. Marks carry a sign as well as a colour, so they don't rely on colour alone. */
export function Tile({ slot, letter, mark, steps, line, delay = 0 }: { slot: Slot; letter: string | null; mark?: Mark | null; steps?: number; line?: boolean; delay?: number }) {
  return (
    <span
      className={`cc-tile n${slot.chart === 'word' ? 'w' : slot.n} ${mark ?? (letter ? 'filled' : '')}`}
      style={mark ? { animationDelay: `${delay}s` } : undefined}
      title={letter && slot.chart !== 'word' ? describe(slot, letter) : undefined}
      aria-label={letter ? `${letter}${mark ? `, ${MARK_WORD[mark]}${steps ? `, ${away(steps)}` : line ? ', right row or column' : ''}` : ''}` : 'empty'}
    >
      {letter ?? ''}
      {mark && (mark !== 'miss' || !!steps || line) && (
        <i className="cc-sign" aria-hidden="true">
          {mark === 'hit' ? '✓' : `${mark === 'near' ? '⇄' : ''}${steps || (line ? '┼' : '')}`}
        </i>
      )}
    </span>
  );
}

/** Splits a code into its body parts, keeping each letter's place in the whole code. */
export function byChart(slots: Slot[]) {
  const groups: { name: string; items: { slot: Slot; i: number }[] }[] = [];
  slots.forEach((slot, i) => {
    if (slot.n === 0) groups.push({ name: slot.chart === 'word' ? 'Word' : CHARTS[slot.chart].name, items: [] });
    groups[groups.length - 1].items.push({ slot, i });
  });
  return groups;
}

/** `pictures` puts the picture of each letter's square under it. */
export function CodeRow({ slots, letters, marks, steps, lines, votes, pictures }: { slots: Slot[]; letters: string | (string | null)[]; marks?: Mark[] | null; steps?: number[]; lines?: boolean[]; votes?: number[]; pictures?: boolean }) {
  const groups = byChart(slots);
  return (
    <span className={`cc-row ${pictures ? 'cc-pictured' : ''}`}>
      {groups.map((g) => (
        <span key={g.name} className="cc-group">
          {groups.length > 1 && <small>{g.name}</small>}
          <span className="cc-tiles">
            {g.items.map(({ slot, i }) => (
              <span key={i} className="cc-voted">
                <Tile slot={slot} letter={letters[i] ?? null} mark={marks?.[i]} steps={marks ? steps?.[i] : undefined} line={marks ? lines?.[i] : undefined} delay={revealAt(i, slots.length)} />
                {pictures && slot.chart !== 'word' && <span className="cc-thumb">{letters[i] && <SquareArtPicture chart={slot.chart} grid={slot.n} letter={letters[i]!} />}</span>}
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
  known,
}: {
  slots: Slot[];
  draft: Draft;
  onChange: (d: Draft) => void;
  onEnter?: () => void;
  possible?: string[][];
  votes?: (slot: number, letter: string) => Voter[];
  /** word game: the best mark each letter has had so far, to colour the keyboard */
  known?: Record<string, Mark>;
}) {
  const [at, setAt] = useState(() => Math.max(0, draft.findIndex((l) => !l)));
  // after Clear, start again from the first box
  const empty = draft.every((l) => !l);
  useEffect(() => {
    if (empty) setAt(0);
  }, [empty]);
  const active = Math.min(at, slots.length - 1);
  const slot = slots[active];
  const word = slot.chart === 'word';
  const letters = word ? ALPHABET : LETTERS;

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
    if (l.length === 1 && letters.includes(l)) put(l);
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

  // a phone has no keys until a text box is focused, so a hidden box borrows its keyboard.
  // Phone keyboards often send no usable keydown, so the letters are read from what was typed.
  const touch = useRef(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches).current;
  const box = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState(false);
  const typed = (v: string) => {
    if (v === '') {
      const i = draft[active] ? active : Math.max(0, active - 1);
      onChange(draft.map((x, j) => (j === i ? null : x)));
      setAt(i);
      return;
    }
    const l = [...v.toUpperCase()].reverse().find((c) => letters.includes(c));
    if (l) put(l);
  };

  const groups = byChart(slots);
  return (
    <div className="cc-picker">
      {touch && (
        <div className="cc-type">
          <button type="button" className="btn small" aria-pressed={typing} onClick={() => (typing ? box.current?.blur() : box.current?.focus())}>
            {typing ? 'Hide my keyboard' : 'Type with my keyboard'}
          </button>
          {/* holds one space so that backspace still reports a change */}
          <input
            ref={box}
            className="cc-typebox"
            value=" "
            aria-label="Type your letters"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            onChange={(e) => (e.target.value === '' ? typed('') : e.target.value.trim() && typed(e.target.value.trim()))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onEnter?.();
              }
            }}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
          />
          <span className="small muted">{typing ? 'Type your letters. Tap a box to change it.' : 'or tap the letters below.'}</span>
        </div>
      )}
      <div className="cc-row cc-draft">
        {groups.map((g) => (
          <span key={g.name} className="cc-group">
            {groups.length > 1 && <small>{g.name}</small>}
            <span className="cc-tiles">
              {g.items.map(({ slot: s, i }) => (
                <button key={i} type="button" className={`cc-slot ${i === active ? 'on' : ''}`} onClick={() => setAt(i)} aria-label={s.chart === 'word' ? `Letter ${i + 1}` : `Letter ${i + 1}: ${gridOf(s).title}`} aria-pressed={i === active}>
                  <Tile slot={s} letter={draft[i]} />
                  {s.chart !== 'word' && <span className={`cc-thumb ${s.chart === 'body' ? 'tall' : ''}`}>{draft[i] && <SquareArtPicture chart={s.chart} grid={s.n} letter={draft[i]!} />}</span>}
                </button>
              ))}
            </span>
          </span>
        ))}
      </div>
      {word ? <Keyboard on={draft[active]} put={put} out={possible?.[active]} known={known} votes={votes && ((l) => votes(active, l))} /> : <Chart slot={slot} on={draft[active]} put={put} possible={possible?.[active]} votes={votes && ((l) => votes(active, l))} />}
    </div>
  );
}

function Voters({ who }: { who: Voter[] }) {
  if (!who.length) return null;
  return (
    <span className="cc-voters">
      {who.slice(0, who.length > 3 ? 2 : 3).map((v, i) => (
        <Face key={i} avatar={v.avatar} size={26} />
      ))}
      {who.length > 3 && <b>+{who.length - 2}</b>}
    </span>
  );
}

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
/** The word game's letters. Keys take the colour of what is known about each letter. */
function Keyboard({ on, put, out, known, votes }: { on: string | null; put: (l: string) => void; out?: string[]; known?: Record<string, Mark>; votes?: (l: string) => Voter[] }) {
  return (
    <div className="cc-keys">
      {ROWS.map((row) => (
        <div key={row}>
          {[...row].map((l) => {
            const who = votes?.(l) ?? [];
            const no = out && !out.includes(l);
            return (
              <button key={l} type="button" className={`cc-key-btn ${known?.[l] ?? ''} ${on === l ? 'on' : ''} ${no ? 'out' : ''}`} onClick={() => put(l)} aria-label={`${l}${no ? ', ruled out here' : ''}${who.length ? `, votes: ${who.map((v) => v.name).join(', ')}` : ''}`}>
                {l}
                <Voters who={who} />
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Chart({ slot, on, put, possible, votes }: { slot: Slot; on: string | null; put: (l: string) => void; possible?: string[]; votes?: (l: string) => Voter[] }) {
  const grid = gridOf(slot);
  const chart = slot.chart as ChartId;
  // side views of the breast shapes sit beside their row names
  const profiles = chart === 'breast' && slot.n === 0;
  return (
      <div className={`cc-chart n${slot.n}`}>
        <div className="cc-chart-head">
          <b>
            {CHARTS[chart].name}: {grid.title}
          </b>
          <span>{on ? `${on} is ${describe(slot, on).toLowerCase()}` : grid.note}</span>
        </div>
        <div className={`cc-grid ${profiles ? 'profiles' : ''}`}>
          <span />
          {grid.cols.map((c, i) => (
            <span key={i} className="cc-head col">
              <b>{c[0]}</b>
              {c[1] && <small>{c[1]}</small>}
            </span>
          ))}
          {grid.rows.map((r, y) => [
            <span key={`r${y}`} className={`cc-head ${profiles ? 'with-profile' : ''}`}>
              <span>
                <b>{r[0]}</b>
                {r[1] && <small>{r[1]}</small>}
              </span>
              {profiles && <BreastProfile row={y} />}
            </span>,
            ...[...LETTERS].slice(y * 5, y * 5 + 5).map((l) => {
              const out = possible && !possible.includes(l);
              const who = votes?.(l) ?? [];
              const names = who.map((v) => v.name).join(', ');
              return (
                <button
                  key={l}
                  type="button"
                  className={`cc-cell art ${chart === 'body' ? 'tall' : ''} ${on === l ? 'on' : ''} ${out ? 'out' : ''}`}
                  onClick={() => put(l)}
                  title={who.length ? `Votes: ${names}` : undefined}
                  aria-label={`${l}: ${grid.rows[rowOf(l)][0]}, ${grid.cols[colOf(l)][0]}${out ? ', ruled out' : ''}${who.length ? `, votes: ${names}` : ''}`}
                >
                  <span className="cc-corner">{l}</span>
                  <SquareArtPicture chart={chart} grid={slot.n} letter={l} />
                  <Voters who={who} />
                </button>
              );
            }),
          ])}
        </div>
      </div>
  );
}
