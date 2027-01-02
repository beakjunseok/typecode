// 전체 기간 랭킹: 구글 로그인 사용자마다 (모드 · 난이도 · 언어) 보드에 최고 기록 1개만 둔다.
// - 새 기록이 더 높으면 새 파일을 쓰고 예전 파일을 지운다(신기록 갱신). 낮거나 같으면 아무것도 바꾸지 않는다.
// - 기록 1건 = Blob 1개, 데이터는 경로에 인코딩: rank-{모드}[-l{난이도}]/{언어}/{uid}.{base64url(JSON)}.json
// - 닉네임을 바꾸면 내 기록 경로를 다시 쓰도록, 내가 기록을 가진 보드 목록을 user-boards/{uid}/{보드}~{언어} 로 남긴다.
// - 한 게임 세션은 한 번만 제출: used-sessions/{sid} 표시.
// 저장소(list·put·del)는 주입할 수 있어 테스트에서 메모리 저장소로 바꿔 끼운다.
import { del, list, put } from '@vercel/blob';
import { MODES, resolveMode } from './_lib.js';

const DEFAULT_STORE = Object.freeze({ list, put, del });
const PUT_OPTIONS = Object.freeze({ access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });

// 보드 이름: 예전 주간 경로(lb-…)와 겹치지 않는 새 이름이라 익명 기록은 새 랭킹에 나오지 않는다
export function rankBoard(mode, level = null) {
  const resolved = resolveMode(mode);
  // 리듬의 매우 어려움은 난이도를 나누기 전부터 쓰던 이름 그대로다
  const rhythmSuffix = resolved === 'rhythm' && level && level !== 4 ? `-l${level}` : '';
  const suffix = MODES[resolved].leveled ? `-l${level ?? 2}` : rhythmSuffix;
  return `rank-${resolved}${suffix}`;
}

const entryPrefix = (board, language, uid) => `${board}/${language}/${uid}.`;
const languagePrefix = (board, language) => (language ? `${board}/${language}/` : `${board}/`);

function encodeEntryPath(board, language, uid, entry) {
  return `${entryPrefix(board, language, uid)}${Buffer.from(JSON.stringify(entry)).toString('base64url')}.json`;
}

// 경로 → 기록(uid 포함). 깨진 파일은 null
export function decodeRankPath(pathname) {
  try {
    const fileName = pathname.split('/').pop();
    const [uid, payload] = fileName.split('.');
    const entry = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Number.isFinite(entry.score) && /^[0-9a-f]{20}$/.test(uid) ? { ...entry, uid } : null;
  } catch {
    return null;
  }
}

// 더 좋은 기록: 점수가 높을수록, 같으면 먼저 세운 것
export const isBetter = (candidate, current) => !current || candidate.score > current.score || (candidate.score === current.score && candidate.achievedAt < current.achievedAt);

// 사람마다 가장 좋은 기록 1개만 남겨 점수 내림차순으로. (파일이 잠깐 2개인 경우도 안전) O(n log n)
export function rankByUser(entries) {
  const best = new Map();
  for (const entry of entries) if (isBetter(entry, best.get(entry.uid))) best.set(entry.uid, entry);
  return [...best.values()].sort((first, second) => second.score - first.score || first.achievedAt - second.achievedAt);
}

async function listAll(store, prefix, maxPages = 10) {
  const blobs = [];
  let cursor;
  for (let page = 0; page < maxPages; page++) {
    const result = await store.list({ prefix, limit: 1000, cursor });
    blobs.push(...result.blobs);
    if (!result.hasMore) break;
    cursor = result.cursor;
  }
  return blobs;
}

// 보드 전체 기록(언어를 주면 그 언어만), 사람마다 1개로 정리해 순위순
export async function loadRankBoard(mode, level, language, store = DEFAULT_STORE) {
  const blobs = await listAll(store, languagePrefix(rankBoard(mode, level), language));
  return rankByUser(blobs.map(blob => decodeRankPath(blob.pathname)).filter(Boolean));
}

// 이 세션이 이미 제출됐는지 표시하고 확인한다. 처음이면 표시하고 false
export async function markSessionUsed(sid, store = DEFAULT_STORE) {
  const pathname = `used-sessions/${sid}`;
  const { blobs } = await store.list({ prefix: pathname, limit: 1 });
  if (blobs.some(blob => blob.pathname === pathname)) return true;
  await store.put(pathname, '{}', { ...PUT_OPTIONS, allowOverwrite: false });
  return false;
}

/**
 * 내 기록 제출. 신기록이면 저장하고 예전 기록 파일을 지운다.
 * @returns { improved, previous, best } — previous는 예전 최고 기록(없으면 null), best는 지금 보드에 남은 내 기록
 */
export async function submitPersonalBest({ mode, level, language, uid, entry }, store = DEFAULT_STORE) {
  const board = rankBoard(mode, level);
  const existingBlobs = await listAll(store, entryPrefix(board, language, uid), 1);
  const existing = existingBlobs.map(blob => ({ blob, entry: decodeRankPath(blob.pathname) })).filter(item => item.entry);
  const previous = existing.reduce((best, item) => (isBetter(item.entry, best) ? item.entry : best), null);
  const candidate = { ...entry, uid };
  if (previous && !isBetter(candidate, previous)) return { improved: false, previous, best: previous };
  const pathname = encodeEntryPath(board, language, uid, entry);
  await store.put(pathname, '{}', PUT_OPTIONS);
  await store.put(`user-boards/${uid}/${board}~${language}`, '{}', PUT_OPTIONS);
  const stale = existingBlobs.filter(blob => blob.pathname !== pathname).map(blob => blob.url);
  if (stale.length) await store.del(stale);
  return { improved: true, previous, best: candidate };
}

// 닉네임을 바꾸면 내가 가진 모든 보드의 기록 경로를 새 닉네임으로 다시 쓴다. O(보드 수)
export async function renameUserEntries(uid, nickname, store = DEFAULT_STORE) {
  const boards = await listAll(store, `user-boards/${uid}/`, 1);
  let renamed = 0;
  for (const marker of boards) {
    const [board, language] = marker.pathname.split('/').pop().split('~');
    if (!board || !language) continue;
    const blobs = await listAll(store, entryPrefix(board, language, uid), 1);
    const best = rankByUser(blobs.map(blob => decodeRankPath(blob.pathname)).filter(Boolean))[0];
    if (!best || best.name === nickname) continue;
    const { uid: _uid, ...entry } = best;
    const pathname = encodeEntryPath(board, language, uid, { ...entry, name: nickname });
    await store.put(pathname, '{}', PUT_OPTIONS);
    const stale = blobs.filter(blob => blob.pathname !== pathname).map(blob => blob.url);
    if (stale.length) await store.del(stale);
    renamed++;
  }
  return renamed;
}

// 공개용 기록(uid는 내보내지 않는다. 내 기록 표시는 mine으로)
export function toPublicRankEntry(entry, index, viewerUid = null) {
  return {
    rank: index + 1, name: entry.name, language: entry.language,
    score: entry.score, wpm: entry.wpm, cpm: entry.cpm ?? entry.wpm * 5, accuracy: entry.accuracy, maxCombo: entry.maxCombo, achievedAt: entry.achievedAt,
    ...(entry.survivedSeconds ? { survivedSeconds: entry.survivedSeconds } : {}),
    ...(viewerUid && entry.uid === viewerUid ? { mine: true } : {})
  };
}
