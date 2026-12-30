import { and, desc, eq, inArray, type Db, messages, mistakes } from '@app/db';
import { AppError, type NewWrong, type Wrong } from '@app/domain';
import type { Changes } from './changes.ts';
import { here, seen } from './planning.ts';

/** "This was wrong": the note behind the button. It changes nothing in the plan, and holds no words. */
export function createWrong({ db, changes, now }: { db: Db; changes: Pick<Changes, 'plan'>; now: () => Date }) {
  return {
    async keep(userId: string, w: NewWrong): Promise<void> {
      if (w.at === 'plan') await changes.plan(userId); // first the day it really is
      await db.asUser(userId, async (tx) => {
        let data: Record<string, unknown>;
        if (w.at === 'plan') data = await seen(tx, await here(tx, userId, now()), w.item);
        else {
          const [l] = await tx.select().from(messages).where(and(eq(messages.id, w.line), eq(messages.who, 'app')));
          if (!l) throw new AppError('NOT_FOUND');
          data = { line: l.id, at: l.createdAt.toISOString(), by: l.data.by ?? null, did: l.data.did ?? null, changed: !!l.data.change, picks: l.data.picks?.length ?? 0 };
        }
        await tx.insert(mistakes).values({ id: w.id, userId, at: w.at, why: w.why, data, createdAt: now() }).onConflictDoNothing();
      });
    },
    list: (userId: string): Promise<Wrong[]> => db.asUser(userId, async (tx) => {
      const all = await tx.select().from(mistakes).orderBy(desc(mistakes.createdAt)).limit(100), ids = all.flatMap((m) => (typeof m.data['line'] === 'string' ? [m.data['line']] : []));
      const answers = ids.length ? await tx.select({ id: messages.id, data: messages.data }).from(messages).where(inArray(messages.id, ids)) : [], asked = answers.flatMap((a) => (a.data.to ? [a.data.to] : []));
      const said = new Map((asked.length ? await tx.select({ id: messages.id, text: messages.text }).from(messages).where(inArray(messages.id, asked)) : []).map((m) => [m.id, m.text])), to = new Map(answers.map((a) => [a.id, a.data.to]));
      return all.map(({ id, at, why, createdAt, data: { line, ...data } }) => ({ id, at, why, when: createdAt.toISOString(), said: said.get(to.get(String(line)) ?? '') ?? null, data }));
    }),
    drop: async (userId: string, ids: string[]): Promise<void> => { await db.asUser(userId, (tx) => tx.delete(mistakes).where(inArray(mistakes.id, ids))); },
  };
}
export type WrongBook = ReturnType<typeof createWrong>;
