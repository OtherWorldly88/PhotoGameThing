import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { io, type Socket } from 'socket.io-client';
import { GAME_NAMES, type OnlineGame, type OnlineMsg, type OnlinePerson, type OnlineRoom, type OnlineView } from '../../shared/online.ts';
import type { Avatar } from '../../shared/types.ts';
import { AvatarImg, Modal, Panel } from './ui.tsx';
import { deviceId, loadProfile, markLetIn } from './profile.ts';

// Who is online in the whole funhouse, and asking to be let into their rooms. One connection per page, used by every game.
const SEATS: Record<OnlineGame, string> = { house: 'bcd-seat', code: 'crack-seat', strat: 'strat-seat' };
const ROOM_PAGE: Record<OnlineGame, string> = { house: '/', code: '/code.html', strat: '/stratehoe.html' };

let socket: Socket | null = null;
let view: OnlineView | null = null;
let notice: string | null = null;
let hello: OnlineMsg | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const send = (m: OnlineMsg) => socket?.emit('msg', m);

/** This tab, so a request survives a reload or moving to another game's page. */
function tabId() {
  let t = sessionStorage.getItem('funhouse-tab');
  if (!t) sessionStorage.setItem('funhouse-tab', (t = Math.random().toString(36).slice(2) + Date.now().toString(36)));
  return t;
}
function connect() {
  if (socket) return;
  socket = io('/online', { transports: ['websocket', 'polling'] });
  socket.on('connect', () => hello && socket!.emit('msg', hello));
  socket.on('disconnect', () => {
    view = null; // an old list would show people who have gone
    emit();
  });
  socket.on('online', (v: OnlineView) => {
    view = v;
    emit();
  });
  socket.on('err', (text: string) => {
    notice = text;
    emit();
  });
}

/** Says who and where this tab is, and keeps the list. `room` is the game whose room it is in, or null at a front door. */
function useOnline(name: string, avatar: Avatar, room: OnlineGame | null, code: string | null) {
  const [, force] = useState(0);
  useEffect(() => {
    connect();
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  useEffect(() => {
    if (!name.trim()) return;
    const seat = room ? (JSON.parse(sessionStorage.getItem(SEATS[room]) ?? 'null') as { code: string; token: string } | null) : null;
    hello = { t: 'hello', tab: tabId(), name, avatar, device: deviceId(), seat: room && seat ? { game: room, code: seat.code, token: seat.token } : null };
    if (socket?.connected) send(hello);
  }, [name, avatar, room, code]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => {
      notice = null;
      emit();
    }, 4000);
    return () => clearTimeout(t);
  });
  return { view, notice };
}

const count = (v: OnlineView) => v.lobby.length + v.rooms.reduce((n, r) => n + r.people.length, 0);

/** Everything the online list needs on a page: the button that opens it, and the pop-ups for requests and answers. */
export function Online({
  name,
  avatar,
  room = null,
  code = null,
  onLeave,
  onAsked,
  panel = false,
}: {
  /** at a front door, who is there. In a room, the saved profile is used. */
  name?: string;
  avatar?: Avatar;
  room?: OnlineGame | null;
  code?: string | null;
  /** leaves the room this page is in, before moving to another */
  onLeave?: () => void;
  /** someone new is asking to come in */
  onAsked?: () => void;
  /** shows the list itself in place of the button */
  panel?: boolean;
}) {
  const [saved] = useState(loadProfile);
  const { view, notice } = useOnline(name ?? (saved.name || 'Guest'), avatar ?? saved.avatar, room, code);
  const [open, setOpen] = useState(false);

  const asks = view?.requests.length ?? 0;
  const was = useRef(0);
  useEffect(() => {
    if (asks > was.current) onAsked?.();
    was.current = asks;
  }, [asks, onAsked]);

  const letIn = view?.letIn;
  const go = () => {
    if (!letIn) return;
    send({ t: 'done', id: letIn.id });
    onLeave?.();
    markLetIn(letIn.code);
    // a moment for those messages to go out before the page changes
    setTimeout(() => (location.href = `${ROOM_PAGE[letIn.game]}?code=${letIn.code}`), 200);
  };
  // nobody at a front door has anything to lose, so they walk straight in
  const goNow = !room && letIn?.id;
  useEffect(() => {
    if (goNow) go();
  }, [goNow]);

  return (
    <>
      {panel ? (
        <Panel title={`Who's online${view ? ` (${count(view)})` : ''}`} className="on-panel">
          <List view={view} />
        </Panel>
      ) : (
        <button className="btn tiny on-button" aria-label={`Who's online${view ? `, ${count(view)}` : ''}`} onClick={() => setOpen(true)}>
          <i aria-hidden="true" /> <span className={view ? 'on-word' : ''}>Online</span>{view ? ` ${count(view)}` : ''}
        </button>
      )}
      {createPortal(
        <>
          {open && (
            <Modal onClose={() => setOpen(false)} className="on-modal">
              <h2>Who's online</h2>
              <List view={view} />
            </Modal>
          )}
          {room && (asks > 0 || letIn) && (
            <div className="on-pops" role="alert">
              {letIn && (
                <div>
                  <span className="grow">
                    <b>{letIn.host}</b> let you in to {GAME_NAMES[letIn.game]}. Going there leaves this room.
                  </span>
                  <button className="btn small primary" onClick={go}>
                    Go there
                  </button>
                  <button className="btn small" onClick={() => send({ t: 'done', id: letIn.id })}>
                    Stay here
                  </button>
                </div>
              )}
              {view?.requests.map((r) => (
                <div key={r.id}>
                  <AvatarImg avatar={r.avatar} size={40} />
                  <span className="grow">
                    <b>{r.name}</b> wants to join your room
                  </span>
                  <button className="btn small primary" onClick={() => send({ t: 'answer', id: r.id, yes: true })}>
                    Let in
                  </button>
                  <button className="btn small" onClick={() => send({ t: 'answer', id: r.id, yes: false })}>
                    Not now
                  </button>
                </div>
              ))}
            </div>
          )}
          {notice && (
            <div className="toast" role="alert">
              {notice}
            </div>
          )}
        </>,
        document.body,
      )}
    </>
  );
}

const STATE = { setup: 'Setting up', playing: 'Playing', over: 'Just finished' };

function List({ view }: { view: OnlineView | null }) {
  if (!view) return <p className="muted small">Looking around the house…</p>;
  return (
    <div className="on-list">
      {view.rooms.map((r) => (
        <section key={r.id} className={r.mine ? 'mine' : ''}>
          <header>
            <span>
              <b>{GAME_NAMES[r.game]}</b>
              <small>{r.mine ? 'You are here' : STATE[r.state]}</small>
            </span>
            {!r.mine && <AskButton room={r} />}
          </header>
          <People people={r.people} />
        </section>
      ))}
      {view.lobby.length > 0 && (
        <section>
          <header>
            <span>
              <b>At the front door</b>
              <small>Not in a room yet</small>
            </span>
          </header>
          <People people={view.lobby} />
        </section>
      )}
      {view.rooms.length === 0 && <p className="muted small">No rooms are open right now. Start one and people here can ask to join you.</p>}
    </div>
  );
}

function AskButton({ room }: { room: OnlineRoom }) {
  if (room.asked === 'waiting')
    return (
      <span className="on-ask">
        <small>Waiting for the host…</small>
        <button className="btn tiny" onClick={() => send({ t: 'cancel', room: room.id })}>
          Cancel
        </button>
      </span>
    );
  if (room.asked === 'no') return <small className="on-ask">The host said not now</small>;
  if (room.closed) return <small className="on-ask">{room.closed}</small>;
  return (
    <button className="btn small primary" onClick={() => send({ t: 'ask', room: room.id })}>
      Ask to join
    </button>
  );
}

function People({ people }: { people: OnlinePerson[] }) {
  return (
    <ul>
      {people.map((p, i) => (
        <li key={i}>
          {p.avatar ? <AvatarImg avatar={p.avatar} size={34} /> : <span aria-hidden="true">🏠</span>}
          <span>
            {p.name}
            {p.host && <small> host</small>}
            {p.you && <small> you</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}
