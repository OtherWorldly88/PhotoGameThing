// What each side is allowed to see. Everything sent to a browser goes through here.
import { isHiddenScout } from './board.ts';
import type { Board, GameState, LogEntry, Side } from './types.ts';

/**
 * The board as one side sees it. Attackers get walls and towers once the battle starts, but only the traps and the defender's
 * units that have shown themselves or been found by a Scout. Those units are named by their tile, so one that slips away can't be
 * recognised later. The defender never sees a Scout, nor what only a Scout has found.
 * After the battle everything is shown.
 */
export function boardFor(g: GameState, side: Side): Board {
  const { size, tiles, units } = g.board;
  if (g.phase === 'over') return { size, tiles, units };
  if (side === 'defender')
    return {
      size,
      tiles: tiles.map(({ found: _found, ...t }) => t),
      units: units.filter((u) => (g.phase === 'prep' ? u.side === 'defender' : !isHiddenScout(u))).map(({ spied, ...u }) => (spied ? { ...u, seen: false } : u)),
    };
  return {
    size,
    tiles: tiles.map((t) => ({ owner: t.owner, structure: g.phase === 'prep' ? null : t.structure, ...(g.phase === 'battle' && t.trap && t.found ? { trap: true, found: true } : { trap: false }) })),
    units: units.filter((u) => u.side === 'attacker' || (g.phase === 'battle' && u.seen)).map((u) => (u.side === 'attacker' ? u : { id: `seen${u.at}`, side: u.side, kind: u.kind, at: u.at, seen: true, ...(u.hurt ? { hurt: true } : {}) })),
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

/**
 * Who has which points, who has passed and who holds what, for the side whose turn it is. The other side gets none of it:
 * watching the points drop would count hidden moves, and the Scouts'.
 */
export const turnView = (g: GameState, side: Side) =>
  g.phase === 'battle' && side !== g.turn ? null : { ap: g.ap, passed: g.passed, done: g.done, held: g.held };
