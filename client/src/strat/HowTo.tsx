import { useEffect, useState, type ReactNode } from 'react';
import { around, inSight } from '../../../shared/strat/board.ts';
import type { Rules } from '../../../shared/strat/config.ts';
import type { Board as Grid, Kind, Seat, Side, Unit } from '../../../shared/strat/types.ts';
import { art, Modal } from '../ui.tsx';
import { Board, type Hint } from './Board.tsx';
import { TowerArt, TrapArt, UnitArt, WallArt } from './Pieces.tsx';

const KEY = (side: Side) => `strat-tutorial-${side}`;
const seen = new Set<Side>();
/** Opens by itself the first time someone plays each side, and from the button in the top bar after that. */
export function useHowTo(seat: Seat) {
  const side = seat === 'watcher' ? 'attacker' : seat;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (seat === 'watcher') return;
    try {
      if (!seen.has(side) && !localStorage.getItem(KEY(side))) setOpen(true);
    } catch {
      if (!seen.has(side)) setOpen(true);
    }
  }, [side, seat]);
  const close = () => {
    seen.add(side);
    setOpen(false);
    try {
      localStorage.setItem(KEY(side), '1');
    } catch {
      /* private browsing: it shows again next visit */
    }
  };
  return { open, show: () => setOpen(true), close };
}

const N = 5;
/** A tile of the small boards in the tutorial, by column and row from the top left. */
const at = (x: number, y: number) => y * N + x;
interface Scene {
  /** rows at the top that the attackers hold */
  taken?: number;
  units?: [Side, Kind, number][];
  walls?: number[];
  towers?: number[];
  traps?: number[];
  hints?: Record<number, Hint>;
  reach?: number[];
}
/** A real board, five tiles wide, that shows one idea. It is only a picture: nothing on it can be tapped. */
function Picture({ scene, rules, children }: { scene: Scene; rules: Rules; children: ReactNode }) {
  const { taken = 2, units = [], walls = [], towers = [], traps = [], hints, reach } = scene;
  const board: Grid = {
    size: N,
    tiles: Array.from({ length: N * N }, (_, i) => ({ owner: i < taken * N || units.some(([s, k, u]) => u === i && s === 'attacker') ? 'attacker' : 'defender', structure: walls.includes(i) ? 'wall' : towers.includes(i) ? 'tower' : null, trap: traps.includes(i), found: traps.includes(i) && !!units.some(([, k]) => k === 'scout') })),
    units: units.map(([side, kind, u], i): Unit => ({ id: `d${i}`, side, kind, at: u, seen: true })),
  };
  return (
    <figure>
      <div inert>
        <Board board={board} rules={rules} picture={art('strat_demo')} uncut hints={hints} reach={reach} zoom={false} />
      </div>
      <figcaption>{children}</figcaption>
    </figure>
  );
}

interface Lesson {
  name: string;
  icon?: Kind;
  title: ReactNode;
  text: ReactNode;
  scene: Scene;
  caption: ReactNode;
}
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What each page says. Every number comes from the rules of this room. */
function lessons(rules: Rules, side: Side): Lesson[] {
  const { cost, units, win, tower } = rules;
  const land = `${Math.round(win.share * 100)}%`;
  const attacking = side === 'attacker';
  const mark = (m: Hint['mark'], c: number): Hint => ({ mark: m, cost: c, label: '' });
  const yours = (attack: ReactNode, defend: ReactNode) => (
    <p className={`st-yours ${side}`}>
      <b>{attacking ? 'You are attacking.' : 'You are defending.'}</b> {attacking ? attack : defend}
    </p>
  );
  const unit = (kind: Kind, role: string) => (
    <>
      <UnitArt kind={kind} side={kind === 'flag' ? 'defender' : kind === 'scout' || kind === 'bomber' ? 'attacker' : side} />
      <span>
        {units[kind].name}
        <small>{role}</small>
      </span>
    </>
  );
  return [
    {
      name: 'The goal',
      title: 'What you are fighting for',
      text: (
        <>
          <p>
            Photos lie hidden under the land. The <b>attackers</b> march in from the top and uncover a piece of them with every tile they take. The <b>defenders</b> try to keep them covered.
          </p>
          <ul>
            <li>
              <b>The attackers win</b> if they hold {land} of the board, or if any of their units reaches the defenders' <b>flag</b>. The whole image is then theirs to open.
            </li>
            <li>
              <b>The defenders win</b> if they last {win.rounds} rounds, or if no attacker is left.
            </li>
          </ul>
          {yours('Take land, and look for the flag as you go.', 'Hide the flag well, and win your land back faster than they take it.')}
        </>
      ),
      scene: { units: [['attacker', 'knight', at(1, 1)], ['attacker', 'archer', at(3, 1)], ['defender', 'knight', at(2, 3)], ['defender', 'flag', at(3, 4)]] },
      caption: 'The top two rows are taken, so their piece of the image shows. The flag is hidden from attackers until a Scout or Archer uncovers it.',
    },
    {
      name: 'Your turn',
      title: 'Spending action points',
      text: (
        <>
          <p>Sides take turns. Each turn your side gets action points, shared out between teammates: {rules.attackerAp} for the attackers and {rules.defenderAp} for the defenders here. Tap a unit, then tap a marked tile. The number on a tile is what it costs to get there. When a side has several players, a unit wears the face of whoever last used it, and their name if that was this turn.</p>
          <table className="st-costs">
            <thead>
              <tr>
                <th>What you do</th>
                <th>Attacker</th>
                <th>Defender</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Move one tile on your own land', cost.move, cost.move],
                ["Move onto the other side's land, and take it", cost.enterEnemyLand, cost.retake],
                ['Shoot or strike', cost.ranged, cost.ranged],
                ['Each further attack by the same unit this turn', `+${cost.again}`, `+${cost.again}`],
                ['Take back a tile without moving anyone', '', cost.reclaim],
              ].map(([what, a, d]) => (
                <tr key={what}>
                  <td>{what}</td>
                  <td>{a === '' ? 'no' : <b>{a}</b>}</td>
                  <td>
                    <b>{d}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>Units move up, down, left and right, in a straight line for as far as your points last. One that runs into something hidden, or an attacker that uncovers something, stops there and keeps the rest of its points. Not using your points? Pass puts them in a pool for your team.</p>
          {yours('Spread your attacks out: a second attack by the same unit costs more than a first by another.', 'You can only take back a tile from afar if it is empty and touches your own land.')}
        </>
      ),
      scene: attacking ? { units: [['attacker', 'knight', at(2, 1)]], hints: { [at(2, 0)]: mark('step', cost.move), [at(1, 1)]: mark('step', cost.move), [at(3, 1)]: mark('step', cost.move), [at(2, 2)]: mark('take', cost.enterEnemyLand) } } : { units: [['defender', 'knight', at(1, 2)]], hints: { [at(1, 1)]: mark('take', cost.retake), [at(0, 2)]: mark('step', cost.move), [at(2, 2)]: mark('step', cost.move), [at(1, 3)]: mark('step', cost.move), [at(3, 1)]: mark('reclaim', cost.reclaim), [at(4, 1)]: mark('reclaim', cost.reclaim) } },
      caption: attacking ? `Moving about on your own land costs ${cost.move}. Going down onto enemy land costs ${cost.enterEnemyLand}, and the tile becomes yours.` : `Walking the Knight up takes the tile back for ${cost.retake}. The dashed tiles can be taken back from afar for ${cost.reclaim} each.`,
    },
    {
      name: 'Fighting',
      title: 'Who beats whom',
      text: (
        <>
          <p>There is no luck. The higher rank wins, and equal ranks both fall.</p>
          <div className="st-ranks">
            {(['knight', 'archer', 'scout', 'bomber'] as const).map((k) => (
              <span key={k}>
                <UnitArt kind={k} side={k === 'scout' || k === 'bomber' ? 'attacker' : side} />
                <b>{units[k].name}</b>
                rank {units[k].rank}
              </span>
            ))}
          </div>
          <p>
            <b>Strike</b> an enemy beside you and your unit stays where it is. <b>Storm</b> its tile and your unit moves in if it wins. The board tells you how a fight will end before you choose.
          </p>
          <p>Defending units are hidden until they fight, or a Scout or Archer uncovers them. They then stay in sight until they move.</p>
          {yours('An empty looking tile may not be empty. Send the right unit first.', 'You see every attacker, but they see your units only once they give themselves away.')}
        </>
      ),
      scene: { units: [['attacker', 'knight', at(2, 1)], ['defender', 'archer', at(2, 2)], ['defender', 'knight', at(1, 3)]], hints: { [at(2, 2)]: mark('fight', cost.melee) } },
      caption: `A Knight (${units.knight.rank}) beats an Archer (${units.archer.rank}).`,
    },
    {
      name: 'Knight',
      icon: 'knight',
      title: unit('knight', `Rank ${units.knight.rank}. Both sides have them.`),
      text: (
        <>
          <p>Your strongest fighter. It beats everything except another Knight, which it falls together with, and it takes land as it goes.</p>
          {yours('Lead with Knights where the front is guarded, and keep a few near your Archers.', `Walk Knights onto lost land: that takes it back for ${cost.retake} instead of ${cost.reclaim}. Keep one or two beside the flag.`)}
        </>
      ),
      scene: { units: [['attacker', 'knight', at(1, 1)], ['defender', 'knight', at(3, 2)]], hints: { [at(1, 2)]: mark('take', cost.enterEnemyLand), [at(0, 1)]: mark('step', cost.move), [at(2, 1)]: mark('step', cost.move), [at(1, 0)]: mark('step', cost.move) } },
      caption: 'It strikes only what is right next to it, never diagonally.',
    },
    {
      name: 'Archer',
      icon: 'archer',
      title: unit('archer', `Rank ${units.archer.rank}. Both sides have them.`),
      text: (
        <>
          <p>
            Shoots {plural(units.archer.range, 'tile')} in every direction, diagonals too, and is never hurt by shooting. Pick one and the ringed tiles show how far it reaches.
          </p>
          <ul>
            <li>One arrow brings down an Archer, Scout or Bomber. A Knight takes two: the first only wounds it.</li>
            <li>On a tower your side holds, it shoots {units.archer.range + tower.range} tiles, and over walls.</li>
            <li>An attacking Archer uncovers any hidden unit in its range, but not traps. Arrows don't pass walls, unless they are shot from a tower.</li>
          </ul>
          {yours('Step up beside unknown land and see who is there, then shoot. Take a tower and put an Archer on it.', 'Put Archers on towers, with a Knight in front to protect them.')}
        </>
      ),
      scene: { units: [['attacker', 'archer', at(2, 1)], ['defender', 'knight', at(3, 2)]], hints: { [at(3, 2)]: mark('shoot', cost.ranged) }, reach: inSight({ size: N, tiles: Array.from({ length: N * N }, () => ({ owner: 'defender', structure: null, trap: false })), units: [] }, at(2, 1), units.archer.range, false) },
      caption: 'The rings are its range. It can shoot the Knight on the corner tile.',
    },
    {
      name: 'Scout',
      icon: 'scout',
      title: unit('scout', `Rank ${units.scout.rank}. Attackers only.`),
      text: (
        <>
          <p>
            The attackers' eyes. It finds every hidden unit and trap within {plural(units.scout.sight, 'tile')} of it, corners included, and the <b>flag</b> too. The whole team sees what it finds. Units stay in sight until they move, but a trap shows only while a Scout is beside it.
          </p>
          <ul>
            <li>It takes land like the others, for {cost.enterEnemyLand} points a tile.</li>
            <li>It can't fight, and is lost if it walks into a hidden enemy or a trap.</li>
            <li>It can reach the flag, and that wins the battle.</li>
          </ul>
          {yours('It stops as soon as it finds something, so you can send it a long way and look before the next step. Remember where the traps were when it moves on.', 'You are told when a Scout spots something. Shoot it, or move the unit it found to hide it again.')}
        </>
      ),
      scene: { units: [['attacker', 'scout', at(2, 2)], ['defender', 'archer', at(3, 3)]], traps: [at(1, 3)], reach: around(at(2, 2), N, units.scout.sight) },
      caption: 'Everything in the ringed tiles is found: here an Archer and a bomb trap.',
    },
    {
      name: 'Bomber',
      icon: 'bomber',
      title: unit('bomber', `Rank ${units.bomber.rank}. Attackers only.`),
      text: (
        <>
          <p>The only unit that can bring down a wall. Step it onto a wall or a tower and it destroys everything on that tile, whoever is inside and itself too.</p>
          <p>Walk it into an enemy and it goes off too: both are lost. An enemy that attacks it first brings it down and is not hurt. It can take empty land.</p>
          {yours('Keep it behind your Knights until it reaches a wall that is in the way, or a tower full of Archers.', 'Bombers are your walls\' only enemy. Attack them first, by hand or with an arrow. If one walks into your unit, both are lost.')}
        </>
      ),
      scene: { units: [['attacker', 'bomber', at(2, 1)], ['attacker', 'knight', at(1, 1)]], walls: [at(2, 2), at(1, 2)], hints: { [at(2, 2)]: mark('blast', cost.move) } },
      caption: 'One step down, and the wall is gone.',
    },
    {
      name: 'Flag',
      icon: 'flag',
      title: unit('flag', 'Defenders only. There is one, and it must be placed.'),
      text: (
        <>
          <p>The defenders plant it anywhere but the top row before the battle, on a tile of its own. It never moves.</p>
          <p>The moment any attacker steps onto its tile, the attackers win. It can't be shot or struck, only reached.</p>
          {yours('You never see it until a Scout or Archer uncovers it. Thick defences may be guarding it, or may be there to fool you.', 'A ring of traps gives it away once a Scout finds them. Knights beside it and walls in front buy you time.')}
        </>
      ),
      scene: { taken: 1, units: [['defender', 'flag', at(2, 4)], ['defender', 'knight', at(1, 4)], ['defender', 'archer', at(3, 3)], ['attacker', 'knight', at(2, 1)]], walls: [at(2, 3)], traps: [at(3, 4)] },
      caption: 'Guarded on every side: a wall, a Knight and a trap.',
    },
    {
      name: 'Defences',
      title: 'Walls, towers and traps',
      text: (
        <>
          <div className="st-title">
            <WallArt />
            <p>
              <b>Wall.</b> Nobody can pass it or shoot through it, not even the defenders.
            </p>
          </div>
          <div className="st-title">
            <TowerArt side="defender" />
            <p>
              <b>Tower.</b> Helps whoever holds its tile. A unit on it gets +{tower.defence} rank when attacked, and an Archer on it shoots {tower.range} tiles further, and over walls.
            </p>
          </div>
          <div className="st-title">
            <TrapArt />
            <p>
              <b>Bomb trap.</b> Hidden unless a Scout is beside it. Destroys the first attacker to step on it, and is then gone. Defenders walk over it safely.
            </p>
          </div>
          {yours('You see walls and towers from the start, but not traps.', 'You place all of these before the battle, from one budget with your units.')}
        </>
      ),
      scene: { units: [['defender', 'archer', at(1, 3)]], walls: [at(3, 2), at(4, 2)], towers: [at(1, 3)], traps: [at(2, 2)] },
      caption: 'The walls push attackers towards the trap, in sight of the tower.',
    },
    {
      name: 'Setting up',
      title: 'Before the battle',
      text: (
        <>
          <p>Both sides set up at the same time, and neither can see the other. Each has a budget. "Fill in the rest" does it for you.</p>
          <ul>
            <li>
              <b>Attackers</b> pick an army and place it in the camp above the board. Each unit marches in at the top of its own column.
            </li>
            <li>
              <b>Defenders</b> plant the flag, place units and defences, and lay out their photos under the Photos tab. The top row stays empty.
            </li>
          </ul>
          <p>
            The chat is one window. Pick <b>Main</b> to talk to everyone or <b>Team</b> for your own side only, or type <b>/t</b> or <b>/m</b> before your message. Team lines say &lt;TEAM&gt;.
          </p>
          {yours("Press I'm ready when your army stands.", "Press I'm ready when the flag and at least one unit are placed.")}
        </>
      ),
      scene: { taken: 0, units: [['attacker', 'knight', -4], ['attacker', 'archer', -3], ['attacker', 'scout', -2], ['attacker', 'bomber', -8]] },
      caption: 'The camp above the board. Nothing is uncovered until the first unit marches in.',
    },
  ];
}

/** The tutorial: one idea a page, each with a small board that shows it. */
export function HowTo({ rules, side, onClose }: { rules: Rules; side: Side; onClose: () => void }) {
  const [page, setPage] = useState(0);
  const all = lessons(rules, side);
  const now = all[page];
  const last = page === all.length - 1;
  return (
    <Modal onClose={onClose} wide className="st-howto">
      <nav className="st-steps" aria-label="Parts of the tutorial">
        {all.map((l, i) => (
          <button key={l.name} type="button" className={i === page ? 'on' : ''} aria-current={i === page ? 'step' : undefined} aria-label={l.name} onClick={() => setPage(i)}>
            {l.icon && <UnitArt kind={l.icon} side={l.icon === 'flag' ? 'defender' : l.icon === 'scout' || l.icon === 'bomber' ? 'attacker' : side} />}
            <span>{l.name}</span>
          </button>
        ))}
      </nav>
      <section className="st-lesson" aria-live="polite">
        <div>
          <h2 className="st-title">{now.title}</h2>
          {now.text}
        </div>
        <Picture key={page} scene={now.scene} rules={rules}>
          {now.caption}
        </Picture>
      </section>
      <div className="st-next">
        {page > 0 && (
          <button className="btn" onClick={() => setPage(page - 1)}>
            Back
          </button>
        )}
        <small className="grow">
          {page + 1} of {all.length}
        </small>
        {!last && (
          <button className="btn ghost" onClick={onClose}>
            Skip
          </button>
        )}
        <button className="btn primary" autoFocus onClick={() => (last ? onClose() : setPage(page + 1))}>
          {last ? "Let's play" : 'Next'}
        </button>
      </div>
    </Modal>
  );
}
