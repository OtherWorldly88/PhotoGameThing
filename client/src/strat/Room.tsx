import { useEffect, useRef, useState } from 'react';
import { EMOJIS } from '../../../shared/code.ts';
import { numbered, type Box } from '../../../shared/strat/layout.ts';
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
  const prize = view.phase === 'over' && view.winner === 'attacker' && !!view.picture;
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
      <main className={`st-main tab-${tab} ${lobby ? 'lobby' : ''}`}>
        <div className="st-stage">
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
      {help.open && <HowTo rules={view.rules} side={view.side} onClose={help.close} />}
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
  return (
    <section className={`st-status st-ending ${won ? 'won' : ''}`} role="status">
      <div className="st-turn">
        <b>{!view.winner ? 'The battle is over' : won ? 'Victory!' : 'Defeat'}</b>
        <small>
          {view.why} The attackers ended with {view.land.held} of {view.land.total} tiles.
          {view.winner === 'attacker' && view.rules.win.showPicture ? view.prize.length ? ' The photos are yours to open.' : view.photos.length ? ' The photos are theirs to open.' : ' The whole picture is theirs.' : ''}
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
          <li key={m.id} className={`${m.side} ${m.connected ? '' : 'away'}`}>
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
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last]);
  return (
    <Panel title="What has happened">
      <ol className="st-log" ref={list}>
        {view.log.map((e) => (
          <li key={e.id} className={`l-${e.kind}`}>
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

/** Two chats side by side: one for the whole room, and one that only your side can read. */
function Talk({ view }: { view: StratView }) {
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const [team, setTeam] = useState(false);
  const mates = view.members.filter((m) => m.side === view.side && m.id !== view.you).map((m) => m.name);
  const lines = view.chat.filter((c) => !!c.team === team);
  const list = useRef<HTMLDivElement>(null);
  const last = lines.at(-1)?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last, team]);
  // what has been said in the other chat since you last had it open
  const latest = (t: boolean) => view.chat.filter((c) => c.by && !!c.team === t).at(-1)?.id ?? 0;
  const [seen, setSeen] = useState({ team: latest(true), all: latest(false) });
  const open = latest(team);
  useEffect(() => setSeen((s) => (team ? { ...s, team: open } : { ...s, all: open })), [team, open]);
  const unread = (t: boolean) => (t === team ? 0 : view.chat.filter((c) => c.by && c.by !== view.you && !!c.team === t && c.id > (t ? seen.team : seen.all)).length);
  const tab = (t: boolean, name: string) => (
    <button type="button" role="tab" aria-selected={team === t} className={`${team === t ? 'on' : ''} ${t ? view.side : ''}`} onClick={() => setTeam(t)}>
      {name}
      {unread(t) > 0 && <b aria-label={`${unread(t)} new`}>{unread(t)}</b>}
    </button>
  );
  return (
    <Panel title="Chat" className="cc-talk">
      <div className="st-chats" role="tablist" aria-label="Which chat">
        {tab(false, 'Everyone')}
        {tab(true, view.side === 'attacker' ? 'Attackers only' : 'Defenders only')}
      </div>
      <div className={`cc-lines ${team ? `st-team-lines ${view.side}` : ''}`} ref={list} role="log">
        {team && !lines.length && <p className="sys">{mates.length ? `Only ${mates.join(', ')} and you can read this. Plan away.` : 'Nobody else is on your side yet. The other side can never read what is said here.'}</p>}
        {lines.map((c) => (
          <p key={c.id} className={c.by ? '' : 'sys'}>
            {c.avatar && <Face avatar={c.avatar} size={36} />}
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
            <button key={s} type="button" onClick={() => setText((t) => (t + s).slice(0, 300))} aria-label={`Add ${s}`}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          send({ t: 'chat', text, team });
          play('send');
          setText('');
        }}
      >
        <button type="button" className="btn small ghost cc-emoji" aria-pressed={picking} aria-label="Emojis" onClick={() => setPicking(!picking)}>
          😊
        </button>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={team ? 'Tell your team' : 'Say something'} aria-label={team ? 'Message to your team' : 'Message to everyone'} />
        <button className="btn small">Send</button>
      </form>
    </Panel>
  );
}
