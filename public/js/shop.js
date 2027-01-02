// 포인트 상점: 화면 색, 키 소리, 키보드 불빛 무늬, 터치 반응. 뽑기와 달리 고른 것을 정해진 값에 산다.
// 산 물건은 뽑기 저장값(gacha.js의 state)에 포인트와 함께 둔다. 이 파일은 DOM을 모르는 순수 함수라 테스트로 검증한다.
import { AMBIENT_NAMES, REACTIVE_NAMES, LED_LABELS } from './keyboard-led.js';

const theme = (id, name, price, ink, desk, paper, cursor, kinds) => Object.freeze({
  id: `theme-${id}`, type: 'theme', name, price, ink, desk, paper, cursor,
  // 낱말 종류별 색: keyword, type, builtin, operator, literal, decorator, directive 순서
  kinds: Object.freeze(Object.fromEntries(['keyword', 'type', 'builtin', 'operator', 'literal', 'decorator', 'directive'].map((kind, index) => [kind, kinds[index]])))
});

export const THEMES = Object.freeze([
  theme('default', '기본', 0, '#2b2d30', '#1e1f22', '#e3e5e9', '#f2c55c', ['#c792ea', '#7fdbca', '#82aaff', '#ffcb6b', '#f78c6c', '#ff79c6', '#c3e88d']),
  theme('midnight', '한밤', 500, '#1b2236', '#111626', '#dfe6f5', '#7cc7ff', ['#8fb4ff', '#6fe0d2', '#b7a5ff', '#9fd3ff', '#ffc08a', '#ff9ec4', '#a8e6a1']),
  theme('forest', '숲', 500, '#24302a', '#18211c', '#e4ece2', '#d9e36b', ['#9bd17b', '#6fcfae', '#d6c56f', '#f0a868', '#e88f7a', '#c7a6e0', '#8fc7d9']),
  theme('coffee', '커피', 800, '#352b26', '#251d19', '#f0e4d8', '#ffb45e', ['#e8a06a', '#d9c08a', '#c9b79f', '#f2cf7a', '#e38670', '#d99ab0', '#a9c48a']),
  theme('deepsea', '깊은 바다', 800, '#15323c', '#0d222a', '#dcf0f2', '#ffd166', ['#5fd3e6', '#8be8c0', '#7fb2ff', '#ffe08a', '#ff9f80', '#f5a3d0', '#b6e36f']),
  theme('grape', '포도', 1000, '#32273f', '#221a2d', '#eee4f6', '#ffd75e', ['#c79bff', '#8fd8ff', '#ff9bd2', '#ffd08a', '#ff8fa0', '#9ff0d0', '#d4e27a']),
  theme('cherry', '체리', 1000, '#3a2329', '#28171c', '#f8e4e6', '#ffe08a', ['#ff8c9c', '#ffc2a0', '#ffa3d1', '#ffdf8f', '#f2b8ff', '#a6e3d0', '#c9e08c']),
  theme('terminal', '옛날 모니터', 1500, '#101a12', '#070d08', '#b9f5c0', '#d8ff6a', ['#5ef27a', '#8ff7a4', '#3fd65f', '#c8ff8a', '#a2e86b', '#7dffc4', '#4ee39a'])
]);

const keySound = (id, name, price) => Object.freeze({ id: `sound-${id}`, type: 'sound', name, price });
export const KEY_SOUNDS = Object.freeze([
  keySound('default', '찰칵', 0),
  keySound('drop', '물방울', 600),
  keySound('wood', '나무', 800),
  keySound('pixel', '오락실', 1000),
  keySound('typewriter', '타자기', 1500)
]);

// 불빛 무늬와 터치 반응. '키보드 기본'은 끼운 키보드가 원래 가진 것을 쓴다
const LED_PRICES = Object.freeze({
  pattern: {
    0: ['off'], 300: ['static', 'alphaMods', 'gradient', 'gradientSide', 'breathing'],
    600: ['hueBreathing', 'heartbeat', 'spectrum', 'wave', 'waveVertical', 'waveDiagonal', 'chevron', 'pendulum', 'checker', 'outIn'],
    1000: ['pond', 'pinwheel', 'spiral', 'dualBeacon', 'radar', 'scanner', 'comet', 'raindrops', 'starlight'],
    1500: ['digitalRain', 'fire', 'aurora', 'plasma', 'audio', 'audioPulse']
  },
  reactive: {
    0: ['none'], 300: ['simple', 'afterglow'], 600: ['wide', 'cross', 'rowSweep', 'drop'],
    1000: ['nexus', 'ripple', 'shockwave', 'paint'], 1500: ['splash', 'sparkle', 'blackhole', 'heatmap']
  }
});
function ledGoods(type, names) {
  const priceOf = new Map(Object.entries(LED_PRICES[type]).flatMap(([price, list]) => list.map(name => [name, Number(price)])));
  const sorted = names.filter(name => priceOf.has(name)).sort((first, second) => priceOf.get(first) - priceOf.get(second));
  return Object.freeze([
    Object.freeze({ id: `${type}-skin`, type, mode: null, name: '키보드 기본', price: 0 }),
    ...sorted.map(name => Object.freeze({ id: `${type}-${name}`, type, mode: name, name: LED_LABELS[name], price: priceOf.get(name) }))
  ]);
}
export const PATTERNS = ledGoods('pattern', AMBIENT_NAMES);
export const REACTIVES = ledGoods('reactive', REACTIVE_NAMES);

const GOODS = new Map([...THEMES, ...KEY_SOUNDS, ...PATTERNS, ...REACTIVES].map(goods => [goods.id, goods]));
const DEFAULTS = Object.freeze({ theme: 'theme-default', sound: 'sound-default', pattern: 'pattern-skin', reactive: 'reactive-skin' });
const FREE_IDS = [...GOODS.values()].filter(goods => goods.price === 0).map(goods => goods.id);
export const goodsById = id => GOODS.get(id) ?? null;
export const freshShop = () => ({ goods: [...FREE_IDS], ...DEFAULTS });

// 저장값 검사: 없는 물건·안 산 물건을 쓰고 있으면 기본으로 돌린다
export function normalizeShop(saved) {
  const goods = [...new Set([...FREE_IDS, ...(Array.isArray(saved?.goods) ? saved.goods.filter(id => GOODS.has(id)) : [])])];
  const using = type => (goods.includes(saved?.[type]) && GOODS.get(saved[type]).type === type ? saved[type] : freshShop()[type]);
  return { goods, ...Object.fromEntries(Object.keys(DEFAULTS).map(type => [type, using(type)])) };
}

// 산다. 사면 바로 쓴다. state = 뽑기 저장값({ points, shop, ... })
export function buyGoods(state, id) {
  const goods = GOODS.get(id);
  if (!goods) return { ok: false, reason: 'unknown', state };
  if (state.shop.goods.includes(id)) return { ok: false, reason: 'already_owned', state };
  if (state.points < goods.price) return { ok: false, reason: 'not_enough_points', state };
  const shop = { ...state.shop, goods: [...state.shop.goods, id], [goods.type]: id };
  return { ok: true, state: { ...state, points: state.points - goods.price, shop } };
}

export function useGoods(state, id) {
  const goods = GOODS.get(id);
  if (!goods || !state.shop.goods.includes(id)) return { ok: false, reason: 'not_owned', state };
  return { ok: true, state: { ...state, shop: { ...state.shop, [goods.type]: id } } };
}

// 지금 쓰는 무늬·반응. 둘 다 '키보드 기본'이면 null
export function ledOverrideOf(shop) {
  const pattern = GOODS.get(shop?.pattern)?.mode ?? null;
  const reactive = GOODS.get(shop?.reactive)?.mode ?? null;
  return pattern || reactive ? { pattern, reactive } : null;
}

// 상점이 생기기 전에 골라 둔 무늬·반응은 산 것으로 쳐 준다
export function grantLegacyLed(state, legacy) {
  const ids = ['pattern', 'reactive'].filter(type => legacy?.[type] && GOODS.has(`${type}-${legacy[type]}`)).map(type => [type, `${type}-${legacy[type]}`]);
  if (!ids.length) return state;
  return { ...state, shop: { ...state.shop, goods: [...new Set([...state.shop.goods, ...ids.map(([, id]) => id)])], ...Object.fromEntries(ids) } };
}
