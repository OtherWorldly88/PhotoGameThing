import { useRef, useState } from 'react';
import { LITE_MAX_PER_TIER, MAX_UPLOADS, type GameView } from '../../shared/types.ts';
import { send } from './net.ts';
import { Panel } from './ui.tsx';

const stars = (f: number) => '★'.repeat(f);

/**
 * The host's own photos. Pick a tier, then drop photos in (or tap to choose). Each tier's photos are hidden on that
 * floor of the house; move a photo to another tier or remove it any time before the party starts.
 */
export function PhotoUploads({ view }: { view: GameView }) {
  const host = view.host!;
  const [tier, setTier] = useState(1);
  const [busy, setBusy] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const tiers = view.settings.tiers;
  const lite = view.settings.mode === 'lite';

  const upload = async (files: FileList | File[]) => {
    const list = [...files].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|gif|avif)$/i.test(f.name));
    if (!list.length) return;
    setErrors([]);
    setBusy((b) => b + list.length);
    for (const f of list) {
      try {
        const r = await fetch(`${host.uploadUrl}?tier=${tier}`, { method: 'POST', body: f });
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          setErrors((e) => [...e, `${f.name}: ${j.error ?? 'could not upload'}`]);
        }
      } catch {
        setErrors((e) => [...e, `${f.name}: the connection dropped`]);
      }
      setBusy((b) => b - 1);
    }
  };

  return (
    <Panel title={`Your photos (${host.uploads.length})`} className="uploads">
      <p className="muted small">
        Each tier is a floor of the house: ★ is the tamest, ★★★★★★ the master bedroom. Photos stay in this party's memory only and are gone when it ends.
      </p>
      <div className="tier-pick" role="radiogroup" aria-label="Tier for new photos">
        {[1, 2, 3, 4, 5, 6].map((f) => (
          <button key={f} role="radio" aria-checked={tier === f} className={`btn tiny ${tier === f ? 'on primary' : ''}`} onClick={() => setTier(f)} title={tiers[f - 1]}>
            {stars(f)}
          </button>
        ))}
      </div>
      <div
        className={`drop-zone ${over ? 'over' : ''}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          upload(e.dataTransfer.files);
        }}
      >
        <b>{busy ? `Uploading ${busy}…` : `Drop photos here, or tap to choose`}</b>
        <span className="small">They go into tier {stars(tier)} ({tiers[tier - 1]})</span>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) upload(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      {errors.map((e, i) => (
        <p key={i} className="small upload-err">
          {e}
        </p>
      ))}
      {[6, 5, 4, 3, 2, 1].map((f) => {
        const mine = host.uploads.filter((u) => u.tier === f);
        const cap = lite && f < 6 ? LITE_MAX_PER_TIER : 10;
        return (
          <div key={f} className="upload-tier">
            <div className="upload-tier-head">
              <b>{stars(f)}</b> <span className="muted small">{tiers[f - 1]}</span>
              <span className="grow" />
              <span className="small muted">{mine.length ? `${mine.length} photo${mine.length === 1 ? '' : 's'}` : 'a placeholder fills this floor'}</span>
            </div>
            {mine.length > cap && <p className="small upload-err">Only {cap} fit on this floor; the rest sit this party out.</p>}
            <div className="upload-grid">
              {mine.map((u) => (
                <div key={u.id} className="upload-item">
                  <img src={u.thumb} alt="" />
                  <select value={u.tier} onChange={(e) => send({ t: 'uploadTier', id: u.id, tier: Number(e.target.value) })} aria-label="Move to tier">
                    {[1, 2, 3, 4, 5, 6].map((t) => (
                      <option key={t} value={t}>
                        {stars(t)}
                      </option>
                    ))}
                  </select>
                  <button className="btn tiny ghost" onClick={() => send({ t: 'uploadRemove', id: u.id })} aria-label="Remove photo">
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <p className="muted small">
        The house is built around your photos: one door per photo on each floor{lite ? ', floors ★★★★ and ★★★★★ cut one photo in half behind two doors,' : ''} plus empty doors. Up to {MAX_UPLOADS} photos.
      </p>
    </Panel>
  );
}
