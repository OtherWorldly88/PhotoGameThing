import { useState } from 'react';
import { unitAt } from '../../../shared/strat/board.ts';
import { ITEMS, KINDS, type Item } from '../../../shared/strat/config.ts';
import { armyCost, canAttack, hasFlag, hasGuard, placed, recruited, spent } from '../../../shared/strat/prep.ts';
import type { StratView } from '../../../shared/strat/room.ts';
import type { Soldier } from '../../../shared/strat/types.ts';
import { play } from '../code/sound.ts';
import { Board } from './Board.tsx';
import { act, defenders } from './net.ts';
import { Arrange } from './Photos.tsx';
import { TowerArt, TrapArt, UnitArt, WallArt } from './Pieces.tsx';

const ITEM_ART: Record<Item, () => React.ReactNode> = {
  flag: () => <UnitArt kind="flag" side="defender" />,
  knight: () => <UnitArt kind="knight" side="defender" />,
  archer: () => <UnitArt kind="archer" side="defender" />,
  wall: () => <WallArt />,
  tower: () => <TowerArt side="defender" />,
  trap: () => <TrapArt />,
};

/** Before the battle: the defender spends the budget, the attackers pick their army and form it up. Neither sees the other's side. */
export function Prepare({ view, zoom }: { view: StratView; zoom: boolean }) {
  return view.side === 'defender' ? <Fortify view={view} zoom={zoom} /> : <LineUp view={view} zoom={zoom} />;
}

function Ready({ view, disabled = false }: { view: StratView; disabled?: boolean }) {
  const me = view.members.find((m) => m.id === view.you)!;
  const waiting = view.members.filter((m) => m.connected && m.side !== 'watcher' && !m.ready).map((m) => m.name);
  return (
    <div className="st-ready">
      <button className={`btn ${me.ready ? '' : 'primary'}`} disabled={disabled} onClick={() => act({ t: 'ready', on: !me.ready })}>
        {me.ready ? 'Change my setup' : "I'm ready"}
      </button>
      {me.ready && waiting.length > 0 && <span className="small">Waiting for {waiting.join(', ')}.</span>}
    </div>
  );
}

function Fortify({ view, zoom }: { view: StratView; zoom: boolean }) {
  const [images, setImages] = useState(false);
  const [tool, setTool] = useState<Item | 'erase'>(() => (hasFlag(view.board!) ? 'knight' : 'flag'));
  const [photos, setPhotos] = useState(false);
  const locked = view.members.find((m) => m.id === view.you)!.ready;
  const board = view.board!;
  const { rules } = view;
  const have = placed(board);
  const left = rules.budget - spent(board, rules);
  const tap = (at: number) => {
    if (locked) return;
    play('pick');
    if (tool === 'flag' && !hasFlag(board)) setTool('knight');
    const t = board.tiles[at];
    const same = tool === 'erase' || (tool === 'trap' ? t.trap : tool === 'wall' || tool === 'tower' ? t.structure === tool : unitAt(board, at)?.kind === tool);
    act(same ? { t: 'clear', at } : { t: 'place', item: tool as Item, at });
  };
  const tabs = (
    <div className="st-tabs" role="tablist" aria-label="What to set up">
      <button role="tab" aria-selected={!photos} className={`btn small ${photos ? '' : 'on'}`} onClick={() => setPhotos(false)}>
        Defences
      </button>
      <button role="tab" aria-selected={photos} className={`btn small ${photos ? 'on' : ''}`} onClick={() => setPhotos(true)}>
        Photos ({view.photos.length})
      </button>
      <span className="grow" />
      {!photos && (
        <button className={`btn small ${images ? 'on' : ''}`} aria-pressed={images} onClick={() => setImages(!images)}>
          <span className="cc-long">{images ? 'Hide the images' : 'Show the images'}</span>
          <span className="cc-short">Images</span>
        </button>
      )}
      <Ready view={view} disabled={!locked && (!hasGuard(board) || !hasFlag(board))} />
    </div>
  );
  if (photos)
    return (
      <>
        {tabs}
        <Arrange view={view} locked={locked} />
      </>
    );
  return (
    <>
      {tabs}
      <Tools<Item> items={ITEMS} tool={tool} have={have} most={rules.limits} price={rules.price} left={left} locked={locked} art={(i) => ITEM_ART[i]()} onPick={setTool} />
      <Board board={board} rules={rules} picture={view.picture} uncut={view.side === 'defender'} whole={images} zoom={zoom} landing={rules.landingRows} onTile={tap} />
      <div className="st-bar">
        <span className="grow">
          <b>{hasFlag(board) ? `${left} left to spend` : 'Plant your flag'}</b>
          <small>{hasFlag(board) ? '' : 'You lose if an attacker reaches it, so hide it and guard it. '}Tap a tile to place, and tap it again to take it back. Units can stand on towers, and traps can hide under both.{view.defenderNames.length > 1 ? ' You share this budget with your team.' : ''}</small>
        </span>
        <button className="btn small" disabled={locked || (left <= 0 && hasFlag(board))} onClick={() => act({ t: 'suggest' })}>
          Fill in the rest
        </button>
        <button className="btn small ghost" disabled={locked} onClick={() => act({ t: 'clearAll' })}>
          Clear all
        </button>
      </div>
    </>
  );
}

function LineUp({ view, zoom }: { view: StratView; zoom: boolean }) {
  const [tool, setTool] = useState<Soldier | 'erase'>('knight');
  const board = view.board!;
  const { rules } = view;
  const locked = view.members.find((m) => m.id === view.you)!.ready;
  const have = recruited(board);
  const left = rules.armyBudget - armyCost(board, rules);
  const tap = (at: number) => {
    if (locked) return;
    play('pick');
    const same = tool === 'erase' || unitAt(board, at)?.kind === tool;
    act(same ? { t: 'clear', at } : { t: 'place', item: tool, at });
  };
  return (
    <>
      <div className="st-tabs">
        <b className="st-tabs-title">Pick your army and where each unit starts</b>
        <span className="grow" />
        <Ready view={view} disabled={!locked && !canAttack(board, rules)} />
      </div>
      <Tools<Soldier> items={KINDS} tool={tool} have={have} most={rules.armyLimits} price={rules.price} left={left} locked={locked} art={(k) => <UnitArt kind={k} side="attacker" />} onPick={setTool} />
      <Board board={board} rules={rules} picture={null} zoom={zoom} camping onTile={tap} />
      <div className="st-bar">
        <span className="grow">
          <b>{left} left to spend</b>
          <small>
            Tap a spot in the camp above the board to place, and tap it again to take it back. Each unit marches in at the top of its own column. The defences {defenders(view)} {view.defenderNames.length === 1 ? 'is' : 'are'} building stay hidden until the battle.
            {view.members.filter((m) => m.side === 'attacker').length > 1 ? ' You share this budget with your team.' : ''}
          </small>
        </span>
        <button className="btn small" disabled={locked || left <= 0} onClick={() => act({ t: 'suggest' })}>
          Fill in the rest
        </button>
        <button className="btn small ghost" disabled={locked} onClick={() => act({ t: 'clearAll' })}>
          Clear all
        </button>
      </div>
    </>
  );
}

const NAMES: Record<Item | Soldier, string> = { flag: 'Flag', knight: 'Knight', archer: 'Archer', wall: 'Wall', tower: 'Tower', trap: 'Trap', scout: 'Scout', bomber: 'Bomber' };
/** What a side can place, with the price of each and how many it has. */
function Tools<T extends Item | Soldier>({
  items,
  tool,
  have,
  most,
  price,
  left,
  locked,
  art,
  onPick,
}: {
  items: T[];
  tool: T | 'erase';
  have: Record<T, number>;
  most: Record<T, number>;
  price: Record<T, number>;
  left: number;
  locked: boolean;
  art: (i: T) => React.ReactNode;
  onPick: (i: T | 'erase') => void;
}) {
  return (
    <div className="st-tools" style={{ '--tools': items.length + 1 } as React.CSSProperties} role="radiogroup" aria-label="What to place">
      {items.map((i) => (
        <button key={i} type="button" role="radio" aria-checked={tool === i} className={`${tool === i ? 'on' : ''} ${have[i] < most[i] && price[i] <= left ? '' : 'spent'}`} disabled={locked} onClick={() => onPick(i)}>
          {art(i)}
          <b>{NAMES[i]}</b>
          <small>
            {price[i] ? `costs ${price[i]}` : 'free'} · {have[i]}/{most[i]}
          </small>
        </button>
      ))}
      <button type="button" role="radio" aria-checked={tool === 'erase'} className={tool === 'erase' ? 'on' : ''} disabled={locked} onClick={() => onPick('erase')}>
        <span className="st-erase">🧹</span>
        <b>Clear</b>
        <small>a tile</small>
      </button>
    </div>
  );
}
