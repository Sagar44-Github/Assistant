import { type Op, addDays, dayWords, decided, type Item, mins, type Plan, whyNotToday, whyToday } from '@app/domain';
import { Button, Page } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useRef, useState } from 'react';
import { api } from './api.ts';
import { useBoard } from './board.ts';
import type { Agree } from './changes.ts';
import { back, go } from './device.ts';
import { type Common, Offline, said } from './pages.tsx';
import { cap } from './today.tsx';
import { ThisWasWrong } from './wrong.tsx';

const FEW = 8, TITLE = ['Nothing is on today', 'Why this one today?', 'Why these two today?', 'Why these three today?', 'Why these four today?'];
/** What stands on the tag of a key: the day, as short as possible */
export const short = (d: string, today: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...(d < addDays(today, 7) ? { weekday: 'short' } : { day: 'numeric', month: 'short' }) }).format(new Date(d));
type Props = Common & { plan: Plan; agree: Agree; onOpen(id: string): void; /** The hooks on the board, each beside its words */ onVisit(v: Visit | null): void };

/** The key board. An empty hook is a room with light today. Beside each hook stands the true reason, straight from the planner. */
export function Why({ plan, agree, onOpen, onVisit, onHole, say }: Props) {
  const day = plan.day, board = useRef<HTMLDivElement>(null), [more, tell] = useState<string | null>(null), [wish, ask] = useState<string | null>(null), [all, showAll] = useState(false), [busy, wait] = useState(false);
  const now = (i: Item) => plan.entries.filter((e) => e.itemId === i.id && e.day === day), next = (i: Item) => plan.entries.find((e) => e.itemId === i.id && e.day > day && !e.done && e.kind !== 'goal'), none = (i: Item) => plan.overflow.find((o) => o.itemId === i.id)?.minutes ?? 0;
  const work = plan.items.filter((i) => !i.waiting).filter((i) => i.type === 'work' || i.type === 'goal' || i.type === 'later'), on = work.filter((i) => now(i).length), chosen = [...on.filter((i) => i.type === 'work'), ...on.filter((i) => i.type === 'goal')], when = (i: Item) => (i.type === 'later' ? '~' : i.type === 'goal' ? '9' : next(i)?.day ?? '0');
  const others = work.filter((i) => !now(i).length && (i.type !== 'work' || i.left)).sort((a, b) => when(a).localeCompare(when(b)) || a.day.localeCompare(b.day)), list = all ? others : others.slice(0, FEW);
  const filled = plan.entries.filter((e) => e.day === day).reduce((s, e) => s + e.minutes, 0), tag = (i: Item) => (i.type === 'later' ? '?' : i.type === 'goal' ? 'free' : next(i) ? short(next(i)!.day, day) : '!');

  // The hooks hang exactly beside their words. When a line grows or goes, they are measured again.
  const hooks = [...chosen.map((i) => i.id), '', ...list.map((i) => i.id + tag(i))].join();
  useBoard(board, hooks, onVisit, (rows, rest) => ({ at: 'why', ...rest, rows: rows.map(({ data, ...r }) => ({ ...r, tag: data['tag'] ?? '', out: !data['tag'] })) }));

  const wished = wish ? next(plan.items.find((i) => i.id === wish) ?? work[0]!) : undefined, ops: Op[] = wished ? [{ op: 'entry.move', id: wished.id, day }] : [];
  const price = useQuery({ queryKey: ['dry', plan.seq, ops], queryFn: () => api.dry(ops), enabled: ops.length > 0, retry: false, staleTime: Infinity }), lost = (price.data?.left ?? 0) - plan.overflow.reduce((s, o) => s + o.minutes, 0);
  const bring = () => { if (!price.data) return; wait(true); void agree(price.data.seq, ...ops).then((ok) => { if (ok) ask(null); }).catch((e) => say(said(e))).finally(() => wait(false)); };
  const name = (i: Item) => <button type="button" className="name" onClick={() => onOpen(i.id)}><b>{i.title}</b></button>;
  const what = (i: Item) => i.type === 'work' && !!i.left && <>
    <Button aria-expanded={more === i.id} aria-label={`What decided it, ${i.title}`} onClick={() => tell(more === i.id ? null : i.id)}>{more === i.id ? 'Less' : 'What decided it?'}</Button>
    {more === i.id && <ul className="decided">{decided(i, plan).map(([part, words, share]) => <li key={part}><span>{part}</span><i style={{ '--share': share } as CSSProperties} /><b>{words}</b></li>)}</ul>}
    {more === i.id && <ThisWasWrong about={{ at: 'plan', item: i.id }} name={i.title} say={say} />}
  </>;

  return (
    <Page look="board" onHole={onHole} head={<><Button className="up" onClick={back}>Back</Button><h1>{TITLE[chosen.length] ?? 'Why these today?'}</h1><p className="small">{plan.capacity ? `Your limit is ${mins(plan.capacity)}. ${filled ? `${chosen.length > 1 ? 'They fill' : 'It fills'} ${mins(filled)} of it.` : 'All of it is free.'}` : 'There is no time to plan today.'}</p><Offline /></>}>
      <div ref={board} className="keys">
        {chosen.length > 0 && <ul>{chosen.map((i) => { const mine = now(i), left = mine.filter((e) => !e.done); return (
          <li key={i.id} data-key={i.id}>{name(i)}<p className="lamp">{left.length ? `Today, ${mins(left.reduce((s, e) => s + e.minutes, 0))}` : 'Done, the light is off'}</p>{whyToday(i, plan).map((w) => <p key={w}>{w}</p>)}{what(i)}</li>
        ); })}</ul>}
        {others.length > 0 && <><h2>Not today</h2><ul>{list.map((i) => { const e = next(i), not = plan.notToday.find((x) => x.itemId === i.id), out = none(i); return (
          <li key={i.id} data-key={i.id} data-tag={tag(i)}>{name(i)}
            <p className={e || i.type !== 'work' ? 'lamp' : 'alarm'}>{i.type === 'later' ? 'No date yet' : i.type === 'goal' ? 'If there is time' : e ? `${cap(dayWords(e.day, day).replace(/^on /, ''))}, ${mins(e.minutes)}` : `No room, ${mins(i.left!)}`}</p>
            <p>{i.type === 'later' ? 'It waits until you give it a time.' : i.type === 'goal' ? 'There is no time left for it today.' : not ? whyNotToday(not, plan) : e ? `It is planned ${dayWords(e.day, day)}.` : 'It has no place in the plan yet.'}</p>
            {out > 0 && e && <p className="alarm">{mins(out)} of it found no room.</p>}
            {what(i)}
            {i.type === 'later' && <Button aria-label={`Give ${i.title} a time`} onClick={() => go('/later')}>Give it a time</Button>}
            {out > 0 && <Button onClick={() => go('/today/full')}>See options</Button>}
            {e && wish !== i.id && <Button aria-label={`Bring ${i.title} into today`} onClick={() => ask(i.id)}>Bring into today</Button>}
            {e && wish === i.id && <div className="price" aria-live="polite">
              {price.isError ? <p className="alarm">{said(price.error)}</p> : price.data ? <><p>{price.data.ask}</p>{lost > 0 && <p className="alarm">Then {mins(lost)} more would find no room.</p>}</> : <p>I work it out.</p>}
              <div className="actions"><Button look="main" disabled={!price.data || busy} onClick={bring}>Bring it in</Button><Button onClick={() => ask(null)}>Leave it</Button></div>
            </div>}
          </li>
        ); })}</ul>{others.length > FEW && <Button onClick={() => showAll(!all)}>{all ? 'Show less' : `Show ${others.length - FEW} more`}</Button>}</>}
        {work.length > 0 && <div className="actions"><ThisWasWrong about={{ at: 'plan' }} say={say} /></div>}
        {!work.length && <p className="empty">The board is empty. Throw something in, and its key hangs here.</p>}
      </div>
    </Page>
  );
}
