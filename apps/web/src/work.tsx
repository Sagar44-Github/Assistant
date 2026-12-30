import { dayWords, type Item, mins, type Plan } from '@app/domain';
import { Button, Page } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from './api.ts';
import { useBoard } from './board.ts';
import { back, go } from './device.ts';
import { type Common, Offline, said } from './pages.tsx';
import { cap } from './today.tsx';
import { short } from './why.tsx';

const FEW = 30;
export const useFinished = (on = true) => useQuery({ queryKey: ['done'], queryFn: api.finished, enabled: on });
type State = 'fresh' | 'begun' | 'waits' | 'done';
const HEADS: [State, string, string][] = [['fresh', 'Not begun', 'Everything has begun already.'], ['begun', 'Begun', 'Nothing is half done.'], ['waits', 'Waiting', 'Nothing waits for somebody else.'], ['done', 'Done', 'Nothing is finished yet.']];
const stateOf = (i: Item): State => (i.waiting ? 'waits' : i.type === 'later' || i.left === i.minutes ? 'fresh' : 'begun');

/** All work at once, by how far it is (VEW-6). The key hangs on its hook until you have begun. */
export function Work({ plan, onOpen, onVisit, onHole }: Common & { plan: Plan; onOpen(id: string): void; onVisit(v: Visit | null): void }) {
  const board = useRef<HTMLDivElement>(null), [tab, turn] = useState<State>('begun'), [more, show] = useState(FEW), done = useFinished(tab === 'done'), work = plan.items.filter((i) => i.type === 'later' || (i.type === 'work' && i.left));
  const of = (s: State) => work.filter((i) => stateOf(i) === s).sort((a, b) => +(a.type === 'later') - +(b.type === 'later') || a.day.localeCompare(b.day)), next = (i: Item) => plan.entries.find((e) => e.itemId === i.id && !e.done), folder = (id: string | null) => plan.folders.find((f) => f.id === id)?.name;
  const at = tab === 'begun' && !of('begun').length && of('fresh').length ? 'fresh' : tab; // who has nothing half done sees what comes
  const list = at === 'done' ? (done.data ?? []).map((i) => ({ id: i.id, title: i.title, tag: '', open: false, line: [cap(dayWords(i.day, plan.day).replace(/^on /, '')), mins(i.minutes), folder(i.folder)] }))
    : of(at).map((i) => { const e = next(i); return { id: i.id, title: i.title, tag: at === 'begun' ? '' : e ? short(e.day, plan.day) : '?', open: true, line: [i.waiting ? `Waits for ${i.waiting.for}, I ask ${dayWords(i.waiting.ask, plan.day)}` : i.type === 'later' ? 'No date yet' : `Due ${dayWords(i.day, plan.day)}`, i.left && i.minutes ? (at === 'begun' ? `${Math.round((100 * (i.minutes - i.left)) / i.minutes)} % done, ${mins(i.left)} to go` : mins(i.left)) : '', folder(i.folder)] }; });
  const rows = list.slice(0, more), count = (s: State) => (s === 'done' ? done.data?.length ?? 0 : of(s).length);
  useBoard(board, at + rows.map((r) => r.id + r.tag).join(), onVisit, (r, rest) => ({ at: 'why', ...rest, rows: r.map(({ data, ...x }) => ({ ...x, tag: data['tag'] ?? '', out: !data['tag'] })) }));
  return (
    <Page look="board" onHole={onHole} head={<><Button className="up" onClick={back}>Back</Button><h1>All work</h1><p className="small">{work.length ? `${work.length} ${work.length === 1 ? 'thing is' : 'things are'} open, ${mins(work.reduce((s, i) => s + (i.left ?? 0), 0))} of work.` : 'Nothing is open.'}</p><Offline /></>}>
      <div ref={board} className="keys">
        <div className="tabs" role="group" aria-label="How far it is">{HEADS.filter(([s]) => s !== 'waits' || count(s)).map(([s, name]) => <button key={s} type="button" aria-pressed={at === s} onClick={() => { turn(s); show(FEW); }}>{name}{count(s) > 0 && <b> {count(s)}</b>}</button>)}</div>
        {rows.length > 0 ? <ul>{rows.map((r) => <li key={r.id} data-key={r.id} {...(r.tag && { 'data-tag': r.tag })}>{r.open ? <button type="button" className="name" onClick={() => onOpen(r.id)}><b>{r.title}</b></button> : <b>{r.title}</b>}<p>{r.line.filter(Boolean).join(', ')}</p></li>)}</ul>
          : <p className="empty">{at === 'done' && !done.data ? (done.isError ? said(done.error) : 'One moment') : HEADS.find(([s]) => s === at)![2]}</p>}
        {list.length > more && <Button onClick={() => show(more + 100)}>Show {Math.min(100, list.length - more)} more</Button>}
        <div className="actions"><Button onClick={() => go('/review')}>Look back at the week</Button><Button onClick={() => go('/finished')}>What you have finished</Button></div>
      </div>
    </Page>
  );
}
