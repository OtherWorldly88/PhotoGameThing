import { useEffect } from 'react';
import { getSeat, useGame } from './net.ts';
import { Landing } from './Landing.tsx';
import { Lobby } from './Lobby.tsx';
import { GameScreen } from './GameScreen.tsx';
import { Volunteer } from './Volunteer.tsx';
import { FloatingChat } from './Chat.tsx';

export function App() {
  const { view, error, kicked, lost, clearError } = useGame();

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(clearError, 4000);
    return () => clearTimeout(t);
  }, [error, clearError]);

  let screen;
  let inGame = false;
  if (!view) screen = getSeat() ? <div className="loading">Knocking on the door…</div> : <Landing kicked={kicked} lost={lost} />;
  else if (view.phase === 'lobby') screen = <Lobby view={view} />;
  else if (view.phase === 'volunteer' && view.you === 'player') screen = <Volunteer view={view} />;
  else {
    screen = <GameScreen view={view} />;
    inGame = true;
  }

  return (
    <>
      {screen}
      {view && !inGame && <FloatingChat view={view} />}
      {error && (
        <div className="toast" role="alert" onClick={clearError}>
          {error.text}
        </div>
      )}
    </>
  );
}
