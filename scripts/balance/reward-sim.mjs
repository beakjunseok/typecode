// 모든 게임을 타수별(125·250·400·600타) 사람 모델로 돌려 클리어율과 분당 포인트를 잰다(rewards.js 조정용).
// 사용: node scripts/balance/reward-sim.mjs [반복 수=20]
import { playDefense } from './defense-match-sim.mjs';
import { playMatch } from './battery-match-sim.mjs';
import { playThrow } from './throw-sim.mjs';
import { playSong, PLAYERS } from './rhythm-sim.mjs';
import { SONG_BY_ID, DIFFICULTY_ORDER } from '../../public/js/rhythm-songs.js';
import { rewardBreakdown } from '../../public/js/rewards.js';

const WORDS_PER_MINUTE = [25, 50, 80, 120];
const LEVELS = [1, 2, 3, 4];
const songs = [...SONG_BY_ID.keys()];
const rhythmPlayers = Object.values(PLAYERS);

// 연습은 정해진 시간 동안 자기 타수로 치는 것이라 바로 셈한다
function practiceSummary(wordsPerMinute) {
  return { mode: 'practice', correctKeystrokes: wordsPerMinute * 5, accuracy: 95, maxCombo: 30 };
}

const PLAY = {
  연습: (_, speed) => ({ minutes: 1, summary: practiceSummary(WORDS_PER_MINUTE[speed]) }),
  던지기: (level, speed, seed) => fromEngine(playThrow({ level, wordsPerMinute: WORDS_PER_MINUTE[speed], seed })),
  배터리: (level, speed, seed) => fromEngine(playMatch({ level, wordsPerMinute: WORDS_PER_MINUTE[speed], seed })),
  리듬: (level, speed, seed) => {
    const engine = playSong({ songId: songs[seed % songs.length], difficulty: DIFFICULTY_ORDER[level - 1], player: rhythmPlayers[speed], seed });
    return fromEngine(engine);
  },
  디펜스: (level, speed, seed) => fromEngine(playDefense({ level, wordsPerMinute: WORDS_PER_MINUTE[speed], seed }))
};
const fromEngine = engine => ({ minutes: engine.gameTime / 60, summary: engine.summary() });

// 분당 포인트는 전체 포인트 ÷ 전체 시간(첫 클리어 보너스 제외)
export function measure(game, level, speed, runs) {
  let minutes = 0, points = 0, cleared = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const run = PLAY[game](level, speed, seed);
    const reward = rewardBreakdown(run.summary);
    minutes += run.minutes;
    points += reward.total - reward.firstClearBonus;
    cleared += Number(reward.cleared ?? false);
  }
  return { clearRate: cleared / runs, minutes: minutes / runs, perMinute: points / minutes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const runs = Math.max(1, Number(process.argv[2]) || 20);
  const only = process.argv[3]?.split(',');
  for (const game of Object.keys(PLAY).filter(name => !only || only.includes(name))) {
    console.log(`\n${game}  (클리어율 / 한 판 분 / 분당 포인트)`);
    for (const level of game === '연습' ? [1] : LEVELS) {
      const cells = WORDS_PER_MINUTE.map((words, speed) => {
        const { clearRate, minutes, perMinute } = measure(game, level, speed, runs);
        return `${words * 5}타 ${String(Math.round(clearRate * 100)).padStart(3)}% ${minutes.toFixed(1).padStart(4)}분 ${String(Math.round(perMinute)).padStart(4)}P`;
      });
      console.log(`  ${level}  ${cells.join('   |   ')}`);
    }
  }
}
