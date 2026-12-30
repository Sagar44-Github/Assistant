import { expect, it } from 'vitest';
import { appointmentsOf } from './index.ts';

const file = (...events: string[]) => ['BEGIN:VCALENDAR', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e.split('|'), 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const of = (...events: string[]) => appointmentsOf(file(...events), 'Asia/Kolkata', '2026-12-31', 'me@example.com');

it('one appointment, on the wall of the user, and nothing that is over, cancelled, declined or free', () => {
  expect(of('UID:a|DTSTART:20270104T040000Z|DTEND:20270104T050000Z|SUMMARY:Dentist\\, again', 'UID:old|DTSTART:20261001T040000Z|DTEND:20261001T050000Z|SUMMARY:Old', 'UID:b|DTSTART:20270104T040000Z|STATUS:CANCELLED|SUMMARY:No',
    'UID:c|DTSTART:20270104T040000Z|SUMMARY:No|ATTENDEE;CN=Me;PARTSTAT=DECLINED:mailto:Me@example.com', 'UID:d|DTSTART:20270104T040000Z|TRANSP:TRANSPARENT|SUMMARY:No')).toEqual([{ ref: 'a', title: 'Dentist, again', free: false, day: '2027-01-04', from: '09:30', to: '10:30' }]);
});
it('whole days are one thing on each day', () => {
  expect(of('UID:t|DTSTART;VALUE=DATE:20261230|DTEND;VALUE=DATE:20270102|TRANSP:TRANSPARENT|SUMMARY:Trip')).toEqual([{ ref: 't+1', title: 'Trip', free: true, day: '2026-12-31' }, { ref: 't+2', title: 'Trip', free: true, day: '2027-01-01' }]);
});
it('a plain weekly thing stays one thing. With an exception soon it is one for each time, and a moved time is at its new place.', () => {
  const class1 = 'UID:w|DTSTART;TZID=Asia/Kolkata:20261207T090000|DTEND;TZID=Asia/Kolkata:20261207T095000|RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270430T183000Z|SUMMARY:Maths';
  expect(of(class1)).toEqual([{ ref: 'w', title: 'Maths', free: false, day: '2026-12-07', from: '09:00', to: '09:50', weekdays: [1, 3], until: '2027-05-01' }]);
  const l = of(`${class1}|EXDATE;TZID=Asia/Kolkata:20270106T090000`, 'UID:w|RECURRENCE-ID;TZID=Asia/Kolkata:20270111T090000|DTSTART;TZID=Asia/Kolkata:20270112T140000|DTEND;TZID=Asia/Kolkata:20270112T150000|SUMMARY:Maths');
  expect(l.slice(0, 4).map((x) => [x.day, x.from])).toEqual([['2027-01-04', '09:00'], ['2027-01-12', '14:00'], ['2027-01-13', '09:00'], ['2027-01-18', '09:00']]);
});
it('other rhythms: the second Tuesday, the last day of a month, a birthday, and five times', () => {
  const days = (rule: string, start = '20261208') => of(`UID:x|DTSTART;VALUE=DATE:${start}|RRULE:${rule}|SUMMARY:X`).map((x) => x.day);
  expect(days('FREQ=MONTHLY;BYDAY=2TU').slice(0, 3)).toEqual(['2027-01-12', '2027-02-09', '2027-03-09']);
  expect(days('FREQ=MONTHLY;BYMONTHDAY=-1', '20261130').slice(0, 3)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
  expect(days('FREQ=YEARLY', '19990214')).toEqual(['2027-02-14']);
  expect(days('FREQ=DAILY;INTERVAL=10;COUNT=5')).toEqual(['2027-01-07', '2027-01-17']);
});
