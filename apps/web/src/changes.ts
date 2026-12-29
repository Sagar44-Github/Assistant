import { type Changed, type Op, Plan } from '@app/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from './api.ts';
import { lastPlan } from './device.ts';
import { type Say, said } from './pages.tsx';
import { sound } from './sound.ts';

const known = Plan.safeParse(lastPlan.read()), KEY = ['plan'];

export function usePlan(signedIn: boolean) {
  const plan = useQuery({ queryKey: KEY, queryFn: api.plan, enabled: signedIn, ...(known.success && { initialData: known.data, initialDataUpdatedAt: 0 }) });
  useEffect(() => { if (signedIn && plan.data) lastPlan.write(plan.data); }, [signedIn, plan.data]);
  return plan;
}

/** The only way the app changes something: one after the other, the new plan comes back, one line says what happened, and there is a way back. */
export function useChange(say: Say) {
  const [question, put] = useState<{ ask: string; answer(yes: boolean): void } | null>(null);
  const q = useQueryClient(), unsure = useRef<{ body: string; key: string }>(null), one = { mutationKey: KEY, scope: { id: 'plan' }, onError: () => void q.invalidateQueries({ queryKey: KEY }) };
  // while more is on its way, its answer would switch lights back on for a moment. The last answer knows everything.
  const take = (c: Changed) => { if (q.isMutating({ mutationKey: KEY }) === 1) q.setQueryData(KEY, c.plan); void q.invalidateQueries({ queryKey: ['me'] }); };
  const back = useMutation({ ...one, mutationFn: api.undo, onSuccess: (c) => { sound('back'); take(c); say(c.summary); } });
  const there = useMutation({
    ...one, mutationFn: ({ ops, key, yes }: { ops: Op[]; key: string; yes?: number }) => api.change(ops, key, yes),
    onMutate: ({ ops }) => { // a tick is seen at once
      const ticks = new Map(ops.flatMap((o) => (o.op === 'entry.done' ? [[o.id, o.done] as const] : [])));
      if (!ticks.size) return;
      sound([...ticks.values()][0] ? 'switch' : 'back');
      void q.cancelQueries({ queryKey: KEY });
      q.setQueryData<Plan>(KEY, (p) => p && { ...p, entries: p.entries.map((e) => ({ ...e, done: ticks.get(e.id) ?? e.done })) });
    },
    onSuccess: (c) => { if ('ask' in c) return; take(c); say(c.summary, ['Undo', () => back.mutate(c.id, { onError: (e) => say(said(e)) })]); },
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
      } catch (e) { if (e instanceof ApiError && e.code === 'OFFLINE') unsure.current = { body, key }; throw e; }
  }
}
export type Send = ReturnType<typeof useChange>['send'];
export type Agree = ReturnType<typeof useChange>['agree'];
