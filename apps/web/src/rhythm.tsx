import { CALLS, type Call, type CallKind, type Calls, clock, dayWords, endOfPart, type Entry, glance, inDanger, longDay, mins, nextDay, type Op, type Plan, TONES, USUAL, usual, wall, watch, hhmm } from '@app/domain';
import { Button, Page, Row, Sheet, Steps } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from './api.ts';
import { fuse, useBoard } from './board.ts';
import type { Agree, Send } from './changes.ts';
import { back, go } from './device.ts';
import { Choose, type Common, hello, Offline, said } from './pages.tsx';
import { cap, span, time, until } from './today.tsx';

// The rhythm of a day: how it begins, how it ends, and what the app said in between.

// ---------- good morning (NTF-2) ----------
export function Morning({ plan, tz, now, onHole, onOpen, onLife }: Common & { plan: Plan; tz: string; now: number; onOpen(id: string): void; onLife(): void }) {
  const { fixed, open, item, words } = glance(plan, tz), note = watch(plan), bad = plan.overflow.length > 0 || plan.behind > 0 || inDanger(plan).length > 0;
  const rows = [...fixed.map((i) => ({ key: i.id, id: i.id, at: i.at ?? '', name: i.title, note: span(i, tz) || 'Today' })), ...open.map((e) => ({ key: e.id, id: e.itemId, at: endOfPart(e, plan), name: item.get(e.itemId)!.title, note: `${mins(e.minutes)}${until(e, plan, tz)}` }))].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <Page look="scene" onHole={onHole} head={<><p className="date">{longDay(plan.day)}, {clock(now)}</p><h1>{hello(now)}</h1><p className="small">{words}</p>{note && <p className={bad ? 'alarm' : 'small'}>{note}</p>}<Offline />
      <div className="actions"><Button look="main" onClick={() => go('/today', true)}>Looks good</Button>{plan.overflow.length ? <Button look="other" onClick={() => go('/today/full')}>See options</Button> : <Button onClick={onLife}>Something changed?</Button>}</div></>}>
      <ul className="list">{rows.map((r) => <Row key={r.key} name={r.name} note={r.note} onOpen={() => onOpen(r.id)} />)}</ul>
    </Page>
  );
}

// ---------- good night (NTF-5) ----------
/** What was done today, and where the rest goes. Nothing changes before "Good night". */
export function Evening({ plan, tz, now, agree, send, say, onHole }: Common & { plan: Plan; tz: string; now: number; agree: Agree; send: Send }) {
  const { tasks, open, item } = glance(plan, tz), [parts, tell] = useState<Record<string, number>>({}), [from] = useState(() => hhmm(now)), [busy, wait] = useState(false), over = plan.changes.find(({ change: c }) => c.kind === 'over' && c.day === plan.day);
  // Half of a part is said as progress of the whole thing, because only that is kept
  const half = [...new Set(open.filter((e) => parts[e.id] && parts[e.id]! < 100).map((e) => e.itemId))].map((id): Op => {
    const i = item.get(id)!, all = i.minutes || 1, done = all - (i.left ?? 0) + open.filter((e) => e.itemId === id).reduce((s, e) => s + (e.minutes * (parts[e.id] ?? 0)) / 100, 0);
    return { op: 'item.progress', id, percent: Math.min(95, Math.round((done / all) * 20) * 5) };
  });
  const ops: Op[] = over || !open.length ? [] : [...open.filter((e) => parts[e.id] === 100).map((e): Op => ({ op: 'entry.done', id: e.id, done: true })), ...half, { op: 'day.change', change: { kind: 'over', day: plan.day, from } }];
  const dry = useQuery({ queryKey: ['dry', plan.seq, ops], queryFn: () => api.dry(ops), enabled: ops.length > 0, placeholderData: keepPreviousData, retry: false, staleTime: Infinity }), lost = (dry.data?.left ?? 0) - plan.overflow.reduce((s, o) => s + o.minutes, 0);
  const act = (work: Promise<boolean>) => { wait(true); void work.catch((e) => say(said(e))).finally(() => wait(false)); }, name = (e: Entry) => item.get(e.itemId)!.title;
  const done = tasks.length - open.length, head = (title: string, words: string) => <><p className="date">{longDay(plan.day)}, {clock(now)}</p><h1>{title}</h1><p className="small">{words}</p><Offline /></>;

  if (over || !open.length) return (
    <Page look="scene" onHole={onHole} head={head('Good night', over ? 'The day is over. I call you only when something is urgent.' : done ? 'Everything of today is done. All lights are off.' : 'Nothing was planned for today.')}>
      <p>{nextDay(plan, tz)}</p>
      <div className="actions"><Button look="main" onClick={() => go('/today', true)}>To the building</Button>{new Date(plan.day).getUTCDay() === 0 && <Button onClick={() => go('/review')}>Look back at the week</Button>}{over && <Button disabled={busy} onClick={() => act(send({ op: 'day.back', id: over.id }))}>The day goes on</Button>}</div>
    </Page>
  );
  return (
    <Page look="scene" onHole={onHole} head={head('How was today?', `${done ? `${done} of ${tasks.length} ${done === 1 ? 'is' : 'are'} done. ` : ''}${open.length === 1 ? 'One light is' : `${open.length} lights are`} still on. How far did you get?`)}>
      <ul className="list">{open.map((e) => <Row key={e.id} name={name(e)} note={`${mins(e.minutes)}${e.parts > 1 ? `, part ${e.part} of ${e.parts}` : ''}`} done={parts[e.id] === 100}><Steps percent={parts[e.id] ?? 0} onChoose={(p) => tell({ ...parts, [e.id]: p })} /></Row>)}</ul>
      <div aria-live="polite" className={dry.isPlaceholderData ? 'gone' : undefined}>{dry.isError ? <p className="alarm">{said(dry.error)}</p> : dry.data ? <><p>{dry.data.ask}</p>{lost > 0 && <p className="alarm">{mins(lost)} would find no room.</p>}</> : <p className="small">I work it out.</p>}</div>
      <div className="actions"><Button look="main" disabled={!dry.data || dry.isPlaceholderData || busy} onClick={() => dry.data && act(agree(dry.data.seq, ...ops))}>Good night</Button><Button onClick={back}>Not yet</Button></div>
    </Page>
  );
}

// ---------- the call board ----------
const SIGN: Record<string, 'brief' | 'check' | 'event'> = { briefing: 'brief', checkin: 'check', event_reminder: 'event' };
export const useCallList = () => useQuery({ queryKey: ['notifications'], queryFn: api.calls });
export function Board({ plan, tz, send, say, onHole, onVisit }: Common & { plan: Plan; tz: string; send: Send; onVisit(v: Visit | null): void }) {
  const calls = useCallList(), q = useQueryClient(), board = useRef<HTMLDivElement>(null), list = calls.data?.list ?? [], fresh = list.filter((c) => c.isNew).length;
  useBoard(board, list.map((c) => c.id + c.isNew).join(), onVisit, (rows, rest) => ({ at: 'calls', ...rest, rows: rows.map(({ data, ...r }) => ({ ...r, kind: SIGN[data['kind']!] ?? 'deadline', on: data['new'] === 'true' })) }));
  const seen = (id?: string) => void api.seen(id).then(() => q.invalidateQueries({ queryKey: ['notifications'] })).catch((e) => say(said(e)));
  const day = (c: Call) => { const d = wall(new Date(c.at), tz).day; return d > plan.day ? plan.day : d; /* after midnight it is still the same day for somebody who is awake */ }, open = (c: Call) => plan.entries.some((e) => e.id === c.entryId && !e.done);
  return (
    <Page look="board" onHole={onHole} head={<><h1>{fresh ? `${fresh} new ${fresh === 1 ? 'message' : 'messages'}` : 'Nothing new'}</h1><p className="small">{calls.isError ? said(calls.error) : fresh ? 'A fallen flag is one you have not seen.' : list.length ? 'You have seen everything.' : 'Nobody rang in the last week.'}</p><Offline /></>}>
      <div ref={board} className="keys">
        <div className="actions">{fresh > 0 && <Button onClick={() => seen()}>I have seen all of them</Button>}<Button onClick={() => go('/settings')}>When may I call you?</Button></div>
        <ul>{list.map((c, n) => (
          <li key={c.id} data-key={c.id} data-kind={c.kind} data-new={c.isNew}>
            <button type="button" className="name" onClick={() => { if (c.isNew) seen(c.id); go(c.url); }}><b>{c.title}</b></button>
            <p className={c.isNew ? 'lamp' : undefined}>{n && day(list[n - 1]!) === day(c) ? '' : `${cap(dayWords(day(c), plan.day).replace(/^on /, ''))}, `}{time(c.at, tz)}{c.isNew ? ', new' : ''}</p>
            <p>{c.body}</p>{c.missed && <p className="alarm">It did not reach a phone.</p>}
            {open(c) && <div className="actions"><Button look="other" onClick={() => { seen(c.id); void send({ op: 'entry.done', id: c.entryId!, done: true }).catch((e) => say(said(e))); }}>Done</Button><Button onClick={() => { seen(c.id); go(c.url); }}>Need more time</Button></div>}
          </li>
        ))}</ul>
      </div>
    </Page>
  );
}

// ---------- when the app may call (NTF-6) ----------
type Ask = 'morning' | 'evening' | 'event' | 'tone';
/** The rows for the list in Settings, and the question that belongs to them. */
export function useCallRows(plan: Plan | undefined, send: Send, say: Common['say']) {
  const [asks, ask] = useState<Ask | null>(null), close = () => ask(null);
  if (!plan) return { rows: null, sheet: null };
  const c = plan.calls, { wake, sleep } = usual(plan.routine ?? USUAL, plan.day), off = (k: CallKind) => c.off.includes(k);
  const set = (now: Partial<Calls>) => { close(); void send({ op: 'calls.set', calls: { ...c, ...now } }).catch((e) => say(said(e))); }, turn = (k: CallKind, on: boolean) => (on ? c.off.filter((x) => x !== k) : [...new Set([...c.off, k])]);
  const flip = (k: CallKind, yes: string) => <Row key={k} mark={fuse(k, 'switch', !off(k))} name={CALLS[k]} note={off(k) ? 'Off' : yes} on={!off(k)} onOpen={() => set({ off: turn(k, off(k)) })} />;
  const pick = (k: 'morning' | 'evening' | 'event', field: 'morning' | 'evening' | 'lead', list: [number, string, string][]) => <><Choose list={[...list.map(([v, a, b]): [string, string, string] => [String(v), a, b]), ['off', 'Never', 'I stay silent']]} chosen={off(k) ? 'off' : String(c[field])} onChoose={(v) => set(v === 'off' ? { off: turn(k, false) } : { off: turn(k, true), [field]: +v })} /><Button onClick={close}>Cancel</Button></>;
  return {
    rows: <>
      <Row mark={fuse('morning', 'dial', off('morning') ? 5 : [0, 15, 30, 60, 120].indexOf(c.morning), { n: 6 })} name={CALLS.morning} note={off('morning') ? 'Off' : clock(wake + c.morning)} onOpen={() => ask('morning')} />
      <Row mark={fuse('evening', 'dial', off('evening') ? 4 : [60, 90, 120, 180].indexOf(c.evening), { n: 5 })} name={CALLS.evening} note={off('evening') ? 'Off' : clock(sleep - c.evening)} onOpen={() => ask('evening')} />
      <Row mark={fuse('event', 'dial', off('event') ? 5 : [0, 15, 30, 60, 120].indexOf(c.lead), { n: 6 })} name={CALLS.event} note={off('event') ? 'Off' : c.lead ? `The evening before, and ${mins(c.lead)} before` : 'Only the evening before'} onOpen={() => ask('event')} />
      {flip('finish', plan.times === false ? 'Only before a real end, such as 5 PM' : 'I tell you in time')}
      {flip('behind', 'I tell you, with what it means')}
      <Row mark={fuse('quiet', 'switch', c.quiet)} name="Quiet while I sleep" note={c.quiet ? 'Only what is urgent comes' : 'Everything comes'} on={c.quiet} onOpen={() => set({ quiet: !c.quiet })} />
      <Row mark={fuse('tone', 'dial', ['gentle', 'normal', 'firm'].indexOf(c.tone), { n: 3 })} name="How I talk to you" note={TONES[c.tone]} onOpen={() => ask('tone')} />
    </>,
    sheet: <>
      <Sheet title={CALLS.morning} open={asks === 'morning'} onClose={close}>{pick('morning', 'morning', [0, 15, 30, 60, 120].map((m) => [m, clock(wake + m), m ? `${mins(m)} after you wake up` : 'When you wake up']))}</Sheet>
      <Sheet title={CALLS.evening} open={asks === 'evening'} onClose={close}>{pick('evening', 'evening', [60, 90, 120, 180].map((m) => [m, clock(sleep - m), `${mins(m)} before you sleep`]))}</Sheet>
      <Sheet title={CALLS.event} open={asks === 'event'} onClose={close}>{pick('event', 'lead', [[0, 'Only the evening before', 'For what has a day'], ...[15, 30, 60, 120].map((m): [number, string, string] => [m, `${mins(m)} before`, 'And the evening before'])])}</Sheet>
      <Sheet title="How I talk to you" open={asks === 'tone'} onClose={close}><Choose list={[['gentle', TONES.gentle, 'No pressure, only once'], ['normal', TONES.normal, 'Clear and friendly'], ['firm', TONES.firm, 'Straight, and again after an hour']]} chosen={c.tone} onChoose={(tone) => set({ tone })} /><p className="small">The tone never hides a deadline at risk.</p><Button onClick={close}>Cancel</Button></Sheet>
    </>,
  };
}
