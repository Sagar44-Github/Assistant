import { addDays, changeWords, type DayChange, mins, type Plan } from '@app/domain';
import { Button, Field, Picks, Row, Sheet } from '@app/ui';
import { type FormEvent, useState } from 'react';
import type { Send } from './changes.ts';
import { said } from './pages.tsx';

// Life changed: less time, away, or a longer day. The app plans around it and never asks why.
const KINDS = [['less', 'Less time'], ['away', 'Away for some hours'], ['longer', 'A longer day']] as const;
type Props = { plan: Plan; send: Send; onClose(): void };
export const Life = ({ open, ...rest }: Props & { open: boolean }) => <Sheet title="Something changed?" open={open} onClose={rest.onClose}><Slip {...rest} /></Sheet>;

function Slip({ plan, send, onClose }: Props) {
  const [kind, choose] = useState<Exclude<DayChange['kind'], 'over'>>('less'), [wrong, tell] = useState(''), [busy, wait] = useState(false), today = plan.day;
  const go = async (op: Parameters<Send>[0]) => { wait(true); tell(''); try { if (await send(op)) return onClose(); } catch (e) { tell(said(e)); } wait(false); };
  const put = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? ''), day = v('day');
    void go({ op: 'day.change', change: kind === 'less' ? { kind, from: day, to: v('last') < day ? day : v('last'), percent: +v('percent'), ease: +v('ease') } : kind === 'away' ? { kind, day, from: v('from'), to: v('to') } : { kind, day, minutes: +v('minutes') } });
  };
  const date = (name: string, label: string) => <Field name={label}><input name={name} type="date" required min={today} max={addDays(today, 730)} defaultValue={today} /></Field>;
  return (
    <form className="form" onSubmit={put}>
      {plan.changes.length > 0 && <ul className="list">{plan.changes.map((c) => <Row key={c.id} name={changeWords(c.change, today)} note="Tap to take it back" disabled={busy} onOpen={() => void go({ op: 'day.back', id: c.id })} />)}</ul>}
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
      {wrong && <p className="alarm" role="alert">{wrong}</p>}
      <div className="actions"><Button look="main" type="submit" disabled={busy}>Plan around it</Button><Button onClick={onClose}>Leave it</Button></div>
    </form>
  );
}
