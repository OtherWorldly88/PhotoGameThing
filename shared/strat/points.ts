// Action points. They belong to the side whose turn it is: each player has a share, and a pool the whole team can draw on.
import type { Rules } from './config.ts';
import type { Actor, GameState } from './types.ts';

export const pointsFor = (g: GameState, who: Actor) => (who.side === g.turn ? (g.ap.by[who.id] ?? 0) + g.ap.shared : 0);

/** A player's own points go first, then the team's. */
export function spend(g: GameState, who: Actor, n: number) {
  const own = Math.min(g.ap.by[who.id] ?? 0, n);
  g.ap.by[who.id] = (g.ap.by[who.id] ?? 0) - own;
  g.ap.shared -= n - own;
}

/** Splits the points of the side whose turn it is evenly between its players who are here. The remainder is shared. */
export function dealPoints(g: GameState, r: Rules, here: string[]) {
  const all = g.turn === 'attacker' ? r.attackerAp : r.defenderAp;
  g.ap = { shared: all, by: {} };
  if (!here.length) return;
  const each = Math.floor(all / here.length);
  for (const id of here) g.ap.by[id] = each;
  g.ap.shared = all - each * here.length;
}

export function toShared(g: GameState, id: string) {
  if (!g.ap.by[id]) return;
  g.ap.shared += g.ap.by[id];
  g.ap.by[id] = 0;
}
export const teamPoints = (g: GameState) => g.ap.shared + Object.values(g.ap.by).reduce((a, b) => a + b, 0);
