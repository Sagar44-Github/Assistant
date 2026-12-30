import { expect, it } from 'vitest';
import { copied, wroteOn } from './index.ts';

const today = '2026-12-30';
it('messages copied from WhatsApp lose their clocks, and each one keeps its day', () => {
  const c = copied('[28/12, 9:05 pm] Mum: Dentist tomorrow at 5\nbring the card\n[30/12, 8:10 am] Mum: <Media omitted>\n[30/12, 8:11 am] Mum: Milk today', today)!;
  expect(c.text).toBe('Mum: Dentist tomorrow at 5\nbring the card\nMum: Milk today');
  expect([wroteOn(c, 'Dentist tomorrow at 5'), wroteOn(c, 'bring the card'), wroteOn(c, 'Milk today'), wroteOn(c, 'nothing')]).toEqual(['2026-12-28', '2026-12-28', '2026-12-30', undefined]);
});
it.each([
  ['[12/28, 9:05 PM] Sam: x', '2026-12-28', 'month'], ['[28/12/26, 21:05:11] Sam: x', '2026-12-28', 'day'], ['28/12/26, 9:05\u202fpm - Sam: x', '2026-12-28', 'day'], ['[9:05 pm, 28/12/2026] Sam: x', '2026-12-28', 'day'],
  ['[5/12, 9:05 pm] Sam: x', '2026-12-05', 'day'], ['[31/12, 9:05 pm] Sam: x', '2026-12-31', 'day'], ['28.12.26, 21:05 - Sam: x', '2026-12-28', 'day'],
])('every way WhatsApp writes the time: %s', (text, day, order) => { expect(copied(text, today)).toMatchObject({ text: 'Sam: x', days: [{ at: 0, day }], order }); });
it('any other text stays as it is', () => {
  for (const text of ['Meeting on 30/12, 10:05 am', '30/12 Physics\n31/12 Chemistry', '[40/40, 10:05 am] Sam: x', '', 'Hand in the form\n[30/12, 10:05 am] Sam: x']) expect(copied(text, today)).toBeNull();
});
