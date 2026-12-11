import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign as signData } from 'node:crypto';

process.env.BLOB_READ_WRITE_TOKEN ??= 'vercel_blob_rw_test_dummy';
const auth = await import('../api/_auth.js');
const rank = await import('../api/_rank.js');
const lib = await import('../api/_lib.js');

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'key-1', alg: 'RS256', use: 'sig' };
const fetcher = async () => ({ ok: true, json: async () => ({ keys: [jwk] }) });
const nowSeconds = Math.floor(Date.now() / 1000);

function googleToken(payload, { kid = 'key-1', key = privateKey } = {}) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const head = `${encode({ alg: 'RS256', kid, typ: 'JWT' })}.${encode(payload)}`;
  return `${head}.${signData('RSA-SHA256', Buffer.from(head), key).toString('base64url')}`;
}
const validClaims = { iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: '1234567890', exp: nowSeconds + 600, iat: nowSeconds, email_verified: true };

// 메모리 Blob 저장소: list(prefix·cursor) · put(allowOverwrite) · del(url 배열)
function memoryStore() {
  const blobs = new Map();
  return {
    blobs,
    async list({ prefix = '', limit = 1000 }) {
      const matched = [...blobs.keys()].filter(path => path.startsWith(prefix)).sort().slice(0, limit);
      return { blobs: matched.map(pathname => ({ pathname, url: `https://blob.test/${pathname}` })), hasMore: false };
    },
    async put(pathname, _body, { allowOverwrite = false } = {}) {
      if (!allowOverwrite && blobs.has(pathname)) throw new Error('already exists');
      blobs.set(pathname, true);
      return { pathname, url: `https://blob.test/${pathname}` };
    },
    async del(urls) {
      for (const url of [].concat(urls)) blobs.delete(url.replace('https://blob.test/', ''));
    }
  };
}

test('구글 ID 토큰: 정상 토큰은 sub, 위조·만료·다른 앱·다른 발급자는 401', async () => {
  auth.resetGoogleKeyCache();
  const options = { clientId: CLIENT_ID, fetcher };
  const verified = await auth.verifyGoogleIdToken(googleToken(validClaims), options);
  assert.equal(verified.sub, '1234567890');
  assert.equal(verified.emailVerified, true);
  const { privateKey: otherKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const reject = async (token, code) => assert.rejects(auth.verifyGoogleIdToken(token, options), error => error.status === 401 && error.code === code);
  await reject(googleToken(validClaims, { key: otherKey }), 'invalid_google_token');
  await reject(googleToken({ ...validClaims, exp: nowSeconds - 3600 }), 'expired_google_token');
  await reject(googleToken({ ...validClaims, aud: 'someone-else' }), 'invalid_google_token');
  await reject(googleToken({ ...validClaims, iss: 'https://evil.example' }), 'invalid_google_token');
  await reject(googleToken(validClaims, { kid: 'unknown' }), 'invalid_google_token');
  await reject('not-a-token', 'invalid_google_token');
  await assert.rejects(auth.verifyGoogleIdToken(googleToken(validClaims), { clientId: '', fetcher }), error => error.status === 503);
});

test('로그인 쿠키: 서명·만료 검증, uid는 구글 sub를 해시한 20자', () => {
  const uid = auth.userIdFor('1234567890');
  assert.match(uid, /^[0-9a-f]{20}$/);
  assert.notEqual(uid, auth.userIdFor('1234567891'));
  const token = auth.issueAuthToken(uid);
  assert.equal(auth.verifyAuthToken(token), uid);
  assert.equal(auth.verifyAuthToken(`${token}x`), null);
  assert.equal(auth.verifyAuthToken(token, Date.now() + (auth.AUTH_MAX_AGE_SECONDS + 10) * 1000), null);
  assert.equal(auth.verifyAuthToken('garbage'), null);
  const request = new Request('http://localhost/api/scores', { headers: { cookie: `a=1; ${auth.AUTH_COOKIE}=${encodeURIComponent(token)}` } });
  assert.equal(auth.requestUserId(request), uid);
  assert.throws(() => auth.requireUserId(new Request('http://localhost/')), error => error.status === 401 && error.code === 'login_required');
  assert.match(auth.authCookie(token), /HttpOnly; Secure; SameSite=Lax/);
});

test('닉네임: 2~12자, 공백 정리, 꺾쇠·따옴표 제거, 예약어 금지', () => {
  assert.equal(auth.validateNickname('  코드  장인 '), '코드 장인');
  assert.equal(auth.validateNickname('<b>타자왕</b>'), 'b타자왕/b');
  assert.throws(() => auth.validateNickname('a'), error => error.status === 422);
  assert.throws(() => auth.validateNickname('가'.repeat(13)), error => error.status === 422);
  assert.throws(() => auth.validateNickname('Admin'), error => error.code === 'reserved_nickname');
});

test('개인 최고 기록: 신기록이면 덮어쓰고 예전 파일 삭제, 낮으면 그대로', async () => {
  const store = memoryStore();
  const uid = auth.userIdFor('player-a');
  const base = { mode: 'throw', level: 4, language: 'javascript', uid };
  const entry = (score, at) => ({ name: '타자왕', language: 'javascript', score, wpm: 50, cpm: 250, accuracy: 98, maxCombo: 10, survivedSeconds: 60, achievedAt: at });
  const first = await rank.submitPersonalBest({ ...base, entry: entry(1000, 1) }, store);
  assert.deepEqual([first.improved, first.previous], [true, null]);
  const lower = await rank.submitPersonalBest({ ...base, entry: entry(900, 2) }, store);
  assert.equal(lower.improved, false);
  assert.equal(lower.best.score, 1000);
  const higher = await rank.submitPersonalBest({ ...base, entry: entry(1500, 3) }, store);
  assert.equal(higher.improved, true);
  assert.equal(higher.previous.score, 1000);
  const files = [...store.blobs.keys()].filter(path => path.startsWith('rank-throw-l4/javascript/'));
  assert.equal(files.length, 1, '예전 기록 파일은 지워진다');
  const board = await rank.loadRankBoard('throw', 4, 'javascript', store);
  assert.deepEqual(board.map(item => item.score), [1500]);
  // 다른 사람·다른 언어는 따로
  await rank.submitPersonalBest({ ...base, uid: auth.userIdFor('player-b'), entry: { ...entry(1200, 4), name: '두번째' } }, store);
  await rank.submitPersonalBest({ ...base, language: 'python', entry: { ...entry(10, 5), language: 'python' } }, store);
  assert.deepEqual((await rank.loadRankBoard('throw', 4, 'javascript', store)).map(item => item.name), ['타자왕', '두번째']);
  assert.equal((await rank.loadRankBoard('throw', 4, null, store)).length, 2, '언어를 안 주면 모든 언어(사람마다 1개)');
});

test('랭킹 정리: 사람마다 1개(점수 높은 것, 같으면 먼저), 공개 기록엔 uid 없음', () => {
  const uid = 'a'.repeat(20);
  const ranked = rank.rankByUser([
    { uid, score: 5, achievedAt: 2 }, { uid, score: 7, achievedAt: 3 }, { uid: 'b'.repeat(20), score: 7, achievedAt: 1 }
  ]);
  assert.deepEqual(ranked.map(item => [item.uid[0], item.score]), [['b', 7], ['a', 7]]);
  const shown = rank.toPublicRankEntry({ ...ranked[1], name: 'x', wpm: 10 }, 1, uid);
  assert.equal(shown.mine, true);
  assert.equal(shown.uid, undefined);
  assert.equal(rank.toPublicRankEntry({ ...ranked[0], name: 'y', wpm: 10 }, 0, uid).mine, undefined);
  assert.equal(rank.rankBoard('practice'), 'rank-practice');
  assert.equal(rank.rankBoard('defense', 4), 'rank-defense-l4');
});

test('닉네임 변경은 내 모든 보드 기록 이름을 바꾸고, 세션은 한 번만 제출된다', async () => {
  const store = memoryStore();
  const uid = auth.userIdFor('player-c');
  const entry = { name: '옛이름', language: 'go', score: 300, wpm: 40, cpm: 200, accuracy: 95, maxCombo: 5, achievedAt: 10 };
  await rank.submitPersonalBest({ mode: 'practice', level: null, language: 'go', uid, entry }, store);
  await rank.submitPersonalBest({ mode: 'rhythm', level: null, language: 'go', uid, entry }, store);
  assert.equal(await rank.renameUserEntries(uid, '새이름', store), 2);
  for (const mode of ['practice', 'rhythm']) {
    const board = await rank.loadRankBoard(mode, null, 'go', store);
    assert.deepEqual(board.map(item => [item.name, item.score]), [['새이름', 300]]);
  }
  assert.equal(await rank.markSessionUsed('sid-1', store), false);
  assert.equal(await rank.markSessionUsed('sid-1', store), true);
});

test('점수 제출 API: 검증을 통과해도 로그인 쿠키가 없으면 401 login_required', async () => {
  const scoresRoute = await import('../api/scores.js');
  const { token } = lib.issueSessionToken({ mode: 'practice', language: 'rust', durationSeconds: 30 });
  const session = lib.verifySessionToken(token);
  const realNow = Date.now;
  Date.now = () => session.startedAt + 31_000;
  try {
    const response = await scoresRoute.POST(new Request('http://localhost/api/scores', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, correctKeystrokes: 100, wrongKeystrokes: 2, score: 500, maxCombo: 20 })
    }));
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'login_required');
  } finally {
    Date.now = realNow;
  }
});

test('로그인 API: JSON이 아닌 요청 415, 알 수 없는 동작 422, 로그아웃은 쿠키를 지운다', async () => {
  const authRoute = await import('../api/auth.js');
  const call = (body, type = 'application/json') => authRoute.POST(new Request('http://localhost/api/auth', { method: 'POST', headers: { 'Content-Type': type }, body }));
  assert.equal((await call('{"action":"logout"}', 'text/plain')).status, 415);
  assert.equal((await call('{"action":"dance"}')).status, 422);
  const out = await call('{"action":"logout"}');
  assert.equal(out.status, 200);
  assert.match(out.headers.get('set-cookie'), /tc_auth=; Path=\/; Max-Age=0/);
  delete process.env.GOOGLE_CLIENT_ID;
  assert.equal((await call(JSON.stringify({ action: 'login', credential: 'a.b.c' }))).status, 503);
});
