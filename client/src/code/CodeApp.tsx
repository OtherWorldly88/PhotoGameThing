import { useEffect, useState } from 'react';
import { AVATARS, type Avatar } from '../../../shared/types.ts';
import { AvatarImg, Panel, art } from '../ui.tsx';
import { dismiss, hasSeat, send, useCode } from './net.ts';
import { Room } from './Room.tsx';

export function CodeApp() {
  const { view, notice, gone } = useCode();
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

function Front({ gone }: { gone: string | null }) {
  const linkCode = (new URLSearchParams(location.search).get('code') ?? '').toUpperCase().slice(0, 4);
  const [adult, setAdult] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState(linkCode);
  const [avatar, setAvatar] = useState<Avatar>(() => AVATARS[Math.floor(Math.random() * AVATARS.length)]);
  const ready = adult && !!name.trim();
  // someone who followed a room link only needs to say who they are
  if (linkCode.length === 4)
    return (
      <div className="cc-room">
        <div className="cc-join-back" aria-hidden="true">
          <header className="cc-bar">
            <span className="brand">Crack the Code</span>
            <span className="pill amber">Room {linkCode}</span>
          </header>
          <main className="cc-main">
            <div className="cc-stage">
              <Panel title="The room's guesses"> </Panel>
              <Panel> </Panel>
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
            <p className="subtitle">Crack the Code: work out the secret together and win the prize behind it.</p>
            {gone && <p className="cc-gone">{gone}</p>}
            <Panel>
              <Who adult={adult} setAdult={setAdult} name={name} setName={setName} avatar={avatar} setAvatar={setAvatar} />
              <button className="btn primary big" disabled={!ready} onClick={() => send({ t: 'join', code: linkCode, name, avatar })}>
                Join the room
              </button>
              {!ready && <p className="small muted">Tick the box and type a name to join.</p>}
            </Panel>
          </div>
        </div>
      </div>
    );
  return (
    <div className="landing" style={{ backgroundImage: `url(${art('bg_gallery')})` }}>
      <div className="landing-card cc-front">
        <h1 className="title">Crack the Code</h1>
        <p className="subtitle">One of you picks a secret code from the anatomy charts. Everyone else votes on each letter to guess it together, and wins the photo behind it.</p>
        {gone && <p className="cc-gone">{gone}</p>}
        <Panel>
          <Who adult={adult} setAdult={setAdult} name={name} setName={setName} avatar={avatar} setAvatar={setAvatar} />
        </Panel>
        <div className="landing-split">
          <Panel title="Join a room">
            <label className="field">
              Room code
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} placeholder="ABCD" />
            </label>
            <button className={`btn ${linkCode ? 'primary' : ''}`} disabled={!ready || code.length !== 4} onClick={() => send({ t: 'join', code, name, avatar })}>
              Join and vote
            </button>
          </Panel>
          <Panel title="Start a room">
            <p className="muted small">You set the first code, and can add a photo as the prize. After that, anyone can take a turn.</p>
            <button className={`btn ${linkCode ? '' : 'primary'}`} disabled={!ready} onClick={() => send({ t: 'create', name, avatar })}>
              Open a room
            </button>
            <button className="btn" disabled={!ready} onClick={() => send({ t: 'solo', name, avatar })}>
              Practise alone
            </button>
          </Panel>
        </div>
        {!ready && <p className="subtitle small">Tick the box and type a name to begin.</p>}
        <a className="cc-other" href="/">
          Go to Behind Closed Doors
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
            I'm 18 or over, and fine with adult anatomy words and photos.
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
