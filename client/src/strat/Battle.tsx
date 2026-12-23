import { useEffect, useMemo, useState } from 'react';
import { inCamp, tileName, unitAt, unitById } from '../../../shared/strat/board.ts';
import { strikes, type Outcome } from '../../../shared/strat/combat.ts';
import { marches, type March } from '../../../shared/strat/movement.ts';
import type { StratView } from '../../../shared/strat/room.ts';
import { inOwnTower, inRange, rangeOf } from '../../../shared/strat/structures.ts';
import { reclaimable } from '../../../shared/strat/territory.ts';
import type { Tile, Unit } from '../../../shared/strat/types.ts';
import { play } from '../code/sound.ts';
import { Board, type Burst, type Hint, type Menu, type Mover } from './Board.tsx';
import { act, defenders } from './net.ts';
import { UnitArt } from './Pieces.tsx';

const FORECAST: Record<Outcome, string> = { win: 'you win', both: 'both fall', lose: 'you lose', wound: 'wounds it' };

/** Who last used each unit, for the sides that have more than one player. */
function moversOf(view: StratView): Record<string, Mover> {
  const out: Record<string, Mover> = {};
  for (const u of view.board!.units) {
    const m = u.moved && view.members.find((x) => x.id === u.moved!.by);
    if (!m || view.members.filter((x) => x.side === u.side).length < 2) continue;
    // the defenders go second, so on the attackers' turn their latest was the round before
    const latest = u.side === 'defender' && view.turn === 'attacker' ? view.round - 1 : view.round;
    out[u.id] = { name: m.name, avatar: m.avatar, fresh: u.moved!.round === latest };
  }
  return out;
}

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

  const moves = useMemo(() => (unit && myTurn ? marches(board, unit, rules, points) : []), [board, unit, myTurn, rules, points]);
  const hits = useMemo(() => (unit && myTurn ? strikes(board, unit, rules).filter((s) => s.cost <= points) : []), [board, unit, myTurn, rules, points]);
  const land = useMemo(() => new Set(view.side === 'defender' && myTurn && points >= rules.cost.reclaim ? reclaimable(board) : []), [board, view.side, myTurn, points, rules]);

  const hints: Record<number, Hint> = {};
  if (!unit) for (const at of land) hints[at] = { mark: 'reclaim', cost: rules.cost.reclaim, label: `can be reclaimed for ${rules.cost.reclaim}` };
  for (const s of hits) hints[s.target.at] = { mark: s.ranged ? 'shoot' : 'fight', cost: s.cost, label: `can be attacked for ${s.cost}, ${FORECAST[s.outcome]}` };
  for (const s of moves) {
    if (hints[s.to]) continue;
    const mark = s.blast ? 'blast' : s.trap ? 'risk' : s.outcome ? (s.outcome === 'lose' ? 'risk' : 'fight') : s.captures ? 'take' : 'step';
    hints[s.to] = { mark, cost: s.cost, label: `${s.blast ? 'blow up' : s.captures ? 'take' : 'move here'} for ${s.cost}${s.trap ? ', a bomb trap is here' : ''}` };
  }

  const drop = () => {
    if (sel) act({ t: 'letGo' });
    setSel(null);
    setTarget(null);
  };
  const tap = (at: number) => {
    const here = unitAt(board, at);
    if (myTurn && here?.side === view.side && here.kind !== 'flag') {
      if (here.id === sel) return drop();
      if (view.held[here.id] !== undefined && view.held[here.id] !== view.you) {
        setTarget(at);
        return;
      }
      play('pick');
      setSel(here.id);
      setTarget(null);
      act({ t: 'hold', unit: here.id });
      return;
    }
    const step = moves.find((s) => s.to === at);
    // an enemy or a trap in plain sight gives a choice, so ask; an open tile is just a move
    if (unit && step && !here && !step.trap) {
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
  const movers = moversOf(view);
  const step = target === null ? undefined : moves.find((s) => s.to === target);
  const hit = target === null ? undefined : hits.find((s) => s.target.at === target);
  const choose = (label: string, a: Parameters<typeof act>[0], main = false) => ({
    label,
    main,
    onClick: () => {
      act(a);
      setTarget(null);
    },
  });
  const close = () => setTarget(null);
  let menu: Menu | null = null;
  if (unit && target !== null && (step || hit)) {
    const enemy = unitAt(board, target);
    const items: Menu['items'] = [];
    if (hit) items.push(choose(`${hit.ranged ? 'Shoot' : 'Strike'} (${hit.cost}): ${FORECAST[hit.outcome]}`, { t: 'attack', unit: unit.id, at: target }, hit.outcome === 'win'));
    const flag = enemy?.kind === 'flag';
    if (step) items.push(choose(flag ? `Take the flag (${step.cost}): you win!` : step.trap ? `Step on it (${step.cost}): lose this unit` : step.blast ? `Blow it all up (${step.cost})` : `Storm the tile (${step.cost})${step.outcome ? `: ${FORECAST[step.outcome]}` : ''}`, { t: 'move', unit: unit.id, to: target }, flag));
    const tower = enemy && board.tiles[target].structure === 'tower' && board.tiles[target].owner === enemy.side;
    menu = {
      at: target,
      title: step?.trap ? 'A bomb trap' : enemy ? `Their ${rules.units[enemy.kind].name}` : tileName(target, board.size),
      about: step?.trap ? 'It destroys the first unit to step here, and is then gone.' : flag ? 'Reach its tile and the battle is won.' : enemy && `Rank ${rules.units[enemy.kind].rank}${tower ? ` +${rules.tower.defence} in a tower` : ''}, against your ${rules.units[unit.kind].rank}`,
      items,
      onClose: close,
    };
  } else if (!unit && target !== null && land.has(target)) menu = { at: target, title: tileName(target, board.size), items: [choose(`Reclaim (${rules.cost.reclaim})`, { t: 'reclaim', at: target }, true)], onClose: close };
  // what an archer could shoot from where it stands: the one picked, or any you tap
  const archer = unit ?? (target === null ? undefined : unitAt(board, target));
  const reach = useMemo(() => (archer ? inRange(board, archer, rules) : []), [archer, board, rules]);
  return (
    <>
      <Board board={board} rules={rules} picture={view.picture} uncut={view.side === 'defender'} pack={view.pack} film={view.film} whole={whole} hints={hints} selected={target ?? unit?.at ?? null} heldBy={names} movers={movers} bursts={bursts} zoom={zoom} reach={reach} menu={menu} onTile={tap} />
      <Bar view={view} unit={unit} target={target} myTurn={myTurn} points={points} moves={moves} hits={hits} />
    </>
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
}: {
  view: StratView;
  unit?: Unit;
  target: number | null;
  myTurn: boolean;
  points: number;
  moves: March[];
  hits: ReturnType<typeof strikes>;
}) {
  const board = view.board!;
  const { rules } = view;
  if (unit) {
    const k = rules.units[unit.kind];
    const range = rangeOf(board, unit, rules);
    const tower = inOwnTower(board, unit);
    const about = {
      scout: "Takes land. Shows you every hidden unit and trap in the tiles around it, corners too. Can't fight.",
      flag: 'It stays where it was planted.',
      knight: 'Takes land and fights whoever is next to it.',
      archer: `Takes land, and shoots ${range} tile${range > 1 ? 's' : ''} in any direction without being hurt: the ringed tiles are in its range${unit.side === 'attacker' ? ', and it uncovers any unit there' : ''}. It takes two arrows to fell a Knight.`,
      bomber: "Step it onto a wall or tower to destroy everything there. Walk it into an enemy and both are lost. An enemy that attacks it first brings it down safely.",
    }[unit.kind];
    return (
      <div className="st-bar" role="status">
        <UnitArt kind={unit.kind} side={unit.side} />
        <span className="grow">
          <b>
            {inCamp(unit) ? `${k.name} in the camp` : `${k.name} at ${tileName(unit.at, board.size)}`}
          </b>
          <small>
            {inCamp(unit) ? 'Marches in at the top of its column. ' : ''}{unit.attacks ? `It has attacked ${unit.attacks === 1 ? 'once' : `${unit.attacks} times`} this turn, so its next attack costs ${unit.attacks * rules.cost.again} more. ` : ''}{unit.hurt ? 'Wounded: one more arrow brings it down. ' : ''}Rank {k.rank}
            {tower ? ` (+${rules.tower.defence} when attacked, in a tower)` : ''}. {about}
            {!moves.length && !hits.length ? (points ? ' It has nowhere to go right now.' : ' No points left.') : ' Tap it again to let it go.'}
          </small>
        </span>
      </div>
    );
  }
  if (target !== null) {
    const t = board.tiles[target] as Tile | undefined; // none in the camp
    const u = unitAt(board, target);
    const holder = u && view.held[u.id] ? view.members.find((m) => m.id === view.held[u.id])?.name : null;
    const watching = view.side === 'watcher';
    const bits = [
      !t ? "The attackers' camp" : watching ? (t.owner === 'attacker' ? "The attackers' land" : "The defenders' land") : t.owner === view.side ? 'Your land' : 'Enemy land',
      t?.structure === 'wall' ? 'a wall: only a Bomber can bring it down' : t?.structure === 'tower' ? `a tower: +${rules.tower.defence} rank when attacked, and archers shoot ${rules.tower.range} tiles further and over walls, for whoever holds the tile` : '',
      t?.trap ? `a bomb trap${view.side === 'defender' ? (t.found ? ', which a Scout can see' : ', hidden from the attackers') : ''}` : '',
      u?.kind === 'flag' ? (view.side === 'defender' ? 'your flag: you lose if an attacker reaches it' : watching ? "the defenders' flag" : 'their flag: reach it to win') : u ? `${watching ? (u.side === 'attacker' ? "the attackers'" : "the defenders'") : u.side === view.side ? 'your' : 'their'} ${rules.units[u.kind].name}, rank ${rules.units[u.kind].rank}${u.hurt ? ', wounded: one more arrow brings it down' : ''}` : '',
      u?.side === 'defender' && view.side === 'defender' ? (u.seen ? 'the attackers can see it' : 'hidden from the attackers') : '',
      holder ? `${holder} is using it` : '',
      u && moversOf(view)[u.id] ? `last moved by ${moversOf(view)[u.id].name}` : '',
    ];
    return (
      <div className="st-bar" role="status">
        <span className="grow">
          <b>{t ? tileName(target, board.size) : 'In the camp'}</b>
          <small>{bits.filter(Boolean).join('; ')}.</small>
        </span>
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
              ? `Or tap a marked tile to reclaim it from afar for ${rules.cost.reclaim}. Units move in a straight line, as far as your points last. Each tile costs ${rules.cost.move}, and going onto land the attackers hold takes it back.`
              : `Units march in a straight line, as far as your points last, and those in the camp start at the top of their own column. Each tile costs ${rules.cost.move}, or ${rules.cost.enterEnemyLand} onto enemy land, which takes it if the unit survives.`}
        </small>
      </span>
    </div>
  );
}
