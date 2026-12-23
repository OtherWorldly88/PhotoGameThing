import { useEffect, useState } from 'react';
import { AVATARS, type Avatar } from '../../../shared/types.ts';
import { AvatarImg, Panel, art } from '../ui.tsx';
import { dismiss, hasSeat, send, useStrat } from './net.ts';
import { rulesFor } from '../../../shared/strat/config.ts';
import { HowTo } from './HowTo.tsx';
import { Room } from './Room.tsx';
import { Online } from '../Online.tsx';
import { isAdult, loadProfile, saveProfile, setAdult as rememberAdult } from '../profile.ts';

export function StratApp() {
  const { view, notice, gone } = useStrat();
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(dismiss, 4000);
    return () => clearTimeout(t);
  }, [notice]);
  return (
    <>
      {view ? <Room view={view} /> : hasSeat() ? <div className="loading">Finding your room…</div> : <Front gone={gone} />}
      {notice && (
        <div className="toast" role="alert" onClick={dismiss}>
          {notice}
        </div>
      )}
    </>
  );
}

/** Set once a room link has been followed, on this page load or before a reload, so leaving the room doesn't walk you straight back in. */
let walkedIn = hasSeat();
/** Whether this page was opened by someone who had already stepped inside the funhouse in this tab. */
const cameInKnown = isAdult() && !!loadProfile().name.trim();

function Front({ gone }: { gone: string | null }) {
  const linkCode = (new URLSearchParams(location.search).get('code') ?? '').toUpperCase().slice(0, 4);
  // who you are comes from the funhouse's front door when you came in that way
  const [saved] = useState(loadProfile);
  const [adult, setAdult] = useState(isAdult);
  const [name, setName] = useState(saved.name);
  const [code, setCode] = useState(linkCode);
  const [avatar, setAvatar] = useState<Avatar>(saved.avatar);
  const ready = adult && !!name.trim();
  const [known] = useState(() => isAdult() && !!saved.name.trim());
  const [change, setChange] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    rememberAdult(adult);
    if (name.trim()) saveProfile({ name, avatar });
  }, [adult, name, avatar]);
  // someone who already stepped inside and followed a code goes straight into the room
  useEffect(() => {
    if (linkCode.length !== 4 || !cameInKnown || walkedIn || gone) return;
    walkedIn = true;
    send({ t: 'join', code: linkCode, name: saved.name, avatar: saved.avatar });
  }, [linkCode, gone, saved]);
  // someone who followed a room link only needs to say who they are
  if (linkCode.length === 4)
    return (
      <div className="cc-room">
        <div className="cc-join-back" aria-hidden="true">
          <header className="cc-bar">
            <span className="brand">Stratehoe</span>
            <span className="pill amber">Room {linkCode}</span>
          </header>
          <main className="cc-main">
            <div className="cc-stage">
              <Panel title="The board"> </Panel>
              <Panel> </Panel>
            </div>
            <aside className="cc-side">
              <Panel title="Here"> </Panel>
              <Panel title="Chat"> </Panel>
            </aside>
          </main>
        </div>
        <div className="cc-join">
          <div className="landing-card cc-front">
            <h1 className="title">Join room {linkCode}</h1>
            <p className="subtitle">Stratehoe: take the land tile by tile and uncover the picture, or hide your defences and keep it covered.</p>
            {gone && <p className="cc-gone">{gone}</p>}
            <Panel>
              <Who adult={adult} setAdult={setAdult} name={name} setName={setName} avatar={avatar} setAvatar={setAvatar} />
              <button className="btn primary big" disabled={!ready} onClick={() => send({ t: 'join', code: linkCode, name, avatar })}>
                Watch the room
              </button>
              <p className="small muted">{ready ? "You'll watch first. Ask the host when you want to play." : 'Tick the box and type a name to join.'}</p>
            </Panel>
            {ready && <Online name={name.trim()} avatar={avatar} />}
          </div>
        </div>
      </div>
    );
  return (
    <div className="landing" style={{ backgroundImage: `url(${art('strat_land')})` }}>
      <div className="landing-card cc-front">
        <h1 className="title">Stratehoe</h1>
        <p className="subtitle">Hide your photos under a guarded land, while the attackers take it tile by tile to see what's underneath. One defender or two full teams.</p>
        {gone && <p className="cc-gone">{gone}</p>}
        {known && !change ? (
          <div className="fh-me">
            <AvatarImg avatar={avatar} size={64} />
            <span>
              Playing as <b>{name.trim()}</b>
            </span>
            <button className="btn tiny ghost" onClick={() => setChange(true)}>
              Change name or look
            </button>
          </div>
        ) : (
          <Panel>
            <Who adult={adult} setAdult={setAdult} name={name} setName={setName} avatar={avatar} setAvatar={setAvatar} />
          </Panel>
        )}
        <div className="landing-split">
          <Panel title="Join a room">
            <label className="field">
              Room code
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} placeholder="ABCD" />
            </label>
            <button className={`btn ${linkCode ? 'primary' : ''}`} disabled={!ready || code.length !== 4} onClick={() => send({ t: 'join', code, name, avatar })}>
              Join
            </button>
          </Panel>
          <Panel title="Start a room">
            <p className="muted small">You host, and start as the defender with your own photos. Hand that to someone else, or play team against team.</p>
            <button className={`btn ${linkCode ? '' : 'primary'}`} disabled={!ready} onClick={() => send({ t: 'create', name, avatar })}>
              Open a room
            </button>
            <p className="muted small">Or learn the ropes against the computer:</p>
            <div className="row wrap">
              <button className="btn" disabled={!ready} onClick={() => send({ t: 'solo', name, avatar, side: 'attacker' })}>
                Practise attacking
              </button>
              <button className="btn" disabled={!ready} onClick={() => send({ t: 'solo', name, avatar, side: 'defender' })}>
                Practise defending
              </button>
            </div>
          </Panel>
        </div>
        {!ready && <p className="subtitle small">Tick the box and type a name to begin.</p>}
        <button className="btn" onClick={() => setHelp(true)}>
          How to play
        </button>
        {help && <HowTo rules={rulesFor(1)} side="attacker" onClose={() => setHelp(false)} />}
        {ready && <Online name={name.trim()} avatar={avatar} />}
        <a className="cc-other" href="/">
          Back to MeoW's Funhouse
        </a>
      </div>
    </div>
  );
}

/** The three things everyone gives before playing: the age box, a name and a look. */
function Who({ adult, setAdult, name, setName, avatar, setAvatar }: { adult: boolean; setAdult: (v: boolean) => void; name: string; setName: (v: string) => void; avatar: Avatar; setAvatar: (a: Avatar) => void }) {
  return (
    <>
          <label className="check">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
            I'm 18 or over, and fine with adult words and photos.
          </label>
          <label className="field">
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={18} placeholder="Eli" />
          </label>
          <div className="field">
            Your look
            <div className="cc-looks">
              {AVATARS.map((a) => (
                <button key={a} className={`avatar-btn ${a === avatar ? 'on' : ''}`} onClick={() => setAvatar(a)} aria-label={a.replace(/_/g, ' ')} aria-pressed={a === avatar}>
                  <AvatarImg avatar={a} size={48} />
                </button>
              ))}
            </div>
          </div>
    </>
  );
}
