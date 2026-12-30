import { eq, users, type Db } from '@app/db';
import { AppError } from '@app/domain';
import { appointmentsOf } from '@app/reader';
import { createHash } from 'node:crypto';
import type { Changes } from './changes.ts';
import { here } from './planning.ts';
import { seal, unseal } from './seal.ts';

// The Google Calendar of the user, only to read (FIX-4, D50). Google gives every calendar a secret address. The user pastes it once, and nobody has to sign in, pay or review anything.
// Only this one form of an address is ever opened, so nobody can send the server anywhere else.

const FORM = /^https:\/\/calendar\.google\.com\/calendar\/ical\/([^/?#\s]{3,200})\/private-[\w-]{10,100}\/basic\.ics$/, EVERY = 3 * 3_600_000, MOST = 8_000_000, USE = 'calendar';
export type CalendarBox = ReturnType<typeof createCalendar>;

/** Reads at most so much, and follows no other address. */
export async function fetchCalendar(url: string): Promise<{ status: number; text: string }> {
  const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (!r.ok || !r.body) return { status: r.status, text: '' };
  const parts: Uint8Array[] = []; let size = 0;
  for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) { size += p.length; if (size > MOST) throw new Error('too large'); parts.push(p); }
  return { status: r.status, text: Buffer.concat(parts).toString('utf8') };
}

export function createCalendar({ db, changes, dataKey, now, load = fetchCalendar, onError }: { db: Db; changes: Pick<Changes, 'fromCalendar'>; dataKey: Buffer; now: () => Date; load?: typeof fetchCalendar; onError(e: unknown): void }) {
  const of = async (userId: string) => (await db.asUser(userId, (tx) => tx.select({ c: users.calendar }).from(users).where(eq(users.id, userId))))[0]?.c ?? null;
  const keep = (userId: string, c: typeof users.$inferSelect['calendar']) => db.asUser(userId, (tx) => tx.update(users).set({ calendar: c }).where(eq(users.id, userId)));

  /** Says if the address still works. When nothing in it changed, only the time is noted. */
  async function look(userId: string, url: string, was: typeof users.$inferSelect['calendar']) {
    const base = { address: was?.address ?? seal(dataKey, url, `${USE} ${userId}`).toString('base64'), at: now().toISOString(), count: was?.count ?? 0 }, { status, text } = await load(url);
    if (status === 404 || status === 403 || status === 410) { await keep(userId, { ...base, state: 'gone', mark: '' }); return false; }
    if (!/^\s*BEGIN:VCALENDAR/i.test(text)) throw new Error(`calendar answered ${status}`);
    const n = await db.asUser(userId, (tx) => here(tx, userId, now())), mark = createHash('sha256').update(text.replace(/^DTSTAMP.*$/gm, '')).update(n.today).digest('base64'); // Google writes the time of the question into every entry
    if (mark === was?.mark) { await keep(userId, { ...base, state: 'ok', mark }); return true; }
    const list = appointmentsOf(text, n.tz, n.today, decodeURIComponent(FORM.exec(url)![1]!));
    await changes.fromCalendar(userId, list);
    await keep(userId, { ...base, count: list.length, state: 'ok', mark });
    return true;
  }
  const open = async (userId: string) => { const c = await of(userId), url = c && unseal(dataKey, Buffer.from(c.address, 'base64'), `${USE} ${userId}`); return url ? { c, url } : null; };

  return {
    async state(userId: string) { const c = await of(userId); return c ? { linked: true, state: c.state, at: c.at, count: c.count } : { linked: false }; },
    async link(userId: string, given: string) {
      const url = given.trim();
      if (!FORM.test(url)) throw new AppError('VALIDATION_FAILED', 'That is not the secret address. It begins with https://calendar.google.com and ends with basic.ics.');
      let fine = false;
      try { fine = await look(userId, url, null); } catch (e) { onError(e); throw new AppError('NOT_READY', 'Google does not answer right now. Try it again in a minute.'); }
      if (!fine) { await keep(userId, null); throw new AppError('VALIDATION_FAILED', 'Google does not know this address. Copy it once more, all of it.'); }
    },
    async leave(userId: string) { await changes.fromCalendar(userId, []); await keep(userId, null); },
    async again(userId: string) { const o = await open(userId); if (!o) throw new AppError('NOT_FOUND'); try { await look(userId, o.url, o.c); } catch (e) { onError(e); throw new AppError('NOT_READY', 'Google does not answer right now. Try it again in a minute.'); } },
    /** Every three hours, for everybody who connected one. What fails is tried again the next time. */
    async lookDue() {
      for (const userId of await db.system.dueCalendars(new Date(now().getTime() - EVERY))) {
        const o = await open(userId);
        if (!o) { await keep(userId, null); continue; }
        try { await look(userId, o.url, o.c); } catch (e) { onError(e); await keep(userId, { ...o.c, at: now().toISOString() }); }
      }
    },
  };
}
