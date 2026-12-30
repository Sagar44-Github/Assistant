import { addDays, againWords, askDay, comesAfter, dayWords, ends, freshWords, rhythm, type Item, mins, names, type NewItem, type Op, type Plan, SCENES, type Scene, wall, why, whyNotToday, asSaid, hhmm } from '@app/domain';
import { Button, Calendar, Fact, Field, type Fill, Page, Sheet, Steps } from '@app/ui';
import { type FormEvent, useState } from 'react';
import type { Send } from './changes.ts';
import { back } from './device.ts';
import { begin } from './focus.tsx';
import { FolderPick } from './folders.tsx';
import { Choose, type Common, Offline, said } from './pages.tsx';
import { cap, due, FIRMNESS, GUESS, LONG, span, time, until, WeekDays, FromTo, HowOften, weeklyOf, AgainFields, againFrom } from './today.tsx';

type What = 'name' | 'first' | 'again' | 'wait' | 'area' | 'folder' | 'give' | 'due' | 'move' | 'minutes' | 'took' | 'firm' | 'scene' | 'notes' | 'day' | 'time';
type Props = Common & { plan: Plan; id: string; tz: string; send: Send; /** Everything at once, also what kind of thing it is */ onChange(i: Item): void };

/** Everything I know about one thing. Each fact is changed right where it stands. The camera is at its window. */
export function One({ plan, id, tz, say, send, onHole, onChange }: Props) {
  const i = plan.items.find((x) => x.id === id), up = <Button className="up" onClick={back}>Back</Button>, [what, ask] = useState<What | null>(null), [reasons, tell] = useState(false);
  if (!i) return <Page onHole={onHole} head={<>{up}<h1>This is gone</h1><p className="small">It is done, or it was deleted.</p></>} />;
  const folder = plan.folders.find((f) => f.id === i.folder);
  const change = (op: Op, then?: () => void) => { ask(null); void send(op).then((ok) => { if (ok) then?.(); }).catch((e) => say(said(e))); }, edit = (more: object) => change({ op: 'item.update', id: i.id, item: { ...asSaid(i, tz), ...more } as NewItem });
  const day = plan.day, work = i.type === 'work', mine = plan.entries.filter((e) => e.itemId === i.id && e.kind !== 'goal'), next = mine.find((e) => !e.done), last = mine.findLast((e) => e.done && e.day === day), not = plan.notToday.find((x) => x.itemId === i.id), none = plan.overflow.find((o) => o.itemId === i.id);
  const percent = work ? Math.round((1 - i.left! / i.minutes!) * 100) : 0, on = (d: string) => cap(dayWords(d, day).replace(/^on /, '')), at = i.at ? hhmm(wall(new Date(i.at), tz).minute) : '';
  const state = i.waiting ? `It waits for ${i.waiting.for}, so it is on no day. ${i.waiting.ask > day ? `I ask you ${dayWords(i.waiting.ask, day)}.` : 'Is it here?'}` : work ? (!i.left ? 'Done, the light is off.' : !next ? (not?.code === 'AFTER' ? `${whyNotToday(not, plan)} That waits, so this is on no day.` : 'It has no place in the plan yet.') : next.day === day ? `${mins(next.minutes)} today${until(next, plan, tz, 'finish by')}.` : `${mins(next.minutes)}, planned ${dayWords(next.day, day)}. Until then the light is off.`)
    : i.type === 'later' ? `It waits without a date${i.waited ? `, since ${i.waited === 1 ? 'yesterday' : `${i.waited} days`}` : ''}.` : i.type === 'goal' ? 'A little of it, on every day that has time left. It never pushes anything away.' : i.feed ? 'It comes from your Google Calendar. Change it there, and it changes here too.' : i.type === 'fixed' ? 'It has a fixed time. I never move it.' : 'It is one thing on its day.';
  const because = [not && `Not today: ${whyNotToday(not, plan)}`, ...new Set(mine.filter((e) => !e.done).map(why))].filter(Boolean);
  // What may come first: everything open that does not come after it already (PLN-10)
  const later = comesAfter(plan.items, i.id), then = plan.items.filter((x) => x.after.includes(i.id)), could = work && i.left ? plan.items.filter((x) => x.type === 'work' && x.left && x.id !== i.id && !later.has(x.id)).sort((a, b) => a.day.localeCompare(b.day)) : [], titles = (l: string[]) => names(l.flatMap((id) => plan.items.find((x) => x.id === id)?.title ?? []));
  return (
    <>
      <Page look="scene" onHole={onHole} head={<>{up}<h1>{i.title}</h1><p className="small">{state}</p>{folder && <a className="button" href={`/folders/${folder.id}`}>In the folder {folder.name}</a>}{none && <p className="alarm">{mins(none.minutes)} found no room before the end.</p>}<Offline /></>}>
        {work && <Steps percent={percent} onChoose={(p) => { if (Math.abs(p - percent) > 2) change({ op: 'item.progress', id: i.id, percent: p }); }} />}
        {i.waiting && <div className="actions"><Button look="main" onClick={() => change({ op: 'item.wait', id: i.id, waiting: null })}>It is here, go on</Button><Button onClick={() => change({ op: 'item.wait', id: i.id, waiting: { for: i.waiting!.for, ask: askDay(day, work ? i.day : null) } })}>Not yet, ask me again</Button></div>}
        {work && !i.waiting && <div className="actions">
          {next?.day === day ? <Button look="main" onClick={() => change({ op: 'entry.done', id: next.id, done: true })}>Done, light off</Button> : null}
          {next?.day === day && <Button look="other" onClick={() => begin(i.id, send)}>Begin now</Button>}
          {next?.day === day ? null : last ? <Button look="other" onClick={() => change({ op: 'entry.done', id: last.id, done: false })}>Turn the light on again</Button> : i.left ? <Button look="other" onClick={() => change({ op: 'item.progress', id: i.id, percent: 100 })}>Already done</Button> : null}
          {(because.length > 0 || mine.length > 1) && <Button aria-expanded={reasons} onClick={() => tell(!reasons)}>{next?.day === day ? 'Why is it here?' : 'Why then?'}</Button>}
        </div>}
        {i.type === 'later' && <div className="actions"><Button look="main" onClick={() => ask('give')}>Give it a time</Button></div>}
        {reasons && <div className="because">{because.map((w) => <p key={w}>{w}</p>)}{mine.length > 1 && <ol className="parts">{mine.map((e) => <li key={e.id} className={e.done ? 'is-done' : undefined}><span>{on(e.day)}</span><span>{e.done ? 'done' : e.kind === 'revision' ? 'revision' : `part ${e.part}`}</span><b>{mins(e.minutes)}</b></li>)}</ol>}</div>}
        <ul className="facts">
          {work && <><Fact name="Due" value={`${on(i.day)}${i.at ? `, ${time(i.at, tz)}` : ''}`} onOpen={() => ask('due')} />
            {next && <Fact name={mine.length > 1 ? 'Next part' : 'Planned for'} value={on(next.day)} note={next.pinned ? 'you put it there' : 'I chose the day'} onOpen={() => ask('move')} />}
            {!i.left && i.guess ? <Fact name="Took" value={mins(i.minutes!)} note="tell me if it was longer or shorter" onOpen={() => ask('took')} /> : <Fact name="Takes" value={mins(i.minutes!)} note={i.guessed ? (i.guess && i.guess !== i.minutes ? 'my guess, at your pace' : 'my guess') : i.left && i.left !== i.minutes ? `${mins(i.left)} to go` : undefined} lamp={i.guessed} onOpen={() => ask('minutes')} />}
            {i.spent > 0 && <Fact name="In the focus room" value={mins(i.spent)} />}
            {could.length > 0 && <Fact name="First comes" value={titles(i.after) || 'Nothing'} onOpen={() => ask('first')} />}
            {then.length > 0 && <Fact name="Then comes" value={titles(then.map((x) => x.id))} />}
            {i.left ? <Fact name="For the head" value={i.heavy ? 'Hard' : 'Easy'} note={!i.heavy ? 'any time is fine' : plan.fresh ? `when it is fresh, ${freshWords(plan.fresh)}` : 'say in the settings when it is fresh'} onOpen={() => change({ op: 'item.heavy', id: i.id, heavy: !i.heavy })} /> : null}
            <Fact name="How firm" value={FIRMNESS[i.kind ?? 'deadline']} onOpen={() => ask('firm')} /></>}
          {(i.type === 'event' || i.type === 'fixed') && <><Fact name="Day" value={i.weekdays ? `${cap(rhythm(i))}${ends(i)}` : on(i.day)} {...(!i.feed && { onOpen: () => ask('day') })} /><Fact name="Time" value={span(i, tz) || (i.feed ? 'The whole day' : 'No time yet')} {...(!i.feed && { onOpen: () => ask('time') })} /></>}
          {i.type !== 'goal' && i.type !== 'later' && !i.weekdays && !i.feed && !(work && !i.left) && <Fact name="Comes again" value={i.again ? cap(againWords(i.again)) : 'No'} onOpen={() => ask('again')} />}
          {i.type !== 'event' && i.type !== 'fixed' && <Fact name="Belongs to" value={i.area ?? 'You did not say'} onOpen={() => ask('area')} />}
          <Fact name="Folder" value={folder?.name ?? 'In none'} onOpen={() => ask('folder')} />
          <Fact name="In the window" value={SCENES[i.scene]} onOpen={() => ask('scene')} />
          <Fact name="Notes" value={i.notes ?? 'None'} onOpen={() => ask('notes')} />
          {!i.feed && <Fact name="It is" value={work ? 'Something to do' : i.type === 'goal' ? 'A goal' : i.type === 'later' ? 'Without a date' : 'Something that happens'} onOpen={() => onChange(i)} />}
        </ul>
        <div className="actions">{(i.type === 'later' || (work && !!i.left)) && !i.waiting && <Button onClick={() => ask('wait')}>I wait for somebody</Button>}{i.guessed && <Button onClick={() => edit({ guessed: false })}>Your guess is right</Button>}{!i.feed && <Button onClick={() => ask('name')}>Change the name</Button>}<Button onClick={() => change({ op: 'item.archive', id: i.id }, back)}>{i.feed ? 'Leave it out here' : 'Delete'}</Button></div>
      </Page>

      <Sheet title="What is it called?" open={what === 'name'} onClose={() => ask(null)}><Write onLeave={() => ask(null)} onSave={(f) => edit({ title: f.get('v') })}><Field name="Name"><input name="v" required pattern=".*\S.*" maxLength={200} autoComplete="off" enterKeyHint="done" data-first="" defaultValue={i.title} /></Field></Write></Sheet>
      <Sheet title="What do you wait for?" open={what === 'wait'} onClose={() => ask(null)}><Write onLeave={() => ask(null)} onSave={(f) => { const who = String(f.get('v')).trim(); if (!who) return 'Say for whom or for what.'; change({ op: 'item.wait', id: i.id, waiting: { for: who, ask: String(f.get('ask')) } }); }}><Field name="For whom, or for what?"><input name="v" required maxLength={80} autoComplete="off" placeholder="The answer of Ravi" data-first="" /></Field><Field name="Ask me again on"><input name="ask" type="date" required min={addDays(day, 1)} max={addDays(day, 365)} defaultValue={askDay(day, work ? i.day : null)} /></Field><p className="small">Until then it is on no day.</p></Write></Sheet>
      <Sheet title="What has to be done first?" open={what === 'first'} onClose={() => ask(null)}><Write onLeave={() => ask(null)} onSave={(f) => { const after = f.getAll('on').map(String); if (after.length > 20) return 'Twenty things at most.'; change({ op: 'item.after', id: i.id, after }); }}><fieldset className="picks lines"><legend className="unseen">What has to be done first?</legend>{could.map((x) => <label key={x.id}><input type="checkbox" className="unseen" name="on" value={x.id} defaultChecked={i.after.includes(x.id)} /><span>{x.title}</span></label>)}</fieldset><p className="small">I plan it before this one, early enough for both.</p></Write></Sheet>
      <Sheet title="How often does it come?" open={what === 'again'} onClose={() => ask(null)}><Write onLeave={() => ask(null)} onSave={(f) => edit({ again: againFrom(f) })}><div className="fields"><AgainFields again={i.again} work={work} day={day} /></div>{work && <p className="small">When you finish it, the next one comes into the plan.</p>}</Write>{i.again && <Button onClick={() => edit({ again: undefined })}>It does not come again</Button>}</Sheet>
      <Sheet title="Notes" open={what === 'notes'} onClose={() => ask(null)}><Write onLeave={() => ask(null)} onSave={(f) => edit({ notes: f.get('v') })}><Field name="Only you see them"><textarea name="v" rows={5} maxLength={600} data-first="" defaultValue={i.notes ?? ''} /></Field></Write></Sheet>
      <Sheet title="How long does it take?" open={what === 'minutes'} onClose={() => ask(null)}><Choose list={[...new Set([...LONG, i.minutes ?? 30])].sort((a, b) => a - b).map((m) => [String(m), mins(m), m === i.minutes ? (i.guessed ? 'my guess, tap if it is right' : 'now') : ''])} chosen={String(i.minutes)} onChoose={(m) => (+m === i.minutes && !i.guessed ? ask(null) : edit({ minutes: +m, guessed: false }))} /></Sheet>
      <Sheet title="How long did it really take?" open={what === 'took'} onClose={() => ask(null)}><p className="small">It stays done. My next guesses learn from it.</p><Choose list={[...new Set([...LONG, i.minutes ?? 30])].sort((a, b) => a - b).map((m) => [String(m), mins(m), m === i.guess ? 'my first guess' : ''])} chosen={String(i.minutes)} onChoose={(m) => { ask(null); change({ op: 'item.took', id: i.id, minutes: +m }); }} /></Sheet>
      <Sheet title="How firm is the day?" open={what === 'firm'} onClose={() => ask(null)}><Choose list={Object.entries(FIRMNESS).map(([k, words]) => [k, words, ''])} chosen={i.kind ?? 'deadline'} onChoose={(kind) => (kind === i.kind ? ask(null) : edit({ kind }))} /></Sheet>
      <Sheet title="What does it belong to?" open={what === 'area'} onClose={() => ask(null)}><Choose list={[...plan.areas.map((a, k): [string, string, string] => [a, a, k ? '' : 'Comes first']), ['', 'Nothing of it', '']]} chosen={i.area ?? ''} onChoose={(a) => (a === (i.area ?? '') ? ask(null) : edit({ area: a || null }))} /></Sheet>
      <Sheet title="In which folder does it lie?" open={what === 'folder'} onClose={() => ask(null)}><FolderPick folders={plan.folders} chosen={i.folder} none="In no folder" send={send} say={say} onPick={(id) => (id === i.folder ? ask(null) : edit({ folder: id }))} /></Sheet>
      <Sheet title="When should it be done?" open={what === 'give'} onClose={() => ask(null)}><GiveTime plan={plan} me={i} onLeave={() => ask(null)} onGive={(item) => change({ op: 'item.update', id: i.id, item })} /></Sheet>
      <Sheet title="What do you see in the window?" open={what === 'scene'} onClose={() => ask(null)}><Choose<Scene> list={Object.entries(SCENES).map(([k, words]) => [k as Scene, words, ''])} chosen={i.scene} onChoose={(scene) => (scene === i.scene ? ask(null) : edit({ scene }))} /></Sheet>
      <Sheet title="Due on which day?" open={what === 'due'} onClose={() => ask(null)}><Dated plan={plan} me={i} day={asDay(i, tz)} last={addDays(day, 730)} time={at} yes="That day" onLeave={() => ask(null)} onSave={(d, t) => edit({ day: d, time: t || undefined })} /></Sheet>
      <Sheet title="Which day?" open={what === 'day'} onClose={() => ask(null)}>{i.weekdays
        ? <Write onLeave={() => ask(null)} onSave={(f) => { const days = f.getAll('on').map(Number); return days.length ? edit({ weekdays: days, ...weeklyOf(f) }) : 'Choose at least one day of the week.'; }}><WeekDays days={i.weekdays} /><div className="fields"><HowOften every={i.every} /><FromTo first={i.day} until={i.until} day={day} /></div></Write>
        : <Dated plan={plan} me={i} day={asDay(i, tz)} last={addDays(day, 730)} yes="That day" onLeave={() => ask(null)} onSave={(d) => edit({ day: d })} />}</Sheet>
      <Sheet title="From when until when?" open={what === 'time'} onClose={() => ask(null)}><Write onLeave={() => ask(null)} onSave={(f) => {
        const from = f.get('from'), to = f.get('to');
        if (!from !== !to) return 'Give it a start and an end, or neither of them.';
        return from ? edit({ type: 'fixed', from, to }) : i.weekdays ? 'What comes every week needs a start and an end.' : change({ op: 'item.update', id: i.id, item: { type: 'event', title: i.title, scene: i.scene, day: asDay(i, tz), ...(i.again && { again: i.again }) } });
      }}><div className="fields"><Field name="From"><input name="from" type="time" data-first="" defaultValue={at} /></Field><Field name="Until"><input name="to" type="time" defaultValue={i.end ? hhmm(wall(new Date(i.end), tz).minute) : ''} /></Field></div></Write></Sheet>
      {next && <Sheet title={mine.length > 1 ? 'Do the next part on which day?' : 'Do it on which day?'} open={what === 'move'} onClose={() => ask(null)}>
        <p className="small">It is {due(i, day, tz)}.</p>
        <Dated plan={plan} me={i} day={next.day} last={addDays(day, 730)} yes="Move it" onLeave={() => ask(null)} onSave={(d) => (d === next.day ? ask(null) : change({ op: 'entry.move', id: next.id, day: d }))} />
        {next.pinned && <Button onClick={() => change({ op: 'entry.move', id: next.id, day: null })}>Choose the day for me</Button>}
      </Sheet>}
    </>
  );
}
const asDay = (i: Item, tz: string) => (i.at ? wall(new Date(i.at), tz).day : i.day);

/** One thing to write, saved or left. `onSave` gives back what is wrong with it. */
export function Write({ children, onSave, onLeave }: { children: React.ReactNode; onSave(f: FormData): string | void; onLeave(): void }) {
  const [wrong, tell] = useState('');
  return <form className="form" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); tell(onSave(new FormData(e.currentTarget)) ?? ''); }}>{children}{wrong && <p className="alarm" role="alert">{wrong}</p>}<div className="actions"><Button look="main" type="submit">Save it</Button><Button onClick={onLeave}>Leave it</Button></div></form>;
}

/** What waited gets a last day and a length, and comes into the plan (VEW-3). */
export const GiveTime = ({ plan, me, onGive, onLeave }: { plan: Plan; me: Item; onGive(item: NewItem, day: string): void; onLeave(): void }) => (
  <Dated plan={plan} me={me} day={addDays(plan.day, 7)} last={addDays(plan.day, 730)} time="" yes="Take it along" onLeave={onLeave} onSave={(day, time, f) => { const m = Number(f.get('minutes')); onGive({ type: 'work', kind: 'task', title: me.title, scene: me.scene, day, minutes: m || GUESS, guessed: !m, ...(time && { time }) }, day); }}>
    <Field name="How long does it take?"><select name="minutes" defaultValue="30"><option value="">I do not know yet</option>{LONG.map((m) => <option key={m} value={m}>{mins(m)}</option>)}</select></Field>
  </Dated>
);

/** The calendar with its own yes. With `time` it also asks for one. */
function Dated({ plan, me, day, last, time: was, yes, onSave, onLeave, children }: { plan: Plan; me: Item; day: string; last: string; time?: string; yes: string; onSave(day: string, time: string, more: FormData): void; onLeave(): void; children?: React.ReactNode }) {
  const [at, choose] = useState(day), [t, set] = useState(was ?? ''), today = plan.day;
  const fill = (d: string): Fill => {
    const min = plan.entries.reduce((s, e) => s + (e.day === d && e.kind !== 'goal' ? e.minutes : 0), 0), room = plan.caps[Math.round((Date.parse(d) - Date.parse(today)) / 86_400_000)], also = plan.items.filter((i) => i.id !== me.id && (i.type === 'event' || (i.type === 'fixed' && !i.weekdays)) && i.day === d).map((i) => i.title);
    const words = room === undefined ? (min ? `${mins(min)} planned` : 'nothing planned yet') : `${mins(min)} of ${mins(room)} planned`; // further away than the plan looks
    return { share: room ? min / room : +(min > 0), full: room !== undefined && min > room, words: also.length ? `${words}, and ${names(also)}` : words };
  };
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onSave(at, t, new FormData(e.currentTarget)); }}>
      <Calendar day={at} today={today} first={day < today ? day : today} last={last} fill={fill} onChoose={choose} />
      {was !== undefined && <Field name="At what time, if it has one"><input type="time" value={t} onChange={(e) => set(e.target.value)} /></Field>}
      {children}
      <div className="actions"><Button look="main" type="submit">{yes}</Button><Button onClick={onLeave}>Leave it</Button></div>
    </form>
  );
}
