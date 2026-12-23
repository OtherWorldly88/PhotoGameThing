import { useEffect, useRef, useState } from 'react';
import type { StratView } from '../../../shared/strat/room.ts';
import type { LogKind } from '../../../shared/strat/types.ts';
import { play, type SoundName } from '../code/sound.ts';
import type { Burst } from './Board.tsx';

const SOUND: Partial<Record<LogKind, SoundName>> = { move: 'pick', capture: 'done', reclaim: 'near', fight: 'hit', shot: 'tick', trap: 'miss', blast: 'miss', spot: 'near', turn: 'round' };
const BIG: LogKind[] = ['fight', 'shot', 'trap', 'blast', 'spot'];

/** Watches the history for what has just happened: a mark on the tile, a line across the board for a fight, and a sound. */
export function useNews(view: StratView) {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [headline, setHeadline] = useState<{ id: number; text: string } | null>(null);
  const last = useRef({ turn: view.phase === 'battle' ? `${view.round}${view.turn}` : '', id: view.log.at(-1)?.id ?? 0, phase: view.phase, chat: view.chat.at(-1)?.id ?? 0, people: view.members.length, asking: view.members.filter((m) => m.asking).length });
  useEffect(() => {
    const was = last.current;
    const chat = view.chat.at(-1)?.id ?? 0;
    const asking = view.members.filter((m) => m.asking).length;
    // only the host can let them in
    if (view.host && asking > was.asking) play('join');
    last.current = { turn: view.phase === 'battle' ? `${view.round}${view.turn}` : '', id: view.log.at(-1)?.id ?? 0, phase: view.phase, chat, people: view.members.length, asking };
    if (view.phase === 'over') {
      // the ending opens up both sides' history, so only the ending itself counts as news
      if (was.phase !== 'over') {
        setHeadline(null);
        play(view.side === 'watcher' ? 'round' : view.winner === view.side ? 'win' : 'lose');
      }
      return;
    }
    const turn = view.phase === 'battle' ? `${view.round}${view.turn}` : '';
    const mine = turn !== was.turn && view.turn === view.side;
    if (view.phase === 'battle' && was.phase === 'prep') return play(mine ? 'yourturn' : 'start');
    if (view.phase !== was.phase) return;
    const fresh = view.log.filter((e) => e.id > was.id);
    if (!fresh.length) {
      if (view.members.length > was.people) play('join');
      else if (chat > was.chat && view.chat.at(-1)?.by && view.chat.at(-1)?.by !== view.you) play('chat');
      return;
    }
    const marks = fresh.filter((e) => e.at !== undefined).map((e) => ({ id: e.id, at: e.at!, kind: e.kind }));
    if (marks.length) {
      setBursts((b) => [...b, ...marks].slice(-12));
      setTimeout(() => setBursts((b) => b.filter((x) => !marks.some((m) => m.id === x.id))), 1300);
    }
    const big = fresh.filter((e) => BIG.includes(e.kind)).at(-1);
    if (big) setHeadline({ id: big.id, text: big.text });
    const sound = SOUND[(big ?? fresh.at(-1)!).kind];
    if (mine && turn) play('yourturn');
    else if (sound) play(sound);
  }, [view]);
  useEffect(() => {
    if (!headline) return;
    const t = setTimeout(() => setHeadline(null), 4500);
    return () => clearTimeout(t);
  }, [headline]);
  return { bursts, headline };
}
