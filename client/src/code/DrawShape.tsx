import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Modal } from '../ui.tsx';
import { smooth } from './smooth.ts';

type Tool = 'outline' | 'brush' | 'erase';
interface Stroke {
  tool: Tool;
  size: number;
  /** in shares of the picture, so strokes fit at any size */
  points: [number, number][];
}
const TOOLS: [Tool, string][] = [
  ['outline', 'Draw around'],
  ['brush', 'Paint'],
  ['erase', 'Erase'],
];

/** `smoothing` is a share of the picture's width. A finished outline is smoothed as a loop, so its join is smooth too. */
function paint(g: CanvasRenderingContext2D, s: Stroke, smoothing: number, drawing = false) {
  const { width: w, height: h } = g.canvas;
  g.globalCompositeOperation = s.tool === 'erase' ? 'destination-out' : 'source-over';
  g.fillStyle = g.strokeStyle = '#000';
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = s.tool === 'outline' ? 2 : s.size * w;
  g.beginPath();
  const loop = s.tool === 'outline' && !drawing;
  const line = smooth(s.points.map(([x, y]) => [x * w, y * h]), smoothing * w, loop);
  line.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (loop) g.closePath();
  // a single tap still leaves a dot
  if (s.points.length === 1 && s.tool !== 'outline') g.lineTo(s.points[0][0] * w + 0.01, s.points[0][1] * h);
  if (s.tool === 'outline') g.fill();
  g.stroke();
}

/** Paint a silhouette clue over your own photo. Only the painted shape is sent, never a new copy of the photo. */
export function DrawShape({ photo, saveTo, onClose }: { photo: string; saveTo: string; onClose: () => void }) {
  const [tool, setTool] = useState<Tool>('outline');
  const [size, setSize] = useState(0.06);
  const [smoothing, setSmoothing] = useState(0.03);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [solid, setSolid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);

  const redraw = useCallback(() => {
    const g = canvas.current?.getContext('2d');
    if (!g) return;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    for (const s of strokes) paint(g, s, smoothing);
    if (live.current) paint(g, live.current, smoothing, true);
  }, [strokes, smoothing]);
  useEffect(redraw, [redraw, box]);

  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  const down = (e: PointerEvent) => {
    if (live.current || !e.isPrimary) return;
    canvas.current!.setPointerCapture(e.pointerId);
    live.current = { tool, size, points: [at(e)] };
    redraw();
  };
  const move = (e: PointerEvent) => {
    if (!live.current || !e.isPrimary) return;
    // a quick stroke reports several positions at once; using them all keeps its curve
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const p of all.length ? all : [e]) live.current.points.push(at(p));
    redraw();
  };
  const up = () => {
    const s = live.current;
    if (!s) return;
    live.current = null;
    // a tap with the outline tool encloses nothing
    if (s.tool === 'outline' && s.points.length < 3) return redraw();
    setStrokes((all) => [...all, s]);
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const png = await new Promise<Blob | null>((done) => canvas.current!.toBlob(done, 'image/png'));
      const r = await fetch(saveTo, { method: 'POST', body: png });
      if (r.ok) return onClose();
      setError((await r.json().catch(() => ({}))).error ?? 'That did not save. Try again.');
    } catch {
      setError('The connection dropped. Try again.');
    }
    setBusy(false);
  };

  return (
    <Modal onClose={onClose} className="cc-draw">
      <h2>Draw your clue</h2>
      <p className="small">Draw a line around the shape and let go to fill it in. Shaky lines are smoothed as you draw. Slide Smoothing up for rounder lines, or down for sharp corners.</p>
      <div className="row wrap">
        {TOOLS.map(([t, label]) => (
          <button key={t} className={`btn small ${tool === t ? 'on' : ''}`} aria-pressed={tool === t} onClick={() => setTool(t)}>
            {label}
          </button>
        ))}
        {tool !== 'outline' && (
          <label className="field inline">
            Size
            <input type="range" min={0.01} max={0.2} step={0.005} value={size} onChange={(e) => setSize(Number(e.target.value))} />
          </label>
        )}
        <label className="field inline">
          Smoothing
          <input type="range" min={0} max={0.08} step={0.005} value={smoothing} onChange={(e) => setSmoothing(Number(e.target.value))} />
        </label>
      </div>
      <div className={`cc-easel ${solid ? 'solid' : ''}`}>
        <img
          src={photo}
          alt="Your photo to draw over"
          draggable={false}
          onLoad={(e) => setBox({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={() => setError('Your photo did not load. Close this and try again.')}
        />
        {box && <canvas ref={canvas} width={box.w} height={box.h} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />}
      </div>
      <label className="check">
        <input type="checkbox" checked={solid} onChange={(e) => setSolid(e.target.checked)} />
        See it as the room will
      </label>
      {error && <p className="bad">{error}</p>}
      <div className="row wrap">
        <button className="btn primary" disabled={!strokes.length || busy} onClick={save}>
          {busy ? 'Saving…' : 'Use this as the clue'}
        </button>
        <button className="btn" disabled={!strokes.length} onClick={() => setStrokes(strokes.slice(0, -1))}>
          Undo
        </button>
        <button className="btn ghost" disabled={!strokes.length} onClick={() => setStrokes([])}>
          Start over
        </button>
      </div>
    </Modal>
  );
}
