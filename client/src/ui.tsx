import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SHAPES, type Avatar, type GameView, type PhotoView, type Shape } from '../../shared/types.ts';
import { useNow } from './net.ts';

export const art = (name: string) => `/art/${name}.webp`;

export const KEY_COLOURS: Record<Shape, string> = {
  Heart: '#d9486a',
  Star: '#d99a1c',
  Moon: '#4a63c9',
  Flame: '#e2622b',
};

export function KeyIcon({ shape, size = 28, title }: { shape: Shape; size?: number; title?: string }) {
  return (
    <img
      className="key-icon"
      src={art(`key_${shape.toLowerCase()}`)}
      alt={title ?? `${shape} key`}
      title={title ?? shape}
      style={{ height: size }}
      draggable={false}
    />
  );
}

export function KeyCounts({ keys, size = 24, empty = 'none' }: { keys: Shape[]; size?: number; empty?: string }) {
  if (!keys.length) return <span className="muted">{empty}</span>;
  return (
    <span className="key-counts">
      {SHAPES.filter((s) => keys.includes(s)).map((s) => (
        <span key={s} className="key-count">
          <KeyIcon shape={s} size={size} />
          <b>×{keys.filter((k) => k === s).length}</b>
        </span>
      ))}
    </span>
  );
}

export function AvatarImg({ avatar, size = 64, className = '' }: { avatar: Avatar; size?: number; className?: string }) {
  return <img className={`avatar ${className}`} src={art(`char_${avatar}`)} alt="" style={{ height: size }} draggable={false} />;
}

export function Panel({ children, title, className = '', tilt = 0 }: { children: ReactNode; title?: ReactNode; className?: string; tilt?: number }) {
  return (
    <section className={`panel ${className}`} style={tilt ? { transform: `rotate(${tilt}deg)` } : undefined}>
      {title && <h3 className="panel-title">{title}</h3>}
      {children}
    </section>
  );
}

export function Countdown({ view }: { view: GameView }) {
  const now = useNow();
  if (view.paused) return <span className="pill">Paused</span>;
  if (!view.endsAt) return null;
  const left = Math.max(0, Math.ceil((view.endsAt - now) / 1000));
  // quick party mode has no clock; only the last players still deciding see their final minute (the host sees it all)
  if (view.mode === 'lite' && view.phase !== 'volunteer' && left > 60 && view.you !== 'host') return null;
  const m = Math.floor(left / 60);
  const s = String(left % 60).padStart(2, '0');
  return <span className={`pill timer ${left <= 10 ? 'urgent' : ''}`}>{m}:{s} left</span>;
}

export function Modal({ children, onClose, wide = false, className = '' }: { children: ReactNode; onClose?: () => void; wide?: boolean; className?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''} ${className}`} role="dialog" aria-modal="true">
        {onClose && (
          <button className="modal-x" onClick={onClose} aria-label="Close">
            ×
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

/** A prize photo. The server makes the image for this viewer: their name is burned in and unfound pieces are fogged. */
export function PhotoCard({
  photo,
  watermark,
  big = false,
  onSave,
}: {
  photo: PhotoView;
  watermark?: string;
  big?: boolean;
  onSave?: (kind: string) => void;
}) {
  const h = photo.hue;
  if (photo.src)
    return (
      <div
        className={`photo-card has-img ${big ? 'big' : ''}`}
        onContextMenu={(e) => {
          e.preventDefault();
          onSave?.('right-click');
        }}
        onDragStart={(e) => {
          e.preventDefault();
          onSave?.('drag');
        }}
      >
        <img src={photo.src} alt={`${photo.tierName} ${photo.label}`} draggable={false} loading="lazy" />
        {photo.pieces && photo.pieces.shown.length < photo.pieces.of && photo.label && (
          <span className="piece-tag">
            {photo.pieces.shown.length} of {photo.pieces.of} pieces
          </span>
        )}
      </div>
    );
  return (
    <div
      className={`photo-card ${big ? 'big' : ''}`}
      style={{
        background: `radial-gradient(circle at 30% 30%, hsl(${h} 55% 72%), transparent 55%), radial-gradient(circle at 75% 70%, hsl(${(h + 60) % 360} 50% 55%), transparent 60%), linear-gradient(135deg, hsl(${h} 35% 38%), hsl(${(h + 40) % 360} 40% 22%))`,
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onSave?.('right-click');
      }}
      onDragStart={(e) => {
        e.preventDefault();
        onSave?.('drag');
      }}
    >
      {photo.pieces &&
        Array.from({ length: photo.pieces.of }, (_, i) =>
          photo.pieces!.shown.includes(i) ? null : (
            <div key={i} className="piece-fog" style={{ left: `${(i * 100) / photo.pieces!.of}%`, width: `${100 / photo.pieces!.of}%` }}>
              <span>?</span>
            </div>
          ),
        )}
      {photo.pieces && photo.pieces.shown.length < photo.pieces.of && photo.label && (
        <span className="piece-tag">
          {photo.pieces.shown.length} of {photo.pieces.of} pieces
        </span>
      )}
      <div className="photo-label">
        <span className="photo-tier">{photo.tierName}</span>
        <span>{photo.label}</span>
        <span className="photo-ph">Placeholder for the host's photo</span>
      </div>
      {watermark && (
        <div className="watermark" aria-hidden="true">
          {Array.from({ length: big ? 18 : 6 }, (_, i) => (
            <span key={i}>{watermark}</span>
          ))}
        </div>
      )}
    </div>
  );
}

let audioCtx: AudioContext | null = null;
export function boing(muted: boolean) {
  if (muted) return;
  try {
    audioCtx ??= new AudioContext();
    const ctx = audioCtx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    const t = ctx.currentTime;
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(620, t + 0.12);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.45);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.65);
  } catch {
    /* audio not available */
  }
}

/** Tiny synth sounds so we need no audio files. */
export function sfx(kind: 'clink' | 'creak' | 'rattle' | 'chime' | 'whoosh', muted: boolean) {
  if (muted) return;
  try {
    audioCtx ??= new AudioContext();
    const ctx = audioCtx;
    const t = ctx.currentTime;
    const tone = (type: OscillatorType, f0: number, f1: number, start: number, dur: number, vol = 0.18) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t + start);
      o.frequency.exponentialRampToValueAtTime(f1, t + start + dur);
      g.gain.setValueAtTime(0.0001, t + start);
      g.gain.exponentialRampToValueAtTime(vol, t + start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t + start);
      o.stop(t + start + dur + 0.02);
    };
    if (kind === 'clink') {
      tone('sine', 2400, 2200, 0, 0.18, 0.12);
      tone('sine', 3300, 3000, 0.05, 0.15, 0.08);
    } else if (kind === 'creak') tone('sawtooth', 90, 160, 0, 0.7, 0.05);
    else if (kind === 'rattle') for (let i = 0; i < 5; i++) tone('square', 140 + i * 9, 120, i * 0.07, 0.05, 0.06);
    else if (kind === 'chime') [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, i * 0.09, 0.5, 0.12));
    else if (kind === 'whoosh') tone('sine', 300, 900, 0, 0.3, 0.06);
  } catch {
    /* audio not available */
  }
}

export function useAutoScroll(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [dep]);
  return ref;
}

export function roomPlaceName(view: GameView, id: string) {
  return view.rooms.find((r) => r.id === id)?.name ?? '?';
}

export function playerName(view: GameView, id: string) {
  if (id === 'host') return view.hostName;
  return view.players.find((p) => p.id === id)?.name ?? '?';
}

/** Copies text with one click. Works on https and localhost, and falls back to the old way on a plain http address. */
export function CopyButton({ text, label, className = 'btn small' }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  };
  return (
    <button className={className} onClick={copy} title={text}>
      {done ? 'Copied ✓' : label}
    </button>
  );
}
