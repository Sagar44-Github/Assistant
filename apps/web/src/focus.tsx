import { clock, type Fit, fits, mins, type Op, type Plan, untilNext, wall } from '@app/domain';
import { Button, Page, Picks, Row, Sheet } from '@app/ui';
import { useEffect, useRef, useState } from 'react';
import type { Send } from './changes.ts';
import { back, go, remember, stored, useStored } from './device.ts';
import { Choose, type Common, Offline, said } from './pages.tsx';
import { sound } from './sound.ts';
import { LONG } from './today.tsx';

// The focus room (FOC-1): one window, one task, and the time that runs. The clock lives on this phone, so it goes on without a connection and after a reload.

/** `since`: it runs from this moment. `before`: what ran before the last break. In milliseconds. */
type Run = { id: string; since: number | null; before: number; /** There is only so much time: then it rings */ stop?: number };
const read = (s: string | null): Run | null => { try { const r = JSON.parse(s ?? '') as Run; return typeof r.id === 'string' && typeof r.before === 'number' ? r : null; } catch { return null; } };
const keep = (r: Run | null) => remember('focus', r && JSON.stringify(r));
const ran = (r: Run | null, now: number) => (r ? r.before + (r.since ? Math.max(0, now - r.since) : 0) : 0), whole = (ms: number) => Math.round(ms / 60_000);
/** Somebody forgot to stop it. That is no working time. */
const LONGEST = 6 * 3_600_000;
export const useRunning = () => read(useStored('focus'));
/** Starts it, and what ran before for something else is written down. */
export function begin(id: string, send: Send, gap?: number) {
  const was = read(stored('focus')), min = whole(ran(was, Date.now()));
  const stop = gap ? { stop: (was?.id === id ? ran(was, Date.now()) : 0) + gap * 60_000 } : {};
  if (was?.id !== id) { keep({ id, since: Date.now(), before: 0, ...stop }); if (was && min && min * 60_000 < LONGEST) void send({ op: 'item.spent', id: was.id, minutes: min }).catch(() => {}); } else if (!was.since || gap) keep({ ...was, before: ran(was, Date.now()), since: Date.now(), ...stop });
  go(`/focus/${id}`);
}
export function Focus({ plan, id, tz, send, say, onHole }: Common & { plan: Plan; id: string; tz: string; send: Send }) {
  const found = useRunning(), run = found?.id === id ? found : null, i = plan.items.find((x) => x.id === id), e = plan.entries.find((x) => x.itemId === id && x.day === plan.day && !x.done), [now, tick] = useState(() => Date.now()), [busy, wait] = useState(false), [asks, ask] = useState<number | null>(null), [over, end] = useState(false), rang = useRef(false);
  const ms = ran(run, now), min = whole(ms), all = (e?.minutes ?? i?.left ?? 0) * 60_000, goal = Math.min(all, run?.stop ?? all), late = goal > 0 && ms >= goal, awake = useStored('awake') === 'yes', going = !!run?.since;
  useEffect(() => { if (!going) return; const t = setInterval(() => { if (!document.hidden) tick(Date.now()); }, 1000), seen = () => tick(Date.now()); document.addEventListener('visibilitychange', seen); return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); }; }, [going]);
  useEffect(() => { if (late && going && !rang.current) { rang.current = true; sound('bell'); } }, [late, going]);
  // The screen stays on, only when the user wants it and only while the time runs
  useEffect(() => {
    if (!awake || !going || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined, gone = false;
    const hold = () => { if (!document.hidden) navigator.wakeLock.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {}); };
    hold(); document.addEventListener('visibilitychange', hold);
    return () => { gone = true; document.removeEventListener('visibilitychange', hold); void lock?.release(); };
  }, [awake, going]);

  const up = <Button className="up" onClick={back}>Back</Button>;
  if (!i || i.type !== 'work') return <Page onHole={onHole} head={<>{up}<h1>This is gone</h1><p className="small">It is done, or it was deleted.</p></>} />;
  /** Writes down the time, and what else happened. Without a yes from the server the clock stays as it is. */
  const leave = (more: Op[], then: () => void) => {
    const spent: Op[] = min && ms < LONGEST ? [{ op: 'item.spent', id, minutes: min }] : [], ops = [...spent, ...more];
    if (ms >= LONGEST) say(`It ran for ${mins(min)}. That was hardly work, so I did not write it down.`);
    if (!ops.length) { keep(null); return then(); }
    wait(true); void send(...ops).then((ok) => { if (ok) { keep(null); then(); } }).catch((x) => say(said(x))).finally(() => wait(false));
  };
  const last = !e || (i.left ?? 0) <= e.minutes, whole5 = Math.max(5, Math.round((i.spent + min) / 5) * 5);
  const done = () => leave([e ? { op: 'entry.done', id: e.id, done: true } : { op: 'item.progress', id, percent: 100 }], () => { end(true); if (last && ms < LONGEST && i.spent + min >= 3) ask(whole5); });
  const show = `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`, until = going && goal > ms ? clock(wall(new Date(now + goal - ms), tz).minute) : '';
  return (
    <>
      <Page look="bare" onHole={onHole} head={<>{up}<h1>{i.title}</h1>{!over && <p className="small">{e ? `${mins(e.minutes)}${e.parts > 1 ? `, part ${e.part} of ${e.parts}` : ''}` : i.left ? `${mins(i.left)} to go` : 'It is done'}</p>}<Offline /></>}>
        {over || !i.left ? <><p className="lamp">Done, the light is off.</p><div className="actions"><Button look="main" onClick={() => go('/today', true)}>To the building</Button></div></>
          : <div className="focus"><p className={late ? 'clock lamp' : 'clock'} role="timer" aria-label={`${mins(min)} so far`}>{show}</p>
            <p className="small">{!run ? 'The time is not running.' : !going ? 'A break. The time stands still.' : late ? (goal < all ? 'Your time is over. Tap "Stop for now", and say how far it is.' : `The ${mins(goal / 60_000)} are over. Is it done?`) : until ? `Until ${until}` : ''}</p>
            <div className="actions"><Button look="main" disabled={busy} onClick={done}>{last ? 'Done, light off' : 'This part is done'}</Button><Button look="other" disabled={busy} onClick={() => { const at = Date.now(); tick(at); if (run && going) keep({ ...run, since: null, before: ran(run, at) }); else begin(id, send); }}>{!run ? 'Begin' : going ? 'Break' : 'Go on'}</Button>{run && <Button disabled={busy} onClick={() => leave([], () => { go(`/items/${id}`, true); if (min) say(`${mins(min)} are written down. How far is it now?`); })}>Stop for now</Button>}
              {'wakeLock' in navigator && <Button aria-pressed={awake} onClick={() => remember('awake', awake ? null : 'yes')}>{awake ? 'The screen stays on' : 'Keep the screen on'}</Button>}</div></div>}
      </Page>
      <Sheet title="How long did all of it take?" open={asks !== null} onClose={() => ask(null)}>{asks !== null && <><p>You were in this room for {mins(asks)}{i.spent > min ? ' altogether' : ''}. If you also worked on it somewhere else, tell me the whole time. My next guesses learn from it.</p>
        <Choose list={[...new Set([...LONG, asks])].filter((m) => m >= asks).sort((a, b) => a - b).slice(0, 8).map((m) => [String(m), mins(m), m === asks ? 'only here' : ''])} chosen={String(asks)} onChoose={(m) => { ask(null); void send({ op: 'item.took', id, minutes: Number(m) }).catch((x) => say(said(x))); }} /></>}</Sheet>
    </>
  );
}

// ---------- "I have 20 minutes" (FOC-2) ----------
const GAPS = [10, 20, 30, 45, 60, 90], HOW: Record<Fit['how'], string> = { whole: 'All of it, today', bit: 'A piece of it', early: 'Not today yet, you take it early', goal: 'A little of it' };
export function Gap({ plan, open, send, say, onOpen, onClose }: Pick<Common, 'say'> & { plan: Plan; open: boolean; send: Send; onOpen(id: string): void; onClose(): void }) {
  const [now] = useState(() => Date.now()), next = untilNext(plan, now), [gap, set] = useState(next?.minutes ?? 20), l = fits(plan, gap);
  const take = (f: Fit) => { onClose(); if (f.how === 'goal') return onOpen(f.item.id); if (f.how !== 'early') return begin(f.item.id, send, gap); void send({ op: 'entry.move', id: f.entry.id, day: plan.day }).then((ok) => { if (ok) begin(f.item.id, send, gap); }).catch((x) => say(said(x))); };
  return (
    <Sheet title="How much time do you have?" open={open} onClose={onClose}>
      <Picks name="How much time" list={[...new Set([...GAPS, gap, ...(next ? [next.minutes] : [])])].sort((a, b) => a - b).map((m) => [String(m), m === next?.minutes ? `${mins(m)}, until ${next.title}` : mins(m)] as const)} chosen={String(gap)} onChoose={(m) => set(Number(m))} />
      {l.length ? <ul className="list">{l.map((f) => <Row key={f.entry.id} name={f.item.title} note={`${mins(f.minutes)}. ${HOW[f.how]}`} onOpen={() => take(f)} />)}</ul> : <p>Nothing in your plan fits into that. The time is yours.</p>}
      <Button data-first="" onClick={onClose}>Not now</Button>
    </Sheet>
  );
}
