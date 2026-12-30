import { addDays, changeWords, clock, type DayChange, mins, type Plan, USUAL, usual, hhmm } from '@app/domain';
import { Button, Field, Picks, Row, Sheet } from '@app/ui';
import { type FormEvent, useState } from 'react';
import type { Send } from './changes.ts';
import { go as page } from './device.ts';
import { Choose, said } from './pages.tsx';

// Life changed: less time, away, or a longer day. The app plans around it and never asks why.
const KINDS = [['less', 'Less time'], ['away', 'Away for some hours'], ['longer', 'A longer day']] as const;
type Quick = 'try' | 'sick' | 'out' | 'less' | 'more' | 'other' | 'new';
const QUICK: [Quick, string, string][] = [['sick', 'I am unwell today', 'Only what cannot wait stays'], ['out', 'I am going out', 'You say from when, the evening stays free'], ['less', 'I have less time today', 'I move what can wait'], ['more', 'I have more time today', 'The day gets 30 minutes longer'], ['new', 'Something new came in', 'You throw it in, I find the place'], ['other', 'Another day, or several', 'You tell me exactly'], ['try', 'Try it first', 'You see what would move, and nothing changes']];
type Props = { plan: Plan; send: Send; onThrow(): void; onClose(): void };
export const Life = ({ open, ...rest }: Props & { open: boolean }) => <Sheet title="Something changed?" open={open} onClose={rest.onClose}><Slip {...rest} /></Sheet>;

function Slip({ plan, send, onThrow, onClose }: Props) {
  const [step, show] = useState<Quick | null>(null), sleep = usual(plan.routine ?? USUAL, plan.day).sleep, soon = new Date().getHours() * 60 + 60; // the next full hour
  const [kind, choose] = useState<Exclude<DayChange['kind'], 'over'>>('less'), [wrong, tell] = useState(''), [busy, wait] = useState(false), today = plan.day;
  const go = async (op: Parameters<Send>[0]) => { wait(true); tell(''); try { if (await send(op)) return onClose(); } catch (e) { tell(said(e)); } wait(false); };
  const put = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? ''), day = v('day');
    void go({ op: 'day.change', change: kind === 'less' ? { kind, from: day, to: v('last') < day ? day : v('last'), percent: +v('percent'), ease: +v('ease') } : kind === 'away' ? { kind, day, from: v('from'), to: v('to') } : { kind, day, minutes: +v('minutes') } });
  };
  const change = (c: DayChange) => void go({ op: 'day.change', change: c }), less = (percent: number) => change({ kind: 'less', from: today, to: today, percent, ease: 0 }), hours = [0, 1, 2, 3, 4, 5].map((h) => Math.max(soon, sleep - 480) + h * 60).filter((m) => m < Math.min(sleep, 1440));
  const problem = wrong && <p className="alarm" role="alert">{wrong}</p>, leave = <Button onClick={step ? () => { show(null); tell(''); } : onClose}>{step ? 'Back' : 'Leave it'}</Button>;
  if (step === 'out') return <>{hours.length ? <Choose list={hours.map((m) => [String(m), clock(m), ''])} onChoose={(m) => change({ kind: 'away', day: today, from: hhmm(+m), to: hhmm(sleep % 1440) })} /> : <p>The day is almost over. Nothing has to move.</p>}{problem}{leave}</>;
  if (step === 'less') return <><Choose list={[['75', 'Most of it still works', ''], ['50', 'Half of it', ''], ['25', 'Only a little', ''], ['0', 'Nothing at all', '']]} onChoose={(p) => less(+p)} />{problem}{leave}</>;
  if (!step) return (
    <>
      {plan.changes.length > 0 && <ul className="list">{plan.changes.map((c) => <Row key={c.id} name={changeWords(c.change, today)} note="Tap to take it back" tone="lamp" disabled={busy} onOpen={() => void go({ op: 'day.back', id: c.id })} />)}</ul>}
      <Choose list={QUICK} onChoose={(q) => (q === 'sick' ? less(0) : q === 'more' ? change({ kind: 'longer', day: today, minutes: 30 }) : q === 'new' ? onThrow() : q === 'try' ? (onClose(), page('/try')) : show(q))} />
      {problem}{leave}
    </>
  );
  const date = (name: string, label: string) => <Field name={label}><input name={name} type="date" required min={today} max={addDays(today, 730)} defaultValue={today} /></Field>;
  return (
    <form className="form" onSubmit={put}>
      <Picks name="What is it?" list={KINDS} chosen={kind} onChoose={(k) => { choose(k); tell(''); }} />
      <div className="fields">
        {date('day', kind === 'less' ? 'From' : 'Day')}
        {kind === 'less' && <>
          {date('last', 'Until')}
          <Field name="How much can you do?"><select name="percent" defaultValue="0"><option value="0">Nothing</option><option value="25">A little</option><option value="50">Half of it</option><option value="75">Most of it</option></select></Field>
          <Field name="And after that?"><select name="ease" defaultValue="0"><option value="0">Back to normal at once</option><option value="1">One lighter day</option><option value="2">Two lighter days</option><option value="4">Four lighter days</option></select></Field>
        </>}
        {kind === 'away' && <><Field name="From"><input name="from" type="time" required /></Field><Field name="Until"><input name="to" type="time" required /></Field></>}
        {kind === 'longer' && <Field name="How much longer?"><select name="minutes" defaultValue="30">{[30, 60, 90].map((m) => <option key={m} value={m}>{mins(m)}</option>)}</select></Field>}
      </div>
      {problem}
      <div className="actions"><Button look="main" type="submit" disabled={busy}>Plan around it</Button>{leave}</div>
    </form>
  );
}
