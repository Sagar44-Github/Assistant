import { randomUUIDv7 } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Appointment } from '@app/reader';
import { and, auditLog, changeSets, dayChanges, type Db, desc, eq, folders, inArray, inboxSources, isNotNull, items, ne, type PlanBefore, papers, planEntries, send, sql, type Tx, users } from '@app/db';
import { addDays, againWords, AppError, type Chain, nextOne, areaWords, callWords, type Changed, changeWords, clock, coarse, comesAfter, daysBetween, comesOn, dayWords, ends, freshWords, type InverseOp, type Item, kindProblem, kindWhen, limitWords, mins, minuteOf, moment, names, type NewItem, nextDay, type Op, type Plan, type Proposal, rhythm, SCENES, type Scene, USUAL, usualProblem, wall } from '@app/domain';
import { allFolders, folderOf, isMine, runFolder } from './folders.ts';
import { dayOf, followTheDay, isFromToday, nowOf, here, laterEnds, meets, type Now, picture, putBack, replan, runtime, view } from './planning.ts';
import { sceneOf } from './finds.ts';
import { paced } from './pace.ts';
import { remind } from './reminders.ts';

// The only place that changes what belongs to the user. Each change knows its exact opposite, and one line says what happened.

const FAR = 730, at = (d: Date, tz: string) => clock(wall(d, tz).minute);
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

type ItemRow = typeof items.$inferSelect;
const EMPTY = { kind: null, day: null, dueAt: null, startAt: null, endAt: null, weekdays: null, until: null, every: null, again: null, effortMin: null, leftMin: null, guessed: false, firstGuess: null };
/** `was`: the same thing before it was corrected. An end that is over already may stay as it is. */
function newRow(i: NewItem, n: Now, was?: ItemRow, weekly = false): typeof items.$inferInsert {
  const row = { ...EMPTY, id: was?.id ?? randomUUIDv7(), userId: n.userId, type: i.type, title: i.title, scene: i.scene, notes: (i.notes ?? was?.notes) || null, area: i.area === undefined ? was?.area ?? null : i.area, folderId: i.folder === undefined ? was?.folderId ?? null : i.folder, createdAt: was?.createdAt ?? n.at };
  if (i.area && !n.areas.includes(i.area)) throw new AppError('VALIDATION_FAILED', `${i.area} is not on your board any more.`);
  if (i.type === 'goal' || i.type === 'later') return row;
  if (i.type === 'fixed' && i.weekdays) { // from today or later, on the first day it is on
    const days = [...new Set(i.weekdays)].sort();
    let first = i.day > n.today ? i.day : n.today;
    while (!comesOn({ weekdays: days, every: i.every }, i.day, first)) first = addDays(first, 1); // every second week counts from the week the user said
    if (i.until && i.until < first) throw new AppError('VALIDATION_FAILED', 'It would end before it comes the first time.');
    return { ...newRow({ type: 'fixed', title: i.title, scene: i.scene, day: first, from: i.from, to: i.to, area: i.area, folder: i.folder, notes: i.notes }, n, was, true), weekdays: days, until: i.until ?? null, every: i.every ?? null };
  }
  const when = (t: string) => moment(i.day, minuteOf(t), n.tz), same = !!was && i.day === (was.day ?? wall((was.dueAt ?? was.startAt)!, n.tz).day);
  if (i.day > addDays(n.today, FAR)) throw new AppError('VALIDATION_FAILED', 'That is more than two years away.');
  if (i.day < n.today && !same) throw new AppError('VALIDATION_FAILED', 'That day is already over.');
  const old = was?.again, again: Chain | null = !i.again ? null : { ...i.again, first: old && same && old.n === i.again.n && old.unit === i.again.unit ? old.first : i.day, ...(old?.last && { last: old.last }) };
  if (i.type === 'event') return { ...row, day: i.day, again };
  if (i.type === 'work') {
    const dueAt = i.time ? when(i.time) : null;
    if (dueAt && dueAt <= n.at && dueAt.getTime() !== was?.dueAt?.getTime()) throw new AppError('VALIDATION_FAILED', 'That time is already over.');
    return { ...row, again, kind: i.kind ?? 'deadline', ...(dueAt ? { dueAt } : { day: i.day }), effortMin: i.minutes, leftMin: i.minutes, guessed: !!i.guessed, firstGuess: i.guess ?? (was?.type === 'work' ? was.firstGuess ?? (was.guessed ? was.effortMin : null) : null) };
  }
  if (i.from === i.to) throw new AppError('VALIDATION_FAILED', 'It starts and ends at the same time.');
  const endAt = i.to > i.from ? when(i.to) : moment(i.day, minuteOf(i.to) + 1440, n.tz); // until after midnight
  if (endAt <= n.at && !same && !weekly) throw new AppError('VALIDATION_FAILED', 'That time is already over.');
  return { ...row, startAt: when(i.from), endAt, again };
}

/** Only its name, its note or its picture changed: then the plan is not worth a word. */
function smallWords(was: ItemRow, row: typeof items.$inferInsert, tz: string, folder?: string) {
  const same = (k: string, a: unknown, b: unknown) => k === 'leftMin' || isDeepStrictEqual(a, b) || (!!row.weekdays && a instanceof Date && b instanceof Date && wall(a, tz).minute === wall(b, tz).minute); // every week: another first day is no news
  const other = Object.entries(row).filter(([k, v]) => !same(k, v, was[k as keyof ItemRow])).map(([k]) => k);
  if (!other.length || other.some((k) => !['title', 'notes', 'scene', 'area', 'folderId', 'guessed', 'again'].includes(k))) return undefined;
  if (other.includes('again')) return row.again ? `${row.title} comes ${againWords(row.again)} now.` : `${row.title} does not come again.`;
  if (other.includes('title')) return `${was.title} is called ${row.title} now.`;
  if (other.includes('notes')) return row.notes ? `The note on ${row.title} is saved.` : `The note on ${row.title} is gone.`;
  if (other.includes('area')) return row.area ? `${row.title} belongs to ${row.area} now.` : `${row.title} belongs to no line of your board now.`;
  if (other.includes('folderId')) return folder ? `${row.title} is in the folder ${folder} now.` : `${row.title} is in no folder now.`;
  return other.includes('scene') ? `In the window of ${row.title}: ${SCENES[row.scene as Scene]}.` : `${row.title} takes ${mins(row.effortMin!)}.`;
}

/** What comes from the calendar keeps its name and its time. Its folder, its note and its picture are ours. */
const managed = () => new AppError('VALIDATION_FAILED', 'This comes from your Google Calendar. Change it there, and it changes here too.');
const itemOf = async (tx: Tx, id: string) => { const [i] = await tx.select().from(items).where(eq(items.id, id)); if (!i) throw new AppError('NOT_FOUND'); return i; };
const meanwhile = () => new AppError('CHANGED_MEANWHILE', 'This changed in the meantime. Look again.');
const NOTHING = 'Nothing else can wait here. A longer day may help, or less work.';
/** What it was about, so the summary can speak of it after the plan is made. */
type Did = { back: InverseOp | InverseOp[]; id?: string; words?: string | undefined; /** It stands at the same time as these */ clash?: string[]; /** Only one part of this thing was moved */ part?: string; /** After its end */ late?: boolean };
/** A row that was kept as text gets its real dates back. */
const real = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, k.endsWith('At') && typeof v === 'string' ? new Date(v) : v]));

/** Two fixed things at once, or a fixed thing on the day of an event: never without a question. */
async function clashes(tx: Tx, n: Now, row: typeof items.$inferInsert) {
  if (row.type !== 'fixed' && row.type !== 'event') return [];
  const others = (await tx.select().from(items).where(and(eq(items.status, 'open'), inArray(items.type, ['fixed', 'event']), ne(items.id, row.id)))).map((o) => nowOf(o, n)), mine = row as ItemRow;
  const day = (i: ItemRow) => wall(i.startAt!, n.tz).day, on = (i: ItemRow, days: string[]) => (i.weekdays ? days.flatMap((d) => meets(i, d, n.tz) ?? []) : [i]);
  return others.filter((o) => {
    if (o.type !== mine.type) { const [e, f] = o.type === 'event' ? [o, mine] : [mine, o]; return f.weekdays ? !!meets(f, e.day!, n.tz) : dayOf(e, n) === dayOf(f, n); }
    if (o.type === 'event') return false;
    // around the one that comes once, or two whole weeks of both
    const once = [o, mine].find((i) => !i.weekdays), from = once ? day(once) : [day(o), day(mine)].sort()[1]!, days = Array.from({ length: once ? 3 : 16 }, (_, k) => addDays(from, k - 1));
    return on(o, days).some((a) => on(mine, days).some((b) => a.startAt! < b.endAt! && b.startAt! < a.endAt!));
  }).map((o) => o.title);
}

/** The folder of a thing must be there, and it counts as used now */
const intoFolder = async (tx: Tx, n: Now, id: string | null | undefined, was?: string | null) => { if (!id || id === was) return id ? (await allFolders(tx)).find((f) => f.id === id)?.name : undefined; const f = await folderOf(tx, id); await tx.update(folders).set({ usedAt: n.at }).where(eq(folders.id, id)); return f.name; };

/** Something that comes again is done: its next one is made. It is open again: the next one goes, if nobody worked on it. */
async function follow(tx: Tx, n: Now): Promise<Did[]> {
  const f = sql`from items f where f.again->>'last' = ${items.id}::text`, out: Did[] = [];
  const [over, next] = await Promise.all([
    tx.select().from(items).where(and(eq(items.status, 'done'), eq(items.type, 'work'), eq(items.completedAt, n.at), isNotNull(items.again), sql`not exists (select 1 ${f} and f.status <> 'archived')`)),
    tx.select({ id: items.id }).from(items).where(and(eq(items.status, 'open'), eq(items.leftMin, items.effortMin), sql`exists (select 1 from items p where p.id::text = ${items.again}->>'last' and p.status = 'open')`)),
  ]);
  for (const i of over) {
    const was = dayOf(i, n), day = nextOne(i.again!, was, n.today), id = randomUUIDv7();
    if (!day) { out.push({ back: [], words: `That was the last ${i.title}.` }); continue; }
    await tx.insert(items).values({ ...i, id, status: 'open', completedAt: null, leftMin: i.effortMin, spentMin: 0, waiting: null, after: [] /* the order was for this time only */, createdAt: n.at, updatedAt: n.at, again: { ...i.again!, last: i.id }, ...(i.dueAt ? { dueAt: moment(day, wall(i.dueAt, n.tz).minute, n.tz) } : { day }) });
    out.push({ back: { op: 'item.archive', id }, words: `The next time is ${dayWords(day, n.today)}.` });
  }
  for (const { id } of next) { await tx.update(items).set({ status: 'archived' }).where(eq(items.id, id)); out.push({ back: { op: 'item.restore', id, status: 'open' }, words: '' }); }
  return out;
}

async function run(tx: Tx, n: Now, op: Op | InverseOp): Promise<Did> {
  if (isMine(op)) return runFolder(tx, n, op);
  switch (op.op) {
    case 'item.create': {
      const row = newRow(await paced(tx, op.item), n);
      await intoFolder(tx, n, row.folderId);
      await tx.insert(items).values(row);
      return { back: { op: 'item.archive', id: row.id }, id: row.id, clash: await clashes(tx, n, row) };
    }
    case 'item.update': {
      const was = await itemOf(tx, op.id), i = nowOf(was, n), row = newRow(await paced(tx, op.item, i), n, i), { id } = i;
      if (i.status === 'archived') throw meanwhile();
      const folder = await intoFolder(tx, n, row.folderId, i.folderId), small = smallWords(i, row, n.tz, folder);
      if (i.feed && (!small || row.title !== i.title)) throw managed();
      // what is done already counts, also when the estimate changes. Both numbers stay in the change set, so estimates can learn from it.
      const leftMin = row.type === 'work' ? Math.max(0, row.effortMin! - (i.type === 'work' ? i.effortMin! - i.leftMin! : 0)) : null, over = leftMin === 0;
      await tx.update(items).set({ ...row, leftMin, status: over ? 'done' : 'open', completedAt: over ? i.completedAt ?? n.at : null }).where(eq(items.id, id));
      return { back: { op: 'item.put', id, row: was }, id, clash: await clashes(tx, n, row), words: small ?? (over ? `${row.title} is done.` : undefined) };
    }
    case 'item.took': { // it stays done, only the next guess learns from it
      const i = await itemOf(tx, op.id), { effortMin, guessed } = i;
      if (i.type !== 'work' || i.status !== 'done') throw meanwhile();
      await tx.update(items).set({ effortMin: op.minutes, guessed: false }).where(eq(items.id, i.id));
      const [next] = await tx.select().from(items).where(and(eq(items.status, 'open'), eq(items.leftMin, items.effortMin), sql`${items.again}->>'last' = ${i.id}`)); // the next one takes as long
      if (next) await tx.update(items).set({ effortMin: op.minutes, leftMin: op.minutes, guessed: false }).where(eq(items.id, next.id));
      return { back: [{ op: 'item.put', id: i.id, row: { effortMin, guessed } }, ...(next ? [{ op: 'item.put' as const, id: next.id, row: { effortMin: next.effortMin, leftMin: next.leftMin, guessed: next.guessed } }] : [])], words: `${i.title} took ${mins(op.minutes)}. I guess better next time.` };
    }
    case 'item.spent': {
      const i = await itemOf(tx, op.id);
      if (i.type !== 'work' || i.status === 'archived') throw meanwhile();
      await tx.update(items).set({ spentMin: i.spentMin + op.minutes }).where(eq(items.id, i.id));
      return { back: { op: 'item.put', id: i.id, row: { spentMin: i.spentMin } }, words: `You worked on ${i.title} for ${mins(op.minutes)}.` };
    }
    case 'item.wait': {
      const i = await itemOf(tx, op.id), { waiting: w } = op;
      if ((i.type !== 'work' && i.type !== 'later') || i.status !== 'open') throw meanwhile();
      if (w && w.ask <= n.today) throw new AppError('VALIDATION_FAILED', 'Choose a day after today.');
      if (!w && !i.waiting) throw meanwhile();
      await tx.update(items).set({ waiting: w }).where(eq(items.id, i.id));
      return { back: { op: 'item.put', id: i.id, row: { waiting: i.waiting } }, ...(w ? { words: `${i.title} waits for ${w.for}. I ask you again ${dayWords(w.ask, n.today)}.` } : i.type === 'later' ? { words: `${i.title} waits for nobody any more.` } : { id: i.id }) };
    }
    case 'item.heavy': {
      const i = await itemOf(tx, op.id);
      if (i.type !== 'work' || i.status !== 'open') throw meanwhile();
      await tx.update(items).set({ heavy: op.heavy }).where(eq(items.id, i.id));
      return { back: { op: 'item.put', id: i.id, row: { heavy: i.heavy } }, words: op.heavy ? `${i.title} needs a fresh head.${n.fresh ? '' : ' Tell me in the settings when yours is fresh.'}` : `${i.title} is easy, any time is fine.` };
    }
    case 'item.after': {
      const i = await itemOf(tx, op.id), open = await tx.select().from(items).where(and(eq(items.status, 'open'), eq(items.type, 'work'))), first = op.after.flatMap((id) => open.find((x) => x.id === id) ?? []), then = comesAfter(open, i.id);
      if (i.type !== 'work' || i.status !== 'open' || first.length < op.after.length) throw meanwhile();
      const round = first.find((x) => x.id === i.id || then.has(x.id));
      if (round) throw new AppError('VALIDATION_FAILED', round.id === i.id ? 'It cannot come before itself.' : `${round.title} comes after ${i.title} already.`);
      await tx.update(items).set({ after: [...new Set(op.after)] }).where(eq(items.id, i.id));
      return { back: { op: 'item.put', id: i.id, row: { after: i.after } }, words: first.length ? `First ${names(first.map((x) => x.title))}, then ${i.title}.` : `${i.title} waits for nothing else any more.` };
    }
    case 'item.progress': {
      const i = await itemOf(tx, op.id), { leftMin, status, completedAt } = i;
      if (i.type !== 'work' || status === 'archived') throw meanwhile();
      const left = Math.ceil((i.effortMin! * (100 - op.percent)) / 500) * 5, over = left === 0;
      await tx.update(items).set({ leftMin: Math.min(left, i.effortMin!), status: over ? 'done' : 'open', completedAt: over ? n.at : null }).where(eq(items.id, i.id));
      return { back: { op: 'item.put', id: i.id, row: { leftMin, status, completedAt } }, words: over ? `${i.title} is done.` : `${i.title} is ${op.percent}% done, ${mins(left)} to go.` };
    }
    case 'item.put':
      await tx.update(items).set(real(op.row)).where(eq(items.id, op.id));
      return { back: op };
    case 'item.archive': {
      const i = await itemOf(tx, op.id);
      if (i.status === 'archived') throw meanwhile();
      await tx.update(items).set({ status: 'archived' }).where(eq(items.id, i.id));
      return { back: { op: 'item.restore', id: i.id, status: i.status }, words: `${i.title} is deleted${i.weekdays ? ', for every week' : i.again ? ', and it does not come again' : ''}.` };
    }
    case 'item.restore':
      await tx.update(items).set({ status: op.status }).where(eq(items.id, op.id));
      return { back: { op: 'item.archive', id: op.id } };
    case 'entry.done': {
      const [{ e, i } = {}] = await tx.select({ e: planEntries, i: items }).from(planEntries).innerJoin(items, eq(items.id, planEntries.itemId)).where(eq(planEntries.id, op.id));
      if (!e || !i || i.status === 'archived' || e.status !== (op.done ? 'planned' : 'done')) throw meanwhile(); // the plan was made new, or it is done already
      if (i.type === 'goal') {
        await tx.update(planEntries).set({ status: op.done ? 'done' : 'planned' }).where(eq(planEntries.id, e.id));
        return { back: { op: 'entry.done', id: e.id, done: !op.done }, words: op.done ? `${i.title} is done for today.` : `${i.title} is open again.` };
      }
      const leftMin = op.done ? Math.max(0, i.leftMin! - e.plannedMin) : Math.min(i.effortMin!, i.leftMin! + e.plannedMin), over = leftMin === 0;
      await Promise.all([tx.update(planEntries).set({ status: op.done ? 'done' : 'planned' }).where(eq(planEntries.id, e.id)), tx.update(items).set({ leftMin, status: over ? 'done' : 'open', completedAt: over ? n.at : null }).where(eq(items.id, i.id))]);
      return { back: { op: 'entry.done', id: e.id, done: !op.done }, words: !op.done ? `${i.title} is open again.` : over ? `${i.title} is done.` : `This part of ${i.title} is done. ${cap(mins(leftMin))} to go.` };
    }
    case 'entry.move': {
      const [e] = await tx.select().from(planEntries).where(eq(planEntries.id, op.id)), i = e && (await itemOf(tx, e.itemId));
      if (!e || !i || i.type !== 'work' || i.status !== 'open' || e.status !== 'planned') throw meanwhile();
      const back: InverseOp = { op: 'entry.put', id: e.id, row: { planDate: e.planDate, pinned: e.pinned, reason: e.reason } }, to = op.day;
      if (to === null) { await tx.update(planEntries).set({ pinned: false }).where(eq(planEntries.id, e.id)); return { back, words: `I choose the day for ${i.title} again.` }; }
      if (to < n.today) throw new AppError('VALIDATION_FAILED', 'That day is already over.');
      if (to > addDays(n.today, FAR)) throw new AppError('VALIDATION_FAILED', 'That is more than two years away.');
      const end = dayOf(i, n), late = i.kind !== 'task' && to > end;
      await tx.update(planEntries).set({ planDate: to, pinned: true, reason: late ? 'PINNED_LATE' : to === n.today && e.planDate > to ? 'PULLED_FORWARD' : 'PINNED' }).where(eq(planEntries.id, e.id));
      return { back, words: `${i.title} is ${dayWords(to, n.today)} now, and stays there.${late ? ` That is too late: it is due ${dayWords(end, n.today)}.` : ''}`, late, part: i.id };
    }
    case 'entry.late': {
      const [e] = await tx.select().from(planEntries).where(eq(planEntries.id, op.id)), i = e && (await itemOf(tx, e.itemId));
      if (!e || !i || i.status !== 'open' || i.type !== 'work' || e.status !== 'missed') throw meanwhile();
      const { leftMin, status, completedAt } = i, left = Math.max(0, leftMin! - e.plannedMin);
      await tx.update(planEntries).set({ status: 'done' }).where(eq(planEntries.id, e.id));
      await tx.update(items).set({ leftMin: left, ...(!left && { status: 'done', completedAt: n.at }) }).where(eq(items.id, i.id));
      return { back: [{ op: 'item.put', id: i.id, row: { leftMin, status, completedAt } }, { op: 'entry.missed', id: e.id, row: { status: 'missed' } }], id: i.id, words: `${i.title} was done ${dayWords(e.planDate, n.today)}. ${left ? `${cap(mins(left))} to go.` : 'All of it is done.'}` };
    }
    case 'entry.missed':
      await tx.update(planEntries).set(op.row).where(eq(planEntries.id, op.id));
      return { back: op };
    case 'entry.put': // when the plan was made new since then, the part may be gone. Then there is nothing to put back.
      await tx.update(planEntries).set(op.row).where(and(eq(planEntries.id, op.id), eq(planEntries.status, 'planned')));
      return { back: op };
    case 'day.change': {
      const c = op.change, first = c.kind === 'less' ? c.from : c.day, last = c.kind === 'less' ? c.to : c.day;
      if (last < first || (c.kind === 'away' && c.from === c.to)) throw new AppError('VALIDATION_FAILED', 'It ends before it begins.');
      if (last < n.today) throw new AppError('VALIDATION_FAILED', 'That day is already over.');
      if (daysBetween(n.today, last) > FAR) throw new AppError('VALIDATION_FAILED', 'That is more than two years away.');
      const id = randomUUIDv7();
      await tx.insert(dayChanges).values({ id, userId: n.userId, change: c, until: c.kind === 'less' ? addDays(c.to, c.ease) : c.kind === 'away' && c.to < c.from ? addDays(c.day, 1) : c.day });
      return { back: { op: 'day.back', id }, words: changeWords(c, n.today) };
    }
    case 'day.back': {
      const [c] = await tx.delete(dayChanges).where(eq(dayChanges.id, op.id)).returning();
      if (!c) throw meanwhile();
      return { back: { op: 'day.put', id: c.id, row: { change: c.change, until: c.until } }, words: `Your usual time counts again ${dayWords([c.change.kind === 'less' ? c.change.from : c.change.day, n.today].sort()[1]!, n.today)}.` };
    }
    case 'ends.later': {
      const given = await laterEnds(tx, n, op.keep);
      if (!given.length) return { back: [], words: NOTHING };
      for (const { was, now: { day, dueAt } } of given) await tx.update(items).set({ day, dueAt }).where(eq(items.id, was.id));
      return { back: given.map(({ was: { id, day, dueAt } }) => ({ op: 'item.put', id, row: { day, dueAt } })), words: `${names(given.map(({ was, now }) => `${was.title} gets until ${dayWords(dayOf(now, n), n.today).replace(/^on /, '')}`))}.` };
    }
    case 'day.put':
      await tx.insert(dayChanges).values({ ...(op.row as Pick<typeof dayChanges.$inferInsert, 'change' | 'until'>), id: op.id, userId: n.userId });
      return { back: op };
    case 'routine.set': {
      const wrong = usualProblem(op.day), [u] = await tx.select({ routine: users.routine }).from(users), { wake, sleep } = op.day;
      if (wrong) throw new AppError('VALIDATION_FAILED', wrong);
      await tx.update(users).set({ routine: { ...(u!.routine ?? USUAL), [op.part]: op.day } });
      return { back: { op: 'routine.put', routine: u!.routine }, words: `Your ${op.part === 'week' ? 'weekdays' : 'weekends'} go from ${clock(wake)} to ${clock(sleep)}.` };
    }
    case 'routine.kind': {
      const [u] = await tx.select({ routine: users.routine }).from(users), was = u!.routine ?? USUAL, k = op.kind, wrong = kindProblem(k, was);
      if (wrong) throw new AppError('VALIDATION_FAILED', wrong);
      if (k.to && k.to < n.today) throw new AppError('VALIDATION_FAILED', 'That is already over.');
      const others = (was.kinds ?? []).filter((o) => o.id !== k.id && !(o.to && o.to < n.today)); // what is over goes by itself
      if (others.length >= 8) throw new AppError('VALIDATION_FAILED', 'Eight kinds of days are enough. Take one away first.');
      await tx.update(users).set({ routine: { ...was, kinds: [...others, k] } });
      return { back: { op: 'routine.put', routine: u!.routine }, words: `${k.name}, ${kindWhen(k)}: ${k.most === 0 ? 'nothing is planned then' : `your day goes from ${clock(k.day.wake)} to ${clock(k.day.sleep)}${k.most ? `, with at most ${mins(k.most)} of work` : ''}`}.` };
    }
    case 'routine.drop': {
      const [u] = await tx.select({ routine: users.routine }).from(users), gone = u!.routine?.kinds?.find((k) => k.id === op.id);
      if (!gone) throw meanwhile();
      await tx.update(users).set({ routine: { ...u!.routine!, kinds: u!.routine!.kinds!.filter((k) => k.id !== op.id) } });
      return { back: { op: 'routine.put', routine: u!.routine }, words: `${gone.name} is gone. Your usual day counts there again.` };
    }
    case 'hint.seen':
      await tx.update(users).set({ hints: { ...n.hints, [op.what]: n.today } });
      return { back: { op: 'hint.put', hints: n.hints }, words: op.what === 'habit' ? 'Good, everything stays as it is. I do not ask again for a month.' : op.what === 'away' ? 'Good to have you back.' : op.what === 'tour' ? 'The tour waits for you in Settings.' : 'Good.' };
    case 'hint.put':
      await tx.update(users).set({ hints: op.hints });
      return { back: op };
    case 'routine.put':
      await tx.update(users).set({ routine: op.routine });
      return { back: op };
    case 'calls.set': {
      await tx.update(users).set({ calls: op.calls });
      return { back: { op: 'calls.set', calls: n.calls }, words: callWords(n.calls, op.calls) || 'Nothing changed.' };
    }
    case 'limits.set':
      await tx.update(users).set({ limits: op.limits });
      return { back: { op: 'limits.set', limits: n.limits }, words: limitWords(n.limits, op.limits) || 'Nothing changed.' };
    case 'times.set':
      await tx.update(users).set({ finishTimes: op.show });
      return { back: { op: 'times.set', show: n.times }, words: op.show ? 'Every task has a time to finish by again.' : 'No more times to finish by. You choose when, as long as it is done today.' };
    case 'fresh.set':
      await tx.update(users).set({ fresh: op.fresh });
      return { back: { op: 'fresh.set', fresh: n.fresh }, words: op.fresh ? `Hard work goes to ${freshWords(op.fresh)} now, as much as fits.` : 'Hard work can be at any time now.' };
    case 'city.set':
      await tx.update(users).set({ city: op.city && { ...op.city, lat: coarse(op.city.lat), lon: coarse(op.city.lon) } });
      return { back: { op: 'city.set', city: n.city }, words: op.city ? `The weather of ${op.city.name} is outside the window now.` : 'The weather outside is made up again.' };
    case 'missed.set':
      await tx.update(users).set({ missedOnTop: op.top });
      return { back: { op: 'missed.set', top: n.onTop }, words: op.top ? 'From now on missed work comes on top of the next day, also when it is full.' : 'From now on missed work goes to a day with more room.' };
    case 'areas.set': {
      const [from, to] = op.renamed ?? [], gone = n.areas.filter((a) => !op.areas.includes(a));
      if (from && to && (!gone.includes(from) || n.areas.includes(to) || !op.areas.includes(to))) throw meanwhile();
      // what belonged to a line that is gone belongs to the last one now
      const theirs = gone.length ? await tx.select({ id: items.id, area: items.area, status: items.status }).from(items).where(inArray(items.area, gone)) : [];
      for (const a of gone) await tx.update(items).set({ area: a === from ? to! : op.areas.at(-1)! }).where(eq(items.area, a));
      await tx.update(users).set({ areas: op.areas });
      return { back: { op: 'areas.put', areas: n.ordered ? n.areas : null, items: theirs.map(({ id, area }) => ({ id, area })) }, words: n.areas.join() === op.areas.join() ? 'This order counts now.' : areaWords(n.areas, op.areas, op.renamed, theirs.some((i) => i.status === 'open' && i.area !== from)) };
    }
    case 'areas.put':
      await tx.update(users).set({ areas: op.areas });
      for (const { id, area } of op.items) await tx.update(items).set({ area }).where(eq(items.id, id));
      return { back: op };
    case 'letter.sort': {
      const [l] = await tx.select().from(inboxSources).where(eq(inboxSources.id, op.id)), states = l?.found.map((f) => f.state) ?? [], gone = op.gone === 'all' ? states.flatMap((s, k) => (s === 'open' ? [k] : [])) : op.gone;
      if (!l || l.doneAt || [...op.kept, ...gone].some((k) => states[k] !== 'open')) throw meanwhile(); // so nothing gets into the plan twice
      const found = l.found.map((f, k) => ({ ...f, state: op.kept.includes(k) ? 'kept' as const : gone.includes(k) ? 'gone' as const : f.state }));
      const done = op.gone === 'all' || found.every((f) => f.state !== 'open');
      await tx.update(inboxSources).set({ found, doneAt: done ? n.at : null, keep: done && n.keep && found.some((f) => f.state === 'kept') }).where(eq(inboxSources.id, l.id));
      // the papers it came with say what they were used for
      const theirs = op.kept.length ? await tx.select({ id: papers.id, used: papers.used }).from(papers).where(eq(papers.letterId, l.id)) : [], all = found.filter((f) => f.state === 'kept').map((f) => f.item.title);
      if (theirs.length) await tx.update(papers).set({ used: `I read this: ${all.length > 3 ? `${all.length} things` : names(all)} out of it ${all.length > 1 ? 'are' : 'is'} in your plan.` }).where(eq(papers.letterId, l.id));
      return { back: [{ op: 'letter.put', id: l.id, states }, ...theirs.map(({ id, used }): InverseOp => ({ op: 'paper.put', id, row: { used } }))], words: op.kept.length ? '' : op.gone === 'all' ? `“${l.name}” is thrown away.` : `${names(gone.map((k) => l.found[k]!.item.title))} ${gone.length > 1 ? 'are' : 'is'} thrown away.` };
    }
    case 'letter.put': {
      const [l] = await tx.select().from(inboxSources).where(eq(inboxSources.id, op.id));
      if (l) await tx.update(inboxSources).set({ found: l.found.map((f, k) => ({ ...f, state: op.states[k] ?? f.state })), doneAt: null, keep: false }).where(eq(inboxSources.id, l.id));
      return { back: op };
    }
    case 'letters.keep':
      await tx.update(users).set({ keepLetters: op.keep });
      return { back: { op: 'letters.keep', keep: n.keep }, words: op.keep ? 'From now on the words of a letter stay after you sorted it.' : 'From now on a letter goes a day after you sorted it. What is kept already stays.' };
    case 'letter.keep': {
      const [l] = await tx.select().from(inboxSources).where(eq(inboxSources.id, op.id));
      if (!l?.doneAt) throw new AppError('NOT_FOUND');
      await tx.update(inboxSources).set({ keep: op.keep, doneAt: n.at }).where(eq(inboxSources.id, l.id)); // one more day, so the undo finds it
      return { back: { op: 'letter.keep', id: l.id, keep: l.keep }, words: `“${l.name}” is ${op.keep ? 'kept' : 'thrown away'}.` };
    }
    case 'settings.update': {
      await tx.update(users).set({ timezone: op.timezone });
      return { back: { op: 'settings.update', timezone: n.tz }, words: `Your days now follow ${new Intl.DateTimeFormat('en-GB', { timeZone: op.timezone, timeZoneName: 'longGeneric' }).formatToParts(n.at).find((x) => x.type === 'timeZoneName')!.value}.` };
    }
  }
}

/** Where did the new thing go? With days and numbers from the plan. */
function placed(p: Plan, id: string, n: Now) {
  const i = p.items.find((x) => x.id === id)!, words = where(p, i, n);
  return i.again ? `${words} It comes ${againWords(i.again)}.` : words;
}
function where(p: Plan, i: Item, n: Now) {
  const { id } = i, parts = p.entries.filter((e) => e.itemId === id), first = parts[0], none = p.overflow.find((o) => o.itemId === id), on = (day: string) => dayWords(day, p.day);
  if (i.type === 'goal') return parts.length ? `${i.title} gets ${mins(parts[0]!.minutes)} on days with time left.` : `${i.title} waits for a day with time left.`;
  if (i.type === 'later') return `${i.title} waits without a date.`;
  if (i.type === 'event') return `${i.title} is ${on(i.day)}.`;
  if (i.type === 'fixed') return `${i.title} is ${i.weekdays ? rhythm(i) : on(i.day)}, ${at(new Date(i.at!), n.tz)} to ${at(new Date(i.end!), n.tz)}${ends(i)}.`;
  const late = none ? `${mins(none.minutes)} of ${i.title} found no room in time.` : '';
  if (!first) return late;
  const by = first.by ? `, by ${at(new Date(first.by), n.tz)}` : n.times ? ', as soon as you can' : '';
  return `${parts.length > 1 ? `${i.title} is in ${parts.length} parts, the first ${on(first.day)}` : `${i.title} is ${on(first.day)}`}${by}.${late && ` ${late}`}`;
}

/** What else happened because of it, in words. `big`: enough of it to ask first. */
function effects(before: PlanBefore | null, p: Plan, full: string[], mine: Set<string>, parts: Set<string>) {
  const say: string[] = [], title = (id: string) => p.items.find((i) => i.id === id)?.title ?? '', was = new Map(before?.entries.filter((e) => e.status === 'planned' && e.kind !== 'goal').map((e) => [e.id, e.planDate]));
  const moved = p.entries.filter((e) => !e.done && !mine.has(e.itemId) && was.has(e.id) && was.get(e.id) !== e.day), to = new Map<string, string>();
  for (const e of moved) if (!to.has(e.itemId) && !parts.has(e.itemId)) to.set(e.itemId, e.day);
  if (moved.some((e) => parts.has(e.itemId))) say.push('Its other parts move too.');
  if (to.size) say.push(to.size > 2 ? `Because of that, ${moved.filter((e) => to.has(e.itemId)).length} parts of ${to.size} other things move.` : `Because of that, ${names([...to].map(([id, day]) => `${title(id)} moves to ${dayWords(day, p.day).replace(/^on /, '')}`))}.`);
  // Nobody may lose a place without hearing it
  const lost = p.overflow.filter((o) => !mine.has(o.itemId) && o.minutes > (before?.overflow.find((b) => b.itemId === o.itemId)?.minutes ?? 0)).map((o) => title(o.itemId));
  if (lost.length) say.push(`Now ${names(lost)} ${lost.length > 1 ? 'have' : 'has'} too little room.`);
  const tight = p.items.filter((i) => i.risk === 3 && !mine.has(i.id) && (before?.report?.risks[i.id] ?? 0) < 3 && !p.overflow.some((o) => o.itemId === i.id)).map((i) => i.title);
  if (tight.length) say.push(`There is hardly time left for ${names(tight)}.`);
  const packed = full.filter((d) => !before?.report?.full.includes(d)).map((d) => dayWords(d, p.day).replace(/^on /, ''));
  if (packed.length) say.push(`${cap(names(packed))} ${packed.length > 1 ? 'hold' : 'holds'} more than fits.`);
  return { say, big: moved.length > 2 || lost.length + tight.length + packed.length > 0 };
}
/** Thrown to take everything back: nothing may stay before the user said yes. */
class Ask extends Error { proposal: Proposal; constructor(p: Proposal) { super('needs a yes'); this.proposal = p; } }
const FOLDERS: Op['op'][] = ['folder.create', 'folder.update', 'folders.sort', 'folder.write', 'folder.drop', 'paper.link', 'paper.set', 'paper.drop', 'letter.file'];
const ALWAYS = new Set<Op['op']>(['item.archive', 'folder.drop', 'paper.drop', 'day.change', 'day.back', 'routine.set', 'routine.kind', 'routine.drop', 'ends.later']), SMALL = new Set<Op['op']>(['entry.done', 'entry.late', 'hint.seen', 'item.took', 'item.spent', 'item.wait', 'item.heavy', 'fresh.set', 'city.set', 'missed.set', 'times.set', 'item.progress', 'settings.update', 'calls.set', 'areas.set', 'letter.sort', 'letters.keep', 'letter.keep', ...FOLDERS]);
/** The plan stays as it is */
const STILL = new Set<Op['op']>(['entry.done', 'hint.seen', 'item.took', 'item.spent', 'times.set', 'city.set', 'calls.set', 'areas.set', 'letter.sort', 'letters.keep', 'letter.keep', ...FOLDERS]);

export function createChanges({ db, now }: { db: Db; now: () => Date }) {
  const begin = (tx: Tx, userId: string) => Promise.all([here(tx, userId, now()), runtime(tx)]);
  const locked = <T>(userId: string, work: (tx: Tx, n: Now, r: Awaited<ReturnType<typeof runtime>>) => Promise<T>) => db.alone(userId, async (tx) => {
    const [n, r] = await begin(tx, userId);
    return work(tx, n, await followTheDay(tx, n, r));
  });

  return {
    /** Nearly always it is only read. The first time on a new day it is made new, and that needs the lock. */
    plan: async (userId: string) => (await db.look(userId, async (tx) => { const [n, r] = await begin(tx, userId); return isFromToday(n, r) ? view(tx, n) : null; })) ?? locked(userId, view),

    /** All of it or nothing. The same key a second time gives the first answer and changes nothing. Something big only says what it would do, until `yes` names the plan it was asked for. */
    apply: (userId: string, key: string, ops: Op[], yes?: number, dry?: boolean): Promise<Changed | Proposal> => locked<Changed | Proposal>(userId, async (tx, n, was) => {
      const [[known], planBefore] = await Promise.all([tx.select().from(changeSets).where(eq(changeSets.idempotencyKey, key)), picture(tx, n.today, was)]);
      if (known && !isDeepStrictEqual(known.ops, ops)) throw new AppError('VALIDATION_FAILED', 'This key was already used for another change.');
      if (known) return { id: known.id, summary: known.summary, plan: await view(tx, n) };

      const seq = was?.planSeq ?? 0, did: Did[] = [];
      for (const op of ops) did.push(await run(tx, n, op));
      const [next, then, old] = await Promise.all([follow(tx, n), here(tx, userId, n.at), runtime(tx)]); did.push(...next); // `then`: the wishes of the user may have changed just now
      // A tick moves nothing else: what is left keeps its time. Everything else makes the plan new.
      const plans = next.some((d) => d.back instanceof Array ? d.back.length : true) || ops.some((o) => !STILL.has(o.op)), r = (!plans && old) || (await replan(tx, then));
      if (!dry && did.some((d) => d.words === NOTHING)) throw new AppError('VALIDATION_FAILED', NOTHING);
      const p = await view(tx, then);
      const also = effects(planBefore, p, r.report.full, new Set(did.flatMap((d) => d.id ?? [])), new Set(did.flatMap((d) => d.part ?? []))), clash = did.flatMap((d) => d.clash ?? []);
      // many new things at once: how many, and which of them found too little room
      const made = ops.flatMap((o, k) => (o.op === 'item.create' ? [did[k]!.id!] : [])), many = made.length > 3, short = names(p.overflow.filter((o) => made.includes(o.itemId)).map((o) => p.items.find((i) => i.id === o.itemId)!.title));
      const summary = [...(many ? [`${made.length} things are in your plan now.${short && ` Too little room for ${short}.`}`] : []), ...did.filter((d) => !many || !made.includes(d.id ?? '')).map((d) => d.words ?? placed(p, d.id!, then)).filter(Boolean), ...(clash.length ? [`That is at the same time as ${names(clash)}.`] : []), ...also.say, ...(!also.say.length && p.entries.length && ops.some((o) => o.op.startsWith('routine.')) ? ['Everything stays on its day.'] : []), ...(ops.some((o) => o.op === 'day.change' && o.change.kind === 'over') ? [nextDay(p, then.tz)] : [])].join(' ');
      if (dry || (yes !== seq && (ops.some((o) => ALWAYS.has(o.op) && (!o.op.startsWith('routine.') || p.items.length > 0)) || /* a first routine moves nothing */ clash.length || did.some((d) => d.late) || (also.big && !ops.every((o) => SMALL.has(o.op)))))) throw new Ask({ ask: summary, seq, left: p.overflow.reduce((s, o) => s + o.minutes, 0), ...(dry && { plan: p }) });

      const id = randomUUIDv7(), forgotten = send(tx.update(changeSets).set({ planBefore: null }).where(sql`${changeSets.planBefore} is not null`)); // only the newest one keeps it, so this goes out first
      await Promise.all([forgotten, remind(tx, then, p), tx.insert(changeSets).values({ id, userId, proposedBy: 'ui', idempotencyKey: key, ops, inverseOps: did.flatMap((d) => d.back).reverse(), summary, planBefore: plans ? planBefore : null, planSeqAfter: r.planSeq, createdAt: n.at }), tx.insert(auditLog).values({ id: randomUUIDv7(), userId, action: 'changed', meta: { changeSet: id, what: [...new Set(ops.map((o) => o.op))].join(' ') } })]);
      return { id, summary, plan: p };
    }).catch((e: unknown) => { if (e instanceof Ask) return e.proposal; throw e; }),

    /** Takes the latest change back. If nothing happened since, the plan is exactly the one from before. */
    undo: (userId: string, id: string): Promise<Changed> => locked(userId, async (tx, n) => {
      const [c] = await tx.select().from(changeSets).where(and(eq(changeSets.status, 'applied'), eq(changeSets.proposedBy, 'ui'))).orderBy(desc(changeSets.id)).limit(1);
      if (!c || c.id !== id) throw new AppError('CHANGED_MEANWHILE', 'Something newer was changed. Only the last change can be taken back.');
      for (const op of c.inverseOps) await run(tx, n, op);
      const [then, r] = await Promise.all([here(tx, userId, n.at), runtime(tx)]), same = r!.planSeq === c.planSeqAfter;
      if (same && c.planBefore?.planDay === then.today) await putBack(tx, then, c.planBefore);
      else if (!same || c.ops.some((o) => !STILL.has(o.op))) await replan(tx, then);
      const p = await view(tx, then);
      await Promise.all([remind(tx, then, p), tx.update(changeSets).set({ status: 'undone', undoneAt: n.at, planBefore: null }).where(eq(changeSets.id, c.id)),
        tx.insert(auditLog).values({ id: randomUUIDv7(), userId, action: 'undone', meta: { changeSet: c.id } })]);
      return { id: c.id, summary: `Taken back: “${c.summary}”`, plan: p };
    }),

    /** What the calendar of the user says now. The user agreed to it when they connected it. It is a change like every other, only the undo of the user goes past it. */
    fromCalendar: (userId: string, list: Appointment[]): Promise<number> => locked(userId, async (tx, n) => {
      const all = await tx.select().from(items).where(isNotNull(items.feed)), open = new Map(all.filter((i) => i.status === 'open').map((i) => [i.feed!.ref, i])), out = new Set(all.filter((i) => i.status === 'archived' && !i.feed!.gone).map((i) => i.feed!.ref)); // deleted here stays deleted here
      const back: InverseOp[] = [], count = { fresh: 0, other: 0, gone: 0 };
      for (const { ref, free, title, day, ...a } of list) {
        const was = open.get(ref); open.delete(ref);
        if (out.has(ref)) continue;
        const base = { title, scene: (was?.scene as Scene | undefined) ?? sceneOf(title), day }, weekly = a.weekdays && { weekdays: a.weekdays, ...(a.every && { every: a.every }), ...(a.until && { until: a.until }) }, item: NewItem = a.from && a.to && a.from !== a.to ? { type: 'fixed', ...base, from: a.from, to: a.to, ...weekly } : { type: 'event', ...base };
        let row; try { row = { ...newRow(item, n, was), feed: { ref, ...(free && { free: true as const }) } }; } catch { continue; } // it is over, or further away than the plan looks
        if (!was) { await tx.insert(items).values(row); back.push({ op: 'item.archive', id: row.id }); count.fresh++; continue; }
        const minute = (d: Date | null | undefined) => d && wall(d, n.tz).minute, same = was.type === row.type && was.title === title && isDeepStrictEqual(was.feed, row.feed) && (row.weekdays ? isDeepStrictEqual([was.weekdays, was.every, was.until, minute(was.startAt), minute(was.endAt)], [row.weekdays, row.every, row.until, minute(row.startAt), minute(row.endAt)]) : isDeepStrictEqual([was.weekdays, was.day, was.startAt, was.endAt], [null, row.day, row.startAt, row.endAt]));
        if (same) continue;
        await tx.update(items).set(row).where(eq(items.id, was.id)); back.push({ op: 'item.put', id: was.id, row: was }); count.other++;
      }
      for (const i of open.values()) if (i.weekdays || dayOf(i, n) >= n.today) { await tx.update(items).set({ status: 'archived', feed: { ...i.feed!, gone: true } }).where(eq(items.id, i.id)); back.push({ op: 'item.put', id: i.id, row: { status: 'open', feed: i.feed } }); count.gone++; }
      const sum = count.fresh + count.other + count.gone;
      if (!sum) return 0;
      const r = await replan(tx, n), id = randomUUIDv7(), summary = `From your calendar: ${[count.fresh && `${count.fresh} new`, count.other && `${count.other} changed`, count.gone && `${count.gone} gone`].filter(Boolean).join(', ')}.`;
      await remind(tx, n, await view(tx, n));
      await tx.insert(changeSets).values({ id, userId, proposedBy: 'calendar', idempotencyKey: id, ops: [], inverseOps: back.reverse(), summary, planSeqAfter: r.planSeq, createdAt: n.at });
      await tx.insert(auditLog).values({ id: randomUUIDv7(), userId, action: 'changed', meta: { changeSet: id, what: 'calendar' } });
      return sum;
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
