import test from 'node:test';
import assert from 'node:assert/strict';
import { designZoom, playFrame } from '../public/js/play-frame.js';

const SCREENS = [[1920, 960], [1366, 650], [1280, 600], [2560, 1200], [820, 1180], [1180, 820], [360, 780], [360, 440], [780, 360], [780, 200]];

test('어느 화면에서도 게임이 창 밖으로 나가지 않고 가로나 세로 한쪽은 꽉 찬다', () => {
  for (const [width, height] of SCREENS) {
    const frame = playFrame({ width, height, barHeight: 80 });
    assert.ok(frame.width <= width && frame.height <= height - 80, `${width}x${height}`);
    assert.ok(frame.width >= width - 1 || frame.height >= height - 81, `${width}x${height}`);
  }
});

test('보통 화면에서는 16:9보다 납작해지지 않는다', () => {
  for (const [width, height] of SCREENS.filter(([, height]) => height >= 420)) {
    const frame = playFrame({ width, height, barHeight: 80 });
    assert.ok(frame.width / frame.height <= 1.79, `${width}x${height}`);
  }
});

test('큰 화면은 그림도 커지고 작은 화면은 그대로다', () => {
  assert.ok(designZoom(1920, 1080) > 1.8);
  assert.equal(designZoom(360, 640), 1);
  assert.equal(designZoom(1000, 560), 1);
  assert.ok(designZoom(780, 150) < 1);
});
