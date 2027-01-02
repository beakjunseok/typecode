// 로그인한 사람의 진행 상황을 계정에 저장하고 다른 기기와 맞춘다. 규칙은 save-data.js, 서버는 /api/save.
// 저장은 아껴서 한다: 바뀐 것이 있을 때만, 판이 끝난 뒤 잠깐 기다렸다가, 그리고 화면을 떠날 때.
import { mergeSaves, normalizeSave } from './save-data.js';

const SAVE_DELAY_MS = 15000;
const MIN_INTERVAL_MS = 90000;
const KEEPALIVE_LIMIT_BYTES = 60000;
const MAX_CONFLICT_RETRIES = 3;

const same = (first, second) => JSON.stringify(first) === JSON.stringify(second);

async function callSaveApi(method, body, { leaving = false } = {}) {
  const text = body ? JSON.stringify(body) : undefined;
  const response = await fetch('/api/save', {
    method, credentials: 'same-origin', body: text,
    headers: text ? { 'Content-Type': 'application/json' } : undefined,
    // 한글이 섞여도 넘지 않게 글자 수의 세 배로 어림한다
    keepalive: leaving && (text?.length ?? 0) * 3 < KEEPALIVE_LIMIT_BYTES
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok && response.status !== 409) throw Object.assign(new Error(payload.message || `HTTP ${response.status}`), { status: response.status });
  return { conflict: response.status === 409, ...payload };
}

/**
 * read(): 지금 이 기기의 진행 상황, write(save): 합친 결과를 이 기기에 적용,
 * loadMeta/saveMeta: 마지막으로 맞춘 상태 { owner, base, pending } 보관
 */
export function createCloudSave({ read, write, loadMeta, saveMeta, onStatus = () => {}, api = callSaveApi, now = () => Date.now(), stamp = () => crypto.randomUUID() }) {
  let active = false;
  let known = null;
  let running = null;
  let timer = null;
  let lastPushAt = -Infinity;

  // 응답을 못 받았지만 서버에는 저장된 적이 있으면 그것을 기준으로 삼는다(포인트가 두 번 더해지지 않게)
  function baseFor(meta, remote) {
    return meta.pending && remote.stamps?.includes(meta.pending.stamp) ? meta.pending.save : meta.base;
  }

  function adopt(remote) {
    const meta = loadMeta() ?? {};
    const local = normalizeSave(read());
    const otherAccount = meta.owner && meta.owner !== remote.owner;
    const remoteSave = remote.save ? normalizeSave(remote.save) : null;
    const merged = otherAccount ? remoteSave ?? normalizeSave(null)
      : remoteSave ? mergeSaves(baseFor(meta, remote), local, remoteSave) : local;
    write(merged);
    saveMeta({ owner: remote.owner, base: remoteSave });
    known = { owner: remote.owner, rev: remote.rev };
  }

  async function push(options) {
    for (let attempt = 0; attempt < MAX_CONFLICT_RETRIES; attempt++) {
      const save = normalizeSave(read());
      const meta = loadMeta() ?? {};
      if (meta.base && same(save, meta.base)) return;
      const pending = { stamp: stamp(), save };
      saveMeta({ ...meta, pending });
      const result = await api('POST', { rev: known.rev, stamp: pending.stamp, save }, options);
      if (!active) return;
      if (!result.conflict) {
        known = { owner: known.owner, rev: result.rev };
        saveMeta({ owner: known.owner, base: save });
        lastPushAt = now();
        return;
      }
      adopt(result);
    }
  }

  async function run(options) {
    try {
      if (!known) {
        const remote = await api('GET');
        if (!active) return;
        adopt(remote);
      }
      await push(options);
      if (active) onStatus({ ok: true, at: now() });
    } catch (error) {
      // 저장됐는지 알 수 없으므로 다음에는 계정 내용을 다시 받아 본 뒤 저장한다
      known = null;
      onStatus({ ok: false, message: error.message });
    }
  }

  // 겹쳐 부르면 앞의 것이 끝난 뒤 이어서 한다
  function sync(options = {}) {
    if (!active) return Promise.resolve();
    clearTimeout(timer);
    timer = null;
    running = (running ?? Promise.resolve()).then(() => (active ? run(options) : undefined));
    return running;
  }

  return {
    sync,
    // 로그인하면 켜고 바로 맞춘다
    start() {
      if (active) return Promise.resolve();
      active = true;
      known = null;
      return sync();
    },
    stop() {
      active = false;
      known = null;
      clearTimeout(timer);
      timer = null;
    },
    // 바뀐 것이 있을 때 부른다. 잠깐 모았다가 한 번에 저장한다
    changed() {
      if (!active || timer) return;
      timer = setTimeout(() => sync(), Math.max(SAVE_DELAY_MS, lastPushAt + MIN_INTERVAL_MS - now()));
    },
    // 화면을 떠날 때: 기다리던 저장이 있으면 지금 한다
    flush() {
      return timer ? sync({ leaving: true }) : Promise.resolve();
    }
  };
}
