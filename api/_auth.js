// 구글 로그인 · 로그인 쿠키 · 닉네임.
// - 구글 ID 토큰(JWT, RS256)을 구글 공개키(JWKS)로 직접 검증한다: 서명 · 발급자 · 대상(우리 클라이언트 ID) · 만료.
// - 구글 계정 고유 번호(sub)는 저장하지 않고 서버 비밀값으로 해시한 uid만 쓴다(이메일·실명도 저장하지 않음).
// - 로그인 상태는 우리가 서명한 토큰을 HttpOnly 쿠키에 30일 담아 둔다(자바스크립트로 읽을 수 없음).
// - 닉네임은 Blob 경로에 인코딩해 list 한 번으로 읽는다: users/{uid}.{base64url(JSON)}.json
import { createHash, createHmac, createPublicKey, timingSafeEqual, verify as verifySignature } from 'node:crypto';
import { del, list, put } from '@vercel/blob';
import { HttpError } from './_lib.js';

export const AUTH_COOKIE = 'tc_auth';
export const AUTH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const GOOGLE_ISSUERS = Object.freeze(['accounts.google.com', 'https://accounts.google.com']);
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const JWKS_CACHE_MS = 60 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 60;
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 12;
const RESERVED_NICKNAMES = Object.freeze(['anonymous', 'admin', 'typecode', '관리자', '운영자']);

export function googleClientId() {
  return process.env.GOOGLE_CLIENT_ID || '';
}

function secretSource() {
  const source = process.env.TYPECODE_SESSION_SECRET || process.env.BLOB_READ_WRITE_TOKEN;
  if (!source) throw new HttpError(500, 'missing_secret', '서버 서명 키가 설정되지 않았습니다');
  return source;
}

const authKey = () => createHash('sha256').update(`typecode-auth:${secretSource()}`).digest();
const signAuth = payloadEncoded => createHmac('sha256', authKey()).update(payloadEncoded).digest('base64url');

// 구글 sub → 서버 비밀값으로 해시한 20자 uid(되돌릴 수 없음). O(1)
export function userIdFor(googleSubject) {
  if (typeof googleSubject !== 'string' || !googleSubject) throw new HttpError(401, 'invalid_google_token', '구글 계정 정보가 없습니다');
  return createHash('sha256').update(`typecode-user:${googleSubject}:${secretSource()}`).digest('hex').slice(0, 20);
}

// ---------- 구글 ID 토큰 검증 ----------
let jwksCache = { keys: null, fetchedAt: 0 };

// 구글 공개키 목록(1시간 캐시). fetcher는 테스트에서 바꿔 끼운다
async function googleKeys(fetcher, forceRefresh = false) {
  if (!forceRefresh && jwksCache.keys && Date.now() - jwksCache.fetchedAt < JWKS_CACHE_MS) return jwksCache.keys;
  const response = await fetcher(GOOGLE_JWKS_URL);
  if (!response.ok) throw new HttpError(502, 'google_keys_unavailable', '구글 공개키를 받지 못했습니다');
  const body = await response.json();
  if (!Array.isArray(body?.keys)) throw new HttpError(502, 'google_keys_unavailable', '구글 공개키 형식 오류');
  jwksCache = { keys: body.keys, fetchedAt: Date.now() };
  return body.keys;
}

export function resetGoogleKeyCache() {
  jwksCache = { keys: null, fetchedAt: 0 };
}

function decodeSegment(segment) {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
  } catch {
    throw new HttpError(401, 'invalid_google_token', '구글 토큰 형식 오류');
  }
}

/**
 * 구글 ID 토큰을 검증하고 { sub, emailVerified } 를 돌려준다. 실패하면 401.
 * 키를 못 찾으면(구글 키 교체 직후) 공개키를 한 번 새로 받아 다시 본다.
 */
export async function verifyGoogleIdToken(credential, { clientId = googleClientId(), fetcher = fetch, now = Date.now() } = {}) {
  if (!clientId) throw new HttpError(503, 'google_not_configured', '구글 로그인이 아직 설정되지 않았습니다');
  if (typeof credential !== 'string' || credential.split('.').length !== 3) throw new HttpError(401, 'invalid_google_token', '구글 토큰이 없습니다');
  const [headerEncoded, payloadEncoded, signatureEncoded] = credential.split('.');
  const header = decodeSegment(headerEncoded);
  const payload = decodeSegment(payloadEncoded);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new HttpError(401, 'invalid_google_token', '지원하지 않는 서명 방식');
  let jwk = (await googleKeys(fetcher)).find(key => key.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(fetcher, true)).find(key => key.kid === header.kid);
  if (!jwk) throw new HttpError(401, 'invalid_google_token', '구글 서명 키를 찾지 못했습니다');
  let valid = false;
  try {
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    valid = verifySignature('RSA-SHA256', Buffer.from(`${headerEncoded}.${payloadEncoded}`), publicKey, Buffer.from(signatureEncoded, 'base64url'));
  } catch {
    valid = false;
  }
  if (!valid) throw new HttpError(401, 'invalid_google_token', '구글 서명 검증 실패');
  const nowSeconds = Math.floor(now / 1000);
  if (!GOOGLE_ISSUERS.includes(payload.iss)) throw new HttpError(401, 'invalid_google_token', '발급자가 구글이 아닙니다');
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(clientId)) throw new HttpError(401, 'invalid_google_token', '다른 앱용 토큰입니다');
  if (!Number.isFinite(payload.exp) || payload.exp + CLOCK_SKEW_SECONDS < nowSeconds) throw new HttpError(401, 'expired_google_token', '구글 로그인이 만료됐습니다');
  if (Number.isFinite(payload.iat) && payload.iat - CLOCK_SKEW_SECONDS > nowSeconds) throw new HttpError(401, 'invalid_google_token', '발급 시각이 미래입니다');
  return { sub: payload.sub, emailVerified: payload.email_verified === true };
}

// ---------- 로그인 쿠키 ----------
export function issueAuthToken(uid, now = Date.now()) {
  const payloadEncoded = Buffer.from(JSON.stringify({ uid, exp: Math.floor(now / 1000) + AUTH_MAX_AGE_SECONDS })).toString('base64url');
  return `${payloadEncoded}.${signAuth(payloadEncoded)}`;
}

// 서명·만료가 맞으면 uid, 아니면 null(로그인 안 한 것으로 본다). 상수 시간 비교
export function verifyAuthToken(token, now = Date.now()) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadEncoded, signature] = token.split('.');
  const expected = Buffer.from(signAuth(payloadEncoded));
  const received = Buffer.from(signature || '');
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadEncoded, 'base64url').toString('utf8'));
    if (typeof payload.uid !== 'string' || !/^[0-9a-f]{20}$/.test(payload.uid)) return null;
    if (!Number.isFinite(payload.exp) || payload.exp < Math.floor(now / 1000)) return null;
    return payload.uid;
  } catch {
    return null;
  }
}

export function readCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

// 요청의 로그인 uid(없거나 틀리면 null)
export const requestUserId = request => verifyAuthToken(readCookie(request, AUTH_COOKIE));

export function requireUserId(request) {
  const uid = requestUserId(request);
  if (!uid) throw new HttpError(401, 'login_required', '구글 로그인이 필요합니다');
  return uid;
}

export function authCookie(token) {
  return `${AUTH_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${AUTH_MAX_AGE_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
}

export const clearedAuthCookie = () => `${AUTH_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

// ---------- 닉네임 ----------
// 앞뒤 공백 제거, 제어문자·꺾쇠 제거, 2~12자, 예약어 금지. 틀리면 422
export function validateNickname(rawNickname) {
  const cleaned = String(rawNickname ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>"'`\\]/g, '').replace(/\s+/g, ' ').trim();
  const length = [...cleaned].length;
  if (length < NICKNAME_MIN || length > NICKNAME_MAX) throw new HttpError(422, 'invalid_nickname', `닉네임은 ${NICKNAME_MIN}~${NICKNAME_MAX}자로 정해 주세요`);
  if (RESERVED_NICKNAMES.includes(cleaned.toLowerCase())) throw new HttpError(422, 'reserved_nickname', '쓸 수 없는 닉네임입니다');
  return cleaned;
}

const profilePrefix = uid => `users/${uid}.`;

function decodeProfile(pathname) {
  try {
    const payload = pathname.split('/').pop().split('.')[1];
    const profile = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof profile.nickname === 'string' ? profile : null;
  } catch {
    return null;
  }
}

// 닉네임 프로필(없으면 null). 겹친 파일이 있으면 가장 최근 것. O(파일 수)
export async function loadProfile(uid) {
  const { blobs } = await list({ prefix: profilePrefix(uid), limit: 10 });
  const profiles = blobs.map(blob => ({ blob, profile: decodeProfile(blob.pathname) })).filter(item => item.profile);
  profiles.sort((first, second) => (second.profile.updatedAt ?? 0) - (first.profile.updatedAt ?? 0));
  return profiles[0]?.profile ?? null;
}

// 닉네임 저장: 새 파일을 먼저 쓰고 예전 파일을 지운다(중간에 실패해도 최신 것을 읽는다)
export async function saveProfile(uid, nickname, now = Date.now()) {
  const { blobs } = await list({ prefix: profilePrefix(uid), limit: 10 });
  const profile = { nickname, updatedAt: now };
  const payload = Buffer.from(JSON.stringify(profile)).toString('base64url');
  const pathname = `${profilePrefix(uid)}${payload}.json`;
  await put(pathname, '{}', { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
  const stale = blobs.filter(blob => blob.pathname !== pathname).map(blob => blob.url);
  if (stale.length) await del(stale);
  return profile;
}
