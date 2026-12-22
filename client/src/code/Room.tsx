import { useEffect, useMemo, useRef, useState } from 'react';
import { slotsOf, stillPossible, type CodeView } from '../../../shared/code.ts';
import { AvatarImg, Modal, Panel } from '../ui.tsx';
import { leave, send } from './net.ts';
import { CodeRow, Picker, pick, type Draft } from './Picker.tsx';
import { Setup } from './Setup.tsx';

export function Room({ view }: { view: CodeView }) {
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
        <button className="btn tiny ghost" onClick={leave}>
          Leave
        </button>
      </header>
      <main className="cc-main">
        <div className="cc-stage">
          {view.phase === 'lobby' ? view.isKeeper ? <Setup view={view} /> : <Waiting view={view} /> : <Play view={view} />}
        </div>
        <aside className="cc-side">
          {view.figure && (
            <Panel title={view.phase === 'over' ? 'The silhouette' : 'Your clue'}>
              <figure className="cc-teaser cc-clue">
                <img src={view.figure} alt="A black silhouette of a standing figure" draggable={false} />
                <figcaption>Drawn from the Body letters of the code. A taller code makes a taller figure.</figcaption>
              </figure>
            </Panel>
          )}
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
      <p>When the game starts, everyone guesses at the same time. The clues from every guess are shared, so split up the squares and talk it through.</p>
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
  const pending = view.guesses.filter((g) => !g.marks);
  const mine = pending.find((g) => g.by === view.you);
  const guessers = view.members.filter((m) => !m.keeper && m.connected);
  const left = guessers.filter((m) => !m.locked).length;
  const rounds = [...new Set(view.guesses.map((g) => g.round))].sort((a, b) => b - a);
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
          <span>
            {view.isKeeper
              ? pending.length
                ? `${pending.length} of ${guessers.length} guesses in.`
                : 'The room is thinking.'
              : mine
                ? left
                  ? `Your guess is in. Waiting for ${left} more.`
                  : 'Your guess is in.'
                : view.solo
                  ? 'Guess the code.'
                  : `Guess ${keeper?.name ?? 'the'}${keeper ? "'s" : ''} code.`}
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
            <button className="btn primary" disabled={!pending.length} onClick={() => send({ t: 'reveal' })}>
              Show the clues now
            </button>
            <button className="btn" onClick={() => send({ t: 'extra' })}>
              Add a round
            </button>
            <button className={`btn ${ending ? 'danger' : 'ghost'}`} onBlur={() => setEnding(false)} onClick={() => (ending ? send({ t: 'stop' }) : setEnding(true))}>
              {ending ? 'Tap again to end it' : 'End game'}
            </button>
          </div>
          <p className="small muted">Clues appear by themselves once everyone has guessed.</p>
        </Panel>
      )}
      {/* each round starts a fresh guess */}
      {!over && !view.isKeeper && <Guess key={view.round} view={view} />}
      {rounds.length > 0 && (
        <Panel className="cc-board" title="Guesses">
          <Legend warm={view.settings.clues === 'warm'} />
          {rounds.map((r) => (
            <section key={r} className="cc-round">
              <h4>Round {r}</h4>
              {view.guesses
                .filter((g) => g.round === r)
                .map((g) => (
                  <div key={g.by} className="cc-guess">
                    <span className="cc-by">{g.by === view.you ? 'You' : g.name}</span>
                    <CodeRow slots={slots} letters={g.letters} marks={g.marks} />
                  </div>
                ))}
            </section>
          ))}
        </Panel>
      )}
    </>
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
  const mine = guesses.find((g) => !g.marks && g.by === view.you);
  // letters the clues have already settled are filled in
  const [draft, setDraft] = useState<Draft>(() => (mine ? [...mine.letters] : possible.map((p) => (p.length === 1 ? p[0] : null))));
  const [editing, setEditing] = useState(!mine);
  const others = guesses.filter((g) => !g.marks && g.by !== view.you);
  const taken = (i: number, l: string) => others.filter((g) => g.letters[i] === l).map((g) => g.name);
  const full = draft.every(Boolean);
  const lock = () => {
    if (!full) return;
    send({ t: 'guess', letters: draft.join('') });
    setEditing(false);
  };
  const fill = () =>
    setDraft(
      draft.map((l, i) => {
        if (l) return l;
        const free = possible[i].filter((x) => !taken(i, x).length);
        return pick(free.length ? free : possible[i]);
      }),
    );
  if (mine && !editing)
    return (
      <Panel className="cc-locked">
        <CodeRow slots={slots} letters={mine.letters} />
        <button className="btn" onClick={() => setEditing(true)}>
          Change my guess
        </button>
      </Panel>
    );
  return (
    <Panel>
      <Picker slots={slots} draft={draft} onChange={setDraft} onEnter={lock} possible={possible} taken={taken} />
      <div className="row wrap">
        <button className="btn primary" disabled={!full} onClick={lock}>
          Lock in my guess
        </button>
        <button className="btn" disabled={full} onClick={fill}>
          Fill the rest for me
        </button>
        <button className="btn ghost" disabled={draft.every((l) => !l)} onClick={() => setDraft(draft.map(() => null))}>
          Clear
        </button>
      </div>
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
      <h2>{view.won ? `${view.crackedBy} cracked it!` : view.isKeeper ? 'Your code held!' : 'The code held'}</h2>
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
              <small>{!m.connected ? 'away' : m.keeper ? 'holds the code' : view.phase === 'play' ? (m.locked ? 'guess is in' : 'thinking') : ''}</small>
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
