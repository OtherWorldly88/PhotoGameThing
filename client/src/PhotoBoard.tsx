import { useEffect, useRef, useState } from 'react';
import type { GameView, PhotoView, RoomView } from '../../shared/types.ts';
import { AvatarImg, PhotoCard } from './ui.tsx';
import { TradeCard } from './Trade.tsx';

type Item = { photo?: PhotoView; room: RoomView; gone?: 'Lifted!' | 'Pulled'; mine?: boolean; stolen?: boolean };

/** The photo board: always on screen. Tap a thumbnail to open the full photo. The host sees who is looking at each one, live. */
export function PhotoBoard({ view, onPhoto, openId, onFold }: { view: GameView; onPhoto: (id: string) => void; openId: string | null; onFold?: () => void }) {
  const isHost = view.you === 'host';
  const items: Item[] = [];
  const hung = view.rooms.filter((r) => r.frame !== undefined && r.frame !== null).sort((a, b) => (a.frame ?? 0) - (b.frame ?? 0));
  for (const r of hung) {
    if (r.where === 'wall' && r.photos?.length) {
      for (const ph of r.photos) if (!items.some((x) => x.photo?.id === ph.id)) items.push({ photo: ph, room: r });
    }
    else items.push({ room: r, gone: r.where === 'pulled' ? 'Pulled' : 'Lifted!' });
  }
  const privateIds = new Set([...(view.me?.stash?.roomIds ?? []), ...(view.me?.collection ?? [])]);
  for (const r of view.rooms) if (privateIds.has(r.id)) for (const ph of r.photos ?? []) if (!items.some((x) => x.photo?.id === ph.id)) items.push({ photo: ph, room: r, mine: true });
  // the host also sees the Greedy board: photos the Greedies stole or lifted, with their comments and who is looking
  if (isHost)
    for (const r of view.rooms)
      if ((r.where === 'greedy' || r.where === 'lifted') && r.photos?.length)
        for (const ph of r.photos) if (!items.some((x) => x.photo?.id === ph.id)) items.push({ photo: ph, room: r, stolen: true });
  const stolenCount = items.filter((x) => x.stolen).length;

  // who has which photo open right now (host only)
  const watchers = new Map<string, { id: string; zoom: boolean }[]>();
  for (const t of view.host?.live ?? []) {
    if (t.screen !== 'photo' || !t.photoId) continue;
    const list = watchers.get(t.photoId) ?? [];
    list.push({ id: t.playerId, zoom: !!t.zoom });
    watchers.set(t.photoId, list);
  }
  const lookingNow = [...watchers.values()].reduce((a, l) => a + l.length, 0);
  const photoRoom = (id: string) => view.rooms.find((r) => r.photos?.some((p) => p.id === id))?.name ?? 'a photo';
  const lookers = [...watchers.entries()].map(([id, l]) => `${l.map((x) => view.players.find((p) => p.id === x.id)?.name).join(', ')} → ${photoRoom(id)}${items.some((x) => x.stolen && x.photo?.id === id) ? ' (Greedy board)' : ''}`).join(' · ');

  return (
    <section className="photo-board" aria-label="Photo board">
      <div className="board-head">
        <b>Photo board</b>
        <span className="board-pts">{view.wallPoints} pts</span>
        {isHost && stolenCount > 0 && <span className="board-stolen" title="Photos on the Greedy board. Only the Greedies and you can open them.">🕵 {stolenCount} stolen</span>}
        {isHost && <span className={`board-live ${lookingNow ? 'on' : ''}`}>{lookingNow ? `Looking now: ${lookers}` : 'Nobody is looking at a photo'}</span>}
        {onFold && (
          <button className="chat-min board-min" onClick={onFold} aria-label="Fold the photo board" title="Fold the photo board">
            –
          </button>
        )}
      </div>
      <div className="board-strip">
        {!items.length && <div className="board-empty">Open a door and its photos land here for everyone.</div>}
        {items.map((it, i) => {
          if (!it.photo)
            return (
              <div key={`${it.room.id}-gone`} className="board-thumb gone" title={it.gone === 'Pulled' ? 'The host pulled these' : 'Lifted in the night'}>
                <span>{it.gone}</span>
                <i>{it.room.name}</i>
              </div>
            );
          const w = watchers.get(it.photo.id) ?? [];
          return (
            <button
              key={it.photo.id}
              className={`board-thumb ${it.mine ? 'mine' : ''} ${it.stolen ? 'stolen' : ''} ${openId === it.photo.id ? 'open' : ''}`}
              style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
              onClick={() => onPhoto(it.photo!.id)}
              title={`${it.stolen ? 'On the Greedy board (only the Greedies and you see it) · ' : ''}${it.room.name} · ${it.photo.tierName}`}
            >
              <PhotoCard photo={it.photo} />
              <i>{it.mine ? 'Yours' : it.stolen ? `🕵 ${it.room.name}` : it.room.name}</i>
              {(() => {
                const n = view.comments.filter((c) => c.photoId === it.photo!.id);
                return n.length ? <span className={`comment-count ${n.some((c) => c.favourite) ? 'fav' : ''}`}>💬 {n.length}</span> : null;
              })()}
              {isHost && w.length > 0 && (
                <span className="watchers">
                  {w.map((x) => {
                    const p = view.players.find((q) => q.id === x.id);
                    return p ? (
                      <span key={x.id} className={`watcher ${x.zoom ? 'zoom' : ''}`} title={`${p.name}${x.zoom ? ' (zoomed in)' : ''}`}>
                        <AvatarImg avatar={p.avatar} size={22} />
                      </span>
                    ) : null;
                  })}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <TradeCard view={view} />
    </section>
  );
}

/** How many photos the board (plus your own pocket) holds, for the folded pill. */
const boardCount = (view: GameView) => view.rooms.filter((r) => r.where === 'wall').reduce((a, r) => a + (r.photos?.length ?? 0), 0);

/**
 * On a wide screen the photo board floats in the bottom-right corner, over the end of the side panel. Fold it to a
 * small pill; the pill counts photos that arrived while it was folded.
 */
export function FloatingBoard(props: { view: GameView; onPhoto: (id: string) => void; openId: string | null }) {
  const [open, setOpen] = useState(() => localStorage.getItem('bcd-board-open') !== '0');
  const n = boardCount(props.view);
  const seen = useRef(n);
  if (open) seen.current = n;
  const fresh = Math.max(0, n - seen.current);
  useEffect(() => {
    document.body.classList.toggle('board-open', open);
    return () => document.body.classList.remove('board-open');
  }, [open]);
  const toggle = (v: boolean) => {
    setOpen(v);
    localStorage.setItem('bcd-board-open', v ? '1' : '0');
  };
  if (!open)
    return (
      <button className={`board-pill ${fresh ? 'has-new' : ''}`} onClick={() => toggle(true)}>
        🖼 Photo board · {props.view.wallPoints} pts
        {fresh > 0 && <span className="chat-badge">{fresh} new</span>}
      </button>
    );
  return (
    <div className="board-float">
      <PhotoBoard {...props} onFold={() => toggle(false)} />
    </div>
  );
}
