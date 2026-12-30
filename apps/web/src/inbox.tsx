import { addDays, clock, dayWords, daysBetween, everyWeek, type Find, isReading, type Letter, LETTERS, longDay, minuteOf, mins, type NewItem, type Op, type Plan, unsure } from '@app/domain';
import { Button, Page, Sheet } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import type { Send } from './changes.ts';
import { go } from './device.ts';
import { type Common, Offline, said } from './pages.tsx';
import { sound } from './sound.ts';
import { cap, Paper } from './today.tsx';

/** What the user corrected in a timetable, before all of it is kept. It survives going to another page. */
const mine = new Map<string, NewItem>();
const KEY = ['inbox'], open = (l: Letter) => l.finds.flatMap((f, n) => { const own = mine.get(`${l.id}/${n}`); return f.state !== 'open' ? [] : [own ? { item: own, check: [], quote: f.quote, unclear: 'no' as const, state: f.state, n } : { ...f, n }]; });
type Open = ReturnType<typeof open>[number];
type Class = Open & { item: Extract<NewItem, { type: 'fixed' }> & { weekdays: number[] } };
const isClass = (f: Open): f is Class => f.item.type === 'fixed' && !!f.item.weekdays;
const count = (n: number, one: string, many = `${one}s`) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** The letters on the table. While one is being read, the server answers when it is done. `onRead`: somebody waited for this one. */
export function useInbox(signedIn: boolean, onRead: (l: Letter) => void) {
  const q = useQueryClient(), inbox = useQuery({ queryKey: KEY, enabled: signedIn, queryFn: () => api.inbox(!!q.getQueryData<Letter[]>(KEY)?.some(isReading)), refetchInterval: ({ state }) => (!state.data?.some(isReading) ? false : state.error ? 15_000 : 500) });
  const waited = useRef(new Set<string>()), tell = useRef(onRead);
  useEffect(() => { tell.current = onRead; });
  useEffect(() => { for (const l of inbox.data ?? []) if (isReading(l)) waited.current.add(l.id); else if (waited.current.delete(l.id)) tell.current(l); }, [inbox.data]);
  return { letters: inbox.data, /** This one was just thrown in */ sent: (id: string) => { waited.current.add(id); void q.invalidateQueries({ queryKey: KEY }); } };
}
/** How many letters need the user */
export const toSort = (l: Letter[] | undefined) => l?.filter((x) => x.status !== 'waiting').length ?? 0;

/** What was read, in one line. */
export function how(l: Letter): { words: string; check?: string } {
  if (isReading(l)) return { words: 'I am reading it' };
  if (l.status === 'waiting') return { words: l.why === 'off' ? 'Safe here. Reading is not switched on yet' : l.why === 'full' ? 'Safe here. I have read enough for now, this one comes later' : 'Safe here. The reader does not answer, I try again soon' };
  if (l.status === 'failed') return { words: 'I could not read it', check: 'needs you' };
  const all = open(l), check = all.filter(unsure).length;
  return { words: all.length ? `${count(all.length, 'thing')} found` : 'I found no dates and nothing to do', ...(check && { check: `please check ${check}` }) };
}
/** One thing that was found, the way one would say it. */
export function says(i: NewItem, today: string): string {
  const on = (d: string) => { const near = dayWords(d, today); return daysBetween(today, d) < 2 ? cap(near) : `On ${longDay(d)}`; };
  if (i.type === 'goal') return 'A goal. It gets time on days that have some left.';
  if (i.type === 'later') return 'No date yet. It waits until you give it one.';
  if (i.type === 'event') return `${on(i.day)}.`;
  if (i.type === 'fixed') return `${i.weekdays ? cap(everyWeek(i.weekdays)) : on(i.day)}, ${clock(minuteOf(i.from))} to ${clock(minuteOf(i.to))}.`;
  return `${i.kind === 'exam' ? 'Exam' : i.kind === 'task' ? 'To do, best' : 'Due'} ${daysBetween(today, i.day) < 2 ? dayWords(i.day, today) : `on ${longDay(i.day)}`}${i.time ? `, ${clock(minuteOf(i.time))}` : ''}. ${i.guessed ? 'I guess it takes' : 'It takes'} ${mins(i.minutes)}.`;
}
/** Where in the text the things were found. Line ends and spaces may differ. */
export function marksOf(text: string, finds: Find[]) {
  let last = 0;
  return finds.flatMap((f, n) => {
    const words = f.quote.split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), m = words.length ? new RegExp(words.join('\\s+'), 'i').exec(text) : null;
    return m ? [{ at: m.index, to: m.index + m[0].length, n }] : [];
  }).sort((a, b) => a.at - b.at).filter((m) => { const free = m.at >= last; if (free) last = m.to; return free; });
}

const FAR = 7; // the pigeonholes: seven days, and one for everything later
const holeOf = (i: NewItem, today: string) => ('day' in i && !('weekdays' in i && i.weekdays) ? Math.min(FAR, Math.max(0, daysBetween(today, i.day))) : FAR);
type Shown = { id: string; n: number; text: string } | null;
function useTable(letters: Letter[], today: string, at: Shown, onVisit: (v: Visit | null) => void) {
  const key = JSON.stringify({ at: 'inbox', open: at && { id: at.id, n: at.n }, days: Array.from({ length: FAR }, (_, k) => longDay(addDays(today, k)).slice(0, 3)), letters: letters.map((l) => ({ id: l.id, from: l.name, what: `${LETTERS[l.kind]}. ${how(l).words}`, note: l.kind === 'text', finds: l.finds.map((f) => ({ state: f.state, hole: holeOf(f.item, today) })), ...(at?.id === l.id && { text: at.text, marks: marksOf(at.text, l.finds) }) })) });
  useEffect(() => { onVisit(JSON.parse(key) as Visit); }, [key, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);
}

const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']] as const;
/** A timetable as a week, to check with one look (FIX-1). */
function Timetable({ classes, on, onPick }: { classes: Class[]; on: number; onPick(n: number): void }) {
  const all = classes.flatMap((f) => f.item.weekdays.map((w) => ({ f, w, a: minuteOf(f.item.from), z: minuteOf(f.item.to) }))), a = Math.floor(Math.min(...all.map((x) => x.a)) / 60), z = Math.ceil(Math.max(...all.map((x) => x.z)) / 60);
  const days = DAYS.filter(([w]) => (w > 0 && w < 6) || all.some((x) => x.w === w)), meets = (x: (typeof all)[number]) => all.find((y) => y !== x && y.w === x.w && y.a < x.z && x.a < y.z), twice = all.find(meets), other = twice && meets(twice);
  return (
    <>
      <div className="timetable" style={{ '--hours': z - a } as CSSProperties}>
        <div aria-hidden="true" className="oclock">{Array.from({ length: z - a }, (_, k) => <span key={k}>{(a + k) % 12 || 12}</span>)}</div>
        {days.map(([w, name]) => <section key={w} aria-label={cap(everyWeek([w]))}><h3 aria-hidden="true">{name}</h3><div>{all.filter((x) => x.w === w).sort((x, y) => x.a - y.a).map((x) => { const y = meets(x); return (
          <button key={`${x.f.n} ${w}`} type="button" aria-pressed={x.f.n === on} className={[y && 'twice', unsure(x.f) && 'unsure'].filter(Boolean).join(' ') || undefined} onClick={() => onPick(x.f.n)} aria-label={`${x.f.item.title}, ${clock(x.a)} to ${clock(x.z)}${unsure(x.f) ? ', please check' : ''}`}
            style={{ top: `${((x.a / 60 - a) / (z - a)) * 100}%`, height: `${((x.z - x.a) / 60 / (z - a)) * 100}%`, ...(y && (y.a < x.a || (y.a === x.a && y.f.n < x.f.n)) && { left: '50%' }) }}>{x.f.item.title}</button>); })}</div></section>)}
      </div>
      {twice && other && <p className="alarm">{twice.f.item.title} and {other.f.item.title} are at the same time, {everyWeek([twice.w])}.</p>}
    </>
  );
}

type Props = Common & { letters: Letter[]; plan: Plan; send: Send; onVisit(v: Visit | null): void };
/** The sorting table: one letter for each thing that was thrown in. */
export function Inbox({ letters, plan, onHole, onVisit, onThrow }: Props & { onThrow(): void }) {
  const need = toSort(letters);
  useTable(letters, plan.day, null, onVisit);
  return (
    <Page look="scene" onHole={onHole} head={<><h1>{need ? `${count(need, 'letter')} to look through` : letters.length ? 'Nothing to look through yet' : 'Nothing to look through'}</h1><p className="small">{letters.length ? 'Nothing gets into your plan before you say yes.' : 'Everything is sorted. Throw something in, and I read it.'}</p><Offline /></>}>
      {letters.length > 0 && <ul className="list">{letters.map((l) => { const h = how(l); return <li key={l.id}><button type="button" className="name" onClick={() => go(`/inbox/${l.id}`)}><b>{l.name}</b><span>{h.words}{h.check && <>, <span className="lamp">{h.check}</span></>}</span></button></li>; })}</ul>}
      <Button onClick={onThrow}>Throw something in</Button>
    </Page>
  );
}

const Others = ({ list, classes, on, today, onPick }: { list: Open[]; classes?: Class[]; on: number; today: string; onPick(n: number): void }) => (
  <ul className="list">
    {classes && <li><button type="button" className="name" onClick={() => onPick(classes[0]!.n)}><b>The timetable</b><span>{count(classes.length, 'class', 'classes')} to check</span></button></li>}
    {list.map((x) => <li key={x.n}><button type="button" className="name" aria-current={x.n === on || undefined} onClick={() => onPick(x.n)}><b>{x.item.title}</b><span>{x.ask ? <span className="lamp">One question</span> : <>{says(x.item, today)}{x.check.length > 0 && <span className="lamp"> Please check.</span>}</>}</span></button></li>)}
  </ul>
);

/** One letter: what was found in it, one after the other. Each one is changed, kept or thrown away (CAP-4). */
export function OneLetter({ letter: l, letters, plan, send, say, onHole, onVisit, onHand, pickRef }: Props & { letter: Letter; onHand(): void; pickRef: RefObject<((n: number) => void) | null> }) {
  const q = useQueryClient(), left = open(l), [n, pick] = useState(0), [edit, change] = useState<NewItem | null>(null), [busy, wait] = useState(false), f = left.find((x) => x.n === n) ?? left[0], ask = f?.ask, first = left.find(unsure);
  const classes = left.filter(isClass), week = classes.length > 1 && !!f && isClass(f), rest = classes.length > 1 ? left.filter((x) => !isClass(x)) : left, [start, begin] = useState(''), from = start || (classes.map((x) => x.item.day).sort()[0] ?? plan.day);
  const text = useQuery({ queryKey: ['letter', l.id, l.status], queryFn: () => api.letter(l.id), staleTime: Infinity }).data?.text ?? '';
  useEffect(() => { pickRef.current = pick; return () => { pickRef.current = null; }; }, [pickRef]);
  useTable(letters, plan.day, { id: l.id, n: f?.n ?? -1, text }, onVisit);

  /** Kept things go into the plan in the same change, so one undo takes back both. */
  const sort = async (kept: number[], gone: number[] | 'all', items: NewItem[] = []) => {
    wait(true);
    try {
      const ok = await send(...items.map((item): Op => ({ op: 'item.create', item })), { op: 'letter.sort', id: l.id, kept, gone });
      if (ok) { sound(kept.length ? 'case' : 'back'); change(null); if (gone === 'all' || left.length <= kept.length + gone.length) go('/inbox', true); }
      return ok;
    } finally { wait(false); }
  };
  const put = (...a: Parameters<typeof sort>) => void sort(...a).catch((e) => say(said(e)));
  const all = () => { if (!first) return put(left.map((x) => x.n), [], left.map((x) => x.item)); pick(first.n); say('Look at this one first. I am not sure about it.'); };
  const again = () => void api.readAgain(l.id).then(() => q.invalidateQueries({ queryKey: KEY })).catch((e) => say(said(e)));

  const marks = marksOf(text, l.finds), h = how(l);
  return (
    <>
      <Page look="scene" onHole={onHole} head={<><Button className="up" onClick={() => go('/inbox')}>Back to the table</Button><h1 className="tight">{l.name}</h1><Offline /></>}>
        <div className="paper" role="group" aria-label="The letter" tabIndex={0}>{marks.length ? marks.map((m, k) => <span key={m.n}>{text.slice(marks[k - 1]?.to ?? 0, m.at)}<mark className={m.n === f?.n ? 'on' : undefined}>{text.slice(m.at, m.to)}</mark>{k === marks.length - 1 && text.slice(m.to)}</span>) : text}</div>
        {!f ? <>
          <h2>{h.words}.</h2>
          <p className="small">{l.status === 'failed' ? 'Try a clearer photo, or paste the text.' : l.status === 'found' ? 'If something is in it, fill it in by hand.' : 'You can go on. I tell you when I am done.'}</p>
          <div className="actions">{l.status !== 'waiting' && <Button look="main" onClick={onHand}>Fill it in by hand</Button>}{!isReading(l) && l.status !== 'found' && <Button onClick={again}>Try again now</Button>}<Button disabled={busy} onClick={() => put([], 'all')}>Throw it away</Button></div>
        </> : week ? <>
          <h2>{count(classes.reduce((sum, x) => sum + x.item.weekdays.length, 0), 'class', 'classes')} every week. Is it right?</h2>
          <Timetable classes={classes} on={f.n} onPick={pick} />
          <section aria-label="This class" className="found" aria-live="polite">
            <h3>{f.item.title}</h3>
            <p>{says(f.item, plan.day)}</p>
            {f.check.length > 0 && <p className="small"><span className="lamp">Please check.</span> {f.check.join(' ')}</p>}
          </section>
          <div className="actions"><Button onClick={() => change(f.item)}>Change this one</Button><Button disabled={busy} onClick={() => put([], [f.n])}>Throw this one away</Button></div>
          <label className="field"><span>It starts on</span><input type="date" value={from} min={plan.day} max={addDays(plan.day, 365)} onChange={(e) => begin(e.target.value)} /></label>
          <div className="actions"><Button look="main" disabled={busy} onClick={() => put(classes.map((x) => x.n), [], classes.map((x) => ({ ...x.item, day: from })))}>Yes, every week</Button><Button disabled={busy} onClick={() => put([], classes.map((x) => x.n))}>Throw all away</Button></div>
          {rest.length > 0 && <Others list={rest} on={f.n} today={plan.day} onPick={pick} />}
        </> : <>
          <section aria-label="What I found" className="found">
            <h2>{f.item.title}</h2>
            <p>{ask ? ask.words : says(f.item, plan.day)}</p>
            {f.item.notes && <p className="small lines">{f.item.notes}</p>}
            {f.check.length > 0 && <p className="small"><span className="lamp">Please check.</span> {f.check.join(' ')}</p>}
            {unsure(f) && f.quote && <blockquote><span className="unseen">It says: </span>{f.quote}</blockquote>}
          </section>
          {ask && <div className="actions" role="group" aria-label={ask.words}>{ask.answers.map((a) => <Button key={a.label} look="main" disabled={busy} onClick={() => (a.open ? change(a.item) : put([f.n], [], [a.item]))}>{a.label}</Button>)}</div>}
          <div className="actions">{!ask && <Button look="main" disabled={busy} onClick={() => put([f.n], [], [f.item])}>{f.item.type === 'later' ? 'Keep it without a date' : 'Yes, keep it'}</Button>}<Button onClick={() => change(f.item)}>Change it</Button><Button disabled={busy} onClick={() => put([], [f.n])}>Throw it away</Button></div>
          {left.length > 1 && <>
            <div className="flip"><p className="small">{count(left.length, 'thing')} left</p><Button disabled={busy} onClick={all}>Keep all</Button></div>
            <Others list={rest} on={f.n} today={plan.day} onPick={pick} {...(classes.length > 1 && { classes })} />
          </>}
        </>}
      </Page>
      <Sheet title="Is it like this?" open={!!edit && !!f} onClose={() => change(null)}>{f && edit && <Paper was={edit} yes={week ? 'Put it in the week' : 'Put it in my plan'} areas={plan.areas} day={plan.day} onPut={week ? async (item) => { mine.set(`${l.id}/${f.n}`, item); return true; } : (item) => sort([f.n], [], [item])} onClose={() => change(null)} />}</Sheet>
    </>
  );
}
