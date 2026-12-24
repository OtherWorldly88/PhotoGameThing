import { useEffect, useState, type CSSProperties } from 'react';
import { numbered, type Box } from '../../../shared/strat/layout.ts';
import type { StratMember, StratPrize, StratView } from '../../../shared/strat/room.ts';
import { Modal } from '../ui.tsx';
import { useMovie, useOpened, useVault } from './film.ts';
import { send } from './net.ts';
import { About, Talk } from './Talk.tsx';

/** After the attackers win: the board is cleared. They get it blurred and open the photos one by one, while the defenders see who opens what. */
export function Prize({ view }: { view: StratView }) {
  if (view.prize.length) return <Winnings view={view} />;
  return <WholeImage view={view} />;
}

const place = (b: Box, size: number): CSSProperties => ({ left: `${(b.x / size) * 100}%`, top: `${(b.y / size) * 100}%`, width: `${(b.w / size) * 100}%`, height: `${(b.h / size) * 100}%` });
const names = (list: StratMember[]) => list.map((m) => m.name).join(', ');

function Winnings({ view }: { view: StratView }) {
  const [open, setOpen] = useState<string | null>(null);
  const photos = numbered(view.prize);
  const vault = useVault(view.prize);
  const mine = view.members.find((m) => m.id === view.you)?.viewing;
  const told = mine?.now ?? null;
  const photo = photos.find((p) => p.id === open);
  // a defender can take a photo back while it is open
  const here = photo ? open : null;
  useEffect(() => {
    const tell = () => {
      const now = document.hidden ? null : here;
      if (now !== told) send({ t: 'viewing', id: now });
    };
    tell();
    document.addEventListener('visibilitychange', tell);
    return () => document.removeEventListener('visibilitychange', tell);
  }, [here, told]);
  // switching back to the battlefield closes the photo too
  useEffect(() => () => send({ t: 'viewing', id: null }), []);
  const seen = (id: string) => !!mine?.seen.includes(id);
  return (
    <>
      <div className="st-prize blurred">
        <img src={view.picture!} alt="The whole image, blurred" draggable={false} />
        {view.prize.map((p) => {
          const { no } = photos.find((x) => x.id === p.id)!;
          return (
            <button key={p.id} type="button" className={`st-won ${seen(p.id) ? 'seen' : ''}`} style={place(p, view.rules.board)} onClick={() => setOpen(p.id)} aria-label={`Open photo ${no}`}>
              <b>{no}</b>
            </button>
          );
        })}
      </div>
      <div className="st-bar" role="status">
        <span className="grow">
          <b>{photos.length === 1 ? 'The photo is yours to open' : `The ${photos.length} photos are yours to open`}</b>
          <small>
            Tap one to see it clearly{view.solo ? '' : ' and talk about it'}. Your name is on your copy, and {view.defenderNames.join(' and ')} can see which one you have open.
          </small>
          <span className="st-opens">
            {photos.map((p) => (
              <button key={p.id} type="button" className={`btn tiny ${seen(p.id) ? 'ghost' : ''}`} onClick={() => setOpen(p.id)}>
                Photo {p.no}
                {seen(p.id) ? ' ✓' : ''}
              </button>
            ))}
          </span>
        </span>
      </div>
      {photo && (
        <Modal onClose={() => setOpen(null)} wide className={`st-viewer one ${view.solo ? '' : 'talking'}`}>
          <h2>Photo {photo.no}</h2>
          <div className="st-opened" style={{ '--ratio': photo.w / photo.h } as CSSProperties}>
            {/* shown only once the defenders have been told */}
            {told === photo.id ? <Opened key={photo.id} vault={vault} photo={photo} no={photo.no} /> : <p>Opening…</p>}
          </div>
          {!view.solo && <Talk view={view} photo={photo.id} />}
        </Modal>
      )}
    </>
  );
}
function Opened({ vault, photo, no }: { vault: Map<string, ArrayBuffer>; photo: StratPrize; no: number }) {
  const still = useOpened(vault, photo.sealed.still, photo.still, photo.key, 0);
  const movie = useOpened(vault, photo.sealed.movie, photo.movie, photo.key, 1);
  const src = movie ?? still;
  if (!src) return <p>Opening…</p>;
  return <img src={src} alt={`Photo ${no}`} draggable={false} onContextMenu={(e) => e.preventDefault()} />;
}

/** The clear image: for the defenders, with who is looking at which photo, and for everyone when it is only the built-in picture. */
function WholeImage({ view }: { view: StratView }) {
  const [open, setOpen] = useState(false);
  const image = useMovie(view.picture!, view.movie);
  const photos = numbered(view.photos);
  const attackers = view.members.filter((m) => m.side === 'attacker');
  const now = (id: string) => attackers.filter((m) => m.viewing?.now === id);
  const before = (id: string) => attackers.filter((m) => m.viewing?.seen.includes(id) && m.viewing.now !== id);
  return (
    <>
      <button type="button" className="st-prize" onClick={() => setOpen(true)} aria-label="Open the image">
        <img src={image} alt="The whole image" draggable={false} />
        {photos.map((p) => (
          <span key={p.id} className={`st-won ${now(p.id).length ? 'watched' : ''}`} style={place(p, view.rules.board)} aria-hidden="true">
            <b>{p.no}</b>
            {now(p.id).length > 0 && <i>👁 {names(now(p.id))}</i>}
          </span>
        ))}
      </button>
      <div className="st-bar" role="status">
        <span className="grow">
          <b>{photos.length ? 'Who is looking at what' : 'The whole image'}</b>
          <small>{photos.length ? 'The attackers see it blurred, and open one photo at a time.' : 'No photos were hidden on this board.'}</small>
          {photos.length > 0 && (
            <ul className="st-lookers">
              {photos.map((p) => (
                <li key={p.id}>
                  <About view={view} id={p.id} />
                  <b>Photo {p.no}</b> {now(p.id).length > 0 && <strong>👁 {names(now(p.id))} looking now</strong>}
                  {before(p.id).length > 0 && <span>Seen by {names(before(p.id))}</span>}
                  {!now(p.id).length && !before(p.id).length && <span>Not opened yet</span>}
                </li>
              ))}
            </ul>
          )}
        </span>
      </div>
      {open && (
        <Modal onClose={() => setOpen(false)} wide className={`st-viewer one ${view.solo ? '' : 'talking'}`}>
          <h2>The whole image</h2>
          <div className="st-opened" style={{ '--ratio': 1 } as CSSProperties}>
            <img src={image} alt="The whole image" draggable={false} onContextMenu={(e) => e.preventDefault()} />
          </div>
          {!view.solo && <Talk view={view} beside />}
        </Modal>
      )}
    </>
  );
}
