import type { GameView } from '../../shared/types.ts';
import { send } from './net.ts';
import { Countdown, art } from './ui.tsx';

/** Every guest sees this same screen for the same time, so nobody can tell who said yes. */
export function Volunteer({ view }: { view: GameView }) {
  const answered = view.me?.volunteered;
  return (
    <div className="volunteer" style={{ backgroundImage: `url(${art('bg_livingroom')})` }}>
      <div className="volunteer-card">
        <div className="volunteer-thieves">
          <img src={art('thief_purple')} alt="" />
          <img src={art('thief_green')} alt="" />
        </div>
        <h2>Do you want to play greedy tonight?</h2>
        <p>
          Greedy players sneak photos for themselves. Answer in secret. If too many say yes, the game picks at random. If too
          few, it drafts the rest. Nobody is ever told who volunteered.
        </p>
        <div className="row center">
          <button className={`btn big ${answered === true ? 'on' : ''}`} onClick={() => send({ t: 'volunteer', yes: true })}>
            Yes, tempt me
          </button>
          <button className={`btn big ${answered === false ? 'on' : ''}`} onClick={() => send({ t: 'volunteer', yes: false })}>
            No, I'll play fair
          </button>
        </div>
        <p className="muted">
          {answered === null || answered === undefined ? 'Waiting for your answer.' : 'Answer saved. You can still change it.'} <Countdown view={view} />
        </p>
      </div>
    </div>
  );
}
