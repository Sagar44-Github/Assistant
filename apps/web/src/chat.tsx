import { glance, type Line, type NewLine, type Plan } from '@app/domain';
import { Button, Icon, Page } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api.ts';
import { go, remember, stored } from './device.ts';
import { type Common, Offline, type Say, said } from './pages.tsx';
import { Mic } from './voice.tsx';
import { ThisWasWrong } from './wrong.tsx';

const QUICK = [['I’m unwell today'], ['Going out tonight at 8'], ['Done with …', 'Done with '], ['What’s tomorrow?'], ['This is too much']] as const;
const SLASH = [['/done', 'something is finished'], ['/progress', 'how far you are, such as: report 50'], ['/add', 'something new'], ['/undo', 'take the last change back'], ['/why', 'why it is on its day'], ['/day', 'what a day holds']] as const;
const NONE: Line[] = [];
/** What did not arrive stays on this phone, also when the app is closed. */
const unsent = { read: (): NewLine | null => { try { return JSON.parse(stored('unsent') ?? 'null') as NewLine | null; } catch { return null; } }, write: (l: NewLine | null) => remember('unsent', l && JSON.stringify(l)) };

/** Your flat, with your own building across the street. What is said here changes its lights. */
export function Talk({ plan, onVisit, onHole, say: toast }: Common & { plan: Plan; onVisit(v: Visit | null): void }) {
  const q = useQueryClient(), { data: lines = NONE, isPending } = useQuery({ queryKey: ['chat'], queryFn: api.talk, staleTime: 0 }), [text, write] = useState(''), [failed, fail] = useState(unsent.read), [fresh, arrive] = useState<string | null>(null), log = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null);
  const talk = useMutation({
    // The answer can get lost on the way although it was given. The same id a second time only fetches it.
    mutationFn: (l: NewLine) => api.say(l).catch((e: unknown) => { if (e instanceof ApiError && e.code === 'OFFLINE' && navigator.onLine) return api.say(l); throw e; }),
    onMutate: (l) => { fail(null); unsent.write(l); },
    onSuccess: (all) => { unsent.write(null); arrive(all.at(-1)?.id ?? null); q.setQueryData(['chat'], all); void q.invalidateQueries({ queryKey: ['plan'] }); },
    onError: (e, l) => { fail(l); if (!(e instanceof ApiError && e.code === 'OFFLINE')) toast(said(e)); },
  });
  const busy = talk.isPending, pending = busy ? talk.variables : failed, mine = pending && !lines.some((l) => l.id === pending.id) ? pending : null, last = lines.at(-1), open = lines.findLast((l) => l.picks.length > 0);
  // The newest answer can be called wrong. Whoever took it back first means the one before.
  const doubt = lines.findLast((l, n) => l.who === 'app' && !/^\/?undo\b/i.test(lines[n - 1]?.text ?? ''))?.id;
  const send = (words: string, pick?: NewLine['pick']) => { if (words.trim() && !busy) talk.mutate({ id: crypto.randomUUID(), text: words.trim(), ...(pick && { pick }) }); };
  const submit = (e?: FormEvent) => { e?.preventDefault(); if (!text.trim() || busy) return; send(text); write(''); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }, fill = (s: string) => { write(s); field.current?.focus(); };

  const slash = text.startsWith('/') && !text.includes(' ') ? SLASH.filter(([c]) => c.startsWith(text.toLowerCase())) : [];
  // The rooms of what the open question is about breathe, and after a change you look across the street
  const about = open?.id === last?.id ? open?.items.join() ?? '' : '', ids = plan.entries.filter((e) => e.day === plan.day && !e.done && about.includes(e.itemId)).map((e) => `${e.itemId}/${e.part}`).join(), changed = lines.findLast((l) => l.change)?.change ?? null;
  useEffect(() => { onVisit({ at: 'chat', ids: ids ? ids.split(',') : [], changed }); }, [onVisit, ids, changed]);
  useEffect(() => () => onVisit(null), [onVisit]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); if (document.documentElement.dataset['effects'] === 'off') log.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }); }, [lines, mine?.id, busy, slash.length]);

  return (
    <Page look="talk" onHole={onHole} head={<><h1 className="unseen">Chat</h1><Offline /></>}>
      <div className="log" ref={log} role="log" aria-label="Your talk" aria-busy={busy}>
        {!isPending && !lines.length && <div className="theirs"><p>{glance(plan, Intl.DateTimeFormat().resolvedOptions().timeZone).words} Tell me what is done, what is new, or what changed.</p></div>}
        {lines.map((l) => (l.who === 'me' ? <p key={l.id} className="mine">{l.text}</p> : <Answer key={l.id} line={l} fresh={l.id === fresh} busy={busy} {...(l.id === doubt && { doubt: toast })} onPick={(n, p) => (p.go ? go(p.go) : send(p.label, { id: l.id, n }))} onUndo={() => send('Undo')} />))}
        {mine && <p className="mine">{mine.text}{failed && !busy && <><br /><span className="small alarm">Not sent. </span><Button onClick={() => talk.mutate(failed)}>Try again</Button></>}</p>}
        {busy && <p className="waits small"><i /><i /><i /><span className="unseen">I think about it</span></p>}
      </div>
      {slash.length > 0 ? <div className="slashes" role="group" aria-label="Commands">{slash.map(([c, words]) => <button key={c} type="button" onClick={() => (c === '/undo' ? (write(''), send(c)) : fill(`${c} `))}><b>{c}</b>{words}</button>)}</div>
        : !text && !open?.picks.length && <div className="chips" role="group" aria-label="Quick sentences">{QUICK.map(([name, words]) => <button key={name} type="button" onClick={() => fill(words ?? name)}>{name}</button>)}</div>}
      <form className="say" onSubmit={submit}><textarea ref={field} rows={1} value={text} onChange={(e) => write(e.target.value)} onKeyDown={key} maxLength={4000} enterKeyHint="send" aria-label="What is going on?" placeholder="What is going on?" /><Mic text={text} onText={write} say={toast} /><button type="submit" aria-label="Send" disabled={!text.trim() || busy}><Icon name="send" /></button></form>
    </Page>
  );
}
function Answer({ line: l, fresh, busy, doubt, onPick, onUndo }: { line: Line; fresh: boolean; busy: boolean; doubt?: Say; onPick(n: number, p: Line['picks'][number]): void; onUndo(): void }) {
  return (
    <div className="theirs">
      <p>{fresh ? l.text.split(' ').map((w, n) => <span key={n} className="word" style={{ '--n': n } as React.CSSProperties}>{w} </span>) : l.text}</p>
      {l.rows.length > 0 && <ul className="lines">{l.rows.map((r, n) => <li key={n}>{r}</li>)}</ul>}
      {(l.picks.length > 0 || l.change || doubt) && <div className="actions">{l.picks.map((p, n) => <Button key={n} {...(n === 0 && l.picks.length < 3 && { look: 'main' as const })} disabled={busy} onClick={() => onPick(n, p)}>{p.label}</Button>)}{l.change && <Button disabled={busy} onClick={onUndo}>Undo</Button>}{doubt && <ThisWasWrong about={{ at: 'chat', line: l.id }} name="this answer" say={doubt} />}</div>}
    </div>
  );
}
