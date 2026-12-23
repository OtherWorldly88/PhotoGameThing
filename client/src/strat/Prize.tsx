import { useEffect, useState } from 'react';
import type { StratView } from '../../../shared/strat/room.ts';
import { Modal } from '../ui.tsx';
import { useMovie } from './film.ts';
import { send } from './net.ts';

/** After the attackers win: the board is cleared, and the image can be opened. The defenders see who has it open. */
export function Prize({ view }: { view: StratView }) {
  const [open, setOpen] = useState(false);
  const image = useMovie(view.picture!, view.movie);
  const attacking = view.side === 'attacker';
  const told = view.members.find((m) => m.id === view.you)?.viewing === 'now';
  useEffect(() => {
    if (!attacking) return;
    const tell = () => {
      const now = open && !document.hidden;
      if (now !== told) send({ t: 'viewing', on: now });
    };
    tell();
    document.addEventListener('visibilitychange', tell);
    return () => document.removeEventListener('visibilitychange', tell);
  }, [attacking, open, told]);
  // switching back to the battlefield closes the image too
  useEffect(() => () => void (attacking && send({ t: 'viewing', on: false })), [attacking]);
  const looking = view.members.filter((m) => m.side === 'attacker' && m.viewing === 'now').map((m) => m.name);
  const seen = view.members.filter((m) => m.side === 'attacker' && m.viewing === 'seen').map((m) => m.name);
  return (
    <>
      <button type="button" className="st-prize" onClick={() => setOpen(true)} aria-label="Open the image">
        <img src={image} alt="The whole image" draggable={false} />
      </button>
      <div className="st-bar" role="status">
        <span className="grow">
          <b>{attacking ? 'The image is yours to view' : looking.length ? `Viewing now: ${looking.join(', ')}` : 'Nobody has the image open right now'}</b>
          <small>{attacking ? `Tap it to open it. Your name is on your copy, and ${view.defenderNames.join(' and ')} can see when you have it open.` : seen.length ? `Has viewed it: ${seen.join(', ')}.` : looking.length ? 'Their name is on the copy they see.' : 'You will see here when an attacker opens it.'}</small>
        </span>
        <button className="btn small primary" onClick={() => setOpen(true)}>
          Open the image
        </button>
      </div>
      {open && (
        <Modal onClose={() => setOpen(false)} wide className="st-viewer">
          <img src={image} alt="The whole image" draggable={false} onContextMenu={(e) => e.preventDefault()} />
        </Modal>
      )}
    </>
  );
}
