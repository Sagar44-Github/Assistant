import { addDays, type Block, clash, clock, DAWN, type DayKind, ends, kindProblem, kindWhen, rhythm, mins, NIGHT, type Plan, type Routine as Week, USUAL, type UsualDay } from '@app/domain';
import { Button, Field, Page, Picks, Row, Sheet } from '@app/ui';
import type { Sill, SillDay, Visit } from '@app/ui/stage';
import { type FormEvent, type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import type { Send } from './changes.ts';
import { type Common, Offline, said } from './pages.tsx';
import { span, WeekDays } from './today.tsx';

// The usual weekday and the usual weekend. A day runs from 4 AM to 4 AM, so a night is one piece. Changes are a draft until they are saved.
const pc = (m: number) => `${((m - DAWN) / (NIGHT - DAWN)) * 100}%`, near = (m: number) => Math.round(m / 15) * 15, within = (m: number) => Math.min(NIGHT, Math.max(DAWN, m));
const DAYS = [['week', 'Weekdays'], ['weekend', 'Weekend']] as const, KINDS = [['away', 'Out of the house'], ['meal', 'A meal'], ['sport', 'Sport'], ['own', 'Something else']] as const;
const seen = (d: UsualDay): SillDay => ({ ...d, blocks: d.blocks.map((b) => ({ at: b.at, len: b.len, kind: b.kind === 'meal' && b.at < 660 ? 'breakfast' : b.kind })) });

type Props = Common & { plan: Plan; tz: string; send: Send; /** Only words: nothing to pull */ words: boolean; cordRef: RefObject<((dy: number | null) => void) | null>; onWindow(s: Visit | null): void; onOpen(id: string): void; onWeekly(): void };
export function Routine({ plan, tz, send, words, cordRef, onHole, onWindow, onOpen, onWeekly, say }: Props) {
  const saved = plan.routine ?? USUAL, [draft, setDraft] = useState<Week | null>(null), [part, setPart] = useState('week'), [chosen, choose] = useState('sleep'), [bad, tell] = useState('');
  const [aim, setAim] = useState<number | null>(null), [peek, look] = useState<number | null>(null), [busy, wait] = useState(false), [sheet, open] = useState<'add' | 'weekly' | 'kind' | 'new' | null>(null);
  const all = draft ?? saved, kinds = (all.kinds ?? []).filter((k) => !k.to || k.to >= plan.day), kind = kinds.find((k) => k.id === part), base = part === 'weekend' ? 'weekend' : 'week', s = kind?.day ?? all[base], before = kind ? saved.kinds?.find((k) => k.id === kind.id)?.day ?? s : saved[base], changed = JSON.stringify(s) !== JSON.stringify(before), weekly = plan.items.filter((i) => i.weekdays).sort((a, b) => a.day.localeCompare(b.day) || (a.at ?? '').localeCompare(b.at ?? ''));
  const list = [{ id: 'wake', name: 'Wake up', at: s.wake, len: 0 }, ...[...s.blocks].sort((a, b) => a.at - b.at), { id: 'sleep', name: 'Sleep', at: s.sleep, len: 0 }], me = list.find((x) => x.id === chosen) ?? list.at(-1)!, own = s.blocks.some((b) => b.id === me.id), at = aim ?? me.at;
  const awake = s.sleep - s.wake, night = 1440 - awake, free = awake - s.blocks.reduce((n, b) => n + b.len, 0);

  // ---------- the window: it shows the moment that is being changed ----------
  const minute = peek ?? (me.id === 'sleep' ? me.at - 6 : me.id === 'wake' ? me.at + 6 : me.at + me.len / 2), quick = peek !== null, side = part === 'weekend' ? 1 : 0;
  const sill = useMemo<Sill>(() => ({ days: [seen(all.kinds?.find((k) => k.id === part)?.day ?? all.week), seen(all.weekend)], side, minute, quick }), [all, part, side, minute, quick]);
  useEffect(() => { onWindow({ at: 'routine', ...sill }); }, [sill, onWindow]);
  useEffect(() => () => onWindow(null), [onWindow]);

  const which = useRef<HTMLDivElement>(null); // what is chosen is always in sight
  useEffect(() => { void which.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [me.id, part]);

  // ---------- changing the draft ----------
  const put = (day: UsualDay) => setDraft(kind ? { ...all, kinds: all.kinds!.map((k) => (k.id === kind.id ? { ...k, day } : k)) } : { ...all, [base]: day });
  /** A wrong place is shown, with the reason, but it is never taken over. */
  const to = (id: string, wanted: number) => {
    const x = list.find((q) => q.id === id)!, now = near(wanted), no = clash(s, id, now, x.len);
    look(null); setAim(now); tell(no);
    if (!no && now !== x.at) put(id === 'wake' || id === 'sleep' ? { ...s, [id]: now } : { ...s, blocks: s.blocks.map((b) => (b.id === id ? { ...b, at: now } : b)) });
  };
  const settle = () => { setAim(null); tell(''); }, step = (d: number) => { to(me.id, me.at + d); setAim(null); }, pick = (id: string) => { choose(id); look(null); settle(); };
  const longer = (d: number) => { const len = me.len + d, no = len < 15 ? 'Shorter than 15 minutes is not worth a place.' : clash(s, me.id, me.at, len); tell(no); if (!no) put({ ...s, blocks: s.blocks.map((b) => (b.id === me.id ? { ...b, len } : b)) }); };
  const save = async () => { wait(true); try { if (await send(kind ? { op: 'routine.kind', kind: { ...kind, day: s } } : { op: 'routine.set', part: base, day: s })) setDraft(null); } catch (e) { say(said(e)); } wait(false); };

  // ---------- hands: on the day, and on the cord at the window ----------
  const strip = useRef<HTMLDivElement>(null), drag = useRef<{ id: string; off: number } | 'look' | null>(null), from = useRef(0);
  const minuteAt = (e: PointerEvent) => { const r = strip.current!.getBoundingClientRect(); return within(DAWN + ((e.clientX - r.left) / r.width) * (NIGHT - DAWN)); };
  const grab = (e: PointerEvent) => {
    const m = minuteAt(e), far = (b: { at: number; len: number }) => Math.abs(b.at + b.len / 2 - m), hit = list.filter((b) => m > b.at - 25 && m < b.at + b.len + 25).sort((a, b) => far(a) - far(b)), x = hit.find((b) => b.id === me.id) ?? hit[0];
    try { strip.current!.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ }
    if (x) { pick(x.id); drag.current = { id: x.id, off: m - x.at }; } else { drag.current = 'look'; look(near(m)); }
  };
  const pull = (e: PointerEvent) => { const d = drag.current; if (d === 'look') look(Math.round(minuteAt(e) / 5) * 5); else if (d) to(d.id, minuteAt(e) - d.off); };
  const drop = () => { if (drag.current && drag.current !== 'look') settle(); drag.current = null; };
  const key = (e: KeyboardEvent) => { const d = { ArrowLeft: -15, ArrowDown: -15, ArrowRight: 15, ArrowUp: 15 }[e.key]; if (d) { e.preventDefault(); step(d); } };
  useEffect(() => {
    cordRef.current = (dy) => {
      if (dy === null) { settle(); look(within(s.sleep + 8)); } // the blinds fall
      else if (dy === 0 && aim === null) { pick('sleep'); from.current = s.sleep; }
      else to('sleep', from.current - dy * 1.2); // pulled down means the blinds come down earlier
    };
    return () => { cordRef.current = null; };
  });

  return (
    <Page onHole={onHole} head={<><h1>Awake from {clock(s.wake)} to {clock(s.sleep)}</h1><p className={`small ${night < 360 ? 'alarm' : ''}`}>{night < 360 ? `Only ${mins(night)} of sleep.` : `${mins(awake)} awake, ${mins(night)} of sleep.`} {mins(free)} are left between everything.</p><Offline /></>}>
      <div className="tabs"><div role="group" aria-label="Which days">{[...DAYS, ...kinds.map((k) => [k.id, k.name] as const)].map(([k, name]) => <button key={k} type="button" aria-pressed={k === part} onClick={() => { setPart(k); pick(chosen === 'wake' ? chosen : 'sleep'); }}>{name}</button>)}</div><Button onClick={() => open('add')}>Add</Button></div>
      <div>
        <div className="strip" ref={strip} onPointerDown={grab} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}>
          <i className="night" style={{ left: 0, width: pc(s.wake) }} /><i className="night" style={{ left: pc(s.sleep), right: 0 }} />
          {s.blocks.map((b) => <i key={b.id} className={`${b.kind} ${b.id === me.id ? 'on' : ''}`} style={{ left: pc(b.at), width: pc(DAWN + b.len) }} />)}
          <b className={`grip ${bad ? 'no' : ''}`} role="slider" tabIndex={0} aria-label={me.name} aria-valuemin={DAWN} aria-valuemax={NIGHT} aria-valuenow={at} aria-valuetext={bad || clock(at)} style={{ left: pc(within(at)) }} onKeyDown={key} />
        </div>
        <div className="hours" aria-hidden="true">{[360, 720, 1080, 1440].map((m) => <span key={m} style={{ left: pc(m) }}>{clock(m)}</span>)}</div>
      </div>
      <div className="which" ref={which} role="group" aria-label="What to move">{list.map((x) => <button key={x.id} type="button" aria-pressed={x.id === me.id} onClick={() => pick(x.id)}><b>{x.name}</b><span>{clock(x.at)}</span></button>)}</div>
      <div className="turn"><Button aria-label="15 minutes earlier" onClick={() => step(-15)}>Earlier</Button><p className={bad ? 'alarm' : ''} aria-live="polite">{bad || `${me.name}, ${clock(me.at)}${me.len ? `, ${mins(me.len)}` : ''}`}</p><Button aria-label="15 minutes later" onClick={() => step(15)}>Later</Button></div>
      <div className="actions tall">
        {changed && <><Button look="main" disabled={busy} onClick={() => void save()}>Save for {kind?.name ?? (base === 'week' ? 'all weekdays' : 'the weekend')}</Button><Button onClick={() => { put(before); pick('sleep'); }}>Take it back</Button></>}
        {own && <><Button onClick={() => longer(-15)}>Shorter</Button><Button onClick={() => longer(15)}>Longer</Button><Button onClick={() => { put({ ...s, blocks: s.blocks.filter((b) => b.id !== me.id) }); pick('sleep'); }}>Remove</Button></>}
        {!changed && !own && <p className="small">{words || me.id !== 'sleep' ? 'Drag on the day, or tap Earlier and Later.' : 'Pull the cord at the window, or drag on the day.'}</p>}
      </div>
      <ul className="list">{kind && <Row name={`When is ${kind.name}?`} note={`${kindWhen(kind).replace(/^e/, 'E')}. ${kind.most === 0 ? 'Nothing is planned then.' : kind.most ? `At most ${mins(kind.most)} of work.` : 'As much work as fits.'}`} onOpen={() => open('kind')} />}
        <Row name="Another kind of day" note="A class day, exam weeks, a holiday. Your usual day stays as it is." onOpen={() => open('new')} /><Row name="Classes and all that comes every week" note={weekly.length ? `${weekly.length} ${weekly.length === 1 ? 'thing' : 'things'} every week. I plan around ${weekly.length === 1 ? 'it' : 'them'}.` : 'None yet. Tell me, and I plan around them.'} {...(!weekly.length && { tone: 'lamp' as const })} onOpen={() => open('weekly')} /></ul>

      <Sheet title="Every week" open={sheet === 'weekly'} onClose={() => open(null)}>
        <ul className="list">{weekly.map((i) => <Row key={i.id} name={i.title} note={`${rhythm(i).replace(/^e/, 'E')}, ${span(i, tz)}${ends(i)}`} onOpen={() => onOpen(i.id)} />)}</ul>
        {!weekly.length && <p className="small">A class, a training, a call: whatever is at the same time every week.</p>}
        <div className="actions"><Button look="main" data-first="" onClick={onWeekly}>Add {weekly.length ? 'another one' : 'the first one'}</Button><Button onClick={() => open(null)}>Close</Button></div>
      </Sheet>
      <Sheet title={sheet === 'kind' ? `Change ${kind?.name ?? 'it'}` : 'Another kind of day'} open={sheet === 'new' || sheet === 'kind'} onClose={() => open(null)}>{(sheet === 'new' || sheet === 'kind') && <Kind {...(sheet === 'kind' && kind && { was: { ...kind, day: before } })} week={saved} today={plan.day} onClose={() => open(null)} onDrop={async (id) => { if (await send({ op: 'routine.drop', id })) { setDraft(null); setPart('week'); open(null); } }} onPut={async (k) => { if (await send({ op: 'routine.kind', kind: k })) { setDraft(null); setPart(k.id); open(null); } }} />}</Sheet>
      <Sheet title="What do you do every day?" open={sheet === 'add'} onClose={() => open(null)}><Add day={s} onClose={() => open(null)} onAdd={(b) => { put({ ...s, blocks: [...s.blocks, b] }); pick(b.id); open(null); }} /></Sheet>
    </Page>
  );
}

const MOST = [[0, 'Nothing, it is a free day'], ...[60, 120, 180, 240, 300, 360, 480, 600].map((m) => [m, `At most ${mins(m)}`] as const)] as const;
/** A class day comes every week, exam weeks and holidays have a first and a last day (RTN-5, RTN-6) */
function Kind({ was, week, today, onPut, onDrop, onClose }: { was?: DayKind; week: Week; today: string; onPut(k: DayKind): Promise<void>; onDrop(id: string): Promise<void>; onClose(): void }) {
  const [comes, choose] = useState<'often' | 'once'>(was?.weekdays ? 'often' : 'once'), [wrong, tell] = useState(''), [busy, wait] = useState(false);
  const go = async (work: () => Promise<void>) => { wait(true); tell(''); try { await work(); } catch (e) { tell(said(e)); } wait(false); };
  const put = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? ''), days = f.getAll('on').map(Number);
    if (comes === 'often' && !days.length) return tell('Choose at least one day of the week.');
    const kind: DayKind = { id: was?.id ?? crypto.randomUUID(), name: v('name').trim(), day: was?.day ?? week.week, ...(v('most') && { most: +v('most') }), ...(comes === 'often' ? { weekdays: days } : { from: v('from'), to: v('to') }) }, no = kindProblem(kind, week);
    if (no) tell(no); else void go(() => onPut(kind));
  };
  return (
    <form className="form" onSubmit={put}>
      <Field name="What is it called?"><input name="name" required pattern=".*\S.*" maxLength={30} autoComplete="off" data-first="" list="kinds" defaultValue={was?.name} /></Field><datalist id="kinds">{['Class day', 'Exam weeks', 'Holiday'].map((x) => <option key={x} value={x} />)}</datalist>
      <Picks name="When does it come?" list={[['once', 'From one day to another'], ['often', 'Every week']]} chosen={comes} onChoose={(k) => { choose(k); tell(''); }} />
      {comes === 'often' && <WeekDays days={was?.weekdays ?? []} />}
      <div className="fields">
        {comes === 'once' && <><Field name="First day"><input name="from" type="date" required max={addDays(today, 730)} defaultValue={was?.from ?? today} /></Field><Field name="Last day"><input name="to" type="date" required min={today} max={addDays(today, 730)} defaultValue={was?.to ?? today} /></Field></>}
        <Field name="How much work?"><select name="most" defaultValue={was?.most ?? ''}><option value="">As much as fits</option>{MOST.map(([m, words]) => <option key={m} value={m}>{words}</option>)}</select></Field>
      </div>
      {!was && <p className="small">It begins like a weekday. After that you can move its hours.</p>}
      {wrong && <p className="alarm" role="alert">{wrong}</p>}
      <div className="actions"><Button look="main" type="submit" disabled={busy}>{was ? 'Save it' : 'Add it'}</Button>{was && <Button disabled={busy} onClick={() => void go(() => onDrop(was.id))}>Take it away</Button>}<Button onClick={onClose}>Leave it</Button></div>
    </form>
  );
}

function Add({ day, onAdd, onClose }: { day: UsualDay; onAdd(b: Block): void; onClose(): void }) {
  const [kind, choose] = useState<Block['kind']>('away'), [wrong, tell] = useState('');
  const put = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // before 4 AM is still the evening before
    const f = new FormData(e.currentTarget), m = (k: string) => { const [h = 0, q = 0] = String(f.get(k)).split(':').map(Number), x = near(h * 60 + q); return x < DAWN ? x + 1440 : x; }, at = m('from'), len = m('to') - at;
    const no = len < 15 ? 'It has to end after it begins, at least 15 minutes.' : day.blocks.length >= 12 ? 'Twelve things on one day are enough.' : clash(day, 'new', at, len);
    if (no) tell(no); else onAdd({ id: crypto.randomUUID(), name: String(f.get('name')).trim(), kind, at, len });
  };
  return (
    <form className="form" onSubmit={put}>
      <Field name="What is it called?"><input name="name" required pattern=".*\S.*" maxLength={30} autoComplete="off" data-first="" /></Field>
      <Picks name="What is it?" list={KINDS} chosen={kind} onChoose={(k) => choose(k)} />
      <div className="fields"><Field name="From"><input name="from" type="time" step={900} required /></Field><Field name="Until"><input name="to" type="time" step={900} required /></Field></div>
      {wrong && <p className="alarm" role="alert">{wrong}</p>}
      <div className="actions"><Button look="main" type="submit">Put it in</Button><Button onClick={onClose}>Leave it</Button></div>
    </form>
  );
}
