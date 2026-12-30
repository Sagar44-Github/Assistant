import { type Changed, type Letter, names, type Op, Plan } from '@app/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from './api.ts';
import { lastPlan, ticks } from './device.ts';
import { type Say, said } from './pages.tsx';
import { sound } from './sound.ts';

const known = Plan.safeParse(lastPlan.read()), KEY = ['plan'];

// ---------- ticked without a connection (10.5) ----------
/** `late`: a second key, for when its day is over by the time it arrives */
type Tick = { id: string; done: boolean; title: string; key: string; late: string };
export const kept = () => { const l = ticks.read(); return Array.isArray(l) ? l as Tick[] : []; };
/** What the server does not know yet counts here all the same */
const ticked = (p: Plan): Plan => { const l = new Map(kept().map((t) => [t.id, t.done])); return l.size ? { ...p, entries: p.entries.map((e) => ({ ...e, done: l.get(e.id) ?? e.done })) } : p; };
/** Sends them one after the other as soon as somebody answers. `at`: when the plan was last seen. */
export function useTicks(ready: boolean, at: number, say: Say) {
  const q = useQueryClient(), busy = useRef(false);
  useEffect(() => {
    if (!ready || busy.current || !kept().length) return;
    busy.current = true;
    const later = (e: unknown) => !(e instanceof ApiError) || ['OFFLINE', 'UNAUTHENTICATED', 'RATE_LIMITED', 'INTERNAL'].includes(e.code), odd: Tick[] = [];
    void (async () => {
      let sent = 0;
      for (let t = kept()[0]; t; t = kept()[0]) {
        const { id, done, key, late } = t;
        try { await api.change([{ op: 'entry.done', id, done }], key); } catch (e) {
          if (later(e)) throw e;
          if (!done || !(await api.change([{ op: 'entry.late', id }], late).then(() => true, (x: unknown) => { if (later(x)) throw x; return false; }))) odd.push(t);
        }
        ticks.write(kept().slice(1)); sent++;
      }
      const p = await api.plan(), lost = odd.filter((t) => p.entries.find((e) => e.id === t.id)?.done !== t.done); // it may have been ticked somewhere else
      q.setQueryData(KEY, ticked(p));
      say(lost.length ? `Your plan changed while you were offline. Please look at ${names([...new Set(lost.map((t) => t.title))])} again.` : `You are online again. ${sent === 1 ? 'Your tick is' : `Your ${sent} ticks are`} safe now.`);
    })().catch(() => undefined).finally(() => { busy.current = false; });
  }, [ready, at, q, say]);
}

export function usePlan(signedIn: boolean) {
  const plan = useQuery({ queryKey: KEY, queryFn: async () => ticked(await api.plan()), enabled: signedIn, ...(known.success && { initialData: known.data, initialDataUpdatedAt: 0 }) });
  useEffect(() => { if (signedIn && plan.data) lastPlan.write(plan.data); }, [signedIn, plan.data]);
  return plan;
}

/** The only way the app changes something: one after the other, the new plan comes back, one line says what happened, and there is a way back. */
export function useChange(say: Say) {
  const [question, put] = useState<{ ask: string; answer(yes: boolean): void } | null>(null);
  const q = useQueryClient(), unsure = useRef<{ body: string; key: string }>(null), one = { mutationKey: KEY, scope: { id: 'plan' }, onError: () => void q.invalidateQueries({ queryKey: KEY }) };
  // while more is on its way, its answer would switch lights back on for a moment. The last answer knows everything.
  const take = (c: Changed) => { if (q.isMutating({ mutationKey: KEY }) === 1) q.setQueryData(KEY, ticked(c.plan)); void q.invalidateQueries({ queryKey: ['me'] }); };
  const back = useMutation({ ...one, mutationFn: api.undo, onSuccess: (c) => { sound('back'); take(c); for (const k of ['inbox', 'papers', 'folder', 'kept']) void q.invalidateQueries({ queryKey: [k] }); say(c.summary); } });
  const there = useMutation({
    ...one, mutationFn: ({ ops, key, yes }: { ops: Op[]; key: string; yes?: number }) => api.change(ops, key, yes),
    onMutate: ({ ops }) => { // a tick is seen at once
      const ticks = new Map(ops.flatMap((o) => (o.op === 'entry.done' ? [[o.id, o.done] as const] : [])));
      if (!ticks.size) return;
      sound([...ticks.values()][0] ? 'switch' : 'back');
      void q.cancelQueries({ queryKey: KEY });
      q.setQueryData<Plan>(KEY, (p) => p && { ...p, entries: p.entries.map((e) => ({ ...e, done: ticks.get(e.id) ?? e.done })) });
    },
    onSuccess: (c, { ops }) => {
      if ('ask' in c) return;
      take(c);
      if (ops.some((o) => /^(paper|letter|folder\.drop)/.test(o.op))) void q.invalidateQueries({ queryKey: ['papers'] });
      for (const o of ops) if (o.op === 'letter.sort') q.setQueryData<Letter[]>(['inbox'], (all) => all?.map((l) => (l.id === o.id ? { ...l, finds: l.finds.map((f, n) => ({ ...f, state: o.kept.includes(n) ? 'kept' as const : o.gone === 'all' || o.gone.includes(n) ? 'gone' as const : f.state })) } : l)).filter((l) => l.id !== o.id || (o.gone !== 'all' && l.finds.some((f) => f.state === 'open'))));
      say(c.summary, ['Undo', () => back.mutate(c.id, { onError: (e) => say(said(e)) })]);
    },
  });
  return {
    /** Something big waits for a yes. Nothing has changed yet. */
    question,
    /** Fails with an ApiError. When nobody answered, the same change sent again keeps its key, so it can never happen twice. */
    /** False when the user was asked first and said no. */
    send: (...ops: Op[]) => ask(ops),
    /** The user already read what it does, for the plan with this number. If the plan is another one by now, the question comes. */
    agree: (seq: number, ...ops: Op[]) => ask(ops, seq),
  };
  async function ask(ops: Op[], agreed?: number): Promise<boolean> {
      const body = JSON.stringify(ops), key = unsure.current?.body === body ? unsure.current.key : crypto.randomUUID();
      unsure.current = null;
      try {
        for (let yes = agreed; ;) {
          const c = await there.mutateAsync({ ops, key, ...(yes !== undefined && { yes }) });
          if (!('ask' in c)) return true;
          if (!(await new Promise<boolean>((done) => put({ ask: c.ask, answer: (y) => { put(null); done(y); } })))) return false;
          yes = c.seq; // the yes counts for this plan. If it changed in the meantime, the question comes again.
        }
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'OFFLINE')) throw e;
        const [o] = ops, p = q.getQueryData<Plan>(KEY);
        if (o?.op === 'entry.done' && ops.length === 1) { // it may have arrived all the same, so it keeps its key
          ticks.write([...kept(), { id: o.id, done: o.done, title: p?.items.find((i) => i.id === p.entries.find((x) => x.id === o.id)?.itemId)?.title ?? 'Something', key, late: crypto.randomUUID() } satisfies Tick]);
          say(o.done ? 'Ticked off here. I pass it on when you are online again.' : 'Open again here. I pass it on when you are online again.');
          return true;
        }
        unsure.current = { body, key }; throw e;
      }
  }
}
export type Send = ReturnType<typeof useChange>['send'];
export type Agree = ReturnType<typeof useChange>['agree'];
