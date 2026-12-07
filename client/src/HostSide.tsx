import { useState } from 'react';
import { ROLES, type GameView, type PhotoView } from '../../shared/types.ts';
import { send } from './net.ts';
import { AvatarImg, Panel, PhotoCard, playerName } from './ui.tsx';

const QUESTIONS = [
  'Which room do you want most, and what do you think is inside?',
  'What was your first impression of me?',
  'Describe your perfect night in, in five words.',
  'Which door made you curious, and why?',
  'Who here would you trust with your keys?',
];

export function HostControls({ view, onPhoto }: { view: GameView; onPhoto?: (id: string) => void }) {
  const [q, setQ] = useState('');
  return (
    <>
      <DownloadRequests view={view} />
      <Panel>
        <div className="row wrap host-buttons">
          <button className="btn small" onClick={() => send({ t: 'skip' })} disabled={view.phase === 'ended'}>
            Next phase ⏭
          </button>
          <button className="btn small" onClick={() => send({ t: 'pause', paused: !view.paused })} disabled={view.phase === 'ended' || view.settings.speed === 'manual'}>
            {view.paused ? 'Resume timer' : 'Pause timer'}
          </button>
          <button
            className="btn small danger"
            onClick={() => confirm('End the game now and reveal everything?') && send({ t: 'endGame' })}
            disabled={view.phase === 'ended'}
          >
            End the game
          </button>
        </div>
      </Panel>
      <details className="panel fold">
        <summary className="panel-title">Ask the party a question</summary>
        <select value="" onChange={(e) => e.target.value && setQ(e.target.value)} aria-label="Pick a written question">
          <option value="">Pick from the list…</option>
          {QUESTIONS.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
        <textarea rows={2} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Or write your own. Never ask for photos, personal details or contact outside the game." />
        <button
          className="btn small"
          disabled={!q.trim() || view.phase === 'night'}
          onClick={() => {
            send({ t: 'question', text: q });
            setQ('');
          }}
        >
          Ask in the party chat
        </button>
        <p className="muted small">Tap the key next to a chat answer to reward it.</p>
      </details>
      <details className="panel fold" open>
        <summary className="panel-title">Who is who</summary>
        <div className="host-roles">
          {view.host!.roles.map((x) => {
            const p = view.players.find((q) => q.id === x.playerId);
            if (!p) return null;
            const greedy = x.role ? ROLES[x.role].side !== 'party' : false;
            return (
              <span key={x.playerId} className={`host-role ${greedy ? 'greedy' : ''} ${x.out ? 'out' : ''}`}>
                <AvatarImg avatar={p.avatar} size={22} /> <b>{p.name}</b> {x.role ? ROLES[x.role].name : '…'}
                {x.out ? ' (out)' : ''}
              </span>
            );
          })}
        </div>
        <p className="muted small">Keep this to yourself so the party can play it out.</p>
      </details>
      <details className="panel fold" open>
        <summary className="panel-title">Who holds taken photos</summary>
        {view.host!.holders.length ? (
          view.host!.holders.map((h) => {
            const r = view.rooms.find((x) => x.id === h.roomId);
            return (
              <div key={h.roomId} className="holder-row small">
                {r?.photos?.map((ph) => (
                  <button key={ph.id} className="holder-thumb" onClick={() => onPhoto?.(ph.id)} title="Open the photo">
                    <PhotoCard photo={ph} />
                  </button>
                ))}
                <span>
                  <b>{r?.name}</b>: {h.holder}
                </span>
              </div>
            );
          })
        ) : (
          <p className="muted small">Nobody has taken anything yet.</p>
        )}
      </details>
    </>
  );
}

/** Guests asking for a clean, unwatermarked copy. Nothing downloads until you say yes. */
function DownloadRequests({ view }: { view: GameView }) {
  const all = view.host?.downloads ?? [];
  const pending = all.filter((d) => d.status === 'pending');
  const done = all.filter((d) => d.status !== 'pending').slice(-4).reverse();
  if (!all.length) return null;
  return (
    <Panel title={pending.length ? `Download requests (${pending.length})` : 'Download requests'} className={pending.length ? 'dl-panel ask' : 'dl-panel'}>
      {pending.map((d) => {
        const ph = photoById(view, d.photoId);
        return (
          <div key={d.id} className="dl-row">
            {ph && (
              <span className="dl-thumb">
                <PhotoCard photo={ph} />
              </span>
            )}
            <span className="small">
              <b>{d.playerName}</b> wants a clean copy of <b>{d.label}</b>
            </span>
            <button className="btn tiny primary" onClick={() => send({ t: 'downloadAnswer', id: d.id, approve: true })}>
              Allow
            </button>
            <button className="btn tiny" onClick={() => send({ t: 'downloadAnswer', id: d.id, approve: false })}>
              No
            </button>
          </div>
        );
      })}
      {done.map((d) => (
        <span key={d.id} className="muted small">
          {d.status === 'approved' ? 'Allowed' : 'Declined'}: {d.playerName}, {d.label}
        </span>
      ))}
    </Panel>
  );
}

function photoById(view: GameView, id?: string): PhotoView | undefined {
  if (!id) return;
  for (const r of view.rooms) for (const p of r.photos ?? []) if (p.id === id) return p;
}

const SCREEN_LABEL: Record<string, string> = {
  house: 'Looking at the house',
  living: 'In the living room',
  gallery: 'At the gallery wall',
  photo: 'Viewing a photo',
  chat: 'In the chat',
  room: 'Looking at a door',
  lobby: 'In the lobby',
  away: 'Not connected',
};

export function LiveView({ view }: { view: GameView }) {
  const h = view.host!;
  const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
  return (
    <div className="live-view">
      <div className="tiles">
        {h.live.map((t) => {
          const p = view.players.find((x) => x.id === t.playerId);
          if (!p) return null;
          const ph = t.screen === 'photo' ? photoById(view, t.photoId) : undefined;
          return (
            <div key={t.playerId} className={`tile ${t.screen === 'away' ? 'away' : ''} ${p.out ? 'out' : ''}`}>
              <div className="tile-head">
                <AvatarImg avatar={p.avatar} size={34} />
                <b>{p.name}</b>
                {p.isBot && <span className="muted small">bot</span>}
                {p.out && <span className="muted small">on the porch</span>}
                <button className="btn tiny ghost" onClick={() => confirm(`Remove ${p.name} from the party?`) && send({ t: 'kick', playerId: p.id })}>
                  Remove
                </button>
              </div>
              <div className="tile-screen">
                {ph ? (
                  <div className="tile-photo" style={t.zoom ? { transform: `scale(${t.zoom.scale})`, transformOrigin: `${t.zoom.x * 100}% ${t.zoom.y * 100}%` } : undefined}>
                    <PhotoCard photo={ph} />
                  </div>
                ) : (
                  <span>{SCREEN_LABEL[t.screen] ?? t.screen}</span>
                )}
              </div>
              <div className="muted small">{ph ? `${ph.label}${t.zoom ? ' · zoomed in' : ''}` : ''}</div>
            </div>
          );
        })}
      </div>
      <div className="logs">
        <Panel title="View log">
          <table className="log-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>Photo</th>
                <th>Opens</th>
                <th title="Full-size copies the server sent to this player. Counted on the server, so it can't be skipped.">Sent</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {h.viewLog
                .sort((a, b) => b.ms - a.ms)
                .map((v) => (
                  <tr key={v.playerId + v.photoId} className={v.open ? 'live' : ''}>
                    <td>{playerName(view, v.playerId)}</td>
                    <td>{photoById(view, v.photoId)?.label ?? 'pulled photo'}</td>
                    <td>{v.opens}</td>
                    <td className={v.served > 0 && v.opens === 0 ? 'bad' : ''} title={v.served > 0 && v.opens === 0 ? 'The full photo was fetched without opening the viewer' : undefined}>
                      {v.served}
                    </td>
                    <td>
                      {fmt(v.ms)}
                      {v.open ? ' · now' : ''}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!h.viewLog.length && <p className="muted small">No photo opened yet.</p>}
          <p className="muted small">Opens and time come from the player's browser. Sent is counted by the server each time it hands over a full-size photo; board thumbnails are small copies and don't count.</p>
        </Panel>
        <Panel title="Possible save attempts">
          {h.saveAttempts.length ? (
            [...h.saveAttempts].reverse().map((s, i) => (
              <p key={i} className="small">
                {new Date(s.ts).toLocaleTimeString()} · <b>{playerName(view, s.playerId)}</b> · {s.kind} on {photoById(view, s.photoId)?.label ?? 'a photo'}
              </p>
            ))
          ) : (
            <p className="muted small">None logged.</p>
          )}
          <p className="muted small">A right-click can be a habit, so treat this as a prompt to look, not proof. The page can't detect screenshots or phone cameras; watermarks cover those.</p>
        </Panel>
      </div>
    </div>
  );
}
