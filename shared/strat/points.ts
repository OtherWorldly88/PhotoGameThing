// Action points. The defender has one pool; each attacker has a share, plus a pool the whole team can draw on.
import type { Rules } from './config.ts';
import type { Actor, GameState } from './types.ts';

export const pointsFor = (g: GameState, who: Actor) => (who.side === 'defender' ? g.ap.defender : (g.ap.by[who.id] ?? 0) + g.ap.shared);

/** An attacker's own points go first, then the team's. */
export function spend(g: GameState, who: Actor, n: number) {
  if (who.side === 'defender') {
    g.ap.defender -= n;
    return;
  }
  const own = Math.min(g.ap.by[who.id] ?? 0, n);
  g.ap.by[who.id] = (g.ap.by[who.id] ?? 0) - own;
  g.ap.shared -= n - own;
}

/** Splits the team's points evenly between the attackers who are here. What doesn't divide goes into the shared pool. */
export function dealPoints(g: GameState, r: Rules, here: string[]) {
  g.ap = { defender: r.defenderAp, shared: r.attackerAp, by: {} };
  if (!here.length) return;
  const each = Math.floor(r.attackerAp / here.length);
  for (const id of here) g.ap.by[id] = each;
  g.ap.shared = r.attackerAp - each * here.length;
}

export function toShared(g: GameState, id: string) {
  g.ap.shared += g.ap.by[id] ?? 0;
  g.ap.by[id] = 0;
}
export const teamPoints = (g: GameState) => g.ap.shared + Object.values(g.ap.by).reduce((a, b) => a + b, 0);
