// 컴퓨터 디펜스: 해킹 공격(패킷·스팸 메일·악성 파일·랜섬웨어)이 지그재그 길을 따라 아래 컴퓨터로 온다.
// 막는 건 타워뿐이다. 오른쪽(휴대폰은 아래)에 연습 모드처럼 낱말이 차례로 올라오고, 낱말 하나를 칠 때마다 코인을 번다.
// 그 코인으로 상점에서 타워를 골라(누르거나 숫자 1~3, 수리는 4) 길이 아닌 곳 어디든(크기가 들어가면) 세운다. 같은 타워를 누르면 업그레이드.
// 웨이브 1~10. 4웨이브부터 길을 무시하고 날아오는 공중 공격(드론)이 섞이는데, 이건 요격포만 맞힌다.
// 5웨이브 끝에 랜섬웨어, 10웨이브 끝에 루트킷 보스. 둘 다 체력 절반에서 2페이즈로 변한다.
// 웨이브마다 배경음악 BPM이 오르고(110→137), 컴퓨터 체력이 30% 아래면 음악이 먹먹해진다(로우패스).
// 수치 근거(조사 보고서): 단어 코인 (2+글자 수)×웨이브 배율×콤보 배율, 웨이브 보너스 50+25×웨이브(무피해 +30%),
// 난이도별 상점가 ×0.85/1/1.08/1.2(Bloons TD 6), 체력 150/100/80/60%.
import { TargetGameEngine, ARCADE_RULES, randomBetween } from './target-game.js';
import { SCORING, MAX_MULTIPLIER } from './engine.js';
import { createDefensePath, generatePathPoints, mapName } from './defense-map.js';
import { CARD_RULES, baseMods, cardById, drawCards } from './defense-cards.js';

// 집중 핫픽스로 고를 타워가 모자랄 때 한 개 몫 대신 주는 코인
const TOWER_PICK_COMPENSATION = 200;

export const DEFENSE_RULES = Object.freeze({
  waves: 25,
  // 보스가 나오는 웨이브(그 웨이브 졸개를 다 내보낸 뒤). 다시 나올 때마다 체력이 커진다(bossHpGrowth: 처음 나온 웨이브부터 웨이브당 +8%)
  // 한 웨이브에 보스가 여럿이면 배열(25웨이브 = 랜섬웨어 + 루트킷 동시)
  bossWaves: Object.freeze({ 5: 'ransomware', 10: 'rootkit', 15: 'ransomware', 20: 'rootkit', 25: Object.freeze(['ransomware', 'rootkit']) }),
  bossHpGrowth: 0.08,
  // 보스 2페이즈로 바뀔 때 잠깐 무적(초)
  phaseShieldSeconds: 1.5,
  introSeconds: 2.4,
  breakSeconds: 4,
  freezeTrigger: 0.45,
  freezesPerWave: 2,
  frozenDamage: 2,
  winPauseSeconds: 1.4,
  // 웨이브 n의 공격 수 = base + step × (n - 1) (+ 보스 웨이브면 보스 1)
  bugsPerWave: Object.freeze({ base: 6, step: 1.5 }),
  // 등장 간격(초) = max(min, start - step × (n - 1)) × 난이도 등장 배율
  spawnInterval: Object.freeze({ start: 3, step: 0.2, min: 0.9 }),
  // 레벨(1~4)별: 시작 BPM, 컴퓨터 최대 체력, 상점가 배율
  bpmBase: Object.freeze({ 1: 100, 2: 110, 3: 120, 4: 130 }),
  bpmStep: 2,
  maxHealth: Object.freeze({ 1: 150, 2: 100, 3: 80, 4: 70 }),
  priceFactor: Object.freeze({ 1: 0.85, 2: 1, 3: 1.08, 4: 1.05 }),
  dangerRatio: 0.3,
  startCoins: 200,
  // 화면에 미리 보여 줄 낱말 수(지금 칠 낱말 포함)
  streamLength: 6,
  // 공격 체력은 웨이브가 hpEveryWaves개 오를 때마다 +1(타워만으로 막으므로 웨이브가 갈수록 단단해진다)
  hpEveryWaves: 3,
  // 난이도별 적 체력 배율: 첫 웨이브 = start, 마지막 웨이브 = end. 그 사이는 같은 비율로 불어난다(타워 화력도 그렇게 늘어나므로).
  // 잘 두는 사람도 정해 둔 타수(쉬움 125 · 보통 250 · 어려움 400 · 매우 어려움 600)는 돼야 막게 쟀다(defense-match-sim.mjs)
  enemyHealth: Object.freeze({
    1: Object.freeze({ start: 1, end: 2.2 }),
    2: Object.freeze({ start: 1, end: 4.2 }),
    3: Object.freeze({ start: 1, end: 5 }),
    4: Object.freeze({ start: 1, end: 6.2 })
  }),
  // 단어 코인 = round((wordBase + 글자 수) × (1 + waveStep × (웨이브 - 1)) × 콤보 배율)
  wordCoins: Object.freeze({ wordBase: 2, waveStep: 0.25 }),
  comboCoinSteps: Object.freeze([[30, 2], [20, 1.5], [10, 1.2]]),
  // 작게 둔다: 안 쳐도 들어오는 코인이 크면 느린 사람도 타워를 다 사서 타수가 상관없어진다
  waveBonus: Object.freeze({ base: 20, perWave: 4, noDamageFactor: 1.3 }),
  waveScore: 200,
  repairAmount: 25,
  maxTowers: 20,
  maxTowerLevel: 3,
  // 키보드용 추천 자리 수
  suggestions: 5,
  // 설치 모드: 이 시간 안에 자리를 고르지 않으면 취소
  buildModeSeconds: 15
});

// 길(화면 들판을 0~1로 본 좌표): 왼쪽 위에서 들어와 지그재그로 내려가, 컴퓨터 바로 위(방패 돔 꼭대기)에서 끝난다.
// 길이 컴퓨터를 덮지 않도록 컴퓨터는 길 끝보다 아래(DEFENSE_COMPUTER)에 따로 둔다
export const DEFENSE_PATH = Object.freeze([
  [0.08, 0], [0.08, 0.16], [0.92, 0.16], [0.92, 0.38], [0.08, 0.38], [0.08, 0.58], [0.5, 0.58]
].map(([x, y]) => Object.freeze({ x, y })));
export const DEFENSE_COMPUTER = Object.freeze({ x: 0.5, y: 0.84 });
// 컴퓨터 대공 포탑(돔 꼭대기): 가까이 온 공중 적에게 코드 조각(방금 친 낱말)을 던진다. 날아가 닿는 순간 피해. 최후 방어선
export const COMPUTER_GUARD = Object.freeze({ x: 0.5, y: 0.7, range: 0.24, cooldown: 1.6, damage: 1, flightSeconds: 0.32, projectile: '{ }' });
// 가디언 봇(컴퓨터 Lv.3에서 출동): 컴퓨터 둘레 leash 안의 가장 가까운 적에게 달려가 reach 안에서 cooldown마다 피해.
// 적이 없으면 컴퓨터 앞(home)으로 돌아온다. 무적. 가로 거리는 0.6으로 나눠 잰다(들판이 가로로 넓어서)
// 붙잡은 지상 졸개(보스 제외)는 걸음을 멈추고 봇과 싸운다. 붙어 있는 지상 적은 biteEvery초마다 봇을 때린다(enemyHit: 종류별 세기).
// 체력이 0이면 쓰러졌다가 respawnSeconds 뒤 다시 출동, 집에서 쉬면 초당 regen 회복
export const GUARDIAN = Object.freeze({
  home: Object.freeze({ x: 0.5, y: 0.66 }), reach: 0.045, airReach: 0.07,
  regen: 3, respawnSeconds: 8, biteEvery: 1, biteWindup: 0.5, biteReach: 0.11,
  // 싸울 때 서는 자리: 적 옆으로 standOff(가로, 들판 비율)만큼 떨어져 겹치지 않는다. 공중 적은 아래 airBelow만큼.
  // blockReach 안에 들어온 지상 적은 (보스까지) 모두 걸음을 멈춘다
  standOff: 0.055, airBelow: 0.06, blockReach: 0.11, arrive: 0.008, queueGap: 0.022,
  enemyHit: Object.freeze({ packet: 2, spam: 2, malware: 3, drone: 0, ransomware: 4, rootkit: 4 }),
  // 보스 레이저: 봇이 range 안이면 charge초 조준(예고) 뒤 damage, every초마다(2페이즈는 rageEvery)
  bossLaser: Object.freeze({ range: 0.35, charge: 0.6, damage: 7, every: 2.4, rageEvery: 1.6 })
});
// 컴퓨터 강화(Lv.1~3): 대공 사거리·간격·동시 표적, 최대 체력 보너스, 초당 자동 복구. price = 그 레벨로 올리는 값(난이도 배율 적용)
export const COMPUTER_LEVELS = Object.freeze([
  null,
  Object.freeze({ range: 0.24, cooldown: 1.6, shots: 1, bonusHealth: 0, regen: 0, price: 0 }),
  Object.freeze({ range: 0.3, cooldown: 1.2, shots: 1, bonusHealth: 25, regen: 0, price: 250 }),
  Object.freeze({ range: 0.36, cooldown: 0.9, shots: 2, bonusHealth: 50, regen: 0.5, price: 450, perk: '2발 동시 + 자동 복구 + 가디언 봇',
    guardian: Object.freeze({ leash: 0.4, maxHp: 40, damage: 1, cooldown: 0.7, speed: 0.22 }) }),
  Object.freeze({ range: 0.4, cooldown: 0.8, shots: 3, bonusHealth: 75, regen: 0.6, price: 650, perk: '대공 3발 + 가디언 봇 강화',
    guardian: Object.freeze({ leash: 0.55, maxHp: 60, damage: 1.5, cooldown: 0.6, speed: 0.26 }) }),
  Object.freeze({ range: 0.45, cooldown: 0.7, shots: 3, bonusHealth: 100, regen: 1, price: 900, perk: '가디언 봇 최대 강화',
    guardian: Object.freeze({ leash: 0.75, maxHp: 85, damage: 2, cooldown: 0.5, speed: 0.3 }) })
]);
// 가디언 봇이 처음 출동하는 컴퓨터 레벨
export const GUARDIAN_LEVEL = 3;

// 설치 규칙(들판 좌표, 가로·세로 반지름이 다른 타원으로 잰다): 길과 띄울 거리, 타워끼리 띄울 거리, 컴퓨터 둘레
// 자유 배치(BTD6식): 판정은 그림보다 작게. 길은 (길 반폭 + 타워 판정 0.7배)까지만 막아 가장자리에 붙여 놓을 수 있고,
// 타워끼리는 15% 겹쳐도 되며, 컴퓨터는 책상·모니터 자체만 막는다(주변 여백 없음). 못 놓는 곳은 가장 가까운 빈자리로 밀어 준다
export const PLACEMENT = Object.freeze({
  pathClear: Object.freeze({ x: 0.035, y: 0.055 }),
  towerGap: Object.freeze({ x: 0.04, y: 0.065 }),
  tapRadius: Object.freeze({ x: 0.045, y: 0.08 }),
  computerZone: Object.freeze({ x: 0.5, y: 0.87, rx: 0.08, ry: 0.1 }),
  margin: 0.015,
  nudgeRadius: 0.12,
  sellRefund: 0.7
});


// 공격 종류: hp = 맞혀야 하는 횟수(타워 한 방 = 1), speed = 초당 가는 비율(0→1),
// damage = 컴퓨터에 닿으면 깎이는 체력, bounty = 처치 점수, towerCoins = 잡았을 때 코인.
// air: 길을 무시하고 위에서 컴퓨터로 곧장 날아온다(요격포만 맞힌다).
// phaseTwo(보스): 체력이 at 비율 이하가 되면 2페이즈 — 속도 ×speedFactor, every초마다 summon 소환, lockEvery초마다 가장 가까운 타워를 lockSeconds초 잠금
export const ATTACK_TYPES = Object.freeze({
  packet: Object.freeze({ label: '해킹 패킷', hp: 1, speed: 0.04, damage: 10, bounty: 50, towerCoins: 1, fromWave: 1, weight: 1 }),
  spam: Object.freeze({ label: '스팸 메일', hp: 1, speed: 0.07, damage: 8, bounty: 70, towerCoins: 1, fromWave: 2, weight: 0.5 }),
  malware: Object.freeze({ label: '악성 파일', hp: 2, speed: 0.03, damage: 15, bounty: 120, towerCoins: 2, fromWave: 3, weight: 0.35 }),
  drone: Object.freeze({ label: '스파이웨어 드론', hp: 2, speed: 0.055, damage: 12, bounty: 90, towerCoins: 2, fromWave: 4, weight: 0.4, air: true }),
  ransomware: Object.freeze({
    label: '랜섬웨어', hp: 40, speed: 0.016, damage: 40, bounty: 800, towerCoins: 60, fromWave: Infinity, weight: 0, boss: true,
    phaseTwo: Object.freeze({ at: 0.5, label: '암호화 폭주', speedFactor: 1.7, summon: 'packet', summonCount: 2, every: 5, lockEvery: 6, lockSeconds: 3 })
  }),
  rootkit: Object.freeze({
    label: '루트킷', hp: 90, speed: 0.014, damage: 60, bounty: 2000, towerCoins: 120, fromWave: Infinity, weight: 0, boss: true,
    phaseTwo: Object.freeze({ at: 0.5, label: '권한 탈취', speedFactor: 1.5, summon: 'drone', summonCount: 3, every: 6, lockEvery: 5, lockSeconds: 3 })
  })
});
export const BUG_TYPES = ATTACK_TYPES;

// 타워: 쏘는 간격(초), 사거리(화면 비율), 감속(사거리 안 공격 속도 배율), 맞히는 대상(ground: 지상 / all: 공중+지상), 한 발 피해.
// 방화벽 = 약한 한 발 + 화상(burn: 초당 피해 × 초) + 사거리 감속, 허니팟 = 길에 끈끈이 웅덩이(puddle: 감속 + 광역 초당 피해),
// 백신 = 지상 가성비(코인당 화력 최고), 요격포 = 사거리·화력·공중 모두 위지만 가장 비쌈. 강화는 TOWER_LEVELS
export const TOWER_TYPES = Object.freeze({
  firewall: Object.freeze({ label: '방화벽', word: 'firewall', price: 120, cooldown: 3, range: 0.26, slow: 0.65, targets: 'ground', damage: 0.6, burn: Object.freeze({ seconds: 2.5, dps: 0.4 }) }),
  honeypot: Object.freeze({ label: '허니팟', word: 'honeypot', price: 150, cooldown: 3.5, range: 0.3, slow: 1, targets: 'ground', damage: 0, puddle: Object.freeze({ radius: 0.07, seconds: 4, slow: 0.35, dps: 0.5, stepDamage: 0.5 }) }),
  antivirus: Object.freeze({ label: '백신', word: 'antivirus', price: 200, cooldown: 1.5, range: 0.32, slow: 1, targets: 'ground', damage: 1 }),
  emp: Object.freeze({ label: 'EMP포', word: 'emp', price: 250, cooldown: 2.4, range: 0.34, slow: 1, targets: 'all', damage: 1, splash: 0.085, airJam: Object.freeze({ seconds: 2.5, slow: 0.5, damageFactor: 0.5 }) }),
  interceptor: Object.freeze({ label: '요격포', word: 'interceptor', price: 300, cooldown: 1.1, range: 0.44, slow: 1, targets: 'all', damage: 1 }),
  // 관통 레이저: 표적 쪽으로 사거리 끝까지 곧게 뻗는 광선. 광선 폭(beam.width) 안의 지상 적을 모두 꿰뚫는다(줄 선 적에게 강함)
  railgun: Object.freeze({ label: '관통 레이저', word: 'railgun', price: 220, cooldown: 2, range: 0.38, slow: 1, targets: 'ground', damage: 1, beam: Object.freeze({ width: 0.035 }) })
});
// 강화 단계(Lv.1~3): 사거리 더하기, 쏘는 간격 배율. Lv.3은 타워별 특수 능력(TOWER_MAX_PERKS)
export const TOWER_LEVELS = Object.freeze([
  null,
  Object.freeze({ range: 0, cooldown: 1 }),
  Object.freeze({ range: 0.04, cooldown: 0.78 }),
  Object.freeze({ range: 0.08, cooldown: 0.6 })
]);
// Lv.3 특수 능력: 방화벽 = 감속 0.45 · 허니팟 = 웅덩이 감속 0.3 · 백신 = 한 발에 2 피해 · 요격포 = 두 표적 동시 발사 · 관통 레이저 = 피해 1.6·광선 1.5배 굵게
export const TOWER_MAX_PERKS = Object.freeze({
  firewall: Object.freeze({ slow: 0.45, label: '강한 감속' }),
  honeypot: Object.freeze({ puddleSlow: 0.2, label: '초강력 끈끈이' }),
  antivirus: Object.freeze({ damage: 2, label: '2배 피해' }),
  emp: Object.freeze({ splashFactor: 1.5, label: '광역 EMP' }),
  interceptor: Object.freeze({ shots: 2, label: '2발 동시 발사' }),
  railgun: Object.freeze({ damage: 1.6, beamFactor: 1.5, label: '굵은 관통 광선' })
});

// 이 레벨 타워의 능력치(사거리·간격·감속·피해·발사 수). O(1)
export function towerStats(type, level) {
  const config = TOWER_TYPES[type];
  const step = TOWER_LEVELS[Math.max(1, Math.min(DEFENSE_RULES.maxTowerLevel, level))];
  const perk = level >= DEFENSE_RULES.maxTowerLevel ? TOWER_MAX_PERKS[type] ?? {} : {};
  const slow = config.slow < 1 ? (perk.slow ?? config.slow - 0.05 * (level - 1)) : 1;
  const grow = 1 + 0.3 * (level - 1);
  const burn = config.burn ? { seconds: config.burn.seconds, dps: config.burn.dps * grow } : null;
  const puddle = config.puddle
    ? { radius: config.puddle.radius * (1 + 0.15 * (level - 1)), seconds: config.puddle.seconds + (level - 1), slow: perk.puddleSlow ?? config.puddle.slow, dps: config.puddle.dps * grow, stepDamage: config.puddle.stepDamage * grow }
    : null;
  const splash = config.splash ? config.splash * (1 + 0.1 * (level - 1)) * (perk.splashFactor ?? 1) : 0;
  const beam = config.beam ? config.beam.width * (1 + 0.15 * (level - 1)) * (perk.beamFactor ?? 1) : 0;
  return { range: config.range + step.range, cooldown: config.cooldown * step.cooldown, slow, damage: perk.damage ?? config.damage ?? 1, shots: perk.shots ?? 1, burn, puddle, splash, beam };
}

export const SHOP_ITEMS = Object.freeze({
  firewall: Object.freeze({ kind: 'tower', tower: 'firewall', word: 'firewall' }),
  honeypot: Object.freeze({ kind: 'tower', tower: 'honeypot', word: 'honeypot' }),
  antivirus: Object.freeze({ kind: 'tower', tower: 'antivirus', word: 'antivirus' }),
  emp: Object.freeze({ kind: 'tower', tower: 'emp', word: 'emp' }),
  interceptor: Object.freeze({ kind: 'tower', tower: 'interceptor', word: 'interceptor' }),
  railgun: Object.freeze({ kind: 'tower', tower: 'railgun', word: 'railgun' }),
  patch: Object.freeze({ kind: 'repair', word: 'patch', price: 80 })
});

// 공중 공격이 출발하는 위(들판 y = 0)의 x 후보: 길 입구와 겹치지 않게 가운데·오른쪽 위주
const AIR_LANES = Object.freeze([0.3, 0.5, 0.7, 0.88]);

function inComputerZone(point) {
  const zone = PLACEMENT.computerZone;
  return ((point.x - zone.x) / zone.rx) ** 2 + ((point.y - zone.y) / zone.ry) ** 2 < 1;
}

// 기본 길(시험·예전 판용). 판마다 다른 길은 DefenseEngine({ randomMap: true })가 만든다
export const DEFAULT_PATH = createDefensePath(DEFENSE_PATH, { clear: PLACEMENT.pathClear, blocked: inComputerZone });
export const PATH_LENGTH = DEFAULT_PATH.length;
export const pointOnPath = progress => DEFAULT_PATH.pointAt(progress);
export const isOnPath = point => DEFAULT_PATH.isOn(point);

// 판마다 다른 길: 생성에 실패하면 기본 길
export function createRandomPath(random = Math.random) {
  const points = generatePathPoints(random);
  if (!points) return DEFAULT_PATH;
  return createDefensePath(points, { clear: PLACEMENT.pathClear, blocked: inComputerZone, name: mapName(points, random) });
}

// 웨이브 BPM: 레벨 시작 BPM + 5 × (웨이브 - 1). O(1)
// 웨이브 10 이후 적 강화(보스 제외): v2(11~20) · v3(21~) — 체력·속도·봇 들이받기·처치 코인 배율
export const ENEMY_TIERS = Object.freeze([
  null,
  Object.freeze({ fromWave: 1, hp: 1, speed: 1, bite: 1, coins: 1, label: '' }),
  Object.freeze({ fromWave: 11, hp: 1.5, speed: 1.12, bite: 1.5, coins: 1.5, label: 'v2' }),
  Object.freeze({ fromWave: 21, hp: 2.1, speed: 1.25, bite: 2, coins: 2, label: 'v3' })
]);

// 이 웨이브의 적 강화 단계(1~3)
export function enemyTier(wave) {
  let tier = 1;
  for (let index = 1; index < ENEMY_TIERS.length; index++) if (wave >= ENEMY_TIERS[index].fromWave) tier = index;
  return tier;
}

// 이 웨이브에 나오는 보스 목록(없으면 빈 배열)
export function bossesForWave(wave) {
  const entry = DEFENSE_RULES.bossWaves[wave];
  if (!entry) return [];
  return Array.isArray(entry) ? [...entry] : [entry];
}

// 보스 체력: 기본 × (1 + bossHpGrowth × (이 웨이브 - 그 보스가 처음 나오는 웨이브)). 정수. O(보스 웨이브 수)
export function bossHp(typeKey, wave) {
  const firstWave = Math.min(...Object.keys(DEFENSE_RULES.bossWaves).map(Number).filter(number => bossesForWave(number).includes(typeKey)));
  const extra = Number.isFinite(firstWave) ? Math.max(0, wave - firstWave) : 0;
  return Math.round(ATTACK_TYPES[typeKey].hp * (1 + DEFENSE_RULES.bossHpGrowth * extra));
}

export function bpmForWave(level, wave) {
  const base = DEFENSE_RULES.bpmBase[level] ?? DEFENSE_RULES.bpmBase[2];
  const safeWave = Math.min(DEFENSE_RULES.waves, Math.max(1, Math.floor(wave) || 1));
  return base + DEFENSE_RULES.bpmStep * (safeWave - 1);
}

// 콤보에 따른 코인 배율(10·20·30연속에서 ×1.2·×1.5·×2, 오타면 콤보가 0이라 ×1). O(1)
export function comboCoinFactor(combo) {
  return DEFENSE_RULES.comboCoinSteps.find(([minimum]) => combo >= minimum)?.[1] ?? 1;
}

// 버그 낱말 하나를 맞혔을 때 코인. O(1)
export function wordCoins(length, wave, combo) {
  const { wordBase, waveStep } = DEFENSE_RULES.wordCoins;
  return Math.round((wordBase + Math.max(0, length)) * (1 + waveStep * (Math.max(1, wave) - 1)) * comboCoinFactor(combo));
}

// 웨이브 클리어 코인: base + perWave × 웨이브, 그 웨이브에 피해가 없었으면 ×1.3. O(1)
export function waveBonusCoins(wave, tookDamage) {
  const { base, perWave, noDamageFactor } = DEFENSE_RULES.waveBonus;
  return Math.round((base + perWave * wave) * (tookDamage ? 1 : noDamageFactor));
}

// 서버 점수 검증용 상한: 글자당 최대 타격 점수 + 버그 처치 점수 / 최소 낱말 길이 + 웨이브 보너스(낱말 수로 나눔)
export const MAX_POINTS_PER_CHARACTER = SCORING.basePoints * MAX_MULTIPLIER
  + Math.max(...Object.values(BUG_TYPES).map(type => type.bounty)) / ARCADE_RULES.minTokenLength
  + DEFENSE_RULES.waveScore * DEFENSE_RULES.waves / DEFENSE_RULES.bugsPerWave.base;

export class DefenseEngine extends TargetGameEngine {
  constructor(options) {
    super({ ...options, mode: 'defense' });
    // 길: 직접 준 길 → 판마다 다른 길(randomMap) → 기본 길
    this.path = options.path ?? (options.randomMap ? createRandomPath(this.random) : DEFAULT_PATH);
    // 강화 카드: cardsEnabled면 CARD_RULES.every 웨이브마다 CARD_RULES.choices장(4) 중 1장
    this.cardsEnabled = Boolean(options.cards);
    this.mods = baseMods();
    this.cards = [];
    // 밸런스 통계용: 카드 고르기마다 { 웨이브, 받은 패, 고른 카드 }
    this.draftLog = [];
    this.draft = null;
    // 집중 핫픽스 카드로 타워를 고르는 중이면 { remaining, levels, picked }
    this.towerPick = null;
    this.lives = 1;
    this.maxHealth = DEFENSE_RULES.maxHealth[this.level];
    this.health = this.maxHealth;
    this.computerLevel = 1;
    this.coins = DEFENSE_RULES.startCoins;
    this.coinsEarned = 0;
    this.bugs = [];
    this.towers = [];
    this.towerShots = [];
    this.guardShots = [];
    this.guardReadyAt = 0;
    this.puddles = [];
    this.wave = 1;
    this.wavesCleared = 0;
    this.phase = 'intro';
    this.phaseUntil = DEFENSE_RULES.introSeconds;
    this.waveSpawned = 0;
    this.waveTotal = this.bugsInWave(1);
    this.waveKilled = 0;
    this.waveTookDamage = false;
    this.noDamageWaves = 0;
    this.summoned = 0;
    this.bossSpawned = false;
    this.bossesSpawned = 0;
    this.airWarned = false;
    this.nextSpawnAt = Infinity;
    this.kills = Object.fromEntries(Object.keys(BUG_TYPES).map(type => [type, 0]));
    this.towersBuilt = 0;
    this.outcome = null;
    this.winAt = null;
    this.buildMode = null;
    this.spots = [];
    this.shop = Object.entries(SHOP_ITEMS).map(([key, item], index) => ({ id: this.nextId++, kind: 'shop', item: key, hotkey: String(index + 1) }));
    this.wordsTyped = 0;
    this.stream = [];
    this.refillStream();
  }

  // ---------- 목표 ----------
  targetables() {
    return this.stream.length ? [this.stream[0]] : [];
  }

  findEntity(id) {
    return this.stream.find(word => word.id === id) ?? this.bugs.find(bug => bug.id === id) ?? this.shop.find(item => item.id === id) ?? this.spots.find(spot => spot.id === id) ?? null;
  }

  // 컴퓨터에 가까운(길을 많이 간) 공격부터, 설치 자리, 상점 낱말 순
  targetPriority(entity) {
    if (entity.kind === 'shop') return 10;
    if (entity.kind === 'spot') return 5;
    return 1 - entity.progress;
  }

  currentWeapon() {
    return 'patch';
  }

  // ---------- 값 ----------
  bpm() {
    return bpmForWave(this.level, this.wave);
  }

  priceOf(itemKey) {
    const item = SHOP_ITEMS[itemKey];
    if (!item) return Infinity;
    const factor = DEFENSE_RULES.priceFactor[this.level] ?? 1;
    if (item.kind === 'repair') return Math.round(item.price * factor * this.mods.repairPrice);
    if (this.canBuildNew()) return this.priceAt(item.tower, null);
    const upgradable = this.upgradableTowers(item.tower);
    return upgradable.length ? Math.min(...upgradable.map(tower => this.priceAt(item.tower, tower))) : Infinity;
  }

  isDanger() {
    return this.health / this.maxHealth < DEFENSE_RULES.dangerRatio;
  }

  bugsInWave(wave) {
    return Math.round(DEFENSE_RULES.bugsPerWave.base + DEFENSE_RULES.bugsPerWave.step * (wave - 1)) + bossesForWave(wave).length;
  }

  // ---------- 진행 ----------
  step(frameSeconds) {
    if (this.winAt != null) {
      if (this.gameTime >= this.winAt) this.finish();
      return;
    }
    this.statsCache?.clear();
    this.towerShots = this.towerShots.filter(shot => this.gameTime - shot.at < 0.3);
    this.guardShots = this.guardShots.filter(shot => this.gameTime - shot.at < COMPUTER_GUARD.flightSeconds + 0.35);
    if (this.buildMode && this.gameTime >= this.buildMode.until && this.targetId == null) this.cancelBuild('timeout');
    this.advancePhase();
    this.spawnIfDue();
    this.moveBugs(frameSeconds);
    if (this.status !== 'running') return;
    this.applyLingeringDamage(frameSeconds);
    if (this.status !== 'running') return;
    this.runBossSkills();
    this.fireTowers();
    if (this.status !== 'running') return;
    this.fireGuard();
    this.landGuardShots();
    if (this.status !== 'running') return;
    this.updateGuardian(frameSeconds);
    this.bugs = this.bugs.filter(bug => bug.state === 'alive' || this.gameTime - bug.resolvedAt < 0.8);
    this.checkWaveClear();
  }

  advancePhase() {
    if (this.gameTime < this.phaseUntil) return;
    if (this.phase === 'intro') {
      this.phase = 'spawning';
      this.phaseUntil = Infinity;
      this.nextSpawnAt = this.gameTime;
      this.shutterUsed = 0;
      this.freezeUntil = 0;
      this.freezeUsed = 0;
      this.bossFreezeUsed = false;
      this.emit('wave-start', { wave: this.wave, bpm: this.bpm(), freeze: this.mods.waveFreeze });
    } else if (this.phase === 'break') {
      this.startWave(this.wave + 1);
    }
  }

  startWave(wave) {
    this.wave = wave;
    this.waveSpawned = 0;
    this.waveKilled = 0;
    this.waveTotal = this.bugsInWave(wave);
    this.waveTookDamage = false;
    this.summoned = 0;
    this.bossSpawned = false;
    this.bossesSpawned = 0;
    this.phase = 'intro';
    this.phaseUntil = this.gameTime + DEFENSE_RULES.introSeconds;
    const tier = enemyTier(wave);
    this.emit('wave-intro', { wave, bpm: this.bpm(), boss: bossesForWave(wave)[0] ?? null, bosses: bossesForWave(wave), tier, tierUp: tier > 1 && ENEMY_TIERS[tier].fromWave === wave });
  }

  spawnInterval() {
    const { start, step, min } = DEFENSE_RULES.spawnInterval;
    return Math.max(min, start - step * (this.wave - 1)) * this.difficulty.spawn * this.mods.spawnInterval;
  }

  spawnIfDue() {
    if (this.phase !== 'spawning' || this.gameTime < this.nextSpawnAt) return;
    const bosses = bossesForWave(this.wave);
    const regular = this.waveTotal - bosses.length - this.summoned;
    if (this.waveSpawned - this.summoned < regular) {
      const type = this.chooseBugType();
      const bug = this.spawnBug(type);
      if (ATTACK_TYPES[type].air && !this.airWarned) {
        this.airWarned = true;
        this.emit('air-warning', { bug });
      }
      this.nextSpawnAt = this.gameTime + this.spawnInterval() * randomBetween(this.random, [0.8, 1.2]);
    } else if ((this.bossesSpawned ?? 0) < bosses.length) {
      // 보스 웨이브: 졸개를 다 내보낸 뒤 보스. 여럿이면 1.5초 간격으로 차례로(둘째는 길 입구에서 조금 뒤에)
      const boss = bosses[this.bossesSpawned ?? 0];
      this.bossesSpawned = (this.bossesSpawned ?? 0) + 1;
      this.bossSpawned = this.bossesSpawned >= bosses.length;
      const bug = this.spawnBug(boss);
      this.emit('boss-appear', { bug, boss, index: this.bossesSpawned, total: bosses.length });
      this.nextSpawnAt = this.gameTime + 1.5;
    }
  }

  chooseBugType() {
    const unlocked = Object.entries(BUG_TYPES).filter(([, type]) => this.wave >= type.fromWave);
    const total = unlocked.reduce((sum, [, type]) => sum + type.weight, 0);
    let roll = this.random() * total;
    for (const [key, type] of unlocked) {
      roll -= type.weight;
      if (roll <= 0) return key;
    }
    return unlocked[unlocked.length - 1][0];
  }

  // 이 난이도·웨이브에서 적 체력에 곱하는 값. O(1)
  healthFactor() {
    const { start, end } = DEFENSE_RULES.enemyHealth[this.level] ?? DEFENSE_RULES.enemyHealth[2];
    return start * (end / start) ** Math.min(1, (this.wave - 1) / (DEFENSE_RULES.waves - 1));
  }

  // 지상 공격은 길 입구(또는 from의 길 위치)에서, 공중 공격은 위쪽(또는 from 자리)에서 컴퓨터로 곧장
  spawnBug(typeKey, from = null) {
    const type = BUG_TYPES[typeKey];
    const air = Boolean(type.air);
    const origin = air ? (from ? { x: from.x, y: from.y } : { x: AIR_LANES[Math.floor(this.random() * AIR_LANES.length)], y: 0 }) : null;
    const progress = !air && from ? Math.max(0, Math.min(0.98, from.progress ?? 0)) : 0;
    const start = air ? origin : this.path.pointAt(progress);
    const bug = {
      id: this.nextId++, kind: 'bug', type: typeKey, air, origin, progress, x: start.x, y: start.y,
      hp: 0, maxHp: 0, state: 'alive', spawnedAt: this.gameTime, resolvedAt: null, wave: this.wave,
      phase: 1, shieldUntil: 0, nextSummonAt: Infinity, nextLockAt: Infinity
    };
    bug.tier = type.boss ? 1 : enemyTier(this.wave);
    bug.hp = bug.maxHp = type.boss ? Math.round(bossHp(typeKey, this.wave) * this.healthFactor())
      : Math.max(1, Math.round((type.hp + Math.floor((this.wave - 1) / DEFENSE_RULES.hpEveryWaves)) * ENEMY_TIERS[bug.tier].hp * this.healthFactor()) - this.mods.enemyHpMinus);
    this.bugs.push(bug);
    this.waveSpawned++;
    this.emit('spawn', { bug });
    return bug;
  }

  // 방화벽 사거리 안이면 느려진다(가장 강한 감속 하나만)
  // 컴퓨터 대공 포탑: 쿨다운이 끝나면 사거리 안 공중 적 중 컴퓨터에 가장 가까운 것을 쏜다. O(적 수)
  fireGuard() {
    if (this.gameTime < this.guardReadyAt) return;
    const guard = COMPUTER_GUARD;
    const stats = this.computerStats();
    const targets = this.bugs
      .filter(bug => bug.state === 'alive' && bug.air && bug.hp > 0 && Math.hypot(bug.x - guard.x, bug.y - guard.y) <= stats.range)
      .sort((first, second) => second.progress - first.progress)
      .slice(0, stats.shots + this.mods.guardShots);
    if (!targets.length) return;
    this.guardReadyAt = this.gameTime + stats.cooldown;
    targets.forEach((target, index) => {
      const text = guard.projectile;
      const shot = { id: this.nextId++, bugId: target.id, x: target.x, y: target.y, at: this.gameTime, hitAt: this.gameTime + guard.flightSeconds, text, landed: false, level: this.computerLevel };
      this.guardShots.push(shot);
      this.emit('guard-shot', { bug: target, shot });
    });
  }

  // 가디언 봇 출동: 모니터 앞에서 나타난다(0.6초 등장 연출 동안은 가만히)
  spawnGuardian() {
    const home = GUARDIAN.home;
    const respawn = Boolean(this.guardian);
    this.guardian = { x: home.x, y: home.y + 0.08, state: 'spawning', targetId: null, holdingId: null, readyAt: this.gameTime + 0.6, spawnedAt: this.gameTime, facing: 1, lastHitAt: -Infinity, lastHurtAt: -Infinity, moving: false, hp: this.guardianStats().maxHp, maxHp: this.guardianStats().maxHp, respawnAt: null, level: this.computerLevel };
    this.emit('guardian-spawn', { guardian: this.guardian, respawn });
  }

  // 들판 거리(가로는 0.6으로 나눔)
  fieldDistance(first, second) {
    return Math.hypot((first.x - second.x) / 0.6, first.y - second.y);
  }

  // 가디언 봇: 표적 고르기 → 다가가기 → 닿으면 때리기, 없으면 집으로. O(적 수)
  updateGuardian(frameSeconds) {
    const bot = this.guardian;
    if (!bot) return;
    if (bot.state === 'down') {
      if (this.gameTime >= bot.respawnAt) this.spawnGuardian();
      return;
    }
    if (bot.state === 'spawning') {
      if (this.gameTime < bot.readyAt) return;
      bot.state = 'idle';
    }
    if (this.guardianTakesHits()) return;
    if (this.bossLasersHitGuardian()) return;
    const home = GUARDIAN.home;
    let target = this.bugs.find(bug => bug.id === bot.targetId && bug.state === 'alive');
    const stats = this.guardianStats();
    if (!target || this.fieldDistance(target, home) > stats.leash) {
      target = this.bugs
        .filter(bug => bug.state === 'alive' && bug.hp > 0 && this.fieldDistance(bug, home) <= stats.leash)
        .sort((first, second) => this.fieldDistance(first, bot) - this.fieldDistance(second, bot))[0] ?? null;
      bot.targetId = target?.id ?? null;
    }
    // 싸울 자리: 적 옆(봇이 오던 쪽) standOff만큼 떨어진 곳. 공중 적은 그 아래
    let goal = home;
    if (target) {
      const side = bot.x <= target.x ? -1 : 1;
      goal = target.air
        ? { x: target.x + side * GUARDIAN.standOff * 0.5, y: target.y + GUARDIAN.airBelow }
        : { x: target.x + side * GUARDIAN.standOff, y: target.y };
      goal.x = Math.max(0.02, Math.min(0.98, goal.x));
    }
    const distance = Math.hypot((goal.x - bot.x) / 0.6, goal.y - bot.y);
    bot.moving = distance > GUARDIAN.arrive;
    if (bot.moving) {
      const step = Math.min(distance, stats.speed * frameSeconds);
      const dx = (goal.x - bot.x) / 0.6, dy = goal.y - bot.y;
      const length = Math.hypot(dx, dy) || 1;
      bot.x += dx / length * step * 0.6;
      bot.y += dy / length * step;
      if (Math.abs(dx) > 1e-4) bot.facing = dx > 0 ? 1 : -1;
    }
    // 싸울 때는 적을 바라본다
    if (target && !bot.moving) bot.facing = target.x >= bot.x ? 1 : -1;
    bot.state = target ? (bot.moving ? 'chase' : 'fight') : (bot.moving ? 'return' : 'idle');
    bot.holdingId = target && !bot.moving && !target.air ? target.id : null;
    if (bot.state === 'idle') bot.hp = Math.min(bot.maxHp, bot.hp + GUARDIAN.regen * frameSeconds);
    if (target && !bot.moving && this.gameTime >= bot.readyAt) {
      bot.readyAt = this.gameTime + stats.cooldown;
      bot.lastHitAt = this.gameTime;
      bot.lastHitAir = Boolean(target.air);
      this.emit('guardian-hit', { guardian: bot, bug: target });
      this.damageBug(target, 'guardian', stats.damage);
    }
  }

  // 봇 옆에 붙은 지상 적이 봇을 때린다(처음 붙으면 biteWindup만큼 숨 고른 뒤, 그다음 biteEvery마다). 쓰러지면 true
  guardianTakesHits() {
    const bot = this.guardian;
    for (const bug of this.bugs) {
      if (bug.state !== 'alive' || bug.air || this.fieldDistance(bug, bot) > GUARDIAN.biteReach) {
        if (bug.nextBiteAt != null && bug.state === 'alive' && this.fieldDistance(bug, bot) > GUARDIAN.biteReach * 1.5) bug.nextBiteAt = null;
        continue;
      }
      if (bug.nextBiteAt == null) {
        bug.nextBiteAt = this.gameTime + GUARDIAN.biteWindup;
        continue;
      }
      if (this.gameTime < bug.nextBiteAt) continue;
      const damage = Math.round((GUARDIAN.enemyHit[bug.type] ?? 2) * ENEMY_TIERS[bug.tier ?? 1].bite);
      bug.nextBiteAt = this.gameTime + GUARDIAN.biteEvery;
      bug.lastBiteAt = this.gameTime;
      bot.hp = Math.max(0, bot.hp - damage);
      bot.lastHurtAt = this.gameTime;
      this.emit('guardian-hurt', { guardian: bot, bug, damage });
      if (bot.hp <= 0) {
        this.knockOutGuardian();
        return true;
      }
    }
    return false;
  }

  // 봇 앞에서 멈춘 적 + 그 뒤로 줄 선 적(앞 적과 길 진행도 queueGap 안이면 같이 멈춤, 겹쳐 쌓이지 않게). O(n log n)
  queuedBehindGuardian() {
    const stopped = new Set();
    const bot = this.guardian;
    if (!bot || bot.state === 'down' || bot.state === 'spawning') return stopped;
    const ground = this.bugs.filter(bug => bug.state === 'alive' && !bug.air).sort((first, second) => second.progress - first.progress);
    let lastStopped = null;
    for (const bug of ground) {
      if (this.isHeldByGuardian(bug) || (lastStopped != null && lastStopped - bug.progress < GUARDIAN.queueGap)) {
        stopped.add(bug.id);
        lastStopped = bug.progress;
      }
    }
    return stopped;
  }

  // 보스 레이저: 봇이 사거리 안이면 조준 시작(boss-laser-charge) → charge초 뒤 발사(boss-laser, 피해). 봇이 벗어나면 조준 취소. 쓰러지면 true
  bossLasersHitGuardian() {
    const bot = this.guardian;
    const laser = GUARDIAN.bossLaser;
    for (const bug of this.bugs) {
      if (bug.state !== 'alive' || !ATTACK_TYPES[bug.type].boss) continue;
      const inRange = this.fieldDistance(bug, bot) <= laser.range;
      if (!inRange) {
        bug.laserChargeAt = null;
        continue;
      }
      if (bug.laserChargeAt == null) {
        if (this.gameTime >= (bug.nextLaserAt ?? 0)) {
          bug.laserChargeAt = this.gameTime;
          this.emit('boss-laser-charge', { bug, guardian: bot });
        }
        continue;
      }
      if (this.gameTime < bug.laserChargeAt + laser.charge) continue;
      bug.laserChargeAt = null;
      bug.nextLaserAt = this.gameTime + (bug.phase === 2 ? laser.rageEvery : laser.every);
      bug.lastLaserAt = this.gameTime;
      bot.hp = Math.max(0, bot.hp - laser.damage);
      bot.lastHurtAt = this.gameTime;
      this.emit('boss-laser', { bug, guardian: bot, damage: laser.damage });
      if (bot.hp <= 0) {
        this.knockOutGuardian();
        return true;
      }
    }
    return false;
  }

  // 봇 쓰러짐: respawnSeconds 뒤 재출동
  knockOutGuardian() {
    const bot = this.guardian;
    bot.state = 'down';
    bot.holdingId = null;
    bot.targetId = null;
    bot.downAt = this.gameTime;
    bot.respawnAt = this.gameTime + GUARDIAN.respawnSeconds;
    this.emit('guardian-down', { guardian: bot });
  }

  // 봇에게 막혀 걸음을 멈춘 지상 적인가: 봇이 서 있고(출동·쓰러짐 아님) blockReach 안이면 보스까지 멈춘다
  isHeldByGuardian(bug) {
    const bot = this.guardian;
    if (!bot || bug.air || bot.state === 'down' || bot.state === 'spawning') return false;
    return this.fieldDistance(bug, bot) <= GUARDIAN.blockReach;
  }

  // 지금 컴퓨터 레벨의 가디언 봇 능력치(범위·체력·공격·간격·속도). 봇이 없는 레벨이면 Lv.3 값
  guardianStats(level = this.computerLevel) {
    const base = this.computerStats(Math.max(GUARDIAN_LEVEL, level)).guardian;
    return this.mods.guardianDamage === 1 ? base : { ...base, damage: base.damage * this.mods.guardianDamage };
  }

  // 지금 컴퓨터 레벨의 능력치
  computerStats(level = this.computerLevel) {
    return COMPUTER_LEVELS[Math.max(1, Math.min(COMPUTER_LEVELS.length - 1, level))];
  }

  // 컴퓨터 강화 카드 정보: 다음 레벨 능력치·가격·살 수 있는지(최고 레벨이면 next = null)
  computerUpgradeInfo() {
    const maxed = this.computerLevel >= COMPUTER_LEVELS.length - 1;
    const next = maxed ? null : this.computerStats(this.computerLevel + 1);
    const price = maxed ? null : Math.round(next.price * (DEFENSE_RULES.priceFactor[this.level] ?? 1) * this.mods.upgradePrice);
    return { level: this.computerLevel, maxed, price, affordable: !maxed && this.coins >= price, current: this.computerStats(), next };
  }

  // 컴퓨터 강화: 코인을 내고 레벨 +1, 늘어난 최대 체력만큼 지금 체력도 채운다
  upgradeComputer() {
    const info = this.computerUpgradeInfo();
    if (info.maxed) {
      this.emit('place-denied', { reason: 'max-level', x: DEFENSE_COMPUTER.x, y: DEFENSE_COMPUTER.y, price: null, coins: this.coins });
      return { bought: false, reason: 'max-level' };
    }
    if (this.coins < info.price) {
      this.emit('place-denied', { reason: 'coins', x: DEFENSE_COMPUTER.x, y: DEFENSE_COMPUTER.y, price: info.price, coins: this.coins });
      return { bought: false, reason: 'coins' };
    }
    this.coins -= info.price;
    const gained = info.next.bonusHealth - info.current.bonusHealth;
    this.computerLevel += 1;
    this.maxHealth += gained;
    this.health = Math.min(this.maxHealth, this.health + gained);
    this.computerUpgradedAt = this.gameTime;
    if (this.computerLevel >= GUARDIAN_LEVEL && !this.guardian) this.spawnGuardian();
    else if (this.guardian && this.computerLevel > GUARDIAN_LEVEL) {
      // 봇 강화: 늘어난 최대 체력만큼 채운다
      const nextHp = this.guardianStats().maxHp;
      this.guardian.hp = Math.min(nextHp, this.guardian.hp + nextHp - this.guardian.maxHp);
      this.guardian.maxHp = nextHp;
      this.guardian.level = this.computerLevel;
      this.guardian.upgradedAt = this.gameTime;
    }
    this.emit('computer-upgraded', { level: this.computerLevel, price: info.price, stats: info.next, maxed: this.computerLevel >= COMPUTER_LEVELS.length - 1 });
    return { bought: true, level: this.computerLevel };
  }

  // 날아간 코드 조각이 닿을 시각이 되면 피해(표적이 이미 사라졌으면 허공에서 흩어진다). 닿는 자리는 표적을 따라간다
  landGuardShots() {
    for (const shot of this.guardShots) {
      if (shot.landed) continue;
      const target = this.bugs.find(bug => bug.id === shot.bugId);
      if (target?.state === 'alive') {
        shot.x = target.x;
        shot.y = target.y;
      }
      if (this.gameTime < shot.hitAt) continue;
      shot.landed = true;
      this.emit('guard-hit', { shot, bug: target?.state === 'alive' ? target : null });
      if (target?.state === 'alive') this.damageBug(target, 'guard', COMPUTER_GUARD.damage);
      if (this.status !== 'running') return;
    }
  }

  // 지속 피해: 화상(방화벽에 맞은 뒤 몇 초) + 끈끈이 웅덩이(위에 있는 지상 적 모두).
  // 웅덩이에 처음 발을 디디면 밟음 피해를 한 번 바로 준다(맞음 알림 → 번쩍). 웅덩이는 시간이 지나면 마른다. O(적 × 웅덩이)
  applyLingeringDamage(frameSeconds) {
    this.puddles = this.puddles.filter(puddle => this.gameTime < puddle.until);
    // 컴퓨터 자동 복구(Lv.3)
    const regen = this.computerStats().regen + this.mods.regen;
    if (regen > 0 && this.health > 0) this.health = Math.min(this.maxHealth, this.health + regen * frameSeconds);
    for (const bug of this.bugs) {
      if (bug.state !== 'alive') continue;
      let damage = 0;
      if (this.gameTime < (bug.burnUntil ?? 0)) damage += (bug.burnDps ?? 0) * frameSeconds;
      const under = this.activePuddlesUnder(bug);
      bug.steppedPuddles ??= new Set();
      for (const puddle of under) {
        damage += puddle.dps * frameSeconds;
        if (!bug.steppedPuddles.has(puddle.id)) {
          bug.steppedPuddles.add(puddle.id);
          this.emit('honey-step', { bug, puddle });
          this.damageBug(bug, 'honey', puddle.stepDamage ?? 0);
          if (bug.state !== 'alive' || this.status !== 'running') break;
        }
      }
      if (bug.state === 'alive' && damage > 0) this.damageBug(bug, 'dot', damage);
    }
  }

  // 이 적이 밟고 있는(이미 떨어진) 웅덩이들. 공중 적은 안 밟는다
  activePuddlesUnder(bug) {
    if (bug.air || !this.puddles?.length) return [];
    return this.puddles.filter(puddle => this.gameTime >= puddle.activeAt && Math.hypot((bug.x - puddle.x) / 0.6, bug.y - puddle.y) <= puddle.radius);
  }

  slowFactor(bug) {
    let factor = 1;
    if (this.gameTime < (bug.jamUntil ?? 0)) factor = Math.min(factor, bug.jamSlow ?? 1);
    for (const puddle of this.activePuddlesUnder(bug)) factor = Math.min(factor, puddle.slow);
    for (const tower of this.towers) {
      const config = TOWER_TYPES[tower.type];
      if (config.slow < 1 && !bug.air && this.gameTime >= (tower.lockedUntil ?? 0) && this.inRange(tower, bug)) factor = Math.min(factor, this.statsOf(tower).slow);
    }
    return factor;
  }

  // 타워가 이 공격을 맞힐 수 있나: 지상 타워는 지상만, 요격포는 공중만. 잠긴 타워는 못 쏜다
  // 노리는 대상: 'ground'(땅만) · 'air'(공중만) · 'all'(둘 다)
  canTarget(tower, bug) {
    const targets = TOWER_TYPES[tower.type].targets;
    if (targets === 'all') return true;
    return (targets === 'air') === Boolean(bug.air);
  }

  // 표적 우선순위: 컴퓨터에 가까울수록 높고, 요격포(공중·지상 모두)는 공중 적을 먼저 노린다
  targetPriority(tower, bug) {
    const airFirst = TOWER_TYPES[tower.type].targets === 'all' && bug.air ? 1 : 0;
    return airFirst + bug.progress;
  }

  // 카드 효과까지 넣은 타워 능력치(level을 주면 그 레벨 기준). O(1)
  statsOf(tower, level = tower.level) {
    // 한 프레임 안에서 같은 타워·레벨은 한 번만 계산(적 수 × 타워 수만큼 불려서 객체를 매번 만들면 GC가 잦다)
    const cacheKey = tower.id != null && level === tower.level ? `${tower.id}:${level}` : null;
    if (cacheKey) {
      const cached = this.statsCache?.get(cacheKey);
      if (cached) return cached;
    }
    const stats = this.computeStats(tower, level);
    if (cacheKey) (this.statsCache ??= new Map()).set(cacheKey, stats);
    return stats;
  }

  computeStats(tower, level) {
    const base = towerStats(tower.type, level);
    const mods = this.mods;
    const typeDamage = mods.typeDamage[tower.type] ?? 1;
    return {
      ...base,
      range: base.range + mods.towerRange,
      cooldown: base.cooldown * mods.towerCooldown,
      damage: base.damage * mods.towerDamage * typeDamage,
      shots: base.shots + (mods.typeShots[tower.type] ?? 0),
      burn: base.burn ? { seconds: base.burn.seconds, dps: base.burn.dps * mods.burn * mods.towerDamage * typeDamage } : null,
      puddle: base.puddle ? { ...base.puddle, seconds: base.puddle.seconds * mods.puddleSeconds } : null,
      splash: base.splash * mods.splash
    };
  }

  // 치명타 카드: 확률로 피해 2배
  critical(amount) {
    return this.mods.critChance > 0 && this.random() < this.mods.critChance ? amount * 2 : amount;
  }

  inRange(tower, bug) {
    const range = this.statsOf(tower).range;
    return Math.hypot(tower.x - bug.x, tower.y - bug.y) <= range;
  }

  moveBugs(frameSeconds) {
    const queued = this.queuedBehindGuardian();
    for (const bug of this.bugs) {
      if (bug.state !== 'alive') continue;
      if (queued.has(bug.id)) continue;
      const type = BUG_TYPES[bug.type];
      const rage = bug.phase === 2 ? type.phaseTwo.speedFactor : 1;
      // 브레이크포인트: 웨이브마다 두 번, 지상 적이 길의 45%를 넘으면 모든 적을 waveFreeze초 멈춘다(타워는 계속 쏜다).
      // 보스 웨이브에서는 한 번을 보스 몫으로 남겨 둔다
      if (this.mods.waveFreeze > 0 && !bug.air && bug.progress >= DEFENSE_RULES.freezeTrigger && this.gameTime >= (this.freezeUntil ?? 0)) {
        const boss = Boolean(BUG_TYPES[bug.type].boss);
        const reserved = DEFENSE_RULES.bossWaves[this.wave] && !this.bossFreezeUsed && !boss ? 1 : 0;
        if ((this.freezeUsed ?? 0) < DEFENSE_RULES.freezesPerWave - reserved) {
          this.freezeUsed = (this.freezeUsed ?? 0) + 1;
          if (boss) this.bossFreezeUsed = true;
          this.freezeUntil = this.gameTime + this.mods.waveFreeze;
          // 멈춘 동안 새 적도 나오지 않게 미룬다(풀릴 때 한꺼번에 몰려오지 않도록)
          this.nextSpawnAt = Math.max(this.nextSpawnAt ?? 0, this.gameTime) + this.mods.waveFreeze;
          this.emit('breakpoint', { seconds: this.mods.waveFreeze });
        }
      }
      const stunned = this.gameTime < bug.shieldUntil || this.gameTime < (this.freezeUntil ?? 0) ? 0 : 1;
      const distance = bug.air ? Math.max(0.2, Math.hypot(DEFENSE_COMPUTER.x - bug.origin.x, DEFENSE_COMPUTER.y - bug.origin.y)) : 1;
      const tierSpeed = ENEMY_TIERS[bug.tier ?? 1].speed;
      bug.progress += type.speed * tierSpeed * this.mods.enemySpeed * this.difficulty.speed * this.slowFactor(bug) * rage * stunned * frameSeconds / distance * (bug.air ? 0.9 : 1);
      const point = bug.air
        ? { x: bug.origin.x + (DEFENSE_COMPUTER.x - bug.origin.x) * Math.min(1, bug.progress), y: bug.origin.y + (DEFENSE_COMPUTER.y - 0.1 - bug.origin.y) * Math.min(1, bug.progress) }
        : this.path.pointAt(bug.progress);
      bug.x = point.x;
      bug.y = point.y;
      if (bug.progress >= 1) this.breach(bug);
      if (this.status !== 'running') return;
    }
  }

  // 버그가 컴퓨터에 닿음: 체력이 깎이고 그 버그는 사라진다(처치는 아님, 웨이브 진행에는 센다)
  breach(bug) {
    const damage = BUG_TYPES[bug.type].damage;
    bug.state = 'breached';
    bug.resolvedAt = this.gameTime;
    this.waveKilled++;
    // 방화 셔터: 웨이브마다 첫 공격(들)은 막는다
    if ((this.shutterUsed ?? 0) < this.mods.shutters) {
      this.shutterUsed = (this.shutterUsed ?? 0) + 1;
      this.emit('shutter-block', { bug });
      return;
    }
    this.waveTookDamage = true;
    const wasDanger = this.isDanger();
    this.health = Math.max(0, this.health - damage);
    if (!this.mods.comboShield) {
      if (this.combo >= 5) this.emit('combo-lost', { combo: this.combo });
      this.combo = 0;
    }
    this.emit('damage', { bug, damage, health: this.health, lives: this.health > 0 ? 1 : 0 });
    // 역해킹: 컴퓨터를 친 순간 가까운 적 둘에게 되갚는다
    if (this.mods.counterHack > 0 && this.health > 0) {
      const targets = this.bugs.filter(other => other.state === 'alive' && other.hp > 0)
        .sort((a, b) => Math.hypot(a.x - DEFENSE_COMPUTER.x, a.y - DEFENSE_COMPUTER.y) - Math.hypot(b.x - DEFENSE_COMPUTER.x, b.y - DEFENSE_COMPUTER.y))
        .slice(0, 2);
      this.emit('counter-hack', { targets });
      for (const target of targets) this.damageBug(target, 'counter', 2 * this.mods.counterHack);
      if (this.status !== 'running') return;
    }
    if (!wasDanger && this.isDanger()) this.emit('danger', { health: this.health });
    if (this.health <= 0 && this.mods.backups > 0) {
      // 백업 서버 카드: 한 번 절반 체력으로 되살아난다
      this.mods.backups--;
      this.health = Math.round(this.maxHealth * 0.5);
      this.emit('backup-restore', { health: this.health });
      return;
    }
    if (this.health <= 0) {
      this.outcome = 'breached';
      this.finish();
    }
  }

  // 타워: 쿨다운이 끝나면 사거리 안에서 컴퓨터에 가장 가까운 버그를 1 피해
  fireTowers() {
    for (const tower of this.towers) {
      if (this.gameTime < tower.readyAt || this.gameTime < (tower.lockedUntil ?? 0)) continue;
      const stats = this.statsOf(tower);
      const targets = this.bugs
        .filter(bug => bug.state === 'alive' && bug.hp > 0 && this.canTarget(tower, bug) && this.inRange(tower, bug))
        .sort((first, second) => this.targetPriority(tower, second) - this.targetPriority(tower, first))
        .slice(0, stats.shots);
      if (!targets.length) continue;
      tower.readyAt = this.gameTime + stats.cooldown;
      for (const [index, target] of targets.entries()) {
        if (!(stats.beam > 0)) this.towerShots.push({ towerId: tower.id, fromX: tower.x, fromY: tower.y, bugId: target.id, x: target.x, y: target.y, at: this.gameTime, type: tower.type, level: tower.level, barrel: index });
        if (stats.beam > 0) {
          this.fireBeam(tower, target, stats);
          if (this.status !== 'running') return;
          continue;
        }
        this.emit('tower-shot', { tower, bug: target });
        if (stats.puddle) {
          // 허니팟: 표적 발밑(길 위)에 끈끈이를 던진다. 0.35초 날아가 떨어진 뒤부터 효과
          const puddle = { id: this.nextId++, towerId: tower.id, x: target.x, y: target.y, radius: stats.puddle.radius, slow: stats.puddle.slow, dps: stats.puddle.dps, stepDamage: stats.puddle.stepDamage, activeAt: this.gameTime + 0.35, until: this.gameTime + 0.35 + stats.puddle.seconds, level: tower.level };
          this.puddles.push(puddle);
          this.emit('puddle', { tower, puddle });
          continue;
        }
        if (stats.burn) {
          const stillBurning = this.gameTime < (target.burnUntil ?? 0);
          target.burnDps = Math.max(stillBurning ? target.burnDps ?? 0 : 0, stats.burn.dps);
          target.burnUntil = this.gameTime + stats.burn.seconds;
        }
        if (stats.splash > 0) {
          // EMP: 떨어진 곳 반경 안의 (이 타워가 맞힐 수 있는) 적 모두에게 같은 피해
          const center = { x: target.x, y: target.y };
          // 지상 적은 전부 피해, 공중 드론은 아래(교란)에서 따로 처리
          const hits = this.bugs.filter(bug => bug.state === 'alive' && !bug.air && Math.hypot((bug.x - center.x) / 0.6, bug.y - center.y) <= stats.splash);
          // 반경 안의 공중 드론: 전자기 교란으로 몇 초 동안 느려지고, 피해는 지상의 절반
          const airJam = TOWER_TYPES[tower.type].airJam;
          const jammed = airJam ? this.bugs.filter(bug => bug.state === 'alive' && bug.air && Math.hypot((bug.x - center.x) / 0.6, bug.y - center.y) <= stats.splash) : [];
          for (const bug of jammed) {
            bug.jamUntil = this.gameTime + airJam.seconds;
            bug.jamSlow = airJam.slow;
            this.emit('air-jammed', { bug, seconds: airJam.seconds });
          }
          this.emit('splash', { tower, x: center.x, y: center.y, radius: stats.splash, hits: hits.length, jammed: jammed.length });
          for (const bug of hits) {
            this.damageBug(bug, 'tower', this.critical(stats.damage));
            if (this.status !== 'running') return;
          }
          for (const bug of jammed) {
            this.damageBug(bug, 'tower', stats.damage * airJam.damageFactor);
            if (this.status !== 'running') return;
          }
          continue;
        }
        if (stats.damage > 0) this.damageBug(target, 'tower', this.critical(stats.damage));
        if (this.status !== 'running') return;
      }
    }
  }

  // 관통 레이저: 타워에서 표적 쪽으로 사거리 끝까지 선분을 긋고, 선분까지 거리가 광선 폭 안인 지상 적을 모두 맞힌다.
  // 표적은 늘 맞는다. O(적 수)
  fireBeam(tower, target, stats) {
    const deltaX = target.x - tower.x;
    const deltaY = target.y - tower.y;
    const length = Math.hypot(deltaX, deltaY) || 1;
    const directionX = deltaX / length;
    const directionY = deltaY / length;
    const end = { x: tower.x + directionX * stats.range, y: tower.y + directionY * stats.range };
    const hits = this.bugs.filter(bug => {
      if (bug.state !== 'alive' || bug.hp <= 0 || !this.canTarget(tower, bug)) return false;
      if (bug === target) return true;
      const along = (bug.x - tower.x) * directionX + (bug.y - tower.y) * directionY;
      if (along < 0 || along > stats.range) return false;
      const across = Math.abs((bug.x - tower.x) * directionY - (bug.y - tower.y) * directionX);
      return across <= stats.beam;
    });
    this.towerShots.push({ towerId: tower.id, fromX: tower.x, fromY: tower.y, x: end.x, y: end.y, at: this.gameTime, type: tower.type, level: tower.level, barrel: 0, beam: stats.beam, hits: hits.length });
    this.emit('tower-shot', { tower, bug: target });
    this.emit('pierce', { tower, hits: hits.length, from: { x: tower.x, y: tower.y }, to: end });
    for (const bug of hits) {
      this.damageBug(bug, 'tower', this.critical(stats.damage));
      if (this.status !== 'running') return;
    }
  }

  // 피해 1. 0이 되면 처치(코인·점수). 보스는 체력이 기준 아래로 내려가면 2페이즈(잠깐 무적)
  // amount: 기본 1. 지속 피해(source 'dot')는 매 프레임 소수로 들어오므로 맞음·막힘 알림을 내지 않는다
  damageBug(bug, source, amount = 1) {
    if (bug.state !== 'alive') return;
    if (this.gameTime < bug.shieldUntil) {
      if (source !== 'dot') this.emit('bug-blocked', { bug });
      return;
    }
    if (BUG_TYPES[bug.type].boss) amount *= this.mods.bossDamage;
    if (bug.air && source !== 'dot') amount *= this.mods.airDamage;
    // 브레이크포인트로 멈춘 적은 피해를 더 받는다(디버거에 걸린 프로세스)
    if (this.gameTime < (this.freezeUntil ?? 0)) amount *= DEFENSE_RULES.frozenDamage;
    bug.hp -= amount;
    if (bug.hp < 1e-6) bug.hp = 0;
    // 가비지 컬렉터: 체력이 기준 아래로 떨어진 졸개는 바로 처치
    if (bug.hp > 0 && this.mods.executeBelow > 0 && !BUG_TYPES[bug.type].boss && bug.hp <= bug.maxHp * this.mods.executeBelow) {
      bug.hp = 0;
      this.emit('execute', { bug });
    }
    const phaseTwo = BUG_TYPES[bug.type].phaseTwo;
    if (phaseTwo && bug.phase === 1 && bug.hp > 0 && bug.hp <= bug.maxHp * phaseTwo.at) {
      bug.phase = 2;
      bug.shieldUntil = this.gameTime + DEFENSE_RULES.phaseShieldSeconds;
      bug.nextSummonAt = this.gameTime + DEFENSE_RULES.phaseShieldSeconds;
      bug.nextLockAt = this.gameTime + DEFENSE_RULES.phaseShieldSeconds + 1;
      this.emit('boss-phase', { bug, label: phaseTwo.label });
      return;
    }
    if (bug.hp > 0) {
      if (source !== 'dot') this.emit('bug-hit', { bug, source, amount });
      return;
    }
    const type = BUG_TYPES[bug.type];
    bug.state = 'dead';
    bug.resolvedAt = this.gameTime;
    this.kills[bug.type]++;
    this.waveKilled++;
    this.score += Math.round(type.bounty * this.mods.scoreBonus);
    this.gainCoins(type.towerCoins * ENEMY_TIERS[bug.tier ?? 1].coins * this.mods.killCoins, 'tower');
    this.emit('bug-kill', { bug, source, combo: this.combo });
    this.onKillCards(bug);
  }

  // 처치 때 터지는 카드 효과: 연쇄 폭발(주변 지상 적 피해), 화상 전염(가장 가까운 적에게 불), 냉각 파동(주변 감속).
  // 연쇄 폭발이 또 처치를 부르면 거기서도 터지지만, 한 번에 한 겹만(재귀 깊이 1)
  onKillCards(bug) {
    const near = radius => this.bugs.filter(other => other.state === 'alive' && other !== bug && !other.air && Math.hypot((other.x - bug.x) / 0.6, other.y - bug.y) <= radius);
    if (this.mods.burnSpread && this.gameTime < (bug.burnUntil ?? 0)) {
      const next = near(0.12).sort((a, b) => Math.hypot(a.x - bug.x, a.y - bug.y) - Math.hypot(b.x - bug.x, b.y - bug.y))[0];
      if (next) {
        next.burnDps = Math.max(next.burnDps ?? 0, bug.burnDps ?? 0);
        next.burnUntil = Math.max(next.burnUntil ?? 0, bug.burnUntil);
        this.emit('burn-spread', { from: bug, to: next });
      }
    }
    if (this.mods.killChill > 0) {
      for (const other of near(0.09)) {
        other.jamUntil = this.gameTime + 1.5 * this.mods.killChill;
        other.jamSlow = Math.min(other.jamSlow ?? 1, 0.6);
      }
    }
    if (this.mods.killBlast > 0 && !bug.air && !this.blasting) {
      const targets = near(0.07);
      this.emit('kill-blast', { bug, x: bug.x, y: bug.y, hits: targets.length });
      this.blasting = true;
      for (const other of targets) {
        this.damageBug(other, 'blast', this.mods.killBlast);
        if (this.status !== 'running') break;
      }
      this.blasting = false;
    }
  }

  // 2페이즈 보스 기술: 졸개 소환(웨이브 수에 더한다), 가장 가까운 타워를 잠깐 잠금(암호화)
  runBossSkills() {
    for (const bug of this.bugs) {
      if (bug.state !== 'alive' || bug.phase !== 2) continue;
      const skill = BUG_TYPES[bug.type].phaseTwo;
      if (this.gameTime >= bug.nextSummonAt) {
        bug.nextSummonAt = this.gameTime + skill.every;
        const minions = [];
        const summonCount = Math.max(1, Math.round(skill.summonCount * this.mods.summonFactor));
        for (let index = 0; index < summonCount; index++) {
          const offset = (index - (summonCount - 1) / 2) * 0.06;
          const minion = this.spawnBug(skill.summon, BUG_TYPES[skill.summon].air
            ? { x: Math.max(0.05, Math.min(0.95, bug.x + offset)), y: Math.max(0, bug.y - 0.05) }
            : { progress: bug.progress - 0.02 * (index + 1) });
          minions.push(minion);
        }
        this.summoned += minions.length;
        this.waveTotal += minions.length;
        this.emit('boss-summon', { bug, minions });
      }
      if (this.gameTime >= bug.nextLockAt && this.towers.length && !this.mods.lockImmune) {
        bug.nextLockAt = this.gameTime + skill.lockEvery;
        const tower = this.towers
          .filter(entry => this.gameTime >= (entry.lockedUntil ?? 0))
          .sort((first, second) => Math.hypot(first.x - bug.x, first.y - bug.y) - Math.hypot(second.x - bug.x, second.y - bug.y))[0];
        if (tower) {
          tower.lockedUntil = this.gameTime + skill.lockSeconds;
          this.emit('tower-locked', { tower, bug, seconds: skill.lockSeconds });
        }
      }
    }
  }

  gainCoins(amount, reason) {
    const coins = Math.max(0, Math.round(amount));
    if (!coins) return 0;
    this.coins += coins;
    this.coinsEarned += coins;
    this.emit('coins', { amount: coins, reason, total: this.coins });
    return coins;
  }

  // 웨이브 끝: 다 내보냈고 살아 있는 버그가 없으면 보너스 코인·점수, 마지막 웨이브면 승리
  checkWaveClear() {
    if (this.phase !== 'spawning' || this.waveSpawned < this.waveTotal) return;
    if (this.bugs.some(bug => bug.state === 'alive')) return;
    this.wavesCleared = this.wave;
    if (!this.waveTookDamage) this.noDamageWaves++;
    const bonus = this.gainCoins(waveBonusCoins(this.wave, this.waveTookDamage) * this.mods.waveBonus, 'wave');
    if (this.mods.interest > 0) this.gainCoins(Math.min(120, this.coins * this.mods.interest), 'interest');
    this.score += Math.round(DEFENSE_RULES.waveScore * this.wave * this.mods.scoreBonus);
    this.emit('wave-clear', { wave: this.wave, bonus, perfect: !this.waveTookDamage });
    if (this.wave >= DEFENSE_RULES.waves) {
      this.outcome = 'cleared';
      this.phase = 'won';
      this.winAt = this.gameTime + DEFENSE_RULES.winPauseSeconds;
      this.clearBuffer();
      this.emit('goal', { waves: this.wavesCleared });
      return;
    }
    if (this.cardsEnabled && this.wave % CARD_RULES.every === 0) {
      this.openDraft();
      return;
    }
    this.phase = 'break';
    this.phaseUntil = this.gameTime + DEFENSE_RULES.breakSeconds + this.mods.extraBreak;
  }

  // ---------- 강화 카드 ----------
  // 카드 고르기 시작: 웨이브 사이에 멈추고 CARD_RULES.choices장을 보여 준다(고를 때까지 다음 웨이브 안 옴, 낱말 수입도 멈춤)
  openDraft() {
    const hand = drawCards(this.cards, this.random, CARD_RULES.choices + this.mods.extraChoices, this.mods.luck);
    if (!hand.length) {
      this.phase = 'break';
      this.phaseUntil = this.gameTime + DEFENSE_RULES.breakSeconds + this.mods.extraBreak;
      return;
    }
    if (this.buildMode) this.cancelBuild('draft', { silent: true });
    this.clearBuffer();
    this.phase = 'draft';
    this.phaseUntil = Infinity;
    this.draft = { wave: this.wave, hand };
    this.emit('draft', { wave: this.wave, hand });
  }

  // index번째 카드 고르기(0부터). 효과를 적용하고 쉬는 시간으로 넘어간다
  chooseCard(index) {
    if (this.phase !== 'draft' || !this.draft) return false;
    const card = cardById(this.draft.hand[index]);
    if (!card) return false;
    card.apply?.(this.mods);
    this.statsCache?.clear();
    this.draftLog.push({ wave: this.draft.wave ?? this.wave, hand: [...this.draft.hand], pick: card.id });
    this.cards.push(card.id);
    this.draft = null;
    this.phase = 'break';
    this.phaseUntil = this.gameTime + DEFENSE_RULES.breakSeconds + this.mods.extraBreak;
    this.emit('card-picked', { card: card.id, rarity: card.rarity, index, cards: [...this.cards] });
    // 즉시 효과는 쉬는 시간으로 넘긴 뒤에: 타워 고르기 카드(집중 핫픽스)는 여기서 phase를 'tower-pick'으로 바꾼다
    card.instant?.(this);
    this.statsCache?.clear();
    return true;
  }

  // ---------- 집중 핫픽스: 타워 고르기 ----------
  // 강화할 수 있는(최고 레벨이 아닌, 이번에 아직 안 고른) 타워들. 화면 번호(1~9)도 이 순서. O(타워 수)
  towerPickCandidates() {
    const picked = this.towerPick?.picked ?? [];
    return this.towers.filter(tower => tower.level < DEFENSE_RULES.maxTowerLevel && !picked.includes(tower.id));
  }

  // 고르기 시작: picks개를 고를 때까지 다음 웨이브가 오지 않고 낱말 입력도 멈춘다.
  // 고를 타워가 모자라면 모자란 수만큼 코인 200으로 바꿔 준다(타워가 하나도 없으면 바로 코인)
  beginTowerPick({ picks = 2, levels = 2 } = {}) {
    const safePicks = Math.max(1, Math.floor(picks) || 1);
    const available = this.towerPickCandidates().length;
    const missing = Math.max(0, safePicks - available);
    if (missing) this.gainCoins(TOWER_PICK_COMPENSATION * missing, 'card');
    if (!available) return false;
    if (this.buildMode) this.cancelBuild('draft', { silent: true });
    this.clearBuffer();
    this.towerPick = { remaining: safePicks - missing, levels: Math.max(1, Math.floor(levels) || 1), picked: [] };
    this.phase = 'tower-pick';
    this.phaseUntil = Infinity;
    this.emit('tower-pick', { remaining: this.towerPick.remaining, levels: this.towerPick.levels });
    return true;
  }

  // 타워 하나 고르기: levels단계 공짜 강화(최고 레벨에서 멈춘다). 다 고르면 쉬는 시간으로
  pickTower(tower) {
    const pick = this.towerPick;
    if (this.phase !== 'tower-pick' || !pick) return false;
    if (!tower || !this.towerPickCandidates().includes(tower)) {
      this.emit('tower-pick-denied', { tower: tower ?? null });
      return false;
    }
    tower.level = Math.min(DEFENSE_RULES.maxTowerLevel, tower.level + pick.levels);
    tower.upgradedAt = this.gameTime;
    pick.picked.push(tower.id);
    pick.remaining--;
    this.statsCache?.clear();
    this.emit('tower-upgraded', { tower, price: 0, stats: this.statsOf(tower), perk: tower.level >= DEFENSE_RULES.maxTowerLevel ? TOWER_MAX_PERKS[tower.type] : null, hotfix: true });
    if (pick.remaining <= 0 || !this.towerPickCandidates().length) this.finishTowerPick();
    return true;
  }

  // 고르기 끝(남은 몫이 있으면 코인으로): 쉬는 시간으로 넘어간다
  finishTowerPick() {
    const left = Math.max(0, this.towerPick?.remaining ?? 0);
    if (left) this.gainCoins(TOWER_PICK_COMPENSATION * left, 'card');
    this.towerPick = null;
    this.phase = 'break';
    this.phaseUntil = this.gameTime + DEFENSE_RULES.breakSeconds + this.mods.extraBreak;
    this.emit('tower-pick-done', {});
  }

  healComputer(amount) {
    this.health = Math.min(this.maxHealth, this.health + Math.max(0, amount));
  }

  raiseMaxHealth(amount) {
    this.maxHealth += Math.max(0, amount);
    this.healComputer(amount);
  }

  maxTowers() {
    return DEFENSE_RULES.maxTowers + this.mods.extraTowers;
  }

  // 조기 출동 카드: 컴퓨터 레벨과 상관없이 가디언 봇을 지금 보낸다(능력치는 첫 출동 단계)
  deployGuardianEarly() {
    if (!this.guardian) this.spawnGuardian();
  }

  // 루트 권한 카드: 컴퓨터 강화 1단계 공짜(이미 최고면 코인 300)
  freeComputerUpgrade() {
    const info = this.computerUpgradeInfo();
    if (info.maxed) return this.gainCoins(300, 'card');
    this.coins += info.price;
    return this.upgradeComputer();
  }

  // ---------- 낱말 줄(수입) ----------
  // 미리 보여 줄 낱말을 채운다. 바로 앞 낱말과 같은 낱말은 피한다
  refillStream() {
    while (this.stream.length < DEFENSE_RULES.streamLength) {
      const previous = this.stream.at(-1)?.token.text;
      let token = this.drawWeightedToken();
      for (let attempt = 0; attempt < 5 && token.text === previous; attempt++) token = this.drawWeightedToken();
      this.stream.push({ id: this.nextId++, kind: 'word', token });
    }
  }

  // 낱말 하나를 다 치면: 투사체 없이 코인(콤보·웨이브 배율), 다음 낱말이 올라온다
  onFire(target, projectile) {
    this.projectiles = this.projectiles.filter(entry => entry !== projectile);
    const jackpot = this.mods.jackpot > 0 && this.random() < this.mods.jackpot;
    const coins = this.gainCoins(wordCoins(target.token.text.length, this.wave, Math.floor(this.combo * this.mods.comboBoost)) * this.mods.wordCoins * (jackpot ? 8 : 1), 'word');
    if (jackpot) this.emit('jackpot', { coins });
    this.wordsTyped++;
    this.stream = this.stream.filter(word => word.id !== target.id);
    this.refillStream();
    this.emit('word-done', { word: target, coins, combo: this.combo });
  }

  // 상점 단축키(1~4)와 설치 모드 숫자(1~5 추천 자리), Esc 취소. 처리했으면 true
  hotkey(key) {
    if (this.status !== 'running') return false;
    if (key === 'Escape' && this.buildMode) {
      this.cancelBuild('escape');
      return true;
    }
    if (!/^[1-9]$/.test(key)) return false;
    if (this.phase === 'draft') return this.chooseCard(Number(key) - 1);
    if (this.phase === 'tower-pick') return this.pickTower(this.towerPickCandidates()[Number(key) - 1]);
    if (this.buildMode) {
      const spot = this.spots[Number(key) - 1];
      if (spot) this.placeAtSpot(spot);
      return Boolean(spot);
    }
    const item = this.shop.find(entry => entry.hotkey === key);
    if (!item) return false;
    this.selectShopItem(item.item);
    return true;
  }

  // ---------- 설치 ----------
  // 이 점에 새 타워를 세울 수 있나: 들판 안, 길·컴퓨터 둘레가 아니고 다른 타워와 겹치지 않음. 이유를 돌려준다. O(타워 + 구간)
  placementProblem(point) {
    const { margin, towerGap } = PLACEMENT;
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return 'outside';
    if (point.x < margin || point.x > 1 - margin || point.y < margin || point.y > 1 - margin) return 'outside';
    if (this.path.isOn(point)) return 'path';
    if (inComputerZone(point)) return 'computer';
    if (this.towers.some(tower => Math.hypot((tower.x - point.x) / towerGap.x, (tower.y - point.y) / towerGap.y) < 1)) return 'blocked';
    return null;
  }

  // 누른 점에 지을 수 있으면 그 점, 못 지으면 가장 가까운(누른 점에서 nudgeRadius 안) 빈자리. 없으면 point = null.
  // 동심원 6겹 × 16방향을 가까운 순서로 본다. O(96 × 타워 수)
  resolvePlacement(point) {
    const problem = this.placementProblem(point);
    if (!problem) return { point, problem: null, nudged: false };
    if (problem === 'outside' && !Number.isFinite(point?.x)) return { point: null, problem, nudged: false };
    const rings = 6, directions = 16;
    for (let ring = 1; ring <= rings; ring++) {
      const radius = PLACEMENT.nudgeRadius * ring / rings;
      let best = null;
      for (let index = 0; index < directions; index++) {
        const angle = index / directions * Math.PI * 2;
        const candidate = { x: point.x + Math.cos(angle) * radius * 0.6, y: point.y + Math.sin(angle) * radius };
        if (this.placementProblem(candidate)) continue;
        const distance = Math.hypot((candidate.x - point.x) / 0.6, candidate.y - point.y);
        if (!best || distance < best.distance) best = { candidate, distance };
      }
      if (best) return { point: best.candidate, problem, nudged: true };
    }
    return { point: null, problem, nudged: false };
  }

  canBuildNew() {
    return this.towers.length < this.maxTowers() && this.path.candidates.some(point => !this.placementProblem(point));
  }

  upgradableTowers(towerKey) {
    return this.towers.filter(tower => tower.type === towerKey && tower.level < DEFENSE_RULES.maxTowerLevel);
  }

  // 키보드 추천 자리: 길을 많이 덮는 후보부터, 서로 떨어지게 최대 suggestions개. O(후보 × 추천 수)
  suggestedSpots() {
    if (this.towers.length >= this.maxTowers()) return [];
    const chosen = [];
    for (const point of this.path.candidates) {
      if (chosen.length >= DEFENSE_RULES.suggestions) break;
      if (this.placementProblem(point)) continue;
      if (chosen.some(other => Math.hypot((other.x - point.x) / 0.16, (other.y - point.y) / 0.16) < 1)) continue;
      chosen.push(point);
    }
    return chosen;
  }

  // 새 타워면 기본가, 업그레이드면 기본가 × 1.5^레벨, 난이도 배율. tower가 null이면 새 타워
  priceAt(towerKey, tower) {
    const factor = DEFENSE_RULES.priceFactor[this.level] ?? 1;
    if (!tower && this.mods.freeBuilds > 0) return 0;
    const cardFactor = tower ? this.mods.upgradePrice : this.mods.buildPrice;
    return Math.round(TOWER_TYPES[towerKey].price * factor * cardFactor * 1.5 ** (tower ? tower.level : 0));
  }

  // 상점 낱말: 패치는 바로 수리, 타워는 설치 모드(추천 자리·같은 타워 위에 짧은 낱말, 화면을 눌러도 됨). 같은 타워를 다시 치면 취소
  selectShopItem(itemKey) {
    const item = SHOP_ITEMS[itemKey];
    if (!item) return { bought: false, reason: 'unknown' };
    const deny = (reason, price) => {
      this.emit('shop-denied', { item: itemKey, price, coins: this.coins, reason });
      return { bought: false, reason };
    };
    if (item.kind === 'repair') {
      const price = this.priceOf(itemKey);
      if (this.health >= this.maxHealth) return deny('full', price);
      if (this.coins < price) return deny('coins', price);
      this.coins -= price;
      this.health = Math.min(this.maxHealth, this.health + DEFENSE_RULES.repairAmount);
      this.emit('repair', { health: this.health, price });
      return { bought: true };
    }
    if (this.buildMode?.tower === item.tower) return this.cancelBuild('toggle');
    const canBuild = this.canBuildNew();
    const upgradable = this.upgradableTowers(item.tower);
    if (!canBuild && !upgradable.length) return deny('no-slot', Infinity);
    const cheapest = Math.min(canBuild ? this.priceAt(item.tower, null) : Infinity, ...upgradable.map(tower => this.priceAt(item.tower, tower)));
    if (this.coins < cheapest) return deny('coins', cheapest);
    this.cancelBuild('switch', { silent: true });
    this.buildMode = { tower: item.tower, upgrade: !canBuild, until: this.gameTime + DEFENSE_RULES.buildModeSeconds };
    const spots = [
      ...(canBuild ? this.suggestedSpots().map(point => ({ x: point.x, y: point.y, towerId: null })) : []),
      ...upgradable.map(tower => ({ x: tower.x, y: tower.y, towerId: tower.id }))
    ];
    this.spots = spots.map((spot, index) => ({ id: this.nextId++, kind: 'spot', ...spot, hotkey: String(index + 1) })).slice(0, 9);
    this.emit('build-mode', { tower: item.tower, upgrade: !canBuild, spots: this.spots.length });
    return { bought: false, buildMode: true };
  }

  cancelBuild(reason, { silent = false } = {}) {
    if (!this.buildMode) return { bought: false, reason: 'none' };
    this.buildMode = null;
    this.spots = [];
    if (!silent) this.emit('build-cancel', { reason });
    return { bought: false, reason };
  }

  // 자리 낱말을 쳤을 때
  placeAtSpot(spot) {
    if (spot.towerId != null) return this.upgradeTower(this.towers.find(tower => tower.id === spot.towerId));
    return this.placeAtPoint({ x: spot.x, y: spot.y });
  }

  // 화면을 누른 점(들판 좌표)에: 같은 종류 타워를 누르면 업그레이드, 빈 땅이면 새 타워, 길·컴퓨터·겹침이면 거절
  placeAtPoint(point) {
    const mode = this.buildMode;
    if (!mode) return { bought: false, reason: 'no-mode' };
    const touched = this.towers.find(tower => Math.hypot((tower.x - point.x) / PLACEMENT.towerGap.x, (tower.y - point.y) / PLACEMENT.towerGap.y) < 0.6) ?? null;
    // 같은 종류 타워를 누르면 강화, 다른 종류면 그 옆 빈자리로 밀어서 새로 짓는다
    if (touched?.type === mode.tower) return this.upgradeTower(touched);
    if (this.towers.length >= this.maxTowers()) return this.denyPlace('max-towers', point);
    const placement = this.resolvePlacement(point);
    if (!placement.point) return this.denyPlace(placement.problem, point);
    const price = this.priceAt(mode.tower, null);
    if (this.coins < price) return this.denyPlace('coins', point, price);
    this.coins -= price;
    if (price === 0 && this.mods.freeBuilds > 0) this.mods.freeBuilds--;
    this.cancelBuild('placed', { silent: true });
    const spot = placement.point;
    const tower = { id: this.nextId++, type: mode.tower, x: spot.x, y: spot.y, level: 1, readyAt: this.gameTime + 0.5, builtAt: this.gameTime, builtWave: this.wave, spent: price };
    this.towers.push(tower);
    this.towersBuilt++;
    this.emit('tower-built', { tower, price, nudged: placement.nudged });
    return { bought: true, tower, nudged: placement.nudged };
  }

  // 강화: 설치 모드(같은 타워 다시 누르기·번호 키)든, 그냥 타워를 눌러 고른 강화 카드든 같은 길로 온다. Lv.3이 끝
  upgradeTower(tower) {
    if (!tower || !this.towers.includes(tower)) return { bought: false, reason: 'no-tower' };
    if (tower.level >= DEFENSE_RULES.maxTowerLevel) return this.denyPlace('max-level', tower);
    const price = this.priceAt(tower.type, tower);
    if (this.coins < price) return this.denyPlace('coins', tower, price);
    this.coins -= price;
    this.cancelBuild('placed', { silent: true });
    tower.spent = (tower.spent ?? 0) + price;
    tower.level += 1;
    tower.upgradedAt = this.gameTime;
    this.emit('tower-upgraded', { tower, price, stats: towerStats(tower.type, tower.level), perk: tower.level >= DEFENSE_RULES.maxTowerLevel ? TOWER_MAX_PERKS[tower.type] : null });
    return { bought: true, tower };
  }

  // 누른 점에서 가장 가까운 타워(누름 반경 안). 없으면 null. O(타워 수)
  towerAt(point) {
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
    const { tapRadius } = PLACEMENT;
    let best = null;
    for (const tower of this.towers) {
      const distance = Math.hypot((tower.x - point.x) / tapRadius.x, (tower.y - point.y) / tapRadius.y);
      if (distance < 1 && (!best || distance < best.distance)) best = { tower, distance };
    }
    return best?.tower ?? null;
  }

  // 판매 환급액: 쓴 코인(설치 + 강화)의 70%, 이번 웨이브에 지은 타워는 100%(실수 되돌리기)
  sellValue(tower) {
    if (!tower) return 0;
    const ratio = tower.builtWave === this.wave ? 1 : Math.min(1, PLACEMENT.sellRefund + this.mods.sellRefund);
    return Math.floor((tower.spent ?? 0) * ratio);
  }

  // 타워 판매: 코인을 돌려받고 그 자리가 빈다
  sellTower(tower) {
    if (!tower || !this.towers.includes(tower)) return { sold: false, reason: 'no-tower' };
    const refund = this.sellValue(tower);
    this.towers = this.towers.filter(entry => entry !== tower);
    this.towerShots = this.towerShots.filter(shot => shot.towerId !== tower.id);
    this.coins += refund;
    this.emit('tower-sold', { tower, refund });
    return { sold: true, refund };
  }

  // 강화 카드에 보일 정보: 다음 레벨 능력치·가격·살 수 있는지. 최고 레벨이면 next = null
  upgradeInfo(tower) {
    if (!tower) return null;
    const maxed = tower.level >= DEFENSE_RULES.maxTowerLevel;
    const price = maxed ? null : this.priceAt(tower.type, tower);
    return {
      level: tower.level, maxed, price, affordable: !maxed && this.coins >= price,
      current: this.statsOf(tower),
      next: maxed ? null : this.statsOf(tower, tower.level + 1),
      perk: !maxed && tower.level + 1 >= DEFENSE_RULES.maxTowerLevel ? TOWER_MAX_PERKS[tower.type] : null
    };
  }

  // 놓을 수 없는 자리: 설치 모드는 그대로 두고(다시 고르면 됨) 이유만 알린다. 코인 부족이면 모드를 끝낸다
  denyPlace(reason, point, price = null) {
    if (reason === 'coins') this.cancelBuild('coins', { silent: true });
    this.emit('place-denied', { reason, x: point.x, y: point.y, price, coins: this.coins });
    return { bought: false, reason };
  }

  // 테스트·도구용: 상점 낱말을 고르고 첫 추천 자리(없으면 업그레이드 자리)에 바로 짓는다
  buy(itemKey, spotIndex = 0) {
    const result = this.selectShopItem(itemKey);
    if (!result.buildMode) return result;
    return this.placeAtSpot(this.spots[spotIndex] ?? this.spots[0]);
  }

  // 승리 연출 중에는 입력을 받지 않는다
  input(character, nowMs) {
    if (this.winAt != null) return { accepted: false, reason: 'finished' };
    if (this.phase === 'draft' || this.phase === 'tower-pick') return { accepted: false, reason: this.phase };
    return super.input(character, nowMs);
  }

  // ---------- 화면·요약 ----------
  snapshotExtras() {
    return {
      wave: this.wave,
      waves: DEFENSE_RULES.waves,
      phase: this.phase,
      bpm: this.bpm(),
      coins: this.coins,
      health: this.health,
      maxHealth: this.maxHealth,
      danger: this.isDanger(),
      lives: this.health > 0 ? 1 : 0,
      prices: Object.fromEntries(Object.keys(SHOP_ITEMS).map(key => [key, this.priceOf(key)])),
      waveKilled: this.waveKilled,
      waveTotal: this.waveTotal,
      boss: this.bugs.find(bug => bug.state === 'alive' && BUG_TYPES[bug.type].boss) ?? null,
      buildMode: this.buildMode ? { ...this.buildMode } : null,
      draft: this.draft ? { ...this.draft, hand: [...this.draft.hand] } : null,
      towerPick: this.towerPick ? { ...this.towerPick, picked: [...this.towerPick.picked] } : null,
      cards: [...this.cards],
      map: this.path.name
    };
  }

  summaryExtras() {
    return {
      wave: this.wave,
      wavesCleared: this.wavesCleared,
      waves: DEFENSE_RULES.waves,
      waveProgress: this.waveTotal ? Math.round(this.waveKilled / this.waveTotal * 1000) / 1000 : 0,
      outcome: this.outcome ?? 'breached',
      coinsEarned: this.coinsEarned,
      towersBuilt: this.towersBuilt,
      healthLeft: this.health,
      noDamageWaves: this.noDamageWaves,
      cards: [...this.cards],
      draftLog: this.draftLog.map(entry => ({ ...entry, hand: [...entry.hand] })),
      map: this.path.name,
      kills: { ...this.kills }
    };
  }
}
