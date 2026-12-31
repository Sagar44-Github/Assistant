import { randomUUIDv7 } from 'node:crypto';
import { type Readable, Transform } from 'node:stream';
import { and, type Db, desc, eq, folders, inboxSources, isNull, items, papers, sql, type Tx } from '@app/db';
import { AppError, type FolderInside, MOST, type Paper, type Papers, paperName, ROOM } from '@app/domain';
import { z } from 'zod';
import { doneBelow } from './folders.ts';
import type { Store } from './store.ts';

export const NewPaper = z.strictObject({ /** Made on the phone, so a second try is the same paper. An older app does not send one. */ id: z.uuid().default(() => randomUUIDv7()), form: z.enum(['pdf', 'photo', 'text']), name: paperName, /** The letter it came in with */ letter: z.uuid().optional() });
const TYPE = { pdf: 'application/pdf', photo: 'image/jpeg', text: 'text/plain; charset=utf-8' }, START = { pdf: Buffer.from('%PDF'), photo: Buffer.from([0xff, 0xd8, 0xff]), text: null };
const clean = (s: string) => s.replaceAll('\0', '');

/** The files behind the papers. A file belongs to nothing until a change puts it into a folder. If that never happens, it goes. */
export function createPapers({ db, store, now }: { db: Db; store: Store; now: () => Date }) {
  /** Also what is deleted and not thrown away yet */
  const space = async (tx: Tx) => Number((await tx.select({ n: sql<string>`coalesce(sum(${papers.size}), 0)` }).from(papers))[0]!.n);
  /** It did not work out. The mark first, then the file, then the note: if one of these breaks off as well, the cleaning does the rest. */
  const takeBack = async (userId: string, id: string, stored: string) => {
    const one = and(eq(papers.id, id), eq(papers.stored, stored));
    try {
      await db.asUser(userId, (tx) => tx.update(papers).set({ goneAt: now(), size: 0 }).where(one));
      await store.drop(stored);
      await db.asUser(userId, (tx) => tx.delete(papers).where(one));
    } catch { /* the cleaning finds it */ }
  };
  return {
    list: (userId: string): Promise<Papers> => db.look(userId, async (tx) => {
      const [l, used] = await Promise.all([tx.select({ id: papers.id, folder: papers.folderId, letter: papers.letterId, kind: papers.kind, form: papers.form, name: papers.name, url: papers.url, size: papers.size, used: papers.used, words: sql<boolean>`${papers.words} is not null`, peek: sql<string | null>`left(${papers.words}, 400)`, createdAt: papers.createdAt }).from(papers).where(isNull(papers.goneAt)).orderBy(desc(papers.createdAt)),
        space(tx)]);
      return { papers: l.map((p): Paper => ({ ...p, createdAt: p.createdAt.toISOString() })), used };
    }),
    /**
     * Stored while it comes in. What it says it is must be true, from its first bytes.
     * The files and the database cannot be changed in one step. So first a note says that a file is coming, marked as deleted. Then the file is stored, and only then the mark goes away.
     * Wherever it breaks off, nothing is shown, the cleaning finds what is left, and the phone can send the same `id` again without making a second paper.
     */
    async add(userId: string, { id, form, name, letter }: z.infer<typeof NewPaper>, body: Readable, length: number): Promise<{ id: string }> {
      if (length > MOST.megabytes * 1e6) throw new AppError('TOO_LARGE', `${MOST.megabytes} MB is the most for one file.`);
      const [full, [was]] = await db.look(userId, (tx) => Promise.all([space(tx), tx.select({ goneAt: papers.goneAt, size: papers.size, stored: papers.stored }).from(papers).where(eq(papers.id, id))]));
      const broken = was?.goneAt && was.stored && !was.size ? was.stored : null;
      if (was && !broken) { body.resume(); return { id }; } // it is here already, only the answer got lost
      if (length + full > ROOM.space) throw new AppError('TOO_LARGE', 'The free space is full. Delete papers you do not need any more, then try it again.');
      const at = now(), stored = form === 'text' ? null : `${userId}/${randomUUIDv7()}`, row = { id, userId, letterId: letter ?? null, form, name: clean(name), stored, createdAt: at };
      const twice = () => new AppError('CHANGED_MEANWHILE', 'This file is on its way already. Try it again in a moment.');
      let size = 0;
      if (stored) {
        if (broken) await store.drop(broken);
        const noted = await db.asUser(userId, async (tx) => {
          if (broken) await tx.delete(papers).where(and(eq(papers.id, id), eq(papers.stored, broken)));
          return tx.insert(papers).values({ ...row, goneAt: at }).onConflictDoNothing().returning({ id: papers.id });
        });
        if (!noted.length) { body.resume(); throw twice(); }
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
        let why: unknown;
        check.on('error', (e) => { why = e; });
        body.on('error', (e) => check.destroy(e)); // the phone goes away in the middle, or was gone before anybody listened
        if (body.destroyed) check.destroy(new Error('the phone went away'));
        try { await store.put(stored, body.pipe(check), TYPE[form], length); } catch (e) { body.unpipe(check); body.resume(); await takeBack(userId, id, stored); throw why ?? e; }
      } else body.resume();
      try {
        const there = await db.asUser(userId, async (tx) => {
          // the letter may have been read before its file was here. Locked, so its words come from one side or the other.
          const [l] = letter ? await tx.select({ pages: inboxSources.pages }).from(inboxSources).where(eq(inboxSources.id, letter)).for('update') : [], read = l?.pages.every((p) => 'text' in p) ? l.pages.map((p) => ('text' in p ? p.text : '')).join('\n\n').trim() : '';
          if (!stored) return tx.insert(papers).values({ ...row, words: read || null }).onConflictDoNothing().then(() => [row]);
          return tx.update(papers).set({ size, words: read || null, goneAt: null }).where(and(eq(papers.id, id), eq(papers.stored, stored))).returning({ id: papers.id });
        });
        if (!there.length) throw twice(); // a second try took over in the meantime
      } catch (e) { if (stored) await takeBack(userId, id, stored); throw e; }
      return { id };
    },
    /** The words in it, read on the device. Only once, and never over what was read before. */
    words: (userId: string, id: string, text: string) => db.asUser(userId, (tx) => tx.update(papers).set({ words: clean(text) }).where(and(eq(papers.id, id), isNull(papers.words)))).then(() => undefined),
    async open(userId: string, id: string) {
      const [p] = await db.look(userId, (tx) => tx.select({ form: papers.form, name: papers.name, stored: papers.stored, size: papers.size }).from(papers).where(and(eq(papers.id, id), isNull(papers.goneAt))));
      if (!p?.stored || p.form === 'link') throw new AppError('NOT_FOUND');
      return { ...p, type: TYPE[p.form], body: await store.get(p.stored) };
    },
    async read(userId: string, id: string) {
      const [p] = await db.look(userId, (tx) => tx.select({ words: papers.words }).from(papers).where(and(eq(papers.id, id), isNull(papers.goneAt))));
      if (!p) throw new AppError('NOT_FOUND');
      return { text: p.words ?? '' };
    },
    /** Can photos and files be kept right now? */
    room: () => store.check(),
    inside: (userId: string, id: string): Promise<FolderInside> => db.look(userId, async (tx) => {
      const [[f], all, done] = await Promise.all([tx.select({ page: folders.page }).from(folders).where(and(eq(folders.id, id), isNull(folders.goneAt))), doneBelow(tx, id), tx.select({ id: items.id, title: items.title }).from(items).where(and(eq(items.folderId, id), eq(items.status, 'done'))).orderBy(desc(items.updatedAt)).limit(50)]);
      if (!f) throw new AppError('NOT_FOUND');
      return { ...f, all, done };
    }),
    /** Every file of this user. The rows go with the account. */
    async burn(userId: string) { for (const p of await db.asUser(userId, (tx) => tx.select({ stored: papers.stored }).from(papers))) if (p.stored) await store.drop(p.stored); },
    /** Once a day: what was deleted a week ago, or never got a place. First the file, then the row, so nothing is left lying around. */
    async clean() {
      for (const p of await db.system.papersToThrow(now())) {
        try { if (p.stored) await store.drop(p.stored); } catch { continue; } // the place does not answer: it stays noted, and is tried again tomorrow
        await db.asUser(p.userId, (tx) => tx.delete(papers).where(eq(papers.id, p.id)));
      }
    },
  };
}
export type PaperBox = ReturnType<typeof createPapers>;
