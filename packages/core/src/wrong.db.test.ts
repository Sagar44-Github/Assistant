import { randomUUIDv7 } from 'node:crypto';
import { mistakes, users } from '@app/db';
import { AppError, type Op, wrongText } from '@app/domain';
import type { Llm } from '@app/llm';
import { plan, type PlanInput } from '@app/planner';
import { fakeClock, testDatabase } from '@app/testkit';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createChanges, createChat, createInbox, createWrong } from './index.ts';

let t: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());

async function person() {
  const id = randomUUIDv7(), clock = fakeClock('2026-12-29T08:00:00Z'), changes = createChanges({ db: t.db, now: clock.now }), llm = { on: false, complete: async () => ({ ok: false, why: 'off' }) } as unknown as Llm;
  await t.db.asUser(id, (tx) => tx.insert(users).values({ id, email: `${id}@example.com`, displayName: 'Someone' }));
  const work = (title: string, day: string, minutes: number): Op => ({ op: 'item.create', item: { type: 'work', kind: 'deadline', title, scene: 'desk', day, minutes } });
  for (const o of [work('Secret surgery', '2027-01-02', 300), work('Tax papers', '2026-12-30', 120)]) await changes.apply(id, randomUUIDv7(), [o]);
  return { id, changes, chat: createChat({ db: t.db, changes, inbox: createInbox({ db: t.db, llm, now: clock.now, onError: () => undefined }), llm, now: clock.now }), wrong: createWrong({ db: t.db, changes, now: clock.now }) };
}

it('a wrong plan can be planned again from the note alone, and the note has no names in it', async () => {
  const { id, changes, wrong } = await person(), p = await changes.plan(id), note = randomUUIDv7(), item = p.items.find((i) => i.title === 'Tax papers')!.id;
  for (let twice = 0; twice < 2; twice++) await wrong.keep(id, { at: 'plan', id: note, why: 'early', item });
  const all = await wrong.list(id), d = all[0]!.data as { item: string; day: string; input: PlanInput; shown: { itemId: string; day: number; minutes: number }[] };
  expect(all).toHaveLength(1);
  expect(d).toMatchObject({ item: 'T1', day: '2026-12-29' });
  const parts = (l: { itemId: string; day: number; minutes: number }[]) => l.map((e) => [e.itemId, e.day, e.minutes]).sort();
  expect(parts(plan(d.input).entries)).toEqual(parts(d.shown));
  expect(d.shown).toHaveLength(p.entries.length);
  expect(JSON.stringify(await t.db.asUser(id, (tx) => tx.select().from(mistakes)))).not.toMatch(/secret|surgery|tax|papers/i);
  expect(wrongText(all, true)).not.toContain(item);
});
it('a wrong answer in the chat: what was done is kept, the sentence is only read from the talk', async () => {
  const { id, chat, wrong } = await person(), other = await person(), line = (await chat.say(id, { id: randomUUIDv7(), text: 'done with the tax papers' })).at(-1)!;
  await wrong.keep(id, { at: 'chat', id: randomUUIDv7(), why: 'thing', line: line.id });
  const [w] = await wrong.list(id);
  expect(w).toMatchObject({ at: 'chat', why: 'thing', said: 'done with the tax papers', data: { by: 'code', did: [{ do: 'done' }], changed: true } });
  expect(JSON.stringify(await t.db.asUser(id, (tx) => tx.select().from(mistakes)))).not.toContain('tax');
  // nobody else can note, see or throw away what is not theirs
  await expect(other.wrong.keep(other.id, { at: 'chat', id: randomUUIDv7(), why: 'thing', line: line.id })).rejects.toThrow(AppError);
  await other.wrong.drop(other.id, [w!.id]);
  expect(await other.wrong.list(other.id)).toEqual([]);
  expect(await wrong.list(id)).toHaveLength(1);
  await wrong.drop(id, [w!.id]);
  expect(await wrong.list(id)).toEqual([]);
});
