import { expect, it } from 'vitest';
import { above, belongs, below, kindOf, link, misplaced, OwnPage, plain, tree } from './index.ts';

const f = (id: string, up: string | null, name = id) => ({ id, up, name });
const l = [f('uni', null, 'University'), f('chem', 'uni', 'Chemistry'), f('lab', 'chem', 'Lab reports'), f('one', 'lab', 'First lab'), f('home', null, 'Home')];

it('folders lie in each other, but never in themselves and never five deep', () => {
  expect(tree(l).map((x) => `${x.deep}${x.id}`)).toEqual(['0uni', '1chem', '2lab', '3one', '0home']);
  expect(below(l, 'chem')).toEqual(['chem', 'lab', 'one']);
  expect(above(l, 'lab').map((x) => x.id)).toEqual(['uni', 'chem', 'lab']);
  expect(misplaced(l, 'chem', 'one')).toBe('A folder cannot lie in itself.');
  expect(misplaced(l, null, 'one')).toBe('Folders go 4 deep, no further.');
  expect(misplaced(l, 'uni', 'home')).toBe('Folders go 4 deep, no further.');
  expect(misplaced(l, 'one', 'home')).toBe('');
  expect(misplaced(l, 'one', 'nowhere')).toBe('That folder is gone.');
});

it('suggests a folder only when one is clearly meant', () => {
  expect(belongs('Syllabus Chemistry 2027, chemistry exam', l)?.id).toBe('chem');
  expect(belongs('bring your lab reports', l)?.id).toBe('lab');
  expect(belongs('the report about the river', l)).toBeUndefined();
  expect(['Chemistry syllabus 2027', 'Mon Tue Wed Thu Fri 9 Maths', 'Formula sheet', 'Dear parents'].map(kindOf)).toEqual(['syllabus', 'timetable', 'material', 'other']);
  expect(belongs('chemistry at the university', [f('a', null, 'Chemistry'), f('b', null, 'University')])).toBeUndefined();
});

it('takes a page only with known blocks and safe links, and knows its words', () => {
  const text = (t: string, href?: string) => ({ type: 'text', text: t, ...(href && { marks: [{ type: 'link', attrs: { href } }] }) });
  const page = (...content: unknown[]) => OwnPage.safeParse({ type: 'doc', content });
  const p = page({ type: 'heading', attrs: { level: 2 }, content: [text('Exam')] }, { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [text('Read '), text('this', 'https://example.com')] }] }] });
  expect(plain(p.data!)).toBe('Exam\n[done] Read this');
  expect(page({ type: 'paragraph', content: [text('x', 'javascript:alert(1)')] }).success).toBe(false);
  expect(page({ type: 'iframe' }).success).toBe(false);
  expect(link.safeParse('file:///c:/x').success).toBe(false);
});
