// 휴대폰 던지기를 실력별(WPM) 사람 모델로 돌려 클리어율·처치 수·판 길이를 잰다(THROW_LEVELS 조정용).
// 사용: node scripts/balance/throw-sim.mjs [반복 수=24]
import { ThrowEngine } from '../../public/js/throw-engine.js';
import { getTokenPool } from '../../public/js/tokens.js';
import { createHumanPlayer, pickByPriority } from './human-player.mjs';

const STEP_MS = 50;
const LONGEST_GAME_MS = 30 * 60 * 1000;
const seeded = seed => { let state = seed >>> 0; return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; }; };

// 한 판을 사람 모델로 끝까지 친다
export function playThrow({ level, wordsPerMinute, seed }) {
  const engine = new ThrowEngine({ tokenPool: getTokenPool('javascript'), level, random: seeded(seed), specials: true });
  const person = { wpm: wordsPerMinute, casual: wordsPerMinute < 30 };
  const player = createHumanPlayer(engine, person, seeded(seed * 17 + 1), { pickTarget: pickByPriority, shop: false });
  engine.start(0);
  for (let elapsed = 0; elapsed < LONGEST_GAME_MS && engine.status === 'running'; elapsed += STEP_MS) {
    engine.update(elapsed);
    player.tick(engine.gameTime);
  }
  return engine;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const runs = Math.max(1, Number(process.argv[2]) || 24);
  const rows = [1, 2, 3, 4].flatMap(level => [25, 50, 80].map(wordsPerMinute => {
    const games = Array.from({ length: runs }, (_, index) => playThrow({ level, wordsPerMinute, seed: index + 1 }));
    const average = pick => games.reduce((sum, game) => sum + pick(game), 0) / runs;
    return { level, WPM: wordsPerMinute, 클리어: `${Math.round(average(game => Number(game.outcome === 'cleared')) * 100)}%`, 처치: Math.round(average(game => game.totalKills())), 분: +average(game => game.gameTime / 60).toFixed(1) };
  }));
  console.table(rows);
}
