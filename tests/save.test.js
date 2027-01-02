import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSaves, normalizeSave } from '../public/js/save-data.js';
import { createCloudSave } from '../public/js/cloud-save.js';
import { createPauseClock } from '../public/js/pause-clock.js';
import { suggestedLevel } from '../public/js/suggested-level.js';
import { SKINS } from '../public/js/keyboard-skins.js';

process.env.TYPECODE_SESSION_SECRET ??= 'test-secret';
const { createSaveRoutes } = await import('../api/_save.js');

const [skinA, skinB, skinC] = SKINS.filter(skin => skin.rarity !== 'common').map(skin => skin.id);
const saveWith = (points, owned = [], extra = {}) => normalizeSave({ gacha: { points, owned, draws: owned.length, ...extra } });

test('두 기기에서 따로 벌고 쓴 포인트를 늘고 준 만큼 합친다', () => {
  const base = saveWith(1000, [skinA]);
  const merged = mergeSaves(base, saveWith(1300, [skinA, skinB]), saveWith(400, [skinA, skinC]));
  assert.equal(merged.gacha.points, 700);
  for (const id of [skinA, skinB, skinC]) assert.ok(merged.gacha.owned.includes(id));
});

test('최고 기록은 높은 쪽이 남고 깨진 값은 버린다', () => {
  const merged = mergeSaves(null, { bests: { 'best:throw': 50, hack: 9, 'best:battery': 'x' }, songs: { a: { score: 10, lamp: 'FC', exRate: 50 } } }, { bests: { 'best:throw': 80 }, songs: { a: { score: 30, rank: 'A', lamp: 'CLEAR', exRate: 40 } } });
  assert.deepEqual(merged.bests, { 'best:throw': 80 });
  assert.deepEqual(merged.songs.a, { score: 30, rank: 'A', lamp: 'FC', exRate: 50 });
});

// 진짜 서버 코드 + 메모리 저장소 + 기기 여러 대
function createWorld() {
  const files = new Map();
  let clock = 1000;
  const store = {
    list: async ({ prefix }) => ({ blobs: [...files.keys()].filter(path => path.startsWith(prefix)).map(pathname => ({ pathname, url: pathname })) }),
    put: async (path, content) => { files.set(path, content); },
    del: async urls => urls.forEach(url => files.delete(url)),
    read: async url => JSON.parse(files.get(url))
  };
  const routes = createSaveRoutes({ store, requireUser: request => request.headers.get('x-user'), now: () => clock++ });
  function device() {
    const state = { user: 'u1', save: normalizeSave(null), meta: null, dropNextReply: false, count: 0, statuses: [] };
    const cloud = createCloudSave({
      read: () => state.save, write: save => { state.save = save; },
      loadMeta: () => state.meta, saveMeta: meta => { state.meta = structuredClone(meta); },
      stamp: () => `${Math.random()}`, onStatus: status => state.statuses.push(status),
      api: async (method, body) => {
        state.count++;
        const response = await routes[method](new Request('http://test/api/save', { method, headers: { 'x-user': state.user, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }));
        const payload = await response.json();
        if (state.dropNextReply && method === 'POST') {
          state.dropNextReply = false;
          throw new Error('끊김');
        }
        if (!response.ok && response.status !== 409) throw new Error(payload.message);
        return { conflict: response.status === 409, ...payload };
      }
    });
    return { state, cloud, earn: points => { state.save = normalizeSave({ ...state.save, gacha: { ...state.save.gacha, points: state.save.gacha.points + points } }); } };
  }
  return { files, device };
}

test('새 기기에서 로그인하면 키보드와 포인트가 따라온다', async () => {
  const { device, files } = createWorld();
  const phone = device();
  phone.state.save = saveWith(900, [skinA]);
  await phone.cloud.start();
  const laptop = device();
  laptop.earn(50);
  await laptop.cloud.start();
  assert.equal(laptop.state.save.gacha.points, 950);
  assert.ok(laptop.state.save.gacha.owned.includes(skinA));
  // 폰이 모르는 사이 바뀌었으니 409를 받고 합친다
  phone.earn(100);
  await phone.cloud.sync();
  assert.equal(phone.state.save.gacha.points, 1050);
  await laptop.cloud.sync();
  assert.equal(files.size, 1, '예전 파일은 지운다');
});

test('저장은 됐는데 응답이 끊겨도 포인트가 두 번 더해지지 않는다', async () => {
  const { device } = createWorld();
  const phone = device();
  await phone.cloud.start();
  phone.earn(500);
  phone.state.dropNextReply = true;
  await phone.cloud.sync();
  assert.equal(phone.state.statuses.at(-1).ok, false);
  phone.earn(10);
  await phone.cloud.sync();
  assert.equal(phone.state.save.gacha.points, 510);
  phone.cloud.stop();
  await phone.cloud.start();
  assert.equal(phone.state.save.gacha.points, 510);
});

test('한 기기에서 다른 계정으로 로그인하면 앞사람 것이 섞이지 않는다', async () => {
  const { device } = createWorld();
  const shared = device();
  shared.earn(700);
  await shared.cloud.start();
  shared.cloud.stop();
  shared.state.user = 'u2';
  await shared.cloud.start();
  assert.equal(shared.state.save.gacha.points, 0);
  shared.cloud.stop();
  shared.state.user = 'u1';
  await shared.cloud.start();
  assert.equal(shared.state.save.gacha.points, 700);
});

test('바뀐 것이 없으면 저장하지 않는다', async () => {
  const { device } = createWorld();
  const phone = device();
  await phone.cloud.start();
  const before = phone.state.count;
  await phone.cloud.sync();
  assert.equal(phone.state.count, before);
});

test('멈춘 시계는 멈춘 동안 흐르지 않는다', () => {
  let real = 100;
  const clock = createPauseClock(() => real);
  clock.pause();
  real = 5000;
  clock.pause();
  assert.equal(clock.now(), 100);
  clock.resume();
  real = 5030;
  assert.equal(clock.now(), 130);
});

test('처음 온 사람은 쉬움, 연습한 사람은 타수에 맞는 난이도', () => {
  const runs = (...speeds) => speeds.map(cpm => ({ cpm, accuracy: 95 }));
  assert.equal(suggestedLevel([]), 1);
  assert.equal(suggestedLevel(runs(130)), 1);
  assert.equal(suggestedLevel(runs(240, 260, 900)), 2);
  assert.equal(suggestedLevel(runs(410)), 3);
  assert.equal(suggestedLevel(runs(620)), 4);
  assert.equal(suggestedLevel([{ cpm: 800, accuracy: 30 }]), 1, '막 친 판은 세지 않는다');
});
