import { useEffect, useRef, useState } from 'react';
import { EMOJIS } from '../../../shared/code.ts';
import { numbered, type Box } from '../../../shared/strat/layout.ts';
import { chatCommand, type StratView } from '../../../shared/strat/room.ts';
import { Face } from '../code/Face.tsx';
import { play } from '../code/sound.ts';
import { Panel } from '../ui.tsx';
import { send } from './net.ts';

/** One chat window. Lines for your side only are marked, and the buttons, /t or /m choose who hears what you say next.
 * Beside an open photo it is the same chat, and what is said there is marked with that photo. */
export function Talk({ view, photo, beside = !!photo }: { view: StratView; photo?: string; beside?: boolean }) {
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
  const inside = (
    <>
      <div className="cc-lines" ref={list} role="log">
        {view.chat.map((c) => (
          <p key={c.id} className={c.by ? (c.team ? `st-team-line ${c.team}` : '') : 'sys'}>
            {c.avatar && <Face avatar={c.avatar} size={36} />}
            {c.photo && <About view={view} id={c.photo} />}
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
          send({ t: 'chat', text: c.text.trim(), team: mine, photo });
          play('send');
        }}
      >
        <button type="button" className="btn small ghost cc-emoji" aria-pressed={picking} aria-label="Emojis" onClick={() => setPicking(!picking)}>
          😊
        </button>
        <input ref={box} value={text} onChange={(e) => typed(e.target.value)} maxLength={300} placeholder={photo && !team ? 'Comment on the photo' : !team ? 'Say something to everyone' : mates.length ? 'Only your team sees this' : 'No teammates yet'} aria-label={team ? 'Message to your team' : 'Message to everyone'} />
        <button className="btn small">Send</button>
      </form>
    </>
  );
  if (!beside)
    return (
      <Panel title="Chat" className="cc-talk">
        {inside}
      </Panel>
    );
  return (
    <section className="cc-talk st-photo-chat" aria-label="Chat">
      <h3>Chat</h3>
      {inside}
    </section>
  );
}

/** Marks a line as said about a photo, with its piece of the board: blurred for the winners, whose copy is only clear while it is open.
 * People who can't see the photos get a plain frame. */
function About({ view, id }: { view: StratView; id: string }) {
  const photos = numbered<Box & { id: string }>(view.phase === 'over' ? (view.side === 'defender' ? view.photos : view.prize) : []);
  const p = photos.find((x) => x.id === id);
  if (!p || !view.picture)
    return (
      <span className="cc-about" role="img" aria-label="About a photo" title="About a photo">
        🖼
      </span>
    );
  const n = view.rules.board;
  const long = Math.max(p.w, p.h);
  const along = (at: number, size: number) => (size < n ? (at / (n - size)) * 100 : 0);
  return (
    <span
      className="cc-about st-about"
      role="img"
      aria-label={`About photo ${p.no}`}
      title={`About photo ${p.no}`}
      style={{ width: (48 * p.w) / long, height: (48 * p.h) / long, backgroundImage: `url(${view.picture})`, backgroundSize: `${(n / p.w) * 100}% ${(n / p.h) * 100}%`, backgroundPosition: `${along(p.x, p.w)}% ${along(p.y, p.h)}%` }}
    >
      <b>{p.no}</b>
    </span>
  );
}
