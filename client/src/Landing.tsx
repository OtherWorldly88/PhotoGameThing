import { useEffect, useState } from 'react';
import { AVATARS, type Avatar } from '../../shared/types.ts';
import { send } from './net.ts';
import { AvatarImg, Modal, Panel, art } from './ui.tsx';
import { setTourWanted, tourWanted } from './Tour.tsx';
import { Online } from './Online.tsx';
import { isAdult, loadProfile, saveProfile, setAdult, takeLetIn, whereIs, type GameId } from './profile.ts';

/** The pages of the games that aren't the house party. */
const PAGES: Partial<Record<GameId, string>> = { code: '/code.html', strat: '/stratehoe.html' };

type Step = 'gate' | 'who' | 'pick' | 'house';

/**
 * The funhouse's front door, shared by every game: the age box, then your name and look (asked once and remembered), then a
 * choice of game or a room code that leads straight to its room, whichever game it belongs to.
 * Real age verification, the host's selfie check and upload screening plug in where the stubs are.
 */
export function Landing({ kicked, lost }: { kicked: boolean; lost?: boolean }) {
  const linkCode = (new URLSearchParams(location.search).get('code') ?? '').toUpperCase().slice(0, 4);
  const [consent, setConsent] = useState(isAdult);
  const [saved] = useState(loadProfile);
  const [name, setName] = useState(saved.name);
  const [avatar, setAvatar] = useState<Avatar>(saved.avatar);
  const [step, setStep] = useState<Step>(() => (isAdult() ? (saved.name ? 'pick' : 'who') : 'gate'));
  const [code, setCode] = useState('');
  const [looking, setLooking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [tour, setTour] = useState(tourWanted);
  const [rules, setRules] = useState(false);
  // a party link: null until we know which game the code belongs to
  const [invited, setInvited] = useState<string | null>(null);

  useEffect(() => {
    if (linkCode.length !== 4) return;
    let live = true;
    void whereIs(linkCode).then((game) => {
      if (!live) return;
      if (game && PAGES[game]) location.replace(`${PAGES[game]}?code=${linkCode}`);
      else if (game === 'house' && takeLetIn(linkCode) && isAdult() && saved.name) send({ t: 'joinGame', code: linkCode, name: saved.name, avatar: saved.avatar });
      else if (game === 'house') {
        setInvited(linkCode);
        setStep((st) => (st === 'gate' ? 'gate' : 'who'));
      }
      else setNote(`No room is open with the code ${linkCode}. It may have closed.`);
    });
    return () => {
      live = false;
    };
  }, [linkCode, saved]);

  const ready = !!name.trim();
  const enter = () => {
    setAdult(true);
    setStep(ready && !invited ? 'pick' : 'who');
  };
  const keep = () => saveProfile({ name, avatar });
  const knock = (c: string) => {
    keep();
    send({ t: 'joinGame', code: c, name: name.trim(), avatar });
  };
  /** One code box for every game: ask the server whose code it is and go there. */
  const go = async () => {
    setLooking(true);
    setNote(null);
    const game = await whereIs(code);
    setLooking(false);
    if (game === 'house') knock(code);
    else if (game) {
      keep();
      location.href = `${PAGES[game]}?code=${code}`;
    } else setNote(`No room is open with the code ${code}. Check it with whoever invited you.`);
  };

  return (
    <div className="landing" style={{ backgroundImage: `url(${art('bg_house')})` }}>
      <div className="landing-card fh-card">
        <h1 className="title">MeoW's Funhouse</h1>
        <p className="subtitle">{invited ? `You're invited to party ${invited} in Behind Closed Doors.` : 'Party games for grown-ups. Pick your look once, then play any game in the house.'}</p>
        {kicked && <p className="bad">The host removed you from that party.</p>}
        {lost && !kicked && <p className="bad">That party is gone: the game server restarted, which ends every party in progress. Nobody removed you. Start or join a new one.</p>}
        {note && <p className="bad">{note}</p>}

        {step === 'gate' && (
          <Panel title="Before you come in">
            <div className="stub">
              <b>Age check (coming later).</b> Every account will pass real age verification before it can see any room. For now the check is this box.
            </div>
            <ul className="consent-list">
              <li>These are adult games, with adult words and photos shared by the hosts.</li>
              <li>A host can see who is viewing their photos, and keeps a log of who viewed what.</li>
              <li>Photos are only ever a host's own. Screenshots can't be blocked, so every copy carries the viewer's name.</li>
            </ul>
            <label className="check">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              I'm 18 or over, fine with adult words and photos, and I accept the hosts' live view and view log.
            </label>
            <button className="btn primary big" disabled={!consent} onClick={enter}>
              Step inside
            </button>
          </Panel>
        )}

        {step === 'who' && (
          <Panel title="Who are you tonight?">
            <label className="field">
              Your name
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={18} placeholder="Eli" autoFocus />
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
                    <button key={a} className={`avatar-btn ${a === avatar ? 'on' : ''}`} onClick={() => setAvatar(a)} aria-label={a.replace(/_/g, ' ')} aria-pressed={a === avatar}>
                      <AvatarImg avatar={a} size={54} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <p className="small muted">Your name and look are used in every game, and remembered on this device.</p>
            {invited ? (
              <>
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
                <button className="btn primary big" disabled={!ready} onClick={() => knock(invited)}>
                  Knock on the door
                </button>
                <button className="btn ghost tiny" onClick={() => setInvited(null)}>
                  I want to pick a game myself instead
                </button>
              </>
            ) : (
              <button
                className="btn primary big"
                disabled={!ready}
                onClick={() => {
                  keep();
                  setStep('pick');
                }}
              >
                Choose a game
              </button>
            )}
          </Panel>
        )}

        {step === 'pick' && (
          <>
            <div className="fh-me">
              <AvatarImg avatar={avatar} size={64} />
              <span>
                Playing as <b>{name.trim()}</b>
              </span>
              <button className="btn tiny ghost" onClick={() => setStep('who')}>
                Change name or look
              </button>
            </div>
            <Panel title="Got a code?">
              <div className="row wrap">
                <input className="fh-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && code.length === 4 && void go()} maxLength={4} placeholder="ABCD" aria-label="Room or party code" />
                <button className="btn primary" disabled={code.length !== 4 || looking} onClick={() => void go()}>
                  {looking ? 'Looking…' : 'Go to the room'}
                </button>
              </div>
              <p className="small muted">A code from any game takes you straight to its room.</p>
            </Panel>
            <Online name={name.trim()} avatar={avatar} panel />
            <div className="fh-games">
              <button className="fh-game" onClick={() => setStep('house')}>
                <span className="fh-art" style={{ backgroundImage: `url(${art('bg_house')})` }} />
                <b>Behind Closed Doors</b>
                <span>A late-night house party. Locked rooms, keys to share, and not everyone can be trusted. A longer game, like Mafia.</span>
              </button>
              <button
                className="fh-game"
                onClick={() => {
                  keep();
                  location.href = '/code.html';
                }}
              >
                <span className="fh-art" style={{ backgroundImage: `url(${art('bg_gallery')})` }} />
                <b>Crack the Code</b>
                <span>One of you sets a secret code or word, the room votes on each guess together, and wins the photo behind it. A quick game.</span>
              </button>
              <button
                className="fh-game"
                onClick={() => {
                  keep();
                  location.href = '/stratehoe.html';
                }}
              >
                <span className="fh-art fh-strat" />
                <b>Stratehoe</b>
                <span>Defend your photos with hidden knights, archers, walls and traps, while the attackers take the land tile by tile to uncover them. Alone or team against team.</span>
              </button>
            </div>
          </>
        )}

        {step === 'house' && (
          <>
            <div className="fh-me">
              <AvatarImg avatar={avatar} size={64} />
              <span>
                <b>Behind Closed Doors</b>, playing as <b>{name.trim()}</b>
              </span>
              <button className="btn tiny ghost" onClick={() => setStep('pick')}>
                Back to the games
              </button>
              <button className="btn tiny ghost" onClick={() => setRules(true)}>
                How it plays
              </button>
              <Online name={name.trim()} avatar={avatar} />
            </div>
            <div className="landing-split">
              <Panel title="Play as a guest">
                <span className="muted small">Start a party with a bot homeowner. Friends join with your code, and bots fill the empty seats.</span>
                <div className="row wrap">
                  <button
                    className="btn primary"
                    onClick={() => {
                      keep();
                      send({ t: 'partyGame', name: name.trim(), avatar });
                    }}
                  >
                    Start a party with friends
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      keep();
                      send({ t: 'soloGame', name: name.trim(), avatar });
                    }}
                  >
                    Play alone with bots
                  </button>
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
                  Start with the walkthrough
                </label>
              </Panel>
              <Panel title="Host a party">
                <p className="muted">You're the Homeowner. You set up the house, ask questions and keep an eye on your photos. You don't win or lose.</p>
                <div className="stub">
                  <b>Host checks (coming later).</b> Selfie match for explicit rooms, upload screening and the photo vault plug in here.
                </div>
                <button
                  className="btn"
                  onClick={() => {
                    keep();
                    send({ t: 'createGame', name: name.trim() });
                  }}
                >
                  Open the house
                </button>
              </Panel>
            </div>
          </>
        )}

        {rules && (
          <Modal onClose={() => setRules(false)} className="welcome-modal">
            <h2 className="center">Behind Closed Doors</h2>
            <p>
              It's a party game for friends, a bit like Mafia. The house is full of locked rooms with the host's photos behind them. Everyone gets a secret role and a few keys. Each night you peek
              through keyholes, each day you talk it over, vote for a door and turn your keys together to win its photo for everyone. But a few guests are secretly Greedy and steal photos for
              themselves, so work out who to trust.
            </p>
            <p>The host can see, live, which screen and photo you have open. The host can't see your whispers, the Greedy Chat or your night choices.</p>
            <div className="center">
              <button className="btn primary big" onClick={() => setRules(false)}>
                Got it
              </button>
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}
