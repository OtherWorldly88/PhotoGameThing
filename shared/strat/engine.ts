// The referee: every move goes through act(), which either changes the game or says why not. It knows nothing about screens,
// sockets or clocks, so tests, bots and the server all use it the same way.
import { newBoard, onBoard, tileName, unitAt, unitById } from './board.ts';
import { fight, strikes, type Outcome } from './combat.ts';
import type { Rules } from './config.ts';
import { NO_STEP, stepTo } from './movement.ts';
import { dealPoints, pointsFor, spend, teamPoints, toShared } from './points.ts';
import { arrange, clearDefence, clearTile, lineUp, place, suggestDefence } from './prep.ts';
import { blowUp } from './structures.ts';
import { attackersHoldEnough, whyNotReclaim } from './territory.ts';
import { springTrap } from './traps.ts';
import type { Action, Actor, GameState, LogEntry, LogKind, Side, Unit } from './types.ts';

export function newGame(r: Rules, team: string[]): GameState {
  const board = newBoard(r);
  lineUp(board, r);
  return {
    phase: 'prep',
    board,
    team: [...team],
    ready: [],
    defenderReady: false,
    turn: 'attacker',
    round: 1,
    ap: { defender: 0, shared: 0, by: {} },
    passed: [],
    done: [],
    held: {},
    winner: null,
    why: '',
    log: [],
    landNo: 0,
  };
}

function note(g: GameState, text: string, kind: LogKind, at?: number, to: LogEntry['to'] = 'all') {
  g.log.push({ text, kind, to, ...(at === undefined ? {} : { at }) });
}
const who = (u: Unit, r: Rules) => (u.side === 'attacker' ? `The attackers' ${r.units[u.kind].name}` : `The defender's ${r.units[u.kind].name}`);
const remove = (g: GameState, u: Unit) => {
  g.board.units = g.board.units.filter((x) => x !== u);
  delete g.held[u.id];
};
function setOwner(g: GameState, at: number, side: Side) {
  g.board.tiles[at].owner = side;
  g.landNo++;
}

/** Begins the battle once both sides are set. A defender who placed no units gets a suggested setup. */
export function beginBattle(g: GameState, r: Rules, here: string[]) {
  if (g.phase !== 'prep') return;
  if (!g.board.units.some((u) => u.side === 'defender')) suggestDefence(g.board, r);
  g.phase = 'battle';
  g.turn = 'attacker';
  g.round = 1;
  dealPoints(g, r, here);
  note(g, 'The battle begins. The attackers go first.', 'turn');
}

/** The battle begins by itself once the defender and every attacker here are ready. */
export function settlePrep(g: GameState, r: Rules, here: string[]) {
  if (g.phase === 'prep' && g.defenderReady && here.length && here.every((id) => g.ready.includes(id))) beginBattle(g, r, here);
}

/** Ends the current side's turn. `here` is the attackers who are connected, who share out the next turn's points. */
export function endTurn(g: GameState, r: Rules, here: string[]) {
  if (g.phase !== 'battle') return;
  g.held = {};
  g.passed = [];
  g.done = [];
  if (g.turn === 'defender') {
    if (g.round >= r.win.rounds) return finish(g, 'defender', `The defender held out for ${r.win.rounds} rounds.`);
    g.round++;
    g.turn = 'attacker';
  } else g.turn = 'defender';
  dealPoints(g, r, here);
  note(g, g.turn === 'attacker' ? `Round ${g.round}: the attackers' turn.` : "The defender's turn.", 'turn');
}
export function finish(g: GameState, winner: Side | null, why: string) {
  if (g.phase === 'over') return;
  g.phase = 'over';
  g.winner = winner;
  g.why = why;
  g.held = {};
  g.landNo++;
  note(g, why, 'over');
}
/** PROVISIONAL TEST CONDITIONS, set in config.ts. */
function checkWin(g: GameState, r: Rules) {
  if (attackersHoldEnough(g.board, r)) finish(g, 'attacker', `The attackers hold ${Math.round(r.win.share * 100)}% of the land.`);
  else if (!g.board.units.some((u) => u.side === 'attacker' && r.units[u.kind].captures)) finish(g, 'defender', 'The attackers have nobody left who can take land.');
}

/** The turn ends by itself when every attacker here has passed or asked to end it, or nobody has a point left. */
export function settleTurn(g: GameState, r: Rules, here: string[]) {
  if (g.phase !== 'battle') return;
  if (g.turn === 'defender') {
    if (g.ap.defender <= 0) endTurn(g, r, here);
    return;
  }
  if (!here.length) return;
  const out = teamPoints(g) <= 0;
  if (out || here.every((id) => g.passed.includes(id) || g.done.includes(id))) endTurn(g, r, here);
}

/** Lets go of units held too long, or by someone who has dropped out. True if anything changed. */
export function releaseHolds(g: GameState, r: Rules, here: string[], now: number) {
  let changed = false;
  for (const [id, h] of Object.entries(g.held))
    if (!here.includes(h.by) || now - h.since > r.holdSeconds * 1000) {
      delete g.held[id];
      changed = true;
    }
  return changed;
}

/** Someone has gone for good or for a while: their unit is freed and their points go back to the team. */
export function standDown(g: GameState, id: string) {
  for (const [u, h] of Object.entries(g.held)) if (h.by === id) delete g.held[u];
  if (g.phase === 'battle' && g.turn === 'attacker') toShared(g, id);
}

const letGo = (g: GameState, id: string) => {
  for (const [u, h] of Object.entries(g.held)) if (h.by === id) delete g.held[u];
};

export function act(g: GameState, me: Actor, a: Action, r: Rules, here: string[], now = Date.now()): string | null {
  if (g.phase === 'over') return 'The battle is over.';
  if (g.phase === 'prep') return actPrep(g, me, a, r, here);
  if (g.turn !== me.side) return me.side === 'defender' ? "It's the attackers' turn." : "It's the defender's turn.";
  const team = me.side === 'attacker';
  switch (a.t) {
    case 'hold': {
      if (!team) return null; // the defender plays alone, so nobody can get in the way
      const u = mine(g, me, a.unit);
      if (typeof u === 'string') return u;
      letGo(g, me.id);
      g.held[u.id] = { by: me.id, since: now };
      return null;
    }
    case 'letGo':
      letGo(g, me.id);
      return null;
    case 'move':
    case 'attack': {
      if (!onBoard(g.board, a.t === 'move' ? a.to : a.at)) return "That isn't a tile.";
      const u = mine(g, me, a.unit);
      if (typeof u === 'string') return u;
      const e = a.t === 'move' ? move(g, me, u, a.to, r) : strike(g, me, u, a.at, r);
      if (e) return e;
      letGo(g, me.id);
      delete g.held[u.id];
      busyAgain(g, me);
      checkWin(g, r);
      break;
    }
    case 'reclaim': {
      if (team) return 'Only the defender can reclaim land from afar.';
      if (!onBoard(g.board, a.at)) return "That isn't a tile.";
      const no = whyNotReclaim(g.board, a.at);
      if (no) return no;
      if (pointsFor(g, me) < r.cost.reclaim) return 'You have no action points left.';
      spend(g, me, r.cost.reclaim);
      setOwner(g, a.at, 'defender');
      note(g, `The defender took back ${tileName(a.at, g.board.size)}.`, 'reclaim', a.at);
      break;
    }
    case 'give': {
      if (!team) return 'You play alone.';
      if (!g.team.includes(a.to) || a.to === me.id || !here.includes(a.to)) return "They aren't here to take them.";
      const own = g.ap.by[me.id] ?? 0;
      if (!Number.isInteger(a.n) || a.n < 1 || a.n > own) return "You don't have that many of your own.";
      g.ap.by[me.id] = own - a.n;
      g.ap.by[a.to] = (g.ap.by[a.to] ?? 0) + a.n;
      // points in hand bring a teammate back into the turn
      g.passed = g.passed.filter((id) => id !== a.to);
      g.done = g.done.filter((id) => id !== a.to);
      return null;
    }
    case 'pass':
      if (!team) return 'End your turn instead.';
      if (!g.passed.includes(me.id)) g.passed.push(me.id);
      letGo(g, me.id);
      toShared(g, me.id);
      break;
    case 'endTurn':
      if (!team) {
        endTurn(g, r, here);
        return null;
      }
      g.done = g.done.filter((id) => id !== me.id);
      if (a.on === true) g.done.push(me.id);
      letGo(g, me.id);
      break;
    default:
      return 'That can only be done before the battle.';
  }
  settleTurn(g, r, here);
  return null;
}

/** Acting again takes back a pass or a wish to end the turn. */
function busyAgain(g: GameState, me: Actor) {
  g.passed = g.passed.filter((id) => id !== me.id);
  g.done = g.done.filter((id) => id !== me.id);
}

function mine(g: GameState, me: Actor, id: string): Unit | string {
  const u = unitById(g.board, id);
  if (!u || u.side !== me.side) return 'That unit is not yours to move.';
  const h = g.held[u.id];
  if (h && h.by !== me.id) return 'A teammate is using that unit.';
  return u;
}

function move(g: GameState, me: Actor, u: Unit, to: number, r: Rules): string | null {
  const b = g.board;
  const s = stepTo(b, u, to, r);
  if (typeof s === 'string') return NO_STEP[s];
  if (pointsFor(g, me) < s.cost) return s.cost > 1 ? `That step costs ${s.cost} action points.` : 'You have no action points left.';
  spend(g, me, s.cost);
  const name = tileName(to, b.size);

  if (s.blast) {
    remove(g, u);
    const lost = blowUp(b, to);
    const also = [...lost.units.map((x) => `the ${r.units[x.kind].name} inside`), ...(lost.trap ? ['a hidden trap'] : [])];
    note(g, `A Bomber blew up the ${lost.structure} at ${name}${also.length ? `, along with ${also.join(' and ')}` : ''}.`, 'blast', to);
    return null;
  }

  const trap = springTrap(b, u, to, r);
  if (trap === 'destroyed') {
    remove(g, u);
    note(g, `${who(u, r)} set off a bomb trap at ${name} and was lost.`, 'trap', to);
    return null;
  }
  if (trap) note(g, `${who(u, r)} set off a bomb trap at ${name} and survived.`, 'trap', to);

  const enemy = unitAt(b, to);
  if (enemy) {
    const out = settleFight(g, u, enemy, s.outcome, r, to);
    if (out !== 'win') return null;
  }
  // a defender's unit is lost from sight as it moves, unless it has just fought
  if (u.side === 'defender' && r.hideAgainOnMove) u.seen = !!enemy;
  u.at = to;
  if (s.captures) {
    setOwner(g, to, u.side);
    note(g, u.side === 'attacker' ? `${who(u, r)} took ${name}.` : `The defender took back ${name}.`, u.side === 'attacker' ? 'capture' : 'reclaim', to);
  } else note(g, `${who(u, r)} moved to ${name}.`, 'move', to, u.side === 'attacker' || enemy ? 'all' : 'defender');
  return null;
}

function strike(g: GameState, me: Actor, u: Unit, at: number, r: Rules): string | null {
  const s = strikes(g.board, u, r).find((x) => x.target.at === at);
  if (!s) return 'There is nothing you can attack there.';
  if (pointsFor(g, me) < s.cost) return 'You have no action points left.';
  spend(g, me, s.cost);
  if (!s.ranged) {
    settleFight(g, u, s.target, s.outcome, r, at);
    return null;
  }
  u.seen = true;
  s.target.seen = true;
  const name = tileName(at, g.board.size);
  if (s.outcome === 'win') {
    remove(g, s.target);
    note(g, `${who(u, r)} shot ${lower(who(s.target, r))} at ${name}.`, 'shot', at);
  } else note(g, `${who(u, r)} shot at ${lower(who(s.target, r))} at ${name}, but the arrow did nothing.`, 'shot', at);
  return null;
}

const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

/** Works out a fight, removes whoever fell and shows whoever is left. `known` is the outcome if it was already worked out. */
function settleFight(g: GameState, u: Unit, enemy: Unit, known: Outcome | undefined, r: Rules, at: number): Outcome {
  const out = known ?? fight(g.board, u, enemy, r);
  u.seen = true;
  enemy.seen = true;
  const [a, d, name] = [who(u, r), lower(who(enemy, r)), tileName(at, g.board.size)];
  if (out === 'win' || out === 'both') remove(g, enemy);
  if (out === 'lose' || out === 'both') remove(g, u);
  if (out === 'win') note(g, `${a} defeated ${d} at ${name}.`, 'fight', at);
  else if (out === 'both') note(g, `${a} and ${d} both fell at ${name}.`, 'fight', at);
  else note(g, `${a} ran into ${d} at ${name} and was lost.`, 'fight', at);
  return out;
}

function actPrep(g: GameState, me: Actor, a: Action, r: Rules, here: string[]): string | null {
  const b = g.board;
  if (a.t === 'ready') {
    if (me.side === 'defender') {
      if (a.on && !b.units.some((u) => u.side === 'defender')) return 'Place at least one unit first.';
      g.defenderReady = a.on === true;
    } else {
      g.ready = g.ready.filter((id) => id !== me.id);
      if (a.on === true) g.ready.push(me.id);
    }
    settlePrep(g, r, here);
    return null;
  }
  if (me.side === 'attacker') {
    if (a.t !== 'arrange') return 'Wait for the battle to begin.';
    if (g.ready.includes(me.id)) return 'You said you were ready. Take that back to change the line-up.';
    return arrange(b, a.unit, a.to, r);
  }
  if (g.defenderReady) return 'You said you were ready. Take that back to change your defences.';
  switch (a.t) {
    case 'place':
      return place(b, a.item, a.at, r);
    case 'clear':
      clearTile(b, a.at);
      return null;
    case 'clearAll':
      clearDefence(b);
      return null;
    case 'suggest':
      suggestDefence(b, r);
      return null;
    default:
      return 'Wait for the battle to begin.';
  }
}
