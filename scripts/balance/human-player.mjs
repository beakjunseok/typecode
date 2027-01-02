// '평균적인 사람'처럼 컴퓨터 디펜스를 하는 봇. 수치 근거:
//  · 타자 속도: Dhakal 외(CHI 2018, 16.9만 명) 평균 51.6 WPM(표준편차 20.2), 하위 10% ≈ 26 WPM. 글자 간격(IKI)은 로그정규·최소 60ms
//  · 코드 글자 ×1.25(Edwards 외, ICER 2020: 코드가 21~27% 느림), 기호·대문자 ×1.75(추정)
//  · 오타 ≈ 3%(느린 사람 ≈ 6%), 알아채기까지 0~4글자, 첫 Backspace ≈ 0.47초(Crump & Logan 2013), 다음 Backspace ≈ 0.13초
//  · 새 낱말 첫 키까지 ≈ 0.6~0.9초(Crump & Logan 2010, Ostry 1983 등), 가끔(4%) 0.3~1초 멈칫(Roeser 외 로그정규 혼합)
//  · 마우스(KLM): 손 옮기기 0.5초 + 생각 1.35초(익숙한 반복은 0.4초) + 가리키기 ≈ 0.8초 + 클릭 0.1초, 끝나면 손 돌아오기 0.5초
//  · 운영(근거 약함 → 가정): 타워 3~5개까지 짓고 그 뒤 강화 55%·짓기 45%, 코인 10% 남김, 배치 25%는 최적이 아닌 자리,
//    판매는 드묾, 카드는 등급·화려함에 끌리는 소프트맥스
import { TOWER_TYPES } from '../../public/js/defense-engine.js';
import { cardById } from '../../public/js/defense-cards.js';
import { ITEM_RARITIES } from '../../public/js/item-rarity.js';

export const PROFILES = Object.freeze({
  average: Object.freeze({ wpm: 50, casual: false }),
  casual: Object.freeze({ wpm: 30, casual: true })
});

// 정규분포 하나(Box–Muller)
function gaussian(random) {
  const u = Math.max(1e-9, random()), v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// 로그정규(평균 mean, 로그 표준편차 sigma)
function lognormal(random, mean, sigma) {
  const median = mean / Math.exp((sigma * sigma) / 2);
  return median * Math.exp(sigma * gaussian(random));
}

// 사람 한 명 뽑기: Dhakal 분포(평균 51.6, 표준편차 20.2, 15~120으로 자름). 30 WPM 미만이면 느긋한 운영
export function samplePerson(random) {
  const wpm = Math.max(15, Math.min(120, 51.6 + 20.2 * gaussian(random)));
  return { wpm, casual: wpm < 30 };
}

// 실력에 따른 세부 수치(50 WPM을 기준으로 늘이거나 줄인다)
function traitsFor(person) {
  const slowness = 50 / person.wpm;
  return {
    letterSeconds: 12 / person.wpm,                       // 1 WPM = 분당 5글자 → 글자당 12/WPM 초
    sigma: person.casual ? 0.6 : 0.45,
    slip: Math.min(0.09, 0.03 * slowness ** 0.9),
    hesitation: person.casual ? 0.08 : 0.04,
    // 다음 낱말이 미리 보이는 게임(디펜스)은 읽어 두었다가 바로 이어 친다
    startLatency: (person.preview ? 0.25 : 0.75) * Math.sqrt(slowness),
    firstBackspace: 0.47 * Math.sqrt(slowness),
    nextBackspace: 0.13 * Math.sqrt(slowness),
    homing: person.casual ? 0.7 : 0.5,
    think: person.casual ? 2.2 : 1.35,
    thinkRepeat: person.casual ? 0.7 : 0.4,
    point: person.casual ? 1.0 : 0.8,
    click: person.casual ? 0.2 : 0.1,
    tokensBetweenChecks: person.casual ? [12, 20] : [5, 10],
    buffer: person.casual ? 0.3 : 0.1,
    upgradeShare: person.casual ? 0.35 : 0.55,
    offOptimal: person.casual ? 0.42 : 0.25,
    sellChance: person.casual ? 0.01 : 0.04,
    cardTemperature: person.casual ? 1.2 : 0.8,
    repairBelow: person.casual ? 0.3 : 0.4
  };
}

// 생각하며 두는 사람이 고르는 카드 순서(앞이 좋다)
const GOOD_CARDS = ['breakpoint', 'awaken', 'downgrade', 'root-access', 'crit', 'lag', 'hotfix', 'early-bot', 'backup', 'overclock', 'chain', 'gc', 'throttle', 'miner', 'freebie', 'refactor', 'antenna', 'selfheal', 'shutter'];
const cardValue = id => (GOOD_CARDS.includes(id) ? GOOD_CARDS.length - GOOD_CARDS.indexOf(id) : 0);

const SYMBOL = /[^a-z0-9]/;

// 디펜스가 아닌 게임(던지기·배터리 등)에서 칠 낱말 고르기: 엔진의 우선순위(가까운 것 먼저)대로
export const pickByPriority = engine => engine.targetables().slice().sort((first, second) => engine.targetPriority(first) - engine.targetPriority(second))[0] ?? null;

// options.pickTarget: 칠 대상 고르기(기본: 디펜스 낱말 줄 맨 앞), options.shop: 가게를 쓰는지(디펜스만)
export function createHumanPlayer(engine, person, random, { pickTarget = current => current.stream?.[0] ?? null, shop: usesShop = true } = {}) {
  const traits = traitsFor(person);
  const buildTarget = 3 + Math.floor(random() * 3);
  const state = {
    word: null, index: 0, nextAt: 0.5, typedSinceCheck: 0,
    checkEvery: traits.tokensBetweenChecks[0] + Math.floor(random() * (traits.tokensBetweenChecks[1] - traits.tokensBetweenChecks[0] + 1)),
    detectIn: -1, busyUntil: 0, plan: [], lastBreakChecked: -1, sawDrone: false
  };

  // 글자 하나 치는 데 걸리는 시간(로그정규, 최소 60ms). 기호·대문자는 더 느리고 가끔 멈칫한다
  const keyDelay = character => {
    const factor = SYMBOL.test(character) ? 1.75 : 1.25;
    let delay = Math.max(0.06, lognormal(random, traits.letterSeconds * factor, traits.sigma));
    if (random() < traits.hesitation) delay += 0.3 + random() * 0.7;
    return delay;
  };

  // 생각하며 두는 사람(person.plan): 정해 둔 순서대로 사고, 깎이면 바로 고치고, 코인을 남기지 않는다.
  // plan = { order: 타워 순서, towersFirst: 강화 전에 지을 개수, computerAt: 컴퓨터 3단계를 노리는 타워 수, repairAt: 수리를 시작할 깎인 체력 }
  const plannedAction = () => {
    const { order, towersFirst, computerAt, repairAt } = person.plan;
    const count = engine.towers.length;
    if (engine.maxHealth - engine.health >= repairAt && engine.coins >= engine.priceOf('patch')) return { kind: 'repair' };
    const computer = engine.computerUpgradeInfo();
    const wantComputer = !computer.maxed && ((count >= computerAt && engine.computerLevel < 3) || !engine.canBuildNew());
    if (wantComputer && engine.computerLevel < 3) return engine.coins >= computer.price ? { kind: 'computer' } : null;
    const upgrades = engine.towers.map(tower => ({ tower, info: engine.upgradeInfo(tower) })).filter(({ info }) => info?.price != null && !info.maxed)
      .sort((first, second) => first.info.price - second.info.price);
    const type = engine.canBuildNew() ? order[count % order.length] : null;
    if (upgrades.length && (count >= towersFirst || !type)) return engine.coins >= upgrades[0].info.price ? { kind: 'upgrade', tower: upgrades[0].tower } : null;
    if (type) return engine.coins >= engine.priceOf(type) ? { kind: 'build', type } : null;
    return wantComputer && engine.coins >= computer.price ? { kind: 'computer' } : null;
  };

  // 가게에서 할 일 고르기(한 번에 하나). 할 게 없으면 null
  const nextAction = () => {
    if (person.plan) return plannedAction();
    const usable = engine.coins * (1 - traits.buffer);
    if (engine.health < engine.maxHealth * traits.repairBelow && engine.coins >= engine.priceOf('patch')) return { kind: 'repair' };
    if (engine.towers.length && random() < traits.sellChance && engine.wave >= 8) {
      const weak = engine.towers.find(tower => tower.level === 1);
      if (weak) return { kind: 'sell', tower: weak };
    }
    const wantUpgrade = engine.towers.length >= buildTarget && (random() < traits.upgradeShare || !engine.canBuildNew());
    if (wantUpgrade) {
      const computer = engine.computerUpgradeInfo();
      if (engine.wave >= 4 && !computer.maxed && random() < 0.2 && usable >= computer.price) return { kind: 'computer' };
      const options = engine.towers.map(tower => ({ tower, info: engine.upgradeInfo(tower) })).filter(entry => entry.info?.price != null && !entry.info.maxed && usable >= entry.info.price);
      if (options.length) return { kind: 'upgrade', tower: options[Math.floor(random() * Math.min(3, options.length))].tower };
      return null;
    }
    if (!engine.canBuildNew()) return null;
    // 짓기: 드론을 봤는데 공중 타워가 없으면 공중 타워 쪽으로 기운다. 나머지는 손에 익은 순서 + 무작위
    const hasAir = engine.towers.some(tower => tower.type === 'emp' || tower.type === 'interceptor');
    const weights = { firewall: 1, antivirus: 1.4, emp: 1, interceptor: engine.wave >= 4 ? 1.2 : 0.3, honeypot: 0.8, railgun: 1 };
    if (state.sawDrone && !hasAir) { weights.emp *= 3; weights.interceptor *= 3; }
    const affordable = Object.keys(TOWER_TYPES).filter(type => usable >= engine.priceOf(type));
    if (!affordable.length) return null;
    let roll = random() * affordable.reduce((sum, type) => sum + (weights[type] ?? 1), 0);
    const type = affordable.find(candidate => (roll -= weights[candidate] ?? 1) < 0) ?? affordable[0];
    return { kind: 'build', type };
  };

  // 할 일 실행(엔진에 반영). 배치는 75%(느긋하면 58%) 추천 자리, 나머지는 덜 좋은 자리
  const perform = action => {
    if (action.kind === 'repair') engine.buy('patch');
    else if (action.kind === 'sell') engine.sellTower(action.tower);
    else if (action.kind === 'computer') engine.upgradeComputer();
    else if (action.kind === 'upgrade') engine.upgradeTower(action.tower);
    else if (action.kind === 'build') {
      const spots = engine.suggestedSpots();
      if (!spots.length || !engine.selectShopItem(action.type).buildMode) return;
      const spot = !person.plan && random() < traits.offOptimal && spots.length > 1 ? spots[1 + Math.floor(random() * Math.min(4, spots.length - 1))] : spots[0];
      const result = engine.placeAtPoint(spot);
      if (result?.bought === false) engine.cancelBuild('bot', { silent: true });
    }
  };

  // 가게 들르기: 할 일을 하나씩 정해 시간(손 옮기기·생각·가리키기·클릭)을 쓰고, 끝나면 손을 키보드로
  const shop = now => {
    let time = now + traits.homing;
    let first = true;
    for (let count = 0; count < 4; count++) {
      const action = nextAction();
      if (!action) break;
      time += (first ? traits.think : traits.thinkRepeat) + traits.point + traits.click + (action.kind === 'build' ? traits.point * 0.7 + traits.click : 0);
      first = false;
      state.plan.push({ at: time, action });
    }
    state.busyUntil = state.plan.length ? time + traits.homing : now;
  };

  // 카드 고르기: 등급 힘 + 화려함(영웅·전설 +0.5) + 상황(안 지은 타워 카드는 덜 끌림)을 소프트맥스로
  const chooseCard = hand => {
    if (person.plan) return hand.reduce((best, id, index) => (cardValue(id) > cardValue(hand[best]) ? index : best), 0);
    const built = new Set(engine.towers.map(tower => tower.type));
    const appeal = hand.map(id => {
      const card = cardById(id);
      let value = (ITEM_RARITIES[card.rarity]?.power ?? 1) + (card.rarity === 'epic' || card.rarity === 'legendary' ? 0.5 : 0);
      for (const type of Object.keys(TOWER_TYPES)) if (card.text.includes(TOWER_TYPES[type].label) && !built.has(type)) value *= 0.4;
      if (/회복|체력/.test(card.text) && engine.health > engine.maxHealth * 0.8) value *= 0.6;
      return Math.exp(Math.log(Math.max(0.05, value)) / traits.cardTemperature);
    });
    let roll = random() * appeal.reduce((sum, value) => sum + value, 0);
    for (let index = 0; index < hand.length; index++) if ((roll -= appeal[index]) < 0) return index;
    return hand.length - 1;
  };

  // 매 틱: 가게 일 처리 → (쉬는 시간·낱말 몇 개마다) 가게 들르기 → 타자
  const tick = now => {
    if (engine.bugs?.some(bug => bug.air)) state.sawDrone = true;
    while (state.plan.length && state.plan[0].at <= now) perform(state.plan.shift().action);
    if (now < state.busyUntil) return;
    const opening = person.plan && !state.opened;
    if (opening) state.opened = true;
    const breakTime = opening || engine.phase === 'break' && state.lastBreakChecked !== engine.wave;
    if (usesShop && (breakTime || state.typedSinceCheck >= state.checkEvery)) {
      if (breakTime) state.lastBreakChecked = engine.wave;
      state.typedSinceCheck = 0;
      shop(now);
      if (now < state.busyUntil) {
        state.nextAt = Math.max(state.nextAt, state.busyUntil);
        return;
      }
    }
    while (now >= state.nextAt) {
      const at = state.nextAt;
      // 이미 치던 대상이 있으면 그대로, 아니면 새로 고른다
      const locked = engine.targetId != null ? engine.findEntity(engine.targetId) : null;
      const target = locked ?? (state.word && state.wordId != null ? engine.findEntity(state.wordId) : null) ?? pickTarget(engine);
      if (!target || !target.token) { state.word = null; state.nextAt = at + 0.2; break; }
      if (state.word !== target.token.text || state.wordId !== target.id) {
        if (engine.typed.length) engine.clearInput(at * 1000);
        state.wordId = target.id;
        // 새 낱말: 보고 첫 키까지
        state.word = target.token.text;
        state.index = 0;
        state.detectIn = -1;
        state.nextAt = at + Math.max(person.preview ? 0.1 : 0.25, lognormal(random, traits.startLatency, 0.35));
        continue;
      }
      if (engine.wrongInBuffer > 0 && state.detectIn === 0) {
        // 틀린 걸 알아챔: Backspace(첫 번째는 느림)
        engine.backspace(at * 1000);
        const first = state.backspacing !== true;
        state.backspacing = engine.wrongInBuffer > 0;
        if (!state.backspacing) { state.detectIn = -1; state.index = engine.typed.length; }
        state.nextAt = at + (first ? traits.firstBackspace : traits.nextBackspace);
        continue;
      }
      const intended = state.word[state.index] ?? state.word[state.word.length - 1];
      const slip = random() < traits.slip;
      const character = slip ? (intended === 'a' ? 's' : 'a') : intended;
      engine.input(character, at * 1000);
      if (engine.wrongInBuffer > 0) {
        if (state.detectIn < 0) state.detectIn = Math.min(4, Math.floor(-Math.log(Math.max(1e-6, random())) * 1));
        else state.detectIn = Math.max(0, state.detectIn - 1);
        if (state.index + 1 >= state.word.length) state.detectIn = 0;
      }
      state.index++;
      // 지우지 않고 치다가 맞는 글자가 나와 이어졌으면 거기서부터 친다
      if (engine.wrongInBuffer === 0 && state.detectIn >= 0) {
        state.detectIn = -1;
        state.index = engine.typed.length;
      }
      state.nextAt = at + keyDelay(character);
      if (engine.typed.length === 0 && engine.wrongInBuffer === 0 && state.index >= 1) {
        state.word = null;
        state.typedSinceCheck++;
      }
    }
  };

  return { tick, chooseCard, person, traits };
}
