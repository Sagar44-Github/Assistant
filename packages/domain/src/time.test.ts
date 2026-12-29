import { expect, it } from 'vitest';
import { addDays, clock, daysBetween, dayWords, isTimeZone, mins, moment, wall } from './index.ts';

it('knows what the wall says, and when the wall says it', () => {
  const at = new Date('2026-12-29T20:15:00Z');
  expect(wall(at, 'Asia/Kolkata')).toEqual({ day: '2026-12-30', minute: 105 });
  expect(moment('2026-12-30', 105, 'Asia/Kolkata')).toEqual(at);
  expect(moment('2026-12-29', 1440 + 105, 'Asia/Kolkata')).toEqual(at);
});
it('stays right when the clocks change', () => {
  // Berlin, 28 March 2027: from 2 AM it is 3 AM
  expect(moment('2027-03-28', 60, 'Europe/Berlin').toISOString()).toBe('2027-03-28T00:00:00.000Z');
  expect(moment('2027-03-28', 180, 'Europe/Berlin').toISOString()).toBe('2027-03-28T01:00:00.000Z');
  expect(moment('2027-03-28', 1320, 'Europe/Berlin').toISOString()).toBe('2027-03-28T20:00:00.000Z');
});
it('counts days over the new year', () => {
  expect(addDays('2026-12-29', 5)).toBe('2027-01-03');
  expect(daysBetween('2026-12-29', '2027-01-03')).toBe(5);
});
it('speaks simply', () => {
  const say = (s: string) => s.replaceAll('\u00a0', ' ');
  expect([5, 60, 95].map((m) => say(mins(m)))).toEqual(['5 min', '1 h', '1 h 35 min']);
  expect([0, 545, 720, 1080, 1500].map((m) => say(clock(m)))).toEqual(['midnight', '9:05 AM', '12 noon', '6 PM', '1 AM']);
  expect(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-12'].map((d) => dayWords(d, '2026-12-29'))).toEqual(['yesterday', 'today', 'tomorrow', 'on Thursday', 'on 12 January']);
  expect([isTimeZone('Asia/Kolkata'), isTimeZone('Mars/Base')]).toEqual([true, false]);
});
