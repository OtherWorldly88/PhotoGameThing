// Plays computer against computer at every size and prints who wins: npm run simulate:strat [games] [teams] [key=value ...]
import { MAX_ATTACKERS, rulesFor, type Tune } from '../../shared/strat/config.ts';
import { held } from '../../shared/strat/board.ts';
import { act, beginBattle, endTurn, newGame } from '../../shared/strat/engine.ts';
import { pointsFor } from '../../shared/strat/points.ts';
import { suggestDefence } from '../../shared/strat/prep.ts';
import { boardFor } from '../../shared/strat/view.ts';
import { botMove } from './bots.ts';

const games = Number(process.argv[2]) || 100;
const teams = process.argv.includes('teams');
const tune: Partial<Tune> = Object.fromEntries(process.argv.slice(3).filter((a) => a.includes('=')).map((a) => [a.split('=')[0], Number(a.split('=')[1])]));

for (let n = 1; n <= MAX_ATTACKERS; n++) {
  const r = rulesFor(n, teams ? n : 1, tune);
  const here = { attacker: ['bot'], defender: ['bot'] };
  let wins = 0;
  let flags = 0;
  let rounds = 0;
  let land = 0;
  for (let i = 0; i < games; i++) {
    const g = newGame(r);
    suggestDefence(g.board, r);
    beginBattle(g, r, here);
    while (g.phase === 'battle') {
      const me = { side: g.turn, id: 'bot' };
      const a = botMove(boardFor(g, g.turn), g.turn, r, pointsFor(g, me));
      const no = a && act(g, me, a, r, here);
      if (no) throw new Error(`${JSON.stringify(a)}: ${no}`);
      if (!a) endTurn(g, r, here);
    }
    if (g.winner === 'attacker') wins++;
    if (!g.board.units.some((u) => u.kind === 'flag')) flags++;
    rounds += g.round;
    land += held(g.board, 'attacker') / g.board.tiles.length;
  }
  console.log(`${n} attacker${n > 1 ? 's' : ' '}  ${r.board}x${r.board}  attackers win ${Math.round((wins / games) * 100)}% (${Math.round((flags / games) * 100)}% by the flag)  rounds ${(rounds / games).toFixed(1)}  land held at the end ${Math.round((land / games) * 100)}%`);
}
