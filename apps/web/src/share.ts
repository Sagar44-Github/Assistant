import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { api, ApiError } from './api.ts';
import { letterOf, type Original, type Part, partOf, Unreadable, viewsOf } from './files.ts';
import { outbox, type Waiting } from './outbox.ts';
import { said } from './pages.tsx';
import { keepViews } from './views.ts';

/** The files of a letter that has arrived. Nobody waits for them: they only count when the letter goes into a folder. What did not get through stays here. */
export async function sendOriginals(letter: string, all: Original[], was: Partial<Waiting> = {}) {
  for (const [n, f] of all.entries()) {
    try { await api.addPaper({ ...(f.id && { id: f.id }), form: f.form, name: f.name, letter }, f.blob); } catch (e) {
      if (e instanceof ApiError && ['VALIDATION_FAILED', 'TOO_LARGE'].includes(e.code)) continue; // the letter is there, only its file cannot be kept
      await outbox.put({ ...was, name: f.name, originals: all.slice(n), sent: letter }); return false;
    }
  }
  return true;
}

/** Opens and sends one after the other. What cannot be read stays and says why, everything else waits for the next time. */
async function flush(onSent: (id: string, name: string) => void) {
  for (const w of await outbox.all()) {
    if (w.why) continue;
    try {
      if (w.sent) { if (!(await sendOriginals(w.sent, w.originals ?? [], w))) return; await outbox.drop(w.id); continue; }
      let { letter, originals, views } = w;
      if (!letter) {
        if ((w.tries ?? 0) > 4) throw new Unreadable('I cannot open this. Try a photo of it, or paste its text.');
        await outbox.put({ ...w, tries: (w.tries ?? 0) + 1 });
        const parts: Part[] = [];
        for (const f of w.files ?? []) parts.push(await partOf(f));
        letter = letterOf(w.text ?? '', parts);
        originals = parts.flatMap((p) => p.file ?? []); views = viewsOf(w.text ?? '', parts);
        await outbox.put({ id: w.id, at: w.at, name: w.name, letter, originals, views });
      }
      const { id } = await api.throwIn(letter);
      await keepViews(id, views ?? []);
      if (originals?.length) await outbox.put({ id: w.id, at: w.at, name: w.name, originals, sent: id }); else await outbox.drop(w.id);
      onSent(id, letter.name);
    } catch (e) {
      if (e instanceof TypeError || (e instanceof ApiError && !['VALIDATION_FAILED', 'TOO_LARGE'].includes(e.code))) return; // not now: no connection, or nobody is signed in
      await outbox.put({ ...w, why: e instanceof Unreadable ? e.message : e instanceof ApiError ? said(e) : 'I cannot open this. Try a photo of it, or paste its text.' });
    }
  }
}

/** What lies on this phone. It is sent as soon as somebody is signed in and there is a connection. `beat`: try again when this changes. */
export function useOutbox(ready: boolean, beat: unknown, onSent: (id: string, name: string) => void): Waiting[] {
  const q = useQueryClient(), { data = [] } = useQuery({ queryKey: ['outbox'], queryFn: outbox.all, networkMode: 'always', staleTime: Infinity, retry: false }), tell = useRef(onSent), open = data.filter((w) => !w.why).length;
  useEffect(() => { tell.current = onSent; });
  useEffect(() => { // only one tab at a time
    if (ready && open) void navigator.locks.request('outbox', () => flush((...a) => tell.current(...a))).catch(() => {}).finally(() => q.invalidateQueries({ queryKey: ['outbox'] }));
  }, [ready, open, beat, q]);
  return data.filter((w) => !w.sent);
}
