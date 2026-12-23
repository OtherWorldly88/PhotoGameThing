import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { Box, Piece } from '../../../shared/strat/layout.ts';
import { PHOTOS_EACH, PICTURES, type StratPhoto, type StratView } from '../../../shared/strat/room.ts';
import { art } from '../ui.tsx';
import { send } from './net.ts';

const UNDER = ['bg_house', 'bg_livingroom', 'bg_gallery'];

/** The consent box and the button that adds one or more photos. */
export function AddPhotos({ view }: { view: StratView }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const mine = view.photos.filter((p) => p.mine).length;
  const upload = async (files: File[]) => {
    setError('');
    // one at a time, so a slow connection shows steady progress and a bad file doesn't lose the rest
    for (const [i, f] of files.entries()) {
      setBusy(files.length > 1 ? `Adding ${i + 1} of ${files.length}…` : 'Adding…');
      try {
        const r = await fetch(`${view.uploadUrl}?ok=1`, { method: 'POST', body: f });
        if (!r.ok) {
          setError(`${f.name}: ${(await r.json().catch(() => ({}))).error ?? 'that did not upload. Try again.'}`);
          if (r.status === 409) break;
        }
      } catch {
        setError(`${f.name} did not upload. Check your connection and try again.`);
        break;
      }
    }
    setBusy('');
  };
  if (!view.uploadUrl) return null;
  return (
    <div className="st-add">
      <label className="check">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
        They're my photos, and everyone in them is 18 or over and happy for this room to see them.
      </label>
      <div className="row wrap">
        <button className="btn small" disabled={!ok || !!busy || mine >= PHOTOS_EACH} onClick={() => input.current?.click()}>
          {busy || (mine ? 'Add more photos' : 'Add your photos')}
        </button>
        <span className="small">
          {mine} of {PHOTOS_EACH} added
        </span>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void upload([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      {error && <p className="bad">{error}</p>}
    </div>
  );
}

export function UnderPicture({ view }: { view: StratView }) {
  return (
    <label className="field inline">
      Under the photos, where there are gaps
      <select value={view.settings.picture} onChange={(e) => send({ t: 'setup', settings: { picture: Number(e.target.value) } })}>
        {PICTURES.map((p, i) => (
          <option key={p} value={i}>
            {p}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Everyone's photos as small pictures, with a way to take your own back. */
export function PhotoList({ view }: { view: StratView }) {
  if (!view.photos.length) return null;
  return (
    <ul className="st-photos">
      {view.photos.map((p) => (
        <li key={p.id}>
          <img src={p.thumb} alt={p.mine ? 'Your photo' : `A photo from ${p.from}`} draggable={false} />
          {p.mine ? (
            <button className="btn tiny" onClick={() => send({ t: 'dropPhoto', id: p.id })}>
              Take back
            </button>
          ) : (
            <small>{p.from}</small>
          )}
        </li>
      ))}
    </ul>
  );
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const moved = (b: Box, dx: number, dy: number, n: number): Box => ({ ...b, x: clamp(b.x + dx, 0, n - b.w), y: clamp(b.y + dy, 0, n - b.h) });
const sized = (b: Box, dx: number, dy: number, n: number): Box => ({ ...b, w: clamp(b.w + dx, 1, n - b.x), h: clamp(b.h + dy, 1, n - b.y) });

/** Lay the photos out on the board: drag one to move it, drag its corner to size it. Everything snaps to whole tiles. */
export function Arrange({ view, locked }: { view: StratView; locked: boolean }) {
  const n = view.rules.board;
  const area = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; from: Box; box: Box; x: number; y: number; size: boolean } | null>(null);
  const picked = view.photos.find((p) => p.id === sel);
  // keep showing a photo where it was dropped until the server's answer arrives
  const [dropped, setDropped] = useState<{ id: string; box: Box } | null>(null);
  useEffect(() => setDropped(null), [view.photos]);

  const place = (p: Piece, box: Box, fit = p.fit) => {
    setDropped({ id: p.id, box });
    send({ t: 'placePhoto', id: p.id, box: { x: box.x, y: box.y, w: box.w, h: box.h }, fit });
  };
  const down = (e: PointerEvent<HTMLElement>, p: StratPhoto, size: boolean) => {
    if (locked || e.button) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSel(p.id);
    const from = { x: p.x, y: p.y, w: p.w, h: p.h };
    setDrag({ id: p.id, from, box: from, x: e.clientX, y: e.clientY, size });
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    if (!drag || !area.current) return;
    const tile = area.current.clientWidth / n;
    const [dx, dy] = [Math.round((e.clientX - drag.x) / tile), Math.round((e.clientY - drag.y) / tile)];
    setDrag({ ...drag, box: (drag.size ? sized : moved)(drag.from, dx, dy, n) });
  };
  const up = () => {
    const p = drag && view.photos.find((x) => x.id === drag.id);
    if (p && JSON.stringify(drag.box) !== JSON.stringify(drag.from)) place(p, drag.box);
    setDrag(null);
  };
  const keys = (e: KeyboardEvent, p: StratPhoto) => {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!d || locked) return;
    e.preventDefault();
    place(p, (e.shiftKey ? sized : moved)(p, d[0], d[1], n));
  };
  const boxOf = (p: StratPhoto): Box => (drag?.id === p.id ? drag.box : dropped?.id === p.id ? dropped.box : p);
  const pc = (v: number) => `${(v / n) * 100}%`;
  return (
    <>
      <div className="st-scroll">
        <div ref={area} className={`st-board st-arrange ${locked ? 'locked' : ''}`} style={{ '--n': n, backgroundImage: `url(${art(UNDER[view.settings.picture] ?? UNDER[0])})` } as CSSProperties} onPointerDown={() => setSel(null)}>
          {view.photos.map((p) => {
            const b = boxOf(p);
            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                aria-pressed={sel === p.id}
                aria-label={`${p.mine ? 'Your photo' : `Photo from ${p.from}`}, ${b.w} by ${b.h} tiles. Arrow keys move it, and with Shift they size it.`}
                className={`st-piece ${p.fit} ${sel === p.id ? 'on' : ''}`}
                style={{ left: pc(b.x), top: pc(b.y), width: pc(b.w), height: pc(b.h), zIndex: drag?.id === p.id ? 5 : undefined }}
                onPointerDown={(e) => down(e, p, false)}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={() => setDrag(null)}
                onFocus={() => setSel(p.id)}
                onKeyDown={(e) => keys(e, p)}
              >
                {p.fit === 'whole' && <img className="back" src={p.thumb} alt="" draggable={false} />}
                <img src={p.thumb} alt="" draggable={false} />
                {!locked && <span className="st-grip" onPointerDown={(e) => down(e, p, true)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} aria-hidden="true" />}
              </div>
            );
          })}
          <span className="st-grid" aria-hidden="true" />
          <span className="st-start" style={{ height: pc(view.rules.attackerRows) }} aria-hidden="true">
            Attackers start here, so this part shows from the beginning
          </span>
        </div>
      </div>
      <div className="st-bar">
        {picked ? (
          <>
            <span className="grow">
              <b>{picked.mine ? 'Your photo' : `${picked.from}'s photo`}</b>
              <small>
                {picked.w} by {picked.h} tiles. {picked.fit === 'fill' ? 'Trimmed to fill its space.' : 'Showing all of it, with soft bars.'}
              </small>
            </span>
            <button className="btn small" disabled={locked} onClick={() => place(picked, picked, picked.fit === 'fill' ? 'whole' : 'fill')}>
              {picked.fit === 'fill' ? 'Show all of it' : 'Fill its space'}
            </button>
            <button className="btn small" disabled={locked} onClick={() => place(picked, { x: 0, y: 0, w: n, h: n })}>
              Cover the board
            </button>
            {picked.mine && (
              <button className="btn small ghost" onClick={() => send({ t: 'dropPhoto', id: picked.id })}>
                Take back
              </button>
            )}
          </>
        ) : (
          <span className="grow">
            <b>{view.photos.length ? 'Fit the photos to the board' : 'No photos yet'}</b>
            <small>{view.photos.length ? 'Drag a photo to move it and its yellow corner to size it. The one you touched last lies on top.' : 'Add some below, or play with the built-in picture.'}</small>
          </span>
        )}
        {view.photos.length > 0 && (
          <button className="btn small ghost" disabled={locked} onClick={() => send({ t: 'evenPhotos' })}>
            Share out evenly
          </button>
        )}
      </div>
      {!locked && (
        <div className="st-bar">
          <AddPhotos view={view} />
          <UnderPicture view={view} />
        </div>
      )}
    </>
  );
}
