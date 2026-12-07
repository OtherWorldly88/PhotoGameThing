import { useState } from 'react';
import { type GameView, type Phase, type RoleId } from '../../shared/types.ts';

/** What each role should do in each beat of a quick-party day. Shown as a small card when the beat starts. */
const TIPS: Partial<Record<Phase, Partial<Record<RoleId | 'any', string>>>> = {
  night: {
    any: 'Tap a door and press 👁 Peek to learn if something is inside and one of its picky keyholes. Or press "Stay for a free key".',
    locksmith: 'Peek at a door you want opened: your light touch also turns one of its keyholes for free, and nobody knows it was you.',
    butler: 'Guard the door closest to opening (tap it, then "Guard this door"), or the photo board. Then peek or stay for a key.',
    lockpicker: 'Find a door that is nearly open and pick it to steal its photos for the Greedy board. Talk it over in the Greedy Chat first.',
  },
  morning: {
    any: 'Tap the door you peeked at and "Tell the table" what you saw, then vote for the door of the day. Doors with ⛓ jammed keyholes can’t open until the tiers below are found. Stuck on a tier? Propose a trade-in on the photo board.',
    lockpicker: 'Blend in: tell the table something, true or not. Steer the vote toward a door you can steal later, or away from one you want left alone.',
    butler: 'Share what you peeked, and keep an eye on doors that are nearly open. Those are the ones to guard tonight.',
  },
  pick: {
    any: 'Turn one key in the door of the day: a shape the party said it needs, or any key for a plain keyhole. Or hold your keys and get an extra one tonight.',
    lockpicker: 'Turning a wrong key or holding wastes the day, but everyone sees who did what. Don’t look too obvious.',
  },
  plan: {
    any: 'Look at who turned what. Someone holding or turning wrong keys? Vote them out at the front door, or vote Nobody. Then get ready for the night.',
    lockpicker: 'Point at someone else, or vote Nobody. If you are shown out, your pocket goes back to the guest board.',
  },
};

const KEY = 'bcd-tips';
export const tipsOn = () => localStorage.getItem(KEY) !== '0';
export const setTipsOn = (v: boolean) => localStorage.setItem(KEY, v ? '1' : '0');

/** A small card at the start of each phase saying what you should do now. Turn tips off from the card or the top bar. */
export function PhaseTip({ view, enabled, onDisable }: { view: GameView; enabled: boolean; onDisable: () => void }) {
  const me = view.me;
  const id = `${view.code}-${view.round}-${view.phase}`;
  const [closed, setClosed] = useState<string | null>(null);
  const done = view.players.find((p) => p.id === me?.id)?.ready || (view.phase === 'night' && !!me?.night) || (view.phase === 'pick' && !!me && !!view.turned[me.id]);
  if (!enabled || view.mode !== 'lite' || !me || me.out || !me.role || closed === id || done) return null;
  const tips = TIPS[view.phase];
  if (!tips) return null;
  const text = tips[me.role] ?? tips.any;
  if (!text) return null;
  return (
    <div className="phase-tip" role="status" key={id}>
      <b>Your move{me.role !== 'guest' ? ` (${me.role === 'lockpicker' ? 'Lockpicker' : me.role === 'butler' ? 'Butler' : me.role === 'locksmith' ? 'Locksmith' : me.role})` : ''}</b>
      <p>{text}</p>
      <div className="row">
        <button className="btn tiny primary" onClick={() => setClosed(id)}>
          Got it
        </button>
        <button className="btn tiny ghost" onClick={onDisable}>
          Turn tips off
        </button>
      </div>
    </div>
  );
}
