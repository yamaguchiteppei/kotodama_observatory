import type { Star } from './star';

const open = () =>
  new Promise<IDBDatabase>((ok, ng) => {
    const r = indexedDB.open('kotodama', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('stars', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, ng) => {
      const q = f(db.transaction('stars', mode).objectStore('stars'));
      q.onsuccess = () => ok(q.result);
      q.onerror = () => ng(q.error);
    });
  } finally {
    db.close();
  }
}

export const loadStars = async (): Promise<Star[]> => {
  try { return (await run('readonly', (s) => s.getAll())).sort((a, b) => a.born - b.born); } catch { return []; }
};
export const saveStar = async (s: Star) => { try { await run('readwrite', (o) => o.put(s)); return true; } catch { return false; } };
export const deleteStar = async (id: string) => { try { await run('readwrite', (o) => o.delete(id)); } catch { /* 保存できない環境 */ } };

/* APIキー: 保存を選んだときだけ localStorage、それ以外はタブを閉じると消える sessionStorage */
const K = 'kotodama.key', M = 'kotodama.model';
const mem: Record<string, string> = {};
const get = (k: string) => { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k) ?? mem[k] ?? ''; } catch { return mem[k] ?? ''; } };
export const getKey = () => get(K);
export const getModel = () => get(M);
export function setKey(key: string, model: string, keep: boolean) {
  clearKey();
  mem[K] = key; mem[M] = model;
  try { const s = keep ? localStorage : sessionStorage; s.setItem(K, key); s.setItem(M, model); } catch { /* memのみ */ }
}
export function clearKey() {
  delete mem[K]; delete mem[M];
  try { for (const s of [localStorage, sessionStorage]) { s.removeItem(K); s.removeItem(M); } } catch { /* memのみ */ }
}
