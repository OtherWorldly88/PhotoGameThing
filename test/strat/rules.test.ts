import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CAMP_ROWS, held, inSight, newBoard, tileName, unitAt } from '../../shared/strat/board.ts';
import { fight, shoot, strikes } from '../../shared/strat/combat.ts';
import { ITEMS, rulesFor, type Rules } from '../../shared/strat/config.ts';
import { act, beginBattle, endTurn, newGame, releaseHolds, standDown } from '../../shared/strat/engine.ts';
import { marches, stepTo, steps } from '../../shared/strat/movement.ts';
import { pointsFor, teamPoints } from '../../shared/strat/points.ts';
import { armyCost, place, placed, recruited, spent, suggestArmy, suggestDefence } from '../../shared/strat/prep.ts';
import { inRange, rangeOf } from '../../shared/strat/structures.ts';
import { reclaimable, tilesToWin } from '../../shared/strat/territory.ts';
import type { GameState, Here, Kind, Side, Unit } from '../../shared/strat/types.ts';
import { boardFor, logFor, turnView } from '../../shared/strat/view.ts';

const A = { side: 'attacker', id: 'ann' } as const;
const B = { side: 'attacker', id: 'bob' } as const;
const D = { side: 'defender', id: 'dee' } as const;
/** The front row of the camp, above column x of an 8-wide board. */
const camp = (x: number) => x - 8;
const HERE: Here = { attacker: ['ann'], defender: ['dee'] };

/** An 8 by 8 battle with nobody on the board but one far-off unit a side, so games don't end by accident. */
function battle(here: Here = HERE, change: Partial<Rules> = {}) {
  const r: Rules = { ...rulesFor(here.attacker.length), ...change };
  if (!change.board) r.board = 8;
  const g = newGame(r);
  g.board.units = [];
  // most of these start mid-battle, with the attackers already holding the top two rows
  g.board.tiles.forEach((t, i) => void (i < 16 && (t.owner = 'attacker')));
  let n = 0;
  const add = (side: Side, kind: Kind, at: number, seen = side === 'attacker') => {
    const u: Unit = { id: `${side[0]}${n++}`, side, kind, at, seen };
    g.board.units.push(u);
    return u;
  };
  add('attacker', 'knight', at(7, 7));
  add('defender', 'knight', at(0, 0));
  add('defender', 'flag', at(7, 0));
  beginBattle(g, r, here);
  const defend = () => {
    if (g.turn === 'attacker') endTurn(g, r, here);
  };
  return { g, r, add, defend, here };
}
/** Rows are counted here from the defender's far edge, so 5 is their front row and 6 the attackers'. */
const at = (x: number, y: number) => (7 - y) * 8 + x;
const ok = (e: string | null) => assert.equal(e, null);

describe('the board', () => {
  it('has the size asked for at every player count', () => {
    for (const [n, size] of [[1, 12], [2, 14], [3, 16], [4, 18], [5, 20]]) assert.equal(newBoard(rulesFor(n)).tiles.length, size * size);
  });
  it('starts with every tile covered and the whole army off the board', () => {
    const g = newGame(rulesFor(1));
    suggestArmy(g.board, rulesFor(1));
    assert.equal(held(g.board, 'attacker'), 0);
    assert.ok(g.board.units.every((u) => u.at < 0));
    assert.equal(tileName(at(0, 7), 8), 'A1');
  });
  it('gives the defender more fighting units than the attackers can have', () => {
    for (let n = 1; n <= 5; n++) {
      const r = rulesFor(n);
      assert.ok(r.limits.knight + r.limits.archer > r.armyLimits.knight + r.armyLimits.archer, `with ${n}`);
    }
  });
});

describe('the size of the board', () => {
  it('can be chosen, and every match still fits and follows its own limits', () => {
    for (let n = 1; n <= 5; n++)
      for (const board of [8, 10, 12, 14, 16, 18, 20, 22, 24]) {
        const r = rulesFor(n, 1, { board });
        const g = newGame(r);
        suggestArmy(g.board, r);
        assert.equal(g.board.tiles.length, board * board);
        assert.equal(new Set(g.board.units.map((u) => u.at)).size, g.board.units.length);
        assert.ok(g.board.units.every((u) => u.at < 0 && u.at >= -CAMP_ROWS * board));
        assert.ok(r.limits.wall < board);
        suggestDefence(g.board, r);
        assert.ok(spent(g.board, r) <= r.budget && placed(g.board).knight > 0);
      }
  });
});

describe('setting up the attack', () => {
  const spot = (r: Rules, i: number) => i - CAMP_ROWS * r.board;
  it('starts empty, and takes units in the camp within the budget and the limits', () => {
    const r = rulesFor(1);
    const g = newGame(r);
    assert.equal(g.board.units.length, 0);
    ok(act(g, A, { t: 'place', item: 'knight', at: spot(r, 3) }, r, HERE));
    ok(act(g, A, { t: 'place', item: 'scout', at: spot(r, 4) }, r, HERE));
    for (const bad of [0, 5, spot(r, -1), -1.5]) assert.ok(act(g, A, { t: 'place', item: 'knight', at: bad }, r, HERE));
    for (const item of ['wall', 'tower', 'trap', 'dragon', '__proto__']) assert.ok(act(g, A, { t: 'place', item: item as 'wall', at: spot(r, 6) }, r, HERE), item);
    ok(act(g, A, { t: 'place', item: 'archer', at: spot(r, 3) }, r, HERE));
    assert.deepEqual(recruited(g.board), { knight: 0, archer: 1, scout: 1, bomber: 0 }, 'a new kind takes the old one\'s place');
    for (let i = 5; i < 5 + r.armyLimits.archer - 1; i++) ok(act(g, A, { t: 'place', item: 'archer', at: spot(r, i) }, r, HERE));
    assert.match(act(g, A, { t: 'place', item: 'archer', at: spot(r, 20) }, r, HERE)!, /at most/);
    assert.match(act(g, A, { t: 'place', item: 'knight', at: spot(r, 20) }, { ...r, armyBudget: armyCost(g.board, r) }, HERE)!, /enough/);
    ok(act(g, A, { t: 'clear', at: spot(r, 3) }, r, HERE));
    assert.ok(!unitAt(g.board, spot(r, 3)));
  });
  it('keeps the two sides out of each other\'s setup', () => {
    const r = rulesFor(1);
    const g = newGame(r);
    ok(act(g, A, { t: 'suggest' }, r, HERE));
    ok(act(g, D, { t: 'suggest' }, r, HERE));
    const [army, defence] = (['attacker', 'defender'] as const).map((s) => g.board.units.filter((u) => u.side === s).length);
    assert.ok(boardFor(g, 'defender').units.every((u) => u.side === 'defender') && boardFor(g, 'attacker').units.every((u) => u.side === 'attacker'));
    assert.ok(act(g, D, { t: 'place', item: 'knight', at: spot(r, 0) }, r, HERE));
    ok(act(g, D, { t: 'clear', at: spot(r, 14) }, r, HERE));
    ok(act(g, D, { t: 'clearAll' }, r, HERE));
    assert.deepEqual([g.board.units.length, defence > 0], [army, true]);
    ok(act(g, A, { t: 'clearAll' }, r, HERE));
    assert.equal(g.board.units.length, 0);
  });
  it('needs someone, and gives a team that picks nobody the suggested army', () => {
    const r = rulesFor(1);
    const g = newGame(r);
    assert.match(act(g, A, { t: 'ready', on: true }, r, HERE)!, /take land/);
    beginBattle(g, r, HERE);
    assert.deepEqual(recruited(g.board), r.army);
  });
  it('suggests an army that spends the budget at every size', () => {
    for (let n = 1; n <= 5; n++) {
      const r = rulesFor(n);
      const g = newGame(r);
      suggestArmy(g.board, r);
      assert.deepEqual(recruited(g.board), r.army);
      assert.equal(armyCost(g.board, r), r.armyBudget);
    }
  });
});

describe('marching in', () => {
  const fresh = () => {
    const b = battle();
    b.g.board.tiles.forEach((t) => (t.owner = 'defender'));
    return b;
  };
  it('is at the top of the unit\'s own column, from either row, for the cost of a step', () => {
    const { g, r, add, here } = fresh();
    const k = add('attacker', 'knight', camp(3) - 8);
    add('attacker', 'scout', camp(3));
    assert.deepEqual(steps(g.board, k, r).map((s) => [s.to, s.cost]), [[at(3, 7), 2], [camp(2) - 8, 1], [camp(4) - 8, 1]]);
    assert.ok(act(g, A, { t: 'move', unit: k.id, to: at(4, 7) }, r, here), 'not into the next column');
    ok(act(g, A, { t: 'move', unit: k.id, to: at(3, 7) }, r, here));
    assert.equal(k.at, at(3, 7));
    assert.equal(g.board.tiles[k.at].owner, 'attacker');
    assert.equal(pointsFor(g, A), r.attackerAp - 2);
    assert.ok(act(g, A, { t: 'move', unit: k.id, to: camp(3) }, r, here), 'and there is no way back');
  });
  it('is stopped by a wall, fights whoever is there, and sets off traps', () => {
    const { g, r, add, here } = fresh();
    g.board.tiles[at(0, 7)].structure = 'wall';
    g.board.tiles[at(1, 7)].trap = true;
    const e = add('defender', 'archer', at(2, 7));
    const [a, b] = [add('attacker', 'knight', camp(0)), add('attacker', 'knight', camp(2))];
    assert.match(act(g, A, { t: 'move', unit: a.id, to: at(0, 7) }, r, here)!, /wall/);
    ok(act(g, A, { t: 'move', unit: a.id, to: camp(1) }, r, here));
    ok(act(g, A, { t: 'move', unit: a.id, to: at(1, 7) }, r, here));
    ok(act(g, A, { t: 'move', unit: b.id, to: at(2, 7) }, r, here));
    assert.ok(!g.board.units.includes(a) && !g.board.units.includes(e) && b.at === at(2, 7));
  });
  it('comes before any fighting, and nobody can reach a unit in the camp', () => {
    const { g, r, add, here } = fresh();
    const e = add('defender', 'knight', at(0, 7), true);
    const a = add('attacker', 'archer', camp(0));
    assert.deepEqual(strikes(g.board, a, r), []);
    assert.deepEqual(strikes(g.board, e, r), []);
    assert.ok(act(g, A, { t: 'attack', unit: a.id, at: e.at }, r, here));
  });
  it('keeps the battle alive while someone who can take land is still waiting', () => {
    const { g, r, add, here } = fresh();
    g.board.units = g.board.units.filter((u) => u.side === 'defender');
    g.board.tiles[at(1, 7)].trap = true;
    const [a] = [add('attacker', 'knight', camp(1)), add('attacker', 'knight', camp(5))];
    ok(act(g, A, { t: 'move', unit: a.id, to: at(1, 7) }, r, here));
    assert.equal(g.phase, 'battle');
  });
});

describe('moving and capturing', () => {
  it('costs 1 on your own land and 2 onto enemy land, which changes hands', () => {
    const { g, r, add, here } = battle();
    const k = add('attacker', 'knight', at(2, 7));
    ok(act(g, A, { t: 'move', unit: k.id, to: at(2, 6) }, r, here));
    assert.equal(pointsFor(g, A), r.attackerAp - 1);
    ok(act(g, A, { t: 'move', unit: k.id, to: at(2, 5) }, r, here));
    assert.equal(pointsFor(g, A), r.attackerAp - 3);
    assert.equal(g.board.tiles[at(2, 5)].owner, 'attacker');
  });
  it('is in a straight line, never diagonal, never off the edge or round it', () => {
    const { g, r, add, here } = battle();
    const k = add('attacker', 'knight', at(7, 6));
    for (const to of [at(5, 5), at(6, 5), at(0, 7), -1, 64, 1.5]) assert.ok(act(g, A, { t: 'move', unit: k.id, to }, r, here));
    assert.equal(k.at, at(7, 6));
    assert.equal(pointsFor(g, A), r.attackerAp);
  });
  it('is refused when there are too few points', () => {
    const { g, r, add, here } = battle();
    const k = add('attacker', 'knight', at(2, 6));
    g.ap = { shared: 0, by: { ann: 1 } };
    assert.match(act(g, A, { t: 'move', unit: k.id, to: at(2, 5) }, r, here)!, /costs 2/);
    assert.equal(k.at, at(2, 6));
  });
  it('lets Scouts take land like the others', () => {
    const { g, r, add, here } = battle();
    const s = add('attacker', 'scout', at(2, 6));
    ok(act(g, A, { t: 'move', unit: s.id, to: at(2, 5) }, r, here));
    assert.equal(g.board.tiles[at(2, 5)].owner, 'attacker');
    assert.equal(pointsFor(g, A), r.attackerAp - 2);
  });
  it('is only for your own units, on your own turn', () => {
    const { g, r, add, here } = battle();
    const k = add('attacker', 'knight', at(2, 7));
    const e = add('defender', 'knight', at(2, 3));
    assert.ok(act(g, A, { t: 'move', unit: e.id, to: at(2, 4) }, r, here));
    assert.ok(act(g, D, { t: 'move', unit: e.id, to: at(2, 4) }, r, here));
    endTurn(g, r, here);
    assert.ok(act(g, A, { t: 'move', unit: k.id, to: at(2, 6) }, r, here));
    ok(act(g, D, { t: 'move', unit: e.id, to: at(2, 4) }, r, here));
  });
  it("lets the defender's units take land back by walking onto it", () => {
    const { g, r, add, defend, here } = battle();
    const e = add('defender', 'knight', at(2, 5));
    defend();
    ok(act(g, D, { t: 'move', unit: e.id, to: at(2, 6) }, r, here));
    assert.equal(g.board.tiles[at(2, 6)].owner, 'defender');
    assert.equal(pointsFor(g, D), r.defenderAp - 1, 'for 1 point: cheaper than from afar');
  });
});

describe('marching', () => {
  const costs = (g: { board: Parameters<typeof marches>[0] }, u: Parameters<typeof marches>[1], r: Parameters<typeof marches>[2], points?: number) => Object.fromEntries(marches(g.board, u, r, points).map((m) => [m.to, m.cost]));
  it('goes as far in a straight line as the points last, paying for every tile', () => {
    const { g, r, add, here } = battle();
    const k = add('attacker', 'knight', at(1, 6));
    const c = costs(g, k, r, 5);
    assert.deepEqual([c[at(1, 5)], c[at(1, 4)], c[at(1, 3)]], [2, 4, undefined]);
    assert.equal(c[at(2, 5)], undefined, 'no corners');
    g.ap = { shared: 1, by: { [A.id]: 4 } };
    assert.match(act(g, A, { t: 'move', unit: k.id, to: at(1, 3) }, r, here)!, /costs 6/);
    ok(act(g, A, { t: 'move', unit: k.id, to: at(1, 4) }, r, here));
    assert.equal(k.at, at(1, 4));
    assert.ok([5, 4].every((y) => g.board.tiles[at(1, y)].owner === 'attacker'));
    assert.equal(pointsFor(g, A), 1);
    assert.deepEqual(logFor(g, 'defender').filter((e) => e.kind === 'capture').map((e) => e.text), ['The attacking Knight took 2 tiles, B3 to B4.']);
  });
  it('marches in from the camp down its own column', () => {
    const { g, r, add, here } = battle();
    for (const t of g.board.tiles) t.owner = 'defender';
    const size = g.board.size;
    const k = add('attacker', 'knight', 2 - size);
    ok(act(g, A, { t: 'move', unit: k.id, to: at(2, 5) }, r, here));
    assert.ok([7, 6, 5].every((y) => g.board.tiles[at(2, y)].owner === 'attacker'));
  });
  it('stops short of walls, its own side, known enemies and known traps', () => {
    const { g, r, add } = battle();
    const k = add('attacker', 'knight', at(3, 6));
    const far = () => at(3, 3) in costs(g, k, r);
    assert.ok(far());
    g.board.tiles[at(3, 4)].structure = 'wall';
    assert.ok(!far());
    g.board.tiles[at(3, 4)].structure = null;
    Object.assign(g.board.tiles[at(3, 4)], { trap: true, found: true });
    assert.ok(!far());
    g.board.tiles[at(3, 4)].found = false;
    assert.ok(far(), 'a trap nobody has found is no reason to stop: that would give it away');
    const e = add('defender', 'knight', at(3, 5));
    assert.ok(far(), 'nor is a hidden unit');
    e.seen = true;
    assert.ok(!far());
  });
  it('halts at a hidden trap or enemy, and keeps the points for the rest of the way', () => {
    for (const what of ['trap', 'knight'] as const) {
      const { g, r, add, here } = battle();
      const k = add('attacker', 'knight', at(1, 6));
      if (what === 'trap') g.board.tiles[at(1, 4)].trap = true;
      else add('defender', 'knight', at(1, 4));
      ok(act(g, A, { t: 'move', unit: k.id, to: at(1, 2) }, r, here));
      assert.ok(!g.board.units.includes(k), what);
      assert.equal(pointsFor(g, A), r.attackerAp - 4);
      assert.equal(g.board.tiles[at(1, 3)].owner, 'defender');
    }
  });
  it('halts an attacker that uncovers something, but not a defender that is seen on its way', () => {
    const { g, r, add, defend, here } = battle();
    const s = add('attacker', 'scout', at(1, 6));
    const e = add('defender', 'knight', at(2, 3));
    ok(act(g, A, { t: 'move', unit: s.id, to: at(1, 1) }, r, here));
    assert.equal(s.at, at(1, 4));
    assert.ok(e.seen);
    defend();
    e.at = at(5, 4);
    e.seen = false;
    ok(act(g, D, { t: 'move', unit: e.id, to: at(3, 4) }, r, here));
    ok(act(g, D, { t: 'move', unit: e.id, to: at(3, 1) }, r, here));
    assert.equal(e.at, at(3, 1));
  });
});

describe('reclaiming', () => {
  it('costs 2, needs an empty tile touching defender land, and can be chained', () => {
    const { g, r, add, defend, here } = battle();
    add('attacker', 'scout', at(3, 6));
    defend();
    assert.ok(act(g, D, { t: 'reclaim', at: at(3, 6) }, r, here), 'occupied');
    assert.ok(act(g, D, { t: 'reclaim', at: at(4, 7) }, r, here), 'not touching');
    ok(act(g, D, { t: 'reclaim', at: at(4, 6) }, r, here));
    ok(act(g, D, { t: 'reclaim', at: at(4, 7) }, r, here));
    assert.equal(pointsFor(g, D), r.defenderAp - 4);
    assert.equal(g.board.tiles[at(4, 7)].owner, 'defender');
    g.ap = { shared: 0, by: { dee: 1 } };
    assert.match(act(g, D, { t: 'reclaim', at: at(5, 6) }, r, here)!, /costs 2/);
  });
  it('does not count diagonals', () => {
    const { g } = battle();
    for (const t of g.board.tiles) t.owner = 'attacker';
    g.board.tiles[at(3, 3)].owner = 'defender';
    assert.deepEqual(reclaimable(g.board).sort((a, b) => a - b), [at(3, 2), at(2, 3), at(4, 3), at(3, 4)].sort((a, b) => a - b));
  });
  it('is not for attackers', () => {
    const { g, r, here } = battle();
    assert.ok(act(g, A, { t: 'reclaim', at: at(4, 6) }, r, here));
  });
  it('gives a tower back its use to the defender', () => {
    const { g, r, add, defend, here } = battle();
    g.board.tiles[at(4, 6)].structure = 'tower';
    defend();
    ok(act(g, D, { t: 'reclaim', at: at(4, 6) }, r, here));
    const a = add('defender', 'archer', at(4, 6));
    assert.equal(rangeOf(g.board, a, r), 3);
  });
});

describe('fighting', () => {
  it('goes to the higher rank, and equal ranks both fall', () => {
    const { g, r, add } = battle();
    const k = add('attacker', 'knight', at(1, 6));
    const a = add('defender', 'archer', at(1, 5));
    const k2 = add('defender', 'knight', at(2, 6));
    assert.equal(fight(g.board, k, a, r), 'win');
    assert.equal(fight(g.board, a, k, r), 'lose');
    assert.equal(fight(g.board, k, k2, r), 'both');
  });
  it('uses the matchup table when one is set', () => {
    const { g, r, add } = battle(HERE, { matchups: { archer: { knight: 2 } } });
    assert.equal(fight(g.board, add('attacker', 'archer', at(1, 6)), add('defender', 'knight', at(1, 5)), r), 'win');
  });
  it('captures the tile after beating a hidden enemy, for 2 points in all', () => {
    const { g, r, add, here } = battle();
    const k = add('attacker', 'knight', at(1, 6));
    const e = add('defender', 'archer', at(1, 5));
    ok(act(g, A, { t: 'move', unit: k.id, to: at(1, 5) }, r, here));
    assert.ok(!g.board.units.includes(e));
    assert.equal(k.at, at(1, 5));
    assert.equal(g.board.tiles[at(1, 5)].owner, 'attacker');
    assert.equal(pointsFor(g, A), r.attackerAp - 2);
  });
  it('leaves the land alone when the unit is lost, and still spends the points', () => {
    const { g, r, add, here } = battle();
    const a = add('attacker', 'archer', at(1, 6));
    const e = add('defender', 'knight', at(1, 5));
    ok(act(g, A, { t: 'move', unit: a.id, to: at(1, 5) }, r, here));
    assert.ok(!g.board.units.includes(a));
    assert.equal(g.board.tiles[at(1, 5)].owner, 'defender');
    assert.equal(pointsFor(g, A), r.attackerAp - 2);
    assert.ok(e.seen, 'the survivor is now in the open');
  });
  it('lets a Scout or Bomber that walks into someone hidden be lost', () => {
    for (const kind of ['scout', 'bomber'] as const) {
      const { g, r, add, here } = battle();
      const u = add('attacker', kind, at(1, 6));
      add('defender', 'archer', at(1, 5));
      ok(act(g, A, { t: 'move', unit: u.id, to: at(1, 5) }, r, here));
      assert.ok(!g.board.units.includes(u));
    }
  });
  it('takes both when a Bomber walks into an enemy, but only the Bomber when it is attacked', () => {
    const { g, r, add, defend, here } = battle();
    const [b1, b2, b3, b4] = [1, 3, 5, 6].map((x) => add('attacker', 'bomber', at(x, 6)));
    const [hidden, seen, k, archer] = [add('defender', 'knight', at(1, 5)), add('defender', 'archer', at(3, 5), true), add('defender', 'knight', at(5, 5)), add('defender', 'archer', at(6, 5))];
    const gone = (...units: Unit[]) => units.every((u) => !g.board.units.includes(u));
    ok(act(g, A, { t: 'move', unit: b1.id, to: hidden.at }, r, here));
    assert.ok(gone(b1, hidden));
    assert.match(logFor(g, 'attacker').at(-1)!.text, /bomb went off/);
    const step = stepTo(g.board, b2, seen.at, r);
    assert.equal(typeof step !== 'string' && step.outcome, 'both');
    ok(act(g, A, { t: 'move', unit: b2.id, to: seen.at }, r, here));
    assert.ok(gone(b2, seen));
    assert.equal(g.board.tiles[at(3, 5)].owner, 'defender', 'nobody is left to take the tile');
    defend();
    ok(act(g, D, { t: 'move', unit: k.id, to: b3.at }, r, here));
    ok(act(g, D, { t: 'attack', unit: archer.id, at: b4.at }, r, here));
    assert.ok(gone(b3, b4) && g.board.units.includes(k) && g.board.units.includes(archer));
  });
  it('strikes the next tile for 1 without moving', () => {
    const { g, r, add, here } = battle();
    const k = add('attacker', 'knight', at(1, 6));
    const e = add('defender', 'archer', at(1, 5), true);
    ok(act(g, A, { t: 'attack', unit: k.id, at: e.at }, r, here));
    assert.equal(k.at, at(1, 6));
    assert.ok(!g.board.units.includes(e));
    assert.equal(pointsFor(g, A), r.attackerAp - 1);
    assert.equal(g.board.tiles[at(1, 5)].owner, 'defender');
  });
  it('costs the same unit 1 more each time in a turn, whether it shoots or storms, but not the next unit', () => {
    const { g, r, add, defend, here } = battle();
    const a = add('attacker', 'archer', at(3, 6));
    const k = add('attacker', 'knight', at(1, 6));
    const foes = [2, 3, 4].map((x) => add('defender', 'archer', at(x, 5), true));
    for (const [i, e] of foes.entries()) {
      const before = pointsFor(g, A);
      assert.equal(strikes(g.board, a, r)[0].cost, i + 1);
      ok(act(g, A, { t: 'attack', unit: a.id, at: e.at }, r, here));
      assert.equal(before - pointsFor(g, A), i + 1);
    }
    const [one, two] = [add('defender', 'archer', at(1, 5), true), add('defender', 'archer', at(1, 4), true)];
    const cost = (to: number) => steps(g.board, k, r).find((s) => s.to === to)!.cost;
    assert.equal(cost(one.at), 2);
    ok(act(g, A, { t: 'move', unit: k.id, to: one.at }, r, here));
    assert.deepEqual([cost(two.at), cost(at(0, 5))], [3, 2], 'only an attack costs more');
    g.ap = { shared: 0, by: { ann: 1 } };
    assert.match(act(g, A, { t: 'attack', unit: k.id, at: two.at }, r, here)!, /costs 2/);
    defend();
    endTurn(g, r, here);
    assert.equal(strikes(g.board, k, r)[0].cost, 1, 'a new turn starts afresh');
  });
  it('never lets a Scout start one', () => {
    const { g, r, add, here } = battle();
    const u = add('attacker', 'scout', at(1, 6));
    const e = add('defender', 'archer', at(1, 5), true);
    assert.ok(act(g, A, { t: 'attack', unit: u.id, at: e.at }, r, here));
    assert.ok(act(g, A, { t: 'move', unit: u.id, to: e.at }, r, here));
  });
});

describe('archers, towers and walls', () => {
  it('shoot one tile, or three from a tower their side holds', () => {
    const { g, r, add } = battle();
    const a = add('defender', 'archer', at(3, 3));
    assert.equal(rangeOf(g.board, a, r), 1);
    g.board.tiles[a.at].structure = 'tower';
    assert.equal(rangeOf(g.board, a, r), 3);
    g.board.tiles[a.at].owner = 'attacker';
    assert.equal(rangeOf(g.board, a, r), 1);
  });
  it('shoot diagonally, but still move only straight', () => {
    const { g, r, add, here } = battle();
    const a = add('attacker', 'archer', at(3, 6));
    const e = add('defender', 'archer', at(4, 5), true);
    assert.equal(strikes(g.board, a, r)[0].target, e);
    assert.ok(!steps(g.board, a, r).some((s) => s.to === e.at));
    ok(act(g, A, { t: 'attack', unit: a.id, at: e.at }, r, here));
    assert.ok(!g.board.units.includes(e));
  });
  it('wound a Knight with one arrow and bring it down with the next', () => {
    const { g, r, add, here } = battle();
    const a = add('attacker', 'archer', at(3, 6));
    const k = add('defender', 'knight', at(3, 5), true);
    ok(act(g, A, { t: 'attack', unit: a.id, at: k.at }, r, here));
    assert.ok(k.hurt && g.board.units.includes(k));
    assert.match(logFor(g, 'attacker').at(-1)!.text, /wounded/);
    ok(act(g, A, { t: 'attack', unit: a.id, at: k.at }, r, here));
    assert.ok(!g.board.units.includes(k));
  });
  it('cannot shoot through a wall', () => {
    const { g } = battle();
    g.board.tiles[at(3, 4)].structure = 'wall';
    const seen = inSight(g.board, at(3, 3), 3, false);
    assert.ok(!seen.includes(at(3, 4)) && !seen.includes(at(3, 5)));
    assert.ok(seen.includes(at(6, 3)));
  });
  it('protects whoever stands in a tower from blades and arrows', () => {
    const { g, r, add } = battle();
    const a = add('attacker', 'archer', at(3, 6));
    const k = add('attacker', 'knight', at(2, 5));
    const e = add('defender', 'archer', at(3, 5), true);
    assert.equal(shoot(g.board, a, e, r), 'win');
    assert.equal(fight(g.board, k, e, r), 'win');
    g.board.tiles[e.at].structure = 'tower';
    assert.equal(shoot(g.board, a, e, r), 'wound');
    assert.equal(fight(g.board, k, e, r), 'both');
  });
  it('shoot and see over walls from a tower their side holds', () => {
    const { g, r, add, defend, here } = battle();
    g.board.tiles[at(3, 5)].structure = 'tower';
    g.board.tiles[at(3, 4)].structure = 'wall';
    const a = add('attacker', 'archer', at(3, 6));
    const e = add('defender', 'archer', at(3, 3));
    ok(act(g, A, { t: 'move', unit: a.id, to: at(3, 5) }, r, here));
    assert.ok(e.seen, 'uncovered behind the wall');
    assert.ok(!inRange(g.board, a, r).includes(at(3, 4)), 'the wall itself is no target');
    defend();
    assert.equal(strikes(g.board, e, r).length, 0, 'one on the ground can\'t shoot back');
    g.board.tiles[at(3, 3)].structure = 'tower';
    ok(act(g, D, { t: 'attack', unit: e.id, at: a.at }, r, here));
    assert.ok(a.hurt || !g.board.units.includes(a));
  });
  it('gives the tower to attackers who take it', () => {
    const { g, r, add, here } = battle();
    g.board.tiles[at(3, 5)].structure = 'tower';
    const a = add('attacker', 'archer', at(3, 6));
    ok(act(g, A, { t: 'move', unit: a.id, to: at(3, 5) }, r, here));
    assert.equal(rangeOf(g.board, a, r), 3);
  });
  it('blocks everyone but a Bomber at a wall, whoever owns the tile', () => {
    const { g, r, add } = battle();
    g.board.tiles[at(3, 5)].structure = 'wall';
    const from = at(3, 6);
    for (const kind of ['scout', 'knight', 'archer'] as const) {
      const u = add('attacker', kind, from);
      assert.equal(stepTo(g.board, u, at(3, 5), r), 'wall');
      g.board.tiles[at(3, 5)].owner = 'attacker';
      assert.equal(stepTo(g.board, u, at(3, 5), r), 'wall');
      g.board.tiles[at(3, 5)].owner = 'defender';
      g.board.units.pop();
    }
    assert.notEqual(stepTo(g.board, add('attacker', 'bomber', from), at(3, 5), r), 'wall');
  });
  it('spends a point on a shot and shows the shooter', () => {
    const { g, r, add, defend, here } = battle();
    const a = add('defender', 'archer', at(3, 5));
    const s = add('attacker', 'scout', at(3, 6));
    defend();
    ok(act(g, D, { t: 'attack', unit: a.id, at: s.at }, r, here));
    assert.ok(!g.board.units.includes(s) && a.seen);
    assert.equal(pointsFor(g, D), r.defenderAp - 1);
  });
});

describe('traps and Bombers', () => {
  it('destroys the unit, uses up the trap and leaves the land', () => {
    const { g, r, add, here } = battle();
    g.board.tiles[at(1, 5)].trap = true;
    const k = add('attacker', 'knight', at(1, 6));
    ok(act(g, A, { t: 'move', unit: k.id, to: at(1, 5) }, r, here));
    assert.ok(!g.board.units.includes(k));
    assert.deepEqual(g.board.tiles[at(1, 5)], { owner: 'defender', structure: null, trap: false });
  });
  it('lets a unit set to survive go on to take the tile', () => {
    const base = rulesFor(1);
    const { g, r, add, here } = battle(HERE, { units: { ...base.units, knight: { ...base.units.knight, trap: 'survives' } } });
    g.board.tiles[at(1, 5)].trap = true;
    const k = add('attacker', 'knight', at(1, 6));
    ok(act(g, A, { t: 'move', unit: k.id, to: at(1, 5) }, r, here));
    assert.equal(k.at, at(1, 5));
    assert.deepEqual(g.board.tiles[at(1, 5)], { owner: 'attacker', structure: null, trap: false });
  });
  it("does not go off under the defender's own units", () => {
    const { g, r, add, defend, here } = battle();
    g.board.tiles[at(1, 4)].trap = true;
    const e = add('defender', 'knight', at(1, 3));
    defend();
    ok(act(g, D, { t: 'move', unit: e.id, to: at(1, 4) }, r, here));
    assert.ok(g.board.tiles[at(1, 4)].trap && e.at === at(1, 4));
  });
  it('blows up everything on a tile with a structure, and only that tile', () => {
    const { g, r, add, here } = battle();
    Object.assign(g.board.tiles[at(1, 5)], { structure: 'tower', trap: true });
    g.board.tiles[at(2, 5)].structure = 'wall';
    const inside = add('defender', 'archer', at(1, 5));
    const beside = add('defender', 'archer', at(0, 5));
    const u = add('attacker', 'bomber', at(1, 6));
    ok(act(g, A, { t: 'move', unit: u.id, to: at(1, 5) }, r, here));
    assert.deepEqual(g.board.tiles[at(1, 5)], { owner: 'defender', structure: null, trap: false });
    assert.ok(!g.board.units.includes(u) && !g.board.units.includes(inside));
    assert.ok(g.board.units.includes(beside));
    assert.equal(g.board.tiles[at(2, 5)].structure, 'wall');
  });
});

describe('preparing', () => {
  it('keeps to the budget, the limits and the defender\'s side', () => {
    const r = rulesFor(1, 1, { board: 8 });
    const b = newBoard(r);
    assert.match(place(b, 'knight', at(0, 7), r)!, /top row/);
    for (let i = 0; i < r.limits.wall; i++) ok(place(b, 'wall', 63 - i, r));
    assert.match(place(b, 'wall', 20, r)!, /at most/);
    assert.ok(place(b, 'knight', 63, r), 'nothing goes on a wall');
    const tight = { ...r, budget: spent(b, r) + 1 };
    assert.match(place(b, 'knight', 20, tight)!, /enough/);
  });
  it('keeps walls cheaper than towers, and too few to seal the board', () => {
    for (let n = 1; n <= 5; n++) {
      const r = rulesFor(n);
      assert.ok(r.price.wall < r.price.tower);
      assert.ok(r.limits.wall < r.board);
    }
  });
  it('suggests a full setup that follows the same rules', () => {
    for (let n = 1; n <= 5; n++) {
      const r = rulesFor(n);
      const b = newBoard(r);
      suggestDefence(b, r);
      const c = placed(b);
      assert.ok(spent(b, r) <= r.budget && spent(b, r) > r.budget - 3);
      for (const i of ITEMS) assert.ok(c[i] <= r.limits[i]);
      assert.ok(c.knight + c.archer > r.army.knight + r.army.archer, `more fighters than the attackers at ${n}`);
    }
  });
  it('starts only once the defender and every attacker are ready', () => {
    const r = rulesFor(2);
    const g = newGame(r);
    const here: Here = { attacker: ['ann', 'bob'], defender: ['dee'] };
    assert.ok(act(g, D, { t: 'ready', on: true }, r, here), 'needs a unit first');
    ok(act(g, D, { t: 'suggest' }, r, here));
    ok(act(g, D, { t: 'ready', on: true }, r, here));
    ok(act(g, A, { t: 'suggest' }, r, here));
    ok(act(g, A, { t: 'ready', on: true }, r, here));
    assert.equal(g.phase, 'prep');
    ok(act(g, B, { t: 'ready', on: true }, r, here));
    assert.equal(g.phase, 'battle');
  });
});

describe('the team', () => {
  const two: Here = { attacker: ['ann', 'bob'], defender: ['dee'] };
  it('shares its points out and lets anyone use what is passed back', () => {
    const { g, r, add, here } = battle(two);
    assert.equal(teamPoints(g), r.attackerAp);
    const each = g.ap.by.ann;
    ok(act(g, A, { t: 'pass' }, r, here));
    assert.equal(g.turn, 'attacker', 'passing does not end the turn');
    assert.equal(g.ap.shared, r.attackerAp - each);
    assert.equal(pointsFor(g, B), r.attackerAp);
    g.ap.by.bob = 1;
    const k = add('attacker', 'knight', at(2, 6));
    ok(act(g, B, { t: 'move', unit: k.id, to: at(2, 5) }, r, here));
    assert.equal(g.ap.by.bob, 0);
    assert.equal(g.ap.shared, r.attackerAp - each - 1);
  });
  it('can hand points to a teammate, which brings them back in', () => {
    const { g, r, here } = battle(two);
    ok(act(g, B, { t: 'pass' }, r, here));
    ok(act(g, A, { t: 'give', to: 'bob', n: 2 }, r, here));
    assert.equal(g.ap.by.bob, 2);
    assert.ok(!g.passed.includes('bob'));
    for (const n of [0, -3, 99, 1.5]) assert.ok(act(g, A, { t: 'give', to: 'bob', n }, r, here));
  });
  it('ends the turn only when everyone has passed or asked to', () => {
    const { g, r, here } = battle(two);
    ok(act(g, A, { t: 'endTurn', on: true }, r, here));
    assert.equal(g.turn, 'attacker');
    ok(act(g, B, { t: 'pass' }, r, here));
    assert.equal(g.turn, 'defender');
    ok(act(g, D, { t: 'endTurn', on: true }, r, here));
    assert.equal(g.turn, 'attacker');
    assert.equal(g.round, 2);
    assert.equal(teamPoints(g), r.attackerAp);
  });
  it('lets one player hold a unit at a time, and frees it after a move, a let-go, a drop-out or a wait', () => {
    const { g, r, add, here } = battle(two);
    const k = add('attacker', 'knight', at(2, 7));
    const s = add('attacker', 'scout', at(4, 7));
    ok(act(g, A, { t: 'hold', unit: k.id }, r, here, 0));
    assert.equal(pointsFor(g, A), g.ap.by.ann + g.ap.shared);
    assert.ok(act(g, B, { t: 'hold', unit: k.id }, r, here, 0));
    assert.ok(act(g, B, { t: 'move', unit: k.id, to: at(2, 6) }, r, here, 0));
    ok(act(g, A, { t: 'move', unit: k.id, to: at(2, 6) }, r, here, 0));
    ok(act(g, B, { t: 'hold', unit: k.id }, r, here, 0));
    ok(act(g, B, { t: 'hold', unit: s.id }, r, here, 0));
    assert.deepEqual(Object.keys(g.held), [s.id], 'picking another lets the first go');
    releaseHolds(g, r, here, r.holdSeconds * 1000 + 1);
    assert.deepEqual(g.held, {});
    ok(act(g, B, { t: 'hold', unit: s.id }, r, here, 0));
    standDown(g, 'bob');
    assert.deepEqual(g.held, {});
    assert.equal(g.ap.by.bob, 0);
    assert.equal(teamPoints(g), r.attackerAp - 1);
  });
});

describe('several defenders', () => {
  const E = { side: 'defender', id: 'eve' } as const;
  const teams: Here = { attacker: ['ann'], defender: ['dee', 'eve'] };
  it('share points, holds and the end of the turn just as attackers do', () => {
    const { g, r, add, defend, here } = battle(teams);
    const k = add('defender', 'knight', at(3, 3));
    defend();
    assert.equal(teamPoints(g), r.defenderAp);
    assert.equal(pointsFor(g, A), 0, "attackers can't touch them");
    ok(act(g, D, { t: 'hold', unit: k.id }, r, here));
    assert.match(act(g, E, { t: 'move', unit: k.id, to: at(3, 4) }, r, here)!, /teammate/);
    ok(act(g, D, { t: 'give', to: 'eve', n: 1 }, r, here));
    assert.ok(act(g, D, { t: 'give', to: 'ann', n: 1 }, r, here), 'never to the other side');
    ok(act(g, D, { t: 'pass' }, r, here));
    assert.equal(g.turn, 'defender');
    assert.equal(turnView(g, 'attacker'), null);
    ok(act(g, E, { t: 'endTurn', on: true }, r, here));
    assert.equal(g.turn, 'attacker');
  });
  it('must all be ready before the battle, and can build together', () => {
    const r = rulesFor(1, 2);
    const g = newGame(r);
    ok(act(g, D, { t: 'place', item: 'knight', at: at(1, 1) }, r, teams));
    ok(act(g, E, { t: 'place', item: 'flag', at: at(3, 1) }, r, teams));
    ok(act(g, D, { t: 'ready', on: true }, r, teams));
    ok(act(g, A, { t: 'suggest' }, r, teams));
    ok(act(g, A, { t: 'ready', on: true }, r, teams));
    assert.ok(act(g, D, { t: 'clearAll' }, r, teams));
    ok(act(g, E, { t: 'place', item: 'archer', at: at(2, 1) }, r, teams));
    assert.equal(g.phase, 'prep');
    ok(act(g, E, { t: 'ready', on: true }, r, teams));
    assert.equal(g.phase, 'battle');
  });
});

describe('action points', () => {
  it('come two for the attackers to one for the defence, at every size', () => {
    for (let n = 1; n <= 5; n++)
      for (let d = 1; d <= 5; d++)
        for (const board of [undefined, 8, 24]) {
          const r = rulesFor(n, d, { board });
          assert.ok(Math.abs(r.attackerAp - 2 * r.defenderAp) <= 1, `${n} against ${d}: ${r.attackerAp} to ${r.defenderAp}`);
        }
  });
});

describe('winning', () => {
  it('takes half of the land', () => assert.equal(tilesToWin(newBoard(rulesFor(1)), rulesFor(1)), Math.ceil(144 * 0.5)));
  it('goes to the attackers when they hold enough land', () => {
    const { g, r, add, here } = battle();
    let need = tilesToWin(g.board, r) - held(g.board, 'attacker') - 1;
    for (const [i, t] of g.board.tiles.entries()) if (need > 0 && t.owner === 'defender' && i !== at(2, 5)) (t.owner = 'attacker'), need--;
    const k = add('attacker', 'knight', at(2, 6));
    ok(act(g, A, { t: 'move', unit: k.id, to: at(2, 5) }, r, here));
    assert.equal(g.winner, 'attacker');
    assert.ok(act(g, A, { t: 'pass' }, r, here));
  });
  it('goes to the defender when time runs out or no attacker is left', () => {
    const one = battle();
    one.g.round = one.r.win.rounds;
    one.defend();
    ok(act(one.g, D, { t: 'endTurn', on: true }, one.r, HERE));
    assert.equal(one.g.winner, 'defender');
    const two = battle();
    two.g.board.units = two.g.board.units.filter((u) => u.side === 'defender');
    const spy = two.add('attacker', 'scout', at(7, 7));
    const k = two.add('attacker', 'knight', at(1, 6));
    two.g.board.tiles[at(1, 5)].trap = true;
    two.g.board.tiles[at(7, 6)].trap = true;
    ok(act(two.g, A, { t: 'move', unit: k.id, to: at(1, 5) }, two.r, HERE));
    assert.equal(two.g.phase, 'battle', 'a Scout can still find the flag');
    ok(act(two.g, A, { t: 'move', unit: spy.id, to: at(7, 6) }, two.r, HERE));
    assert.equal(two.g.winner, 'defender');
  });
});

describe('the flag', () => {
  it('has to be planted, on a tile of its own, and there is only one', () => {
    const r = rulesFor(1, 1, { board: 8 });
    const g = newGame(r);
    ok(act(g, D, { t: 'place', item: 'knight', at: at(1, 1) }, r, HERE));
    assert.match(act(g, D, { t: 'ready', on: true }, r, HERE)!, /flag/);
    assert.match(act(g, D, { t: 'place', item: 'flag', at: at(1, 1) }, r, HERE)!, /empty/);
    assert.match(act(g, D, { t: 'place', item: 'flag', at: at(1, 7) }, r, HERE)!, /top row/);
    ok(act(g, D, { t: 'place', item: 'flag', at: at(2, 1) }, r, HERE));
    ok(act(g, D, { t: 'place', item: 'flag', at: at(3, 1) }, r, HERE));
    assert.deepEqual(g.board.units.filter((u) => u.kind === 'flag').map((u) => u.at), [at(3, 1)], 'planting it again moves it');
    for (const item of ['trap', 'wall', 'tower', 'knight'] as const) assert.ok(act(g, D, { t: 'place', item, at: at(3, 1) }, r, HERE), item);
    assert.ok(act(g, A, { t: 'place', item: 'flag', at: -4 }, r, HERE), 'attackers have none');
    ok(act(g, D, { t: 'ready', on: true }, r, HERE));
    const alone = newGame(r);
    ok(act(alone, D, { t: 'place', item: 'flag', at: at(3, 1) }, r, HERE));
    assert.match(act(alone, D, { t: 'ready', on: true }, r, HERE)!, /unit/);
  });
  it('is planted for a defence that runs out of time, even on a full board', () => {
    const r = rulesFor(1, 1, { board: 8 });
    const g = newGame(r);
    ok(act(g, D, { t: 'place', item: 'knight', at: at(1, 1) }, r, HERE));
    beginBattle(g, r, HERE);
    assert.equal(g.board.units.filter((u) => u.kind === 'flag').length, 1);
    const full = newGame(r);
    full.board.tiles.forEach((t, i) => void (i > 7 && (t.structure = 'wall')));
    full.board.units.push({ id: 'k', side: 'defender', kind: 'knight', at: 3, seen: false });
    beginBattle(full, r, HERE);
    assert.equal(full.board.units.filter((u) => u.kind === 'flag').length, 1);
  });
  it('wins the battle for any attacker who reaches it, seen or not', () => {
    for (const kind of ['scout', 'knight', 'archer', 'bomber'] as const)
      for (const seen of [true, false]) {
        const { g, r, add, here } = battle();
        const flag = g.board.units.find((u) => u.kind === 'flag')!;
        flag.seen = seen;
        const u = add('attacker', kind, at(6, 0));
        assert.deepEqual(strikes(g.board, u, r), [], 'it cannot be shot or struck');
        ok(act(g, A, { t: 'move', unit: u.id, to: flag.at }, r, here));
        assert.equal(g.winner, 'attacker');
        assert.match(g.why, /found the flag/);
      }
  });
  it('never moves', () => {
    const { g, r, defend, here } = battle();
    defend();
    const flag = g.board.units.find((u) => u.kind === 'flag')!;
    assert.deepEqual(steps(g.board, flag, r), []);
    assert.match(act(g, D, { t: 'move', unit: flag.id, to: at(6, 0) }, r, here)!, /stays/);
  });
});

describe('Scouts', () => {
  const lookout = () => {
    const all = battle();
    const scout = all.add('attacker', 'scout', at(3, 5));
    const near = all.add('defender', 'knight', at(4, 3));
    const far = all.add('defender', 'archer', at(5, 4));
    all.g.board.tiles[at(2, 3)].trap = true;
    all.g.board.tiles[at(3, 2)].trap = true;
    return { ...all, scout, near, far };
  };
  it('find hidden units and traps in the eight tiles around them, and nothing beyond', () => {
    const { g, r, scout, near, far, here } = lookout();
    ok(act(g, A, { t: 'move', unit: scout.id, to: at(3, 4) }, r, here));
    assert.deepEqual([near.seen, far.seen], [true, false]);
    const v = boardFor(g, 'attacker');
    assert.deepEqual(v.tiles.flatMap((t, i) => (t.trap ? [i] : [])), [at(2, 3)]);
    assert.ok(unitAt(v, at(4, 3)) && !unitAt(v, at(5, 4)));
    const told = logFor(g, 'attacker').map((e) => e.text).join(' ');
    assert.match(told, /spotted a defending Knight at E5/);
    assert.match(told, /spotted a bomb trap at C5/);
    assert.ok(logFor(g, 'defender').some((e) => e.kind === 'spot'), 'the defence knows it has been found');
  });
  it('find the flag, and a unit that moves in beside them, but lose one that moves away', () => {
    const { g, r, add, scout, near, far, defend, here } = lookout();
    ok(act(g, A, { t: 'move', unit: scout.id, to: at(3, 4) }, r, here));
    const spy = add('attacker', 'scout', at(5, 1));
    ok(act(g, A, { t: 'move', unit: spy.id, to: at(6, 1) }, r, here));
    assert.ok(boardFor(g, 'attacker').units.some((u) => u.kind === 'flag'));
    defend();
    ok(act(g, D, { t: 'move', unit: far.id, to: at(4, 4) }, r, here));
    assert.ok(far.seen);
    ok(act(g, D, { t: 'move', unit: near.id, to: at(5, 3) }, r, here));
    assert.ok(!near.seen);
  });
  it('show a trap only while they are beside it', () => {
    const { g, r, scout, near, here } = lookout();
    const traps = () => boardFor(g, 'attacker').tiles.flatMap((t, i) => (t.trap ? [i] : []));
    ok(act(g, A, { t: 'move', unit: scout.id, to: at(3, 4) }, r, here));
    assert.deepEqual(traps(), [at(2, 3)]);
    ok(act(g, A, { t: 'move', unit: scout.id, to: at(3, 5) }, r, here));
    assert.deepEqual(traps(), []);
    assert.ok(boardFor(g, 'attacker').units.some((u) => u.at === near.at), 'but a unit stays in sight until it moves');
  });
  it('are not alone: Archers uncover the units they could shoot, but no traps', () => {
    const { g, r, add, here } = battle();
    const a = add('attacker', 'archer', at(3, 6));
    const [corner, far] = [add('defender', 'knight', at(4, 4)), add('defender', 'knight', at(3, 3))];
    g.board.tiles[at(2, 4)].trap = true;
    ok(act(g, A, { t: 'move', unit: a.id, to: at(3, 5) }, r, here));
    assert.deepEqual([corner.seen, far.seen], [true, false]);
    assert.ok(boardFor(g, 'attacker').tiles.every((t) => !t.trap));
    assert.match(logFor(g, 'attacker').at(-1)!.text, /An Archer spotted a defending Knight/);
  });
  it('are joined by Archers on a tower, who uncover units as far as the tower lets them shoot', () => {
    const { g, r, add, here } = battle();
    g.board.tiles[at(3, 5)].structure = 'tower';
    const a = add('attacker', 'archer', at(3, 6));
    const [ahead, corner, far] = [add('defender', 'knight', at(3, 2)), add('defender', 'knight', at(6, 2)), add('defender', 'knight', at(3, 1))];
    ok(act(g, A, { t: 'move', unit: a.id, to: at(3, 5) }, r, here));
    assert.deepEqual([ahead.seen, corner.seen, far.seen], [true, true, false]);
    assert.deepEqual(strikes(g.board, a, r).map((s) => s.target.id).sort(), [ahead.id, corner.id].sort(), 'and can shoot every one of them');
  });
  it('mark a trap for the whole team, which still goes off', () => {
    const { g, r, add, scout, here } = lookout();
    ok(act(g, A, { t: 'move', unit: scout.id, to: at(3, 4) }, r, here));
    const k = add('attacker', 'knight', at(1, 3));
    const step = steps(boardFor(g, 'attacker'), k, r).find((s) => s.to === at(2, 3));
    assert.ok(step?.trap);
    ok(act(g, A, { t: 'move', unit: k.id, to: at(2, 3) }, r, here));
    assert.ok(!g.board.units.includes(k));
    assert.deepEqual(g.board.tiles[at(2, 3)], { owner: 'defender', structure: null, trap: false });
  });
  it('see nothing from the camp', () => {
    const { g, r, add, here } = battle();
    const e = add('defender', 'knight', at(3, 7));
    const s = add('attacker', 'scout', camp(2));
    ok(act(g, A, { t: 'move', unit: s.id, to: camp(3) }, r, here));
    assert.ok(!e.seen);
  });
});

describe('what attackers are told', () => {
  const setup = () => {
    const all = battle();
    all.g.board.tiles[at(3, 2)].trap = true;
    all.g.board.tiles[at(4, 2)].structure = 'tower';
    const hidden = all.add('defender', 'archer', at(4, 2));
    return { ...all, hidden };
  };
  it('has walls and towers but no traps and no unseen units', () => {
    const { g } = setup();
    const v = boardFor(g, 'attacker');
    assert.ok(v.units.every((u) => u.side === 'attacker'));
    assert.ok(v.tiles.every((t) => !t.trap));
    assert.equal(v.tiles[at(4, 2)].structure, 'tower');
    assert.ok(boardFor(g, 'defender').tiles[at(3, 2)].trap);
  });
  it('has no structures at all before the battle, and the defender sees no line-up', () => {
    const r = rulesFor(1);
    const g = newGame(r);
    suggestDefence(g.board, r);
    const v = boardFor(g, 'attacker');
    assert.ok(v.tiles.every((t) => !t.structure && !t.trap) && v.units.every((u) => u.side === 'attacker'));
    assert.ok(boardFor(g, 'defender').units.every((u) => u.side === 'defender'));
  });
  it('does not mention a hidden move, not even by a gap in the numbers or by points', () => {
    const { g, r, hidden, defend, here } = setup();
    defend();
    const before = JSON.stringify([boardFor(g, 'attacker'), logFor(g, 'attacker'), turnView(g, 'attacker')]);
    ok(act(g, D, { t: 'move', unit: hidden.id, to: at(4, 3) }, r, here));
    assert.equal(JSON.stringify([boardFor(g, 'attacker'), logFor(g, 'attacker'), turnView(g, 'attacker')]), before);
    assert.match(logFor(g, 'defender').at(-1)!.text, /moved/);
  });
  it('shows both sides who last used a unit, unless the attackers never saw it act', () => {
    const { g, r, add, defend, here } = battle({ attacker: ['ann', 'bob'], defender: ['dee'] });
    const k = add('attacker', 'knight', at(2, 6));
    ok(act(g, B, { t: 'move', unit: k.id, to: at(3, 6) }, r, here));
    for (const side of ['attacker', 'defender'] as const) {
      assert.equal(boardFor(g, side).units.find((u) => u.id === k.id)!.moved!.by, 'bob');
      assert.equal(logFor(g, side).at(-1)!.by, 'bob');
    }
    const [hidden, bold] = [add('defender', 'knight', at(6, 2)), add('defender', 'archer', at(3, 5))];
    defend();
    ok(act(g, D, { t: 'move', unit: hidden.id, to: at(5, 2) }, r, here));
    ok(act(g, D, { t: 'attack', unit: bold.id, at: k.at }, r, here));
    hidden.seen = true;
    const view = boardFor(g, 'attacker').units;
    assert.equal(view.find((u) => u.at === bold.at)!.moved!.by, 'dee');
    assert.ok(!('moved' in view.find((u) => u.at === hidden.at)!));
    assert.equal(boardFor(g, 'defender').units.find((u) => u.id === hidden.id)!.moved!.by, 'dee');
    assert.ok(!logFor(g, 'attacker').some((e) => e.kind === 'turn' && e.by));
  });

  it('shows a unit that has fought until it slips away, never under its real id', () => {
    const { g, r, hidden, defend, here } = setup();
    hidden.seen = true;
    const seen = boardFor(g, 'attacker').units.find((u) => u.side === 'defender');
    assert.ok(seen && seen.id !== hidden.id);
    defend();
    ok(act(g, D, { t: 'move', unit: hidden.id, to: at(4, 3) }, r, here));
    assert.ok(!boardFor(g, 'attacker').units.some((u) => u.side === 'defender'));
  });
  it('gives nothing away when a move or attack is refused', () => {
    const { g, r, add, here } = setup();
    const a = add('attacker', 'archer', at(3, 6));
    const e = add('defender', 'knight', at(3, 5));
    const hiddenThere = act(g, A, { t: 'attack', unit: a.id, at: e.at }, r, here);
    const nobodyThere = act(g, A, { t: 'attack', unit: a.id, at: at(2, 6) }, r, here);
    assert.equal(hiddenThere, nobodyThere);
    assert.equal(strikes(g.board, a, r).length, 0);
    assert.deepEqual(steps(g.board, a, r).find((s) => s.to === e.at)?.outcome, undefined);
  });
  it('shows everything once it is over', () => {
    const { g, r, here } = setup();
    g.round = r.win.rounds;
    endTurn(g, r, here);
    endTurn(g, r, here);
    assert.ok(boardFor(g, 'attacker').tiles[at(3, 2)].trap);
    assert.ok(unitAt(boardFor(g, 'attacker'), at(4, 2)));
  });
});

/** Random play on every board size: whatever happens, the board must stay lawful. */
it('stays lawful through hundreds of random moves', () => {
  for (let seed = 1; seed <= 25; seed++) {
    let s = seed * 7919;
    const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n;
    const n = (seed % 5) + 1;
    const r = rulesFor(n);
    const team = Array.from({ length: n }, (_, i) => `p${i}`);
    const here: Here = { attacker: team, defender: ['dee'] };
    const g: GameState = newGame(r);
    suggestDefence(g.board, r);
    beginBattle(g, r, here);
    for (let i = 0; i < 1500 && g.phase === 'battle'; i++) {
      const me = g.turn === 'defender' ? D : { side: 'attacker' as const, id: team[rnd(n)] };
      const u = g.board.units[rnd(g.board.units.length)];
      const to = rnd(g.board.tiles.length);
      const near = steps(g.board, u, r);
      const what = rnd(12);
      act(g, me, what < 8 && near.length ? { t: 'move', unit: u.id, to: near[rnd(near.length)].to } : what < 9 ? { t: 'reclaim', at: to } : what < 11 ? { t: 'attack', unit: u.id, at: strikes(g.board, u, r)[0]?.target.at ?? to } : { t: 'endTurn', on: true }, r, here);
      const out = g.board.units.filter((x) => x.at >= 0);
      assert.equal(new Set(g.board.units.map((x) => x.at)).size, g.board.units.length, 'one unit to a tile');
      assert.ok(out.every((x) => g.board.tiles[x.at].structure !== 'wall'), 'nobody stands on a wall');
      assert.ok(out.every((x) => g.board.tiles[x.at].owner === x.side), 'units hold the land they stand on');
      assert.ok(g.ap.shared >= 0 && Object.values(g.ap.by).every((v) => v >= 0), 'no negative points');
    }
  }
});
