import { useState } from 'react';
import { AVATARS, type Avatar } from '../../shared/types.ts';
import { send } from './net.ts';
import { AvatarImg, Modal, Panel, art } from './ui.tsx';
import { setTourWanted, tourWanted } from './Tour.tsx';

const OWN_STEPS = [
  'Tick the "I\'m 18 or over" box and press "Step inside".',
  'Type the name the others will see and pick a character.',
  'Choose how to play. Got a code from a friend? Type it and press "Knock on the door". No party yet? "Start a party with friends" gives you a code to share, and bots fill the empty seats. "Play alone with bots" is the quickest way to learn. To share your own photos, use "Open the house" under Host a party.',
  'When the party starts, a short walkthrough shows you your role and what to do.',
];

const STEPS = [
  'Tick the "I\'m 18 or over" box and press "Step inside".',
  'Type the name the others will see.',
  'Pick a character, then press "Knock on the door". The party code is already filled in.',
  'Wait in the lobby until the host starts. A short walkthrough then shows you your role and what to do.',
];

/**
 * Front door: the age-check and consent gate (stubbed for the prototype), then host or join.
 * Real age verification, the host's selfie check and upload screening plug in where the stubs are.
 */
export function Landing({ kicked, lost }: { kicked: boolean; lost?: boolean }) {
  const [gate, setGate] = useState(false);
  const [consent, setConsent] = useState(false);
  const [tour, setTour] = useState(tourWanted);
  const [name, setName] = useState('');
  const linkCode = (new URLSearchParams(location.search).get('code') ?? '').toUpperCase().slice(0, 4);
  const [code, setCode] = useState(linkCode);
  // someone who followed a party link only needs the join steps, not the hosting options
  const [invited, setInvited] = useState(linkCode.length === 4);
  // once someone has pressed "Got it", the pop-up stays away on later visits; the step banner still guides them
  const [welcome, setWelcomeOpen] = useState(() => localStorage.getItem('bcd-welcome-seen') !== '1');
  const setWelcome = (v: boolean) => {
    if (!v) localStorage.setItem('bcd-welcome-seen', '1');
    setWelcomeOpen(v);
  };
  const [avatar, setAvatar] = useState<Avatar>(AVATARS[Math.floor(Math.random() * AVATARS.length)]);

  const step = !gate ? 0 : !name.trim() ? 1 : 2;
  const steps = invited ? STEPS : OWN_STEPS;
  // people without a link get the step banner on their first visit only; the link under the title brings the steps back
  const [firstVisit] = useState(welcome);
  return (
    <div className="landing" style={{ backgroundImage: `url(${art('bg_house')})` }}>
      <div className="landing-card">
        <h1 className="title">Behind Closed Doors</h1>
        <p className="subtitle">A late-night house party. Locked rooms. Keys to share. Not everyone can be trusted.</p>
        {!invited && (
          <a className="other-game" href="/code.html">
            Quicker game: Crack the Code
          </a>
        )}
        {kicked && <p className="bad">The host removed you from that party.</p>}
        {lost && !kicked && <p className="bad">That party is gone: the game server restarted, which ends every party in progress. Nobody removed you. Start or join a new one.</p>}
        {!welcome && !invited && !firstVisit && (
          <button className="btn tiny ghost how-link" onClick={() => setWelcomeOpen(true)}>
            New here? How to play and join
          </button>
        )}
        {welcome && (
          <Modal onClose={() => setWelcome(false)} className="welcome-modal">
            <h2 className="center">{invited ? `You're invited to party ${code}!` : 'Welcome to Behind Closed Doors!'}</h2>
            <p>
              It's a party game for friends, a bit like Mafia. The house is full of locked rooms with the host's photos behind them. Everyone gets a secret role and a few keys. Each night you peek
              through keyholes, each day you talk it over, vote for a door and turn your keys together to win its photo for everyone. But a few guests are secretly Greedy and steal photos for
              themselves, so work out who to trust.
            </p>
            <h3>{invited ? 'How to join' : 'How to get started'}</h3>
            <ol className="welcome-steps">
              {steps.map((t, i) => (
                <li key={i}>
                  <span className="welcome-n">{i + 1}</span>
                  {t}
                </li>
              ))}
            </ol>
            <div className="center">
              <button className="btn primary big" onClick={() => setWelcome(false)}>
                {invited ? "Got it, let's join" : "Got it, let's play"}
              </button>
            </div>
          </Modal>
        )}
        {!welcome && (invited || firstVisit) && (
          <div className="welcome-now" role="status">
            <span className="welcome-n">{step + 1}</span>
            <span>
              <b>Step {step + 1} of 3.</b> {steps[step]}
            </span>
            <button className="btn tiny ghost" onClick={() => setWelcome(true)}>
              Show all steps
            </button>
          </div>
        )}
        {!gate ? (
          <Panel title="Before you come in">
            <div className="stub">
              <b>Age check (coming later).</b> Every account will pass real age verification before it can see any room. This
              prototype only shows placeholder pictures, so the check is stubbed.
            </div>
            <ul className="consent-list">
              <li>The host can see, live, which screen and photo you have open, and keeps a log of who viewed what.</li>
              <li>The host can't see your whispers, the Greedy Chat or your night choices.</li>
              <li>Photos are only ever the host's own set. Guests never upload anything.</li>
            </ul>
            <label className="check">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              I'm 18 or over and I accept the host's live view and view log.
            </label>
            <button className="btn primary" disabled={!consent} onClick={() => setGate(true)}>
              Step inside
            </button>
          </Panel>
        ) : (
          <div className={`landing-split ${invited ? 'invited' : ''}`}>
            <Panel title={invited ? `Join party ${code}` : 'Join a party'}>
              <label className="field">
                Party code
                <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} placeholder="ABCD" />
              </label>
              <label className="field">
                Your name
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={18} placeholder="Eli" autoFocus={invited} />
              </label>
              <div className="field">
                Pick your look
                <div className="avatar-chooser">
                  <div className="avatar-preview" aria-live="polite">
                    <AvatarImg avatar={avatar} size={200} />
                    <span className="avatar-preview-name">{avatar.replace(/_/g, ' ')}</span>
                  </div>
                  <div className="avatar-pick">
                    {AVATARS.map((a) => (
                      <button key={a} className={`avatar-btn ${a === avatar ? 'on' : ''}`} onClick={() => setAvatar(a)} aria-label={a.replace(/_/g, ' ')}>
                        <AvatarImg avatar={a} size={54} />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <label className="check" title="A quick tour when the game starts: your role, what you can do, and where to do it">
                <input
                  type="checkbox"
                  checked={tour}
                  onChange={(e) => {
                    setTour(e.target.checked);
                    setTourWanted(e.target.checked);
                  }}
                />
                Start with the walkthrough (your role, what you can do and where)
              </label>
              <button className="btn primary" disabled={code.length !== 4 || !name.trim()} onClick={() => send({ t: 'joinGame', code, name, avatar })}>
                Knock on the door
              </button>
              {invited && (
                <button className="btn ghost tiny" onClick={() => setInvited(false)}>
                  I want to host or start my own party instead
                </button>
              )}
              {!invited && <div className="solo">
                <span className="muted small">No party yet? Start one as a guest with a bot homeowner. Friends join with your code, and bots fill the empty seats.</span>
                <div className="row wrap">
                  <button className="btn primary" disabled={!name.trim()} onClick={() => send({ t: 'partyGame', name, avatar })}>
                    Start a party with friends
                  </button>
                  <button className="btn" disabled={!name.trim()} onClick={() => send({ t: 'soloGame', name, avatar })}>
                    Play alone with bots
                  </button>
                </div>
              </div>}
            </Panel>
            {!invited && <Panel title="Host a party">
              <p className="muted">You're the Homeowner. You set up the house, ask questions and keep an eye on your photos. You don't win or lose.</p>
              <label className="field">
                Your host name
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={18} placeholder="Master Thistledown" />
              </label>
              <div className="stub">
                <b>Host checks (coming later).</b> Selfie match for explicit rooms, upload screening and the photo vault plug in
                here. For now the game uses numbered placeholders.
              </div>
              <button className="btn" onClick={() => send({ t: 'createGame', name })}>
                Open the house
              </button>
            </Panel>}
          </div>
        )}
      </div>
    </div>
  );
}
