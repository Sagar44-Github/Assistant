import { above, belongs, dayWords, daysBetween, type Folder, inside, type Item, kindOf, KINDS_OF_PAPER, longDay, megabytes, openIn, projectOf, misplaced, type Op, type Paper, type PaperKind, type Plan, ROOM, rows, tree } from '@app/domain';
import { Button, Fact, Field, Page, Picks, Row, Sheet } from '@app/ui';
import type { Visit } from '@app/ui/stage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, lazy, type RefObject, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.ts';
import type { Send } from './changes.ts';
import { go } from './device.ts';
import { ACCEPT, letterOf, type Part, partOf, Unreadable } from './files.ts';
import { KeptLetters } from './inbox.tsx';
import { Write } from './one.tsx';
import { Choose, type Common, Offline, said } from './pages.tsx';
import { sound } from './sound.ts';
import { cap, due, span } from './today.tsx';

const Own = lazy(() => import('./page.tsx').then((m) => ({ default: m.Own }))); // the editor is big, so it comes when somebody opens a page
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`, NONE: Paper[] = [];
export const usePapers = (on = true) => useQuery({ queryKey: ['papers'], queryFn: api.papers, enabled: on });
/** All folders to choose from, the way they lie in each other. A new one can be made right here. */
export function FolderPick({ folders, chosen, none, not = [], send, say, onPick }: { folders: Folder[]; chosen?: string | null | undefined; /** "In no folder" may be chosen too */ none?: string; not?: string[]; send: Send; say: Common['say']; onPick(id: string | null): void }) {
  const [fresh, name] = useState(false), list = tree(folders.filter((f) => !f.away)).filter((f) => !not.includes(f.id));
  const make = (f: FormData) => { const id = crypto.randomUUID(); void send({ op: 'folder.create', id, name: String(f.get('v')), up: null }).then((ok) => { if (ok) onPick(id); }).catch((e) => say(said(e))); };
  if (fresh) return <Write onSave={make} onLeave={() => name(false)}><Field name="Name of the new folder"><input name="v" required pattern=".*\S.*" maxLength={60} autoComplete="off" enterKeyHint="done" data-first="" /></Field></Write>;
  return <><Choose list={[...list.map((f): [string, string, string] => [f.id, f.name, f.up ? `in ${above(folders, f.up).map((x) => x.name).join(', ')}` : '']), ...(none ? [['', none, ''] as [string, string, string]] : [])]} {...(chosen !== undefined && { chosen: chosen ?? '' })} onChoose={(id) => onPick(id || null)} /><Button onClick={() => name(true)}>New folder</Button></>;
}

const nextDue = (plan: Plan, id: string) => openIn(plan, id).find((i) => i.type === 'work' || i.type === 'event')?.day ?? null;
export const lineOf = (i: Item, plan: Plan, tz: string) => (i.type === 'work' ? cap(due(i, plan.day, tz)) : i.type === 'later' ? 'No date yet' : i.type === 'goal' ? 'A goal' : [i.weekdays ? 'Every week' : cap(dayWords(i.day, plan.day)), span(i, tz)].filter(Boolean).join(', '));

type Props = Common & { plan: Plan; /** Empty: all folders */ at: string | null; tz: string; send: Send; onOpen(id: string): void; /** Something new for this folder */ onNew(): void; /** This one is being read now */ onRead(letter: string): void; onVisit(v: Visit | null): void; tapRef: RefObject<((paper: string) => void) | null> };
type Tab = 'folders' | 'papers' | 'todo' | 'page';
/** Everything that belongs to one thing lies in one place. In the picture you walk through the archive, and then the papers lie on the desk. */
export function Folders({ plan, at, tz, send, say, onHole, onOpen, onNew, onRead, onVisit, tapRef }: Props) {
  const all = plan.folders, f = all.find((x) => x.id === at) ?? null, kids = inside(all, at).filter((x) => at || !x.away), away = at ? [] : inside(all, null).filter((x) => x.away);
  const data = usePapers().data, papers = data?.papers ?? NONE, mine = papers.filter((p) => p.folder === at && at), inner = useQuery({ queryKey: ['folder', at], queryFn: () => api.folder(at!), enabled: !!f }), own = inner.data?.page ?? null;
  const [tab, turn] = useState<Tab>(() => (location.hash === '#own' ? 'page' : location.hash || !kids.length ? 'papers' : 'folders')), [sheet, ask] = useState<'put' | 'more' | 'new' | 'name' | 'move' | null>(null), [one, look] = useState<string | null>(() => (location.hash && location.hash !== '#own' ? location.hash.slice(1) : null)), paper = mine.find((p) => p.id === one);
  const project = f && projectOf(plan, f.id, inner.data?.all ?? 0), todo = f ? openIn(plan, f.id) : [], next = f ? nextDue(plan, f.id) : null, close = () => ask(null), change = (op: Op, then?: () => void) => { close(); void send(op).then((ok) => { if (ok) then?.(); }).catch((e) => say(said(e))); };
  useEffect(() => { tapRef.current = (id) => { if (id === 'own') turn('page'); else { turn('papers'); look(id); } }; return () => { tapRef.current = null; }; }, [tapRef]);

  const signs = tree(all.filter((x) => !x.away)), place = Math.max(0, signs.findIndex((x) => x.id === at) - 21), soon = (id: string) => { const d = nextDue(plan, id); return d !== null && daysBetween(plan.day, d) <= 3; };
  const key = JSON.stringify({ at: 'folders', folder: f?.id ?? null, name: f?.name ?? '', desk: !!f && tab !== 'folders', picked: one, signs: signs.slice(place, place + 22).map((x) => ({ id: x.id, name: x.name, hot: soon(x.id), dark: x.quiet >= 21 })), papers: [...mine.slice(0, 12).map((p) => ({ id: p.id, look: p.form === 'link' ? 'link' : p.form === 'photo' ? 'photo' : p.kind, name: p.name, words: p.url ?? p.peek ?? '', ...(p.form === 'photo' && { photo: `/v1/papers/${p.id}/file` }) })), ...(own ? [{ id: 'own', look: 'own', name: 'Your page', words: '', rows: rows(own).slice(0, 14) }] : [])] });
  useEffect(() => { onVisit(JSON.parse(key) as Visit); }, [key, onVisit]);
  useEffect(() => () => onVisit(null), [onVisit]);

  const holds = (x: Folder) => { const d = nextDue(plan, x.id), n = openIn(plan, x.id).length, k = inside(all, x.id).length, p = papers.filter((q) => q.folder === x.id).length, near = d !== null && daysBetween(plan.day, d) <= 3; return <>{[k && count(k, 'folder'), p && count(p, 'paper'), n && `${n} to do`].filter(Boolean).join(', ') || (x.page ? 'Your page' : 'Empty')}{near ? <span className="lamp">, due {dayWords(d, plan.day)}</span> : x.quiet >= 21 ? `, nobody was here for ${Math.floor(x.quiet / 7)} weeks` : ''}</>; };
  const list = (l: Folder[]) => l.map((x) => <li key={x.id}><button type="button" className="name" onClick={() => go(`/folders/${x.id}`)}><b>{x.name}</b><span>{holds(x)}</span></button></li>);
  const up = f && <Button className="up" onClick={() => go(f.up ? `/folders/${f.up}` : '/folders')}>{f.up ? all.find((x) => x.id === f.up)?.name : 'All folders'}</Button>;
  const put = <Sheet title="What do you want to put in?" open={sheet === 'put'} onClose={close}><PutIn plan={plan} into={f} send={send} say={say} onRead={onRead} onClose={close} {...(f && { onWrite: () => { close(); turn('page'); } })} /></Sheet>, create = <Sheet title={f ? `New folder in ${f.name}` : 'New folder'} open={sheet === 'new'} onClose={close}><Write onLeave={close} onSave={(d) => { const id = crypto.randomUUID(); change({ op: 'folder.create', id, name: String(d.get('v')), up: f?.id ?? null }, () => go(`/folders/${id}`)); }}><Field name="Name"><input name="v" required pattern=".*\S.*" maxLength={60} autoComplete="off" enterKeyHint="done" data-first="" /></Field></Write></Sheet>;
  if (at && !f) return <Page look="scene" onHole={onHole} head={<><Button className="up" onClick={() => go('/folders')}>All folders</Button><h1>This folder is gone</h1></>} />;
  if (!f) {
    const used = data?.used ?? 0, share = used / ROOM.space;
    return (
      <><Page look="scene" onHole={onHole} head={<><h1>Folders</h1><p className="small">{kids.length ? 'Everything that belongs to one thing lies in one place.' : 'No folders yet. Make one for each thing in your life.'}</p><Offline /></>}>
        {kids.length > 0 && <ul className="list">{list(kids)}</ul>}
        <div className="actions">{all.length > 0 && <Button onClick={() => ask('put')}>Put something in</Button>}<Button {...(!all.length && { look: 'main' as const })} onClick={() => ask('new')}>New folder</Button></div>
        {away.length > 0 && <><h2>Put away</h2><ul className="list">{list(away)}</ul></>}
        <KeptLetters plan={plan} send={send} say={say} />
        {data && used > 0 && <div className="space"><meter min={0} max={1} high={0.85} value={share} aria-label="Used space" /><p className={share > 0.85 ? 'alarm' : 'small'}>{megabytes(used)} of 1 GB are used.{share > 0.85 && ' It is nearly full. Delete papers you do not need any more.'}</p></div>}
      </Page>{put}{create}</>
    );
  }
  const beside = inside(all, f.up).filter((x) => x.away === f.away), n = beside.indexOf(f), swap = (by: number) => { const ids = beside.map((x) => x.id); [ids[n], ids[n + by]] = [ids[n + by]!, ids[n]!]; change({ op: 'folders.sort', ids }); };
  const tabs = ([['folders', 'Folders', kids.length], ['papers', 'Papers', mine.length], ['todo', 'To do', todo.length], ['page', 'Your page', 0]] as const).filter(([k]) => k !== 'folders' || kids.length);
  return (
    <>
      <Page look="scene" onHole={onHole} head={<>{up}<h1 className="tight">{f.name}</h1><p className="small">{f.away ? 'It is put away.' : next !== null ? `The next date in here is ${dayWords(next, plan.day).replace(/^on /, '')}.` : f.quiet >= 21 ? `You have not been here for ${Math.floor(f.quiet / 7)} weeks.` : 'Nothing in here is due.'}</p><Offline /></>}>
        <div className="tabs" role="group" aria-label="What to see">{tabs.map(([k, name, c]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => { sound('tap'); look(null); turn(k); }}>{name}{c > 0 && <b> {c}</b>}</button>)}</div>
        {tab === 'folders' && <ul className="list">{list(kids)}</ul>}
        {tab === 'papers' && (mine.length ? <ul className="list">{mine.map((p) => <li key={p.id}><button type="button" className="name" onClick={() => { sound('slide'); look(p.id); }}><b>{p.name}</b><span>{p.used ?? (p.form === 'link' ? new URL(p.url!).host : KINDS_OF_PAPER[p.kind])}</span></button></li>)}</ul> : <p className="small">No papers yet. A syllabus, a photo of the board, a link: put in what belongs to it.</p>)}
        {tab === 'todo' && <>{project && <p className={project.state ? 'lamp' : 'small'}>{project.words.join(' ')}</p>}{todo.length ? <ul className="list">{todo.map((i) => <li key={i.id}><button type="button" className="name" onClick={() => onOpen(i.id)}><b>{i.title}</b><span>{lineOf(i, plan, tz)}{i.folder !== f.id && `, in ${all.find((x) => x.id === i.folder)?.name}`}</span></button></li>)}</ul> : <p className="small">Nothing to do in here.</p>}
          {!!inner.data?.done.length && <><h2>Done</h2><ul className="list">{inner.data.done.map((d) => <Row key={d.id} name={d.title} done />)}</ul></>}</>}
        {tab === 'page' && (inner.data ? <Suspense fallback={<p className="small">One moment</p>}><Own key={f.id} folder={f} page={own} plan={plan} send={send} say={say} onOpen={onOpen} /></Suspense> : <p className="small">{inner.isError ? said(inner.error) : 'One moment'}</p>)}
        <div className="actions">{tab === 'todo' ? <Button onClick={onNew}>New task in here</Button> : tab !== 'page' && <Button onClick={() => ask('put')}>Put something in</Button>}<Button onClick={() => ask('more')}>Change folder</Button></div>
      </Page>
      {put}{create}
      <Sheet title={f.name} open={sheet === 'more'} onClose={close}><Choose list={[['new', 'New folder in here', ''], ['name', 'Change the name', ''], ['move', 'Put it into another folder', ''], ...(n > 0 ? [['up', 'One place up', ''] as [string, string, string]] : []), ...(n < beside.length - 1 ? [['down', 'One place down', ''] as [string, string, string]] : []), ['away', f.away ? 'Take it back to the others' : 'Put it away', f.away ? '' : 'Finished with it, but you want to keep it'], ['drop', 'Delete it', 'I say first what is in it']]}
        onChoose={(v) => { if (v === 'new' || v === 'name' || v === 'move') ask(v); else if (v === 'up' || v === 'down') swap(v === 'up' ? -1 : 1); else if (v === 'away') change({ op: 'folder.update', id: f.id, away: !f.away }); else change({ op: 'folder.drop', id: f.id }, () => go(f.up ? `/folders/${f.up}` : '/folders', true)); }} /></Sheet>
      <Sheet title="Name of the folder" open={sheet === 'name'} onClose={close}><Write onLeave={close} onSave={(d) => change({ op: 'folder.update', id: f.id, name: String(d.get('v')) })}><Field name="Name"><input name="v" required pattern=".*\S.*" maxLength={60} autoComplete="off" enterKeyHint="done" data-first="" defaultValue={f.name} /></Field></Write></Sheet>
      <Sheet title={`Where does ${f.name} belong?`} open={sheet === 'move'} onClose={close}><FolderPick folders={all} chosen={f.up} none="On its own" not={all.filter((x) => misplaced(all, f.id, x.id)).map((x) => x.id)} send={send} say={say} onPick={(id) => (id === f.up ? close() : change({ op: 'folder.update', id: f.id, up: id }))} /></Sheet>
      <Sheet title={paper?.name ?? ''} open={!!paper} onClose={() => look(null)}>{paper && <OnePaper key={paper.id} paper={paper} plan={plan} send={send} say={say} onRead={onRead} onClose={() => look(null)} />}</Sheet>
    </>
  );
}

/** One paper: what it is, what I used it for, and everything you can do with it. */
function OnePaper({ paper: p, plan, send, say, onRead, onClose }: Pick<Props, 'plan' | 'send' | 'say' | 'onRead'> & { paper: Paper; onClose(): void }) {
  const [what, ask] = useState<'name' | 'kind' | 'move' | 'used' | 'words' | null>(null), [busy, wait] = useState(false), q = useQueryClient(), words = useQuery({ queryKey: ['words', p.id], queryFn: () => api.paperWords(p.id), enabled: what === 'words', staleTime: Infinity });
  const set = (more: Partial<Extract<Op, { op: 'paper.set' }>>, then = () => ask(null)) => void send({ op: 'paper.set', id: p.id, ...more }).then((ok) => { if (ok) then(); }).catch((e) => say(said(e))), leave = () => ask(null);
  const read = async () => {
    wait(true);
    try { onRead(await readPaper(p)); void q.invalidateQueries({ queryKey: ['papers'] }); say(`I read ${p.name}. What I find comes to your Inbox.`); onClose(); } catch (e) { say(e instanceof Unreadable ? e.message : said(e)); wait(false); }
  };
  if (what === 'name') return <Write onLeave={leave} onSave={(d) => set({ name: String(d.get('v')) })}><Field name="What is it called?"><input name="v" required pattern=".*\S.*" maxLength={120} autoComplete="off" enterKeyHint="done" data-first="" defaultValue={p.name} /></Field></Write>;
  if (what === 'used') return <Write onLeave={leave} onSave={(d) => set({ used: String(d.get('v')) })}><Field name="What was it used for?"><textarea name="v" rows={3} maxLength={300} data-first="" defaultValue={p.used ?? ''} /></Field></Write>;
  if (what === 'kind') return <Choose list={Object.entries(KINDS_OF_PAPER).map(([k, w]) => [k as PaperKind, w, ''])} chosen={p.kind} onChoose={(kind) => set({ kind })} />;
  if (what === 'move') return <FolderPick folders={plan.folders} chosen={p.folder} send={send} say={say} onPick={(id) => { if (id && id !== p.folder) set({ folder: id }, onClose); else leave(); }} />;
  if (what === 'words') return <><div className="paper" role="group" aria-label="What it says" tabIndex={0}>{words.data?.text || (words.isError ? said(words.error) : words.data ? 'I do not know its words yet.' : 'One moment')}</div><Button onClick={leave}>Back</Button></>;
  return (
    <>
      <p className="small">{p.form === 'link' ? p.url : `${{ pdf: 'A PDF', photo: 'A photo', text: 'A text' }[p.form]}${p.size ? `, ${megabytes(p.size)}` : ''}, here since ${longDay(p.createdAt.slice(0, 10))}`}</p>
      <div className="actions">{p.form === 'link' ? <a className="button main" href={p.url!} target="_blank" rel="noopener noreferrer">Open the link</a> : p.form !== 'text' && <a className="button main" href={`/v1/papers/${p.id}/file`} target="_blank" rel="noopener">Open it</a>}{p.words && <Button {...(p.form === 'text' && { look: 'main' as const })} onClick={() => ask('words')}>What it says</Button>}{p.form !== 'link' && <Button disabled={busy} onClick={() => void read()}>{busy ? 'I open it…' : p.used ? 'Look for dates again' : 'Look for dates in it'}</Button>}</div>
      <ul className="facts"><Fact name="It is" value={KINDS_OF_PAPER[p.kind]} onOpen={() => ask('kind')} /><Fact name="Lies in" value={plan.folders.find((f) => f.id === p.folder)?.name ?? ''} onOpen={() => ask('move')} /><Fact name="Name" value={p.name} onOpen={() => ask('name')} /><Fact name="Used for" value={p.used ?? 'Nothing yet'} onOpen={() => ask('used')} /></ul>
      <div className="actions"><Button onClick={() => void send({ op: 'paper.drop', id: p.id }).then((ok) => { if (ok) onClose(); }).catch((e) => say(said(e)))}>Delete</Button><Button onClick={onClose}>Close</Button></div>
    </>
  );
}
/** A kept paper goes to the Inbox once more, to be looked through for dates. */
async function readPaper(p: Paper) {
  const name = p.name, letter = p.form === 'text' ? letterOf((await api.paperWords(p.id)).text, []) : letterOf('', [await partOf(new File([await api.paperFile(p.id)], name))]);
  return (await api.throwIn({ ...letter, name, paper: p.id })).id;
}

/** What only lies there costs no reading: its words are kept, and it can be looked through later. */
const LOOKS: Record<PaperKind, boolean> = { syllabus: true, timetable: true, other: true, material: false, notes: false };
/** A photo, a file or a link goes into a folder. The app says where it thinks it belongs, you decide. */
function PutIn({ plan, into, send, say, onRead, onWrite, onClose }: Pick<Props, 'plan' | 'send' | 'say' | 'onRead'> & { into: Folder | null; onWrite?(): void; onClose(): void }) {
  const [part, take] = useState<Part | 'link' | null>(null), [busy, wait] = useState(false), [wrong, tell] = useState(''), [kind, call] = useState<PaperKind>('other'), [to, choose] = useState(into?.id ?? ''), [picking, pick] = useState(false), camera = useRef<HTMLInputElement>(null), files = useRef<HTMLInputElement>(null), folder = plan.folders.find((f) => f.id === to), paper = useMemo(() => (part && part !== 'link' && part.file?.id) || crypto.randomUUID(), [part]);
  const open = async (input: HTMLInputElement) => {
    const file = input.files?.[0]; input.value = ''; if (!file) return;
    wait(true); tell('');
    try { const p = await partOf(file), text = `${p.name}\n${p.pages.map((x) => ('text' in x ? x.text : '')).join('\n')}`; call(kindOf(text)); if (!into) choose(belongs(text, plan.folders)?.id ?? ''); take(p); } catch (e) { tell(e instanceof Unreadable ? e.message : 'I cannot open this. Try a photo of it.'); } finally { wait(false); }
  };
  const put = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), name = String(f.get('name')).trim();
    if (!folder || !part) return tell('Choose the folder first.');
    wait(true); tell('');
    try {
      if (part === 'link') { const typed = String(f.get('url')).trim(), url = /^https?:/i.test(typed) ? typed : `https://${typed}`; if (await send({ op: 'paper.link', id: crypto.randomUUID(), folder: folder.id, name: name || new URL(url).host, url })) return onClose(); return wait(false); }
      const text = part.pages.map((p) => ('text' in p ? p.text : '')).join('\n\n').trim(), whole = part.pages.every((p) => 'text' in p), letter = LOOKS[kind] ? { ...letterOf('', [part]), name, paper } : null;
      // First the file is safe in its folder, only then I look for dates. If it breaks off in between, "Put it in" goes on with the same paper.
      await api.addPaper({ id: paper, form: part.file?.form ?? 'text', name }, part.file?.blob ?? new Blob([text]));
      if (text && (whole || !letter)) await api.setWords(paper, text); // a page without words is read with the letter, if there is one
      if (!(await send({ op: 'paper.set', id: paper, folder: folder.id, kind, name }))) return wait(false);
      sound('case');
      if (letter) try { onRead((await api.throwIn(letter)).id); } catch (x) { say(`${name} lies safely in ${folder.name}, but I could not look for dates in it: ${said(x)} Open it there and choose "Look for dates in it".`); }
      return onClose();
    } catch (x) { tell(x instanceof TypeError ? 'This is not a link. It looks like example.com/page.' : said(x)); }
    wait(false);
  };
  if (picking) return <FolderPick folders={plan.folders} chosen={to} send={send} say={say} onPick={(id) => { choose(id ?? ''); pick(false); }} />;
  if (!part) return (
    <>
      <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={(e) => void open(e.target)} /><input ref={files} hidden type="file" accept={ACCEPT} onChange={(e) => void open(e.target)} />
      <Choose list={[['photo', 'Take a photo', ''], ['file', 'Photo, PDF or file', ''], ['link', 'A link', ''], ...(onWrite ? [['page', 'Write something yourself', ''] as [string, string, string]] : [])]} onChoose={(v) => { if (v === 'photo') camera.current?.click(); else if (v === 'file') files.current?.click(); else if (v === 'link') { call('material'); take('link'); } else onWrite?.(); }} />
      <p className={wrong ? 'alarm' : 'small'} role={wrong ? 'alert' : 'status'}>{wrong || (busy ? 'I open it…' : '')}</p>
    </>
  );
  return (
    <form className="form" onSubmit={(e) => void put(e)}>
      {part === 'link' && <Field name="Link"><input name="url" required inputMode="url" autoCapitalize="none" autoComplete="off" maxLength={1000} data-first="" placeholder="example.com/page" /></Field>}
      <Field name={part === 'link' ? 'Name, if you want' : 'Name'}><input name="name" required={part !== 'link'} maxLength={120} autoComplete="off" defaultValue={part === 'link' ? '' : part.name.replace(/\.\w{2,4}$/, '')} /></Field>
      {part !== 'link' && <><Picks<PaperKind> name="What is it?" list={Object.entries(KINDS_OF_PAPER) as [PaperKind, string][]} chosen={kind} onChoose={call} /><p className="small">{LOOKS[kind] ? 'I also look for dates in it. They come to your Inbox, nothing goes into your plan by itself.' : 'I only keep it. You can let me look for dates later.'}</p></>}
      <ul className="facts"><Fact name={!into && folder ? 'I think it belongs to' : 'Lies in'} value={folder?.name ?? 'Choose a folder'} lamp={!folder} onOpen={() => pick(true)} /></ul>
      {wrong && <p className="alarm" role="alert">{wrong}</p>}
      <div className="actions"><Button look="main" type="submit" disabled={busy || !folder}>{busy ? 'One moment…' : folder ? `Put it into ${folder.name}` : 'Put it in'}</Button><Button onClick={onClose}>Leave it</Button></div>
    </form>
  );
}
