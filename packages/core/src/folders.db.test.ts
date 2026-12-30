import { randomUUIDv7 } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { asc, folders, inboxSources, isNull, items, papers, users } from '@app/db';
import { type Changed, type Op, type OwnPage, type Proposal } from '@app/domain';
import { fakeClock, testDatabase } from '@app/testkit';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createChanges, createPapers, folderStore } from './index.ts';

let t: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());

async function person() {
  const id = randomUUIDv7(), clock = fakeClock('2026-12-29T08:00:00Z'), dir = mkdtempSync(join(tmpdir(), 'papers-')), changes = createChanges({ db: t.db, now: clock.now }), box = createPapers({ db: t.db, now: clock.now, store: folderStore(dir) });
  await t.db.asUser(id, (tx) => tx.insert(users).values({ id, email: `${id}@example.com`, displayName: 'Someone' }));
  const asks: string[] = [], send = async (...ops: Op[]) => { const r = await changes.apply(id, randomUUIDv7(), ops) as Changed | Proposal; if ('ask' in r) { asks.push(r.ask); return changes.apply(id, randomUUIDv7(), ops, r.seq) as Promise<Changed>; } return r; };
  const all = () => t.db.asUser(id, async (tx) => ({ folders: (await tx.select().from(folders).orderBy(asc(folders.id))).map(({ updatedAt: _, ...f }) => f), papers: await tx.select().from(papers).where(isNull(papers.goneAt)).orderBy(asc(papers.id)), // what is deleted goes for real in a week
     items: (await tx.select().from(items).orderBy(asc(items.id))).map(({ updatedAt: _, ...i }) => i), letters: await tx.select().from(inboxSources) }));
  const file = (text: string, form: 'pdf' | 'photo' = 'pdf', letter?: string) => box.add(id, { form, name: 'A file', ...(letter && { letter }) }, Readable.from([Buffer.from(text.slice(0, 2)), Buffer.from(text.slice(2))]), text.length);
  return { id, clock, dir, changes, box, asks, send, all, file };
}
const page: OwnPage = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Slow in chemistry' }] }] };

it('every change of folders and papers has its exact opposite', async () => {
  const u = await person(), [uni, chem, lab, link] = [randomUUIDv7(), randomUUIDv7(), randomUUIDv7(), randomUUIDv7()];
  await u.send({ op: 'folder.create', id: uni, name: 'University', up: null });
  const plan = (await u.send({ op: 'folder.create', id: chem, name: 'Chemistry', up: uni }, { op: 'item.create', item: { type: 'later', title: 'Read', scene: 'read', folder: chem } })).plan, task = plan.items[0]!;
  await u.send({ op: 'folder.create', id: lab, name: 'Lab', up: chem });
  const { id: pdf } = await u.file('%PDF-1.7 x');
  await u.send({ op: 'paper.set', id: pdf, folder: chem, kind: 'syllabus' });
  const letter = randomUUIDv7();
  await t.db.asUser(u.id, (tx) => tx.insert(inboxSources).values({ id: letter, userId: u.id, kind: 'text', name: 'A notice', hash: 'x', pages: [{ text: 'Bring the kite' }], status: 'found', found: [{ item: { type: 'later', title: 'Kite', scene: 'desk' }, check: [], quote: 'Bring the kite', unclear: 'no', state: 'open' }] }));
  const steps: Op[][] = [
    [{ op: 'folder.update', id: chem, name: 'Chemistry 2' }], [{ op: 'folder.update', id: lab, up: null }], [{ op: 'folder.update', id: chem, away: true }], [{ op: 'folder.write', id: chem, page }],
    [{ op: 'paper.link', id: link, folder: chem, name: 'Videos', url: 'https://example.com/a' }], [{ op: 'paper.set', id: pdf, name: 'Plan', kind: 'material', used: 'I read 6 chapters' }], [{ op: 'paper.drop', id: pdf }],
    [{ op: 'letter.file', id: letter, folder: chem, kind: 'notes' }], [{ op: 'folder.drop', id: chem }], [{ op: 'item.update', id: task.id, item: { type: 'later', title: 'Read', scene: 'read', folder: null } }],
  ];
  for (const ops of steps) {
    const before = await u.all(), done = await u.send(...ops);
    expect(await u.all(), ops[0]!.op).not.toEqual(before);
    await u.changes.undo(u.id, done.id);
    expect(await u.all(), ops[0]!.op).toEqual(before);
  }
  // deleting says first what is in it, and no task is ever lost
  const { plan: then, summary } = await u.send({ op: 'folder.drop', id: chem });
  expect(u.asks.at(-1)).toBe('Chemistry is deleted. 1 paper in it goes with it. 1 task and 1 folder from it move to University.');
  expect(summary).toBe(u.asks.at(-1));
  expect([then.items[0]!.folder, then.folders.find((f) => f.id === lab)!.up]).toEqual([uni, uni]);
});

it('a paper says what it was used for, and its folder cannot be a wrong one', async () => {
  const u = await person(), a = randomUUIDv7(), b = randomUUIDv7(), letter = randomUUIDv7();
  await t.db.asUser(u.id, (tx) => tx.insert(inboxSources).values({ id: letter, userId: u.id, kind: 'pdf', name: 'Syllabus', hash: 'x', pages: [{ text: 'Exam' }], status: 'found', found: [{ item: { type: 'later', title: 'Exam', scene: 'desk' }, check: [], quote: 'Exam', unclear: 'no', state: 'open' }] }));
  await u.send({ op: 'folder.create', id: a, name: 'A', up: null }, { op: 'folder.create', id: b, name: 'B', up: a });
  const { id } = await u.file('%PDF-1.7 x', 'pdf', letter);
  expect((await u.send({ op: 'letter.file', id: letter, folder: b, kind: 'syllabus' })).summary).toBe('A file lies in B now.');
  await u.send({ op: 'item.create', item: { type: 'later', title: 'Exam', scene: 'desk', folder: b } }, { op: 'letter.sort', id: letter, kept: [0], gone: [] });
  expect((await u.box.list(u.id)).papers).toMatchObject([{ id, folder: b, kind: 'syllabus', used: 'I read this: Exam out of it is in your plan.', size: 10 }]);
  await expect(u.send({ op: 'folder.update', id: a, up: b })).rejects.toMatchObject({ detail: 'A folder cannot lie in itself.' });
  // somebody else's folder is not there
  const other = await person();
  await expect(other.send({ op: 'item.create', item: { type: 'later', title: 'x', scene: 'desk', folder: a } })).rejects.toMatchObject({ detail: 'That folder is gone.' });
  await expect(other.box.open(other.id, id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

it('a file is what it says, comes back whole, and is thrown away for real only after a week', async () => {
  const u = await person(), f = randomUUIDv7();
  await expect(u.file('<script>alert(1)</script>')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  expect(existsSync(join(u.dir, u.id)) ? readdirSync(join(u.dir, u.id)) : []).toEqual([]);
  await u.send({ op: 'folder.create', id: f, name: 'F', up: null });
  const { id } = await u.file('%PDF-1.7 all of it'), { id: lost } = await u.file('%PDF-1.7 never put anywhere');
  await u.send({ op: 'paper.set', id, folder: f });
  expect(Buffer.concat(await (await u.box.open(u.id, id)).body.toArray()).toString()).toBe('%PDF-1.7 all of it');
  u.clock.add({ days: 2 }); await u.box.clean();
  expect(readdirSync(join(u.dir, u.id))).toEqual([id]); // the lost one is gone, this one stays
  expect((await u.all()).papers.map((p) => p.id)).not.toContain(lost);
  await u.send({ op: 'paper.drop', id });
  await u.box.clean();
  expect(readdirSync(join(u.dir, u.id))).toEqual([id]);
  u.clock.add({ days: 8 }); await u.box.clean();
  expect(readdirSync(join(u.dir, u.id))).toEqual([]);
  expect((await u.box.list(u.id)).used).toBe(0);
});
