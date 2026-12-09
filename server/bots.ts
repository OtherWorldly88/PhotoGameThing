// Simple bot guests so one person can test a full party.
// Cooperative bots research the same room, share what they learn (mostly truthfully),
// vote together and turn keys that fit. Greedy bots pick locks, lock players in and forge notes.
import { FLOOR_KEYS, FLOOR_POINTS, HAND_MAX, KEYHOLES_PER_PICK, LIFT_PICKS, SHAPES, isGreedy, type Shape } from '../shared/types.ts';
import type { Game, Player, Room } from './game.ts';

const rand = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const chance = (p: number) => Math.random() < p;

export const botTiming = { sync: false };

function later(game: Game, fn: () => void, min = 800, max = 4000) {
  const run = () => {
    if (game.disposed) return;
    try {
      fn();
    } catch (e) {
      console.error('bot error', e);
    }
  };
  if (botTiming.sync) return run();
  const f = game.settings.speed === 'normal' ? 2 : 1;
  setTimeout(run, (min + Math.random() * (max - min)) * f);
}

/** The room cooperative bots focus on: the best locked room on an open floor not known to be empty. */
function focusRoom(game: Game, p: Player, forPick: boolean): Room | null {
  const maxF = forPick ? game.openFloor() : game.researchFloor();
  const knownEmpty = new Set([
    ...p.peeks.filter((k) => !k.full).map((k) => k.roomId),
    ...game.claims.filter((c) => c.full === false).map((c) => c.roomId),
  ]);
  const knownFull = new Set([
    ...p.peeks.filter((k) => k.full).map((k) => k.roomId),
    ...game.claims.filter((c) => c.full === true).map((c) => c.roomId),
  ]);
  const cands = game.rooms.filter((r) => r.status === 'locked' && r.floor <= maxF && !knownEmpty.has(r.id));
  if (!cands.length) return null;
  // the party's shared target: prefer rooms someone peeked full, then the best points per key, then higher floors
  const cost = (r: Room) => game.lockSize(r.floor) + game.extraKeys(r);
  // finding a photo on an unfound floor also makes every lock above it cheaper
  const lockedAbove = (f: number) => game.rooms.filter((x) => x.status === 'locked' && x.floor > f).length;
  const value = (r: Room) => (FLOOR_POINTS[r.floor - 1] + (game.floorFound(r.floor) ? 0 : 0.25 * lockedAbove(r.floor))) / cost(r);
  cands.sort((a, b) => Number(knownFull.has(b.id)) - Number(knownFull.has(a.id)) || value(b) - value(a) || b.floor - a.floor || a.id.localeCompare(b.id));
  // opening the master bedroom ends the party, so go for it once the lower floors have given up their best
  const master = cands.find((r) => r.name === 'Master bedroom');
  if (master && game.round >= 6) return master;
  const pick = cands.find((r) => r.floor < 6) ?? cands[0];
  return pick;
}

function say(game: Game, p: Player, text: string) {
  game.act({ kind: 'player', p }, { t: 'chat', channel: 'main', text });
}

export function runBots(game: Game) {
  const ph = game.phase;
  for (const p of game.players.filter((x) => x.isBot)) {
    if (ph === 'volunteer') {
      later(game, () => game.phase === 'volunteer' && game.act({ kind: 'player', p }, { t: 'volunteer', yes: chance(0.3) }));
      continue;
    }
    if (p.out) continue;
    const greedy = isGreedy(p.role) || p.role === 'collector';

    // now and then a bot looks at a photo (and sometimes leaves a comment) on the board, so the host's live view has something to show
    if (['morning', 'talk', 'pick', 'bowl', 'plan'].includes(ph) && !botTiming.sync && chance(0.35)) {
      const onWall = game.rooms.filter((r) => r.holder === 'wall' && r.photos.length);
      if (onWall.length) {
        const photo = rand(rand(onWall).photos);
        later(game, () => {
          if (game.phase !== ph) return;
          game.act({ kind: 'player', p }, { t: 'screen', tile: { screen: 'photo', photoId: photo.id, zoom: chance(0.3) ? { x: 0.5, y: 0.4, scale: 2.2 } : undefined } });
          game.act({ kind: 'player', p }, { t: 'photoOpen', photoId: photo.id, open: true });
          if (chance(0.25)) game.act({ kind: 'player', p }, { t: 'comment', photoId: photo.id, text: rand(BOT_COMMENTS) });
          setTimeout(() => {
            game.act({ kind: 'player', p }, { t: 'photoOpen', photoId: photo.id, open: false });
            game.act({ kind: 'player', p }, { t: 'screen', tile: { screen: 'living' } });
          }, 3000 + Math.random() * 6000);
        }, 1000, 8000);
      }
    }
    if (game.lite()) {
      liteBot(game, p, ph, greedy);
      continue;
    }
    if (ph === 'night') {
      later(game, () => {
        if (game.phase !== 'night') return;
        // role powers
        const target = game.bowl.roomId ? game.room(game.bowl.roomId) : focusRoom(game, p, true);
        if (p.role === 'butler') {
          const wallHasPhotos = game.rooms.some((r) => r.holder === 'wall');
          const scratched = game.lastScratched.find((id) => id !== p.lastGuard && game.room(id)?.status === 'locked');
          let place = scratched && chance(0.8) ? ({ kind: 'room', roomId: scratched } as const) : wallHasPhotos && chance(0.5) ? ({ kind: 'wall' } as const) : target ? ({ kind: 'room', roomId: target.id } as const) : ({ kind: 'wall' } as const);
          const key = place.kind === 'wall' ? 'wall' : place.roomId;
          if (key === p.lastGuard) place = place.kind === 'wall' && target ? { kind: 'room', roomId: target.id } : { kind: 'wall' };
          game.act({ kind: 'player', p }, { t: 'power', target: place });
        }
        if (p.role === 'nightowl') game.act({ kind: 'player', p }, { t: 'power', target: chance(0.5) || !target ? { kind: 'wall' } : { kind: 'room', roomId: target.id } });
        if (p.role === 'eavesdropper') {
          const others = [...game.bowl.contributions.keys()].filter((id) => id !== p.id);
          if (others.length) game.act({ kind: 'player', p }, { t: 'power', target: rand(others) });
        }
        if (isGreedy(p.role)) greedyNight(game, p);
        if (p.role === 'collector') collectorNight(game, p);
        // the nightly errand
        const room = focusRoom(game, p, true);
        if (!room || (p.role !== 'collector' && p.botIndex % 6 === 5 && chance(0.6))) {
          game.act({ kind: 'player', p }, { t: 'night', choice: { kind: 'linger' } });
          return;
        }
        const peekFirst = !p.peeks.some((k) => k.roomId === room.id) && p.botIndex % 4 === 3;
        if (peekFirst) game.act({ kind: 'player', p }, { t: 'night', choice: { kind: 'peek', roomId: room.id } });
        else {
          const tried = new Set(p.facts.filter((f) => f.roomId === room.id).map((f) => f.shape));
          // you can only try a key you hold, and a wrong one snaps, so test shapes you have that nobody has ruled out
          const ruledOut = new Set(game.claims.filter((c) => c.roomId === room.id && c.fits === false).map((c) => c.shape));
          const shapes = SHAPES.filter((s) => p.hand.includes(s) && !tried.has(s) && !ruledOut.has(s));
          if (!shapes.length) game.act({ kind: 'player', p }, { t: 'night', choice: p.peeks.some((k) => k.roomId === room.id) ? { kind: 'linger' } : { kind: 'peek', roomId: room.id } });
          else game.act({ kind: 'player', p }, { t: 'night', choice: { kind: 'try', roomId: room.id, shape: shapes[(p.botIndex + game.round) % shapes.length] } });
        }
        if (!p.ready) game.act({ kind: 'player', p }, { t: 'ready' });
      });
    }

    if (ph === 'morning') {
      later(game, () => {
        if (game.phase !== 'morning') return;
        const f = p.facts.filter((x) => x.round === game.round).pop();
        const k = p.peeks.filter((x) => x.round === game.round).pop();
        const lie = greedy && chance(0.35);
        if (f) {
          const r = game.room(f.roomId);
          if (r) {
            const fits = lie ? !f.fits : f.fits;
            if (f.exact !== undefined && !lie) say(game, p, `Locksmith here: the ${r.name} takes exactly ${f.exact} ${f.shape}${f.exact === 1 ? '' : 's'}.`);
            else say(game, p, fits ? `${f.shape}s fit the ${r.name}.` : `${f.shape}s do NOT fit the ${r.name}.`);
            game.claims.push({ round: game.round, by: p.id, roomId: r.id, shape: f.shape, fits, exact: lie ? undefined : f.exact });
          }
        } else if (k) {
          const r = game.room(k.roomId);
          const full = lie ? !k.full : k.full;
          if (r) say(game, p, full ? `I peeked into the ${r.name}: photos inside!` : `Peeked into the ${r.name}. Empty, skip it.`);
          if (r) game.claims.push({ round: game.round, by: p.id, roomId: r.id, full });
        } else if (chance(0.3)) say(game, p, rand(['Morning all.', 'Who was at the wall last night?', 'I lingered by the wall, got a key.', 'Hmm.']));
        game.act({ kind: 'player', p }, { t: 'ready' });
      }, 1000, 5000);
    }

    if (ph === 'talk') {
      later(game, () => {
        if (game.phase !== 'talk') return;
        // hand a fitting key to a teammate who needs it, now and then
        if (!greedy && p.hand.length >= HAND_MAX && chance(0.4)) {
          const to = rand(game.party.filter((q) => q !== p && q.hand.length < HAND_MAX));
          if (to) game.act({ kind: 'player', p }, { t: 'giveKey', to: to.id, shape: p.hand[0] });
        }
        if (game.question && chance(0.4)) say(game, p, rand(['The top floor, obviously.', 'You seem fun.', 'Whatever is behind the Study door!', 'I want the library.']));
        game.act({ kind: 'player', p }, { t: 'ready' });
      }, 2000, 7000);
    }

    if (ph === 'pick') {
      later(game, () => {
        if (game.phase !== 'pick') return;
        const humanVotes = game.pickTally().filter((t) => t.id !== 'none');
        const leading = humanVotes[0];
        const own = focusRoom(game, p, true);
        let vote = own?.id ?? 'none';
        if (leading && chance(0.6)) vote = leading.id;
        if (greedy && chance(0.3)) vote = rand(game.rooms.filter((r) => r.status === 'locked' && r.floor <= game.openFloor())).id;
        game.act({ kind: 'player', p }, { t: 'pickVote', roomId: vote });
      });
    }

    if (ph === 'bowl') {
      later(game, () => {
        if (game.phase !== 'bowl' || !game.bowl.roomId) return;
        const put = bowlShare(game, p, greedy);
        if (put.length) game.act({ kind: 'player', p }, { t: 'bowl', shapes: put });
        game.act({ kind: 'player', p }, { t: 'ready' });
      });
    }

    if (ph === 'plan') {
      later(game, () => {
        if (game.phase !== 'plan') return;
        const tally = game.doorTally().filter((t) => t.id !== 'none' && t.id !== p.id);
        let vote = 'none';
        // honest bots vote out whoever was caught in a lie once a lock or a room was revealed
        const suspect = !greedy ? caughtLying(game, p) : null;
        if (suspect && chance(0.4)) vote = suspect;
        else if (tally[0] && tally[0].votes >= 2 && chance(0.5) && !(isGreedy(p.role) && isGreedy(game.player(tally[0].id)?.role))) vote = tally[0].id;
        game.act({ kind: 'player', p }, { t: 'doorVote', playerId: vote });
        game.act({ kind: 'player', p }, { t: 'ready' });
      }, 1500, 6000);
    }
  }
}

/** A player whose claim turned out false once the lock or the room was revealed. */
function caughtLying(game: Game, me: Player): string | null {
  const lies = new Map<string, number>();
  for (const c of game.claims) {
    if (c.by === 'house' || c.by === me.id) continue;
    const r = game.room(c.roomId);
    const q = game.player(c.by);
    if (!r || !q || q.out) continue;
    let wrong = false;
    if (c.shape && c.fits !== undefined && r.lockRevealed) wrong = (r.lock[c.shape] > 0) !== c.fits;
    if (c.full !== undefined && r.status === 'emptyOpened') wrong = c.full;
    if (c.full !== undefined && r.status === 'opened') wrong = !c.full;
    if (wrong) lies.set(q.id, (lies.get(q.id) ?? 0) + 1);
  }
  const top = [...lies.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : null;
}

function greedyNight(game: Game, p: Player) {
  const me = { kind: 'player' as const, p };
  if (p.role === 'lockpicker') {
    const onWall = game.rooms.filter((r) => r.holder === 'wall' && !r.tradeIn);
    if (p.picks < 1) {
      game.act(me, { t: 'night', choice: { kind: 'linger' } });
      return;
    }
    // the master bedroom holds the most points, and taking it ends the party: some Lockpickers go straight for it
    const master = game.rooms.find((r) => r.status === 'locked' && r.name === 'Master bedroom');
    if (master && (master.picked > 0 || p.botIndex % 2 === 0)) {
      game.act(me, { t: 'greedyAct', act: { kind: 'pick', roomId: master.id } });
      return;
    }
    if (onWall.length && p.picks >= LIFT_PICKS && chance(0.7)) {
      const r = onWall.sort((a, b) => b.floor - a.floor)[0];
      game.act(me, { t: 'greedyAct', act: { kind: 'lift', roomId: r.id } });
      return;
    }
    // keep working on a lock already half picked
    const started = game.rooms.filter((r) => r.status === 'locked' && r.picked > 0);
    if (started.length) {
      game.act(me, { t: 'greedyAct', act: { kind: 'pick', roomId: started[0].id } });
      return;
    }
    const team = game.players.filter((q) => isGreedy(q.role));
    const peekedFull = new Set(team.flatMap((q) => q.peeks.filter((k) => k.full).map((k) => k.roomId)));
    const locked = game.rooms.filter((r) => r.status === 'locked');
    const known = locked.filter((r) => peekedFull.has(r.id));
    const pool = known.length ? known : locked;
    if (!pool.length) return;
    game.act(me, { t: 'greedyAct', act: { kind: 'pick', roomId: rand(pool).id } });
  }
  if (p.role === 'jailer') {
    const marks = game.party.filter((q) => !isGreedy(q.role) && q.id !== p.lastJailed);
    if (marks.length) game.act(me, { t: 'greedyAct', act: { kind: 'jail', targetId: rand(marks).id } });
  }
  if (p.role === 'forger') {
    const locked = game.rooms.filter((r) => r.status === 'locked' && r.floor >= 2 && r.clues.length < 4);
    if (locked.length && chance(0.8)) game.act(me, { t: 'greedyAct', act: { kind: 'forge', roomId: rand(locked).id, shape: rand(SHAPES), count: Math.floor(Math.random() * 4) } });
  }
}

function collectorNight(game: Game, p: Player) {
  const onWall = game.rooms.filter((r) => r.holder === 'wall');
  if (onWall.length && chance(0.35)) {
    const r = onWall.sort((a, b) => b.floor - a.floor)[0];
    game.act({ kind: 'player', p }, { t: 'collect', plan: { roomId: r.id, keys: [], swipe: true } });
    return;
  }
  if (p.hand.length < 4 || !chance(0.35)) return;
  const known = new Map<string, Set<Shape>>();
  for (const f of p.facts) if (f.fits) known.set(f.roomId, (known.get(f.roomId) ?? new Set()).add(f.shape));
  const target = game.rooms.find((r) => r.status === 'locked' && r.floor <= game.openFloor() && known.has(r.id)) ?? game.rooms.find((r) => r.status === 'locked' && r.floor === 1);
  if (!target) return;
  game.act({ kind: 'player', p }, { t: 'collect', plan: { roomId: target.id, keys: [...p.hand] } });
}

/** What the table believes about a lock, from everything said out loud (bots trust each other). */
function beliefs(game: Game, roomId: string) {
  const exact = new Map<Shape, number>();
  const fits = new Map<Shape, boolean>();
  for (const c of game.claims.filter((x) => x.roomId === roomId && x.shape)) {
    if (c.exact !== undefined) exact.set(c.shape!, c.exact);
    if (c.fits !== undefined && !fits.has(c.shape!)) fits.set(c.shape!, c.fits);
  }
  return { exact, fits };
}

/** Cooperative bots agree a split at the table: each fills what is still needed from their own hand. */
function bowlShare(game: Game, p: Player, greedy: boolean): Shape[] {
  const room = game.room(game.bowl.roomId!)!;
  if (greedy && Math.random() < 0.5) return [];
  const { exact, fits } = beliefs(game, room.id);
  const need = new Map<Shape, number>();
  const total = game.lockSize(room.floor);
  const knownTotal = [...exact.values()].reduce((a, b) => a + b, 0);
  const unknownFit = SHAPES.filter((s) => !exact.has(s) && fits.get(s) !== false);
  for (const s of SHAPES) {
    if (exact.has(s)) need.set(s, exact.get(s)!);
    else if (fits.get(s) === false) need.set(s, 0);
    else need.set(s, Math.max(1, total - knownTotal - (unknownFit.length - 1))); // cover the worst case
  }
  // subtract what the table already put (cooperative bots tell each other at the table)
  const already = game.botBowl ?? (game.botBowl = new Map());
  const put: Shape[] = [];
  const hand = [...p.hand];
  for (const s of SHAPES) {
    let want = (need.get(s) ?? 0) - (already.get(s) ?? 0);
    while (want > 0) {
      const i = hand.indexOf(s);
      if (i < 0) break;
      hand.splice(i, 1);
      put.push(s);
      want--;
    }
  }
  // locks above unfound floors also need extra keys of any shape: top up from whatever is left
  const extra = game.extraKeys(room);
  if (extra && !greedy) {
    let short = total + extra - ([...already.values()].reduce((x, y) => x + y, 0) + put.length);
    // extra keys must still fit, so only top up with shapes the table believes fit
    const ok = hand.filter((s) => fits.get(s) === true || (exact.get(s) ?? 0) > 0);
    while (short > 0 && ok.length) {
      put.push(ok.pop()!);
      short--;
    }
  }
  put.splice(1); // one key each
  if (!greedy) for (const s of put) already.set(s, (already.get(s) ?? 0) + 1);
  return put;
}

const BOT_COMMENTS = [
  'Worth every key.',
  'Okay, the lighting in this one!',
  'Who picked this door? Genius.',
  'I need a minute.',
  'The master bedroom better top this.',
  'Ten out of ten, no notes.',
  'Is it hot in here or is it just this floor?',
  'Framing this one in my head.',
];

// ---------- lite mode bots ----------
const simTargets = new Map<string, string>(); // balance test only: today's random target
// They act like teammates: they share what they peeked, propose the door of the day,
// ask for the shapes that are missing, and wait for the human players before they act.
const skips = new WeakMap<Game, Map<string, number>>();

/** Run fn once every human still at the party has done their part (or the clock is nearly out). */
function afterHumans(game: Game, ph: string, done: (h: Player) => boolean, fn: () => void, minMs = 1500, maxMs = 6000) {
  if (botTiming.sync) return later(game, fn);
  const tick = () => {
    // a party that was cleared away can sit in one phase forever; stop checking it so it can be freed
    if (game.phase !== ph || game.disposed) return;
    const humans = game.party.filter((h) => !h.isBot && h.connected);
    const nearlyOut = game.endsAt !== null && !game.paused && game.endsAt - Date.now() < 12000;
    if (humans.every((h) => done(h) || h.ready) || nearlyOut) later(game, () => game.phase === ph && fn(), minMs / 2, maxMs / 2);
    else setTimeout(tick, 1000);
  };
  setTimeout(tick, 1500);
}

/** Picky shapes a bot believes this lock still needs: what it saw itself plus what others said. */
function believedPicky(game: Game, p: Player, r: Room): Shape[] {
  const out: Shape[] = [];
  r.holes.forEach((h, i) => {
    if (h.shape && !h.done && (h.seen || game.knowsHole(p, r, i))) out.push(h.shape);
  });
  for (const c of game.claims.filter((c) => c.roomId === r.id && c.round >= 0 && c.shape && c.fits)) if (!out.includes(c.shape!)) out.push(c.shape!);
  // shapes already turned in a picky keyhole are no longer needed
  return out.filter((sh) => r.holes.some((h) => !h.done && h.shape === sh) || !r.holes.some((h) => h.done && h.shape === sh));
}

/** What a bot believes about a door: true = holds photos, false = empty, null = no idea. */
function believedFull(game: Game, p: Player, r: Room): boolean | null {
  const own = [...p.peeks].reverse().find((k) => k.roomId === r.id);
  if (own) return own.full;
  const said = game.claims.filter((c) => c.roomId === r.id && c.full !== undefined);
  if (!said.length) return null;
  const yes = said.filter((c) => c.full).length;
  return yes * 2 >= said.length;
}

/** Locked rooms a bot might go for (not believed empty), the nearest to opening first (then the most points). */
function nearest(game: Game, p?: Player) {
  return game.rooms
    .filter((r) => r.status === 'locked' && r.holes.length && !game.sealedFor(r) && (!p || believedFull(game, p, r) !== false))
    .sort((a, b) => game.holesLeft(a) / a.holes.length - game.holesLeft(b) / b.holes.length || game.points(b) - game.points(a));
}

/** The door a bot thinks the party should open today: close to done, and with its picky keyholes known. */
function bestDoor(game: Game, p: Player): Room | null {
  const rooms = nearest(game, p);
  const score = (r: Room) => {
    const picky = r.holes.filter((h) => h.shape && !h.done).length;
    const known = believedPicky(game, p, r).length;
    const full = believedFull(game, p, r);
    // a lock with jammed keyholes can't open yet: finish the tiers below first
    return (r.holes.length - game.holesLeft(r)) / r.holes.length + (picky ? known / picky : 1) + 0.05 * game.floorPoints(r.floor) + (full ? 1 : full === null ? 0 : -5) - (game.jamsLeft(r) ? 4 : 0);
  };
  return rooms.sort((a, b) => score(b) - score(a))[0] ?? null;
}

function liteBot(game: Game, p: Player, ph: string, greedy: boolean) {
  const me = { kind: 'player' as const, p };
  if (ph === 'night') {
    later(game, () => {
      if (game.phase !== 'night') return;
      const rooms = nearest(game);
      if (p.role === 'butler') {
        // an unsealed master bedroom is what the Lockpickers want most; it may be guarded every night
        const master = game.masterRoom();
        const masterOpenToPicks = master && master.status === 'locked' && !game.sealedFor(master);
        const spots = [...rooms.filter((r) => game.guardKey({ kind: 'room', roomId: r.id }) !== p.lastGuard).map((r) => r.id), ...(game.rooms.some((r) => r.holder === 'wall') && p.lastGuard !== 'wall' ? ['wall'] : [])];
        const k = masterOpenToPicks && chance(0.7) ? master.id : chance(0.2) && spots.includes('wall') ? 'wall' : spots[0];
        if (k) game.act(me, { t: 'power', target: k === 'wall' ? { kind: 'wall' } : { kind: 'room', roomId: k } });
      }
      if (p.role === 'lockpicker') {
        const canFinish = p.picks >= 1 ? nearest(game, p).filter((r) => game.holesLeft(r) <= game.pickPower() * p.picks) : [];
        const wall = game.rooms.filter((r) => r.holder === 'wall' && !r.tradeIn);
        if (canFinish.length && chance(0.85)) game.act(me, { t: 'greedyAct', act: { kind: 'pick', roomId: canFinish.sort((a, b) => game.points(b) - game.points(a))[0].id } });
        else if (p.picks >= LIFT_PICKS && wall.length && chance(0.5)) game.act(me, { t: 'greedyAct', act: { kind: 'lift', roomId: wall.sort((a, b) => game.points(b) - game.points(a))[0].id } });
        if (p.gact) return void game.act(me, { t: 'ready' });
      }
      // peek where the party still lacks clues
      const all = nearest(game, p);
      const unknown = all.filter((r) => believedFull(game, p, r) === null || r.holes.some((h, i) => h.shape && !h.done && !h.seen && !game.knowsHole(p, r, i)));
      const ranked = unknown.sort((a, b) => Number(believedFull(game, p, b) === null) - Number(believedFull(game, p, a) === null) || believedPicky(game, p, a).length - believedPicky(game, p, b).length);
      const target = ranked[p.botIndex % Math.min(3, ranked.length || 1)];
      if (target && (p.hand.length >= 2 || chance(0.6))) game.act(me, { t: 'night', choice: { kind: 'peek', roomId: target.id } });
      else game.act(me, { t: 'night', choice: { kind: 'linger' } });
      if (!p.ready) game.act(me, { t: 'ready' });
    });
  }
  if (ph === 'morning') {
    // talk first, one bot at a time
    later(
      game,
      () => {
        if (game.phase !== 'morning') return;
        const pk = p.peeks.filter((k) => k.round === game.round).pop();
        const pr = pk ? game.room(pk.roomId) : null;
        if (pk && pr && pr.status === 'locked') {
          const lie = greedy && chance(0.4);
          const full = lie ? !pk.full : pk.full;
          game.claims.push({ round: game.round, by: p.id, roomId: pr.id, full });
          const i = (pr.known[p.id] ?? []).slice(-1)[0];
          const h = i !== undefined ? pr.holes[i] : null;
          const shape = h?.shape ? (lie && chance(0.5) ? rand(SHAPES.filter((x) => x !== h.shape)) : h.shape) : null;
          if (shape && full) game.claims.push({ round: game.round, by: p.id, roomId: pr.id, shape, fits: true });
          say(game, p, full ? `I peeked into the ${pr.name}: there's something in there!${shape ? ` One picky keyhole takes a ${shape}.${p.hand.includes(shape) ? ` I've got one.` : ' Who has one?'}` : ''}` : `The ${pr.name} looks empty. Skip it.`);
          return;
        }
        const seen: { r: Room; shape: Shape }[] = [];
        for (const r of nearest(game, p)) for (const i of r.known[p.id] ?? []) if (!r.holes[i].done && r.holes[i].shape) seen.push({ r, shape: r.holes[i].shape! });
        const fresh = seen.filter((x) => !game.claims.some((c) => c.by === p.id && c.roomId === x.r.id && c.shape === x.shape));
        if (fresh.length) {
          const x = fresh[0];
          const lie = greedy && chance(0.45);
          const shape = lie ? rand(SHAPES.filter((sh) => sh !== x.shape)) : x.shape;
          const has = p.hand.includes(shape);
          const echo = game.claims.some((c) => c.by !== p.id && c.roomId === x.r.id && c.shape === shape && c.round === game.round);
          game.claims.push({ round: game.round, by: p.id, roomId: x.r.id, shape, fits: true });
          if (echo) {
            if (chance(0.4)) say(game, p, `I saw the ${shape} on the ${x.r.name} too.${has ? ' And I have one.' : ''}`);
            return;
          }
          say(game, p, `${x.r.name}: one picky keyhole takes a ${shape}.${has ? ` I've got a ${shape}.` : ` I don't have a ${shape}. Anyone?`}`);
        } else if (chance(0.3)) say(game, p, rand(['I stayed by the board last night.', 'Nothing new from me.', 'What did everyone see?']));
      },
      2000,
      14000,
    );
    // a bot proposes a trade-in when it would find a tier the party is missing
    if (p.botIndex === (game.round + 1) % 4)
      later(
        game,
        () => {
          if (game.phase !== 'morning' || p.out || !game.canTrade()) return;
          const pair = goodTrade(game);
          if (pair && chance(0.7)) game.act(me, { t: 'tradePropose', photoIds: pair });
        },
        5000,
        12000,
      );
    // one bot sums it up and proposes a door
    if (p.botIndex === game.round % 4)
      later(
        game,
        () => {
          if (game.phase !== 'morning') return;
          const d = bestDoor(game, p);
          if (!d) return;
          const need = believedPicky(game, p, d);
          const pickyLeft = d.holes.filter((h) => h.shape && !h.done).length;
          const missing = need.filter((sh) => !game.party.some((q) => q.isBot && q.hand.includes(sh)));
          say(
            game,
            p,
            `Let's do the ${d.name} today. ${need.length ? `We know it needs ${need.join(', ')}` : 'We know none of its picky keyholes yet'}${pickyLeft > need.length ? `, and there's ${pickyLeft - need.length === 1 ? 'one more picky keyhole' : `${pickyLeft - need.length} more picky keyholes`} nobody has seen` : ''}.${missing.length ? ` Who has a ${missing[0]}?` : ''}`,
          );
        },
        9000,
        16000,
      );
    // vote once the humans have
    afterHumans(
      game,
      'morning',
      (h) => !!h.pickVote,
      () => {
        const tally = game.pickTally().filter((t) => t.id !== 'none');
        const mine = bestDoor(game, p);
        let vote = mine?.id ?? 'none';
        // follow the room, unless this bot peeked there itself and saw it empty
        const lead = tally[0] ? game.room(tally[0].id) : null;
        const leadEmpty = !!lead && believedFull(game, p, lead) === false;
        if (lead && chance(0.7) && (greedy || !leadEmpty)) vote = lead.id;
        if (lead && leadEmpty && !greedy && p.peeks.some((k) => k.roomId === lead.id && !k.full)) say(game, p, `Not the ${lead.name}! I peeked in there and it's empty.`);
        if (greedy && chance(0.3)) vote = rand(nearest(game))?.id ?? vote;
        game.act(me, { t: 'pickVote', roomId: vote });
        game.act(me, { t: 'ready' });
      },
      2000,
      8000,
    );
  }
  if (ph === 'pick') {
    afterHumans(
      game,
      'pick',
      (h) => !!h.turnedToday,
      () => {
        const r = game.bowl.roomId ? game.room(game.bowl.roomId) : null;
        if (!r || r.status !== 'locked') return void game.act(me, { t: 'ready' });
        if (greedy && chance(0.25)) return void game.act(me, { t: 'holdKey' }); // holds back, like anyone saving keys
        // an honest bot won't spend a key on a door it believes is empty
        if (!greedy && believedFull(game, p, r) === false) {
          game.act(me, { t: 'holdKey' });
          if (!p.ready) game.act(me, { t: 'ready' });
          return;
        }
        const need = believedPicky(game, p, r);
        const already = [...game.bowl.contributions.values()].flat();
        const anyLeft = r.holes.filter((h) => !h.done && !h.shape).length;
        let key: Shape | undefined;
        if (greedy && chance(0.5)) key = p.hand.find((k) => !r.holes.some((h) => !h.done && h.shape === k)); // a key that helps least
        if (!key) key = p.hand.find((k) => need.includes(k) && !already.includes(k));
        // nothing useful to give and the plain keyholes are covered: save keys for a picky one later
        if (!key && !greedy && anyLeft <= already.length && p.hand.length <= 2 && chance(0.7)) return void game.act(me, { t: 'holdKey' });
        if (!key && anyLeft > already.length) key = p.hand.find((k) => !need.includes(k)) ?? p.hand[0];
        if (!key) key = p.hand[0];
        if (key) game.act(me, { t: 'turnKey', roomId: r.id, shape: key });
        else game.act(me, { t: 'holdKey' });
        if (!p.ready) game.act(me, { t: 'ready' });
      },
      1500,
      7000,
    );
  }
  if (ph === 'plan') {
    afterHumans(
      game,
      'plan',
      (h) => !!h.doorVote,
      () => {
        let m = skips.get(game);
        if (!m) skips.set(game, (m = new Map()));
        if (p.botIndex === 0) {
          // doing nothing is odd, holding a little odd, and a key that bounced when the party said what it needed is odder
          for (const q of game.party) if (!q.turnedToday && q.hand.length) m.set(q.id, (m.get(q.id) ?? 0) + 1);
          for (const q of game.party) if (q.turnedToday === 'hold') m.set(q.id, (m.get(q.id) ?? 0) + 0.5);
          const rv = game.reveal?.round === game.round ? game.reveal : null;
          for (const st of rv?.steps ?? []) {
            const q = game.party.find((x) => x.name === st.by);
            if (q && !st.ok) m.set(q.id, (m.get(q.id) ?? 0) + 1);
          }
        }
        // a claim is a lie once the lock is open and it had no such picky keyhole
        const liars = new Map<string, number>();
        for (const c of game.claims) {
          const r = game.room(c.roomId);
          if (!r || r.status === 'locked' || !c.shape || c.by === 'house') continue;
          if (!r.holes.some((h) => h.shape === c.shape)) liars.set(c.by, (liars.get(c.by) ?? 0) + 2);
        }
        for (const [id, n] of m) liars.set(id, (liars.get(id) ?? 0) + (n >= 2 ? n - 1 : 0));
        const sus = [...liars.entries()].filter(([id, n]) => n >= 4 && id !== p.id && !game.player(id)?.out).sort((a, b) => b[1] - a[1])[0];
        let vote = 'none';
        if (process.env.BCD_SIM_RANDOM_VOTE && !greedy) {
          // balance test only: the honest players gang up on a random player every day
          const alive = game.party.filter((q) => !q.out);
          const key = `${game.code}|${game.round}`;
          if (!simTargets.has(key)) simTargets.set(key, rand(alive).id);
          const t = game.player(simTargets.get(key)!)!;
          game.act(me, { t: 'doorVote', playerId: t.id === p.id ? 'none' : t.id });
          game.act(me, { t: 'ready' });
          return;
        }
        if (!greedy && sus && chance(0.6)) {
          vote = sus[0];
          if (chance(0.4)) say(game, p, `${game.player(sus[0])?.name} told us the wrong shapes. I'm voting them out.`);
        }
        const tally = game.doorTally().filter((t) => t.id !== 'none' && t.id !== p.id);
        if (vote === 'none' && tally[0] && tally[0].votes >= 2 && chance(0.5) && !(greedy && isGreedy(game.player(tally[0].id)?.role))) vote = tally[0].id;
        game.act(me, { t: 'doorVote', playerId: vote });
        game.act(me, { t: 'ready' });
      },
      1500,
      6000,
    );
  }
}

/** Two board photos worth trading: the new photo would land on a tier nobody has found, and so loosen the locks above. */
function goodTrade(game: Game): string[] | null {
  const all = game.tradeable().sort((a, b) => a.floor - b.floor);
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const tier = Math.min(5, Math.max(all[i].floor, all[j].floor) + 1);
      if (!game.tierFound(tier)) return [all[i].photoId, all[j].photoId];
    }
  return null;
}

/** Bots vote on a trade-in a little after it is proposed. Honest bots back it when it finds a missing tier. */
export function botsOnTrade(game: Game) {
  const t = game.trade;
  if (!t || t.status !== 'voting') return;
  for (const p of game.party.filter((q) => q.isBot && !t.votes.has(q.id))) {
    later(
      game,
      () => {
        const now = game.trade;
        if (!now || now.id !== t.id || now.status !== 'voting' || p.out || now.votes.has(p.id)) return;
        const helps = !game.tierFound(now.tier);
        const yes = isGreedy(p.role) ? chance(helps ? 0.3 : 0.6) : chance(helps ? 0.9 : 0.35);
        game.act({ kind: 'player', p }, { t: 'tradeVote', yes });
      },
      2500,
      9000,
    );
  }
}
