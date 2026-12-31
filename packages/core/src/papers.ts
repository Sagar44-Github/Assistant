import { randomUUIDv7 } from 'node:crypto';
import { type Readable, Transform } from 'node:stream';
import { and, type Db, desc, eq, folders, inboxSources, isNull, items, papers, sql } from '@app/db';
import { AppError, type FolderInside, MOST, type Paper, type Papers, paperName, ROOM } from '@app/domain';
import { z } from 'zod';
import { doneBelow } from './folders.ts';
import type { Store } from './store.ts';

export const NewPaper = z.strictObject({ form: z.enum(['pdf', 'photo', 'text']), name: paperName, /** The letter it came in with */ letter: z.uuid().optional() });
const TYPE = { pdf: 'application/pdf', photo: 'image/jpeg', text: 'text/plain; charset=utf-8' }, START = { pdf: Buffer.from('%PDF'), photo: Buffer.from([0xff, 0xd8, 0xff]), text: null };
const clean = (s: string) => s.replaceAll('\0', '');

/** The files behind the papers. A file belongs to nothing until a change puts it into a folder. If that never happens, it goes. */
export function createPapers({ db, store, now }: { db: Db; store: Store; now: () => Date }) {
  const space = (userId: string) => db.asUser(userId, async (tx) => Number((await tx.select({ n: sql<string>`coalesce(sum(${papers.size}), 0)` }).from(papers))[0]!.n));
  return {
    list: (userId: string): Promise<Papers> => db.asUser(userId, async (tx) => {
      const l = await tx.select({ id: papers.id, folder: papers.folderId, letter: papers.letterId, kind: papers.kind, form: papers.form, name: papers.name, url: papers.url, size: papers.size, used: papers.used, words: sql<boolean>`${papers.words} is not null`, peek: sql<string | null>`left(${papers.words}, 400)`, createdAt: papers.createdAt }).from(papers).where(isNull(papers.goneAt)).orderBy(desc(papers.createdAt));
      const [s] = await tx.select({ n: sql<string>`coalesce(sum(${papers.size}), 0)` }).from(papers); // also what is deleted and not thrown away yet
      return { papers: l.map((p): Paper => ({ ...p, createdAt: p.createdAt.toISOString() })), used: Number(s!.n) };
    }),
    /** Stored while it comes in. What it says it is must be true, from its first bytes. */
    async add(userId: string, { form, name, letter }: z.infer<typeof NewPaper>, body: Readable, length: number): Promise<{ id: string }> {
      const id = randomUUIDv7(), stored = form === 'text' ? null : `${userId}/${id}`;
      if (length > MOST.megabytes * 1e6) throw new AppError('TOO_LARGE', `${MOST.megabytes} MB is the most for one file.`);
      if (length + (await space(userId)) > ROOM.space) throw new AppError('TOO_LARGE', 'The free space is full. Delete papers you do not need any more, then try it again.');
      let size = 0;
      if (stored) {
        let head = Buffer.alloc(0), seen = false;
        const want = START[form]!, wrong = () => new AppError('VALIDATION_FAILED', 'This is not the kind of file it says it is.');
        const check = new Transform({
          transform(chunk: Buffer, _enc, done) {
            size += chunk.length;
            if (size > MOST.megabytes * 1e6) return done(new AppError('TOO_LARGE', `${MOST.megabytes} MB is the most for one file.`));
            if (!seen) { head = Buffer.concat([head, chunk]); if (head.length < want.length) return done(); seen = true; return head.subarray(0, want.length).equals(want) ? done(null, head) : done(wrong()); }
            done(null, chunk);
          },
          flush(done) { done(seen ? null : wrong()); },
        });
        body.on('error', (e) => check.destroy(e));
        let broken: unknown;
        check.on('error', (e) => { broken = e; });
        try { await store.put(stored, body.pipe(check), TYPE[form], length); } catch (e) { body.unpipe(check); body.resume(); await store.drop(stored).catch(() => {}); throw broken ?? e; }
      } else body.resume();
      await db.asUser(userId, async (tx) => {
        // the letter may have been read before its file was here. Locked, so its words come from one side or the other.
        const [l] = letter ? await tx.select({ pages: inboxSources.pages }).from(inboxSources).where(eq(inboxSources.id, letter)).for('update') : [], read = l?.pages.every((p) => 'text' in p) ? l.pages.map((p) => ('text' in p ? p.text : '')).join('\n\n').trim() : '';
        await tx.insert(papers).values({ id, userId, letterId: letter ?? null, form, name: clean(name), stored, size, words: read || null, createdAt: now() });
      });
      return { id };
    },
    /** The words in it, read on the device. Only once, and never over what was read before. */
    words: (userId: string, id: string, text: string) => db.asUser(userId, (tx) => tx.update(papers).set({ words: clean(text) }).where(and(eq(papers.id, id), isNull(papers.words)))).then(() => undefined),
    async open(userId: string, id: string) {
      const [p] = await db.asUser(userId, (tx) => tx.select({ form: papers.form, name: papers.name, stored: papers.stored, size: papers.size }).from(papers).where(and(eq(papers.id, id), isNull(papers.goneAt))));
      if (!p?.stored || p.form === 'link') throw new AppError('NOT_FOUND');
      return { ...p, type: TYPE[p.form], body: await store.get(p.stored) };
    },
    async read(userId: string, id: string) {
      const [p] = await db.asUser(userId, (tx) => tx.select({ words: papers.words }).from(papers).where(and(eq(papers.id, id), isNull(papers.goneAt))));
      if (!p) throw new AppError('NOT_FOUND');
      return { text: p.words ?? '' };
    },
    /** It was given to the reader with this letter, so what is found in it can be written on it. */
    letter: (userId: string, id: string, letter: string) => db.asUser(userId, (tx) => tx.update(papers).set({ letterId: letter }).where(eq(papers.id, id))).then(() => undefined),
    inside: (userId: string, id: string): Promise<FolderInside> => db.asUser(userId, async (tx) => {
      const [f] = await tx.select({ page: folders.page }).from(folders).where(and(eq(folders.id, id), isNull(folders.goneAt)));
      if (!f) throw new AppError('NOT_FOUND');
      return { ...f, all: await doneBelow(tx, id), done: await tx.select({ id: items.id, title: items.title }).from(items).where(and(eq(items.folderId, id), eq(items.status, 'done'))).orderBy(desc(items.updatedAt)).limit(50) };
    }),
    /** Every file of this user. The rows go with the account. */
    async burn(userId: string) { for (const p of await db.asUser(userId, (tx) => tx.select({ stored: papers.stored }).from(papers))) if (p.stored) await store.drop(p.stored); },
    /** Once a day: what was deleted a week ago, or never got a place. First the file, then the row, so nothing is left lying around. */
    async clean() {
      for (const p of await db.system.papersToThrow(now())) { if (p.stored) await store.drop(p.stored); await db.asUser(p.userId, (tx) => tx.delete(papers).where(eq(papers.id, p.id))); }
    },
  };
}
export type PaperBox = ReturnType<typeof createPapers>;
