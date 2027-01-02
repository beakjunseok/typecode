// 스킨마다 키캡 하나하나의 색을 정하고, 도감·뽑기용 키보드 그림을 SVG로 그린다. 그림 파일을 쓰지 않는다.
// 기본은 글자키·기능키·포인트키 3색. 희귀 이상 몇몇은 실제 커스텀 키캡 세트처럼 줄·칸·글자로 배색한다.
import { KEYS, ROW_UNITS } from './keyboard-layout.js';

const parse = hex => [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16));
const format = channels => `#${channels.map(channel => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (from, to, ratio) => {
  const end = parse(to);
  return format(parse(from).map((channel, index) => channel + (end[index] - channel) * ratio));
};
const luminance = hex => {
  const [red, green, blue] = parse(hex).map(channel => (channel / 255 <= 0.03928 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const contrast = (first, second) => (Math.max(luminance(first), luminance(second)) + 0.05) / (Math.min(luminance(first), luminance(second)) + 0.05);
// 키캡 글자가 가져야 할 최소 대비
const LEGEND_CONTRAST = 4.5;
const NEXT_KEY = '#f2c55c';
const NEXT_KEY_ON_YELLOW = '#35c9ff';
// 흰색과 먹색 가운데 더 잘 읽히는 쪽
export const readableOn = background => (contrast(background, '#1d2024') >= contrast(background, '#ffffff') ? '#1d2024' : '#ffffff');

// 여러 색을 0~1 위치로 잇는다. O(1)
function blend(stops, position) {
  const at = Math.max(0, Math.min(1, position)) * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(at));
  return mix(stops[index], stops[index + 1], at - index);
}
const center = key => key.x + key.width / 2;
const byColumn = stops => key => blend(stops, center(key) / ROW_UNITS);
const byRow = colors => key => colors[key.y];
const fromCenter = stops => key => blend(stops, Math.hypot((center(key) - 7.5) / 7.5, (key.y - 2) / 2.2) / 1.3);
const byRole = colors => key => colors[key.role] ?? null;
const only = (letters, color) => key => (letters.includes(key.id) ? color : null);

// 스킨별 배색: 키 → 바탕색(null이면 기본 3색)
const SCHEMES = Object.freeze({
  'night-count': key => (key.role === 'alpha' ? null : ['#ff79c6', '#bd93f9', '#8be9fd', '#50fa7b', '#f1fa8c'][key.y]),
  'crimson-armor': key => (key.x === 0 || key.x + key.width >= ROW_UNITS ? '#b9975b' : null),
  'pudding-candy': byColumn(['#ffb3d1', '#ffe08a', '#a8ecc4', '#9ed2ff']),
  'aqua-crystal': byRow(['#e6faff', '#c3f0fc', '#97e2f6', '#67cfec', '#3eb6da']),
  'anodized-violet': only(['q', 'w', 'e', 'a', 's', 'd', 'Escape'], '#5b3e8f'),
  'synth-laser': byRow(['#25134f', '#6b1f7a', '#c22a78', '#f2643d', '#f9a72b']),
  aurora: byColumn(['#0f3d3a', '#17705a', '#25805c', '#3566a8', '#5a3f97']),
  'neon-district': byRole({ mod: '#fcee0a', accent: '#00d5e8' }),
  'abyss-glow': key => (key.id === 'Space' || key.role === 'accent' ? '#5ff3ff' : key.role === 'mod' ? '#0a2038' : '#15476b'),
  'code-rain': byRow(['#07200e', '#0c3a19', '#14602a', '#1f8f40', '#35c95f']),
  'prism-overdrive': key => blend(['#ffc4d8', '#ffe3b0', '#d6f3c0', '#b8e6f5', '#cdc6f7', '#f6c4ec'], (center(key) + key.y * 1.4) / (ROW_UNITS + 5.6)),
  'gilded-artisan': byRole({ mod: '#d4af37', accent: '#b8862b' }),
  'event-horizon': fromCenter(['#0b0713', '#2b1c52', '#8f7bd0', '#e9ddff']),
  'typecode-overclock': key => (key.role === 'alpha' && key.id !== 'Space' ? null : blend(['#22cfe6', '#7d6bff', '#ff4fc8'], center(key) / ROW_UNITS))
});

export function keyColors(skin, key) {
  const { colors } = skin;
  const base = { alpha: [colors.alphaBg, colors.alphaFg], mod: [colors.modBg, colors.modFg], accent: [colors.accentBg, colors.accentFg] }[key.role];
  const special = SCHEMES[skin.id]?.(key);
  if (special) return { background: special, legend: readableOn(special) };
  return { background: base[0], legend: readableLegend(base[0], base[1]) };
}

// LED 색 글자를 얹어도 읽히는 어두운 키캡인가
export const isDarkCap = background => luminance(background) < 0.09;

// 글자색이 키캡에 묻히면 읽힐 때까지만 밝게(또는 어둡게) 옮긴다. 원래 색감은 남는다
function readableLegend(background, legend) {
  const clear = luminance(background) > 0.2 ? '#000000' : '#ffffff';
  let color = legend;
  for (let step = 1; step <= 10 && contrast(background, color) < LEGEND_CONTRAST; step++) color = mix(legend, clear, step / 10);
  return color;
}

// 다음에 칠 키의 색: 노랑. 키캡이 노랑·금색·크림이라 묻히면 하늘색
export function nextKeyColor(skin) {
  const distance = hex => Math.hypot(...parse(hex).map((channel, index) => channel - parse(NEXT_KEY)[index]));
  return KEYS.some(key => distance(keyColors(skin, key).background) < 75) ? NEXT_KEY_ON_YELLOW : NEXT_KEY;
}

// 도감·뽑기 카드용 작은 키보드 그림(SVG 문자열). 옆벽 + 윗면 두 겹이라 화면 키보드와 같은 물건으로 보인다. O(키 수)
export function skinPicture(skin) {
  const caseColor = skin.colors.case;
  const keys = KEYS.map(key => {
    const { background } = keyColors(skin, key);
    const x = 5 + key.x * 10;
    const y = 5 + key.y * 10;
    const width = key.width * 10 - 1;
    return `<rect x="${x}" y="${y}" width="${width}" height="9" rx="1.4" fill="${mix(background, '#000000', 0.28)}"/>`
      + `<rect x="${x + 1}" y="${y + 0.5}" width="${width - 2}" height="6.6" rx="1.1" fill="${mix(background, '#ffffff', 0.06)}"/>`;
  }).join('');
  return `<svg class="skin-picture" viewBox="0 0 159 62" aria-hidden="true"><rect y="2.5" width="159" height="59.5" rx="5" fill="${mix(caseColor, '#000000', 0.35)}"/>`
    + `<rect width="159" height="59" rx="5" fill="${caseColor}"/>${keys}</svg>`;
}
