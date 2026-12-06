import type { GameView, PhotoView, RoomView } from '../../shared/types.ts';
import { AvatarImg, PhotoCard } from './ui.tsx';

type Item = { photo?: PhotoView; room: RoomView; gone?: 'Lifted!' | 'Pulled'; mine?: boolean };

/** The photo board: always on screen. Tap a thumbnail to open the full photo. The host sees who is looking at each one, live. */
export function PhotoBoard({ view, onPhoto, openId }: { view: GameView; onPhoto: (id: string) => void; openId: string | null }) {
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
  const lookers = [...watchers.entries()].map(([id, l]) => `${l.map((x) => view.players.find((p) => p.id === x.id)?.name).join(', ')} → ${photoRoom(id)}`).join(' · ');

  return (
    <section className="photo-board" aria-label="Photo board">
      <div className="board-head">
        <b>Photo board</b>
        <span className="board-pts">{view.wallPoints} pts</span>
        {isHost && <span className={`board-live ${lookingNow ? 'on' : ''}`}>{lookingNow ? `Looking now: ${lookers}` : 'Nobody is looking at a photo'}</span>}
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
              className={`board-thumb ${it.mine ? 'mine' : ''} ${openId === it.photo.id ? 'open' : ''}`}
              style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
              onClick={() => onPhoto(it.photo!.id)}
              title={`${it.room.name} · ${it.photo.tierName}`}
            >
              <PhotoCard photo={it.photo} />
              <i>{it.mine ? 'Yours' : it.room.name}</i>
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
    </section>
  );
}
