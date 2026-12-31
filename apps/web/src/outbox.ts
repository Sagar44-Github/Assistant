import type { NewLetter } from '@app/domain';

/** A file as it is kept. It stands here because the service worker reads this file, and it knows no page. */
export type Original = { /** Stays the same for every try, so it never becomes two papers. Older ones on a phone have none. */ id?: string; form: 'pdf' | 'photo'; name: string; blob: Blob };

/** What a letter was read from, so the place can be shown beside each found thing. `first`: the page of the letter it begins with. */
export type View = { first: number; count: number; form: 'pdf' | 'picture'; blob: Blob };

/** What was shared or thrown in without a connection. It lies on this phone until the server has it. The service worker writes here too, so nothing in this file needs a page. */
export type Waiting = { id: string; at: number; name: string; text?: string; files?: File[]; /** Its files were opened, now it only has to be sent */ letter?: NewLetter; /** The files themselves, for a folder. They go after the letter. */ originals?: Original[]; /** The same, to show the places of the found things */ views?: View[]; /** The letter has arrived, only its files are left */ sent?: string; /** How often its files were tried. A file that breaks the app must not break it on every start. */ tries?: number; /** Why it cannot be read */ why?: string | undefined };

const open = () => new Promise<IDBDatabase>((yes, no) => {
  const r = indexedDB.open('outbox', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('things', { keyPath: 'id' }); };
  r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error);
});
async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try { return await new Promise<T>((yes, no) => { const t = db.transaction('things', mode), r = work(t.objectStore('things')); t.oncomplete = () => yes(r.result); t.onabort = t.onerror = () => no(t.error); }); } finally { db.close(); }
}
export const outbox = {
  put: (w: Omit<Waiting, 'id' | 'at'> & Partial<Pick<Waiting, 'id' | 'at'>>) => run('readwrite', (s) => s.put({ id: crypto.randomUUID(), at: Date.now(), ...w })),
  all: async () => (await run<Waiting[]>('readonly', (s) => s.getAll())).sort((a, b) => a.at - b.at),
  drop: (id: string) => run('readwrite', (s) => s.delete(id)),
};
