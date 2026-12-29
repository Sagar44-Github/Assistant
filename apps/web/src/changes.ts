import { type Changed, type Op, Plan } from '@app/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { ApiError, api } from './api.ts';
import { lastPlan } from './device.ts';
import { type Say, said } from './pages.tsx';

const known = Plan.safeParse(lastPlan.read()), KEY = ['plan'];

export function usePlan(signedIn: boolean) {
  const plan = useQuery({ queryKey: KEY, queryFn: api.plan, enabled: signedIn, ...(known.success && { initialData: known.data, initialDataUpdatedAt: 0 }) });
  useEffect(() => { if (signedIn && plan.data) lastPlan.write(plan.data); }, [signedIn, plan.data]);
  return plan;
}

/** The only way the app changes something: one after the other, the new plan comes back, one line says what happened, and there is a way back. */
export function useChange(say: Say) {
  const q = useQueryClient(), unsure = useRef<{ body: string; key: string }>(null), one = { mutationKey: KEY, scope: { id: 'plan' }, onError: () => void q.invalidateQueries({ queryKey: KEY }) };
  // while more is on its way, its answer would switch lights back on for a moment. The last answer knows everything.
  const take = (c: Changed) => { if (q.isMutating({ mutationKey: KEY }) === 1) q.setQueryData(KEY, c.plan); void q.invalidateQueries({ queryKey: ['me'] }); };
  const back = useMutation({ ...one, mutationFn: api.undo, onSuccess: (c) => { take(c); say(c.summary); } });
  const there = useMutation({
    ...one, mutationFn: ({ ops, key }: { ops: Op[]; key: string }) => api.change(ops, key),
    onMutate: ({ ops }) => { // a tick is seen at once
      const ticks = new Map(ops.flatMap((o) => (o.op === 'entry.done' ? [[o.id, o.done] as const] : [])));
      if (!ticks.size) return;
      void q.cancelQueries({ queryKey: KEY });
      q.setQueryData<Plan>(KEY, (p) => p && { ...p, entries: p.entries.map((e) => ({ ...e, done: ticks.get(e.id) ?? e.done })) });
    },
    onSuccess: (c) => { take(c); say(c.summary, ['Undo', () => back.mutate(c.id, { onError: (e) => say(said(e)) })]); },
  });
  return {
    busy: there.isPending,
    /** Fails with an ApiError. When nobody answered, the same change sent again keeps its key, so it can never happen twice. */
    async send(...ops: Op[]) {
      const body = JSON.stringify(ops), key = unsure.current?.body === body ? unsure.current.key : crypto.randomUUID();
      unsure.current = null;
      try { await there.mutateAsync({ ops, key }); } catch (e) { if (e instanceof ApiError && e.code === 'OFFLINE') unsure.current = { body, key }; throw e; }
    },
  };
}
export type Send = ReturnType<typeof useChange>['send'];
