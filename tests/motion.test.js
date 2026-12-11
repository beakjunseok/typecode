import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION, spawnPop, hitReact, deathPop, idleBreath, recoil, combineMotion } from '../public/js/motion.js';

test('공통 움직임: 등장 팝은 0에서 시작해 끝나면 원래 크기', () => {
  const start = spawnPop(0);
  assert.equal(start.scaleX, 0);
  assert.equal(start.alpha, 0);
  const done = spawnPop(MOTION.spawnSeconds + 0.01);
  assert.deepEqual([done.scaleX, done.scaleY, done.alpha], [1, 1, 1]);
  assert.equal(spawnPop(Number.NaN).alpha, 0);
});

test('공통 움직임: 피격은 납작해지고 번쩍인 뒤 원래대로', () => {
  const hit = hitReact(0);
  assert.ok(hit.scaleX > 1 && hit.scaleY < 1);
  assert.equal(hit.flash, 1);
  assert.equal(hitReact(MOTION.flashSeconds + 0.01).flash, 0);
  const after = hitReact(MOTION.hitSeconds);
  assert.deepEqual([after.scaleX, after.scaleY, after.flash], [1, 1, 0]);
  assert.equal(hitReact(-Infinity).scaleX, 1);
});

test('공통 움직임: 쓰러짐은 끝에서 크기 0·투명, 방향을 따른다', () => {
  const end = deathPop(MOTION.deathSeconds, -1);
  assert.equal(end.done, true);
  assert.equal(end.alpha, 0);
  assert.ok(end.scaleX <= 0.0001);
  assert.ok(deathPop(MOTION.deathSeconds * 0.5, -1).offsetX < 0);
});

test('공통 움직임: 숨쉬기·반동은 작고, 합치기는 배율을 곱한다', () => {
  for (let time = 0; time < 3; time += 0.1) assert.ok(Math.abs(idleBreath(time, 3).scaleX - 1) < 0.03);
  assert.equal(recoil(MOTION.recoilSeconds).scaleX, 1);
  const merged = combineMotion({ scaleX: 2, scaleY: 1, flash: 0.2 }, { scaleX: 1.5, scaleY: 0.5, flash: 0.7, offsetY: -3 }, null);
  assert.deepEqual([merged.scaleX, merged.scaleY, merged.flash, merged.offsetY], [3, 0.5, 0.7, -3]);
});
