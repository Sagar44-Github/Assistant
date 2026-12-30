import { dayWords, type Kept, mins, type Plan } from '@app/domain';
import { Button, Page } from '@app/ui';
import type { Day, Visit } from '@app/ui/stage';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import { api } from './api.ts';
import { useBoard } from './board.ts';
import { back, go } from './device.ts';
import { type Common, Offline, said } from './pages.tsx';

// The building remembers (MEM-4): what is finished stays as a plant, in front of the house and on the wall of the terrace.

const seedOf = (id: string) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7), sizeOf = (minutes: number) => Math.min(1, Math.sqrt(minutes / 3000)); // fifty hours are a full-grown one
/** Asked again only when something was finished or opened again */
const useKept = (on: boolean, plan: Plan | undefined) => useQuery({ queryKey: ['remembered', plan?.items.filter((i) => i.type === 'work' && i.left).length, plan?.folders.length], queryFn: api.kept, enabled: on && !!plan, staleTime: 600_000, placeholderData: (p: Kept | undefined) => p });
export function usePlants(on: boolean, plan: Plan | undefined): NonNullable<Day['plants']> {
  const l = useKept(on, plan).data?.projects;
  return useMemo(() => (l ?? []).slice(0, 8).map((p) => ({ seed: seedOf(p.id), size: sizeOf(p.minutes) })), [l]);
}
const monthOf = (m: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${m}-01`)), things = (n: number) => (n === 1 ? '1 thing' : `${n} things`);

export function Garden({ plan, onHole, onVisit }: Common & { plan: Plan; onVisit(v: Visit | null): void }) {
  const kept = useKept(true, plan), board = useRef<HTMLDivElement>(null), { projects = [], months = [] } = kept.data ?? {}, total = months.reduce((s, m) => s + m.minutes, 0);
  useBoard(board, [...projects.map((p) => `${p.id}${p.minutes}`), ...months.map((m) => `${m.month}${m.things}`)].join(), onVisit, (rows, rest) => ({ at: 'garden', ...rest, rows: rows.map(({ data, ...r }) => ({ ...r, seed: seedOf(r.id), size: Number(data['size'] ?? 0), n: Number(data['n'] ?? 0) })) }));
  return (
    <Page look="board" onHole={onHole} head={<><Button className="up" onClick={back}>Back</Button><h1>What you have finished</h1><p className="small">{kept.isError ? said(kept.error) : !kept.data ? 'One moment' : total ? `${things(months.reduce((s, m) => s + m.things, 0))}, ${mins(total)} of work. It stays here.` : 'Nothing yet. The first finished project becomes a plant.'}</p><Offline /></>}>
      <div ref={board} className="keys">
        {projects.length > 0 && <ul aria-label="Finished projects">{projects.map((p) => (
          <li key={p.id} data-key={p.id} data-size={sizeOf(p.minutes)}>{p.folder ? <button type="button" className="name" onClick={() => go(`/folders/${p.id}`)}><b>{p.name}</b></button> : <b>{p.name}</b>}<p>{p.folder ? `${things(p.things)}, ` : ''}{mins(p.minutes)}. Finished {dayWords(p.day, plan.day)}.</p></li>
        ))}</ul>}
        {!projects.length && total > 0 && <p className="empty">A folder with everything done, or one thing of three hours or more, becomes a plant here.</p>}
        {months.length > 0 && <><h2>Month by month</h2><ul aria-label="Months">{months.map((m) => <li key={m.month} data-key={m.month} data-n={m.things}><b>{monthOf(m.month)}</b><p>{things(m.things)}, {mins(m.minutes)}. The biggest was {m.most}.</p></li>)}</ul></>}
        <div className="actions"><Button onClick={() => go('/review')}>Look back at the week</Button></div>
      </div>
    </Page>
  );
}
