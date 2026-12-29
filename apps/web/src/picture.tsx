import type { Building, Day, Sill } from '@app/ui/stage';
import type { Hole } from '@app/ui';
import { useEffect, useRef, useState } from 'react';

type Props = { day: Day; sill: Sill | null; onCord(dy: number | null): void; hole: Hole | null; effects: 'full' | 'light'; hidden: boolean; onTap(id: string): void; onImpossible(): void };

/** The building behind the words. It is loaded after them and may fail: then the words are enough. */
export function Picture({ day, sill, hole, effects, hidden, onTap, onCord, onImpossible }: Props) {
  const host = useRef<HTMLDivElement>(null), building = useRef<Building>(null), [ready, setReady] = useState(false), [round, setRound] = useState(0);
  const now = useRef({ day, sill, hole, effects, hidden, onTap, onCord, onImpossible });
  useEffect(() => { now.current = { day, sill, hole, effects, hidden, onTap, onCord, onImpossible }; });
  useEffect(() => {
    let gone = false;
    if (round > 2) return now.current.onImpossible(); // the graphics chip gave up three times
    import('@app/ui/stage').then(({ createBuilding }) => {
      if (gone) return;
      const b = createBuilding(host.current!, { effects: now.current.effects, onTap: (id) => now.current.onTap(id), onCord: (dy) => now.current.onCord(dy), onReady: () => setReady(true), onLost: () => setRound((n) => n + 1) });
      building.current = b;
      if (now.current.hole) b.place(now.current.hole);
      if (now.current.hidden) b.pause(true);
      if (now.current.sill) b.window(now.current.sill).catch(() => { if (!gone) now.current.onImpossible(); });
      return b.show(now.current.day);
    }).catch(() => { if (!gone) now.current.onImpossible(); });
    return () => { gone = true; building.current?.stop(); building.current = null; setReady(false); };
  }, [round]);
  useEffect(() => { if (hole) building.current?.place(hole); }, [hole]);
  useEffect(() => { void building.current?.show(day); }, [day]);
  useEffect(() => { void building.current?.window(sill); }, [sill]);
  useEffect(() => { building.current?.effects(effects); }, [effects]);
  useEffect(() => { building.current?.pause(hidden); }, [hidden]);
  return <div ref={host} className={`picture ${ready && !hidden ? 'ready' : ''}`} aria-hidden="true" />;
}
