import { LIFT_PICKS, ROLES, type GameView } from '../../shared/types.ts';
import { Panel } from './ui.tsx';

type Action = { text: string; done?: boolean; optional?: boolean; off?: string };

const PHASE_NAME: Record<string, string> = { night: 'tonight', morning: 'this morning', talk: 'now', pick: 'at the door', bowl: 'at the door', plan: 'before nightfall' };

/** Everything this player's role can do in the current phase, with a tick on what they have already done. */
export function actionsFor(view: GameView): Action[] {
  const me = view.me;
  if (!me || !me.role) return [];
  const lite = view.mode === 'lite';
  const ph = view.phase;
  const role = me.role;
  const out: Action[] = [];
  if (me.out) {
    if (ph === 'ended') return [];
    out.push({ text: 'You were shown out. Talk on the Front porch tab of the chat.', optional: true });
    if (ph !== 'night') out.push({ text: 'Say one parting line a day in the party chat.', done: me.partingLeft <= 0, optional: true });
    out.push({ text: 'Open any photo on the board and leave a comment.', optional: true });
    return out;
  }
  const trade = view.trade?.status === 'voting' ? 'Vote yes or no on the trade-in, on the photo board.' : view.canTrade ? 'Propose a trade-in on the photo board: 2 photos for a new one a tier up.' : null;
  if (ph === 'night') {
    const picking = me.greedyAct?.kind === 'pick' || me.greedyAct?.kind === 'lift';
    // the guard goes first: once everyone has peeked or stayed, the night moves on
    if (role === 'butler') out.push({ text: lite ? 'First, stand guard: pick a floor or the photo board in the "Stand guard tonight" box. Every door on that floor is safe tonight. Not the same floor two nights running (except the top floor).' : 'First, stand guard at one door or the photo board: tap it, then "Guard this door". Not the same place two nights running.', done: !!me.power });
    if (role === 'lockpicker') {
      out.push({ text: `Pick a lock: tap a locked door, then "Pick this lock tonight". You have ${me.picks} lockpick${me.picks === 1 ? '' : 's'}. This takes your whole night.`, done: me.greedyAct?.kind === 'pick', off: me.picks < 1 ? 'no lockpicks' : undefined });
      out.push({ text: `Or lift a photo off the board for ${LIFT_PICKS} lockpicks: open it, then "Lift tonight".`, done: me.greedyAct?.kind === 'lift', off: me.picks < LIFT_PICKS ? `needs ${LIFT_PICKS} lockpicks` : undefined });
    }
    if (lite) {
      out.push({ text: `${role === 'lockpicker' ? 'Or peek' : 'Peek'} through one keyhole: tap a door, then 👁 Peek. You learn if something is inside and one picky keyhole.${role === 'locksmith' ? ' Your peek also turns one keyhole of that lock.' : ''}`, done: me.night?.kind === 'peek', off: picking ? 'you are picking a lock' : undefined });
      out.push({ text: 'Or stay by the photo board for a free key.', done: me.night?.kind === 'linger', off: picking ? 'you are picking a lock' : undefined });
    } else {
      out.push({ text: 'Try one of your keys in a lock, research a lock, or stay by the photo board: tap a door or use your role card.', done: !!me.night || picking });
      if (role === 'jailer') out.push({ text: 'Lock one player in their room, on your role card.', done: me.greedyAct?.kind === 'jail' });
      if (role === 'forger') out.push({ text: 'Plant a fake note about a lock: tap a locked door.', done: me.greedyAct?.kind === 'forge' });
      if (role === 'collector') out.push({ text: 'Open a door alone with your keys, or swipe a photo off the board.', done: !!me.collect, optional: true });
      if (role === 'nightowl') out.push({ text: 'Watch one door or the photo board, on your role card.', done: !!me.power });
      if (role === 'eavesdropper') out.push({ text: 'Listen in on one player, on your role card.', done: !!me.power });
    }
    if (ROLES[role].side !== 'party' && role !== 'collector') out.push({ text: 'Plan with your team in the Greedy Chat tab.', optional: true });
    out.push({ text: 'Open a photo on the board to look, zoom or comment.', optional: true });
    return out;
  }
  if (ph === 'morning' && lite) {
    out.push({ text: 'Read your prize and what happened overnight (My notes keeps it).', optional: true });
    out.push({ text: 'Tell the table what you saw: switch to House, tap a door, then "Tell the table". It can be true or not.', optional: true });
    out.push({ text: 'Vote for the door of the day in the list, or tap a door and vote there.', done: !!me.pickVote });
  } else if (ph === 'morning' || ph === 'talk') {
    out.push({ text: 'Read what happened overnight in My notes.', optional: true });
    out.push({ text: 'Share what you learned in the party chat and agree on a door.', optional: true });
    out.push({ text: `Press "${ph === 'morning' ? "Let's talk" : 'Ready to vote'}" when you are done.`, done: !!view.players.find((p) => p.id === me.id)?.ready });
  } else if (ph === 'pick' && lite) {
    const t = view.turned[me.id];
    const kpd = view.settings.keysPerDay ?? 1;
    out.push({ text: kpd > 1 ? `Turn up to ${kpd} keys in the door of the day (${me.keysTurned} turned): pick keys in the panel below, then press Done.` : 'Turn one key in the door of the day: pick a key in the panel below.', done: !!t && t !== 'hold', off: !me.hand.length ? 'you have no keys' : t === 'hold' ? 'you are holding' : undefined });
    out.push({ text: 'Or hold your keys today and find an extra one tonight.', done: t === 'hold', off: t && t !== 'hold' ? 'you turned a key' : undefined });
  } else if (ph === 'pick') {
    out.push({ text: "Vote for tonight's door: tap a door or use the vote list.", done: !!me.pickVote });
  } else if (ph === 'bowl') {
    out.push({ text: 'Turn keys in the chosen lock, in secret, then press Done.', done: !!view.players.find((p) => p.id === me.id)?.ready });
  } else if (ph === 'plan') {
    out.push({ text: 'Vote to show someone out at the front door, or vote Nobody.', done: !!me.doorVote });
    out.push({ text: 'Talk over who to trust and who peeks where tonight.', optional: true });
  } else return [];
  if (trade && lite) out.push({ text: trade, optional: true });
  if (me.hand.length) out.push({ text: 'Give a key to another guest with "Give a key" in the top bar.', optional: true });
  if (ROLES[role].side !== 'party' && role !== 'collector') out.push({ text: 'Whisper in the Greedy Chat tab.', optional: true });
  out.push({ text: 'Open a photo on the board to look, zoom, comment or ask for a download.', optional: true });
  return out;
}

/** "What you can do now": always on the side panel, so every role sees its options in every phase. */
export function YourActions({ view }: { view: GameView }) {
  const list = actionsFor(view);
  if (!list.length || !view.me?.role) return null;
  const role = ROLES[view.me.role].name;
  const main = list.filter((a) => !a.optional);
  const extra = list.filter((a) => a.optional);
  const row = (a: Action, i: number) => (
    <li key={i} className={`${a.done ? 'done' : ''} ${a.off ? 'off' : ''}`}>
      <span className="act-mark">{a.done ? '✓' : a.off ? '–' : '•'}</span>
      <span>
        {a.text}
        {a.off && !a.done && <em> ({a.off})</em>}
      </span>
    </li>
  );
  return (
    <Panel className="your-actions" title={`What you can do ${PHASE_NAME[view.phase] ?? 'now'}${view.me.out ? '' : ` · ${role}`}`}>
      {main.length > 0 && <ul className="act-list">{main.map(row)}</ul>}
      {extra.length > 0 && (
        <details className="act-more" open={!main.length}>
          <summary className="act-sub">Also, any time this phase ({extra.length})</summary>
          <ul className="act-list extra">{extra.map(row)}</ul>
        </details>
      )}
    </Panel>
  );
}
