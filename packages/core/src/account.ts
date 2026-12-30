import { randomUUIDv7 } from 'node:crypto';
import { Readable } from 'node:stream';
import { auditLog, changeSets, count, type Db, dayChanges, devices, eq, folders, gte, inboxSources, isNull, items, llmCalls, messages, mistakes, notifications, papers, planEntries, users } from '@app/db';
import type { PaperBox } from './papers.ts';
import { zip } from './zip.ts';

const END = { pdf: '.pdf', photo: '.jpg' }, safe = (s: string) => s.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').replace(/^\.+|[. ]+$/g, '_');

/** All that belongs to one user: to take along, and to delete for good. */
export function createAccount({ db, papers: box, now }: { db: Db; papers: Pick<PaperBox, 'open' | 'burn'>; now: () => Date }) {
  /** Everything in one readable file, and next to it the papers in their folders. Keys and places of storage stay here, they are of no use to anybody. */
  async function* parts(userId: string) {
    const all = <T>(work: Parameters<typeof db.asUser<T>>[1]) => db.asUser(userId, work), files = await all((tx) => tx.select({ id: papers.id, folder: papers.folderId, form: papers.form, name: papers.name, stored: papers.stored }).from(papers).where(isNull(papers.goneAt))), dirs = await all((tx) => tx.select({ id: folders.id, up: folders.upId, name: folders.name }).from(folders));
    const lists: Record<string, () => Promise<object[]>> = {
      you: async () => (await all((tx) => tx.select().from(users))).map((u) => ({ ...u, calendar: !!u.calendar })), things: () => all((tx) => tx.select().from(items)), plan: () => all((tx) => tx.select().from(planEntries)), days: () => all((tx) => tx.select().from(dayChanges)), folders: () => all((tx) => tx.select().from(folders)),
      papers: async () => (await all((tx) => tx.select().from(papers))).map((p) => ({ ...p, stored: undefined })), letters: () => all((tx) => tx.select().from(inboxSources)), talk: () => all((tx) => tx.select().from(messages)),
      changes: () => all((tx) => tx.select({ id: changeSets.id, summary: changeSets.summary, status: changeSets.status, createdAt: changeSets.createdAt }).from(changeSets)), calls: () => all((tx) => tx.select().from(notifications)),
      phones: () => all((tx) => tx.select({ label: devices.label, addedAt: devices.createdAt }).from(devices)), questionsToTheAi: () => all((tx) => tx.select().from(llmCalls)), account: () => all((tx) => tx.select().from(auditLog)), whatWasWrong: () => all((tx) => tx.select().from(mistakes)),
    };
    yield { name: 'everything.json', body: Readable.from((async function* () {
      let first = true;
      for (const [name, read] of Object.entries(lists)) { yield Buffer.from(`${first ? '{' : ','}\n"${name}": ${JSON.stringify(await read(), null, 1)}`); first = false; } // one table after the other, so only one is in memory
      yield Buffer.from('\n}\n');
    })()) };
    const way = (id: string | null): string => { const d = dirs.find((f) => f.id === id); return d ? `${way(d.up)}${safe(d.name)}/` : ''; }, used = new Set<string>();
    for (const p of files) {
      if (!p.stored || (p.form !== 'pdf' && p.form !== 'photo')) continue;
      const end = END[p.form], plain = safe(p.name.toLowerCase().endsWith(end) ? p.name.slice(0, -end.length) : p.name);
      let name = `papers/${way(p.folder)}${plain}${end}`;
      for (let i = 2; used.has(name.toLowerCase()); i++) name = `papers/${way(p.folder)}${plain} ${i}${end}`;
      used.add(name.toLowerCase());
      yield { name, body: (await box.open(userId, p.id)).body };
    }
  }
  return {
    async everything(userId: string) {
      await db.asUser(userId, (tx) => tx.insert(auditLog).values({ id: randomUUIDv7(), userId, action: 'exported' }));
      return Readable.from(zip(parts(userId), now()), { objectMode: false });
    },
    /** For good. The files first: if the storage does not answer, the account is still there and it can be tried again. */
    async leave(userId: string) { await box.burn(userId); await db.asUser(userId, (tx) => tx.delete(users).where(eq(users.id, userId))); },
    /** Questions to the AI since midnight in UTC, when the free day begins */
    asked: (userId: string) => db.asUser(userId, async (tx) => (await tx.select({ n: count() }).from(llmCalls).where(gte(llmCalls.createdAt, new Date(new Date(now()).setUTCHours(0, 0, 0, 0)))))[0]!.n),
  };
}
