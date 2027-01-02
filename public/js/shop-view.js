// 포인트 상점 창과 산 물건 입히기. 색은 CSS 변수로, 키 소리는 SoundEngine.keySound로 바꾼다.
// 불빛 무늬·터치 반응은 창 안의 시험 키보드에서 사기 전에 눌러 본다. 산 것을 게임 키보드에 입히는 일은 gacha-view가 한다.
import { THEMES, KEY_SOUNDS, PATTERNS, REACTIVES, goodsById, buyGoods, useGoods } from './shop.js';
import { createKeyboard } from './keyboard.js';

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

const SHELVES = Object.freeze({ theme: THEMES, sound: KEY_SOUNDS, pattern: PATTERNS, reactive: REACTIVES });
const LED_TYPES = Object.freeze(['pattern', 'reactive']);
const DEMO_KEYS = 'type code';
const DEMO_KEY_MS = 170;
const SOUND_PATTERN_NOTES = Object.freeze({
  audio: '게임 소리와 음악에 맞춰 막대가 솟는다. 키를 쳐도 솟는다.',
  audioPulse: '게임 소리와 음악에 맞춰 가운데 빛이 커진다. 키를 쳐도 커진다.'
});

export function createShop({ getState, commit, sound, equippedSkin }) {
  const modal = byId('shopModal');
  const list = byId('shopList');
  const note = byId('shopNote');
  const tryInput = byId('shopTry');
  const trialKeyboard = createKeyboard(byId('shopBoard'), { compact: true, interactive: true });
  trialKeyboard.setAudioSource(() => sound.spectrum(8));
  let tab = 'theme';
  // 지금 체험 중인 물건(종류마다 하나). 사지 않아도 된다
  let trying = {};
  let demoTimers = [];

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
  function listen() {
    [...'let key'].forEach((character, index) => setTimeout(() => playKey(trying.sound, character), index * 130));
    // 휴대폰에서는 자판이 목록을 가리므로 칸을 직접 누를 때만 연다
    if (window.matchMedia('(hover: hover)').matches) tryInput.focus({ preventScroll: true });
  }

  // 시험 키보드를 친다: 지금 쓰는 키 소리도 같이 난다
  function pressTrial(character) {
    trialKeyboard.press(character, true);
    if (sound.enabled) sound.play('key', { character });
  }

  function stopDemo() {
    demoTimers.forEach(clearTimeout);
    demoTimers = [];
  }

  // 고른 무늬·반응을 시험 키보드에 입히고, 터치 반응이면 몇 글자 저절로 쳐서 보여 준다
  function showLed({ demo }) {
    stopDemo();
    const mode = type => goodsById(trying[type])?.mode ?? null;
    // 소리 무늬는 소리가 나야 보이므로 체험할 때 키 소리도 낸다
    const sounds = tab === 'pattern' && Boolean(SOUND_PATTERN_NOTES[mode('pattern')]);
    trialKeyboard.setSkin(equippedSkin(), { pattern: mode('pattern'), reactive: mode('reactive') });
    if (demo || sounds) demoTimers = [...(sounds ? DEMO_KEYS.repeat(3) : DEMO_KEYS)].map((character, index) => setTimeout(() => (sounds ? pressTrial(character) : trialKeyboard.press(character, true)), 250 + index * DEMO_KEY_MS));
  }

  function preview(goods) {
    trying[goods.type] = goods.id;
    if (goods.type === 'theme') applyTheme(goods.id);
    render();
    if (goods.type === 'sound') listen();
    else if (LED_TYPES.includes(goods.type)) showLed({ demo: goods.type === 'reactive' });
    note.textContent = goods.type === 'sound' || getState().shop.goods.includes(goods.id) ? '' : `${goods.name} 체험 중. 창을 닫으면 돌아온다.`;
  }

  function act(goods) {
    const state = getState();
    const owned = state.shop.goods.includes(goods.id);
    const result = owned ? useGoods(state, goods.id) : buyGoods(state, goods.id);
    if (!result.ok) return;
    commit(result.state);
    wear();
    if (goods.type !== 'sound') sound.play('click');
    preview(goods);
    note.textContent = owned ? '' : `${goods.name} 샀다. 바로 바뀌었다.`;
  }

  function row(goods, state) {
    const owned = state.shop.goods.includes(goods.id);
    const using = state.shop[goods.type] === goods.id;
    const item = node('div', `shop-item${using ? ' using' : ''}${goods.type !== 'theme' && goods.id === trying[goods.type] ? ' trying' : ''}`);
    const look = node('button', 'shop-look');
    look.type = 'button';
    look.dataset.look = goods.id;
    if (goods.type === 'theme') look.append(themeSample(goods));
    look.append(node('b', '', goods.name));
    if (goods.type !== 'theme') look.append(node('span', 'shop-listen', goods.type === 'sound' ? '▶ 들어 보기' : '▶ 체험'));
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
    const scrolled = list.scrollTop;
    list.replaceChildren(...SHELVES[tab].map(goods => row(goods, state)));
    list.scrollTop = scrolled;
    byId('shopTryName').textContent = goodsById(trying.sound)?.name ?? '';
    const soundNote = SOUND_PATTERN_NOTES[goodsById(trying.pattern)?.mode];
    byId('shopTrialText').textContent = tab === 'pattern' && soundNote ? soundNote : `${goodsById(trying.pattern)?.name} 무늬 + ${goodsById(trying.reactive)?.name} 반응. 키를 누르거나 쳐 본다.`
      .replace('키보드 기본 무늬', '기본 무늬').replace('키보드 기본 반응', '기본 반응');
  }

  function openTab(name) {
    tab = SHELVES[name] ? name : 'theme';
    for (const button of byId('shopTabs').children) {
      const active = button.dataset.shopTab === tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    }
    byId('shopTrial').hidden = !LED_TYPES.includes(tab);
    byId('shopTryRow').hidden = tab !== 'sound';
    note.textContent = '';
    list.scrollTop = 0;
    render();
    stopDemo();
    if (LED_TYPES.includes(tab)) showLed({ demo: tab === 'reactive' });
  }

  function open(name = tab) {
    const { shop } = getState();
    trying = { theme: shop.theme, sound: shop.sound, pattern: shop.pattern, reactive: shop.reactive };
    tryInput.value = '';
    modal.hidden = false;
    openTab(name);
    byId('shopClose').focus({ preventScroll: true });
  }

  function close() {
    if (modal.hidden) return;
    modal.hidden = true;
    stopDemo();
    wear();
  }

  tryInput.addEventListener('input', event => playKey(trying.sound, event.data?.at(-1) ?? 'g'));
  byId('shopTabs').addEventListener('click', event => {
    const button = event.target.closest('[data-shop-tab]');
    if (button) openTab(button.dataset.shopTab);
  });
  byId('shopBoard').addEventListener('pointerdown', event => {
    if (event.target.closest('.key') && sound.enabled) sound.play('key', { character: 'a' });
  });
  byId('shopClose').addEventListener('click', close);
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  document.addEventListener('keydown', event => {
    if (modal.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    // 무늬·반응 칸에서는 진짜 키보드를 쳐도 시험 키보드가 반응한다. Enter·Space는 단추를 누르는 키라 그대로 둔다
    if (!LED_TYPES.includes(tab) || event.ctrlKey || event.metaKey || event.altKey || event.key === ' ') return;
    if (event.key.length !== 1 && event.key !== 'Backspace') return;
    event.preventDefault();
    event.stopPropagation();
    stopDemo();
    pressTrial(event.key);
  }, true);
  wear();
  return { open, close, wear, isOpen: () => !modal.hidden };
}
