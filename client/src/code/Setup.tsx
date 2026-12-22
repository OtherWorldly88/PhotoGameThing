import { useMemo, useRef, useState } from 'react';
import { CHARTS, CHART_IDS, LETTERS, MAX_ROUNDS, MIN_ROUNDS, slotsOf, type CodeSettings, type CodeView } from '../../../shared/code.ts';
import { Panel } from '../ui.tsx';
import { send } from './net.ts';
import { Picker, pick, type Draft } from './Picker.tsx';

/** The code holder's side of the lobby: which charts, the code itself, the photo, and how hard it is. */
export function Setup({ view }: { view: CodeView }) {
  const s = view.settings;
  const slots = useMemo(() => slotsOf(s), [s]);
  // letters are kept by chart, so adding or dropping a chart never loses the rest of the code
  const [picked, setPicked] = useState<Record<string, string | null>>({});
  const id = (i: number) => `${slots[i].chart}${slots[i].n}`;
  const draft: Draft = slots.map((_, i) => picked[id(i)] ?? null);
  const setDraft = (d: Draft) => setPicked({ ...picked, ...Object.fromEntries(d.map((l, i) => [id(i), l])) });
  const set = (settings: Partial<CodeSettings>) => send({ t: 'setup', settings });
  const others = view.members.filter((m) => !m.keeper && m.connected).length;
  const full = draft.every(Boolean);
  const rounds = s.rounds ?? view.suggested;

  return (
    <>
      <Panel title="1. Choose your code">
        <div className="row wrap">
          {CHART_IDS.map((c) => (
            <button
              key={c}
              className={`btn small ${s.charts.includes(c) ? 'on' : ''}`}
              aria-pressed={s.charts.includes(c)}
              onClick={() => set({ charts: s.charts.includes(c) ? s.charts.filter((x) => x !== c) : [...s.charts, c] })}
            >
              {CHARTS[c].name}
            </button>
          ))}
          <label className="check">
            <input type="checkbox" checked={s.fourth} onChange={(e) => set({ fourth: e.target.checked })} />
            Use the optional 4th letter
          </label>
        </div>
        <Picker key={slots.length + s.charts.join()} slots={slots} draft={draft} onChange={setDraft} />
        <div className="row wrap">
          <button className="btn small" onClick={() => setDraft(draft.map((l) => l ?? pick([...LETTERS])))} disabled={full}>
            Fill the rest at random
          </button>
          <button className="btn small ghost" onClick={() => setDraft(draft.map(() => null))} disabled={draft.every((l) => !l)}>
            Clear
          </button>
        </div>
        <p className="small muted">Nobody sees your code until they crack it or you show it.</p>
      </Panel>
      <PhotoStep view={view} />
      <Panel title="3. How hard?">
        <div className="cc-choice" role="radiogroup" aria-label="Clues">
          <button role="radio" aria-checked={s.clues === 'exact'} className={s.clues === 'exact' ? 'on' : ''} onClick={() => set({ clues: 'exact' })}>
            <b>Right letters only</b>
            <span>Each round shows which letters are correct. Best with 3 or more guessing.</span>
          </button>
          <button role="radio" aria-checked={s.clues === 'warm'} className={s.clues === 'warm' ? 'on' : ''} onClick={() => set({ clues: 'warm' })}>
            <b>Row and column hints too</b>
            <span>Also shows when a letter is in the right row or column of its chart. Best with 1 or 2 guessing.</span>
          </button>
        </div>
        <div className="row wrap">
          <span>Rounds</span>
          <button className="btn small" aria-label="Fewer rounds" disabled={rounds <= MIN_ROUNDS} onClick={() => set({ rounds: rounds - 1 })}>
            −
          </button>
          <b className="cc-num">{rounds}</b>
          <button className="btn small" aria-label="More rounds" disabled={rounds >= MAX_ROUNDS} onClick={() => set({ rounds: rounds + 1 })}>
            +
          </button>
          {s.rounds === null ? (
            <span className="small muted">Suggested for {Math.max(1, others)} guessing. It changes as people join.</span>
          ) : (
            <button className="btn tiny ghost" onClick={() => set({ rounds: null })}>
              Use the suggested {view.suggested}
            </button>
          )}
        </div>
      </Panel>
      <div className="cc-go">
        <button className="btn primary big" disabled={!full || !others} onClick={() => send({ t: 'start', secret: draft.join('') })}>
          Start the game
        </button>
        <span>{!full ? `${draft.filter((l) => !l).length} letters still to pick.` : !others ? `Send the invite link. Room ${view.code} is waiting for players.` : `${others} ready to guess.`}</span>
      </div>
    </>
  );
}

function PhotoStep({ view }: { view: CodeView }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const upload = async (f: File | undefined) => {
    if (!f || !view.uploadUrl) return;
    setBusy(true);
    setError('');
    try {
      const r = await fetch(`${view.uploadUrl}?ok=1`, { method: 'POST', body: f });
      if (!r.ok) setError((await r.json().catch(() => ({}))).error ?? 'That did not upload. Try again.');
    } catch {
      setError('The connection dropped. Try again.');
    }
    setBusy(false);
  };
  return (
    <Panel title="2. Add a photo prize (optional)">
      {view.myPhoto ? (
        <div className="cc-mine">
          <img src={view.myPhoto} alt="Your prize photo" />
          <div>
            <p>If the room cracks your code, everyone guessing gets this photo. Until then they only see a blur.</p>
            <label className="check">
              <input type="checkbox" checked={view.settings.tease} onChange={(e) => send({ t: 'setup', settings: { tease: e.target.checked } })} />
              Ease the blur a little as they find letters
            </label>
            <button className="btn small" onClick={() => send({ t: 'removePhoto' })}>
              Remove photo
            </button>
          </div>
        </div>
      ) : (
        <>
          <label className="check">
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
            It's my photo, and everyone in it is 18 or over and happy for this room to see it.
          </label>
          <button className="btn" disabled={!ok || busy} onClick={() => input.current?.click()}>
            {busy ? 'Uploading…' : 'Choose a photo'}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <p className="small muted">Kept only while this room is open. Each winner's copy has their name across it, and you can take it back. A screenshot can't be blocked.</p>
        </>
      )}
      {error && <p className="bad">{error}</p>}
    </Panel>
  );
}
