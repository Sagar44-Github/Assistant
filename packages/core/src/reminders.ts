import { randomUUIDv7 } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { and, eq, gte, inArray, notifications, notInArray, or, type PushPayload, send, type Tx } from '@app/db';
import { addDays, clock, dayWords, glance, inDanger, longDay, mins, moment, names, nextDay, type CallKind, type Plan, usual, wall, watch } from '@app/domain';
import type { Now } from './planning.ts';

// What the app wants to say today, and when. Made new with every change of the plan, so nothing can go out about something that is done or was moved.

type Wish = { kind: string; key: string; level: number; at: Date; until: Date; payload: PushPayload };
const MIN = 60_000, plus = (d: Date, m: number) => new Date(d.getTime() + m * MIN);
/** These two follow the time of their part. Everything else is said once a day. */
const MOVES = ['pre_deadline', 'due'];

function wishes(p: Plan, n: Now, told: ReadonlySet<string>): Wish[] {
  const { calls: c, tz, today: day } = n, { wake, sleep } = usual(n.routine, day), at = (m: number) => moment(day, m, tz), up = at(wake), t = (iso: string) => clock(wall(new Date(iso), tz).minute), out: Wish[] = [];
  if (p.changes.some((x) => x.change.kind === 'over' && x.change.day === day)) return []; // good night was said
  const on = (k: CallKind) => !c.off.includes(k), say = (tone: Record<typeof c.tone, string>) => tone[c.tone];
  const add = (kind: string, key: string, level: number, when: Date, until: Date, payload: PushPayload) => { const from = c.quiet && level < 3 && when < up ? up : when; if (until > from) out.push({ kind, key, level, at: from, until, payload }); };
  const { tasks, open, item, words } = glance(p, tz), title = (id: string) => item.get(id)!.title, next = addDays(day, 1);

  if (on('morning') && p.items.length) add('briefing', `briefing:${day}`, 0, at(wake + c.morning), at(wake + c.morning + 180), { title: 'Good morning', body: [words, watch(p)].filter(Boolean).join(' '), tag: 'briefing', url: '/morning' });

  if (on('finish')) for (const e of open) if (e.by) {
    const by = new Date(e.by), to = { title: title(e.itemId), tag: `entry:${e.id}`, url: `/items/${e.itemId}`, entryId: e.id }, last = item.get(e.itemId)!.day <= day ? ' It is due today.' : '';
    add('pre_deadline', `pre:${e.id}`, 0, plus(by, -Math.max(45, Math.ceil(e.minutes * 0.15))), by, { ...to, body: `${!p.times ? `It has to be done by ${t(e.by)}.` : say({ gentle: `I planned it until ${t(e.by)}.`, normal: `It should be done by ${t(e.by)}.`, firm: `Finish it by ${t(e.by)}.${last}` })} It takes ${mins(e.minutes)}.` });
    if (!p.times) continue; // without finish-by times only a real end is said, once
    add('due', `due:${e.id}`, 1, by, plus(by, 60), { ...to, body: say({ gentle: 'The time I planned for it is over. Is it done, or do you need a little more?', normal: 'It should be done now. Is it, or do you need more time?', firm: `Its time is over.${last} Finish it, or tell me that you need more time.` }) });
    if (c.tone === 'firm') add('due', `again:${e.id}`, 1, plus(by, 60), plus(by, 120), { ...to, body: `Still open after an hour.${last} Finish it, or tell me that you need more time.` });
  }

  if (on('event')) for (const i of p.items) if ((i.type === 'event' || i.type === 'fixed') && !i.weekdays) {
    const to = { tag: `event:${i.id}`, url: `/items/${i.id}` };
    if (i.day === next) add('event_reminder', `event:${i.id}:${i.day}`, 0, at(sleep - 240), i.at ? new Date(i.at) : at(1440 + 720), { ...to, title: `${i.title} is tomorrow`, body: i.at && i.end ? `${t(i.at)} to ${t(i.end)}.` : `${longDay(i.day)}.` });
    if (i.day === day && i.at && c.lead) add('event_reminder', `start:${i.id}:${i.day}`, 0, plus(new Date(i.at), -c.lead), new Date(i.at), { ...to, title: i.title, body: `It begins at ${t(i.at)}.` });
  }

  // On a day without work there is nothing to ask. The week ends on Sunday.
  const sunday = new Date(day).getUTCDay() === 0;
  if (on('evening') && tasks.length) add('checkin', `checkin:${day}`, 0, at(sleep - c.evening), at(sleep - c.evening + 120), {
    ...(open.length && !p.times ? { title: `${mins(open.reduce((s, e) => s + e.minutes, 0))} of work is still open`, body: `${open.length > 3 ? `${open.length} things` : names([...new Set(open.map((e) => title(e.itemId)))])}. Finish ${open.length === 1 ? 'it' : 'them'} today${p.onTop ? `, or ${open.length === 1 ? 'it comes' : 'they come'} on top of tomorrow` : ''}.` }
      : open.length ? { title: 'How did today go?', body: `${tasks.length === 1 ? `${title(open[0]!.itemId)} is still open.` : `${open.length} of ${tasks.length} ${open.length === 1 ? 'is' : 'are'} still open.`} ${p.onTop ? 'What stays open comes on top of tomorrow.' : 'Tell me, and I plan the rest again.'}` } : { title: 'All lights are off', body: `Everything is done. ${sunday ? 'Do you want to look back at the week?' : nextDay(p, tz)}` }), tag: 'checkin', url: !open.length && sunday ? '/review' : '/evening',
  });

  if (on('behind')) {
    const none = p.overflow, tight = p.items.filter((i) => i.type === 'work' && i.left && i.risk && i.kind !== 'task').sort((a, b) => a.day.localeCompare(b.day))[0];
    if (p.behind) add('behind', `behind:${day}`, 2, at(wake + c.morning + 30), at(wake + c.morning + 390), {
      title: say({ gentle: 'A little behind', normal: 'You are falling behind', firm: 'You are falling behind' }), tag: 'behind', url: none.length ? '/today/full' : '/today',
      body: `${mins(p.behind)} of work was not done in the last days. ${none.length ? `At this pace ${mins(none.reduce((s, o) => s + o.minutes, 0))} of ${names(none.map((o) => title(o.itemId)))} will not fit.` : tight ? `If today slips too, ${tight.title} gets too little time.` : p.onTop ? 'It comes on top of today.' : 'I planned it again, so the next days are fuller now.'}`,
    });
    // Ten minutes to see it on the screen and to do something about it. What the night found out waits for the morning, nobody can help it at 3 AM.
    const [first, ...more] = inDanger(p).filter((i) => !told.has(i.id)), gone = first && none.find((o) => o.itemId === first.id)?.minutes, from = plus(n.at, 10);
    if (first) add('urgent', `urgent:${day}`, 3, from < up ? up : from, plus(from < up ? up : from, 180), {
      title: gone ? `${first.title} will not fit` : `${first.title} is at risk`, tag: 'urgent', url: gone ? '/today/full' : `/items/${first.id}`, items: [first, ...more].map((i) => i.id),
      body: `${gone ? `${mins(gone)} found no room, and it is due ${dayWords(first.day, day)}. Make a day longer, or move the end.` : `It is due ${dayWords(first.day, day)}, and there is no time to spare.`}${more.length ? ` The same goes for ${names(more.map((i) => i.title))}.` : ''}`,
    });
  }
  return out;
}

/** Makes the waiting messages fit the plan, in the same transaction as the change. `newDay`: what should have come while the server slept still comes, as long as it helps. */
export async function remind(tx: Tx, n: Now, p: Plan, newDay = false) {
  const rows = await tx.select().from(notifications).where(and(notInArray(notifications.kind, ['test', 'late']), or(inArray(notifications.status, ['pending', 'sending']), gte(notifications.scheduledFor, plus(n.at, -1440))))).for('update');
  const waiting = rows.filter((r) => r.status === 'pending' || r.status === 'sending'), told = rows.filter((r) => r.status !== 'cancelled' && !waiting.includes(r)), stay = new Set<string>(), fresh: Wish[] = [], writes: Promise<unknown>[] = []; // they go out together at the end, in this order
  for (const w of wishes(p, n, new Set(told.flatMap((r) => (r.dedupeKey === `urgent:${n.today}` ? r.payload.items ?? [] : []))))) {
    const old = waiting.find((r) => r.dedupeKey === w.key), keeps = !!old && (w.kind === 'urgent' || (w.at <= n.at && old.scheduledFor <= n.at));
    if (old && (keeps || w.at > n.at)) {
      const scheduledFor = keeps ? old.scheduledFor : w.at, ttlS = Math.round((w.until.getTime() - scheduledFor.getTime()) / 1000);
      stay.add(old.id); // the same message with the news of now. One that is on its way right now stays as it is.
      if (old.status === 'pending' && (scheduledFor.getTime() !== old.scheduledFor.getTime() || (!keeps && ttlS !== old.ttlS) || !isDeepStrictEqual(w.payload, old.payload))) writes.push(send(tx.update(notifications).set({ scheduledFor, payload: w.payload, ...(!keeps && { ttlS }) }).where(eq(notifications.id, old.id))));
    } else if ((w.at > n.at || (newDay && w.until > n.at)) && !told.some((r) => r.dedupeKey === w.key && w.kind !== 'urgent' && (!MOVES.includes(w.kind) || w.at.getTime() - r.scheduledFor.getTime() < 60 * MIN))) fresh.push(w);
  }
  const gone = waiting.filter((r) => !stay.has(r.id)).map((r) => r.id);
  if (gone.length) writes.push(send(tx.update(notifications).set({ status: 'cancelled' }).where(inArray(notifications.id, gone))));
  if (fresh.length) writes.push(send(tx.insert(notifications).values(fresh.map((w) => ({ id: randomUUIDv7(), userId: n.userId, kind: w.kind, dedupeKey: w.key, level: w.level, scheduledFor: w.at, ttlS: Math.round((w.until.getTime() - w.at.getTime()) / 1000), payload: w.payload })))));
  await Promise.all(writes);
}
