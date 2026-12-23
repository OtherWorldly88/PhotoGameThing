// The referee: every move goes through act(), which either changes the game or says why not. It knows nothing about screens,
// sockets or clocks, so tests, bots and the server all use it the same way.
import { isCampSpot, newBoard, onBoard, tileName, unitAt, unitById } from './board.ts';
import { fight, strikes, type Outcome } from './combat.ts';
import type { Item, Rules } from './config.ts';
import { marches, NO_STEP, stepTo } from './movement.ts';
import { dealPoints, pointsFor, spend, teamPoints, toShared } from './points.ts';
import { canAttack, clearDefence, clearTile, dismiss, dismissAll, hasFlag, hasGuard, place, plantFlag, recruit, suggestArmy, suggestDefence } from './prep.ts';
import { blowUp } from './structures.ts';
import { attackersHoldEnough, whyNotReclaim } from './territory.ts';
import { springTrap, uncover } from './traps.ts';
import type { Action, Actor, GameState, Here, Soldier, LogEntry, LogKind, Side, Unit } from './types.ts';

export function newGame(r: Rules): GameState {
  const board = newBoard(r);
  return {
    phase: 'prep',
    board,
    ready: [],
    turn: 'attacker',
    round: 1,
    ap: { shared: 0, by: {} },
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
const who = (u: Unit, r: Rules) => `The ${u.side === 'attacker' ? 'attacking' : 'defending'} ${r.units[u.kind].name}`;
const remove = (g: GameState, u: Unit) => {
  g.board.units = g.board.units.filter((x) => x !== u);
  delete g.held[u.id];
};
function setOwner(g: GameState, at: number, side: Side) {
  g.board.tiles[at].owner = side;
  g.landNo++;
}

/** Begins the battle once both sides are set. A side that placed nobody useful gets a suggested setup. */
export function beginBattle(g: GameState, r: Rules, here: Here) {
  if (g.phase !== 'prep') return;
  if (!hasGuard(g.board)) suggestDefence(g.board, r);
  plantFlag(g.board, r);
  if (!canAttack(g.board, r)) suggestArmy(g.board, r);
  g.phase = 'battle';
  g.turn = 'attacker';
  g.round = 1;
  dealPoints(g, r, here[g.turn]);
  note(g, 'The battle begins. The attackers go first.', 'turn');
}

/** The battle begins by itself once everyone here on both sides is ready. */
export function settlePrep(g: GameState, r: Rules, here: Here) {
  if (g.phase === 'prep' && here.attacker.length && here.defender.length && [...here.attacker, ...here.defender].every((id) => g.ready.includes(id))) beginBattle(g, r, here);
}

/** Ends the current side's turn. `here` is who is connected, to share out the next turn's points. */
export function endTurn(g: GameState, r: Rules, here: Here) {
  if (g.phase !== 'battle') return;
  for (const u of g.board.units) delete u.attacks;
  g.held = {};
  g.passed = [];
  g.done = [];
  if (g.turn === 'defender') {
    if (g.round >= r.win.rounds) return finish(g, 'defender', `The defence held out for ${r.win.rounds} rounds.`);
    g.round++;
    g.turn = 'attacker';
  } else g.turn = 'defender';
  dealPoints(g, r, here[g.turn]);
  note(g, g.turn === 'attacker' ? `Round ${g.round}: the attackers' turn.` : "The defenders' turn.", 'turn');
}
export function finish(g: GameState, winner: Side | null, why: string, at?: number) {
  if (g.phase === 'over') return;
  g.phase = 'over';
  g.winner = winner;
  g.why = why;
  g.held = {};
  g.landNo++;
  note(g, why, 'over', at);
}
/** Reaching the flag wins too, as it happens: see move(). */
function checkWin(g: GameState, r: Rules) {
  if (attackersHoldEnough(g.board, r)) finish(g, 'attacker', `The attackers hold ${Math.round(r.win.share * 100)}% of the land.`);
  else if (!g.board.units.some((u) => u.side === 'attacker')) finish(g, 'defender', 'The attackers have nobody left.');
}

/** The turn ends by itself when every player on that side has passed or asked to end it, or nobody has a point left. */
export function settleTurn(g: GameState, r: Rules, here: Here) {
  if (g.phase !== 'battle') return;
  const team = here[g.turn];
  if (!team.length) return;
  if (teamPoints(g) <= 0 || team.every((id) => g.passed.includes(id) || g.done.includes(id))) endTurn(g, r, here);
}

/** Lets go of units held too long, or by someone who has dropped out. True if anything changed. */
export function releaseHolds(g: GameState, r: Rules, here: Here, now: number) {
  let changed = false;
  for (const [id, h] of Object.entries(g.held))
    if (![...here.attacker, ...here.defender].includes(h.by) || now - h.since > r.holdSeconds * 1000) {
      delete g.held[id];
      changed = true;
    }
  return changed;
}

/** Someone has gone for good or for a while: their unit is freed and their points go back to the team. */
export function standDown(g: GameState, id: string) {
  for (const [u, h] of Object.entries(g.held)) if (h.by === id) delete g.held[u];
  if (g.phase === 'battle') toShared(g, id);
}

const letGo = (g: GameState, id: string) => {
  for (const [u, h] of Object.entries(g.held)) if (h.by === id) delete g.held[u];
};

const NOT_MINE: LogKind[] = ['turn', 'over', 'spot'];
export function act(g: GameState, me: Actor, a: Action, r: Rules, here: Here, now = Date.now()): string | null {
  const start = g.log.length;
  const no = play(g, me, a, r, here, now);
  // the history says who did what
  if (g.phase !== 'prep') for (const e of g.log.slice(start)) if (!NOT_MINE.includes(e.kind)) e.by = me.id;
  return no;
}
function play(g: GameState, me: Actor, a: Action, r: Rules, here: Here, now: number): string | null {
  if (g.phase === 'over') return 'The battle is over.';
  if (g.phase === 'prep') return actPrep(g, me, a, r, here);
  if (g.turn !== me.side) return me.side === 'defender' ? "It's the attackers' turn." : "It's the defenders' turn.";
  switch (a.t) {
    case 'hold': {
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
      if (!onBoard(g.board, a.t === 'move' ? a.to : a.at) && !(a.t === 'move' && isCampSpot(a.to, g.board.size))) return "That isn't a tile.";
      const u = mine(g, me, a.unit);
      if (typeof u === 'string') return u;
      const e = a.t === 'move' ? march(g, me, u, a.to, r) : strike(g, me, u, a.at, r);
      if (e) return e;
      if (a.t === 'attack') reveal(g, r);
      u.moved = { by: me.id, round: g.round, shown: u.side === 'attacker' || u.seen };
      letGo(g, me.id);
      delete g.held[u.id];
      busyAgain(g, me);
      checkWin(g, r);
      break;
    }
    case 'reclaim': {
      if (me.side === 'attacker') return 'Only the defender can reclaim land from afar.';
      if (!onBoard(g.board, a.at)) return "That isn't a tile.";
      const no = whyNotReclaim(g.board, a.at);
      if (no) return no;
      if (pointsFor(g, me) < r.cost.reclaim) return `Reclaiming a tile from afar costs ${r.cost.reclaim} action points.`;
      spend(g, me, r.cost.reclaim);
      setOwner(g, a.at, 'defender');
      note(g, `The defence took back ${tileName(a.at, g.board.size)}.`, 'reclaim', a.at);
      break;
    }
    case 'give': {
      if (a.to === me.id || !here[me.side].includes(a.to)) return "They aren't here to take them.";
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
      if (!g.passed.includes(me.id)) g.passed.push(me.id);
      letGo(g, me.id);
      toShared(g, me.id);
      break;
    case 'endTurn':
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

const PLAIN: LogKind[] = ['move', 'capture', 'reclaim'];
/**
 * Walks a unit to a tile in a straight line, paying step by step. It halts early at anything it didn't expect: a fight, a trap, or
 * for the attackers something newly uncovered. The points for the rest of the way are kept.
 */
function march(g: GameState, me: Actor, u: Unit, to: number, r: Rules): string | null {
  const way = marches(g.board, u, r).find((m) => m.to === to);
  if (!way || way.path.length === 1) {
    const e = move(g, me, u, to, r);
    if (!e) reveal(g, r);
    return e;
  }
  if (pointsFor(g, me) < way.cost) return `Going that far costs ${way.cost} action points.`;
  const start = g.log.length;
  for (const at of way.path) {
    const before = g.log.length;
    const e = move(g, me, u, at, r);
    if (e) break;
    reveal(g, r);
    checkWin(g, r);
    // the defence isn't halted by being seen
    const news = g.log.slice(before).some((x) => !PLAIN.includes(x.kind) && !(x.kind === 'spot' && u.side === 'defender'));
    if (news || g.phase !== 'battle') break;
  }
  tidy(g, start, u, r);
  return null;
}
/** Puts the steps of one march into a single line of the history for each thing they did. */
function tidy(g: GameState, start: number, u: Unit, r: Rules) {
  const out: LogEntry[] = [];
  const runs = new Map<LogEntry, LogEntry[]>();
  for (const e of g.log.splice(start)) {
    const last = out.at(-1);
    if (last && PLAIN.includes(e.kind) && last.kind === e.kind && last.to === e.to) runs.get(last)!.push(e);
    else {
      out.push(e);
      runs.set(e, [e]);
    }
  }
  for (const e of out) {
    const run = runs.get(e)!;
    if (run.length === 1) continue;
    const [from, end] = [run[0].at!, run.at(-1)!.at!];
    const tiles = `${run.length} tiles, ${tileName(from, g.board.size)} to ${tileName(end, g.board.size)}`;
    e.text = e.kind === 'capture' ? `${who(u, r)} took ${tiles}.` : e.kind === 'reclaim' ? `The defence took back ${tiles}.` : `${who(u, r)} moved to ${tileName(end, g.board.size)}.`;
    e.at = end;
  }
  g.log.push(...out);
}

function move(g: GameState, me: Actor, u: Unit, to: number, r: Rules): string | null {
  const b = g.board;
  const s = stepTo(b, u, to, r);
  if (typeof s === 'string') return NO_STEP[s];
  if (pointsFor(g, me) < s.cost) return s.cost > 1 ? `That step costs ${s.cost} action points.` : 'You have no action points left.';
  spend(g, me, s.cost);
  if (isCampSpot(to, b.size)) {
    u.at = to;
    return null;
  }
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
  if (enemy?.kind === 'flag') {
    remove(g, enemy);
    u.at = to;
    if (s.captures) setOwner(g, to, u.side);
    finish(g, 'attacker', `The attackers' ${r.units[u.kind].name} found the flag at ${name}.`, to);
    return null;
  }
  if (enemy) {
    const out = settleFight(g, u, enemy, s.outcome, r, to);
    if (out !== 'win') return null;
  }
  // a defender's unit is lost from sight as it moves, unless it has just fought
  if (u.side === 'defender' && r.hideAgainOnMove) u.seen = !!enemy;
  u.at = to;
  if (s.captures) {
    setOwner(g, to, u.side);
    note(g, u.side === 'attacker' ? `${who(u, r)} took ${name}.` : `The defence took back ${name}.`, u.side === 'attacker' ? 'capture' : 'reclaim', to);
  } else note(g, `${who(u, r)} moved to ${name}.`, 'move', to, u.side === 'attacker' || enemy ? 'all' : 'defender');
  return null;
}

/** Tells everyone what the attackers have just uncovered. The defence hears it too, so it knows what is no longer a secret. */
function reveal(g: GameState, r: Rules) {
  if (g.phase !== 'battle') return;
  const { units, traps } = uncover(g.board, r);
  for (const { unit: u, by } of units) note(g, `${by.kind === 'archer' ? 'An Archer' : `A ${r.units[by.kind].name}`} spotted ${u.kind === 'flag' ? 'the FLAG' : `a defending ${r.units[u.kind].name}`} at ${tileName(u.at, g.board.size)}.`, 'spot', u.at);
  for (const at of traps) note(g, `A Scout spotted a bomb trap at ${tileName(at, g.board.size)}.`, 'spot', at);
}

function strike(g: GameState, me: Actor, u: Unit, at: number, r: Rules): string | null {
  const s = strikes(g.board, u, r).find((x) => x.target.at === at);
  if (!s) return 'There is nothing you can attack there.';
  if (pointsFor(g, me) < s.cost) return s.cost > 1 ? `Attacking again with that unit costs ${s.cost} action points.` : 'You have no action points left.';
  spend(g, me, s.cost);
  if (!s.ranged) {
    settleFight(g, u, s.target, s.outcome, r, at);
    return null;
  }
  u.attacks = (u.attacks ?? 0) + 1;
  u.seen = true;
  s.target.seen = true;
  const name = tileName(at, g.board.size);
  if (s.outcome === 'win') {
    remove(g, s.target);
    note(g, `${who(u, r)} shot ${lower(who(s.target, r))} at ${name}.`, 'shot', at);
  } else {
    s.target.hurt = true;
    note(g, `${who(u, r)} wounded ${lower(who(s.target, r))} at ${name}. One more arrow will bring it down.`, 'shot', at);
  }
  return null;
}

const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

/** Works out a fight, removes whoever fell and shows whoever is left. `known` is the outcome if it was already worked out. */
function settleFight(g: GameState, u: Unit, enemy: Unit, known: Outcome | undefined, r: Rules, at: number): Outcome {
  const out = known ?? fight(g.board, u, enemy, r);
  u.attacks = (u.attacks ?? 0) + 1;
  u.seen = true;
  enemy.seen = true;
  const [a, d, name] = [who(u, r), lower(who(enemy, r)), tileName(at, g.board.size)];
  if (out === 'win' || out === 'both') remove(g, enemy);
  if (out === 'lose' || out === 'both') remove(g, u);
  if (out === 'win') note(g, `${a} defeated ${d} at ${name}.`, 'fight', at);
  else if (r.units[u.kind].explodes) note(g, `${a} ran into ${d} at ${name}. The bomb went off and both were lost.`, 'blast', at);
  else if (out === 'both') note(g, `${a} and ${d} both fell at ${name}.`, 'fight', at);
  else note(g, `${a} ran into ${d} at ${name} and was lost.`, 'fight', at);
  return out;
}

function actPrep(g: GameState, me: Actor, a: Action, r: Rules, here: Here): string | null {
  const b = g.board;
  if (a.t === 'ready') {
    if (me.side === 'defender' && a.on && !hasGuard(b)) return 'Place at least one unit first.';
    if (me.side === 'defender' && a.on && !hasFlag(b)) return 'Plant your flag first.';
    if (me.side === 'attacker' && a.on && !canAttack(b, r)) return 'Pick at least one unit that can take land first.';
    g.ready = g.ready.filter((id) => id !== me.id);
    if (a.on === true) g.ready.push(me.id);
    settlePrep(g, r, here);
    return null;
  }
  if (g.ready.includes(me.id)) return 'You said you were ready. Take that back to change your setup.';
  const attacking = me.side === 'attacker';
  switch (a.t) {
    case 'place':
      return attacking ? recruit(b, a.item as Soldier, a.at, r) : place(b, a.item as Item, a.at, r);
    case 'clear':
      if (attacking) dismiss(b, a.at);
      else clearTile(b, a.at);
      return null;
    case 'clearAll':
      if (attacking) dismissAll(b);
      else clearDefence(b);
      return null;
    case 'suggest':
      if (attacking) suggestArmy(b, r);
      else suggestDefence(b, r);
      return null;
    default:
      return 'Wait for the battle to begin.';
  }
}
