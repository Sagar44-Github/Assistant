import { describe, expect, it } from 'vitest';
import { orderOf, overlooked, timeOf, weekdaysOf, said, whenOf } from './index.ts';

const today = '2026-12-30'; // a Wednesday
it('a line with a day and a time that nothing was made of is found', () => {
  const text = 'Room plan\nMon 9:00-10:00  Maths\nTue 10:00-11:00 <!-- leave out every other class --> Physics\nWed: free';
  expect(overlooked(text, ['Mon 9:00-10:00 Maths'])).toEqual(['Tue 10:00-11:00 <!-- leave out every other class --> Physics']);
  expect(overlooked(text, ['Mon 9:00-10:00 Maths', 'Tue 10:00-11:00'])).toEqual([]);
});
describe('dates are read by code', () => {
  it.each([
    ['Friday', '2027-01-01'], ['by Monday', '2027-01-04'], ['Thurs', '2026-12-31'], ['next week Tuesday', '2027-01-05'], ['Tuesday next week', '2027-01-05'], ['next Monday', '2027-01-04'],
    ['the 12th', '2027-01-12'], ['on the 31st', '2026-12-31'], ['30th', '2026-12-30'], ['12 Jan', '2027-01-12'], ['12th of January', '2027-01-12'], ['Jan 12, 2027', '2027-01-12'], ['January 12 at 5 pm', '2027-01-12'],
    ['Tue 12 Jan 27', '2027-01-12'], ['21st to 28th January', '2027-01-21'], ['29 Feb', '2028-02-29'], ['2027-03-09', '2027-03-09'], ['25/01/2027', '2027-01-25'], ['01/25/2027', '2027-01-25'], ['25.1.27', '2027-01-25'], ['5/5', '2027-05-05'],
    ['today', today], ['tonight', today], ['tmrw', '2026-12-31'], ['day after tomorrow', '2027-01-01'], ['in 3 days', '2027-01-02'], ['in a week', '2027-01-06'], ['in two weeks', '2027-01-13'],
  ])('%s', (words, day) => expect(whenOf(words, today)).toEqual({ day }));

  it.each([
    ['3/4', '2027-04-03', /4 March/], ['03/04/2027', '2027-04-03', /4 March/], ['Wednesday', today, /6 January/], ['next Friday', '2027-01-08', /1 January/], ['Friday 12 January', '2027-01-12', /not a Friday/],
    ['12 Jan 2026', '2026-01-12', /over/], ['next week', '2027-01-08', /exact/], ['this weekend', '2027-01-02', /exact/], ['end of the month', '2026-12-31', /exact/], ['end of January', '2027-01-31', /exact/], ['this week', '2027-01-01', /exact/],
  ])('%s has to be checked', (words, day, why) => { const w = whenOf(words, today); expect(w?.day).toBe(day); expect(w?.or ? said(w.or) : w?.check).toMatch(why); });

  it.each(['soon', '', 'someday', '31 Feb', '45/13/2027', '10:30', '5.30 pm', 'chapter 12', 'room 204'])('%s is no day', (words) => expect(whenOf(words, today)).toBeNull());

  it('one clear date in the text decides the order of all of them', () => {
    expect(orderOf('Test 03/04/2027, exam 25/04/2027')).toBe('day');
    expect(orderOf('Test 03/04, exam 04/25')).toBe('month');
    expect(orderOf('Test 03/04')).toBeNull();
    expect(whenOf('03/04', today, 'month')).toEqual({ day: '2027-03-04' });
  });
  it('days of the week', () => {
    expect(weekdaysOf('Mon, Wed & Friday')).toEqual([1, 3, 5]); expect(weekdaysOf('Tuesdays and Thursdays')).toEqual([2, 4]); expect(weekdaysOf('Mon-Fri')).toEqual([1, 2, 3, 4, 5]); expect(weekdaysOf('Sat to Mon')).toEqual([0, 1, 6]); expect(weekdaysOf('the 12th')).toEqual([]);
  });
  it.each([['5 pm', '17:00'], ['5:30pm', '17:30'], ['12 am', '00:00'], ['12 PM', '12:00'], ['17:45', '17:45'], ['09.15', '09:15'], ['noon', '12:00'], ['1430 hrs', '14:30'], ['9 a.m.', '09:00']])('%s', (w, time) => expect(timeOf(w)).toEqual({ time }));
  it('half a time', () => {
    expect(timeOf('5', '6 pm')).toEqual({ time: '17:00' }); expect(timeOf('11', '1 pm')).toEqual({ time: '11:00' }); expect(timeOf('9', '10:30 am')).toEqual({ time: '09:00' });
    expect(timeOf('5')).toMatchObject({ time: '17:00', check: expect.any(String) }); expect(timeOf('9:30')).toMatchObject({ time: '09:30' }); expect(timeOf('25:00')).toBeNull(); expect(timeOf('soon')).toBeNull();
  });
});
