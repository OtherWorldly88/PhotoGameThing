import { useState } from 'react';
import { HAND_MAX, KEYHOLES_PER_PICK, ROLES, isGreedy, type GameView, type GreedyAct, type Place } from '../../shared/types.ts';
import { send } from './net.ts';
import { AvatarImg, KeyIcon, Panel, art, playerName, roomPlaceName } from './ui.tsx';
import { DoorOfDayPanel, DoorOfDayVote, LITE_HOWTO } from './Lite.tsx';
import { TradeCard } from './Trade.tsx';

const HOWTO: Record<string, string[]> = {
  guest: ['At night, tap a door: try one of your keys in its lock, or peek through the keyhole. Or stay by the photo board for a free key.', 'By day, share what you learned, vote on a door, then turn keys in its lock.'],
  locksmith: ['When you try a key at night, you learn exactly how many of that shape the lock takes. Tap a door at night and try a key.', 'By day, share (or keep) what you learned and help pick the door.'],
  butler: ['Guard one door or the photo board each night. Nobody can steal there, and you learn if someone tried. Tap a door and press "Guard this door", or choose below.', 'Not the same place two nights running. You still get your own try or peek.'],
  nightowl: ['Watch one door or the photo board each night and learn everyone who went there. Tap a door and press "Watch this door", or choose below.', 'You still get your own try or peek.'],
  eavesdropper: ["Each night, pick one player who turned keys at today's door and learn exactly which keys they used. Choose below at night.", 'You still get your own try or peek.'],
  lockpicker: [
    'You hold keys like everyone else (so you can turn keys at the door and blend in), plus lockpicks: 3 to start, 1 more each night, and 1 more when you stay by the photo board.',
    'Pick a lock: at night, tap a locked door and use a lockpick. Each one picks 2 keyholes, then breaks. Picked keyholes stay picked, so a 4-keyhole door takes 2 nights. When every keyhole is picked, the photos go to the stash.',
    'Or spend 3 lockpicks to lift a photo: open one on the photo board at night and tap "Lift tonight".',
    "You skip your own try that night, and a Butler on guard stops you. Each pick leaves scratches everyone sees in the morning. The master bedroom has the most keyholes, and picking it open ends the game.",
    "Win with the Greedies: hold at least half the photo board's points.",
  ],
  jailer: [
    'At night, tap a player below to lock them in their room. They lose their whole night: no try, no peek, no power.',
    'Not the same player two nights running. You still get your own try or peek.',
    "Win with the Greedies: hold at least half the photo board's points.",
  ],
  forger: [
    'At night, tap a locked door, choose a shape and a number, and plant a fake note ("The Gym lock takes 2 Moons").',
    'In the morning it turns up looking exactly like a real clue. You still get your own try or peek.',
    "Win with the Greedies: hold at least half the photo board's points.",
  ],
  collector: [
    'Open a room alone: tap a locked door at night and choose keys from your pockets.',
    'Swipe a photo: open a photo on the board at night and tap "Swipe tonight".',
    'Win by holding 4 or more points without being shown out.',
  ],
};

/** Your role, always on screen: what it does, how to use it, and tonight's controls. */
export function RoleCard({ view }: { view: GameView }) {
  const me = view.me!;
  // folded by default: the walkthrough and the "What you can do" list cover the basics, so the long rules are one tap away
  const [open, setOpen] = useState(false);
  if (!me.role) return null;
  const role = ROLES[me.role];
  const greedy = role.side !== 'party';
  const night = view.phase === 'night' && !me.out;
  return (
    <Panel className={`role-card ${greedy ? 'greedy' : ''}`}>
      <button className="role-head" onClick={() => setOpen(!open)} title={open ? 'Fold' : 'Show how to play your role'}>
        {greedy ? <img className="role-thief" src={art(isGreedy(me.role) ? 'thief_purple' : 'thief_green')} alt="" /> : <span className="role-badge">★</span>}
        <span>
          <span className="muted small">Your secret role</span>
          <b className="role-name">{role.name}</b>
        </span>
        <span className="muted small grow-right">{open ? 'Hide ▴' : 'Full rules ▾'}</span>
      </button>
      {!open && <span className="small muted">{role.blurb}</span>}
      {open && (
        <ul className="role-howto small">
          {((view.mode === 'lite' ? LITE_HOWTO[me.role] : HOWTO[me.role]) ?? [role.blurb]).map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
      {me.partners.length > 0 && <span className="small">Your fellow Greedies: {me.partners.map((id) => playerName(view, id)).join(', ')}</span>}
      {night && <NightPower view={view} />}
      {me.out && <span className="bad small">You were shown out. You're on the front porch and can still browse the photo board.</span>}
    </Panel>
  );
}

function placeLabel(view: GameView, p: Place | string | null) {
  if (!p || typeof p === 'string') return null;
  return p.kind === 'wall' ? 'the gallery wall' : `the ${roomPlaceName(view, p.roomId)} door`;
}

/** Your pockets: the keys you hold right now, and where they came from. Always on screen. */
export function Pockets({ view }: { view: GameView }) {
  const me = view.me!;
  const [showLog, setShowLog] = useState(false);
  const log = [...me.keyLog].reverse();
  const last = log[0];
  return (
    <Panel className="pockets">
      <div className="pockets-head">
        <b>Your pockets</b>
        <span className="muted small">
          {me.hand.length}/{HAND_MAX} keys{me.role === 'lockpicker' ? ` · ${me.picks} lockpick${me.picks === 1 ? '' : 's'}` : ''} · secret
        </span>
        <button className="link small" onClick={() => setShowLog(!showLog)}>
          {showLog ? 'Hide history' : 'History'}
        </button>
      </div>
      {me.role === 'lockpicker' && (
        <div className="pick-row" title="Lockpicks: each picks 2 keyholes, then breaks">
          {Array.from({ length: me.picks }, (_, i) => (
            <span key={i} className="lockpick">🔧</span>
          ))}
          {!me.picks && <span className="muted small">No lockpicks</span>}
        </div>
      )}
      <div className="pocket-slots">
        {Array.from({ length: HAND_MAX }, (_, i) => {
          const k = me.hand[i];
          return (
            <span key={k ? `${i}-${k}-${me.keyLog.length}` : `e${i}`} className={`pocket-slot ${k ? 'full' : ''}`}>
              {k && <KeyIcon shape={k} size={40} />}
            </span>
          );
        })}
      </div>
      {last && !showLog && (
        <span className={`small key-last ${last.gain ? 'gain' : 'loss'}`} key={me.keyLog.length}>
          {last.gain ? '+' : '−'} {last.shape === 'Lockpick' ? 'lockpick' : last.shape}: {last.why}
        </span>
      )}
      {showLog && (
        <div className="key-log">
          {log.map((e, i) => (
            <div key={i} className={`small ${e.gain ? 'gain' : 'loss'}`}>
              <span className="muted">{e.round ? `R${e.round}` : 'Start'}</span> {e.gain ? '+' : '−'} {e.shape === 'Lockpick' ? '🔧' : <KeyIcon shape={e.shape} size={16} />} {e.why}
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

/** The one card for what you can do in this phase. The banner above the house says what to do. */
export function PhaseActions({ view }: { view: GameView }) {
  const me = view.me!;
  const [bowlPick, setBowlPick] = useState<number | null>(null);
  if (me.out) return null;
  const ph = view.phase;

  if (ph === 'night') return null;

  if (ph === 'morning' && view.mode === 'lite') return <DoorOfDayVote view={view} />;
  if (ph === 'morning') {
    if (!view.morning.length) return null;
    return (
      <Panel title="This morning">
        {view.morning.map((m, i) => (
          <p key={i} className={`morning-line ${m.kind}`}>
            {m.text}
          </p>
        ))}
      </Panel>
    );
  }
  if (ph === 'pick' && view.mode === 'lite') return <DoorOfDayPanel view={view} />;
  if (ph === 'pick') return <PickBoard view={view} />;
  if (ph === 'bowl')
    return (
      <Panel title={`At the door · ${roomPlaceName(view, view.bowl.roomId ?? '')}`} className="bowl-panel">
        <div className="row wrap">
          {me.hand.map((k, i) => (
            <button key={i} className={`btn key-btn ${bowlPick === i ? 'on' : ''}`} onClick={() => setBowlPick((b) => (b === i ? null : i))}>
              <KeyIcon shape={k} size={30} />
            </button>
          ))}
          {!me.hand.length && <span className="muted">Your hands are empty.</span>}
        </div>
        <button
          className="btn primary"
          disabled={bowlPick === null || view.bowl.contributors.includes(me.id)}
          onClick={() => {
            if (bowlPick === null) return;
            const shapes = [me.hand[bowlPick]];
            window.dispatchEvent(new CustomEvent('bcd-drop', { detail: shapes }));
            send({ t: 'bowl', shapes });
            setBowlPick(null);
          }}
        >
          {view.bowl.contributors.includes(me.id) ? 'You turned your key' : 'Turn this key in the lock'}
        </button>
        <p className="muted small">Everyone turns just one key. Keys that fit come back to you in the morning. Wrong ones snap.</p>
        <p className="muted small">Turned keys so far: {view.bowl.contributors.map((id) => playerName(view, id)).join(', ') || 'nobody'}</p>
      </Panel>
    );
  if (ph === 'plan') return <DoorBoard view={view} />;
  return null;
}

/** Give one of your keys to another player (opened from the top bar). */
export function GiveKey({ view, onDone }: { view: GameView; onDone: () => void }) {
  const me = view.me!;
  const [giveTo, setGiveTo] = useState('');
  const others = view.players.filter((p) => !p.out && p.id !== me.id);
  return (
    <div className="give-key">
      <h2>Give a key</h2>
      <div className="door-votes">
        {others.map((p) => (
          <button key={p.id} className={`door-vote ${giveTo === p.id ? 'on' : ''}`} onClick={() => setGiveTo(p.id)}>
            <AvatarImg avatar={p.avatar} size={40} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      <div className="row wrap">
        {[...new Set(me.hand)].map((k) => (
          <button
            key={k}
            className="btn key-btn"
            disabled={!giveTo}
            onClick={() => {
              send({ t: 'giveKey', to: giveTo, shape: k });
              onDone();
            }}
            title={`Give a ${k}`}
          >
            <KeyIcon shape={k} size={30} />
          </button>
        ))}
        {!me.hand.length && <span className="muted">You have no keys.</span>}
      </div>
      <p className="muted small">Everyone sees that a key changed hands, not which shape.</p>
    </div>
  );
}

export function ReadyButton({ view, label }: { view: GameView; label: string }) {
  const meP = view.players.find((p) => p.id === view.me?.id);
  const waiting = view.players.filter((p) => !p.out && !p.ready).length;
  return (
    <button className={`btn ${meP?.ready ? 'on' : ''}`} onClick={() => send({ t: 'ready' })} disabled={meP?.ready}>
      {meP?.ready ? `Ready (waiting on ${waiting})` : label}
    </button>
  );
}

function NightPower({ view }: { view: GameView }) {
  const me = view.me!;
  const places: Place[] = [{ kind: 'wall' }, ...view.rooms.filter((r) => r.status === 'locked' || r.where === 'wall').map((r) => ({ kind: 'room', roomId: r.id }) as Place)];
  const key = (p: Place) => (p.kind === 'wall' ? 'wall' : p.roomId);
  const curKey = me.power && typeof me.power !== 'string' ? key(me.power) : '';
  if (me.role === 'butler' || me.role === 'nightowl') {
    return (
      <div className="power">
        <span className="small">
          <b>{me.role === 'butler' ? 'Butler: stand guard at' : 'Night Owl: watch'}</b>{' '}
          {curKey ? placeLabel(view, me.power) : '(nowhere yet)'}
        </span>
        <select
          value={curKey}
          onChange={(e) => {
            const v = e.target.value;
            send({ t: 'power', target: v ? (v === 'wall' ? { kind: 'wall' } : { kind: 'room', roomId: v }) : null });
          }}
        >
          <option value="">Choose a place…</option>
          {places.map((p) => (
            <option key={key(p)} value={key(p)} disabled={me.role === 'butler' && me.lastGuard === key(p)}>
              {p.kind === 'wall' ? 'The gallery wall' : roomPlaceName(view, p.roomId)}
              {me.role === 'butler' && me.lastGuard === key(p) ? ' (guarded last night)' : ''}
            </option>
          ))}
        </select>
      </div>
    );
  }
  if (me.role === 'eavesdropper') {
    const cands = view.bowl.contributors.filter((id) => id !== me.id);
    return (
      <div className="power">
        <span className="small">
          <b>Eavesdropper:</b> learn exactly which keys one player turned at today's door.
        </span>
        <select value={typeof me.power === 'string' ? me.power : ''} onChange={(e) => send({ t: 'power', target: e.target.value || null })}>
          <option value="">{cands.length ? 'Choose a player…' : 'Nobody put anything in today'}</option>
          {cands.map((id) => (
            <option key={id} value={id}>
              {playerName(view, id)}
            </option>
          ))}
        </select>
      </div>
    );
  }
  if (isGreedy(me.role)) return <GreedyTonight view={view} />;
  return null;
}

function PickBoard({ view }: { view: GameView }) {
  const me = view.me!;
  const options = view.rooms.filter((r) => r.status === 'locked' && view.floors[r.floor - 1].openForPick);
  const total = Math.max(1, view.pickTally.reduce((a, t) => a + t.votes, 0));
  const row = (id: string, label: string, sub?: string) => {
    const t = view.pickTally.find((x) => x.id === id);
    const pct = Math.round(((t?.votes ?? 0) * 100) / total);
    return (
      <button key={id} className={`vote-row ${me.pickVote === id ? 'on' : ''}`} onClick={() => send({ t: 'pickVote', roomId: id })}>
        <span className="vote-name">
          {label}
          {sub && <i>{sub}</i>}
        </span>
        <span className="vote-bar">
          <span style={{ width: `${pct}%` }} />
        </span>
        <span className="vote-n" title={t?.voters.join(', ')}>
          {t?.votes ?? 0}
        </span>
      </button>
    );
  };
  return (
    <Panel title="Vote: which door tonight?" className="vote-board">
      {options.map((r) => row(r.id, r.name, `Floor ${r.floor}`))}
      {row('none', 'No room tonight')}
    </Panel>
  );
}

export function DoorBoard({ view }: { view: GameView }) {
  const me = view.me!;
  const party = view.players.filter((p) => !p.out);
  const need = Math.floor(party.length / 2) + 1;
  return (
    <Panel title="Show someone out?" className="vote-board">
      <p className="small muted">Suspect someone? Vote to show them out. It takes {need} votes.</p>
      {view.mode === 'lite' && <TradeCard view={view} />}
      {view.mode === 'lite' && (
        <p className="small wrong-left">
          Careful: show out an innocent guest and the Lockpickers empty the door closest to opening. {view.wrongLeft <= 1 ? 'One more wrong guess and the Lockpickers win.' : `${view.wrongLeft} wrong guesses and the Lockpickers win.`}
        </p>
      )}
      <div className="door-votes">
        {party
          .filter((p) => p.id !== me.id)
          .map((p) => {
            const t = view.doorTally.find((x) => x.id === p.id);
            return (
              <button key={p.id} className={`door-vote ${me.doorVote === p.id ? 'on' : ''}`} onClick={() => send({ t: 'doorVote', playerId: p.id })} title={t?.voters.join(', ')}>
                <AvatarImg avatar={p.avatar} size={40} />
                <span>{p.name}</span>
                <b>{t?.votes ?? 0}</b>
              </button>
            );
          })}
        <button className={`door-vote ${me.doorVote === 'none' ? 'on' : ''}`} onClick={() => send({ t: 'doorVote', playerId: 'none' })}>
          <span>Nobody</span>
          <b>{view.doorTally.find((x) => x.id === 'none')?.votes ?? 0}</b>
        </button>
      </div>
    </Panel>
  );
}

export function Notebook({ view }: { view: GameView }) {
  const me = view.me!;
  const notes = [...me.notebook].reverse();
  return (
    <div className="notebook">
      <h2>My notes</h2>
      <div className="notes">
        {notes.map((n, i) => (
          <div key={i} className={`note ${n.tone}`}>
            <span className="muted small">{n.round ? `Night ${n.round}` : ''}</span> {n.text}
          </div>
        ))}
        {!notes.length && <p className="muted">Nothing yet. What you learn at night lands here.</p>}
      </div>
    </div>
  );
}

function actText(view: GameView, playerId: string, a: GreedyAct) {
  const who = playerName(view, playerId);
  if (a.kind === 'pick') return `${who} picks the ${roomPlaceName(view, a.roomId)} lock.`;
  if (a.kind === 'lift') return `${who} lifts the ${roomPlaceName(view, a.roomId)} photos off the board.`;
  if (a.kind === 'jail') return `${who} locks ${playerName(view, a.targetId)} in.`;
  return `${who} plants a note: the ${roomPlaceName(view, a.roomId)} lock takes ${a.count || 'no'} ${a.shape}${a.count === 1 ? '' : 's'}.`;
}

/** The Greedies' plans for tonight, and the Jailer's targets. */
export function GreedyTonight({ view }: { view: GameView }) {
  const me = view.me!;
  const acts = me.stash?.acts ?? [];
  const g = me.greedyAct;
  const lp = me.role === 'lockpicker';
  const marks = view.players.filter((p) => !p.out && p.id !== me.id && !me.partners.includes(p.id));
  return (
    <div className="power greedy-tonight">
      <span className="small"><b>Greedy plans tonight:</b></span>
      {acts.length ? acts.map((a) => <span key={a.playerId} className="small">· {actText(view, a.playerId, a.act)}</span>) : <span className="small muted">Nothing planned yet.</span>}
      {lp && <span className="small muted">You have {me.picks} lockpick{me.picks === 1 ? '' : 's'}. Each one picks {KEYHOLES_PER_PICK} keyholes. Tap a locked door to use one.</span>}
      {me.role === 'jailer' && (
        <>
          <span className="small muted">Lock someone in tonight:</span>
          <div className="pocket-marks">
            {marks.map((p) => {
              const on = g?.kind === 'jail' && g.targetId === p.id;
              const last = me.lastJailed === p.id;
              return (
                <button key={p.id} className={`mark ${on ? 'on' : ''}`} disabled={last} title={last ? 'You locked them in last night' : `Lock ${p.name} in tonight`} onClick={() => send({ t: 'greedyAct', act: on ? null : { kind: 'jail', targetId: p.id } })}>
                  <AvatarImg avatar={p.avatar} size={30} />
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {g && (
        <button className="btn tiny ghost" onClick={() => send({ t: 'greedyAct', act: null })}>
          Call off my plan
        </button>
      )}
    </div>
  );
}

/** The Greedies' stash. Lives in the Greedy Chat. */
export function StashPanel({ view }: { view: GameView }) {
  const me = view.me!;
  const stash = me.stash!;
  return (
    <div className="stash">
      <p className="muted small">Each Greedy acts on their own at night: the Lockpicker on a door or a photo, the Jailer on a player, the Forger on a door. Plans show up here.</p>
      {stash.acts.map((a) => (
        <p key={a.playerId} className="small">· {actText(view, a.playerId, a.act)}</p>
      ))}
      {stash.roomIds.length > 0 && (
        <p className="small">
          On the Greedy board:{' '}
          {stash.roomIds
            .map((id) => {
              const owner = stash.pockets[id];
              const who = owner === me.id ? 'your pocket' : `${view.players.find((p) => p.id === owner)?.name ?? '?'}'s pocket`;
              return `${roomPlaceName(view, id)} (in ${who})`;
            })
            .join(', ')}
          . A Greedy who is shown out loses their pocket back to the guest board.
        </p>
      )}
    </div>
  );
}
