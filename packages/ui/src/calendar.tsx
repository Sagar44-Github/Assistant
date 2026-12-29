import { useState } from 'react';
import { Button } from './parts.tsx';

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const say = (day: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(day));
/** `share`: 0 is empty, 1 is full. `words`: what it says when the day is chosen. */
export type Fill = { share: number; full: boolean; words: string };

/** A month to choose a day from. The light under a day shows how full it already is, so you see where there is room. */
export function Calendar({ day, today, first, last, fill, onChoose }: { day: string | null; today: string; first: string; last: string; fill(day: string): Fill; onChoose(day: string): void }) {
  const [month, turn] = useState((day ?? first).slice(0, 7)), y = +month.slice(0, 4), m = +month.slice(5) - 1, to = (n: number) => () => turn(iso(y, m + n, 1).slice(0, 7));
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number], week = new Date(today).getUTCDay(), near = (n: number) => iso(ty, tm - 1, td + n), ok = (d: string) => d >= first && d <= last;
  const quick = ([['Today', 0], ['Tomorrow', 1], ['Saturday', (13 - week) % 7], ['Next Monday', (8 - week) % 7 || 7]] as const).map(([name, n]) => [name, near(n)] as const).filter(([, d], i, l) => ok(d) && l.findIndex((x) => x[1] === d) === i);
  const days = Array.from({ length: new Date(Date.UTC(y, m + 1, 0)).getUTCDate() }, (_, i) => iso(y, m, i + 1)), choose = (d: string) => { turn(d.slice(0, 7)); onChoose(d); };
  return (
    <div className="cal">
      {quick.length > 0 && <div className="quick">{quick.map(([name, d]) => <button key={d} type="button" aria-pressed={d === day} onClick={() => choose(d)}>{name}</button>)}</div>}
      <div className="month"><Button onClick={to(-1)} disabled={month <= first.slice(0, 7)} aria-label="Month before">Before</Button><b aria-live="polite">{say(`${month}-01`, { month: 'long', year: 'numeric' })}</b><Button onClick={to(1)} disabled={month >= last.slice(0, 7)} aria-label="Next month">After</Button></div>
      <div className="days" role="group" aria-label="Days">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d} aria-hidden="true">{d}</span>)}
        {days.map((d, i) => { const f = fill(d); return <button key={d} type="button" disabled={!ok(d)} aria-pressed={d === day} aria-label={`${say(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${f.words}`} className={[d === today && 'now', f.full && 'full'].filter(Boolean).join(' ') || undefined} {...(!i && { style: { gridColumnStart: ((new Date(d).getUTCDay() + 6) % 7) + 1 } })} onClick={() => choose(d)}><b>{i + 1}</b><i><i style={{ width: `${Math.round(Math.min(1, f.share) * 100)}%` }} /></i></button>; })}
      </div>
      <p className="small" aria-live="polite">{day ? `${say(day, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^(\w+) /, '$1, ')}: ${fill(day).words}.` : 'Choose a day.'}</p>
    </div>
  );
}
