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
  const tryInput = byId('shopTry');
  let tryingSound = null;

  function wear() {
    const { shop } = getState();
    applyTheme(shop.theme);
    sound.keySound = shop.sound;
  }

  // 아직 안 산 소리도 들려준다: 그 소리로 잠깐 바꿔 한 번 친다
  function playKey(id, character) {
    if (!sound.enabled) {
      note.textContent = '소리가 꺼져 있다. 게임 화면 위쪽에서 소리를 켠다.';
      return;
    }
    const before = sound.keySound;
    sound.keySound = id;
    sound.play('key', { character });
    sound.keySound = before;
  }

  // 들어 보기: 몇 글자 들려주고, 쳐 보기 칸의 소리도 이것으로 바꾼다
  function listen(id) {
    tryingSound = id;
    [...'let key'].forEach((character, index) => setTimeout(() => playKey(id, character), index * 130));
    render();
    // 휴대폰에서는 자판이 목록을 가리므로 칸을 직접 누를 때만 연다
    if (window.matchMedia('(hover: hover)').matches) tryInput.focus({ preventScroll: true });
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
    const item = node('div', `shop-item${using ? ' using' : ''}${goods.id === tryingSound ? ' trying' : ''}`);
    const look = node('button', 'shop-look');
    look.type = 'button';
    if (goods.type === 'theme') look.append(themeSample(goods));
    look.append(node('b', '', goods.name));
    if (goods.type === 'sound') look.append(node('span', 'shop-listen', '▶ 들어 보기'));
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
    byId('shopTryName').textContent = goodsById(tryingSound)?.name ?? '';
  }

  function open() {
    note.textContent = '';
    tryInput.value = '';
    tryingSound = getState().shop.sound;
    render();
    modal.hidden = false;
    byId('shopClose').focus({ preventScroll: true });
  }

  function close() {
    if (modal.hidden) return;
    modal.hidden = true;
    wear();
  }

  tryInput.addEventListener('input', event => playKey(tryingSound, event.data?.at(-1) ?? 'g'));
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
