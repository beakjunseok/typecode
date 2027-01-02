// 휴대폰 던지기 협동(둘이서 책상 하나 지키기). 두 기기는 배터리 대결과 같은 WebRTC 연결을 쓰고, 방장이 판정을 맡는다.
//  · 방장: ThrowCoopHostEngine. 로봇·보스·생명을 계산하고 초당 20번 스냅샷을 보낸다.
//  · 손님: ThrowCoopGuestEngine. 타자 입력만 자기 기기에서 바로 처리하고, 나머지는 스냅샷을 받아 그린다.
// 한 사람이 치는 낱말은 잠겨서 다른 사람이 못 친다. 동시에 잡으면 방장 기기에 먼저 온 쪽이 갖는다.
// 생명·보호막·노트북·점수는 둘이 같이 쓴다. 보스에게는 낱말이 둘 붙어 한 사람이 하나씩 친다.
// 친구가 나가면 로봇을 줄이고 남은 사람이 혼자 이어 간다(손님이 남으면 leaveFriend가 방장 엔진을 만들어 준다).
import { SCORING, getMultiplier } from './engine.js';
import { ThrowEngine, ROBOT_TYPES } from './throw-engine.js';
import { TargetGameEngine, ARCADE_RULES } from './target-game.js';

export const COOP_RULES = Object.freeze({
  goalFactor: 1.8,
  // 로봇이 나오는 간격 배율(난이도별). 쉬울수록 원래 뜸해서 더 줄여야 둘 다 칠 것이 있다
  spawnFactor: Object.freeze({ 1: 0.34, 2: 0.42, 3: 0.48, 4: 0.5 }),
  bossHpFactor: 1.8,
  maxRobots: 9,
  // 낱말을 잡고 이 시간 동안 안 치면 잠금이 풀려 친구가 칠 수 있다
  idleUnlockSeconds: 2.5,
  disconnectSeconds: 6
});

// 방장 화면에서 일어난 일 중 손님 화면에도 보여 줄 것
const SHARED_EVENTS = new Set([
  'spawn', 'item-spawn', 'formation', 'morph', 'split', 'twin-hit', 'hit', 'kill', 'item', 'heal', 'damage', 'shield-block', 'goal',
  'pad-hit', 'pad-blocked', 'boss-warning', 'boss-appear', 'boss-charge', 'boss-skill', 'boss-fire', 'boss-mask', 'boss-decoy', 'boss-dash',
  'boss-reached', 'boss-windup', 'boss-pushed', 'boss-punch'
]);
// 스냅샷에 그대로 싣는 값
const SHARED_FIELDS = Object.freeze([
  'lives', 'shields', 'score', 'goalKills', 'laptopUntil', 'laptopShots', 'laptopSpan', 'bossPhase', 'bossKind', 'bossAt', 'bossId', 'maskUntil', 'winAt', 'outcome'
]);
const ROLES = Object.freeze(['host', 'guest']);
const otherRole = role => (role === 'host' ? 'guest' : 'host');
const isEntity = value => value && typeof value === 'object' && Number.isInteger(value.id) && typeof value.kind === 'string';
const plain = value => JSON.parse(JSON.stringify(value));

// 둘이 하는 판의 공통 규칙: 친구 상태, 낱말 잠금, 보스의 두 번째 낱말
class ThrowCoopEngine extends ThrowEngine {
  constructor({ role, myName = '나', friendName = '친구', ...options }) {
    super({ ...options, specials: true });
    this.mode = 'throw-coop';
    this.role = role;
    this.myName = myName;
    this.friend = { name: friendName, targetId: null, typed: 0, active: false, strokes: 0, combo: 0, left: false };
    this.bossWord = null;
    this.killsBy = { host: 0, guest: 0 };
    this.goalKills = Math.round(this.goalKills * COOP_RULES.goalFactor);
    this.maxRobots = COOP_RULES.maxRobots;
  }

  set opponentName(name) {
    this.friend.name = String(name);
  }

  get opponentName() {
    return this.friend.name;
  }

  // 화면에 앉을 두 사람(왼쪽 방장, 오른쪽 손님). 친구가 나가면 나만
  seats() {
    const mine = { role: this.role, name: this.myName, mine: true };
    if (this.friend.left) return [mine];
    const friend = { role: otherRole(this.role), name: this.friend.name, mine: false };
    return this.role === 'host' ? [mine, friend] : [friend, mine];
  }

  // 친구가 지금 치는 낱말이면 친 글자 수, 아니면 null. 쌍둥이는 낱말이 같아 짝도 함께 잠긴다
  friendTypedOn(entity) {
    const { targetId, typed, active, left } = this.friend;
    if (left || !active || targetId == null) return null;
    return entity.id === targetId || (entity.twinId != null && entity.twinId === targetId) ? typed : null;
  }

  // 잠금과 상관없이 칠 수 있는 것 전부
  openTargets() {
    const list = super.targetables();
    const boss = this.boss();
    if (this.bossWord?.token && boss?.state === 'walking' && !boss.doomed) list.push(this.bossWord);
    return list;
  }

  targetables() {
    return this.openTargets().filter(entity => this.friendTypedOn(entity) === null);
  }

  visibleLabeled() {
    return this.bossWord?.token ? [...super.visibleLabeled(), this.bossWord] : super.visibleLabeled();
  }

  findEntity(id) {
    return this.bossWord?.id === id ? this.bossWord : super.findEntity(id);
  }

  placeBossWord() {
    const boss = this.boss();
    if (boss && this.bossWord) this.bossWord.x = boss.x;
  }

  summaryExtras() {
    const mine = this.killsBy[this.role];
    const theirs = this.killsBy[otherRole(this.role)];
    return { ...super.summaryExtras(), coop: { mine, theirs, friendName: this.friend.name, friendLeft: this.friend.left } };
  }
}

// ======================= 방장 =======================
export class ThrowCoopHostEngine extends ThrowCoopEngine {
  constructor(options) {
    super({ role: 'host', ...options });
    this.soloSpawn = this.difficulty.spawn;
    this.difficulty = { ...this.difficulty, spawn: this.difficulty.spawn * COOP_RULES.spawnFactor[this.level] };
    this.friendTypedAt = -Infinity;
    this.typedAt = -Infinity;
    this.outbox = [];
  }

  emit(type, payload = {}) {
    if (!this.friend?.left && this.outbox) {
      if (type === 'throw') this.outbox.push({ type: 'friend-throw', payload: plain({ target: payload.target, weapon: payload.weapon, combo: payload.combo }) });
      else if (SHARED_EVENTS.has(type)) this.outbox.push({ type, payload: plain(payload) });
    }
    super.emit(type, payload);
  }

  step(frameSeconds) {
    this.friend.active = !this.friend.left && this.gameTime - this.friendTypedAt < COOP_RULES.idleUnlockSeconds;
    super.step(frameSeconds);
    this.placeBossWord();
  }

  input(character, nowMs) {
    const result = super.input(character, nowMs);
    this.typedAt = this.gameTime;
    // 친구가 놓아둔 낱말을 내가 이어받았다
    if (this.targetId != null && this.sameWord(this.targetId, this.friend.targetId)) this.sendYield();
    return result;
  }

  sameWord(firstId, secondId) {
    if (firstId == null || secondId == null) return false;
    return firstId === secondId || this.findEntity(firstId)?.twinId === secondId;
  }

  sendYield() {
    this.outbox.push({ type: 'yield', targetId: this.friend.targetId });
    this.friend.targetId = null;
    this.friend.typed = 0;
  }

  isBeingTyped(robot) {
    return super.isBeingTyped(robot) || this.friendTypedOn(robot) !== null;
  }

  spawnBoss() {
    super.spawnBoss();
    const boss = this.boss();
    if (this.friend.left) return;
    boss.hp = boss.maxHp = Math.round(boss.maxHp * COOP_RULES.bossHpFactor);
    this.bossWord = { id: this.nextId++, kind: 'boss-word', lane: boss.lane, x: boss.x, token: null };
    this.bossWord.token = this.pickToken(this.bossWord.id);
  }

  // 누가 던졌는지 적는다. 보스의 두 번째 낱말도 보스를 맞힌다
  onFire(target, projectile) {
    projectile.by ??= 'host';
    const before = this.nextId;
    if (target.kind === 'boss-word') {
      projectile.word = 'second';
      projectile.targetId = this.bossId;
      super.onFire(this.boss(), projectile);
    } else super.onFire(target, projectile);
    for (const extra of this.projectiles) if (extra.id >= before) extra.by = projectile.by;
  }

  // 보스는 방금 친 낱말만 바꾼다. 다른 하나는 친구가 치는 중일 수 있다
  applyIncoming(robot, projectile) {
    if (!this.bossWord || robot.id !== this.bossId) {
      super.applyIncoming(robot, projectile);
      return;
    }
    robot.incomingDamage += projectile.damage;
    if (robot.hp - robot.incomingDamage <= 0) robot.doomed = true;
    else if (!projectile.extra) {
      const word = projectile.word === 'second' ? this.bossWord : robot;
      word.token = this.pickToken(word.id);
    }
  }

  onProjectileLanded(entity, projectile) {
    const walking = entity.kind === 'robot' && entity.state === 'walking';
    super.onProjectileLanded(entity, projectile);
    if (walking && entity.state === 'dying' && ROLES.includes(projectile.by)) this.killsBy[projectile.by]++;
  }

  winBossFight() {
    this.bossWord = null;
    super.winBossFight();
  }

  // 손님이 지금 치는 낱말과 친 글자 수. 내가 먼저 잡아 치고 있으면 손님에게 놓으라고 알린다
  applyRemoteProgress({ targetId, typed }) {
    if (this.friend.left) return;
    const length = Number.isInteger(typed) && typed > 0 ? typed : 0;
    const target = targetId == null || !length ? null : this.openTargets().find(entity => entity.id === targetId);
    this.friend.strokes++;
    if (!target) {
      this.friend.targetId = null;
      this.friend.typed = 0;
      return;
    }
    const newlyTaken = this.friend.targetId !== target.id;
    this.friend.targetId = target.id;
    this.friend.typed = Math.min(length, target.token.text.length);
    if (newlyTaken && this.sameWord(target.id, this.targetId)) {
      if (this.gameTime - this.typedAt < COOP_RULES.idleUnlockSeconds) {
        this.sendYield();
        return;
      }
      this.releaseTargetIf(this.targetId, 'friend-took');
    }
    this.friendTypedAt = this.gameTime;
    this.friend.active = true;
  }

  // 손님이 낱말을 다 쳤다. 낱말이 그대로 남아 있어야 던진다. 결과는 다음 스냅샷에 실린다
  applyRemoteClaim({ claimId, targetId, text, combo }) {
    const answer = (ok, reason) => { this.outbox.push({ type: 'claim-result', claimId, ok, reason }); return null; };
    if (this.status !== 'running' || this.friend.left || this.winAt != null) return answer(false, 'finished');
    const target = this.openTargets().find(entity => entity.id === targetId);
    if (!target || target.token.text !== text || this.sameWord(targetId, this.targetId)) return answer(false, 'gone');
    this.friend.targetId = null;
    this.friend.typed = 0;
    this.friend.combo = Number.isInteger(combo) ? Math.max(0, Math.min(9999, combo)) : 0;
    this.score += Math.round(text.length * SCORING.basePoints * getMultiplier(Math.max(0, this.friend.combo - 1)));
    const weapon = this.currentWeapon();
    const projectile = { id: this.nextId++, targetId, weapon, launchedAt: this.gameTime, by: 'guest', claimId };
    this.projectiles.push(projectile);
    this.onFire(target, projectile);
    this.emit('friend-throw', { target, weapon, combo: this.friend.combo });
    return answer(true);
  }

  // 손님에게 보낼 상태. O(화면의 물체 수)
  stateMessage() {
    const events = this.outbox;
    this.outbox = [];
    return {
      t: 'state', status: this.status, time: this.gameTime,
      shared: Object.fromEntries(SHARED_FIELDS.map(field => [field, this[field]])),
      kills: this.kills, killsBy: this.killsBy,
      robots: this.robots, items: this.items, pads: this.pads, projectiles: this.projectiles, bossWord: this.bossWord,
      host: { targetId: this.targetId, typed: this.typed.length, strokes: this.correctKeystrokes + this.wrongKeystrokes, active: this.targetId != null && this.gameTime - this.typedAt < COOP_RULES.idleUnlockSeconds },
      events
    };
  }

  // 친구가 나갔다: 남은 목표와 보스 체력을 한 사람 몫으로 줄이고 이어 간다
  leaveFriend() {
    if (this.friend.left) return this;
    this.friend = { ...this.friend, left: true, active: false, targetId: null, typed: 0 };
    this.outbox = [];
    this.difficulty = { ...this.difficulty, spawn: this.soloSpawn };
    this.maxRobots = Math.round(COOP_RULES.maxRobots * 2 / 3);
    const done = this.totalKills();
    if (!this.bossPhase) this.goalKills = done + Math.max(1, Math.ceil((this.goalKills - done) / COOP_RULES.goalFactor));
    const boss = this.boss();
    if (boss?.state === 'walking' && this.bossWord) {
      const ratio = 1 / COOP_RULES.bossHpFactor;
      boss.maxHp = Math.max(1, Math.round(boss.maxHp * ratio));
      boss.hp = Math.max(1, Math.min(boss.maxHp, Math.ceil(boss.hp * ratio) + boss.incomingDamage));
      boss.doomed = false;
    }
    if (this.targetId === this.bossWord?.id) this.releaseTargetIf(this.targetId, 'friend-left');
    this.bossWord = null;
    return this;
  }
}

// ======================= 손님 =======================
export class ThrowCoopGuestEngine extends ThrowCoopEngine {
  constructor({ send = () => {}, ...options }) {
    super({ role: 'guest', ...options });
    this.options = options;
    this.send = send;
    this.pendingClaims = new Map(); // targetId → claimId
    this.claimSequence = 0;
    this.lastSent = { targetId: null, typed: 0 };
    this.lastStateAt = null;
  }

  // 판정은 방장이 한다. 스냅샷 사이에는 움직임만 이어 그린다
  step(frameSeconds) {
    const multiplier = this.speedMultiplier();
    for (const robot of this.robots) {
      if (robot.state !== 'walking') continue;
      const boss = ROBOT_TYPES[robot.type].boss;
      robot.x -= this.robotSpeed(robot) * (boss ? this.difficulty.speed : multiplier) * frameSeconds;
      if (boss) robot.x = Math.max(this.bossReachX(), robot.x);
    }
    for (const pad of this.pads) if (!pad.consumed) pad.x -= pad.speed * this.difficulty.speed * frameSeconds;
    this.placeBossWord();
  }

  // 타격 정지는 방장의 시계가 멈추는 것으로 이미 전해진다
  hitStop() {}

  onProjectileLanded() {}

  targetables() {
    return super.targetables().filter(entity => !this.pendingClaims.has(entity.id));
  }

  // 다 쳐서 방장의 답을 기다리는 낱말은 화면에서 감춘다
  hidesLabel(entity) {
    return this.pendingClaims.has(entity.id);
  }

  input(character, nowMs) {
    if (this.status === 'ready') return { accepted: false, reason: 'waiting_host' };
    const result = super.input(character, nowMs);
    this.reportProgress();
    return result;
  }

  backspace(nowMs, options) {
    const result = super.backspace(nowMs, options);
    this.reportProgress();
    return result;
  }

  reportProgress() {
    const { targetId } = this;
    const typed = this.typed.length;
    if (targetId === this.lastSent.targetId && typed === this.lastSent.typed) return;
    this.lastSent = { targetId, typed };
    this.send({ t: 'progress', targetId, typed });
  }

  // 낱말 완성: 던지는 모습은 바로 보이고, 맞았는지는 방장이 정한다
  fire(target) {
    const claimId = ++this.claimSequence;
    const text = target.token.text;
    this.pendingClaims.set(target.id, claimId);
    const result = TargetGameEngine.prototype.fire.call(this, target);
    this.send({ t: 'claim', claimId, targetId: target.id, text, combo: this.combo });
    this.lastSent = { targetId: null, typed: 0 };
    return result;
  }

  onFire(target, projectile) {
    projectile.by = 'guest';
    projectile.claimId = this.pendingClaims.get(target.id);
    projectile.lane = target.lane;
    if (target.kind === 'boss-word') projectile.targetId = this.bossId;
  }

  applyState(state, nowMs) {
    if (!state || state.t !== 'state' || this.status === 'finished') return;
    this.lastStateAt = nowMs;
    if (this.status === 'ready' && state.status === 'running') this.start(nowMs);
    this.gameTime = Number(state.time) || 0;
    const events = Array.isArray(state.events) ? state.events : [];
    for (const event of events) if (event.type === 'claim-result') this.applyClaimResult(event);

    const ownWord = this.target?.token?.text;
    for (const field of SHARED_FIELDS) this[field] = state.shared?.[field] ?? null;
    this.bossAt ??= Infinity;
    Object.assign(this.kills, state.kills);
    Object.assign(this.killsBy, state.killsBy);
    for (const list of ['robots', 'items', 'pads']) this[list] = this.mergeById(this[list], state[list]);
    this.bossWord = state.bossWord ? Object.assign(this.bossWord ?? {}, state.bossWord) : null;
    this.mergeProjectiles(state.projectiles ?? []);
    Object.assign(this.friend, {
      targetId: state.host?.targetId ?? null, typed: Number(state.host?.typed) || 0, active: Boolean(state.host?.active), strokes: Number(state.host?.strokes) || 0
    });

    for (const event of events) this.replayEvent(event);
    this.dropLostTarget(ownWord);
    this.reportProgress();
    if (state.status === 'finished') this.finish();
  }

  // 같은 물체는 같은 객체로 이어 쓴다(화면 연출이 끊기지 않게). O(물체 수)
  mergeById(current, incoming) {
    const known = new Map(current.map(entity => [entity.id, entity]));
    return (incoming ?? []).filter(raw => raw?.token || raw?.kind === 'robot').map(raw => Object.assign(known.get(raw.id) ?? {}, raw));
  }

  // 내가 던진 것은 이미 화면에 날아가고 있으므로 방장 것을 겹쳐 그리지 않는다
  mergeProjectiles(incoming) {
    const own = this.projectiles.filter(projectile => projectile.claimId != null);
    const known = new Map(this.projectiles.map(projectile => [`${projectile.by}:${projectile.id}`, projectile]));
    const remote = incoming.filter(projectile => projectile.claimId == null)
      .map(raw => Object.assign(known.get(`${raw.by}:${raw.id}`) ?? {}, raw));
    this.projectiles = [...own, ...remote];
  }

  // 치던 낱말이 사라졌거나 바뀌었으면 놓는다
  dropLostTarget(ownWord) {
    if (this.targetId == null) return;
    const target = this.openTargets().find(entity => entity.id === this.targetId);
    if (!target || target.token.text !== ownWord) this.releaseTargetIf(this.targetId, 'gone');
  }

  applyClaimResult({ claimId, ok }) {
    const entry = [...this.pendingClaims].find(([, pending]) => pending === claimId);
    if (!entry) return;
    this.pendingClaims.delete(entry[0]);
    if (ok) return;
    this.projectiles = this.projectiles.filter(projectile => projectile.claimId !== claimId);
    this.emit('claim-missed', {});
  }

  // 방장 쪽 사건을 내 화면 사건으로. 물체는 내 화면의 같은 물체로 바꿔 넣는다
  replayEvent(event) {
    if (event.type === 'yield') {
      this.releaseTargetIf(event.targetId, 'friend-took');
      return;
    }
    if (event.type !== 'friend-throw' && !SHARED_EVENTS.has(event.type)) return;
    if (event.type === 'damage') this.combo = 0;
    this.emit(event.type, this.revive(event.payload ?? {}));
  }

  revive(value) {
    if (Array.isArray(value)) return value.map(entry => this.revive(entry));
    if (!value || typeof value !== 'object') return value;
    if (isEntity(value)) return this.findEntity(value.id) ?? value;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, this.revive(entry)]));
  }

  isStale(nowMs) {
    return this.status === 'running' && this.lastStateAt !== null && nowMs - this.lastStateAt > COOP_RULES.disconnectSeconds * 1000;
  }

  // 방장이 나갔다: 지금 화면 그대로 내가 판정을 맡는 엔진을 만들어 혼자 이어 간다
  leaveFriend() {
    const next = new ThrowCoopHostEngine({ ...this.options, myName: this.myName, friendName: this.friend.name });
    const carried = [
      ...SHARED_FIELDS, 'status', 'gameTime', 'lastRealMs', 'robots', 'items', 'pads', 'bossWord', 'kills',
      'correctKeystrokes', 'wrongKeystrokes', 'combo', 'maxCombo', 'throws', 'cleanThrows', 'correctPerSecond', 'weakTokens'
    ];
    for (const field of carried) next[field] = this[field];
    next.role = 'host';
    next.killsBy = { host: this.killsBy.guest, guest: this.killsBy.host };
    for (const robot of next.robots) Object.assign(robot, { incomingDamage: 0, doomed: false });
    for (const list of ['items', 'pads']) next[list] = next[list].filter(entity => !entity.consumed);
    const ids = [...next.robots, ...next.items, ...next.pads, next.bossWord ?? { id: 0 }].map(entity => entity.id);
    next.nextId = Math.max(this.nextId, ...ids) + 1;
    next.nextSpawnAt = next.gameTime + 1;
    next.nextItemAt = next.gameTime + 12;
    if (next.lives < ARCADE_RULES.startLives) next.scheduleBattery([4, 8]);
    if (next.bossPhase === 'fight') next.nextPadAt = next.gameTime + 3;
    return next.leaveFriend();
  }
}
