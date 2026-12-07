// Lite trade-ins: the party votes to give up photos for a brand-new, higher-tier one the host adds.
// Also the party pause vote.
import { useRef, useState } from 'react';
import { TRADE_COST, TRADE_MAX_TIER, type GameView, type PhotoView } from '../../shared/types.ts';
import { send } from './net.ts';
import { Modal, PhotoCard } from './ui.tsx';

const stars = (f: number) => '★'.repeat(f);

/** The pinned note that explains trade-ins, shown on the photo board and next to the votes. */
export function TradeRules() {
  return (
    <div className="pinned-note">
      <b>📌 How trade-ins work</b>
      <ul>
        <li>
          Pick {TRADE_COST} whole photos from the guest board (up to {stars(TRADE_MAX_TIER - 1)}) and put them to a vote.
        </li>
        <li>If most of the party votes yes, both leave the board and the host adds a brand-new photo one tier above the higher one.</li>
        <li>The new photo counts as finding its tier: every lock above it loosens (a jammed keyhole clicks free), and the master bedroom gets closer to unsealing.</li>
        <li>The new photo is worth every point you gave up plus a bonus, so the guest board always comes out ahead. The old photos are gone for good. One trade a day.</li>
        <li>A trade-in photo is pinned to the board: the Lockpickers can't lift it.</li>
      </ul>
    </div>
  );
}

/** Photos on the guest board that can be traded in: whole photos (a cut photo only once both halves are found), below the top tiers. */
function tradeable(view: GameView): { photo: PhotoView; floor: number; label: string }[] {
  const out: { photo: PhotoView; floor: number; label: string }[] = [];
  for (const r of view.rooms) {
    if (r.where !== 'wall' || r.floor >= TRADE_MAX_TIER) continue;
    for (const ph of r.photos ?? []) {
      if (out.some((x) => x.photo.id === ph.id)) continue;
      if (ph.pieces && ph.pieces.shown.length < ph.pieces.of) continue;
      out.push({ photo: ph, floor: r.floor, label: `${r.tradeIn ? 'Trade-in' : r.name} ${stars(r.floor)}` });
    }
  }
  return out;
}

/** Today's trade-in: vote on it, or put one to the party. The rules are pinned underneath. */
export function TradeCard({ view, pinned = true }: { view: GameView; pinned?: boolean }) {
  const me = view.me;
  const t = view.trade;
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  // the rules stay pinned open until you fold them
  const [rulesOpen, setRulesOpen] = useState(() => localStorage.getItem('bcd-trade-rules') !== '0');
  if (view.mode !== 'lite' || ['lobby', 'volunteer', 'ended'].includes(view.phase)) return null;
  const list = tradeable(view);
  const chosen = list.filter((x) => sel.includes(x.photo.id));
  const tier = chosen.length ? Math.min(TRADE_MAX_TIER, Math.max(...chosen.map((x) => x.floor)) + 1) : 0;
  const myVote = me && t ? (t.yes.includes(view.players.find((p) => p.id === me.id)?.name ?? '') ? 'yes' : t.no.includes(view.players.find((p) => p.id === me.id)?.name ?? '') ? 'no' : null) : null;
  const canVote = !!me && !me.out && t?.status === 'voting';

  return (
    <div className="trade-card">
      {t && t.status === 'voting' && (
        <div className="trade-live">
          <p>
            <b>{t.by}</b> proposes a trade-in: give up <b>{t.labels.join(' and ')}</b> for a brand-new <b className="tier-stars">{stars(t.tier)}</b> photo worth <b>{t.worth} points</b>. The old photos are gone for good.
          </p>
          <div className="trade-tally">
            <span className="good">Yes {t.yes.length}</span> · <span className="bad">No {t.no.length}</span> · needs {t.need} yes
          </div>
          {canVote && (
            <div className="row">
              <button className={`btn small primary ${myVote === 'yes' ? 'on' : ''}`} onClick={() => send({ t: 'tradeVote', yes: true })}>
                Yes, trade
              </button>
              <button className={`btn small ${myVote === 'no' ? 'on' : ''}`} onClick={() => send({ t: 'tradeVote', yes: false })}>
                No, keep them
              </button>
            </div>
          )}
          {(t.yes.length > 0 || t.no.length > 0) && <p className="muted small">Yes: {t.yes.join(', ') || 'nobody'} · No: {t.no.join(', ') || 'nobody'}</p>}
        </div>
      )}
      {t && t.status === 'waiting' && (
        <p className="trade-live">
          Trade agreed! <b>{t.labels.join(' and ')}</b> left the board. Waiting for the host's new <b className="tier-stars">{stars(t.tier)}</b> photo…
        </p>
      )}
      {t && t.status === 'done' && t.round === view.round && (
        <p className="trade-live good">
          Traded! A brand-new <b className="tier-stars">{stars(t.tier)}</b> photo is on the board.
        </p>
      )}
      {t && t.status === 'failed' && t.round === view.round && <p className="trade-live muted">The last trade-in was voted down.</p>}

      {view.canTrade && !picking && (
        <button className="btn small" onClick={() => setPicking(true)}>
          🔁 Propose a trade-in
        </button>
      )}
      {view.canTrade && picking && (
        <div className="trade-pick">
          <p className="small">
            Pick {TRADE_COST} photos to give up{tier ? (
              <>
                . You'd get a new <b className="tier-stars">{stars(tier)}</b> photo{view.tiersFound.includes(tier) ? '' : `, and ${stars(tier)} counts as found`}.
              </>
            ) : (
              '.'
            )}
          </p>
          <div className="trade-thumbs">
            {list.map((x) => (
              <button
                key={x.photo.id}
                className={`trade-thumb ${sel.includes(x.photo.id) ? 'on' : ''}`}
                onClick={() => setSel((s) => (s.includes(x.photo.id) ? s.filter((y) => y !== x.photo.id) : [...s, x.photo.id].slice(-TRADE_COST)))}
                title={x.label}
              >
                <PhotoCard photo={x.photo} />
                <i>{x.label}</i>
              </button>
            ))}
          </div>
          <div className="row">
            <button
              className="btn small primary"
              disabled={sel.length !== TRADE_COST}
              onClick={() => {
                send({ t: 'tradePropose', photoIds: sel });
                setSel([]);
                setPicking(false);
              }}
            >
              Put it to a vote
            </button>
            <button className="btn small ghost" onClick={() => setPicking(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {!view.canTrade && !t && <p className="muted small">Trade-ins open once the guest board holds {TRADE_COST} whole photos below {stars(TRADE_MAX_TIER)}.</p>}
      {pinned && (
        <details
          className="trade-rules"
          open={rulesOpen}
          onToggle={(e) => {
            const v = (e.currentTarget as HTMLDetailsElement).open;
            setRulesOpen(v);
            localStorage.setItem('bcd-trade-rules', v ? '1' : '0');
          }}
        >
          <summary>📌 How trade-ins work</summary>
          <TradeRules />
        </details>
      )}
    </div>
  );
}

/** The host's pop-up when a trade-in passes: add the new photo now (or use a spare, or a placeholder). */
export function HostTradeAsk({ view }: { view: GameView }) {
  const ask = view.host?.tradeAsk;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);
  if (!ask) return null;
  const t = view.trade;
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setErr('');
    try {
      const r = await fetch(`${view.host!.uploadUrl}?trade=${ask.id}`, { method: 'POST', body: f });
      if (!r.ok) setErr((await r.json().catch(() => ({}))).error ?? 'Could not upload that photo.');
    } catch {
      setErr('The connection dropped. Try again.');
    }
    setBusy(false);
  };
  const m = Math.floor(ask.secondsLeft / 60);
  const s = String(ask.secondsLeft % 60).padStart(2, '0');
  return (
    <Modal className="trade-ask">
      <h2>
        Trade-in: add a <span className="tier-stars">{stars(ask.tier)}</span> photo
      </h2>
      <p>
        The party traded in {t?.labels.join(' and ') ?? 'two photos'}. Add a brand-new {stars(ask.tier)} photo for the board now.
      </p>
      <div className="drop-zone" onClick={() => !busy && input.current?.click()}>
        {busy ? 'Uploading…' : `Tap to choose a ${stars(ask.tier)} photo`}
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      {err && <p className="bad small">{err}</p>}
      {ask.spares.length > 0 && (
        <>
          <p className="small">Or use one you uploaded before the party:</p>
          <div className="upload-grid">
            {ask.spares.map((u) => (
              <button key={u.id} className="upload-thumb" onClick={() => send({ t: 'tradeFill', id: ask.id, uploadId: u.id })} title="Use this photo">
                <img src={u.thumb} alt="" />
              </button>
            ))}
          </div>
        </>
      )}
      <div className="row">
        <button className="btn small ghost" onClick={() => send({ t: 'tradeFill', id: ask.id, uploadId: null })}>
          Use a placeholder
        </button>
        <span className="muted small">
          A {ask.spares.length ? 'spare photo' : 'placeholder'} goes in by itself in {m}:{s}.
        </span>
      </div>
    </Modal>
  );
}

/** Players: ask to pause (or resume). Most of the people at the party flips it; the host can too. */
export function PauseVote({ view }: { view: GameView }) {
  const me = view.me;
  if (!me || me.out || ['lobby', 'volunteer', 'ended'].includes(view.phase)) return null;
  const name = view.players.find((p) => p.id === me.id)?.name ?? '';
  const asked = view.pauseVotes.includes(name);
  const n = view.pauseVotes.length;
  const verb = view.paused ? 'Resume' : 'Pause';
  return (
    <button
      className={`btn tiny ${asked ? 'on' : ''} ${n ? 'pause-asked' : ''}`}
      title={`${verb} the game when most of the party asks (${view.pauseNeed} needed). Tap again to take it back.`}
      onClick={() => send({ t: 'pauseVote' })}
    >
      {view.paused ? '▶' : '⏸'} {asked ? `Asked to ${verb.toLowerCase()}` : `Vote to ${verb.toLowerCase()}`}
      {n > 0 ? ` (${n}/${view.pauseNeed})` : ''}
    </button>
  );
}

/** A strip across the top while the game is paused. */
export function PausedBanner({ view }: { view: GameView }) {
  if (!view.paused || ['lobby', 'ended'].includes(view.phase)) return null;
  return (
    <div className="paused-banner" role="status">
      ⏸ Paused {view.pausedBy === 'party' ? 'by a party vote' : 'by the host'}. The clock has stopped.
      {view.you === 'host' ? ' Press Resume timer to play on.' : ` The host, or ${view.pauseNeed} of you voting to resume, can play on.`}
    </div>
  );
}
