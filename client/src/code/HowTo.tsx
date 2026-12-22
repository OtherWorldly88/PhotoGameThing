import { useEffect, useState, type ReactNode } from 'react';
import { hostPlays, slotsOf, type CodeSettings, type CodeView } from '../../../shared/code.ts';
import { Modal } from '../ui.tsx';
import { Figure } from './Figure.tsx';
import { CodeRow } from './Picker.tsx';

type Role = 'host' | 'player';
const KEY: Record<Role, string> = { host: 'crack-howto-host', player: 'crack-howto-player' };
const seen = new Set<Role>();
function hasSeen(role: Role) {
  try {
    return seen.has(role) || localStorage.getItem(KEY[role]) === 'yes';
  } catch {
    return seen.has(role);
  }
}
function markSeen(role: Role) {
  seen.add(role);
  try {
    localStorage.setItem(KEY[role], 'yes');
  } catch {
    /* private browsing: it shows again next visit */
  }
}

/** Opens by itself the first time someone plays each role, and from the button in the top bar after that. */
export function useHowTo(view: CodeView) {
  // in the word game the host plays along once it starts
  const role: Role = view.isKeeper && !(hostPlays(view.settings) && view.phase !== 'lobby') ? 'host' : 'player';
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!hasSeen(role)) setOpen(true);
  }, [role]);
  const close = () => {
    markSeen(role);
    setOpen(false);
  };
  return { role, open, show: () => setOpen(true), close };
}

/** One line on what is happening in the room at this moment. */
function rightNow(view: CodeView) {
  const keeper = view.members.find((m) => m.keeper);
  const name = keeper?.name ?? 'The host';
  const w = view.settings.mystery;
  if (view.phase === 'lobby') return view.isKeeper ? `You're setting ${w ? 'up the word game' : 'the code'}. The room is waiting for you.` : keeper?.connected ? `${name} is ${w ? 'setting up a word game' : 'choosing a code'}. The game starts when it's ready.` : 'Nobody is hosting yet. You can take the turn.';
  if (view.phase === 'over') return view.won ? (w ? 'The room got the word.' : 'The code has been cracked.') : w ? 'The rounds ran out and the word stayed secret.' : 'The rounds ran out and the code held.';
  const round = `Round ${view.round} of ${view.rounds}.`;
  if (view.solo) return `${round} You're guessing the computer's ${w ? 'word' : 'code'}.`;
  if (w) return view.isKeeper && view.settings.ownWord ? `${round} The room is guessing your word.` : `${round} Everyone is guessing the word.`;
  return view.isKeeper ? `${round} The room is voting on your code.` : `${round} Everyone is voting on ${name}'s code.`;
}

// a short made-up code for the pictures, so they never hint at the real one
const EXAMPLE = slotsOf({ charts: ['body'], fourth: false } as CodeSettings);

interface Step {
  title: string;
  text: ReactNode;
  picture?: ReactNode;
}
function playerSteps(view: CodeView): Step[] {
  const { settings: s, solo } = view;
  const host = view.members.find((m) => m.keeper)?.name ?? 'the host';
  const steps = s.clues === 'steps' && !s.mystery;
  const word = s.mystery;
  return [
    {
      title: word ? 'Guess the secret word' : 'Crack the secret code',
      text: word
        ? s.ownWord
          ? 'The host picks a secret 5-letter word. Work it out together before the rounds run out.'
          : 'The computer picks a secret 5-letter word. Nobody knows it, not even the host. Work it out together before the rounds run out.'
        : `${solo ? 'The computer' : 'The host'} picks a secret code. Each letter stands for one square on a chart. ${solo ? 'Work it out' : 'Work it out together'} before the rounds run out.`,
      picture: <CodeRow slots={EXAMPLE} letters={[null, null, null]} />,
    },
    solo
      ? { title: 'Make a guess', text: 'Tap a letter box, then tap the square you think it is. Fill every box and press Guess.', picture: <CodeRow slots={EXAMPLE} letters="HCM" /> }
      : {
          title: word ? 'Vote for a word' : 'Vote on each letter',
          text: word
            ? 'Type or tap a 5-letter word. It has to be a real word. Everyone votes, and the word with the most votes is the room’s guess. In a tie, the word voted for first wins.'
            : 'Tap a letter box, then tap the square you think it is. Everyone votes, and the letter with the most votes goes into the room’s guess. In a tie, the letter voted for first wins.',
          picture: <CodeRow slots={EXAMPLE} letters="HCM" votes={[3, 2, 1]} />,
        },
    {
      title: 'Read the clues',
      text:
        `After each guess, green ✓ means the letter is right. Yellow ⇄ means that letter is in the ${word ? 'word' : 'code'}, but in another place. Grey means it isn’t there at all. ` +
        (steps
          ? 'A number tells you how many squares that letter is from the right one on its chart, counting across plus down. '
          : s.clues === 'warm' && !word
            ? 'A ┼ means the right square is in the same row or column of that chart. '
            : '') +
        `${word ? 'Letters' : 'Squares'} that can’t be right get crossed out for you.`,
      picture: <CodeRow slots={EXAMPLE} letters="HCM" marks={['hit', 'miss', 'miss']} steps={steps ? [0, 1, 4] : undefined} lines={s.clues === 'warm' && !word ? [false, true, false] : undefined} />,
    },
    ...(solo
      ? []
      : [
          {
            title: 'Beat the clock',
            text: `${s.timer ? `You have ${s.timer} seconds to vote each round. ` : ''}Once everyone has voted, you get 5 seconds to change your mind, then the clues appear. Use the chat to agree on a guess.`,
          },
        ]),
    {
      title: 'Claim the prize',
      text: solo
        ? `${word ? 'Guess the word' : 'Crack the code'} and a practice picture appears, blurred. Click it to claim it.`
        : `${host === 'the host' ? 'The host' : host} may add a photo as the prize. ${word ? 'Guess the word' : 'Crack the code'} and it appears, blurred. Click it to claim it. The person whose photo it is can see while you have it open.`,
    },
  ];
}
const HOST_STEPS: Step[] = [
  {
    title: 'Choose your secret code',
    text: 'You’re the host. Pick a square on each chart and it becomes a letter of your code, or paste a code from the chart page. Nobody else sees it.',
    picture: <CodeRow slots={EXAMPLE} letters="HCM" />,
  },
  {
    title: 'Add a photo prize if you like',
    text: 'If the room cracks your code, everyone who was guessing wins your photo. Until then they only see a blur or a silhouette of it.',
  },
  {
    title: 'Give them a silhouette clue',
    text: 'You can show the room a shape from the first round. Have it made from your Body letters, or trace it from your photo.',
    picture: <Figure letters={['H', 'C', 'M']} />,
  },
  {
    title: 'Invite people and start',
    text: 'Press Copy link at the top and send it to your room. Choose how hard it is and how long each round lasts, then press Start the game.',
  },
  {
    title: 'While they guess',
    text: 'You watch the votes come in. You can end a round early, add 30 seconds or add a round. The clues are worked out for you.',
  },
  {
    title: 'After the game',
    text: 'If they win, you see who has claimed your photo and who is viewing it right now. You can take it back at any time. Then set another code, or let someone else host.',
  },
];

export function HowTo({ view, role, onClose }: { view: CodeView; role: Role; onClose: () => void }) {
  const [tab, setTab] = useState<Role>(role);
  const [at, setAt] = useState(0);
  const steps = tab === 'host' ? HOST_STEPS : playerSteps(view);
  const step = steps[Math.min(at, steps.length - 1)];
  const last = at >= steps.length - 1;
  return (
    <Modal onClose={onClose} className="cc-howto">
      <h2>How to play</h2>
      <p className="cc-now">
        <b>Right now:</b> {rightNow(view)}
      </p>
      {!view.solo && (
        <div className="row wrap" role="tablist" aria-label="Which side">
          {(['host', 'player'] as const).map((r) => (
            <button
              key={r}
              role="tab"
              aria-selected={tab === r}
              className={`btn small ${tab === r ? 'primary' : ''}`}
              onClick={() => {
                setTab(r);
                setAt(0);
              }}
            >
              {r === 'host' ? 'For the host' : 'For players'}
            </button>
          ))}
        </div>
      )}
      <div className="cc-step" aria-live="polite">
        <small>
          Step {at + 1} of {steps.length}
        </small>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        {step.picture && <div className="cc-step-picture">{step.picture}</div>}
      </div>
      <div className="row cc-step-nav">
        <button className="btn" disabled={at === 0} onClick={() => setAt(at - 1)}>
          Back
        </button>
        <span className="grow" />
        {!last && (
          <button className="btn ghost" onClick={onClose}>
            Skip
          </button>
        )}
        <button className="btn primary" autoFocus onClick={() => (last ? onClose() : setAt(at + 1))}>
          {last ? 'Got it' : 'Next'}
        </button>
      </div>
    </Modal>
  );
}
