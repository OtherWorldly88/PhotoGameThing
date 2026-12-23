import { useState } from 'react';
import { unitAt } from '../../../shared/strat/board.ts';
import { ITEMS, type Item } from '../../../shared/strat/config.ts';
import { placed, spent } from '../../../shared/strat/prep.ts';
import type { StratView } from '../../../shared/strat/room.ts';
import { play } from '../code/sound.ts';
import { Camp } from './Battle.tsx';
import { Board } from './Board.tsx';
import { act, defenders } from './net.ts';
import { Arrange } from './Photos.tsx';
import { TowerArt, TrapArt, UnitArt, WallArt } from './Pieces.tsx';

const ITEM_ART: Record<Item, () => React.ReactNode> = {
  knight: () => <UnitArt kind="knight" side="defender" />,
  archer: () => <UnitArt kind="archer" side="defender" />,
  wall: () => <WallArt />,
  tower: () => <TowerArt side="defender" />,
  trap: () => <TrapArt />,
};
const ITEM_NAME: Record<Item, string> = { knight: 'Knight', archer: 'Archer', wall: 'Wall', tower: 'Tower', trap: 'Trap' };

/** Before the battle: the defender spends the budget, the attackers wait. Neither sees the other's side. */
export function Prepare({ view, zoom, whole }: { view: StratView; zoom: boolean; whole: boolean }) {
  return view.side === 'defender' ? <Fortify view={view} zoom={zoom} whole={whole} /> : <LineUp view={view} zoom={zoom} />;
}

function Ready({ view, disabled = false }: { view: StratView; disabled?: boolean }) {
  const me = view.members.find((m) => m.id === view.you)!;
  const waiting = view.members.filter((m) => m.connected && !m.ready).map((m) => m.name);
  return (
    <div className="st-ready">
      <button className={`btn ${me.ready ? '' : 'primary'}`} disabled={disabled} onClick={() => act({ t: 'ready', on: !me.ready })}>
        {me.ready ? 'Change my setup' : "I'm ready"}
      </button>
      {me.ready && waiting.length > 0 && <span className="small">Waiting for {waiting.join(', ')}.</span>}
    </div>
  );
}

function Fortify({ view, zoom, whole }: { view: StratView; zoom: boolean; whole: boolean }) {
  const [tool, setTool] = useState<Item | 'erase'>('knight');
  const [photos, setPhotos] = useState(false);
  const locked = view.members.find((m) => m.id === view.you)!.ready;
  const board = view.board!;
  const { rules } = view;
  const have = placed(board);
  const left = rules.budget - spent(board, rules);
  const fits = (i: Item) => have[i] < rules.limits[i] && rules.price[i] <= left;
  const tap = (at: number) => {
    if (locked) return;
    play('pick');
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
      <Ready view={view} disabled={!locked && have.knight + have.archer === 0} />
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
      <div className="st-tools" role="radiogroup" aria-label="What to place">
        {ITEMS.map((i) => (
          <button key={i} type="button" role="radio" aria-checked={tool === i} className={`${tool === i ? 'on' : ''} ${fits(i) ? '' : 'spent'}`} disabled={locked} onClick={() => setTool(i)}>
            {ITEM_ART[i]()}
            <b>{ITEM_NAME[i]}</b>
            <small>
              costs {rules.price[i]} · {have[i]}/{rules.limits[i]}
            </small>
          </button>
        ))}
        <button type="button" role="radio" aria-checked={tool === 'erase'} className={tool === 'erase' ? 'on' : ''} disabled={locked} onClick={() => setTool('erase')}>
          <span className="st-erase">🧹</span>
          <b>Clear</b>
          <small>a tile</small>
        </button>
      </div>
      <Board board={board} rules={rules} picture={view.picture} whole={whole} zoom={zoom} landing={rules.landingRows} onTile={tap} />
      <div className="st-bar">
        <span className="grow">
          <b>{left} left to spend</b>
          <small>Tap a tile to place, and tap it again to take it back. Units can stand on towers, and traps can hide under both.{view.defenderNames.length > 1 ? ' You share this budget with your team.' : ''}</small>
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

function LineUp({ view, zoom }: { view: StratView; zoom: boolean }) {
  return (
    <>
      <Camp view={view} />
      <Board board={view.board!} rules={view.rules} picture={null} zoom={zoom} />
      <div className="st-bar">
        <span className="grow">
          <b>Your army waits above the board</b>
          <small>Once the battle starts, any unit can march in anywhere along the top row. The whole team shares this army. The defences {defenders(view)} {view.defenderNames.length === 1 ? 'is' : 'are'} building stay hidden until you find them.</small>
        </span>
        <Ready view={view} />
      </div>
    </>
  );
}
