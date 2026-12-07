// Lite mode pieces: lock meters, blurred teasers, door toasts, the nightly prize and the party goal.
import { useEffect, useRef, useState } from 'react';
import { GAGS, LITE_BLURBS, LITE_GUEST_FACTOR, SHAPES, type FeedItem, type GameView, type RoomView, type Shape } from '../../shared/types.ts';
import { ReadyButton } from './PlayerSide.tsx';
import { send } from './net.ts';
import { KeyIcon, Modal, PhotoCard, art, boing, roomPlaceName, sfx } from './ui.tsx';
import { TradeCard } from './Trade.tsx';

export const isLite = (view: GameView) => view.mode === 'lite';

export const LITE_HOWTO: Record<string, string[]> = {
  guest: [
    'Night: tap a door and peek through the keyhole. You learn whether anything is inside (every floor has an empty door or two) and see one of its picky keyholes; others may see a different one. Or stay by the photo board for a key. Everyone also wins a little prize.',
    'Morning: tap the door you peeked at and tell the table what you saw (true or not). Every door card lists who said what. Then vote for the door of the day.',
    'Day: turn one key in that door, or hold your keys (you find an extra one tonight). Everyone sees who turned which key, and who held.',
    'Keyholes stay turned. On floors 4 and 5 the photo is cut in half behind two doors: find both halves for double points.',
    'Each tier is much harder than the one below: bigger locks, more picky keyholes, far more points. Locks on floors 2 to 5 also have a jammed keyhole (⛓) for every tier below them. Keys cannot turn it; it clicks free when that tier is found. Finding a tier also shows a picky keyhole on the floor above and gives everyone a key.',
    'Trade-ins: by day, anyone can put two whole photos from the guest board to a vote. If most say yes, they leave the board and the host adds a brand-new photo one tier above the higher one. That counts as finding the tier, so it can skip a hard lock.',
    `The master bedroom stays sealed until a photo from every tier is found. When it opens the party ends: the Guests win if their board holds at least ${LITE_GUEST_FACTOR === 2 ? 'twice' : `${LITE_GUEST_FACTOR} times`} the Greedy board's points. Show the Lockpicker out and you win at once, with a victory lap through every door. But every innocent guest you show out lets the Lockpickers empty a door, and too many wrong guesses (one more than there are Lockpickers) hands them the win.`,
  ],
  locksmith: [
    'Like everyone: turn one key a day, peek or rest at night.',
    'Your light touch: when you peek at a lock at night, you also turn one of its keyholes for free. Nobody learns it was you.',
  ],
  butler: [
    'Like everyone: turn one key a day, peek or rest at night.',
    'Each night, guard one whole floor or the photo board, in the "Stand guard tonight" box. No Lockpicker can pick any door on that floor (or lift from the board) tonight. Guard the floor with the lock closest to opening!',
    'Not the same floor two nights running, except the top floor: you may guard the master bedroom every night.',
  ],
  lockpicker: [
    `You win if, when the master bedroom opens, the guest board holds less than ${LITE_GUEST_FACTOR === 2 ? 'twice' : `${LITE_GUEST_FACTOR} times`} the points on the Greedy board. Picking the master bedroom yourself is the big prize.`,
    'At night, tap a locked door and pick it. Each lockpick turns several keyholes, and you keep going until it opens or you run out. If you turn the last keyhole, the photos go into your pocket and onto the shared Greedy board. If you are shown out, your pocket goes back to the guest board.',
    'Best trick: wait until the party has nearly opened a door, then snatch it. A Butler on guard stops you.',
    'You get 1 lockpick at the start and 1 more each night. Lifting a photo off the board takes 3.',
    'Everyone sees who turned which key by day. A key that bounces, or holding too often, looks suspicious. Lie about what you peeked at, but carefully.',
  ],
};

/** The keyholes of a lock: filled ones glow, picky ones show their shape (or "?"). */
export function LockMeter({ r, mini = false }: { r: RoomView; mini?: boolean }) {
  if (!r.holes) return null;
  const done = r.holes.filter((h) => h.done).length;
  return (
    <span className={`lock-meter ${mini ? 'mini' : ''} ${r.sealed ? 'sealed' : ''}`} title={r.sealed ? `Sealed until a photo from every tier is found. Still missing: ${r.sealed.map((f) => '★'.repeat(f)).join(', ')}` : `${done} of ${r.holes.length} keyholes turned`}>
      {r.sealed ? (
        <span className="sealed-tag">🔒 Find {r.sealed.map((f) => '★'.repeat(f)).join(' · ')}</span>
      ) : (
        r.holes.map((h, i) =>
          h.jammed ? (
            <span key={i} className="hole jammed" title="Jammed: it clicks free when the next tier below is found. Keys can't turn it.">
              {mini ? '' : '⛓'}
            </span>
          ) : (
            <span key={i} className={`hole ${h.done ? 'done' : ''} ${h.shape === 'any' ? 'any' : h.shape === '?' ? 'unknown' : 'picky'}`}>
              {h.shape !== 'any' && h.shape !== '?' && !mini ? <KeyIcon shape={h.shape} size={18} /> : h.shape === '?' ? '?' : ''}
            </span>
          ),
        )
      )}
      {!mini && !r.sealed && (
        <b className="meter-count">
          {done}/{r.holes.length}
        </b>
      )}
    </span>
  );
}

/** A glimpse of the photo behind a locked door: it clears as keyholes turn. */
export function Teaser({ r }: { r: RoomView }) {
  if (!r.teaser || !r.holes) return null;
  const frac = r.holes.filter((h) => h.done).length / r.holes.length;
  return (
    <div className="teaser" title="It gets clearer as keyholes turn. Empty doors show a decoy.">
      <img src={r.teaser} alt="A blurred glimpse behind the door" draggable={false} onContextMenu={(e) => e.preventDefault()} />
      <span className="teaser-cap">{frac >= 0.6 ? 'Almost there…' : frac > 0 ? 'Getting clearer…' : 'Turn keyholes to see more'}</span>
    </div>
  );
}

/** Turn one of your keys in this lock (lite, by day). */
export function TurnKey({ view, r }: { view: GameView; r: RoomView }) {
  const me = view.me;
  if (!me || me.out || view.phase !== 'pick' || r.status !== 'locked' || !r.holes) return null;
  if (view.bowl.roomId !== r.id) return <p className="muted small">Today everyone turns their key at the {roomPlaceName(view, view.bowl.roomId ?? '')}.</p>;
  if (view.turned[me.id] === 'hold') return <p className="small">You're holding your keys today. You'll find an extra one tonight.</p>;
  const max = view.settings.keysPerDay ?? 1;
  const more = !!view.turned[me.id] && me.keysTurned < max && me.hand.length > 0 && !view.players.find((p) => p.id === me.id)?.ready;
  if (view.turned[me.id] && !more) return <p className="good small">{me.keysTurned > 1 ? `Your ${me.keysTurned} keys are` : 'Your key is'} in the lock. The keys are revealed when everyone is done.</p>;
  const shapes = [...new Set(me.hand)] as Shape[];
  return (
    <div className="room-actions">
      <h4>{more ? `Key ${me.keysTurned} of ${max} is in. Turn another?` : max > 1 ? `Turn up to ${max} keys in the door of the day` : 'Turn one key in the door of the day'}</h4>
      <div className="row wrap">
        {shapes.map((s) => (
          <button key={s} className="btn key-btn" onClick={() => send({ t: 'turnKey', roomId: r.id, shape: s })}>
            <KeyIcon shape={s} size={30} /> {s}
          </button>
        ))}
        {more ? (
          <button className="btn key-btn hold" onClick={() => send({ t: 'ready' })}>
            ✓ Done
          </button>
        ) : (
          <button className="btn key-btn hold" onClick={() => send({ t: 'holdKey' })} title="Keep your keys today. You find an extra key tonight.">
            ✋ Hold my keys
          </button>
        )}
        {!shapes.length && <span className="muted">Your pockets are empty, so holding is all you can do.</span>}
      </div>
      <p className="muted small">When everyone has chosen, the keys are revealed one by one, with who turned each. Keys that turn stay in the lock for good; a key that fits nowhere comes back to you. Holding saves your keys and finds you an extra one tonight, but everyone sees you held.</p>
    </div>
  );
}

/** Pop-up toasts for clicks, near misses, openings and thefts, with sound. */
export function FeedToasts({ view, muted }: { view: GameView; muted: boolean }) {
  const seen = useRef<Set<string> | null>(null);
  const [shown, setShown] = useState<FeedItem[]>([]);
  useEffect(() => {
    if (!seen.current) {
      seen.current = new Set(view.feed.map((f) => f.id)); // don't replay old ones after a refresh
      return;
    }
    const fresh = view.feed.filter((f) => !seen.current!.has(f.id));
    if (!fresh.length) return;
    for (const f of fresh) seen.current.add(f.id);
    const last = fresh[fresh.length - 1];
    if (last.kind === 'open') sfx('chime', muted);
    else if (last.kind === 'click' || last.kind === 'lucky') sfx('clink', muted);
    else if (last.kind === 'bounce') sfx('rattle', muted);
    else if (last.kind === 'steal') sfx('whoosh', muted);
    setShown((s) => [...s, ...fresh].slice(-3));
    const ids = fresh.map((f) => f.id);
    setTimeout(() => setShown((s) => s.filter((x) => !ids.includes(x.id))), 4500);
  }, [view.feed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown.length) return null;
  return (
    <div className="feed-toasts">
      {shown.map((f) => (
        <div key={f.id} className={`feed-toast ${f.kind}`}>
          {f.kind === 'open' && <div className="burst small" />}
          <span>{f.text}</span>
        </div>
      ))}
    </div>
  );
}

/** The score line: the guest board against the Greedy board, and which tiers have been found (the master bedroom's seal). */
export function GoalBar({ view }: { view: GameView }) {
  if (!isLite(view) || ['lobby', 'volunteer'].includes(view.phase)) return null;
  const need = LITE_GUEST_FACTOR * view.greedyPoints;
  const ahead = view.wallPoints >= need && view.wallPoints > 0;
  const master = view.rooms.find((r) => r.floor === 6 && r.holes);
  return (
    <div className="goal-bar" title={`When the master bedroom opens, the Guests win if their board holds at least ${LITE_GUEST_FACTOR}× the Greedy board.`}>
      <span className="goal-label">
        Guest board <b>{view.wallPoints}</b> · Greedy board <b>{view.greedyPoints}</b>
        {view.wallPoints + view.greedyPoints > 0 && <span className={`small ${ahead ? 'good' : 'bad'}`}> {ahead ? ' (on track)' : ` (guests need ${need})`}</span>}
      </span>
      <span className="tier-track" title="Tiers with a photo found. The master bedroom opens for keys once every tier below it is found.">
        {[1, 2, 3, 4, 5].map((f) => (
          <span key={f} className={`tier-pip ${view.tiersFound.includes(f) ? 'found' : ''}`}>
            {'★'.repeat(f)}
          </span>
        ))}
        <span className={`tier-pip master ${master?.sealed ? '' : 'found'}`}>{master?.sealed ? '🔒 Master' : master?.status === 'locked' ? '🗝️ Master' : 'Master'}</span>
      </span>
      <span className="muted small">Day {Math.max(1, view.round)}</span>
    </div>
  );
}

/** Last night's prize, revealed like a scratch card. */
export function PrizeCard({ view, muted }: { view: GameView; muted: boolean }) {
  const r = view.me?.reward;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!r) return;
    const t = setTimeout(() => {
      setOpen(true);
      if (r.rarity === 'legendary' || r.rarity === 'epic') {
        sfx('chime', muted);
        boing(muted);
      } else sfx('clink', muted);
    }, 900);
    return () => clearTimeout(t);
  }, [r?.round]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r || r.round !== view.morningRound) return null;
  return (
    <div className={`prize ${r.rarity} ${open ? 'open' : 'shaking'}`}>
      {!open ? (
        <span className="prize-box">🎁</span>
      ) : (
        <>
          <span className="prize-rarity">{{ common: 'Prize', rare: 'Rare prize!', epic: 'Epic prize!', legendary: 'LEGENDARY!' }[r.rarity]}</span>
          <span className="prize-text">{r.text}</span>
        </>
      )}
    </div>
  );
}

export function liteRoleText(role: string) {
  return LITE_BLURBS[role as keyof typeof LITE_BLURBS];
}

/** The room card in lite mode. */
export function LiteRoomModal({ view, r, onClose, onPhoto }: { view: GameView; r: RoomView; onClose: () => void; onPhoto: (id: string) => void }) {
  const me = view.me;
  const isHost = view.you === 'host';
  const night = view.phase === 'night' && me && !me.out;
  const floor = view.floors[r.floor - 1];
  const notes = me?.notebook.filter((n) => n.roomId === r.id) ?? [];
  const choice = me?.night;
  let status = 'Locked';
  if (r.status === 'opened') status = r.where === 'wall' ? 'Open: the photos are on the board' : r.where === 'pulled' ? 'The host pulled these photos' : 'Opened, then lifted: the frame is empty';
  if (r.status === 'stolen') status = 'A Lockpicker got in during the night';
  if (r.status === 'emptyOpened') status = 'Empty! Nothing in here but a gag.';
  const here = view.players.filter((p) => view.turned[p.id] === r.id).map((p) => p.name);
  return (
    <Modal onClose={onClose} className="room-modal">
      <div className="room-head">
        <img className="room-door" src={art(r.status === 'locked' ? (r.floor === 6 ? 'door_double' : 'door_closed') : 'door_open')} alt="" />
        <div>
          <div className="muted small">
            Floor {r.floor} · {floor.tierName} · {r.points} point{r.points === 1 ? '' : 's'} a photo
          </div>
          <h2>{r.name}</h2>
          <div className="status-line">{status}</div>
          {r.status === 'locked' && <LockMeter r={r} />}
          {r.status === 'locked' && !r.sealed && (
            <p className="muted small">
              Grey keyholes take any key. Coloured ones only take that shape; "?" is a picky keyhole you haven't seen yet. {r.floor === 6 && 'Opening the master bedroom ends the party.'}
            </p>
          )}
          {here.length > 0 && <p className="small">Turned a key here today: {here.join(', ')}</p>}
        </div>
      </div>
      {night && r.status === 'locked' && !(me!.role === 'lockpicker' && me!.greedyAct) && (
        <div className="room-actions peek-box">
          <button className={`btn primary big ${choice?.kind === 'peek' && choice.roomId === r.id ? 'on' : ''}`} onClick={() => send({ t: 'night', choice: { kind: 'peek', roomId: r.id } })}>
            {choice?.kind === 'peek' && choice.roomId === r.id ? '👁 Peeking here tonight' : '👁 Peek through the keyhole'}
          </button>
          <span className="muted small"> See whether anything is inside, and one of its picky keyholes. You find out in the morning{me!.role === 'locksmith' ? '. Your light touch also turns a keyhole' : ''}.</span>
        </div>
      )}
      {r.status === 'locked' && <Teaser r={r} />}
      {r.sealed && <p className="small">Sealed until a photo from every tier is found. Still missing: {r.sealed.map((f) => '★'.repeat(f)).join(', ')}.</p>}
      <Said view={view} r={r} />
      {['morning', 'pick', 'plan'].includes(view.phase) && me && !me.out && r.status === 'locked' && !r.sealed && <TellTable view={view} r={r} />}
      {view.phase === 'morning' && me && !me.out && r.status === 'locked' && !r.sealed && (
        <div className="room-actions">
          <button className={`btn primary ${me.pickVote === r.id ? 'on' : ''}`} onClick={() => send({ t: 'pickVote', roomId: r.id })}>
            {me.pickVote === r.id ? 'You voted for this door' : 'Vote: door of the day'}
          </button>
        </div>
      )}
      {r.photos && r.photos.length > 0 && r.status !== 'locked' && (
        <div className="room-photos">
          {r.photos.map((ph) => (
            <button key={ph.id} className="thumb" onClick={() => onPhoto(ph.id)}>
              <PhotoCard photo={ph} />
            </button>
          ))}
        </div>
      )}
      <TurnKey view={view} r={r} />
      {night && me!.role === 'butler' && r.status === 'locked' && (() => {
        const mine = typeof me!.power === 'object' && me!.power?.kind === 'room' && view.rooms.find((x) => x.id === (me!.power as { roomId: string }).roomId)?.floor === r.floor;
        const last = me!.lastGuard === `floor:${r.floor}` && r.floor !== MASTER_FLOOR(view);
        return (
          <button className={`btn ${mine ? 'on primary' : ''}`} disabled={last} onClick={() => send({ t: 'power', target: mine ? null : { kind: 'room', roomId: r.id } })}>
            {last ? 'You guarded this floor last night' : mine ? `✓ Guarding this floor tonight (floor ${r.floor}) · tap to call off` : `Butler: guard this floor tonight (floor ${r.floor})`}
          </button>
        );
      })()}
      {night && me!.role === 'lockpicker' && r.status === 'locked' && !r.sealed && (() => {
        const mine = me!.greedyAct?.kind === 'pick' && me!.greedyAct.roomId === r.id;
        return (
          <div className="room-actions greedy">
            <button className={`btn ${mine ? 'on' : ''}`} disabled={!me!.picks && !mine} onClick={() => send({ t: 'greedyAct', act: mine ? null : { kind: 'pick', roomId: r.id } })}>
              {!me!.picks ? 'You have no lockpicks' : mine ? 'Picking it tonight · call off' : `Pick this lock tonight (${me!.picks} lockpick${me!.picks === 1 ? '' : 's'})`}
            </button>
            <p className="muted small">Your lockpicks break one by one until the lock opens or you run out. Turn the last keyhole and the photos are yours. Everyone sees the scratches.</p>
          </div>
        );
      })()}
      {notes.length > 0 && (
        <div className="room-notes">
          <h4>Your notes</h4>
          {notes.map((n, i) => (
            <div key={i} className={`note ${n.tone}`}>
              <span className="muted small">N{n.round}</span> {n.text}
            </div>
          ))}
        </div>
      )}
      {(isHost || (!!me && me.id === view.leaderId && r.status !== 'locked')) && r.photos && r.photos.length > 0 && r.where !== 'pulled' && (
        <div className="room-actions">
          <button className="btn danger" onClick={() => send({ t: 'pull', roomId: r.id })}>
            Pull these photos for everyone
          </button>
        </div>
      )}
    </Modal>
  );
}

/** Who told the table what about this door. */
function Said({ view, r }: { view: GameView; r: RoomView }) {
  const said = r.said ?? [];
  if (!said.length || r.status !== 'locked') return null;
  // one line per person per day: "full, needs a Star"
  const rows = new Map<string, { by: string; round: number; full?: boolean; shapes: Shape[] }>();
  for (const c of said) {
    const k = `${c.by}|${c.round}`;
    const row = rows.get(k) ?? { by: c.by, round: c.round, shapes: [] };
    if (c.full !== undefined) row.full = c.full;
    if (c.shape && !row.shapes.includes(c.shape)) row.shapes.push(c.shape);
    rows.set(k, row);
  }
  return (
    <div className="said">
      <h4>What people said about this door</h4>
      {[...rows.values()].reverse().map((x, i) => (
        <div key={i} className="said-row small">
          <span className="muted">Day {x.round}</span> <b>{x.by}</b>: {x.full === false ? 'empty' : x.full ? 'something inside' : 'a picky keyhole'}
          {x.shapes.map((s) => (
            <span key={s} className="said-key">
              {' '}
              <KeyIcon shape={s} size={16} /> {s}
            </span>
          ))}
        </div>
      ))}
      {view.you === 'player' && <p className="muted small">Anyone can lie. Check who said what once the door opens.</p>}
    </div>
  );
}

/** Tell the table what you saw at a door. It goes in the chat and on the door's card, so it can be checked later. */
export function TellTable({ view, r }: { view: GameView; r: RoomView }) {
  const [shape, setShape] = useState<Shape | null>(null);
  const mine = view.me?.notebook.some((n) => n.roomId === r.id && n.text.startsWith('You peeked'));
  return (
    <div className="room-actions tell">
      <h4>Tell the table about this door</h4>
      <p className="muted small">
        {mine
          ? 'You peeked here, so you know the truth. Share it, or bluff.'
          : "You haven't peeked here, so anything you say is a guess or a bluff. Peeking happens at night: tap this door then and choose Peek."}
      </p>
      <div className="row wrap">
        {SHAPES.map((s) => (
          <button key={s} className={`btn tiny ${shape === s ? 'on' : ''}`} onClick={() => setShape(shape === s ? null : s)} title={`A picky keyhole takes a ${s}`}>
            <KeyIcon shape={s} size={18} />
          </button>
        ))}
      </div>
      <div className="row wrap">
        <button className="btn tiny primary" onClick={() => send({ t: 'claim', roomId: r.id, full: true, shape })}>
          Something inside{shape ? `, needs a ${shape}` : ''}
        </button>
        <button className="btn tiny" onClick={() => send({ t: 'claim', roomId: r.id, full: false, shape: null })}>
          Looks empty
        </button>
      </div>
    </div>
  );
}

/** Morning: vote for the door of the day. */
export function DoorOfDayVote({ view }: { view: GameView }) {
  const me = view.me!;
  const options = view.rooms.filter((r) => r.status === 'locked' && !r.sealed && r.holes);
  const total = Math.max(1, view.pickTally.reduce((a, t) => a + t.votes, 0));
  return (
    <div className="panel vote-board">
      <h3 className="panel-title">Door of the day</h3>
      <p className="small muted">Tell the table what you saw (tap a door), pool the clues, then vote. Everyone turns a key in this door, or holds.</p>
      {options.map((r) => {
        const t = view.pickTally.find((x) => x.id === r.id);
        const pct = Math.round(((t?.votes ?? 0) * 100) / total);
        return (
          <button key={r.id} className={`vote-row ${me.pickVote === r.id ? 'on' : ''}`} onClick={() => send({ t: 'pickVote', roomId: r.id })}>
            <span className="vote-name">
              {r.name}
              <i>
                <LockMeter r={r} mini={false} />
              </i>
            </span>
            <span className="vote-bar">
              <span style={{ width: `${pct}%` }} />
            </span>
            <span className="vote-n" title={t?.voters.join(', ')}>
              {t?.votes ?? 0}
            </span>
          </button>
        );
      })}
      <ReadyButton view={view} label="Skip my vote" />
      <TradeCard view={view} />
    </div>
  );
}

/** At the door of the day: pick your one key, in secret. */
export function DoorOfDayPanel({ view }: { view: GameView }) {
  const me = view.me!;
  const r = view.rooms.find((x) => x.id === view.bowl.roomId);
  const waiting = view.players.filter((p) => !p.out && !view.turned[p.id] && !p.ready).map((p) => (p.connected ? p.name : `${p.name} (away)`));
  if (!r) return null;
  return (
    <div className="panel">
      <h3 className="panel-title">At the {r.name}</h3>
      <LockMeter r={r} />
      <TurnKey view={view} r={r} />
      <p className="muted small">Chosen: {view.players.filter((p) => view.turned[p.id]).map((p) => p.name).join(', ') || 'nobody yet'}</p>
      <p className="muted small">Waiting for: {waiting.join(', ') || 'nobody'}</p>
    </div>
  );
}

/** The reveal at the door of the day: keys come out one by one, then the door opens or doesn't. */
export function RevealOverlay({ view, muted, onClose }: { view: GameView; muted: boolean; onClose: () => void }) {
  const rv = view.reveal!;
  const r = view.rooms.find((x) => x.id === rv.roomId);
  const [step, setStep] = useState(0); // how many keys shown
  const finished = step >= rv.steps.length;
  useEffect(() => {
    if (finished) {
      const t = setTimeout(() => {
        if (rv.opened) {
          sfx('chime', muted);
          boing(muted);
        } else sfx('rattle', muted);
      }, 300);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      const s = rv.steps[step];
      sfx(s.ok ? 'clink' : 'rattle', muted);
      setStep(step + 1);
    }, step === 0 ? 900 : 1100);
    return () => clearTimeout(t);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = step ? rv.steps[step - 1].done : rv.startDone;
  const last = step ? rv.steps[step - 1] : null;
  return (
    <Modal onClose={onClose} className="morning-modal reveal-modal">
      <h2 className="center">The {r?.name ?? 'door'}</h2>
      <div className={`morning-stage ${finished ? (rv.opened ? 'opened' : 'stuck') : 'suspense'}`}>
        {finished && rv.opened && <div className="burst" />}
        <img className="morning-door" src={art(finished && rv.opened ? 'door_open' : 'door_closed')} alt="" />
        {finished && rv.gag && <img className="gag-pop" src={art(`gag_${rv.gag}`)} alt="" />}
      </div>
      <div className="reveal-meter">
        {Array.from({ length: rv.total }, (_, i) => (
          <span key={i} className={`hole ${i < done ? 'done' : ''}`} />
        ))}
        <b>
          {done}/{rv.total}
        </b>
      </div>
      <div className="reveal-keys">
        {rv.steps.slice(0, step).map((s, i) => (
          <span key={i} className={`reveal-key ${s.ok ? 'ok' : 'bounce'} ${s.picky ? 'picky' : ''}`} title={s.ok ? (s.picky ? 'Turned a picky keyhole!' : 'Turned a keyhole') : 'Bounced'}>
            <KeyIcon shape={s.shape} size={34} />
            <b className="reveal-by">{s.by}</b>
            <i>{s.ok ? (s.picky ? 'picky!' : 'click') : 'bounce'}</i>
          </span>
        ))}
        {!rv.steps.length && <p className="muted">Nobody turned a key.</p>}
      </div>
      <p className="center reveal-line">
        {!finished
          ? last
            ? last.ok
              ? last.picky
                ? `${last.by}'s ${last.shape} turns a picky keyhole!`
                : `${last.by}: click!`
              : `${last.by}'s ${last.shape} won't turn…`
            : 'The keys go in one by one…'
          : rv.opened
            ? rv.empty
              ? `It opens... on an empty room, and ${rv.gag ? GAGS[rv.gag].toLowerCase() : 'nothing is inside.'}`
              : rv.completed
                ? 'It opens, and the photo is COMPLETE! Double points!'
                : 'It opens! A new photo goes on the board.'
            : rv.total - done === 1
              ? 'So close! One keyhole left.'
              : `Not today. ${rv.total - done} keyholes left, and they stay as they are.`}
      </p>
      {finished && rv.held.length > 0 && <p className="center muted small">Held their keys: {rv.held.join(', ')}</p>}
      {finished && rv.nobody.length > 0 && <p className="center muted small">Did nothing: {rv.nobody.join(', ')}</p>}
      <div className="center">
        <button className="btn primary" disabled={!finished} onClick={onClose}>
          {finished ? 'Continue' : '…'}
        </button>
        {!finished && (
          <button className="btn ghost tiny" onClick={() => setStep(rv.steps.length)}>
            Skip
          </button>
        )}
      </div>
    </Modal>
  );
}

/** Lite morning: your prize, then each thing that happened, one card at a time. */
export function MorningSteps({ view, muted, onClose }: { view: GameView; muted: boolean; onClose: () => void }) {
  const items = view.morning;
  const hasPrize = !!view.me?.reward && view.me.reward.round === view.morningRound;
  const cards = (hasPrize ? 1 : 0) + items.length;
  const [i, setI] = useState(0);
  useEffect(() => {
    const idx = i - (hasPrize ? 1 : 0);
    const it = idx >= 0 ? items[idx] : null;
    if (!it) return;
    if (it.kind === 'letIn' || it.kind === 'lifted') sfx('whoosh', muted);
    else sfx('clink', muted);
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  const idx = i - (hasPrize ? 1 : 0);
  const it = idx >= 0 ? items[idx] : null;
  const last = i >= cards - 1;
  return (
    <Modal onClose={onClose} className="morning-modal">
      <h2 className="center">Morning {view.morningRound}</h2>
      {cards > 1 && (
        <p className="center muted small">
          {i + 1} of {cards}
        </p>
      )}
      {i === 0 && hasPrize && <PrizeCard view={view} muted={muted} />}
      {it && (
        <div className={`morning-card ${it.kind}`} key={i}>
          {(it.kind === 'letIn' || it.kind === 'lifted') && (() => {
            const src = view.rooms.find((r) => r.id === it.roomId)?.stolenTeaser;
            return (
              <div className="stolen-photo">
                {src ? <img src={src} alt="A blurred glimpse of the stolen photo" draggable={false} onContextMenu={(e) => e.preventDefault()} /> : <div className="stolen-blank" />}
                <span className="stolen-stamp">STOLEN</span>
              </div>
            );
          })()}
          <p>{it.text}</p>
        </div>
      )}
      {!cards && <p className="center muted">A quiet night.</p>}
      <div className="center">
        <button className="btn primary" onClick={() => (last ? onClose() : setI(i + 1))}>
          {last ? 'To the table' : 'Next'}
        </button>
      </div>
    </Modal>
  );
}

const MASTER_FLOOR = (view: GameView) => Math.max(...view.rooms.map((r) => r.floor));

/** The Butler's night job, always in view: pick a floor (every door on it is safe tonight) or the photo board. */
export function ButlerGuard({ view }: { view: GameView }) {
  const me = view.me!;
  if (view.mode !== 'lite' || me.role !== 'butler' || me.out || view.phase !== 'night') return null;
  const floors = [...new Set(view.rooms.filter((r) => r.status === 'locked').map((r) => r.floor))].sort((a, b) => a - b);
  const cur = me.power && typeof me.power !== 'string' ? (me.power.kind === 'wall' ? 'wall' : `floor:${view.rooms.find((r) => r.id === (me.power as { roomId: string }).roomId)?.floor}`) : null;
  const pick = (key: string, target: { kind: 'wall' } | { kind: 'room'; roomId: string }) => send({ t: 'power', target: cur === key ? null : target });
  return (
    <div className="panel butler-guard">
      <h3 className="panel-title">🛡 Stand guard tonight</h3>
      <p className="small muted">Pick one floor: no Lockpicker can pick any door on it tonight. Or guard the photo board so nothing is lifted. Not the same one two nights running.</p>
      <div className="row wrap">
        {floors.map((f) => {
          const key = `floor:${f}`;
          const last = me.lastGuard === key && f !== MASTER_FLOOR(view);
          const first = view.rooms.find((r) => r.floor === f && r.status === 'locked')!;
          return (
            <button key={f} className={`btn small ${cur === key ? 'on primary' : ''}`} disabled={last} title={last ? 'You guarded this floor last night' : undefined} onClick={() => pick(key, { kind: 'room', roomId: first.id })}>
              {cur === key ? `✓ Guarding floor ${f}` : `Floor ${f}`}
            </button>
          );
        })}
        <button className={`btn small ${cur === 'wall' ? 'on primary' : ''}`} disabled={me.lastGuard === 'wall'} onClick={() => pick('wall', { kind: 'wall' })}>
          {cur === 'wall' ? '✓ Guarding the photo board' : 'Photo board'}
        </button>
      </div>
      <p className={`small ${cur ? 'good' : 'bad'}`}>{cur ? (cur === 'wall' ? 'You are guarding the photo board tonight.' : `You are guarding floor ${cur.slice(6)} tonight.`) : 'You are not guarding anything yet.'}</p>
    </div>
  );
}
