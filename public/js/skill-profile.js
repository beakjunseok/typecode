// 내 손 기록: '앞 글자 → 다음 글자' 손놀림마다 걸린 시간과 오타를 재서 느린 곳을 찾는 순수 모듈.
// DOM·저장소·시계를 모른다. 브라우저(main.js)가 입력을 넘기고, 결과를 이 기기에만 저장한다.

export const SKILL_RULES = Object.freeze({
  minimumMs: 25,          // 이보다 짧으면 스와이프·자동완성으로 한꺼번에 들어온 글자
  maximumMs: 1500,        // 머뭇거림은 여기까지만 친다
  abandonedMs: 4000,      // 이보다 길면 자리를 비운 것으로 보고 버린다
  memory: 24,             // 손놀림마다 최근 약 24번을 기억한다(오래된 기록은 서서히 잊는다)
  priorStrength: 4,       // 적게 쳐 본 손놀림은 그 글자의 평소 속도 쪽으로 이만큼 당긴다
  errorPriorStrength: 8,
  errorCost: 3,           // 오타 하나 = 평소 글자 3개를 더 치는 시간(틀림 + 지우기 + 다시)
  readySamples: 80,       // 이만큼 재야 약점을 고른다
  minimumAttempts: 3,
  weakThreshold: 1.12,    // 평소보다 12% 넘게 느려야 약점
  runHistory: 60,
  ghostAccuracy: 85       // 마구 친 판은 경주 상대로 남기지 않는다
});

const round = (value, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function createProfile() {
  return { version: 1, pairs: {}, runs: [], ghosts: {} };
}

// 저장된 값이 깨졌거나 예전 모양이면 쓸 수 있는 부분만 남긴다. O(저장된 손놀림 수)
export function normalizeProfile(raw) {
  const profile = createProfile();
  if (!isObject(raw)) return profile;
  for (const [pair, entry] of Object.entries(isObject(raw.pairs) ? raw.pairs : {})) {
    if (pair.length !== 2 || !Array.isArray(entry) || entry.length !== 4 || !entry.every(value => Number.isFinite(value) && value >= 0)) continue;
    profile.pairs[pair] = entry;
  }
  if (Array.isArray(raw.runs)) profile.runs = raw.runs.filter(run => isObject(run) && Number.isFinite(run.cpm)).slice(-SKILL_RULES.runHistory);
  for (const [key, ghost] of Object.entries(isObject(raw.ghosts) ? raw.ghosts : {})) {
    if (isObject(ghost) && Array.isArray(ghost.perSecond) && ghost.perSecond.length > 0 && ghost.perSecond.every(value => Number.isFinite(value) && value >= 0)) profile.ghosts[key] = ghost;
  }
  return profile;
}

// ---------- 재기 ----------
// 한 판의 입력을 받아 손놀림 표본을 모은다. 같은 토큰 안에서 바로 앞 글자를 맞게 친 다음 글자만 잰다
// (토큰 첫 글자는 읽는 시간이 섞이고, 오타 뒤는 고치는 시간이 섞이므로 뺀다). 입력 하나당 O(1)
export function createRecorder() {
  let samples = [];
  let previous = null;
  let missedPosition = null;

  function record({ tokenNumber, text, index, correct, blocked, atMs }) {
    if (blocked || index >= text.length) {
      previous = null;
      return null;
    }
    const position = `${tokenNumber}:${index}`;
    const linked = previous !== null && previous.tokenNumber === tokenNumber && previous.index === index - 1;
    const pair = index > 0 ? text[index - 1] + text[index] : null;
    let sample = null;
    if (!correct) {
      if (pair && missedPosition !== position) sample = { pair, ms: null };
      missedPosition = position;
      previous = null;
    } else {
      const elapsed = linked ? atMs - previous.atMs : NaN;
      if (pair && elapsed >= SKILL_RULES.minimumMs && elapsed <= SKILL_RULES.abandonedMs) {
        sample = { pair, ms: Math.min(elapsed, SKILL_RULES.maximumMs) };
      }
      previous = { tokenNumber, index, atMs };
    }
    if (sample) samples.push(sample);
    return sample;
  }

  return {
    record,
    get samples() { return samples; },
    // 모은 표본을 꺼내고 비운다(같은 표본을 두 번 저장하지 않게)
    drain() {
      const drained = samples;
      samples = [];
      previous = null;
      return drained;
    }
  };
}

// 이번 판에서 손놀림 하나를 몇 번, 평균 몇 ms에 쳤는지. O(표본 수)
export function averageOfPair(samples, pair) {
  const timed = samples.filter(sample => sample.pair === pair && sample.ms !== null);
  return { count: timed.length, ms: timed.length ? timed.reduce((sum, sample) => sum + sample.ms, 0) / timed.length : null };
}

// 표본을 기록에 합친 새 기록을 돌려준다. 항목 = [시간 표본 수, 평균 ms, 시도 수, 오타 비율]. O(표본 수)
export function applySamples(profile, samples) {
  const pairs = { ...profile.pairs };
  for (const { pair, ms } of samples) {
    let [timed, average, attempts, errorRate] = pairs[pair] ?? [0, 0, 0, 0];
    attempts = Math.min(attempts + 1, SKILL_RULES.memory);
    errorRate += ((ms === null ? 1 : 0) - errorRate) / attempts;
    if (ms !== null) {
      timed = Math.min(timed + 1, SKILL_RULES.memory);
      average += (ms - average) / timed;
    }
    pairs[pair] = [timed, round(average, 1), attempts, round(errorRate, 4)];
  }
  return { ...profile, pairs };
}

// ---------- 추정 ----------
export function measuredCount(profile) {
  return Object.values(profile.pairs).reduce((sum, [timed]) => sum + timed, 0);
}

export function isReady(profile) {
  return measuredCount(profile) >= SKILL_RULES.readySamples;
}

function weightedAverage(entries, valueIndex, weightIndex) {
  let sum = 0;
  let weight = 0;
  for (const entry of entries) {
    sum += entry[valueIndex] * entry[weightIndex];
    weight += entry[weightIndex];
  }
  return weight ? sum / weight : 0;
}

// 손놀림마다 '실제로 드는 시간'을 추정한다. 표본이 적으면 그 글자의 평균, 그것도 적으면 내 전체 평균 쪽으로 당긴다
// (한 번 삐끗한 것을 약점으로 착각하지 않게). ratio = 내 평소 대비 배수. O(손놀림 수)
export function estimatePairs(profile) {
  const entries = Object.entries(profile.pairs);
  const values = entries.map(([, entry]) => entry);
  const baselineMs = weightedAverage(values, 1, 0);
  const baselineErrors = weightedAverage(values, 3, 2);
  if (!baselineMs) return { baselineMs: 0, baselineErrors: 0, estimates: [] };

  const byKey = new Map();
  for (const [pair, [timed, average]] of entries) {
    const key = byKey.get(pair[1]) ?? { timed: 0, total: 0 };
    key.timed += timed;
    key.total += timed * average;
    byKey.set(pair[1], key);
  }
  const { priorStrength, errorPriorStrength, errorCost } = SKILL_RULES;
  const usualCost = baselineMs * (1 + baselineErrors * errorCost);
  const estimates = entries.map(([pair, [timed, average, attempts, errorRate]]) => {
    const key = byKey.get(pair[1]);
    const keyMs = (key.total + priorStrength * baselineMs) / (key.timed + priorStrength);
    const ms = (timed * average + priorStrength * keyMs) / (timed + priorStrength);
    const errors = (attempts * errorRate + errorPriorStrength * baselineErrors) / (attempts + errorPriorStrength);
    return { pair, ms, errorRate: errors, attempts, ratio: (ms + errors * errorCost * baselineMs) / usualCost };
  });
  return { baselineMs, baselineErrors, estimates };
}

// 토큰 목록에서 손놀림마다 어떤 토큰에 들어 있고 얼마나 자주 나오는지. O(전체 글자 수)
export function indexPairs(tokenPool) {
  const index = new Map();
  for (const token of tokenPool) {
    const pairs = new Set();
    for (let position = 1; position < token.text.length; position++) pairs.add(token.text.slice(position - 1, position + 1));
    for (const pair of pairs) {
      const entry = index.get(pair) ?? { tokens: [], share: 0 };
      entry.tokens.push(token);
      entry.share += token.weight ?? 1;
      index.set(pair, entry);
    }
  }
  return index;
}

// 고치면 가장 이득인 약점: (평소보다 느린 정도) × √(이 언어에서 나오는 빈도). 토큰 2개 이상에 나오는 것만 고른다. O(n log n)
export function weakPairs(profile, tokenPool, limit = 3) {
  if (!isReady(profile)) return [];
  const index = indexPairs(tokenPool);
  return estimatePairs(profile).estimates
    .filter(estimate => estimate.attempts >= SKILL_RULES.minimumAttempts && estimate.ratio >= SKILL_RULES.weakThreshold && (index.get(estimate.pair)?.tokens.length ?? 0) >= 2)
    .map(estimate => ({ ...estimate, gain: (estimate.ratio - 1) * Math.sqrt(index.get(estimate.pair).share) }))
    .sort((first, second) => second.gain - first.gain)
    .slice(0, limit);
}

// 글자마다 평균 속도와 오타 비율(열 지도용). toKey로 대문자·기호를 같은 키로 모은다. O(손놀림 수)
export function keyStats(profile, toKey = character => character) {
  const keys = new Map();
  for (const [pair, [timed, average, attempts, errorRate]] of Object.entries(profile.pairs)) {
    const id = toKey(pair[1]);
    if (id == null) continue;
    const entry = keys.get(id) ?? { timed: 0, total: 0, attempts: 0, errors: 0 };
    entry.timed += timed;
    entry.total += timed * average;
    entry.attempts += attempts;
    entry.errors += attempts * errorRate;
    keys.set(id, entry);
  }
  const { priorStrength } = SKILL_RULES;
  const baselineMs = weightedAverage(Object.values(profile.pairs), 1, 0);
  return new Map([...keys].filter(([, entry]) => entry.timed > 0).map(([id, entry]) => [id, {
    ms: entry.total / entry.timed,
    ratio: (entry.total + priorStrength * baselineMs) / (entry.timed + priorStrength) / baselineMs,
    errorRate: entry.errors / entry.attempts,
    attempts: entry.attempts
  }]));
}

// ---------- 판 기록 · 지난 나와 경주 ----------
export function addRun(profile, { cpm, accuracy, language, mode, at }) {
  return { ...profile, runs: [...profile.runs, { cpm, accuracy, language, mode, at }].slice(-SKILL_RULES.runHistory) };
}

export const ghostKey = (language, durationSeconds) => `${language}:${durationSeconds}`;
const sum = values => values.reduce((total, value) => total + (value ?? 0), 0);

export function ghostTotal(ghost) {
  return ghost ? sum(ghost.perSecond) : 0;
}

// 이번 판이 지난 최고보다 많이 쳤으면 경주 상대를 바꾼다. {profile, replaced}. O(초)
export function challengeGhost(profile, key, { perSecond, seconds, accuracy }) {
  const line = Array.from({ length: seconds }, (_, second) => perSecond[second] ?? 0);
  if (accuracy < SKILL_RULES.ghostAccuracy || sum(line) <= ghostTotal(profile.ghosts[key])) return { profile, replaced: false };
  return { profile: { ...profile, ghosts: { ...profile.ghosts, [key]: { perSecond: line } } }, replaced: true };
}

// 경주 상대가 이 시각까지 친 글자 수(초 사이는 고르게 친 것으로 본다). O(초)
export function ghostProgress(ghost, elapsedSeconds) {
  if (!ghost) return 0;
  const elapsed = Math.max(0, Math.min(elapsedSeconds, ghost.perSecond.length));
  const whole = Math.floor(elapsed);
  return sum(ghost.perSecond.slice(0, whole)) + (ghost.perSecond[whole] ?? 0) * (elapsed - whole);
}
