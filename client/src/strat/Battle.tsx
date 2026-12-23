import { useEffect, useMemo, useState } from 'react';
import { inCamp, tileName, unitAt, unitById } from '../../../shared/strat/board.ts';
import { strikes, type Outcome } from '../../../shared/strat/combat.ts';
import { steps } from '../../../shared/strat/movement.ts';
import type { StratView } from '../../../shared/strat/room.ts';
import { inOwnTower, rangeOf } from '../../../shared/strat/structures.ts';
import { reclaimable } from '../../../shared/strat/territory.ts';
import type { Kind, Unit } from '../../../shared/strat/types.ts';
import { play } from '../code/sound.ts';
import { Board, type Burst, type Hint } from './Board.tsx';
import { act, defenders } from './net.ts';
import { UnitArt } from './Pieces.tsx';

const FORECAST: Record<Outcome, string> = { win: 'you win', both: 'both fall', lose: 'you lose', nothing: 'no effect' };

/** The battle itself: pick a unit, see where it can go, and tap to do it. */
export function Battle({ view, bursts, zoom, whole }: { view: StratView; bursts: Burst[]; zoom: boolean; whole: boolean }) {
  const board = view.board!;
  const { rules } = view;
  const me = view.members.find((m) => m.id === view.you)!;
  const myTurn = view.phase === 'battle' && view.turn === view.side;
  const points = myTurn ? me.ap + view.ap.shared : 0;
  const [sel, setSel] = useState<string | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const unit = sel ? unitById(board, sel) : undefined;
  const takenBy = sel && view.held[sel] !== undefined && view.held[sel] !== view.you;
  useEffect(() => {
    if (!myTurn || (sel && !unit) || takenBy) {
      setSel(null);
      setTarget(null);
    }
  }, [myTurn, sel, unit, takenBy]);

  const moves = useMemo(() => (unit && myTurn ? steps(board, unit, rules).filter((s) => s.cost <= points) : []), [board, unit, myTurn, rules, points]);
  const hits = useMemo(() => (unit && myTurn ? strikes(board, unit, rules).filter((s) => s.cost <= points) : []), [board, unit, myTurn, rules, points]);
  const land = useMemo(() => new Set(view.side === 'defender' && myTurn && points >= rules.cost.reclaim ? reclaimable(board) : []), [board, view.side, myTurn, points, rules]);

  const hints: Record<number, Hint> = {};
  if (!unit) for (const at of land) hints[at] = { mark: 'reclaim', cost: rules.cost.reclaim, label: `can be reclaimed for ${rules.cost.reclaim}` };
  for (const s of hits) hints[s.target.at] = { mark: s.ranged ? 'shoot' : 'fight', cost: s.cost, label: `can be attacked for ${s.cost}, ${FORECAST[s.outcome]}` };
  for (const s of moves) {
    if (hints[s.to]) continue;
    const mark = s.blast ? 'blast' : s.outcome ? (s.outcome === 'lose' ? 'risk' : 'fight') : s.captures ? 'take' : 'step';
    hints[s.to] = { mark, cost: s.cost, label: `${s.blast ? 'blow up' : s.captures ? 'take' : 'move here'} for ${s.cost}` };
  }

  const drop = () => {
    if (sel) act({ t: 'letGo' });
    setSel(null);
    setTarget(null);
  };
  const pick = (u: Unit) => {
    play('pick');
    setSel(u.id);
    setTarget(null);
    act({ t: 'hold', unit: u.id });
  };
  const tap = (at: number) => {
    const here = unitAt(board, at);
    if (myTurn && here?.side === view.side) {
      if (here.id === sel) return drop();
      if (view.held[here.id] !== undefined && view.held[here.id] !== view.you) {
        setTarget(at);
        return;
      }
      return pick(here);
    }
    const step = moves.find((s) => s.to === at);
    // an enemy in plain sight gives a choice, so ask; an open tile is just a move
    if (unit && step && !here) {
      act({ t: 'move', unit: unit.id, to: at });
      setTarget(null);
      return;
    }
    if (!unit && land.has(at) && target === at) {
      act({ t: 'reclaim', at });
      setTarget(null);
      return;
    }
    if (unit && !step && !hits.some((s) => s.target.at === at)) {
      drop();
      setTarget(at);
      return;
    }
    setTarget(at);
  };

  const names = Object.fromEntries(Object.entries(view.held).map(([u, by]) => [u, by === view.you ? 'You' : (view.members.find((m) => m.id === by)?.name ?? '')]));
  return (
    <>
      <Camp view={view} picked={unit && inCamp(unit) ? unit : undefined} onPick={myTurn && view.side === 'attacker' ? pick : undefined} onDrop={drop} />
      <Board board={board} rules={rules} picture={view.picture} whole={whole} hints={hints} selected={target ?? (unit && !inCamp(unit) ? unit.at : null)} heldBy={names} bursts={bursts} zoom={zoom} onTile={tap} />
      <Bar view={view} unit={unit} target={target} myTurn={myTurn} points={points} moves={moves} hits={hits} canReclaim={target !== null && land.has(target)} onDone={() => setTarget(null)} onDrop={drop} />
    </>
  );
}

const KINDS: Kind[] = ['knight', 'archer', 'scout', 'bomber'];
/** The attackers still waiting above the board, by kind. Picking a kind takes the first one no teammate is using. */
export function Camp({ view, picked, onPick, onDrop }: { view: StratView; picked?: Unit; onPick?: (u: Unit) => void; onDrop?: () => void }) {
  const waiting = view.board!.units.filter((u) => u.side === 'attacker' && inCamp(u));
  if (!waiting.length) return null;
  return (
    <div className="st-camp" role="group" aria-label="The attackers' camp">
      <span>{view.side === 'attacker' ? 'Waiting to march in' : 'Attackers still to come'}</span>
      {KINDS.map((kind) => {
        const all = waiting.filter((u) => u.kind === kind);
        const free = all.find((u) => view.held[u.id] === undefined || view.held[u.id] === view.you);
        const { name } = view.rules.units[kind];
        const on = picked?.kind === kind;
        return (
          <button key={kind} type="button" className={`${on ? 'on' : ''} ${all.length ? '' : 'none'}`} aria-pressed={on} aria-label={`${name}, ${all.length} waiting`} title={name} disabled={!onPick || !free} onClick={() => (on ? onDrop?.() : onPick!(free!))}>
            <UnitArt kind={kind} side="attacker" />
            <b>{all.length}</b>
          </button>
        );
      })}
    </div>
  );
}

function Bar({
  view,
  unit,
  target,
  myTurn,
  points,
  moves,
  hits,
  canReclaim,
  onDone,
  onDrop,
}: {
  view: StratView;
  unit?: Unit;
  target: number | null;
  myTurn: boolean;
  points: number;
  moves: ReturnType<typeof steps>;
  hits: ReturnType<typeof strikes>;
  canReclaim: boolean;
  onDone: () => void;
  onDrop: () => void;
}) {
  const board = view.board!;
  const { rules } = view;
  const go = (a: Parameters<typeof act>[0]) => () => {
    act(a);
    onDone();
  };
  const step = target === null ? undefined : moves.find((s) => s.to === target);
  const hit = target === null ? undefined : hits.find((s) => s.target.at === target);
  if (unit && target !== null && (step || hit)) {
    const enemy = unitAt(board, target);
    return (
      <div className="st-bar" role="status">
        {enemy && <UnitArt kind={enemy.kind} side={enemy.side} />}
        <span className="grow">
          <b>{enemy ? `Their ${rules.units[enemy.kind].name} at ${tileName(target, board.size)}` : tileName(target, board.size)}</b>
          <small>Rank {enemy ? rules.units[enemy.kind].rank : 0}{enemy && board.tiles[target].structure === 'tower' && board.tiles[target].owner === enemy.side ? ` +${rules.tower.defence} in a tower` : ''}, against your {rules.units[unit.kind].name}'s {rules.units[unit.kind].rank}</small>
        </span>
        {hit && (
          <button className={`btn small ${hit.outcome === 'win' ? 'primary' : ''}`} onClick={go({ t: 'attack', unit: unit.id, at: target })}>
            {hit.ranged ? 'Shoot' : 'Strike'} ({hit.cost}): {FORECAST[hit.outcome]}
          </button>
        )}
        {step && (
          <button className="btn small" onClick={go({ t: 'move', unit: unit.id, to: target })}>
            {step.blast ? `Blow it all up (${step.cost})` : `Storm the tile (${step.cost}): ${step.outcome ? FORECAST[step.outcome] : ''}`}
          </button>
        )}
      </div>
    );
  }
  if (unit) {
    const k = rules.units[unit.kind];
    const range = rangeOf(board, unit, rules);
    const tower = inOwnTower(board, unit);
    const about = {
      scout: "Crosses enemy land for 1 point a tile. Can't take land or fight.",
      knight: 'Takes land and fights whoever is next to it.',
      archer: `Takes land, and shoots ${range} tile${range > 1 ? 's' : ''} in a straight line without being hurt.`,
      bomber: "Step it onto a wall or tower to destroy everything there. Can't start a fight.",
    }[unit.kind];
    return (
      <div className="st-bar" role="status">
        <UnitArt kind={unit.kind} side={unit.side} />
        <span className="grow">
          <b>
            {inCamp(unit) ? `${k.name}, ready to march in` : `${k.name} at ${tileName(unit.at, board.size)}`}
          </b>
          <small>
            {inCamp(unit) && moves.length ? 'Tap a tile on the top row. ' : ''}Rank {k.rank}
            {tower ? ` (+${rules.tower.defence} when attacked, in a tower)` : ''}. {about}
            {!moves.length && !hits.length ? (points ? ' It has nowhere to go right now.' : ' No points left.') : ''}
          </small>
        </span>
        <button className="btn small ghost" onClick={onDrop}>
          Let go
        </button>
      </div>
    );
  }
  if (target !== null) {
    const t = board.tiles[target];
    const u = unitAt(board, target);
    const holder = u && view.held[u.id] ? view.members.find((m) => m.id === view.held[u.id])?.name : null;
    const bits = [
      t.owner === view.side ? 'Your land' : "Enemy land",
      t.structure === 'wall' ? 'a wall: only a Bomber can bring it down' : t.structure === 'tower' ? `a tower: +${rules.tower.defence} rank when attacked, and archers shoot ${rules.tower.range} tiles further, for whoever holds the tile` : '',
      t.trap ? 'a bomb trap' : '',
      u ? `${u.side === view.side ? 'your' : 'their'} ${rules.units[u.kind].name}, rank ${rules.units[u.kind].rank}` : '',
      u?.side === 'defender' && view.side === 'defender' ? (u.seen ? 'the attackers can see it' : 'hidden from the attackers') : '',
      holder ? `${holder} is using it` : '',
    ];
    return (
      <div className="st-bar" role="status">
        <span className="grow">
          <b>{tileName(target, board.size)}</b>
          <small>{bits.filter(Boolean).join('; ')}.</small>
        </span>
        {canReclaim && (
          <button className="btn small primary" onClick={go({ t: 'reclaim', at: target })}>
            Reclaim ({rules.cost.reclaim})
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="st-bar" role="status">
      <span className="grow">
        <b>{myTurn ? 'Tap one of your units' : view.turn === 'defender' ? `Waiting for ${defenders(view)}` : 'Waiting for the attackers'}</b>
        <small>
          {!myTurn
            ? 'You can still tap any tile to see what is there.'
            : view.side === 'defender'
              ? `Or tap a marked tile to reclaim it. Moving costs ${rules.cost.move}, and stepping onto attackers' land ${rules.cost.enterEnemyLand}.`
              : `Pick from the camp to bring someone in on the top row. A step costs ${rules.cost.move}, or ${rules.cost.enterEnemyLand} onto enemy land, which takes it if the unit survives.`}
        </small>
      </span>
    </div>
  );
}
