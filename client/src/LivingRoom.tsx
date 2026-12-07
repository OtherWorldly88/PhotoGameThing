import { useEffect, useState } from 'react';
import type { GameView, Shape } from '../../shared/types.ts';
import { AvatarImg, KeyIcon, PhotoCard, art, sfx } from './ui.tsx';

/** Table talk around the rug, with the chosen door in the middle and the latest line over each head. */
export function LivingRoom({ view, onPhoto }: { view: GameView; onPhoto: (id: string) => void }) {
  // keys you drop fly from your seat into the bowl
  const [flying, setFlying] = useState<{ id: number; shape: Shape; i: number }[]>([]);
  useEffect(() => {
    const onDrop = (e: Event) => {
      const shapes = (e as CustomEvent<Shape[]>).detail;
      const base = Date.now();
      setFlying(shapes.map((shape, i) => ({ id: base + i, shape, i })));
      const muted = localStorage.getItem('bcd-muted') === '1';
      shapes.forEach((_, i) => setTimeout(() => sfx('clink', muted), 550 + i * 130));
      setTimeout(() => setFlying([]), 1400 + shapes.length * 130);
    };
    window.addEventListener('bcd-drop', onDrop);
    return () => window.removeEventListener('bcd-drop', onDrop);
  }, []);
  const inParty = view.players.filter((p) => !p.out);
  const latest = new Map<string, string>();
  const cutoff = Date.now() - 25000;
  for (const m of view.chat) if (m.channel === 'main' && m.ts > cutoff && m.from !== 'system') {
    latest.delete(m.from);
    latest.set(m.from, m.text);
  }
  const n = inParty.length;
  // only the four most recent speakers get a bubble, so the room stays readable
  const speakers = new Set([...latest.keys()].slice(-4));
  const bowlRoom = view.rooms.find((r) => r.id === view.bowl.roomId);
  return (
    <div className="living" style={{ backgroundImage: `url(${art('bg_livingroom')})` }}>
      <div className="rug-zone">
        {inParty.map((p, i) => {
          // seat everyone round the rug; you sit front and centre
          const meIdx = Math.max(0, inParty.findIndex((q) => q.id === view.me?.id));
          const a = Math.PI / 2 + (2 * Math.PI * (i - meIdx + 0.5)) / Math.max(1, n);
          const x = 32 + Math.cos(a) * 24;
          const y = 66 + Math.sin(a) * 20;
          const depth = 0.72 + (y - 45) / 75;
          const said = speakers.has(p.id) ? latest.get(p.id) : undefined;
          const me = view.me?.id === p.id;
          return (
            <div key={p.id} className={`guest ${me ? 'me' : ''} ${p.connected ? '' : 'away'}`} style={{ left: `${x}%`, top: `${y}%`, zIndex: Math.round(y), transform: `translate(-50%, -100%) scale(${depth})` }}>
              {said && <div className="bubble" key={said}>{said.length > 56 ? said.slice(0, 54) + '…' : said}</div>}
              <AvatarImg avatar={p.avatar} size={120} />
              <span className={`tag ${me ? 'me' : ''}`}>
                {p.name}
                {me ? ' (you)' : ''}
              </span>
              {p.inBowl && <span className="in-bowl" title="Turned keys in the lock">●</span>}
            </div>
          );
        })}
        {flying.map((k) => (
          <span key={k.id} className="flying-key" style={{ animationDelay: `${k.i * 130}ms` }}>
            <KeyIcon shape={k.shape} size={34} />
          </span>
        ))}
        {bowlRoom && (view.phase === 'bowl' || (view.phase === 'pick' && view.mode === 'lite')) && (
          <div className="bowl-center" style={{ left: '32%', top: '62%' }}>
            <span className="tag">{view.phase === 'pick' ? 'Door of the day: the' : 'Turning keys at the'} {bowlRoom.name}</span>
          </div>
        )}
      </div>
      <WallBoard view={view} onPhoto={onPhoto} />
      {view.you === 'host' && <WallBoard view={view} onPhoto={onPhoto} greedy />}
      {view.question && (
        <div className="question-card">
          <span className="muted small">{view.hostName} asks</span>
          <b>{view.question}</b>
        </div>
      )}
      {view.players.some((p) => p.out) && (
        <div className="porch-strip">
          On the front porch: {view.players.filter((p) => p.out).map((p) => p.name).join(', ')}
        </div>
      )}
    </div>
  );
}

/**
 * The cork board on the living-room wall: every photo the party has won, pinned up. Tap one to open it.
 * The host gets a second board beside it: the Greedy board, with everything stolen or lifted so far.
 */
function WallBoard({ view, onPhoto, greedy }: { view: GameView; onPhoto: (id: string) => void; greedy?: boolean }) {
  const hung = view.rooms.filter((r) => r.frame !== undefined && r.frame !== null).sort((a, b) => (a.frame ?? 0) - (b.frame ?? 0));
  const pins: { key: string; photoId?: string; room: string; gone?: boolean; hue?: number; photo?: Parameters<typeof PhotoCard>[0]['photo'] }[] = [];
  if (greedy) {
    for (const r of view.rooms)
      if ((r.where === 'greedy' || r.where === 'lifted') && r.photos?.length)
        for (const ph of r.photos) if (!pins.some((x) => x.key === ph.id)) pins.push({ key: ph.id, photoId: ph.id, room: r.name, photo: ph });
  } else
    for (const r of hung) {
      if (r.where === 'wall' && r.photos?.length) {
        for (const ph of r.photos) if (!pins.some((x) => x.key === ph.id)) pins.push({ key: ph.id, photoId: ph.id, room: r.name, photo: ph });
      } else pins.push({ key: `${r.id}-gone`, room: r.name, gone: true });
    }
  const shown = pins.slice(-12);
  return (
    <div className={`wall-board ${greedy ? 'greedy' : ''}`} style={{ backgroundImage: `url(${art('panel_cork')})` }} title={greedy ? 'Only you and the Greedies can see this board' : undefined}>
      <div className="wall-board-head">
        <b>{greedy ? '🕵 Greedy board' : 'Photo board'}</b>
        <span>{greedy ? `${pins.length} stolen` : `${view.wallPoints} pts`}</span>
      </div>
      <div className="wall-pins">
        {shown.map((p, i) =>
          p.gone ? (
            <div key={p.key} className="pin gone" style={{ transform: `rotate(${((i * 37) % 11) - 5}deg)` }} title={`${p.room}: taken`}>
              <span>Taken!</span>
            </div>
          ) : (
            <button key={p.key} className="pin" style={{ transform: `rotate(${((i * 37) % 11) - 5}deg)` }} onClick={() => onPhoto(p.photoId!)} title={p.room}>
              <PhotoCard photo={p.photo!} />
            </button>
          ),
        )}
        {!shown.length && <span className="wall-empty">{greedy ? 'Nothing stolen yet. Only you and the Greedies see this board.' : 'Nothing pinned up yet. Open a door and its photos go here.'}</span>}
      </div>
    </div>
  );
}
