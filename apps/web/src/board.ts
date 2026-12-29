import type { Visit } from '@app/ui/stage';
import { type RefObject, useEffect, useRef } from 'react';

type Spot = { id: string; /** The place of the thing beside its words, in pixels from the top of what scrolls */ x: number; y: number; data: DOMStringMap };
type Rest = { read(): number; box: { x: number; w: number; h: number } };
/** Real things on a wall, each one exactly beside its words (`data-key`). When a line grows or goes, or `key` changes, they are measured again. */
export function useBoard(board: RefObject<HTMLElement | null>, key: string, onVisit: (v: Visit | null) => void, make: (rows: Spot[], rest: Rest) => Visit) {
  const now = useRef(make);
  useEffect(() => { now.current = make; });
  useEffect(() => {
    const foot = board.current!.parentElement!, hang = () => {
      const o = foot.getBoundingClientRect(), wide = innerWidth >= 600;
      onVisit(now.current([...foot.querySelectorAll<HTMLElement>('[data-key]')].map((li) => { const r = li.getBoundingClientRect(); return { id: li.dataset['key']!, x: r.left + 66, y: r.top + foot.scrollTop + 30, data: li.dataset }; }), { read: () => foot.scrollTop, box: { x: wide ? o.left : 0, w: wide ? o.width : innerWidth, h: foot.scrollHeight + o.top } }));
    }, watch = new ResizeObserver(hang);
    watch.observe(board.current!); watch.observe(foot);
    return () => watch.disconnect();
  }, [board, key, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);
}
