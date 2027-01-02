import { LANGUAGES } from './tokens.js';
// 친구와 하는 게임의 로비(게임 화면 위에 뜨는 패널). 화면 전환만 맡고, 연결·경기 흐름은 main.js가 정한다.
// 화면: menu(이름·방 만들기·코드로 참가) → hosting(코드·링크 공유) / joining(진행 상태) → countdown → (경기 중 숨김)
//      → rematch(경기 뒤: 한 판 더 / 나가기) / error
const VIEWS = Object.freeze(['menu', 'hosting', 'joining', 'countdown', 'rematch', 'error']);
const CODE_PATTERN = /[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g;
const LEVEL_SHORT = Object.freeze({ 1: '쉬움', 2: '보통', 3: '어려움', 4: '매우 어려움' });

// 게임마다 다른 글
const GAME_TEXTS = Object.freeze({
  battery: Object.freeze({ title: '친구와 배터리 구조 대결', rule: '3판 2선승', opponent: '상대', invite: '타자로 대결하자' }),
  throw: Object.freeze({ title: '친구와 휴대폰 던지기', rule: '둘이 나란히 앉아 책상 하나를 지킨다', opponent: '같이 할 친구', invite: '같이 로봇을 막자' })
});

export function createPvpLobby(root, { onCreate, onJoin, onCancel, onBack, onRematch, onLeave, onRefresh = () => {} }) {
  const byId = id => root.querySelector(`#${id}`);
  const elements = {
    name: byId('pvpName'), codeInput: byId('pvpCodeInput'), create: byId('pvpCreate'), join: byId('pvpJoin'),
    code: byId('pvpCode'), copy: byId('pvpCopy'), share: byId('pvpShare'), status: root.querySelectorAll('[data-pvp-status]'),
    cancel: root.querySelectorAll('[data-pvp-cancel]'), opponent: byId('pvpOpponent'), countdown: byId('pvpCountdown'),
    error: byId('pvpError'), back: byId('pvpBack'), expires: byId('pvpExpires'),
    rematch: byId('pvpRematch'), leave: byId('pvpLeave'), rematchText: byId('pvpRematchText'),
    listed: byId('pvpListed'), rooms: byId('pvpRooms'), refresh: byId('pvpRefresh')
  };
  let currentCode = '';
  let currentGame = 'battery';

  // 로비 안 클릭·입력은 게임 입력칸으로 포커스를 뺏기지 않게 여기서 멈춘다
  root.addEventListener('click', event => event.stopPropagation());
  root.addEventListener('keydown', event => event.stopPropagation());

  const name = () => elements.name.value.trim().slice(0, 16) || '익명';
  const normalizedCode = () => elements.codeInput.value.toUpperCase().replace(CODE_PATTERN, '').slice(0, 4);

  elements.codeInput.addEventListener('input', () => {
    elements.codeInput.value = normalizedCode();
    elements.join.disabled = elements.codeInput.value.length !== 4;
  });
  elements.codeInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !elements.join.disabled) elements.join.click();
  });
  elements.create.addEventListener('click', () => onCreate(name(), elements.listed?.checked !== false));
  elements.refresh?.addEventListener('click', () => onRefresh());
  elements.rooms?.addEventListener('click', event => {
    const button = event.target.closest('[data-room]');
    if (button) onJoin(button.dataset.room, name());
  });
  elements.join.addEventListener('click', () => onJoin(normalizedCode(), name()));
  elements.cancel.forEach(button => button.addEventListener('click', () => onCancel()));
  elements.back.addEventListener('click', () => onBack());
  elements.rematch.addEventListener('click', () => onRematch());
  elements.leave.addEventListener('click', () => onLeave());

  const inviteLink = () => `${location.origin}${location.pathname}?room=${currentCode}&game=${currentGame}`;
  elements.copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(inviteLink());
      elements.copy.textContent = '복사됨 ✓';
    } catch {
      elements.copy.textContent = currentCode;
    }
    setTimeout(() => { elements.copy.textContent = '링크 복사'; }, 1500);
  });
  elements.share.hidden = typeof navigator.share !== 'function';
  elements.share.addEventListener('click', () => {
    navigator.share?.({ title: `TYPE//CODE ${GAME_TEXTS[currentGame].title}`, text: `${GAME_TEXTS[currentGame].invite}. 방 코드 ${currentCode}`, url: inviteLink() }).catch(() => {});
  });

  function show(view) {
    root.hidden = false;
    for (const name of VIEWS) root.querySelector(`[data-view="${name}"]`).hidden = name !== view;
    if (view === 'menu') elements.join.disabled = normalizedCode().length !== 4;
  }

  return {
    show,
    hide() {
      root.hidden = true;
    },
    get visible() {
      return !root.hidden;
    },
    // 어느 게임의 로비인지: 제목과 규칙 글이 바뀐다
    setGame(game) {
      currentGame = GAME_TEXTS[game] ? game : 'battery';
      const texts = GAME_TEXTS[currentGame];
      byId('pvpTitle').textContent = texts.title;
      byId('pvpRule').textContent = texts.rule;
      byId('pvpWith').textContent = texts.opponent;
    },
    setName(value) {
      if (!elements.name.value) elements.name.value = value ?? '';
    },
    getName: name,
    prefillCode(code) {
      elements.codeInput.value = String(code ?? '').toUpperCase().replace(CODE_PATTERN, '').slice(0, 4);
      elements.join.disabled = elements.codeInput.value.length !== 4;
    },
    setCode(code, expiresAt) {
      currentCode = code;
      elements.code.textContent = code;
      const minutes = Math.max(1, Math.round((expiresAt - Date.now()) / 60000));
      elements.expires.textContent = `${minutes}분 동안 유효`;
    },
    // 열린 방 목록: 'loading' | 'error' | 방 배열. 방마다 이름·언어·난이도·만든 지 얼마나 됐는지와 참가 버튼
    renderRooms(state) {
      if (!elements.rooms) return;
      if (state === 'loading' && elements.rooms.childElementCount) return;
      if (!Array.isArray(state)) {
        elements.rooms.replaceChildren(roomNote(state === 'error' ? '목록을 불러오지 못했다. 새로고침 버튼을 누른다.' : '불러오는 중'));
        return;
      }
      if (!state.length) {
        elements.rooms.replaceChildren(roomNote('지금 열린 방이 없다. 방을 만들고 기다려 본다.'));
        return;
      }
      elements.rooms.replaceChildren(...state.map(roomRow));
    },
    setStatus(text) {
      elements.status.forEach(element => { element.textContent = text; });
    },
    setOpponent(opponentName) {
      elements.opponent.textContent = opponentName;
    },
    setCountdown(value) {
      elements.countdown.textContent = String(value);
      elements.countdown.classList.remove('pop');
      void elements.countdown.offsetWidth;
      elements.countdown.classList.add('pop');
    },
    // 경기 뒤 화면: 결과 문구, 버튼 글자(방장 '한 판 더' / 손님 '한 판 더 요청'), 요청을 보냈으면 버튼 잠금
    showRematch({ text, buttonLabel, waiting = false }) {
      elements.rematchText.textContent = text;
      elements.rematch.textContent = buttonLabel;
      elements.rematch.disabled = waiting;
      show('rematch');
    },
    showError(message) {
      elements.error.textContent = message;
      show('error');
    }
  };
}

function roomNote(text) {
  return Object.assign(document.createElement('li'), { className: 'pvp-room-note', textContent: text });
}

function minutesAgo(createdAt) {
  const minutes = Math.floor(Math.max(0, Date.now() - Number(createdAt || 0)) / 60000);
  return minutes < 1 ? '방금' : `${minutes}분 전`;
}

// 방 한 줄. 방장 이름은 textContent로만 넣는다(다른 사람이 정한 글자)
function roomRow(room) {
  const row = document.createElement('li');
  row.className = 'pvp-room';
  const host = Object.assign(document.createElement('b'), { textContent: String(room.hostName || '익명').slice(0, 16) });
  const detail = Object.assign(document.createElement('span'), {
    textContent: `${LANGUAGES[room.language]?.label ?? room.language} ${LEVEL_SHORT[room.level] ?? ''}  ${minutesAgo(room.createdAt)}`
  });
  const join = Object.assign(document.createElement('button'), { type: 'button', textContent: '참가' });
  join.dataset.room = String(room.code ?? '');
  join.setAttribute('aria-label', `${host.textContent}의 방에 참가`);
  row.append(host, detail, join);
  return row;
}
