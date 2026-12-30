import { expect, it } from 'vitest';
import { coarse, skyOf } from './weather.ts';

it('turns the numbers of the weather service into what is seen (WEA-1)', () => {
  const now = { code: 0, cloud: 5, degrees: 24.4, depth: 0 };
  expect(skyOf(now, 12, 10)).toEqual({ rain: 0, snow: 0, cloud: 0.05, fog: 0, storm: false, white: 0, warm: true, season: null, words: 'Clear sky, 24 °C' }); // near the equator no leaves fall
  expect(skyOf({ ...now, code: 65, cloud: 100 }, 52, 10)).toMatchObject({ rain: 1, warm: false, season: 'autumn', words: 'Rain, 24 °C' });
  expect(skyOf({ ...now, code: 95, cloud: 100 }, 52, 7)).toMatchObject({ storm: true, season: null });
  expect(skyOf({ code: 73, cloud: 100, degrees: -2.6, depth: 0.2 }, 52, 1)).toMatchObject({ snow: 0.7, white: 1, words: 'Snow, -3 °C' });
  expect(skyOf(now, -34, 4).season).toBe('autumn'); // the south is half a year behind
  expect(skyOf(now, -34, 10).season).toBe('spring');
  expect(skyOf({ ...now, code: 1234, cloud: 400 }, 52, 1)).toMatchObject({ rain: 0, snow: 0, cloud: 1 }); // nonsense from outside does no harm
  expect(coarse(12.9716)).toBe(13);
});
