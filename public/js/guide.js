// 게임 설명·튜토리얼 창: ❓ 버튼을 눌렀을 때만 연다(자동으로 뜨지 않음).
// 「튜토리얼」은 한 장씩 넘기는 단계 카드이고, 마지막 장에서 실제 낱말을 직접 쳐 본다.
// 「설명」은 목표·조작키·팁을 한눈에 보는 요약이다. 내용은 각 엔진의 규칙 상수와 맞춰 적었다.

import { GUIDE_SHOTS } from './guide-shots.js';

export const GUIDES = Object.freeze({
  practice: {
    title: '⌨ 연습',
    goal: '가운데 코드 토큰을 정확하게 친다. 시간 안에 많이 칠수록 점수가 높다.',
    steps: [
      { icon: '🖼', title: '화면 구성', text: '번호 붙은 곳을 확인한다. 목록을 가리키면 그 자리가 반짝인다.', shot: 'practice-overview' },
      { icon: '🖱', title: '시작', text: '입력 영역을 누른다. 첫 키부터 타이머가 돈다.' },
      { icon: '⌨', title: '토큰 치기', text: '큰 토큰을 그대로 친다. 다 치면 다음 토큰이 온다.', shot: 'practice-overview' },
      { icon: '🔥', title: '콤보', text: '틀리지 않고 이어 치면 콤보가 쌓인다. 10콤보 ×1.5, 30콤보 ×2.0. 오타가 나면 0이 된다.', shot: 'practice-combo' },
      { icon: '⏳', title: '시간', text: '30·60·120초나 ⏳연장을 고른다. 연장은 맞출 때마다 시간이 늘어난다(최대 30초).', shot: 'practice-overview' },
      { icon: '✍', title: '직접 쳐 보기', text: '아래 낱말을 쳐 본다.', practice: 'const' }
    ],
    keys: [['Backspace', '틀린 글자 지우기'], ['Enter', '토큰 건너뛰기(틀림 처리)'], ['Esc', '처음부터 다시']],
    tips: ['속도보다 정확도가 먼저다.', '=>, !== 같은 기호는 손가락 자리를 미리 익혀 둔다.']
  },
  throw: {
    title: '📱 휴대폰 던지기',
    goal: '로봇이 책상에 닿기 전에 휴대폰을 던져 쓰러뜨린다. 로봇 50대 뒤 보스를 쓰러뜨리면 승리다.',
    steps: [
      { icon: '🖼', title: '화면 구성', text: '로봇은 위에서 내려온다. 번호 붙은 곳을 확인한다.', shot: 'throw-overview' },
      { icon: '🎯', title: '조준', text: '로봇 발밑 낱말의 첫 글자를 치면 조준된다. 첫 글자가 같아도 다음 글자로 맞는 낱말로 바뀐다.', shot: 'throw-aim' },
      { icon: '📱', title: '발사', text: '끝까지 치면 휴대폰이 날아간다. 틀린 글자는 Backspace로 지운다.', shot: 'throw-fire' },
      { icon: '💔', title: '생명', text: '로봇이 책상에 닿으면 생명이 1 준다. 3개가 다 없어지면 끝이다.', shot: 'throw-life' },
      { icon: '🔋', title: '아이템', text: '아이템 낱말도 치면 가져간다. 🔋 건전지는 생명 회복, 💻 노트북은 여러 개씩 던진다. 등급이 높을수록 세다.', shot: 'throw-items' },
      { icon: '🤖', title: '특수 로봇', text: '거울봇: 글자가 거꾸로 보인다.\n쌍둥이: 한 번에 둘을 잡는다.\n방패 편대: 🔒방패봇부터 친다.\n카멜레온: 낱말이 바뀐다.\n분열봇: 둘로 나뉜다.', shot: 'throw-special' },
      { icon: '👾', title: '보스', text: '보스가 쏘는 패드 낱말로 막고, 보스 낱말로 맞힌다. 보스가 책상에 닿으면 바로 진다.', shot: 'throw-boss' },
      { icon: '✍', title: '직접 쳐 보기', text: '로봇 발밑 낱말이라고 생각하고 쳐 본다.', practice: 'return' }
    ],
    keys: [['첫 글자', '로봇 조준'], ['Backspace', '틀린 글자 지우기'], ['Enter', '조준 풀기'], ['Esc', '처음부터 다시']],
    tips: ['가까운 로봇부터 처리한다.', '쌍둥이는 같은 낱말이라 한 번에 둘을 잡는다.']
  },
  battery: {
    title: '🔋 배터리 구조',
    goal: '두 탑이 계속 가라앉는다. 내 탑을 8칸 채우면 구조되어 승리, 0칸이면 패배다.',
    steps: [
      { icon: '🖼', title: '화면 구성', text: '왼쪽이 내 탑, 오른쪽이 방전봇 탑이다.', shot: 'battery-overview' },
      { icon: '⚔', title: '공격', text: '방전봇 탑 꼭대기 낱말을 치면 0.5칸을 뺏어 온다. 방전봇도 똑같이 뺏어 간다.', shot: 'battery-attack' },
      { icon: '🔋', title: '아이템', text: '바다 위 아이템은 먼저 끝까지 친 쪽이 가져간다. 등급이 높을수록 효과가 크다.', shot: 'battery-items' },
      { icon: '🎲', title: '아이템 종류', text: '12종이 무작위로 뜬다. 시작 전 준비 칸에서 효과를 볼 수 있다.', shot: 'battery-prep' },
      { icon: '🤖', title: '상대 6종', text: '이기면 다음 상대로 넘어간다. 상대마다 노리는 게 다르다.', shot: 'battery-persona' },
      { icon: '🌊', title: '날씨', text: '판마다 날씨가 바뀐다. 파도는 크게 가라앉고, 폭풍은 아이템이 많다.', shot: 'battery-weather' },
      { icon: '✍', title: '직접 쳐 보기', text: '방전봇 탑 낱말이라고 생각하고 쳐 본다.', practice: 'import' }
    ],
    keys: [['첫 글자', '낱말 잡기'], ['Backspace', '틀린 글자 지우기'], ['Enter', '친 낱말 지우기'], ['Esc', '처음부터 다시']],
    tips: ['탑이 낮을 땐 짧은 아이템 낱말부터 노린다.', '테두리가 빛나는 영웅·전설 아이템은 먼저 잡는다.', '👥 PvP로 친구와 대결할 수 있다.']
  },
  rhythm: {
    title: '🎵 코딩 리듬',
    goal: '글자 노트가 박자에 맞춰 떨어진다. 판정선에 닿는 순간 그 글자를 친다.',
    steps: [
      { icon: '🖼', title: '화면 구성', text: '노트가 위에서 판정선으로 떨어진다.', shot: 'rhythm-overview' },
      { icon: '🎶', title: '곡 고르기', text: '곡과 난이도를 고르고 글자 키를 치면 시작한다.', shot: 'rhythm-select' },
      { icon: '🖐', title: '4개 레인', text: '레인은 손가락 구역이다. 왼손 바깥부터 오른손 바깥까지.', shot: 'rhythm-overview' },
      { icon: '🎯', title: '판정', text: '딱 맞으면 PERFECT, 어긋나면 GREAT·GOOD·BAD, 놓치면 MISS다.', shot: 'rhythm-judge' },
      { icon: '━', title: '롱노트', text: '꼬리 달린 노트는 꼬리 끝까지 누른 채 둔다.', shot: 'rhythm-hold' },
      { icon: '🔥', title: '피버', text: 'GOOD 이상을 이어 가면 피버가 오른다(점수 최대 +50%). BAD·MISS면 끝난다.' },
      { icon: '✍', title: '직접 쳐 보기', text: '박자를 생각하며 쳐 본다.', practice: 'beat' }
    ],
    keys: [['글자 키', '노트 치기'], ['꾹 누르기', '롱노트 유지'], ['Esc', '처음부터 다시']],
    tips: ['화면보다 박자를 믿는다.', '롱노트 중엔 다른 손으로 다음 글자를 준비한다.']
  },
  defense: {
    title: '🛡️ 컴퓨터 디펜스',
    goal: '낱말을 쳐서 코인을 벌고, 타워를 세워 25웨이브를 버틴다.',
    steps: [
      { icon: '🖼', title: '화면 구성', text: '왼쪽이 싸움터, 오른쪽이 낱말 칸, 아래가 상점이다.', shot: 'defense-overview' },
      { icon: '🪙', title: '코인 벌기', text: '낱말을 하나 칠 때마다 코인을 번다. 길수록, 콤보가 높을수록 많다.', shot: 'defense-overview' },
      { icon: '🏗', title: '타워 세우기', text: '상점에서 타워를 고르고(숫자 키) 빈 자리를 누른다. Esc로 취소한다.', shot: 'defense-build' },
      { icon: '⬆', title: '강화·수리', text: '세운 타워를 누르면 강화된다. 수리(patch)로 컴퓨터 체력을 채운다.' },
      { icon: '🛸', title: '공중 공격', text: '4웨이브부터 드론이 온다. EMP포와 요격포만 맞힌다.', shot: 'defense-air' },
      { icon: '🔱', title: '관통 레이저', text: '한 줄로 늘어선 적을 한꺼번에 꿰뚫는다. 곧은 길 끝에 세운다.' },
      { icon: '🃏', title: '카드와 보스', text: '5웨이브마다 카드 하나를 골라 강화한다. 5웨이브마다 보스가 나온다.', shot: 'defense-draft' },
      { icon: '🗺', title: '지도', text: '판마다 길이 바뀐다. 꺾이는 곳 근처가 좋은 자리다.' },
      { icon: '✍', title: '직접 쳐 보기', text: '코인 낱말이라고 생각하고 쳐 본다.', practice: 'firewall' }
    ],
    keys: [['글자', '낱말 쳐서 코인'], ['1~7', '상점 고르기'], ['1~9', '설치 자리·카드 고르기'], ['Esc', '설치 취소']],
    tips: ['초반엔 싼 방화벽으로 감속부터 건다.', '4웨이브 전에 EMP포나 요격포를 하나 둔다.']
  }
});

const STORAGE_KEY = 'typecode:guide-tab';

// 튜토리얼·설명 창. root = #guideModal. open(mode)로 그 모드 내용을 그린다
export function createGuide(root, { onOpen, onClose, sound } = {}) {
  if (!root) return { open() {}, close() {}, isOpen: () => false };
  const card = root.querySelector('.guide-card');
  const elements = {
    title: root.querySelector('#guideTitle'),
    tabs: [...root.querySelectorAll('[data-guide-tab]')],
    tutorial: root.querySelector('[data-guide-panel="tutorial"]'),
    summary: root.querySelector('[data-guide-panel="summary"]'),
    close: root.querySelector('#guideClose')
  };
  const state = { mode: null, step: 0, tab: 'tutorial', practiced: false };

  function readTab() {
    try { return localStorage.getItem(STORAGE_KEY) === 'summary' ? 'summary' : 'tutorial'; } catch { return 'tutorial'; }
  }

  // 탭 전환(튜토리얼 ↔ 설명)
  function setTab(tab) {
    state.tab = tab === 'summary' ? 'summary' : 'tutorial';
    try { localStorage.setItem(STORAGE_KEY, state.tab); } catch { /* 저장 못 해도 동작엔 지장 없음 */ }
    elements.tabs.forEach(button => button.setAttribute('aria-selected', String(button.dataset.guideTab === state.tab)));
    elements.tutorial.hidden = state.tab !== 'tutorial';
    elements.summary.hidden = state.tab !== 'summary';
    if (state.tab === 'tutorial') renderStep(); else renderSummary();
  }

  // 튜토리얼 한 장: 진행 점 + 큰 아이콘 + 설명 + (마지막 장) 직접 쳐 보기
  function renderStep() {
    const guide = GUIDES[state.mode];
    const steps = guide.steps;
    const step = steps[state.step];
    const last = state.step === steps.length - 1;
    const dots = steps.map((_, index) => `<i class="${index === state.step ? 'on' : index < state.step ? 'done' : ''}"></i>`).join('');
    elements.tutorial.innerHTML = `
      <div class="guide-dots" aria-hidden="true">${dots}</div>
      <div class="guide-step" aria-live="polite">
        ${step.shot ? '' : `<div class="guide-icon" aria-hidden="true">${step.icon}</div>`}
        <h4>${state.step + 1}. ${escapeHtml(step.title)}</h4>
        <p>${escapeHtml(step.text)}</p>
        ${step.shot ? shotMarkup(step.shot) : ''}
        ${step.practice ? practiceMarkup(step.practice) : ''}
      </div>
      <div class="guide-nav">
        <button type="button" data-guide-nav="prev" ${state.step === 0 ? 'disabled' : ''}>이전</button>
        <span>${state.step + 1} / ${steps.length}</span>
        <button type="button" class="primary" data-guide-nav="${last ? 'done' : 'next'}">${last ? '시작하러 가기' : '다음'}</button>
      </div>`;
    if (step.practice) bindPractice(step.practice);
    bindShotHighlights(elements.tutorial);
  }

  function practiceMarkup(word) {
    const letters = [...word].map(letter => `<span>${escapeHtml(letter)}</span>`).join('');
    return `<div class="guide-practice">
      <div class="guide-word" data-word>${letters}</div>
      <input class="guide-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="연습 낱말 입력" maxlength="${word.length + 4}">
      <p class="guide-feedback" data-feedback>여기에 친다</p>
    </div>`;
  }

  // 직접 쳐 보기: 맞은 글자 초록, 틀린 글자 빨강. 다 맞으면 완료 표시
  function bindPractice(word) {
    const input = elements.tutorial.querySelector('.guide-input');
    const letters = [...elements.tutorial.querySelectorAll('[data-word] span')];
    const feedback = elements.tutorial.querySelector('[data-feedback]');
    if (!input) return;
    const update = () => {
      const typed = input.value;
      let firstWrong = -1;
      letters.forEach((letter, index) => {
        const character = typed[index];
        const correct = character === word[index];
        if (character !== undefined && !correct && firstWrong < 0) firstWrong = index;
        letter.className = character === undefined ? (index === typed.length ? 'next' : '') : correct && (firstWrong < 0 || index < firstWrong) ? 'ok' : 'bad';
      });
      if (typed === word) {
        feedback.textContent = '✔ 완벽하다. 이제 시작한다.';
        feedback.className = 'guide-feedback ok';
        input.disabled = true;
        state.practiced = true;
        sound?.play?.('uiClick');
      } else if (firstWrong >= 0 || typed.length > word.length) {
        feedback.textContent = '틀린 글자가 있다. Backspace로 지운다.';
        feedback.className = 'guide-feedback bad';
      } else {
        feedback.textContent = typed.length ? `${typed.length} / ${word.length}` : '여기에 친다';
        feedback.className = 'guide-feedback';
      }
    };
    input.addEventListener('input', update);
    update();
  }

  // 설명: 목표 · 조작키 · 팁
  function renderSummary() {
    const guide = GUIDES[state.mode];
    const keys = guide.keys.map(([key, action]) => `<tr><th><kbd>${escapeHtml(key)}</kbd></th><td>${escapeHtml(action)}</td></tr>`).join('');
    const tips = guide.tips.map(tip => `<li>${escapeHtml(tip)}</li>`).join('');
    const steps = guide.steps.filter(step => !step.practice && step.title !== '화면 구성').map(step => `<li><b>${step.icon} ${escapeHtml(step.title)}</b> ${escapeHtml(step.text)}</li>`).join('');
    const overview = guide.steps.find(step => step.shot?.endsWith('-overview'))?.shot;
    elements.summary.innerHTML = `
      <h4>목표</h4><p>${escapeHtml(guide.goal)}</p>
      ${overview ? `<h4>화면 한눈에</h4>${shotMarkup(overview)}` : ''}
      <h4>규칙</h4><ul class="guide-rules">${steps}</ul>
      <h4>조작</h4><table class="guide-keys">${keys}</table>
      <h4>팁</h4><ul class="guide-tips">${tips}</ul>`;
    bindShotHighlights(elements.summary);
  }

  function open(mode) {
    if (!GUIDES[mode]) return;
    state.mode = mode;
    state.step = 0;
    state.practiced = false;
    elements.title.textContent = `${GUIDES[mode].title} 게임 방법`;
    root.hidden = false;
    setTab(readTab());
    onOpen?.();
    requestAnimationFrame(() => (card.querySelector('[data-guide-nav="next"], [data-guide-nav="done"]') ?? elements.close)?.focus({ preventScroll: true }));
  }

  function close() {
    if (root.hidden) return;
    root.hidden = true;
    onClose?.();
  }

  elements.tabs.forEach(button => button.addEventListener('click', () => setTab(button.dataset.guideTab)));
  elements.close.addEventListener('click', close);
  root.addEventListener('click', event => {
    if (event.target === root) return close();
    const nav = event.target.closest('[data-guide-nav]');
    if (!nav) return;
    const steps = GUIDES[state.mode].steps;
    if (nav.dataset.guideNav === 'prev') state.step = Math.max(0, state.step - 1);
    else if (nav.dataset.guideNav === 'next') state.step = Math.min(steps.length - 1, state.step + 1);
    else return close();
    renderStep();
    // 직접 쳐 보기 장이면 입력칸(bindPractice가 포커스), 아니면 다음 버튼에 포커스
    const input = elements.tutorial.querySelector('.guide-input');
    (input ?? elements.tutorial.querySelector('[data-guide-nav="next"], [data-guide-nav="done"]'))?.focus({ preventScroll: true });
  });
  // 창 안의 키 입력이 게임(리듬 구역 안내·Esc 재시작 등)으로 새지 않게 막는다. ←/→로 넘기기
  root.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.target.classList?.contains('guide-input') || state.tab !== 'tutorial') return;
    if (event.key === 'ArrowRight') root.querySelector('[data-guide-nav="next"]')?.click();
    if (event.key === 'ArrowLeft') root.querySelector('[data-guide-nav="prev"]')?.click();
  });

  // 포커스가 창 밖(본문 등)에 있어도 Esc로 닫히게: 캡처 단계에서 먼저 받아 게임 쪽 Esc(재시작)로 새지 않게 한다
  document.addEventListener('keydown', event => {
    if (root.hidden || event.key !== 'Escape' || root.contains(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }, true);

  return { open, close, isOpen: () => !root.hidden };
}

// 캡처 + 번호 상자 + 번호 목록. 상자 위치는 이미지 대비 %라 창 크기가 바뀌어도 맞는다
function shotMarkup(shotId) {
  const shot = GUIDE_SHOTS[shotId];
  if (!shot) return '';
  let number = 0;
  const marks = shot.marks.map((mark, index) => {
    const label = mark.label ? ++number : null;
    const style = `left:${mark.x}%;top:${mark.y}%;width:${mark.w}%;height:${mark.h}%`;
    // 가장자리에 붙은 상자는 번호를 상자 안쪽에 둔다(바깥이면 잘림)
    // 위쪽 가장자리면 번호를 상자 옆(왼쪽, 왼쪽 끝이면 오른쪽)에, 왼쪽 가장자리면 상자 안쪽에 둔다
    const inside = mark.w > 85 ? ' wide' : mark.y < 4 ? (mark.x < 4 ? ' badge-right' : ' badge-left') : mark.x < 2.5 ? ' inside' : '';
    return `<div class="guide-mark${label ? '' : ' plain'}${inside}" data-mark="${index}" style="${style}">${label ? `<b>${label}</b>` : ''}</div>`;
  }).join('');
  number = 0;
  const legend = shot.marks.map((mark, index) => mark.label ? `<li data-mark="${index}"><b>${++number}</b>${escapeHtml(mark.label)}</li>` : '').join('');
  return `<figure class="guide-shot">
      <div class="guide-shot-frame" style="aspect-ratio:${shot.width} / ${shot.height}">
        <img src="/art/guide/${shotId}.webp" alt="" loading="lazy" decoding="async" width="${shot.width}" height="${shot.height}">
        ${marks}
      </div>
      <ol class="guide-legend">${legend}</ol>
    </figure>`;
}

// 번호 목록에 마우스를 올리거나 누르면 그 상자를 강조한다
function bindShotHighlights(container) {
  container.querySelectorAll('.guide-shot').forEach(figure => {
    const toggle = (index, on) => figure.querySelectorAll(`[data-mark="${index}"]`).forEach(node => node.classList.toggle('lit', on));
    figure.querySelectorAll('.guide-legend li, .guide-mark').forEach(node => {
      node.addEventListener('mouseenter', () => toggle(node.dataset.mark, true));
      node.addEventListener('mouseleave', () => toggle(node.dataset.mark, false));
    });
  });
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}
