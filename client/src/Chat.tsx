import { useEffect, useState } from 'react';
import { SHAPES, isGreedy, type Channel, type GameView } from '../../shared/types.ts';
import { send } from './net.ts';
import { KeyIcon, useAutoScroll } from './ui.tsx';
import { StashPanel } from './PlayerSide.tsx';

const NAME_HUES = [330, 30, 210, 120, 270, 180, 10, 60, 240, 300, 90, 150, 0];

export function Chat({ view }: { view: GameView }) {
  const me = view.me;
  const isHost = view.you === 'host';
  const channels: { id: Channel; label: string }[] = [{ id: 'main', label: 'Party chat' }];
  if (isGreedy(me?.role) && !me?.out) channels.push({ id: 'side', label: 'Greedy Chat' });
  if (me?.out || isHost || view.phase === 'ended') channels.push({ id: 'porch', label: 'Front porch' });
  const [tab, setTab] = useState<Channel>('main');
  const [text, setText] = useState('');
  const [awardFor, setAwardFor] = useState<string | null>(null);
  useEffect(() => {
    if (!channels.some((c) => c.id === tab)) setTab('main');
  }, [channels.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const msgs = view.chat.filter((m) => m.channel === tab);
  const ref = useAutoScroll(msgs.length + tab);
  const night = view.phase === 'night';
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
