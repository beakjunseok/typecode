// 리듬 모드를 '사람 모델'로 쳐서 난이도마다 클리어율을 잰다: node scripts/balance/rhythm-sim.mjs
// 모델: 글자를 보고 → 손을 옮기고(타수에 따른 최소 간격, 앞 글자를 늦게 치면 다음도 밀린다) → 박자에 맞춰 누른다(타이밍 흔들림).
// 4레인 게임과 달리 노트마다 다른 글자라, 타수가 곧 처리 한계다. 옆 키를 누르는 실수와 못 보고 지나치는 실수도 넣는다.
import { RhythmEngine, RHYTHM_RULES } from '../../public/js/rhythm-engine.js';
import { SONG_BY_ID, DIFFICULTY_ORDER } from '../../public/js/rhythm-songs.js';
import { getTokenPool } from '../../public/js/tokens.js';

// interval = 낯선 코드 낱말을 칠 때 글자 사이 시간(초). timing = 박자 흔들림(초), late = 늦는 버릇(초), symbol = 기호·숫자 자리를 찾는 데 더 드는 시간(초)
export const PLAYERS = Object.freeze({
  '초보(125타)': { interval: 0.48, spread: 0.12, timing: 0.07, late: 0.03, wrongKey: 0.06, overlook: 0.04, symbol: 0.7 },
  '보통(250타)': { interval: 0.24, spread: 0.06, timing: 0.05, late: 0.02, wrongKey: 0.04, overlook: 0.02, symbol: 0.35 },
  '빠름(400타)': { interval: 0.15, spread: 0.035, timing: 0.035, late: 0.01, wrongKey: 0.025, overlook: 0.01, symbol: 0.12 },
  '고수(600타)': { interval: 0.1, spread: 0.02, timing: 0.025, late: 0.005, wrongKey: 0.012, overlook: 0.003, symbol: 0.04 }
});

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// 악보를 보고 누를 (시각, 글자) 목록을 만든다. O(노트 수)
function planPresses(notes, player, random) {
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const presses = [];
  let handsFree = 0;
  for (const note of notes) {
    if (random() < player.overlook) continue;
    const searching = /[a-z]/i.test(note.character) ? 0 : player.symbol;
    const ready = handsFree + (note.chordPartner ? 0.03 : Math.max(0.05, player.interval + normal() * player.spread)) + searching;
    const at = Math.max(ready, note.hitTime + player.late + normal() * player.timing);
    // 한참 늦었으면 그 노트는 포기하고 다음 노트를 본다
    if (at > note.hitTime + 0.3) continue;
    handsFree = at;
    if (random() < player.wrongKey) {
      presses.push({ at, character: '§' });
      presses.push({ at: at + player.interval * 0.8, character: note.character });
      handsFree = at + player.interval * 0.8;
    } else presses.push({ at, character: note.character });
  }
  return presses.sort((first, second) => first.at - second.at);
}

export function playSong({ songId, difficulty, player, seed, language = 'javascript' }) {
  const random = seededRandom(seed);
  const engine = new RhythmEngine({ tokenPool: getTokenPool(language), random, songId, difficulty });
  const presses = planPresses(engine.notes, player, random);
  engine.start(0);
  let next = 0;
  for (let time = 0; engine.status === 'running' && time < engine.endTime + 5; time += 0.01) {
    while (presses[next]?.at <= time) engine.input(presses[next++].character, time * 1000);
    engine.update(time * 1000);
  }
  return engine;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const songs = [...SONG_BY_ID.keys()];
  const pick = (values, ratio) => values.toSorted((first, second) => first - second)[Math.floor((values.length - 1) * ratio)];
  for (const difficulty of DIFFICULTY_ORDER) {
    const engines = songs.map(songId => new RhythmEngine({ tokenPool: getTokenPool('javascript'), random: seededRandom(7), songId, difficulty }));
    const perMinute = engines.map(engine => engine.notes.length / ((engine.lastHitTime - engine.notes[0].hitTime) / 60));
    console.log(`\n${difficulty.padEnd(7)} 분당 글자 ${pick(perMinute, 0).toFixed(0)} / ${pick(perMinute, 0.5).toFixed(0)} / ${pick(perMinute, 1).toFixed(0)} (최소/중앙/최대)`);
    for (const [name, player] of Object.entries(PLAYERS)) {
      const results = songs.flatMap(songId => [1, 2, 3].map(seed => playSong({ songId, difficulty, player, seed })));
      const cleared = results.filter(engine => engine.outcome === 'cleared').length / results.length;
      const share = key => results.reduce((sum, engine) => sum + engine.counts[key] / engine.notes.length, 0) / results.length;
      const combo = results.reduce((sum, engine) => sum + engine.maxCombo, 0) / results.length;
      console.log(`  ${name.padEnd(9)} 클리어 ${(cleared * 100).toFixed(0).padStart(3)}%  MISS ${(share('miss') * 100).toFixed(0).padStart(2)}%  BAD ${(share('bad') * 100).toFixed(0).padStart(2)}%  최대콤보 ${combo.toFixed(0)}`);
    }
  }
}
