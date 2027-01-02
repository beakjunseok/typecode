// 구글 로그인 · 닉네임(랭킹용 계정).
// 흐름: 서버에 로그인 상태를 묻고(/api/auth) → 로그아웃이면 구글 공식 버튼(Google Identity Services)을 그린다 →
// 버튼으로 받은 ID 토큰을 서버에 보내 HttpOnly 로그인 쿠키를 받는다 → 처음이면 닉네임을 정한다.
// 구글 스크립트는 로그인 버튼이 필요할 때만 한 번 불러온다. 로그인 쿠키는 자바스크립트로 읽지 않는다.
const GOOGLE_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const API_TIMEOUT_MS = 8000;
const NICKNAME_PATTERN_HINT = '2~12자';

async function authApi(method, body) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const response = await fetch('/api/auth', {
      method, signal: controller.signal, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(payload.message || `HTTP ${response.status}`), { status: response.status, code: payload.error });
    return payload;
  } catch (error) {
    if (error?.name === 'AbortError') throw Object.assign(new Error('서버 응답 시간 초과'), { status: 0, code: 'timeout' });
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

// 구글 스크립트를 한 번만 불러온다(실패하면 다음에 다시 시도할 수 있게 비운다)
let googleScriptPromise = null;
function loadGoogleScript() {
  if (globalThis.google?.accounts?.id) return Promise.resolve(globalThis.google);
  if (!googleScriptPromise) {
    googleScriptPromise = new Promise((resolve, reject) => {
      const script = Object.assign(document.createElement('script'), { src: GOOGLE_SCRIPT_URL, async: true, defer: true });
      script.onload = () => (globalThis.google?.accounts?.id ? resolve(globalThis.google) : reject(new Error('구글 로그인 스크립트 오류')));
      script.onerror = () => {
        googleScriptPromise = null;
        script.remove();
        reject(new Error('구글 로그인을 불러오지 못했다'));
      };
      document.head.appendChild(script);
    });
  }
  return googleScriptPromise;
}

/**
 * 계정 관리자. elements: 헤더 자리(area), 로그인 창(dialog, googleSlot, nicknameForm, nicknameInput, message, close)
 * onChange(state)는 로그인·닉네임이 바뀔 때마다 불린다.
 */
export function createAccount(elements, { onChange = () => {}, beforeLogout = async () => {}, log = () => {} } = {}) {
  const state = { ready: false, configured: false, clientId: null, loggedIn: false, nickname: null };
  let googleInitialized = false;
  let waiters = [];
  const listeners = new Set([onChange]);

  const snapshot = () => ({ ...state, canRank: state.loggedIn && Boolean(state.nickname) });
  const emit = () => {
    renderHeader();
    for (const listener of listeners) {
      try { listener(snapshot()); } catch (error) { console.error(error); }
    }
    if (state.loggedIn && state.nickname) {
      const done = waiters;
      waiters = [];
      done.forEach(resolve => resolve(true));
    }
  };

  function setMessage(text, tone = '') {
    elements.message.textContent = text;
    elements.message.className = `status ${tone}`.trim();
  }

  // 구글 버튼: 초기화는 한 번, 버튼은 자리마다 그린다
  async function renderGoogleButton(slot, { size = 'medium', text = 'signin_with' } = {}) {
    if (!slot || !state.configured) return;
    try {
      const google = await loadGoogleScript();
      if (!googleInitialized) {
        google.accounts.id.initialize({ client_id: state.clientId, callback: handleCredential, auto_select: false, cancel_on_tap_outside: true, use_fedcm_for_prompt: true });
        googleInitialized = true;
      }
      slot.replaceChildren();
      google.accounts.id.renderButton(slot, { type: 'standard', theme: 'filled_black', size, text, shape: 'pill', logo_alignment: 'left', locale: 'ko' });
    } catch (error) {
      slot.replaceChildren(Object.assign(document.createElement('span'), { className: 'account-error', textContent: error.message }));
      log('warn', `google sign-in unavailable: ${error.message}`);
    }
  }

  // 구글이 준 ID 토큰 → 서버 로그인(쿠키) → 처음이면 닉네임 정하기
  async function handleCredential(response) {
    setMessage('로그인 중…');
    try {
      const result = await authApi('POST', { action: 'login', credential: response?.credential });
      Object.assign(state, { loggedIn: true, nickname: result.nickname });
      if (result.needsNickname) {
        openDialog('nickname');
        setMessage(`랭킹 닉네임을 정한다(${NICKNAME_PATTERN_HINT}). 구글 이름·이메일은 공개되지 않는다.`);
      } else {
        closeDialog();
      }
      log('ok', `signed in${result.nickname ? ` as ${result.nickname}` : ''}`);
      emit();
    } catch (error) {
      setMessage(`[${error.status || 'NET'}] ${error.message}`, 'err');
    }
  }

  async function saveNickname(event) {
    event.preventDefault();
    const nickname = elements.nicknameInput.value.trim();
    setMessage('저장 중…');
    try {
      const result = await authApi('POST', { action: 'nickname', nickname });
      state.nickname = result.nickname;
      setMessage(result.renamed ? `닉네임을 바꾸고 기록 ${result.renamed}개에 반영했다.` : '저장했다.', 'ok');
      closeDialog();
      emit();
    } catch (error) {
      setMessage(error.message, 'err');
      elements.nicknameInput.focus();
    }
  }

  async function logout() {
    await beforeLogout();
    try {
      await authApi('POST', { action: 'logout' });
    } catch (error) {
      log('warn', `logout: ${error.message}`);
    }
    globalThis.google?.accounts?.id?.disableAutoSelect?.();
    Object.assign(state, { loggedIn: false, nickname: null });
    emit();
  }

  // view: 'login'(구글 버튼) · 'nickname'(닉네임 입력)
  function openDialog(view = state.loggedIn ? 'nickname' : 'login', reason = '') {
    elements.dialog.hidden = false;
    elements.dialog.dataset.view = view;
    elements.nicknameForm.hidden = view !== 'nickname';
    elements.googleSlot.hidden = view !== 'login';
    elements.title.textContent = view === 'login' ? '구글로 로그인' : state.nickname ? '닉네임 바꾸기' : '닉네임 정하기';
    if (view === 'login') {
      setMessage(reason || (state.configured ? '로그인하면 키보드, 포인트, 기록이 계정에 저장되고 순위에도 오른다.' : '구글 로그인이 아직 설정되지 않았다(관리자 설정 필요).'), state.configured ? '' : 'warn');
      renderGoogleButton(elements.googleSlot, { size: 'large', text: 'continue_with' });
    } else {
      elements.nicknameInput.value = state.nickname ?? '';
      if (reason) setMessage(reason);
      setTimeout(() => elements.nicknameInput.focus(), 0);
    }
  }

  function closeDialog() {
    elements.dialog.hidden = true;
  }

  // 헤더: 로그아웃이면 '로그인' 버튼, 로그인이면 닉네임 칩(누르면 닉네임 바꾸기) + 로그아웃
  function renderHeader() {
    const area = elements.area;
    if (!area) return;
    area.replaceChildren();
    if (!state.ready) return;
    if (!state.loggedIn) {
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'account-login', textContent: '구글 로그인' });
      button.title = '로그인하면 키보드와 포인트가 계정에 저장된다';
      button.addEventListener('click', () => openDialog('login'));
      area.append(button);
      return;
    }
    const chip = Object.assign(document.createElement('button'), { type: 'button', className: 'account-chip', title: '닉네임 바꾸기' });
    chip.append(Object.assign(document.createElement('span'), { className: 'account-dot', ariaHidden: 'true' }), document.createTextNode(state.nickname ?? '닉네임 정하기'));
    chip.addEventListener('click', () => openDialog('nickname'));
    const out = Object.assign(document.createElement('button'), { type: 'button', className: 'account-logout', textContent: '로그아웃' });
    out.addEventListener('click', logout);
    area.append(chip, out);
  }

  async function init() {
    elements.nicknameForm.addEventListener('submit', saveNickname);
    // 창 닫기(✕·Esc·바깥 클릭): 기다리던 등록은 '로그인 안 함'으로 끝낸다.
    // Esc는 게임 다시 시작 단축키라 여기서 멈춰 문서까지 올라가지 않게 한다
    const dismiss = () => {
      closeDialog();
      const pending = waiters;
      waiters = [];
      pending.forEach(resolve => resolve(false));
    };
    elements.close.addEventListener('click', dismiss);
    elements.dialog.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    });
    elements.dialog.addEventListener('click', event => {
      if (event.target === elements.dialog) dismiss();
    });
    try {
      const result = await authApi('GET');
      Object.assign(state, { configured: result.configured, clientId: result.clientId, loggedIn: result.loggedIn, nickname: result.nickname });
    } catch (error) {
      log('warn', `account status unavailable: ${error.message}`);
    }
    state.ready = true;
    emit();
  }

  return {
    init,
    state: snapshot,
    subscribe: listener => listeners.add(listener),
    openLogin: reason => openDialog(state.loggedIn ? 'nickname' : 'login', reason),
    // 로그인 + 닉네임이 다 될 때까지 기다린다(창을 닫으면 false). 이미 됐으면 바로 true
    ensureRanked(reason) {
      if (state.loggedIn && state.nickname) return Promise.resolve(true);
      openDialog(state.loggedIn ? 'nickname' : 'login', reason);
      return new Promise(resolve => waiters.push(resolve));
    },
    // 서버가 로그인 만료(401)·닉네임 없음(409)을 알려 주면 상태를 맞춘다
    markLoggedOut() {
      Object.assign(state, { loggedIn: false, nickname: null });
      emit();
    }
  };
}
