import { useEffect, useMemo, useRef, useState } from 'react';
import { slotsOf, stillPossible, type CodeView } from '../../../shared/code.ts';
import { AvatarImg, Modal, Panel } from '../ui.tsx';
import { leave, send, useSecondsLeft } from './net.ts';
import { CodeRow, Picker, pick, type Draft } from './Picker.tsx';
import { Setup } from './Setup.tsx';
import { play, setSound, useGameSounds, useSoundOn } from './sound.ts';

export function Room({ view }: { view: CodeView }) {
  useGameSounds(view);
  const soundOn = useSoundOn();
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const prize = view.prizes.find((p) => p.id === open);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/code.html?code=${view.code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the code itself is on screen to read out */
    }
  };
  return (
    <div className="cc-room">
      <header className="cc-bar">
        <span className="brand">Crack the Code</span>
        {!view.solo && (
          <>
            <span className="pill amber">Room {view.code}</span>
            <button className="btn tiny" onClick={copy}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </>
        )}
        <span className="grow" />
        <button className="btn tiny ghost" aria-pressed={soundOn} onClick={() => setSound(!soundOn)}>
          {soundOn ? 'Sound on' : 'Sound off'}
        </button>
        <button className="btn tiny ghost" onClick={leave}>
          Leave
        </button>
      </header>
      <main className="cc-main">
        <div className="cc-stage">
          {view.phase === 'lobby' ? view.isKeeper ? <Setup view={view} /> : <Waiting view={view} /> : <Play view={view} />}
        </div>
        <aside className="cc-side">
          <Clue view={view} />
          <Prizes view={view} onOpen={setOpen} />
          {!view.solo && <People view={view} />}
          {!view.solo && <Talk view={view} />}
        </aside>
      </main>
      {prize && (
        <Modal onClose={() => setOpen(null)} className="cc-photo">
          <img className="cc-full" src={prize.full} alt={`Photo from ${prize.from}`} draggable={false} onContextMenu={(e) => e.preventDefault()} />
          <p className="small muted">
            {prize.mine ? 'Your photo, as the winners see it, without their name across it.' : `From ${prize.from}. Your name is on this copy, and ${prize.from} can see that you opened it.`}
          </p>
        </Modal>
      )}
    </div>
  );
}

function Waiting({ view }: { view: CodeView }) {
  const keeper = view.members.find((m) => m.keeper);
  return (
    <Panel className="cc-wait">
      <h2>{keeper?.connected ? `${keeper.name} is choosing a code` : 'Nobody is holding the code'}</h2>
      <p>When the game starts, you all make one guess together each round. Everyone votes on each letter, and the letter with the most votes goes in. Talk it over before the timer runs out.</p>
      {!keeper?.connected && (
        <button className="btn primary" onClick={() => send({ t: 'claim' })}>
          I'll set the next code
        </button>
      )}
    </Panel>
  );
}

function Play({ view }: { view: CodeView }) {
  const slots = useMemo(() => slotsOf(view.settings), [view.settings]);
  const keeper = view.members.find((m) => m.keeper);
  const guessers = view.members.filter((m) => !m.keeper && m.connected);
  const done = guessers.filter((m) => m.voted).length;
  const voted = view.tally.some((t) => Object.keys(t).length > 0);
  const over = view.phase === 'over';
  const [ending, setEnding] = useState(false);
  return (
    <>
      {over ? (
        <Ending view={view} />
      ) : (
        <div className="cc-status">
          <b>
            Round {view.round} of {view.rounds}
          </b>
          <Clock />
          <span>
            {view.solo
              ? 'Guess the code.'
              : view.endsIn === null && view.settings.timer > 0
                ? 'The timer starts with the first vote.'
                : view.closing
                  ? 'Everyone has voted. Last chance to change yours.'
                  : done
                  ? `${done} of ${guessers.length} have voted.`
                  : view.isKeeper
                    ? 'The room is voting.'
                    : 'Vote for each letter. Most votes goes in.'}
          </span>
        </div>
      )}
      {!over && view.isKeeper && (
        <Panel className="cc-keeper">
          <div className="cc-mycode">
            <span>Your code</span>
            <CodeRow slots={slots} letters={view.secret ?? ''} />
          </div>
          <div className="row wrap">
            <button className="btn primary" disabled={!voted} onClick={() => send({ t: 'reveal' })}>
              End the round now
            </button>
            {view.endsIn !== null && (
              <button className="btn" onClick={() => send({ t: 'moreTime' })}>
                +30 seconds
              </button>
            )}
            <button className="btn" onClick={() => send({ t: 'extra' })}>
              Add a round
            </button>
            <button className={`btn ${ending ? 'danger' : 'ghost'}`} onBlur={() => setEnding(false)} onClick={() => (ending ? send({ t: 'stop' }) : setEnding(true))}>
              {ending ? 'Tap again to end it' : 'End game'}
            </button>
          </div>
          <p className="small muted">The round ends when the timer runs out, or a few seconds after everyone has voted.</p>
        </Panel>
      )}
      {/* each round starts a fresh guess */}
      {!over && !view.isKeeper && <Guess key={view.round} view={view} />}
      {view.guesses.length > 0 && (
        <Panel className="cc-board" title={view.solo ? 'Your guesses' : "The room's guesses"}>
          <Legend warm={view.settings.clues === 'warm'} />
          {[...view.guesses].reverse().map((g) => (
            <div key={g.round} className="cc-guess">
              <span className="cc-by">Round {g.round}</span>
              <CodeRow slots={slots} letters={g.letters} marks={g.marks} votes={view.solo ? undefined : g.votes} />
            </div>
          ))}
        </Panel>
      )}
    </>
  );
}

function Clock() {
  const s = useSecondsLeft();
  // the last ten seconds tick, the last three louder
  useEffect(() => {
    if (s !== null && s > 0 && s <= 10) play(s <= 3 ? 'hurry' : 'tick');
  }, [s]);
  if (s === null) return null;
  return (
    <span className={`cc-clock ${s <= 10 ? 'low' : ''}`} role="timer">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
    </span>
  );
}

function Legend({ warm }: { warm: boolean }) {
  return (
    <p className="cc-legend small">
      <span className="cc-key hit">✓</span> right letter
      {warm && (
        <>
          <span className="cc-key near">~</span> right row or column of that chart
        </>
      )}
      <span className="cc-key miss" /> {warm ? 'neither' : 'wrong letter'}
    </p>
  );
}

function Guess({ view }: { view: CodeView }) {
  const slots = useMemo(() => slotsOf(view.settings), [view.settings]);
  const { guesses, settings } = view;
  const possible = useMemo(() => slots.map((_, i) => stillPossible(i, guesses, settings.clues)), [slots, guesses, settings.clues]);
  // letters the clues have already settled are filled in
  const [draft, setDraft] = useState<Draft>(() => view.myVote ?? possible.map((p) => (p.length === 1 ? p[0] : null)));
  const done = !!view.members.find((m) => m.id === view.you)?.done;
  const votes = (i: number, l: string) => view.tally[i]?.[l] ?? [];
  const any = draft.some(Boolean);
  const full = draft.every(Boolean);
  // every pick counts as a vote straight away, so an unfinished vote still counts when the timer runs out
  const change = (d: Draft) => {
    setDraft(d);
    if (!view.solo) send({ t: 'vote', letters: d, done: false });
  };
  const finish = () => {
    if (view.solo ? full : any) send({ t: 'vote', letters: draft, done: true });
  };
  const fill = () => change(draft.map((l, i) => l ?? pick(possible[i])));
  return (
    <Panel>
      {!view.solo && (
        <div className="cc-leading">
          <span>
            <b>Winning right now</b>
            <small>A tie goes to the letter voted for first.</small>
          </span>
          <CodeRow slots={slots} letters={view.leading} />
        </div>
      )}
      {!view.solo && <b>Your vote</b>}
      <Picker slots={slots} draft={draft} onChange={change} onEnter={finish} possible={possible} votes={view.solo ? undefined : votes} />
      <div className="row wrap">
        <button className="btn primary" disabled={done || (view.solo ? !full : !any)} onClick={finish}>
          {view.solo ? 'Guess' : done ? 'Done. Waiting for the others' : "I'm done voting"}
        </button>
        <button className="btn" disabled={full} onClick={fill}>
          Fill the rest for me
        </button>
        <button className="btn ghost" disabled={!any} onClick={() => change(draft.map(() => null))}>
          Clear
        </button>
      </div>
      {!view.solo && <p className="small muted">Your picks count as you tap them. You can change them until the round ends.</p>}
    </Panel>
  );
}

function Ending({ view }: { view: CodeView }) {
  const slots = slotsOf(view.settings);
  const keeper = view.members.find((m) => m.keeper);
  const next = view.members.filter((m) => !m.keeper && m.connected);
  const holder = view.solo ? 'The computer' : (keeper?.name ?? 'The code holder');
  const prize = view.photoShown ? view.prizes[view.prizes.length - 1] : undefined;
  return (
    <Panel className={`cc-ending ${view.won ? 'won' : ''}`}>
      <h2>{view.won ? view.solo ? 'You cracked it!' : 'The room cracked it!' : view.isKeeper ? 'Your code held!' : 'The code held'}</h2>
      {view.secret && (
        <div className="cc-answer">
          <CodeRow slots={slots} letters={view.secret} marks={view.won ? slots.map(() => 'hit' as const) : null} />
        </div>
      )}
      {view.won && prize && <p>{view.isKeeper ? 'Everyone who was guessing now has your photo.' : 'The photo is yours. Open it under Photos.'}</p>}
      {!view.won && !view.isKeeper && <p>{view.solo ? 'Try another one.' : `${holder} can give you one more round, or keep the secret.`}</p>}
      {view.isKeeper && (
        <>
          {!view.won && (
            <div className="row wrap">
              {!view.codeShown && !view.photoShown && (
                <button className="btn primary" onClick={() => send({ t: 'extra' })}>
                  Give them one more round
                </button>
              )}
              {!view.codeShown && (
                <button className="btn" onClick={() => send({ t: 'showCode' })}>
                  Show them the code
                </button>
              )}
              {view.hasPhoto && (
                <button className="btn" onClick={() => send({ t: 'showPhoto' })}>
                  Show the photo anyway
                </button>
              )}
            </div>
          )}
          <div className="row wrap">
            <button className="btn primary" onClick={() => send({ t: 'again' })}>
              Set another code
            </button>
            {next.length > 0 && (
              <select
                value=""
                aria-label="Let someone else set the next code"
                onChange={(e) => {
                  if (e.target.value) send({ t: 'handover', id: e.target.value });
                }}
              >
                <option value="">Let someone else go…</option>
                {next.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </>
      )}
      {view.solo && (
        <button className="btn primary" onClick={() => send({ t: 'again' })}>
          New code
        </button>
      )}
      {!view.solo && !view.isKeeper && !keeper?.connected && (
        <button className="btn primary" onClick={() => send({ t: 'claim' })}>
          I'll set the next code
        </button>
      )}
    </Panel>
  );
}

/** The silhouette the code holder chose to give away. */
function Clue({ view }: { view: CodeView }) {
  const src = view.phase === 'lobby' ? null : (view.drawnClue ?? view.figure);
  if (!src) return null;
  return (
    <Panel title="Clue">
      <figure className="cc-teaser cc-clue">
        <img src={src} alt={view.drawnClue ? 'A black silhouette drawn by the code holder' : 'A black silhouette of a standing figure'} draggable={false} />
        <figcaption>{view.drawnClue ? 'Drawn by hand from the prize photo.' : 'Made from the Body letters of the code. A taller code makes a taller figure.'}</figcaption>
      </figure>
    </Panel>
  );
}

function Prizes({ view, onOpen }: { view: CodeView; onOpen: (id: string) => void }) {
  // while setting up, the code holder's preview sits next to the photo instead
  const teaser = view.phase === 'lobby' ? null : view.teaser;
  if (!teaser && !view.prizes.length) return null;
  return (
    <Panel title={teaser ? 'The prize' : 'Photos'} className="cc-prizes">
      {teaser && (
        <figure className="cc-teaser">
          <img src={teaser} alt="The prize photo, hidden" draggable={false} onContextMenu={(e) => e.preventDefault()} />
          <figcaption>{view.settings.tease ? 'Crack the code to win it. It shows a little more as you find letters.' : 'Crack the code to win it.'}</figcaption>
        </figure>
      )}
      {teaser && view.prizes.length > 0 && <b>Photos</b>}
      <div className="cc-won">
        {[...view.prizes].reverse().map((p) => (
          <div key={p.id}>
            <button className="cc-thumb" onClick={() => onOpen(p.id)}>
              <img src={p.thumb} alt={`Open the photo from ${p.from}`} draggable={false} onContextMenu={(e) => e.preventDefault()} />
            </button>
            {p.mine ? (
              <div className="small cc-seen">
                {p.seenBy?.length ? `Opened by ${p.seenBy.join(', ')}` : 'Not opened yet'}
                <button className="btn tiny" onClick={() => send({ t: 'pull', id: p.id })}>
                  Take it back
                </button>
              </div>
            ) : (
              <div className="small">From {p.from}</div>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}

function People({ view }: { view: CodeView }) {
  const me = view.members.find((m) => m.id === view.you);
  const canRemove = view.isKeeper || me?.owner;
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <Panel title={`Here (${view.members.filter((m) => m.connected).length})`}>
      <ul className="cc-people">
        {view.members.map((m) => (
          <li key={m.id} className={m.connected ? '' : 'away'}>
            <AvatarImg avatar={m.avatar} size={34} />
            <span className="grow">
              {m.name}
              {m.id === view.you ? ' (you)' : ''}
              <small>{!m.connected ? 'away' : m.keeper ? 'holds the code' : view.phase === 'play' ? (m.voted ? 'has voted' : 'choosing') : ''}</small>
            </span>
            {canRemove && m.id !== view.you && !m.owner && (
              <button
                className={`btn tiny ${asking === m.id ? 'danger' : 'ghost'}`}
                onClick={() => {
                  if (asking === m.id) send({ t: 'kick', id: m.id });
                  setAsking(asking === m.id ? null : m.id);
                }}
                onBlur={() => setAsking(null)}
              >
                {asking === m.id ? 'Tap again to remove' : 'Remove'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Talk({ view }: { view: CodeView }) {
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const last = view.chat[view.chat.length - 1]?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last]);
  return (
    <Panel title="Chat" className="cc-talk">
      <div className="cc-lines" ref={list} role="log">
        {view.chat.map((c) => (
          <p key={c.id} className={c.by ? '' : 'sys'}>
            {c.by && <b>{c.name}: </b>}
            {c.text}
          </p>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send({ t: 'chat', text });
          setText('');
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Say something" aria-label="Chat message" />
        <button className="btn small">Send</button>
      </form>
    </Panel>
  );
}
