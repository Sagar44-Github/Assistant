import type { Visit } from '@app/ui/stage';
import { type RefObject, useEffect, useRef } from 'react';

type Spot = { id: string; /** The place of the thing beside its words, in pixels from the top of what scrolls */ x: number; y: number; data: DOMStringMap };
type Rest = { read(): number; box: { x: number; w: number; h: number } };
/** Real things on a wall, each one exactly beside its words (`data-key`). When a line grows or goes, or `key` changes, they are measured again. */
export function useBoard(board: RefObject<HTMLElement | null>, key: string, onVisit: (v: Visit | null) => void, make: (rows: Spot[], rest: Rest) => Visit, spot = (r: DOMRect) => [r.left + 66, r.top + 30] as const) {
  const now = useRef({ make, spot });
  useEffect(() => { now.current = { make, spot }; });
  useEffect(() => {
    const foot = board.current!.parentElement!, hang = () => {
      const o = foot.getBoundingClientRect(), wide = innerWidth >= 600;
      onVisit(now.current.make([...foot.querySelectorAll<HTMLElement>('[data-key]')].map((li) => { const [x, y] = now.current.spot(li.getBoundingClientRect()); return { id: li.dataset['key']!, x, y: y + foot.scrollTop, data: li.dataset }; }), { read: () => foot.scrollTop, box: { x: wide ? o.left : 0, w: wide ? o.width : innerWidth, h: foot.scrollHeight + o.top } }));
    }, watch = new ResizeObserver(hang), turned = new MutationObserver(hang);
    watch.observe(board.current!); watch.observe(foot); turned.observe(board.current!, { subtree: true, attributeFilter: ['data-on', 'data-bad'] });
    return () => { watch.disconnect(); turned.disconnect(); };
  }, [board, key, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);
}

/** What sits beside a row of the fuse box (Settings). */
export const fuse = (id: string, fix: 'dial' | 'switch' | 'gauge' | 'lamp' | 'push', on: number | boolean = 0, more: { n?: number; bad?: boolean; red?: boolean } = {}) => ({ 'data-key': id, 'data-fix': fix, 'data-on': Number(on), ...(more.n && { 'data-n': more.n }), ...(more.bad && { 'data-bad': '' }), ...(more.red && { 'data-red': '' }) });
