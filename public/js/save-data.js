// 계정에 저장하는 진행 상황(키보드·포인트·상점·기록)의 모양과 합치기 규칙. 서버와 브라우저가 같이 쓴다.
// 두 기기에서 따로 논 기록은 '마지막으로 맞춘 값(base)'을 기준으로 합친다: 모은 것은 합집합, 최고 기록은 높은 쪽, 쓰고 버는 값은 늘고 준 만큼 더한다.
import { normalizeGachaState } from './gacha.js';
import { normalizeProfile } from './skill-profile.js';

const MAX_BEST_ENTRIES = 2000;
const LAMPS = Object.freeze(['FAILED', 'ASSIST', 'EASY', 'CLEAR', 'HARD', 'FC', 'AP']);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isSafeKey = key => key.length <= 120 && !['__proto__', 'constructor', 'prototype'].includes(key);
const amount = value => (Number.isFinite(value) && value > 0 ? value : 0);

function safeEntries(raw) {
  return isObject(raw) ? Object.entries(raw).filter(([key]) => isSafeKey(key)).slice(0, MAX_BEST_ENTRIES) : [];
}

function normalizeSongRecord(raw) {
  if (!isObject(raw) || !Number.isFinite(raw.score)) return null;
  return {
    score: amount(raw.score),
    ...(typeof raw.rank === 'string' ? { rank: raw.rank.slice(0, 4) } : {}),
    ...(LAMPS.includes(raw.lamp) ? { lamp: raw.lamp } : {}),
    ...(['FC', 'AP'].includes(raw.mark) ? { mark: raw.mark } : {}),
    ...(Number.isFinite(raw.exRate) ? { exRate: raw.exRate } : {})
  };
}

// 저장된 값을 믿지 않고 모양을 바로잡는다. bests = { 'best:throw': 점수, 'best:code:python:stars': 타수, … }
export function normalizeSave(raw) {
  const source = isObject(raw) ? raw : {};
  return {
    gacha: normalizeGachaState(source.gacha),
    bests: Object.fromEntries(safeEntries(source.bests).filter(([key, value]) => key.startsWith('best:') && amount(value))),
    songs: Object.fromEntries(safeEntries(source.songs).map(([key, value]) => [key, normalizeSongRecord(value)]).filter(([, value]) => value)),
    skill: normalizeProfile(source.skill),
    batteryLadder: Math.floor(amount(source.batteryLadder))
  };
}

const union = (first, second) => [...new Set([...first, ...second])];
// 이 기기에서 바꿨으면 이 기기 값, 아니면 계정 값
const changedHere = (base, local, remote) => (JSON.stringify(local) !== JSON.stringify(base) ? local : remote);
const addChanges = (base, local, remote) => Math.max(0, remote + local - base);

function mergeGacha(base, local, remote) {
  const moreDraws = local.draws - base.draws >= remote.draws - base.draws ? local : remote;
  return normalizeGachaState({
    owned: union(remote.owned, local.owned),
    equipped: changedHere(base.equipped, local.equipped, remote.equipped),
    fragments: addChanges(base.fragments, local.fragments, remote.fragments),
    points: addChanges(base.points, local.points, remote.points),
    draws: addChanges(base.draws, local.draws, remote.draws),
    lastDrawDay: [local.lastDrawDay, remote.lastDrawDay].filter(Boolean).sort().at(-1) ?? null,
    pity: moreDraws.pity,
    firstClears: union(remote.firstClears, local.firstClears),
    shop: {
      goods: union(remote.shop.goods, local.shop.goods),
      theme: changedHere(base.shop.theme, local.shop.theme, remote.shop.theme),
      sound: changedHere(base.shop.sound, local.shop.sound, remote.shop.sound)
    }
  });
}

function mergeSongRecord(first, second) {
  if (!first || !second) return first ?? second;
  const top = first.score >= second.score ? first : second;
  const lamp = [first.lamp, second.lamp].filter(Boolean).sort((one, other) => LAMPS.indexOf(other) - LAMPS.indexOf(one))[0];
  const exRate = Math.max(first.exRate ?? -1, second.exRate ?? -1);
  return { ...top, ...(lamp ? { lamp } : {}), ...(exRate >= 0 ? { exRate } : {}) };
}

function mergeMaps(first, second, pick) {
  return Object.fromEntries(union(Object.keys(first), Object.keys(second)).map(key => [key, pick(first[key], second[key])]));
}

function mergeSkill(base, local, remote) {
  const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
  if (same(local, base)) return remote;
  if (same(remote, base)) return local;
  const runs = new Map([...remote.runs, ...local.runs].map(run => [`${run.at}:${run.cpm}`, run]));
  const total = ghost => (ghost ? ghost.perSecond.reduce((sum, value) => sum + value, 0) : -1);
  return normalizeProfile({
    // 글자 묶음마다 [잰 횟수, 평균, 친 횟수, 오타율]. 더 많이 친 쪽을 쓴다
    pairs: mergeMaps(remote.pairs, local.pairs, (one, other) => ((one?.[2] ?? -1) >= (other?.[2] ?? -1) ? one : other)),
    runs: [...runs.values()].sort((one, other) => (one.at ?? 0) - (other.at ?? 0)),
    ghosts: mergeMaps(remote.ghosts, local.ghosts, (one, other) => (total(one) >= total(other) ? one : other))
  });
}

// base가 없으면(처음 로그인) 이 기기에서 모은 것을 계정에 그대로 더한다. O(기록 수)
export function mergeSaves(baseRaw, localRaw, remoteRaw) {
  const [base, local, remote] = [baseRaw, localRaw, remoteRaw].map(normalizeSave);
  return {
    gacha: mergeGacha(base.gacha, local.gacha, remote.gacha),
    bests: mergeMaps(remote.bests, local.bests, (one, other) => Math.max(one ?? 0, other ?? 0)),
    songs: mergeMaps(remote.songs, local.songs, mergeSongRecord),
    skill: mergeSkill(base.skill, local.skill, remote.skill),
    batteryLadder: addChanges(base.batteryLadder, local.batteryLadder, remote.batteryLadder)
  };
}
