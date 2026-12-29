import { randomUUIDv7 } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { auditLog, changeSets, type Db, desc, eq, items, type Overflow, planEntries, sql, type Tx, users } from '@app/db';
import { addDays, AppError, type Changed, clock, dayWords, type InverseOp, mins, minuteOf, moment, type NewItem, type Op, type Plan, wall } from '@app/domain';
import { followTheDay, here, lock, type Now, picture, putBack, remind, replan, runtime, view } from './planning.ts';

// The only place that changes what belongs to the user. Each change knows its exact opposite, and one line says what happened.

const FAR = 730, at = (d: Date, tz: string) => clock(wall(d, tz).minute);
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1), names = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);

function newRow(i: NewItem, n: Now): typeof items.$inferInsert {
  const row = { id: randomUUIDv7(), userId: n.userId, type: i.type, title: i.title, scene: i.scene, createdAt: n.at }, when = (t: string) => moment(i.day, minuteOf(t), n.tz);
  if (i.day > addDays(n.today, FAR)) throw new AppError('VALIDATION_FAILED', 'That is more than two years away.');
  if (i.day < n.today) throw new AppError('VALIDATION_FAILED', 'That day is already over.');
  if (i.type === 'event') return { ...row, day: i.day };
  if (i.type === 'work') {
    const dueAt = i.time ? when(i.time) : null;
    if (dueAt && dueAt <= n.at) throw new AppError('VALIDATION_FAILED', 'That time is already over.');
    return { ...row, ...(dueAt ? { dueAt } : { day: i.day }), effortMin: i.minutes, leftMin: i.minutes };
  }
  if (i.from === i.to) throw new AppError('VALIDATION_FAILED', 'It starts and ends at the same time.');
  const endAt = i.to > i.from ? when(i.to) : moment(i.day, minuteOf(i.to) + 1440, n.tz); // until after midnight
  if (endAt <= n.at) throw new AppError('VALIDATION_FAILED', 'That time is already over.');
  return { ...row, startAt: when(i.from), endAt };
}

const itemOf = async (tx: Tx, id: string) => { const [i] = await tx.select().from(items).where(eq(items.id, id)); if (!i) throw new AppError('NOT_FOUND'); return i; };
const meanwhile = () => new AppError('CHANGED_MEANWHILE', 'This changed in the meantime. Look again.');
/** What it was about, so the summary can speak of it after the plan is made. */
type Did = { back: InverseOp; id?: string; title?: string; words?: string };

async function run(tx: Tx, n: Now, op: Op | InverseOp): Promise<Did> {
  switch (op.op) {
    case 'item.create': {
      const row = newRow(op.item, n);
      await tx.insert(items).values(row);
      return { back: { op: 'item.archive', id: row.id }, id: row.id, title: row.title };
    }
    case 'item.archive': {
      const i = await itemOf(tx, op.id);
      if (i.status === 'archived') throw meanwhile();
      await tx.update(items).set({ status: 'archived' }).where(eq(items.id, i.id));
      return { back: { op: 'item.restore', id: i.id, status: i.status }, title: i.title, words: `${i.title} is deleted.` };
    }
    case 'item.restore':
      await tx.update(items).set({ status: op.status }).where(eq(items.id, op.id));
      return { back: { op: 'item.archive', id: op.id } };
    case 'entry.done': {
      const [e] = await tx.select().from(planEntries).where(eq(planEntries.id, op.id)), i = e && (await itemOf(tx, e.itemId));
      if (!e || !i || i.status === 'archived' || e.status !== (op.done ? 'planned' : 'done')) throw meanwhile(); // the plan was made new, or it is done already
      const leftMin = op.done ? Math.max(0, i.leftMin! - e.plannedMin) : Math.min(i.effortMin!, i.leftMin! + e.plannedMin), over = leftMin === 0;
      await tx.update(planEntries).set({ status: op.done ? 'done' : 'planned' }).where(eq(planEntries.id, e.id));
      await tx.update(items).set({ leftMin, status: over ? 'done' : 'open', completedAt: over ? n.at : null }).where(eq(items.id, i.id));
      return { back: { op: 'entry.done', id: e.id, done: !op.done }, title: i.title, words: !op.done ? `${i.title} is open again.` : over ? `${i.title} is done.` : `This part of ${i.title} is done. ${cap(mins(leftMin))} to go.` };
    }
    case 'settings.update': {
      await tx.update(users).set({ timezone: op.timezone });
      return { back: { op: 'settings.update', timezone: n.tz }, words: `Your days now follow ${new Intl.DateTimeFormat('en-GB', { timeZone: op.timezone, timeZoneName: 'longGeneric' }).formatToParts(n.at).find((x) => x.type === 'timeZoneName')!.value}.` };
    }
  }
}

/** Where did the new thing go? With days and numbers from the plan. */
function placed(p: Plan, id: string, n: Now) {
  const i = p.items.find((x) => x.id === id)!, parts = p.entries.filter((e) => e.itemId === id), first = parts[0], none = p.overflow.find((o) => o.itemId === id), on = (day: string) => dayWords(day, p.day);
  if (i.type === 'event') return `${i.title} is ${on(i.day)}.`;
  if (i.type === 'fixed') return `${i.title} is ${on(i.day)}, ${at(new Date(i.at!), n.tz)} to ${at(new Date(i.end!), n.tz)}.`;
  const late = none ? `${mins(none.minutes)} of ${i.title} found no room in time.` : '';
  if (!first) return late;
  const by = first.by ? `, by ${at(new Date(first.by), n.tz)}` : ', as soon as you can';
  return `${parts.length > 1 ? `${i.title} is in ${parts.length} parts, the first ${on(first.day)}` : `${i.title} is ${on(first.day)}`}${by}.${late && ` ${late}`}`;
}

export function createChanges({ db, now }: { db: Db; now: () => Date }) {
  const locked = <T>(userId: string, work: (tx: Tx, n: Now) => Promise<T>) => db.asUser(userId, async (tx) => {
    await lock(tx, userId);
    const n = await here(tx, userId, now());
    await followTheDay(tx, n);
    return work(tx, n);
  });
  /** The rows of the items that found less room than before. Nobody may lose a place without hearing it. */
  const lost = (before: Overflow, p: Plan, mine: Set<string>) => p.overflow.filter((o) => !mine.has(o.itemId) && o.minutes > (before.find((b) => b.itemId === o.itemId)?.minutes ?? 0)).map((o) => p.items.find((i) => i.id === o.itemId)?.title ?? '').filter(Boolean);

  return {
    plan: (userId: string) => locked(userId, view),

    /** All of it or nothing. The same key a second time gives the first answer and changes nothing. */
    apply: (userId: string, key: string, ops: Op[]): Promise<Changed> => locked(userId, async (tx, n) => {
      const [known] = await tx.select().from(changeSets).where(eq(changeSets.idempotencyKey, key));
      if (known && !isDeepStrictEqual(known.ops, ops)) throw new AppError('VALIDATION_FAILED', 'This key was already used for another change.');
      if (known) return { id: known.id, summary: known.summary, plan: await view(tx, n) };

      const planBefore = await picture(tx, n.today), did: Did[] = [];
      for (const op of ops) did.push(await run(tx, n, op));
      // A tick moves nothing else: what is left keeps its time. Everything else makes the plan new.
      const plans = ops.some((o) => o.op !== 'entry.done'), then = await here(tx, userId, n.at), r = plans ? await replan(tx, then) : await runtime(tx);
      await remind(tx, then);
      const p = await view(tx, then), gone = lost(planBefore?.overflow ?? [], p, new Set(did.flatMap((d) => d.id ?? [])));
      const summary = [...did.map((d) => d.words ?? placed(p, d.id!, then)), ...(gone.length ? [`Now ${names(gone)} ${gone.length > 1 ? 'have' : 'has'} too little room.`] : [])].join(' ');

      await tx.update(changeSets).set({ planBefore: null }).where(sql`${changeSets.planBefore} is not null`);
      const id = randomUUIDv7();
      await tx.insert(changeSets).values({ id, userId, proposedBy: 'ui', idempotencyKey: key, ops, inverseOps: did.map((d) => d.back).reverse(), summary, planBefore: plans ? planBefore : null, planSeqAfter: r!.planSeq, createdAt: n.at });
      await tx.insert(auditLog).values({ id: randomUUIDv7(), userId, action: 'changed', meta: { changeSet: id, what: [...new Set(ops.map((o) => o.op))].join(' ') } });
      return { id, summary, plan: p };
    }),

    /** Takes the latest change back. If nothing happened since, the plan is exactly the one from before. */
    undo: (userId: string, id: string): Promise<Changed> => locked(userId, async (tx, n) => {
      const [c] = await tx.select().from(changeSets).where(eq(changeSets.status, 'applied')).orderBy(desc(changeSets.id)).limit(1);
      if (!c || c.id !== id) throw new AppError('CHANGED_MEANWHILE', 'Something newer was changed. Only the last change can be taken back.');
      for (const op of c.inverseOps) await run(tx, n, op);
      const then = await here(tx, userId, n.at), same = (await runtime(tx))!.planSeq === c.planSeqAfter;
      if (same && c.planBefore?.planDay === then.today) await putBack(tx, then, c.planBefore);
      else if (!same || c.ops.some((o) => o.op !== 'entry.done')) await replan(tx, then);
      await remind(tx, then);
      await tx.update(changeSets).set({ status: 'undone', undoneAt: n.at, planBefore: null }).where(eq(changeSets.id, c.id));
      await tx.insert(auditLog).values({ id: randomUUIDv7(), userId, action: 'undone', meta: { changeSet: c.id } });
      return { id: c.id, summary: `Taken back: “${c.summary}”`, plan: await view(tx, then) };
    }),

    /** Called every minute: whose new day has begun? */
    async followDays() {
      let broken: unknown; // one plan with a problem must not stop the new day of the others
      for (const userId of await db.system.dueRollovers(now())) try { await locked(userId, async () => undefined); } catch (e) { broken ??= e; }
      if (broken) throw broken;
    },
  };
}
export type Changes = ReturnType<typeof createChanges>;
