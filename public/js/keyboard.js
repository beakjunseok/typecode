// 화면 키보드: 다음에 칠 키(주황 점)와 필요한 Shift(반대 손), 손가락 구역, 누름 피드백을 보여준다.
// 스킨(키캡 3단 배색·케이스·소재)과 LED(평상시 무늬 + 터치 반응)를 입힐 수 있다. 코드 토큰은 ASCII라 US ANSI 배열을 쓴다.
import { KEYS as LAYOUT_KEYS, LAYOUT } from './keyboard-layout.js';
import { isDarkCap, keyColors, mix, nextKeyColor } from './skin-paint.js';
import { createLedState, paletteAgainstCase } from './keyboard-led.js';
import { getSkin, hexToHsl, MATERIALS } from './keyboard-skins.js';

const FINGERS = Object.freeze({
  LP: { label: '왼손 새끼', hand: 'left', color: '#ff5c8a' },
  LR: { label: '왼손 약지', hand: 'left', color: '#ffb547' },
  LM: { label: '왼손 중지', hand: 'left', color: '#c3e88d' },
  LI: { label: '왼손 검지', hand: 'left', color: '#36e2ff' },
  RI: { label: '오른손 검지', hand: 'right', color: '#36e2ff' },
  RM: { label: '오른손 중지', hand: 'right', color: '#c3e88d' },
  RR: { label: '오른손 약지', hand: 'right', color: '#ffb547' },
  RP: { label: '오른손 새끼', hand: 'right', color: '#ff5c8a' },
  TH: { label: '엄지', hand: 'both', color: '#c792ea' }
});

const DISPLAY_NAMES = { Backspace: '←', Tab: 'Tab', Caps: 'Caps', Enter: 'Enter', ShiftLeft: 'Shift', ShiftRight: 'Shift', Space: '', CtrlLeft: 'Ctrl', CtrlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', MetaLeft: 'Win', MetaRight: 'Fn', Menu: 'Menu' };
const HOME_KEYS = new Set(['f', 'j']);
const PRESS_FLASH_MS = 160;
// 산 무늬가 키 윗면을 물들이는 정도(누른 반응보다 훨씬 옅게)
const PATTERN_WASH = 0.45;

// 글자 → {keyId, shift} 조회표. O(키 수)로 한 번 만든다.
function buildCharacterMap() {
  const map = new Map();
  for (const row of LAYOUT) {
    for (const [base, shifted, finger] of row) {
      if (base.length === 1) {
        map.set(base, { keyId: base, shift: false, finger });
        if (shifted) map.set(shifted, { keyId: base, shift: true, finger });
      }
    }
  }
  map.set(' ', { keyId: 'Space', shift: false, finger: 'TH' });
  return map;
}

const CHARACTER_MAP = buildCharacterMap();

export function describeKey(character) {
  if (character === 'Backspace') return { keyId: 'Backspace', shift: false, finger: 'RP' };
  return CHARACTER_MAP.get(character) ?? null;
}

// 오른손 키의 대문자·기호는 왼쪽 Shift, 왼손 키는 오른쪽 Shift (반대 손 원칙)
export function shiftKeyFor(finger) {
  return FINGERS[finger]?.hand === 'left' ? 'ShiftRight' : 'ShiftLeft';
}

const ACCENT_KEYS = new Set(['Enter', 'Backspace']);
const LED_FRAME_MS = 1000 / 40;
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const ledCss = color => `hsl(${color.h.toFixed(0)} ${color.s.toFixed(0)}% ${color.l.toFixed(0)}%)`;

// options.compact: 미리보기용 작은 키보드(손가락 힌트 없음) / options.interactive: 키를 누르면(클릭·탭) LED 반응
export function createKeyboard(container, { compact = false, interactive = false } = {}) {
  if (!container) return createNullKeyboard();
  const keyElements = new Map();
  const ledKeys = [];
  const keyFacts = new Map();
  let nextKeyIds = [];
  let offset = 0;

  const board = document.createElement('div');
  board.className = `keyboard${compact ? ' compact' : ''}`;
  LAYOUT.forEach((row, rowIndex) => {
    const rowElement = document.createElement('div');
    rowElement.className = 'kb-row';
    offset = 0;
    for (const [base, shifted, finger, width = 1] of row) {
      const key = document.createElement('div');
      const role = ACCENT_KEYS.has(base) ? ' accent' : base.length > 1 && base !== 'Space' ? ' mod' : '';
      key.className = `key${base.length > 1 ? ' wide' : ''}${role}${HOME_KEYS.has(base) ? ' bump' : ''}`;
      key.dataset.key = base;
      key.dataset.finger = finger;
      key.style.setProperty('--w', width);
      key.style.setProperty('--finger', FINGERS[finger].color);
      key.title = FINGERS[finger].label;
      const glow = document.createElement('span');
      glow.className = 'glow';
      const zone = document.createElement('span');
      zone.className = 'zone';
      const legend = document.createElement('span');
      legend.className = 'legend';
      if (shifted && base.length === 1 && shifted.toLowerCase() !== base) {
        const top = document.createElement('span');
        top.className = 'shifted';
        top.textContent = shifted;
        legend.appendChild(top);
      }
      const main = document.createElement('span');
      main.className = 'base';
      main.textContent = DISPLAY_NAMES[base] ?? (base.length === 1 && /[a-z]/.test(base) ? base.toUpperCase() : base);
      legend.appendChild(main);
      key.append(glow, zone, legend);
      rowElement.appendChild(key);
      keyElements.set(base, key);
      // LED 좌표: 키 가운데의 가로 위치(키 단위)와 줄 번호
      key.ledIndex = ledKeys.length;
      ledKeys.push({ index: ledKeys.length, x: offset + width / 2, y: rowIndex, mod: base.length > 1, element: key });
      keyFacts.set(base, { id: base, x: offset, y: rowIndex, width, role: role.trim() || 'alpha' });
      offset += width;
    }
    board.appendChild(rowElement);
  });
  const fingerHint = document.createElement('div');
  fingerHint.className = 'kb-hint';
  container.replaceChildren(...(compact ? [board] : [board, fingerHint]));

  // ---------- 스킨·LED ----------
  const led = createLedState(ledKeys);
  const colors = [];
  let ledConfig = getSkin(null).led;
  let ledGlow = 1;
  let shine = false;
  let energy = 0;
  let audioSource = null;
  let frameId = 0;
  let lastFrameAt = 0;
  const clock = () => (globalThis.performance?.now() ?? Date.now()) / 1000;

  // 마지막으로 쓴 값을 항목(키)마다 기억해 두고 바뀐 것만 쓴다. O(1)
  function setIfChanged(target, name, value) {
    target.lastLed ??= {};
    if (target.lastLed[name] === value) return;
    target.lastLed[name] = value;
    target.element.style.setProperty(name, value);
  }

  function paintLeds(time) {
    const audio = ledConfig.pattern.startsWith('audio') ? audioSource?.() : null;
    led.frame(time, ledConfig, { bands: audio?.bands, level: audio?.level, energy }, colors);
    // 값이 그대로인 CSS 변수는 다시 쓰지 않는다(쓸 때마다 그 키의 스타일 계산·다시 그리기가 일어난다)
    for (const key of ledKeys) {
      const color = colors[key.index];
      setIfChanged(key, '--led', ledCss(color));
      setIfChanged(key, '--led-a', (color.a * ledGlow).toFixed(2));
      // 산 무늬는 키 윗면도 옅게 물들여 어느 키보드에서나 보이게 한다
      const wash = ledConfig.overridden ? color.a * PATTERN_WASH : 0;
      setIfChanged(key, '--led-hit', Math.max(color.hit, wash).toFixed(2));
      if (shine && key.darkCap) setIfChanged(key, '--led-text', ledCss({ ...color, l: Math.max(color.l, 72) }));
    }
  }

  function loop(timestamp) {
    frameId = 0;
    if (!board.isConnected || container.hidden) return;
    if (timestamp - lastFrameAt >= LED_FRAME_MS) {
      lastFrameAt = timestamp;
      paintLeds(reducedMotion() ? 0 : clock());
    }
    frameId = globalThis.requestAnimationFrame?.(loop) ?? 0;
  }

  function startLeds() {
    if (frameId || !globalThis.requestAnimationFrame) {
      if (!globalThis.requestAnimationFrame) paintLeds(0);
      return;
    }
    frameId = globalThis.requestAnimationFrame(loop);
  }

  // 키캡마다 바탕(윗면)·옆벽·글자색을 넣는다. 배색 규칙은 skin-paint.js. O(키 수)
  function paintKeycaps(skin) {
    for (const [keyId, element] of keyElements) {
      const { background, legend } = keyColors(skin, keyFacts.get(keyId));
      element.style.setProperty('--cap', background);
      element.style.setProperty('--cap-side', mix(background, '#000000', 0.3));
      element.style.setProperty('--legend', legend);
      // 글자가 비치는 소재라도 어두운 키캡에서만 글자를 LED 색으로 물들인다(밝은 키캡에서는 안 읽힌다)
      const darkCap = isDarkCap(background);
      element.classList.toggle('dark-cap', darkCap);
      ledKeys[element.ledIndex].darkCap = darkCap;
    }
  }

  // 스킨(아이디 또는 스킨 객체)을 입힌다. override = { pattern, reactive } 로 LED만 바꿀 수 있다
  function setSkin(skinOrId, override = null) {
    const skin = typeof skinOrId === 'string' || !skinOrId ? getSkin(skinOrId) : skinOrId;
    const material = MATERIALS[skin.material] ?? MATERIALS.pbt;
    board.style.setProperty('--case', skin.colors.case);
    board.style.setProperty('--case-side', mix(skin.colors.case, '#000000', 0.35));
    board.style.setProperty('--next', nextKeyColor(skin));
    board.dataset.material = skin.material;
    board.dataset.skin = skin.id;
    board.toggleAttribute('data-underglow', Boolean(skin.underglow));
    const [hue, saturation, lightness] = skin.led.palette === 'rainbow' ? [265, 90, 72] : skin.led.palette[0];
    board.style.setProperty('--underglow', `hsl(${hue} ${saturation}% ${lightness}%)`);
    paintKeycaps(skin);
    // 무늬를 직접 골랐으면(덮어쓰기) 약하게 빛나는 소재에서도 무늬가 보이게 최소 0.8
    ledGlow = override?.pattern ? Math.max(0.8, material.glow) : material.glow;
    shine = Boolean(material.shine);
    board.classList.toggle('shine', shine);
    const caps = LAYOUT_KEYS.map(key => hexToHsl(keyColors(skin, key).background));
    const overridden = Boolean(override?.pattern && override.pattern !== skin.led.pattern);
    ledConfig = {
      ...skin.led,
      ...(overridden ? { palette: paletteAgainstCase(skin.led.palette, hexToHsl(skin.colors.case)[2], caps) } : {}),
      ...(override?.pattern ? { pattern: override.pattern } : {}),
      ...(override?.reactive ? { reactive: override.reactive } : {}),
      overridden
    };
    board.dataset.reactive = ledConfig.reactive;
    led.reset();
    paintLeds(clock());
    startLeds();
  }

  function flashLed(keyId, correct) {
    const key = keyElements.get(keyId);
    if (key) led.hit(key.ledIndex, clock(), correct);
  }

  if (interactive) {
    board.addEventListener('pointerdown', event => {
      const key = event.target.closest?.('.key');
      if (!key) return;
      flashLed(key.dataset.key, true);
      key.classList.remove('pressed-ok');
      void key.offsetWidth;
      key.classList.add('pressed-ok');
      setTimeout(() => key.classList.remove('pressed-ok'), PRESS_FLASH_MS);
    });
  }

  // 다음에 칠 글자 표시. null이면 표시 없음. 'Backspace'면 지우기 키.
  function setNext(character) {
    for (const keyId of nextKeyIds) keyElements.get(keyId)?.classList.remove('next', 'next-shift');
    nextKeyIds = [];
    const info = character == null ? null : describeKey(character);
    if (!info) {
      fingerHint.textContent = '';
      return;
    }
    keyElements.get(info.keyId)?.classList.add('next');
    nextKeyIds.push(info.keyId);
    let hint = `${FINGERS[info.finger].label}`;
    if (info.shift) {
      const shiftId = shiftKeyFor(info.finger);
      keyElements.get(shiftId)?.classList.add('next-shift');
      nextKeyIds.push(shiftId);
      hint += ` + ${shiftId === 'ShiftLeft' ? '왼쪽' : '오른쪽'} Shift`;
    }
    fingerHint.textContent = character === 'Backspace' ? '← 키로 틀린 글자를 지운다' : hint;
    fingerHint.style.setProperty('--finger', FINGERS[info.finger].color);
  }

  // 실제로 친 글자를 잠깐 초록(맞음)/빨강(틀림)으로 번쩍이고 LED 터치 반응을 일으킨다
  function press(character, correct) {
    const info = character === 'Enter' ? { keyId: 'Enter', shift: false } : describeKey(character);
    if (!info) return;
    const targets = [info.keyId];
    if (info.shift) targets.push(shiftKeyFor(info.finger));
    flashLed(info.keyId, correct);
    for (const keyId of targets) {
      const key = keyElements.get(keyId);
      if (!key) continue;
      key.classList.remove('pressed-ok', 'pressed-bad');
      void key.offsetWidth;
      key.classList.add(correct ? 'pressed-ok' : 'pressed-bad');
      clearTimeout(key.pressTimer);
      key.pressTimer = setTimeout(() => key.classList.remove('pressed-ok', 'pressed-bad'), PRESS_FLASH_MS);
    }
  }

  // 손가락 묶음(리듬 레인) 하나를 통째로 번쩍인다: 리듬 모드에서 아무 키나 누르면 그 키가 속한 1/4 구역이 빛난다. O(키 수)
  const ZONE_FLASH_MS = 450;
  function flashZone(fingers, color) {
    const wanted = new Set(fingers);
    for (const key of keyElements.values()) {
      if (!wanted.has(key.dataset.finger)) continue;
      key.style.setProperty('--zone-color', color);
      key.classList.remove('zone-flash');
      void key.offsetWidth;
      key.classList.add('zone-flash');
      clearTimeout(key.zoneTimer);
      key.zoneTimer = setTimeout(() => key.classList.remove('zone-flash'), ZONE_FLASH_MS);
    }
  }

  // 키보드를 구역별로 계속 칠해 둔다(리듬 시작 전 4등분 안내). zones: [{ fingers, color }] 또는 null(끔).
  // 같은 값이면 아무것도 하지 않는다(매 프레임 불려도 비용 없음). O(키 수)
  let steadyZones = null;
  function showZones(zones) {
    if (steadyZones === zones) return;
    steadyZones = zones;
    const colorOf = new Map();
    for (const zone of zones ?? []) for (const finger of zone.fingers) colorOf.set(finger, zone.color);
    for (const key of keyElements.values()) {
      const color = colorOf.get(key.dataset.finger);
      key.classList.toggle('zone-steady', Boolean(color));
      if (color) key.style.setProperty('--zone-color', color);
    }
  }

  function setVisible(visible) {
    container.hidden = !visible;
    if (visible) startLeds();
  }

  // 0~1: 콤보 등. 'energy' LED(전설)는 이 값만큼 빨라지고 밝아진다
  const setEnergy = value => { energy = Math.max(0, Math.min(1, Number(value) || 0)); };
  // () => { bands: number[0~1], level: 0~1 } — 소리 반응 LED가 읽는다
  const setAudioSource = source => { audioSource = typeof source === 'function' ? source : null; };

  setSkin(null);
  return { setNext, press, flashZone, showZones, setVisible, setSkin, setEnergy, setAudioSource, element: board };
}

function createNullKeyboard() {
  return { setNext() {}, press() {}, flashZone() {}, showZones() {}, setVisible() {}, setSkin() {}, setEnergy() {}, setAudioSource() {}, element: null };
}
