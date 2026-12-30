import { expect, it } from 'vitest';
import { overlooked, spotsOf } from './index.ts';

it('a found thing knows its place on the page, and which of its letters are doubtful', () => {
  const pages = [{ text: 'My own words' }, { text: '# Test\nMonday, 09:00 to 09:50: Maths, C301', from: [[2, 6, 0, 10, 10, 50, 20, 1, 100], [7, 13, 0, 300, 5, 80, 20, 1, 100], [15, 29, 0, 5, 200, 90, 20, 1, 100], [31, 37, 0, 300, 200, 70, 20, 2, 100], [38, 42, 0, 380, 202, 40, 20, 2, 60, 40]] }];
  expect(spotsOf(pages, [{ quote: 'My own words' }, { quote: 'monday,  09:00 to 09:50: Maths, C301' }, { quote: 'not there' }])).toEqual([{ n: 1, of: 1, page: 0, box: [300, 200, 120, 22], odd: [33] }]);
});
it('a line with a date that nothing was made of is told', () => {
  expect(overlooked('Date: 3 May 2027\nPay by 5 May 2027.\nClasses begin on 4 January 2027.\nThe quiz is on 7 May 2027.', ['Pay by 5 May 2027.'])).toEqual(['The quiz is on 7 May 2027.']);
});
