import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Icon, type IconName } from './icon.tsx';
import { ms } from './tokens.ts';

/** `main`: one for each view. It says what happens. */
export const Button = ({ look = 'link', className = '', ...rest }: { look?: 'main' | 'other' | 'danger' | 'link' } & ComponentProps<'button'>) => <button type="button" {...rest} className={`button ${look} ${className}`} />;

/** The tick. Up is lit, down is done. */
export const LightSwitch = ({ name, done, onChange }: { name: string; done: boolean; onChange(done: boolean): void }) => (
  <button type="button" className="switch" role="switch" aria-checked={done} aria-label={`${name}: done`} onClick={() => onChange(!done)}><i /></button>
);

type RowProps = { name: string; note?: ReactNode; tone?: 'alarm' | 'lamp'; done?: boolean; current?: boolean; /** Makes the whole row a switch that is on or off. */ on?: boolean; disabled?: boolean; onOpen?(): void; onDone?(done: boolean): void };
export function Row({ name, note, tone, done = false, current, on, disabled, onOpen, onDone }: RowProps) {
  const words = <><b>{name}</b>{note !== undefined && <span className={tone}>{note}</span>}</>;
  return (
    <li className={`${onDone ? 'with-switch' : ''} ${done ? 'is-done' : ''}`} aria-current={current || undefined}>
      {onDone && <LightSwitch name={name} done={done} onChange={onDone} />}
      {onOpen ? <button type="button" className="name" disabled={disabled} onClick={onOpen} {...(on === undefined ? {} : { role: 'switch', 'aria-checked': on })}>{words}</button> : <div className="name">{words}</div>}
    </li>
  );
}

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
  const [words, setWords] = useState(message), gone = useRef(onGone);
  if (message && message !== words) setWords(message); // the words stay while the line fades out
  useEffect(() => { gone.current = onGone; });
  useEffect(() => {
    if (!message || message.stay) return;
    const t = setTimeout(() => gone.current(), message.action ? ms['undo-shown'] : ms['message-shown']);
    return () => clearTimeout(t);
  }, [message]);
  return <div className={`toast ${message ? 'up' : ''}`} role="status"><span>{words?.text}</span>{words?.action && <Button onClick={() => { onGone(); words.action![1](); }}>{words.action[0]}</Button>}</div>;
}

export type Place = { href: string; name: string; icon: IconName };
/** The mail slot sits in the middle, because throwing something in is what happens most. */
export function Bar({ places, current, onThrow }: { places: Place[]; current: string; onThrow(): void }) {
  const links = places.map((p) => <a key={p.href} href={p.href} aria-current={p.href === current ? 'page' : undefined}><Icon name={p.icon} /><span>{p.name}</span></a>), middle = Math.ceil(places.length / 2);
  return <nav className="bar" aria-label="Pages">{links.slice(0, middle)}<button type="button" className="slot" onClick={onThrow}><Icon name="slot" /><span>Throw in</span></button>{links.slice(middle)}</nav>;
}

/** One question of a form: the words above, the field of the phone below. */
export const Field = ({ name, children }: { name: string; children: ReactNode }) => <label className="field"><span>{name}</span>{children}</label>;
/** One of a few, all of them visible. */
export function Picks<T extends string>({ name, list, chosen, onChoose }: { name: string; list: readonly (readonly [NoInfer<T>, string])[]; chosen: T; onChoose(v: T): void }) {
  const group = useId();
  return <fieldset className="picks"><legend className="unseen">{name}</legend>{list.map(([v, words]) => <label key={v}><input type="radio" className="unseen" name={group} checked={v === chosen} onChange={() => onChoose(v)} /><span>{words}</span></label>)}</fieldset>;
}

export type Hole = { x: number; y: number; w: number; h: number };
/** Words above, the free place for the picture, and below what you can do. `words`: a page without a picture. */
export function Page({ head, children, look = '', onHole }: { head: ReactNode; children?: ReactNode; look?: 'bare' | 'words' | ''; onHole?(hole: Hole): void }) {
  const hole = useRef<HTMLDivElement>(null), foot = useRef<HTMLDivElement>(null), tell = useRef(onHole);
  useEffect(() => { tell.current = onHole; });
  useEffect(() => {
    const measure = () => {
      const r = hole.current!.getBoundingClientRect();
      document.documentElement.style.setProperty('--foot', look === 'words' ? '0px' : `${foot.current!.offsetHeight}px`);
      tell.current?.({ x: r.left, y: r.top, w: r.width, h: r.height });
    };
    const watch = new ResizeObserver(measure);
    watch.observe(hole.current!); watch.observe(foot.current!); addEventListener('resize', measure);
    return () => { watch.disconnect(); removeEventListener('resize', measure); };
  }, [look]);
  return <main className={`page ${look}`} tabIndex={-1}><div className="head">{head}</div><div className="hole" ref={hole} /><div className="foot" ref={foot}>{children}</div></main>;
}
