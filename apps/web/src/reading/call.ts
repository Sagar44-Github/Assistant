export type Tell = { id: number } & ({ ok: true; value: unknown } | { ok: false; why: string } | { share: number });

type Wait = { yes(v: unknown): void; no(e: Error): void; tell: ((share: number) => void) | undefined; timer: number };
/** Talks to a worker. It is only started when it is needed, and goes away after a while, because it holds a lot of memory. */
export function caller<Ask extends object>(make: () => Worker, rest = 60_000) {
  let worker: Worker | null = null, next = 0, idle = 0; const open = new Map<number, Wait>();
  const stop = () => { worker?.terminate(); worker = null; for (const w of open.values()) { clearTimeout(w.timer); w.no(new Error('stopped')); } open.clear(); };
  return <T>(a: Ask, tell?: (share: number) => void, send: Transferable[] = [], time = 90_000): Promise<T> => {
    clearTimeout(idle);
    if (!worker) {
      worker = make(); worker.onerror = stop;
      worker.onmessage = ({ data }: MessageEvent<Tell>) => {
        const w = open.get(data.id); if (!w) return;
        if ('share' in data) { w.tell?.(data.share); return; }
        clearTimeout(w.timer); open.delete(data.id); if (data.ok) w.yes(data.value); else w.no(new Error(data.why));
        if (!open.size) idle = window.setTimeout(stop, rest);
      };
    }
    const id = ++next, here = worker;
    return new Promise<T>((yes, no) => { open.set(id, { yes: yes as Wait['yes'], no, tell, timer: window.setTimeout(stop, time) }); here.postMessage({ id, a }, send); });
  };
}
/** The other side, in the worker. One after the other, two at once would not fit into the memory. */
export function answering<Ask>(f: (a: Ask, tell: (share: number) => void) => Promise<unknown>) {
  let last: Promise<unknown> = Promise.resolve(); const say = (t: Tell) => { postMessage(t); };
  addEventListener('message', ({ data: { id, a } }: MessageEvent<{ id: number; a: Ask }>) => {
    last = last.then(async () => { say({ id, ok: true, value: await f(a, (share) => say({ id, share })) }); }).catch((e: unknown) => { say({ id, ok: false, why: e instanceof Error ? e.name : 'Error' }); });
  });
}
