import { test } from 'node:test';
import assert from 'node:assert/strict';

test('단색·비슷한 색 스킨에 색이 흐르는 무늬를 덮어써도 움직임이 보인다(팔레트를 같은 계열 네 색으로 늘리고 채도를 올림)', async () => {
  const { createLedState, expandPalette, isFlatPalette } = await import('../public/js/keyboard-led.js');
  const mono = [[192, 100, 70]];
  assert.equal(expandPalette(mono).length, 4);
  const nearlySame = [[215, 100, 70], [220, 100, 70]];
  assert.ok(isFlatPalette(nearlySame), 'granite처럼 5° 차이 두 색도 단색 취급');
  assert.equal(expandPalette(nearlySame).length, 4);
  assert.equal(isFlatPalette([[7, 100, 70], [34, 100, 70]]), true, '30° 안');
  assert.equal(isFlatPalette([[259, 100, 70], [181, 100, 45]]), false, '충분히 다른 두 색은 그대로');
  assert.deepEqual(expandPalette([[208, 55, 64]])[0], [208, 55, 64], '첫 색은 원래 색');
  assert.ok(expandPalette([[208, 55, 64]]).slice(1).every(([, saturation]) => saturation >= 80), '더한 색은 채도를 올린다');
  assert.equal(expandPalette(mono), expandPalette(mono), '한 번만 만든다');
  assert.equal(expandPalette('rainbow'), 'rainbow');
  const keys = Array.from({ length: 20 }, (_, index) => ({ index, x: index % 15, y: Math.floor(index / 15), mod: false }));
  const led = createLedState(keys);
  const colors = led.frame(3.7, { pattern: 'wave', reactive: 'none', palette: mono, overridden: true }, {}, []);
  const own = createLedState(keys).frame(3.7, { pattern: 'static', reactive: 'none', palette: mono }, {}, []);
  assert.ok(own.every(color => color.h === 192 && color.l === 70), '스킨 원래 무늬는 원래 색 그대로');
  assert.ok(new Set(colors.map(color => `${color.h.toFixed(0)}-${color.l.toFixed(0)}`)).size > 3, '키마다 색이 다르다');
});

// 모든 스킨·모든 무늬를 실제 배열에서 돌려 본다
const { createLedState, AMBIENT_NAMES, REACTIVE_NAMES } = await import('../public/js/keyboard-led.js');
const { SKINS } = await import('../public/js/keyboard-skins.js');
const { KEYS } = await import('../public/js/keyboard-layout.js');
const LED_KEYS = KEYS.map((key, index) => ({ index, x: key.x + key.width / 2, y: key.y, mod: key.id.length > 1 }));
const SOUND = { bands: [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2], level: 0.7, energy: 0.5 };
const PRESSED = KEYS.findIndex(key => key.id === 'g');
// 화면에 보이는 빛(밝기 × 진하기)을 RGB로
const seen = ({ h, s, l, a }) => {
  const reach = s / 100 * Math.min(l / 100, 1 - l / 100);
  return [0, 8, 4].map(offset => { const k = (offset + h / 30) % 12; return a * 255 * (l / 100 - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1))); });
};
const gap = (first, second) => Math.hypot(...seen(first).map((value, index) => value - seen(second)[index]));
const frames = (led, pressAt = null) => {
  const state = createLedState(LED_KEYS);
  const list = [];
  for (let step = 0; step <= 160; step++) {
    const time = 20 + step / 40;
    if (step === pressAt) state.hit(PRESSED, time);
    list.push(state.frame(time, led, SOUND, []).map(color => ({ ...color })));
  }
  return list;
};
const STILL = new Set(['off', 'static', 'alphaMods', 'gradient', 'gradientSide']);

test('LED: 모든 스킨에서 값이 정상이고, 무늬가 보이고, 움직이는 무늬는 움직인다', () => {
  for (const skin of SKINS) {
    const list = frames(skin.led);
    for (const colors of list) for (const color of colors) assert.ok(Object.values(color).every(Number.isFinite) && color.a >= 0 && color.a <= 1, skin.name);
    if (skin.led.pattern === 'off') continue;
    assert.ok(Math.max(...list.flat().map(color => color.a)) > 0.45, `${skin.name}: 빛이 약하다`);
    if (STILL.has(skin.led.pattern)) continue;
    if (skin.led.pattern.startsWith('audio')) {
      const quiet = createLedState(LED_KEYS).frame(20, skin.led, { bands: null, level: 0 }, []);
      assert.ok(Math.max(...quiet.map((color, index) => gap(color, list[0][index]))) > 60, `${skin.name}: 소리에 반응하지 않는다`);
      continue;
    }
    const moved = Math.max(...LED_KEYS.map(key => Math.max(...list.map(colors => gap(colors[key.index], list[0][key.index])))));
    assert.ok(moved > 40, `${skin.name} ${skin.led.pattern}: 움직임이 안 보인다 (${moved.toFixed(0)})`);
  }
});

test('LED: 모든 스킨에서 키를 누르면 반응이 눈에 보이고, 끝나면 원래대로 돌아온다', () => {
  for (const skin of SKINS) {
    if (skin.led.reactive === 'none') continue;
    const before = frames(skin.led);
    const after = frames(skin.led, 20);
    const changed = after.map((colors, step) => Math.max(...colors.map((color, index) => gap(color, before[step][index]))));
    const visible = changed.filter(value => value > 35).length;
    assert.ok(visible >= 5, `${skin.name} ${skin.led.pattern}+${skin.led.reactive}: 반응이 ${visible}프레임만 보인다`);
    if (!['paint', 'heatmap'].includes(skin.led.reactive)) assert.ok(changed.at(-1) < 1, `${skin.name}: 반응이 남는다`);
  }
});

test('LED: 한 프레임 사이에 색이 툭 튀지 않는다(반짝이는 무늬 제외)', () => {
  const FLASHY = new Set(['digitalRain', 'audio', 'audioPulse', 'comet', 'radar']);
  for (const skin of SKINS) {
    if (FLASHY.has(skin.led.pattern)) continue;
    const list = frames(skin.led);
    for (let step = 1; step < list.length; step++) {
      const jump = Math.max(...list[step].map((color, index) => gap(color, list[step - 1][index])));
      assert.ok(jump < 130, `${skin.name} ${skin.led.pattern}: ${jump.toFixed(0)}`);
    }
  }
});

test('LED: 모든 무늬 × 모든 반응을 덮어써도 값이 깨지지 않는다', () => {
  for (const pattern of AMBIENT_NAMES) for (const reactive of REACTIVE_NAMES) for (const palette of ['rainbow', [[50, 90, 60]], [[50, 90, 60], [190, 90, 60], [320, 90, 60]]]) {
    const state = createLedState(LED_KEYS);
    state.hit(PRESSED, 1);
    for (const time of [1, 1.2, 1.6, 3]) for (const color of state.frame(time, { pattern, reactive, palette, overridden: true }, SOUND, [])) {
      assert.ok(Object.values(color).every(Number.isFinite) && color.a >= 0 && color.a <= 1, `${pattern}+${reactive}`);
    }
  }
});

test('LED: 어떤 무늬 위에서도 터치 반응이 또렷하다(키 윗면까지 켜지고 무늬는 어두워진다)', () => {
  for (const pattern of AMBIENT_NAMES) for (const reactive of REACTIVE_NAMES) {
    if (reactive === 'none') continue;
    const led = { pattern, reactive, palette: [[200, 90, 60], [320, 90, 60]], overridden: true };
    const calm = frames(led);
    const played = frames(led, 20);
    const strongest = Math.max(...played.slice(21, 45).flat().map(color => color.hit));
    assert.ok(strongest >= 0.5, `${pattern}+${reactive}: ${strongest.toFixed(2)}`);
    const visible = played.slice(21, 45).filter((colors, step) => Math.max(...colors.map((color, index) => gap(color, calm[21 + step][index]))) > 45).length;
    assert.ok(visible >= 6, `${pattern}+${reactive}: ${visible}프레임`);
  }
});

test('LED: 소리 무늬는 음악이 작아도, 소리를 꺼도 눈에 띄게 움직이고 치는 동안 어두워지지 않는다', () => {
  const litKeys = colors => colors.filter(color => color.a > 0.5).length;
  for (const pattern of ['audio', 'audioPulse']) {
    const led = { pattern, reactive: 'none', palette: [[200, 90, 60], [320, 90, 60]], overridden: true };
    const run = (bandsAt, pressAt = null) => {
      const state = createLedState(LED_KEYS);
      const counts = [];
      for (let step = 0; step < 180; step++) {
        if (step === pressAt) state.hit(PRESSED, step / 60);
        counts.push(litKeys(state.frame(step / 60, led, { bands: bandsAt(step) }, [])));
      }
      return counts;
    };
    const quietMusic = run(step => new Array(8).fill(step % 30 < 6 ? 0.35 : 0.1)).slice(60);
    assert.ok(Math.max(...quietMusic) - Math.min(...quietMusic) > 20, `${pattern}: 작은 음악에 안 움직인다`);
    const silent = run(() => null, 90);
    assert.ok(silent[91] - silent[89] > 8, `${pattern}: 소리를 끄면 쳐도 안 움직인다`);
  }
});

test('LED: 산 무늬끼리 서로 구별되고, 어느 키보드에서나 눈에 띈다', async () => {
  const { paletteAgainstCase } = await import('../public/js/keyboard-led.js');
  const { hexToHsl } = await import('../public/js/keyboard-skins.js');
  const { keyColors } = await import('../public/js/skin-paint.js');
  const channels = hex => [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16));
  const names = AMBIENT_NAMES.filter(name => name !== 'off');
  const still = new Set(['static', 'alphaMods', 'gradient', 'gradientSide']);
  for (const id of ['base', 'sage-desk', 'office-1985', 'gold-edition', 'water-ripple', 'code-rain']) {
    const skin = SKINS.find(entry => entry.id === id);
    const caps = KEYS.map(key => hexToHsl(keyColors(skin, key).background));
    const palette = paletteAgainstCase(skin.led.palette, hexToHsl(skin.colors.case)[2], caps);
    const under = channels(skin.colors.case);
    const gapOf = (first, second) => first.reduce((sum, color, index) => sum + Math.hypot(...color.map((value, channel) => value - second[index][channel])), 0) / first.length;
    const blank = LED_KEYS.map(() => under);
    const movies = names.map(pattern => {
      const state = createLedState(LED_KEYS);
      const movie = [];
      for (let step = 0; step < 220; step++) {
        const time = 20 + step * 0.05;
        const bands = Array.from({ length: 8 }, (_, band) => Math.max(0, 0.2 + 0.8 * Math.sin(time * 5 + band * 1.3) * Math.sin(time * 7)));
        const colors = state.frame(time, { pattern, reactive: 'none', palette, speed: 1, overridden: true }, { bands }, []);
        if (step % 10 === 0) movie.push(colors.map(color => seen(color).map((value, channel) => value + (1 - color.a) * under[channel])));
      }
      return movie;
    });
    movies.forEach((movie, index) => {
      assert.ok(Math.max(...movie.map(frame => gapOf(frame, blank))) > 24, `${id} ${names[index]}: 티가 안 난다`);
      if (!still.has(names[index])) assert.ok(Math.max(...movie.map(frame => gapOf(frame, movie[0]))) > 18, `${id} ${names[index]}: 안 움직인다`);
    });
    const nearest = (from, to) => from.reduce((sum, frame) => sum + Math.min(...to.map(other => gapOf(frame, other))), 0) / from.length;
    for (let first = 0; first < names.length; first++) for (let second = first + 1; second < names.length; second++) {
      const distance = Math.max(nearest(movies[first], movies[second]), nearest(movies[second], movies[first]));
      assert.ok(distance > 16, `${id}: ${names[first]}와 ${names[second]}가 같아 보인다 (${distance.toFixed(0)})`);
    }
  }
});
