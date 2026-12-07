import { useState } from 'react';
import type { GameView, RoomView } from '../../shared/types.ts';
import { useNarrow } from './Chat.tsx';
import { art } from './ui.tsx';
import { LockMeter } from './Lite.tsx';

// Floor bands over the painted cutaway house (percent of the 16:9 picture), ground floor first.
const BANDS = [
  { top: 75.5, h: 13.5, x0: 21, x1: 79 },
  { top: 63.6, h: 10.4, x0: 19, x1: 81 },
  { top: 51.4, h: 10.6, x0: 19, x1: 81 },
  { top: 38.8, h: 10.8, x0: 19, x1: 81 },
  { top: 25.6, h: 11, x0: 19, x1: 81 },
  { top: 11.2, h: 12, x0: 40, x1: 60 },
];

// Painted doorways on each floor (x centre and floor line in percent of the picture), ground floor first.
// Doors sit in the painted arches first; extra doors go in the gaps between them.
const SLOTS = [
  { base: 82.8, h: 8, arches: [30, 50, 70], gaps: [40, 60, 22, 78] },
  { base: 71.2, h: 7.4, arches: [29.2, 49.6, 70], gaps: [39.4, 60, 21.6, 78.4] },
  { base: 60.2, h: 7.8, arches: [29, 49.8, 70.2], gaps: [39.4, 60, 21.6, 78.4] },
  { base: 47.8, h: 8.2, arches: [25.6, 43.5, 58, 74], gaps: [34.6, 66, 19.8, 80.4] },
  { base: 35, h: 8.6, arches: [29.2, 50, 70], gaps: [39.6, 60, 21.6, 78.4] },
  { base: 21.8, h: 10.6, arches: [50], gaps: [41.2, 58.8, 34.4, 65.6] },
];

function doorXs(floor: number, n: number): number[] {
  const s = SLOTS[floor - 1];
  // fewer doors than painted arches: spread them across the arches, centred
  if (n < s.arches.length) {
    if (n === 1) return [s.arches[Math.floor(s.arches.length / 2)]];
    return Array.from({ length: n }, (_, i) => s.arches[Math.round((i * (s.arches.length - 1)) / (n - 1))]);
  }
  const all = [...s.arches, ...s.gaps];
  if (n <= all.length) return all.slice(0, n).sort((a, b) => a - b);
  const x0 = Math.min(...all), x1 = Math.max(...all);
  return Array.from({ length: n }, (_, i) => x0 + ((x1 - x0) * i) / Math.max(1, n - 1));
}

function doorTag(view: GameView, r: RoomView): { text: string; cls: string } | null {
  if (r.status === 'emptyOpened') return { text: 'Empty!', cls: 'tag-empty' };
  if (r.status === 'stolen') return { text: view.mode === 'lite' ? 'Stolen!' : 'Taken overnight', cls: 'tag-gone' };
  if (r.status === 'opened') {
    if (r.where === 'wall') return { text: 'On the wall', cls: 'tag-open' };
    if (r.where === 'pulled') return { text: 'Pulled by host', cls: 'tag-pulled' };
    if (r.where === 'traded') return { text: 'Traded in', cls: 'tag-pulled' };
    return { text: 'Lifted', cls: 'tag-gone' };
  }
  if (view.mode === 'lite') {
    if (view.phase === 'morning') {
      const t = view.pickTally.find((x) => x.id === r.id);
      return t ? { text: `${t.votes} vote${t.votes === 1 ? '' : 's'}`, cls: 'tag-pick' } : null;
    }
    if (r.pickedTonight) return { text: 'Door of the day', cls: 'tag-pick' };
    return null;
  }
  if (r.pickedTonight) return { text: view.phase === 'bowl' ? 'Turn keys here' : "Tonight's pick", cls: 'tag-pick' };
  return null;
}

export function HouseView({ view, onOpen, myNotes }: { view: GameView; onOpen: (id: string) => void; myNotes: Map<string, number> }) {
  const isHost = view.you === 'host';
  const me = view.me;
  const myAvatar = view.players.find((p) => p.id === me?.id)?.avatar;
  const goingTo = view.phase === 'night' && me && !me.out ? (me.collect?.roomId ?? (me.night && me.night.kind !== 'linger' ? me.night.roomId : null)) : null;
  const phone = useNarrow();
  if (phone) return <PhoneHouse view={view} onOpen={onOpen} myNotes={myNotes} goingTo={goingTo} />;
  return (
    <div className="house-wrap">
      <div className="house" style={{ backgroundImage: `url(${art('bg_house')})` }}>
        <div className="house-dim" />
        {view.floors.map((f) => {
          const b = BANDS[f.floor - 1];
          const rooms = view.rooms.filter((r) => r.floor === f.floor && !r.tradeIn);
          const locked = f.extraKeys > 0;
          return (
            <div key={f.floor} className={`floor-band ${locked ? 'floor-locked' : ''} ${f.openForPick ? 'floor-open' : ''}`} style={{ top: `${b.top}%`, height: `${b.h}%` }}>
              <div className="floor-sign" title={`Floor ${f.floor}`}>
                <b>
                  {f.floor === 6 ? '6 · ' : `${f.floor} · `}
                  {f.tierName}
                </b>
                <span>
                  {f.photoRoomsLeft < 0
                    ? view.tiersFound.includes(f.floor)
                      ? 'Photo found ✓'
                      : 'Photo still hidden'
                    : `${f.photoRoomsLeft} room${f.photoRoomsLeft === 1 ? '' : 's'} hold photos`}
                  {f.extraKeys > 0 && <em className="extra-keys"> · +{f.extraKeys} key{f.extraKeys === 1 ? '' : 's'}</em>}
                </span>
              </div>
            </div>
          );
        })}
        {view.floors.map((f) => {
          const rooms = view.rooms.filter((r) => r.floor === f.floor && !r.tradeIn);
          const xs = doorXs(f.floor, rooms.length);
          const slot = SLOTS[f.floor - 1];
          return (
            <div key={`doors-${f.floor}`} className={`floor-doors ${f.extraKeys > 0 ? 'floor-locked' : ''}`}>
                {rooms.map((r, i) => {
                  const tag = doorTag(view, r);
                  const openArt = r.status !== 'locked';
                  const sprite = openArt ? 'door_open' : r.name === 'Master bedroom' ? 'door_double' : 'door_closed';
                  const notes = myNotes.get(r.id) ?? 0;
                  // at night, before you choose, every locked door invites a peek
                  const canPeek = view.mode === 'lite' && view.phase === 'night' && !!me && !me.out && !me.night && !me.collect && r.status === 'locked';
                  return (
                    <button
                      key={r.id}
                      style={{ left: `${xs[i]}%`, top: `${slot.base - slot.h}%`, height: `${slot.h}%` }}
                      className={`door ${r.pickedTonight ? 'picked' : ''} ${openArt ? 'is-open' : ''} ${r.status} ${canPeek ? 'peekable' : ''}`}
                      onClick={() => onOpen(r.id)}
                      title={r.name}
                    >
                      <img src={art(sprite)} alt="" draggable={false} />
                      {r.status === 'emptyOpened' && r.gag && <img className="door-gag" src={art(`gag_${r.gag}`)} alt="" />}
                      {isHost && r.empty && r.status === 'locked' && <span className="host-empty">empty</span>}
                      {goingTo === r.id && myAvatar && <img key={`walk-${r.id}`} className="walker" src={art(`char_${myAvatar}`)} alt="You" />}
                      {r.status === 'locked' && r.clues.length > 0 && <span className="clue-dot" title={r.clues.map((c) => `Takes ${c.count || 'no'} ${c.shape}${c.count === 1 ? '' : 's'}`).join(', ')}>🔍{r.clues.length}</span>}
                      {notes > 0 && <span className="note-dot" title="You have notes about this room">{notes}</span>}
                      <span className="plate">
                        <b>{r.name}</b>
                      </span>
                      {tag ? <span className={`door-tag ${tag.cls}`}>{tag.text}</span> : canPeek && <span className="door-tag tag-peek">👁 Peek</span>}
                      {view.mode === 'lite' && r.status === 'locked' && <LockMeter r={r} mini />}
                    </button>
                  );
                })}
              
            </div>
          );
        })}
        {view.bowl.roomId && (
          <div className="house-bowl">
            <span>
              At the {view.rooms.find((r) => r.id === view.bowl.roomId)?.name}: {view.bowl.contributors.length} turned keys in the lock
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Phones: the wide painting can't show seventeen doors on a tall screen, so the house is one floor at a time. Floor tabs
 * across the top, then big door cards you can read and tap.
 */
function PhoneHouse({ view, onOpen, myNotes, goingTo }: { view: GameView; onOpen: (id: string) => void; myNotes: Map<string, number>; goingTo: string | null }) {
  const isHost = view.you === 'host';
  const me = view.me;
  const floors = [...view.floors].sort((a, b) => a.floor - b.floor);
  const roomsOn = (f: number) => view.rooms.filter((r) => r.floor === f && !r.tradeIn);
  // start where the action is: the door of the day's floor, else the lowest floor that still has a locked door
  const dayFloor = view.rooms.find((r) => r.id === view.bowl.roomId)?.floor;
  const firstLocked = floors.find((f) => roomsOn(f.floor).some((r) => r.status === 'locked'))?.floor ?? 1;
  const [picked, setPicked] = useState<number | null>(null);
  const cur = picked ?? dayFloor ?? firstLocked;
  const f = floors.find((x) => x.floor === cur) ?? floors[0];
  const rooms = roomsOn(f.floor);
  return (
    <div className="phone-house">
      <div className="ph-tabs" role="tablist" aria-label="Floors">
        {floors.map((x) => {
          const left = roomsOn(x.floor).filter((r) => r.status === 'locked').length;
          return (
            <button key={x.floor} role="tab" aria-selected={x.floor === cur} className={`${x.floor === cur ? 'on' : ''} ${left ? '' : 'cleared'} ${x.floor === dayFloor ? 'today' : ''}`} onClick={() => setPicked(x.floor)}>
              <b>Floor {x.floor}</b>
              <span>{view.tiersFound.includes(x.floor) ? '✓ found' : x.extraKeys > 0 ? '⛓ jammed' : `${left} locked`}</span>
            </button>
          );
        })}
      </div>
      <div className="ph-floor-head">
        <b>
          Floor {f.floor} · {f.tierName}
        </b>
        <span>
          {f.photoRoomsLeft < 0 ? (view.tiersFound.includes(f.floor) ? 'Photo found ✓' : 'Photo still hidden') : `${f.photoRoomsLeft} room${f.photoRoomsLeft === 1 ? '' : 's'} hold photos`}
          {f.extraKeys > 0 && ` · needs +${f.extraKeys} key${f.extraKeys === 1 ? '' : 's'} until the floors below are found`}
        </span>
      </div>
      <div className="ph-doors">
        {rooms.map((r) => {
          const tag = doorTag(view, r);
          const open = r.status !== 'locked';
          const sprite = open ? 'door_open' : r.name === 'Master bedroom' ? 'door_double' : 'door_closed';
          const notes = myNotes.get(r.id) ?? 0;
          const canPeek = view.mode === 'lite' && view.phase === 'night' && !!me && !me.out && !me.night && !me.collect && r.status === 'locked';
          return (
            <button key={r.id} className={`ph-door ${r.status} ${r.pickedTonight ? 'picked' : ''} ${goingTo === r.id ? 'going' : ''}`} onClick={() => onOpen(r.id)}>
              <span className="ph-door-art">
                <img src={art(sprite)} alt="" draggable={false} />
                {r.status === 'emptyOpened' && r.gag && <img className="ph-gag" src={art(`gag_${r.gag}`)} alt="" />}
              </span>
              <span className="ph-door-info">
                <b>{r.name}</b>
                {tag ? <span className={`door-tag ${tag.cls}`}>{tag.text}</span> : goingTo === r.id ? <span className="door-tag tag-pick">You are here tonight</span> : canPeek ? <span className="door-tag tag-peek">👁 Tap to peek</span> : null}
                {view.mode === 'lite' && r.status === 'locked' && <LockMeter r={r} />}
                <span className="ph-door-notes">
                  {isHost && r.empty && r.status === 'locked' && <i>empty</i>}
                  {r.status === 'locked' && r.clues.length > 0 && <i>🔍 {r.clues.length} clue{r.clues.length === 1 ? '' : 's'}</i>}
                  {notes > 0 && <i>📝 {notes} note{notes === 1 ? '' : 's'}</i>}
                </span>
              </span>
            </button>
          );
        })}
        {!rooms.length && <p className="muted">No doors on this floor.</p>}
      </div>
    </div>
  );
}
