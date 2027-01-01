// 화면 렌더링 전담. 게임 규칙은 모르고, 엔진 상태와 요약 값을 받아 그리기만 한다.
import { LANGUAGES, TOKEN_KINDS } from './tokens.js';
import { prefersReducedMotion } from './effects.js';
import { createCodeView } from './code-view.js';

export const TIER_COLORS = Object.freeze(['#36e2ff', '#ffb547', '#ff4fd8']);
const LEADING_EMOJI = /^(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}][\u{FE0F}\u{200D}]*)+\s*/u;
const CONSOLE_LINES = 6;

function element(tagName, className, text) {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function kindColor(kind) {
  return TOKEN_KINDS[kind]?.color ?? '#c9d4e0';
}

function languageLabel(languageKey) {
  return LANGUAGES[languageKey]?.label ?? languageKey;
}

export function createUi(root = document) {
  const byId = id => root.getElementById(id);
  const elements = {
    app: byId('app'), languageSelect: byId('languageSelect'), durationButtons: root.querySelectorAll('#durationGroup button'),
    soundToggle: byId('soundToggle'), bgmToggle: byId('bgmToggle'), restartButton: byId('restartButton'),
    timerFill: byId('timerFill'), timeStat: byId('timeStat'), timeLabel: byId('timeLabel'), timeValue: byId('timeValue'), wpmValue: byId('wpmValue'),
    accuracyValue: byId('accuracyValue'), comboValue: byId('comboValue'), multiplierStat: byId('multiplierStat'),
    multiplierValue: byId('multiplierValue'), scoreValue: byId('scoreValue'),
    stage: byId('stage'), arcadeStage: byId('arcadeStage'), arcadeCanvas: byId('arcadeCanvas'), arcadeTitle: byId('arcadeTitle'),
    arcadeHint: byId('arcadeHint'), arcadeOverlay: byId('arcadeOverlay'), songSelect: byId('songSelect'),
    durationGroup: byId('durationGroup'), levelSelect: byId('levelSelect'), keyboardSection: byId('keyboardSection'), keyboardToggle: byId('keyboardToggle'),
    inputBar: byId('inputBar'), inputTyped: byId('inputTyped'), inputWrong: byId('inputWrong'), inputRest: byId('inputRest'),
    inputTarget: byId('inputTarget'),
    fileName: byId('fileName'), tokenCounter: byId('tokenCounter'),
    historyView: byId('historyView'), kindLabel: byId('kindLabel'), currentView: byId('currentView'),
    comboFill: byId('comboFill'), comboHint: byId('comboHint'), queueView: byId('queueView'),
    focusOverlay: byId('focusOverlay'), hiddenInput: byId('hiddenInput'), consoleView: byId('consoleView'),
    boardTitle: byId('boardTitle'), boardBadge: byId('boardBadge'), boardBody: byId('boardBody'),
    resultModal: byId('resultModal'), resultClose: byId('resultClose'), resultTitle: byId('resultTitle'), resultSub: byId('resultSub'), resultScore: byId('resultScore'),
    resultWpm: byId('resultWpm'), resultWpmSub: byId('resultWpmSub'), resultAccuracy: byId('resultAccuracy'), resultCombo: byId('resultCombo'),
    wpmChart: byId('wpmChart'), wpmChartPeak: byId('wpmChartPeak'), weakTokens: byId('weakTokens'),
    saveForm: byId('saveForm'), saveStatus: byId('saveStatus'),
    saveButton: byId('saveButton'), retryButton: byId('retryButton'), pvpResultNote: byId('pvpResultNote'),
    batteryVariantGroup: byId('batteryVariantGroup'), batteryVariantButtons: root.querySelectorAll('[data-battery-variant]')
  };

  const codeView = createCodeView(byId('codeView'));

  // 코드 쓰기는 낱말 대신 프로그램 전체를 보여 준다
  function renderCode(engine, languageKey) {
    codeView.render(engine, languageKey);
    elements.tokenCounter.textContent = `${engine.tokenNumber} / ${engine.lines.length}줄`;
  }

  function populateLanguages(selectedKey) {
    const options = Object.entries(LANGUAGES).map(([key, language]) => {
      const option = element('option', null, language.label);
      option.value = key;
      return option;
    });
    elements.languageSelect.replaceChildren(...options);
    elements.languageSelect.value = selectedKey;
  }

  // 현재 토큰: 맞은 글자는 종류 색, 틀린 글자는 빨강, 지운 글자는 다시 기본색. O(L)
  // 방금 맞게 친 글자 하나만 톡 튀게(pop) 한다. 지울 때·토큰이 바뀔 때는 튀지 않는다
  let lastCorrectCount = 0;
  let lastTokenNumber = null;
  function renderCurrentToken(engine) {
    const { text, kind } = engine.current;
    const color = kindColor(kind);
    const states = engine.getCharacterStates();
    const aimed = engine.aimedPositions?.() ?? null;
    const correctCount = states.filter(state => state === 'correct').length;
    const sameToken = engine.tokenNumber === lastTokenNumber;
    const poppedIndex = sameToken && correctCount > lastCorrectCount ? states.lastIndexOf('correct') : -1;
    lastCorrectCount = correctCount;
    lastTokenNumber = engine.tokenNumber;
    const spans = [...text].map((character, index) => {
      const span = element('span', `ch ${states[index]}${character === ' ' ? ' space' : ''}${index === poppedIndex ? ' pop' : ''}${aimed?.has(index) ? ' aimed' : ''}`, character === ' ' ? '·' : character);
      return span;
    });
    elements.currentView.replaceChildren(...spans);
    elements.currentView.style.setProperty('--kind-color', `var(--kind-${kind}, ${color})`);
    elements.currentView.dataset.line = engine.tokenNumber;
    elements.kindLabel.textContent = TOKEN_KINDS[kind]?.label ?? kind;
  }

  // 코드 한 줄: 줄 번호와 낱말 종류 색
  function codeLine(className, token, lineNumber) {
    const line = element('span', className, token.text);
    line.dataset.line = lineNumber;
    line.style.setProperty('--kind-color', `var(--kind-${token.kind}, ${kindColor(token.kind)})`);
    return line;
  }

  function renderQueueAndHistory(engine) {
    let line = engine.tokenNumber;
    elements.queueView.replaceChildren(...engine.queue.map(token => {
      return codeLine('', token, ++line);
    }));
    elements.historyView.replaceChildren(...engine.history.map((token, index) => {
      const span = codeLine(`past ${token.clean ? 'clean' : 'dirty'}${token.skipped ? ' skipped' : ''}`, token, engine.tokenNumber - engine.history.length + index);
      if (token.skipped) span.title = 'Enter로 건너뜀';
      return span;
    }));
    elements.tokenCounter.textContent = `${engine.tokenNumber}번째 낱말`;
  }

  // 토큰이 바뀔 때만 큐·기록을 다시 그리고, 글자 입력 때는 현재 토큰만 다시 그린다.
  function renderToken(engine, { full = true, languageKey } = {}) {
    const code = engine.mode === 'code';
    elements.stage.classList.toggle('coding', code);
    byId('codeView').hidden = !code;
    if (code) {
      renderCode(engine, languageKey);
      return;
    }
    renderCurrentToken(engine);
    if (full) {
      renderQueueAndHistory(engine);
      elements.currentView.classList.remove('enter');
      void elements.currentView.offsetWidth;
      elements.currentView.classList.add('enter');
    }
  }

  // 연습 모드: 남은 시간 / 아케이드 모드: 버틴 시간 + 아이템 남은 시간을 타이머 바로 표시
  // 글자·변형이 그대로면 DOM을 건드리지 않는다(매 프레임 불리므로, 같은 값을 다시 쓰면 레이아웃·그리기가 헛돈다)
  function setText(node, value) {
    const text = String(value);
    if (node && node.textContent !== text) node.textContent = text;
  }
  function setTransform(node, value) {
    if (node && node.style.transform !== value) node.style.transform = value;
  }

  function renderStats(snapshot) {
    const tier = snapshot.tierProgress.index;
    const arcade = snapshot.elapsedSeconds !== undefined;
    const timeAttack = snapshot.mode === 'timeattack';
    const coding = snapshot.mode === 'code';
    setText(elements.timeLabel, arcade ? '버틴 시간' : coding ? '걸린 시간' : '남은 시간');
    // 시간 연장 모드는 소수 한 자리(시간이 조금씩 늘어나는 게 보이도록)
    setText(elements.timeValue, arcade ? `${Math.floor(snapshot.elapsedSeconds)}s` : coding ? Math.floor(snapshot.playSeconds)
      : timeAttack ? snapshot.remainingExact.toFixed(1) : snapshot.remainingSeconds);
    elements.timeStat.classList.toggle('low', arcade ? document.body.dataset.mode === 'throw' && snapshot.lives === 1 && snapshot.status === 'running'
      : snapshot.status === 'running' && snapshot.remainingSeconds <= 5);
    const barRatio = arcade ? (snapshot.powerSeconds ? snapshot.powerRemaining / snapshot.powerSeconds : 0) : snapshot.remainingRatio;
    setTransform(elements.timerFill, `scaleX(${Math.max(0, Math.min(1, barRatio)).toFixed(3)})`);
    setText(elements.wpmValue, snapshot.charactersPerMinute ?? snapshot.wordsPerMinute * 5);
    setText(elements.accuracyValue, `${snapshot.accuracy}%`);
    renderCombo(snapshot.combo);
    setText(elements.multiplierValue, `×${snapshot.multiplier.toFixed(1)}`);
    setText(elements.scoreValue, snapshot.score.toLocaleString());
    setTransform(elements.comboFill, `scaleX(${Number(snapshot.tierProgress.ratio).toFixed(3)})`);
    setText(elements.comboHint, snapshot.status === 'ready' ? '노란 칸의 글자를 친다' : snapshot.tierProgress.nextMultiplier
      ? `${snapshot.tierProgress.remaining}개 더 맞히면 점수 ${snapshot.tierProgress.nextMultiplier}배`
      : '점수 2배');
    setTier(tier);
  }

  function setTier(tier) {
    if (elements.stage.dataset.tier === String(tier)) return;
    elements.stage.dataset.tier = String(tier);
    elements.app.style.setProperty('--tier-color', TIER_COLORS[tier]);
  }

  function setFocusState({ focused, finished, arcade = false }) {
    elements.focusOverlay.hidden = arcade || focused || finished;
    elements.arcadeOverlay.hidden = !arcade || focused || finished;
    elements.stage.classList.toggle('focused', focused && !arcade);
    elements.arcadeStage.classList.toggle('focused', focused && arcade);
  }

  // 콘솔은 터미널처럼 글자만 보인다: 메시지 앞의 그림 문자(이모지)는 떼고 적는다
  function log(level, message) {
    const time = new Date().toTimeString().slice(0, 8);
    const text = String(message ?? '').replace(LEADING_EMOJI, '');
    elements.consoleView.appendChild(element('div', `log ${level}`, `${time} [${level.toUpperCase()}] ${text}`));
    while (elements.consoleView.children.length > CONSOLE_LINES) elements.consoleView.firstChild.remove();
  }

  // 전체 기간 순위(사람마다 최고 기록 1개). 서버 보드면 내 기록(mine)을 강조하고, 10위 밖이면 맨 아래에 따로 한 줄
  // 서버에 못 붙으면 이 기기 기록(이번 주)을 보여 준다
  function renderBoard(entries, { week, isLive, highlightId = null, modeLabel = '', mine = null, signedIn = false }) {
    // 제목은 짧게, 어떤 보드인지(모드·언어·난이도)는 아래 작은 줄에
    elements.boardTitle.replaceChildren(document.createTextNode(isLive ? '전체 순위' : '이번 주 순위'));
    if (modeLabel) elements.boardTitle.append(element('small', 'board-meta', modeLabel));
    elements.boardTitle.title = isLive ? '구글 로그인 사용자마다 최고 기록 1개 · 신기록을 세우면 바뀐다' : `${week} · 이 기기에만 저장된 기록`;
    const loadedAt = new Date();
    elements.boardBadge.textContent = isLive
      ? `${String(loadedAt.getHours()).padStart(2, '0')}:${String(loadedAt.getMinutes()).padStart(2, '0')} 기준`
      : '이 기기만';
    elements.boardBadge.className = `badge ${isLive ? 'live' : 'local'}`;
    if (!entries.length) {
      elements.boardBody.replaceChildren(element('p', 'empty', isLive
        ? (signedIn ? '아직 기록이 없다. 한 판 끝내면 첫 줄에 오른다.' : '아직 기록이 없다. 구글 로그인하고 한 판 끝내면 오른다.')
        : '이번 주 기록이 없다. 한 판 끝내면 남는다.'));
      return;
    }
    const table = element('table');
    const head = element('thead');
    const headRow = element('tr');
    // 보드는 이미 지금 언어로 걸러져 있어 언어 칸은 줄마다 같은 값이라 뺀다
    [['순위', 'rank'], ['이름'], ['타수', 'num'], ['정확도', 'num hide-mobile'], ['점수', 'num']]
      .forEach(([label, className]) => headRow.appendChild(element('th', className, label)));
    head.appendChild(headRow);
    const body = element('tbody');
    const addRow = (entry, rank, className) => {
      const row = element('tr', className);
      [
        [String(rank), 'rank'], [entry.mine ? `${entry.name} (나)` : entry.name], [entry.cpm ?? entry.wpm * 5, 'num'],
        [`${entry.accuracy}%`, 'num hide-mobile'], [Number(entry.score).toLocaleString(), 'num']
      ].forEach(([value, cellClass]) => row.appendChild(element('td', cellClass, value)));
      body.appendChild(row);
    };
    entries.forEach((entry, index) => {
      const isMe = entry.mine || (highlightId && entry.id === highlightId);
      addRow(entry, entry.rank ?? index + 1, [isMe ? 'me' : '', index === 0 ? 'rank1' : ''].join(' ').trim());
    });
    if (mine && !entries.some(entry => entry.mine)) {
      const gap = element('tr', 'mine-gap');
      const cell = element('td', '', '⋯');
      cell.colSpan = 5;
      gap.appendChild(cell);
      body.appendChild(gap);
      addRow(mine, mine.rank, 'me');
    }
    table.append(head, body);
    elements.boardBody.replaceChildren(table);
  }

  // 5초 이동 평균 WPM을 SVG 꺾은선으로. 값 n개에 대해 O(n)
  function renderWpmChart(timeline) {
    const width = 300;
    const height = 64;
    const peak = Math.max(10, ...timeline);
    const step = timeline.length > 1 ? width / (timeline.length - 1) : width;
    const points = timeline.map((value, index) => `${(index * step).toFixed(1)},${(height - (value / peak) * (height - 6) - 3).toFixed(1)}`);
    const namespace = 'http://www.w3.org/2000/svg';
    const area = document.createElementNS(namespace, 'polygon');
    area.setAttribute('points', `0,${height} ${points.join(' ')} ${width},${height}`);
    area.setAttribute('class', 'chart-area');
    const line = document.createElementNS(namespace, 'polyline');
    line.setAttribute('points', points.join(' '));
    line.setAttribute('class', 'chart-line');
    elements.wpmChart.replaceChildren(area, line);
    elements.wpmChartPeak.textContent = `최고 ${Math.max(0, ...timeline)}타`;
  }

  function renderWeakTokens(weakTokens) {
    if (!weakTokens.length) {
      elements.weakTokens.replaceChildren(element('span', 'muted', '오타 없음'));
      return;
    }
    elements.weakTokens.replaceChildren(...weakTokens.map(token => {
      const chip = element('span', 'chip', `${token.text}  ×${token.misses}`);
      return chip;
    }));
  }

  // saveable: false면 랭킹 등록 폼을 숨긴다(PvP 결과)
  // mood: 'win'이면 축하 그림, 'lose'면 좌절 그림을 결과창 위에 깐다
  function showResult(summary, { languageKey, title = '끝!', subtitle = null, saveable = true, unsavedNote = null, mood = 'win', codeOutput = null }) {
    elements.resultModal.dataset.mood = mood === 'lose' ? 'lose' : 'win';
    elements.resultModal.dataset.game = summary?.mode ?? '';
    elements.saveButton.hidden = !saveable;
    elements.saveStatus.hidden = !saveable;
    elements.pvpResultNote.hidden = saveable;
    if (!elements.pvpResultNote.dataset.defaultText) elements.pvpResultNote.dataset.defaultText = elements.pvpResultNote.textContent;
    elements.pvpResultNote.textContent = unsavedNote ?? elements.pvpResultNote.dataset.defaultText;
    elements.resultTitle.textContent = title;
    elements.resultSub.textContent = subtitle ??
      `${languageLabel(languageKey)} ${summary.durationSeconds}초. 낱말 ${summary.completedTokens}개 중 ${summary.cleanTokens}개를 안 틀리고 쳤다.`;
    elements.resultScore.textContent = summary.score.toLocaleString();
    elements.resultWpm.textContent = summary.charactersPerMinute ?? summary.wordsPerMinute * 5;
    elements.resultWpmSub.textContent = `${summary.wordsPerMinute} WPM`;
    elements.resultAccuracy.textContent = `${summary.accuracy}%`;
    elements.resultCombo.textContent = summary.maxCombo;
    renderWpmChart(summary.wordsPerMinuteTimeline.map(value => value * 5));
    byId('weakSection').hidden = codeOutput != null;
    byId('codeOutputSection').hidden = codeOutput == null;
    byId('nextPieceButton').hidden = codeOutput == null;
    byId('codeOutput').textContent = codeOutput ?? '';
    renderWeakTokens(summary.weakTokens);
    elements.saveButton.textContent = '랭킹 등록';
    elements.saveButton.disabled = summary.score <= 0;
    setSaveStatus(summary.score <= 0 ? '끝까지 친 낱말이 없다.' : '');
    elements.resultModal.hidden = false;
  }

  // 시간 연장: 타이머 칸 위로 '+1.2s'가 떠오르며 사라진다. 이전 표시가 남아 있으면 교체
  function showTimeBonus(seconds) {
    if (!(seconds > 0)) return;
    elements.timeStat.querySelector('.time-bonus')?.remove();
    const badge = element('span', 'time-bonus', `+${seconds.toFixed(1)}s`);
    elements.timeStat.appendChild(badge);
    setTimeout(() => badge.remove(), 900);
  }

  function hideResult() {
    elements.resultModal.hidden = true;
  }

  function setSaveStatus(message, tone = 'info') {
    elements.saveStatus.textContent = message;
    elements.saveStatus.className = `status ${tone}`;
  }

  function setSaveButton({ label, disabled }) {
    if (label) elements.saveButton.textContent = label;
    elements.saveButton.disabled = disabled;
  }

  // 콤보 숫자: 오를 때마다 통 튀고, 콤보가 클수록(50에서 최대) 숫자가 커지고 색이 달아오른다.
  // 5 이상에서 끊기면 금 가듯 흔들린다
  let shownCombo = 0;
  function renderCombo(combo) {
    const value = elements.comboValue;
    if (combo === shownCombo) return;
    value.textContent = combo;
    value.style.setProperty('--combo-heat', Math.min(1, combo / 50).toFixed(3));
    const className = combo > shownCombo ? 'bump' : shownCombo >= 5 ? 'broke' : null;
    shownCombo = combo;
    if (!className) return;
    value.classList.remove('bump', 'broke');
    void value.offsetWidth;
    value.classList.add(className);
  }

  // 토큰을 끝내면 그 글자들이 하나씩 위로 튀어 오르며 흩어진다(화면에 떠 있는 복제본, 끝나면 제거).
  // 깨끗하게 쳤으면 종류 색, 아니면 회색. 콤보 10마다 가운데 위로 'N COMBO' 글씨. 글자 수 L에 대해 O(L)
  function celebrateToken({ clean, combo, color }) {
    if (prefersReducedMotion()) return;
    const letters = [...elements.currentView.querySelectorAll('.ch')];
    const fragment = document.createDocumentFragment();
    letters.forEach((letter, index) => {
      const rect = letter.getBoundingClientRect();
      if (!rect.width) return;
      const flyer = element('span', 'fly-letter', letter.textContent);
      flyer.style.left = `${rect.left}px`;
      flyer.style.top = `${rect.top}px`;
      flyer.style.color = clean ? color : 'var(--ghost)';
      flyer.style.setProperty('--fly-x', `${(index - (letters.length - 1) / 2) * 6 + (Math.random() - 0.5) * 24}px`);
      flyer.style.setProperty('--fly-y', `${-60 - Math.random() * 40 - Math.min(combo, 40)}px`);
      flyer.style.setProperty('--fly-rotate', `${(Math.random() - 0.5) * 50}deg`);
      flyer.style.animationDelay = `${index * 18}ms`;
      flyer.addEventListener('animationend', () => flyer.remove(), { once: true });
      setTimeout(() => flyer.remove(), 1400);
      fragment.append(flyer);
    });
    if (clean && combo > 0 && combo % 10 === 0) {
      const rect = elements.currentView.getBoundingClientRect();
      const banner = element('div', 'combo-burst', `${combo} COMBO`);
      banner.style.left = `${rect.right - Math.min(150, rect.width * 0.22)}px`;
      banner.style.top = `${rect.top - 8}px`;
      banner.addEventListener('animationend', () => banner.remove(), { once: true });
      setTimeout(() => banner.remove(), 1600);
      fragment.append(banner);
    }
    document.body.append(fragment);
  }

  return {
    elements, populateLanguages, celebrateToken, renderToken, renderStats, setFocusState, log, renderBoard,
    codeRow: codeView.activeRow, showResult, hideResult, showTimeBonus, setSaveStatus, setSaveButton, kindColor
  };
}
