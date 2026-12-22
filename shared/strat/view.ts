// What each side is allowed to see. Everything sent to a browser goes through here.
import type { Board, GameState, LogEntry, Side } from './types.ts';

/**
 * The board as one side sees it. Attackers get walls and towers once the battle starts, but never traps, and only the defender's
 * units that have shown themselves. Those are named by their tile, so a unit that slips away can't be recognised later.
 * After the battle everything is shown.
 */
export function boardFor(g: GameState, side: Side): Board {
  const { size, tiles, units } = g.board;
  if (g.phase === 'over') return { size, tiles, units };
  if (side === 'defender') return { size, tiles, units: g.phase === 'prep' ? units.filter((u) => u.side === 'defender') : units };
  return {
    size,
    tiles: tiles.map((t) => ({ owner: t.owner, structure: g.phase === 'prep' ? null : t.structure, trap: false })),
    units: units.filter((u) => u.side === 'attacker' || (g.phase === 'battle' && u.seen)).map((u) => (u.side === 'attacker' ? u : { ...u, id: `seen${u.at}` })),
  };
}

export type SeenLog = Omit<LogEntry, 'to'> & { id: number };
/** The history one side may read, numbered on its own so a gap can't show that something hidden happened. */
export function logFor(g: GameState, side: Side, last = 60): SeenLog[] {
  return g.log
    .filter((e) => e.to === 'all' || e.to === side || g.phase === 'over')
    .map(({ to: _to, ...e }, i) => ({ ...e, id: i + 1 }))
    .slice(-last);
}

/** The defender's points are left out for attackers: watching them drop would count hidden moves. */
export const pointsView = (g: GameState, side: Side) => (side === 'defender' ? { defender: g.ap.defender, shared: g.ap.shared, by: g.ap.by } : { defender: null, shared: g.ap.shared, by: g.ap.by });
