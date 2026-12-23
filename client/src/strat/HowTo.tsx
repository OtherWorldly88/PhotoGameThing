import type { StratView } from '../../../shared/strat/room.ts';
import { Modal } from '../ui.tsx';
import { TowerArt, TrapArt, UnitArt, WallArt } from './Pieces.tsx';

/** The rules on one page, with this room's own numbers. */
export function HowTo({ view, onClose }: { view: StratView; onClose: () => void }) {
  const { rules } = view;
  const { cost, units } = rules;
  const side = view.side;
  return (
    <Modal onClose={onClose} wide className="st-howto">
      <h2>How to play</h2>
      <p>
        Photos lie under the land. <b>Attackers</b> work as one army to take tiles, and every tile they hold shows its piece of what is underneath. The <b>defenders</b> hide units and traps, and take tiles back to cover it up again.
      </p>
      <p className="cc-now">
        <b>You are {side === 'attacker' ? 'attacking' : 'defending'}.</b>{' '}
        {side === 'attacker'
          ? `You start in a camp above the board and work down. Take ${view.land.need} of the ${view.land.total} tiles before round ${rules.win.rounds} ends.`
          : `Keep them under ${view.land.need} of the ${view.land.total} tiles until round ${rules.win.rounds} ends.`}
      </p>
      <h3>Action points</h3>
      <ul>
        <li>
          Moving one tile costs <b>{cost.move}</b>, or <b>{cost.enterEnemyLand}</b> onto enemy land, which takes it if the unit survives.
        </li>
        <li>Attackers pick their army and set it up in a camp above the board. Each unit marches in at the top of its own column, for the same cost as a step.</li>
        <li>
          Shooting or striking costs <b>{cost.ranged}</b>. Defenders can reclaim an empty tile next to their land for <b>{cost.reclaim}</b>, from anywhere.
        </li>
        <li>Teammates each get a share of their side's points. Pass to put yours in the shared pool, or give some to a teammate.</li>
      </ul>
      <h3>Units</h3>
      <p className="small">In a fight the higher rank wins, and equal ranks both fall. There is no luck.</p>
      <div className="st-guide">
        <UnitArt kind="knight" side={side} />
        <span>
          <b>Knight, rank {units.knight.rank}.</b> Takes land and fights.
        </span>
        <UnitArt kind="archer" side={side} />
        <span>
          <b>Archer, rank {units.archer.rank}.</b> Shoots {units.archer.range} tile away in any direction, diagonals too, and is never hurt doing it.{units.archer.rank < units.knight.rank && ' A Knight takes two arrows: the first wounds it.'}
        </span>
        <UnitArt kind="scout" side="attacker" />
        <span>
          <b>Scout, attackers only.</b> Crosses enemy land for {cost.move} a tile to find out what is there. Can't take land or fight.
        </span>
        <UnitArt kind="bomber" side="attacker" />
        <span>
          <b>Bomber, attackers only.</b> Step it onto a wall or tower and it destroys everything on that tile, itself included.
        </span>
      </div>
      <h3>Defences</h3>
      <div className="st-guide">
        <WallArt />
        <span>
          <b>Wall.</b> Nobody can pass or shoot through it. Only a Bomber brings it down.
        </span>
        <TowerArt side="defender" />
        <span>
          <b>Tower.</b> Whoever holds its tile can stand on it for +{rules.tower.defence} rank when attacked, and an Archer there shoots {units.archer.range + rules.tower.range} tiles.
        </span>
        <TrapArt />
        <span>
          <b>Bomb trap.</b> Hidden. Destroys the first attacker to step on it, then it is gone.
        </span>
      </div>
      <p className="small muted">Attackers see walls and towers, but not traps, and only see a defender's unit after it has fought. It slips out of sight again when it moves.</p>
      <button className="btn primary" autoFocus onClick={onClose}>
        Got it
      </button>
    </Modal>
  );
}
