import { useEffect, useMemo, useRef, useState } from 'react';
import { slotsOf, stillPossible, type Clues, type CodePrize, type CodeView, type Mark } from '../../../shared/code.ts';
import { Modal, Panel } from '../ui.tsx';
import { Face } from './Face.tsx';
import { HowTo, useHowTo } from './HowTo.tsx';
import { leave, send, useSecondsLeft } from './net.ts';
import { CodeRow, Picker, pick, type Draft } from './Picker.tsx';
import { Setup } from './Setup.tsx';
import { play, setMusic, setSound, useGameSounds, useMusicOn, useSoundOn, useThinkingMusic } from './sound.ts';

export function Room({ view }: { view: CodeView }) {
  useGameSounds(view);
  useThinkingMusic(view.phase === 'play');
  const soundOn = useSoundOn();
  const musicOn = useMusicOn();
  const howTo = useHowTo(view);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const prize = view.prizes.find((p) => p.id === open);
  // the photo's owner sees who has it open right now; a hidden tab doesn't count
  const looking = prize?.full && !prize.mine ? prize.id : null;
  useEffect(() => {
    const tell = () => send({ t: 'viewing', id: document.hidden ? null : looking });
    tell();
    document.addEventListener('visibilitychange', tell);
    return () => document.removeEventListener('visibilitychange', tell);
  }, [looking]);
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
        <button className="btn tiny" onClick={howTo.show}>
          How to play
        </button>
        <button className="btn tiny ghost" aria-pressed={soundOn} onClick={() => setSound(!soundOn)}>
          {soundOn ? 'Sound on' : 'Sound off'}
        </button>
        <button className="btn tiny ghost" aria-pressed={musicOn} onClick={() => setMusic(!musicOn)}>
          {musicOn ? 'Music on' : 'Music off'}
        </button>
        <button className="btn tiny ghost" onClick={leave}>
          Leave
        </button>
      </header>
      <main className="cc-main">
        <div className="cc-stage">
          {view.phase === 'lobby' ? view.isKeeper ? <Setup view={view} /> : <Waiting view={view} /> : <Play view={view} onOpen={setOpen} />}
        </div>
        <aside className="cc-side">
          <Clue view={view} />
          <Prizes view={view} onOpen={setOpen} />
          {!view.solo && <People view={view} />}
          {!view.solo && <Talk view={view} />}
        </aside>
      </main>
      {howTo.open && <HowTo key={howTo.role} view={view} role={howTo.role} onClose={howTo.close} />}
      {prize?.full && (
        <Modal onClose={() => setOpen(null)} className="cc-photo">
          <img className="cc-full" src={prize.full} alt={`Photo from ${prize.from}`} draggable={false} onContextMenu={(e) => e.preventDefault()} />
          <p className="small muted">
            {prize.mine ? 'Your photo, as the winners see it, without their name across it.' : `From ${prize.from}. Your name is on this copy, and ${prize.from} can see while you have it open.`}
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
      {keeper?.connected && <Face avatar={keeper.avatar} size={72} />}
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

function Play({ view, onOpen }: { view: CodeView; onOpen: (id: string) => void }) {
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
        <Ending view={view} onOpen={onOpen} />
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
          <Legend clues={view.settings.clues} />
          {[...view.guesses].reverse().map((g) => (
            <div key={g.round} className="cc-guess">
              <span className="cc-by">
                Round {g.round}: {score(g.marks)}
              </span>
              <CodeRow slots={slots} letters={g.letters} marks={g.marks} steps={g.steps} votes={view.solo ? undefined : g.votes} />
            </div>
          ))}
        </Panel>
      )}
    </>
  );
}

/** "2 right, 1 close, 1 wrong" */
function score(marks: Mark[]) {
  const words = { hit: 'right', near: 'close', miss: 'wrong' };
  return (['hit', 'near', 'miss'] as const)
    .map((m) => [marks.filter((x) => x === m).length, words[m]] as const)
    .filter(([n]) => n)
    .map(([n, word]) => `${n} ${word}`)
    .join(', ');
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

function Legend({ clues }: { clues: Clues }) {
  const warm = clues === 'warm';
  if (clues === 'steps')
    return (
      <p className="cc-legend small">
        <span className="cc-key hit">✓</span> right letter
        <span className="cc-key near">2</span>
        <span className="cc-key miss">5</span> squares away from the right one, counting across plus down
      </p>
    );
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

/** The photo this game was played for, once it has been given out. The ending shows it large. */
const justWon = (view: CodeView) => (view.phase === 'over' && view.photoShown ? view.prizes[view.prizes.length - 1] : undefined);

function Ending({ view, onOpen }: { view: CodeView; onOpen: (id: string) => void }) {
  const slots = slotsOf(view.settings);
  const keeper = view.members.find((m) => m.keeper);
  const next = view.members.filter((m) => !m.keeper && m.connected);
  const holder = view.solo ? 'The computer' : (keeper?.name ?? 'The code holder');
  const prize = justWon(view);
  // on a phone the voting buttons sit far below, so bring the result and the prize into view
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  return (
    <Panel className={`cc-ending ${view.won ? 'won' : ''}`}>
      <h2>{view.won ? view.solo ? 'You cracked it!' : 'The room cracked it!' : view.isKeeper ? 'Your code held!' : 'The code held'}</h2>
      {view.secret && (
        <div className="cc-answer">
          <CodeRow slots={slots} letters={view.secret} marks={view.won ? slots.map(() => 'hit' as const) : null} />
        </div>
      )}
      {prize && (
        <div className="cc-claim">
          <PrizeCard prize={prize} onOpen={onOpen} />
        </div>
      )}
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
        <figcaption>{view.drawnClue ? 'Drawn from the prize photo.' : 'Made from the Body letters of the code. A taller code makes a taller figure.'}</figcaption>
      </figure>
    </Panel>
  );
}

const WINNER_STATE = { viewing: 'viewing it now', claimed: 'has seen it', waiting: "hasn't claimed it yet" };

/** One photo prize. Winners claim it to see it clearly; its owner sees who is looking. */
function PrizeCard({ prize: p, onOpen }: { prize: CodePrize; onOpen: (id: string) => void }) {
  const open = () => {
    if (!p.full) {
      send({ t: 'claimPrize', id: p.id });
      play('hit');
    }
    onOpen(p.id);
  };
  return (
    <div>
      <button className="cc-thumb" onClick={open}>
        <img src={p.thumb} alt={p.mine ? 'Open your photo' : `The photo from ${p.from}, blurred`} draggable={false} onContextMenu={(e) => e.preventDefault()} />
        {!p.mine && <span className="cc-claim-label">{p.full ? 'Look again' : 'Click to claim your prize'}</span>}
      </button>
      {p.mine ? (
        <div className="small cc-seen">
          <ul aria-label="Who is viewing your photo">
            {p.winners?.map((w, i) => (
              <li key={i} className={w.state}>
                <Face avatar={w.avatar} size={28} />
                <b>{w.name}</b> {WINNER_STATE[w.state]}
              </li>
            ))}
          </ul>
          <button className="btn tiny" onClick={() => send({ t: 'pull', id: p.id })}>
            Take it back
          </button>
        </div>
      ) : (
        <div className="small">From {p.from}</div>
      )}
    </div>
  );
}

function Prizes({ view, onOpen }: { view: CodeView; onOpen: (id: string) => void }) {
  // while setting up, the code holder's preview sits next to the photo instead
  const teaser = view.phase === 'lobby' ? null : view.teaser;
  const big = justWon(view);
  const prizes = view.prizes.filter((p) => p !== big).reverse();
  if (!teaser && !prizes.length) return null;
  return (
    <Panel title={teaser ? 'The prize' : 'Photos'} className="cc-prizes">
      {teaser && (
        <figure className="cc-teaser">
          <img src={teaser} alt="The prize photo, hidden" draggable={false} onContextMenu={(e) => e.preventDefault()} />
          <figcaption>{view.settings.tease && view.settings.cover === 'blur' ? 'Crack the code to win it. It shows a little more as you find letters.' : 'Crack the code to win it.'}</figcaption>
        </figure>
      )}
      {teaser && prizes.length > 0 && <b>Photos</b>}
      <div className="cc-won">
        {prizes.map((p) => (
          <PrizeCard key={p.id} prize={p} onOpen={onOpen} />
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
            <Face avatar={m.avatar} size={40} />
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
            {c.avatar && <Face avatar={c.avatar} size={28} />}
            <span>
              {c.by && <b>{c.name}: </b>}
              {c.text}
            </span>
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
