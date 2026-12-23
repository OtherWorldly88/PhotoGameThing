import { useEffect, useMemo, useState } from 'react';
import { ROUNDS, type GameView, type LiveTile } from '../../shared/types.ts';
import { leaveSeat, send } from './net.ts';
import { Online } from './Online.tsx';
import { HouseView } from './HouseView.tsx';
import { LivingRoom, deskOn } from './LivingRoom.tsx';
import { PhotoViewer } from './Gallery.tsx';
import { FloatingBoard, PhotoBoard } from './PhotoBoard.tsx';
import { DockedChat, FloatingChat, useNarrow } from './Chat.tsx';
import { Banner } from './Banner.tsx';
import { PhaseTitle } from './Overlays.tsx';
import { RoomModal } from './RoomModal.tsx';
import { GiveKey, Notebook, PhaseActions, Pockets, RoleCard } from './PlayerSide.tsx';
import { HostControls, LiveView } from './HostSide.tsx';
import { EndScreen, MorningOverlay, RoleReveal } from './Overlays.tsx';
import { CopyButton, KeyIcon, Modal } from './ui.tsx';
import { RoleChip } from './RoleChip.tsx';
import { YourActions } from './Actions.tsx';
import { StartTour, tourWanted, tourPlayed } from './Tour.tsx';
import { ButlerGuard, GoalBar, MorningSteps, RevealOverlay } from './Lite.tsx';
import { HostTradeAsk, PauseVote, PausedBanner } from './Trade.tsx';
import { VotePop, pointAt } from './VotePop.tsx';
import { BriefingBanner } from './Tour.tsx';

type Tab = 'house' | 'living' | 'live';
type Pop = 'notes' | 'give' | 'manage' | null;

export function GameScreen({ view }: { view: GameView }) {
  const isHost = view.you === 'host';
  const me = view.me;
  const [tab, setTab] = useState<Tab>(isHost ? 'house' : 'living');
  const [roomId, setRoomId] = useState<string | null>(null);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<LiveTile['zoom'] | null>(null);
  const [pop, setPop] = useState<Pop>(null);
  const [notesSeen, setNotesSeen] = useState(0);
  const [muted, setMuted] = useState(() => localStorage.getItem('bcd-muted') === '1');
  const [tour, setTour] = useState(false);
  const seenKey = `bcd-seen-${view.code}-${me?.id ?? 'host'}`;
  const [seen, setSeen] = useState<{ morning: number; role: boolean; reveal?: string }>(() => JSON.parse(sessionStorage.getItem(seenKey) ?? '{"morning":0,"role":false}'));
  const markSeen = (s: Partial<typeof seen>) => {
    const next = { ...seen, ...s };
    setSeen(next);
    sessionStorage.setItem(seenKey, JSON.stringify(next));
  };

  // the phase decides the most useful view
  useEffect(() => {
    if (view.phase === 'night' && !isHost) setTab('house');
    if ((view.phase === 'talk' || view.phase === 'bowl') && !isHost) setTab('living');
    // by day everyone gathers in the living room, where talk shows as speech bubbles. The house is one tap away.
    const lite = view.mode === 'lite';
    if (view.phase === 'pick') setTab((t) => (t === 'live' ? t : lite ? 'living' : 'house'));
    if (view.phase === 'morning' && lite) setTab((t) => (t === 'live' ? t : 'living'));
    if (view.phase === 'plan') setTab((t) => (t === 'live' ? t : 'living'));
  }, [view.phase, isHost]);

  // tell the host what this player has open (inside the game only)
  useEffect(() => {
    if (isHost) return;
    const screen: LiveTile['screen'] = photoId ? 'photo' : roomId ? 'room' : tab === 'live' ? 'house' : tab;
    send({ t: 'screen', tile: { screen, photoId: photoId ?? undefined, zoom: zoom ?? undefined } });
  }, [tab, roomId, photoId, zoom, isHost]);

  useEffect(() => {
    if (isHost || !photoId) return;
    send({ t: 'photoOpen', photoId, open: true });
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'p')) {
        e.preventDefault();
        send({ t: 'saveAttempt', photoId, kind: e.key === 's' ? 'Ctrl+S' : 'print' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      send({ t: 'photoOpen', photoId, open: false });
    };
  }, [photoId, isHost]);

  const myNotes = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of me?.notebook ?? []) if (n.roomId) m.set(n.roomId, (m.get(n.roomId) ?? 0) + 1);
    return m;
  }, [me?.notebook]);

  const showRole = !isHost && me?.role && !seen.role && view.phase !== 'ended';
  // the first night waits for everyone's walkthrough: tell the server once this player is past theirs
  const briefDue = !!view.briefing && !view.briefing.me && !isHost && !!me?.role && !showRole && !tour;
  useEffect(() => {
    if (briefDue) send({ t: 'briefed' });
  }, [briefDue]);
  const showMorning = !showRole && view.phase === 'morning' && seen.morning !== view.morningRound;
  const showReveal = !showRole && view.mode === 'lite' && view.phase === 'plan' && !!view.reveal && view.reveal.round === view.round && seen.reveal !== view.reveal.id;
  const roundLabel = view.mode === 'lite' ? `Day ${view.round} · until the master bedroom opens` : view.round >= ROUNDS ? 'The last night' : `Round ${view.round} · ends when the master bedroom opens`;
  const notesNew = Math.max(0, (me?.notebook.length ?? 0) - notesSeen);
  // phones: the chat floats as a bubble/sheet and the photo board stays in the page; wide screens swap them
  const narrow = useNarrow(1100);

  return (
    <div className={`game phase-${view.phase}`}>
      <header className="bar">
        <span className="brand">Behind Closed Doors</span>
        <span className="pill">{roundLabel}</span>
        {isHost && <CopyButton text={`${location.origin}/?code=${view.code}`} label={`Party code ${view.code} · copy link`} className="btn tiny" />}
        <span className="grow" />
        <Online room="house" code={view.code} onLeave={leaveSeat} />
        {me && (
          <>
            {!me.out && view.phase !== 'night' && (
              <button className="btn tiny" onClick={() => setPop('give')}>
                Give a key
              </button>
            )}
            <button
              className={`btn tiny ${notesNew ? 'on' : ''}`}
              onClick={() => {
                setPop('notes');
                setNotesSeen(me.notebook.length);
              }}
            >
              My notes{notesNew ? ` (${notesNew} new)` : ''}
            </button>
          </>
        )}
        {isHost && <span className="muted small">You're the homeowner</span>}
        {me && me.id === view.leaderId && view.phase !== 'ended' && (
          <button className="btn tiny" title="You started this party, so you can remove a player" onClick={() => setPop('manage')}>
            Manage party
          </button>
        )}
        <PauseVote view={view} />
        {me && (
          <>
          </>
        )}
        <button
          className="btn tiny ghost"
          title={muted ? 'Sound is off' : 'Sound is on'}
          onClick={() => {
            localStorage.setItem('bcd-muted', muted ? '0' : '1');
            setMuted(!muted);
          }}
        >
          {muted ? 'Sound off' : 'Sound on'}
        </button>
        {me?.role && (
          <RoleChip
            view={view}
            onTour={() => {
              setRoomId(null);
              setPhotoId(null);
              setPop(null);
              setTour(true);
            }}
            onShowMe={() => {
              setRoomId(null);
              setPhotoId(null);
              setPop(null);
              const lite = view.mode === 'lite';
              if (view.phase === 'night') setTab('house');
              const target = view.phase === 'night' ? '.stage-view' : view.phase === 'pick' && lite ? '.room-actions' : view.phase === 'morning' || view.phase === 'plan' || view.phase === 'pick' ? '.vote-board' : '.your-actions';
              setTimeout(() => pointAt(target), 120);
            }}
          />
        )}
        <button className="btn tiny ghost" onClick={() => confirm('Leave this party? You can rejoin from this tab only while it stays open.') && leaveSeat()}>
          Leave
        </button>
      </header>

      <PausedBanner view={view} />
      <BriefingBanner view={view} />
      <Banner view={view} />
      <GoalBar view={view} />

      <div className="game-body">
        <main className="stage">
          <div className="stage-view">
            {tab === 'house' && <HouseView view={view} onOpen={setRoomId} myNotes={myNotes} />}
            {tab === 'living' && <LivingRoom view={view} onPhoto={setPhotoId} />}
            {tab === 'live' && isHost && <LiveView view={view} />}
          </div>
          <nav className="view-switch">
            <button className={tab === 'house' ? 'on' : ''} onClick={() => setTab('house')}>
              House
            </button>
            <button className={tab === 'living' ? 'on' : ''} onClick={() => setTab('living')}>
              Living room
            </button>
            {isHost && (
              <button className={tab === 'live' ? 'on' : ''} onClick={() => setTab('live')}>
                Live view
              </button>
            )}
          </nav>
          {!narrow && <DockedChat view={view} />}
        </main>
        <aside className="side">
          {isHost ? (
            <HostControls view={view} onPhoto={setPhotoId} />
          ) : (
            me && (
              <>
                <YourActions view={view} />
                <ButlerGuard view={view} />
                {!(tab === 'living' && deskOn(view)) && <PhaseActions view={view} />}
                <Pockets view={view} />
                {view.mode !== 'lite' && <RoleCard view={view} />}
              </>
            )
          )}
          {narrow && <PhotoBoard view={view} onPhoto={setPhotoId} openId={photoId} />}
        </aside>
      </div>
      {narrow && <PhoneNav host={isHost} />}
      {narrow ? <FloatingChat view={view} /> : <FloatingBoard view={view} onPhoto={setPhotoId} openId={photoId} />}

      {pop && me && (
        <Modal onClose={() => setPop(null)}>
          {pop === 'notes' && <Notebook view={view} />}
          {pop === 'manage' && <ManageParty view={view} />}
          {pop === 'give' && <GiveKey view={view} onDone={() => setPop(null)} />}
        </Modal>
      )}
      <PhaseTitle view={view} />
      {roomId && <RoomModal view={view} roomId={roomId} onClose={() => setRoomId(null)} onPhoto={(id) => setPhotoId(id)} />}
      {photoId && (
        <PhotoViewer
          view={view}
          photoId={photoId}
          onSwitch={setPhotoId}
          onZoom={setZoom}
          onClose={() => {
            setPhotoId(null);
            setZoom(null);
          }}
        />
      )}
      {showRole && (
        <RoleReveal
          view={view}
          onClose={() => markSeen({ role: true })}
          auto={tourWanted()}
          onTour={() => {
            markSeen({ role: true });
            setTour(true);
          }}
        />
      )}
      {tour && !showRole && me?.role && view.phase !== 'ended' && <StartTour
          view={view}
          onDone={() => {
            tourPlayed();
            setTour(false);
          }}
        />}
      {showMorning && (view.mode === 'lite' ? <MorningSteps view={view} muted={muted} onClose={() => markSeen({ morning: view.morningRound })} /> : <MorningOverlay view={view} muted={muted} onClose={() => markSeen({ morning: view.morningRound })} />)}
      {showReveal && <RevealOverlay view={view} muted={muted} onClose={() => markSeen({ reveal: view.reveal!.id })} />}
      {!showRole && !tour && !showMorning && !showReveal && !photoId && !roomId && !pop && <VotePop view={view} />}
      {view.phase === 'ended' && <EndScreen view={view} />}
      {isHost && view.phase !== 'ended' && <HostTradeAsk view={view} />}
    </div>
  );
}

/** A guest-led party has a bot homeowner, so the guest who started it can remove a player and pull a photo. */
function ManageParty({ view }: { view: GameView }) {
  const others = view.players.filter((p) => p.id !== view.me?.id && !p.isBot);
  return (
    <div>
      <h3>Manage party</h3>
      <p className="muted small">You started this party, so you keep it friendly. Removing a player closes their seat for good and they can't see any photo. To take a photo away from everyone, open it from its door and press "Pull these photos for everyone".</p>
      {others.map((p) => (
        <div key={p.id} className="row" style={{ justifyContent: 'space-between', margin: '6px 0' }}>
          <span>
            <b>{p.name}</b> {p.out && <span className="muted small">on the porch</span>} {!p.connected && <span className="muted small">not connected</span>}
          </span>
          <button className="btn tiny danger" onClick={() => confirm(`Remove ${p.name} from the party? This can't be undone.`) && send({ t: 'kick', playerId: p.id })}>
            Remove
          </button>
        </div>
      ))}
      {!others.length && <p className="muted">No other people are at this party, only bots.</p>}
    </div>
  );
}

/** Phones: a fixed bar of jump buttons, so nothing has to float over the game and nobody has to hunt by scrolling. */
function PhoneNav({ host }: { host: boolean }) {
  const go = (sel: string) => {
    if (sel === 'role') return void window.dispatchEvent(new Event('bcd-role'));
    const el = [...document.querySelectorAll<HTMLElement>(sel)].find((e) => e.getBoundingClientRect().width > 0);
    el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const items: [string, string, string][] = host
    ? [['🏠', 'House', '.stage'], ['🎛', 'Controls', '.side'], ['🖼', 'Photos', '.photo-board']]
    : [['🏠', 'House', '.stage'], ['✅', 'To do', '.your-actions'], ['🗝', 'Keys', '.pockets'], ['🖼', 'Photos', '.photo-board'], ['🎭', 'My role', 'role']];
  return (
    <nav className="phone-nav" aria-label="Jump to">
      {items.map(([icon, label, sel]) => (
        <button key={label} onClick={() => go(sel)}>
          <span>{icon}</span>
          {label}
        </button>
      ))}
    </nav>
  );
}
