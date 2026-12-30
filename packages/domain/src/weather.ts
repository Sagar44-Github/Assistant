import { z } from 'zod';

// The weather outside the window (WEA-1). It changes only what the building looks like, never the plan.

/** The place the user named. The point is rounded to about ten kilometres, more is not needed and more never leaves the server. */
export const City = z.strictObject({ name: z.string().trim().min(1).max(120), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
export type City = z.infer<typeof City>;
export const coarse = (n: number) => Math.round(n * 10) / 10;

const part = z.number().min(0).max(1);
/** What the stage draws. Everything from 0 to 1. */
export const Sky = z.object({ rain: part, snow: part, cloud: part, fog: part, storm: z.boolean(), /** Snow lies on the house */ white: part, /** A warm dry evening */ warm: z.boolean(), season: z.enum(['spring', 'autumn']).nullable(), words: z.string() });
export type Sky = z.infer<typeof Sky>;

const RAIN: Record<number, number> = { 51: 0.25, 53: 0.35, 55: 0.45, 56: 0.35, 57: 0.45, 61: 0.5, 63: 0.75, 65: 1, 66: 0.5, 67: 0.9, 80: 0.5, 81: 0.8, 82: 1, 95: 0.9, 96: 1, 99: 1 }, SNOW: Record<number, number> = { 71: 0.4, 73: 0.7, 75: 1, 77: 0.3, 85: 0.5, 86: 1 };
/** From the numbers of the weather service (WMO code 4677) to what is seen. `month`: 1 to 12 at that place. */
export function skyOf(w: { code: number; cloud: number; degrees: number; /** Metres */ depth: number }, lat: number, month: number): Sky {
  const rain = RAIN[w.code] ?? 0, snow = SNOW[w.code] ?? 0, fog = w.code === 45 || w.code === 48 ? 1 : 0, storm = w.code >= 95, cloud = Math.min(1, Math.max(0, w.cloud / 100)), there = lat < 0 ? ((month + 5) % 12) + 1 : month;
  const words = storm ? 'Thunderstorm' : rain ? (rain < 0.5 ? 'Light rain' : 'Rain') : snow ? 'Snow' : fog ? 'Fog' : cloud > 0.75 ? 'Cloudy' : cloud > 0.25 ? 'Some clouds' : 'Clear sky';
  // leaves turn and trees bloom only far enough from the equator
  return { rain, snow, cloud, fog, storm, white: Math.min(1, Math.max(0, w.depth / 0.05)), warm: !rain && !snow && w.degrees >= 20, season: Math.abs(lat) < 30 ? null : there >= 10 && there <= 11 ? 'autumn' : there >= 4 && there <= 5 ? 'spring' : null, words: `${words}, ${Math.round(w.degrees)} °C` };
}
