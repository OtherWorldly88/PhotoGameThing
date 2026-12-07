import { useEffect, useLayoutEffect, useState } from 'react';
import { LIFT_PICKS, ROLES, isGreedy, type GameView } from '../../shared/types.ts';
import { send } from './net.ts';

type Step = { target: string; title: string; text: string };

// The main menu's "Start with the walkthrough" tick box: on for a first play, off once the tour has been seen
// (the player can tick it again any time).
const KEY = 'bcd-tour';
export const tourWanted = () => localStorage.getItem(KEY) !== '0';
export const setTourWanted = (v: boolean) => localStorage.setItem(KEY, v ? '1' : '0');
export const tourPlayed = () => localStorage.setItem(KEY, '0');

/** The stops of the opening walkthrough for this player's role: what they can do, and where on the screen they do it. */
function stepsFor(view: GameView): Step[] {
  const me = view.me!;
  const role = me.role!;
  const lite = view.mode === 'lite';
  const greedy = isGreedy(role);
  const house: Record<string, string> = {
    lockpicker: `This is where you steal. At night, tap a locked door and press "Pick this lock tonight": your lockpicks turn its keyholes, and if you turn the last one its photos are yours. You have ${me.picks} lockpick${me.picks === 1 ? '' : 's'} and get 1 more each night. Or peek like a guest to blend in.`,
    butler: 'At night, first pick a floor in the "Stand guard tonight" box beside the house: no Lockpicker can pick any door on that floor tonight. Then tap any door and press 👁 Peek to see if something is inside and one of its picky keyholes.',
    locksmith: 'At night, tap a door and press 👁 Peek. You see if something is inside and one picky keyhole, and your light touch also turns one of its keyholes for free.',
  };
  const steps: Step[] = [
    {
      target: '.your-actions',
      title: 'What you can do',
      text: 'This list always shows what your role can do right now. It changes every phase, ticks off what you have done, and says why something is unavailable.',
    },
    {
      target: '.stage-view',
      title: 'The house',
      text: lite
        ? (house[role] ?? 'At night, tap a door and press 👁 Peek to see if something is inside and one of its picky keyholes. Or skip the peek and stay by the photo board for a free key.') +
          ' By day, the party votes for one door here and everyone turns a key in it.'
        : 'Every door is a locked room. At night, tap a door to try a key in it or study its lock. By day, the party votes for a door here and everyone turns keys in it.',
    },
    ...(lite && !greedy
      ? [
          {
            target: '.stage-view',
            title: 'Scout, then tell your team',
            text: `Some rooms are empty, so scout first: peek a different door from your friends each night to find the rooms with photos. In the morning tap the door and press "Tell the table", and say it in the chat too. ${role === 'locksmith' ? 'You are the Locksmith: your peek also reads the lock, so tell everyone which keys it needs.' : 'Ask the Locksmith to check the lock of a room with a photo: they learn which keys it needs.'} Then everyone votes for that door and turns the right keys. This is a social game: the party that talks wins.`,
          },
        ]
      : lite
        ? [
            {
              target: '.stage-view',
              title: 'What the guests are doing',
              text: 'The guests scout by peeking, tell each other which rooms hold photos, and ask the Locksmith which keys a lock needs. Join in so you blend in: share a peek (true or not), vote with them, and steer them away from the doors you are picking.',
            },
          ]
        : []),
    {
      target: '.banner',
      title: 'What is happening now',
      text: 'The banner names the phase, shows the clock and holds the main button. A day goes night, morning, door of the day, then the front-door vote. Each phase moves on as soon as everyone has chosen.',
    },
    {
      target: '.pockets',
      title: 'Your keys',
      text: `These are the keys you hold. ${lite ? (view.settings.keysPerDay ?? 1) > 1 ? `At the door of the day you can turn up to ${view.settings.keysPerDay} of them in the lock (your host turned this on), then press Done. Or hold them and find an extra one that night.` : 'At the door of the day you turn one in the lock, or hold them and find an extra one that night.' : 'You try them in locks at night and at the chosen door.'} "Give a key" in the top bar hands one to another guest.`,
    },
    {
      target: '.chat-dock, .chat-float, .chat-bubble',
      title: 'The chat',
      text: `Talk here by day: share what you peeked, agree on a door and argue about who to trust. It is open on the first night so you can ask questions, then goes quiet at night.${greedy ? ' The Greedy Chat tab is only for you and the other Greedies, and it works at night too.' : ''}`,
    },
    {
      target: '.board-float, .board-pill, .photo-board',
      title: 'The photo board',
      text: `Every photo the party wins lands here. Tap one to see it full size, zoom and comment.${role === 'lockpicker' ? ` At night you can open one and press "Lift tonight" to take it for ${LIFT_PICKS} lockpicks.` : ''} Trade-ins are proposed here too.`,
    },
    {
      target: '.role-chip',
      title: 'Your role',
      text: `Your role sits here in the top corner on every screen. Tap it any time for what you can do right now, a "Show me" button that takes you to the right place, and the full rules. ${!lite ? '' : greedy ? 'You win if, when the master bedroom opens, the guest board holds less than twice the points of the Greedy board.' : 'The Guests win if, when the master bedroom opens, their board holds at least twice the points of the Greedy board, or at once by voting every Lockpicker out.'} You can replay this tour from "How to play" in the top bar.`,
    },
  ];
  return steps;
}

/**
 * The opening walkthrough: after the role card, a spotlight moves over the real screen, one stop at a time, saying what
 * this role can do there and how. Skippable at any stop.
 */
export function StartTour({ view, onDone }: { view: GameView; onDone: () => void }) {
  const steps = view.me?.role ? stepsFor(view) : [];
  const [i, setI] = useState(0);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const step = steps[i];
  useLayoutEffect(() => {
    if (!step) return;
    const find = () => [...document.querySelectorAll<HTMLElement>(step.target)].find((el) => el.getBoundingClientRect().width > 0) ?? null;
    find()?.scrollIntoView({ block: 'center', inline: 'center' });
    const measure = () => {
      const el = find();
      if (!el) return setBox(null);
      const r = el.getBoundingClientRect();
      const pad = 6;
      const x = Math.max(4, r.left - pad);
      const y = Math.max(4, r.top - pad);
      setBox({ x, y, w: Math.min(window.innerWidth - 4, r.right + pad) - x, h: Math.min(window.innerHeight - 4, r.bottom + pad) - y });
    };
    measure();
    const t = setInterval(measure, 300);
    window.addEventListener('resize', measure);
    return () => {
      clearInterval(t);
      window.removeEventListener('resize', measure);
    };
  }, [i, step?.target]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onDone();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onDone]);
  if (!step) return null;
  // the caption sits in whichever half of the screen the spotlight is not in
  const top = box ? box.y + box.h / 2 > window.innerHeight / 2 : false;
  const last = i === steps.length - 1;
  return (
    <div className="tour" role="dialog" aria-label="How to play">
      {box ? <div className="tour-spot" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} /> : <div className="tour-dim" />}
      <div className={`tour-card ${top ? 'at-top' : 'at-bottom'}`}>
        <div className="tour-count">
          {ROLES[view.me!.role!].name} · {i + 1} of {steps.length}
        </div>
        <b>{step.title}</b>
        <p>{step.text}</p>
        <div className="row">
          {i > 0 && (
            <button className="btn small ghost" onClick={() => setI(i - 1)}>
              Back
            </button>
          )}
          <button className="btn small primary" onClick={() => (last ? onDone() : setI(i + 1))}>
            {last ? 'Start playing' : 'Next'}
          </button>
          {!last && (
            <button className="btn small ghost" onClick={onDone}>
              Skip the tour
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The opening hold: night 1 waits until everyone is past the walkthrough, or the host or party leader starts it. */
export function BriefingBanner({ view }: { view: GameView }) {
  const b = view.briefing;
  if (!b) return null;
  const canStart = view.you === 'host' || (!!view.me && view.me.id === view.leaderId);
  return (
    <div className="paused-banner briefing-banner" role="status">
      ⏳ Night 1 starts when everyone has finished the walkthrough.{' '}
      {b.waiting.length ? `Waiting for ${b.waiting.join(', ')}.` : 'Starting…'}
      {canStart ? (
        <button className="btn tiny" onClick={() => send({ t: 'startNow' })}>
          Start now
        </button>
      ) : (
        ` ${view.leaderId ? 'The party leader' : 'The host'} can start it sooner.`
      )}
    </div>
  );
}
