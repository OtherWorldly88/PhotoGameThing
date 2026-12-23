import { useEffect, useRef, useState } from 'react';
import { EMOJIS } from '../../../shared/code.ts';
import { numbered, type Box } from '../../../shared/strat/layout.ts';
import { chatCommand } from '../../../shared/strat/room.ts';
import type { StratMember, StratView } from '../../../shared/strat/room.ts';
import { Face } from '../code/Face.tsx';
import { play, setMusic, setSound, useMusicOn, useSoundOn, useThinkingMusic } from '../code/sound.ts';
import { CopyButton, Modal, Panel } from '../ui.tsx';
import { Battle } from './Battle.tsx';
import { Board } from './Board.tsx';
import { HowTo, useHowTo } from './HowTo.tsx';
import { Lobby } from './Lobby.tsx';
import { act, defendersOwn, leave, send, useSecondsLeft } from './net.ts';
import { TurnCall } from './TurnCall.tsx';
import { useNews } from './news.ts';
import { PhotoList } from './Photos.tsx';
import { Prize } from './Prize.tsx';
import { Prepare } from './Prepare.tsx';
import { Requests, WatchBar } from './Watch.tsx';

type Tab = 'game' | 'team' | 'chat';

export function Room({ view }: { view: StratView }) {
  const soundOn = useSoundOn();
  const musicOn = useMusicOn();
  useThinkingMusic(view.phase === 'battle', 'boss');
  const { bursts, headline } = useNews(view);
  const [tab, setTab] = useState<Tab>('game');
  const [zoomed, setZoom] = useState<boolean | null>(null);
  // big boards start with tiles large enough to tap on a phone
  const zoom = zoomed ?? (window.innerWidth <= 760 && view.rules.board > 14);
  const [field, setField] = useState(false);
  const prize = view.phase === 'over' && view.winner === 'attacker' && !!view.picture && view.side !== 'watcher';
  const [whole, setWhole] = useState(false);
  const help = useHowTo(view.side);
  const said = view.chat.filter((c) => c.by).at(-1)?.id ?? 0;
  const [seen, setSeen] = useState(said);
  useEffect(() => {
    if (tab === 'chat') setSeen(said);
  }, [tab, said]);
  const unread = view.chat.filter((c) => c.by && c.by !== view.you && c.id > seen).length;
  const lobby = view.phase === 'lobby';
  useEffect(() => setTab('game'), [view.phase]);
  const tabs: { id: Tab; icon: string; name: string }[] = [
    { id: 'game', icon: '⚔️', name: lobby ? 'Room' : 'Board' },
    ...(lobby ? [] : [{ id: 'team' as const, icon: '🛡️', name: view.solo ? 'History' : 'Team' }]),
    ...(view.solo ? [] : [{ id: 'chat' as const, icon: '💬', name: 'Chat' }]),
  ];
  return (
    <div className="cc-room st-room">
      <header className="cc-bar">
        <span className="brand">Stratehoe</span>
        {view.solo ? (
          <span className="pill">Practice</span>
        ) : (
          <>
            <span className="pill amber">Room {view.code}</span>
            <CopyButton className="btn tiny" label="Copy link" text={`${location.origin}/stratehoe.html?code=${view.code}`} />
          </>
        )}
        <span className="grow" />
        <button className="btn tiny" onClick={help.show}>
          <span className="cc-long">How to play</span>
          <span className="cc-short">Help</span>
        </button>
        <button className="btn tiny ghost" aria-pressed={soundOn} onClick={() => setSound(!soundOn)}>
          {soundOn ? 'Sound on' : 'Sound off'}
        </button>
        <button className="btn tiny ghost" aria-pressed={musicOn} onClick={() => setMusic(!musicOn)}>
          {musicOn ? 'Music on' : 'Music off'}
        </button>
        {view.host && (view.phase === 'prep' || view.phase === 'battle') && <EndGame view={view} />}
        <button className="btn tiny ghost" onClick={leave}>
          Leave
        </button>
      </header>
      {view.host && <Requests view={view} />}
      <main className={`st-main tab-${tab} ${lobby ? 'lobby' : ''}`}>
        <div className="st-stage">
          {view.side === 'watcher' && <WatchBar view={view} />}
          {lobby ? (
            <Lobby view={view} />
          ) : (
            <>
              {view.phase === 'over' ? <Ending view={view} /> : <Status view={view} />}
              <div className="st-field">
                {headline && (
                  <div key={headline.id} className="st-headline" role="status">
                    {headline.text}
                  </div>
                )}
                {prize && !field ? (
                  <Prize view={view} />
                ) : view.phase === 'prep' && view.side === 'watcher' ? (
                  <>
                    <Board board={view.board!} rules={view.rules} picture={null} zoom={zoom} />
                    <div className="st-bar" role="status">
                      <span className="grow">
                        <b>Both sides are setting up</b>
                        <small>You'll see their units once the battle begins.</small>
                      </span>
                    </div>
                  </>
                ) : view.phase === 'prep' ? (
                  <Prepare view={view} zoom={zoom} />
                ) : view.phase === 'battle' ? (
                  <Battle view={view} bursts={bursts} zoom={zoom} whole={whole} />
                ) : (
                  <Board board={view.board!} rules={view.rules} picture={view.picture} uncut={view.side === 'defender'} pack={view.pack} film={view.film} whole={whole || prize} zoom={zoom} />
                )}
              </div>
              <div className="st-looks">
                {prize && (
                  <button className="btn tiny ghost" aria-pressed={field} onClick={() => setField(!field)}>
                    {field ? 'Clear the board' : 'Show how the battle ended'}
                  </button>
                )}
                {(!prize || field) && (
                  <button className="btn tiny ghost" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
                    {zoom ? 'Fit the board' : 'Bigger tiles'}
                  </button>
                )}
                {view.side === 'defender' && view.phase !== 'prep' && !prize && (
                  <button className="btn tiny ghost" aria-pressed={whole} onClick={() => setWhole(!whole)}>
                    {whole ? 'Cover the picture' : 'Look at the whole picture'}
                  </button>
                )}
                {view.phase !== 'prep' && view.photos.some((p) => p.mine) && <TakeBack view={view} />}
              </div>
            </>
          )}
        </div>
        <aside className="st-side">
          {!lobby && (
            <div className="st-team">
              {!view.solo && <Team view={view} />}
              {view.phase !== 'prep' && <History view={view} />}
            </div>
          )}
          {!view.solo && <Talk view={view} />}
          {lobby && view.host && <Remove view={view} />}
        </aside>
      </main>
      {tabs.length > 1 && (
        <nav className="cc-tabs" aria-label="Parts of the room">
          {tabs.map((t) => (
            <button key={t.id} type="button" aria-pressed={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
              <span aria-hidden="true">{t.icon}</span>
              {t.name}
              {t.id === 'chat' && unread > 0 && tab !== 'chat' && <i className="cc-unread">{unread > 9 ? '9+' : unread}</i>}
            </button>
          ))}
        </nav>
      )}
      <TurnCall view={view} />
      {help.open && <HowTo rules={view.rules} side={view.side === 'watcher' ? 'attacker' : view.side} onClose={help.close} />}
    </div>
  );
}

/** Pulls this player's photos off the board, one or all, at any moment. */
function TakeBack({ view }: { view: StratView }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn tiny ghost" onClick={() => setOpen(true)}>
        Take a photo back
      </button>
      {open && (
        <Modal onClose={() => setOpen(false)}>
          <h2>Take a photo back</h2>
          <p>It comes off the board for everyone at once, and whatever lies under it shows instead.</p>
          <PhotoList view={{ ...view, photos: view.photos.filter((p) => p.mine) }} />
        </Modal>
      )}
    </>
  );
}

/** Whose turn it is, the clock, the points, how much land is held, and the buttons that end a turn. */
function Status({ view }: { view: StratView }) {
  const left = useSecondsLeft();
  const me = view.members.find((m) => m.id === view.you)!;
  const myTurn = view.phase === 'battle' && view.turn === view.side;
  const waiting = view.members.filter((m) => m.side === view.side && m.connected && m.id !== view.you && !m.done && !m.passed);
  const alone = view.members.filter((m) => m.side === view.side && m.connected).length <= 1;
  return (
    <section className={`st-status ${view.phase === 'battle' ? view.turn : ''} ${myTurn ? 'mine' : ''}`}>
      <div className="st-turn">
        <b>{view.phase === 'prep' ? 'Setting up' : myTurn ? 'Your turn' : view.turn === 'defender' ? `${defendersOwn(view)} turn` : "The attackers' turn"}</b>
        {view.phase === 'battle' && (
          <small>
            Round {view.round} of {view.rules.win.rounds}
          </small>
        )}
      </div>
      {left !== null && (
        <span className={`cc-clock ${left <= 15 ? 'low' : ''}`}>
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </span>
      )}
      {myTurn && (
        <div className="st-points">
          <span title="Action points only you can spend">
            <b>{me.ap}</b>
            <small>{!alone ? 'your points' : 'points'}</small>
          </span>
          {(!alone || view.ap.shared > 0) && (
            <span title="Action points anyone on the team can spend">
              <b>{view.ap.shared}</b>
              <small>shared</small>
            </span>
          )}
        </div>
      )}
      {view.phase === 'battle' && (
        <div className="st-land" title="Land the attackers hold">
          <div className="st-meter" role="meter" aria-label="Land the attackers hold" aria-valuemin={0} aria-valuemax={view.land.total} aria-valuenow={view.land.held}>
            <i style={{ width: `${(view.land.held / view.land.total) * 100}%` }} />
            <s style={{ left: `${(view.land.need / view.land.total) * 100}%` }} />
          </div>
          <small>
            Attackers hold {view.land.held} of the {view.land.need} tiles they need, or can win by reaching the flag
          </small>
        </div>
      )}
      {myTurn && (
        <div className="st-ends">
          {!alone && !me.passed && (
            <button className="btn small" onClick={() => act({ t: 'pass' })} title="Hand your unused points to the team">
              Pass
            </button>
          )}
          <button className={`btn small ${me.done ? 'on' : 'primary'}`} onClick={() => act({ t: 'endTurn', on: !me.done })}>
            {me.done ? 'Not done yet' : 'End turn'}
          </button>
          {(me.done || me.passed) && waiting.length > 0 && <small>Waiting for {waiting.map((m) => m.name).join(', ')}</small>}
        </div>
      )}
    </section>
  );
}

function Ending({ view }: { view: StratView }) {
  const won = view.winner === view.side;
  const watching = view.side === 'watcher';
  return (
    <section className={`st-status st-ending ${won ? 'won' : ''}`} role="status">
      <div className="st-turn">
        <b>{!view.winner ? 'The battle is over' : watching ? (view.winner === 'attacker' ? 'The attackers won' : 'The defence held') : won ? 'Victory!' : 'Defeat'}</b>
        <small>
          {view.why} The attackers ended with {view.land.held} of {view.land.total} tiles.
          {view.winner === 'attacker' && view.rules.win.showPicture ? watching ? '' : view.prize.length ? ' The photos are yours to open.' : view.photos.length ? ' The photos are theirs to open.' : ' The whole picture is theirs.' : ''}
        </small>
      </div>
      <span className="grow" />
      {view.host || view.solo ? (
        <button className="btn primary" onClick={() => send({ t: 'again' })}>
          Play again
        </button>
      ) : (
        <small>The host can start another.</small>
      )}
    </section>
  );
}

function Team({ view }: { view: StratView }) {
  const me = view.members.find((m) => m.id === view.you)!;
  const myTurn = view.phase === 'battle' && view.turn === view.side;
  // the defenders can follow the attackers' turn, but not the other way round
  const playing = (m: StratMember) => view.phase === 'battle' && m.side === view.turn && (myTurn || view.side === 'defender');
  const canGive = myTurn && me.ap > 0;
  const photos = numbered<Box & { id: string }>(view.side === 'defender' ? view.photos : view.prize);
  const doing = (m: StratMember) => {
    if (!m.connected) return 'away';
    if (m.side === 'watcher') return m.asking ? `asking to ${m.asking === 'attacker' ? 'attack' : 'defend'}` : 'watching';
    if (view.phase === 'prep') return m.ready ? 'ready' : 'setting up';
    if (m.viewing) {
      const now = photos.find((p) => p.id === m.viewing!.now);
      return now ? `looking at photo ${now.no}` : `has opened ${m.viewing.seen.length} photo${m.viewing.seen.length === 1 ? '' : 's'}`;
    }
    if (!playing(m)) return m.side === 'defender' ? 'defending' : 'attacking';
    const unit = Object.entries(view.held).find(([, by]) => by === m.id)?.[0];
    const kind = unit && view.board?.units.find((u) => u.id === unit)?.kind;
    return kind ? `moving ${kind === 'archer' ? 'an' : 'a'} ${view.rules.units[kind].name}` : m.passed ? 'passed' : m.done ? 'ready to end the turn' : 'thinking';
  };
  return (
    <Panel title="Players">
      <ul className="st-sides">
        {view.members.map((m) => (
          <li key={m.id} className={`${m.side === 'watcher' ? 'watches' : m.side} ${m.connected ? '' : 'away'}`}>
            <Face avatar={m.avatar} size={40} />
            <span className="grow">
              <b>
                {m.name}
                {m.id === view.you ? ' (you)' : ''}
              </b>
              <small>{doing(m)}</small>
            </span>
            {playing(m) && <span className="pill">{m.ap} pts</span>}
            {canGive && m.side === view.side && m.id !== view.you && m.connected && (
              <button className="btn tiny" onClick={() => act({ t: 'give', to: m.id, n: 1 })} aria-label={`Give ${m.name} one of your points`}>
                Give 1
              </button>
            )}
            {view.host && m.id !== view.you && <RemoveButton id={m.id} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
function RemoveButton({ id }: { id: string }) {
  const [asking, setAsking] = useState(false);
  return (
    <button
      className={`btn tiny ${asking ? 'danger' : 'ghost'}`}
      onClick={() => {
        if (asking) send({ t: 'kick', id });
        setAsking(!asking);
      }}
      onBlur={() => setAsking(false)}
    >
      {asking ? 'Tap again' : 'Remove'}
    </button>
  );
}
function Remove({ view }: { view: StratView }) {
  const others = view.members.filter((m) => m.id !== view.you);
  if (!others.length) return null;
  return (
    <Panel title="Remove someone">
      <ul className="st-sides">
        {others.map((m) => (
          <li key={m.id}>
            <Face avatar={m.avatar} size={32} />
            <span className="grow">{m.name}</span>
            <RemoveButton id={m.id} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function History({ view }: { view: StratView }) {
  const list = useRef<HTMLOListElement>(null);
  const last = view.log.at(-1)?.id;
  // with one player on a side there is nobody to tell apart
  const doer = (id?: string) => {
    const m = view.members.find((x) => x.id === id);
    return m && view.members.some((x) => x !== m && x.side === m.side) ? m : null;
  };
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last]);
  return (
    <Panel title="What has happened">
      <ol className="st-log" ref={list}>
        {view.log.map((e) => (
          <li key={e.id} className={`l-${e.kind}`}>
            {doer(e.by) && <b className={doer(e.by)!.side}>{doer(e.by)!.name}: </b>}
            {e.text}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Lets the host stop the game for everyone, once they have said they mean it. */
function EndGame({ view }: { view: StratView }) {
  const [asking, setAsking] = useState(false);
  const back = view.phase === 'prep' && !view.solo;
  return (
    <>
      <button className="btn tiny" onClick={() => setAsking(true)}>
        End game
      </button>
      {asking && (
        <Modal onClose={() => setAsking(false)}>
          <h2>End the game{view.solo ? '' : ' for everyone'}?</h2>
          <p>{back ? 'Everyone goes back to the room, and what has been set up is lost.' : 'The battle stops with no winner, and no more of the image is uncovered.'}</p>
          <div className="row wrap">
            <button className="btn" autoFocus onClick={() => setAsking(false)}>
              Keep playing
            </button>
            <button
              className="btn primary"
              onClick={() => {
                send({ t: 'endGame' });
                setAsking(false);
              }}
            >
              End game
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** One chat window. Lines for your side only are marked, and the buttons, /t or /m choose who hears what you say next. */
function Talk({ view }: { view: StratView }) {
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const [team, setTeam] = useState(false);
  const mates = view.members.filter((m) => m.side === view.side && m.id !== view.you).map((m) => m.name);
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const last = view.chat.at(-1)?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last]);
  const to = (t: boolean, name: string, short: string) => (
    <button
      type="button"
      aria-pressed={team === t}
      className={`${team === t ? 'on' : ''} ${t ? view.side : ''}`}
      title={`Or type ${short} before your message`}
      onClick={() => {
        setTeam(t);
        box.current?.focus();
      }}
    >
      {name} <small>{short}</small>
    </button>
  );
  /** Takes a /t or /m off the front as soon as it is typed, and talks there from then on. */
  const typed = (raw: string) => {
    // watchers have no team to talk to
    if (view.side === 'watcher') return setText(raw);
    const c = chatCommand(raw);
    if (c.team !== null) setTeam(c.team);
    setText(c.text);
  };
  return (
    <Panel title="Chat" className="cc-talk">
      <div className="cc-lines" ref={list} role="log">
        {view.chat.map((c) => (
          <p key={c.id} className={c.by ? (c.team ? `st-team-line ${c.team}` : '') : 'sys'}>
            {c.avatar && <Face avatar={c.avatar} size={36} />}
            <span>
              {c.team && <b className="st-team-tag">&lt;TEAM&gt; </b>}
              {c.by && <b>{c.name}: </b>}
              {EMOJIS.includes(c.text) ? <span className="cc-sticker">{c.text}</span> : c.text}
            </span>
          </p>
        ))}
      </div>
      {picking && (
        <div className="cc-stickers" role="group" aria-label="Emojis">
          {EMOJIS.map((s) => (
            <button key={s} type="button" onClick={() => setText((t) => (t + s).slice(0, 300))} aria-label={`Add ${s}`}>
              {s}
            </button>
          ))}
        </div>
      )}
      {view.side !== 'watcher' && (
        <div className="st-chats" role="group" aria-label="Who hears you">
          {to(false, 'Main', '/m')}
          {to(true, 'Team', '/t')}
        </div>
      )}
      <form
        className={team ? `st-to-team ${view.side}` : ''}
        onSubmit={(e) => {
          e.preventDefault();
          // a bare "/t" or "/m" only changes who hears you
          const c = view.side === 'watcher' ? { team: false, text } : chatCommand(`${text} `);
          const mine = c.team ?? team;
          setTeam(mine);
          setText('');
          if (!c.text.trim()) return;
          send({ t: 'chat', text: c.text.trim(), team: mine });
          play('send');
        }}
      >
        <button type="button" className="btn small ghost cc-emoji" aria-pressed={picking} aria-label="Emojis" onClick={() => setPicking(!picking)}>
          😊
        </button>
        <input ref={box} value={text} onChange={(e) => typed(e.target.value)} maxLength={300} placeholder={!team ? 'Say something to everyone' : mates.length ? 'Only your team sees this' : 'No teammates yet'} aria-label={team ? 'Message to your team' : 'Message to everyone'} />
        <button className="btn small">Send</button>
      </form>
    </Panel>
  );
}
