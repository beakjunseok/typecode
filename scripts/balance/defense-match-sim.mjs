// 컴퓨터 디펜스 한 판을 실력별(WPM) 사람 모델로 끝까지 돌려 클리어율·막은 웨이브·판 길이를 잰다(DEFENSE_LEVELS 조정용).
// 사용: node scripts/balance/defense-match-sim.mjs [반복 수=20] [레벨들=1,2,3,4]
import { DefenseEngine } from '../../public/js/defense-engine.js';
import { getTokenPool } from '../../public/js/tokens.js';
import { createHumanPlayer } from './human-player.mjs';

const STEP_MS = 50;
const LONGEST_GAME_MS = 40 * 60 * 1000;
// 생각하며 두는 사람의 운영법들(무작위로 찾은 것 중 잘 버틴 것). 이 평균이 '잘 두는 사람'이다
export const GOOD_PLANS = Object.freeze([
  { order: ['firewall', 'emp', 'antivirus', 'interceptor'], towersFirst: 10, computerAt: 2, repairAt: 25 },
  { order: ['firewall', 'interceptor', 'emp', 'emp'], towersFirst: 7, computerAt: 4, repairAt: 25 },
  { order: ['firewall', 'railgun', 'antivirus', 'emp', 'railgun'], towersFirst: 4, computerAt: 4, repairAt: 10 },
  { order: ['firewall', 'honeypot', 'interceptor', 'emp', 'honeypot'], towersFirst: 7, computerAt: 2, repairAt: 25 }
]);
const seeded = seed => { let state = seed >>> 0; return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; }; };

export function playDefense({ level, wordsPerMinute, seed, plan = null }) {
  const engine = new DefenseEngine({ tokenPool: getTokenPool('javascript'), level, random: seeded(seed), randomMap: true, cards: true, maxTokenLength: 16 });
  const player = createHumanPlayer(engine, { wpm: wordsPerMinute, casual: wordsPerMinute < 30, preview: true, plan }, seeded(seed * 31 + 7));
  engine.start(0);
  for (let elapsed = 0; elapsed < LONGEST_GAME_MS && engine.status === 'running'; elapsed += STEP_MS) {
    engine.update(elapsed);
    if (engine.phase === 'tower-pick') engine.pickTower(engine.towerPickCandidates().sort((first, second) => second.level - first.level)[0]);
    else if (engine.phase === 'draft') engine.chooseCard(player.chooseCard(engine.draft.hand));
    else player.tick(engine.gameTime);
  }
  return engine;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const runs = Math.max(1, Number(process.argv[2]) || 20);
  const levels = (process.argv[3] ?? '1,2,3,4').split(',').map(Number);
  console.table(levels.flatMap(level => [25, 50, 80].map(wordsPerMinute => {
    const games = Array.from({ length: runs }, (_, index) => playDefense({ level, wordsPerMinute, seed: index + 1 }));
    const average = pick => games.reduce((sum, game) => sum + pick(game), 0) / runs;
    return {
      level, WPM: wordsPerMinute, 클리어: `${Math.round(average(game => Number(game.wavesCleared >= 25)) * 100)}%`,
      웨이브: +average(game => game.wavesCleared).toFixed(1), 남은체력: `${Math.round(average(game => Math.max(0, game.health) / game.maxHealth) * 100)}%`, 분: +average(game => game.gameTime / 60).toFixed(1)
    };
  })));
}
