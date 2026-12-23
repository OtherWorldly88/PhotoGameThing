import { useRef, useState } from 'react';
import { rulesFor, TUNE_LIMITS, type Tune } from '../../../shared/strat/config.ts';
import { PICTURES, TURN_TIMERS, type StratView } from '../../../shared/strat/room.ts';
import { Face } from '../code/Face.tsx';
import { Panel } from '../ui.tsx';
import { send } from './net.ts';

export function Lobby({ view }: { view: StratView }) {
  const attackers = view.members.filter((m) => m.side === 'attacker');
  const here = attackers.filter((m) => m.connected).length;
  const defending = view.side === 'defender';
  return (
    <>
      <Panel title="Who does what">
        <p className="small muted">One player defends the picture. Everyone else attacks together as one army, up to five of you. The board grows with the team.</p>
        <ul className="st-sides">
          {view.members.map((m) => (
            <li key={m.id} className={m.side}>
              <Face avatar={m.avatar} size={48} />
              <span className="grow">
                <b>{m.name}</b>
                <small>{!m.connected ? 'away' : m.side === 'defender' ? 'Defender' : 'Attacker'}</small>
              </span>
              {view.host && m.side === 'attacker' && m.connected && (
                <button className="btn tiny" onClick={() => send({ t: 'defender', id: m.id })}>
                  Make defender
                </button>
              )}
            </li>
          ))}
        </ul>
        {view.host ? (
          <div className="cc-go">
            <button className="btn primary big" disabled={!here || !view.defenderName} onClick={() => send({ t: 'start' })}>
              Set up the board
            </button>
            <span className="small">
              {here ? `${here} attacker${here > 1 ? 's' : ''}: a ${view.rules.board} by ${view.rules.board} board.` : 'Send the link to at least one friend to begin.'}
            </span>
          </div>
        ) : (
          <p>Waiting for {view.members.find((m) => m.host)?.name ?? 'the host'} to set up the board.</p>
        )}
      </Panel>
      {defending ? <Picture view={view} /> : <Panel title="The picture">{view.defenderName} is choosing the picture. You'll uncover it tile by tile.</Panel>}
      <Rules view={view} />
    </>
  );
}

function Picture({ view }: { view: StratView }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const upload = async (f: File | undefined) => {
    if (!f || !view.uploadUrl) return;
    setBusy(true);
    setError('');
    try {
      const r = await fetch(`${view.uploadUrl}?ok=1`, { method: 'POST', body: f });
      if (!r.ok) setError((await r.json().catch(() => ({}))).error ?? 'That did not upload. Try again.');
    } catch {
      setError('That did not upload. Check your connection and try again.');
    }
    setBusy(false);
  };
  return (
    <Panel title="Your picture">
      <div className="st-picture">
        {view.picture && <img src={view.picture} alt="The picture under the board" draggable={false} />}
        <div>
          {view.ownPhoto ? (
            <>
              <p>Your photo is under the board. Only you can see it until the attackers take land.</p>
              <button className="btn small ghost" onClick={() => send({ t: 'dropPhoto' })}>
                Take it back
              </button>
            </>
          ) : (
            <>
              <label className="check">
                <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
                It's my photo, and everyone in it is 18 or over and happy for this room to see it.
              </label>
              <button className="btn" disabled={!ok || busy} onClick={() => input.current?.click()}>
                {busy ? 'Uploading…' : 'Use my own photo'}
              </button>
              <input
                ref={input}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <label className="field">
                Or one that comes with the game
                <select value={view.settings.picture} onChange={(e) => send({ t: 'setup', settings: { picture: Number(e.target.value) } })}>
                  {PICTURES.map((p, i) => (
                    <option key={p} value={i}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label className="field">
            How it sits on the square board
            <select value={view.settings.fit} onChange={(e) => send({ t: 'setup', settings: { fit: e.target.value as 'fill' | 'whole' } })}>
              <option value="fill">Fill the board (trims the longer sides)</option>
              <option value="whole">Show all of it (soft bars at the edges)</option>
            </select>
          </label>
        </div>
      </div>
      {error && <p className="bad">{error}</p>}
      <p className="small muted">
        Attackers see only the tiles they hold, and the whole picture if they win. Each copy has their name across it, and your photo is kept only while this room is open. You can take it back at any time. A screenshot can't be
        blocked.
      </p>
    </Panel>
  );
}

const TUNES: { key: keyof Tune; name: string }[] = [
  { key: 'attackerAp', name: "Attackers' points each turn, shared" },
  { key: 'defenderAp', name: "Defender's points each turn" },
  { key: 'budget', name: "Defender's building budget" },
  { key: 'share', name: 'Land the attackers must hold, %' },
  { key: 'rounds', name: 'Rounds the defender must last' },
];

function Rules({ view }: { view: StratView }) {
  const { settings, host } = view;
  const usual = rulesFor(Math.max(1, view.members.filter((m) => m.side === 'attacker').length));
  const normal: Tune = { attackerAp: usual.attackerAp, defenderAp: usual.defenderAp, budget: usual.budget, share: Math.round(usual.win.share * 100), rounds: usual.win.rounds };
  const set = (k: keyof Tune, v: number | null) => {
    const tune = { ...settings.tune };
    if (v === null) delete tune[k];
    else tune[k] = v;
    send({ t: 'setup', settings: { tune } });
  };
  return (
    <Panel title="Rules">
      <label className="field inline">
        Time for each turn
        <select disabled={!host} value={settings.turnSeconds} onChange={(e) => send({ t: 'setup', settings: { turnSeconds: Number(e.target.value) } })}>
          {TURN_TIMERS.map((s) => (
            <option key={s} value={s}>
              {s ? `${s / 60} minute${s > 60 ? 's' : ''}` : 'No limit'}
            </option>
          ))}
        </select>
      </label>
      <details className="st-tune">
        <summary>Balance numbers (still being tested)</summary>
        <p className="small muted">The usual numbers depend on how many attack. {host ? 'Change one here to try it in this room only.' : 'The host can change them for this room.'}</p>
        {TUNES.map(({ key, name }) => {
          const now = settings.tune[key];
          const [min, max] = TUNE_LIMITS[key];
          const step = (d: number) => set(key, Math.max(min, Math.min(max, (now ?? normal[key]) + d)));
          return (
            <div key={key} className="st-tune-row">
              <span className="grow">{name}</span>
              <button className="btn tiny" disabled={!host} aria-label={`Less: ${name}`} onClick={() => step(-1)}>
                −
              </button>
              <b className="cc-num">{now ?? normal[key]}</b>
              <button className="btn tiny" disabled={!host} aria-label={`More: ${name}`} onClick={() => step(1)}>
                +
              </button>
              <button className="btn tiny ghost" style={{ visibility: now === undefined ? 'hidden' : 'visible' }} disabled={!host} onClick={() => set(key, null)}>
                Usual
              </button>
            </div>
          );
        })}
      </details>
    </Panel>
  );
}
