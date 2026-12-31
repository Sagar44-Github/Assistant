import { randomUUIDv7 } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { inflateRawSync } from 'node:zlib';
import { asc, changeSets, type Db, folders, inboxSources, isNull, items, papers, users } from '@app/db';
import { type Changed, type Op, type OwnPage, type Proposal } from '@app/domain';
import type { Llm } from '@app/llm';
import { fakeClock, testDatabase } from '@app/testkit';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAccount, createChanges, createInbox, createPapers, folderStore, search, type Store } from './index.ts';
import { notesFor } from './memory.ts';

let t: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());

async function person() {
  const id = randomUUIDv7(), clock = fakeClock('2026-12-29T08:00:00Z'), dir = mkdtempSync(join(tmpdir(), 'papers-')), changes = createChanges({ db: t.db, now: clock.now }), box = createPapers({ db: t.db, now: clock.now, store: folderStore(dir) });
  await t.db.asUser(id, (tx) => tx.insert(users).values({ id, email: `${id}@example.com`, displayName: 'Someone' }));
  const asks: string[] = [], send = async (...ops: Op[]) => { const r = await changes.apply(id, randomUUIDv7(), ops) as Changed | Proposal; if ('ask' in r) { asks.push(r.ask); return changes.apply(id, randomUUIDv7(), ops, r.seq) as Promise<Changed>; } return r; };
  const all = () => t.db.asUser(id, async (tx) => ({ folders: (await tx.select().from(folders).orderBy(asc(folders.id))).map((f) => ({ ...f, updatedAt: null })), papers: await tx.select().from(papers).where(isNull(papers.goneAt)).orderBy(asc(papers.id)), // what is deleted goes for real in a week
     items: (await tx.select().from(items).orderBy(asc(items.id))).map((i) => ({ ...i, updatedAt: null })), letters: await tx.select().from(inboxSources) }));
  const file = (text: string, form: 'pdf' | 'photo' = 'pdf', letter?: string, paper = randomUUIDv7(), of = box) => of.add(id, { id: paper, form, name: 'A file', ...(letter && { letter }) }, Readable.from([Buffer.from(text.slice(0, 2)), Buffer.from(text.slice(2))]), text.length);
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
  expect(await u.box.read(u.id, id)).toEqual({ text: 'Exam' }); // the letter was read before the file was here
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
  expect(readdirSync(join(u.dir, u.id))).toHaveLength(1); // the lost one is gone, this one stays
  expect((await u.all()).papers.map((p) => p.id)).not.toContain(lost);
  await u.send({ op: 'paper.drop', id });
  await u.box.clean();
  expect(readdirSync(join(u.dir, u.id))).toHaveLength(1);
  u.clock.add({ days: 8 }); await u.box.clean();
  expect(readdirSync(join(u.dir, u.id))).toEqual([]);
  expect((await u.box.list(u.id)).used).toBe(0);
});

it('when it breaks off, nothing is left lying around, and the same photo sent again is one paper', async () => {
  const u = await person(), id = randomUUIDv7(), there = () => (existsSync(join(u.dir, u.id)) ? readdirSync(join(u.dir, u.id)).length : 0), rows = () => t.db.asUser(u.id, (tx) => tx.select().from(papers));
  const disk = folderStore(u.dir), other = (store: Partial<Store>, db: Partial<Db> = {}) => createPapers({ db: { ...t.db, ...db }, now: u.clock.now, store: { ...disk, ...store } }), read = createInbox({ db: t.db, llm: { on: false, complete: async () => ({ ok: false, why: 'off' }) } as unknown as Llm, now: u.clock.now, onError: (e) => { throw e; } });
  const letter = { kind: 'photo' as const, name: 'A file', pages: [{ text: 'Exam on 12 February' }] };
  // the place for the files does not answer: no paper, no file, and a letter cannot be made for it
  await expect(u.file('\xff\xd8\xff', 'pdf', undefined, id, other({ put: () => Promise.reject(new Error('down')) }))).rejects.toThrow('down');
  await expect(read.submit(u.id, { ...letter, paper: id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  expect([await rows(), there(), await read.list(u.id, false)]).toEqual([[], 0, []]);
  // the phone goes away in the middle
  const cut = Readable.from((async function* () { yield Buffer.from('%PDF-1.7 ha'); throw new Error('gone'); })());
  await expect(u.box.add(u.id, { id, form: 'pdf', name: 'A file' }, cut, 100)).rejects.toThrow();
  const dead = Readable.from([Buffer.from('%PDF-1.7')]); dead.destroy(); // it was gone before anybody listened
  await expect(u.box.add(u.id, { id, form: 'pdf', name: 'A file' }, dead, 100)).rejects.toThrow();
  expect([await rows(), there()]).toEqual([[], 0]);
  // the file is stored, then the database fails. Taking it back works, or it fails as well and the cleaning does it.
  for (const lasting of [false, true]) {
    let n = 0; const db = { asUser: ((...a: Parameters<Db['asUser']>) => (++n === 2 || (lasting && n > 2) ? Promise.reject(new Error('no database')) : t.db.asUser(...a))) as Db['asUser'] };
    await expect(u.file('%PDF-1.7 b', 'pdf', undefined, id, other({}, db))).rejects.toThrow('no database');
    expect([(await rows()).length, there(), (await u.box.list(u.id)).papers]).toEqual(lasting ? [1, 1, []] : [0, 0, []]);
  }
  // now it works: sent again, sent twice, and sent once more after the answer got lost
  await u.file('%PDF-1.7 b', 'pdf', undefined, id); await u.file('%PDF-1.7 b', 'pdf', undefined, id);
  expect([(await rows()).map((p) => [p.id, p.size, p.goneAt]), there()]).toEqual([[[id, 10, null]], 1]);
  const twin = randomUUIDv7(), both = await Promise.allSettled([1, 2].map(() => u.file('%PDF-1.7 c', 'pdf', undefined, twin)));
  expect(both.some((r) => r.status === 'fulfilled')).toBe(true); expect([(await u.box.list(u.id)).papers.length, there()]).toEqual([2, 2]);
  // the letter and its paper know each other, also when it is sent twice
  const a = await read.submit(u.id, { ...letter, paper: id }), b = await read.submit(u.id, { ...letter, paper: id });
  expect([b, (await rows()).find((p) => p.id === id)!.letterId, (await read.list(u.id, false)).length]).toEqual([a, a.id, 1]);
});

it('what is left of a try that nobody finished is thrown away after a week', async () => {
  const u = await person(), id = randomUUIDv7(); let n = 0;
  const half = createPapers({ db: { ...t.db, asUser: ((...a: Parameters<Db['asUser']>) => (++n > 1 ? Promise.reject(new Error('no database')) : t.db.asUser(...a))) as Db['asUser'] }, now: u.clock.now, store: folderStore(u.dir) });
  await expect(u.file('%PDF-1.7 b', 'pdf', undefined, id, half)).rejects.toThrow('no database');
  expect(readdirSync(join(u.dir, u.id))).toHaveLength(1);
  u.clock.add({ days: 8 }); await u.box.clean();
  expect(readdirSync(join(u.dir, u.id))).toEqual([]);
});

it('what is written down is found again, and goes along when the AI guesses how long something takes', async () => {
  const [u, other] = [await person(), await person()], chem = randomUUIDv7(), paper = (await u.file('%PDF-1.7 x')).id;
  await u.box.words(u.id, paper, 'Week 1: atoms\nWeek 2: acids and bases. Read chapter 4\nMidterm on 12 February');
  await u.send({ op: 'folder.create', id: chem, name: 'Chemistry', up: null }, { op: 'folder.write', id: chem, page }, { op: 'paper.set', id: paper, folder: chem, kind: 'syllabus' });
  expect(await search(t.db, u.id, 'where did I write about acids?')).toEqual([{ kind: 'paper', id: paper, folder: chem, name: 'A file', line: 'Week 2: acids and bases.' }]);
  expect(await search(t.db, u.id, '100% slow')).toMatchObject([{ kind: 'page', id: chem, line: 'Slow in chemistry' }]);
  expect(await search(t.db, other.id, 'acids slow')).toEqual([]);
  const notes = await notesFor(t.db, u.id, 'Chemistry problem set by Friday');
  expect(notes).toContain('Slow in chemistry'); expect(notes).toContain('Syllabus: Week 1');
  expect(await notesFor(t.db, u.id, 'Buy milk')).toBe('');
});

it('gives everything along as one zip file, and nothing is left after the account was deleted', async () => {
  const a = await person(), b = await person(), account = createAccount({ db: t.db, papers: a.box, now: a.clock.now }), up = randomUUIDv7(), paper = (await a.file('%PDF-1.7 my own words')).id, twin = (await a.file('%PDF-1.7 the second')).id;
  await a.send({ op: 'folder.create', id: up, up: null, name: 'Physics: 1/2' } as Op);
  await a.send({ op: 'paper.set', id: paper, folder: up }, { op: 'paper.set', id: twin, folder: up });
  await b.send({ op: 'folder.create', id: randomUUIDv7(), up: null, name: 'Not mine' } as Op);
  const zip = Buffer.concat(await (await account.everything(a.id)).toArray()), end = zip.length - 22, found = new Map<string, Buffer>();
  for (let at = zip.readUInt32LE(end + 16), i = 0; i < zip.readUInt16LE(end + 10); i++) { // read back from its own list of contents
    const n = zip.readUInt16LE(at + 28), start = zip.readUInt32LE(at + 42), from = start + 30 + zip.readUInt16LE(start + 26);
    found.set(zip.toString('utf8', at + 46, at + 46 + n), inflateRawSync(zip.subarray(from, from + zip.readUInt32LE(at + 20))));
    at += 46 + n;
  }
  expect([...found.keys()]).toEqual(['everything.json', 'papers/Physics_ 1_2/A file.pdf', 'papers/Physics_ 1_2/A file 2.pdf']);
  expect(found.get('papers/Physics_ 1_2/A file.pdf')!.toString()).toBe('%PDF-1.7 my own words');
  const all = JSON.parse(found.get('everything.json')!.toString()) as Record<string, { name?: string }[]>;
  expect(all['folders']!.map((f) => f.name)).toEqual(['Physics: 1/2']);
  expect(JSON.stringify(all)).not.toContain(`${a.id}/`); // where a file is stored is nobody's business

  await account.leave(a.id);
  const rows = async (id: string) => t.db.asUser(id, async (tx) => (await tx.select().from(users)).length + (await tx.select().from(folders)).length);
  expect([await rows(a.id), await rows(b.id), readdirSync(a.dir, { recursive: true }).filter((f) => String(f).includes(paper) || String(f).includes(twin))]).toEqual([0, 2, []]);
});

it('old changes go after a month, but the last one can still be taken back', async () => {
  const u = await person(), one = randomUUIDv7(), two = randomUUIDv7(), left = () => t.db.asUser(u.id, (tx) => tx.select({ id: changeSets.id }).from(changeSets));
  await u.send({ op: 'folder.create', id: one, up: null, name: 'One' });
  const last = await u.send({ op: 'folder.create', id: two, up: null, name: 'Two' }) as Changed;
  await t.db.asUser(u.id, (tx) => tx.update(changeSets).set({ createdAt: new Date('2026-11-01T08:00:00Z') }));
  await t.db.system.cleanup(u.clock.now());
  expect(await left()).toEqual([{ id: last.id }]);
  await u.changes.undo(u.id, last.id);
  expect((await u.all()).folders.map((f) => [f.name, !!f.goneAt])).toContainEqual(['One', false]);
});
