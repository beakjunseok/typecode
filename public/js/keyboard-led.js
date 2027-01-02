// 키보드 LED 효과 엔진(순수 계산). 화면 키보드의 키마다 매 프레임 색을 정한다.
// 평상시 무늬(AMBIENT)와 키를 누를 때 반응(REACTIVE)을 따로 고르고 겹친다.
// 색은 { h: 0~360, s: 0~100, l: 0~100, a: 0~1 }. 키 좌표는 x = 0~15(키 단위), y = 0~4(줄).

export const BOARD = Object.freeze({ width: 15, height: 4, centerX: 7.5, centerY: 2 });
const TAU = Math.PI * 2;
const RAINBOW = 'rainbow';
const FAR_HUE = 75;
const FAR_HUE_EDGE = 0.3;
// 누른 키의 빛은 평상시 빛보다 이만큼 밝다(같은 색이어도 눌린 것이 보이게)
const HIT_BRIGHTER = 16;
// 무늬와 색이 비슷하면 누른 빛을 더 밝게 한다
const SOUND_PATTERNS = new Set(['audio', 'audioPulse']);
const SOUND_BANDS = 8;
const SOUND_FALL_PER_SECOND = 2.6;
// 이보다 조용한 소리는 크게 펴지 않는다(잡음이 번쩍이지 않게)
const QUIET_PEAK = 0.2;
const PULSE_REACH = 9;
const HIT_OVER_SAME_HUE = 74;
// 어떤 반응이든 누른 키 자신은 이 시간 동안 켜진다
const PRESSED_KEY_SECONDS = 0.45;
// 치는 동안 무늬를 이만큼 어둡게 해서 누른 빛을 돋보이게 한다. 깜박이지 않게 서서히 바뀐다
const DUCK_AMOUNT = 0.6;
const DUCK_HOLD_SECONDS = 0.6;
const DUCK_IN_PER_SECOND = 9;
const DUCK_OUT_PER_SECOND = 2.2;

const clamp01 = value => Math.max(0, Math.min(1, value));
const fract = value => value - Math.floor(value);
// 키 번호·시각 칸으로 0~1 난수(같은 입력이면 같은 값 — 무작위처럼 보이지만 상태가 필요 없다)
const hash = (first, second = 0) => fract(Math.sin(first * 127.1 + second * 311.7) * 43758.5453);
// 부드러운 1차원 잡음: 정수 칸의 난수를 이어 붙인다
function smoothNoise(position, seed) {
  const cell = Math.floor(position);
  const blend = position - cell;
  const eased = blend * blend * (3 - 2 * blend);
  return hash(cell, seed) * (1 - eased) + hash(cell + 1, seed) * eased;
}

// 색 차이가 작은 팔레트(한 가지 색, 또는 색상 45° 안의 비슷한 색들)는 어두운 색과 양옆 색을 더해 넷으로 늘리고,
// 채도도 최소 80으로 올린다. 그래야 웨이브·빗방울·스펙트럼처럼 색이 흐르는 무늬를 이런 스킨에 덮어써도 움직임이 보인다
// (그대로면 모든 키가 거의 같은 색이라 '고정'과 똑같아 보였다). 결과는 팔레트마다 한 번만 만들어 둔다. O(팔레트 길이)
const FLAT_HUE = 45;
// 키캡의 이만큼이 빛과 같은 색이면 무늬가 묻힌다고 본다
const HIDDEN_SHARE = 0.18;
const expandedPalettes = new WeakMap();
const hueGap = (first, second) => {
  const gap = Math.abs(first - second) % 360;
  return gap > 180 ? 360 - gap : gap;
};
export function isFlatPalette(palette) {
  if (!Array.isArray(palette) || !palette.length) return false;
  const [first] = palette;
  return palette.every(([hue]) => hueGap(hue, first[0]) <= FLAT_HUE);
}
export function expandPalette(palette) {
  if (!isFlatPalette(palette)) return palette;
  const cached = expandedPalettes.get(palette);
  if (cached) return cached;
  const [hue, saturation, lightness] = palette[0];
  const vivid = Math.max(80, saturation);
  const expanded = Object.freeze([
    palette[0],
    [hue, vivid, Math.max(22, lightness - 30)],
    [(hue + 60) % 360, vivid, Math.min(78, lightness + 8)],
    [(hue + 290) % 360, vivid, Math.max(36, lightness - 8)]
  ]);
  expandedPalettes.set(palette, expanded);
  return expanded;
}

// 산 무늬를 입힐 때 케이스에 묻히지 않게 빛의 밝기를 옮긴다: 밝은 케이스에서는 짙고 선명하게, 어두운 케이스에서는 밝게.
// 밝은 키캡이 첫 색과 비슷하면(금색 키에 금빛) 반대색을 첫 색으로 쓴다. caps = 키캡 색 [h, s, l] 목록. O(키 수 + 팔레트 길이)
export function paletteAgainstCase(palette, caseLightness, caps = []) {
  if (!Array.isArray(palette)) return palette;
  const light = caseLightness > 45;
  const adjusted = palette.map(([hue, saturation, lightness]) => [hue, Math.max(saturation, light ? 90 : 80), light ? Math.min(lightness, 46) : Math.max(lightness, 62)]);
  const hiding = hue => caps.filter(([capHue, saturation, lightness]) => saturation > 35 && lightness > 38 && hueGap(capHue, hue) < 32).length / Math.max(1, caps.length);
  if (hiding(adjusted[0][0]) < HIDDEN_SHARE) return adjusted;
  const [hue, saturation, lightness] = adjusted[0];
  return [[(hue + 180) % 360, saturation, lightness], ...expandPalette(adjusted).slice(1)];
}

const toRgb = ({ h, s, l }) => {
  const saturation = s / 100;
  const lightness = l / 100;
  const reach = saturation * Math.min(lightness, 1 - lightness);
  const channel = offset => {
    const k = (offset + h / 30) % 12;
    return lightness - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
};
function toHsl([red, green, blue]) {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const lightness = (max + min) / 2;
  if (delta < 1e-6) return { h: 0, s: 0, l: lightness * 100 };
  const sector = max === red ? ((green - blue) / delta + 6) % 6 : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
  return { h: sector * 60, s: delta / (1 - Math.abs(2 * lightness - 1)) * 100, l: lightness * 100 };
}
// 두 빛을 실제 빛처럼 섞는다(색상환을 돌지 않아 엉뚱한 색이 끼지 않는다)
function mixLight(from, to, ratio) {
  const start = toRgb(from);
  const end = toRgb(to);
  return toHsl(start.map((value, index) => value + (end[index] - value) * ratio));
}

// 팔레트에서 위치 p(0~1, 순환)의 색. 'rainbow'면 무지개, 아니면 [h, s, l] 목록을 고리로 이어 섞는다
export function paletteColor(palette, position) {
  const p = fract(position);
  if (palette === RAINBOW || !palette?.length) return { h: p * 360, s: 95, l: 58 };
  if (palette.length === 1) return { h: palette[0][0], s: palette[0][1], l: palette[0][2] };
  const scaled = p * palette.length;
  const index = Math.floor(scaled);
  const from = palette[index];
  const to = palette[(index + 1) % palette.length];
  const blend = scaled - index;
  // 노랑·하늘처럼 먼 색끼리는 중간색(초록)이 넓게 끼지 않게 경계에서만 짧게 섞는다
  if (hueGap(from[0], to[0]) > FAR_HUE) {
    const sharp = clamp01((blend - 0.5) / FAR_HUE_EDGE + 0.5);
    return mixLight({ h: from[0], s: from[1], l: from[2] }, { h: to[0], s: to[1], l: to[2] }, sharp);
  }
  let hueDelta = to[0] - from[0];
  if (hueDelta > 180) hueDelta -= 360;
  if (hueDelta < -180) hueDelta += 360;
  return {
    h: (from[0] + hueDelta * blend + 360) % 360,
    s: from[1] + (to[1] - from[1]) * blend,
    l: from[2] + (to[2] - from[2]) * blend
  };
}

// 팔레트의 첫 색에서 끝 색까지 한 번만 지나간다(끝에서 첫 색으로 되돌아오지 않는다)
const paletteRamp = (palette, position) => {
  const count = Array.isArray(palette) ? palette.length : 0;
  return paletteColor(palette, clamp01(position) * (count > 1 ? (count - 1) / count : 0.8));
};

const polar = key => {
  const dx = key.x - BOARD.centerX;
  const dy = (key.y - BOARD.centerY) * 2.2;
  return { angle: Math.atan2(dy, dx), distance: Math.hypot(dx, dy) };
};
// 무늬의 밝은 골과 어두운 골(0~1, 한 바퀴 = 1). sharpness가 클수록 밝은 띠가 좁다
const crest = (position, sharpness = 1) => (0.5 + 0.5 * Math.cos(position * TAU)) ** sharpness;
const lit = (color, alpha = 1) => ({ ...color, a: clamp01(alpha) });
// 회전하는 빛줄기: 각도 차이가 0일 때 1, 뒤로 갈수록 꼬리처럼 어두워진다
const sweepTail = (angle, head, tail) => {
  const behind = fract((head - angle) / TAU);
  return behind < tail ? 1 - behind / tail : 0;
};

// 심장박동의 하트 모양: 줄마다 켜지는 키 가운데 좌표의 범위
const HEART_ROWS = Object.freeze([[[4.4, 6.6], [8.4, 10.6]], [[3.9, 11.1]], [[4.9, 10.1]], [[6.2, 8.8]]]);
const OUT_IN_COLOR_STEP = 0.3;

// ---------- 평상시 무늬 ----------
// 각 함수: (key, t초, env) → 색. env = { palette, bands(소리 대역 0~1 배열), level(소리 크기 0~1) }
export const AMBIENT = Object.freeze({
  off: () => ({ h: 0, s: 0, l: 0, a: 0 }),
  // 고정: 한 가지 색
  static: (key, t, env) => lit(paletteColor(env.palette, 0), 0.8),
  // 글자키·기능키 두 색. 두 색이 비슷한 키보드에서는 기능키를 반대쪽 색으로 한다
  alphaMods: (key, t, env) => {
    const letters = paletteColor(env.palette, 0);
    if (!key.mod) return lit(letters, 0.8);
    const mods = paletteColor(env.palette, 0.5);
    return lit(hueGap(letters.h, mods.h) < 70 ? { ...mods, h: (letters.h + 150) % 360, s: Math.max(80, mods.s) } : mods, 0.9);
  },
  // 위아래·좌우 그라데이션
  gradient: (key, t, env) => lit(paletteRamp(env.palette, key.y / BOARD.height), 0.8),
  gradientSide: (key, t, env) => lit(paletteRamp(env.palette, key.x / BOARD.width), 0.8),
  // 숨쉬기: 부드럽게 밝아졌다 어두워진다(4초 주기)
  breathing: (key, t, env) => lit(paletteColor(env.palette, 0), 0.12 + 0.88 * Math.sin(t * TAU / 4 / 2) ** 2),
  // 색 바뀌는 숨쉬기: 숨을 쉴 때마다 다음 색으로
  hueBreathing: (key, t, env) => {
    const breath = t / 4;
    return lit(paletteColor(env.palette, Math.floor(breath) * 0.21), 0.1 + 0.9 * Math.sin(fract(breath) * Math.PI) ** 2);
  },
  // 심장박동: 가운데 하트가 쿵-쿵 두 번 뛰고, 뛸 때마다 둘레로 빛이 번진다
  heartbeat: (key, t, env) => {
    const beat = fract(t / 1.3);
    const pulse = Math.exp(-((beat - 0.12) ** 2) / 0.004) + 0.7 * Math.exp(-((beat - 0.36) ** 2) / 0.005);
    const inHeart = (HEART_ROWS[key.y] ?? []).some(([from, to]) => key.x >= from && key.x <= to);
    if (inHeart) return lit(paletteColor(env.palette, 0), 0.5 + 0.5 * pulse);
    return lit(paletteColor(env.palette, 0), 0.03 + 0.4 * pulse * clamp01(1.1 - polar(key).distance / 9));
  },
  // 스펙트럼: 모든 키가 같은 색으로 천천히 순환
  spectrum: (key, t, env) => lit(paletteColor(env.palette, t * 0.14), 0.85),
  // 웨이브: 밝은 띠가 왼쪽에서 오른쪽 / 위에서 아래 / 대각선으로 지나간다
  wave: (key, t, env) => lit(paletteColor(env.palette, key.x / BOARD.width - t * 0.22), 0.25 + 0.75 * crest(key.x / BOARD.width - t * 0.4)),
  waveVertical: (key, t, env) => lit(paletteColor(env.palette, key.y / BOARD.height * 0.7 - t * 0.22), 0.2 + 0.8 * crest(key.y / 5 - t * 0.5)),
  waveDiagonal: (key, t, env) => lit(paletteColor(env.palette, (key.x + key.y * 2) / 22 - t * 0.2), 0.15 + 0.85 * crest((key.x + key.y * 1.6) / 6.5 - t * 0.5, 1.5)),
  // 화살표(갈매기): > 모양 띠가 옆으로 흐른다
  chevron: (key, t, env) => {
    const position = (key.x + Math.abs(key.y - BOARD.centerY) * 1.7) / 7.5 - t * 0.5;
    return lit(paletteColor(env.palette, Math.round(position) * 0.25), 0.06 + 0.94 * crest(position, 2.5));
  },
  // 안에서 밖으로: 새 색이 가운데에서 차올라 앞 색을 덮는다
  outIn: (key, t, env) => {
    const turn = t / 1.8;
    const step = Math.floor(turn);
    const edge = fract(turn) * 13 - 1.5 - polar(key).distance;
    const colorAt = index => paletteColor(env.palette, index * OUT_IN_COLOR_STEP);
    const color = mixLight(colorAt(step), colorAt(step + 1), clamp01(edge / 2.5 + 0.5));
    return lit(color, 0.55 + 0.45 * Math.max(0, 1 - Math.abs(edge) / 3));
  },
  // 연못 물결: 가운데에서 밝은 고리가 계속 번져 나간다
  pond: (key, t, env) => {
    const ring = Math.sin(polar(key).distance * 1.1 - t * 3.2);
    return lit(paletteColor(env.palette, polar(key).distance / 14), 0.15 + 0.85 * Math.max(0, ring) ** 2);
  },
  // 바람개비: 날개 세 장이 가운데를 축으로 돈다
  pinwheel: (key, t, env) => {
    const turn = polar(key).angle / TAU + t * 0.18;
    return lit(paletteColor(env.palette, turn), 0.15 + 0.85 * clamp01((crest(turn * 3) - 0.5) * 2.2 + 0.5));
  },
  // 소용돌이: 휘어진 팔 두 개가 돌면서 바깥으로 말려 나간다
  spiral: (key, t, env) => {
    const { angle, distance } = polar(key);
    return lit(paletteColor(env.palette, angle / TAU + distance * 0.09 - t * 0.2), 0.12 + 0.88 * crest(angle / TAU * 2 + distance * 0.17 - t * 0.5, 1.4));
  },
  // 등대 두 개: 반대 방향 두 빛줄기가 돈다
  dualBeacon: (key, t, env) => {
    const side = Math.cos(polar(key).angle - t * 1.4);
    return lit(paletteColor(env.palette, side > 0 ? 0 : 0.5), 0.12 + 0.88 * Math.abs(side) ** 2.5);
  },
  // 레이더: 빛줄기 하나가 꼬리를 끌며 돈다
  radar: (key, t, env) => lit(paletteColor(env.palette, 0), 0.07 + 0.93 * sweepTail(polar(key).angle + Math.PI, fract(t / 3) * TAU, 0.45) ** 1.6),
  // 스캐너: 세로 띠가 좌우로 왕복
  scanner: (key, t, env) => {
    const phase = fract(t / 2.4);
    const head = (phase < 0.5 ? phase * 2 : 2 - phase * 2) * BOARD.width;
    const gap = Math.abs(key.x - head);
    return lit(paletteColor(env.palette, 0), 0.06 + 0.94 * Math.max(0, 1 - gap / 2.6) ** 1.5);
  },
  // 혜성: 빛 한 점이 줄을 따라 지그재그로 달리며 꼬리를 남긴다
  comet: (key, t, env) => {
    const path = key.y * BOARD.width + (key.y % 2 === 0 ? key.x : BOARD.width - key.x);
    const total = BOARD.width * (BOARD.height + 1);
    const behind = fract((t * 22 - path) / total) * total;
    return lit(paletteColor(env.palette, path / total), 0.06 + 0.94 * Math.max(0, 1 - behind / 24) ** 1.3);
  },
  // 빗방울: 키마다 제멋대로 색이 바뀐다
  raindrops: (key, t, env) => {
    const slot = t / 1.6 + hash(key.index, 3);
    const mix = Math.min(1, fract(slot) * 4);
    const previous = paletteColor(env.palette, hash(key.index, Math.floor(slot) - 1));
    const next = paletteColor(env.palette, hash(key.index, Math.floor(slot)));
    return lit(paletteColor([[previous.h, previous.s, previous.l], [next.h, next.s, next.l]], mix * 0.5), 0.8);
  },
  // 별빛: 키들이 제각각 반짝인다
  starlight: (key, t, env) => {
    const twinkle = Math.max(0, Math.sin(t * (0.8 + hash(key.index, 7) * 1.6) + hash(key.index, 9) * TAU)) ** 8;
    return lit(paletteColor(env.palette, hash(key.index, 11)), 0.05 + 0.95 * twinkle);
  },
  // 문자비: 세로줄마다 빛이 위에서 아래로 떨어진다
  digitalRain: (key, t, env) => {
    const column = Math.round(key.x);
    const span = BOARD.height + 5;
    const head = fract(t * (0.25 + hash(column, 5) * 0.3) + hash(column, 6)) * span - 1;
    const above = head - key.y;
    if (above < 0 || above > 3.2) return lit(paletteColor(env.palette, 0), 0.04);
    const color = paletteColor(env.palette, 0);
    return above < 0.5 ? { h: color.h, s: 90, l: 78, a: 1 } : lit(color, 1 - above / 3.2);
  },
  // 불꽃: 아래가 뜨겁고 위로 갈수록 일렁이며 식는다
  fire: (key, t, env) => {
    const flicker = smoothNoise(t * 3.2 + key.x * 0.7, Math.round(key.x)) * 0.6 + smoothNoise(t * 6 + key.x, 40) * 0.4;
    const heat = clamp01((key.y / BOARD.height) * 0.75 + flicker * 0.7 - 0.25);
    return lit(paletteRamp(env.palette, 1 - heat), heat ** 1.3);
  },
  // 오로라: 느린 색 커튼이 일렁인다
  aurora: (key, t, env) => {
    const curtain = 0.5 + 0.5 * Math.sin(key.x * 0.45 + t * 0.5 + Math.sin(key.y * 0.9 - t * 0.3));
    return lit(paletteRamp(env.palette, curtain), 0.3 + 0.7 * curtain);
  },
  // 플라즈마: 여러 물결이 겹쳐 얼룩덜룩하게 흐른다
  plasma: (key, t, env) => {
    const value = Math.sin(key.x * 0.5 + t) + Math.sin(key.y * 1.3 - t * 0.7) + Math.sin((key.x + key.y * 2) * 0.3 + t * 0.5);
    return lit(paletteColor(env.palette, value / 6 + 0.5 + t * 0.03), 0.3 + 0.7 * crest(value / 3));
  },
  // 진자: 위 가운데에 매달린 추가 좌우로 흔들린다
  pendulum: (key, t, env) => {
    const swing = Math.sin(t * 1.9);
    const armX = BOARD.centerX + swing * (key.y + 0.6) * 1.45;
    const near = clamp01(1.5 - Math.abs(key.x - armX) / (key.y >= 3 ? 1.9 : 1.1));
    return lit(paletteColor(env.palette, near > 0.05 ? 0 : 0.5), near > 0.05 ? Math.max(0.14, near) : 0.14);
  },
  // 체크무늬가 번갈아 깜빡인다
  checker: (key, t, env) => {
    const even = (Math.round(key.x) + key.y) % 2 === 0;
    const swing = 0.5 + 0.5 * Math.sin(t * 2.2);
    return lit(paletteColor(env.palette, even ? 0 : 0.5), 0.12 + 0.88 * (even ? swing : 1 - swing));
  },
  // 소리 막대: 소리의 대역별 크기만큼 아래에서 막대가 솟고 꼭대기는 밝다. 조용하면 아래 두 줄에서 낮게 출렁인다
  audio: (key, t, env) => {
    const bands = env.bands ?? [];
    const band = bands[Math.min(bands.length - 1, Math.floor(key.x / BOARD.width * bands.length))] ?? 0;
    const column = Math.floor(key.x / BOARD.width * (bands.length || SOUND_BANDS));
    const top = Math.max(band, 0.22 + 0.16 * Math.sin(t * 2.4 + column * 0.9));
    const height = (BOARD.height - key.y + 0.5) / (BOARD.height + 1);
    const on = clamp01((top - height) * 8 + 0.6);
    const color = paletteRamp(env.palette, key.x / BOARD.width);
    const isTop = top - height < 0.2;
    return lit(isTop ? { ...color, l: Math.min(84, color.l + 16) } : color, 0.04 + 0.96 * on);
  },
  // 소리 맥박: 소리가 날 때마다 가운데에서 빛 덩어리가 커졌다 줄어든다. 조용하면 가운데만 작게 뛴다
  audioPulse: (key, t, env) => {
    const level = Math.max(env.level ?? 0, 0.12 + 0.08 * Math.sin(t * 2.4));
    const distance = polar(key).distance;
    const on = clamp01((level * PULSE_REACH - distance) * 0.9 + 0.5);
    return lit(paletteRamp(env.palette, clamp01(distance / PULSE_REACH)), 0.04 + 0.96 * on);
  }
});

// ---------- 터치 반응 ----------
// 각 항목: life 한 번 누른 효과가 남는 시간(초), color(key, hit, age, env) → 그 키에 더할 빛(없으면 null).
// hit = { x, y, index, time, ok, order }
const fade = (age, life) => Math.max(0, 1 - age / life);
const hitColor = (env, hit, shift = 0) => {
  if (hit.ok === false) return { h: 350, s: 95, l: 60 };
  const color = paletteColor(env.reactivePalette ?? env.palette, shift + hit.order * 0.13);
  return { ...color, s: Math.max(90, color.s), l: Math.min(80, color.l + HIT_BRIGHTER) };
};
const distanceTo = (key, hit) => Math.hypot(key.x - hit.x, (key.y - hit.y) * 1.6);

export const REACTIVE = Object.freeze({
  none: null,
  // 누른 키만 켜졌다 꺼진다
  simple: { life: 0.55, color: (key, hit, age, env) => key.index === hit.index ? lit(hitColor(env, hit), fade(age, 0.55)) : null },
  // 누른 키가 오래 남는다(잔광)
  afterglow: { life: 2.4, color: (key, hit, age, env) => key.index === hit.index ? lit(hitColor(env, hit), fade(age, 2.4) ** 1.5) : null },
  // 주변 키까지 번진다
  wide: {
    life: 0.7,
    color: (key, hit, age, env) => {
      const near = 1 - distanceTo(key, hit) / 2.6;
      return near > 0 ? lit(hitColor(env, hit), near * fade(age, 0.7)) : null;
    }
  },
  // 같은 줄·같은 열이 십자로 켜진다
  cross: {
    life: 0.7,
    color: (key, hit, age, env) => {
      const sameRow = key.y === hit.y;
      const sameColumn = Math.abs(key.x - hit.x) < 0.8;
      return sameRow || sameColumn ? lit(hitColor(env, hit), fade(age, 0.7)) : null;
    }
  },
  // 십자 방향으로 빛이 달려 나간다
  nexus: {
    life: 0.9,
    color: (key, hit, age, env) => {
      const sameRow = key.y === hit.y;
      const sameColumn = Math.abs(key.x - hit.x) < 0.8;
      if (!sameRow && !sameColumn) return null;
      const travelled = sameRow ? Math.abs(key.x - hit.x) : Math.abs(key.y - hit.y) * 3;
      const gap = Math.abs(travelled - age * 18);
      return gap < 2 ? lit(hitColor(env, hit), (1 - gap / 2) * fade(age, 0.9)) : null;
    }
  },
  // 물결: 누른 곳에서 고리가 퍼져 나간다
  ripple: {
    life: 1.1,
    color: (key, hit, age, env) => {
      const gap = Math.abs(distanceTo(key, hit) - age * 14);
      return gap < 1.3 ? lit(hitColor(env, hit), (1 - gap / 1.3) * fade(age, 1.1)) : null;
    }
  },
  // 무지개 물결: 고리가 퍼지면서 색이 바뀐다
  splash: {
    life: 1.2,
    color: (key, hit, age) => {
      const distance = distanceTo(key, hit);
      const gap = Math.abs(distance - age * 13);
      return gap < 1.6 ? lit(paletteColor(RAINBOW, distance / 9 + hit.order * 0.17), (1 - gap / 1.6) * fade(age, 1.2)) : null;
    }
  },
  // 충격파: 속이 찬 원이 퍼지며 사라진다
  shockwave: {
    life: 0.6,
    color: (key, hit, age, env) => distanceTo(key, hit) < age * 26 ? lit(hitColor(env, hit), fade(age, 0.6) ** 2) : null
  },
  // 줄 훑기: 누른 줄 전체로 빛이 좌우로 갈라져 달린다
  rowSweep: {
    life: 0.7,
    color: (key, hit, age, env) => {
      if (key.y !== hit.y) return null;
      const gap = Math.abs(Math.abs(key.x - hit.x) - age * 24);
      return gap < 2.2 ? lit(hitColor(env, hit), (1 - gap / 2.2) * fade(age, 0.7)) : null;
    }
  },
  // 낙하: 누른 자리에서 빛방울이 아래로 떨어진다
  drop: {
    life: 0.8,
    color: (key, hit, age, env) => {
      if (Math.abs(key.x - hit.x) > 0.8 || key.y < hit.y) return null;
      const gap = Math.abs(key.y - hit.y - age * 7);
      return gap < 1 ? lit(hitColor(env, hit), 1 - gap) : null;
    }
  },
  // 불꽃놀이: 주변 키들이 무작위로 튄다
  sparkle: {
    life: 0.8,
    color: (key, hit, age, env) => {
      const distance = distanceTo(key, hit);
      if (distance > 4.2) return null;
      const chosen = key.index === hit.index || hash(key.index, hit.order) > 0.55;
      const delay = distance * 0.05;
      return chosen && age > delay ? lit(hitColor(env, hit, hash(key.index, hit.order + 5) * 0.4), fade(age - delay, 0.6)) : null;
    }
  },
  // 블랙홀: 밝은 테두리가 누른 곳으로 빨려 들고 그 안쪽 불빛이 꺼진다
  blackhole: {
    life: 0.9,
    color: (key, hit, age, env) => {
      const rim = 1 - Math.abs(distanceTo(key, hit) - Math.max(0, 4.2 - age * 6)) / 1.1;
      if (rim > 0) return lit(hitColor(env, hit), rim * fade(age, 0.9));
      const near = 1 - distanceTo(key, hit) / 4;
      return near > 0 ? { dim: near * fade(age, 0.9) } : null;
    }
  }
});

// 열 지도·물감은 누적 상태가 필요해서 따로 다룬다
export const STATEFUL_REACTIVE = Object.freeze(['heatmap', 'paint']);
export const REACTIVE_NAMES = Object.freeze([...Object.keys(REACTIVE), ...STATEFUL_REACTIVE]);
export const AMBIENT_NAMES = Object.freeze(Object.keys(AMBIENT));

export const LED_LABELS = Object.freeze({
  off: '꺼짐', static: '고정', alphaMods: '두 색', gradient: '세로 그라데이션', gradientSide: '가로 그라데이션',
  breathing: '숨쉬기', hueBreathing: '색 바뀌는 숨쉬기', heartbeat: '심장박동', spectrum: '스펙트럼 순환',
  wave: '웨이브', waveVertical: '세로 웨이브', waveDiagonal: '대각선 웨이브', chevron: '화살표 웨이브', outIn: '안에서 밖으로',
  pond: '연못 물결', pinwheel: '바람개비', spiral: '소용돌이', dualBeacon: '쌍등대', radar: '레이더', scanner: '스캐너',
  comet: '혜성', raindrops: '빗방울', starlight: '별빛', digitalRain: '문자비', fire: '불꽃', aurora: '오로라', plasma: '플라즈마',
  pendulum: '진자', checker: '체크 점멸', audio: '소리 막대', audioPulse: '소리 맥박',
  none: '없음', simple: '누른 키', afterglow: '잔광', wide: '주변 번짐', cross: '십자', nexus: '십자 질주', ripple: '물결',
  splash: '무지개 물결', shockwave: '충격파', rowSweep: '줄 훑기', drop: '낙하', sparkle: '불꽃놀이', blackhole: '블랙홀',
  heatmap: '열 지도', paint: '물감'
});

const MAX_HITS = 14;
const HEAT_PER_HIT = 0.34;
const HEAT_SPREAD = 0.12;
const HEAT_COOLING_PER_SECOND = 0.16;

// 소리 무늬가 읽는 눈금: 소리를 대역마다 최근 평균·최고에 견줘 0~1로 편다(작은 음악도 크게 움직인다).
// 빨리 오르고 천천히 내린다. 키를 치면 그 자리 막대가 바로 솟으므로 소리를 꺼도 움직인다. O(대역 수)
function createSoundMeter() {
  const shown = new Float32Array(SOUND_BANDS);
  const mean = new Float32Array(SOUND_BANDS);
  const peak = new Float32Array(SOUND_BANDS).fill(QUIET_PEAK);
  let level = 0;

  function bump(position) {
    const center = position * SOUND_BANDS - 0.5;
    for (let band = 0; band < SOUND_BANDS; band++) shown[band] = Math.max(shown[band], 1 - Math.abs(band - center) * 0.3);
    level = 1;
  }

  function read(env, dt) {
    let total = 0;
    for (let band = 0; band < SOUND_BANDS; band++) {
      const value = clamp01(env.bands?.[band] ?? 0);
      mean[band] += (value - mean[band]) * Math.min(1, dt * 1.5);
      peak[band] = Math.max(value, QUIET_PEAK, peak[band] - dt * 0.15);
      const floor = mean[band] * 0.7;
      const target = value < 0.02 ? 0 : clamp01((value - floor) / Math.max(0.05, peak[band] - floor));
      shown[band] = Math.max(target, shown[band] - dt * SOUND_FALL_PER_SECOND);
      total += target;
    }
    level = Math.max(Math.min(1, total / SOUND_BANDS * 1.3), level - dt * SOUND_FALL_PER_SECOND);
    return { bands: shown, level };
  }

  return { bump, read };
}

// 키보드 하나의 LED 상태(누른 기록·열·물감)를 들고 매 프레임 키 색을 계산한다. O(키 수 × 남은 타격 수)
export function createLedState(keys) {
  let hits = [];
  let order = 0;
  let heat = new Float32Array(keys.length);
  let paint = new Int16Array(keys.length).fill(-1);
  let lastTime = null;
  let duck = 0;
  let meter = createSoundMeter();

  function reset() {
    hits = [];
    meter = createSoundMeter();
    duck = 0;
    heat = new Float32Array(keys.length);
    paint = new Int16Array(keys.length).fill(-1);
    lastTime = null;
  }

  // 키를 눌렀다고 알린다. ok === false면 오타(빨강)
  function hit(index, time, ok = true) {
    const key = keys[index];
    if (!key) return;
    order++;
    hits.push({ x: key.x, y: key.y, index, time, ok, order });
    if (hits.length > MAX_HITS) hits.shift();
    meter.bump(key.x / BOARD.width);
    heat[index] = Math.min(1, heat[index] + HEAT_PER_HIT);
    for (const other of keys) {
      const distance = Math.hypot(other.x - key.x, (other.y - key.y) * 1.6);
      if (other.index !== index && distance < 1.8) heat[other.index] = Math.min(1, heat[other.index] + HEAT_SPREAD);
    }
    paint[index] = paint[index] === order % 6 ? -1 : order % 6;
  }

  // led = { pattern, reactive, palette, reactivePalette, speed, strength, overridden(무늬를 덮어썼나) }. 결과를 out[키 번호]에 쓴다
  function frame(time, led, env = {}, out = []) {
    const dt = lastTime === null ? 0 : Math.max(0, Math.min(10, time - lastTime));
    lastTime = time;
    for (let index = 0; index < heat.length; index++) heat[index] = Math.max(0, heat[index] - HEAT_COOLING_PER_SECOND * dt);
    const reactive = REACTIVE[led.reactive] ?? null;
    const longest = reactive?.life ?? 0;
    hits = hits.filter(entry => time - entry.time <= Math.max(longest, 0.05));
    const typing = reactive && hits.some(entry => time - entry.time < DUCK_HOLD_SECONDS);
    duck = clamp01(duck + dt * (typing ? DUCK_IN_PER_SECOND : -DUCK_OUT_PER_SECOND));
    const ambient = AMBIENT[led.pattern] ?? AMBIENT.off;
    // 소리 무늬는 칠 때 나는 소리로 움직이므로 치는 동안에도 어둡게 하지 않는다
    const followsSound = SOUND_PATTERNS.has(led.pattern);
    const sound = followsSound ? meter.read(env, dt) : null;
    const dimming = followsSound ? 1 : 1 - DUCK_AMOUNT * duck;
    // 스킨 원래 무늬는 설계한 색 그대로, 다른 무늬를 덮어썼을 때만 비슷한 색 팔레트를 늘린다
    const scene = { palette: led.overridden ? expandPalette(led.palette) : led.palette, reactivePalette: led.reactivePalette, bands: sound?.bands, level: sound?.level };
    const speed = (led.speed ?? 1) * (1 + (env.energy ?? 0) * (led.energy ? 1.5 : 0));
    const strength = (led.strength ?? 1) * (led.energy ? 0.7 + 0.3 * (env.energy ?? 0) : 1);

    for (const key of keys) {
      const color = ambient(key, time * speed, scene);
      let { h, s, l } = color;
      let alpha = color.a * strength * dimming;
      // hit: 누른 반응의 세기(0~1). 화면에서는 키 윗면까지 이 빛으로 물들인다
      let hitLight = 0;
      if (reactive) {
        for (const entry of hits) {
          const age = time - entry.time;
          let glow = reactive.color(key, entry, age, scene);
          const own = key.index === entry.index && led.reactive !== 'blackhole' ? fade(age, PRESSED_KEY_SECONDS) : 0;
          if (own > (glow?.a ?? 0)) glow = lit(hitColor(scene, entry), own);
          if (!glow) continue;
          if (glow.dim !== undefined) {
            alpha *= 1 - clamp01(glow.dim);
          } else if (glow.a > 0.01) {
            if (entry.ok !== false && hueGap(h, glow.h) < 35 && alpha > 0.1) glow.l = Math.max(glow.l, HIT_OVER_SAME_HUE);
            hitLight = Math.max(hitLight, glow.a);
            // 누른 빛을 평상시 빛 위에 겹친다. 사라질 때 색이 툭 바뀌지 않고 스르르 돌아온다
            const total = glow.a + alpha * (1 - glow.a);
            ({ h, s, l } = mixLight({ h, s, l }, glow, glow.a / total));
            alpha = total;
          }
        }
      } else if (led.reactive === 'heatmap') {
        const warmth = heat[key.index];
        if (warmth > 0.02) {
          h = 240 - 240 * warmth;
          s = 95;
          l = 50 + warmth * 12;
          alpha = Math.max(alpha, 0.25 + 0.75 * warmth);
          hitLight = clamp01(warmth * 1.6);
        }
      } else if (led.reactive === 'paint' && paint[key.index] >= 0) {
        ({ h, s, l } = paletteColor(led.reactivePalette ?? RAINBOW, paint[key.index] / 6));
        l = Math.max(l, 68);
        alpha = Math.max(alpha, 0.9);
        hitLight = 0.8;
      }
      const target = out[key.index] ?? (out[key.index] = { h: 0, s: 0, l: 0, a: 0, hit: 0 });
      target.hit = hitLight;
      target.h = h;
      target.s = s;
      target.l = l;
      target.a = clamp01(alpha);
    }
    return out;
  }

  return { hit, frame, reset };
}
