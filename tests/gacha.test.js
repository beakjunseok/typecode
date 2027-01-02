import test from 'node:test';
import assert from 'node:assert/strict';
import { SKINS, COLLECTIBLE_SKINS, RARITIES, RARITY_ORDER, DEFAULT_SKIN_ID, MATERIALS, hexToHsl } from '../public/js/keyboard-skins.js';
import { AMBIENT, AMBIENT_NAMES, REACTIVE_NAMES, LED_LABELS, createLedState, paletteColor } from '../public/js/keyboard-led.js';
import { createGachaState, normalizeGachaState, draw, drawWithPoints, addPoints, pointsForGame, buy, equip, canDraw, legendaryChance, PITY, COSTS, EARNING } from '../public/js/gacha.js';

const seeded = seed => {
  let value = seed;
  return () => ((value = (value * 1664525 + 1013904223) % 4294967296) / 4294967296);
};
const day = index => `2026-01-${String(index).padStart(2, '0')}x${index}`;

test('스킨 51종: 등급별 개수, 고유 아이디, 색·소재·LED 값이 올바르다', () => {
  assert.equal(COLLECTIBLE_SKINS.length, 51);
  const counts = Object.fromEntries(RARITY_ORDER.map(rarity => [rarity, COLLECTIBLE_SKINS.filter(skin => skin.rarity === rarity).length]));
  assert.deepEqual(counts, { common: 18, uncommon: 14, rare: 9, epic: 5, legendary: 5 });
  assert.equal(new Set(SKINS.map(skin => skin.id)).size, SKINS.length);
  assert.equal(new Set(SKINS.map(skin => skin.name)).size, SKINS.length);
  for (const skin of SKINS) {
    for (const color of Object.values(skin.colors)) assert.match(color, /^#[0-9a-f]{6}$/i, `${skin.id} ${color}`);
    assert.ok(MATERIALS[skin.material], `${skin.id} 소재`);
    assert.ok(AMBIENT_NAMES.includes(skin.led.pattern), `${skin.id} 무늬 ${skin.led.pattern}`);
    assert.ok(REACTIVE_NAMES.includes(skin.led.reactive), `${skin.id} 반응 ${skin.led.reactive}`);
  }
  assert.ok(Math.abs(RARITY_ORDER.reduce((sum, rarity) => sum + RARITIES[rarity].rate, 0) - 1) < 1e-9, '확률 합 100%');
  assert.deepEqual(hexToHsl('#ff0000'), [0, 100, 50]);
});

test('모든 LED 무늬·터치 반응은 이름이 있고 상점에서 판다', () => {
  for (const [names, shelf] of [[AMBIENT_NAMES, PATTERNS], [REACTIVE_NAMES, REACTIVES]]) {
    for (const name of names) {
      assert.ok(LED_LABELS[name], `${name} 이름`);
      assert.ok(shelf.some(goods => goods.mode === name), `${name}을 안 판다`);
    }
  }
  assert.equal(ledOverrideOf(createGachaState().shop), null, '처음에는 키보드가 원래 가진 불빛');
});

test('상점: 무늬와 반응을 따로 사서 쓰고, 안 산 것은 못 쓴다. 예전에 고른 것은 산 것으로 친다', () => {
  const rich = { ...createGachaState(), points: 2000 };
  assert.equal(useGoods(rich, 'pattern-fire').ok, false);
  const bought = buyGoods(buyGoods(rich, 'pattern-wave').state, 'reactive-ripple').state;
  assert.deepEqual(ledOverrideOf(bought.shop), { pattern: 'wave', reactive: 'ripple' });
  assert.equal(bought.points, 400);
  assert.equal(ledOverrideOf(useGoods(useGoods(bought, 'pattern-skin').state, 'reactive-skin').state.shop), null);
  assert.deepEqual(normalizeGachaState(JSON.parse(JSON.stringify(bought))).shop, bought.shop);
  const kept = grantLegacyLed(createGachaState(), { pattern: 'aurora', reactive: null });
  assert.deepEqual(ledOverrideOf(normalizeGachaState(kept).shop), { pattern: 'aurora', reactive: null });
  assert.deepEqual(grantLegacyLed(createGachaState(), { pattern: 'nope' }), createGachaState());
});

test('LED: 모든 무늬가 모든 키·시각에서 올바른 색을 내고, 터치 반응은 누른 키를 밝힌다', () => {
  const keys = Array.from({ length: 30 }, (_, index) => ({ index, x: (index % 15) + 0.5, y: Math.floor(index / 15) * 2, mod: index % 7 === 0 }));
  const palettes = ['rainbow', [[200, 80, 55]], [[10, 90, 50], [120, 80, 60], [260, 70, 55]]];
  for (const name of AMBIENT_NAMES) {
    for (const palette of palettes) {
      for (const time of [0, 0.37, 5.2, 123.4]) {
        for (const key of keys) {
          const color = AMBIENT[name](key, time, { palette, bands: [0.2, 0.9, 0.5, 0], level: 0.6 });
          for (const channel of ['h', 's', 'l', 'a']) assert.ok(Number.isFinite(color[channel]), `${name} ${channel}`);
          assert.ok(color.a >= 0 && color.a <= 1, `${name} 세기 ${color.a}`);
        }
      }
    }
  }
  for (const reactive of REACTIVE_NAMES) {
    const led = createLedState(keys);
    const out = [];
    led.frame(0, { pattern: 'off', reactive, palette: 'rainbow' }, {}, out);
    led.hit(17, 1, true);
    led.frame(1.02, { pattern: 'off', reactive, palette: 'rainbow' }, {}, out);
    const brightest = Math.max(...out.map(color => color.a));
    if (reactive === 'none') assert.ok(brightest < 0.01, '반응 없음은 빛나지 않음');
    else assert.ok(out[17].a > 0.3 || brightest > 0.3, `${reactive}: 눌러도 안 빛남`);
    led.frame(9, { pattern: 'off', reactive, palette: 'rainbow' }, {}, out);
    if (reactive !== 'paint') assert.ok(Math.max(...out.map(color => color.a)) < 0.05, `${reactive}: 시간이 지나도 안 꺼짐`);
  }
  assert.deepEqual(paletteColor([[350, 80, 50], [10, 80, 50]], 0.25).h, 0, '색상환을 짧은 쪽으로 섞는다');
});

test('뽑기: 하루 한 번, 첫 뽑기는 희귀 이상, 중복은 조각으로, 천장 안에 반드시 나온다', () => {
  const random = seeded(7);
  let state = createGachaState();
  const first = draw(state, { random, today: day(1) });
  assert.ok(first.ok);
  assert.ok(RARITY_ORDER.indexOf(first.rarity) >= RARITY_ORDER.indexOf('rare'), '첫 뽑기 희귀 이상');
  state = first.state;
  assert.equal(canDraw(state, day(1)), false);
  assert.equal(draw(state, { random, today: day(1) }).ok, false, '같은 날 두 번 안 됨');

  let sinceRare = 0;
  let sinceEpic = 0;
  let sinceLegendary = 0;
  let maxRare = 0;
  let maxEpic = 0;
  let maxLegendary = 0;
  let fragmentsFromDuplicates = 0;
  for (let index = 2; index < 400; index++) {
    const result = draw(state, { random, today: day(index) });
    assert.ok(result.ok);
    const rank = RARITY_ORDER.indexOf(result.rarity);
    sinceRare = rank >= 2 ? 0 : sinceRare + 1;
    sinceEpic = rank >= 3 ? 0 : sinceEpic + 1;
    sinceLegendary = rank === 4 ? 0 : sinceLegendary + 1;
    maxRare = Math.max(maxRare, sinceRare);
    maxEpic = Math.max(maxEpic, sinceEpic);
    maxLegendary = Math.max(maxLegendary, sinceLegendary);
    if (result.duplicate) {
      assert.equal(result.refund, RARITIES[result.rarity].refund);
      fragmentsFromDuplicates += result.refund;
    } else {
      assert.ok(!state.owned.includes(result.skin.id));
    }
    assert.notEqual(result.skin.id, DEFAULT_SKIN_ID, '기본 스킨은 뽑기에 안 나옴');
    state = result.state;
  }
  assert.ok(maxRare < PITY.rare, `희귀 천장 ${maxRare}`);
  assert.ok(maxEpic < PITY.epic, `영웅 천장 ${maxEpic}`);
  assert.ok(maxLegendary < PITY.legendary, `전설 천장 ${maxLegendary}`);
  assert.equal(state.fragments, fragmentsFromDuplicates);
  assert.ok(state.owned.length > 40, `400일이면 대부분 모인다: ${state.owned.length}`);
});

test('전설 소프트 천장: 45회째부터 확률이 오르고 60회째 확정', () => {
  const base = createGachaState();
  assert.equal(legendaryChance({ ...base, pity: { ...base.pity, legendary: 0 } }), RARITIES.legendary.rate);
  assert.ok(legendaryChance({ ...base, pity: { ...base.pity, legendary: PITY.softStart - 1 } }) > RARITIES.legendary.rate);
  assert.equal(legendaryChance({ ...base, pity: { ...base.pity, legendary: PITY.legendary - 1 } }), 1);
});

test('조각 상점·장착·저장값 검증', () => {
  let state = { ...createGachaState(), fragments: 100 };
  assert.equal(buy(state, 'aurora').reason, 'not_enough_fragments');
  const bought = buy(state, 'mocha');
  assert.ok(bought.ok);
  state = bought.state;
  assert.equal(state.fragments, 100 - RARITIES.common.price);
  assert.equal(buy(state, 'mocha').reason, 'already_owned');
  assert.equal(buy(state, DEFAULT_SKIN_ID).ok, false);
  assert.equal(equip(state, 'aurora').ok, false, '없는 스킨은 장착 못함');
  state = equip(state, 'mocha').state;
  assert.equal(state.equipped, 'mocha');

  const repaired = normalizeGachaState({ owned: ['mocha', 'nope', 'mocha'], equipped: 'nope', fragments: -5, draws: 'x', pity: { rare: 3.7 } });
  assert.deepEqual(repaired.owned, [DEFAULT_SKIN_ID, 'mocha']);
  assert.equal(repaired.equipped, DEFAULT_SKIN_ID);
  assert.equal(repaired.fragments, 0);
  assert.deepEqual(repaired.pity, { rare: 3, epic: 0, legendary: 0 });
  assert.deepEqual(normalizeGachaState(null), createGachaState());
});

test('게임 포인트: 판 결과로 적립, 1회 100P·10회 900P, 10회는 희귀 이상 1개 보장, 무료 뽑기와 별개', () => {
  assert.equal(pointsForGame({ correctKeystrokes: 10, accuracy: 100, maxCombo: 50 }), 0, '너무 짧은 판은 0P');
  assert.equal(pointsForGame({ correctKeystrokes: 300, accuracy: 100, maxCombo: 25 }), 100 + 10);
  assert.equal(pointsForGame({ correctKeystrokes: 300, accuracy: 50, maxCombo: 0 }), 25, '정확도² 반영');
  assert.equal(pointsForGame({ correctKeystrokes: 99999, accuracy: 100, maxCombo: 999 }), EARNING.maxPerGame);
  assert.equal(pointsForGame(null), 0);
  // 리듬(보통, 곡 ≈ 2분): 타자 포인트 두 배 + 진행 24(끝까지) + 클리어 32 + FC 20 / AP 40, 첫 클리어 50(곡마다)
  const song = { mode: 'rhythm', correctKeystrokes: 300, accuracy: 100, maxCombo: 0 };
  assert.equal(pointsForGame({ ...song, outcome: 'failed', gaugeEnd: 0 }), 200);
  assert.equal(pointsForGame({ ...song, outcome: 'cleared' }), 256);
  assert.equal(pointsForGame({ ...song, outcome: 'cleared', clearMark: 'FC' }), 276);
  assert.equal(pointsForGame({ ...song, outcome: 'cleared', clearMark: 'AP' }), 296);

  let state = addPoints(createGachaState(), 950);
  assert.equal(state.points, 950);
  assert.equal(drawWithPoints(state, 3).reason, 'bad_count');
  const free = draw(state, { random: seeded(1), today: day(1) });
  state = free.state;
  assert.equal(drawWithPoints({ ...state, points: 50 }, 1).reason, 'not_enough_points');

  for (let seed = 1; seed <= 200; seed++) {
    const multi = drawWithPoints({ ...state, points: COSTS.multi, pity: { rare: 0, epic: 0, legendary: 0 } }, 10, { random: seeded(seed) });
    assert.ok(multi.ok);
    assert.equal(multi.results.length, 10);
    assert.equal(multi.state.points, 0);
    assert.ok(multi.results.some(entry => ['rare', 'epic', 'legendary'].includes(entry.rarity)), `seed ${seed}: 희귀 이상 없음`);
    assert.equal(multi.state.lastDrawDay, state.lastDrawDay, '포인트 뽑기는 무료 뽑기 날짜를 건드리지 않음');
    assert.equal(multi.state.draws, state.draws + 10);
  }
  const single = drawWithPoints({ ...state, points: 100 }, 1, { random: seeded(3) });
  assert.ok(single.ok && single.results.length === 1 && single.state.points === 0);
  assert.equal(normalizeGachaState({ points: 120.9 }).points, 120);
});

// ---------- 난이도·진행도 보상(rewards.js) ----------
import { rewardBreakdown, progressOf, DIFFICULTY_MULTIPLIERS, FIRST_CLEAR_BONUS, describeReward, MODE_REWARDS, firstClearScale } from '../public/js/rewards.js';
import { markFirstClear } from '../public/js/gacha.js';

test('난이도 배율: 깨면 전부 받고, 못 깨면 간 만큼만 받는다', () => {
  const run = { mode: 'throw', correctKeystrokes: 300, accuracy: 100, maxCombo: 0, totalKills: 50, goalKills: 50, bossDefeated: true, outcome: 'cleared' };
  const normal = rewardBreakdown({ ...run, level: 2 });
  const easy = rewardBreakdown({ ...run, level: 1 });
  const hard = rewardBreakdown({ ...run, level: 3 });
  const full = normal.base + normal.progressBonus + normal.clearBonus;
  assert.equal(easy.total - easy.firstClearBonus, Math.round(full * DIFFICULTY_MULTIPLIERS[0]));
  assert.equal(hard.total - hard.firstClearBonus, Math.round(full * DIFFICULTY_MULTIPLIERS[2]));
  // 매우 어려움에서 일찍 죽으면 보통과 거의 같은 배율이라 일부러 죽는 게 이득이 아니다
  const early = rewardBreakdown({ ...run, level: 4, totalKills: 8, bossDefeated: false, outcome: 'overrun' });
  assert.ok(early.multiplier < 1.15, String(early.multiplier));
  assert.equal(rewardBreakdown({ ...run, level: 4 }).multiplier, DIFFICULTY_MULTIPLIERS[3]);
  assert.ok(easy.total < normal.total && normal.total < hard.total);
});

test('진행 보상: 더 멀리 갈수록 볼록하게 늘고, 클리어하면 클리어 보너스', () => {
  const at = kills => rewardBreakdown({ mode: 'throw', level: 2, correctKeystrokes: 300, accuracy: 100, maxCombo: 0, totalKills: kills, goalKills: 50, bossDamage: 0, outcome: 'overrun' }).progressBonus;
  assert.ok(at(10) < at(25) && at(25) < at(50));
  assert.ok(at(50) - at(25) > at(25) - at(0), '뒤로 갈수록 한 걸음의 가치가 크다');
  const clear = rewardBreakdown({ mode: 'throw', level: 2, correctKeystrokes: 300, accuracy: 100, maxCombo: 0, totalKills: 60, goalKills: 50, bossDefeated: true, outcome: 'cleared' });
  // 던지기: 보통에서 끝까지 ≈ 4분 → 진행 12P×4, 클리어 16P×4
  assert.equal(clear.progressBonus, 48);
  assert.equal(clear.clearBonus, 64);
  assert.equal(progressOf({ mode: 'battery', outcome: 'sunk', peakCells: 6, goalCells: 8 }).progress, 0.45);
});

test('첫 클리어 보너스는 (모드·난이도)마다 한 번 · 어시스트·자동 연주는 없음', () => {
  const clear = { mode: 'battery', level: 3, correctKeystrokes: 200, accuracy: 100, maxCombo: 0, outcome: 'rescued' };
  const first = rewardBreakdown(clear);
  // 배터리 한 판 ≈ 1.2분 → 첫 클리어 보너스 절반(판 길이 비례, 최소 0.5배)
  assert.equal(first.firstClearBonus, FIRST_CLEAR_BONUS[2] * 0.5);
  assert.equal(first.firstClearKey, 'battery:3');
  assert.equal(rewardBreakdown(clear, { firstClears: ['battery:3'] }).firstClearBonus, 0);
  const song = { mode: 'rhythm', difficulty: 'hard', songId: 'canon', correctKeystrokes: 100, accuracy: 100, maxCombo: 0, outcome: 'cleared', clearLamp: 'CLEAR' };
  assert.equal(rewardBreakdown({ ...song, assist: true }).firstClearBonus, 0);
  assert.equal(rewardBreakdown({ ...song, autoPlay: true }).total, 0);
  assert.ok(describeReward(first).includes('첫 클리어'));
  let state = createGachaState();
  state = markFirstClear(state, 'battery:3');
  assert.deepEqual(normalizeGachaState(JSON.parse(JSON.stringify(state))).firstClears, ['battery:3']);
});

test('플레이 시간 대비 공정: 보통 난이도에서 끝까지 깬 판은 모드가 달라도 분당 보너스가 같고, 긴 모드는 첫 클리어도 크다', () => {
  const perMinute = mode => (MODE_REWARDS[mode].progress + MODE_REWARDS[mode].clear) / MODE_REWARDS[mode].minutes;
  for (const mode of ['throw', 'battery', 'defense', 'rhythm']) assert.ok(Math.abs(perMinute(mode) - 28) < 1.5, mode);
  assert.ok(firstClearScale('defense') > firstClearScale('throw') && firstClearScale('throw') > firstClearScale('battery'));
});

import { THEMES, KEY_SOUNDS, PATTERNS, REACTIVES, buyGoods, grantLegacyLed, ledOverrideOf, useGoods } from '../public/js/shop.js';
test('상점: 포인트로 사면 바로 쓰고, 모자라거나 이미 있으면 못 산다. 저장값도 검증한다', () => {
  const fresh = createGachaState();
  const goods = THEMES[1];
  assert.equal(buyGoods(fresh, goods.id).reason, 'not_enough_points');
  assert.equal(useGoods(fresh, goods.id).reason, 'not_owned');
  const bought = buyGoods(addPoints(fresh, goods.price + 7), goods.id).state;
  assert.equal(bought.points, 7);
  assert.equal(bought.shop.theme, goods.id);
  assert.equal(buyGoods({ ...bought, points: 9999 }, goods.id).reason, 'already_owned');
  assert.equal(useGoods(bought, 'theme-default').state.shop.theme, 'theme-default');
  assert.deepEqual(normalizeGachaState(JSON.parse(JSON.stringify(bought))).shop, bought.shop);
  const forged = normalizeGachaState({ shop: { goods: ['nope'], theme: 'theme-cherry', sound: 'theme-default' } });
  assert.equal(forged.shop.theme, 'theme-default');
  assert.equal(forged.shop.sound, 'sound-default');
  assert.ok([...THEMES, ...KEY_SOUNDS].every(item => item.price === 0 || item.price >= 500));
});

test('키보드를 다 모으면 포인트 뽑기를 막아 포인트를 날리지 않는다', () => {
  const state = { ...createGachaState(), owned: SKINS.map(skin => skin.id), points: 5000 };
  const result = drawWithPoints(state, 10);
  assert.equal(result.reason, 'complete');
  assert.equal(result.state.points, 5000);
});

test('화면 색: 모든 테마에서 낱말 색과 글자가 바탕 위에서 읽힌다', () => {
  const luminance = hex => [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  for (const goods of THEMES) for (const color of [goods.paper, goods.cursor, ...Object.values(goods.kinds)]) {
    assert.ok((luminance(color) + 0.05) / (luminance(goods.desk) + 0.05) >= 4.5, `${goods.name} ${color}`);
  }
});
