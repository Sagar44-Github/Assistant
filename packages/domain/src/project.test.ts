import { expect, it } from 'vitest';
import type { Plan } from './plan.ts';
import { projectOf } from './project.ts';

const work = (id: string, day: string, left: number, folder: string, risk = 0) => ({ id, type: 'work', title: id, day, left, folder, risk });
const plan = (more: object = {}) => ({ day: '2026-12-31', folders: [{ id: 'top', up: null, name: 'Chemistry' }, { id: 'deep', up: 'top', name: 'Lab' }, { id: 'other', up: null, name: 'Maths' }], items: [work('Report', '2027-01-08', 90, 'deep'), work('Exam', '2027-01-04', 60, 'top', 2), work('Set', '2027-01-02', 60, 'other')], entries: [{ itemId: 'Exam', day: '2026-12-31', minutes: 30, done: false }], overflow: [], missed: [], ...more }) as unknown as Plan;
const words = (p: Plan, id: string, done: number) => projectOf(p, id, done)?.words.join(' ').replaceAll('\u00a0', ' ');

it('counts what is done and open in a folder and below it, and says what does not fit', () => {
  expect(words(plan(), 'top', 2)).toBe('2 of 4 done, 2 h 30 min to go. The next end is Monday: Exam. Exam is tight. 30 min of it are today.');
  expect(words(plan({ overflow: [{ itemId: 'Report', minutes: 60 }], missed: ['Report'] }), 'top', 2)).toContain('1 h find no room in time. 30 min of it are today. A part of it was missed and is planned again.');
  expect(words(plan({ items: [] }), 'top', 3)).toBe('All 3 done.'); expect(projectOf(plan({ items: [] }), 'top', 0)).toBeNull();
});
