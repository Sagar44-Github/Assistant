import { area, type Plan } from '@app/domain';
import { Button, Field, Page, Row, Sheet } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import type { Send } from './changes.ts';
import { Write } from './one.tsx';
import { type Common, Offline, said } from './pages.tsx';
import { sound } from './sound.ts';

const LAND = 180; // the time of the CSS transition of a line
type Props = Common & { plan: Plan; send: Send; /** The letters stand exactly where the words are */ onVisit(v: Visit | null): void };

/** The letter board (PRI-1). A line is dragged, moved with the arrow keys, or with its own sheet. */
export function Priorities({ plan, send, say, onHole, onVisit }: Props) {
  const list = useRef<HTMLOListElement>(null), hand = useRef({ name: '', y: 0, moved: false });
  const [mine, put] = useState<{ plan: Plan; areas: string[] } | null>(null), [drag, hold] = useState<{ name: string; to: number; up: boolean } | null>(null), [line, ask] = useState<string | null>(null), [form, write] = useState<'add' | 'name' | 'off' | null>(null);
  const areas = mine?.plan === plan ? mine.areas : plan.areas, last = areas.length - 1, from = drag ? areas.indexOf(drag.name) : -1, at = line === null ? -1 : areas.indexOf(line), many = plan.items.filter((i) => i.area === line && i.left !== 0).length, others = areas.filter((a) => a !== line);
  const close = () => { ask(null); write(null); };
  const save = (next: string[], renamed?: [string, string]) => {
    close(); sound('letter'); put({ plan, areas: next }); // the new order is seen at once
    void send({ op: 'areas.set', areas: next, ...(renamed && { renamed }) }).then((ok) => { if (!ok) put(null); }).catch((e) => { put(null); say(said(e)); });
  };
  const shift = (name: string, to: number) => { if (to < 0 || to > last || areas[to] === name) return; const l = areas.filter((a) => a !== name); l.splice(to, 0, name); save(l); };
  const wrong = (name: string, was?: string) => (!area.safeParse(name).success ? 'A line has 1 to 22 letters.' : areas.some((a) => a !== was && a.toLowerCase() === name.trim().toLowerCase()) ? 'It is on the board already.' : undefined);

  const key = areas.join('\n');
  useEffect(() => {
    const ol = list.current!, size = getComputedStyle(ol.querySelector('b')!).fontSize;
    onVisit({ at: 'prio', words: key.split('\n'), font: `400 ${size} Barlow, sans-serif`, read: () => {
      if (!ol.isConnected) return null;
      const o = ol.getBoundingClientRect(), rows = [...ol.children] as HTMLElement[], h = rows[0]?.offsetHeight ?? 0;
      return { box: [o.left - 12, o.top - 24, o.width + 24, o.height + 48], rows: rows.map((li) => { const r = li.getBoundingClientRect(); return { id: li.dataset['name']!, x: r.left + 48, y: r.top, h: r.height, up: li.className === 'up' }; }), slots: rows.map((_, i) => ({ x: o.left + 4, y: o.top + i * h, h })) };
    } });
  }, [key, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);

  // while the finger is down, the line is the finger. The others make room.
  const down = (e: PointerEvent, name: string) => { if (!e.button && !drag) hand.current = { name, y: e.clientY, moved: false }; };
  const move = (e: PointerEvent<HTMLLIElement>, name: string) => {
    const h = hand.current, li = e.currentTarget, dy = e.clientY - h.y; if (h.name !== name || (!h.moved && Math.abs(dy) < 7)) return;
    if (!h.moved) { h.moved = true; li.setPointerCapture(e.pointerId); }
    const i = areas.indexOf(name), H = li.offsetHeight, low = -i * H, high = (last - i) * H, there = Math.min(high, Math.max(low, dy)), to = Math.round(i + there / H);
    li.style.transform = `translateY(${there + (dy - there) * 0.2}px)`; // at the ends it resists
    if (drag?.to !== to) { if (drag) sound('tap'); hold({ name, to, up: true }); }
  };
  const drop = (e: PointerEvent) => {
    const h = hand.current; h.name = ''; if (!h.moved || !drag) return;
    const to = e.type === 'pointerup' ? drag.to : from, { name } = drag; hold({ name, to, up: false });
    setTimeout(() => { h.moved = false; hold(null); shift(name, to); }, LAND);
  };
  const place = (i: number) => (!drag ? undefined : i === from ? (drag.up ? undefined : `translateY(${(drag.to - from) * 100}%)`) : i > from && i <= drag.to ? 'translateY(-100%)' : i < from && i >= drag.to ? 'translateY(100%)' : undefined);

  return (
    <>
      <Page look="board" onHole={onHole} head={<><h1>What comes first?</h1><p className="small">Higher ones win when time runs short.</p><Offline /></>}>
        <div className="rank">
          <ol ref={list} className={drag ? 'moving' : undefined}>{areas.map((a, i) => (
            <li key={a} data-name={a} className={drag?.up && drag.name === a ? 'up' : undefined} style={{ transform: place(i) }} onPointerDown={(e) => down(e, a)} onPointerMove={(e) => move(e, a)} onPointerUp={drop} onPointerCancel={drop}>
              <span className="no" aria-hidden="true">{i + 1}</span>
              <button type="button" aria-label={`${a}, ${i + 1} of ${areas.length}`} onClick={() => { if (!hand.current.moved) ask(a); }} onKeyDown={(e) => { const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (by) { e.preventDefault(); shift(a, i + by); } }}><b>{a}</b></button>
            </li>
          ))}</ol>
          <p className="small told">Drag a line up or down, or touch it. Your plan stays as it is. It counts the next time something has to give way.</p>
          {areas.length < 10 && <Button onClick={() => write('add')}>Add a line</Button>}
        </div>
      </Page>
      <Sheet title={line ?? ''} open={line !== null && !form} onClose={close}>
        <p className="small">{many ? `${many === 1 ? '1 open thing belongs' : `${many} open things belong`} to it.` : 'Nothing open belongs to it.'}</p>
        <ul className="list">
          {at > 0 && <Row name="To the top" onOpen={() => shift(line!, 0)} />}
          {at > 1 && <Row name="One up" onOpen={() => shift(line!, at - 1)} />}
          {at < last && <Row name="One down" onOpen={() => shift(line!, at + 1)} />}
          <Row name="Change the name" onOpen={() => write('name')} />
          {last > 0 && <Row name="Take it off the board" onOpen={() => (many ? write('off') : save(others))} />}
        </ul>
        <Button data-first="" onClick={close}>Close</Button>
      </Sheet>
      <Sheet title="What is it called?" open={form === 'name'} onClose={close}><Write onLeave={close} onSave={(f) => { const name = String(f.get('v')).trim(), no = wrong(name, line!); if (no) return no; if (name === line) return close(); save(areas.map((a) => (a === line ? name : a)), [line!, name]); }}><Field name="Name"><input name="v" required maxLength={22} autoComplete="off" enterKeyHint="done" data-first="" defaultValue={line ?? ''} /></Field></Write></Sheet>
      <Sheet title="A new line" open={form === 'add'} onClose={close}><Write onLeave={close} onSave={(f) => { const name = String(f.get('v')).trim(), no = wrong(name); if (no) return no; save([...areas, name]); }}><Field name="What part of your life is it?"><input name="v" required maxLength={22} autoComplete="off" enterKeyHint="done" data-first="" /></Field></Write></Sheet>
      <Sheet title={`Take ${line ?? ''} off the board?`} open={form === 'off'} onClose={close}><p>{many === 1 ? '1 thing belongs' : `${many} things belong`} to it. {many === 1 ? 'It belongs' : 'They belong'} to {others.at(-1)} then.</p><div className="actions"><Button look="main" onClick={() => save(others)}>Take it off</Button><Button data-first="" onClick={close}>Leave it</Button></div></Sheet>
    </>
  );
}
