import type { Spot } from '@app/domain';
import type { View } from './outbox.ts';
import { pagePicture } from './reading/pdf.ts';

// The pages a letter was read from. They stay on this phone, and go when the letter is sorted.

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((yes, no) => { const r = indexedDB.open('views', 1); r.onupgradeneeded = () => { r.result.createObjectStore('letters'); }; r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  try { return await new Promise<T>((yes, no) => { const t = db.transaction('letters', mode), r = work(t.objectStore('letters')); t.oncomplete = () => yes(r.result); t.onabort = t.onerror = () => no(t.error); }); } finally { db.close(); }
}
const fresh = new Set<string>(); // just thrown in, the list of letters may not know them yet
/** Nobody waits for it, and without it the words are still there. */
export const keepViews = (letter: string, views: View[]) => (views.length ? (fresh.add(letter), run('readwrite', (s) => s.put(views, letter)).then(() => undefined, () => undefined)) : Promise.resolve());
export async function dropViews(still: string[]) {
  for (const id of still) fresh.delete(id);
  try { const gone = (await run('readonly', (s) => s.getAllKeys())).filter((k) => !still.includes(String(k)) && !fresh.has(String(k))); for (const k of gone) await run('readwrite', (s) => s.delete(k)); } catch { /* this phone keeps nothing */ }
}

const WIDE = 1100;
/** The piece of the page where it stands, with a little around it. null: this phone does not have the page. */
export async function cutFor(letter: string, spot: Spot): Promise<string | null> {
  const views = await run<View[] | undefined>('readonly', (s) => s.get(letter)).catch(() => undefined), view = views?.find((v) => spot.of >= v.first && spot.of < v.first + v.count); if (!view) return null;
  const [x, y, w, h] = spot.box, tall = Math.max(h, 12), a = Math.max(0, x - 25), b = Math.max(0, y - tall * 0.7), part = { x: a, y: b, w: Math.min(1000, x + w + 25) - a, h: Math.min(1000, y + tall * 1.7) - b };
  if (view.form === 'pdf') return pagePicture(view.blob, spot.page, part, WIDE).catch(() => null);
  const photo = await createImageBitmap(view.blob).catch(() => null); if (!photo) return null;
  const from = { x: (part.x / 1000) * photo.width, y: (part.y / 1000) * photo.height, w: (part.w / 1000) * photo.width, h: (part.h / 1000) * photo.height }, k = Math.min(1, WIDE / from.w), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(from.w * k)); c.height = Math.max(1, Math.round(from.h * k));
  c.getContext('2d')!.drawImage(photo, from.x, from.y, from.w, from.h, 0, 0, c.width, c.height); photo.close();
  return c.toDataURL('image/jpeg', 0.85);
}
