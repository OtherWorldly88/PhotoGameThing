import { useEffect, useRef, useState } from 'react';
import { SHAPES, isGreedy, type Channel, type GameView } from '../../shared/types.ts';
import { send } from './net.ts';
import { KeyIcon, useAutoScroll } from './ui.tsx';
import { StashPanel } from './PlayerSide.tsx';

const NAME_HUES = [330, 30, 210, 120, 270, 180, 10, 60, 240, 300, 90, 150, 0];

/** The channels this viewer can read. */
function channelsFor(view: GameView) {
  const me = view.me;
  const channels: { id: Channel; label: string }[] = [{ id: 'main', label: 'Party chat' }];
  if (isGreedy(me?.role) && !me?.out) channels.push({ id: 'side', label: 'Greedy Chat' });
  if (me?.out || view.you === 'host' || view.phase === 'ended') channels.push({ id: 'porch', label: 'Front porch' });
  return channels;
}

/** Messages from other people (not the house) in a channel, for unread counts. */
const countOthers = (view: GameView, ch: Channel) => view.chat.filter((m) => m.channel === ch && m.from !== 'system' && m.from !== (view.me?.id ?? 'host')).length;

/** True on phone-sized screens, kept current as the window changes. */
export function useNarrow(max = 760) {
  const q = `(max-width: ${max}px)`;
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return narrow;
}

/** Unread counts per channel. `reading` is the channel on screen right now (null when the chat is folded away). */
function useUnread(view: GameView, reading: Channel | null) {
  const seen = useRef<Record<string, number> | null>(null);
  const channels = channelsFor(view);
  const counts = Object.fromEntries(channels.map((c) => [c.id, countOthers(view, c.id)])) as Record<Channel, number>;
  seen.current ??= {};
  for (const c of channels) seen.current[c.id] ??= counts[c.id]; // nothing is unread when you first arrive or a channel opens
  if (reading) seen.current[reading] = counts[reading] ?? 0;
  const unread = Object.fromEntries(channels.map((c) => [c.id, Math.max(0, (counts[c.id] ?? 0) - (seen.current![c.id] ?? 0))])) as Record<Channel, number>;
  const total = Object.values(unread).reduce((a, b) => a + b, 0);
  const latest = [...view.chat].reverse().find((m) => m.from !== 'system' && m.from !== (view.me?.id ?? 'host') && channels.some((c) => c.id === m.channel));
  return { unread, total, latest };
}

/**
 * During the game on a wide screen the chat sits in the wide strip under the house, always open, so it is never buried.
 * Drag its top edge to make it taller or shorter.
 */
export function DockedChat({ view }: { view: GameView }) {
  const [tab, setTab] = useState<Channel>('main');
  const { unread } = useUnread(view, tab);
  const [h, setH] = useState(() => Number(localStorage.getItem('bcd-dock-h')) || 240);
  const drag = (e: React.PointerEvent) => {
    e.preventDefault(); // no text selection while dragging
    const y0 = e.clientY;
    const h0 = h;
    let last = h0;
    const move = (ev: PointerEvent) => {
      last = Math.round(Math.max(150, Math.min(window.innerHeight * 0.65, h0 + y0 - ev.clientY)));
      setH(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      localStorage.setItem('bcd-dock-h', String(last));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <div className="chat-dock" style={{ height: h }}>
      <div className="chat-dock-grip" onPointerDown={drag} title="Drag to make the chat taller or shorter" />
      <Chat view={view} tab={tab} setTab={setTab} unread={unread} />
    </div>
  );
}

/**
 * Everywhere else (the lobby, and the whole game on a phone) the chat floats. Fold it to a bubble that counts unread
 * messages and shows the newest line; open it again with one tap. On a phone it opens as a sheet from the bottom.
 */
export function FloatingChat({ view }: { view: GameView }) {
  const narrow = useNarrow();
  const [open, setOpen] = useState(() => {
    const saved = localStorage.getItem('bcd-chat-open');
    return saved === null ? !narrow : saved === '1';
  });
  const [tab, setTab] = useState<Channel>('main');
  const { unread, total, latest } = useUnread(view, open ? tab : null);
  // the page leaves room at the bottom for the open chat, so nothing important hides under it
  useEffect(() => {
    document.body.classList.toggle('chat-open', open);
    return () => document.body.classList.remove('chat-open');
  }, [open]);
  const toggle = (v: boolean) => {
    setOpen(v);
    localStorage.setItem('bcd-chat-open', v ? '1' : '0');
  };
  if (!open)
    return (
      <button className={`chat-bubble ${total ? 'has-new' : ''}`} onClick={() => toggle(true)} aria-label={`Open chat${total ? `, ${total} unread` : ''}`}>
        <span className="chat-bubble-icon">💬</span>
        <b className="chat-bubble-label">Chat</b>
        {total > 0 && <span className="chat-badge">{total > 99 ? '99+' : total}</span>}
        {total > 0 && latest && (
          <span className="chat-peek" key={latest.id}>
            <b>{latest.fromName}:</b> {latest.text.slice(0, 70)}
          </span>
        )}
      </button>
    );
  return (
    <div className="chat-float">
      <div className="chat-float-head">
        <b>Chat</b>
        <span className="muted small">{view.phase === 'night' ? 'Quiet at night' : 'Talk it over'}</span>
        <button className="chat-min" onClick={() => toggle(false)} aria-label="Fold the chat" title="Fold the chat">
          –
        </button>
      </div>
      <Chat view={view} tab={tab} setTab={setTab} unread={unread} />
    </div>
  );
}

export function Chat({ view, tab, setTab, unread }: { view: GameView; tab: Channel; setTab: (c: Channel) => void; unread: Record<Channel, number> }) {
  const me = view.me;
  const isHost = view.you === 'host';
  const channels = channelsFor(view);
  const [text, setText] = useState('');
  const [awardFor, setAwardFor] = useState<string | null>(null);
  useEffect(() => {
    if (!channels.some((c) => c.id === tab)) setTab('main');
  }, [channels.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const msgs = view.chat.filter((m) => m.channel === tab);
  const ref = useAutoScroll(msgs.length + tab);
  const night = view.phase === 'night' && view.round > 1;
  let disabled = '';
  if (tab === 'main') {
    if (night && !isHost) disabled = me?.out ? 'The main chat is quiet at night.' : 'The main chat goes quiet at night.';
    else if (night && isHost) disabled = 'The main chat is quiet at night.';
    else if (me?.out && view.phase !== 'ended') disabled = me.partingLeft > 0 ? '' : 'You used your parting line for today.';
  }
  if (tab === 'porch' && isHost) disabled = 'Only players who were shown out talk on the porch.';
  const hue = (id: string) => (id === 'host' ? 45 : NAME_HUES[Math.max(0, view.players.findIndex((p) => p.id === id)) % NAME_HUES.length]);

  return (
    <section className={`chat ${tab === 'side' ? 'side-chat' : ''}`}>
      <div className="chat-tabs" role="tablist">
        {channels.map((c) => (
          <button key={c.id} role="tab" aria-selected={tab === c.id} className={`chat-tab ${tab === c.id ? 'on' : ''}`} onClick={() => setTab(c.id)}>
            {c.label}
            {tab !== c.id && unread[c.id] > 0 && <span className="chat-badge inline">{unread[c.id]}</span>}
          </button>
        ))}
      </div>
      {tab === 'side' && me?.stash && <StashPanel view={view} />}
      <div className="chat-log" ref={ref}>
        {msgs.map((m) => (
          <div key={m.id} className={`msg ${m.from === 'system' ? 'sys' : ''} ${m.kind ?? ''}`}>
            {m.from !== 'system' && (
              <b style={{ color: `hsl(${hue(m.from)} 60% ${tab === 'side' ? 72 : 36}%)` }}>
                {m.fromName}
                {m.kind === 'parting' ? ' (from the porch)' : ''}:
              </b>
            )}{' '}
            {m.kind === 'question' && <span className="q-tag">Question</span>} {m.text}
            {isHost && m.channel === 'main' && m.from !== 'system' && m.from !== 'host' && view.phase !== 'ended' && (
              <button className="award-btn" onClick={() => setAwardFor(awardFor === m.id ? null : m.id)} title="Give a key for this answer">
                <KeyIcon shape="Star" size={16} title="Give a key for this answer" />
              </button>
            )}
            {awardFor === m.id && (
              <span className="award-pick">
                Give {m.fromName} a key:
                {SHAPES.map((s) => (
                  <button
                    key={s}
                    className="btn tiny key-btn"
                    onClick={() => {
                      send({ t: 'award', playerId: m.from, shape: s });
                      setAwardFor(null);
                    }}
                  >
                    <KeyIcon shape={s} size={18} />
                  </button>
                ))}
              </span>
            )}
          </div>
        ))}
        {!msgs.length && <div className="muted small">Nothing said yet.</div>}
      </div>
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          send({ t: 'chat', channel: tab, text });
          setText('');
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={disabled || (tab === 'side' ? 'Whisper to your team…' : 'Say something…')} disabled={!!disabled} maxLength={400} />
        <button className="btn small" disabled={!!disabled || !text.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}
