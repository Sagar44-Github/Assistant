import { randomUUIDv7 } from 'node:crypto';
import { users } from '@app/db';
import type { Changed, Op } from '@app/domain';
import { fakeClock, testDatabase } from '@app/testkit';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createCalendar, createChanges } from './index.ts';

let t: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { t = await testDatabase(); });
afterAll(() => t.close());
const address = 'https://calendar.google.com/calendar/ical/me%40example.com/private-0123456789abcdef/basic.ics';
const file = (...events: string[]) => ['BEGIN:VCALENDAR', ...events.flatMap((e) => ['BEGIN:VEVENT', 'DTSTAMP:20261229T080000Z', ...e.split('|'), 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');

it('comes into the plan, follows every change, stays read-only, and leaves nothing behind', async () => {
  const id = randomUUIDv7(), clock = fakeClock(), changes = createChanges({ db: t.db, now: clock.now }); let text = '', status = 200, asked = 0;
  await t.db.asUser(id, (tx) => tx.insert(users).values({ id, email: `${id}@example.com`, displayName: 'x', timezone: 'UTC' }));
  const box = createCalendar({ db: t.db, changes, dataKey: Buffer.alloc(32, 7), now: clock.now, onError: () => {}, load: async () => { asked++; return { status, text }; } });
  const send = async (op: Op) => (await changes.apply(id, randomUUIDv7(), [op], (await changes.plan(id)).seq)) as Changed, titles = async () => (await changes.plan(id)).items.map((i) => `${i.title} ${i.day}`).sort();
  const dentist = 'UID:d|DTSTART:20261230T100000Z|DTEND:20261230T110000Z|SUMMARY:Dentist', trip = 'UID:t|DTSTART;VALUE=DATE:20270102|DTEND;VALUE=DATE:20270103|TRANSP:TRANSPARENT|SUMMARY:Holiday', maths = 'UID:m|DTSTART:20261207T090000Z|DTEND:20261207T100000Z|RRULE:FREQ=WEEKLY|SUMMARY:Maths';

  await expect(box.link(id, 'https://example.com/calendar.ics')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' }); expect(asked).toBe(0); // no other address is ever opened
  const own = await send({ op: 'item.create', item: { type: 'work', title: 'Essay', scene: 'desk', day: '2027-01-08', minutes: 60 } });
  text = file(dentist, trip, maths); await box.link(id, ` ${address} `);
  expect(await titles()).toEqual(['Dentist 2026-12-30', 'Essay 2027-01-08', 'Holiday 2027-01-02', 'Maths 2027-01-04']);
  const free = (await changes.plan(id)).caps, i = (await changes.plan(id)).items.find((x) => x.title === 'Dentist')!;
  expect(free[1]).toBeLessThan(free[2]!); expect(free[4]).toBe(free[3]); // the holiday is marked free, so it takes no time
  expect(await box.state(id)).toMatchObject({ linked: true, state: 'ok', count: 3 });

  await expect(send({ op: 'item.update', id: i.id, item: { type: 'fixed', title: 'Dentist', scene: 'quiet', day: '2026-12-30', from: '12:00', to: '13:00' } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  expect((await changes.undo(id, own.id)).plan.items.map((x) => x.title).sort()).toEqual(['Dentist', 'Holiday', 'Maths']); // the undo of the user goes past the calendar

  clock.add({ hours: 4 }); text = file(dentist.replace('T100000Z', 'T120000Z').replace('T110000Z', 'T130000Z'), maths); await box.lookDue(); await box.lookDue(); expect(asked).toBe(2);
  expect((await changes.plan(id)).items.map((x) => [x.title, x.id === i.id, x.at]).sort()).toEqual([['Dentist', true, '2026-12-30T12:00:00.000Z'], ['Maths', false, '2027-01-04T09:00:00.000Z']]);
  await send({ op: 'item.archive', id: i.id }); clock.add({ hours: 4 }); text += '\r\n'; await box.lookDue(); expect(await titles()).toEqual(['Maths 2027-01-04']); // left out here, so it stays out

  status = 404; clock.add({ hours: 4 }); await box.lookDue(); expect(await box.state(id)).toMatchObject({ state: 'gone' }); expect(await titles()).toHaveLength(1); // nothing is lost when the address stops working
  await box.leave(id); expect(await titles()).toEqual([]); expect(await box.state(id)).toEqual({ linked: false });
});
