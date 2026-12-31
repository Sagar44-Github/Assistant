import { Button } from '@app/ui';
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { go } from './device.ts';

// The first walk through the real app. A lit window lies around the thing it is about, and everything stays usable meanwhile.
// Who walks off to another page is left alone: the tour goes on there, or waits until they are back.

type Stop = { path: string; /** The first one that is on the screen */ at: string; title: string; words: string };
export const STOPS: Stop[] = [
  { path: '/today', at: '.hole', title: 'This house is your day', words: 'Whatever you have to do today gets a room with light, and somebody in it who works on it. When it is done, they switch off the light and go home.' },
  { path: '/today', at: '.foot', title: 'The same day, in words', words: 'Flip the switch beside a thing when it is done. Push it to the left, and it moves to tomorrow. Touch its name, and you can change everything about it.' },
  { path: '/today', at: '.bar .slot', title: 'Everything begins at the mail slot', words: 'Type, speak, take a photo, drop a PDF or paste a message. I read it and show you what I found. Only after your yes it is in the plan.' },
  { path: '/week', at: '.hole', title: 'Your week is a street', words: 'One house for each day. Pull something over to another house, and I plan the rest around it. What does not fit, I tell you honestly.' },
  { path: '/chat', at: '.say', title: 'Or just say it', words: 'Try “I am ill today” or “Move the report to Friday”. Whatever I change, you see it in one line, and you can take it back.' },
  { path: '/chat', at: '.bar [popovertarget]', title: 'The rest is behind this sign', words: 'Your Inbox, your routine, what comes first, and Settings. There you can also start this tour again.' },
];

const EDGE = 12, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(v, Math.max(a, b)));
type Place = { frame: CSSProperties | null; card: CSSProperties };

/** The window goes around the thing. The card goes where there is room: under it, over it, or into its lower part. */
function place(stop: Stop, card: HTMLElement): Place {
  const e = [...document.querySelectorAll<HTMLElement>(stop.at)].find((x) => x.offsetWidth), w = innerWidth, bar = document.querySelector('.bar')?.getBoundingClientRect(), h = bar && bar.top > innerHeight / 2 ? bar.top : innerHeight, W = card.offsetWidth, H = card.offsetHeight;
  if (!e) return { frame: null, card: { left: (w - W) / 2, top: h - H - EDGE } };
  const b = e.getBoundingClientRect(), l = clamp(b.left - 6, 4, w), t = clamp(b.top - 6, 4, innerHeight), r = clamp(b.right + 6, l, w - 4), u = clamp(b.bottom + 6, t, innerHeight - 4);
  const top = u + EDGE + H <= h - EDGE ? u + EDGE : t - EDGE - H >= EDGE ? t - EDGE - H : clamp(u - H - EDGE, EDGE, h - H - EDGE);
  return { frame: { left: l, top: t, width: r - l, height: u - t }, card: { left: clamp((l + r - W) / 2, EDGE, w - W - EDGE), top } };
}

export function Tour({ at, onStep, onEnd }: { at: number; onStep(n: number): void; onEnd(finished: boolean): void }) {
  const stop = STOPS[at]!, last = at === STOPS.length - 1, card = useRef<HTMLElement>(null), end = useRef(onEnd), [spot, put] = useState<Place | null>(null);
  const to = (n: number) => { onStep(n); go(STOPS[n]!.path); };
  useEffect(() => { end.current = onEnd; });
  // It follows the thing when the page moves, scrolls or changes its size
  useLayoutEffect(() => {
    let asked = 0;
    const measure = () => { asked = 0; if (card.current) put(place(stop, card.current)); }, soon = () => { asked ||= requestAnimationFrame(measure); }, watch = new ResizeObserver(soon), moves = ['animationend', 'transitionend', 'scroll'] as const;
    measure();
    for (const e of document.querySelectorAll(`${stop.at}, .head, .foot`)) watch.observe(e);
    addEventListener('resize', soon); for (const m of moves) document.addEventListener(m, soon, true);
    return () => { cancelAnimationFrame(asked); watch.disconnect(); removeEventListener('resize', soon); for (const m of moves) document.removeEventListener(m, soon, true); };
  }, [stop]);
  // The keys and the screen reader go along. Esc ends it, but first it closes what lies on top.
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, [at]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open], :popover-open')) end.current(false); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return (
    <>
      <div className="tour-window" aria-hidden="true" hidden={!spot?.frame} style={spot?.frame ?? undefined} />
      <section ref={card} className="tour" role="dialog" aria-label={`Tour, ${at + 1} of ${STOPS.length}: ${stop.title}`} tabIndex={-1} style={spot?.card ?? { visibility: 'hidden' }}>
        <h2>{stop.title}</h2>
        <p>{stop.words}</p>
        <div className="six" aria-hidden="true">{STOPS.map((s, i) => <i key={s.title} className={`${i <= at ? 'on' : ''} ${i === at ? 'me' : ''}`} />)}</div>
        <div className="actions">
          <Button look="main" onClick={() => (last ? end.current(true) : to(at + 1))}>{last ? 'Finish' : at ? 'Next' : 'Show me around'}</Button>
          {at > 0 && <Button onClick={() => to(at - 1)}>Previous</Button>}
          {!last && <Button className="skip" onClick={() => end.current(false)}>Skip</Button>}
        </div>
      </section>
    </>
  );
}
