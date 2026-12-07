import { useState } from 'react';
import { AVATARS, type Avatar } from '../../shared/types.ts';
import { send } from './net.ts';
import { AvatarImg, Panel, art } from './ui.tsx';
import { setTourWanted, tourWanted } from './Tour.tsx';

/**
 * Front door: the age-check and consent gate (stubbed for the prototype), then host or join.
 * Real age verification, the host's selfie check and upload screening plug in where the stubs are.
 */
export function Landing({ kicked }: { kicked: boolean }) {
  const [gate, setGate] = useState(false);
  const [consent, setConsent] = useState(false);
  const [tour, setTour] = useState(tourWanted);
  const [name, setName] = useState('');
  const [code, setCode] = useState(new URLSearchParams(location.search).get('code') ?? '');
  const [avatar, setAvatar] = useState<Avatar>(AVATARS[Math.floor(Math.random() * AVATARS.length)]);

  return (
    <div className="landing" style={{ backgroundImage: `url(${art('bg_house')})` }}>
      <div className="landing-card">
        <h1 className="title">Behind Closed Doors</h1>
        <p className="subtitle">A late-night house party. Locked rooms. Keys to share. Not everyone can be trusted.</p>
        {kicked && <p className="bad">The host removed you from that party.</p>}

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
          <div className="landing-split">
            <Panel title="Join a party">
              <label className="field">
                Party code
                <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} placeholder="ABCD" />
              </label>
              <label className="field">
                Your name
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={18} placeholder="Eli" />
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
              <div className="solo">
                <span className="muted small">No party yet? Start one as a guest with a bot homeowner. Friends join with your code, and bots fill the empty seats.</span>
                <div className="row wrap">
                  <button className="btn primary" disabled={!name.trim()} onClick={() => send({ t: 'partyGame', name, avatar })}>
                    Start a party with friends
                  </button>
                  <button className="btn" disabled={!name.trim()} onClick={() => send({ t: 'soloGame', name, avatar })}>
                    Play alone with bots
                  </button>
                </div>
              </div>
            </Panel>
            <Panel title="Host a party">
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
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}
