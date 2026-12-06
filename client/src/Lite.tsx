// Lite mode pieces: lock meters, blurred teasers, door toasts, the nightly prize and the party goal.
import { useEffect, useRef, useState } from 'react';
import { LITE_BLURBS, LITE_ROUNDS, type FeedItem, type GameView, type RoomView, type Shape } from '../../shared/types.ts';
import { ReadyButton } from './PlayerSide.tsx';
import { send } from './net.ts';
import { KeyIcon, Modal, PhotoCard, art, boing, roomPlaceName, sfx } from './ui.tsx';

export const isLite = (view: GameView) => view.mode === 'lite';

export const LITE_HOWTO: Record<string, string[]> = {
  guest: [
    'Night: tap a door and peek through the keyhole. You learn whether anything is inside (some doors are empty) and see one of its picky keyholes; others may see a different one. Or stay by the photo board for a key. Everyone also wins a little prize.',
    'Photos are cut into 2 or 3 pieces behind different doors on the same floor. Find every piece to complete the photo for bonus points.',
    'Morning: share what you saw in the chat, pool the clues, and vote for the door of the day.',
    'Day: everyone turns one key in that door, in secret. Then the keys are revealed one by one. Plain keyholes take any key; picky ones need the right shape, so bring what the party said it needs.',
    'Keyholes stay turned. The party wins by filling the goal bar with photos on the board. Someone may be lying about what they saw.',
  ],
  locksmith: [
    'Like everyone: turn one key a day, peek or rest at night.',
    'Your light touch: when you peek at a lock at night, you also turn one of its keyholes for free. Nobody learns it was you.',
  ],
  butler: [
    'Like everyone: turn one key a day, peek or rest at night.',
    'Each night, guard one door or the photo board: tap a door and press "Guard this door". No Lockpicker can pick or lift there tonight. Guard the lock that is closest to opening!',
    'Not the same place two nights running.',
  ],
  lockpicker: [
    'You win if the party misses its goal or your stash beats the board.',
    'At night, tap a locked door and pick it. Each lockpick turns several keyholes, and you keep going until it opens or you run out. If you turn the last keyhole, the photos go into your pocket and onto the shared Greedy board. If you are shown out, your pocket goes back to the guest board.',
    'Best trick: wait until the party has nearly opened a door, then snatch it. A Butler on guard stops you.',
    'You get 1 lockpick at the start and 1 more each night. Lifting a photo off the board takes 3.',
    "Turn a key each day like everyone else, or people will notice you holding back.",
  ],
};

/** The keyholes of a lock: filled ones glow, picky ones show their shape (or "?"). */
export function LockMeter({ r, mini = false }: { r: RoomView; mini?: boolean }) {
  if (!r.holes) return null;
  const done = r.holes.filter((h) => h.done).length;
  return (
    <span className={`lock-meter ${mini ? 'mini' : ''} ${r.sealed ? 'sealed' : ''}`} title={r.sealed ? `Sealed until ${r.sealed} more door${r.sealed === 1 ? '' : 's'} open` : `${done} of ${r.holes.length} keyholes turned`}>
      {r.sealed ? (
        <span className="sealed-tag">🔒 {r.sealed} more door{r.sealed === 1 ? '' : 's'}</span>
      ) : (
        r.holes.map((h, i) => (
          <span key={i} className={`hole ${h.done ? 'done' : ''} ${h.shape === 'any' ? 'any' : h.shape === '?' ? 'unknown' : 'picky'}`}>
            {h.shape !== 'any' && h.shape !== '?' && !mini ? <KeyIcon shape={h.shape} size={18} /> : h.shape === '?' ? '?' : ''}
          </span>
        ))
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
  if (r.teaserHue === undefined || !r.holes) return null;
  const frac = r.holes.filter((h) => h.done).length / r.holes.length;
  const blur = Math.round(26 * (1 - frac) + 4);
  return (
    <div className="teaser" title="It gets clearer with every keyhole turned">
      <div style={{ filter: `blur(${blur}px) saturate(${0.6 + frac * 0.6})` }}>
        <PhotoCard photo={{ id: `t-${r.id}`, roomId: r.id, label: '', floor: r.floor, tierName: '', hue: r.teaserHue, pieces: r.teaserPiece ? { of: r.teaserPiece.of, shown: [r.teaserPiece.idx] } : undefined }} />
      </div>
      <span className="teaser-cap">{frac >= 0.6 ? 'Almost there…' : frac > 0 ? 'Getting clearer…' : 'Turn keyholes to see more'}</span>
    </div>
  );
}

/** Turn one of your keys in this lock (lite, by day). */
export function TurnKey({ view, r }: { view: GameView; r: RoomView }) {
  const me = view.me;
  if (!me || me.out || view.phase !== 'pick' || r.status !== 'locked' || !r.holes) return null;
  if (view.bowl.roomId !== r.id) return <p className="muted small">Today everyone turns their key at the {roomPlaceName(view, view.bowl.roomId ?? '')}.</p>;
  if (view.turned[me.id]) return <p className="good small">Your key is in the lock. The keys are revealed when everyone is done.</p>;
  const shapes = [...new Set(me.hand)] as Shape[];
  return (
    <div className="room-actions">
      <h4>Turn one key in the door of the day</h4>
      <div className="row wrap">
        {shapes.map((s) => (
          <button key={s} className="btn key-btn" onClick={() => send({ t: 'turnKey', roomId: r.id, shape: s })}>
            <KeyIcon shape={s} size={30} /> {s}
          </button>
        ))}
        {me.golden > 0 && (
          <button className="btn key-btn golden" onClick={() => send({ t: 'turnKey', roomId: r.id, shape: 'Gold' })}>
            ✨ Golden key
          </button>
        )}
        {!shapes.length && !me.golden && <span className="muted">Your pockets are empty. Rest by the photo board tonight.</span>}
      </div>
      <p className="muted small">In secret. When everyone is done, the keys are revealed one by one. Keys that turn stay in the lock for good; a key that fits nowhere comes back to you.</p>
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

/** The party's goal bar: board points toward the target, plus a lighter band for half-turned locks. */
export function GoalBar({ view }: { view: GameView }) {
  if (!isLite(view) || ['lobby', 'volunteer'].includes(view.phase)) return null;
  const t = Math.max(1, view.target);
  const pct = Math.min(100, (view.wallPoints / t) * 100);
  const pot = Math.min(100 - pct, (view.potential / t) * 100);
  return (
    <div className="goal-bar" title="Board points toward the party's goal. The lighter band is locks that are part-way turned.">
      <span className="goal-label">
        Party goal <b>{view.wallPoints}</b>/{t}
      </span>
      <span className="goal-track">
        <span className="goal-fill" style={{ width: `${pct}%` }} />
        <span className="goal-pot" style={{ left: `${pct}%`, width: `${pot}%` }} />
      </span>
      {view.streak >= 1 && <span className={`streak ${view.streak >= 2 ? 'hot' : ''}`}>🔥 {view.streak}</span>}
      <span className="muted small">Day {Math.max(1, view.round)} of {LITE_ROUNDS}</span>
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
          <div className="name-plate">“{r.plate}”</div>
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
      {r.status === 'locked' && <Teaser r={r} />}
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
      {night && r.status === 'locked' && !(me!.role === 'lockpicker' && me!.greedyAct) && (
        <div className="room-actions">
          <button className={`btn ${choice?.kind === 'peek' && choice.roomId === r.id ? 'on' : ''}`} onClick={() => send({ t: 'night', choice: { kind: 'peek', roomId: r.id } })}>
            {choice?.kind === 'peek' && choice.roomId === r.id ? 'Peeking here tonight' : 'Peek through the keyhole tonight'}
          </button>
          <span className="muted small"> See whether anything is inside, and one of its picky keyholes{me!.role === 'locksmith' ? '. Your light touch also turns a keyhole' : ''}.</span>
        </div>
      )}
      {night && me!.role === 'butler' && r.status === 'locked' && (
        <button
          className={`btn ${typeof me!.power === 'object' && me!.power?.kind === 'room' && me!.power.roomId === r.id ? 'on' : ''}`}
          disabled={me!.lastGuard === r.id}
          onClick={() => send({ t: 'power', target: { kind: 'room', roomId: r.id } })}
        >
          {me!.lastGuard === r.id ? 'You guarded this door last night' : 'Butler: guard this door tonight'}
        </button>
      )}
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
      {isHost && r.photos && r.photos.length > 0 && r.where !== 'pulled' && (
        <div className="room-actions">
          <button className="btn danger" onClick={() => send({ t: 'pull', roomId: r.id })}>
            Pull these photos for everyone
          </button>
        </div>
      )}
    </Modal>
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
      <p className="small muted">Pool what everyone saw in the chat, then vote. Everyone turns one key in this door later.</p>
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
      <ReadyButton view={view} label="Done talking" />
    </div>
  );
}

/** At the door of the day: pick your one key, in secret. */
export function DoorOfDayPanel({ view }: { view: GameView }) {
  const me = view.me!;
  const r = view.rooms.find((x) => x.id === view.bowl.roomId);
  const waiting = view.players.filter((p) => !p.out && !view.turned[p.id] && !p.ready).map((p) => p.name);
  if (!r) return null;
  return (
    <div className="panel">
      <h3 className="panel-title">At the {r.name}</h3>
      <LockMeter r={r} />
      <TurnKey view={view} r={r} />
      <p className="muted small">Keys in the lock: {view.players.filter((p) => view.turned[p.id]).map((p) => p.name).join(', ') || 'none yet'}</p>
      <p className="muted small">Waiting for: {waiting.join(', ') || 'nobody'}</p>
      {!view.turned[me.id] && <ReadyButton view={view} label="Turn no key today" />}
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
            {s.shape === 'Gold' ? '✨' : <KeyIcon shape={s.shape} size={34} />}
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
                ? `A ${last.shape} turns a picky keyhole!`
                : 'Click!'
              : `A ${last.shape === 'Gold' ? 'golden key' : last.shape} won't turn…`
            : 'The keys go in one by one…'
          : rv.opened
            ? rv.empty
              ? 'It opens... on an empty room!'
              : rv.completed
                ? 'It opens, and the photo is COMPLETE! Bonus points!'
                : 'It opens! A new piece goes on the board.'
            : rv.total - done === 1
              ? 'So close! One keyhole left.'
              : `Not today. ${rv.total - done} keyholes left, and they stay as they are.`}
      </p>
      {finished && rv.nobody.length > 0 && <p className="center muted small">Turned no key: {rv.nobody.join(', ')}</p>}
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
