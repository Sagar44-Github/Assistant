import { createHash, randomUUIDv7 } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { and, type Db, desc, eq, inboxSources, isNotNull, isNull, or, papers, type Tx } from '@app/db';
import { AppError, type Find, isReading, type KeptLetter, type Letter, MOST, type NewLetter, spotsOf, wordsOf } from '@app/domain';
import { type Answer, type Llm, promptOf } from '@app/llm';
import { doubtsIn, type Leaf, settled, weighty } from '@app/reader';
import { z } from 'zod';
import { notesFor } from './memory.ts';
import { paceNow } from './pace.ts';
import { here } from './planning.ts';
import { createBook, read } from './read.ts';

/** What the AI may answer about a picture: only the words in it. What they mean is asked afterwards, the same way as for every text. */
export const Seen = z.strictObject({ text: z.string(), clear: z.boolean() });
/** What the AI may answer about cut-out lines */
export const Lines = z.strictObject({ lines: z.array(z.strictObject({ n: z.number(), text: z.string() })) });
/** Dates and numbers that only the AI saw, not the reader on the phone */
const alone = (text: string, guess: string) => { const known = new Set(guess.toLowerCase().split(/\s+/)); return text.split(/\s+/).filter((w) => weighty(w) && !known.has(w.toLowerCase())); };
const HOLD = 12_000, SOON = 5 * 60_000, LATER = 60 * 60_000, TOGETHER = 20_000, FULL = 100, ROUNDS = 4;
const clean = (s: string) => s.replaceAll('\0', ' '); // the database cannot keep this one

/** The letters: kept first, then read, and put into the plan only by the user (through a change set, `letter.sort`). */
export function createInbox({ db, llm, now, onError }: { db: Db; llm: Llm; now: () => Date; onError: (e: unknown) => void }) {
  const busy = new Map<string, Promise<void>>(), open = (id: string) => and(eq(inboxSources.id, id), isNull(inboxSources.doneAt));
  const letters = (userId: string): Promise<Letter[]> => db.look(userId, async (tx) => (await tx.select({ id: inboxSources.id, kind: inboxSources.kind, name: inboxSources.name, status: inboxSources.status, why: inboxSources.why, finds: inboxSources.found, skipped: inboxSources.skipped, createdAt: inboxSources.createdAt })
    .from(inboxSources).where(isNull(inboxSources.doneAt)).orderBy(desc(inboxSources.createdAt))).map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })));

  async function look(userId: string, id: string) {
    const [l, around] = await db.asUser(userId, async (tx) => { const [row] = await tx.select().from(inboxSources).where(open(id)); return [row, row && { ...(await here(tx, userId, row.createdAt)), pace: await paceNow(tx) }] as const; }); // "tomorrow" counts from the day it was thrown in
    if (!l || !around || l.status !== 'waiting') return;
    const book = createBook(db, userId), put = (set: Partial<typeof inboxSources.$inferInsert>) => db.asUser(userId, (tx) => tx.update(inboxSources).set(set).where(and(open(id), eq(inboxSources.status, 'waiting'), eq(inboxSources.hash, l.hash)))).then(() => undefined); // another message was added meanwhile: then it is read once more
    const stop = (r: Extract<Answer<unknown>, { ok: false }>) => put(r.why === 'unclear' ? { status: 'failed', why: r.why } : { why: r.why, again: r.again ?? (llm.on ? new Date(now().getTime() + LATER) : null) });

    // A picture that was read is replaced by its words at once. So nothing is asked twice, and no picture stays longer than needed.
    const pages = [...l.pages], doubts = new Set<string>();
    for (const [k, p] of pages.entries()) {
      if (!('picture' in p)) continue;
      if ('lines' in p) { // the second reader. Without it the words stay marked, and nobody has to wait.
        const r = await llm.complete({ prompt: promptOf('lines'), text: `Copy the ${p.lines.length} numbered lines in this picture.`, images: [p.picture], schema: Lines, book });
        if (r.ok) for (const n of new Set(p.lines.map((x) => x[0]))) { const page = pages[n]; if (page && 'text' in page && page.from) pages[n] = settled(page as Leaf, p.lines.flatMap(([m, at, to], q) => { const a = r.data.lines.find((x) => x.n === q + 1); return m === n && a ? [{ at, to, text: clean(a.text) }] : []; })); }
        pages[k] = { text: '' };
        await put({ pages });
        continue;
      }
      const r = await llm.complete({ prompt: promptOf('look'), text: 'Copy the words in this picture.', images: [p.picture], schema: Seen, book });
      if (!r.ok) return stop(r);
      const text = clean(r.data.text);
      if (p.guess) for (const w of alone(text, p.guess)) doubts.add(w);
      pages[k] = { text, ...(!r.data.clear && { hard: true as const }) };
      await put({ pages });
    }
    const words = pages.flatMap((p) => ('text' in p ? [p] : [])), text = wordsOf(pages);
    for (const p of words) if (p.from) for (const w of doubtsIn(p as Leaf)) doubts.add(w);
    if (!text) return stop({ ok: false, why: 'unclear' });
    await db.asUser(userId, (tx) => tx.update(papers).set({ words: text }).where(and(eq(papers.letterId, id), isNull(papers.words)))); // its files know now what is written in them
    let { round, found } = l.part ?? { round: 0, found: [] as Find[] };
    const about = { text, today: around.today, areas: around.areas, pace: around.pace, doubts: [...doubts], notes: await notesFor(db, userId, `${l.name}\n${text}`) }, key = ({ item: i }: Find) => JSON.stringify([i.title.toLowerCase(), 'day' in i && i.day, 'from' in i && i.from, 'weekdays' in i && i.weekdays]);
    for (let left = 1; left && round < ROUNDS; round++) { // a very long one takes several rounds. What was read stays, also when the free limit is reached in between.
      const r = await read(llm, book, about, round);
      if (!r.ok) return r.why === 'unclear' && round ? put({ status: 'found', why: null, again: null, part: null, found, skipped: left }) : stop(r);
      left = r.left;
      const more = r.data.map((c): Find => ({ ...c, check: [...(words.some((p) => 'hard' in p && p.text.includes(c.quote)) ? ['The picture is hard to read.'] : []), ...c.check], state: 'open' }));
      found = [...found, ...more.filter((m) => !found.some((f) => key(f) === key(m)))];
      await put(left && round + 1 < ROUNDS ? { part: { round: round + 1, found } } : { status: 'found', why: null, again: null, part: null, found, skipped: left });
    }
  }
  /** Each letter is read once at a time. When the server goes to sleep in between, the timer starts it again. */
  function start(userId: string, id: string) {
    const known = busy.get(id);
    if (known) return known;
    const run = look(userId, id).catch(async (e: unknown) => { onError(e); await db.asUser(userId, (tx) => tx.update(inboxSources).set({ why: 'down', again: new Date(now().getTime() + SOON) }).where(open(id))); })
      .catch(onError).finally(() => busy.delete(id));
    busy.set(id, run);
    return run;
  }

  const hashOf = (pages: unknown) => createHash('sha256').update(JSON.stringify(pages)).digest('hex');
  const full = async (tx: Tx) => { if ((await tx.select({ id: inboxSources.id }).from(inboxSources).where(isNull(inboxSources.doneAt))).length >= FULL) throw new AppError('VALIDATION_FAILED', `${FULL} letters wait in your Inbox. Look through some of them first.`); };

  return {
    /** Forwarded in WhatsApp. What comes within a few seconds is one letter, so the timer starts the reading a little later. */
    pass: (userId: string, words: string) => db.alone(userId, async (tx) => {
      const text = clean(words), at = now(), again = new Date(at.getTime() + TOGETHER), all = await tx.select({ id: inboxSources.id, pages: inboxSources.pages }).from(inboxSources).where(and(isNull(inboxSources.doneAt), eq(inboxSources.status, 'waiting'), isNull(inboxSources.why), isNotNull(inboxSources.again)));
      const last = all.find((l) => !busy.has(l.id) && l.pages.length < MOST.pages), pages = [...(last?.pages ?? []), { text }];
      if (last) return void (await tx.update(inboxSources).set({ pages, hash: hashOf(pages), again, part: null }).where(open(last.id)));
      await full(tx);
      await tx.insert(inboxSources).values({ id: randomUUIDv7(), userId, kind: 'text', name: `WhatsApp: ${text.split('\n')[0]!.slice(0, 60)}`, hash: hashOf(pages), pages, again, createdAt: at });
    }),
    /** A photo or a file was forwarded there. It cannot come that way, and that is said, once. */
    lost: (userId: string) => db.alone(userId, async (tx) => {
      const hash = hashOf('lost');
      if ((await tx.select({ id: inboxSources.id }).from(inboxSources).where(and(isNull(inboxSources.doneAt), eq(inboxSources.hash, hash)))).length) return;
      await full(tx);
      await tx.insert(inboxSources).values({ id: randomUUIDv7(), userId, kind: 'file', name: 'A photo or file from WhatsApp did not come. Use Share there and choose this app', hash, pages: [{ text: '' }], status: 'failed', why: 'unclear', createdAt: now() });
    }),
    /** Kept first, so it is safe whatever happens next. The same thing twice is the same letter. */
    async submit(userId: string, { kind, name, pages, paper }: NewLetter): Promise<{ id: string }> {
      const kept = pages.map((p) => ('text' in p ? { ...p, text: clean(p.text) } : p)), hash = hashOf(kept);
      const id = await db.alone(userId, async (tx) => {
        const there = await tx.select({ id: inboxSources.id, hash: inboxSources.hash }).from(inboxSources).where(isNull(inboxSources.doneAt)), same = there.find((l) => l.hash === hash);
        const letter = same?.id ?? randomUUIDv7();
        // Letter and paper know each other from the first moment, or neither of it happens: without the paper there is no letter.
        if (paper && !(await tx.update(papers).set({ letterId: letter }).where(and(eq(papers.id, paper), isNull(papers.goneAt))).returning({ id: papers.id })).length) throw new AppError('NOT_FOUND', 'This paper is not here any more.');
        if (same && paper) { // it may have been read already, before this paper was here
          const [l] = await tx.select({ pages: inboxSources.pages }).from(inboxSources).where(eq(inboxSources.id, same.id)), words = l?.pages.every((p) => 'text' in p) ? wordsOf(l.pages) : '';
          if (words) await tx.update(papers).set({ words }).where(and(eq(papers.id, paper), isNull(papers.words)));
        }
        if (same) return letter;
        if (there.length >= FULL) throw new AppError('VALIDATION_FAILED', `${FULL} letters wait in your Inbox. Look through some of them first.`);
        const row = { id: letter, userId, kind, name: clean(name), hash, pages: kept, createdAt: now() };
        await tx.insert(inboxSources).values(row);
        return row.id;
      });
      void start(userId, id);
      return { id };
    },
    /** `wait`: while something is being read, the answer comes when it is done, or after a while. So the app never has to ask every second. */
    async list(userId: string, wait = false) {
      const all = await letters(userId), reading = all.filter(isReading);
      if (!wait || !reading.length) return all;
      await Promise.race([...reading.map((l) => start(userId, l.id)), sleep(HOLD, undefined, { ref: false })]);
      return letters(userId);
    },
    /** Sorted long ago, and their words are still there because the user wants it */
    kept: (userId: string): Promise<KeptLetter[]> => db.look(userId, async (tx) => (await tx.select({ id: inboxSources.id, name: inboxSources.name, createdAt: inboxSources.createdAt }).from(inboxSources).where(and(isNotNull(inboxSources.doneAt), inboxSources.keep)).orderBy(desc(inboxSources.createdAt)).limit(200)).map((l) => ({ ...l, createdAt: l.createdAt.toISOString() }))),
    /** The words of one letter, as they were read */
    async text(userId: string, id: string) {
      const [l] = await db.look(userId, (tx) => tx.select({ pages: inboxSources.pages, found: inboxSources.found }).from(inboxSources).where(and(eq(inboxSources.id, id), or(isNull(inboxSources.doneAt), inboxSources.keep))));
      if (!l) throw new AppError('NOT_FOUND');
      return { text: wordsOf(l.pages), spots: spotsOf(l.pages, l.found) };
    },
    /** The user does not want to wait */
    async again(userId: string, id: string) {
      await db.asUser(userId, (tx) => tx.update(inboxSources).set({ status: 'waiting', why: null, again: null }).where(and(open(id), eq(inboxSources.found, []))));
      void start(userId, id);
    },
    /** Called every minute. It does not wait for the reading, because reminders are more important. */
    async readWaiting() {
      if (llm.on) for (const l of await db.system.lettersToRead(now())) void start(l.userId, l.id);
    },
    settled: () => Promise.all(busy.values()).then(() => undefined),
  };
}
export type Inbox = ReturnType<typeof createInbox>;
