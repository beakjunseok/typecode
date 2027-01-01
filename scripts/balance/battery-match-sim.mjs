// 배터리 구조 한 판을 실력별(WPM) 사람 모델로 돌려 승률·판 길이·막기 횟수를 잰다(방전봇 속도·막기 값 조정용).
// 사용: node scripts/balance/battery-match-sim.mjs [반복 수=60]
import { BatteryEngine } from '../../public/js/battery-engine.js';
import { PERSONA_ORDER, WEATHER_ORDER } from '../../public/js/battery-modes.js';
import { getTokenPool } from '../../public/js/tokens.js';
import { createHumanPlayer } from './human-player.mjs';

const STEP_MS = 50;
const LONGEST_GAME_MS = 10 * 60 * 1000;
const START_SECONDS = 0.8;
const seeded = seed => { let state = seed >>> 0; return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; }; };

// 먼저 칠 수 있으면 막고, 아니면 제때 닿는 낱말 중 가장 짧은 것을 고른다
function pickTarget(engine, charactersPerSecond) {
  const secondsToType = entity => entity.token.text.length / charactersPerSecond + START_SECONDS;
  const attackSeconds = (engine.myWord.token.text.length - engine.ai.progress) / engine.aiCharactersPerSecond();
  if (engine.underAttack && secondsToType(engine.myWord) < attackSeconds) return engine.myWord;
  return engine.targetables()
    .filter(entity => entity.kind === 'rival-cell'
      || (entity.kind === 'item' && (entity.direction > 0 ? 1.1 - entity.x : entity.x + 0.1) / engine.itemSpeed() > secondsToType(entity)))
    .sort((first, second) => first.token.text.length - second.token.text.length)[0] ?? null;
}

export function playMatch({ level, wordsPerMinute, seed }) {
  const engine = new BatteryEngine({
    tokenPool: getTokenPool('javascript'), level, random: seeded(seed),
    persona: PERSONA_ORDER[seed % PERSONA_ORDER.length], weather: WEATHER_ORDER[seed % WEATHER_ORDER.length]
  });
  const person = { wpm: wordsPerMinute, casual: wordsPerMinute < 30 };
  const player = createHumanPlayer(engine, person, seeded(seed * 31 + 7), { pickTarget: current => pickTarget(current, wordsPerMinute / 15), shop: false });
  engine.start(0);
  for (let elapsed = 0; elapsed < LONGEST_GAME_MS && engine.status === 'running'; elapsed += STEP_MS) {
    engine.update(elapsed);
    player.tick(engine.gameTime);
  }
  return engine;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const runs = Math.max(1, Number(process.argv[2]) || 60);
  console.table([1, 2, 3, 4].flatMap(level => [25, 50, 80].map(wordsPerMinute => {
    const games = Array.from({ length: runs }, (_, index) => playMatch({ level, wordsPerMinute, seed: index + 1 }));
    const average = pick => games.reduce((sum, game) => sum + pick(game), 0) / runs;
    return { level, WPM: wordsPerMinute, 승률: `${Math.round(average(game => Number(game.winAt != null)) * 100)}%`, 초: Math.round(average(game => game.gameTime)), 막기: +average(game => game.blocks).toFixed(1) };
  })));
}
