import { addDays, belongs, clock, comesOn, dayWords, daysBetween, ends, everyWeek, type Find, isLong, isReading, type KeptLetter, kindOf, type Letter, LETTERS, longDay, minuteOf, mins, NewItem, overlooked, type Op, placeOf, type Plan, rhythm, type Spot, unsure } from '@app/domain';
import { Button, Page, Sheet } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, Fragment, type RefObject, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import type { Send } from './changes.ts';
import { weekday } from './days.tsx';
import { fixes, go } from './device.ts';
import { FolderPick, usePapers } from './folders.tsx';
import { outbox, type Waiting } from './outbox.ts';
import { type Common, Offline, said } from './pages.tsx';
import { sound } from './sound.ts';
import { cap, Paper } from './today.tsx';
import { cutFor, dropViews } from './views.ts';

/** What the user corrected in a timetable, before all of it is kept. It stays on this phone, also when the page is loaded again. */
let mine: Record<string, NewItem> | undefined;
const fixed = () => (mine ??= Object.fromEntries(Object.entries(fixes.read() ?? {}).flatMap(([k, v]) => { const r = NewItem.safeParse(v); return r.success ? [[k, r.data]] : []; })));
const fix = (key: string, item: NewItem) => { mine = Object.fromEntries([...Object.entries({ ...fixed(), [key]: item })].slice(-100)); fixes.write(mine); };
const KEY = ['inbox'], open = (l: Letter) => l.finds.flatMap((f, n) => { const own = fixed()[`${l.id}/${n}`]; return f.state !== 'open' ? [] : [own ? { item: own, check: [], quote: f.quote, unclear: 'no' as const, state: f.state, n } : { ...f, n }]; });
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
  const still = inbox.data?.map((l) => l.id).join(' ');
  useEffect(() => { if (still !== undefined) void dropViews(still.split(' ')); }, [still]); // the pages of letters that are sorted go away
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
  if (i.type === 'fixed') return `${i.weekdays ? cap(rhythm(i)) : on(i.day)}, ${clock(minuteOf(i.from))} to ${clock(minuteOf(i.to))}${ends(i)}.`;
  return `${i.kind === 'exam' ? 'Exam' : i.kind === 'task' ? 'To do, best' : 'Due'} ${daysBetween(today, i.day) < 2 ? dayWords(i.day, today) : `on ${longDay(i.day)}`}${i.time ? `, ${clock(minuteOf(i.time))}` : ''}. ${i.guessed ? (i.guess && i.guess !== i.minutes ? 'At your pace, I guess, it takes' : 'I guess it takes') : 'It takes'} ${mins(i.minutes)}.`;
}
/** Where in the text the things were found. Line ends and spaces may differ. */
export function marksOf(text: string, finds: Find[]) {
  let last = 0;
  return finds.flatMap((f, n) => {
    const m = placeOf(text, f.quote);
    return m ? [{ ...m, n }] : [];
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
  // two that come every second week may share a time, if they never have the same week
  const together = (x: Class['item'], y: Class['item'], w: number) => { const from = x.day > y.day ? x.day : y.day; return Array.from({ length: 14 }, (_, k) => addDays(from, k)).some((d) => weekday(d) === w && comesOn(x, x.day, d) && comesOn(y, y.day, d)); };
  const days = DAYS.filter(([w]) => (w > 0 && w < 6) || all.some((x) => x.w === w)), beside = (x: (typeof all)[number]) => all.filter((y) => y !== x && y.w === x.w && y.a < x.z && x.a < y.z), meets = (x: (typeof all)[number]) => beside(x).find((y) => together(x.f.item, y.f.item, x.w)), twice = all.find(meets), other = twice && meets(twice);
  return (
    <>
      <div className="timetable" style={{ '--hours': z - a } as CSSProperties}>
        <div aria-hidden="true" className="oclock">{Array.from({ length: z - a }, (_, k) => <span key={k}>{(a + k) % 12 || 12}</span>)}</div>
        {days.map(([w, name]) => <section key={w} aria-label={cap(everyWeek([w]))}><h3 aria-hidden="true">{name}</h3><div>{all.filter((x) => x.w === w).sort((x, y) => x.a - y.a).map((x) => { const y = beside(x)[0]; return (
          <button key={`${x.f.n} ${w}`} type="button" aria-pressed={x.f.n === on} className={[y && 'half', y && (y.a < x.a || (y.a === x.a && y.f.n < x.f.n)) && 'next', meets(x) && 'twice', unsure(x.f) && 'unsure'].filter(Boolean).join(' ') || undefined} onClick={() => onPick(x.f.n)} aria-label={`${x.f.item.title}, ${clock(x.a)} to ${clock(x.z)}${x.f.item.every ? ', every second week' : ''}${unsure(x.f) ? ', please check' : ''}`}
            style={{ top: `${((x.a / 60 - a) / (z - a)) * 100}%`, height: `${((x.z - x.a) / 60 / (z - a)) * 100}%` }}>{x.f.item.title}{x.f.item.every && <i>every 2nd</i>}</button>); })}</div></section>)}
      </div>
      {twice && other && <p className="alarm">{twice.f.item.title} and {other.f.item.title} are at the same time, {everyWeek([twice.w])}.</p>}
    </>
  );
}

type Props = Common & { letters: Letter[]; plan: Plan; send: Send; onVisit(v: Visit | null): void };
/** The sorting table: one letter for each thing that was thrown in. */
export function Inbox({ letters, waiting, plan, say, onHole, onVisit, onThrow }: Omit<Props, 'send'> & { waiting: Waiting[]; onThrow(): void }) {
  const need = toSort(letters), q = useQueryClient(), some = letters.length + waiting.length > 0;
  const move = (done: Promise<unknown>) => void done.then(() => q.invalidateQueries({ queryKey: ['outbox'] })).catch(() => say('This phone does not let me change that.'));
  useTable(letters, plan.day, null, onVisit);
  return (
    <Page look="scene" onHole={onHole} head={<><h1>{need ? `${count(need, 'letter')} to look through` : some ? 'Nothing to look through yet' : 'Nothing to look through'}</h1><p className="small">{some ? 'Nothing gets into your plan before you say yes.' : 'Everything is sorted. Throw something in, and I read it.'}</p><Offline /></>}>
      {letters.length > 0 && <ul className="list">{letters.map((l) => { const h = how(l); return <li key={l.id}><button type="button" className="name" onClick={() => go(`/inbox/${l.id}`)}><b>{l.name}</b><span>{h.words}{h.check && <>, <span className="lamp">{h.check}</span></>}</span></button></li>; })}</ul>}
      {waiting.length > 0 && <><h2>Still on this phone</h2><ul className="list parts">{waiting.map((w) => <li key={w.id}><span><b>{w.letter?.name ?? w.name}</b><span className={w.why ? 'alarm' : 'small'}>{w.why ?? 'Safe here. I read it as soon as there is a connection'}</span></span>
        {w.why && <Button onClick={() => move(outbox.put({ ...w, why: undefined, tries: 0 }))}>Try again</Button>}<Button aria-label={`Throw ${w.name} away`} onClick={() => move(outbox.drop(w.id))}>Throw away</Button></li>)}</ul></>}
      <div className="actions"><Button onClick={onThrow}>Throw something in</Button></div>
    </Page>
  );
}

/** The words of letters that stay after they were sorted. They lie at the end of all folders. */
export function KeptLetters({ plan, send, say }: Pick<Props, 'plan' | 'send' | 'say'>) {
  const q = useQueryClient(), [one, read] = useState<KeptLetter | null>(null), [open, show] = useState(false), kept = useQuery({ queryKey: ['kept'], queryFn: api.keptLetters, enabled: plan.keep || open }), words = useQuery({ queryKey: ['letter', one?.id], queryFn: () => api.letter(one!.id), enabled: !!one });
  const drop = (id: string) => void send({ op: 'letter.keep', id, keep: false }).then((ok) => { if (ok) { read(null); void q.invalidateQueries({ queryKey: ['kept'] }); } }).catch((e) => say(said(e)));
  if (!plan.keep && !kept.data?.length) return null;
  return (
    <>
      <div className="actions"><Button aria-expanded={open} onClick={() => show(!open)}>Letters I kept{kept.data?.length ? ` (${kept.data.length})` : ''}</Button></div>
      {open && (kept.data?.length ? <ul className="list">{kept.data.map((l) => <li key={l.id}><button type="button" className="name" onClick={() => read(l)}><b>{l.name}</b><span>{cap(dayWords(l.createdAt.slice(0, 10), plan.day))}</span></button></li>)}</ul> : <p className="small">{kept.isError ? said(kept.error) : !kept.data ? 'One moment' : 'Nothing yet. The next letter you sort stays here.'}</p>)}
      <Sheet title={one?.name ?? ''} open={!!one} onClose={() => read(null)}>{one && <><div className="paper" role="group" aria-label="The letter" tabIndex={0}>{words.data?.text ?? (words.isError ? said(words.error) : 'One moment')}</div><div className="actions"><Button onClick={() => read(null)}>Close</Button><Button onClick={() => drop(one.id)}>Throw it away</Button></div></>}</Sheet>
    </>
  );
}
/** The letter itself may stay in a folder (FLD-5). Then what is kept out of it belongs there too. */
function IntoFolder({ letter: l, text, home, plan, send, say }: Pick<Props, 'plan' | 'send' | 'say'> & { letter: Letter; text: string; home: string | undefined }) {
  const [pick, ask] = useState(false), words = `${l.name}\n${text}`, guess = belongs(words, plan.folders.filter((f) => !f.away)), name = plan.folders.find((f) => f.id === home)?.name;
  const put = (folder: string | null) => { ask(false); if (folder) void send({ op: 'letter.file', id: l.id, folder, kind: kindOf(words) }).then((ok) => { if (ok) sound('case'); }).catch((e) => say(said(e))); };
  if (name) return <p className="small">The letter lies in <a className="button" href={`/folders/${home}`}>{name}</a>, and what you keep out of it too.</p>;
  return <>{guess && <p>This looks like {guess.name}.</p>}<div className="actions">{guess && <Button look="other" onClick={() => put(guess.id)}>Put the letter into {guess.name}</Button>}<Button onClick={() => ask(true)}>{guess ? 'Another folder' : 'Keep the letter in a folder'}</Button></div><Sheet title="Where does it belong?" open={pick} onClose={() => ask(false)}><FolderPick folders={plan.folders} send={send} say={say} onPick={put} /></Sheet></>;
}

const Others = ({ list, classes, on, today, onPick }: { list: Open[]; classes?: Class[]; on: number; today: string; onPick(n: number): void }) => (
  <ul className="list">
    {classes && <li><button type="button" className="name" onClick={() => onPick(classes[0]!.n)}><b>The timetable</b><span>{count(classes.length, 'class', 'classes')} to check</span></button></li>}
    {list.map((x) => <li key={x.n}><button type="button" className="name" aria-current={x.n === on || undefined} onClick={() => onPick(x.n)}><b>{x.item.title}</b><span>{x.ask ? <span className="lamp">One question</span> : <>{says(x.item, today)}{x.check.length > 0 && <span className="lamp"> Please check.</span>}</>}</span></button></li>)}
  </ul>
);

/** The words it was found in, and the piece of the page where they stand (6.24). Letters that are hard to read are marked. */
function Evidence({ letter, find: f, spot, onFix }: { letter: string; find: Open; spot: Spot | undefined; onFix(): void }) {
  const cut = useQuery({ queryKey: ['cut', letter, spot], queryFn: () => cutFor(letter, spot!), enabled: !!spot, staleTime: Infinity, gcTime: 120_000, retry: false, networkMode: 'always' }).data, odd = new Set(spot?.odd), words = [...f.quote.matchAll(/\S+/g)];
  if (!f.quote || (!cut && !odd.size && !unsure(f))) return null;
  return (
    <>
      {cut && <figure className="cut" key={cut.length}><img src={cut} alt={`This stands on page ${spot!.page + 1}: ${f.quote}`} /></figure>}
      {(!cut || odd.size > 0) && <blockquote><span className="unseen">It says: </span>{words.map((m) => (m[0] === '|' ? '  ' : <Fragment key={m.index}>{[...m[0]].some((_, i) => odd.has(m.index + i)) ? <button type="button" className="dim" title="Hard to read" aria-label={`${m[0]}, hard to read. Correct it`} onClick={onFix}>{m[0]}</button> : m[0]} </Fragment>))}</blockquote>}
    </>
  );
}

/** One letter: what was found in it, one after the other. Each one is changed, kept or thrown away (CAP-4). */
export function OneLetter({ letter: l, letters, plan, send, say, onHole, onVisit, onHand, pickRef }: Props & { letter: Letter; onHand(): void; pickRef: RefObject<((n: number) => void) | null> }) {
  const q = useQueryClient(), left = open(l), [n, pick] = useState(0), [edit, change] = useState<NewItem | null>(null), [busy, wait] = useState(false), f = left.find((x) => x.n === n) ?? left[0], ask = f?.ask, first = left.find(unsure);
  const classes = left.filter(isClass), week = classes.length > 1 && !!f && isClass(f), rest = classes.length > 1 ? left.filter((x) => !isClass(x)) : left, first0 = classes.map((x) => x.item.day).sort()[0] ?? plan.day, [start, begin] = useState(''), from = start || (first0 < plan.day ? plan.day : first0), last = new Set(classes.map((x) => x.item.until ?? '')), [end, finish] = useState<string | null>(null), until = end ?? (last.size === 1 ? [...last][0]! : ''), alternate = classes.some((x) => x.item.every);
  /** The classes with the days for all of them. Who comes in the other week stays in the other week. */
  const whole = () => classes.map(({ item: { until: own, ...item } }) => ({ ...item, day: addDays(item.day, daysBetween(first0, from)), ...((end ?? own) && { until: end ?? own! }) }));
  const home = usePapers().data?.papers.find((p) => p.letter === l.id && p.folder)?.folder ?? undefined;
  const read = useQuery({ queryKey: ['letter', l.id, l.status], queryFn: () => api.letter(l.id), staleTime: Infinity }).data, text = read?.text ?? '', spot = read?.spots.find((s) => s.n === f?.n);
  useEffect(() => { pickRef.current = pick; return () => { pickRef.current = null; }; }, [pickRef]);
  useTable(letters, plan.day, { id: l.id, n: f?.n ?? -1, text }, onVisit);

  /** Kept things go into the plan in the same change, so one undo takes back both. */
  const sort = async (kept: number[], gone: number[] | 'all', items: NewItem[] = []) => {
    wait(true);
    try {
      const ok = await send(...items.map((item): Op => ({ op: 'item.create', item: { ...item, ...(home && { folder: home }) } })), { op: 'letter.sort', id: l.id, kept, gone });
      if (ok) { sound(kept.length ? 'case' : 'back'); change(null); if (gone === 'all' || left.length <= kept.length + gone.length) go('/inbox', true); }
      return ok;
    } finally { wait(false); }
  };
  const put = (...a: Parameters<typeof sort>) => void sort(...a).catch((e) => say(said(e)));
  const all = () => { if (!first) return put(left.map((x) => x.n), [], left.map((x) => x.item)); pick(first.n); say('Look at this one first. I am not sure about it.'); };
  const again = () => void api.readAgain(l.id).then(() => q.invalidateQueries({ queryKey: KEY })).catch((e) => say(said(e)));

  const marks = marksOf(text, l.finds), h = how(l), missing = l.status === 'waiting' ? [] : overlooked(text, l.finds.map((x) => x.quote));
  return (
    <>
      <Page look="scene" onHole={onHole} head={<><Button className="up" onClick={() => go('/inbox')}>Back to the table</Button><h1 className="tight">{l.name}</h1><Offline /></>}>
        <div className="paper" role="group" aria-label="The letter" tabIndex={0}>{marks.length ? marks.map((m, k) => <span key={m.n}>{text.slice(marks[k - 1]?.to ?? 0, m.at)}<mark className={m.n === f?.n ? 'on' : undefined}>{text.slice(m.at, m.to)}</mark>{k === marks.length - 1 && text.slice(m.to)}</span>) : text}</div>
        {l.status === 'found' && isLong(text) && <p className={l.skipped ? 'lamp' : 'small'}>{l.skipped ? `This is very long. I read the parts that looked most important. ${count(l.skipped, 'more part')} with a day in ${l.skipped === 1 ? 'it' : 'them'} I did not read.` : 'This is long. I only looked closely at the parts with a day, a time or something to hand in.'}</p>}
        {missing.length > 0 && <section aria-label="Not taken"><p><span className="lamp">I made nothing of {missing.length === 1 ? 'this line' : 'these lines'}.</span> Is something missing?</p>{missing.slice(0, 5).map((m, k) => <blockquote key={k}>{m.slice(0, 200)}</blockquote>)}{missing.length > 5 && <p className="small">And {missing.length - 5} more.</p>}{f && <div className="actions"><Button onClick={onHand}>Fill it in by hand</Button></div>}</section>}
        {!f ? <>
          <h2>{h.words}.</h2>
          <p className="small">{l.status === 'failed' ? 'Try a clearer photo, or paste the text.' : l.status === 'found' ? 'If something is in it, fill it in by hand.' : 'You can go on. I tell you when I am done.'}</p>
          <div className="actions">{!isReading(l) && <Button look="main" onClick={onHand}>Fill it in by hand</Button>}{!isReading(l) && l.status !== 'found' && <Button onClick={again}>Try again now</Button>}<Button disabled={busy} onClick={() => put([], 'all')}>Throw it away</Button></div>
        </> : week ? <>
          <h2>{count(classes.reduce((sum, x) => sum + x.item.weekdays.length, 0), 'class', 'classes')}{alternate ? '' : ' every week'}. Is it right?</h2>
          <Timetable classes={classes} on={f.n} onPick={pick} />
          <section aria-label="This class" className="found" aria-live="polite">
            <h3>{f.item.title}</h3>
            <p>{says(f.item, plan.day)}</p>
            {f.check.length > 0 && <p className="small"><span className="lamp">Please check.</span> {f.check.join(' ')}</p>}
            <Evidence letter={l.id} find={f} spot={spot} onFix={() => change(f.item)} />
          </section>
          <div className="actions"><Button onClick={() => change(f.item)}>Change this one</Button><Button disabled={busy} onClick={() => put([], [f.n])}>Throw this one away</Button></div>
          <label className="field"><span>It starts on</span><input type="date" value={from} min={plan.day} max={addDays(plan.day, 365)} onChange={(e) => begin(e.target.value)} /></label>
          <label className="field"><span>It ends on, if you know</span><input type="date" value={until} min={from} onChange={(e) => finish(e.target.value)} /></label>
          <div className="actions"><Button look="main" disabled={busy} onClick={() => put(classes.map((x) => x.n), [], whole())}>{alternate ? 'Yes, keep them' : 'Yes, every week'}</Button><Button disabled={busy} onClick={() => put([], classes.map((x) => x.n))}>Throw all away</Button></div>
          {rest.length > 0 && <Others list={rest} on={f.n} today={plan.day} onPick={pick} />}
        </> : <>
          <section aria-label="What I found" className="found">
            <h2>{f.item.title}</h2>
            <p>{ask ? ask.words : says(f.item, plan.day)}</p>
            {f.item.notes && <p className="small lines">{f.item.notes}</p>}
            {f.check.length > 0 && <p className="small"><span className="lamp">Please check.</span> {f.check.join(' ')}</p>}
            <Evidence letter={l.id} find={f} spot={spot} onFix={() => change(f.item)} />
          </section>
          {ask && <div className="actions" role="group" aria-label={ask.words}>{ask.answers.map((a) => <Button key={a.label} look="main" disabled={busy} onClick={() => (a.open ? change(a.item) : put([f.n], [], [a.item]))}>{a.label}</Button>)}</div>}
          <div className="actions">{!ask && <Button look="main" disabled={busy} onClick={() => put([f.n], [], [f.item])}>{f.item.type === 'later' ? 'Keep it without a date' : 'Yes, keep it'}</Button>}<Button onClick={() => change(f.item)}>Change it</Button><Button disabled={busy} onClick={() => put([], [f.n])}>Throw it away</Button></div>
          {left.length > 1 && <>
            <div className="flip"><p className="small">{count(left.length, 'thing')} left</p><Button disabled={busy} onClick={all}>Keep all</Button></div>
            <Others list={rest} on={f.n} today={plan.day} onPick={pick} {...(classes.length > 1 && { classes })} />
          </>}
        </>}
        {l.status === 'found' && <IntoFolder letter={l} text={text} home={home} plan={plan} send={send} say={say} />}
      </Page>
      <Sheet title="Is it like this?" open={!!edit && !!f} onClose={() => change(null)}>{f && edit && <Paper was={edit} yes={week ? 'Put it in the week' : 'Put it in my plan'} areas={plan.areas} day={plan.day} onPut={week ? async (item) => { fix(`${l.id}/${f.n}`, item); return true; } : (item) => sort([f.n], [], [item])} onClose={() => change(null)} />}</Sheet>
    </>
  );
}
