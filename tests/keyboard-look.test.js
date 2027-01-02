import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SKINS } from '../public/js/keyboard-skins.js';
import { KEYS } from '../public/js/keyboard-layout.js';
import { keyColors, nextKeyColor } from '../public/js/skin-paint.js';

const channels = hex => [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16));
const luminance = hex => channels(hex).map(value => value / 255).map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (first, second) => (Math.max(luminance(first), luminance(second)) + 0.05) / (Math.min(luminance(first), luminance(second)) + 0.05);

test('키보드: 모든 스킨에서 키 글자가 읽히고, 다음 키 색이 키캡에 묻히지 않는다', () => {
  for (const skin of SKINS) {
    for (const key of KEYS) {
      const { background, legend } = keyColors(skin, key);
      assert.ok(contrast(background, legend) >= 4, `${skin.name} ${key.id}: 대비 ${contrast(background, legend).toFixed(1)}`);
      const distance = Math.hypot(...channels(nextKeyColor(skin)).map((value, index) => value - channels(background)[index]));
      assert.ok(distance >= 35, `${skin.name} ${key.id}: 다음 키와 색이 비슷하다 (${distance.toFixed(0)})`);
    }
  }
});

test('키보드: F·J 키가 처음 화면(.home) 스타일에 걸리지 않는다', () => {
  assert.doesNotMatch(readFileSync(new URL('../public/js/keyboard.js', import.meta.url), 'utf8'), /' home'/);
});
