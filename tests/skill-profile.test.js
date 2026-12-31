import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SKILL_RULES, createProfile, normalizeProfile, createRecorder, applySamples, averageOfPair, estimatePairs, weakPairs, isReady,
  keyStats, addRun, challengeGhost, ghostProgress, ghostTotal, ghostKey
} from '../public/js/skill-profile.js';
import { DrillEngine } from '../public/js/drill-engine.js';
import { getTokenPool, LANGUAGE_KEYS } from '../public/js/tokens.js';

function seededRandom(seed = 7) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const repeat = (pair, ms, count) => Array.from({ length: count }, () => ({ pair, ms }));

function typeWord(recorder, text, times, tokenNumber = 1) {
  [...text].forEach((_, index) => recorder.record({ tokenNumber, text, index, correct: true, blocked: false, atMs: times[index] }));
}

test('재기: 토큰 첫 글자와 토큰 사이는 빼고 이어 친 글자만 잰다', () => {
  const recorder = createRecorder();
  typeWord(recorder, 'let', [1000, 1200, 1350], 1);
  typeWord(recorder, 'fn', [2000, 2100], 2);
  assert.deepEqual(recorder.samples, [{ pair: 'le', ms: 200 }, { pair: 'et', ms: 150 }, { pair: 'fn', ms: 100 }]);
});

test('재기: 오타는 한 자리에 한 번만 세고, 고친 직후 시간은 재지 않는다', () => {
  const recorder = createRecorder();
  const base = { tokenNumber: 1, text: 'let', blocked: false };
  recorder.record({ ...base, index: 0, correct: true, atMs: 0 });
  recorder.record({ ...base, index: 1, correct: false, atMs: 100 });
  recorder.record({ ...base, index: 2, correct: true, blocked: true, atMs: 150 });
  recorder.record({ ...base, index: 1, correct: false, atMs: 400 });
  recorder.record({ ...base, index: 1, correct: true, atMs: 900 });
  recorder.record({ ...base, index: 2, correct: true, atMs: 1000 });
  assert.deepEqual(recorder.samples, [{ pair: 'le', ms: null }, { pair: 'et', ms: 100 }]);
});

test('재기: 한꺼번에 들어온 글자와 자리 비움은 버리고 머뭇거림은 상한까지만', () => {
  const recorder = createRecorder();
  typeWord(recorder, 'abcd', [0, 5, 5 + 2000, 5 + 2000 + 9000]);
  assert.deepEqual(recorder.samples, [{ pair: 'bc', ms: SKILL_RULES.maximumMs }]);
  assert.equal(recorder.drain().length, 1);
  assert.equal(recorder.samples.length, 0, '꺼내면 비워진다');
});

test('기록: 최근 표본 쪽으로 움직여 실력이 늘면 따라온다', () => {
  let profile = applySamples(createProfile(), repeat('re', 400, 60));
  assert.equal(profile.pairs.re[1], 400);
  profile = applySamples(profile, repeat('re', 200, 60));
  assert.ok(profile.pairs.re[1] < 220, `느리게 잊음: ${profile.pairs.re[1]}`);
});

test('추정: 한 번 삐끗한 손놀림은 여러 번 느린 손놀림보다 약하게 본다', () => {
  const profile = applySamples(createProfile(), [...repeat('ab', 150, 24), ...repeat('cd', 150, 24), ...repeat('xy', 450, 1), ...repeat('uv', 450, 20)]);
  const { estimates } = estimatePairs(profile);
  const ratioOf = pair => estimates.find(estimate => estimate.pair === pair).ratio;
  assert.ok(ratioOf('uv') > ratioOf('xy') * 1.3);
});

test('약점: 진짜 느린 손놀림과 자주 틀리는 손놀림을 찾아낸다(언어 12종)', () => {
  for (const language of LANGUAGE_KEYS) {
    const pool = getTokenPool(language);
    const counts = new Map();
    pool.forEach(({ text }) => { for (let at = 1; at < text.length; at++) counts.set(text.slice(at - 1, at + 1), (counts.get(text.slice(at - 1, at + 1)) ?? 0) + 1); });
    const [slow, wrong, ...rest] = [...counts].sort((first, second) => second[1] - first[1]).map(([pair]) => pair).slice(0, 40);
    const samples = rest.flatMap(pair => repeat(pair, 160, 8));
    samples.push(...repeat(slow, 420, 8), ...repeat(wrong, 160, 5), ...repeat(wrong, null, 5));
    const found = weakPairs(applySamples(createProfile(), samples), pool).map(weak => weak.pair);
    assert.ok(found.includes(slow), `${language}: 느린 ${slow} 못 찾음 (${found})`);
    assert.ok(found.includes(wrong), `${language}: 자주 틀린 ${wrong} 못 찾음 (${found})`);
  }
});

test('약점: 덜 쟀거나 고르게 치면 억지로 고르지 않는다', () => {
  const pool = getTokenPool('javascript');
  assert.deepEqual(weakPairs(applySamples(createProfile(), repeat('re', 900, 10)), pool), []);
  const even = applySamples(createProfile(), ['re', 'et', 'tu', 'ur', 'rn', 'co', 'on', 'ns', 'st'].flatMap(pair => repeat(pair, 180, 12)));
  assert.equal(isReady(even), true);
  assert.deepEqual(weakPairs(even, pool), []);
});

test('훈련: 언어마다 약점이 든 토큰이 절반 넘게 나오고 같은 토큰이 연달아 나오지 않는다', () => {
  for (const language of LANGUAGE_KEYS) {
    const pool = getTokenPool(language);
    const targets = [...new Set(pool.flatMap(({ text }) => (text.length > 3 ? [text.slice(1, 3)] : [])))].slice(0, 3).map(pair => ({ pair, ratio: 1.5 }));
    const engine = new DrillEngine({ tokenPool: pool, targets, random: seededRandom() });
    let aimed = 0;
    let previous = null;
    for (let count = 0; count < 200; count++) {
      if (engine.aimedPositions().size) aimed++;
      assert.notEqual(engine.current.text, previous, `${language}: 연달아 ${previous}`);
      previous = engine.current.text;
      engine.advanceToken();
    }
    assert.ok(aimed >= 120, `${language}: ${aimed}/200`);
  }
});

test('훈련: 약점이 없으면 평소처럼 내고, 판은 60초에 끝난다', () => {
  const engine = new DrillEngine({ tokenPool: getTokenPool('go'), random: seededRandom() });
  assert.equal(engine.aimedPositions().size, 0);
  engine.input(engine.current.text[0], 0);
  engine.update(59_000);
  assert.equal(engine.status, 'running');
  engine.update(60_001);
  assert.equal(engine.status, 'finished');
  assert.equal(engine.summary().mode, 'drill');
});

test('훈련: 지금 토큰에서 겹치는 약점 자리를 모두 짚는다', () => {
  const engine = new DrillEngine({ tokenPool: [{ text: 'errors', kind: 'type' }, { text: 'rrr', kind: 'type' }], targets: [{ pair: 'rr', ratio: 2 }], random: () => 0.1 });
  engine.current = { text: 'xrrry', kind: 'type' };
  assert.deepEqual([...engine.aimedPositions()], [1, 2, 3]);
});

test('경주: 더 많이 친 판만 상대가 되고, 마구 친 판은 빼고, 초 사이를 잇는다', () => {
  const key = ghostKey('go', 30);
  let result = challengeGhost(createProfile(), key, { perSecond: [2, , 4], seconds: 3, accuracy: 96 });
  assert.equal(result.replaced, true);
  const ghost = result.profile.ghosts[key];
  assert.equal(ghostTotal(ghost), 6);
  assert.equal(ghostProgress(ghost, 0.5), 1);
  assert.equal(ghostProgress(ghost, 2.5), 4);
  assert.equal(ghostProgress(ghost, 99), 6);
  assert.equal(challengeGhost(result.profile, key, { perSecond: [1, 1, 1], seconds: 3, accuracy: 100 }).replaced, false);
  assert.equal(challengeGhost(result.profile, key, { perSecond: [9, 9, 9], seconds: 3, accuracy: 40 }).replaced, false);
});

test('열 지도: 대문자와 기호를 같은 키로 모은다', () => {
  const profile = applySamples(createProfile(), [...repeat('aE', 300, 10), ...repeat('ae', 100, 10)]);
  const stats = keyStats(profile, character => character.toLowerCase());
  assert.equal(stats.size, 1);
  assert.equal(stats.get('e').ms, 200);
});

test('저장: 깨진 값은 버리고 저장했다 읽어도 같다', () => {
  assert.deepEqual(normalizeProfile('x'), createProfile());
  assert.deepEqual(normalizeProfile({ pairs: { re: 'x', abc: [1, 1, 1, 0], ok: [1, 200, 1, 0] }, runs: [null, { cpm: 1 }], ghosts: { a: { perSecond: ['x'] } } }),
    { version: 1, pairs: { ok: [1, 200, 1, 0] }, runs: [{ cpm: 1 }], ghosts: {} });
  let profile = applySamples(createProfile(), repeat('re', 200, 5));
  for (let count = 0; count < 70; count++) profile = addRun(profile, { cpm: count, accuracy: 100, language: 'go', mode: 'practice', at: count });
  assert.equal(profile.runs.length, SKILL_RULES.runHistory);
  assert.deepEqual(normalizeProfile(JSON.parse(JSON.stringify(profile))), profile);
});

test('이번 판 평균: 오타 표본은 시간에서 뺀다', () => {
  assert.deepEqual(averageOfPair([{ pair: 're', ms: 100 }, { pair: 're', ms: null }, { pair: 're', ms: 300 }], 're'), { count: 2, ms: 200 });
  assert.deepEqual(averageOfPair([], 're'), { count: 0, ms: null });
});
