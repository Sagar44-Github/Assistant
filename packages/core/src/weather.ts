import { eq, users, type Db } from '@app/db';
import { AppError, City, coarse, type Sky, skyOf } from '@app/domain';
import { z } from 'zod';

// Real weather outside the window (WEA-1). Open-Meteo: free for private use, no key, no account. It gets a point rounded to ten kilometres and the name while somebody looks for a city, never who asks.

const HOUR = 3_600_000, FEW = 5 * 60_000;
export type WeatherBox = ReturnType<typeof createWeather>;
const Places = z.object({ results: z.array(z.object({ name: z.string(), latitude: z.number(), longitude: z.number(), admin1: z.string().optional(), country: z.string().optional() })).default([]) });
const Current = z.object({ current: z.object({ time: z.string(), weather_code: z.number(), cloud_cover: z.number(), temperature_2m: z.number(), snow_depth: z.number().nullable().default(0) }) });

export async function fetchWeather(url: string): Promise<unknown> {
  const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`weather answered ${r.status}`);
  return r.json();
}

export function createWeather({ db, now, load = fetchWeather, onError }: { db: Db; now: () => Date; load?: typeof fetchWeather; onError(e: unknown): void }) {
  // shortcut: kept in memory and lost at a restart, a table when there are many people
  const kept = new Map<string, { until: number; sky: Sky | null }>();
  return {
    /** Cities with this name, the biggest first */
    async places(name: string): Promise<City[]> {
      try {
        const { results } = Places.parse(await load(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=6&language=en&format=json`));
        return results.map((r) => City.parse({ name: [...new Set([r.name, r.admin1, r.country].filter(Boolean))].join(', ').slice(0, 120), lat: coarse(r.latitude), lon: coarse(r.longitude) }));
      } catch (e) { onError(e); throw new AppError('NOT_READY', 'The weather service does not answer right now. Try it again in a minute.'); }
    },
    /** Asked once an hour at most for each place, and only when somebody looks. Empty: no city, or nothing is known, then it looks as always. */
    async sky(userId: string): Promise<Sky | null> {
      const [u] = await db.asUser(userId, (tx) => tx.select({ city: users.city }).from(users).where(eq(users.id, userId))), c = u?.city; if (!c) return null;
      const at = now().getTime(), key = `${coarse(c.lat)} ${coarse(c.lon)}`, old = kept.get(key); if (old && old.until > at) return old.sky;
      try {
        const { current: w } = Current.parse(await load(`https://api.open-meteo.com/v1/forecast?latitude=${coarse(c.lat)}&longitude=${coarse(c.lon)}&current=weather_code,cloud_cover,temperature_2m,snow_depth&timezone=auto`));
        const sky = skyOf({ code: w.weather_code, cloud: w.cloud_cover, degrees: w.temperature_2m, depth: w.snow_depth ?? 0 }, c.lat, Number(w.time.slice(5, 7)));
        if (kept.size > 200) kept.clear(); kept.set(key, { until: at + HOUR, sky }); return sky;
      } catch (e) { onError(e); kept.set(key, { until: at + FEW, sky: null }); return null; }
    },
  };
}
