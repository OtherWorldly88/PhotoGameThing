import { useEffect, useState } from 'react';
import { ROLES, ROUNDS, isGreedy, type GameView } from '../../shared/types.ts';
import { leaveSeat } from './net.ts';
import { AvatarImg, Modal, art, boing, sfx } from './ui.tsx';
import { PrizeCard, liteRoleText } from './Lite.tsx';

/** The morning reveal: the door shakes, then swings open (or rattles shut), and any gag jumps out. */
export function MorningOverlay({ view, muted, onClose }: { view: GameView; muted: boolean; onClose: () => void }) {
  const gag = view.morning.find((m) => m.kind === 'emptyGag');
  const main = view.morning.find((m) => ['opened', 'wouldNotTurn', 'letIn', 'emptyGag'].includes(m.kind));
  const opens = main?.kind === 'opened' || main?.kind === 'emptyGag' || main?.kind === 'letIn';
  const tried = !!main;
  const [stage, setStage] = useState(tried ? 0 : 1);
  useEffect(() => {
    if (!tried) return;
    sfx('creak', muted);
    const t = setTimeout(() => {
      setStage(1);
      if (gag) boing(muted);
      else if (main?.kind === 'opened') sfx('chime', muted);
      else if (opens) sfx('creak', muted);
      else sfx('rattle', muted);
    }, 1400);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const doorArt = stage === 1 && opens ? 'door_open' : 'door_closed';
  return (
    <Modal onClose={onClose} className="morning-modal">
      <h2 className="center">Morning {view.morningRound}</h2>
      <div className={`morning-stage ${stage === 0 ? 'suspense' : opens ? 'opened' : 'stuck'} ${main?.kind ?? ''}`}>
        {stage === 1 && main?.kind === 'opened' && <div className="burst" />}
        <img className="morning-door" src={art(doorArt)} alt="" />
        {stage === 1 && gag?.gag && <img className="gag-pop" src={art(`gag_${gag.gag}`)} alt={gag.text} />}
      </div>
      {view.mode === 'lite' && <PrizeCard view={view} muted={muted} />}
      {stage === 0 && <p className="center muted suspense-text">The party gathers at the door…</p>}
      {stage === 1 &&
        view.morning.map((m, i) => (
          <p key={i} className={`morning-line ${m.kind}`} style={{ animationDelay: `${i * 120}ms` }}>
            {m.text}
          </p>
        ))}
      {stage === 1 && !view.morning.length && <p className="center muted">{view.mode === 'lite' ? 'A quiet night.' : 'A quiet first morning. Nobody tried a door last night.'}</p>}
      <div className="center">
        <button className="btn primary" onClick={onClose} disabled={stage === 0}>
          To the table
        </button>
      </div>
    </Modal>
  );
}

/** A title card that slides in whenever the phase changes. */
export function PhaseTitle({ view }: { view: GameView }) {
  const [shown, setShown] = useState<string | null>(null);
  const key = `${view.phase}-${view.round}`;
  useEffect(() => {
    if (['lobby', 'volunteer', 'ended'].includes(view.phase)) return;
    setShown(key);
    const t = setTimeout(() => setShown(null), 1700);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown) return null;
  const night = view.round >= ROUNDS ? 'The last night' : `Night ${view.round}`;
  const title = { night, morning: `Morning ${view.morningRound}`, talk: 'Table talk', pick: view.mode === 'lite' ? 'At the door of the day' : 'The vote', bowl: 'At the door', plan: 'Plans for the night' }[view.phase as 'night'];
  return (
    <div className={`phase-title phase-${view.phase}`} key={shown}>
      <span>{title}</span>
    </div>
  );
}

/** auto: the player ticked "Start with the walkthrough", so the main button leads into the tour. */
export function RoleReveal({ view, onClose, onTour, auto }: { view: GameView; onClose: () => void; onTour: () => void; auto: boolean }) {
  const me = view.me!;
  if (!me.role) return null;
  const role = ROLES[me.role];
  const greedy = role.side !== 'party';
  const meP = view.players.find((p) => p.id === me.id)!;
  return (
    <Modal onClose={onClose} className={`role-reveal ${greedy ? 'greedy' : ''}`}>
      <div className="center">
        {greedy ? <img className="reveal-art" src={art(isGreedy(me.role) ? 'thief_purple' : 'thief_green')} alt="" /> : <AvatarImg avatar={meP.avatar} size={180} />}
        <p className="muted">Your secret role</p>
        <h1>{role.name}</h1>
        <p>{(view.mode === 'lite' && liteRoleText(me.role)) || role.blurb}</p>
        {me.partners.length > 0 && <p>Your fellow Greedies: {me.partners.map((id) => view.players.find((p) => p.id === id)?.name).join(', ')}. Plan in the Greedy Chat.</p>}
        <p className="muted small">Roles in play tonight: {view.rolesInPlay.map((r) => ROLES[r].name).join(', ')}.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn primary" onClick={auto ? onTour : onClose}>
            {auto ? 'Next: show me what to do' : 'Into the night'}
          </button>
          <button className="btn" onClick={auto ? onClose : onTour}>
            {auto ? 'Skip the walkthrough' : 'Show me what to do'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function EndScreen({ view }: { view: GameView }) {
  const end = view.end;
  const [hide, setHide] = useState(false);
  if (!end || hide) return null;
  return (
    <Modal onClose={() => setHide(true)} wide className="end-modal">
      <h1 className="center">The party is over</h1>
      <h2 className="center winners">{end.winners.join(' and ')} win!</h2>
      {end.lines.map((l, i) => (
        <p key={i} className="center">
          {l}
        </p>
      ))}
      <div className="end-roles">
        {end.roles.map((r) => {
          const p = view.players.find((x) => x.id === r.playerId);
          const greedy = ROLES[r.role].side !== 'party';
          return (
            <div key={r.playerId} className={`end-role ${greedy ? 'greedy' : ''}`}>
              {p && <AvatarImg avatar={p.avatar} size={70} />}
              <b>{r.name}</b>
              <span>{ROLES[r.role].name}</span>
              {r.out && <span className="muted small">shown out</span>}
            </div>
          );
        })}
      </div>
      <h3>Who took what</h3>
      {end.thefts.length ? (
        end.thefts.map((t) => (
          <p key={t.roomId}>
            <b>{t.roomName}</b>: {t.by.join(', ')}
          </p>
        ))
      ) : (
        <p className="muted">Nothing was stolen.</p>
      )}
      <p className="muted small">A photo someone took is never shown to anyone else. In the real game, photos are deleted after the viewing window.</p>
      <div className="row center">
        <button className="btn" onClick={() => setHide(true)}>
          Look around the house
        </button>
        <button className="btn primary" onClick={leaveSeat}>
          Leave the party
        </button>
      </div>
    </Modal>
  );
}
