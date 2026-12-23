import { useEffect, useState } from 'react';
import type { StratView } from '../../../shared/strat/room.ts';
import { defendersOwn } from './net.ts';

/** Calls out each new turn across the screen, large when it is yours, and marks the browser tab while you are elsewhere. */
export function TurnCall({ view }: { view: StratView }) {
  const mine = view.phase === 'battle' && view.turn === view.side;
  const turn = view.phase === 'battle' ? `${view.round}|${view.turn}` : '';
  const [shown, setShown] = useState('');
  useEffect(() => {
    if (!turn) return;
    setShown(turn);
    const t = setTimeout(() => setShown(''), mine ? 2400 : 1500);
    return () => clearTimeout(t);
  }, [turn, mine]);
  useEffect(() => {
    if (!mine) return;
    const was = document.title;
    document.title = '⚔️ Your turn! Stratehoe';
    return () => void (document.title = was);
  }, [mine]);
  if (!turn || shown !== turn) return null;
  const points = (view.members.find((m) => m.id === view.you)?.ap ?? 0) + view.ap.shared;
  return (
    <div key={turn} className={`st-call ${view.turn} ${mine ? 'mine' : ''}`} role="status">
      <b>{mine ? 'YOUR TURN' : view.turn === 'defender' ? `${defendersOwn(view)} turn` : "The attackers' turn"}</b>
      <small>
        Round {view.round} of {view.rules.win.rounds}
        {mine ? ` · ${points} action points` : ''}
      </small>
    </div>
  );
}
