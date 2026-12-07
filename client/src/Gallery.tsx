import { useState } from 'react';
import { COMMENTS_PER_PHOTO, LIFT_PICKS, type GameView, type PhotoView } from '../../shared/types.ts';
import { send } from './net.ts';
import { PhotoCard, art, useAutoScroll } from './ui.tsx';

// Inner openings of the twelve painted frames, in percent of the picture.
const FRAMES = (() => {
  const xs = [21.8, 38.1, 55.0, 71.0];
  const ys = [14.2, 38.7, 62.3];
  const w = 6.6;
  const h = 11.8;
  return ys.flatMap((y) => xs.map((x) => ({ x, y, w, h })));
})();

export function Gallery({ view, onPhoto }: { view: GameView; onPhoto: (id: string) => void }) {
  const hung = view.rooms.filter((r) => r.frame !== undefined && r.frame !== null);
  return (
    <div className="gallery-wrap">
      <div className="gallery" style={{ backgroundImage: `url(${art('bg_gallery')})` }}>
        {hung.map((r) => {
          const f = FRAMES[r.frame! % FRAMES.length];
          const photos: PhotoView[] = r.photos ?? [];
          const visible = r.where === 'wall' && photos.length > 0;
          return (
            <button
              key={r.id}
              className={`frame-slot ${visible ? '' : 'empty-frame'}`}
              style={{ left: `${f.x}%`, top: `${f.y}%`, width: `${f.w}%`, height: `${f.h}%` }}
              onClick={() => visible && onPhoto(photos[0].id)}
              title={visible ? `${r.name}: ${photos.length} photo${photos.length > 1 ? 's' : ''}` : r.where === 'pulled' ? 'Pulled by the host' : 'Lifted in the night'}
            >
              {visible ? <PhotoCard photo={photos[0]} /> : <span className="frame-gone">{r.where === 'pulled' ? 'Pulled' : 'Lifted!'}</span>}
              <span className="frame-label">{r.name}</span>
              {visible && photos.length > 1 && <span className="frame-count">+{photos.length - 1}</span>}
            </button>
          );
        })}
        <div className="gallery-score">
          Gallery wall: <b>{view.wallPoints}</b> points
          {!hung.length && <span> · Nothing on the wall yet. Open a door!</span>}
        </div>
      </div>
      <PrivateStash view={view} onPhoto={onPhoto} />
    </div>
  );
}

/** A greedy player's private collection, shown only to them (and their team). */
function PrivateStash({ view, onPhoto }: { view: GameView; onPhoto: (id: string) => void }) {
  const ids = [...(view.me?.stash?.roomIds ?? []), ...(view.me?.collection ?? [])];
  if (!ids.length) return null;
  const rooms = view.rooms.filter((r) => ids.includes(r.id));
  return (
    <div className="private-stash">
      <h4>{view.me?.stash ? 'The Greedy board (only Greedies see this)' : 'Your private collection (only you see this)'}</h4>
      {view.me?.stash && <p className="muted small">Each photo sits in the pocket of the Greedy who took it. If that Greedy is shown out, it goes back on the guest board.</p>}
      <div className="row wrap">
        {rooms.flatMap((r) => {
          const owner = view.me?.stash?.pockets[r.id];
          const who = owner ? (owner === view.me?.id ? 'your pocket' : `${view.players.find((p) => p.id === owner)?.name ?? '?'}'s pocket`) : null;
          return (r.photos ?? []).map((ph) => (
            <button key={ph.id} className="thumb small pocket-thumb" onClick={() => onPhoto(ph.id)}>
              <PhotoCard photo={ph} />
              {who && <span className="pocket-tag">In {who}</span>}
            </button>
          ));
        })}
      </div>
    </div>
  );
}

export function PhotoViewer({
  view,
  photoId,
  onClose,
  onZoom,
  onSwitch,
}: {
  view: GameView;
  photoId: string;
  onClose: () => void;
  onSwitch: (id: string) => void;
  onZoom: (z: { x: number; y: number; scale: number } | null) => void;
}) {
  const room = view.rooms.find((r) => r.photos?.some((p) => p.id === photoId));
  const photo = room?.photos?.find((p) => p.id === photoId);
  if (!room || !photo) return null;
  const idx = room.photos!.indexOf(photo);
  const me = view.players.find((p) => p.id === view.me?.id);
  const mark = view.you === 'host' ? `${view.hostName} (host)` : me?.name ?? 'guest';
  const save = (kind: string) => view.you === 'player' && sendSave(photo.id, kind);
  return (
    <div className="viewer-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="viewer">
        <button className="modal-x" onClick={onClose} aria-label="Close">
          ×
        </button>
        <div
          className="viewer-photo"
          onClick={(e) => {
            const el = e.currentTarget;
            const zoomed = el.classList.toggle('zoomed');
            const rect = el.getBoundingClientRect();
            const x = (e.clientX - rect.left) / rect.width;
            const y = (e.clientY - rect.top) / rect.height;
            el.style.transformOrigin = `${x * 100}% ${y * 100}%`;
            onZoom(zoomed ? { x, y, scale: 2.2 } : null);
          }}
        >
          <PhotoCard photo={photo} watermark={mark} big onSave={save} />
        </div>
        <div className="viewer-foot">
          <span>
            <b>{room.name}</b> · {photo.tierName} · photo {idx + 1} of {room.photos!.length}
          </span>
          <span className="row">
            {room.photos!.length > 1 &&
              room.photos!.map((p, i) => (
                <button key={p.id} className={`btn tiny ${p.id === photoId ? 'on' : ''}`} onClick={() => onSwitch(p.id)}>
                  {i + 1}
                </button>
              ))}
            {view.you === 'player' && <DownloadButton view={view} photo={photo} />}
            {view.phase === 'night' && view.me?.role === 'lockpicker' && !view.me.out && room.where === 'wall' && (() => {
              const g = view.me!.greedyAct;
              const on = g?.kind === 'lift' && g.roomId === room.id;
              const resting = view.me!.picks < LIFT_PICKS;
              if (room.tradeIn) return <span className="muted small">📌 Pinned: a trade-in can't be lifted.</span>;
              return (
                <button
                  className={`btn tiny ${on ? 'on' : ''}`}
                  disabled={resting}
                  title={resting ? `Lifting takes ${LIFT_PICKS} lockpicks` : `Spend ${LIFT_PICKS} lockpicks to lift these photos into the stash. You skip your own try.`}
                  onClick={() => send({ t: 'greedyAct', act: on ? null : { kind: 'lift', roomId: room.id } })}
                >
                  {on ? 'Lifting tonight · call off' : 'Lift tonight'}
                </button>
              );
            })()}
            {view.phase === 'night' && view.me?.role === 'collector' && !view.me.out && room.where === 'wall' && (
              <button
                className={`btn tiny ${view.me.collect?.swipe && view.me.collect.roomId === room.id ? 'on' : ''}`}
                title="Your move tonight: take these photos for your private collection"
                onClick={() => send({ t: 'collect', plan: view.me!.collect?.swipe && view.me!.collect.roomId === room.id ? null : { roomId: room.id, keys: [], swipe: true } })}
              >
                {view.me.collect?.swipe && view.me.collect.roomId === room.id ? 'Swiping tonight · call off' : 'Swipe tonight'}
              </button>
            )}
            <button className="btn tiny ghost" onClick={() => alert('Reporting comes with hosting. In the real game this hides the photo at once while it is reviewed.')}>
              Report
            </button>
          </span>
        </div>
        <PhotoComments view={view} photoId={photo.id} />
        <p className="muted small center">Click to zoom. Your name is burned into every copy you see. The host can see what you have open.</p>
      </div>
    </div>
  );
}

/** Comments under a photo. Guests write them; the host can pick one favourite per photo and gift its writer a key. */
function PhotoComments({ view, photoId }: { view: GameView; photoId: string }) {
  const [text, setText] = useState('');
  const list = view.comments.filter((c) => c.photoId === photoId);
  const isHost = view.you === 'host';
  const picked = list.some((c) => c.favourite);
  const mine = list.filter((c) => c.playerId === view.me?.id).length;
  const canWrite = view.you === 'player' && mine < COMMENTS_PER_PHOTO;
  const listRef = useAutoScroll(list.length); // the box keeps its size; new comments scroll into view
  return (
    <div className="photo-comments">
      <div className="comments-head">
        <b>Comments</b>
        {isHost && list.length > 0 && <span className="muted small">{picked ? 'You picked your favourite on this photo.' : 'Pick your favourite to gift its writer a key.'}</span>}
        {!isHost && <span className="muted small">The host may gift a key for their favourite.</span>}
      </div>
      <div className="comments-list" ref={listRef}>
        {!list.length && <p className="muted small">No comments yet.{view.you === 'player' ? ' Be the first.' : ''}</p>}
        {list.map((c) => (
          <div key={c.id} className={`comment ${c.favourite ? 'fav' : ''}`}>
            <b>{c.playerName}</b> <span>{c.text}</span>
            {c.favourite && <span className="fav-badge">★ Host's favourite</span>}
            {isHost && !picked && (
              <button className="btn tiny" onClick={() => send({ t: 'favComment', id: c.id })} title="Gives this guest a random key">
                Favourite · gift a key
              </button>
            )}
          </div>
        ))}
      </div>
      {canWrite && (
        <form
          className="comment-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            send({ t: 'comment', photoId, text });
            setText('');
          }}
        >
          <input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Say something about this photo…" aria-label="Your comment" />
          <button className="btn tiny primary" disabled={!text.trim()}>
            Post
          </button>
        </form>
      )}
      {view.you === 'player' && !canWrite && <p className="muted small">You've left {COMMENTS_PER_PHOTO} comments on this photo.</p>}
    </div>
  );
}

/** Ask the host for a clean copy; once they say yes, download it without the watermark. */
function DownloadButton({ view, photo }: { view: GameView; photo: PhotoView }) {
  const req = [...(view.me?.downloads ?? [])].reverse().find((d) => d.photoId === photo.id);
  if (req?.status === 'approved')
    return (
      <button className="btn tiny primary" onClick={() => downloadClean(photo)}>
        Download
      </button>
    );
  if (req?.status === 'pending') return <span className="pill">Asked the host…</span>;
  return (
    <button className="btn tiny" onClick={() => send({ t: 'downloadRequest', photoId: photo.id })} title="The host decides">
      {req?.status === 'declined' ? 'Host said no · ask again' : 'Ask to download'}
    </button>
  );
}

/** The clean copy comes from the server, which checks the host said yes. */
function downloadClean(photo: PhotoView) {
  if (photo.src) {
    const a = document.createElement('a');
    a.href = `${photo.src}&dl=1`;
    a.download = `${photo.label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.webp`;
    a.click();
    return;
  }
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 1200;
  const g = c.getContext('2d')!;
  const h = photo.hue;
  const lin = g.createLinearGradient(0, 0, c.width, c.height);
  lin.addColorStop(0, `hsl(${h} 35% 38%)`);
  lin.addColorStop(1, `hsl(${(h + 40) % 360} 40% 22%)`);
  g.fillStyle = lin;
  g.fillRect(0, 0, c.width, c.height);
  for (const [x, y, r, hue, l] of [[0.3, 0.3, 0.55, h, 72], [0.75, 0.7, 0.6, (h + 60) % 360, 55]] as const) {
    const rad = g.createRadialGradient(c.width * x, c.height * y, 0, c.width * x, c.height * y, c.height * r);
    rad.addColorStop(0, `hsl(${hue} 55% ${l}%)`);
    rad.addColorStop(1, 'transparent');
    g.fillStyle = rad;
    g.fillRect(0, 0, c.width, c.height);
  }
  g.fillStyle = 'rgba(255,250,240,.9)';
  g.font = '32px sans-serif';
  g.fillText(`${photo.tierName} · ${photo.label}`, 30, c.height - 40);
  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = `${photo.label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  a.click();
}

function sendSave(photoId: string, kind: string) {
  send({ t: 'saveAttempt', photoId, kind });
}
