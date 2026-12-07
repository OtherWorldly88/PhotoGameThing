import { ROUNDS, type GameView } from '../../shared/types.ts';
import { send } from './net.ts';
import { ReadyButton } from './PlayerSide.tsx';
import { Countdown, roomPlaceName } from './ui.tsx';

/** One line that says what to do right now, plus the one button that moves you on. */
export function Banner({ view }: { view: GameView }) {
  const me = view.me;
  const isHost = view.you === 'host';
  const ph = view.phase;
  const night = view.round >= ROUNDS ? 'The last night' : `Night ${view.round}`;
  let big = '';
  let small = '';
  let action: React.ReactNode = null;

  if (isHost) {
    big = {
      night: `${night}: the guests are sneaking around`,
      morning: 'Morning: the results are in',
      talk: 'Table talk: ask a question if you like',
      pick: view.mode === 'lite' ? 'The guests are turning keys at the doors' : 'The guests are voting on a door',
      bowl: 'The guests are turning keys at the door',
      plan: 'The guests are planning the night',
    }[ph as 'night'] ?? 'Your party';
    const asks = view.host?.downloads.filter((d) => d.status === 'pending').length ?? 0;
    small = asks
      ? `${asks} download request${asks === 1 ? '' : 's'} waiting for you in your side panel.`
      : 'Watch the photo board to see who is looking at what. Skip ahead when everyone is done.';
  } else if (me?.out) {
    big = "You're on the front porch";
    small = 'Browse the photo board and chat on the porch.';
  } else if (me) {
    const c = me.night;
    const thiefJob = me.role === 'lockpicker' && (me.greedyAct?.kind === 'pick' || me.greedyAct?.kind === 'lift');
    switch (ph) {
      case 'night':
        if (thiefJob) {
          big = "Tonight you're on a job for the Greedies";
          small = 'No try for you tonight. Wait for morning.';
        } else if (me.collect?.swipe) {
          big = `You'll swipe the ${roomPlaceName(view, me.collect.roomId)} photos off the board`;
          small = 'Wait for morning. Tap the photo again to call it off.';
        } else if (me.collect) {
          big = `You're opening the ${roomPlaceName(view, me.collect.roomId)} alone`;
          small = 'Wait for morning.';
        } else if (c?.kind === 'try') {
          big = `You'll try a ${c.shape} in the ${roomPlaceName(view, c.roomId)}`;
          small = 'Tap another door to change your mind.';
        } else if (c?.kind === 'peek') {
          big = `You'll peek into the ${roomPlaceName(view, c.roomId)}`;
          small = 'Tap another door to change your mind.';
        } else if (c?.kind === 'linger') {
          big = 'You linger by the photo board (+1 key)';
          small = view.mode === 'lite' ? 'Or tap a door to peek through its keyhole instead.' : 'Or tap a door to try a key or peek instead.';
        } else {
          big = view.mode === 'lite' ? `${night}: tap a door to peek through its keyhole` : `${night}: tap a door`;
          small = view.mode === 'lite' ? "You'll learn whether something is inside and one of its picky keyholes, ready to share in the morning. Or skip peeking and stay by the photo board for a free key. Everyone wins a prize tonight." : 'Try one of your keys in its lock, or peek through the keyhole. Or stay by the photo board for a free key.';
          action = (
            <button className="btn" onClick={() => send({ t: 'night', choice: { kind: 'linger' } })}>
              Stay for a free key
            </button>
          );
        }
        if (me.role === 'collector' && !me.collect) small += ' Collector: you can also open a door alone, or open a photo on the board and swipe it.';
        if (me.role === 'lockpicker' && !thiefJob) small += view.mode === 'lite' ? ' Lockpicker: tap a nearly-open door to pick it.' : ' Lockpicker: tap a door to pick it with no keys, or open a photo to lift it.';
        if (me.role === 'jailer' && !me.greedyAct) small += ' Jailer: pick someone to lock in, on your role card.';
        if (me.role === 'forger' && !me.greedyAct) small += ' Forger: tap a locked door to plant a fake note about it.';
        break;
      case 'morning':
        if (view.mode === 'lite') {
          big = 'Morning: pool your clues and pick the door of the day';
          small = 'Tap the door you peeked at and tell the table what you saw, then vote for a door on the right. The day moves on once everyone has voted, or when the clock runs out.';
          action = <ReadyButton view={view} label="Skip my vote" />;
          break;
        }
        big = 'Good morning! See what happened';
        small = 'Your secret results are in My notes.';
        action = <ReadyButton view={view} label="Let's talk" />;
        break;
      case 'talk':
        big = 'Talk it over';
        small = 'Share what you learned in the chat and agree which door to open. Not everyone is honest.';
        action = <ReadyButton view={view} label="Ready to vote" />;
        break;
      case 'pick':
        if (view.mode === 'lite') {
          const t = view.turned[me.id];
          big = t === 'hold' ? 'You are holding your keys today' : t ? 'Your key is in the lock' : `At the ${roomPlaceName(view, view.bowl.roomId ?? '')}: turn a key or hold`;
          small = t ? 'Waiting for the others. Then the keys are revealed one by one, with who turned each.' : 'Use a shape the party said it needs, or any key for the plain keyholes. Or hold your keys and find an extra one tonight. Everyone sees what you chose.';
          break;
        }
        big = me.pickVote ? `You voted: ${me.pickVote === 'none' ? 'no door tonight' : roomPlaceName(view, me.pickVote)}` : 'Vote for tonight\'s door';
        small = 'Tap a door in the house or use the vote list.';
        break;
      case 'bowl':
        big = `Turn one key in the ${roomPlaceName(view, view.bowl.roomId ?? '')} lock`;
        small = 'Pick one key, in secret. Keys that fit come back in the morning; wrong ones snap.';
        action = <ReadyButton view={view} label="Done" />;
        break;
      case 'plan':
        big = 'Plan tonight';
        small = 'Agree who checks which door. Suspect someone? Vote them out, or vote for nobody. Night falls once everyone has voted, or when the clock runs out.';
        action = <ReadyButton view={view} label="Skip my vote" />;
        break;
    }
  }

  // who the phase is still waiting on (players who left the table don't hold it up)
  const acting = ['night', 'morning', 'talk', 'pick', 'bowl', 'plan'].includes(ph);
  const waitingOn = acting ? view.players.filter((p) => !p.out && (p.isBot || p.connected) && !p.ready).map((p) => p.name) : [];
  const waitLine =
    acting && waitingOn.length && (isHost || (me && !me.out && view.players.find((p) => p.id === me.id)?.ready))
      ? `${isHost ? 'Still deciding' : 'Waiting for'}: ${waitingOn.join(', ')}`
      : '';

  return (
    <div className={`banner phase-${ph}`} key={`${ph}-${view.round}`}>
      {view.mode === 'lite' && <DayTrack view={view} />}
      <div className="banner-text">
        <b>{big}</b>
        {small && <span>{small}</span>}
        {waitLine && <span className="wait-line">{waitLine}</span>}
      </div>
      <Countdown view={view} />
      {action}
    </div>
  );
}

/** The four beats of a day in the quick party, with what you can do in each. The current one is lit up. */
const BEATS: { phases: string[]; title: string; can: string }[] = [
  { phases: ['night'], title: 'Night', can: 'Peek through one keyhole, or stay for a key' },
  { phases: ['morning'], title: 'Morning', can: 'Tell the table what you saw, vote for a door' },
  { phases: ['pick'], title: 'Door of the day', can: 'Turn one key in it, or hold your keys' },
  { phases: ['plan'], title: 'Plan', can: 'Vote someone out, get ready for night' },
];
function DayTrack({ view }: { view: GameView }) {
  const at = BEATS.findIndex((b) => b.phases.includes(view.phase));
  if (at < 0) return null;
  return (
    <ol className="day-track" aria-label="How a day goes">
      {BEATS.map((b, i) => (
        <li key={b.title} className={i === at ? 'now' : i < at ? 'done' : ''} title={b.can}>
          <b>{b.title}</b>
          {i === at && <span>{b.can}</span>}
        </li>
      ))}
    </ol>
  );
}
