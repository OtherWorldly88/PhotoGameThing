import { useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { around, croppedRatio, drawnSize, LEAST_CROP, MAX_ZOOM, moved, PLAIN, pulled, shapedTo, STEP, wholeSize, type Box, type Piece } from '../../../shared/strat/layout.ts';
import { PHOTOS_EACH, PICTURES, type StratPhoto, type StratView } from '../../../shared/strat/room.ts';
import { art, Modal } from '../ui.tsx';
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
          {mine} of {PHOTOS_EACH} added. GIFs keep moving.
        </span>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*,.gif,.webp"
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

type Drag = { id: string; from: StratPhoto; x: number; y: number } & ({ kind: 'move' | 'slide' } | { kind: 'pull'; hx: number; hy: number });
const HANDLES = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
];
const PLACES: { name: string; box: [number, number, number, number] }[] = [
  { name: 'The whole board', box: [0, 0, 1, 1] },
  { name: 'Left half', box: [0, 0, 0.5, 1] },
  { name: 'Right half', box: [0.5, 0, 0.5, 1] },
  { name: 'Top half', box: [0, 0, 1, 0.5] },
  { name: 'Bottom half', box: [0, 0.5, 1, 0.5] },
  { name: 'Top left quarter', box: [0, 0, 0.5, 0.5] },
  { name: 'Top right quarter', box: [0.5, 0, 0.5, 0.5] },
  { name: 'Bottom left quarter', box: [0, 0.5, 0.5, 0.5] },
  { name: 'Bottom right quarter', box: [0.5, 0.5, 0.5, 0.5] },
  { name: 'The middle', box: [0.25, 0.25, 0.5, 0.5] },
];
const part = (v: number) => Math.min(1, Math.max(0, v));

/** One photo inside its frame, drawn just as the server will lay it under the board. `ratio` is the photo's own, before any crop. */
function Framed({ p, ratio }: { p: Piece & { thumb: string }; ratio: number }) {
  const { crop } = p;
  const r = croppedRatio(ratio, crop);
  // `w` and `h` in tiles, around the middle of the frame and turned with the photo
  const turned = (w: number, h: number, inside: ReactNode, back = false) => (
    <span className={`st-pic ${back ? 'back' : ''}`} style={{ width: `${(w / p.w) * 100}%`, height: `${(h / p.h) * 100}%`, transform: `translate(-50%, -50%) rotate(${p.turn}deg)` }}>
      {inside}
    </span>
  );
  // `w` and `h` as shares of what it is inside
  const photo = (w: number, h: number, cx: number, cy: number) => (
    <span className="st-pic-in" style={{ width: `${w * 100}%`, height: `${h * 100}%`, left: `${-(w - 1) * cx * 100}%`, top: `${-(h - 1) * cy * 100}%`, transform: p.flip ? 'scaleX(-1)' : undefined }}>
      <img src={p.thumb} alt="" draggable={false} style={{ width: `${100 / crop.w}%`, height: `${100 / crop.h}%`, left: `${(-crop.x / crop.w) * 100}%`, top: `${(-crop.y / crop.h) * 100}%` }} />
    </span>
  );
  const box = around(p, p.turn);
  const fill = (zoom: number, cx: number, cy: number) => {
    const d = drawnSize(r, box, zoom);
    return photo(d.w, d.h, cx, cy);
  };
  if (p.fit === 'fill') return turned(box.w, box.h, fill(p.zoom, p.cx, p.cy));
  const size = wholeSize(r, p, p.turn);
  return (
    <>
      {turned(box.w, box.h, fill(1, 0.5, 0.5), true)}
      {turned(size.w, size.h, photo(1, 1, 0, 0))}
    </>
  );
}

const SHAPES: { name: string; ratio: number | null }[] = [
  { name: 'Any shape', ratio: null },
  { name: 'Square', ratio: 1 },
  { name: 'Wide, 3 by 2', ratio: 3 / 2 },
  { name: 'Wide, 16 by 9', ratio: 16 / 9 },
  { name: 'Tall, 2 by 3', ratio: 2 / 3 },
  { name: 'Tall, 9 by 16', ratio: 9 / 16 },
];
/** Cuts a photo down: the part inside the box is kept. It works on the photo as it was uploaded, before any turning. */
function Crop({ p, ratio, onDone, onClose }: { p: StratPhoto; ratio: number; onDone: (crop: Box) => void; onClose: () => void }) {
  // the photo is 100 high here, and as wide as its shape makes it
  const size = { w: ratio * 100, h: 100 };
  const [box, setBox] = useState<Box>({ x: p.crop.x * size.w, y: p.crop.y * 100, w: p.crop.w * size.w, h: p.crop.h * 100 });
  const [shape, setShape] = useState(0);
  const area = useRef<HTMLDivElement>(null);
  const from = useRef<{ box: Box; x: number; y: number; hx: number; hy: number } | null>(null);
  const least = Math.max(size.w, size.h) * LEAST_CROP * 1.5;
  const free = SHAPES[shape].ratio === null;
  const start = (e: PointerEvent<HTMLElement>, hx: number, hy: number) => {
    if (e.button || from.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    from.current = { box, x: e.clientX, y: e.clientY, hx, hy };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const f = from.current;
    if (!f || !area.current) return;
    const unit = area.current.clientHeight / 100;
    const [dx, dy] = [(e.clientX - f.x) / unit, (e.clientY - f.y) / unit];
    if (f.hx || f.hy) setBox(pulled(f.box, f.hx, f.hy, dx, dy, size, 0.01, { min: Math.min(least, f.box.w, f.box.h), free }));
    else setBox({ ...f.box, x: Math.max(0, Math.min(size.w - f.box.w, f.box.x + dx)), y: Math.max(0, Math.min(100 - f.box.h, f.box.y + dy)) });
  };
  const end = () => (from.current = null);
  const pick = (i: number) => {
    setShape(i);
    const r = SHAPES[i].ratio;
    if (!r) return;
    const w = Math.min(size.w, 100 * r) * 0.9;
    setBox({ x: (size.w - w) / 2, y: (100 - w / r) / 2, w, h: w / r });
  };
  const hold = { onPointerMove: move, onPointerUp: end, onPointerCancel: end };
  return (
    <Modal onClose={onClose} wide className="st-crop">
      <h2>Crop the photo</h2>
      <div ref={area} className="st-crop-area" style={{ aspectRatio: ratio, width: `min(100%, ${ratio * 58}vh)` }}>
        <img src={p.thumb} alt="" draggable={false} />
        <div className="st-frame" style={{ left: `${(box.x / size.w) * 100}%`, top: `${box.y}%`, width: `${(box.w / size.w) * 100}%`, height: `${box.h}%` }} onPointerDown={(e) => start(e, 0, 0)} {...hold}>
          {HANDLES.filter(([hx, hy]) => free || (hx && hy)).map(([hx, hy]) => (
            <Handle key={`${hx}${hy}`} hx={hx} hy={hy} onPointerDown={(e) => start(e, hx, hy)} {...hold} />
          ))}
        </div>
      </div>
      <div className="row wrap">
        <select aria-label="Shape of the crop" value={shape} onChange={(e) => pick(Number(e.target.value))}>
          {SHAPES.map((s, i) => (
            <option key={s.name} value={i}>
              {s.name}
            </option>
          ))}
        </select>
        <button className="btn small ghost" onClick={() => (setShape(0), setBox({ x: 0, y: 0, ...size }))}>
          Whole photo
        </button>
        <span className="grow" />
        <button className="btn primary" onClick={() => onDone({ x: box.x / size.w, y: box.y / 100, w: box.w / size.w, h: box.h / 100 })}>
          Use this part
        </button>
      </div>
      <p className="small">Its frame on the board changes to the same shape.</p>
    </Modal>
  );
}

/** One yellow grip on the edge or corner of a frame. */
function Handle({ hx, hy, ...on }: { hx: number; hy: number } & Pick<HTMLAttributes<HTMLElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>) {
  return <i className={hx && hy ? 'corner' : hx ? 'side' : 'end'} style={{ left: `${(hx + 1) * 50}%`, top: `${(hy + 1) * 50}%`, cursor: hx && hy ? (hx === hy ? 'nwse-resize' : 'nesw-resize') : hx ? 'ew-resize' : 'ns-resize' }} {...on} />;
}

/** Lay the photos out on the board: drag to move, pull an edge or a corner to size, and slide or zoom a photo inside its frame. */
export function Arrange({ view, locked }: { view: StratView; locked: boolean }) {
  const n = view.rules.board;
  const area = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [snap, setSnap] = useState(true);
  const [sliding, setSliding] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  // a photo as it is being changed here, until the server's answer arrives
  const [draft, setDraft] = useState<StratPhoto | null>(null);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const busy = useRef(false);
  busy.current = !!drag;
  useEffect(() => {
    if (!busy.current) setDraft(null);
  }, [view.photos]);
  const now = (p: StratPhoto) => (draft?.id === p.id ? draft : p);
  const found = view.photos.find((p) => p.id === sel);
  const picked = found && now(found);
  const step = snap ? 1 : STEP;
  const slide = sliding && picked?.fit === 'fill';

  const save = (p: StratPhoto) => {
    setDraft(p);
    const { x, y, w, h, fit, crop, turn, flip, zoom, cx, cy } = p;
    send({ t: 'placePhoto', id: p.id, box: { x, y, w, h }, look: { fit, crop, turn, flip, zoom, cx, cy } });
  };
  const pick = (id: string | null) => {
    setSel(id);
    if (id !== sel) setSliding(false);
  };
  const start = (e: PointerEvent<HTMLElement>, p: StratPhoto, how: { kind: 'move' | 'slide' } | { kind: 'pull'; hx: number; hy: number }) => {
    if (e.button || drag) return;
    e.stopPropagation();
    pick(p.id);
    if (locked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraft(p);
    setDrag({ id: p.id, from: p, x: e.clientX, y: e.clientY, ...how });
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    if (!drag || !area.current || !draft) return;
    const tile = area.current.clientWidth / n;
    const [dx, dy] = [(e.clientX - drag.x) / tile, (e.clientY - drag.y) / tile];
    const f = drag.from;
    if (drag.kind === 'slide') {
      const box = around(f, f.turn);
      const d = drawnSize(croppedRatio(ratios[f.id] ?? 1, f.crop), box, f.zoom);
      // the photo slides along its own sides, which are turned
      const [c, s] = [Math.cos((f.turn * Math.PI) / 180), Math.sin((f.turn * Math.PI) / 180)];
      const along = (c: number, moved: number, spare: number) => (spare > 0.001 ? part(c - moved / spare) : c);
      return setDraft({ ...draft, cx: along(f.cx, dx * c + dy * s, (d.w - 1) * box.w), cy: along(f.cy, dy * c - dx * s, (d.h - 1) * box.h) });
    }
    const near = (v: number) => Math.round(v / step) * step;
    const box = drag.kind === 'pull' ? pulled(f, drag.hx, drag.hy, dx, dy, { w: n, h: n }, step) : moved(f, near(f.x + dx) - f.x, near(f.y + dy) - f.y, n);
    setDraft({ ...draft, ...box });
  };
  const up = () => {
    if (drag && draft && JSON.stringify(draft) !== JSON.stringify(drag.from)) save(draft);
    setDrag(null);
  };
  const stop = () => {
    setDrag(null);
    setDraft(null);
  };
  const keys = (e: KeyboardEvent, p: StratPhoto) => {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!d || locked) return;
    e.preventDefault();
    const [dx, dy] = [d[0] * step, d[1] * step];
    save({ ...p, ...(e.shiftKey ? pulled(p, dx ? 1 : 0, dy ? 1 : 0, dx, dy, { w: n, h: n }, step) : moved(p, dx, dy, n)) });
  };
  const pc = (v: number) => `${(v / n) * 100}%`;
  const at = (b: Box): CSSProperties => ({ left: pc(b.x), top: pc(b.y), width: pc(b.w), height: pc(b.h) });
  /** a photo's shape as it now looks: cropped, and with room for the angle it is at */
  const shapeOf = (p: StratPhoto) => {
    const box = around({ w: croppedRatio(ratios[p.id] ?? 1, p.crop), h: 1 }, p.turn);
    return box.w / box.h;
  };
  const put = (i: number) => {
    const [x, y, w, h] = PLACES[i].box.map((v) => Math.round(v * n));
    save({ ...picked!, x, y, w, h });
  };
  return (
    <>
      <div className="st-scroll">
        <div ref={area} className={`st-board st-arrange ${locked ? 'locked' : ''}`} style={{ '--n': n, backgroundImage: `url(${art(UNDER[view.settings.picture] ?? UNDER[0])})` } as CSSProperties} onPointerDown={() => pick(null)}>
          {view.photos.map(now).map((p) => (
            <div
              key={p.id}
              role="button"
              tabIndex={0}
              aria-pressed={sel === p.id}
              aria-label={`${p.mine ? 'Your photo' : `Photo from ${p.from}`}, ${p.w} by ${p.h} tiles. Arrow keys move it, and with Shift they size it.`}
              className="st-piece"
              style={at(p)}
              onPointerDown={(e) => start(e, p, { kind: 'move' })}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={stop}
              onFocus={() => pick(p.id)}
              onKeyDown={(e) => keys(e, p)}
            >
              <Framed p={p} ratio={ratios[p.id] ?? 1} />
              <img hidden src={p.thumb} alt="" onLoad={(e) => { const { naturalWidth: w, naturalHeight: h } = e.currentTarget; setRatios((r) => ({ ...r, [p.id]: w / h })); }} />
            </div>
          ))}
          <span className="st-grid" aria-hidden="true" />
          {/* the picked photo's frame lies over everything, so it can be moved even from underneath the others */}
          {picked && (
            <div className={`st-frame ${slide ? 'sliding' : ''}`} style={at(picked)} onPointerDown={(e) => start(e, picked, { kind: slide ? 'slide' : 'move' })} onPointerMove={move} onPointerUp={up} onPointerCancel={stop} aria-hidden="true">
              <b>
                {picked.w} × {picked.h}
              </b>
              {!locked &&
                HANDLES.filter(([hx, hy]) => (hx && hy) || (hx ? picked.h : picked.w) >= 3).map(([hx, hy]) => (
                  <Handle key={`${hx}${hy}`} hx={hx} hy={hy} onPointerDown={(e) => start(e, picked, { kind: 'pull', hx, hy })} onPointerMove={move} onPointerUp={up} onPointerCancel={stop} />
                ))}
            </div>
          )}
        </div>
      </div>
      <div className="st-bar st-photo-bar">
        <span className="grow">
          <b>{picked ? (picked.mine ? 'Your photo' : `${picked.from}'s photo`) : view.photos.length ? 'Fit the photos to the board' : 'No photos yet'}</b>
          <small>
            {slide
              ? 'Drag to choose which part of the photo shows. Its frame stays where it is.'
              : picked
                ? 'Drag to move. Pull a corner to size it in the same shape, or an edge to stretch the frame one way.'
                : view.photos.length
                  ? 'Tap a photo to move, size, turn or trim it.'
                  : 'Add some below, or play with the built-in picture.'}
          </small>
        </span>
        <label className="check">
          <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
          Snap to tiles
        </label>
        {view.photos.length > 0 && (
          <button className="btn small ghost" disabled={locked} onClick={() => send({ t: 'evenPhotos' })}>
            Share out evenly
          </button>
        )}
        {picked && (
          <fieldset className="st-photo-tools" disabled={locked}>
            <label className="field inline">
              Zoom
              <input
                type="range"
                min={1}
                max={MAX_ZOOM}
                step={0.05}
                value={picked.zoom}
                disabled={picked.fit === 'whole'}
                aria-valuetext={`${picked.zoom.toFixed(1)} times`}
                onChange={(e) => setDraft({ ...picked, zoom: Number(e.target.value) })}
                onPointerUp={() => draft && save(draft)}
                onKeyUp={() => draft && save(draft)}
                onBlur={() => draft && save(draft)}
              />
            </label>
            <button className="btn small" onClick={() => setCropping(true)}>
              Crop
            </button>
            <button className={`btn small ${slide ? 'on' : ''}`} aria-pressed={slide} disabled={picked.fit === 'whole'} onClick={() => setSliding(!sliding)}>
              {slide ? 'Done sliding' : 'Slide inside frame'}
            </button>
            <button className="btn small" onClick={() => save({ ...picked, fit: picked.fit === 'fill' ? 'whole' : 'fill' })}>
              {picked.fit === 'fill' ? 'Show all of it' : 'Fill the frame'}
            </button>
            <button className="btn small" onClick={() => save({ ...picked, ...shapedTo(shapeOf(picked), picked, n) })}>
              Frame to photo's shape
            </button>
            <label className="field inline">
              Rotate
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={picked.turn > 180 ? picked.turn - 360 : picked.turn}
                aria-valuetext={`${Math.round(picked.turn)} degrees`}
                onChange={(e) => setDraft({ ...picked, turn: (Number(e.target.value) + 360) % 360 })}
                onPointerUp={() => draft && save(draft)}
                onKeyUp={() => draft && save(draft)}
                onBlur={() => draft && save(draft)}
              />
              <span className="st-degrees">{Math.round(picked.turn > 180 ? picked.turn - 360 : picked.turn)}°</span>
            </label>
            <button className="btn small" onClick={() => save({ ...picked, turn: (picked.turn + 90) % 360 })}>
              Turn 90°
            </button>
            <button className="btn small" onClick={() => save({ ...picked, flip: !picked.flip })}>
              Mirror
            </button>
            <button className="btn small" onClick={() => send({ t: 'stackPhoto', id: picked.id, to: 'front' })}>
              To front
            </button>
            <button className="btn small" onClick={() => send({ t: 'stackPhoto', id: picked.id, to: 'back' })}>
              To back
            </button>
            <label className="field inline">
              <select aria-label="Place the photo on" value="" onChange={(e) => put(Number(e.target.value))}>
                <option value="" disabled>
                  Place it on…
                </option>
                {PLACES.map((p, i) => (
                  <option key={p.name} value={i}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn small ghost" onClick={() => save({ ...picked, ...PLAIN })}>
              Reset look
            </button>
            {picked.mine && (
              <button className="btn small ghost" onClick={() => send({ t: 'dropPhoto', id: picked.id })}>
                Take back
              </button>
            )}
          </fieldset>
        )}
      </div>
      {cropping && picked && !locked && (
        <Crop
          key={picked.id}
          p={picked}
          ratio={ratios[picked.id] ?? 1}
          onClose={() => setCropping(false)}
          onDone={(crop) => {
            const next = { ...picked, crop, zoom: 1, cx: 0.5, cy: 0.5 };
            save({ ...next, ...shapedTo(shapeOf(next), picked, n) });
            setCropping(false);
          }}
        />
      )}
      {!locked && (
        <div className="st-bar">
          <AddPhotos view={view} />
          <UnderPicture view={view} />
        </div>
      )}
    </>
  );
}
