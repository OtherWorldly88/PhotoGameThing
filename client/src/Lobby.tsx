import { useEffect, useState } from 'react';
import { FLOOR_POINTS, GAGS, type GameView, type RoomSetup, type Speed } from '../../shared/types.ts';
import { leaveSeat, send } from './net.ts';
import { Online } from './Online.tsx';
import { AvatarImg, CopyButton, Panel, art } from './ui.tsx';
import { PhotoUploads } from './Uploads.tsx';

export function Lobby({ view }: { view: GameView }) {
  const isHost = view.you === 'host';
  const leader = view.players.find((p) => p.id === view.leaderId);
  const isLeader = !!leader && leader.id === view.me?.id;
  const runs = isHost || isLeader; // who sets the party up
  // the floating chat sits over the room picture here, never over the setup panel and its start button
  useEffect(() => {
    document.body.classList.add('in-lobby');
    return () => document.body.classList.remove('in-lobby');
  }, []);
  return (
    <div className="lobby">
      <header className="bar">
        <span className="brand">Behind Closed Doors</span>
        <span className="pill amber">Party code {view.code}</span>
        <CopyButton text={`${location.origin}/?code=${view.code}`} label="Copy invite link" className="btn tiny" />
        <span className="grow" />
        <Online room="house" code={view.code} onLeave={leaveSeat} />
        <span className="muted">{isHost ? `Hosting as ${view.hostName}` : leader ? `${isLeader ? 'You start' : `${leader.name} starts`} this party · bot homeowner` : `Hosted by ${view.hostName}`}</span>
        <button className="btn small ghost" onClick={leaveSeat}>
          Leave
        </button>
      </header>
      <div className="lobby-body">
        <div className="lobby-room" style={{ backgroundImage: `url(${art('bg_livingroom')})` }}>
          <div className="lobby-guests">
            {view.players.map((p) => (
              <div key={p.id} className={`lobby-guest ${p.connected ? '' : 'away'}`}>
                <AvatarImg avatar={p.avatar} size={110} />
                <span className="tag">
                  {p.name}
                  {p.isBot ? ' (bot)' : ''}
                </span>
                {runs && p.id !== view.me?.id && (
                  <button className="btn tiny ghost" onClick={() => send({ t: 'kick', playerId: p.id })}>
                    Remove
                  </button>
                )}
              </div>
            ))}
            {!view.players.length && <p className="lobby-empty">Nobody has arrived yet. Share the code {view.code}.</p>}
          </div>
          <div className="lobby-count">
            {view.players.length} guest{view.players.length === 1 ? '' : 's'} · the design wants 7 to 13
          </div>
        </div>
        {runs ? <HostSetup view={view} full={isHost} /> : <GuestWait view={view} />}
      </div>
    </div>
  );
}

function GuestWait({ view }: { view: GameView }) {
  return (
    <aside className="lobby-side">
      <Panel title={view.leaderId ? 'Waiting for the party to start' : 'Waiting for the Homeowner'}>
        <p>
          {view.leaderId
            ? `${view.players.find((p) => p.id === view.leaderId)?.name ?? 'The first guest'} starts the party when everyone is in. Each floor is marked by its stars:`
            : `${view.hostName} is setting up the house. Each floor is marked by its stars:`}
        </p>
        <ol className="tiers-preview" reversed>
          {[...view.settings.tiers].reverse().map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ol>
        <p className="muted">Content rating: {view.settings.rating}</p>
      </Panel>
      {view.settings.mode === 'lite' ? (
        <Panel title="How a day goes">
          <ol className="how">
            <li><b>Night.</b> Peek through a keyhole (is anything inside?) or stay by the photo board for a key. Everyone wins a little prize.</li>
            <li><b>Morning.</b> Tell the table what you saw (every door lists who said what) and vote for the door of the day.</li>
            <li><b>The door of the day.</b> Turn one key in it, or hold your keys. The keys are revealed one by one, with who turned each.</li>
            <li><b>The front door.</b> Suspect a Lockpicker? Vote them out. Catch every one and the party takes a victory lap through every door.</li>
          </ol>
          <p className="muted small">One photo behind each door; on floors 4 and 5 a photo is cut in half behind two doors. Empty doors fill the other doorways on each floor. No timers and no day limit: the master bedroom unseals once a photo from every tier is found, and opening it ends the party.</p>
        </Panel>
      ) : (
      <Panel title="How a round goes">
        <ol className="how">
          <li><b>Night.</b> Draw a key. Try one key shape in one lock, peek through a keyhole, or linger by the wall.</li>
          <li><b>Morning.</b> Yesterday's door opens, or doesn't. Your results arrive in private.</li>
          <li><b>Table talk.</b> Share what you learned. Hand over keys. Argue.</li>
          <li><b>The pick.</b> Vote for one room to open tonight.</li>
          <li><b>At the door.</b> Turn your keys in the lock in secret. Keys that fit come back, wrong ones snap.</li>
          <li><b>The plan.</b> Who researches what tonight, and maybe show someone out.</li>
        </ol>
      </Panel>
      )}
    </aside>
  );
}

function HostSetup({ view, full }: { view: GameView; full: boolean }) {
  const s = view.settings;
  const [tp, setTp] = useState<number[]>(s.tierPhotos);
  const total = tp.reduce((a, b) => a + b, 0);
  const rooms = s.rooms;
  const setRooms = (next: RoomSetup[]) => send({ t: 'settings', settings: { rooms: next } });
  const upd = (id: string, patch: Partial<RoomSetup>) => setRooms(rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const link = `${location.origin}/?code=${view.code}`;

  return (
    <aside className="lobby-side host-setup">
      <Panel title="Invite guests">
        <p>
          Code <b className="big-code">{view.code}</b>
        </p>
        <p className="muted small">
          Link: <code>{link}</code>
        </p>
        <div className="row wrap">
          <CopyButton text={link} label="📋 Copy invite link" className="btn small primary" />
          <CopyButton text={view.code} label="Copy code" />
        </div>
        <div className="row">
          <button className="btn small" onClick={() => send({ t: 'addBots', count: 1 })}>
            Add a bot guest
          </button>
          <button className="btn small" onClick={() => send({ t: 'addBots', count: Math.max(0, 9 - view.players.length) })} disabled={view.players.length >= 9}>
            Fill to 9 with bots
          </button>
        </div>
      </Panel>

      <Panel title="Rules">
        <div className="row">
          <button className={`btn small ${s.mode === 'lite' ? 'on primary' : ''}`} onClick={() => send({ t: 'settings', settings: { mode: 'lite' } })}>
            Quick party (recommended)
          </button>
          <button className={`btn small ${s.mode === 'advanced' ? 'on primary' : ''}`} onClick={() => send({ t: 'settings', settings: { mode: 'advanced' } })}>
            Advanced
          </button>
        </div>
        <p className="muted small">
          {s.mode === 'lite'
            ? 'Four roles, photos cut into pieces, one door a day, keyholes that stay turned, a prize every night. About 40 minutes.'
            : 'All nine roles, key shapes and snapping keys, clues and forgeries. Up to 12 rounds.'}
        </p>
      </Panel>

      {full && <PhotoUploads view={view} />}

      <Panel title="The house">
        <p className="muted small">The house is ready to go as it is. Want a different one? Shuffle it: new room names, photos in new places, a new mix of tiers.</p>
        <button
          className="btn small primary"
          onClick={() => {
            const next = [1, 2, 3, 4, 5, 6].map((f) => (f === 6 ? 1 : 1 + Math.floor(Math.random() * 2)));
            setTp(next);
            send({ t: 'regenHouse', tierPhotos: next });
          }}
        >
          🎲 Shuffle the house
        </button>
      </Panel>

      {full && (
      <details className="fold house-fold">
        <summary className="panel-title">Fine-tune the house yourself (optional)</summary>
      <Panel title="Your photos">
        <div className="stub">
          <b>Photo upload (coming later).</b> You'll upload your own photos into each tier. For now, say how many each tier has
          and placeholders fill the rooms.
        </div>
        <div className="tier-counts">
          {[6, 5, 4, 3, 2, 1].map((f) => (
            <div key={f} className="tier-count">
              <span className="floor-num">{f}</span>
              <span className="grow">{s.tiers[f - 1]}</span>
              <button className="btn tiny" onClick={() => setTp(tp.map((v, i) => (i === f - 1 ? Math.max(0, v - 1) : v)))} aria-label={`Fewer ${s.tiers[f - 1]} photos`}>
                −
              </button>
              <b className="tier-n">{tp[f - 1]}</b>
              <button className="btn tiny" onClick={() => setTp(tp.map((v, i) => (i === f - 1 ? Math.min(10, v + 1) : v)))} aria-label={`More ${s.tiers[f - 1]} photos`}>
                +
              </button>
            </div>
          ))}
        </div>
        <button className="btn small" disabled={!total} onClick={() => send({ t: 'regenHouse', tierPhotos: tp })}>
          Build the house for {total} photos
        </button>
        <label className="field">
          Content rating
          <input value={s.rating} onChange={(e) => send({ t: 'settings', settings: { rating: e.target.value } })} />
        </label>
      </Panel>

      <Panel title="The house">
        <p className="muted small">
          {rooms.length} doors, {rooms.filter((r) => r.photos > 0).length} rooms with photos, {rooms.filter((r) => !r.photos).length} empty. Empty rooms get a gag. Name plates are all guests see.
        </p>
        {[6, 5, 4, 3, 2, 1].map((f) => (
          <div key={f} className="floor-setup">
            <div className="floor-setup-head">
              <span className="floor-num">{f}</span>
              <input
                className="tier-input"
                value={s.tiers[f - 1]}
                onChange={(e) => {
                  const t = [...s.tiers];
                  t[f - 1] = e.target.value;
                  send({ t: 'settings', settings: { tiers: t } });
                }}
                aria-label={`Tier name for floor ${f}`}
              />
              <span className="muted small">
                {f === 6 ? 'Lock needs about half the party' : 'Lock size grows with the party'}{f > 1 ? ' (+1 key per lower floor with no photo found yet)' : ''} · {FLOOR_POINTS[f - 1]} pts
              </span>
              {(
                <button
                  className="btn tiny ghost"
                  onClick={() => setRooms([...rooms, { id: `n${Date.now().toString(36)}`, floor: f, name: 'New room', plate: 'Mystery', photos: 0, gag: 'random' }])}
                >
                  + room
                </button>
              )}
            </div>
            {rooms
              .filter((r) => r.floor === f)
              .map((r) => (
                <div key={r.id} className={`room-setup ${r.photos ? '' : 'is-empty'}`}>
                  <input value={r.name} onChange={(e) => upd(r.id, { name: e.target.value })} aria-label="Room name" />
                  <input value={r.plate} onChange={(e) => upd(r.id, { plate: e.target.value })} aria-label="Name plate" />
                  <select value={r.photos} onChange={(e) => upd(r.id, { photos: Number(e.target.value) })} aria-label="Photos in room" disabled={f === 6 && r.photos > 0 && false}>
                    {(f === 6 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [0, 1, 2, 3]).map((n) => (
                      <option key={n} value={n}>
                        {n ? `${n} photo${n > 1 ? 's' : ''}` : 'Empty'}
                      </option>
                    ))}
                  </select>
                  <select value={r.gag} onChange={(e) => upd(r.id, { gag: e.target.value as RoomSetup['gag'] })} disabled={r.photos > 0} aria-label="Gag for an empty room">
                    <option value="random">Random gag</option>
                    {Object.entries(GAGS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.replace(/!$/, '')}
                      </option>
                    ))}
                  </select>
                  {(
                    <button className="btn tiny ghost" onClick={() => setRooms(rooms.filter((x) => x.id !== r.id))} aria-label="Remove room">
                      ×
                    </button>
                  )}
                </div>
              ))}
          </div>
        ))}
      </Panel>

      </details>
      )}

      {full && (
      <Panel title="Pace">
        <div className="seg">
          {(
            [
              ['fast', 'Fast test (¼ time)'],
              ['normal', 'Full length (~1 hour)'],
              ['manual', 'I advance each phase'],
            ] as [Speed, string][]
          ).map(([k, label]) => (
            <button key={k} className={`btn small ${s.speed === k ? 'on' : ''}`} onClick={() => send({ t: 'settings', settings: { speed: k } })}>
              {label}
            </button>
          ))}
        </div>
        {s.mode === 'lite' && (
          <>
            <div className="field">Keys each player may turn a day</div>
            <div className="seg">
              {[1, 2, 3].map((k) => (
                <button key={k} className={`btn small ${(s.keysPerDay ?? 1) === k ? 'on' : ''}`} onClick={() => send({ t: 'settings', settings: { keysPerDay: k } })}>
                  {k === 1 ? '1 key (standard)' : `Up to ${k} keys`}
                </button>
              ))}
            </div>
            <p className="muted small">More keys a day opens doors faster. Good for small parties or a shorter game.</p>
          </>
        )}
        <p className="muted small">House events, whispers and the large-party roles come in a later version.</p>
      </Panel>
      )}
      <button className="btn primary big" onClick={() => send({ t: 'start' })} disabled={view.players.length < 5}>
        Lock the set and start the party
      </button>
      {view.players.length < 5 && <p className="muted small center">You need at least 5 guests. Add bots to fill the seats.</p>}
    </aside>
  );
}
