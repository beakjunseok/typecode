// 난이도마다 어울리는 타수(scripts/balance의 사람 모델로 맞춘 값)와, 타수에 맞는 난이도 고르기.
export const LEVEL_SPEEDS = Object.freeze({ 1: 125, 2: 250, 3: 400, 4: 600 });
const RECENT_RUNS = 5;
const MINIMUM_ACCURACY = 80;

// 이 타수에 가장 어려우면서도 할 만한 난이도. 정해 둔 타수의 90%부터 그 난이도로 본다
export function levelForSpeed(charactersPerMinute) {
  return [4, 3, 2].find(level => charactersPerMinute >= LEVEL_SPEEDS[level] * 0.9) ?? 1;
}

// 최근 연습 판의 가운데 타수로 고른다. 연습한 적이 없으면 쉬움
export function suggestedLevel(runs) {
  const speeds = (Array.isArray(runs) ? runs : []).filter(run => run.accuracy >= MINIMUM_ACCURACY).slice(-RECENT_RUNS).map(run => run.cpm).sort((first, second) => first - second);
  return speeds.length ? levelForSpeed(speeds[Math.floor(speeds.length / 2)]) : 1;
}
