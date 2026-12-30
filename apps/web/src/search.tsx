import { bestOf, match, type Plan, sought } from '@app/domain';
import { Page } from '@app/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import { go, remember, stored, useOnline } from './device.ts';
import { lineOf, usePapers } from './folders.tsx';
import { type Common, Offline, said } from './pages.tsx';

type Found = { name: string; note: string; to: string };
const KEPT = 8, PAUSE = 250, before = (): Found[] => { try { const l = JSON.parse(stored('searched') ?? '[]') as unknown; return Array.isArray(l) ? (l as Found[]).slice(0, KEPT) : []; } catch { return []; } };

/** Finds what is in the plan at once, also offline, and what is written on pages and in papers as soon as the server answers (VEW-7). */
export function Search({ plan, tz, places, onHole }: Pick<Common, 'onHole'> & { plan: Plan; tz: string; places: { href: string; name: string }[] }) {
  const [text, type] = useState(''), [calm, settle] = useState(''), [at, light] = useState(0), [recent] = useState(before), online = useOnline(), field = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null), papers = usePapers().data?.papers, q = text.trim();
  useEffect(() => { field.current?.focus(); }, []);
  useEffect(() => { const t = setTimeout(() => settle(q), PAUSE); return () => clearTimeout(t); }, [q]);
  const far = useQuery({ queryKey: ['search', calm], queryFn: () => api.search(calm), enabled: online && calm.length > 1, staleTime: 30_000, placeholderData: keepPreviousData, retry: false });
  const found = useMemo((): Found[] => {
    if (!q) return recent;
    const words = sought(q), home = (id: string | null) => plan.folders.find((f) => f.id === id)?.name ?? '';
    if (!words.length) return [];
    const near = bestOf([
      ...places.map((p) => ({ name: p.name, note: 'A place in the app', to: p.href })),
      ...plan.items.map((i) => ({ name: i.title, note: lineOf(i, plan, tz), to: `/items/${i.id}` })),
      ...plan.folders.map((f) => ({ name: f.name, note: f.up ? `Folder in ${home(f.up)}` : 'Folder', to: `/folders/${f.id}` })),
      ...(papers ?? []).filter((p) => p.folder).map((p) => ({ name: p.name, note: `In ${home(p.folder)}`, to: `/folders/${p.folder}#${p.id}` })),
    ].map((it) => ({ n: match(words, it.name).n, it })).filter((x) => x.n));
    const there = q.length > 1 ? (far.data ?? []).filter((h) => match(words, h.name, h.line).n) : [], lines = there.filter((h) => h.line).map((h) => ({ name: h.kind === 'page' ? `Your page in ${h.name}` : h.name, note: h.line, to: `/folders/${h.folder}#${h.kind === 'page' ? 'own' : h.id}` }));
    return [...near.filter((x) => !lines.some((l) => l.to === x.to)), ...lines, ...there.filter((h) => h.kind === 'done').map((h) => ({ name: h.name, note: h.folder ? `Done, in ${home(h.folder)}` : 'Done', to: h.folder ? `/folders/${h.folder}` : '' }))].slice(0, 40);
  }, [q, recent, plan, tz, places, papers, far.data]);
  const now = Math.min(at, Math.max(0, found.length - 1)), reading = online && q.length > 1 && (calm !== q || far.isFetching);
  const open = (f: Found | undefined) => { if (!f?.to) return; remember('searched', JSON.stringify([f, ...recent.filter((r) => r.to !== f.to)].slice(0, KEPT))); go(f.to); };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && found.length) { e.preventDefault(); const n = (now + step + found.length) % found.length; light(n); list.current?.children[n]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); open(found[now]); }
    else if (e.key === 'Escape' && text) { e.preventDefault(); type(''); }
  };
  return (
    <Page look="words" onHole={onHole} head={<><h1 className="unseen">Search</h1><Offline />
      <input ref={field} className="hunt" type="search" role="combobox" aria-label="What are you looking for?" aria-expanded={found.length > 0} aria-controls="found" {...(found.length && { 'aria-activedescendant': `found-${now}` })} placeholder="What are you looking for?" autoComplete="off" enterKeyHint="go" maxLength={100} value={text} onChange={(e) => { type(e.target.value); light(0); }} onKeyDown={key} /></>}>
      {!q && found.length > 0 && <p className="small">You opened these last.</p>}
      <ul className="list found" id="found" role="listbox" aria-label="Found" ref={list}>
        {found.map((f, n) => <li key={`${f.to} ${f.name} ${n}`} id={`found-${n}`} role="option" aria-selected={n === now} className={f.to ? undefined : 'is-done'} onClick={() => open(f)}><b>{f.name}</b><span>{f.note}</span></li>)}
      </ul>
      <p className="small" role="status">{!q ? (found.length ? '' : 'Things to do, folders, what stands in your papers and on your pages, and every place in the app.') : far.isError && online ? said(far.error) : found.length || reading ? '' : `Nothing about ${q}.${online ? '' : ' What stands in your papers I can only search with a connection.'}`}</p>
    </Page>
  );
}
