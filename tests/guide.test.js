import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUIDES } from '../public/js/guide.js';
import { SKINS } from '../public/js/keyboard-skins.js';
import { KEYS } from '../public/js/keyboard-layout.js';
import { keyColors, skinPicture } from '../public/js/skin-paint.js';

const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const MODES = ['practice', 'throw', 'battery', 'rhythm', 'defense'];

test('게임 방법: 모드마다 짧은 세 줄과 조작키, 첫 화면에 같은 그림이 있다', () => {
  for (const mode of MODES) {
    const guide = GUIDES[mode];
    assert.ok(guide.lines.length >= 3 && guide.lines.length <= 4, mode);
    assert.ok(guide.lines.every(line => line.length <= 40 && line.endsWith('다.')), mode);
    assert.ok(guide.keys.length >= 3, mode);
    assert.match(page, new RegExp(`data-enter="${mode}"[\\s\\S]*?cap-demo"><svg`), mode);
  }
});

test('첫 화면: 아이콘 버튼마다 글자가 붙어 있고 id가 겹치지 않는다', () => {
  for (const [, content] of page.matchAll(/<button[^>]*class="tool[^"]*"[^>]*>([\s\S]*?)<\/button>/g)) assert.match(content.replace(/<[^>]+>/g, ''), /[가-힣]/);
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
  assert.equal(new Set(ids).size, ids.length);
});

test('키보드 스킨: 모든 스킨의 모든 키에 색이 있고, 글자가 키캡 위에서 읽힌다', () => {
  const luminance = hex => [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const pictures = new Set();
  for (const skin of SKINS) {
    for (const key of KEYS) {
      const { background, legend } = keyColors(skin, key);
      assert.match(background, /^#[0-9a-f]{6}$/i, `${skin.id} ${key.id}`);
      const [light, dark] = [luminance(background), luminance(legend)].sort((first, second) => second - first);
      assert.ok((light + 0.05) / (dark + 0.05) >= 2.4, `${skin.id} ${key.id} ${background} ${legend}`);
    }
    pictures.add(skinPicture(skin));
  }
  assert.equal(pictures.size, SKINS.length, '똑같이 생긴 스킨이 없다');
});
