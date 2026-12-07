import { useEffect, useState } from 'react';
import type { GameView, Shape } from '../../shared/types.ts';
import { AvatarImg, KeyIcon, PhotoCard, art, sfx } from './ui.tsx';
import { DoorOfDayPanel, DoorOfDayVote, TellTable } from './Lite.tsx';
import { DoorBoard } from './PlayerSide.tsx';
import { send } from './net.ts';
import { useNarrow } from './Chat.tsx';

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
  const voting = view.phase === 'plan' && !!view.me && !view.me.out;
  const phone = useNarrow();
  if (phone)
    return (
      <div className="phone-living">
        <RoomNews view={view} inline />
        {view.question && (
          <div className="pl-question">
            <span className="muted small">{view.hostName} asks</span>
            <b>{view.question}</b>
          </div>
        )}
        <div className="pl-guests">
          {inParty.map((p) => {
            const me = view.me?.id === p.id;
            const said = speakers.has(p.id) ? latest.get(p.id) : undefined;
            const votes = view.phase === 'plan' ? (view.doorTally.find((x) => x.id === p.id)?.votes ?? 0) : 0;
            const can = voting && !me;
            return (
              <button
                key={p.id}
                className={`pl-guest ${me ? 'me' : ''} ${p.connected ? '' : 'away'} ${view.me?.doorVote === p.id ? 'voted' : ''}`}
                disabled={!can}
                onClick={can ? () => send({ t: 'doorVote', playerId: p.id }) : undefined}
              >
                <AvatarImg avatar={p.avatar} size={44} />
                <b>
                  {p.name}
                  {me ? ' (you)' : ''}
                </b>
                {votes > 0 && <span className="guest-votes">🚪 {votes}</span>}
                {p.inBowl && <span className="pl-dot" title="Turned keys in the lock">●</span>}
                {said && <span className="pl-talk" title="Just spoke">💬</span>}
              </button>
            );
          })}
        </div>
        {voting && <p className="small muted center">Tap a guest to vote them out, or use the vote box below.</p>}
        {(() => {
          // the last two things said, in one slim strip, instead of a bubble over every head
          const lines = view.chat.filter((m) => m.channel === 'main' && m.from !== 'system').slice(-2);
          return lines.length ? (
            <div className="pl-lines">
              {lines.map((m) => (
                <span key={m.id}>
                  <b>{m.fromName}:</b> {m.text.length > 90 ? m.text.slice(0, 88) + '…' : m.text}
                </span>
              ))}
            </div>
          ) : null;
        })()}
        {view.players.some((p) => p.out) && <div className="pl-porch">On the front porch: {view.players.filter((p) => p.out).map((p) => p.name).join(', ')}</div>}
        {deskOn(view) && <DayDesk view={view} noNews />}
      </div>
    );
  return (
    <div className={`living-wrap ${deskOn(view) ? 'has-desk' : ''}`}>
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
            <div
              key={p.id}
              className={`guest ${me ? 'me' : ''} ${p.connected ? '' : 'away'} ${voting && !me ? 'votable' : ''} ${view.me?.doorVote === p.id ? 'voted' : ''}`}
              onClick={voting && !me ? () => send({ t: 'doorVote', playerId: p.id }) : undefined}
              title={voting && !me ? `Vote to show ${p.name} out` : undefined}
              style={{ left: `${x}%`, top: `${y}%`, zIndex: Math.round(y), transform: `translate(-50%, -100%) scale(${depth})` }}>
              {said && <div className="bubble" key={said}>{said.length > 56 ? said.slice(0, 54) + '…' : said}</div>}
              <AvatarImg avatar={p.avatar} size={120} />
              <span className={`tag ${me ? 'me' : ''}`}>
                {p.name}
                {me ? ' (you)' : ''}
              </span>
              {p.inBowl && <span className="in-bowl" title="Turned keys in the lock">●</span>}
              {view.phase === 'plan' && (view.doorTally.find((x) => x.id === p.id)?.votes ?? 0) > 0 && (
                <span className="guest-votes" title="Votes to show them out">
                  🚪 {view.doorTally.find((x) => x.id === p.id)!.votes}
                </span>
              )}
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
      {!deskOn(view) && <RoomNews view={view} />}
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
    {deskOn(view) && <DayDesk view={view} />}
    </div>
  );
}

/** Quick party, by day: is the living room's desk (share, vote, turn keys) showing for this player? */
export function deskOn(view: GameView) {
  return view.mode === 'lite' && !!view.me?.role && !view.me.out && (view.phase === 'morning' || view.phase === 'pick' || view.phase === 'plan');
}

/** Everything a guest does by day, in the living room itself: share a peek, vote for a door, turn keys, vote someone out. */
function DayDesk({ view, noNews }: { view: GameView; noNews?: boolean }) {
  const me = view.me!;
  const locked = view.rooms.filter((r) => r.status === 'locked' && r.holes);
  const peeked = [...me.notebook].reverse().find((n) => n.roomId && n.text.startsWith('You peeked') && locked.some((r) => r.id === n.roomId))?.roomId;
  const [doorId, setDoorId] = useState<string | null>(null);
  const door = locked.find((r) => r.id === (doorId ?? peeked)) ?? null;
  return (
    <div className="day-desk">
      <div className="day-desk-inner">
      {!noNews && <RoomNews view={view} inline />}
      {view.phase === 'morning' && (
        <>
          <div className="panel desk-share">
            <h3 className="panel-title">1. Share what you peeked</h3>
            <label className="field small">
              Door
              <select value={door?.id ?? ''} onChange={(e) => setDoorId(e.target.value || null)}>
                <option value="">Choose a door…</option>
                {locked.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                    {r.id === peeked ? ' (you peeked here)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {door ? <TellTable view={view} r={door} /> : <p className="muted small">Pick the door you peeked last night. If you stayed for a key, you have nothing to share, or you can bluff.</p>}
          </div>
          <DoorOfDayVote view={view} />
        </>
      )}
      {view.phase === 'pick' && <DoorOfDayPanel view={view} />}
      {view.phase === 'plan' && <DoorBoard view={view} />}
      </div>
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

/** A sign on the living-room wall: what is going on right now, what to do about it, and who the party is waiting for. */
function RoomNews({ view, inline }: { view: GameView; inline?: boolean }) {
  const lite = view.mode === 'lite';
  const player = !!view.me?.role && !view.me.out;
  const door = view.rooms.find((r) => r.id === view.bowl.roomId);
  const waiting = view.players.filter((p) => !p.out && !p.ready).map((p) => p.name);
  let title = '';
  let todo = '';
  if (view.phase === 'night') {
    title = `Night ${view.round}`;
    todo = player ? 'Everyone is off peeking. Switch to the House and tap a door.' : 'The guests are peeking through keyholes.';
  } else if (view.phase === 'morning') {
    title = `Morning of day ${view.round}`;
    todo = lite ? (player ? 'Share what you peeked, talk it over, then vote for the door of the day.' : 'The guests share what they peeked and vote for a door.') : 'Read the news and talk it over.';
  } else if (view.phase === 'pick' && lite) {
    const left = door?.holes ? door.holes.filter((h) => !h.done).length : null;
    title = door ? `Door of the day: the ${door.name}` : 'Door of the day';
    todo = (left !== null ? `${left} keyhole${left === 1 ? '' : 's'} left. ` : '') + (player ? 'Turn a key in it, or hold your keys.' : 'The guests turn their keys in secret.');
  } else if (view.phase === 'plan') {
    title = 'Front-door vote';
    todo = player ? 'Is someone Greedy? Tap a guest to vote them out, or vote Nobody. Then plan who peeks where tonight.' : 'The guests vote on showing someone out.';
  } else if (view.phase === 'talk') {
    title = 'Table talk';
    todo = 'Share what you learned and agree on a door.';
  } else if (view.phase === 'pick') {
    title = "Vote for tonight's door";
    todo = 'Tap a door in the House or use the vote list.';
  } else if (view.phase === 'bowl') {
    title = 'At the door';
    todo = 'Turn keys in the chosen lock, in secret.';
  } else return null;
  const news = [...view.chat].reverse().find((m) => m.channel === 'main' && m.from === 'system')?.text;
  return (
    <div className={`room-news ${inline ? 'inline' : ''}`}>
      <b>{title}</b>
      <span>{todo}</span>
      {waiting.length > 0 && view.phase !== 'night' && <span className="room-news-wait">Waiting for: {waiting.length > 5 ? `${waiting.slice(0, 5).join(', ')} and ${waiting.length - 5} more` : waiting.join(', ')}</span>}
      {news && <span className="room-news-last">Latest: {news.length > 110 ? news.slice(0, 108) + '…' : news}</span>}
    </div>
  );
}
