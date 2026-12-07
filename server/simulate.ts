// Headless test: plays whole games with bots only and prints what happened.
// npm run simulate            (one verbose game)
// npm run simulate -- 50      (50 quiet games, prints win rates)
import { Game } from './game.ts';
import { botTiming, botsOnTrade, runBots } from './bots.ts';

botTiming.sync = true;
const runs = Number(process.argv[2] ?? 1);
const verbose = runs === 1;
const wins: Record<string, number> = {};
let caughtWins = 0;
let trades = 0;
let opened = 0, stolen = 0, empties = 0, rounds = 0, wallPts = 0, stashPts = 0, caught = 0, master = 0;
const size = Number(process.argv[3] ?? 9);

for (let g = 0; g < runs; g++) {
  const game = new Game(`T${g}`, 'Host');
  game.paused = true; // no timers; we advance by hand
  game.onPhase = () => runBots(game);
  game.onTrade = () => botsOnTrade(game);
  game.botHost = true;
  if (process.argv[4] === 'advanced') game.act({ kind: 'host' }, { t: 'settings', settings: { mode: 'advanced' } });
  game.act({ kind: 'host' }, { t: 'addBots', count: size });
  const err = game.act({ kind: 'host' }, { t: 'start' });
  if (err) throw new Error(err);
  let guard = 0;
  while (game.phase !== 'ended' && guard++ < 200) {
    if (verbose && game.phase === 'morning') {
      console.log(`\n=== Morning ${game.round} ===`);
      for (const m of game.morning) console.log('  ' + m.text);
    }
    game.advance();
  }
  if (game.phase !== 'ended') throw new Error('game did not end');
  if (game.end!.lines.some((l) => l.includes('shown out'))) caughtWins++;
  for (const w of game.end!.winners) wins[w.replace(/ \(.*\)/, '')] = (wins[w.replace(/ \(.*\)/, '')] ?? 0) + 1;
  opened += game.rooms.filter((r) => r.status === 'opened' && !r.tradeIn).length;
  stolen += game.rooms.filter((r) => r.status === 'stolen').length;
  empties += game.rooms.filter((r) => r.status === 'emptyOpened').length;
  rounds += game.round;
  trades += game.tradesDone;
  if (game.masterOpen()) master++;
  wallPts += game.wallPoints();
  stashPts += game.stashPoints();
  caught += game.players.filter((p) => p.out && ['lockpicker', 'jailer', 'forger'].includes(p.role ?? '')).length;
  if (verbose) {
    console.log('\n=== Main chat (last 40) ===');
    for (const c of game.chat.filter((c) => c.channel === 'main').slice(-40)) console.log(`  ${c.fromName}: ${c.text}`);
    console.log('\n=== End ===');
    console.log(game.end);
  }
}
if (!verbose) {
  console.log(`${runs} games. Wins:`, wins);
  console.log(`Per game: ${(opened / runs).toFixed(1)} opened by party, ${(stolen / runs).toFixed(1)} let-in by thieves, ${(empties / runs).toFixed(1)} empty rooms opened, ${(rounds / runs).toFixed(1)} rounds`);
  console.log(`Games won by showing out every Greedy: ${caughtWins}; trade-ins per game ${(trades / runs).toFixed(2)}`);
  console.log(`Avg points: board ${(wallPts / runs).toFixed(1)}, stash ${(stashPts / runs).toFixed(1)}; Greedies shown out per game ${(caught / runs).toFixed(2)}; master opened in ${Math.round((master * 100) / runs)}%`);
}
