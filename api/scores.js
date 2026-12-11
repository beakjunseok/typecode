import {
  BOARD_SIZE, HttpError, assertRankedSession, jsonResponse, readJsonBody, resolveMode, resolveLevel, resolveLanguage,
  validateSubmission, verifySessionToken, withErrorHandling
} from './_lib.js';
import { loadProfile, requestUserId, requireUserId } from './_auth.js';
import { loadRankBoard, markSessionUsed, submitPersonalBest, toPublicRankEntry } from './_rank.js';

// 내 순위·기록(보드에 없으면 null)
function findMine(ranked, uid) {
  if (!uid) return null;
  const index = ranked.findIndex(entry => entry.uid === uid);
  return index < 0 ? null : toPublicRankEntry(ranked[index], index, uid);
}

// 전체 기간 TOP 10 (?mode=practice|timeattack|throw|battery|rhythm|defense &language= &level=).
// 로그인했으면 내 기록(mine)도 함께 — 그때는 사람마다 다른 응답이라 캐시하지 않는다.
export const GET = withErrorHandling(async request => {
  const params = new URL(request.url).searchParams;
  const mode = resolveMode(params.get('mode') ?? undefined);
  const level = resolveLevel(mode, params.get('level'));
  const language = resolveLanguage(params.get('language'));
  const uid = requestUserId(request);
  const ranked = await loadRankBoard(mode, level, language);
  const body = {
    mode, level, language, period: 'all',
    entries: ranked.slice(0, BOARD_SIZE).map((entry, index) => toPublicRankEntry(entry, index, uid)),
    mine: findMine(ranked, uid)
  };
  return jsonResponse(body, 200, uid ? {} : { 'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=30' });
});

// 점수 제출: 세션 서명(401) → 랭킹 난이도(403) → 값 검증(422) → 로그인(401) → 닉네임(409) → 중복 세션(409)
// → 신기록이면 덮어쓰고 예전 기록 삭제, 아니면 그대로. 응답에 이번 기록·예전 최고·내 순위를 담는다.
export const POST = withErrorHandling(async request => {
  const body = await readJsonBody(request);
  const session = verifySessionToken(body.token);
  const mode = resolveMode(session.mode);
  const level = resolveLevel(mode, session.level);
  assertRankedSession(mode, session);
  const verified = validateSubmission(session, body);
  const uid = requireUserId(request);
  const profile = await loadProfile(uid);
  if (!profile) throw new HttpError(409, 'nickname_required', '닉네임을 먼저 정해 주세요');
  if (await markSessionUsed(session.sid)) throw new HttpError(409, 'already_submitted', '이미 등록된 기록입니다');

  const entry = { name: profile.nickname, language: session.language, ...verified, achievedAt: Date.now() };
  const result = await submitPersonalBest({ mode, level, language: session.language, uid, entry });
  const ranked = await loadRankBoard(mode, level, session.language);
  // 목록 반영이 늦어도 내 최고 기록은 순위에 넣어 계산한다
  if (!ranked.some(item => item.uid === uid)) ranked.push(result.best);
  ranked.sort((first, second) => second.score - first.score || first.achievedAt - second.achievedAt);
  const mine = findMine(ranked, uid);

  return jsonResponse({
    mode, level, language: session.language, period: 'all',
    improved: result.improved,
    current: { score: entry.score, wpm: entry.wpm, cpm: entry.cpm, accuracy: entry.accuracy, maxCombo: entry.maxCombo },
    previousBest: result.previous ? { score: result.previous.score, achievedAt: result.previous.achievedAt } : null,
    myRank: mine?.rank ?? null,
    mine,
    entries: ranked.slice(0, BOARD_SIZE).map((item, index) => toPublicRankEntry(item, index, uid))
  }, result.improved ? 201 : 200);
});
