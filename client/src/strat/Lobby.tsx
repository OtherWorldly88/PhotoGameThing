import { rulesFor, TUNE_LIMITS, type Tune } from '../../../shared/strat/config.ts';
import { TURN_TIMERS, type StratMember, type StratView } from '../../../shared/strat/room.ts';
import type { Seat, Side } from '../../../shared/strat/types.ts';
import { Face } from '../code/Face.tsx';
import { Panel } from '../ui.tsx';
import { send } from './net.ts';
import { AddPhotos, PhotoList, UnderPicture } from './Photos.tsx';

export function Lobby({ view }: { view: StratView }) {
  const { teams } = view.settings;
  const of = (side: Seat) => view.members.filter((m) => m.side === side);
  const ready = (side: Side) => of(side).filter((m) => m.connected).length;
  const [attackers, defending] = [ready('attacker'), ready('defender')];
  const one = (m: StratMember) => {
    const other: Side = m.side === 'attacker' ? 'defender' : 'attacker';
    const canMove = m.connected && m.side !== 'watcher' && (teams ? view.host || m.id === view.you : view.host && m.side === 'attacker');
    return (
      <li key={m.id} className={m.side === 'watcher' ? 'watches' : m.side}>
        <Face avatar={m.avatar} size={48} />
        <span className="grow">
          <b>
            {m.name}
            {m.id === view.you ? ' (you)' : ''}
          </b>
          <small>{!m.connected ? 'away' : m.side === 'defender' ? 'Defender' : m.side === 'attacker' ? 'Attacker' : m.asking ? `Asking to ${m.asking === 'attacker' ? 'attack' : 'defend'}` : 'Watching'}</small>
        </span>
        {canMove && (
          <button className="btn tiny" onClick={() => send({ t: 'side', id: m.id, side: other })}>
            {teams ? (other === 'defender' ? 'Move to defence' : 'Move to attack') : 'Make defender'}
          </button>
        )}
      </li>
    );
  };
  return (
    <>
      <Panel title="Who does what">
        <div className="cc-choice" role="radiogroup" aria-label="Kind of battle">
          {[
            { on: false, name: 'One defender', text: 'One player against up to five attackers.' },
            { on: true, name: 'Team vs team', text: 'Up to five on each side. Every defender can add photos.' },
          ].map((k) => (
            <button key={k.name} role="radio" aria-checked={teams === k.on} disabled={!view.host} className={teams === k.on ? 'on' : ''} onClick={() => send({ t: 'setup', settings: { teams: k.on } })}>
              <b>{k.name}</b>
              <span>{k.text}</span>
            </button>
          ))}
        </div>
        <div className={teams ? 'st-teams' : ''}>
          <ul className="st-sides" aria-label="Defending">
            {of('defender').map(one)}
          </ul>
          <ul className="st-sides" aria-label="Attacking">
            {of('attacker').map(one)}
          </ul>
        </div>
        {of('watcher').length > 0 && (
          <ul className="st-sides" aria-label="Watching">
            {of('watcher').map(one)}
          </ul>
        )}
        {view.host ? (
          <div className="cc-go">
            <button className="btn primary big" disabled={!attackers || !defending} onClick={() => send({ t: 'start' })}>
              Set up the board
            </button>
            <span className="small">
              {!attackers
                ? of('watcher').length
                  ? 'Your friends are watching. Let one in when they ask to play.'
                  : view.members.length > 1
                  ? 'Someone has to attack.'
                  : 'Send the link to at least one friend to begin.'
                : !defending
                  ? 'Someone has to defend.'
                  : `${attackers} attacker${attackers > 1 ? 's' : ''} against ${defending} defender${defending > 1 ? 's' : ''}, on a ${view.rules.board} by ${view.rules.board} board.`}
            </span>
          </div>
        ) : (
          <p>Waiting for {view.members.find((m) => m.host)?.name ?? 'the host'} to set up the board.</p>
        )}
      </Panel>
      {view.side === 'defender' ? (
        <Panel title="The photos under the board">
          <PhotoList view={view} />
          <AddPhotos view={view} />
          <p>You'll fit them to the board, at any size and place, while you set up your defences.</p>
          <UnderPicture view={view} />
          <p className="small muted">
            Attackers see only the tiles they hold, and the whole board if they win. {teams ? 'Your fellow defenders see your photos too. ' : ''}Everyone else's copy has their name across it, and photos are kept only while this
            room is open. You can take yours back at any time. A screenshot can't be blocked.
          </p>
        </Panel>
      ) : (
        <Panel title="The photos">What lies under the board is a surprise. You'll uncover it tile by tile.</Panel>
      )}
      <Rules view={view} />
    </>
  );
}

const BOARDS = [8, 10, 12, 14, 16, 18, 20, 22, 24];
const TUNES: { key: keyof Tune; name: string }[] = [
  { key: 'attackerAp', name: "Attackers' points each turn, shared" },
  { key: 'defenderAp', name: "Defenders' points each turn, shared" },
  { key: 'budget', name: "Defenders' building budget, shared" },
  { key: 'armyBudget', name: "Attackers' budget for their army, shared" },
  { key: 'share', name: 'Land the attackers must hold, %' },
  { key: 'rounds', name: 'Rounds the defence must last' },
];

function Rules({ view }: { view: StratView }) {
  const { settings, host } = view;
  const usual = rulesFor(view.members.filter((m) => m.side === 'attacker').length, view.members.filter((m) => m.side === 'defender').length, { board: settings.tune.board });
  const usualBoard = rulesFor(view.members.filter((m) => m.side === 'attacker').length).board;
  const normal: Tune = { board: usualBoard, attackerAp: usual.attackerAp, defenderAp: usual.defenderAp, budget: usual.budget, armyBudget: usual.armyBudget, share: Math.round(usual.win.share * 100), rounds: usual.win.rounds };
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
      <label className="field inline">
        Size of the board
        <select disabled={!host} value={settings.tune.board ?? 0} onChange={(e) => set('board', Number(e.target.value) || null)}>
          <option value={0}>
            Usual for this many ({usualBoard} by {usualBoard})
          </option>
          {BOARDS.map((n) => (
            <option key={n} value={n}>
              {n} by {n}
            </option>
          ))}
        </select>
      </label>
      <details className="st-tune">
        <summary>Balance numbers (still being tested)</summary>
        <p className="small muted">The usual numbers depend on how many play on each side. {host ? 'Change one here to try it in this room only.' : 'The host can change them for this room.'}</p>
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
