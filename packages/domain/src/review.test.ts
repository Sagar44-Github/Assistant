import { expect, it } from 'vitest';
import { remember } from './review.ts';

it('remembers finished folders and big things, and counts the months (MEM-4)', () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`, folders = [{ id: id(1), up: null, name: 'Semester' }, { id: id(2), up: id(1), name: 'Chemistry' }, { id: id(3), up: null, name: 'Move' }], done = (n: number, title: string, folder: string | null, day: string, minutes: number) => ({ id: id(n), title, scene: 'desk', folder, day, minutes });
  const l = [done(4, 'Lab', id(2), '2026-12-20', 60), done(5, 'Report', id(2), '2026-11-30', 200), done(6, 'Boxes', id(3), '2026-12-01', 30), done(7, 'Novel', null, '2026-12-05', 240)];
  const r = remember(folders, [id(1), null], l); // something is still open in the semester, but not in chemistry
  expect(r.projects.map((p) => [p.name, p.folder, p.things, p.minutes, p.day])).toEqual([['Chemistry', true, 2, 260, '2026-12-20'], ['Novel', false, 1, 240, '2026-12-05']]); // one thing alone makes no project, and the report is inside chemistry already
  expect(r.months).toEqual([{ month: '2026-12', things: 3, minutes: 330, most: 'Novel' }, { month: '2026-11', things: 1, minutes: 200, most: 'Report' }]);
  expect(remember(folders, [], l).projects.map((p) => p.name)).toEqual(['Semester', 'Novel']); // everything is done: only the upper one
  expect(remember(folders, [id(2)], l).projects.map((p) => p.name)).toEqual(['Novel', 'Report']);
});
