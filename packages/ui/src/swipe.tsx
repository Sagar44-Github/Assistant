import { type ComponentProps, type PointerEvent, useRef } from 'react';
import { ms } from './tokens.ts';

/** What a row does when it is pushed aside or held. Only a short cut: the same must be possible without it. */
export type Swipe = { right?: readonly [words: string, run: () => void]; left?: readonly [words: string, run: () => void]; hold?(): void };
const FAR = 0.34, FAST = 0.55, LEAST = 48; // a third of the row, or a flick (pixels in a millisecond), but never a small slip of the finger

/** While the finger is down, the row is the finger. */
export function Slide({ right, left, hold, children, ...li }: Swipe & ComponentProps<'li'>) {
  const row = useRef<HTMLDivElement>(null), hand = useRef({ on: '' as '' | 'down' | 'slide' | 'held', x: 0, y: 0, last: 0, at: 0, speed: 0, timer: 0, done: false });
  const show = (dx: number, far = false) => { const box = row.current?.parentElement; if (!box) return; box.dataset['go'] = dx > 8 && right ? 'right' : dx < -8 && left ? 'left' : ''; box.toggleAttribute('data-far', far); };
  const rest = () => { if (row.current) { row.current.style.transition = ''; row.current.style.transform = ''; } show(0); };
  const down = (e: PointerEvent) => {
    const h = hand.current; if (e.button) return;
    Object.assign(h, { on: 'down', x: e.clientX, y: e.clientY, last: e.clientX, at: performance.now(), speed: 0, done: false }); clearTimeout(h.timer);
    if (hold) h.timer = window.setTimeout(() => { if (h.on !== 'down') return; h.on = 'held'; h.done = true; navigator.vibrate?.(12); hold(); }, ms['long-press']);
  };
  const move = (e: PointerEvent<HTMLLIElement>) => {
    const h = hand.current, dx = e.clientX - h.x, dy = e.clientY - h.y, now = performance.now(); if (!h.on || h.on === 'held') return;
    if (h.on === 'down') {
      if (Math.hypot(dx, dy) < 9) return;
      clearTimeout(h.timer); if (Math.abs(dy) > Math.abs(dx)) { h.on = ''; return; }
      h.on = 'slide'; h.done = true; e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (now > h.at) h.speed = (e.clientX - h.last) / (now - h.at);
    h.last = e.clientX; h.at = now;
    row.current!.style.transition = 'none'; row.current!.style.transform = `translateX(${(dx > 0 ? right : left) ? dx : dx * 0.2}px)`; // nothing there: it resists
    show(dx, Math.abs(dx) > e.currentTarget.offsetWidth * FAR);
  };
  const up = (e: PointerEvent<HTMLLIElement>) => {
    const h = hand.current, was = h.on; h.on = ''; clearTimeout(h.timer); setTimeout(() => { h.done = false; }, 60); // the click that follows is not meant
    if (was !== 'slide') return;
    const dx = e.clientX - h.x, speed = performance.now() - h.at > 50 ? 0 : h.speed, back = speed * dx < 0 && Math.abs(speed) > 0.2, run = (dx > 0 ? right : left)?.[1];
    if (run && e.type !== 'pointercancel' && !back && (Math.abs(dx) > e.currentTarget.offsetWidth * FAR || (Math.abs(speed) > FAST && Math.abs(dx) > LEAST))) run();
    rest();
  };
  return (
    <li {...li} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => { if (hand.current.on || hand.current.done) e.preventDefault(); }}
      onClickCapture={(e) => { if (hand.current.done) { hand.current.done = false; e.preventDefault(); e.stopPropagation(); } }}>
      <div className="slide" ref={row}>{children}</div>
      {right && <span className="under right" aria-hidden="true">{right[0]}</span>}{left && <span className="under left" aria-hidden="true">{left[0]}</span>}
    </li>
  );
}
