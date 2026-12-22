import { useEffect, useMemo, useRef, useState } from 'react';
import { CHART_IDS, CHARTS, describe, gridOf, LETTERS, MAX_ROUNDS, MIN_ROUNDS, readChartCode, slotsOf, TIMERS, type CodeSettings, type CodeView, TRACK_NAMES, TRACKS, type Track } from '../../../shared/code.ts';
import { AllowWord } from './Room.tsx';
import { auditionMusic } from './sound.ts';
import { Modal, Panel } from '../ui.tsx';
import { send } from './net.ts';
import { cutOut, cutOutProblem, toPng } from './cutout.ts';
import { DrawShape } from './DrawShape.tsx';
import { Figure } from './Figure.tsx';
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
  const [word, setWord] = useState('');
  const [hearing, setHearing] = useState(false);
  useEffect(() => {
    auditionMusic(hearing, s.music);
    return () => auditionMusic(false, s.music);
  }, [hearing]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pasted, setPasted] = useState('');
  const [pasteNote, setPasteNote] = useState<{ ok: boolean; text: string } | null>(null);
  const paste = (text: string) => {
    setPasted(text);
    if (!text.trim()) return setPasteNote(null);
    const got = readChartCode(text, s.charts);
    if (typeof got === 'string') return setPasteNote({ ok: false, text: got });
    const charts = CHART_IDS.filter((c) => got.letters[c]);
    setPicked({ ...picked, ...Object.fromEntries(charts.flatMap((c) => got.letters[c]!.map((l, n) => [`${c}${n}`, l]))) });
    // a code copied without any 4th letters is complete as it is
    set({ charts, fourth: charts.some((c) => got.letters[c]![3]) });
    const sided = got.sided.map((c) => CHARTS[c].name).join(' and ');
    setPasteNote({ ok: true, text: `Filled in ${charts.map((c) => CHARTS[c].name).join(', ')}.${sided ? ` Left and right differ for ${sided}, so the left side was used.` : ''}` });
  };
  const [charts, setCharts] = useState(false);
  // what is picked so far, in the chart page's own wording, so the pop-up opens on it
  const soFar = () => {
    const parts = CHART_IDS.filter((c) => s.charts.includes(c)).map((c) => [c, [0, 1, 2, 3].map((n) => picked[`${c}${n}`] ?? null)] as const).filter(([, l]) => l.some(Boolean));
    return parts.length ? `A | ${parts.map(([c, l]) => `${CHARTS[c].name} ${l.slice(0, 3).map((x) => x ?? '–').join('')}${l[3] ?? ''}`).join(' | ')}` : '';
  };
  const rounds = s.rounds ?? view.suggested;

  return (
    <>
      <Panel title="1. Choose the code">
        <div className="cc-choice three" role="radiogroup" aria-label="Whose code">
          <button role="radio" aria-checked={!s.mystery} className={s.mystery ? '' : 'on'} onClick={() => set({ mystery: false, ownWord: false })}>
            <b>My own code</b>
            <span>You pick it and the room guesses it. You watch and run the game.</span>
          </button>
          <button role="radio" aria-checked={s.mystery && !s.ownWord} className={s.mystery && !s.ownWord ? 'on' : ''} onClick={() => set({ mystery: true, ownWord: false })}>
            <b>Guess a random word</b>
            <span>The computer picks a secret 5-letter word. Nobody knows it, so you guess along with the room.</span>
          </button>
          <button role="radio" aria-checked={s.mystery && s.ownWord} className={s.mystery && s.ownWord ? 'on' : ''} onClick={() => set({ mystery: true, ownWord: true })}>
            <b>Guess my word</b>
            <span>You type a secret 5-letter word and the room guesses it. You watch and run the game.</span>
          </button>
        </div>
        {!s.mystery && (
        <label className="field">
          Paste a code from the chart page, or pick squares below
          <input value={pasted} onChange={(e) => paste(e.target.value)} placeholder="A | Body HCMG | Breast HKNC" maxLength={200} autoComplete="off" spellCheck={false} />
        </label>
        )}
        {!s.mystery && (
          <div className="row wrap">
            <button className="btn small" onClick={() => setCharts(true)}>
              Open the body charts
            </button>
            <span className="small muted">Bigger pictures and a preview of the whole body. "Send to the game" fills in your code here.</span>
          </div>
        )}
        {charts && (
          <ChartPopup
            code={soFar()}
            onCode={(text) => {
              paste(text);
              setCharts(false);
            }}
            onClose={() => setCharts(false)}
          />
        )}
        {!s.mystery && pasteNote && (
          <p className={`small ${pasteNote.ok ? '' : 'bad'}`} role="status">
            {pasteNote.text}
          </p>
        )}
        {!s.mystery && (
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
        )}
        {s.mystery && s.ownWord && (
          <label className="field">
            Your secret word
            <input className="cc-word" value={word} onChange={(e) => setWord(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5))} placeholder="5 letters" autoComplete="off" spellCheck={false} aria-describedby="cc-word-note" />
            <span id="cc-word-note" className="small muted">
              Any 5 letters will do, so slang and names work too. Nobody sees it until the room gets it or you show it.
            </span>
          </label>
        )}
        {s.mystery && !s.ownWord && <p>The word is picked when you press Start. It stays hidden from everyone, you included, until the room gets it or you show it.</p>}
        {!s.mystery && <Picker key={slots.length + s.charts.join()} slots={slots} draft={draft} onChange={setDraft} />}
        {!s.mystery && (
        <div className="row wrap">
          <button className="btn small" onClick={() => setDraft(draft.map((l) => l ?? pick([...LETTERS])))} disabled={full}>
            Fill the rest at random
          </button>
          <button className="btn small ghost" onClick={() => setDraft(draft.map(() => null))} disabled={draft.every((l) => !l)}>
            Clear
          </button>
        </div>
        )}
        {!s.mystery && s.charts.includes('body') && (
          <div className="cc-figure-row">
            <Figure letters={draft.slice(0, s.fourth ? 4 : 3)} />
            <ul className="cc-reads small" aria-label="What the figure shows">
              {slots.slice(0, s.fourth ? 4 : 3).map((slot, i) => (
                <li key={i}>
                  <b>{draft[i] ?? '?'}</b> {draft[i] ? describe(slot, draft[i]!) : `${gridOf(slot).title}: not picked yet, drawn as average`}
                </li>
              ))}
            </ul>
            <p className="small muted">
              The figure your Body letters make.{s.charts.length > 1 ? " Letters from other charts aren't drawn." : ''} Only you see it, unless you choose it as the clue in step 3.
            </p>
          </div>
        )}
        {!s.mystery && <p className="small muted">Nobody sees your code until they crack it or you show it.</p>}
      </Panel>
      <PhotoStep view={view} />
      {!s.mystery && <ClueStep view={view} body={draft.slice(0, s.fourth ? 4 : 3)} />}
      <Panel title={s.mystery ? "3. How hard?" : "4. How hard?"}>
        {s.mystery ? (
          <p>Green is a right letter, yellow is a letter in the word but in another place, and grey is not in the word.</p>
        ) : (
        <div className="cc-choice" role="radiogroup" aria-label="Clues">
          <button role="radio" aria-checked={s.clues === 'steps'} className={s.clues === 'steps' ? 'on' : ''} onClick={() => set({ clues: 'steps' })}>
            <b>Warmer or colder</b>
            <span>Each wrong letter also shows how many squares away the right one is on its chart. Best for most games.</span>
          </button>
          <button role="radio" aria-checked={s.clues === 'exact'} className={s.clues === 'exact' ? 'on' : ''} onClick={() => set({ clues: 'exact' })}>
            <b>No extra hints</b>
            <span>Only green for a right letter and yellow for a letter that belongs in another place. A long game.</span>
          </button>
          <button role="radio" aria-checked={s.clues === 'warm'} className={s.clues === 'warm' ? 'on' : ''} onClick={() => set({ clues: 'warm' })}>
            <b>Row and column hints</b>
            <span>Also shows when a wrong letter is in the right row or column of its chart, but not how far.</span>
          </button>
        </div>
        )}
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
            <span className="small muted">Suggested for these clues.</span>
          ) : (
            <button className="btn tiny ghost" onClick={() => set({ rounds: null })}>
              Use the suggested {view.suggested}
            </button>
          )}
        </div>
        {s.mystery && <AllowWord view={view} />}
        <label className="field inline">
          Time to vote each round
          <select value={s.timer} onChange={(e) => set({ timer: Number(e.target.value) })}>
            {TIMERS.map((t) => (
              <option key={t} value={t}>
                {t === 0 ? 'No timer' : t < 60 || t % 60 ? `${t} seconds` : `${t / 60} minute${t === 60 ? '' : 's'}`}
              </option>
            ))}
          </select>
        </label>
      </Panel>
      <Panel title={s.mystery ? '4. Music' : '5. Music'}>
        <p className="small muted">Plays for everyone while they guess. Press Listen to hear it first.</p>
        <label className="field inline">
          Song
          <select value={s.music} onChange={(e) => { set({ music: e.target.value as Track }); if (hearing) auditionMusic(true, e.target.value as Track); }}>
            {TRACKS.map((t) => (
              <option key={t} value={t}>
                {TRACK_NAMES[t]}
              </option>
            ))}
          </select>
          <button type="button" className="btn small" aria-pressed={hearing} onClick={() => setHearing(!hearing)}>
            {hearing ? 'Stop' : 'Listen'}
          </button>
        </label>
      </Panel>
      <div className="cc-go">
        <button className="btn primary big" disabled={(s.mystery ? s.ownWord && word.length !== 5 : !full) || !others} onClick={() => send({ t: 'start', secret: s.mystery ? (s.ownWord ? word : '') : draft.join('') })}>
          Start the game
        </button>
        <span>{s.mystery && s.ownWord && word.length !== 5 ? 'Type your 5-letter word.' : !full && !s.mystery ? `${draft.filter((l) => !l).length} letters still to pick.` : !others ? `Send the invite link. Room ${view.code} is waiting for players.` : `${others} ready to guess.`}</span>
      </div>
    </>
  );
}

/** Where to save an outline of this photo. The photo's id goes along, so a late one can't land on a newer photo. */
const outlineUrl = (view: CodeView) => `${view.uploadUrl}?outline=${view.drawOn?.match(/(p[a-f0-9]+)\.webp/)?.[1]}`;

/** Gives the black and white cover a proper outline of the person, once for each photo. */
function useOutline(view: CodeView) {
  const [state, setState] = useState<{ for: string; text: string; busy: boolean } | null>(null);
  const [tries, setTries] = useState(0);
  const photo = view.settings.cover === 'silhouette' && !view.outlined ? view.drawOn : null;
  const saveTo = outlineUrl(view);
  useEffect(() => {
    if (!photo) return;
    let current = true;
    const say = (text: string, busy: boolean) => current && setState({ for: photo, text, busy });
    say('Finding the outline…', true);
    (async () => {
      try {
        const shape = await cutOut(photo, (n) => say(`Getting the outline tool, first time only: ${Math.round(n * 100)}%`, true));
        if (!current) return; // drawn by hand in the meantime, or a different photo
        const r = await fetch(saveTo, { method: 'POST', body: await toPng(shape) });
        if (!r.ok) throw new Error('not saved');
      } catch (e) {
        console.error(e);
        say(`${cutOutProblem(e)} The room sees a blur unless you draw the silhouette yourself.`, false);
      }
    })();
    return () => {
      current = false;
    };
  }, [photo, saveTo, tries]);
  const now = photo && state?.for === photo ? state : null;
  return { text: now?.text, busy: !!now?.busy, failed: !!now && !now.busy, retry: () => setTries(tries + 1) };
}

function PhotoStep({ view }: { view: CodeView }) {
  const outline = useOutline(view);
  const [drawing, setDrawing] = useState(false);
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
          <div className="cc-previews">
            <figure>
              <img src={view.myPhoto} alt="Your prize photo" />
              <figcaption>{view.animated ? 'Your animation (first frame)' : 'Your photo'}</figcaption>
            </figure>
            {view.teaser && (
              <figure>
                {outline.busy ? <div className="cc-finding">{outline.text}</div> : <img src={view.teaser} alt="What the room sees at the start" />}
                <figcaption>What the room sees at first</figcaption>
              </figure>
            )}
          </div>
          <div>
            {view.animated && <p className="small">This one is animated. Winners see it move when they open it, unless you give the blurred version, which is a still picture.</p>}
            <p>If the room {view.settings.mystery ? 'gets the word' : 'cracks the code'}, everyone guessing wins:</p>
            <div className="row wrap" role="radiogroup" aria-label="What the winners get">
              {(['clear', 'blurred'] as const).map((r) => (
                <button key={r} role="radio" aria-checked={view.settings.reward === r} className={`btn small ${view.settings.reward === r ? 'on' : ''}`} onClick={() => send({ t: 'setup', settings: { reward: r } })}>
                  {r === 'clear' ? 'The actual photo' : 'Only a blurred version'}
                </button>
              ))}
            </div>
            <p>Until then they see:</p>
            <div className="row wrap" role="radiogroup" aria-label="How the photo looks until it is won">
              {(['blur', 'silhouette'] as const).map((c) => (
                <button key={c} role="radio" aria-checked={view.settings.cover === c} className={`btn small ${view.settings.cover === c ? 'on' : ''}`} onClick={() => send({ t: 'setup', settings: { cover: c } })}>
                  {c === 'blur' ? 'A blur' : 'A black and white silhouette'}
                </button>
              ))}
            </div>
            {view.settings.cover === 'silhouette' ? (
              <>
                {outline.failed && <p className="bad">{outline.text}</p>}
                <div className="row wrap">
                  <button className="btn small" disabled={!view.drawOn} onClick={() => setDrawing(true)}>
                    Draw or fix the silhouette myself
                  </button>
                  {outline.failed && (
                    <button className="btn small ghost" onClick={outline.retry}>
                      Try again
                    </button>
                  )}
                </div>
              </>
            ) : (
              <label className="check">
                <input type="checkbox" checked={view.settings.tease} onChange={(e) => send({ t: 'setup', settings: { tease: e.target.checked } })} />
                Make the blur a little weaker each time they find more letters. It never gets fully clear.
              </label>
            )}
            <button className="btn small" onClick={() => send({ t: 'removePhoto' })}>
              Remove photo
            </button>
          </div>
          {drawing && view.drawOn && <DrawShape use="cover" photo={view.drawOn} saveTo={outlineUrl(view)} onClose={() => setDrawing(false)} />}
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
            accept="image/*,.gif,.webp"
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

/** One silhouette can go to the room as a clue: the figure from the Body letters, or one drawn over the photo. */
function ClueStep({ view, body }: { view: CodeView; body: Draft }) {
  const [drawing, setDrawing] = useState(false);
  const { clue, charts } = view.settings;
  const hasBody = charts.includes('body');
  const choices = [
    ['none', 'No clue', 'They only have the hints from each round.'],
    ['figure', 'Made from your code', 'A figure built from your Body letters.'],
    ['drawn', 'Draw your own', 'Draw the shape over your photo, or have it traced and fix it.'],
  ] as const;
  return (
    <Panel title="3. Give them a silhouette clue (optional)">
      <div className="cc-choice three" role="radiogroup" aria-label="Silhouette clue">
        {choices.map(([id, name, note]) => (
          <button key={id} role="radio" aria-checked={clue === id} className={clue === id ? 'on' : ''} onClick={() => send({ t: 'setup', settings: { clue: id } })}>
            <b>{name}</b>
            <span>{note}</span>
          </button>
        ))}
      </div>
      {clue === 'figure' &&
        (hasBody ? (
          <div className="cc-figure-row">
            <Figure letters={body} />
            <p className="small muted">The room sees this shape from the first round, but not the letters.</p>
          </div>
        ) : (
          <p className="bad">This one needs the Body chart. Turn Body on in step 1, or draw your own.</p>
        ))}
      {clue === 'drawn' &&
        (view.drawOn ? (
          <div className="cc-figure-row">
            {view.drawnClue && <img className="cc-drawn" src={view.drawnClue} alt="The clue you drew" />}
            <div>
              <p className="small muted">{view.drawnClue ? 'The room sees this shape from the first round. The photo itself stays hidden.' : 'Nothing drawn yet, so the room gets no clue.'}</p>
              <div className="row wrap">
                <button className="btn small" onClick={() => setDrawing(true)}>
                  {view.drawnClue ? 'Draw it again' : 'Draw it now'}
                </button>
                {view.drawnClue && (
                  <button className="btn small ghost" onClick={() => send({ t: 'dropDrawing' })}>
                    Erase it
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="bad">Add a photo in step 2 first, so you have something to draw over.</p>
        ))}
      {drawing && view.drawOn && view.uploadUrl && <DrawShape photo={view.drawOn} use="clue" saveTo={`${view.uploadUrl}?drawing=1`} onClose={() => setDrawing(false)} />}
    </Panel>
  );
}

/** The chart page in a pop-up. It opens on the code picked so far and sends the finished one back. */
function ChartPopup({ code, onCode, onClose }: { code: string; onCode: (text: string) => void; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const live = useRef({ code, onCode });
  live.current.onCode = onCode;
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === 'chart-ready' && live.current.code) frame.current?.contentWindow?.postMessage({ type: 'chart-show', code: live.current.code }, location.origin);
      if (e.data?.type === 'chart-code' && typeof e.data.code === 'string') live.current.onCode(e.data.code);
    };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  }, []);
  return (
    <Modal onClose={onClose} wide className="cc-charts">
      <h3>Body charts</h3>
      <p className="small muted">Pick your squares, then press "Send to the game" next to your full code. Only you see this.</p>
      <iframe ref={frame} src="/charts.html" title="Anatomy code charts" />
    </Modal>
  );
}
