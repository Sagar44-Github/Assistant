import type { City, Op, Plan } from '@app/domain';
import { Button, Field, Sheet } from '@app/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from './api.ts';
import { said } from './pages.tsx';

/** The weather of the city the user named. Asked when the app is opened or looked at again, at most once an hour (WEA-1). */
export const useWeather = (on: boolean, city: City | null) => useQuery({ queryKey: ['weather', city?.name], queryFn: api.weather, enabled: on && !!city, staleTime: 3_600_000, refetchOnWindowFocus: true, retry: false });

export function Weather({ open, onClose, plan, save, say }: { open: boolean; onClose(): void; plan: Plan; save(...ops: Op[]): Promise<unknown>; say(words: string): void }) {
  const look = useMutation({ mutationFn: api.places }), leave = () => { look.reset(); onClose(); }, set = (city: City | null) => { leave(); void save({ op: 'city.set', city }).catch((e) => say(said(e))); };
  return (
    <Sheet title="Whose weather is outside?" open={open} onClose={leave}>
      <p className="small">When it rains there, it rains here. It changes only the picture, never your plan.</p>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get('city')).trim(); if (name.length > 1) look.mutate(name); }}>
        <Field name="City"><input name="city" type="text" data-first="" autoComplete="off" maxLength={80} enterKeyHint="search" defaultValue={plan.city?.name.split(',')[0]} /></Field>
        <Button type="submit" look="main" disabled={look.isPending}>{look.isPending ? 'Looking' : 'Look for it'}</Button>
      </form>
      <div role="status">{look.isError ? <p className="alarm">{said(look.error)}</p> : look.data && !look.data.length ? <p>I do not find a city with this name. Try the next bigger one.</p> : look.data ? <p className="small">Which one?</p> : null}</div>
      {look.data?.map((c) => <Button key={`${c.name} ${c.lat} ${c.lon}`} onClick={() => set(c)}>{c.name}</Button>)}
      {plan.city && <Button onClick={() => set(null)}>Without real weather</Button>}
      <p className="small">The weather comes from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo.com</a>, city names from <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>). They get the city, roughly, and not who you are.</p>
    </Sheet>
  );
}
