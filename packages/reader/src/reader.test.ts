import { describe, expect, it } from 'vitest';
import { asksOf, badly, blocksOf, documentOf, doubtsIn, garbled, grayOf, leanOf, lettersOf, pageIn, type Pixels, repaired, type Rule, settled, rulesIn, type Sheet, sheetOf, stripsOf, type Word, wordsIn, write } from './index.ts';

/** Words at a place, each letter five wide, like a line that was typed */
const line = (x: number, y: number, text: string, more: Partial<Word> = {}): Word[] => { let at = x; return text.split(' ').map((t) => { const w = { t, x: at, y, w: t.length * 5, h: 10, page: 0, by: 'pdf' as const, sure: 1, ...more }; at += t.length * 5 + 3; return w; }); };
const sheet = (words: Word[], rules: Rule[] = [], page = 0): Sheet => ({ page, w: 600, h: 800, words: words.map((w) => ({ ...w, page })), rules, holes: [] });
const text = (s: Sheet) => documentOf([s]).pages[0]!.text;
const box = (xs: number[], ys: number[]): Rule[] => [...xs.map((x) => ({ x1: x, x2: x, y1: ys[0]!, y2: ys.at(-1)! })), ...ys.map((y) => ({ y1: y, y2: y, x1: xs[0]!, x2: xs.at(-1)! }))];

it('reads the left column before the right one, and what goes across the page first', () => {
  const side = (x: number, name: string) => Array.from({ length: 6 }, (_, k) => line(x, 100 + k * 13, `${name}${k} words that fill the column here`)).flat();
  const t = text(sheet([...line(40, 60, 'A title that goes across both of the columns of this page and even a little further than that'), ...side(330, 'right'), ...side(40, 'left')]));
  expect(t.indexOf('left5')).toBeLessThan(t.indexOf('right0'));
  expect(t.indexOf('title')).toBeLessThan(t.indexOf('left0'));
});

it('puts a sentence together again, also a word that was cut at the end of the line', () => {
  expect(text(sheet([...line(40, 60, 'The first test of the year covers all of the infor-'), ...line(40, 73, 'mation from the first three units and nothing else.'), ...line(40, 100, 'A new thought.')]))).toBe('The first test of the year covers all of the information from the first three units and nothing else.\nA new thought.');
});

it('rebuilds a table from its lines, with fields that cover several rows', () => {
  const rules = box([40, 140, 300, 400], [50, 80, 110, 140]).map((r) => (r.y1 === 110 && r.y2 === 110 ? { ...r, x1: 140 } : r)); // no line under the first field of the second row
  expect(text(sheet([...line(50, 60, 'Day'), ...line(150, 60, 'Topic'), ...line(310, 60, 'Room'), ...line(50, 105, 'Monday'), ...line(150, 90, 'Sets'), ...line(310, 90, 'A1'), ...line(150, 120, 'Graphs'), ...line(310, 120, 'A2')], rules))).toBe('| Day | Topic | Room |\n| Monday | Sets | A1 |\n| Monday | Graphs | A2 |');
});

it('rebuilds a table without lines from the gaps, also when a field has two lines', () => {
  const rows = [['Code', 'Subject', 'Date'], ['CS1', 'Data and other', '18 January'], ['PH2', 'Physics', '20 January'], ['MA3', 'Maths', '22 January']];
  const words = rows.flatMap((r, k) => r.flatMap((c, j) => line(40 + j * 130, 60 + k * 34, c)));
  expect(text(sheet([...words, ...line(170, 106, 'structures')]))).toBe('| Code | Subject | Date |\n| CS1 | Data and other structures | 18 January |\n| PH2 | Physics | 20 January |\n| MA3 | Maths | 22 January |');
});

it('makes a timetable into days and times, also without am and pm and over a long field', () => {
  const xs = [40, 120, 220, 320, 420], ys = [50, 80, 110, 140, 170], rules = box(xs, ys).map((r) => (r.y1 === 140 && r.y2 === 140 ? { ...r, x2: 320 } : r));
  const words = [...line(45, 60, 'Time'), ...line(125, 60, 'Mon'), ...line(225, 60, 'Tue'), ...line(325, 60, 'Wed'), ...line(45, 90, '9.00-9.50'), ...line(45, 120, '12.00-1.00'), ...line(45, 150, '2.00-3.00'), ...line(125, 90, 'Maths, B1'), ...line(225, 90, 'FREE'), ...line(225, 150, 'Art'), ...line(325, 140, 'Lab, L3')];
  expect(text(sheet(words, rules))).toBe('Monday, 09:00 to 09:50: Maths, B1\nTuesday, 14:00 to 15:00: Art\nWednesday, 12:00 to 15:00: Lab, L3');
});

it('a table that goes on over the page stays one, and what stands on every page stands there once', () => {
  const page = (n: number) => sheet([...line(40, 20, 'City College'), ...line(280, 780, `Page ${n + 1}`), ...[n * 3, n * 3 + 1, n * 3 + 2].flatMap((k, j) => [...line(50, 160 + j * 30, `n${k}`), ...line(150, 160 + j * 30, `v${k}`)]), ...line(50, 130, 'No'), ...line(150, 130, 'Value')], box([40, 140, 300], [120, 150, 180, 210, 240]), n);
  const { pages } = documentOf([page(0), page(1), page(2)]);
  expect(pages.map((p) => p.text)).toEqual([`City College\n| No | Value |\n${Array.from({ length: 9 }, (_, k) => `| n${k} | v${k} |`).join('\n')}`, '', '']);
  expect(pages[0]!.from.at(-1)![2]).toBe(2); // the last field still knows that it stands on the third page
});

it('every word knows its place, and a doubtful one stands alone with its doubtful letter', () => {
  const s = sheet([...line(60, 80, 'Room'), ...line(90, 80, 'B1l2', { by: 'ocr', sure: 0.6, odd: [2] })]), { text: t, from } = write(blocksOf(s), () => s), [at, to, page, x, , , , by, sure, odd] = from.at(-1)!;
  expect([t.slice(at, to), page, x, by, sure, t[odd!]]).toEqual(['B1l2', 0, 150, 2, 60, 'l']);
});

it('a font that lies is noticed, codes and other languages are not', () => {
  const w = (s: string) => s.split(' ').map((t) => ({ t }));
  expect(garbled(w('Uif gjstu joufsobm uftu jt po Npoebz jo Ibmm gps bmm tuvefout pg uif tfdpoe zfbs'))).toBe(true);
  expect(garbled(w('CS2101 PH1102 The first internal test is on Monday in Hall 4 for all students of B.Tech'))).toBe(false);
  expect(garbled(w('Der Elternabend findet am Donnerstag in der Aula statt Schwimmbad geschlossen'))).toBe(false);
});

// The orders of a PDF: 37 font, 42 place, 44 letters, 59 color, 38 how it is drawn, 85 picture, 12 where, 10 and 11 keep and go back
const letters = (s: string) => [...s].map((c) => ({ unicode: c, width: 500, isSpace: c === ' ' }));
const type = (x: number, y: number, s: string, size = 10): [number, unknown[]][] => [[37, ['f', size]], [42, [1, 0, 0, 1, x, y]], [44, [letters(s)]]];
const drawn = (l: [number, unknown[]][]) => sheetOf(0, [1, 0, 0, -1, 0, 800], 600, 800, { fn: l.map((o) => o[0]), args: l.map((o) => o[1]), font: () => ({}) });

it('words that nobody can see are never read as if they were there', () => {
  const s = drawn([...type(40, 700, 'Hello there'), [59, ['#ffffff']], ...type(40, 600, 'white'), [59, ['#000000']], ...type(40, 500, 'tiny', 1), ...type(700, 400, 'outside'), [38, [3]], ...type(40, 300, 'ghost')]);
  expect(s.words.filter((w) => !w.unseen).map((w) => w.t)).toEqual(['Hello', 'there']);
  const read = documentOf([s]);
  expect(read.pages[0]!.text).toBe('Hello there');
  expect(read.hidden).toBe('white tiny outside ghost');
});

it('a scan with a printed line above it is still a picture that has to be read', () => {
  const s = drawn([...type(40, 780, 'Scanned copy 0231 of the office'), [10, []], [12, [560, 0, 0, 740, 20, 20]], [85, ['img', 100, 100]], [11, []]]);
  expect(s.holes).toHaveLength(1);
  expect(documentOf([s]).pages[0]!.text).toBe('Scanned copy 0231 of the office');
});

/** A photo as numbers: `paint` says how bright each point is */
const photo = (w: number, h: number, paint: (x: number, y: number) => number): Pixels => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = paint(x, y); d[i + 3] = 255; } return { w, h, d }; };
/** Lines of "writing": short dark strokes on paper */
const ink = (x: number, y: number, paper = 220) => (y % 30 < 12 && x % 9 < 4 && x > 60 && x < 540 && y > 60 && y < 740 ? 40 : paper);

it('finds the page on a table and pulls it straight', () => {
  const lean = 0.06, on = (x: number, y: number) => { const u = x - 90 - (y - 60) * lean, v = y - 60 + (x - 90) * lean; return u > 0 && u < 600 && v > 0 && v < 800 ? ink(u, v) : 70; }, p = photo(800, 960, on), quad = pageIn(grayOf(p, 480))!;
  expect(quad.map(([x, y]) => [Math.round(x * 800), Math.round(y * 960)])).toEqual([[90, 60], [688, 24], [736, 821], [138, 857]].map(([x, y]) => [expect.closeTo(x!, -1), expect.closeTo(y!, -1)]));
  const { page, bad, found } = repaired(p);
  expect(found).toBe(true); expect(bad).toBeNull(); expect(Math.abs(leanOf(grayOf(page, 900)))).toBeLessThan(0.25);
});
it('takes a shadow away, and says what is wrong with a photo that is too bad', () => {
  const shadow = repaired(photo(600, 800, (x, y) => ink(x, y) * (x < 250 ? 0.45 : 1))).page, at = (x: number, y: number) => shadow.d[(Math.round((y / 800) * shadow.h) * shadow.w + Math.round((x / 600) * shadow.w)) * 4]!;
  expect(Math.abs(at(100, 25) - at(500, 25))).toBeLessThan(16);
  const say = (f: (x: number, y: number) => number) => badly(grayOf(photo(600, 800, f), 1400), null);
  expect(say(ink)).toBeNull();
  expect(say((x, y) => ink(x, y) * 0.2)).toMatch(/^Too dark\. /);
  expect(say((x, y) => ink(x, y) * (x < 300 ? 0.15 : 1))).toMatch(/dark on the left/);
  expect(say((x, y) => 130 + 90 * Math.sin(x / 6) * (y % 30 < 12 ? 1 : 0))).toMatch(/blurred/);
});
it('sees drawn lines also when they lean a little, and never takes writing for one', () => {
  const g = grayOf(photo(1100, 800, (x, y) => (Math.abs(y - 200 - x * 0.006) < 1.2 || Math.abs(x - 500) < 1.2 ? 60 : ink(x, y, 245))), 4000), r = rulesIn(g);
  expect(r).toHaveLength(2); expect(r.filter((l) => l.y1 === l.y2)).toHaveLength(1);
});
it('makes words with places out of what the two models say', () => {
  const map = new Float32Array(100 * 40); for (let y = 10; y < 20; y++) for (let x = 10; x < 90; x++) map[y * 100 + x] = 0.9;
  const [s] = stripsOf(map, 100, 40, 2, 2); expect(s).toMatchObject({ cx: expect.closeTo(100, 0), cy: expect.closeTo(30, 0), a: 0 }); expect(s!.w).toBeGreaterThan(160);
  // "Hi 0" in ten steps, the last letter is not sure
  const line = lettersOf([0, 1, 1, 2, 0, 3, 0, 4, 4, 0], [1, 0.9, 0.99, 0.98, 1, 0.9, 1, 0.6, 0.7, 1], ['H', 'i', ' ', '0']), words = wordsIn(line, s!, 3);
  expect(words.map((w) => [w.t, w.page, w.by, Math.round(w.sure * 100), w.odd])).toEqual([['Hi', 3, 'ocr', 98, undefined], ['0', 3, 'ocr', 70, [0]]]);
  expect(words[1]!.x).toBeGreaterThan(words[0]!.x + words[0]!.w);
});

describe('two readers', () => {
  const line = (text: string, sure: Record<string, number>) => { const from: number[][] = []; for (const m of text.matchAll(/\S+/g)) from.push([m.index, m.index + m[0].length, 0, m.index * 10, 100, m[0].length * 9, 20, 2, sure[m[0]] ?? 99]); return { text, from }; };
  it('only asks about lines with a doubtful date, number or word', () => {
    expect(asksOf(line('Bring your identity card', { card: 80 }))).toEqual([]);
    expect(asksOf(line('Test on 18 January in Hall 4', { 18: 70 }))).toEqual([{ at: 0, to: 28, x: 0, y: 100, w: 279, h: 20 }]);
  });
  it('is sure when both say the same, and keeps the mark when they do not', () => {
    const l = line('Test on 18 January in Ha11 4', { 18: 70, Ha11: 60 }), again = (text: string) => settled(l, [{ at: 0, to: 28, text }]);
    expect(doubtsIn(l)).toEqual(['18', 'Ha11']);
    const same = again('Test on 18 January in Hall 4');
    expect(same.text).toBe('Test on 18 January in Hall 4'); expect(same.from.map((s) => [same.text.slice(s[0], s[1]), s[7], s[8]])).toContainEqual(['Hall', 3, 40]); expect(same.from.find((s) => same.text.slice(s[0], s[1]) === '18')![8]).toBe(97);
    const other = again('Test on 13 January in Hall 4');
    expect(other.text).toContain('13 January'); expect(doubtsIn(other)).toEqual(['13']);
    // what the first reader was sure about is not thrown away, but it is marked
    const firm = settled(line('Room B204', {}), [{ at: 0, to: 9, text: 'Room 8204' }]);
    expect(firm.text).toBe('Room B204'); expect(doubtsIn(firm)).toEqual(['B204']);
    expect(settled(line('on 18 May', { 18: 50 }), [{ at: 0, to: 9, text: 'on [?] May' }])).toMatchObject({ text: 'on 18 May' });
  });
  it('a time that was written anew for the timetable is only compared', () => {
    const t = { text: 'Monday, 09:00 to 09:50: Maths', from: [[0, 6, 0, 0, 100, 50, 20, 2, 99], [8, 22, 0, 100, 50, 80, 20, 2, 60], [24, 29, 0, 100, 100, 50, 20, 2, 99]] };
    expect(doubtsIn(settled(t, [{ at: 8, to: 22, text: '9.00-9.50' }]))).toEqual([]);
    expect(settled(t, [{ at: 8, to: 22, text: '9.00-9.30' }])).toMatchObject({ text: t.text }); expect(doubtsIn(settled(t, [{ at: 8, to: 22, text: '9.00-9.30' }]))).toEqual(['09:00 to 09:50']);
  });
});
