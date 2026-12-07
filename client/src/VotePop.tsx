import { useState } from 'react';
import type { GameView } from '../../shared/types.ts';

type Vote = { kind: string; key: string; title: string; text: string; target: string; button?: string };

/** The vote this player still owes right now, if any. */
function currentVote(view: GameView): Vote | null {
  const me = view.me;
  if (!me || !me.role || me.out) return null;
  const lite = view.mode === 'lite';
  const myName = view.players.find((p) => p.id === me.id)?.name ?? '';
  if (view.trade?.status === 'voting' && !view.trade.yes.includes(myName) && !view.trade.no.includes(myName) && view.trade.by !== myName)
    return {
      kind: 'trade',
      key: `trade-${view.trade.id}`,
      title: 'Vote: a trade-in',
      text: `${view.trade.by} wants to trade photos off the board for a new one a tier up. Vote yes or no on the photo board.`,
      target: '.trade-card',
    };
  if (((lite && view.phase === 'morning') || (!lite && view.phase === 'pick')) && !me.pickVote)
    return {
      kind: 'pick',
      key: `pick-${view.round}`,
      title: lite ? 'Vote: the door of the day' : "Vote: tonight's door",
      text: 'The whole party tries one door together. Say in the chat what you peeked, then vote in the list, or tap a door in the house and vote there.',
      target: '.vote-board',
    };
  if (lite && view.phase === 'pick' && !view.turned[me.id])
    return {
      kind: 'turn',
      key: `turn-${view.round}`,
      title: 'Your turn: use a key',
      text: me.hand.length
        ? `The door of the day is chosen. ${(view.settings.keysPerDay ?? 1) > 1 ? `Turn up to ${view.settings.keysPerDay} of your keys in its lock` : 'Pick one of your keys to turn in its lock'}, or hold your keys and find an extra one tonight. This is the one moment each day when keys are used.`
        : 'The door of the day is chosen, but your pockets are empty. Press "Hold my keys" and you will find one tonight.',
      target: '.room-actions',
      button: 'Show me my keys',
    };
  if (view.phase === 'plan' && !me.doorVote)
    return {
      kind: 'door',
      key: `door-${view.round}`,
      title: 'Vote: show someone out?',
      text: 'Think someone is a Greedy? Vote to show them out at the front door, or vote Nobody. Most votes decides.',
      target: '.vote-board',
    };
  return null;
}

/** Scroll to the place where the vote is cast and make it glow for a few seconds. */
export function pointAt(selector: string) {
  const el = [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.getBoundingClientRect().width > 0);
  if (!el) return;
  el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  el.classList.add('vote-flash');
  setTimeout(() => el.classList.remove('vote-flash'), 5000);
}

/** A pop-up whenever a vote opens: what it is, and a button that takes you to where you vote. */
// "Got it" is for good: that kind of pop-up never opens again in this browser. "Show me" only closes this one.
const LEARNED = 'bcd-pop-learned';
const learned = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(LEARNED) ?? '[]');
  } catch {
    return [];
  }
};

/** A pop-up whenever a vote opens: what it is, and a button that takes you to where you vote. */
export function VotePop({ view }: { view: GameView }) {
  const [seen, setSeen] = useState<string[]>([]);
  const [known, setKnown] = useState<string[]>(learned);
  const v = currentVote(view);
  if (!v || seen.includes(v.key) || known.includes(v.kind)) return null;
  const close = () => setSeen((s) => [...s, v.key]);
  const gotIt = () => {
    const next = [...new Set([...learned(), v.kind])];
    localStorage.setItem(LEARNED, JSON.stringify(next));
    setKnown(next);
  };
  return (
    <div className="vote-pop" role="dialog" aria-label={v.title}>
      <b>🗳 {v.title}</b>
      <p>{v.text}</p>
      <div className="row">
        <button
          className="btn primary"
          onClick={() => {
            close();
            setTimeout(() => pointAt(v.target), 50);
          }}
        >
          {v.button ?? 'Show me where to vote'}
        </button>
        <button className="btn ghost" onClick={gotIt} title="Don't show this kind of pop-up again">
          Got it
        </button>
      </div>
    </div>
  );
}
