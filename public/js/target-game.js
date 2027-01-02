// 아케이드 모드(휴대폰 던지기 · 에러 구조 SOS) 공통 엔진.
// 화면에 뜬 목표들 중 첫 글자로 하나를 조준하고, 토큰을 다 맞게 치면 '발사'하는 규칙과
// 입력 버퍼·오타·Backspace·콤보·생명·게임 시간·요약을 담당한다. 모드별 규칙은 하위 클래스의 훅으로 넣는다.
import { SCORING, getMultiplier, getTierProgress, calculateWordsPerMinute, calculateCharactersPerMinute, calculateAccuracy } from './engine.js';

export const ARCADE_RULES = Object.freeze({
  minTokenLength: 2,
  maxTokenLength: 22,
  startLives: 3,
  maxFrameSeconds: 0.25,
  projectileSeconds: 0.24
});

export function filterArcadeTokens(tokenPool, maxTokenLength = ARCADE_RULES.maxTokenLength) {
  return (tokenPool ?? []).filter(token =>
    token.text.length >= ARCADE_RULES.minTokenLength && token.text.length <= maxTokenLength);
}

export const randomBetween = (random, [min, max]) => min + random() * (max - min);

// 난이도 1~4: 적 속도(가라앉는 속도)와 등장 간격 배율. 원작처럼 시작 전에 고른다.
export const DIFFICULTY_LEVELS = Object.freeze({
  1: Object.freeze({ label: '쉬움', speed: 0.75, spawn: 1.3 }),
  2: Object.freeze({ label: '보통', speed: 1, spawn: 1 }),
  3: Object.freeze({ label: '어려움', speed: 1.25, spawn: 0.82 }),
  4: Object.freeze({ label: '매우 어려움', speed: 1.55, spawn: 0.68 })
});

export class TargetGameEngine {
  constructor({ tokenPool, random = Math.random, onEvent = () => {}, mode, level = 2, maxTokenLength = ARCADE_RULES.maxTokenLength }) {
    const pool = filterArcadeTokens(tokenPool, maxTokenLength);
    if (pool.length < 4) throw new Error(`${mode} mode needs at least 4 usable tokens`);
    this.mode = mode;
    this.level = DIFFICULTY_LEVELS[level] ? Number(level) : 2;
    this.difficulty = DIFFICULTY_LEVELS[this.level];
    this.tokenPool = pool;
    this.cumulativeWeights = [];
    let total = 0;
    for (const token of pool) {
      total += Number.isFinite(token.weight) && token.weight > 0 ? token.weight : 1;
      this.cumulativeWeights.push(total);
    }
    this.random = random;
    this.onEvent = onEvent;

    this.status = 'ready';
    this.gameTime = 0;
    this.lastRealMs = null;
    this.nextId = 1;
    this.projectiles = [];
    this.lives = ARCADE_RULES.startLives;

    this.targetId = null;
    this.typed = [];
    this.wrongInBuffer = 0;
    this.targetHadMistake = false;
    // 틀린 뒤로 친 글자들. 버퍼에는 틀린 글자를 하나만 두고 나머지는 여기에만 적는다
    this.wrongAttempt = '';

    this.correctKeystrokes = 0;
    this.wrongKeystrokes = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.score = 0;
    this.throws = 0;
    this.cleanThrows = 0;
    this.itemsCollected = 0;
    this.correctPerSecond = [];
    this.weakTokens = new Map();
  }

  // ---------- 하위 클래스 훅 ----------
  /** 조준 가능한 목표 목록(각각 {id, token, ...}) */
  targetables() { return []; }
  /** 모든 엔티티 중 id로 찾기 */
  findEntity() { return null; }
  /** 조준 우선순위: 작을수록 먼저(예: 책상에 가까운 로봇, 많이 가라앉은 프로세스) */
  targetPriority() { return 0; }
  /** 게임 시간 진행(이동·스폰 등) */
  step() {}
  /** 발사 직후 모드별 처리(피해 예약·아이템 소비 등) */
  onFire() {}
  /** 투사체가 목표에 닿았을 때 */
  onProjectileLanded() {}
  /** 요약에 붙일 모드별 값 */
  summaryExtras() { return {}; }
  /** 스냅샷에 붙일 모드별 값 */
  snapshotExtras() { return {}; }
  /** 발사 시 무기 이름 */
  currentWeapon() { return 'default'; }

  emit(type, payload = {}) {
    try {
      this.onEvent(type, payload);
    } catch (error) {
      console.error(`[${this.mode}] listener failed on ${type}`, error);
    }
  }

  // ---------- 시간 ----------
  start(nowMs) {
    if (this.status !== 'ready') return;
    this.status = 'running';
    this.lastRealMs = nowMs;
    this.emit('start', {});
  }

  // 실제 경과 시간을 게임 시간으로 옮긴다. 탭 전환 등으로 프레임이 멈췄다 돌아와도 한 번에 0.25초만 진행.
  // 타격 정지(hit-stop): 실제 시간 seconds 동안 게임 시간을 멈춰 한 방의 무게를 느끼게 한다. 연출용이라 최대 0.25초
  hitStop(seconds) {
    const until = this.lastRealMs + Math.min(0.25, Math.max(0, seconds)) * 1000;
    this.freezeUntilMs = Math.max(this.freezeUntilMs ?? 0, until);
  }

  // 따라 하기 튜토리얼이 설명하는 동안 게임 시간을 멈춘다(입력은 그대로 받는다). 끄면 그 자리에서 이어진다
  setCoachHold(on) {
    this.coachHold = Boolean(on);
  }

  update(nowMs) {
    if (this.status !== 'running') return;
    if (this.coachHold || nowMs < (this.freezeUntilMs ?? 0)) {
      this.lastRealMs = nowMs;
      return;
    }
    const frameSeconds = Math.min(Math.max((nowMs - this.lastRealMs) / 1000, 0), ARCADE_RULES.maxFrameSeconds);
    this.lastRealMs = nowMs;
    if (frameSeconds === 0) return;
    this.gameTime += frameSeconds;
    this.resolveProjectiles();
    if (this.status === 'running') this.step(frameSeconds);
  }

  resolveProjectiles() {
    const landed = this.projectiles.filter(projectile => this.gameTime - projectile.launchedAt >= ARCADE_RULES.projectileSeconds);
    if (!landed.length) return;
    this.projectiles = this.projectiles.filter(projectile => !landed.includes(projectile));
    for (const projectile of landed) {
      const entity = this.findEntity(projectile.targetId);
      if (entity) this.onProjectileLanded(entity, projectile);
    }
  }

  // ---------- 토큰 ----------
  drawWeightedToken() {
    const weights = this.cumulativeWeights;
    const target = this.random() * weights[weights.length - 1];
    let low = 0;
    let high = weights.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (weights[middle] > target) high = middle;
      else low = middle + 1;
    }
    return this.tokenPool[low];
  }

  // 화면에 낱말이 보이는 목표(조준 못 하는 것 포함: 방패 뒤 로봇처럼 잠깐 막혔다가 풀리는 것). 기본은 targetables
  visibleLabeled() {
    return this.targetables();
  }

  // 화면의 다른 목표와 첫 글자가 겹치지 않는 토큰을 고른다(첫 글자로 조준이 확정되도록). 최대 24회 시도.
  pickToken(excludeId = null) {
    const used = new Set(this.visibleLabeled().filter(entity => entity.id !== excludeId && entity.token).map(entity => entity.token.text[0]));
    let fallback = null;
    for (let attempt = 0; attempt < 24; attempt++) {
      const token = this.drawWeightedToken();
      fallback ??= token;
      if (!used.has(token.text[0])) return token;
    }
    return fallback;
  }

  get target() {
    return this.targetId == null ? null : this.findEntity(this.targetId);
  }

  // ---------- 입력 ----------
  // 조준 전: 첫 글자로 시작하는 목표 중 우선순위가 가장 높은 것을 잠근다. 없으면 오타.
  // 조준 후: 틀린 글자는 하나만 남는다. 지우지 않아도 맞는 글자를 다시 치면 이어지고, 다른 낱말을 치면 그쪽으로 넘어간다.
  input(character, nowMs) {
    if (typeof character !== 'string' || character.length !== 1) return { accepted: false, reason: 'invalid_character' };
    if (this.status === 'finished') return { accepted: false, reason: 'finished' };
    const starting = this.status === 'ready';
    if (starting) this.start(nowMs);
    this.update(nowMs);
    if (this.status !== 'running') return { accepted: false, reason: 'finished' };

    let target = this.target;
    if (!target) {
      target = this.targetables()
        .filter(entity => entity.token.text[0] === character)
        .sort((first, second) => this.targetPriority(first) - this.targetPriority(second))[0];
      // 시작 키: 아직 화면에 낱말이 없을 때 누른 첫 키는 게임을 시작만 하고 오타로 세지 않는다
      if (!target && starting) return { accepted: true, correct: true, started: true };
      if (!target) return this.registerMistake(character, null, null);
      this.targetId = target.id;
      this.emit('lock', { target });
    }
    if (this.wrongInBuffer > 0) return this.retype(character, target);
    const text = target.token.text;

    let expected = text[this.typed.length];
    // 다른 낱말로 갈아타기: 지금까지 맞게 친 글자 + 이번 글자가 다른 낱말의 앞부분과 맞으면 그쪽으로 조준을 옮긴다.
    // 첫 글자가 같은 낱말이 둘 이상일 때 엉뚱한 쪽이 잡혀 '첫 글자가 안 먹은' 것처럼 보이던 문제를 막는다. O(목표 수 × 낱말 길이)
    if (character !== expected && this.wrongInBuffer === 0) {
      const prefix = this.typed.join('') + character;
      const better = this.targetables()
        .filter(entity => entity.id !== target.id && entity.token.text.startsWith(prefix))
        .sort((first, second) => this.targetPriority(first) - this.targetPriority(second))[0];
      if (better) {
        target = better;
        this.targetId = better.id;
        expected = character;
        this.emit('lock', { target: better, retarget: true });
      }
    }
    const currentText = target.token.text;
    this.typed.push(character);
    if (character !== expected) {
      this.wrongInBuffer = 1;
      this.wrongAttempt = character;
      this.targetHadMistake = true;
      return this.registerMistake(character, expected, target);
    }
    return this.acceptCharacter(target);
  }

  // 맞은 글자 하나를 세고, 낱말을 다 쳤으면 발사한다
  acceptCharacter(target) {
    this.correctKeystrokes++;
    const second = Math.floor(this.gameTime);
    this.correctPerSecond[second] = (this.correctPerSecond[second] ?? 0) + 1;
    if (this.typed.length === target.token.text.length) return this.fire(target);
    this.emit('keystroke', { target });
    return { accepted: true, correct: true };
  }

  // 틀린 글자가 남아 있을 때의 입력. 어떤 경우에도 키가 그냥 버려져 판이 막히지 않게 한다
  retype(character, target) {
    const position = this.typed.length - 1;
    const expected = target.token.text[position];
    if (character === expected) {
      this.typed[position] = character;
      this.wrongInBuffer = 0;
      this.wrongAttempt = '';
      return this.acceptCharacter(target);
    }
    this.wrongAttempt = (this.wrongAttempt + character).slice(-ARCADE_RULES.maxTokenLength);
    const switched = this.findAttemptedWord(target);
    if (switched) {
      this.targetId = switched.entity.id;
      this.typed = [...switched.prefix];
      this.wrongInBuffer = 0;
      this.wrongAttempt = '';
      this.emit('lock', { target: switched.entity, retarget: true });
      return this.acceptCharacter(switched.entity);
    }
    this.typed[position] = character;
    return this.registerMistake(character, expected, target);
  }

  // 틀린 뒤로 친 글자가 다른 낱말의 앞부분이면 그 낱말을 찾는다. 우연히 넘어가지 않게, 틀린 첫 글자부터 통째로 맞거나
  // 끝의 세 글자 이상이 맞거나 낱말 하나가 다 맞아야 한다. O(목표 수 × 낱말 길이)
  findAttemptedWord(current) {
    const others = this.targetables().filter(entity => entity.id !== current.id)
      .sort((first, second) => this.targetPriority(first) - this.targetPriority(second));
    for (let start = 0; start <= this.wrongAttempt.length - 2; start++) {
      const prefix = this.wrongAttempt.slice(start);
      const entity = others.find(({ token }) => token.text.startsWith(prefix) && (start === 0 || prefix.length >= 3 || token.text === prefix));
      if (entity) return { entity, prefix };
    }
    return null;
  }

  registerMistake(typed, expected, target) {
    this.wrongKeystrokes++;
    const comboLost = this.combo;
    this.combo = 0;
    if (target) {
      const entry = this.weakTokens.get(target.token.text) ?? { token: target.token, misses: 0 };
      entry.misses++;
      this.weakTokens.set(target.token.text, entry);
    }
    const payload = { typed, expected, target, comboLost, position: this.typed.length - 1 };
    this.emit('mistake', payload);
    return { accepted: true, correct: false, ...payload };
  }

  backspace(nowMs, { wholeToken = false } = {}) {
    if (this.status !== 'running' || this.typed.length === 0) return { accepted: false, reason: 'nothing_to_delete' };
    this.update(nowMs);
    const target = this.target;
    if (this.status !== 'running' || !target) return { accepted: false, reason: 'no_target' };
    // 버퍼에 안 넣고 적어 두기만 한 틀린 글자부터 지운다(친 만큼 지워도 맞은 글자가 지워지지 않게)
    if (!wholeToken && this.wrongAttempt.length > 1) {
      this.wrongAttempt = this.wrongAttempt.slice(0, -1);
      this.emit('backspace', { deleted: 1 });
      return { accepted: true, deleted: 1 };
    }
    this.wrongAttempt = '';
    const deleteCount = wholeToken ? this.typed.length : 1;
    for (let count = 0; count < deleteCount; count++) {
      const index = this.typed.length - 1;
      if (this.typed.pop() !== target.token.text[index]) this.wrongInBuffer--;
    }
    if (this.typed.length === 0) {
      this.targetId = null;
      this.targetHadMistake = false;
      this.emit('unlock', { target });
    }
    this.emit('backspace', { deleted: deleteCount });
    return { accepted: true, deleted: deleteCount };
  }

  // Enter: 지금까지 친 낱말을 한 번에 지우고 조준을 푼다(다른 목표를 고를 수 있게). 콤보·점수는 그대로
  clearInput(nowMs) {
    return this.backspace(nowMs, { wholeToken: true });
  }

  // 발사: 타격 점수는 지금 지급, 효과는 투사체가 닿을 때(onProjectileLanded) 적용한다.
  fire(target) {
    const weapon = this.currentWeapon();
    const clean = !this.targetHadMistake;
    this.score += Math.round(target.token.text.length * SCORING.basePoints * getMultiplier(this.combo));
    if (clean) {
      this.combo++;
      this.cleanThrows++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
    }
    this.throws++;
    const thrownToken = target.token;
    const projectile = { id: this.nextId++, targetId: target.id, weapon, launchedAt: this.gameTime };
    this.projectiles.push(projectile);
    this.onFire(target, projectile);
    this.clearBuffer();
    const payload = { target, weapon, clean, combo: this.combo, token: thrownToken, tier: getTierProgress(this.combo).index };
    this.emit('throw', payload);
    return { accepted: true, correct: true, fired: true, ...payload };
  }

  clearBuffer() {
    this.targetId = null;
    this.typed = [];
    this.wrongInBuffer = 0;
    this.wrongAttempt = '';
    this.targetHadMistake = false;
  }

  releaseTargetIf(id, reason) {
    if (this.targetId !== id) return;
    this.clearBuffer();
    this.emit('target-lost', { reason });
  }

  loseLife(cause) {
    this.lives = Math.max(0, this.lives - 1);
    if (this.combo >= 5) this.emit('combo-lost', { combo: this.combo });
    this.combo = 0;
    this.emit('damage', { cause, lives: this.lives });
    if (this.lives === 0) this.finish();
  }

  // 위치별 입력 상태(조준 중인 목표 기준). 렌더링용. O(L)
  getCharacterStates(entity) {
    const text = entity.token.text;
    const active = entity.id === this.targetId;
    return [...text].map((expected, index) => {
      if (!active) return 'pending';
      if (index < this.typed.length) return this.typed[index] === expected ? 'correct' : 'wrong';
      return index === this.typed.length ? 'current' : 'pending';
    });
  }

  finish() {
    if (this.status === 'finished') return;
    this.status = 'finished';
    this.clearBuffer();
    this.emit('finish', { summary: this.summary() });
  }

  snapshot() {
    return {
      status: this.status,
      elapsedSeconds: this.gameTime,
      wordsPerMinute: this.status === 'ready' ? 0 : calculateWordsPerMinute(this.correctKeystrokes, this.gameTime),
      charactersPerMinute: this.status === 'ready' ? 0 : calculateCharactersPerMinute(this.correctKeystrokes, this.gameTime),
      accuracy: calculateAccuracy(this.correctKeystrokes, this.wrongKeystrokes),
      combo: this.combo,
      multiplier: getMultiplier(this.combo),
      tierProgress: getTierProgress(this.combo),
      score: this.score,
      lives: this.lives,
      ...this.snapshotExtras()
    };
  }

  // 5초 이동 평균 WPM 추이(생존 시간 길이). O(seconds)
  wordsPerMinuteTimeline() {
    const seconds = Math.max(1, Math.ceil(this.gameTime));
    const timeline = [];
    let windowSum = 0;
    for (let second = 0; second < seconds; second++) {
      windowSum += this.correctPerSecond[second] ?? 0;
      if (second >= 5) windowSum -= this.correctPerSecond[second - 5] ?? 0;
      timeline.push(Math.round(windowSum / 5 / (Math.min(second + 1, 5) / 60)));
    }
    return timeline;
  }

  summary() {
    const survivedSeconds = Math.max(1, Math.round(this.gameTime));
    return {
      mode: this.mode,
      level: this.level,
      durationSeconds: survivedSeconds,
      survivedSeconds,
      score: this.score,
      wordsPerMinute: calculateWordsPerMinute(this.correctKeystrokes, this.gameTime),
      charactersPerMinute: calculateCharactersPerMinute(this.correctKeystrokes, this.gameTime),
      accuracy: calculateAccuracy(this.correctKeystrokes, this.wrongKeystrokes),
      maxCombo: this.maxCombo,
      itemsCollected: this.itemsCollected,
      completedTokens: this.throws,
      cleanTokens: this.cleanThrows,
      correctKeystrokes: this.correctKeystrokes,
      wrongKeystrokes: this.wrongKeystrokes,
      weakTokens: [...this.weakTokens.values()]
        .sort((first, second) => second.misses - first.misses)
        .slice(0, 3)
        .map(entry => ({ text: entry.token.text, kind: entry.token.kind, misses: entry.misses })),
      wordsPerMinuteTimeline: this.wordsPerMinuteTimeline(),
      ...this.summaryExtras()
    };
  }
}
