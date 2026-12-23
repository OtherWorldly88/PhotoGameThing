// Watching a room: newcomers see the battle first, and play once the host has let them in.
import type { StratView } from '../../../shared/strat/room.ts';
import type { Side } from '../../../shared/strat/types.ts';
import { Face } from '../code/Face.tsx';
import { send } from './net.ts';

const verb = (side: Side) => (side === 'attacker' ? 'attack' : 'defend');

/** For a watcher: what they are doing here, and how to ask to play. */
export function WatchBar({ view }: { view: StratView }) {
  const asking = view.members.find((m) => m.id === view.you)?.asking;
  const host = view.members.find((m) => m.host)?.name ?? 'the host';
  const about = asking
    ? `You asked to ${verb(asking)}. Waiting for ${host} to let you in.`
    : view.phase === 'over'
      ? 'You can ask to play once the next battle is being set up.'
      : !view.canAsk.length
        ? "There's no space to join right now."
        : view.turnedDown
          ? `${host} said not now. You can ask again.`
          : view.phase !== 'battle'
            ? 'Ask to play when you are ready.'
            : 'You see the same board as the attackers. Ask to play whenever you like.';
  return (
    <section className="st-watch" role="status">
      <span className="grow">
        <b>You're watching</b>
        <small>{about}</small>
      </span>
      {asking ? (
        <button className="btn small" onClick={() => send({ t: 'askJoin', side: null })}>
          Never mind
        </button>
      ) : (
        view.canAsk.map((side) => (
          <button key={side} className="btn small primary" onClick={() => send({ t: 'askJoin', side })}>
            {view.host ? `Join and ${verb(side)}` : `Ask to ${verb(side)}`}
          </button>
        ))
      )}
    </section>
  );
}

/** For the host: everyone who is asking to play, on top of whichever part of the room is open. */
export function Requests({ view }: { view: StratView }) {
  const asking = view.members.filter((m) => m.asking && m.connected);
  if (!asking.length) return null;
  return (
    <section className="st-asking" role="alert" aria-label="People asking to play">
      {asking.map((m) => (
        <div key={m.id}>
          <Face avatar={m.avatar} size={36} />
          <span className="grow">
            <b>{m.name}</b> wants to {verb(m.asking!)}
          </span>
          <button className="btn small primary" onClick={() => send({ t: 'letIn', id: m.id, yes: true })}>
            Let in
          </button>
          <button className="btn small" onClick={() => send({ t: 'letIn', id: m.id, yes: false })}>
            Not now
          </button>
        </div>
      ))}
    </section>
  );
}
