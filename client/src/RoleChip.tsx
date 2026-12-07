import { useEffect, useState } from 'react';
import { ROLES, isGreedy, type GameView } from '../../shared/types.ts';
import { actionsFor } from './Actions.tsx';
import { LITE_HOWTO } from './Lite.tsx';
import { tipFor } from './Tips.tsx';
import { art } from './ui.tsx';

/**
 * Your role, in the top-right corner of every screen. Tap it to open a box with what you can do right now, a "Show me"
 * button that takes you to the place, and the full rules. It glows when a new phase gives you something new to do.
 */
export function RoleChip({ view, onShowMe, onTour }: { view: GameView; onShowMe: () => void; onTour: () => void }) {
  const me = view.me;
  const [open, setOpen] = useState(false);
  const phaseId = `${view.round}-${view.phase}`;
  const [seen, setSeen] = useState(phaseId);
  useEffect(() => {
    const on = () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setOpen(true);
    };
    window.addEventListener('bcd-role', on);
    return () => window.removeEventListener('bcd-role', on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);
  if (!me?.role) return null;
  const role = ROLES[me.role];
  const greedy = role.side !== 'party';
  const fresh = seen !== phaseId && !me.out && view.phase !== 'ended';
  const tip = tipFor(view);
  const main = actionsFor(view).filter((a) => !a.optional);
  const rules = view.mode === 'lite' ? LITE_HOWTO[me.role] : null;
  const toggle = () => {
    setOpen(!open);
    setSeen(phaseId);
  };
  return (
    <>
      <button className={`role-chip ${greedy ? 'greedy' : ''} ${fresh ? 'fresh' : ''} ${open ? 'open' : ''}`} onClick={toggle} aria-expanded={open} title="Your role: tap to see what you can do">
        {greedy ? <img src={art(isGreedy(me.role) ? 'thief_purple' : 'thief_green')} alt="" /> : <span className="role-chip-star">★</span>}
        <span>
          <i>Your role</i>
          <b>{role.name}</b>
        </span>
        <span className="role-chip-arrow">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <>
          <div className="role-pop-back" onClick={() => setOpen(false)} />
          <div className={`role-pop ${greedy ? 'greedy' : ''}`} role="dialog" aria-label="Your role">
            <div className="role-pop-head">
              <b>
                You are {/^[aeiou]/i.test(role.name) ? 'an' : 'a'} {role.name}
              </b>
              <button className="modal-x" onClick={() => setOpen(false)} aria-label="Close">
                ×
              </button>
            </div>
            <p className="small muted">{role.blurb}</p>
            {me.partners.length > 0 && <p className="small">Your fellow Greedies: {me.partners.map((id) => view.players.find((p) => p.id === id)?.name).join(', ')}</p>}
            {me.out ? (
              <p className="bad small">You were shown out. You're on the front porch and can still browse the photo board.</p>
            ) : (
              <>
                <h4>What you can do now</h4>
                {tip && <p className="role-pop-tip">{tip}</p>}
                {main.length > 0 && (
                  <ul className="act-list">
                    {main.map((a, i) => (
                      <li key={i} className={`${a.done ? 'done' : ''} ${a.off ? 'off' : ''}`}>
                        <span className="act-mark">{a.done ? '✓' : a.off ? '–' : '•'}</span>
                        <span>
                          {a.text}
                          {a.off && !a.done && <em> ({a.off})</em>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="row wrap role-pop-btns">
                  <button
                    className="btn primary"
                    onClick={() => {
                      setOpen(false);
                      onShowMe();
                    }}
                  >
                    Show me
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      setOpen(false);
                      onTour();
                    }}
                  >
                    Replay the walkthrough
                  </button>
                </div>
              </>
            )}
            {rules && (
              <details className="role-pop-rules">
                <summary>Full rules for your role</summary>
                <ul className="role-howto small">
                  {rules.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </>
      )}
    </>
  );
}
