import { useState } from 'react';
import { KEYHOLES_PER_PICK, SHAPES, lockText, type GameView, type Shape } from '../../shared/types.ts';
import { send } from './net.ts';
import { KeyIcon, Modal, PhotoCard, art } from './ui.tsx';
import { LiteRoomModal } from './Lite.tsx';

export function RoomModal({ view, roomId, onClose, onPhoto }: { view: GameView; roomId: string; onClose: () => void; onPhoto: (id: string) => void }) {
  const r = view.rooms.find((x) => x.id === roomId);
  const [collectKeys, setCollectKeys] = useState<number[]>([]);
  const [forge, setForge] = useState<{ shape: Shape; count: number }>({ shape: 'Heart', count: 2 });
  if (!r) return null;
  if (view.mode === 'lite') return <LiteRoomModal view={view} r={r} onClose={onClose} onPhoto={onPhoto} />;
  const me = view.me;
  const floor = view.floors[r.floor - 1];
  const isHost = view.you === 'host';
  const night = view.phase === 'night' && me && !me.out;
  const notes = me?.notebook.filter((n) => n.roomId === r.id) ?? [];
  const choice = me?.night;
  const tally = view.pickTally.find((t) => t.id === r.id);
  const canResearch = floor.openForResearch && r.status === 'locked';

  let status = 'Locked';
  if (r.status === 'opened') status = r.where === 'wall' ? 'Opened: the photos are on the gallery wall' : r.where === 'pulled' ? 'The host pulled these photos' : 'Opened, then lifted: the frame is empty';
  if (r.status === 'emptyOpened') status = 'Opened: the room was empty';
  if (r.status === 'stolen') status = 'Someone let themselves in during the night';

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
          <div className="muted small">
            Its lock takes {r.keysNeeded} keys{r.floor === 6 ? ', from at least 4 different players' : ''}.
            {r.status === 'locked' && r.extraKeys > 0 && (
              <>
                {' '}
                That includes {r.extraKeys} extra key{r.extraKeys === 1 ? '' : 's'} of the lock's own shapes, one for each floor below with no photo found yet. Find photos lower down and this lock gets easier.
              </>
            )}
            {isHost && r.status === 'locked' && <b> {r.empty ? ' (You know this room is empty.)' : ' (Holds your photos.)'}</b>}
          </div>
        </div>
      </div>

      {r.status === 'locked' && r.clues.length > 0 && (
        <div className="clue-box">
          <b>Clues found downstairs</b>
          {r.clues.map((c, i) => (
            <div key={i} className="row">
              <KeyIcon shape={c.shape} size={22} /> This lock takes {c.count || 'no'} {c.shape}{c.count === 1 ? '' : 's'}.
            </div>
          ))}
        </div>
      )}
      {r.lock && (
        <div className="lock-reveal">
          The lock was{' '}
          {SHAPES.filter((s) => r.lock![s]).map((s) => (
            <span key={s} className="key-count">
              <KeyIcon shape={s} size={26} />
              <b>×{r.lock![s]}</b>
            </span>
          ))}
          <span className="muted small"> ({lockText(r.lock)}) Check what people claimed.</span>
        </div>
      )}

      {r.status === 'emptyOpened' && r.gag && (
        <div className="gag-small">
          <img src={art(`gag_${r.gag}`)} alt="" />
        </div>
      )}

      {r.photos && r.photos.length > 0 && (
        <div className="room-photos">
          {r.photos.map((ph) => (
            <button key={ph.id} className="thumb" onClick={() => onPhoto(ph.id)}>
              <PhotoCard photo={ph} />
            </button>
          ))}
        </div>
      )}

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

      {night && canResearch && (
        <div className="room-actions">
          <h4>Tonight, go here</h4>
          <div className="row wrap">
            {SHAPES.map((s) => {
              const on = choice?.kind === 'try' && choice.roomId === r.id && choice.shape === s;
              const held = me?.hand.includes(s);
              return (
                <button
                  key={s}
                  className={`btn key-btn ${on ? 'on' : ''}`}
                  disabled={!held}
                  title={held ? `Try your ${s} key` : `You have no ${s} key`}
                  onClick={() => send({ t: 'night', choice: { kind: 'try', roomId: r.id, shape: s } })}
                >
                  <KeyIcon shape={s} size={30} /> Try {s}
                </button>
              );
            })}
            <button className={`btn ${choice?.kind === 'peek' && choice.roomId === r.id ? 'on' : ''}`} onClick={() => send({ t: 'night', choice: { kind: 'peek', roomId: r.id } })}>
              Peek through the keyhole
            </button>
          </div>
          <p className="muted small">Try a key you hold. If it fits, you keep it. If it doesn't, it snaps and you lose it. {me?.role === 'locksmith' ? 'As Locksmith you also learn the exact count.' : 'You learn the answer in the morning.'}</p>
        </div>
      )}

      {night && me?.role === 'butler' && (
        <button
          className={`btn ${typeof me.power === 'object' && me.power?.kind === 'room' && me.power.roomId === r.id ? 'on' : ''}`}
          disabled={me.lastGuard === r.id}
          onClick={() => send({ t: 'power', target: { kind: 'room', roomId: r.id } })}
        >
          {me.lastGuard === r.id ? 'You guarded this door last night' : 'Butler: guard this door'}
        </button>
      )}
      {night && me?.role === 'nightowl' && (
        <button className={`btn ${typeof me.power === 'object' && me.power?.kind === 'room' && me.power.roomId === r.id ? 'on' : ''}`} onClick={() => send({ t: 'power', target: { kind: 'room', roomId: r.id } })}>
          Night Owl: watch this door
        </button>
      )}
      {night && me?.role === 'lockpicker' && r.status === 'locked' && (() => {
        const g = me.greedyAct;
        const mine = g?.kind === 'pick' && g.roomId === r.id;
        const none = me.picks < 1;
        const done = me.picked[r.id] ?? 0;
        const holes = r.keysNeeded;
        const left = Math.max(0, holes - done);
        return (
          <div className="room-actions greedy">
            <h4>Lockpicker: pick this lock tonight</h4>
            <p className="small">
              {done} of {holes} keyholes picked. {left > 0 && `About ${Math.ceil(left / KEYHOLES_PER_PICK)} more night${Math.ceil(left / KEYHOLES_PER_PICK) === 1 ? '' : 's'} of picking.`} You have {me.picks} lockpick{me.picks === 1 ? '' : 's'}.
            </p>
            <div className="row">
              <button className={`btn ${mine ? 'on' : ''}`} disabled={(none && !mine)} onClick={() => send({ t: 'greedyAct', act: mine ? null : { kind: 'pick', roomId: r.id } })}>
                {none ? 'You have no lockpicks' : mine ? 'Picking it tonight · call off' : `Use a lockpick (${KEYHOLES_PER_PICK} keyholes)`}
              </button>
            </div>
            <p className="muted small">You go here instead of making a try. The lockpick breaks after {KEYHOLES_PER_PICK} keyholes, and picked keyholes stay picked. When they're all done, the photos go to the stash. A Butler on guard stops you (and your lockpick survives). Every night you pick, everyone sees fresh scratches on this lock in the morning.</p>
          </div>
        );
      })()}
      {night && me?.role === 'forger' && r.status === 'locked' && (() => {
        const g = me.greedyAct;
        const mine = g?.kind === 'forge' && g.roomId === r.id;
        return (
          <div className="room-actions greedy">
            <h4>Forger: plant a fake note about this lock</h4>
            <div className="row wrap">
              <span className="small">"The {r.name} lock takes</span>
              <button className="btn tiny" onClick={() => setForge((f) => ({ ...f, count: Math.max(0, f.count - 1) }))}>−</button>
              <b>{forge.count || 'no'}</b>
              <button className="btn tiny" onClick={() => setForge((f) => ({ ...f, count: Math.min(6, f.count + 1) }))}>+</button>
              {SHAPES.map((s) => (
                <button key={s} className={`btn tiny key-btn ${forge.shape === s ? 'on' : ''}`} onClick={() => setForge((f) => ({ ...f, shape: s }))} title={s}>
                  <KeyIcon shape={s} size={20} />
                </button>
              ))}
              <span className="small">{forge.shape}{forge.count === 1 ? '' : 's'}."</span>
            </div>
            <div className="row">
              <button className={`btn ${mine ? 'on' : ''}`} onClick={() => send({ t: 'greedyAct', act: { kind: 'forge', roomId: r.id, shape: forge.shape, count: forge.count } })}>
                {mine ? 'Planted tonight (tap to change)' : 'Plant this note tonight'}
              </button>
              {mine && (
                <button className="btn ghost" onClick={() => send({ t: 'greedyAct', act: null })}>
                  Call it off
                </button>
              )}
            </div>
            <p className="muted small">In the morning it turns up looking exactly like a real clue. You still get your own try tonight.</p>
          </div>
        );
      })()}
      {night && me?.role === 'collector' && r.status === 'locked' && floor.openForPick && (
        <div className="room-actions greedy">
          <h4>Collector: open this room alone tonight</h4>
          <div className="row wrap">
            {me.hand.map((k, i) => (
              <button key={i} className={`btn key-btn ${collectKeys.includes(i) ? 'on' : ''}`} onClick={() => setCollectKeys((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]))}>
                <KeyIcon shape={k} size={26} />
              </button>
            ))}
          </div>
          <div className="row">
            <button className="btn" disabled={!collectKeys.length} onClick={() => send({ t: 'collect', plan: { roomId: r.id, keys: collectKeys.map((i) => me.hand[i]) as Shape[] } })}>
              Use these {collectKeys.length} keys here tonight
            </button>
            {me.collect?.roomId === r.id && !me.collect.swipe && (
              <button className="btn ghost" onClick={() => send({ t: 'collect', plan: null })}>
                Call it off
              </button>
            )}
          </div>
          <p className="muted small">You go to this door instead of making a try. The keys are used up either way.</p>
        </div>
      )}

      {view.phase === 'pick' && me && !me.out && r.status === 'locked' && floor.openForPick && (
        <div className="room-actions">
          <button className={`btn primary ${me.pickVote === r.id ? 'on' : ''}`} onClick={() => send({ t: 'pickVote', roomId: r.id })}>
            Vote to open the {r.name} tonight
          </button>
          {tally && <span className="muted"> {tally.votes} vote{tally.votes === 1 ? '' : 's'}: {tally.voters.join(', ')}</span>}
        </div>
      )}

      {(isHost || (!!me && me.id === view.leaderId && r.status !== 'locked')) && r.photos && r.photos.length > 0 && r.where !== 'pulled' && (
        <div className="room-actions">
          <button className="btn danger" onClick={() => send({ t: 'pull', roomId: r.id })}>
            Pull these photos for everyone
          </button>
          <p className="muted small">They disappear for everyone, including anyone holding them. Scoring counts them as on the wall.</p>
          {r.takenBy && r.takenBy.length > 0 && <p className="small">Taken by: {r.takenBy.join(', ')}</p>}
        </div>
      )}
    </Modal>
  );
}
