import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Icon, type IconName } from './icon.tsx';
import { Slide, type Swipe } from './swipe.tsx';
import { ms } from './tokens.ts';

/** `main`: one for each view. It says what happens. */
export const Button = ({ look = 'link', className = '', ...rest }: { look?: 'main' | 'other' | 'danger' | 'link' } & ComponentProps<'button'>) => <button type="button" {...rest} className={`button ${look} ${className}`} />;

/** The tick. Up is lit, down is done. */
export const LightSwitch = ({ name, done, onChange }: { name: string; done: boolean; onChange(done: boolean): void }) => (
  <button type="button" className="switch" role="switch" aria-checked={done} aria-label={`${name}: done`} onClick={() => onChange(!done)}><i /></button>
);

type RowProps = { name: string; note?: ReactNode; tone?: 'alarm' | 'lamp'; done?: boolean; current?: boolean; /** Makes the whole row a switch that is on or off. */ on?: boolean; disabled?: boolean; /** What stands beside it in the picture, see useBoard */ mark?: Record<`data-${string}`, string | number>; onOpen?(): void; onDone?(done: boolean): void; swipe?: Swipe; /** Opens below the row. */ children?: ReactNode };
export function Row({ name, note, tone, done = false, current, on, disabled, mark, onOpen, onDone, swipe, children }: RowProps) {
  const words = <><b>{name}</b>{note !== undefined && <span className={tone}>{note}</span>}</>;
  return (
    <Slide {...swipe} {...mark} className={done ? 'is-done' : undefined} aria-current={current || undefined}>
      <div className={onDone ? 'with-switch' : undefined}>
        {onDone && <LightSwitch name={name} done={done} onChange={onDone} />}
        {onOpen ? <button type="button" className="name" disabled={disabled} onClick={onOpen} {...(on === undefined ? {} : { role: 'switch', 'aria-checked': on })}>{words}</button> : <div className="name">{words}</div>}
      </div>
      {children}
    </Slide>
  );
}

/** How far something is, in five steps. */
export const Steps = ({ percent, onChoose }: { percent: number; onChoose(percent: number): void }) => (
  <div className="steps" role="group" aria-label="How much of it is done?">{[0, 25, 50, 75, 100].map((s) => <button key={s} type="button" className={percent >= s - 2 ? 'on' : undefined} aria-pressed={Math.abs(percent - s) < 3} onClick={() => onChoose(s)}>{s === 0 ? 'Start' : s === 100 ? 'Done' : `${s} %`}</button>)}</div>
);

/** One fact, and the way to change it, right where it stands. */
export const Fact = ({ name, value, note, lamp, onOpen }: { name: string; value: string; note?: string | undefined; lamp?: boolean; /** Left out: it is only to read */ onOpen?(): void }) => <li><button type="button" disabled={!onOpen} onClick={onOpen}><span>{name}</span><b>{value}</b>{note && <span className={lamp ? 'lamp' : undefined}>{note}</span>}</button></li>;

/** One sheet for every question. Esc, the back button, or a tap outside always means: nothing happens. `data-first` on a part gives it the focus (autoFocus comes too early for a dialog). */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!open) return box.current?.close(); box.current?.showModal(); box.current?.querySelector<HTMLElement>('[data-first]')?.focus(); }, [open]);
  return (
    <dialog ref={box} className="sheet" aria-label={title} onClose={() => { if (open) onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      {open && <div className="sheet-in"><h2>{title}</h2>{children}</div>}
    </dialog>
  );
}

export type Message = { id: number; text: string; /** Mostly the way back: ['Undo', undo]. */ action?: readonly [name: string, run: () => void]; /** Waits for an answer. */ stay?: boolean };
/** One line after every change, with the way back. */
export function Toast({ message, onGone }: { message: Message | null; onGone(): void }) {
  const [words, setWords] = useState(message), [held, hold] = useState(false), gone = useRef(onGone);
  if (message && message !== words) setWords(message); // the words stay while the line fades out
  useEffect(() => { gone.current = onGone; });
  useEffect(() => {
    if (!message || message.stay || held) return; // nobody has to hurry while the finger, the mouse or the focus is on it
    const t = setTimeout(() => gone.current(), message.action ? ms['undo-shown'] : ms['message-shown']);
    return () => clearTimeout(t);
  }, [message, held]);
  return <div className={`toast ${message ? 'up' : ''}`} role="status" onPointerEnter={() => hold(true)} onPointerLeave={() => hold(false)} onFocus={() => hold(true)} onBlur={() => hold(false)}><span>{words?.text}</span>{words?.action && <Button onClick={() => { hold(false); onGone(); words.action![1](); }}>{words.action[0]}</Button>}</div>;
}

export type Place = { href: string; name: string; icon: IconName; /** So many wait there */ count?: number };
/** The mail slot sits in the middle, because throwing something in is what happens most. `more`: the places behind the last sign. */
export function Bar({ places, more, current, onThrow }: { places: Place[]; more: Place[]; current: string; onThrow(): void }) {
  const box = useRef<HTMLDivElement>(null), id = useId(), link = (p: Place) => <a key={p.href} href={p.href} aria-current={p.href === current ? 'page' : undefined}><Icon name={p.icon} /><span>{p.name}{!!p.count && <b className="count">{p.count}</b>}</span></a>, wait = more.reduce((n, p) => n + (p.count ?? 0), 0), middle = Math.ceil(places.length / 2);
  return (
    <nav className="bar" aria-label="Pages">
      {places.slice(0, middle).map(link)}<button type="button" className="slot" onClick={onThrow}><Icon name="slot" /><span>Throw in</span></button>{places.slice(middle).map(link)}
      <button type="button" popoverTarget={id} aria-current={more.some((p) => p.href === current) || undefined}><Icon name="more" /><span>More{wait > 0 && <b className="count"><span className="unseen">, waiting: </span>{wait}</b>}</span></button>
      <div ref={box} id={id} popover="auto" className="more" onClick={() => box.current?.hidePopover()}>{more.map(link)}</div>
    </nav>
  );
}

/** One question of a form: the words above, the field of the phone below. */
export const Field = ({ name, children }: { name: string; children: ReactNode }) => <label className="field"><span>{name}</span>{children}</label>;
/** One of a few, all of them visible. */
export function Picks<T extends string>({ name, list, chosen, onChoose }: { name: string; list: readonly (readonly [NoInfer<T>, string])[]; chosen: T; onChoose(v: T): void }) {
  const group = useId();
  return <fieldset className="picks"><legend className="unseen">{name}</legend>{list.map(([v, words]) => <label key={v}><input type="radio" className="unseen" name={group} checked={v === chosen} onChange={() => onChoose(v)} /><span>{words}</span></label>)}</fieldset>;
}

export type Hole = { x: number; y: number; w: number; h: number };
/** Words above, the free place for the picture, and below what you can do. `words`: a page without a picture. `scene`: the picture gets more than the list. */
export function Page({ head, inside, below, children, look = '', onHole }: { head: ReactNode; /** Words that belong into the picture */ inside?: ReactNode; /** Right under the picture */ below?: ReactNode; children?: ReactNode; /** 'board': the words scroll together with the picture behind them */ look?: 'bare' | 'words' | 'scene' | 'board' | 'talk' | ''; onHole?(hole: Hole): void }) {
  const hole = useRef<HTMLDivElement>(null), foot = useRef<HTMLDivElement>(null), tell = useRef(onHole);
  useEffect(() => { tell.current = onHole; });
  useEffect(() => {
    const measure = () => {
      if (!foot.current || !hole.current) return; // the page is just being left
      const r = (look === 'board' ? foot : hole).current!.getBoundingClientRect();
      document.documentElement.style.setProperty('--foot', look === 'words' || look === 'board' ? '0px' : `${foot.current.offsetHeight}px`);
      if (look !== 'words') tell.current?.({ x: r.left, y: r.top, w: r.width, h: r.height });
    };
    const watch = new ResizeObserver(measure);
    watch.observe(hole.current!); watch.observe(foot.current!); addEventListener('resize', measure);
    return () => { watch.disconnect(); removeEventListener('resize', measure); };
  }, [look]);
  return <main className={`page ${look}`} tabIndex={-1}><div className="head">{head}</div><div className="hole" ref={hole}>{inside}</div>{below && <div className="below">{below}</div>}<div className="foot" ref={foot}>{children}</div></main>;
}
