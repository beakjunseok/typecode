// 포인트 상점 창과 산 물건 입히기. 색은 CSS 변수로, 키 소리는 SoundEngine.keySound로 바꾼다.
import { THEMES, KEY_SOUNDS, goodsById, buyGoods, useGoods } from './shop.js';

const byId = id => document.getElementById(id);
const node = (tag, className = '', text = '') => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
};
const mix = (base, tint, percent) => `color-mix(in srgb, ${tint} ${percent}%, ${base})`;

// 화면 색 입히기: 바탕·글자색에서 나머지 회색 단계를 섞어 만든다
export function applyTheme(id) {
  const { ink, desk, paper, cursor, kinds } = goodsById(id) ?? THEMES[0];
  const colors = {
    '--ink': ink, '--desk': desk, '--paper': paper, '--cursor': cursor,
    '--line': mix(desk, paper, 7), '--raised': mix(ink, paper, 9), '--raised-hi': mix(ink, paper, 16),
    '--rule': mix(ink, paper, 20), '--rule-soft': mix(ink, paper, 9), '--fog': mix(ink, paper, 74), '--dim': mix(ink, paper, 60)
  };
  for (const [kind, color] of Object.entries(kinds)) colors[`--kind-${kind}`] = color;
  for (const [name, value] of Object.entries(colors)) document.documentElement.style.setProperty(name, value);
}

// 살 색을 작은 코드 한 줄로 보여 준다
function themeSample({ desk, kinds, paper, cursor }) {
  const sample = node('span', 'shop-sample');
  sample.style.background = desk;
  sample.style.color = paper;
  for (const [text, color] of [['let ', kinds.keyword], ['key', paper], [' = ', kinds.operator], ['42', kinds.literal]]) {
    const part = node('span', '', text);
    part.style.color = color;
    sample.append(part);
  }
  const caret = node('i');
  caret.style.background = cursor;
  sample.append(caret);
  return sample;
}

export function createShop({ getState, commit, sound }) {
  const modal = byId('shopModal');
  const lists = { theme: byId('shopThemes'), sound: byId('shopSounds') };
  const note = byId('shopNote');

  function wear() {
    const { shop } = getState();
    applyTheme(shop.theme);
    sound.keySound = shop.sound;
  }

  // 키 소리 미리 듣기: 잠깐 바꿔서 다섯 번 친다
  function listen(id) {
    [...'type!'].forEach((character, index) => setTimeout(() => {
      const before = sound.keySound;
      sound.keySound = id;
      sound.play('key', { character });
      sound.keySound = before;
    }, index * 130));
  }

  function preview(goods) {
    if (goods.type === 'sound') return listen(goods.id);
    applyTheme(goods.id);
    note.textContent = getState().shop.goods.includes(goods.id) ? '' : `${goods.name} 미리 보는 중. 창을 닫으면 돌아온다.`;
  }

  function act(goods) {
    const state = getState();
    const owned = state.shop.goods.includes(goods.id);
    const result = owned ? useGoods(state, goods.id) : buyGoods(state, goods.id);
    if (!result.ok) return;
    commit(result.state);
    note.textContent = owned ? '' : '샀다. 바로 바뀌었다.';
    wear();
    if (goods.type === 'sound') listen(goods.id);
    else sound.play('click');
    render();
  }

  function row(goods, state) {
    const owned = state.shop.goods.includes(goods.id);
    const using = state.shop[goods.type] === goods.id;
    const item = node('div', `shop-item${using ? ' using' : ''}`);
    const look = node('button', 'shop-look');
    look.type = 'button';
    if (goods.type === 'theme') look.append(themeSample(goods));
    look.append(node('b', '', goods.name));
    look.addEventListener('click', () => preview(goods));
    const action = node('button', `shop-buy${!owned && state.points >= goods.price ? ' affordable' : ''}`, using ? '쓰는 중' : owned ? '쓰기' : `${goods.price.toLocaleString('ko-KR')}P`);
    action.type = 'button';
    action.dataset.goods = goods.id;
    action.disabled = using || (!owned && state.points < goods.price);
    action.addEventListener('click', () => act(goods));
    item.append(look, action);
    return item;
  }

  function render() {
    const state = getState();
    byId('shopPoints').textContent = state.points.toLocaleString('ko-KR');
    lists.theme.replaceChildren(...THEMES.map(goods => row(goods, state)));
    lists.sound.replaceChildren(...KEY_SOUNDS.map(goods => row(goods, state)));
  }

  function open() {
    note.textContent = '';
    render();
    modal.hidden = false;
    byId('shopClose').focus({ preventScroll: true });
  }

  function close() {
    if (modal.hidden) return;
    modal.hidden = true;
    wear();
  }

  byId('shopClose').addEventListener('click', close);
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  document.addEventListener('keydown', event => {
    if (modal.hidden || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }, true);
  wear();
  return { open, close, wear, isOpen: () => !modal.hidden };
}
