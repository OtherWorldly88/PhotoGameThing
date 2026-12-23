// What each side is allowed to see. Everything sent to a browser goes through here.
import type { Board, GameState, LogEntry, Seat, Unit } from './types.ts';

/**
 * The board as one side sees it. Attackers get walls and towers once the battle starts, but only the traps and the defender's
 * units that have shown themselves or been found by a Scout. Those units are named by their tile, so one that slips away can't be
 * recognised later.
 * Watchers get what the attackers do, but nobody's setup before the battle.
 * After the battle everything is shown.
 */
export function boardFor(g: GameState, side: Seat): Board {
  const { size, tiles, units } = g.board;
  if (g.phase === 'over') return { size, tiles, units };
  if (side === 'defender') return { size, tiles, units: g.phase === 'prep' ? units.filter((u) => u.side === 'defender') : units };
  if (side === 'watcher' && g.phase === 'prep') return { size, tiles: tiles.map((t) => ({ owner: t.owner, structure: null, trap: false })), units: [] };
  return {
    size,
    tiles: tiles.map((t) => ({ owner: t.owner, structure: g.phase === 'prep' ? null : t.structure, ...(g.phase === 'battle' && t.trap && t.found ? { trap: true, found: true } : { trap: false }) })),
    units: units.filter((u) => u.side === 'attacker' || (g.phase === 'battle' && u.seen)).map((u) => (u.side === 'attacker' ? u : seenUnit(u))),
  };
}

/** A unit found where it stands doesn't tell the attackers who put it there, or that it has moved at all. */
function seenUnit({ moved, attacks: _attacks, ...u }: Unit): Unit {
  return { ...u, id: `seen${u.at}`, ...(moved?.shown ? { moved } : {}) };
}

export type SeenLog = Omit<LogEntry, 'to'> & { id: number };
/** The history one side may read, numbered on its own so a gap can't show that something hidden happened. */
export function logFor(g: GameState, side: Seat, last = 60): SeenLog[] {
  return g.log
    .filter((e) => e.to === 'all' || e.to === side || g.phase === 'over')
    .map(({ to: _to, ...e }, i) => ({ ...e, id: i + 1 }))
    .slice(-last);
}

/**
 * Who has which points, who has passed and who holds what, for the side whose turn it is. Attackers get none of it on the
 * defender's turn: watching the points drop would count hidden moves.
 */
export const turnView = (g: GameState, side: Seat) =>
  g.phase === 'battle' && side !== 'defender' && g.turn === 'defender' ? null : { ap: g.ap, passed: g.passed, done: g.done, held: side === g.turn ? g.held : {} };
