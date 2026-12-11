import { HttpError, jsonResponse, readJsonBody, withErrorHandling } from './_lib.js';
import {
  authCookie, clearedAuthCookie, googleClientId, issueAuthToken, loadProfile, requestUserId, requireUserId,
  saveProfile, userIdFor, validateNickname, verifyGoogleIdToken
} from './_auth.js';
import { renameUserEntries } from './_rank.js';

// 로그인 상태: 구글 로그인이 설정됐는지(클라이언트 ID), 로그인했으면 닉네임
export const GET = withErrorHandling(async request => {
  const uid = requestUserId(request);
  const profile = uid ? await loadProfile(uid) : null;
  return jsonResponse({
    configured: Boolean(googleClientId()),
    clientId: googleClientId() || null,
    loggedIn: Boolean(uid),
    nickname: profile?.nickname ?? null
  });
});

// action: login(구글 토큰 → 로그인 쿠키) · nickname(닉네임 정하기/바꾸기) · logout
// 다른 사이트의 일반 폼(text/plain 등)으로 로그인시키는 요청을 막으려고 JSON 요청만 받는다(JSON은 교차 출처면 사전 요청에서 막힌다)
export const POST = withErrorHandling(async request => {
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    throw new HttpError(415, 'json_required', 'JSON 요청만 받습니다');
  }
  const body = await readJsonBody(request);
  if (body.action === 'login') {
    const google = await verifyGoogleIdToken(body.credential);
    const uid = userIdFor(google.sub);
    const profile = await loadProfile(uid);
    return jsonResponse({ loggedIn: true, nickname: profile?.nickname ?? null, needsNickname: !profile }, 200, { 'Set-Cookie': authCookie(issueAuthToken(uid)) });
  }
  if (body.action === 'nickname') {
    const uid = requireUserId(request);
    const nickname = validateNickname(body.nickname);
    const before = await loadProfile(uid);
    await saveProfile(uid, nickname);
    const renamed = before && before.nickname !== nickname ? await renameUserEntries(uid, nickname) : 0;
    return jsonResponse({ loggedIn: true, nickname, needsNickname: false, renamed });
  }
  if (body.action === 'logout') {
    return jsonResponse({ loggedIn: false, nickname: null }, 200, { 'Set-Cookie': clearedAuthCookie() });
  }
  throw new HttpError(422, 'invalid_action', '알 수 없는 요청입니다');
});
