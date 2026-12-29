import { randomUUIDv7 } from 'node:crypto';
import { eq, inboxSources, users } from '@app/db';
import type { Changed, NewPage, Op } from '@app/domain';
import type { Answer, Llm } from '@app/llm';
import { fakeClock, testDatabase } from '@app/testkit';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createChanges, createInbox, type Found } from './index.ts';

let t: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());

const thing = (more: Partial<Found['things'][number]>): Found['things'][number] => ({ title: 'x', kind: 'appointment', day_words: null, day_guess: null, from_words: null, to_words: null, minutes: null, minutes_said: false, scene: 'desk', area: null, parts: [], quote: '', unclear: 'no', ...more });
const picture: NewPage = { picture: 'data:image/jpeg;base64,/9j/4AAQ' };

/** Tuesday, 29 December 2026, 8 in the morning. The AI gives these answers, one after the other. */
async function person(...answers: Answer<unknown>[]) {
  const id = randomUUIDv7(), clock = fakeClock('2026-12-29T08:00:00Z'), asked: { text: string; images: number }[] = [], changes = createChanges({ db: t.db, now: clock.now });
  await t.db.asUser(id, (tx) => tx.insert(users).values({ id, email: `${id}@example.com`, displayName: 'Someone' }));
  const llm = { on: true, complete: async (q: { text: string; images?: string[] }) => { asked.push({ text: q.text, images: q.images?.length ?? 0 }); return answers.shift() ?? { ok: false, why: 'down' }; } } as unknown as Llm;
  const inbox = createInbox({ db: t.db, llm, now: clock.now, onError: (e) => { throw e; } });
  const send = async (...ops: Op[]) => { const r = await changes.apply(id, randomUUIDv7(), ops); return ('ask' in r ? await changes.apply(id, randomUUIDv7(), ops, r.seq) : r) as Changed; };
  return { id, clock, asked, inbox, send, undo: (c: Changed) => changes.undo(id, c.id), row: () => t.db.asUser(id, async (tx) => (await tx.select().from(inboxSources).where(eq(inboxSources.userId, id)))[0]!) };
}
const good = (data: unknown): Answer<unknown> => ({ ok: true, data, prompt: 'x' });

it('a photo is read, nothing is in the plan before the yes, and undo brings the letter back', async () => {
  const text = 'Parents evening on 14 January, 6 pm to 7 pm\nBring the form back by 12 January';
  const u = await person(good({ text, clear: false }), good({ things: [
    thing({ title: 'Parents evening', day_words: '14 January', from_words: '6 pm', to_words: '7 pm', quote: 'Parents evening on 14 January, 6 pm to 7 pm' }),
    thing({ title: 'Bring the form back', kind: 'deadline', day_words: '12 January', minutes: 10, quote: 'Bring the form back by 12 January' }),
  ] }));
  const { id } = await u.inbox.submit(u.id, { kind: 'photo', name: 'A photo', pages: [picture] });
  const [l] = await u.inbox.list(u.id, true);
  expect(l).toMatchObject({ id, status: 'found', why: null, finds: [{ state: 'open', check: ['The picture is hard to read.'], item: { type: 'fixed', day: '2027-01-14', from: '18:00', to: '19:00' } }, { item: { type: 'work', day: '2027-01-12' } }] });
  expect(u.asked.map((a) => a.images)).toEqual([1, 0]);
  expect(JSON.stringify((await u.row()).pages)).not.toContain('data:image'); // the picture is gone, its words are there
  expect(await u.inbox.text(u.id, id)).toEqual({ text });

  const kept = await u.send({ op: 'item.create', item: l!.finds[0]!.item }, { op: 'letter.sort', id, kept: [0], gone: [] });
  expect(kept.plan.items.map((i) => i.title)).toEqual(['Parents evening']);
  expect(kept.summary).toMatch(/^Parents evening is on 14 January/);
  await expect(u.send({ op: 'item.create', item: l!.finds[0]!.item }, { op: 'letter.sort', id, kept: [0], gone: [] })).rejects.toMatchObject({ code: 'CHANGED_MEANWHILE' }); // never twice
  const gone = await u.send({ op: 'letter.sort', id, kept: [], gone: [1] });
  expect(gone.summary).toBe('Bring the form back is thrown away.');
  expect(await u.inbox.list(u.id)).toEqual([]);
  await u.undo(gone);
  expect((await u.inbox.list(u.id))[0]!.finds.map((f) => f.state)).toEqual(['kept', 'open']);
});

it('when the AI is used up the letter waits, and is read later as if it were still that day', async () => {
  const u = await person({ ok: false, why: 'full', again: new Date('2026-12-30T09:00:00Z') }, good({ things: [thing({ title: 'Call Sam', kind: 'task', day_words: 'tomorrow', quote: 'call Sam tomorrow' })] })), letter = { kind: 'text' as const, name: 'call Sam tomorrow', pages: [{ text: 'call Sam tomorrow' }] };
  const { id } = await u.inbox.submit(u.id, letter);
  expect(await u.inbox.list(u.id, true)).toMatchObject([{ status: 'waiting', why: 'full' }]);
  await u.inbox.readWaiting(); await u.inbox.settled();
  expect(u.asked).toHaveLength(1); // not before the time the AI gave
  u.clock.add({ hours: 26 });
  await u.inbox.readWaiting(); await u.inbox.settled();
  expect((await u.inbox.list(u.id))[0]).toMatchObject({ status: 'found', finds: [{ item: { day: '2026-12-30' } }] });
  expect(await u.inbox.submit(u.id, letter)).toEqual({ id }); // the same thing again is the same letter
});
