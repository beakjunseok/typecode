import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COACH_SCRIPTS, COACH_MODES } from '../public/js/coach-scripts.js';
import { ThrowEngine } from '../public/js/throw-engine.js';

const POOL = ['let', 'fn', 'var', 'map', 'if', 'do', 'go', 'use', 'pub', 'mut', 'xor', 'nil'].map(text => ({ text, kind: 'keyword' }));
const seeded = (seed = 3) => {
  let state = seed;
  return () => ((state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296);
};
const step = (mode, id) => COACH_SCRIPTS[mode].find(item => item.id === id);
// 화면 위치를 늘 돌려주는 가짜 ctx
const fakeContext = (engine, targets = [], rects = true) => ({ engine, targets: () => targets, rect: key => (rects ? { key } : null), has: () => true });

test('따라 하기 대본: 네 게임 모두 있고, 단계마다 기준점 찾기와 문장이 있다', () => {
  assert.deepEqual([...COACH_MODES].sort(), ['battery', 'defense', 'rhythm', 'throw']);
  for (const mode of COACH_MODES) {
    for (const item of COACH_SCRIPTS[mode]) {
      assert.equal(typeof item.find, 'function', `${mode}.${item.id} find`);
      assert.equal(typeof item.text, 'function', `${mode}.${item.id} text`);
      assert.ok(item.done || item.click || item.autoSeconds, `${mode}.${item.id}는 끝나는 조건이 있어야 함`);
    }
  }
});

test('던지기 조준 단계: 거울봇은 건너뛰고 가장 급한 로봇의 첫 글자를 알려 준다', () => {
  const aim = step('throw', 'robot-aim');
  const mirror = { id: 1, kind: 'robot', mirror: true, token: { text: 'map' } };
  const robot = { id: 2, kind: 'robot', token: { text: 'let' } };
  const anchor = aim.find(fakeContext({ target: null }, [mirror, robot]));
  assert.deepEqual([anchor.key, anchor.word], [2, 'let']);
  assert.deepEqual(aim.text(anchor).find(part => typeof part === 'object'), { key: 'l' });
  assert.equal(aim.find(fakeContext({ target: robot }, [robot])), null, '이미 조준했으면 다음 단계로');
  assert.equal(aim.find(fakeContext({ target: null }, [robot], false)), null, '화면에 안 그려졌으면 기다림');
  assert.equal(aim.done('lock'), true);
  assert.equal(aim.hold, true);
});

test('시작 단계는 시작 전·낱말 없음일 때만, 이미 낱말이 있으면 건너뛴다', () => {
  const start = step('throw', 'start');
  assert.ok(start.find(fakeContext({ status: 'ready' }, [])));
  assert.equal(start.skipIf(fakeContext({ status: 'ready' }, [{ id: 1 }])), true);
  assert.equal(start.skipIf(fakeContext({ status: 'running' }, [])), true);
  assert.equal(start.done('start'), true);
});

test('디펜스 상점 단계: 코인이 방화벽 값 이상이고 타워가 없을 때만', () => {
  const buy = step('defense', 'buy');
  const engine = coins => ({ coins, towers: [], buildMode: null, shop: [{ item: 'firewall', hotkey: '1' }], snapshotExtras: () => ({ prices: { firewall: 120 } }) });
  assert.equal(buy.find(fakeContext(engine(100))), null);
  assert.deepEqual(buy.find(fakeContext(engine(120))), { key: 'shop-firewall', hotkey: '1' });
  assert.equal(buy.find(fakeContext({ ...engine(500), towers: [{}] })), null);
});

test('첫 키: 화면에 낱말이 없을 때 누른 시작 키는 오타로 세지 않는다', () => {
  const engine = new ThrowEngine({ tokenPool: POOL, random: seeded() });
  assert.equal(engine.targetables().length, 0);
  const result = engine.input('q', 1000);
  assert.equal(result.started, true);
  assert.equal(engine.status, 'running');
  assert.equal(engine.wrongKeystrokes ?? 0, 0);
});

test('코치 hold: 게임 시간이 멈추고, 풀면 이어서 흐른다(입력은 계속 받음)', () => {
  const engine = new ThrowEngine({ tokenPool: POOL, random: seeded() });
  engine.input('q', 1000);
  engine.update(1500);
  const before = engine.gameTime;
  engine.setCoachHold(true);
  engine.update(4000);
  assert.equal(engine.gameTime, before);
  engine.setCoachHold(false);
  engine.update(4100);
  assert.ok(engine.gameTime > before);
});
