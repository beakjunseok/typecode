// 계정 저장: 사람마다 최신 파일 1개만 둔다. saves/{비밀 해시}/{시각}-{난수}.json
// - 파일마다 이름이 새로워서 CDN에 남은 예전 내용을 읽을 일이 없다. 이름이 곧 판 번호(rev)다.
// - 다른 기기가 먼저 저장했으면(rev가 다르면) 409와 함께 그 내용을 돌려준다. 합치기는 브라우저가 한다.
import { createHmac, createHash, randomBytes } from 'node:crypto';
import { HttpError, jsonResponse, readJsonBody, withErrorHandling } from './_lib.js';
import { normalizeSave } from '../public/js/save-data.js';

export const MAX_SAVE_BYTES = 400000;
const STAMP_HISTORY = 10;

const secret = () => {
  const source = process.env.TYPECODE_SESSION_SECRET || process.env.BLOB_READ_WRITE_TOKEN;
  if (!source) throw new HttpError(500, 'missing_secret', '서버 서명 키가 설정되지 않았습니다');
  return source;
};
// 파일 주소는 공개 저장소에 있으므로 uid로는 짐작할 수 없는 이름을 쓴다
const folderFor = uid => `saves/${createHmac('sha256', `typecode-save:${secret()}`).update(uid).digest('hex').slice(0, 40)}/`;
// 이 기기에 남은 기록이 어느 계정 것인지 가리는 표시
const ownerFor = uid => createHash('sha256').update(`typecode-owner:${uid}`).digest('hex').slice(0, 12);

/** store: list({prefix}) → {blobs}, put, del, read(url) → JSON. requireUser(request) → uid */
export function createSaveRoutes({ store, requireUser, now = () => Date.now() }) {
  async function newest(uid) {
    const { blobs } = await store.list({ prefix: folderFor(uid), limit: 100 });
    return blobs.toSorted((first, second) => (first.pathname < second.pathname ? 1 : -1));
  }

  async function describe(uid, blobs) {
    const latest = blobs[0];
    const file = latest ? await store.read(latest.url) : null;
    return { owner: ownerFor(uid), rev: latest ? latest.pathname.split('/').pop() : null, save: file?.save ?? null, stamps: file?.stamps ?? [] };
  }

  const GET = withErrorHandling(async request => {
    const uid = requireUser(request);
    return jsonResponse(await describe(uid, await newest(uid)));
  });

  const POST = withErrorHandling(async request => {
    if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) throw new HttpError(415, 'json_required', 'JSON 요청만 받습니다');
    const uid = requireUser(request);
    if (Number(request.headers.get('content-length')) > MAX_SAVE_BYTES) throw new HttpError(413, 'too_large', '저장할 내용이 너무 큽니다');
    const body = await readJsonBody(request);
    if (!body?.save || typeof body.save !== 'object') throw new HttpError(422, 'invalid_save', '저장할 내용이 없습니다');
    const stamp = typeof body.stamp === 'string' ? body.stamp.slice(0, 64) : null;
    const blobs = await newest(uid);
    const rev = blobs[0]?.pathname.split('/').pop() ?? null;
    const current = blobs.length ? await describe(uid, blobs) : null;
    if (rev !== (body.rev ?? null)) return jsonResponse({ error: 'save_conflict', ...(current ?? await describe(uid, blobs)) }, 409);
    const content = JSON.stringify({ save: normalizeSave(body.save), stamps: [...(current?.stamps ?? []), stamp].filter(Boolean).slice(-STAMP_HISTORY) });
    if (content.length > MAX_SAVE_BYTES) throw new HttpError(413, 'too_large', '저장할 내용이 너무 큽니다');
    // 시각을 먼저 적어 이름순 = 저장한 순서. 같은 순간이어도 예전 것보다 뒤가 되게 한다
    const time = Math.max(now(), Number(rev?.split('-')[0] ?? 0) + 1);
    const name = `${String(time).padStart(15, '0')}-${randomBytes(12).toString('hex')}.json`;
    await store.put(`${folderFor(uid)}${name}`, content, { access: 'public', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json' });
    if (blobs.length) await store.del(blobs.map(blob => blob.url));
    return jsonResponse({ owner: ownerFor(uid), rev: name });
  });

  return { GET, POST };
}
