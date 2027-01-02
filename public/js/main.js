// 진입점: 모드(연습 · 휴대폰 던지기 · 에러 구조 SOS · 리듬)를 고르고, 엔진 이벤트를 화면·효과음·키보드·서버 호출에 연결한다.
import { TypingEngine, DURATIONS, getTierIndex } from './engine.js';
import { TimeAttackEngine, TIME_ATTACK_RULES } from './time-attack-engine.js';
import { DrillEngine } from './drill-engine.js';
import { CodeEngine } from './code-engine.js';
import { CODE_PIECES, CODE_PROBLEMS } from './code-pieces.js';
import { skinPicture } from './skin-paint.js';
import { addRun, applySamples, challengeGhost, createRecorder, ghostKey, normalizeProfile, weakPairs } from './skill-profile.js';
import { createHandModal, renderDrillTargets, renderHandSection, renderRace } from './skill-view.js';
import { LANGUAGES, getTokenPool } from './tokens.js';
import { ThrowEngine, ROBOT_TYPES, BOSS_SKILLS, FORMATIONS } from './throw-engine.js';
import { BatteryEngine, BATTERY_ITEMS, itemEffectText } from './battery-engine.js';
import { ITEM_RARITIES, RARITY_ORDER } from './item-rarity.js';
import { PERSONAS, PERSONA_ORDER, WEATHERS, BASE_ITEM, ITEM_LOOKS, mirrorProfile, pickWeather } from './battery-modes.js';
import { BatteryPvpHostEngine, BatteryPvpGuestEngine, PVP_RULES, PVP_PROTOCOL_VERSION } from './battery-pvp.js';
import { ThrowCoopHostEngine, ThrowCoopGuestEngine } from './throw-coop.js';
import { hostRoom, joinRoom, listRooms, closeRoom } from './pvp-connection.js';
import { createPvpLobby } from './pvp-lobby.js';
import { DIFFICULTY_LEVELS } from './target-game.js';
import { ThrowRenderer } from './throw-view.js';
import { BatteryRenderer } from './battery-view.js';
import { RhythmEngine, normalizeRhythmOptions, RHYTHM_LANES, RHYTHM_RULES, RHYTHM_GAUGES, laneOfCharacter, lampOrder } from './rhythm-engine.js';
import { RhythmRenderer } from './rhythm-view.js';
import { RhythmMusic, midiToFrequency, createPreview } from './rhythm-music.js';
import { RHYTHM_DIFFICULTIES, DIFFICULTY_ORDER, SONG_BY_ID, DEFAULT_SONG_ID, getSong } from './rhythm-songs.js';
import { renderSongSelect, stepSong, stepDifficulty, stepSpeed, LAMP_LABELS, lampOfRecord } from './song-select.js';
import { createInputDiffer, INPUT_SENTINEL, createShiftTracker } from './input.js';
import { SoundEngine } from './audio.js';
import { BgmEngine } from './bgm.js';
import { emitSparks, pulseClass } from './effects.js';
import { createKeyboard } from './keyboard.js';
import { createKeyboardCollection } from './gacha-view.js';
import { EARNING } from './gacha.js';
import { DefenseEngine, DEFENSE_RULES, TOWER_TYPES, ATTACK_TYPES } from './defense-engine.js';
import { cardById, CARD_RARITIES as CARD_RARITY_ORDER } from './defense-cards.js';
import { DefenseRenderer } from './defense-view.js';
import { rewardBreakdown, DIFFICULTY_NAMES } from './rewards.js';
import { requestSession, submitScore, submitBalanceReport, fetchBoard, localBoard, preferences } from './api.js';
import { createAccount } from './account.js';
import { createCoach, coachDone } from './coach.js';
import { COACH_MODES, COACH_SCRIPTS } from './coach-scripts.js';
import { beginRectFrame, setFirstLetterHint, screenRect } from './game-view.js';
import { buildReport } from './balance-report.js';
import { createUi, TIER_COLORS } from './ui.js';
import { getWeekLabel } from './week.js';
import { createShop } from './shop-view.js';
import { createGuide, GUIDES } from './guide.js';
import { barZoom, designZoom, playFrame } from './play-frame.js';
import { createPauseClock } from './pause-clock.js';
import { createCloudSave } from './cloud-save.js';
import { LEVEL_SPEEDS, levelForSpeed, suggestedLevel } from './suggested-level.js';

const TICK_INTERVAL_MS = 100;
const NARROW_WIDTH = 520;
const IME_WARNING_INTERVAL_MS = 4000;

const MODE_CONFIG = Object.freeze({
  practice: { label: '타자 연습', arcade: false },
  throw: {
    label: '휴대폰 던지기', arcade: true, title: 'phone-throw.exe', resultTitle: 'GAME OVER',
    hint: '로봇 발밑 낱말을 끝까지 치면 휴대폰이 날아간다.', Renderer: ThrowRenderer,
    // 좁은 세로 화면: 레인 3개, 토큰 14자 이하(라벨이 열 너비를 넘지 않게)
    createEngine: options => new ThrowEngine({
      ...options, lanes: options.narrow ? 3 : 4, maxTokenLength: options.narrow ? 14 : 22, specials: true
    })
  },
  battery: {
    label: '배터리 구조', arcade: true, title: 'battery-rescue.sh', resultTitle: 'BATTERY REPORT',
    hint: '셀 낱말로 내 탑을 채운다.', Renderer: BatteryRenderer,
    createEngine: options => new BatteryEngine({ ...options, maxTokenLength: options.narrow ? 14 : 18, ...batteryMatchOptions() })
  },
  defense: {
    label: '컴퓨터 디펜스', arcade: true, title: 'firewall.sys', resultTitle: 'SYSTEM HACKED',
    hint: '낱말로 코인을 벌어 타워를 세운다.', Renderer: DefenseRenderer,
    createEngine: options => new DefenseEngine({ ...options, maxTokenLength: options.narrow ? 12 : 16, randomMap: true, cards: true })
  },
  rhythm: {
    label: '코딩 리듬', arcade: true, title: 'beat-compiler.wav', resultTitle: 'STAGE CLEAR',
    hint: '떨어지는 글자가 판정선에 닿을 때 친다.', Renderer: RhythmRenderer,
    // 오디오 시계로 박자를 맞춘다(소리를 꺼 두면 성능 시계)
    createEngine: options => new RhythmEngine({ ...options, getAudioContext: () => sound.context })
  }
});

// 연습 모드의 세부 방식: 고정 제한 시간(30·60·120초) 또는 시간 연장(⏳). 랭킹은 따로 집계한다
const PRACTICE_VARIANTS = Object.freeze(['timed', 'timeattack', 'drill', 'code']);
const BOARD_LABELS = Object.freeze({ practice: '연습', timeattack: '버티기', throw: '휴대폰 던지기', battery: '배터리 구조', rhythm: '코딩 리듬', defense: '컴퓨터 디펜스' });

const ui = createUi(document);
// 따라 하기 튜토리얼: 처음 하는 게임에서 판을 멈추고 지금 화면의 진짜 낱말·버튼을 비춘다(모드마다 한 번)
const coach = createCoach(ui.elements.arcadeStage, {
  setHold: on => run.engine?.setCoachHold?.(on),
  refocus: () => ui.elements.hiddenInput.focus({ preventScroll: true }),
  onFinish: (mode, skipped) => {
    ui.log('sys', skipped ? '튜토리얼을 껐다. 처음 화면의 튜토리얼에서 다시 켠다.' : '튜토리얼 끝.');
    updateCoachReplay();
  }
});

// 시작 화면의 '따라 하기 다시 켜기' 버튼: 이 모드를 이미 끝냈을 때만
function updateCoachReplay() {
  const button = document.getElementById('coachReplay');
  if (button) button.hidden = !isArcade() || isPvp() || !coachDone(settings.mode);
}

// 캔버스 위 위치(캔버스 기준 CSS px) → 게임 화면(stage) 기준 좌표
function stageRectFromCanvas(rect) {
  if (!rect) return null;
  const stage = ui.elements.arcadeStage.getBoundingClientRect();
  const canvas = ui.elements.arcadeCanvas.getBoundingClientRect();
  const { clientLeft, clientTop } = ui.elements.arcadeStage;
  return { left: rect.left + canvas.left - stage.left - clientLeft, top: rect.top + canvas.top - stage.top - clientTop, width: rect.width, height: rect.height };
}

const COACH_ELEMENTS = { dock: () => ui.elements.inputBar, 'song-start': () => document.querySelector('#songSelect:not([hidden]) .song-start') };
function coachContext() {
  const engine = run.engine;
  const element = name => {
    const node = COACH_ELEMENTS[name]?.();
    return node && !node.hidden && node.offsetParent !== null ? node : null;
  };
  return {
    engine,
    focused: ui.elements.arcadeOverlay.hidden,
    targets: () => (engine?.targetables?.() ?? []).slice().sort((first, second) => engine.targetPriority(first) - engine.targetPriority(second)),
    rect: key => stageRectFromCanvas(screenRect(key)),
    has: name => Boolean(element(name)),
    elementRect: name => {
      const node = element(name);
      if (!node) return null;
      const stage = ui.elements.arcadeStage.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      const { clientLeft, clientTop } = ui.elements.arcadeStage;
      return { element: true, left: box.left - stage.left - clientLeft, top: box.top - stage.top - clientTop, width: box.width, height: box.height };
    }
  };
}

// 방금 받은 순위표는 잠깐 다시 쓴다(난이도를 이리저리 바꿔 볼 때 서버를 매번 부르지 않게)
const BOARD_CACHE_MS = 30000;
const boardCache = new Map();

// 랭킹 계정(구글 로그인 · 닉네임). 로그인 상태가 바뀌면 순위표를 다시 받고(내 기록 강조),
// 끝난 판의 결과창이 열려 있고 아직 등록 전이면 그 기록을 바로 등록한다
const account = createAccount({
  area: document.getElementById('accountArea'),
  dialog: document.getElementById('accountModal'),
  title: document.getElementById('accountTitle'),
  message: document.getElementById('accountMessage'),
  googleSlot: document.getElementById('googleSlot'),
  nicknameForm: document.getElementById('nicknameForm'),
  nicknameInput: document.getElementById('nicknameInput'),
  close: document.getElementById('accountClose')
}, {
  log: (level, message) => ui.log(level, message),
  beforeLogout: () => cloudSave.sync(),
  onChange: state => {
    if (!state.ready) return;
    if (state.loggedIn) cloudSave.start();
    else cloudSave.stop();
    boardCache.clear();
    refreshBoard();
    const waitingResult = run.engine?.status === 'finished' && !ui.elements.resultModal.hidden && !run.submitted && !run.submitting;
    if (state.canRank && waitingResult) handleSave(null, { auto: true });
  }
});
const sound = new SoundEngine();
const bgm = new BgmEngine(sound);
const rhythmMusic = new RhythmMusic(sound);
const songPreview = createPreview(sound);
const keyboard = createKeyboard(ui.elements.keyboardSection);
keyboard.setAudioSource(() => sound.spectrum(8));
const renderers = {};
const savedMode = preferences.get('mode', 'practice') === 'rescue' ? 'battery' : preferences.get('mode', 'practice');
const settings = {
  mode: MODE_CONFIG[savedMode] ? savedMode : 'practice',
  languageKey: LANGUAGES[preferences.get('lang', 'javascript')] ? preferences.get('lang', 'javascript') : 'javascript',
  durationSeconds: DURATIONS.includes(preferences.get('duration', 60)) ? preferences.get('duration', 60) : 60,
  codePiece: preferences.get('codePiece', 'stars'),
  enlarged: preferences.get('enlarged', false) === true,
  practiceVariant: PRACTICE_VARIANTS.includes(preferences.get('practiceVariant', 'timed')) ? preferences.get('practiceVariant', 'timed') : 'timed',
  // 직접 고른 적이 없으면 연습 타수에 맞춘다(처음이면 쉬움)
  level: DIFFICULTY_LEVELS[preferences.get('level', null)] ? Number(preferences.get('level', null)) : suggestedLevel(preferences.get('skill', null)?.runs),
  batteryVariant: preferences.get('batteryVariant', 'ai') === 'pvp' ? 'pvp' : 'ai',
  throwVariant: preferences.get('throwVariant', 'ai') === 'pvp' ? 'pvp' : 'ai',
  keyboardVisible: preferences.get('keyboard', true) !== false,
  // 게임(휴대폰 던지기·배터리 구조) 화면의 키보드는 기본으로 숨긴다
  keyboardInGame: preferences.get('keyboardGame', false) === true,
  // 리듬은 누를 때 키보드 4구역이 빛나므로 기본으로 보인다(따로 기억)
  keyboardInRhythm: preferences.get('keyboardRhythm', true) !== false,
  // 리듬 모드: 고른 곡과 난이도
  rhythmSong: SONG_BY_ID.has(preferences.get('rhythmSong', DEFAULT_SONG_ID)) ? preferences.get('rhythmSong', DEFAULT_SONG_ID) : DEFAULT_SONG_ID,
  rhythmDifficulty: RHYTHM_DIFFICULTIES[preferences.get('rhythmDifficulty', 'easy')] ? preferences.get('rhythmDifficulty', 'easy') : 'easy',
  // 리듬 옵션(속도·오프셋·모드). 지난 판 평균 타이밍(ms)은 오프셋 추천에 쓴다
  rhythmOptions: normalizeRhythmOptions(preferences.get('rhythmOptions', null)),
  rhythmLastDeltaMs: Number.isFinite(preferences.get('rhythmLastDelta', null)) ? preferences.get('rhythmLastDelta', null) : null
};
const run = { engine: null, generation: 0, sessionPromise: null, submitted: false, submitting: false, tickId: null, frameId: null, highlightId: null, lastTier: 0, powerActive: false, lastImeWarning: 0 };
const clock = createPauseClock();
const now = clock.now;
const modeConfig = () => MODE_CONFIG[settings.mode];
const isArcade = () => modeConfig().arcade;
const isTimeAttack = () => settings.mode === 'practice' && settings.practiceVariant === 'timeattack';
const isDrill = () => settings.mode === 'practice' && settings.practiceVariant === 'drill';
const isCoding = () => settings.mode === 'practice' && settings.practiceVariant === 'code';
// 서버·로컬 랭킹에서 쓰는 모드 이름(연습의 시간 연장은 'timeattack')
const boardMode = () => (isTimeAttack() ? 'timeattack' : settings.mode);
// 휴대폰 던지기·배터리 구조는 난이도마다 랭킹이 따로다(그 외 모드는 null)
const LEVELED_BOARDS = Object.freeze(['throw', 'battery', 'defense']);
// 이번 판 난이도(세션에 서명되는 값)
const playLevel = (mode = boardMode()) => (LEVELED_BOARDS.includes(mode) ? settings.level : null);
// 순위표는 지금 고른 난이도의 것을 보여 준다. 리듬은 난이도 이름을 1~4로 바꾼다
const boardLevel = (mode = boardMode()) => (mode === 'rhythm' ? DIFFICULTY_ORDER.indexOf(settings.rhythmDifficulty) + 1 : playLevel(mode));
// 이번 판을 랭킹에 올릴 수 있는가
const isRankedRun = () => !isDrill() && !isCoding();
const unrankedNote = () => (isDrill() ? '훈련은 순위에 올리지 않는다.' : '코드 쓰기는 순위에 올리지 않는다.');
// 랭킹은 언어마다 따로다: 제목에 언어도 붙인다
const boardLabel = (mode = boardMode(), level = boardLevel(mode), language = settings.languageKey) => {
  const head = `${BOARD_LABELS[mode] ?? mode} ${LANGUAGES[language]?.label ?? language}`;
  return level ? `${head} ${DIFFICULTY_LEVELS[level]?.label ?? ''}` : head;
};
// 친구랑 하는 게임: 배터리 구조는 대결, 던지기는 협동. 연결·경기 단계는 pvp 객체 하나에 모은다
const FRIEND_VARIANT_KEYS = Object.freeze({ battery: 'batteryVariant', throw: 'throwVariant' });
const friendVariant = () => settings[FRIEND_VARIANT_KEYS[settings.mode]];
const isPvp = () => friendVariant() === 'pvp';
const isCoop = () => isPvp() && settings.mode === 'throw';
// 친구가 나가서 혼자 이어 가는 판은 혼자 하는 판처럼 멈출 수 있다
const friendIsGone = () => Boolean(run.engine?.friend?.left);
const playingWithFriend = () => isPvp() && !friendIsGone();
const pvp = {
  connection: null, role: null, game: null, opponentName: '상대', hostSettings: null, phase: 'menu',
  abort: null, countdownTimer: null, roomListTimer: null, roomListAbort: null, hostedRoom: null, lastStateSentAt: 0, finalStateSent: false, rematchRequested: false, lastOutcome: null
};
// 이름 뒤 조사: 끝 글자에 받침이 있으면 앞의 것, 없으면 뒤의 것. 한글이 아니면 받침이 없다고 본다
function withParticle(name, closed, open) {
  const code = String(name).charCodeAt(String(name).length - 1) - 0xac00;
  return `${name}${code >= 0 && code < 11172 && code % 28 ? closed : open}`;
}
const pvpConnected = () => pvp.connection !== null;
const rivalName = () => run.engine?.rivalName ?? '방전봇';

function visible(character) {
  return { ' ': '␣', '\n': '↵', '\t': '⇥' }[character] ?? character;
}

// ---------- 연습 모드 이벤트 ----------
function handlePracticeEvent(type, payload) {
  switch (type) {
    case 'start':
      run.sessionPromise = startSession(run.generation);
      sound.play('gameStart');
      ui.log('sys', `run started · ${LANGUAGES[settings.languageKey].label} · ${isDrill() ? 'drill 60s' : isCoding() ? `code ${run.engine.pieceId}` : isTimeAttack() ? `survival ${TIME_ATTACK_RULES.startSeconds}s` : `${settings.durationSeconds}s`}`);
      break;
    case 'keystroke':
      sound.play('key', { character: run.lastCharacter });
      break;
    case 'backspace':
      sound.play('erase');
      break;
    case 'skip':
      sound.play('keyWrong');
      sound.play('error');
      bgm.setIntensity(0);
      pulseClass(ui.elements.stage, 'shake', 200);
      if (payload.comboLost >= 5) ui.log('warn', `combo ${payload.comboLost} dropped`);
      ui.log('err', `SkipError: '${payload.token.text}' 건너뜀: 틀린 토큰으로 기록 (#${payload.tokenNumber})`);
      break;
    case 'mistake':
      sound.play('keyWrong', { character: payload.typed });
      sound.play('error');
      pulseClass(ui.elements.stage, 'shake', 200);
      if (payload.comboLost >= 5) ui.log('warn', `combo ${payload.comboLost} dropped`);
      ui.log('err', `SyntaxError: unexpected '${visible(payload.typed)}' in '${payload.token.text}' — expected '${visible(payload.expected)}' (#${payload.tokenNumber}:${payload.position + 1})`);
      break;
    case 'token':
      handlePracticeToken(payload);
      break;
    case 'warning':
      sound.play('warning', payload);
      break;
    case 'finish':
      handleFinish(payload.summary);
      break;
    default:
      break;
  }
}

function handlePracticeToken({ token, clean, combo, tier, tierUp, milestone, timeBonus }) {
  sound.play('key', { character: run.lastCharacter });
  const sparkPlace = isCoding() ? ui.codeRow() : ui.elements.currentView;
  if (!isCoding()) ui.celebrateToken({ clean, combo, color: ui.kindColor(token.kind) });
  if (clean && combo >= 10) emitSparks(sparkPlace, { color: TIER_COLORS[tier], count: Math.min(18, 4 + Math.floor(combo / 10) * 2), distance: 60 });
  if (timeBonus > 0) ui.showTimeBonus(timeBonus);
  bgm.setIntensity(tier);
  if (tierUp) {
    sound.play('tierUp', { tier });
    emitSparks(sparkPlace, { color: TIER_COLORS[tier], count: 22, distance: 110 });
    pulseClass(ui.elements.stage, 'tier-flash', 600);
    ui.log('info', `combo ${combo} → multiplier ×${tier === 2 ? '2.0' : '1.5'}`);
  } else if (milestone) {
    sound.play('milestone');
    emitSparks(sparkPlace, { color: TIER_COLORS[tier] });
  } else {
    sound.play(clean ? 'token' : 'tokenDirty', { combo });
  }
}

// ---------- 아케이드 모드 이벤트 ----------
function handleArcadeEvent(type, payload) {
  const renderer = renderers[settings.mode];
  renderer?.onEvent(type, payload, run.engine);
  if (coach.active()) coach.notify(type, payload, coachContext());
  if (type === 'finish') coach.stop();
  if (settings.mode === 'defense' && handleDefenseEvent(type, payload)) return;
  const battery = settings.mode === 'battery';
  if (battery && handleBatteryModeEvent(type, payload)) return;
  switch (type) {
    case 'start':
      if (battery) updateBatteryPrep();
      if (settings.mode === 'rhythm') {
        sound.ensureContext();
        songPreview.stop();
        bgm.stop();
        rhythmMusic.reset();
        updateSongSelect();
      } else sound.play('gameStart');
      if (isPvp()) {
        ui.log('sys', `${isCoop() ? '협동' : '대결'} 시작 · ${pvp.opponentName} · ${LANGUAGES[pvp.hostSettings.language].label} · ${DIFFICULTY_LEVELS[pvp.hostSettings.level].label}`);
        break;
      }
      run.sessionPromise = startSession(run.generation);
      ui.log('sys', `${modeConfig().label} started · ${LANGUAGES[settings.languageKey].label} · ${settings.mode === 'rhythm' ? rhythmLabel() : DIFFICULTY_LEVELS[settings.level].label}`);
      break;
    case 'spawn':
      sound.play('spawnRobot', { type: payload.robot.type });
      break;
    case 'lock':
      sound.play('lock');
      break;
    case 'keystroke':
      sound.play('key', { character: run.lastCharacter });
      break;
    case 'backspace':
      sound.play('erase');
      break;
    case 'mistake':
      if (!payload.target) explainLockedWord(payload.typed);
      sound.play('keyWrong', { character: payload.typed });
      // 리듬 공POOR: 콤보가 안 끊기므로 흔들기·에러음 없이 키 소리와 빨간 구역 빛만
      if (payload.emptyPoor) break;
      sound.play('error');
      pulseClass(ui.elements.arcadeStage, 'shake', 200);
      ui.log('err', payload.target
        ? `SyntaxError: unexpected '${visible(payload.typed)}' in '${payload.target.token.text}' — expected '${visible(payload.expected)}'`
        : `TargetNotFound: '${visible(payload.typed)}'로 시작하는 낱말이 없다`);
      break;
    case 'throw':
      sound.play('key', { character: run.lastCharacter });
      sound.play(battery ? 'splash' : payload.weapon === 'laptop' ? 'throwLaptop' : 'throwPhone');
      if (payload.tier > run.lastTier) {
        sound.play('tierUp', { tier: payload.tier });
        pulseClass(ui.elements.arcadeStage, 'tier-flash', 600);
        ui.log('info', `combo ${payload.combo} → multiplier ×${payload.tier === 2 ? '2.0' : '1.5'}`);
      }
      run.lastTier = payload.tier;
      break;
    case 'friend-throw':
      sound.play(payload.weapon === 'laptop' ? 'throwLaptop' : 'throwPhone');
      break;
    case 'claim-missed':
      sound.play('error');
      ui.log('warn', `${withParticle(pvp.opponentName, '이', '가')} 먼저 맞혔다`);
      break;
    case 'hit':
      if (battery) sound.play('hit');
      else sound.play('robotHit', { type: payload.robot.type, weapon: payload.weapon, remainingHp: payload.robot.hp, combo: run.engine?.combo ?? 1 });
      break;
    case 'kill':
      {
        const combo = run.engine?.combo ?? 1;
        sound.play(battery ? 'explode' : 'robotKill', { type: payload.robot.type, combo, tier: getTierIndex(combo) });
        // 타격 정지: 큰 놈·노트북일수록 조금 더 길게 멈춘다
        run.engine?.hitStop?.(payload.weapon === 'laptop' || payload.robot.maxHp > 1 ? 0.085 : 0.05);
      }
      ui.log('ok', `${ROBOT_TYPES[payload.robot.type].label} 처치 (+${payload.bounty})`);
      break;
    case 'goal':
      sound.play('newRecord');
      startMusic();
      run.engine?.hitStop?.(0.22);
      pulseClass(ui.elements.arcadeStage, 'tier-flash', 900);
      ui.log('ok', payload.boss ? '👑 보스 서버봇 격파. 미션 클리어!' : `🤖 로봇 ${payload.kills}대 처치. 미션 클리어!`);
      break;
    case 'boss-warning':
      sound.play('warning', { remainingSeconds: 1 });
      startMusic();
      bgm.setIntensity(2);
      ui.log('warn', `🤖 ${payload.kills}대 처치! 보스가 온다`);
      break;
    case 'boss-appear':
      sound.play('explode');
      run.engine?.hitStop?.(0.15);
      pulseClass(ui.elements.arcadeStage, 'shake', 400);
      ui.log('err', '👑 보스 등장! 책상에 닿으면 바로 진다');
      break;
    case 'boss-charge': {
      sound.play('powerUp');
      const skill = BOSS_SKILLS[payload.skill] ?? BOSS_SKILLS.cannon;
      ui.log('warn', `${skill.icon} 보스 기술 준비: ${skill.label}`);
      break;
    }
    case 'boss-mask':
      sound.play('zap');
      ui.log('err', `🕶 해커봇이 화면을 가렸다 (${payload.seconds}초). 첫 글자는 보인다`);
      break;
    case 'boss-decoy':
      sound.play('spawnRobot', { type: 'basic' });
      break;
    case 'boss-dash':
      sound.play('explode');
      break;
    case 'formation':
      sound.play('warning', { remainingSeconds: 3 });
      ui.log('warn', `⚠ ${FORMATIONS[payload.formation]?.label ?? '편대'} 등장`);
      break;
    case 'morph':
      sound.play('gachaTick');
      break;
    case 'split':
      sound.play('explode');
      break;
    case 'twin-hit':
      sound.play('tierUp', { tier: 2 });
      break;
    case 'boss-fire':
      sound.play('explode');
      break;
    case 'pad-blocked':
      sound.play('glassCrack');
      ui.log('ok', `🛡 패드 막음 (+${payload.bonus})`);
      break;
    case 'pad-hit':
      ui.log('err', '📱 패드에 맞았다');
      break;
    case 'heal':
      sound.play('powerUp');
      ui.log('ok', `🔋 보스 타격. 건전지 ${payload.lives}칸`);
      break;
    case 'boss-reached':
      sound.play('warning', { remainingSeconds: 1 });
      ui.log('err', '👑 보스가 눈앞이다. 맞혀서 밀어낸다');
      break;
    case 'boss-windup':
      sound.play('powerUp');
      break;
    case 'boss-pushed':
      ui.log('ok', '🛡 보스를 밀어내 펀치를 막았다');
      break;
    case 'shield-block':
      sound.play('glassCrack');
      ui.log('ok', `🛡 보호막이 막았다 (남은 보호막 ${payload.shields})`);
      break;
    case 'boss-punch':
      sound.play('explode');
      run.engine?.hitStop?.(0.1);
      ui.log('err', '👊 보스의 펀치! 건전지 -1');
      break;
    case 'item-spawn':
      sound.play('itemSpawn');
      if (!battery) {
        const rarity = payload.item.rarity && payload.item.rarity !== 'common' ? `${ITEM_RARITIES[payload.item.rarity]?.label ?? ''} ` : '';
        ui.log('info', payload.item.item === 'battery' ? `🔋 ${rarity}건전지 등장. 치면 생명이 찬다` : `💻 ${rarity}노트북 상자 등장`);
      }
      if (['epic', 'legendary'].includes(payload.item.rarity)) sound.play('tierUp', { tier: payload.item.rarity === 'legendary' ? 3 : 2 });
      break;
    case 'item':
      sound.play(battery && payload.item.item === 'heat' ? 'explode' : 'powerUp');
      ui.log('ok', battery ? batteryItemLog(payload.item, rivalName()) : throwItemLog(payload));
      break;
    case 'drain':
      sound.play('hit');
      ui.log('ok', `${rivalName()} 탑에서 ${Math.round(payload.stolen * 10) / 10}칸 뺏었다`);
      break;
    case 'rival-take':
      sound.play('error');
      ui.log('warn', `${rivalName()}이(가) ${batteryItemName(payload.item)}을(를) 가져갔다`);
      break;
    case 'rival-attack':
      sound.play('lifeLost');
      pulseClass(ui.elements.arcadeStage, 'shake', 260);
      ui.log('err', `${rivalName()}이(가) 내 탑에서 ${Math.round(payload.stolen * 10) / 10}칸 뺏었다`);
      break;
    case 'target-lost':
      if (payload.reason === 'friend-took') showInputNotice(`${withParticle(pvp.opponentName, '이', '가')} 먼저 잡은 낱말이다`);
      if (payload.reason === 'stolen') ui.log('warn', `치던 낱말을 ${rivalName()}이(가) 먼저 쳤다!`);
      break;
    case 'claim-rejected':
      sound.play('error');
      ui.log('warn', `'${payload.text}'는 ${rivalName()}이(가) 먼저 쳤다`);
      break;
    case 'round-end':
      sound.play(payload.mine ? 'newRecord' : 'sink');
      pulseClass(ui.elements.arcadeStage, payload.mine ? 'tier-flash' : 'shake', 700);
      ui.log(payload.mine ? 'ok' : 'err', `ROUND ${payload.round} ${payload.mine ? '승리' : '패배'}: ${payload.how === 'charged' ? '100% 충전' : '상대 방전'} (${payload.wins.mine}:${payload.wins.theirs})`);
      run.lastTier = 0;
      break;
    case 'stage-clear':
      sound.play('newRecord');
      run.engine?.hitStop?.(0.18);
      pulseClass(ui.elements.arcadeStage, 'tier-flash', 800);
      ui.log('ok', `STAGE ${payload.stage} CLEAR: ${payload.how === 'charged' ? '100% 충전 구조' : '방전봇 침몰'} (+${payload.bonus})`);
      break;
    case 'damage':
      sound.play(battery ? 'sink' : 'lifeLost');
      run.engine?.hitStop?.(0.12);
      if (!battery) sound.play('glassCrack');
      pulseClass(ui.elements.arcadeStage, 'shake', 300);
      ui.log('err', battery ? (payload.cause.how === 'sunk' ? '배터리 0%. 방전의 바다에 빠졌다' : '방전봇이 먼저 100% 충전했다')
        : `로봇이 빨간 선을 넘었다. 건전지 ${payload.lives}칸 남음`);
      run.lastTier = 0;
      break;
    case 'judge':
      sound.play('rhythmHit', { frequency: midiToFrequency(payload.note.midi), judgement: payload.judgement });
      if (payload.tier > run.lastTier) {
        sound.play('tierUp', { tier: payload.tier });
        pulseClass(ui.elements.arcadeStage, 'tier-flash', 600);
        ui.log('info', `combo ${payload.combo} → multiplier ×${payload.tier === 2 ? '2.0' : '1.5'}`);
      }
      run.lastTier = payload.tier;
      if (payload.judgement === 'bad') ui.log('warn', `BAD '${visible(payload.character)}': ${payload.delta < 0 ? '빠름' : '늦음'} ${Math.round(Math.abs(payload.delta) * 1000)}ms`);
      break;
    case 'miss':
      sound.play('rhythmMiss');
      ui.log('err', `MISS '${visible(payload.note.character)}' in '${payload.note.word.token.text}': 판정선을 지나갔다`);
      run.lastTier = 0;
      break;
    case 'word':
      if (payload.clean) sound.play('rhythmWord', { frequency: midiToFrequency(run.engine.findEntity(payload.word.noteIds.at(-1))?.midi ?? 72) });
      ui.log(payload.clean ? 'ok' : 'info', `${payload.word.token.text} ${payload.clean ? `완성 (+${payload.bonus})` : '완성. 놓친 글자가 있다'}`);
      break;
    case 'finish':
      rhythmMusic.reset();
      handleFinish(payload.summary);
      break;
    default:
      break;
  }
}

// 아이템 이름·획득 로그(등급 포함). 상대 이름은 AI면 '방전봇', PvP면 상대 이름
const batteryItemName = item => {
  const rarity = item?.rarity && item.rarity !== 'common' && item.item !== 'cell' ? `${ITEM_RARITIES[item.rarity]?.label ?? ''} ` : '';
  return `${rarity}${BATTERY_ITEMS[item?.item]?.label ?? '아이템'}`;
};
const batteryItemLog = (item, rival) => `${batteryItemName(item)}: ${itemEffectText(item.item, item.rarity).replace('상대', rival)}`;
const throwItemLog = payload => {
  const rarity = payload.item.rarity && payload.item.rarity !== 'common' ? `${ITEM_RARITIES[payload.item.rarity]?.label ?? ''} ` : '';
  if (payload.item.item === 'battery') return `${rarity}건전지: 생명 +${payload.restored ?? 1}${payload.shieldsGained ? `, 보호막 +${payload.shieldsGained}` : ''} (생명 ${payload.lives}칸)`;
  return `${rarity}노트북: ${Math.round(payload.laptopSeconds ?? 0)}초 동안 ${payload.shots ?? 2}개씩 던진다`;
};

// ---------- 세션 · 제출 ----------
function startSession(generation) {
  if (isDrill() || isCoding()) return Promise.resolve(null);
  const mode = boardMode();
  const level = playLevel(mode);
  const difficulty = mode === 'rhythm' ? settings.rhythmDifficulty : undefined;
  return requestSession({ mode, language: settings.languageKey, ...(mode === 'practice' ? { durationSeconds: settings.durationSeconds } : {}), ...(level ? { level } : {}), ...(difficulty ? { difficulty } : {}) }).catch(error => {
    if (generation === run.generation) ui.log('warn', `session 발급 실패 (${error.message}). 이번 판은 이 기기에만 저장`);
    return null;
  });
}

function buildSubmission(summary, token, name) {
  return {
    token, name, score: summary.score, maxCombo: summary.maxCombo,
    correctKeystrokes: summary.correctKeystrokes, wrongKeystrokes: summary.wrongKeystrokes,
    ...(summary.survivedSeconds !== undefined ? { survivedSeconds: summary.survivedSeconds } : {})
  };
}

// 랭킹 등록: 구글 로그인 + 닉네임이 있어야 한다(없으면 로그인 창을 띄우고, 끝나면 이어서 등록).
// 서버는 사람마다 최고 기록 1개만 두므로, 신기록이면 예전 기록을 바꾸고 아니면 그대로 둔다.
// auto: 결과창이 뜰 때 로그인돼 있으면 자동으로 부른다(로그인 창은 띄우지 않는다)
async function handleSave(event, { auto = false } = {}) {
  event?.preventDefault?.();
  const engine = run.engine;
  if (!engine || engine.status !== 'finished' || run.submitted || run.submitting || engine.score <= 0) return;
  if (!isRankedRun()) {
    ui.setSaveStatus(unrankedNote(), 'warn');
    return;
  }
  const generation = run.generation;
  const mode = boardMode();
  const level = boardLevel(mode);
  if (!account.state().canRank) {
    if (auto) {
      ui.setSaveButton({ label: '구글 로그인하고 등록', disabled: false });
      ui.setSaveStatus('로그인하면 이 기록이 순위에 오른다.', 'warn');
      return;
    }
    const signedIn = await account.ensureRanked('랭킹에 올리려면 구글 로그인이 필요하다.');
    // 로그인 직후 계정 변경 알림(onChange)이 이미 등록을 시작했으면 두 번 보내지 않는다
    if (generation !== run.generation || run.submitted || run.submitting) return;
    if (!signedIn) {
      ui.setSaveButton({ label: '구글 로그인하고 등록', disabled: false });
      ui.setSaveStatus('로그인하지 않아 등록하지 않았다.', 'warn');
      return;
    }
  }
  run.submitting = true;
  ui.setSaveButton({ label: '등록 중…', disabled: true });
  ui.setSaveStatus('');
  try {
    const token = await run.sessionPromise;
    if (generation !== run.generation) return;
    const summary = engine.summary();
    const nickname = account.state().nickname;
    if (!token) {
      saveLocally(summary, nickname, mode, level);
      return;
    }
    const result = await submitScore(buildSubmission(summary, token, nickname));
    if (generation !== run.generation) return;
    run.submitted = true;
    boardCache.clear();
    ui.renderBoard(result.entries, { isLive: true, mine: result.mine, signedIn: true, modeLabel: boardLabel(mode, level) });
    ui.setSaveButton({ label: result.improved ? '신기록 저장됨' : '등록 완료', disabled: true });
    const rankText = result.myRank ? ` · 전체 ${result.myRank}위` : '';
    if (result.improved && result.previousBest) {
      ui.setSaveStatus(`신기록. ${result.previousBest.score.toLocaleString()} → ${result.current.score.toLocaleString()}점으로 바꿨다${rankText}`, 'ok');
      sound.play('newRecord');
    } else if (result.improved) {
      ui.setSaveStatus(`첫 기록을 랭킹에 올렸다${rankText}`, 'ok');
    } else {
      ui.setSaveStatus(`최고 기록 ${Number(result.mine?.score ?? result.previousBest?.score ?? 0).toLocaleString()}점이 그대로다 (이번 ${result.current.score.toLocaleString()}점)${rankText}`, 'warn');
    }
    ui.log('ok', `ranking ${result.improved ? 'new best' : 'kept best'}: ${nickname} · #${result.myRank ?? '-'}`);
  } catch (error) {
    if (generation !== run.generation) return;
    // 로그인이 만료됐거나 닉네임이 없으면 계정 상태를 맞추고 다시 누를 수 있게 둔다
    if (error.code === 'login_required') account.markLoggedOut();
    const retryable = ['login_required', 'nickname_required'].includes(error.code) || !error.isFinal;
    ui.setSaveStatus(error.code === 'login_required' ? '로그인이 만료됐다. 다시 로그인하면 이번 기록을 등록한다.' : `[${error.status || 'NET'}] ${error.message}`, 'err');
    ui.setSaveButton({ label: error.code === 'login_required' ? '구글 로그인하고 등록' : retryable ? '다시 시도' : '등록 불가', disabled: !retryable });
    ui.log('err', `SubmitError ${error.status || ''} ${error.code || ''}: ${error.message}`);
  } finally {
    if (generation === run.generation) run.submitting = false;
  }
}

function saveLocally(summary, name, mode, level = null) {
  const entry = {
    id: `local-${Date.now()}`, name, language: settings.languageKey, score: summary.score,
    wpm: summary.wordsPerMinute, cpm: summary.charactersPerMinute, accuracy: summary.accuracy, achievedAt: Date.now(),
    ...(summary.survivedSeconds !== undefined ? { survivedSeconds: summary.survivedSeconds } : {})
  };
  run.submitted = true;
  run.highlightId = entry.id;
  ui.renderBoard(localBoard.save(entry, mode, level), { week: getWeekLabel(), isLive: false, highlightId: entry.id, modeLabel: boardLabel(mode, level) });
  ui.setSaveButton({ label: '로컬 저장됨', disabled: true });
  ui.setSaveStatus('서버에 연결하지 못해 이 브라우저에만 저장했다.', 'warn');
}

async function refreshBoard() {
  const mode = boardMode();
  const level = boardLevel(mode);
  const language = settings.languageKey;
  const modeLabel = boardLabel(mode, level, language);
  // 응답이 오는 사이 모드·난이도·언어를 바꿨으면 그리지 않는다
  const stale = () => mode !== boardMode() || level !== boardLevel() || language !== settings.languageKey;
  const key = `${mode}:${level}:${language}`;
  const cached = boardCache.get(key);
  try {
    const fresh = cached && Date.now() - cached.at < BOARD_CACHE_MS;
    const result = fresh ? cached.result : await fetchBoard(mode, level, language);
    if (!fresh) boardCache.set(key, { at: Date.now(), result });
    if (stale()) return;
    ui.renderBoard(result.entries, { isLive: true, mine: result.mine, signedIn: account.state().loggedIn, modeLabel });
  } catch (error) {
    if (stale()) return;
    ui.renderBoard(localBoard.load(mode, level, language), { week: getWeekLabel(), isLive: false, highlightId: run.highlightId, modeLabel });
  }
}

// ---------- 결과 ----------
const RHYTHM_MODIFIER_NAMES = Object.freeze({ noFail: '노페일', suddenDeath: '서든데스', perfectOnly: '퍼펙트', hidden: '히든', fadeIn: '페이드인', mirror: '미러', autoPlay: '자동 연주' });
// 결과 한 줄 요약: 무슨 일이 있었는지 한 문장 + 숫자 두세 개. 리듬은 판정을 둘째 줄에 둔다
function arcadeSubtitle(summary) {
  if (summary.mode === 'rhythm') {
    const j = summary.judgements;
    const modifiers = summary.modifiers?.length ? ` (${summary.modifiers.map(key => RHYTHM_MODIFIER_NAMES[key] ?? key).join(', ')})` : '';
    const timing = summary.averageDeltaMs === 0 ? '타이밍이 딱 맞았다' : `평균 ${Math.abs(summary.averageDeltaMs)}ms ${summary.averageDeltaMs > 0 ? '늦었다' : '빨랐다'}`;
    return `${summary.songTitle} ${RHYTHM_DIFFICULTIES[summary.difficulty]?.label ?? ''}${modifiers}. 랭크 ${summary.rank}, EX ${summary.exRate.toFixed(1)}%. ${timing}.\n`
      + `PERFECT ${j.perfect}  GREAT ${j.great}  GOOD ${j.good}  BAD ${j.bad}  MISS ${j.miss}`;
  }
  if (summary.mode === 'battery') {
    const result = { rescued: '100% 충전해서 구조됐다.', 'rival-sunk': '방전봇을 바다에 빠뜨렸다.', 'rival-charged': '방전봇이 먼저 다 찼다.' }[summary.outcome] ?? '방전의 바다에 빠졌다.';
    return `${result} 뺏기 ${summary.drains}번, 막기 ${summary.blocks ?? 0}번, 아이템 ${summary.itemsCollected}개.`;
  }
  if (summary.mode === 'defense') {
    const result = summary.wavesCleared >= summary.waves ? '컴퓨터를 끝까지 지켰다.' : `${summary.wavesCleared}웨이브까지 버텼다.`;
    return `${result} 타워 ${summary.towersBuilt}개, 코인 ${summary.coinsEarned}🪙.`;
  }
  const result = summary.bossDefeated ? '보스까지 잡았다.' : `${summary.survivedSeconds}초 버텼다.`;
  if (summary.coop) {
    const { mine, theirs, friendName, friendLeft } = summary.coop;
    return `${result} 로봇을 내가 ${mine}대, ${friendName} ${theirs}대 잡았다.${friendLeft ? ` ${withParticle(friendName, '은', '는')} 먼저 나갔다.` : ''}`;
  }
  return `${result} 로봇 ${summary.totalKills}/${summary.goalKills}대, 아이템 ${summary.itemsCollected}개.`;
}

function timeAttackSubtitle(summary) {
  return `${summary.survivedSeconds}초 버텼다(시간 ${summary.timeBonusTotal}초 벌었다). 토큰 ${summary.completedTokens}개.`;
}

const PVP_RESULT_TITLES = Object.freeze({ win: '이겼다', lose: '졌다', disconnect: '연결 끊김' });

function pvpSubtitle(summary) {
  const wins = summary.pvp?.wins ?? { mine: 0, theirs: 0 };
  const opponent = summary.pvp?.opponentName ?? pvp.opponentName;
  if (summary.outcome === 'disconnect') return `vs ${opponent} · ${wins.mine}:${wins.theirs}에서 상대와 연결이 끊겼다`;
  return `vs ${opponent} · 라운드 ${wins.mine}:${wins.theirs} · 공격 ${summary.drains} · 아이템 ${summary.itemsCollected} · 뺏김 ${summary.stolen}`;
}

// 아케이드 승리 조건: 배터리는 구조되거나 방전봇이 가라앉음, 던지기는 목표 처치 수 달성
const ARCADE_WIN_OUTCOMES = Object.freeze(['rescued', 'rival-sunk', 'cleared']);
const ARCADE_WIN_TITLES = Object.freeze({ battery: '구조됐다', throw: '보스를 잡았다', defense: '컴퓨터를 지켰다' });
const arcadeWon = summary => ARCADE_WIN_OUTCOMES.includes(summary.outcome);

// 결과창 제목·부제(모드별). PvP는 랭킹 등록 폼을 숨긴다
function resultHeading(summary) {
  if (summary.mode === 'battery-pvp') return { title: PVP_RESULT_TITLES[summary.outcome] ?? 'PvP', subtitle: pvpSubtitle(summary), saveable: false };
  if (summary.mode === 'throw-coop') {
    return { title: arcadeWon(summary) ? '둘이 보스를 잡았다' : modeConfig().resultTitle, subtitle: arcadeSubtitle(summary), saveable: false, unsavedNote: '친구랑 한 판은 랭킹에 남지 않는다.' };
  }
  if (summary.mode === 'code') {
    return {
      title: '다 쳤다', codeOutput: CODE_PROBLEMS[summary.pieceId].output,
      subtitle: `${LANGUAGES[settings.languageKey].label} ${CODE_PROBLEMS[summary.pieceId].title}. ${summary.lineCount}줄을 ${Math.round(summary.playSeconds)}초에 쳤다.`
    };
  }
  if (summary.mode === 'timeattack') return { title: 'TIME UP', subtitle: timeAttackSubtitle(summary) };
  if (summary.mode === 'rhythm') {
    const lamp = summary.clearLamp && summary.clearLamp !== 'FAILED' ? ` · ${LAMP_LABELS[summary.clearLamp]}` : '';
    const title = summary.autoPlay ? 'AUTO PLAY' : summary.outcome === 'cleared' ? `STAGE CLEAR · ${summary.rank}${lamp}` : 'STAGE FAILED';
    return { title, subtitle: arcadeSubtitle(summary), ...(summary.autoPlay ? { saveable: false, unsavedNote: '자동 연주는 랭킹·최고 기록에 남지 않는다.' } : {}) };
  }
  if (isArcade()) return { title: arcadeWon(summary) ? ARCADE_WIN_TITLES[summary.mode] : modeConfig().resultTitle, subtitle: arcadeSubtitle(summary) };
  return {};
}

// 진 판이 타수에 비해 어려운 난이도였으면 낮춰 보라고 알려 준다
function withLevelAdvice(heading, summary) {
  const better = levelForSpeed(summary.charactersPerMinute);
  if (!LEVELED_BOARDS.includes(summary.mode) || arcadeWon(summary) || better >= settings.level) return heading;
  return { ...heading, subtitle: `${heading.subtitle}\n지금 타수에는 ${DIFFICULTY_LEVELS[better].label}이 맞는다.` };
}

// 결과창 머리 + 랭킹 등록 가능 여부(훈련·코드 쓰기는 등록 폼을 숨기고 안내)
function resultOptions(summary) {
  const heading = withLevelAdvice(resultHeading(summary), summary);
  if (heading.saveable === false || isRankedRun()) return heading;
  return { ...heading, saveable: false, unsavedNote: unrankedNote() };
}

// 모드별 개인 최고 점수를 기기에 저장하고, 이번 판이 그 기록을 넘었는지 돌려준다(첫 판은 0점이 아니면 기록)
function recordPersonalBest(summary) {
  if (summary.mode === 'code') return recordPieceBest(summary);
  const key = `best:${summary.mode}`;
  const best = Number(preferences.get(key, 0)) || 0;
  if (!(summary.score > best)) return false;
  preferences.set(key, summary.score);
  return true;
}

// 끝 효과음: 이기면(PvP 승리·개인 최고 기록) 승리음, 지면(PvP 패배·연결 끊김, 아케이드 게임 오버) 패배음, 그 밖엔 완료음
function endSound(summary, newBest) {
  if (isPvp()) return summary.outcome === 'win' || arcadeWon(summary) ? 'victory' : 'defeat';
  if (newBest) return 'victory';
  if (summary.mode === 'rhythm') return summary.outcome === 'cleared' ? 'finish' : 'defeat';
  if (isArcade()) return arcadeWon(summary) ? 'victory' : 'defeat';
  return 'finish';
}

// 결과창 그림 고르기: 대결은 승패, 리듬은 클리어 여부, 아케이드는 승리 조건을 채웠는지.
// 최고 기록 여부는 그림이 아니라 부제(🏆)로만 알린다. 연습처럼 끝까지 친 판은 승리 그림
function resultMood(summary) {
  if (isPvp()) return summary.outcome === 'win' || arcadeWon(summary) ? 'win' : 'lose';
  if (summary.mode === 'rhythm') return summary.outcome === 'cleared' ? 'win' : 'lose';
  if (isArcade()) return arcadeWon(summary) ? 'win' : 'lose';
  return 'win';
}

// 밸런스 통계: 판이 끝나면 기록을 만들어 두었다가, 결과창을 닫거나 다음 판을 시작하거나 페이지를 떠날 때 보낸다.
// 그 사이 결과창의 체크를 끄면 보내지 않는다(설정은 다음 판에도 유지)
const balance = { pending: null };

function queueBalanceReport(summary) {
  balance.pending = null;
  const consent = document.getElementById('balanceConsent');
  const report = isPvp() || summary.autoPlay ? null : buildReport(summary);
  if (consent) consent.hidden = !report;
  if (!report) return;
  const input = document.getElementById('balanceConsentInput');
  if (input) input.checked = preferences.get('balanceStats', true) !== false;
  balance.pending = { report, sessionPromise: run.sessionPromise };
}

async function flushBalanceReport() {
  const pending = balance.pending;
  balance.pending = null;
  if (!pending || preferences.get('balanceStats', true) === false) return;
  try {
    const token = await pending.sessionPromise;
    if (token) await submitBalanceReport(token, pending.report);
  } catch (error) {
    console.warn('[balance] 통계 보내기 실패', error);
  }
}

function handleFinish(summary) {
  // 판이 끝나면 숨겼던 메뉴를 다시 보여 준다(결과창·랭킹)
  queueMicrotask(updateImmersive);
  try {
    queueBalanceReport(summary);
  } catch (error) {
    console.error(error);
  }
  advanceBatteryPrep(summary);
  if (isPvp()) {
    pvp.phase = 'ended';
    pvp.lastOutcome = summary.outcome;
  }
  stopTicking();
  const autoPlay = summary.autoPlay === true;
  const newBest = !isPvp() && !autoPlay && recordPersonalBest(summary);
  if (summary.mode === 'rhythm') {
    recordRhythmBest(summary);
    rememberRhythmTiming(summary);
  }
  sound.play(endSound(summary, newBest));
  bgm.duck(true);
  ui.elements.hiddenInput.blur();
  renderStats();
  ui.setFocusState({ focused: false, finished: true, arcade: isArcade() });
  keyboard.setNext(null);
  ui.log('sys', `run finished · score ${summary.score} · ${summary.charactersPerMinute}타 (${summary.wordsPerMinute} WPM) · ${summary.accuracy}%`);
  try {
    finishHandRun(run.engine, summary);
  } catch (error) {
    console.error(error);
  }
  // 결과창은 무슨 일이 있어도 띄운다: 제목·포인트 계산에서 오류가 나도 기본 결과로 보여 준다
  let heading = {};
  try {
    heading = resultOptions(summary);
  } catch (error) {
    console.error(error);
  }
  let earned = 0;
  try {
    // 판마다 키보드 뽑기 포인트 적립(결과창에 표시)
    // 난이도·진행도·첫 클리어를 반영한 포인트(rewards.js). 내역을 결과창에 그대로 보여 준다
    const reward = autoPlay ? null : rewardBreakdown({ ...summary, autoPlay }, { firstClears: collection.firstClears() });
    earned = reward ? collection.earnPoints(reward.total, reward.firstClearKey) : 0;
    const pointsLine = document.getElementById('resultPoints');
    if (pointsLine) {
      pointsLine.hidden = false;
      pointsLine.innerHTML = earned
        ? `뽑기 포인트 <b>+${earned}P</b>${reward.cleared && reward.multiplier > 1 ? ` <small>${DIFFICULTY_NAMES[reward.difficultyIndex]}을 깨서 ${reward.multiplier}배</small>` : ''}`
        : autoPlay ? '자동 연주는 포인트가 없다'
          : `글자를 ${EARNING.minimumCharacters}개 넘게 맞혀야 포인트를 받는다`;
    }
  } catch (error) {
    console.error(error);
  }
  run.lastResult = {
    summary,
    options: {
      languageKey: settings.languageKey,
      ...heading,
      mood: resultMood(summary),
      ...(newBest ? { subtitle: `최고 기록!${heading.subtitle ? ` ${heading.subtitle}` : ''}` } : {})
    }
  };
  showLastResult();
  // 로그인돼 있으면 결과창이 뜨자마자 랭킹에 자동 등록(신기록이면 예전 기록을 바꾼다)
  if (heading.saveable !== false && !autoPlay && summary.score > 0) handleSave(null, { auto: true });
}

// 마지막 결과창을 (다시) 띄운다. 그리기 중 오류가 나도 창 자체는 열리게 한다
function showLastResult() {
  if (!run.lastResult) return;
  try {
    ui.showResult(run.lastResult.summary, run.lastResult.options);
  } catch (error) {
    console.error(error);
    ui.log('warn', '결과 화면을 그리다 문제가 생겼다. 기본 결과만 보여 준다');
  } finally {
    ui.elements.resultModal.hidden = false;
  }
}

// ---------- 진행 ----------
function renderStats() {
  const engine = run.engine;
  if (!engine) return;
  updateImmersive();
  document.getElementById('pauseButton').disabled = engine.status !== 'running' || playingWithFriend();
  const snapshot = isArcade() ? engine.snapshot() : engine.snapshot(now());
  ui.renderStats(snapshot);
  if (!isArcade()) {
    renderRace(hand.ghost, engine, engine.elapsedSeconds(now()));
    renderDrillTargets(engine, hand.recorder.samples);
  }
  // 콤보가 오를수록 키보드 LED(전설 스킨)가 빨라지고 밝아진다: 30콤보(×2 단계)에서 최대
  keyboard.setEnergy((snapshot.combo ?? 0) / 30);
}

function startTicking() {
  if (run.tickId || isArcade()) return;
  run.tickId = setInterval(() => {
    const engine = run.engine;
    engine.update(now());
    if (engine.status === 'running') renderStats();
  }, TICK_INTERVAL_MS);
}

function stopTicking() {
  clearInterval(run.tickId);
  run.tickId = null;
}

// 아케이드는 requestAnimationFrame으로 엔진 진행과 그리기를 함께 한다(탭이 숨으면 자동으로 멈춤).
function startFrameLoop() {
  cancelAnimationFrame(run.frameId);
  const loop = () => {
    const engine = run.engine;
    if (!isArcade() || !engine) return;
    engine.update(now());
    if (pvpConnected()) pumpPvp();
    const snapshot = engine.snapshot();
    if (settings.mode === 'rhythm') rhythmMusic.pump(engine, snapshot.tierProgress.index);
    beginRectFrame();
    setFirstLetterHint(!engine.target);
    renderers[settings.mode]?.render(engine, { accent: TIER_COLORS[snapshot.tierProgress.index] });
    if (settings.mode === 'rhythm') updateRhythmZones();
    if (engine.status === 'running') {
      renderStats();
      updateArcadeMusic(snapshot);
    }
    // 시작 전(첫 글자를 기다리는 동안)에도 칠 수 있는 낱말을 크게 보여 준다
    if (engine.status !== 'finished') renderInputBar();
    if (coach.active()) coach.tick(coachContext());
    run.frameId = requestAnimationFrame(loop);
  };
  run.frameId = requestAnimationFrame(loop);
}

// ---------- 멈추기 ----------
const RESUME_COUNT_SECONDS = 3;
const pause = { countTimer: null };
const canPause = () => run.engine?.status === 'running' && !playingWithFriend() && document.body.dataset.screen === 'play';

// 게임 시계와 화면, 소리를 세우고 멈춤 창을 연다. 친구와 하는 대결은 상대가 있으므로 멈추지 않는다
function pauseRun() {
  if (!canPause()) return false;
  cancelResumeCount();
  clock.pause();
  cancelAnimationFrame(run.frameId);
  if (settings.mode === 'rhythm') sound.hold(true);
  else bgm.stop();
  document.getElementById('pauseModal').hidden = false;
  ui.elements.hiddenInput.blur();
  document.getElementById('pauseResume').focus({ preventScroll: true });
  return true;
}

function cancelResumeCount() {
  clearInterval(pause.countTimer);
  pause.countTimer = null;
  document.getElementById('pauseCount').hidden = true;
}

// 멈춤을 완전히 푼다(이어서 하거나 새 판을 시작할 때)
function endPause() {
  cancelResumeCount();
  document.getElementById('pauseModal').hidden = true;
  if (!clock.isPaused()) return;
  clock.resume();
  sound.hold(false);
}

// 이어하기: 게임은 셋을 센 뒤에, 연습은 첫 글자를 치는 순간 시계가 다시 간다
function resumeRun() {
  if (!clock.isPaused() || pause.countTimer) return;
  document.getElementById('pauseModal').hidden = true;
  focusTypingArea();
  if (!isArcade()) return;
  const count = document.getElementById('pauseCount');
  let left = RESUME_COUNT_SECONDS;
  count.textContent = left;
  count.hidden = false;
  pause.countTimer = setInterval(() => {
    left--;
    count.textContent = left;
    if (left > 0) return;
    endPause();
    startFrameLoop();
  }, 1000);
}

function bindPause() {
  const modal = document.getElementById('pauseModal');
  document.getElementById('pauseButton').addEventListener('click', pauseRun);
  document.getElementById('pauseResume').addEventListener('click', resumeRun);
  document.getElementById('pauseRestart').addEventListener('click', () => {
    resetGame();
    if (isPvp()) return showPvpMenu();
    focusTypingArea();
  });
  document.getElementById('pauseQuit').addEventListener('click', quitToHome);
  // Esc로 멈추고 Esc로 잇는다. 위에 다른 창(방법·상점 등)이 떠 있으면 그 창이 먼저 쓴다
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
    if (!modal.hidden && document.querySelectorAll('.modal:not([hidden])').length === 1) {
      event.preventDefault();
      resumeRun();
    } else if (modal.hidden && !document.querySelector('.modal:not([hidden])') && pauseRun()) event.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseRun();
  });
  // 컴퓨터에서 다른 창으로 옮겨 가면 멈춘다. 휴대폰은 자판이 뜨고 질 때도 오는 신호라 쓰지 않는다
  window.addEventListener('blur', () => {
    if (!isTouchDevice() && isArcade()) setTimeout(() => { if (!document.hasFocus()) pauseRun(); }, 0);
  });
}

// ---------- 계정 저장 ----------
const BEST_PREFIX = 'best:';

function readProgress() {
  return {
    gacha: collection.getState(),
    bests: Object.fromEntries(preferences.keys(BEST_PREFIX).map(key => [key, Number(preferences.get(key, 0))])),
    songs: preferences.get('rhythmBest', {}),
    skill: hand.profile,
    batteryLadder: batteryPrep.ladder
  };
}

// 계정에서 받아 합친 진행 상황을 이 기기에 적는다
function writeProgress(save) {
  for (const key of preferences.keys(BEST_PREFIX)) if (!Object.hasOwn(save.bests, key)) preferences.set(key, 0);
  for (const [key, value] of Object.entries(save.bests)) preferences.set(key, value);
  preferences.set('rhythmBest', save.songs);
  saveHand(save.skill);
  batteryPrep.ladder = save.batteryLadder;
  preferences.set('batteryLadder', save.batteryLadder);
  collection.commit(save.gacha);
  shop.wear();
  renderPieceSelect();
  updateSongSelect();
}

const cloudSave = createCloudSave({
  read: readProgress,
  write: writeProgress,
  // 진행 상황은 지워졌는데 맞춘 표시만 남아 있으면 '다 써 버렸다'로 읽혀 계정 것까지 준다. 그때는 표시를 버리고 계정 것을 받는다
  loadMeta: () => (preferences.get('gacha', null) ? preferences.get('cloud', null) : null),
  saveMeta: meta => preferences.set('cloud', meta),
  onStatus: status => {
    const line = document.getElementById('saveLine');
    line.hidden = false;
    line.textContent = status.ok ? '키보드와 포인트를 계정에 저장했다.' : '계정에 저장하지 못했다. 이 기기에는 남아 있다.';
    if (!status.ok) ui.log('warn', `account save failed: ${status.message}`);
  }
});

// C major 한 옥타브: 낱말 안 몇 번째 글자인지로 음을 고른다(도레미…)
const C_MAJOR_MIDI = Object.freeze([72, 74, 76, 77, 79, 81, 83, 84]);

// 컴퓨터 디펜스 설치 모드: 마우스는 유령 타워 미리보기, 누르거나 탭하면 그 자리에 설치(길·컴퓨터 둘레·다른 타워 위는 거절).
// 입력창 포커스는 그대로 두어 키보드로 계속 칠 수 있게 한다
function bindDefensePointer(canvas) {
  if (!canvas) return;
  const localPoint = event => {
    const rect = canvas.getBoundingClientRect();
    const zoom = designZoom(rect.width, rect.height);
    return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
  };
  const activeRenderer = () => (settings.mode === 'defense' && (run.engine?.buildMode || run.engine?.phase === 'draft' || run.engine?.phase === 'tower-pick' || renderers.defense?.deckRect) && run.engine.status === 'running' ? renderers.defense : null);
  canvas.addEventListener('pointermove', event => {
    const renderer = activeRenderer();
    const point = renderer ? localPoint(event) : null;
    renderers.defense?.setPointer(point);
    // 카드 위에 올라가면 '틱'
    if (point && run.engine?.phase === 'draft') {
      const index = renderers.defense.draftCardAt(point.x, point.y);
      if (index >= 0 && index !== run.hoveredCard) sound.play('cardHover');
      run.hoveredCard = index;
    }
  });
  canvas.addEventListener('pointerleave', () => renderers.defense?.setPointer(null));
  canvas.addEventListener('pointerdown', event => {
    if (settings.mode !== 'defense' || run.engine?.status !== 'running') return;
    const point = localPoint(event);
    // 오른쪽 위 카드 덱: 누르면 고른 카드 목록을 열고 닫는다. 열려 있을 때 다른 곳을 누르면 닫기만 한다
    const deckRenderer = renderers.defense;
    if (deckRenderer?.deckButtonAt(point.x, point.y) || deckRenderer?.deckOpen) {
      event.preventDefault();
      const open = deckRenderer.deckButtonAt(point.x, point.y) ? deckRenderer.toggleDeck() : deckRenderer.toggleDeck(false);
      sound.play(open ? 'cardHover' : 'uiClick');
      ui.elements.hiddenInput?.focus({ preventScroll: true });
      return;
    }
    // 집중 핫픽스: 타워를 누르면 그 타워 +2(고를 수 없는 타워면 안내)
    if (run.engine.phase === 'tower-pick') {
      event.preventDefault();
      const tower = run.engine.towerAt(deckRenderer?.toField(point.x, point.y));
      if (tower) run.engine.pickTower(tower);
      ui.elements.hiddenInput?.focus({ preventScroll: true });
      return;
    }
    // 강화 카드 고르기 중: 카드를 누르면 그 카드, 다른 곳은 무시
    if (run.engine.phase === 'draft') {
      event.preventDefault();
      const index = renderers.defense?.draftCardAt(point.x, point.y) ?? -1;
      if (index >= 0) run.engine.chooseCard(index);
      ui.elements.hiddenInput?.focus({ preventScroll: true });
      return;
    }
    // 상점 칸을 누르면 그 품목 고르기(타워 → 설치 모드, 수리 → 바로 구매)
    const shopItem = renderers.defense?.shopItemAt(run.engine, point.x, point.y);
    if (shopItem) {
      event.preventDefault();
      run.engine.selectShopItem(shopItem);
      ui.elements.hiddenInput?.focus({ preventScroll: true });
      return;
    }
    const defenseRenderer = renderers.defense;
    // 설치 모드가 아닐 때: 강화 카드 버튼 → 강화·판매, 타워 → 고르기(이미 고른 타워를 다시 누르면 강화), 빈 곳 → 카드 닫기
    if (!run.engine.buildMode && defenseRenderer) {
      const computerSelected = defenseRenderer.selectedTowerId === 'computer';
      const selected = run.engine.towers.find(tower => tower.id === defenseRenderer.selectedTowerId);
      const action = defenseRenderer.cardActionAt(point.x, point.y);
      if (action && computerSelected) {
        event.preventDefault();
        if (action === 'upgrade') run.engine.upgradeComputer();
        return;
      }
      if (action && selected) {
        event.preventDefault();
        if (action === 'upgrade') run.engine.upgradeTower(selected);
        else if (action === 'sell') run.engine.sellTower(selected);
        return;
      }
      const tower = run.engine.towerAt(defenseRenderer.toField(point.x, point.y));
      // 컴퓨터를 누르면 컴퓨터 강화 카드(이미 골랐으면 바로 강화)
      if (!tower && defenseRenderer.isComputerAt(point.x, point.y)) {
        event.preventDefault();
        if (computerSelected) run.engine.upgradeComputer();
        else {
          defenseRenderer.selectTower('computer');
          sound.play('lock');
        }
        ui.elements.hiddenInput?.focus({ preventScroll: true });
        return;
      }
      if (tower) {
        event.preventDefault();
        if (selected === tower) run.engine.upgradeTower(tower);
        else {
          defenseRenderer.selectTower(tower.id);
          sound.play('lock');
        }
      } else defenseRenderer.selectTower(null);
      ui.elements.hiddenInput?.focus({ preventScroll: true });
      return;
    }
    const renderer = activeRenderer();
    if (!renderer) return;
    event.preventDefault();
    run.engine.placeAtPoint(renderer.toField(point.x, point.y));
    renderer.setPointer(event.pointerType === 'mouse' ? point : null);
  });
}

// 타워 발사음: 방화벽 = 화르륵, 허니팟 = (puddle 이벤트에서), 백신 = 레이저, EMP = 충전, 요격포 = 미사일 발사 → 0.18초 뒤 폭발, 관통 = 충전 후 긴 광선
function playTowerShotSound(tower) {
  const type = tower?.type;
  if (type === 'firewall') sound.play('ignite');
  else if (type === 'antivirus') sound.play('laserShot');
  else if (type === 'railgun') sound.play('railShot');
  else if (type === 'emp') sound.play('empCharge');
  else if (type === 'interceptor') {
    sound.play('missileLaunch');
    sound.play('missileBoom', { delay: 0.18 });
  }
}

// 컴퓨터 디펜스 전용 이벤트(소리·로그). 처리했으면 true, 공통 처리(lock·mistake 등)는 false
function handleDefenseEvent(type, payload) {
  switch (type) {
    case 'keystroke': {
      // 타자 연주: 맞게 친 글자마다 C major 음을 올라간다
      const index = Math.max(0, (run.engine?.typed?.length ?? 1) - 1);
      sound.play('key', { character: run.lastCharacter });
      sound.play('rhythmHit', { frequency: midiToFrequency(C_MAJOR_MIDI[index % (C_MAJOR_MIDI.length - 1)]), judgement: 'great' });
      return true;
    }
    case 'throw':
      sound.play('key', { character: run.lastCharacter });
      // 낱말 끝: 한 옥타브 위 도로 해결되는 짧은 아르페지오
      sound.play('rhythmWord', { frequency: midiToFrequency(C_MAJOR_MIDI.at(-1)) });
      if (payload.target?.kind === 'bug') sound.play('throwPhone');
      if (payload.tier > run.lastTier) {
        sound.play('tierUp', { tier: payload.tier });
        pulseClass(ui.elements.arcadeStage, 'tier-flash', 600);
      }
      run.lastTier = payload.tier;
      return true;
    case 'spawn':
      sound.play('spawnRobot', { type: ATTACK_TYPES[payload.bug.type]?.boss ? 'boss' : 'basic' });
      return true;
    case 'word-done':
      sound.play('rhythmWord', { frequency: midiToFrequency(C_MAJOR_MIDI.at(-1)) });
      sound.play('itemSpawn');
      return true;
    case 'boss-phase':
      sound.play('explode');
      sound.play('tierUp', { tier: 4 });
      pulseClass(ui.elements.arcadeStage, 'shake', 500);
      ui.log('err', `💢 ${payload.label} 2페이즈. 빨라지고 졸개를 부르고 타워를 잠근다`);
      return true;
    case 'boss-summon':
      sound.play('spawnRobot', { type: 'basic' });
      return true;
    case 'draft': {
      // 카드가 한 장씩 깔리는 '샥' → 뒤집힐 때 등급음, 전설이 있으면 등장음까지(화면 연출 시간과 맞춘다)
      payload.hand.forEach((id, index) => {
        const rarity = CARD_RARITY_ORDER.indexOf(cardById(id)?.rarity);
        sound.play('cardDeal', { delay: index * 0.14 });
        sound.play('cardReveal', { delay: index * 0.14 + 0.34, rarity: Math.max(0, rarity) });
        if (rarity === 3) sound.play('cardLegend', { delay: index * 0.14 + 0.34 });
      });
      ui.log('info', `🃏 WAVE ${payload.wave} 돌파. 카드 ${payload.hand.length}장 중 1장을 고른다`);
      return true;
    }
    case 'tower-pick':
      sound.play('cardReveal', { rarity: 2 });
      ui.log('info', `🛠 집중 핫픽스. 강화할 타워 ${payload.remaining}개를 누르거나 번호 키로 고른다(각각 +${payload.levels})`);
      return true;
    case 'tower-pick-denied':
      sound.play('error');
      return true;
    case 'tower-pick-done':
      ui.log('info', '🛠 집중 핫픽스 완료');
      return true;
    case 'pierce':
      return true;
    case 'card-picked': {
      const card = cardById(payload.card);
      sound.play('cardPick', { rarity: Math.max(0, CARD_RARITY_ORDER.indexOf(payload.rarity)) });
      emitSparks(ui.elements.arcadeStage, { color: { common: '#9fb3c8', rare: '#36e2ff', epic: '#c77dff', legendary: '#ffc94d' }[payload.rarity] ?? '#36e2ff', count: payload.rarity === 'legendary' ? 28 : 12 });
      if (payload.rarity === 'legendary') pulseClass(ui.elements.arcadeStage, 'tier-flash', 700);
      if (card) ui.log('info', `${card.icon} ${card.name}: ${card.text}`);
      return true;
    }
    case 'jackpot':
      sound.play('gachaReveal', { rarity: 3 });
      ui.log('info', `🎰 잭팟! 코인 +${payload.coins}`);
      return true;
    case 'shutter-block':
      sound.play('lock');
      ui.log('info', '🚪 방화 셔터가 공격을 막았다');
      return true;
    case 'counter-hack':
      sound.play('zap');
      return true;
    case 'kill-blast':
      sound.play('missileBoom');
      return true;
    case 'backup-restore':
      sound.play('tierUp', { tier: 4 });
      pulseClass(ui.elements.arcadeStage, 'tier-flash', 600);
      ui.log('warn', `💾 백업 서버 가동. 체력 ${payload.health}으로 복구했다`);
      return true;
    case 'tower-locked':
      sound.play('error');
      ui.log('warn', `🔒 ${TOWER_TYPES[payload.tower.type].label}가 ${payload.seconds ?? 3}초 잠겼다`);
      return true;
    case 'air-warning':
      sound.play('warning', { remainingSeconds: 1 });
      ui.log('warn', '✈ 드론 출현. 요격포(5)·EMP포(4)·컴퓨터만 맞힌다');
      return true;
    case 'bug-blocked':
      return true;
    case 'puddle':
      sound.play('honeyLob');
      sound.play('honeySplat', { delay: 0.32 });
      return true;
    case 'tower-sold':
      sound.play('sell');
      ui.log('info', `💰 ${TOWER_TYPES[payload.tower.type].label} 판매 (+${payload.refund}🪙)`);
      return true;
    case 'bug-hit':
      sound.play('robotHit', { type: 'tank', weapon: 'phone', remainingHp: payload.bug.hp });
      return true;
    case 'bug-kill':
      sound.play('robotKill', { type: ATTACK_TYPES[payload.bug.type]?.boss ? 'boss' : 'basic', combo: run.engine?.combo ?? 1, tier: getTierIndex(run.engine?.combo ?? 1), withReward: payload.source === 'typing' });
      if (ATTACK_TYPES[payload.bug.type]?.boss) {
        run.engine?.hitStop?.(0.2);
        ui.log('ok', payload.bug.type === 'rootkit' ? '👑 루트킷 격파! 권한 회수' : '🔓 랜섬웨어 격파!');
      }
      return true;
    case 'tower-shot':
      playTowerShotSound(payload.tower);
      return true;
    case 'splash':
      sound.play('empBlast', { delay: 0.15 });
      return true;
    case 'air-jammed':
      sound.play('zap', { delay: 0.15 });
      return true;
    case 'guardian-spawn':
      sound.play('powerUp');
      ui.log('ok', payload.respawn ? '🤖 가디언 봇 재출동!' : '🤖 가디언 봇 출동!');
      return true;
    case 'guardian-hit':
      sound.play('robotHit', { type: 'basic', weapon: 'laptop', remainingHp: payload.bug.hp });
      return true;
    case 'guardian-hurt':
      sound.play('hit');
      return true;
    case 'boss-laser-charge':
      sound.play('bossLaserCharge');
      return true;
    case 'boss-laser':
      sound.play('bossLaser');
      return true;
    case 'guardian-down':
      sound.play('explode');
      ui.log('warn', `🤖 가디언 봇이 쓰러졌다. 8초 뒤 다시 나온다`);
      return true;
    case 'guard-shot':
      sound.play('throwPhone');
      return true;
    case 'guard-hit':
      if (payload.bug) sound.play('laserShot');
      return true;
    case 'computer-upgraded':
      sound.play('upgrade', { maxed: payload.maxed });
      ui.log('ok', `🖥 컴퓨터 Lv.${payload.level}${payload.maxed ? ` ★ ${payload.stats.perk}` : ''}: 체력 ${Math.round(run.engine.health)}/${run.engine.maxHealth} (-${payload.price}🪙)`);
      renderInputBar();
      return true;
    case 'honey-step':
      sound.play('honeyStep');
      return true;
    case 'coins':
      if (payload.reason !== 'tower') sound.play('itemSpawn');
      return true;
    case 'build-mode':
      sound.play('lock');
      ui.log('info', `🛠 ${TOWER_TYPES[payload.tower].label} ${payload.upgrade ? '업그레이드' : '설치'}: 길이 아닌 곳을 누르거나 자리 번호 키 · Esc 취소`);
      return true;
    case 'place-denied':
      sound.play('error');
      ui.log('warn', { path: '근처에 빈자리가 없다', computer: '근처에 빈자리가 없다', blocked: '다른 타워와 너무 가깝다', outside: '들판 밖이다', 'max-level': '이미 최고 레벨이다', 'max-towers': `타워는 ${DEFENSE_RULES.maxTowers}개까지다`, coins: `코인이 모자란다 (${payload.price}🪙)` }[payload.reason] ?? '여기에는 세울 수 없다');
      return true;
    case 'build-cancel':
      ui.log('info', '설치 취소');
      return true;
    case 'tower-built':
    case 'tower-upgraded':
      // 설치는 낙하가 끝나 착지하는 0.45초에 '쿵', 강화는 충전 → 터짐 화음
      if (type === 'tower-built') sound.play('towerLand', { delay: 0.45 });
      else sound.play('upgrade', { maxed: Boolean(payload.perk) });
      ui.log('ok', `🛡 ${TOWER_TYPES[payload.tower.type].label} ${type === 'tower-built' ? `설치${payload.nudged ? '(빈자리로 옮김)' : ''}` : `Lv.${payload.tower.level}${payload.perk ? ` ★ ${payload.perk.label}` : ''}`} (-${payload.price}🪙)`);
      return true;
    case 'repair':
      sound.play('powerUp');
      ui.log('ok', `🔧 컴퓨터 수리. 체력 ${Math.round(payload.health)}`);
      return true;
    case 'shop-denied':
      sound.play('error');
      ui.log('warn', { coins: `코인이 모자란다 (${payload.coins}/${payload.price}🪙)`, 'no-slot': '설치·업그레이드할 자리가 없다', full: '체력이 이미 가득하다' }[payload.reason] ?? '살 수 없다');
      return true;
    case 'wave-intro':
      sound.play('warning', { remainingSeconds: 1 });
      bgm.setTempoBpm(payload.bpm);
      ui.log('warn', `🌊 WAVE ${payload.wave}: BPM ${payload.bpm}${payload.tierUp ? `. ⚠ 적이 v${payload.tier}로 강해졌다` : ''}`);
      return true;
    case 'wave-start':
      bgm.setTempoBpm(payload.bpm);
      return true;
    case 'breakpoint':
      sound.play('glassCrack');
      ui.log('ok', `⏸ 브레이크포인트. 모든 적이 ${payload.seconds}초 멈춘다`);
      return true;
    case 'wave-clear':
      sound.play('newRecord');
      ui.log('ok', `WAVE ${payload.wave} CLEAR (+${payload.bonus}🪙${payload.perfect ? ' · 무피해' : ''})`);
      return true;
    case 'boss-appear':
      sound.play('explode');
      pulseClass(ui.elements.arcadeStage, 'shake', 400);
      ui.log('err', payload.bug?.type === 'rootkit' ? '👑 최종 보스 루트킷 등장! 체력 절반에서 2페이즈' : '🔒 랜섬웨어 등장! 체력 절반에서 2페이즈');
      return true;
    case 'danger':
      sound.play('warning', { remainingSeconds: 1 });
      ui.log('err', '⚠ 컴퓨터 체력 30% 아래. 수리(patch)한다');
      return true;
    case 'damage':
      sound.play('lifeLost');
      sound.play('glassCrack');
      run.engine?.hitStop?.(0.08);
      pulseClass(ui.elements.arcadeStage, 'shake', 300);
      ui.log('err', `해킹 공격이 컴퓨터에 닿았다. 체력 ${Math.max(0, Math.round(payload.health))}`);
      renderInputBar();
      return true;
    case 'goal':
      sound.play('newRecord');
      run.engine?.hitStop?.(0.22);
      pulseClass(ui.elements.arcadeStage, 'tier-flash', 900);
      ui.log('ok', '🛡 25웨이브를 다 막았다!');
      return true;
    default:
      return false;
  }
}

// 게임 상황 → BGM: 던지기는 콤보 단계, 구조는 SLA 위기도. 아이템 효과가 끝나면 종료음.
function updateArcadeMusic(snapshot) {
  if (settings.mode === 'rhythm') return;
  if (settings.mode === 'defense') {
    // 웨이브 BPM(110→130)은 wave 이벤트로, 위험(체력 30% 미만)이면 고음을 깎아 먹먹하게
    bgm.setIntensity(snapshot.danger ? 2 : Math.min(2, Math.floor((snapshot.wave - 1) / 2)));
    bgm.setTempoBpm(snapshot.bpm);
    bgm.setMuffled(snapshot.danger && snapshot.status === 'running');
    return;
  }
  const powerActive = snapshot.powerRemaining > 0;
  if (run.powerActive && !powerActive) sound.play('powerDown');
  run.powerActive = powerActive;
  if (settings.mode === 'battery') {
    const danger = snapshot.myCells < 1.5 ? 2 : snapshot.myCells < 2.5 ? 1 : 0;
    bgm.setIntensity(Math.max(danger, snapshot.tierProgress.index), { tempoBoost: snapshot.myCells < 1.5 ? 1.08 : 1, power: powerActive });
  } else {
    bgm.setIntensity(snapshot.lives <= 1 ? Math.max(snapshot.tierProgress.index, 1) : snapshot.tierProgress.index, { power: powerActive });
  }
}

// 리듬 모드는 BGM 대신 게임이 직접 박자에 맞춘 반주를 낸다. 곡을 고르는 동안(시작 전)에는 대기 음악을 튼다
function startMusic() {
  if (settings.mode === 'rhythm') {
    if (run.engine?.status === 'ready' && !isPvp()) bgm.play('lobby');
    else bgm.stop();
    return;
  }
  // 휴대폰 던지기 보스전(경고~싸움)에는 전용 곡. 보스를 쓰러뜨리거나 새 판을 시작하면 원래 곡으로 돌아온다
  const bossWave = settings.mode === 'throw' && ['warning', 'fight'].includes(run.engine?.bossPhase);
  bgm.play(bossWave ? 'boss' : settings.mode);
}

// ---------- 배터리 구조 판 준비(혼자 하기) ----------
// 상대는 라인업 순서대로(이기면 다음 상대), 날씨는 판마다 무작위(같은 날씨 연속 없음), 아이템은 12종 무작위
const batteryPrep = {
  ladder: Math.max(0, Number(preferences.get('batteryLadder', 0)) || 0),
  mirror: preferences.get('batteryMirror', null),
  weather: pickWeather(Math.random, preferences.get('batteryWeather', null))
};

const currentPersona = () => PERSONA_ORDER[batteryPrep.ladder % PERSONA_ORDER.length];

function batteryMatchOptions() {
  return { persona: currentPersona(), weather: batteryPrep.weather, mirrorProfile: batteryPrep.mirror ?? undefined };
}

// 배터리 판 꾸미기 이벤트(성격 대사·날씨·새 아이템). 소리·기록만, 그림은 화면(BatteryRenderer)이 한다. 처리했으면 true
function handleBatteryModeEvent(type, payload) {
  switch (type) {
    case 'taunt':
      return true;
    case 'attack-blocked':
      sound.play('glassCrack');
      ui.log('warn', `${rivalName()}이(가) 내 공격을 막았다`);
      return true;
    case 'block':
      sound.play('powerUp');
      ui.log('ok', `${rivalName()}의 공격을 막았다. +0.5칸`);
      return true;
    case 'big-wave':
      sound.play('splash');
      ui.log('warn', '🌊 큰 파도! 두 탑이 가라앉는다');
      return true;
    case 'reflect':
      sound.play('glassCrack');
      ui.log(payload.attacker === 'me' ? 'err' : 'ok', payload.attacker === 'me' ? '🪞 반사 방패에 막혀 되레 뺏겼다' : '🪞 반사 방패! 뺏으려던 걸 되돌려 받았다');
      return true;
    case 'trap-sprung':
      sound.play(payload.victim === 'me' ? 'lifeLost' : 'powerUp');
      ui.log(payload.victim === 'me' ? 'err' : 'ok', payload.victim === 'me' ? `🪤 함정 셀이었다! −${Math.round((payload.item.trapLoss ?? 1) * 10) / 10}칸` : `🪤 ${rivalName()}이(가) 함정에 걸렸다`);
      return true;
    case 'magnet-take':
      sound.play(payload.owner === 'me' ? 'itemSpawn' : 'error');
      return true;
    case 'immune-block':
      sound.play('glassCrack');
      ui.log(payload.attacker === 'me' ? 'warn' : 'ok', payload.attacker === 'me' ? `💊 ${rivalName()}이(가) 면역 중이라 못 뺏었다` : '💊 면역! 뺏기를 막았다');
      return true;
    default:
      return false;
  }
}

// 판이 끝나면: 이겼으면 다음 상대, 내 습관을 미러봇용으로 기억, 다음 판 날씨를 새로 뽑는다
function advanceBatteryPrep(summary) {
  if (summary.mode !== 'battery' || isPvp() || summary.autoPlay) return;
  if (summary.outcome === 'rescued' || summary.outcome === 'rival-sunk') {
    batteryPrep.ladder++;
    preferences.set('batteryLadder', batteryPrep.ladder);
  }
  batteryPrep.mirror = mirrorProfile(summary);
  preferences.set('batteryMirror', batteryPrep.mirror);
  preferences.set('batteryWeather', batteryPrep.weather);
  batteryPrep.weather = pickWeather(Math.random, batteryPrep.weather);
}

// 준비 판: 혼자 하기에서 아직 시작 전일 때만 보인다
function updateBatteryPrep() {
  const panel = document.getElementById('batteryPrep');
  if (!panel) return;
  const show = settings.mode === 'battery' && !isPvp() && run.engine?.status === 'ready';
  panel.hidden = !show;
  if (!show) return;
  const personaKey = currentPersona();
  const persona = PERSONAS[personaKey];
  const round = Math.floor(batteryPrep.ladder / PERSONA_ORDER.length) + 1;
  const weather = WEATHERS[batteryPrep.weather];
  const order = `${batteryPrep.ladder % PERSONA_ORDER.length + 1}/${PERSONA_ORDER.length}${round > 1 ? `, ${round}회차` : ''}`;
  const rival = document.getElementById('prepRival');
  rival.style.setProperty('--persona', persona.look.glow);
  rival.replaceChildren(
    document.createTextNode('이번 상대는 '),
    Object.assign(document.createElement('b'), { textContent: persona.name }),
    document.createTextNode(`(${order}). ${persona.blurb}`)
  );
  document.getElementById('prepWeather').textContent = `날씨는 ${weather.name}. ${weather.blurb}`;
}

// ---------- 내 손 기록 ----------
// 연습에서 친 글자마다 손놀림 시간을 재고(recorder), 판이 끝나거나 그만둘 때 이 기기에 저장한다
const hand = { profile: normalizeProfile(preferences.get('skill', null)), recorder: createRecorder(), ghost: null };

function saveHand(profile) {
  hand.profile = profile;
  preferences.set('skill', profile);
  cloudSave.changed();
}

// 고정 시간 연습에서만 지난 최고 기록과 경주한다
function currentGhost() {
  const racing = settings.mode === 'practice' && settings.practiceVariant === 'timed';
  return racing ? hand.profile.ghosts[ghostKey(settings.languageKey, settings.durationSeconds)] ?? null : null;
}

// 판을 끝내지 않고 나가도 그때까지 잰 손놀림은 남긴다
function keepUnfinishedSamples() {
  const samples = hand.recorder.drain();
  if (samples.length) saveHand(applySamples(hand.profile, samples));
}

// 끝난 연습 판을 기록에 더하고 결과창의 손놀림 칸을 그린다
function finishHandRun(engine, summary) {
  const section = document.getElementById('handSection');
  if (settings.mode !== 'practice') {
    section.hidden = true;
    return;
  }
  const samples = hand.recorder.drain();
  let profile = applySamples(hand.profile, samples);
  profile = addRun(profile, { cpm: summary.charactersPerMinute, accuracy: summary.accuracy, language: settings.languageKey, mode: summary.mode, at: Date.now() });
  let replaced = false;
  if (settings.practiceVariant === 'timed') {
    ({ profile, replaced } = challengeGhost(profile, ghostKey(settings.languageKey, settings.durationSeconds),
      { perSecond: engine.correctPerSecond, seconds: settings.durationSeconds, accuracy: summary.accuracy }));
  }
  saveHand(profile);
  renderHandSection({ engine, samples, profile, tokenPool: getTokenPool(settings.languageKey), replacedGhost: replaced && !hand.ghost, onDrill: startDrill });
}

function startDrill() {
  settings.practiceVariant = 'drill';
  preferences.set('practiceVariant', 'drill');
  enterMode('practice');
}

// ---------- 코드 쓰기 ----------
// 지금 언어에서 고른 코드. 언어를 바꿔 그 문제가 없으면(SQL) 첫 문제로 간다
function currentPieceId() {
  const pieces = CODE_PIECES[settings.languageKey];
  return Object.hasOwn(pieces, settings.codePiece) ? settings.codePiece : Object.keys(pieces)[0];
}

const pieceBestKey = pieceId => `best:code:${settings.languageKey}:${pieceId}`;

// 코드마다 가장 빠른 타수를 기기에 남긴다
function recordPieceBest(summary) {
  const key = pieceBestKey(summary.pieceId);
  if (!(summary.charactersPerMinute > (Number(preferences.get(key, 0)) || 0))) return false;
  preferences.set(key, summary.charactersPerMinute);
  return true;
}

function renderPieceSelect() {
  const select = document.getElementById('pieceSelect');
  document.getElementById('piecePick').hidden = !isCoding();
  if (!isCoding()) return;
  select.replaceChildren(...Object.keys(CODE_PIECES[settings.languageKey]).map(pieceId => {
    const best = Number(preferences.get(pieceBestKey(pieceId), 0)) || 0;
    return new Option(`${CODE_PROBLEMS[pieceId].title}${best ? ` (${best}타)` : ''}`, pieceId);
  }));
  select.value = currentPieceId();
}

function choosePiece(pieceId) {
  settings.codePiece = pieceId;
  preferences.set('codePiece', pieceId);
  resetGame();
  focusTypingArea();
}

function chooseNextPiece() {
  const pieceIds = Object.keys(CODE_PIECES[settings.languageKey]);
  choosePiece(pieceIds[(pieceIds.indexOf(currentPieceId()) + 1) % pieceIds.length]);
}

function createEngine() {
  if (!isArcade()) {
    if (isCoding()) {
      const pieceId = currentPieceId();
      return new CodeEngine({ code: CODE_PIECES[settings.languageKey][pieceId], pieceId, onEvent: handlePracticeEvent });
    }
    if (isDrill()) {
      const tokenPool = getTokenPool(settings.languageKey);
      return new DrillEngine({ tokenPool, targets: weakPairs(hand.profile, tokenPool), onEvent: handlePracticeEvent });
    }
    if (isTimeAttack()) return new TimeAttackEngine({ tokenPool: getTokenPool(settings.languageKey), onEvent: handlePracticeEvent });
    return new TypingEngine({
      tokenPool: getTokenPool(settings.languageKey),
      durationSeconds: settings.durationSeconds,
      onEvent: handlePracticeEvent
    });
  }
  if (isPvp() && pvpConnected()) return createPvpEngine();
  const config = modeConfig();
  const rhythmOptions = settings.mode === 'rhythm' ? { songId: settings.rhythmSong, difficulty: settings.rhythmDifficulty, rhythmOptions: settings.rhythmOptions } : {};
  return config.createEngine({
    ...rhythmOptions,
    tokenPool: getTokenPool(settings.languageKey), level: settings.level, onEvent: handleArcadeEvent,
    narrow: ui.elements.arcadeCanvas.getBoundingClientRect().width < NARROW_WIDTH || window.innerWidth < NARROW_WIDTH
  });
}

function resetGame() {
  endPause();
  keepUnfinishedSamples();
  hand.ghost = currentGhost();
  flushBalanceReport();
  stopTicking();
  cancelAnimationFrame(run.frameId);
  run.generation++;
  run.sessionPromise = null;
  run.submitted = false;
  run.submitting = false;
  run.lastTier = 0;
  run.powerActive = false;
  run.engine = createEngine();
  renderPieceSelect();
  rhythmMusic.reset();
  bgm.setIntensity(0);
  bgm.duck(false);
  ui.hideResult();
  run.lastResult = null;
  if (isArcade()) {
    const config = modeConfig();
    fitArcadeCanvas();
    renderers[settings.mode] ??= new config.Renderer(ui.elements.arcadeCanvas);
    const rhythm = settings.mode === 'rhythm';
    ui.elements.arcadeTitle.textContent = rhythm ? `${settings.rhythmSong}.mid` : config.title;
    ui.elements.arcadeHint.textContent = `${LANGUAGES[settings.languageKey].label} · ${rhythm ? rhythmLabel() : DIFFICULTY_LEVELS[settings.level].label}`;
    // 처음 하는 모드면 이번 판에 따라 하기를 건다(PvP·자동 연주 제외)
    if (!isPvp() && !run.engine.options?.autoPlay) coach.begin(settings.mode);
    else coach.stop();
    startFrameLoop();
  } else {
    coach.stop();
    ui.elements.fileName.textContent = LANGUAGES[settings.languageKey].file;
    ui.renderToken(run.engine, { languageKey: settings.languageKey });
    updateKeyboardHint();
  }
  updateBatteryPrep();
  renderStats();
  renderInputBar();
  updateFocusState();
  updateCoachReplay();
}

// ---------- 리듬 곡 선택 ----------
const rhythmLabel = () => `${getSong(settings.rhythmSong).title} · ${RHYTHM_DIFFICULTIES[settings.rhythmDifficulty].label}`;

// 곡·난이도별 레벨 숫자: 고정 시드로 악보를 한 번 만들어 재고 언어별로 기억한다(글자 수가 낱말 길이에 따라 조금 달라서)
const rhythmLevelCache = new Map();
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
function rhythmLevel(songId, difficulty) {
  const key = `${settings.languageKey}:${songId}:${difficulty}`;
  if (!rhythmLevelCache.has(key)) {
    let level = 1;
    try {
      level = new RhythmEngine({ tokenPool: getTokenPool(settings.languageKey), random: seededRandom(7), songId, difficulty }).levelNumber();
    } catch (error) {
      /* 낱말이 모자란 언어 등: 1로 표시 */
    }
    rhythmLevelCache.set(key, level);
  }
  return rhythmLevelCache.get(key);
}

// EXPERT 말고는 악보를 다시 짜서(2026-12-31) 예전 점수와 견줄 수 없다 → 새 자리에 기록한다
const rhythmBestKey = (songId, difficulty) => `${songId}:${difficulty}${difficulty === 'expert' ? '' : ':v2'}`;
// 곡·난이도별 최고 기록 {score, rank}(이 기기). 점수가 더 높을 때만 바꾼다
function rhythmBest(songId, difficulty) {
  const all = preferences.get('rhythmBest', {});
  return all && typeof all === 'object' ? all[rhythmBestKey(songId, difficulty)] ?? null : null;
}
// 점수·EX 비율·클리어 램프는 각각 따로 더 좋은 것을 남긴다(램프: FAILED < ASSIST < EASY < CLEAR < HARD < FC < AP).
// 자동 연주는 기록하지 않는다. 예전 기록의 mark(FC/AP)는 램프로 이어 쓴다
function recordRhythmBest(summary) {
  if (summary.autoPlay) return;
  const all = { ...(preferences.get('rhythmBest', {}) || {}) };
  const key = rhythmBestKey(summary.songId, summary.difficulty);
  const previous = all[key] ?? null;
  const previousLamp = lampOfRecord(previous);
  const lamp = lampOrder(summary.clearLamp) > lampOrder(previousLamp) ? summary.clearLamp : previousLamp;
  const better = !previous || summary.score > previous.score;
  const previousEx = Number.isFinite(previous?.exRate) ? previous.exRate : -1;
  const exRate = Number.isFinite(summary.exRate) ? Math.max(summary.exRate, previousEx) : previousEx;
  all[key] = {
    score: better ? summary.score : previous.score,
    rank: better ? summary.rank : previous.rank,
    ...(lamp ? { lamp } : {}),
    ...(exRate >= 0 ? { exRate } : {})
  };
  preferences.set('rhythmBest', all);
}

// 결과의 평균 타이밍을 남겨 다음 곡 선택에서 오프셋 추천에 쓴다(노트 20개 이상 친 판만)
function rememberRhythmTiming(summary) {
  const hits = summary.judgements.perfect + summary.judgements.great + summary.judgements.good + summary.judgements.bad;
  if (summary.autoPlay || hits < 20) return;
  const suggested = Math.max(-200, Math.min(200, Math.round((summary.offsetMs + summary.averageDeltaMs) / 5) * 5));
  settings.rhythmLastDeltaMs = suggested;
  preferences.set('rhythmLastDelta', suggested);
}

// 옵션 바꾸기: 저장하고 악보를 새로 만든다(속도·모드가 엔진에 들어가므로)
function changeRhythmOptions(patch) {
  if (run.engine?.status !== 'ready') return;
  const next = normalizeRhythmOptions({ ...settings.rhythmOptions, ...patch });
  // 켠 쪽이 이기게: 노페일을 켜면 서든데스·퍼펙트가, 서든데스·퍼펙트를 켜면 노페일이 꺼진다
  const adjusted = (patch.suddenDeath || patch.perfectOnly) ? normalizeRhythmOptions({ ...next, noFail: false, suddenDeath: patch.suddenDeath ?? next.suddenDeath, perfectOnly: patch.perfectOnly ?? next.perfectOnly })
    : patch.fadeIn ? normalizeRhythmOptions({ ...next, hidden: false, fadeIn: true }) : next;
  settings.rhythmOptions = adjusted;
  preferences.set('rhythmOptions', { ...adjusted });
  resetGame();
  sound.play('uiClick');
}

// 리듬 모드에서 아직 시작 전이면 곡 선택 화면을 보인다(시작하면 숨김)
function updateSongSelect() {
  const visible = settings.mode === 'rhythm' && run.engine?.status === 'ready' && !isPvp();
  renderSongSelect(ui.elements.songSelect, {
    visible,
    songId: settings.rhythmSong,
    difficulty: settings.rhythmDifficulty,
    focused: document.activeElement === ui.elements.hiddenInput,
    levelOf: rhythmLevel,
    bestOf: rhythmBest,
    options: settings.rhythmOptions,
    suggestedOffsetMs: settings.rhythmLastDeltaMs
  });
  if (!visible) songPreview.stop();
}

// 곡·난이도를 바꾸면 저장하고 악보를 새로 만든다. 곡이 바뀌면 미리듣기
function chooseRhythm({ songId = settings.rhythmSong, difficulty = settings.rhythmDifficulty }) {
  if (run.engine?.status !== 'ready') return;
  const songChanged = songId !== settings.rhythmSong;
  if (!songChanged && difficulty === settings.rhythmDifficulty) return;
  settings.rhythmSong = songId;
  settings.rhythmDifficulty = difficulty;
  preferences.set('rhythmSong', songId);
  preferences.set('rhythmDifficulty', difficulty);
  resetGame();
  refreshBoard();
  sound.play('uiClick');
  if (songChanged) {
    startMusic();
    songPreview.play(getSong(songId));
    // 미리듣기 동안 대기 음악을 줄였다가 끝나면 되돌린다
    bgm.duck(true);
    clearTimeout(run.previewDuckTimer);
    run.previewDuckTimer = setTimeout(() => bgm.duck(false), 8500);
  }
}

// 곡 선택 중 방향키: ↑↓ 곡, ←→ 난이도. 처리했으면 true
function handleSongSelectKey(event) {
  if (settings.mode !== 'rhythm' || run.engine?.status !== 'ready') return false;
  const moves = {
    ArrowUp: () => ({ songId: stepSong(settings.rhythmSong, -1) }),
    ArrowDown: () => ({ songId: stepSong(settings.rhythmSong, 1) }),
    ArrowLeft: () => ({ difficulty: stepDifficulty(settings.rhythmDifficulty, -1) }),
    ArrowRight: () => ({ difficulty: stepDifficulty(settings.rhythmDifficulty, 1) })
  };
  if (!moves[event.key]) return false;
  event.preventDefault();
  chooseRhythm(moves[event.key]());
  return true;
}

function bindSongSelect() {
  // 누르는 순간 입력칸이 포커스를 잃으면 목록이 다시 그려져 클릭이 사라진다. 포커스를 그대로 둔다
  ui.elements.songSelect.addEventListener('mousedown', event => event.preventDefault());
  ui.elements.songSelect.addEventListener('click', event => {
    const option = event.target.closest('[data-option]');
    if (option) {
      const delta = Number(option.dataset.delta) || 0;
      const kind = option.dataset.option;
      if (kind === 'speed') changeRhythmOptions({ speed: stepSpeed(settings.rhythmOptions.speed, delta) });
      else if (kind === 'offset') changeRhythmOptions({ offsetMs: settings.rhythmOptions.offsetMs + delta * 5 });
      else if (kind === 'offset-suggest' && Number.isFinite(settings.rhythmLastDeltaMs)) changeRhythmOptions({ offsetMs: settings.rhythmLastDeltaMs });
      else if (kind === 'gauge' && option.dataset.key) changeRhythmOptions({ gauge: option.dataset.key });
      else if (kind === 'toggle' && option.dataset.key) changeRhythmOptions({ [option.dataset.key]: !settings.rhythmOptions[option.dataset.key] });
      focusTypingArea();
      return;
    }
    if (event.target.closest('.song-more')) event.stopPropagation();
    if (event.target.closest('[data-start]')) {
      focusTypingArea();
      applyCharacter('a');
      return;
    }
    const row = event.target.closest('[data-song]');
    const chip = event.target.closest('[data-difficulty]');
    if (row) chooseRhythm({ songId: row.dataset.song });
    if (chip) chooseRhythm({ difficulty: chip.dataset.difficulty });
  });
}

// ---------- 화면 키보드(연습 모드 전용) ----------
function updateKeyboardHint() {
  if (isArcade()) return;
  const engine = run.engine;
  if (engine.status === 'finished') {
    keyboard.setNext(null);
    return;
  }
  keyboard.setNext(engine.wrongInBuffer > 0 ? 'Backspace' : engine.current.text[engine.cursor]);
}

// 연습·게임·리듬 화면의 키보드 표시는 따로 기억한다(게임은 기본 숨김, 리듬은 기본 보임)
const keyboardShown = () => (settings.mode === 'rhythm' ? settings.keyboardInRhythm
  : isArcade() ? settings.keyboardInGame : settings.keyboardVisible);

function applyKeyboardVisibility() {
  updateRhythmZones();
  const shown = keyboardShown();
  keyboard.setVisible(shown);
  ui.elements.keyboardToggle.hidden = false;
  ui.elements.keyboardToggle.title = `${isArcade() ? '게임 화면' : '화면'} 키보드 ${shown ? '숨기기' : '보이기'}`;
  ui.elements.keyboardToggle.classList.toggle('off', !shown);
  ui.elements.keyboardToggle.setAttribute('aria-pressed', String(shown));
  if (isArcade()) requestAnimationFrame(fitArcadeCanvas);
}

// 게임 화면 키보드: 잡고 있는 낱말의 다음 글자(오타가 있으면 Backspace)를 표시한다
// 리듬 시작 전(곡 선택~첫 원이 오기 직전)에는 키보드를 레인 4구역 색으로 칠해 둔다. 그 밖에는 끈다
function updateRhythmZones() {
  const engine = run.engine;
  let waiting = false;
  if (settings.mode === 'rhythm' && engine && engine.status !== 'finished') {
    if (engine.status === 'ready') waiting = true;
    else {
      const head = engine.headNote?.();
      waiting = Boolean(head) && head === engine.notes?.[0]
        && head.hitTime - (engine.gameTime - (engine.offset ?? 0)) > RHYTHM_RULES.startGrace;
    }
  }
  keyboard.showZones(waiting ? RHYTHM_LANES : null);
}

function updateArcadeKeyboardHint() {
  updateRhythmZones();
  if (!isArcade() || !keyboardShown()) return;
  const engine = run.engine;
  if (settings.mode === 'rhythm') {
    // 대문자는 소문자로 쳐도 되므로 Shift 없이 그 글자 키만 표시
    const next = engine?.status === 'running' ? engine.nextCharacter() : null;
    keyboard.setNext(next && /[A-Z]/.test(next) ? next.toLowerCase() : next);
    return;
  }
  const target = engine?.target;
  if (!target || engine.status === 'finished') {
    keyboard.setNext(null);
    return;
  }
  keyboard.setNext(target.token.text[engine.typed.length - (engine.wrongInBuffer > 0 ? 1 : 0)] ?? null);
}

// ---------- 입력 ----------
// 방패봇 뒤에 잠긴 낱말을 쳤으면 왜 안 쳐지는지 알려 준다
function explainLockedWord(character) {
  const engine = run.engine;
  if (engine.openTargets?.().some(entity => entity.token.text[0] === character && engine.friendTypedOn(entity) !== null)) {
    showInputNotice(`${withParticle(pvp.opponentName, '이', '가')} 치고 있는 낱말이다`);
    return;
  }
  const locked = engine.robots?.some(robot => robot.token?.text[0] === character && robot.state === 'walking' && !robot.doomed && engine.isGuarded(robot));
  if (locked) showInputNotice('자물쇠 낱말은 앞의 방패봇부터 잡는다');
}

// 숨은 textarea의 값 변화를 글자·지우기로 바꾼다(input.js). 모바일 조합 입력·스와이프·자동수정도 같은 규칙.
const shiftTracker = createShiftTracker();
const inputDiffer = createInputDiffer({
  onCharacter: character => applyCharacter(character),
  resolveCase: character => shiftTracker.resolve(character),
  onBackspace: () => applyBackspace(false),
  onIgnored: () => warnIme(),
  onHangul: () => showInputNotice('한→영 자동 변환'),
  onEnter: () => applyEnter()
});

function resetInputBuffer() {
  ui.elements.hiddenInput.value = inputDiffer.reset();
}

function warnIme() {
  showInputNotice('한/영 키를 눌러 영문으로 바꾼다');
  if (Date.now() - run.lastImeWarning < IME_WARNING_INTERVAL_MS) return;
  run.lastImeWarning = Date.now();
  ui.log('warn', '영문 자판에 없는 글자는 무시된다. 키보드를 영문으로 바꾼다');
}

// PvP는 카운트다운이 끝나야 입력을 받는다(로비·대기 중 입력이 엔진에 들어가지 않게)
const pvpInputBlocked = () => isPvp() && pvp.phase !== 'playing';

function applyCharacter(character) {
  if (clock.isPaused()) {
    if (isArcade()) return;
    endPause();
  }
  if (pvpInputBlocked()) return;
  run.lastCharacter = character;
  startMusic();
  const engine = run.engine;
  if (isArcade()) {
    const result = engine.input(character, now());
    if (result?.accepted) keyboard.press(character, result.correct !== false);
    if (settings.mode === 'rhythm') {
      // 아무 키나 누르면 그 키가 속한 레인(키보드 1/4)이 빛난다: 감점(오타)이면 빨강, 아니면 레인 색. 첫 키로 곡이 시작되면 대기 음악을 끈다
      flashRhythmZone(character, result?.accepted && result.correct === false);
      if (result?.started) startMusic();
    }
    renderStats();
    renderInputBar();
    return;
  }
  if (engine.ignores?.(character)) return;
  const tokenNumberBefore = engine.tokenNumber;
  const pressed = { tokenNumber: engine.tokenNumber, text: engine.current.text, index: engine.typed.length, blocked: engine.wrongInBuffer > 0, atMs: now() };
  // 마지막 글자가 판을 끝내면 결과가 먼저 나가므로, 맞았는지는 넣기 전에 비교해 둔다
  if (engine.status !== 'finished') hand.recorder.record({ ...pressed, correct: pressed.text[pressed.index] === character });
  const result = engine.input(character, pressed.atMs);
  if (!result.accepted) return;
  keyboard.press(character, result.correct);
  if (engine.status === 'running') startTicking();
  ui.renderToken(engine, { full: engine.tokenNumber !== tokenNumberBefore });
  renderStats();
  updateKeyboardHint();
}

function applyBackspace(wholeToken) {
  if (clock.isPaused() && isArcade()) return;
  if (pvpInputBlocked()) return;
  const engine = run.engine;
  if (!engine.backspace(now(), { wholeToken }).accepted) return;
  if (isArcade()) {
    keyboard.press('Backspace', true);
    renderInputBar();
    return;
  }
  keyboard.press('Backspace', true);
  ui.renderToken(engine, { full: false });
  updateKeyboardHint();
}

// Enter — 연습: 지금 토큰을 틀린 것으로 하고 다음 토큰으로 / 게임: 친 낱말 지우기.
// 데스크톱은 keydown, 모바일은 줄바꿈 문자로 들어올 수 있어 둘 다 받되, 50ms 안의 중복은 한 번으로 친다
const ENTER_DEDUPE_MS = 50;
function applyEnter() {
  if (pvpInputBlocked() || (clock.isPaused() && isArcade())) return;
  const time = now();
  if (time - (run.lastEnterAt ?? -Infinity) < ENTER_DEDUPE_MS) return;
  run.lastEnterAt = time;
  const engine = run.engine;
  if (isArcade()) {
    if (engine.clearInput(time).accepted) {
      keyboard.press('Enter', true);
      renderInputBar();
    }
    return;
  }
  if (!engine.skipToken(time).accepted) return;
  keyboard.press('Enter', false);
  ui.renderToken(engine, { full: true });
  updateKeyboardHint();
}

// 뗀 키로 칠 수 있는 글자 후보: event.key, 소문자, 키 자리(KeyA→a, Digit1→1). O(1)
function releasedCharacters(event) {
  const candidates = [];
  if (typeof event.key === 'string' && event.key.length === 1) candidates.push(event.key, event.key.toLowerCase());
  const letter = /^Key([A-Z])$/.exec(event.code ?? '');
  if (letter) candidates.push(letter[1].toLowerCase());
  const digit = /^Digit([0-9])$/.exec(event.code ?? '');
  if (digit) candidates.push(digit[1]);
  if (event.code === 'Space') candidates.push(' ');
  return candidates;
}

const PENALTY_COLOR = '#ff2846';
// 키보드 구역과 리듬 화면의 레인(넓은 직사각형)을 함께 빛낸다
function flashRhythmZone(character, penalty = false) {
  const laneIndex = laneOfCharacter(character);
  const lane = RHYTHM_LANES[laneIndex];
  if (!lane) return;
  const color = penalty ? PENALTY_COLOR : lane.color;
  keyboard.flashZone(lane.fingers, color);
  renderers.rhythm?.flashLane?.(laneIndex, color);
}

// 리듬: 게임 입력칸에 초점이 없을 때(곡 목록을 보는 중 등)도 누른 키의 구역을 빛낸다(입력칸에 있으면 applyCharacter가 한다)
function handleRhythmZoneKeyDown(event) {
  if (settings.mode !== 'rhythm' || event.repeat || document.activeElement === ui.elements.hiddenInput) return;
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  const [character] = releasedCharacters(event);
  if (character) flashRhythmZone(character);
}

function handleRhythmKeyUp(event) {
  if (settings.mode !== 'rhythm' || run.engine?.status !== 'running' || typeof run.engine.release !== 'function') return;
  const candidates = releasedCharacters(event);
  if (candidates.length) run.engine.release(candidates, now());
}

// 컴퓨터 디펜스 단축키: 숫자 = 상점 품목(설치 모드에서는 자리 번호), Esc = 설치 취소.
// 지금 칠 글자가 그 숫자이면 타자로 넘긴다. 처리했으면 true
function handleDefenseHotkey(event) {
  const engine = run.engine;
  if (settings.mode !== 'defense' || engine?.status !== 'running' || event.isComposing) return false;
  if (event.key === 'Escape' && renderers.defense?.deckOpen) {
    renderers.defense.toggleDeck(false);
    event.preventDefault();
    return true;
  }
  if (event.key === 'Escape' && !engine.buildMode) return false;
  if ((engine.phase === 'draft' || engine.phase === 'tower-pick') && /^[1-9]$/.test(event.key)) {
    const picked = engine.hotkey(event.key);
    event.preventDefault();
    return picked || true;
  }
  if (/^[0-9]$/.test(event.key)) {
    const expected = engine.stream?.[0]?.token.text[engine.typed?.length ?? 0];
    if (expected === event.key) return false;
  } else if (event.key !== 'Escape') return false;
  const handled = engine.hotkey(event.key);
  if (handled) event.preventDefault();
  return handled;
}

function handleKeyDown(event) {
  shiftTracker.record(event);
  // 따라 하기 말풍선에 '알겠어요'가 떠 있으면 Enter로 넘긴다(그때 Enter는 게임에 전달하지 않음)
  if (event.key === 'Enter' && !event.isComposing && !event.repeat && coach.pressEnter()) {
    event.preventDefault();
    return;
  }
  if (handleSongSelectKey(event)) return;
  if (handleDefenseHotkey(event)) return;
  if (event.key === 'Escape') return;
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    applyEnter();
    return;
  }
  if (event.isComposing) return;
  if (event.key === 'Backspace') {
    event.preventDefault();
    applyBackspace(event.ctrlKey || event.altKey || event.metaKey);
    return;
  }
  if (event.key === 'Tab') event.preventDefault();
}

function handleInput(event) {
  inputDiffer.sync(ui.elements.hiddenInput.value);
  // 조합 중에는 값을 건드리면 IME가 깨지므로, 조합이 끝났을 때만 센티널로 되돌린다
  if (!event.isComposing) resetInputBuffer();
}

function handleCompositionEnd() {
  inputDiffer.sync(ui.elements.hiddenInput.value);
  resetInputBuffer();
}

// 아케이드 하단 입력창: 원작의 입력칸처럼 지금 치는 낱말과 진행 상황을 보여준다
function renderInputBar() {
  const bar = ui.elements.inputBar;
  if (!bar) return;
  const engine = run.engine;
  if (!isArcade() || !engine) {
    if (!bar.hidden) bar.hidden = true;
    return;
  }
  if (bar.hidden) bar.hidden = false;
  if (settings.mode === 'rhythm') {
    renderRhythmInputBar(engine);
    return;
  }
  const target = engine.target;
  const typed = target ? engine.typed.join('') : '';
  const mismatch = target ? [...typed].findIndex((character, index) => character !== target.token.text[index]) : -1;
  const goodLength = mismatch === -1 ? typed.length : mismatch;
  const { lead, others } = dockWords(engine);
  const word = target ? target.token.text : lead?.text ?? '';
  // 매 프레임 불리므로 바뀐 글자만 쓴다
  const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
  setText(ui.elements.inputTyped, word.slice(0, goodLength));
  // 틀리면 쳐야 할 글자를 그 자리에서 빨갛게. 잘못 친 글자를 끼워 넣지 않아 낱말이 밀리지 않는다
  setText(ui.elements.inputWrong, mismatch === -1 ? '' : word.slice(goodLength, goodLength + 1));
  setText(ui.elements.inputRest, word.slice(mismatch === -1 ? goodLength : goodLength + 1));
  renderOtherWords(others);
  const notice = run.inputNotice && run.inputNotice.until > Date.now() ? run.inputNotice.message : '';
  const idleHint = engine.status === 'finished' ? 'game over'
    : engine.status === 'ready' ? '아무 글자 키로 시작한다'
      : engine.correctKeystrokes > 0 ? '' : '낱말이 나오면 첫 글자를 친다';
  setText(ui.elements.inputTarget, notice || (word || coach.active() ? '' : idleHint));
  ui.elements.inputTarget.classList.toggle('notice', Boolean(notice));
  updateArcadeKeyboardHint();
}

const DOCK_OTHER_WORDS = 2;

// 아래 줄에 보일 낱말: 지금 칠 것 하나(lead)와 고를 수 있는 다른 것 몇 개(others).
// lead는 사라질 때까지 그대로 두어 글자가 바뀌며 깜박이지 않는다. 거울봇·해커봇 낱말은 화면에 보이는 모양을 쓴다. O(n log n)
function dockWords(engine) {
  const renderer = renderers[settings.mode];
  const shownText = entity => {
    if (!renderer?.labelView) return entity.token.text;
    return renderer.labelView(entity, engine.getCharacterStates(entity), engine)[0].token.text;
  };
  const candidates = (engine.targetables?.() ?? [])
    .filter(entity => entity.token?.text && entity !== engine.target)
    .sort((first, second) => engine.targetPriority(first) - engine.targetPriority(second));
  const kept = engine.target ?? candidates.find(entity => entity.id === run.dockLeadId) ?? candidates[0] ?? null;
  run.dockLeadId = kept?.id ?? null;
  const others = candidates.filter(entity => entity !== kept).slice(0, DOCK_OTHER_WORDS).sort((first, second) => first.id - second.id);
  return {
    lead: kept && { text: shownText(kept) },
    others: others.map(entity => ({ text: shownText(entity), first: entity.token.text[0] }))
  };
}

// 고를 수 있는 다른 낱말을 작게 늘어놓는다. 같은 목록이면 DOM을 다시 만들지 않는다
function renderOtherWords(words) {
  const container = document.getElementById('inputCandidates');
  if (!container) return;
  const signature = words.map(word => `${word.first}|${word.text}`).join('\n');
  if (container.dataset.signature !== signature) {
    container.dataset.signature = signature;
    container.replaceChildren(...words.map(word => {
      const chip = document.createElement('span');
      chip.className = 'dock-word';
      // 거울봇처럼 모양이 바뀐 낱말은 첫 글자 표시 없이 보이는 그대로
      if (word.text.startsWith(word.first)) {
        chip.append(Object.assign(document.createElement('b'), { textContent: word.first }), document.createTextNode(word.text.slice(word.first.length)));
      } else {
        chip.textContent = word.text;
      }
      return chip;
    }));
  }
  container.hidden = words.length === 0;
}

// 리듬: 입력창에 지금 만드는 낱말(친 글자 / 남은 글자)
function renderRhythmInputBar(engine) {
  const others = document.getElementById('inputCandidates');
  if (others && !others.hidden) others.hidden = true;
  const word = engine.status === 'running' ? engine.currentWord : null;
  const notes = word ? word.noteIds.map(id => engine.findEntity(id)) : [];
  const done = notes.findIndex(note => note.state === 'pending');
  const split = done === -1 ? notes.length : done;
  ui.elements.inputTyped.textContent = notes.slice(0, split).map(note => note.character).join('');
  ui.elements.inputWrong.textContent = '';
  ui.elements.inputRest.textContent = notes.slice(split).map(note => note.character).join('');
  const notice = run.inputNotice && run.inputNotice.until > Date.now() ? run.inputNotice.message : '';
  ui.elements.inputTarget.textContent = notice || (word ? '' : engine.status === 'finished' ? 'game over' : '');
  ui.elements.inputTarget.classList.toggle('notice', Boolean(notice));
  updateArcadeKeyboardHint();
}

// 입력창 안내(영문 키보드 전환 등)를 잠깐 띄운다. 게임 로그는 모바일에서 화면 밖이라 입력창에 직접 보여준다.
const INPUT_NOTICE_MS = 2500;
function showInputNotice(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.hidden = isArcade();
  run.inputNotice = { message, until: Date.now() + INPUT_NOTICE_MS };
  renderInputBar();
  clearTimeout(run.inputNoticeTimer);
  run.inputNoticeTimer = setTimeout(() => { toast.hidden = true; renderInputBar(); }, INPUT_NOTICE_MS + 50);
}

// 터치 화면(휴대폰·태블릿)인가. 화면 키보드가 게임을 가리는 기기
const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;
// 게임 중에는 위쪽 메뉴와 화면 키보드를 숨기고 게임이 창을 꽉 채운다(body.immersive).
// 휴대폰은 자판이 화면을 가리므로 늘 그렇게 하고, 컴퓨터는 '화면 확대'를 켠 사람만 판이 시작된 뒤에 한다. 휴대폰 타자 연습은 메뉴만 숨긴다(body.typing)
const isImmersive = () => document.body.classList.contains('immersive');
const PLAY_MARGIN = 4;

function updateImmersive() {
  const finished = run.engine?.status === 'finished';
  const typing = isTouchDevice() && document.activeElement === ui.elements.hiddenInput && !finished;
  const running = run.engine?.status === 'running';
  const playing = isArcade() && document.body.dataset.screen === 'play' && !run.closingGame && (typing || (running && (isTouchDevice() || settings.enlarged)));
  // 휴대폰은 자판이 뜨면 위 메뉴가 숨으므로 시작 전에 '친구랑'을 아래 줄에도 둔다
  document.getElementById('friendGame').hidden = !FRIEND_VARIANT_KEYS[settings.mode] || isPvp() || run.engine?.status !== 'ready';
  document.getElementById('closeGame').textContent = running && !playingWithFriend() ? '멈춤' : '닫기';
  document.body.classList.toggle('typing', typing && !isArcade());
  if (playing === isImmersive()) return;
  document.body.classList.toggle('immersive', playing);
  if (!playing) revealActiveTab();
  fitArcadeCanvas();
}

// 보이는 영역(휴대폰 자판이 뜨면 그만큼 줄어든다)에 맞춰 게임 크기를 정한다
function fitArcadeCanvas() {
  if (!isArcade()) return;
  if (isImmersive()) fitImmersive();
  else fitInPage();
}

// 창 전체를 쓴다: 기록 줄 + 캔버스 + 입력 줄을 보이는 영역 가운데에 놓는다
function fitImmersive() {
  const viewport = window.visualViewport;
  const width = (viewport?.width ?? window.innerWidth) - PLAY_MARGIN * 2;
  const height = (viewport?.height ?? window.innerHeight) - PLAY_MARGIN * 2;
  document.body.style.setProperty('--bar-zoom', barZoom(width, height).toFixed(2));
  const statsHeight = document.querySelector('.stats').getBoundingClientRect().height;
  const barHeight = Math.ceil(statsHeight + (ui.elements.inputBar?.getBoundingClientRect().height || 40)) + 2;
  suggestPortrait(height);
  const frame = playFrame({ width, height, barHeight });
  const top = (viewport?.offsetTop ?? 0) + PLAY_MARGIN + Math.max(0, (height - frame.height - barHeight) / 2);
  const left = (viewport?.offsetLeft ?? 0) + PLAY_MARGIN + (width - frame.width) / 2;
  const style = document.body.style;
  style.setProperty('--play-left', `${Math.round(left)}px`);
  style.setProperty('--play-width', `${frame.width}px`);
  style.setProperty('--play-stats-top', `${Math.round(top)}px`);
  style.setProperty('--play-top', `${Math.round(top + statsHeight)}px`);
  ui.elements.arcadeCanvas.style.height = `${frame.height}px`;
}

// 휴대폰을 가로로 들면 자판이 화면을 거의 다 가린다. 한 번만 알려 준다
const CRAMPED_HEIGHT = 260;
let portraitSuggested = false;
function suggestPortrait(height) {
  if (portraitSuggested || !isTouchDevice() || height >= CRAMPED_HEIGHT) return;
  portraitSuggested = true;
  showInputNotice('세로로 들면 더 크게 보인다');
}

// 시작 전: 메뉴 아래 남은 높이에 맞춘다
function fitInPage() {
  const canvas = ui.elements.arcadeCanvas;
  const viewport = window.visualViewport;
  const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
  const reserved = (ui.elements.inputBar?.offsetHeight || 40) + 34;
  const available = Math.round(visibleBottom - Math.max(0, canvas.getBoundingClientRect().top) - reserved);
  const narrow = window.innerWidth < NARROW_WIDTH;
  const tallest = narrow ? 640 : Math.max(560, Math.round(canvas.clientWidth * 0.56));
  const height = Math.max(narrow ? 300 : 360, Math.min(tallest, available));
  if (Math.abs(canvas.clientHeight - height) > 2) canvas.style.height = `${height}px`;
}

// 휴대폰 자판을 내리면 입력칸은 그대로 선택돼 있어서, 다시 눌러도 자판이 안 뜬다. 그때만 입력칸을 놓았다가 다시 잡는다
const TOUCH_KEYBOARD_MIN_HEIGHT = 120;
function reopenTouchKeyboard() {
  const visibleHeight = window.visualViewport?.height ?? window.innerHeight;
  if (!isTouchDevice() || run.tallestView - visibleHeight > TOUCH_KEYBOARD_MIN_HEIGHT) return;
  run.reopeningKeyboard = true;
  ui.elements.hiddenInput.blur();
  resetInputBuffer();
  ui.elements.hiddenInput.focus({ preventScroll: true });
  run.reopeningKeyboard = false;
}

// 자판이 없을 때의 화면 높이를 적어 둔다(너비가 바뀌면 = 폰을 돌리면 새로 잰다)
function trackTallestView() {
  const height = window.visualViewport?.height ?? window.innerHeight;
  run.tallestView = run.viewWidth === window.innerWidth ? Math.max(run.tallestView ?? 0, height) : height;
  run.viewWidth = window.innerWidth;
}

// 포커스가 입력칸 밖(언어 칸·단추·빈 곳)에 있어도 글자를 치면 입력칸으로 되돌린다. 그 글자도 그대로 들어간다
function bindTypingRescue() {
  document.addEventListener('keydown', event => {
    if (event.key.length !== 1 && event.key !== 'Process' || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return;
    const active = document.activeElement;
    if (active === ui.elements.hiddenInput || active?.matches?.('input, textarea, [contenteditable]')) return;
    if (document.body.dataset.screen !== 'play' || document.querySelector('.modal:not([hidden])')) return;
    if (run.engine?.status === 'finished' || (settings.mode === 'rhythm' && run.engine?.status === 'ready')) return;
    focusTypingArea();
  }, true);
}

function focusTypingArea() {
  // 멈춤 창이 떠 있으면 거기서 고르게 둔다
  if (!document.getElementById('pauseModal').hidden) return;
  startMusic();
  if (run.engine.status === 'finished') {
    // 끝난 판의 결과창을 실수로 닫았으면(바깥 클릭·Esc 등) 화면을 누를 때 다시 보여 준다
    if (ui.elements.resultModal.hidden && !isPvp()) showLastResult();
    return;
  }
  if (isPvp() && !['countdown', 'playing'].includes(pvp.phase)) return;
  // 이미 입력 중이면 건드리지 않는다: 값을 되돌리면 모바일 키보드의 조합이 깨지고, 스크롤이 튀어 화면이 흔들린다
  if (document.activeElement === ui.elements.hiddenInput) {
    reopenTouchKeyboard();
    return;
  }
  resetInputBuffer();
  ui.elements.hiddenInput.focus({ preventScroll: true });
  // 모바일: 자판이 다 올라온 뒤 크기를 다시 잰다
  if (isArcade()) for (const delay of [350, 700]) setTimeout(fitArcadeCanvas, delay);
  else if (isTouchDevice()) window.scrollTo({ top: 0 });
}

// 게임 중에 입력창 포커스가 빠지면(화면 다른 곳을 눌렀을 때) 곧바로 되돌린다.
// 닫기 버튼을 눌렀거나, 다른 입력칸(설정·채팅 등)으로 옮겼거나, 판이 끝났으면 그대로 둔다
function keepGameFocus() {
  if (run.reopeningKeyboard) return;
  const playing = isArcade() && run.engine?.status === 'running' && !run.closingGame && document.getElementById('pauseModal').hidden;
  if (playing) {
    setTimeout(() => {
      const active = document.activeElement;
      const typingElsewhere = active && active !== ui.elements.hiddenInput && active !== document.body && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName);
      if (!typingElsewhere && run.engine?.status === 'running' && !run.closingGame && document.getElementById('pauseModal').hidden) ui.elements.hiddenInput.focus({ preventScroll: true });
      updateFocusState();
    }, 0);
    return;
  }
  updateFocusState();
}

// 튜토리얼을 처음부터 다시 한다. 하던 판이 있으면 그만둘지 묻는다. 그만두지 않으면 false
function replayTutorial() {
  if (!confirmLeaveRun()) return false;
  coach.replay(settings.mode);
  resetGame();
  focusTypingArea();
  return true;
}

// 홈의 '튜토리얼': 게임을 고르면 그 게임을 튜토리얼부터 시작한다
function bindTutorialPicker() {
  const modal = document.getElementById('tutorialModal');
  const close = () => { modal.hidden = true; };
  document.getElementById('tutorialList').append(...COACH_MODES.map(mode => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.tutorial = mode;
    const picture = document.querySelector(`[data-enter="${mode}"] .cap-demo svg`);
    if (picture) button.append(picture.cloneNode(true));
    button.append(document.createTextNode(GUIDES[mode].title));
    button.addEventListener('click', () => {
      close();
      coach.replay(mode);
      if (FRIEND_VARIANT_KEYS[mode]) settings[FRIEND_VARIANT_KEYS[mode]] = 'ai';
      enterMode(mode);
    });
    return button;
  }));
  document.getElementById('tutorialButton').addEventListener('click', () => {
    modal.hidden = false;
    modal.querySelector('[data-tutorial]').focus({ preventScroll: true });
  });
  document.getElementById('tutorialClose').addEventListener('click', close);
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  document.addEventListener('keydown', event => {
    if (modal.hidden || event.key !== 'Escape') return;
    event.preventDefault();
    close();
  });
}

// 게임 방법·튜토리얼: ❓ 버튼이나 시작 화면의 버튼을 눌렀을 때만 연다.
// 판이 진행 중이면 멈춰 놓고 연다(PvP 대결 중엔 열지 않음)
function bindGuide() {
  const guide = createGuide(document.getElementById('guideModal'), {
    onClose: () => { if (run.engine?.status !== 'finished') focusTypingArea(); },
    canReplay: mode => Boolean(COACH_SCRIPTS[mode]) && !isPvp(),
    onReplay: replayTutorial
  });
  const openGuide = event => {
    event.preventDefault();
    event.stopPropagation();
    const running = run.engine?.status === 'running';
    if (running && isPvp()) return;
    if (running) pauseRun();
    ui.elements.hiddenInput.blur();
    sound.play('uiClick');
    guide.open(settings.mode);
  };
  document.getElementById('guideButton')?.addEventListener('click', openGuide);
  const replay = document.getElementById('coachReplay');
  replay?.addEventListener('pointerdown', event => event.stopPropagation());
  replay?.addEventListener('click', () => {
    replayTutorial();
  });
  document.querySelectorAll('[data-guide-open]').forEach(button => {
    // 시작 화면(오버레이) 클릭 = 입력 준비이므로, 이 버튼 누름은 오버레이까지 올라가지 않게 막는다
    button.addEventListener('pointerdown', event => event.stopPropagation());
    button.addEventListener('click', openGuide);
  });
}

// 아래쪽 단추: 치는 중이면 멈추고(이어하기·그만하기를 고른다), 아니면 처음 화면으로 돌아간다
// 컴퓨터의 '화면 확대' 단추. 치는 도중에 눌러도 판이 끊기지 않는다
function bindEnlarge() {
  const button = document.getElementById('enlargeGame');
  const render = () => {
    button.hidden = isTouchDevice();
    button.textContent = settings.enlarged ? '원래 크기' : '화면 확대';
    button.setAttribute('aria-pressed', String(settings.enlarged));
  };
  button.addEventListener('pointerdown', event => event.stopPropagation());
  button.addEventListener('mousedown', event => event.preventDefault());
  button.addEventListener('click', event => {
    event.stopPropagation();
    settings.enlarged = !settings.enlarged;
    preferences.set('enlarged', settings.enlarged);
    render();
    updateImmersive();
    if (run.engine?.status === 'running') focusTypingArea();
  });
  render();
}

// 아래 줄의 '친구랑': 위쪽 단추를 누른 것과 같다
function bindFriendGame() {
  const button = document.getElementById('friendGame');
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    event.stopPropagation();
  });
  button.addEventListener('click', event => {
    event.stopPropagation();
    document.querySelector('[data-battery-variant="pvp"]').click();
  });
}

function bindCloseGame() {
  const button = document.getElementById('closeGame');
  if (!button) return;
  // 입력줄을 누르면 입력창에 포커스가 가므로(키보드가 다시 뜸), 버튼 누름은 입력줄까지 올라가지 않게 막는다
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    event.stopPropagation();
  });
  button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    if (pauseRun()) return;
    if (!isPvp()) {
      showHome();
      return;
    }
    run.closingGame = true;
    ui.elements.hiddenInput.blur();
    if (confirmLeavePvp()) showPvpMenu();
    document.body.classList.remove('immersive');
    document.getElementById('closeGame').textContent = '닫기';
    revealActiveTab();
    fitArcadeCanvas();
    setTimeout(() => { run.closingGame = false; }, 300);
  });
}

function updateFocusState() {
  ui.setFocusState({
    focused: document.activeElement === ui.elements.hiddenInput,
    finished: run.engine.status === 'finished',
    arcade: isArcade()
  });
  updateImmersive();
  // 리듬은 시작 전 안내를 곡 선택 화면이 대신한다
  if (settings.mode === 'rhythm' && run.engine.status === 'ready') ui.elements.arcadeOverlay.hidden = true;
  updateSongSelect();
}

// ---------- 친구랑 하기(배터리 대결 · 던지기 협동) ----------
const lobby = createPvpLobby(document.getElementById('pvpLobby'), {
  onCreate: (name, listed) => createPvpRoom(name, listed),
  onRefresh: () => refreshPvpRooms(),
  onJoin: (code, name) => joinPvpRoom(code, name),
  onCancel: () => cancelPvpSetup(),
  onBack: () => showPvpMenu(),
  onRematch: () => requestPvpRematch(),
  onLeave: () => leavePvp()
});

const ROOM_LIST_POLL_MS = 5000;

function showPvpMenu() {
  pvp.phase = 'menu';
  pvp.game = settings.mode;
  lobby.setGame(settings.mode);
  lobby.setName(preferences.get('name', ''));
  lobby.show('menu');
  startRoomListPolling();
}

// 메뉴가 보이는 동안만 열린 방 목록을 5초마다 새로 받는다. 탭이 가려져 있으면 건너뛴다
function startRoomListPolling() {
  clearInterval(pvp.roomListTimer);
  lobby.renderRooms('loading');
  refreshPvpRooms();
  pvp.roomListTimer = setInterval(() => {
    if (pvp.phase !== 'menu' || !lobby.visible) return stopRoomListPolling();
    if (!document.hidden) refreshPvpRooms();
  }, ROOM_LIST_POLL_MS);
}

function stopRoomListPolling() {
  clearInterval(pvp.roomListTimer);
  pvp.roomListTimer = null;
  pvp.roomListAbort?.abort();
}

// 이전 요청이 아직이면 끊고 새로 받는다. 늦게 온 응답이 메뉴를 벗어난 뒤 그려지지 않게 phase를 확인한다
async function refreshPvpRooms() {
  pvp.roomListAbort?.abort();
  const abort = new AbortController();
  pvp.roomListAbort = abort;
  try {
    const rooms = await listRooms(abort.signal);
    if (!abort.signal.aborted && pvp.phase === 'menu') lobby.renderRooms(rooms.filter(room => (room.game ?? 'battery') === settings.mode));
  } catch (error) {
    if (error?.name !== 'AbortError' && pvp.phase === 'menu') lobby.renderRooms('error');
  }
}

// 기다리던 방장이 취소하거나 페이지를 닫으면 방을 지워 목록에서 바로 뺀다
function releaseHostedRoom() {
  const hosted = pvp.hostedRoom;
  pvp.hostedRoom = null;
  if (hosted) closeRoom(hosted.code, hosted.key);
}
window.addEventListener('pagehide', () => { if (!pvpConnected()) releaseHostedRoom(); });

function renderBatteryVariant() {
  ui.elements.batteryVariantButtons.forEach(button => {
    const active = button.dataset.batteryVariant === friendVariant();
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

// 대결 중 설정이 바뀌면 경기가 깨지므로 연결된 동안 잠근다
function setPvpControlsLocked(locked) {
  ui.elements.languageSelect.disabled = locked;
  ui.elements.levelSelect.disabled = locked;
  ui.elements.batteryVariantButtons.forEach(button => { button.disabled = locked; });
}

// 연결 중에 다른 화면으로 가려 하면 확인. 나가면 상대에게도 알린다
function confirmLeavePvp() {
  if (!pvpConnected()) return true;
  if (!window.confirm(`${withParticle(pvp.opponentName, '과', '와')} 하던 게임에서 나갈까?`)) return false;
  leavePvp();
  return true;
}

function leavePvp() {
  const connection = pvp.connection;
  pvp.connection = null;
  connection?.close();
  clearInterval(pvp.countdownTimer);
  setPvpControlsLocked(false);
  ui.hideResult();
  resetGame();
  if (isPvp()) showPvpMenu();
}

async function createPvpRoom(name, listed = true) {
  preferences.set('name', name);
  sound.play('uiClick');
  startMusic();
  pvp.abort?.abort();
  const abort = new AbortController();
  pvp.abort = abort;
  stopRoomListPolling();
  releaseHostedRoom();
  pvp.phase = 'hosting';
  lobby.setStatus('연결 정보 만드는 중');
  lobby.show('joining');
  try {
    const connection = await hostRoom({
      name, settings: { language: settings.languageKey, level: settings.level, game: settings.mode }, listed, signal: abort.signal,
      onCode: ({ code, key, expiresAt }) => {
        if (abort.signal.aborted) return closeRoom(code, key);
        pvp.hostedRoom = { code, key };
        lobby.setCode(code, expiresAt);
        lobby.setStatus('친구를 기다리는 중');
        lobby.show('hosting');
        ui.log('sys', `방 ${code}. 친구에게 코드나 링크를 보낸다`);
      },
      onStatus: text => lobby.setStatus(text.replace(/…$/, ''))
    });
    if (abort.signal.aborted) return connection.close();
    onPvpConnected(connection);
  } catch (error) {
    handlePvpSetupError(error, abort);
  }
}

async function joinPvpRoom(code, name) {
  preferences.set('name', name);
  sound.play('uiClick');
  startMusic();
  pvp.abort?.abort();
  const abort = new AbortController();
  pvp.abort = abort;
  stopRoomListPolling();
  pvp.phase = 'joining';
  lobby.setStatus('방 찾는 중');
  lobby.show('joining');
  try {
    const connection = await joinRoom({ code, name, signal: abort.signal, onStatus: text => lobby.setStatus(text.replace(/…$/, '')) });
    if (abort.signal.aborted) return connection.close();
    onPvpConnected(connection);
  } catch (error) {
    handlePvpSetupError(error, abort);
  }
}

function handlePvpSetupError(error, abort) {
  if (error?.name === 'AbortError' || abort.signal.aborted) return;
  releaseHostedRoom();
  pvp.phase = 'error';
  ui.log('err', `연결: ${error?.message ?? error}`);
  lobby.showError(error?.message ?? '연결에 실패했다');
}

function cancelPvpSetup() {
  pvp.abort?.abort();
  pvp.abort = null;
  releaseHostedRoom();
  if (pvpConnected()) leavePvp();
  else showPvpMenu();
}

function onPvpConnected(connection) {
  pvp.hostedRoom = null;
  pvp.connection = connection;
  pvp.role = connection.role;
  pvp.opponentName = connection.opponentName ?? '상대';
  pvp.hostSettings = connection.role === 'host' ? { language: settings.languageKey, level: settings.level } : connection.settings;
  pvp.abort = null;
  if (connection.role === 'guest') openInvitedGame(connection.settings.game);
  connection.onMessage(handlePvpMessage);
  connection.onClose(handlePvpClose);
  connection.send({ t: 'hello', v: PVP_PROTOCOL_VERSION, name: lobby.getName() });
  setPvpControlsLocked(true);
  sound.play('rescued');
  ui.log('ok', `${withParticle(pvp.opponentName, '과', '와')} 연결됐다 (${connection.role === 'host' ? '내가 방장' : '손님으로 참가'})`);
  if (connection.role === 'host') startPvpCountdown();
  else {
    lobby.setStatus('방장이 시작하길 기다리는 중');
    lobby.show('joining');
  }
}

// 코드로 들어간 방이 다른 게임의 방이면 그 게임으로 바꾼다
function openInvitedGame(game) {
  const mode = FRIEND_VARIANT_KEYS[game] ? game : 'battery';
  if (mode === settings.mode) return;
  settings.mode = mode;
  settings[FRIEND_VARIANT_KEYS[mode]] = 'pvp';
  lobby.setGame(mode);
  applyMode();
}

function createCoopEngine() {
  const common = {
    onEvent: handleArcadeEvent, tokenPool: getTokenPool(pvp.hostSettings.language), level: pvp.hostSettings.level,
    myName: lobby.getName(), friendName: pvp.opponentName
  };
  if (pvp.role === 'host') return new ThrowCoopHostEngine(common);
  return new ThrowCoopGuestEngine({ ...common, send: message => pvp.connection?.send(message) });
}

function createPvpEngine() {
  if (isCoop()) return createCoopEngine();
  const common = { onEvent: handleArcadeEvent, maxTokenLength: 14, opponentName: pvp.opponentName };
  if (pvp.role === 'host') {
    return new BatteryPvpHostEngine({ ...common, tokenPool: getTokenPool(pvp.hostSettings.language), level: pvp.hostSettings.level });
  }
  return new BatteryPvpGuestEngine({
    ...common, tokenPool: getTokenPool(pvp.hostSettings.language), level: pvp.hostSettings.level,
    send: message => pvp.connection?.send(message)
  });
}

// 방장: 카운트다운을 보내고 같이 센다. 손님은 countdown 메시지를 받아 센다
function startPvpCountdown() {
  pvp.connection.send({ t: 'countdown', seconds: PVP_RULES.countdownSeconds });
  beginPvpCountdown(PVP_RULES.countdownSeconds);
}

function beginPvpCountdown(seconds) {
  clearInterval(pvp.countdownTimer);
  pvp.phase = 'countdown';
  pvp.finalStateSent = false;
  pvp.rematchRequested = false;
  pvp.lastStateSentAt = 0;
  resetGame();
  ui.elements.arcadeHint.textContent = `${pvp.opponentName} · ${LANGUAGES[pvp.hostSettings.language].label} · ${DIFFICULTY_LEVELS[pvp.hostSettings.level].label}`;
  lobby.setOpponent(pvp.opponentName);
  lobby.show('countdown');
  let remaining = seconds;
  lobby.setCountdown(remaining);
  sound.play('warning', { remainingSeconds: remaining });
  pvp.countdownTimer = setInterval(() => {
    remaining--;
    if (remaining > 0) {
      lobby.setCountdown(remaining);
      sound.play('warning', { remainingSeconds: remaining });
      return;
    }
    clearInterval(pvp.countdownTimer);
    pvp.phase = 'playing';
    lobby.hide();
    if (pvp.role === 'host') run.engine.start(now());
    startMusic();
    updateFocusState();
  }, 1000);
}

// 프레임마다: 방장은 상태를 초당 20번 보내고(끝나면 마지막 상태 한 번), 손님은 상태가 끊기면 연결 끊김 처리
function pumpPvp() {
  const engine = run.engine;
  const time = now();
  if (engine.role === 'host') {
    if (engine.status === 'ready') return;
    if (engine.status === 'finished') {
      if (!pvp.finalStateSent) {
        pvp.finalStateSent = true;
        pvp.connection.send(engine.stateMessage());
      }
      return;
    }
    if (time - pvp.lastStateSentAt >= PVP_RULES.stateIntervalMs) {
      pvp.lastStateSentAt = time;
      pvp.connection.send(engine.stateMessage());
    }
  } else if (engine.role === 'guest' && engine.isStale(time)) {
    handlePvpClose('timeout');
  }
}

function handlePvpMessage(message) {
  const engine = run.engine;
  switch (message.t) {
    case 'hello':
      if (message.v !== PVP_PROTOCOL_VERSION) {
        lobby.showError('상대와 게임 버전이 다르다. 두 기기 모두 새로고침한다');
        leavePvp();
        return;
      }
      if (message.name) pvp.opponentName = String(message.name).slice(0, 16);
      if (run.engine) run.engine.opponentName = pvp.opponentName;
      break;
    case 'countdown':
      if (pvp.role === 'guest') beginPvpCountdown(Math.max(1, Math.min(5, Number(message.seconds) || PVP_RULES.countdownSeconds)));
      break;
    case 'state':
      if (engine.role === 'guest') engine.applyState(message, now());
      break;
    case 'claim-result':
      if (engine.role === 'guest') engine.applyClaimResult(message);
      break;
    case 'progress':
      if (engine.role === 'host') engine.applyRemoteProgress(message);
      break;
    case 'claim':
      if (engine.role === 'host') {
        // 탑 공격은 막을 틈이 지난 뒤 스냅샷으로 결과가 가므로 바로 보낼 답이 없을 수 있다
        const result = engine.applyRemoteClaim(message);
        if (result) pvp.connection?.send(result);
      }
      break;
    case 'rematch':
      if (pvp.role === 'host') {
        pvp.rematchRequested = true;
        ui.log('info', `${withParticle(pvp.opponentName, '이', '가')} 한 판 더 원한다. '한 판 더'를 누르면 시작`);
        if (pvp.phase === 'ended' && lobby.visible) showPvpAfterMatch();
      }
      break;
    default:
      break;
  }
}

// 연결이 끊김: 경기 중이면 '연결 끊김'으로 끝내고, 대기 중이면 로비 오류 화면
function handlePvpClose(reason) {
  if (!pvpConnected()) return;
  const connection = pvp.connection;
  pvp.connection = null;
  connection.close();
  clearInterval(pvp.countdownTimer);
  setPvpControlsLocked(false);
  ui.log('warn', reason === 'remote-left' ? `${withParticle(pvp.opponentName, '이', '가')} 나갔다` : '연결이 끊겼다');
  if (!isPvp()) return;
  const engine = run.engine;
  if ((pvp.phase === 'playing' || pvp.phase === 'countdown') && engine.status !== 'finished') {
    lobby.hide();
    if (isCoop() && engine.status === 'running') {
      run.engine = engine.leaveFriend();
      showInputNotice(`${withParticle(pvp.opponentName, '이', '가')} 나갔다. 혼자 이어 간다`);
      return;
    }
    engine.outcome = 'disconnect';
    if (engine.status === 'ready') engine.status = 'running';
    engine.finish();
    return;
  }
  if (pvp.phase === 'ended') {
    if (lobby.visible) showPvpAfterMatch();
    return;
  }
  pvp.phase = 'error';
  lobby.showError(reason === 'remote-left' ? '상대가 방에서 나갔다' : '상대와 연결이 끊겼다');
}

// 경기 뒤 로비: 연결돼 있으면 한 판 더(방장)/요청(손님), 끊겼으면 메뉴로
function showPvpAfterMatch() {
  if (!pvpConnected()) {
    showPvpMenu();
    return;
  }
  const outcome = PVP_RESULT_TITLES[pvp.lastOutcome] ?? (pvp.lastOutcome === 'cleared' ? '둘이 막아냈다' : '판이 끝났다');
  if (pvp.role === 'host') {
    lobby.showRematch({
      text: `${outcome}.${pvp.rematchRequested ? ` ${withParticle(pvp.opponentName, '이', '가')} 한 판 더 하자고 한다.` : ''}`,
      buttonLabel: '한 판 더'
    });
  } else {
    lobby.showRematch({
      text: `${outcome}.`,
      buttonLabel: pvp.rematchRequested ? '방장에게 요청함' : '한 판 더 요청', waiting: pvp.rematchRequested
    });
  }
}

function requestPvpRematch() {
  if (!pvpConnected()) {
    ui.hideResult();
    showPvpMenu();
    return;
  }
  sound.play('uiClick');
  ui.hideResult();
  if (pvp.role === 'host') {
    startPvpCountdown();
    return;
  }
  pvp.rematchRequested = true;
  pvp.connection.send({ t: 'rematch' });
  ui.log('info', '방장에게 한 판 더 요청했다');
  showPvpAfterMatch();
}

// 초대 링크(?room=CODE)로 들어오면 배터리 구조 PvP로 열고 코드를 채워 둔다(참가는 사용자가 누른다)
function applyInviteLink() {
  const params = new URLSearchParams(location.search);
  const code = params.get('room');
  if (!code) return;
  settings.mode = FRIEND_VARIANT_KEYS[params.get('game')] ? params.get('game') : 'battery';
  settings[FRIEND_VARIANT_KEYS[settings.mode]] = 'pvp';
  lobby.prefillCode(code);
  params.delete('room');
  params.delete('game');
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
}

// ---------- 모드 · 설정 ----------
function applyMode() {
  const arcade = isArcade();
  document.getElementById('playTitle').textContent = modeConfig().label;
  document.querySelectorAll('[data-tab]').forEach(tab => {
    const active = tab.dataset.tab === settings.mode;
    tab.classList.toggle('active', active);
    if (active) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
  });
  revealActiveTab();
  ui.elements.stage.hidden = arcade;
  ui.elements.arcadeStage.hidden = !arcade;
  ui.elements.durationGroup.hidden = arcade;
  document.getElementById('levelPick').hidden = !arcade || settings.mode === 'rhythm';
  ui.elements.batteryVariantGroup.hidden = !FRIEND_VARIANT_KEYS[settings.mode];
  renderBatteryVariant();
  if (isPvp()) {
    // 다른 게임의 로비에서 넘어왔으면 만들던 방을 접고 이 게임의 로비를 연다
    const fromOtherGame = pvp.game !== settings.mode;
    if (!pvpConnected() && fromOtherGame) cancelPvpSetup();
    else if (!pvpConnected() && !['hosting', 'joining', 'error'].includes(pvp.phase)) showPvpMenu();
  } else {
    lobby.hide();
    stopRoomListPolling();
    if (!pvpConnected() && pvp.abort) {
      pvp.abort.abort();
      pvp.abort = null;
      pvp.phase = 'menu';
    }
    releaseHostedRoom();
  }
  document.body.dataset.mode = settings.mode;
  document.getElementById('arcadeOverlayHint').textContent = arcade ? modeConfig().hint : '';
  applyKeyboardVisibility();
  renderInputBar();
  requestAnimationFrame(fitArcadeCanvas);
}

// ---------- 첫 화면 ↔ 게임 화면 ----------
function showScreen(name) {
  document.body.dataset.screen = name;
  document.getElementById('home').hidden = name !== 'home';
  document.getElementById('play').hidden = name !== 'play';
}

// 난이도를 직접 고른 적이 없으면 연습한 타수를 따라간다
function followSuggestedLevel() {
  if (preferences.get('level', null) !== null) return;
  settings.level = suggestedLevel(hand.profile.runs);
  ui.elements.levelSelect.value = String(settings.level);
}

// 게임을 고르면 바로 칠 수 있게 입력 칸까지 잡는다(휴대폰 자판은 누른 그 순간에만 띄울 수 있다)
function enterMode(mode) {
  if (!MODE_CONFIG[mode]) return;
  songPreview.stop();
  followSuggestedLevel();
  settings.mode = mode;
  preferences.set('mode', mode);
  run.highlightId = null;
  showScreen('play');
  renderDurationButtons();
  applyMode();
  resetGame();
  refreshBoard();
  sound.play('uiClick');
  window.scrollTo({ top: 0 });
  if (!isPvp()) focusTypingArea();
}

// 치던 판이 있으면 그만둘지 묻는다
function confirmLeaveRun() {
  if (!confirmLeavePvp()) return false;
  const running = run.engine?.status === 'running' && !playingWithFriend();
  return !(running && run.engine.correctKeystrokes > 0) || window.confirm('지금 판을 그만둘까?');
}

// 좁은 화면에서 열린 탭이 보이게 탭 줄을 민다. 탭 줄이 숨어 있으면 못 재므로 다시 나타날 때도 부른다
function revealActiveTab() {
  requestAnimationFrame(() => {
    const tab = document.querySelector('.tab.active');
    if (!tab?.offsetWidth) return;
    const strip = tab.parentElement;
    strip.scrollLeft += tab.getBoundingClientRect().left - strip.getBoundingClientRect().left - 60;
  });
}

// 위쪽 탭으로 다른 게임을 연다. 열린 탭을 다시 누르면 아무 일도 없다
function openTab(mode) {
  if (mode === settings.mode || !confirmLeaveRun()) return;
  coach.stop();
  lobby.hide();
  stopRoomListPolling();
  enterMode(mode);
}

function showHome() {
  if (confirmLeaveRun()) quitToHome();
}

function quitToHome() {
  run.closingGame = true;
  ui.elements.hiddenInput.blur();
  resetGame();
  coach.stop();
  cancelAnimationFrame(run.frameId);
  songPreview.stop();
  lobby.hide();
  stopRoomListPolling();
  showScreen('home');
  updateImmersive();
  updateImmersive();
  run.closingGame = false;
  window.scrollTo({ top: 0 });
}

function bindHome() {
  document.querySelectorAll('[data-enter]').forEach(button => button.addEventListener('click', () => enterMode(button.dataset.enter)));
  document.querySelectorAll('[data-tab]').forEach(tab => tab.addEventListener('click', () => openTab(tab.dataset.tab)));
  document.getElementById('homeButton').addEventListener('click', showHome);
  // 숫자 1~5로도 고른다(키캡에 적힌 번호)
  document.addEventListener('keydown', event => {
    if (document.body.dataset.screen !== 'home' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (document.querySelector('.modal:not([hidden])') || event.target.closest?.('input, textarea, select')) return;
    const button = document.querySelectorAll('[data-enter]')[Number(event.key) - 1];
    if (!button) return;
    event.preventDefault();
    enterMode(button.dataset.enter);
  });
  const handModal = createHandModal({ getProfile: () => hand.profile, getTokenPool: () => getTokenPool(settings.languageKey), onDrill: startDrill });
  document.getElementById('handButton').addEventListener('click', handModal.open);
}

const isActiveDuration = button => (button.dataset.variant
  ? settings.practiceVariant === button.dataset.variant
  : settings.practiceVariant === 'timed' && Number(button.dataset.seconds) === settings.durationSeconds);
function renderDurationButtons() {
  ui.elements.durationButtons.forEach(button => {
    const active = isActiveDuration(button);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function bindSettings() {
  ui.populateLanguages(settings.languageKey);
  ui.elements.levelSelect.replaceChildren(...Object.entries(DIFFICULTY_LEVELS).map(([level, config]) => {
    const option = document.createElement('option');
    option.value = level;
    option.textContent = `${config.label} ${LEVEL_SPEEDS[level]}타`;
    return option;
  }));
  ui.elements.levelSelect.value = String(settings.level);
  ui.elements.levelSelect.addEventListener('change', () => {
    if (!confirmLeaveRun()) {
      ui.elements.levelSelect.value = String(settings.level);
      return;
    }
    settings.level = Number(ui.elements.levelSelect.value);
    preferences.set('level', settings.level);
    resetGame();
    refreshBoard();
    if (!isPvp()) focusTypingArea();
  });
  document.getElementById('pieceSelect').addEventListener('change', event => choosePiece(event.target.value));
  document.getElementById('nextPieceButton').addEventListener('click', chooseNextPiece);
  renderDurationButtons();
  ui.elements.durationButtons.forEach(button => {
    button.addEventListener('click', () => {
      const previousBoard = boardMode();
      if (button.dataset.variant) {
        settings.practiceVariant = button.dataset.variant;
      } else {
        settings.practiceVariant = 'timed';
        settings.durationSeconds = Number(button.dataset.seconds);
        preferences.set('duration', settings.durationSeconds);
      }
      preferences.set('practiceVariant', settings.practiceVariant);
      renderDurationButtons();
      resetGame();
      if (boardMode() !== previousBoard) refreshBoard();
      focusTypingArea();
    });
  });
  // 치던 중에 단추를 누르면 입력칸이 먼저 포커스를 잃고 화면이 밀려 누른 것이 사라진다. 단추는 포커스를 가져가지 않게 한다
  document.addEventListener('mousedown', event => {
    if (document.activeElement === ui.elements.hiddenInput && event.target.closest?.('button')) event.preventDefault();
  });
  ui.elements.batteryVariantButtons.forEach(button => button.addEventListener('click', () => {
    const variant = button.dataset.batteryVariant;
    if (variant === friendVariant() || !confirmLeavePvp()) return;
    const key = FRIEND_VARIANT_KEYS[settings.mode];
    settings[key] = variant;
    preferences.set(key, variant);
    if (variant === 'pvp') ui.elements.hiddenInput.blur();
    sound.play('uiClick');
    applyMode();
    resetGame();
  }));
  ui.elements.languageSelect.addEventListener('change', () => {
    if (!confirmLeaveRun()) {
      ui.elements.languageSelect.value = settings.languageKey;
      return;
    }
    settings.languageKey = ui.elements.languageSelect.value;
    preferences.set('lang', settings.languageKey);
    resetGame();
    refreshBoard();
    if (!isPvp()) focusTypingArea();
  });
  sound.setEnabled(preferences.get('sound', true));
  const renderSoundToggle = () => {
    ui.elements.soundToggle.querySelector('use')?.setAttribute('href', sound.enabled ? '#i-sound' : '#i-sound-off');
    ui.elements.soundToggle.classList.toggle('off', !sound.enabled);
    ui.elements.soundToggle.setAttribute('aria-pressed', String(sound.enabled));
  };
  renderSoundToggle();
  ui.elements.soundToggle.addEventListener('click', () => {
    sound.setEnabled(!sound.enabled);
    preferences.set('sound', sound.enabled);
    renderSoundToggle();
  });
  bgm.setEnabled(preferences.get('bgm', true));
  const renderBgmToggle = () => {
    ui.elements.bgmToggle.querySelector('use')?.setAttribute('href', bgm.enabled ? '#i-music' : '#i-music-off');
    ui.elements.bgmToggle.classList.toggle('off', !bgm.enabled);
    ui.elements.bgmToggle.setAttribute('aria-pressed', String(bgm.enabled));
  };
  renderBgmToggle();
  ui.elements.bgmToggle.addEventListener('click', () => {
    bgm.setEnabled(!bgm.enabled);
    preferences.set('bgm', bgm.enabled);
    renderBgmToggle();
    if (bgm.enabled) startMusic();
  });
  ui.elements.keyboardToggle.addEventListener('click', () => {
    if (settings.mode === 'rhythm') {
      settings.keyboardInRhythm = !settings.keyboardInRhythm;
      preferences.set('keyboardRhythm', settings.keyboardInRhythm);
    } else if (isArcade()) {
      settings.keyboardInGame = !settings.keyboardInGame;
      preferences.set('keyboardGame', settings.keyboardInGame);
    } else {
      settings.keyboardVisible = !settings.keyboardVisible;
      preferences.set('keyboard', settings.keyboardVisible);
    }
    applyKeyboardVisibility();
    if (isArcade()) updateArcadeKeyboardHint();
  });
}

function bindEvents() {
  const { elements } = ui;
  const restart = () => {
    // 치던 게임은 바로 지우지 않고 멈춤 창에서 고르게 한다
    if (isArcade() && pauseRun()) return;
    if (isPvp()) {
      if (confirmLeavePvp()) showPvpMenu();
      return;
    }
    resetGame();
    focusTypingArea();
  };
  elements.restartButton.addEventListener('click', restart);
  // PvP 결과창의 '다시 하기' = 한 판 더(방장 바로 시작, 손님 요청)
  elements.retryButton.addEventListener('click', () => (isPvp() ? requestPvpRematch() : restart()));
  // 결과창 닫기: ✕ 버튼 · 바깥 어두운 영역 클릭. 기록은 그대로 두고 화면만 보여준다(↻로 재시작)
  const closeResult = () => {
    sound.play('uiClick');
    ui.hideResult();
    flushBalanceReport();
    if (isPvp()) showPvpAfterMatch();
  };
  elements.resultClose.addEventListener('click', closeResult);
  document.getElementById('balanceConsentInput')?.addEventListener('change', event => preferences.set('balanceStats', event.target.checked));
  window.addEventListener('pagehide', () => flushBalanceReport());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cloudSave.flush();
  });
  elements.resultModal.addEventListener('click', event => { if (event.target === elements.resultModal) closeResult(); });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || elements.resultModal.hidden) return;
    event.preventDefault();
    closeResult();
  });
  // 타자 칸 밖에 포커스가 있어도(버튼을 막 누른 뒤 등) Enter로 따라 하기를 넘길 수 있게. 입력 칸·버튼 위에서는 그 동작을 우선
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.repeat || event.target === elements.hiddenInput) return;
    if (event.target.closest?.('input, textarea, select, button, a, [contenteditable]')) return;
    if (coach.pressEnter()) {
      event.preventDefault();
      elements.hiddenInput.focus({ preventScroll: true });
    }
  });
  elements.saveForm.addEventListener('submit', handleSave);
  elements.focusOverlay.addEventListener('click', focusTypingArea);
  elements.arcadeOverlay.addEventListener('click', focusTypingArea);
  elements.stage.addEventListener('click', focusTypingArea);
  elements.arcadeStage.addEventListener('click', focusTypingArea);
  bindDefensePointer(elements.arcadeCanvas);
  elements.hiddenInput.addEventListener('keydown', handleKeyDown);
  // 리듬 롱노트: 키를 떼는 순간을 알려 준다(한글 자판이어도 키 자리로 글자를 찾는다)
  document.addEventListener('keyup', handleRhythmKeyUp);
  document.addEventListener('keydown', handleRhythmZoneKeyDown);
  elements.hiddenInput.addEventListener('input', handleInput);
  elements.hiddenInput.addEventListener('compositionend', handleCompositionEnd);
  elements.hiddenInput.addEventListener('paste', event => event.preventDefault());
  elements.hiddenInput.addEventListener('focus', updateFocusState);
  elements.hiddenInput.addEventListener('blur', keepGameFocus);
  trackTallestView();
  window.visualViewport?.addEventListener('resize', trackTallestView);
  bindTypingRescue();
  bindPause();
  bindEnlarge();
  bindFriendGame();
  bindCloseGame();
  bindGuide();
  bindTutorialPicker();
  // 게임 화면(캔버스)을 터치해도 입력창 포커스가 빠지지 않게: 터치 기본 동작(포커스 이동·흉내 마우스)을 막는다.
  // 포인터 이벤트(타워 놓기·강화 카드)는 그대로 온다
  elements.arcadeCanvas.addEventListener('touchstart', event => {
    if (isArcade() && run.engine?.status === 'running') event.preventDefault();
  }, { passive: false });
  // 위에서 기본 동작을 막아 click이 오지 않으므로, 내려간 자판은 여기서 다시 띄운다
  elements.arcadeCanvas.addEventListener('touchend', () => {
    if (isArcade() && run.engine?.status === 'running') focusTypingArea();
  });
  elements.arcadeCanvas.addEventListener('mousedown', event => {
    if (isArcade() && run.engine?.status === 'running') event.preventDefault();
  });
  window.visualViewport?.addEventListener('resize', fitArcadeCanvas);
  // 안내 글이 길어 입력 줄이 두 줄이 되면 그만큼 게임 그림을 줄인다
  if (typeof ResizeObserver === 'function' && elements.inputBar) new ResizeObserver(fitArcadeCanvas).observe(elements.inputBar);
  window.visualViewport?.addEventListener('scroll', fitArcadeCanvas);
  window.addEventListener('resize', fitArcadeCanvas);
  elements.inputBar?.addEventListener('click', focusTypingArea);
}

// 캔버스는 DOM과 달리 글꼴이 늦게 와도 다시 그려 주지 않으므로, 캔버스용 픽셀 글꼴을 미리 불러 둔다(실패해도 대체 글꼴로 그린다)
document.fonts?.load?.("12px 'Galmuri11'").catch(() => {});
document.fonts?.load?.("12px 'Icons'", '🔋').catch(() => {});

// 키보드 뽑기·도감: 장착한 스킨을 화면 키보드에 입힌다. 창이 열려 있는 동안 게임 입력은 쉬게 한다
const collection = createKeyboardCollection({
  sound,
  preferences,
  onSkinChange: (skin, ledOverride) => {
    keyboard.setSkin(skin, ledOverride);
    document.getElementById('myBoardPicture').innerHTML = skinPicture(skin);
  },
  onOpen: () => {
    pauseRun();
    ui.elements.hiddenInput.blur();
  },
  onClose: () => {
    if (document.body.dataset.screen === 'play' && run.engine?.status !== 'finished' && !isPvp()) focusTypingArea();
  }
});

// 오른쪽 위 보유 포인트: 적립·뽑기로 바뀔 때마다 갱신, 누르면 뽑기 창
function renderPointsTotal(points = collection.points()) {
  const element = document.getElementById('pointsTotal');
  if (element) element.textContent = `${Number(points || 0).toLocaleString('ko-KR')}`;
}
document.addEventListener('typecode:points', event => {
  renderPointsTotal(event.detail?.points);
  cloudSave.changed();
});
document.getElementById('accountArea').addEventListener('click', pauseRun, true);
const shop = createShop({ getState: collection.getState, commit: collection.commit, sound, equippedSkin: collection.equippedSkin });
for (const id of ['pointsTotal', 'shopButton', 'gachaToShop']) document.getElementById(id).addEventListener('click', () => {
  pauseRun();
  ui.elements.hiddenInput.blur();
  document.getElementById('gachaClose').click();
  shop.open();
});
// 도감에서 상점으로: 무늬 칸을 바로 연다
document.getElementById('collectionToShop').addEventListener('click', () => {
  document.getElementById('collectionClose').click();
  ui.elements.hiddenInput.blur();
  shop.open('pattern');
});
renderPointsTotal();

const invited = new URLSearchParams(location.search).has('room');
applyInviteLink();
bindSettings();
bindHome();
bindEvents();
bindSongSelect();
applyMode();
ui.log('sys', 'TYPE//CODE ready. 오타는 Backspace로 지운다.');
if (invited) {
  resetGame();
  showScreen('play');
} else {
  // 첫 화면에서는 게임 루프를 돌리지 않는다
  resetGame();
  coach.stop();
  cancelAnimationFrame(run.frameId);
  showScreen('home');
}
refreshBoard();
account.init();

// 자동화 테스트·디버깅용 읽기 창구(게임 상태 조회). 게임 로직은 이 값에 의존하지 않는다.
globalThis.__TYPECODE__ = { run, clock, cloudSave, settings, renderers, pvp, collection, keyboard, bgm };
