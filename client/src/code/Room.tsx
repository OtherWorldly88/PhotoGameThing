import { useEffect, useMemo, useRef, useState } from 'react';
import { EMOJIS, hostPlays, lettersOf, slotsOf, stillPossible, type Clues, type CodeChat, type CodePrize, type CodeView, type Mark } from '../../../shared/code.ts';
import { Modal, Panel } from '../ui.tsx';
import { Face } from './Face.tsx';
import { HowTo, useHowTo } from './HowTo.tsx';
import { leave, send, useSecondsLeft } from './net.ts';
import { CodeRow, Picker, pick, type Draft } from './Picker.tsx';
import { Setup } from './Setup.tsx';
import { play, setMusic, setSound, useGameSounds, useMusicOn, useSoundOn, useThinkingMusic } from './sound.ts';

type Tab = 'game' | 'chat' | 'people' | 'prize';
const TABS: { id: Tab; name: string; icon: string }[] = [
  { id: 'game', name: 'Game', icon: '🎯' },
  { id: 'chat', name: 'Chat', icon: '💬' },
  { id: 'people', name: 'Here', icon: '👥' },
  { id: 'prize', name: 'Prize', icon: '🎁' },
];

export function Room({ view }: { view: CodeView }) {
  useGameSounds(view);
  useThinkingMusic(view.phase === 'play', view.settings.music);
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
  // who is here, with their votes, sits on the left so the chat has the right side
  const showLeft = !view.solo;
  const [tab, setTab] = useState<Tab>('game');
  const hasPrize = !!view.teaser || view.prizes.length > 0 || !!view.figure || !!view.drawnClue;
  // lines said since the phone's chat tab was last open
  const said = view.chat.filter((c) => c.name).length;
  const [seen, setSeen] = useState(said);
  useEffect(() => {
    if (tab === 'chat') setSeen(said);
  }, [tab, said]);
  const unread = Math.max(0, said - seen);
  useEffect(() => {
    if ((tab === 'prize' && !hasPrize) || (view.solo && tab !== 'game' && tab !== 'prize')) setTab('game');
  }, [tab, hasPrize, view.solo]);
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
          <span className="cc-long">How to play</span>
          <span className="cc-short">Help</span>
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
      <main className={`cc-main tab-${tab} ${showLeft ? 'has-left' : ''}`}>
        {showLeft && (
          <aside className="cc-left">
            <People view={view} />
          </aside>
        )}
        <div className="cc-stage">
          {view.phase === 'lobby' ? view.isKeeper ? <Setup view={view} /> : <Waiting view={view} /> : <Play view={view} onOpen={setOpen} />}
        </div>
        <aside className="cc-side">
          <Clue view={view} />
          <Prizes view={view} onOpen={setOpen} />
          {!view.solo && <Talk view={view} />}
        </aside>
      </main>
      {/* on a phone one part shows at a time, so the game fits without a long scroll */}
      <nav className="cc-tabs" aria-label="Parts of the room">
        {TABS.filter((t) => (t.id === 'game' ? true : t.id === 'prize' ? hasPrize : !view.solo)).map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <span aria-hidden="true">{t.icon}</span>
            {t.id === 'people' ? `${t.name} (${view.members.filter((m) => m.connected).length})` : t.id === 'prize' && !view.teaser ? 'Clue' : t.name}
            {t.id === 'chat' && unread > 0 && <i className="cc-unread">{unread > 9 ? '9+' : unread}</i>}
          </button>
        ))}
      </nav>
      {howTo.open && <HowTo key={howTo.role} view={view} role={howTo.role} onClose={howTo.close} />}
      {prize?.full && (
        <Modal onClose={() => setOpen(null)} className="cc-photo">
          <div className="cc-photo-cols">
            <div>
              <div className="cc-full-wrap">
                <img className="cc-full" src={prize.full} alt={`Photo from ${prize.from}`} draggable={false} onContextMenu={(e) => e.preventDefault()} />
                {/* an animation keeps its frames clean, so the viewer's name is one layer over the top */}
                {prize.animated && !prize.mine && <span className="cc-mark" aria-hidden="true" style={{ backgroundImage: nameLayer(`${view.members.find((m) => m.id === view.you)?.name ?? ''} · ${view.code}`) }} />}
              </div>
              <p className="small muted">
                {prize.mine
                  ? prize.blurred
                    ? 'Your photo. You see it clearly, and the winners only get a blurred version.'
                    : 'Your photo, as the winners see it, without their name across it.'
                  : `From ${prize.from}${prize.blurred ? ', who chose to give a blurred version' : ''}. Your name is on this copy, and ${prize.from} can see while you have it open.`}
              </p>
            </div>
            <PhotoChat view={view} prize={prize} />
          </div>
        </Modal>
      )}
    </div>
  );
}

/** The viewer's name, tiled at a slant, as a CSS background. */
function nameLayer(text: string) {
  const safe = text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="110"><text x="110" y="62" text-anchor="middle" transform="rotate(-24 110 55)" font-family="sans-serif" font-size="17" font-weight="bold" fill="#fff" stroke="#000" stroke-width="0.6" opacity="0.3">${safe}</text></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Only this player sees it: last round they had a letter right, and the room's guess went another way. */
function Outvoted({ view }: { view: CodeView }) {
  const slots = slotsOf(view.settings);
  const round = view.guesses.length;
  useEffect(() => {
    play('hit');
  }, [round]);
  const where = (slot: number) => (view.settings.mystery ? `letter ${slot + 1}` : `${slots[slot].chart[0].toUpperCase()}${slots[slot].chart.slice(1)} letter ${slots[slot].n + 1}`);
  return (
    <div className="cc-outvoted" role="status">
      <b>You had it right last round!</b>{' '}
      {view.outvoted.map((o, i) => (
        <span key={o.slot}>
          {i > 0 && ', '}
          <b>{o.letter}</b> for {where(o.slot)}
        </span>
      ))}
      . The room went with something else. Only you can see this, so tell them.
    </div>
  );
}

/** Word game: the host lets a word through that the dictionary doesn't have. */
export function AllowWord({ view }: { view: CodeView }) {
  const [word, setWord] = useState('');
  return (
    <form
      className="cc-allow"
      onSubmit={(e) => {
        e.preventDefault();
        if (word.length === 5) send({ t: 'allowWord', word });
        setWord('');
      }}
    >
      <label>
        Allow a word the dictionary doesn't have
        <input value={word} onChange={(e) => setWord(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5))} placeholder="5 letters" autoComplete="off" spellCheck={false} />
      </label>
      <button className="btn small" disabled={word.length !== 5}>
        Allow
      </button>
      {view.allowed.length > 0 && <span className="small muted">Added: {view.allowed.join(', ')}</span>}
    </form>
  );
}

function Waiting({ view }: { view: CodeView }) {
  const keeper = view.members.find((m) => m.keeper);
  return (
    <Panel className="cc-wait">
      {keeper?.connected && <Face avatar={keeper.avatar} size={72} />}
      <h2>{keeper?.connected ? `${keeper.name} is ${view.settings.mystery ? 'setting up a word game' : 'choosing a code'}` : 'Nobody is hosting'}</h2>
      <p>When the game starts, you all make one guess together each round. {view.settings.mystery ? 'Everyone votes for a word, and the word with the most votes goes in.' : 'Everyone votes on each letter, and the letter with the most votes goes in.'} Talk it over before the timer runs out.</p>
      {!keeper?.connected && (
        <button className="btn primary" onClick={() => send({ t: 'claim' })}>
          I'll host the next game
        </button>
      )}
    </Panel>
  );
}

function Play({ view, onOpen }: { view: CodeView; onOpen: (id: string) => void }) {
  const slots = useMemo(() => slotsOf(view.settings), [view.settings]);
  const keeper = view.members.find((m) => m.keeper);
  const mystery = view.settings.mystery;
  const plays = hostPlays(view.settings);
  const guessers = view.members.filter((m) => (plays || !m.keeper) && m.connected);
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
              ? view.settings.mystery ? 'Guess the word.' : 'Guess the code.'
              : view.endsIn === null && view.settings.timer > 0
                ? 'The timer starts with the first vote.'
                : view.closing
                  ? 'Everyone has voted. Last chance to change yours.'
                  : done
                  ? `${done} of ${guessers.length} have voted.`
                  : view.isKeeper && !plays
                    ? 'The room is voting.'
                    : mystery
                      ? 'Vote for a word. Most votes goes in.'
                      : 'Vote for each letter. Most votes goes in.'}
          </span>
        </div>
      )}
      {!over && view.isKeeper && (
        <Panel className="cc-keeper">
          {plays ? (
            <b>You're the host. The computer picked the word, so you guess too.</b>
          ) : (
            <div className="cc-mycode">
              <span>{mystery ? 'Your word' : 'Your code'}</span>
              <CodeRow slots={slots} letters={view.secret ?? ''} />
            </div>
          )}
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
          {mystery && <AllowWord view={view} />}
          <p className="small muted">The round ends when the timer runs out, or a few seconds after everyone has voted.</p>
        </Panel>
      )}
      {/* each round starts a fresh guess */}
      {!over && view.outvoted.length > 0 && <Outvoted view={view} />}
      {!over && (plays || !view.isKeeper) && <Guess key={view.round} view={view} />}
      {view.guesses.length > 0 && (
        <Panel className="cc-board" title={view.solo ? 'Your guesses' : "The room's guesses"}>
          <Legend clues={view.settings.mystery ? 'exact' : view.settings.clues} word={view.settings.mystery} />
          {[...view.guesses].reverse().map((g) => (
            <div key={g.round} className="cc-guess">
              <span className="cc-by">
                Round {g.round}: {score(g.marks)}
              </span>
              <CodeRow slots={slots} letters={g.letters} marks={g.marks} steps={g.steps} lines={g.lines} votes={view.solo ? undefined : g.votes} />
            </div>
          ))}
        </Panel>
      )}
    </>
  );
}

/** "2 right, 1 close, 1 wrong" */
function score(marks: Mark[]) {
  const words = { hit: 'right', near: 'in the wrong place', miss: 'wrong' };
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

function Legend({ clues, word }: { clues: Clues; word: boolean }) {
  return (
    <p className="cc-legend small">
      <span className="cc-key hit">✓</span> right letter
      <span className="cc-key near">⇄</span> in the {word ? 'word' : 'code'}, but in another place
      <span className="cc-key miss" /> not in the {word ? 'word' : 'code'}
      {clues === 'steps' && (
        <>
          <span className="cc-key miss">3</span> the number is how many squares away the right one is, across plus down
        </>
      )}
      {clues === 'warm' && (
        <>
          <span className="cc-key miss">┼</span> the right square is in the same row or column
        </>
      )}
    </p>
  );
}

function Guess({ view }: { view: CodeView }) {
  const slots = useMemo(() => slotsOf(view.settings), [view.settings]);
  const { guesses, settings } = view;
  const possible = useMemo(() => slots.map((_, i) => stillPossible(i, guesses, lettersOf(settings))), [slots, guesses, settings]);
  // word game: what each letter has turned out to be, for the keyboard
  const known = useMemo(() => {
    const best: Record<string, Mark> = {};
    const rank = { miss: 0, near: 1, hit: 2 };
    for (const g of guesses) [...g.letters].forEach((l, i) => (best[l] = rank[g.marks[i]] > rank[best[l] ?? 'miss'] ? g.marks[i] : (best[l] ?? 'miss')));
    return best;
  }, [guesses]);
  // letters the clues have already settled are filled in
  const [draft, setDraft] = useState<Draft>(() => view.myVote ?? possible.map((p) => (p.length === 1 ? p[0] : null)));
  const done = !!view.members.find((m) => m.id === view.you)?.done;
  const votes = (i: number, l: string) => view.tally[i]?.[l] ?? [];
  const any = draft.some(Boolean);
  const full = draft.every(Boolean);
  // every pick counts as a vote straight away, so an unfinished vote still counts when the timer runs out
  const change = (d: Draft) => {
    setDraft(d);
    // in the word game a vote is a whole word, so half a word isn't sent
    if (!view.solo && (!settings.mystery || d.every(Boolean) || !d.some(Boolean))) send({ t: 'vote', letters: d, done: false });
  };
  const finish = () => {
    if (view.solo || settings.mystery ? full : any) send({ t: 'vote', letters: draft, done: true });
  };
  const fill = () => change(draft.map((l, i) => l ?? pick(possible[i])));
  return (
    <Panel>
      {!view.solo && (
        <div className="cc-leading">
          <span>
            <b>Winning right now</b>
            <small>{settings.mystery ? 'A tie goes to the word voted for first.' : 'A tie goes to the letter voted for first.'}</small>
          </span>
          <CodeRow slots={slots} letters={view.leading} />
        </div>
      )}
      {!view.solo && <b>Your vote</b>}
      <Picker slots={slots} draft={draft} onChange={change} onEnter={finish} possible={possible} votes={view.solo ? undefined : votes} known={settings.mystery ? known : undefined} />
      <div className="row wrap">
        <button className="btn primary" disabled={done || (view.solo || settings.mystery ? !full : !any)} onClick={finish}>
          {view.solo ? 'Guess' : done ? 'Done. Waiting for the others' : "I'm done voting"}
        </button>
        {!settings.mystery && (
          <button className="btn" disabled={full} onClick={fill}>
            Fill the rest for me
          </button>
        )}
        <button className="btn ghost" disabled={!any} onClick={() => change(draft.map(() => null))}>
          Clear
        </button>
      </div>
      {!view.solo && <p className="small muted">{settings.mystery ? 'Your vote counts once it is a whole real word. The word with the most votes is the room’s guess. You can change it until the round ends.' : 'Your picks count as you tap them. You can change them until the round ends.'}</p>}
    </Panel>
  );
}

/** The photo this game was played for, once it has been given out. The ending shows it large. */
const justWon = (view: CodeView) => (view.phase === 'over' && view.photoShown ? view.prizes[view.prizes.length - 1] : undefined);

function Ending({ view, onOpen }: { view: CodeView; onOpen: (id: string) => void }) {
  const slots = slotsOf(view.settings);
  const keeper = view.members.find((m) => m.keeper);
  const next = view.members.filter((m) => !m.keeper && m.connected);
  const keen = next.filter((m) => m.wantsHost);
  const me = view.members.find((m) => m.id === view.you);
  const mystery = view.settings.mystery;
  const holder = view.solo ? 'The computer' : (keeper?.name ?? (mystery ? 'The host' : 'The code holder'));
  const prize = justWon(view);
  // on a phone the voting buttons sit far below, so bring the result and the prize into view
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  return (
    <Panel className={`cc-ending ${view.won ? 'won' : ''}`}>
      <h2>{view.won ? view.solo ? 'You cracked it!' : mystery ? 'The room got the word!' : 'The room cracked it!' : mystery ? (view.isKeeper && view.settings.ownWord ? 'Your word stayed secret!' : 'The word stayed secret') : view.isKeeper ? 'Your code held!' : 'The code held'}</h2>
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
                  {mystery ? 'Show the word' : 'Show them the code'}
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
              {mystery ? 'Host another game' : 'Set another code'}
            </button>
            {keen.map((m) => (
              <button key={m.id} className="btn" onClick={() => send({ t: 'handover', id: m.id })}>
                Let {m.name} host
              </button>
            ))}
            {keen.length > 1 && (
              <button className="btn" onClick={() => send({ t: 'handoverRandom' })}>
                Pick one of them at random
              </button>
            )}
            {next.length > 0 && (
              <select
                value=""
                aria-label="Let someone else host the next game"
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
          {keen.length > 0 && <p className="small">{keen.map((m) => m.name).join(', ')} asked to host next.</p>}
        </>
      )}
      {!view.solo && !view.isKeeper && keeper?.connected && (
        <div className="row wrap">
          <button className={`btn ${me?.wantsHost ? 'on' : 'primary'}`} aria-pressed={!!me?.wantsHost} onClick={() => send({ t: 'volunteer', on: !me?.wantsHost })}>
            {me?.wantsHost ? 'You asked to host next. Tap to undo' : 'I want to host next'}
          </button>
          <span className="small muted">{keeper.name} picks who goes next.</span>
        </div>
      )}
      {view.solo && (
        <button className="btn primary" onClick={() => send({ t: 'again' })}>
          {mystery ? 'New word' : 'New code'}
        </button>
      )}
      {!view.solo && !view.isKeeper && !keeper?.connected && (
        <button className="btn primary" onClick={() => send({ t: 'claim' })}>
          I'll host the next game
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
    <Panel title="Clue" className="cc-cluebox">
      <figure className="cc-teaser cc-clue">
        <span className="cc-tag">Clue</span>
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
        {!p.mine && <span className="cc-claim-label">{p.full ? 'Look again' : p.blurred ? 'Click to claim your prize (a blurred version)' : 'Click to claim your prize'}</span>}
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
        <div className="small">From {p.from}{p.animated ? ' · animated' : ''}</div>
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
        <figure className={`cc-teaser cc-hidden ${view.teaserKind ?? ''}`}>
          <span className="cc-tag">Prize</span>
          <img src={teaser} alt="The prize photo, hidden" draggable={false} onContextMenu={(e) => e.preventDefault()} />
          <figcaption>{view.settings.tease && view.settings.cover === 'blur' ? `${view.settings.mystery ? 'Guess the word' : 'Crack the code'} to win it. It shows a little more as you find letters.` : `${view.settings.mystery ? 'Guess the word' : 'Crack the code'} to win it.`}</figcaption>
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
  // only the current host can remove people
  const canRemove = view.isKeeper;
  const [asking, setAsking] = useState<string | null>(null);
  const slots = useMemo(() => slotsOf(view.settings), [view.settings]);
  const playing = view.phase === 'play';
  return (
    <Panel title={`Here (${view.members.filter((m) => m.connected).length})`}>
      <ul className="cc-people">
        {view.members.map((m) => (
          <li key={m.id} className={m.connected ? '' : 'away'}>
            <Face avatar={m.avatar} size={56} />
            <span className="grow">
              {m.name}
              {m.id === view.you ? ' (you)' : ''}
              <small>{!m.connected ? 'away' : m.keeper ? (hostPlays(view.settings) ? 'host' : view.settings.mystery ? 'knows the word' : 'holds the code') : m.wantsHost ? 'wants to host next' : view.phase === 'play' ? (m.voted ? 'has voted' : 'choosing') : ''}</small>
              {/* their vote so far this round, for everyone to see */}
              {playing && m.vote && <CodeRow slots={slots} letters={m.vote} />}
            </span>
            {canRemove && m.id !== view.you && (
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

/** Chat lines and the box to add one, with an emoji picker. A line that is only one emoji is shown large, like a sticker. */
function Lines({ lines, prizes, onSay, max, placeholder }: { lines: CodeChat[]; prizes: CodePrize[]; onSay: (text: string) => void; max: number; placeholder: string }) {
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const last = lines[lines.length - 1]?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last]);
  const say = (words: string) => {
    if (!words.trim()) return;
    onSay(words);
    play('send');
  };
  return (
    <>
      <div className="cc-lines" ref={list} role="log">
        {lines.map((c) => (
          <p key={c.id} className={c.by ? '' : 'sys'}>
            {c.avatar && <Face avatar={c.avatar} size={44} />}
            {c.photo && <Commented prize={prizes.find((p) => p.id === c.photo)} />}
            <span>
              {c.by && <b>{c.name}: </b>}
              {EMOJIS.includes(c.text) ? <span className="cc-sticker">{c.text}</span> : c.text}
            </span>
          </p>
        ))}
      </div>
      {picking && (
        <div className="cc-stickers" role="group" aria-label="Emojis">
          {EMOJIS.map((s) => (
            <button key={s} type="button" onClick={() => setText((t) => (t + s).slice(0, max))} aria-label={`Add ${s}`}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          say(text);
          setText('');
        }}
      >
        <button type="button" className="btn small ghost cc-emoji" aria-pressed={picking} aria-label="Emojis" onClick={() => setPicking(!picking)}>
          😊
        </button>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={max} placeholder={placeholder} aria-label={placeholder} />
        <button className="btn small">Send</button>
      </form>
    </>
  );
}

function Talk({ view }: { view: CodeView }) {
  return (
    <Panel title="Chat" className="cc-talk">
      <Lines lines={view.chat} prizes={view.prizes} onSay={(text) => send({ t: 'chat', text })} max={300} placeholder="Say something" />
    </Panel>
  );
}

/** Marks a chat line as a comment on a photo: its small picture, or a plain frame for people who don't have that photo. */
function Commented({ prize }: { prize?: CodePrize }) {
  return prize ? (
    <img className="cc-about" src={prize.thumb} alt={`About the photo from ${prize.from}`} title={`About the photo from ${prize.from}`} draggable={false} />
  ) : (
    <span className="cc-about" role="img" aria-label="About a photo" title="About a photo">
      🖼
    </span>
  );
}

/** The room's chat next to an open photo. What you say here is marked as a comment on that photo. */
function PhotoChat({ view, prize }: { view: CodeView; prize: CodePrize }) {
  return (
    <section className="cc-talk cc-photo-chat" aria-label="Chat">
      <h3>Chat</h3>
      <Lines lines={view.chat} prizes={view.prizes} onSay={(text) => send({ t: 'comment', id: prize.id, text })} max={200} placeholder="Comment on the photo" />
      <p className="small muted">Sent from here, your message shows in the room's chat with this photo's thumbnail beside it.</p>
    </section>
  );
}
