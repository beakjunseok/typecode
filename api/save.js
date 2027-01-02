// /api/save — 로그인한 사람의 키보드·포인트·기록을 계정에 저장한다.
import { del, list, put } from '@vercel/blob';
import { requireUserId } from './_auth.js';
import { createSaveRoutes } from './_save.js';

async function read(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`save read ${response.status}`);
  return response.json();
}

export const { GET, POST } = createSaveRoutes({ store: { list, put, del, read }, requireUser: requireUserId });
