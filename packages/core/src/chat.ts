import { and, changeSets, type Db, desc, eq, messages } from '@app/db';
import { type Act, answers, AppError, bare, type Changed, fits, goneWords, type Line, mins, names, type NewLine, type Op, type Choice, type Plan, projectOf, tellDay, tellDays, tellWhen, tellWhy, understand } from '@app/domain';
import { type Llm, promptOf } from '@app/llm';
import type { Changes } from './changes.ts';
import { doneBelow } from './folders.ts';
import { goneOf } from './gone.ts';
import type { Inbox } from './inbox.ts';
import { actsOf, around, Meant } from './meaning.ts';
import { notesFor, search } from './memory.ts';
import { here } from './planning.ts';
import { createBook } from './read.ts';

// The talk. It never writes to the plan: everything goes through a change set, with the same questions and the same undo as a tap (CHT-1 to CHT-6).

const SHOWN = 60, LONG = 500, NEAR = 6, MANY = 3;
const EXAMPLES = ['Done with …', 'Half of …', 'What’s tomorrow?', 'Going out tonight at 8', 'Undo'];
const DOWN = { off: 'The AI is not set up yet, so I only understand simple sentences.', full: 'The free AI limit is used up for now. Simple sentences still work.', down: 'The AI does not answer right now. Simple sentences still work.', unclear: 'I did not understand that. Say it in other words, or simpler.' };
/** Written by somebody else and only passed on. Then it needs a yes, however small it is. */
const PASSED_ON = /^\s*(?:dear\b|from:|subject:|fwd?:|hi (?:all|everyone|class)|hello (?:all|everyone|students|class))|<from_outside>/im;
const WHAT_IF = /^\s*(?:what (?:if|happens (?:if|when)|would happen if)|try (?:it )?(?:first|out)?:)\s+/i;
type Reply = { text: string; rows: string[]; picks: Choice[]; change?: string; items: string[]; did?: unknown; by?: string };
type Row = typeof messages.$inferSelect;
const leave: Choice = { label: 'Leave it', is: 'no', act: { do: 'say', words: 'Fine, everything stays as it is.' } };

export function createChat({ db, changes, inbox, llm, now }: { db: Db; changes: Changes; inbox: Pick<Inbox, 'submit'>; llm: Llm; now: () => Date }) {
  const busy = new Map<string, Promise<unknown>>(); // one sentence after the other. shortcut: only inside this server, there is one (D5)
  const rows = (userId: string) => db.asUser(userId, async (tx) => (await tx.select().from(messages).orderBy(desc(messages.createdAt)).limit(SHOWN)).reverse()); // shortcut: the last 60 lines, older ones when somebody misses them
  const keep = (userId: string, row: Pick<Row, 'id' | 'who' | 'text' | 'data'>) => db.asUser(userId, async (tx) => {
    const [last] = await tx.select({ at: messages.createdAt }).from(messages).orderBy(desc(messages.createdAt)).limit(1);
    await tx.insert(messages).values({ ...row, userId, createdAt: new Date(Math.max(now().getTime(), (last?.at.getTime() ?? 0) + 1)) });
  });
  const latest = (userId: string) => db.asUser(userId, async (tx) => (await tx.select({ id: changeSets.id }).from(changeSets).where(and(eq(changeSets.status, 'applied'), eq(changeSets.proposedBy, 'ui'))).orderBy(desc(changeSets.id)).limit(1))[0]?.id);
  /** The question that still waits: the newest one, and only as long as the talk is near it. */
  const asked = (l: Row[]) => l.findLast((r) => r.data.picks?.length);
  async function lines(userId: string): Promise<Line[]> {
    const l = await rows(userId), last = await latest(userId), q = asked(l);
    return l.map((r) => ({ id: r.id, who: r.who, text: r.text, rows: r.data.rows ?? [], picks: r === q && r.data.picked === undefined ? r.data.picks!.map((p) => ({ label: p.label, ...(p.go && { go: p.go }) })) : [], change: r.data.change && r.data.change === last ? r.data.change : null, items: r.data.items ?? [], at: r.createdAt.toISOString() }));
  }

  /** Too full (OVL-1): how much, and the ways out of it, each one tried out by the plan first. */
  async function full(userId: string, p: Plan): Promise<Pick<Reply, 'text' | 'rows' | 'picks'>> {
    const total = p.overflow.reduce((s, o) => s + o.minutes, 0), title = (id: string) => p.items.find((i) => i.id === id)?.title ?? '';
    if (!total) return { text: p.behind ? `Everything still fits, but you are ${mins(p.behind)} behind.` : 'Everything fits.', rows: [], picks: [] };
    const ways: [string, Op[]][] = [['Longer days', (p.overload?.days ?? []).map((d) => ({ op: 'day.change', change: { kind: 'longer', day: d.day, minutes: d.minutes } }))], ['Later end', [{ op: 'ends.later', keep: [] }]]], out: Pick<Reply, 'rows' | 'picks'> = { rows: [], picks: [] };
    for (const [label, ops] of ways) {
      if (!ops.length) continue;
      const r = await changes.apply(userId, crypto.randomUUID(), ops, undefined, true).catch((e: unknown) => { if (e instanceof AppError) return null; throw e; });
      if (!r || !('ask' in r) || r.left >= total) continue;
      out.rows.push(`${label}: ${r.ask} ${r.left ? `${mins(r.left)} would still find no room.` : 'Then everything fits.'}`);
      out.picks.push({ label, act: { do: 'ops', ops, yes: r.seq } });
    }
    return { text: `${mins(total)} too much: ${names(p.overflow.map((o) => title(o.itemId)))} ${p.overflow.length > 1 ? 'find' : 'finds'} no room in time.${out.picks.length ? ' What should give way?' : ' Only you can say what may wait.'}`, rows: out.rows, picks: [...out.picks, { label: 'Let me choose', act: { do: 'say', words: '' }, go: '/today/full' }, leave] };
  }

  /** What a tick or a part of it changes, or why there is nothing to change. */
  function tick(a: Extract<Act, { do: 'done' | 'progress' }>, p: Plan): { ops: Op[]; picks?: Choice[] } | { words: string; picks?: Choice[] } {
    const i = p.items.find((x) => x.id === a.id), mine = p.entries.filter((e) => e.itemId === a.id).sort((x, y) => x.day.localeCompare(y.day)), open = mine.filter((e) => !e.done), today = open.find((e) => e.day <= p.day);
    if (!i) return { words: 'That one is not in your plan any more.' };
    if (a.do === 'progress') return i.type === 'work' ? { ops: [{ op: 'item.progress', id: i.id, percent: a.percent }] } : { words: `${i.title} is nothing one does in parts.` };
    if (i.type === 'later') return { ops: [{ op: 'item.archive', id: i.id }] };
    if (i.type === 'goal') return today ? { ops: [{ op: 'entry.done', id: today.id, done: true }] } : { words: `${i.title} is not on today.` };
    if (i.type !== 'work') return { words: `${i.title} is an appointment, it is over by itself.` };
    if (!i.left) return { words: `${i.title} is done already.` };
    const whole: Act = { do: 'done', id: i.id, all: true };
    if (a.all || open.length < 2) return { ops: !a.all && open[0] ? [{ op: 'entry.done', id: open[0].id, done: true }] : [{ op: 'item.progress', id: i.id, percent: 100 }] };
    if (today) return { ops: [{ op: 'entry.done', id: today.id, done: true }], picks: [{ label: 'All of it is done', act: whole }] };
    return { words: `${i.title} still has ${open.length} parts, the next one ${tellNext(open[0]!.day, p)}. What is done?`, picks: [{ label: 'The next part', act: { do: 'ops', ops: [{ op: 'entry.done', id: open[0]!.id, done: true }] } }, { label: 'All of it', act: whole }, leave] };
  }
  const tellNext = (day: string, p: Plan) => tellDays(p, day, 1).rows[0]!.split(':')[0]!.toLowerCase().replace(/^(\w+day)$/, (d) => `on ${d[0]!.toUpperCase()}${d.slice(1)}`);
  const about = (ops: Op[], p: Plan) => [...new Set(ops.flatMap((o) => (o.op === 'item.progress' || o.op === 'item.update' || o.op === 'item.archive' ? [o.id] : o.op === 'entry.done' || o.op === 'entry.move' ? p.entries.filter((e) => e.id === o.id).map((e) => e.itemId) : o.op === 'day.change' ? p.entries.filter((e) => !e.done && e.day === ('from' in o.change && o.change.kind === 'less' ? o.change.from : 'day' in o.change ? o.change.day : '')).map((e) => e.itemId) : [])))].slice(0, 20);

  /** Does what was understood. First what changes something, all of it as one change set, so one undo takes it back. Then the questions, about the plan as it is now. */
  async function perform(userId: string, key: string, acts: Act[], p: Plan, tz: string, { careful = false, trying = false, notes = [] as string[] } = {}): Promise<Reply> {
    const said: string[] = [], out: Reply = { text: '', rows: [], picks: [], items: [], did: bare(acts) }, ops: Op[] = [], extra: string[] = [];
    let yes: number | undefined, plan = p, more: Choice[] = [];
    const offer = (l: Choice[]) => { if (!out.picks.length) out.picks = l; };
    for (const a of acts) {
      if (a.do === 'done' || a.do === 'progress') { const t = tick(a, p); out.items.push(a.id); if ('ops' in t) { ops.push(...t.ops); more = t.picks ?? more; } else { said.push(t.words); offer(t.picks ?? []); } }
      else if (a.do === 'ops') { ops.push(...a.ops); yes = a.yes; if (a.and) extra.push(a.and); }
      else if (a.do === 'well') { const back = p.changes.filter((c) => c.change.kind === 'less' && c.change.to >= p.day || c.change.kind === 'away' && c.change.day >= p.day); if (back.length) ops.push(...back.map((c): Op => ({ op: 'day.back', id: c.id }))); else said.push('Your usual time counts already.'); }
    }
    if (acts.length > 1) yes = undefined; // a yes counts only for what was seen
    if (ops.length) {
      out.items.push(...about(ops, p));
      const r = await changes.apply(userId, key, ops, yes, yes === undefined && (careful || trying || ops.length > MANY)).catch((e: unknown) => { if (e instanceof AppError) return e; throw e; });
      if (r instanceof AppError) said.push(r.detail ?? 'That did not work. Nothing was changed.');
      else if ('ask' in r) { said.unshift(`${trying ? 'It would be like this: ' : ''}${r.ask}${r.left > p.overflow.reduce((s, o) => s + o.minutes, 0) ? ` ${mins(r.left)} would find no room.` : ''} ${trying ? 'Nothing has changed yet. Shall I do it?' : 'Is that all right?'}`); out.picks = [{ label: 'Yes, do it', is: 'yes', act: { do: 'ops', ops, yes: r.seq, ...(extra.length && { and: extra.join(' ') }) } }, leave]; }
      else {
        const done = r as Changed; plan = done.plan; out.change = done.id;
        said.unshift(done.summary, ...notes, ...extra);
        const lack = (x: Plan) => x.overflow.reduce((s, o) => s + o.minutes, 0), ticked = acts.some((a) => a.do === 'done'), early = plan.offer !== p.offer ? plan.entries.find((e) => e.id === plan.offer) : undefined;
        // Said once, right when it happens. Whoever decided that it stays like this does not hear it again (TRU-6).
        if (lack(plan) > lack(p) && yes === undefined) { const f = await full(userId, plan); said.push(f.text); out.rows.push(...f.rows); offer(f.picks); }
        else if (early) { said.push(`You are early. Do you want to take ${plan.items.find((i) => i.id === early.itemId)?.title ?? 'the next part'} now, ${mins(early.minutes)}?`); offer([{ label: 'Yes, take it', is: 'yes', act: { do: 'ops', ops: [{ op: 'entry.move', id: early.id, day: plan.day }] } }, { label: 'No, enough', is: 'no', act: { do: 'say', words: 'Good. That was enough for today.' } }]); }
        else if (ticked && !plan.entries.some((e) => e.day === plan.day && !e.done && e.kind !== 'goal')) said.push('That was the last one for today.');
        offer(more);
      }
    }
    for (const a of acts) switch (a.do) {
      case 'undo': { const id = await latest(userId); if (!id) said.push('There is nothing to take back.'); else { const r = await changes.undo(userId, id).catch((e: unknown) => { if (e instanceof AppError) return null; throw e; }); said.push(r?.summary ?? 'That cannot be taken back any more.'); plan = r?.plan ?? plan; } break; }
      case 'day': { const t = a.days === 1 ? tellDay(plan, tz, a.day) : tellDays(plan, a.day, a.days); said.push(t.text); out.rows.push(...t.rows); break; }
      case 'why': case 'when': { const i = plan.items.find((x) => x.id === a.id); if (i) { out.items.push(i.id); said.push(a.do === 'why' ? tellWhy(plan, tz, i) : tellWhen(plan, tz, i)); } break; }
      case 'fits': { const f = await full(userId, plan); said.push(f.text); out.rows.push(...f.rows); offer(f.picks); break; }
      case 'more': {
        const e = plan.entries.filter((x) => !x.done && x.kind !== 'goal' && x.day > plan.day).sort((x, y) => x.day.localeCompare(y.day))[0], open = plan.entries.some((x) => x.day === plan.day && !x.done && x.kind !== 'goal'), i = e && plan.items.find((x) => x.id === e.itemId);
        if (open) { const t = tellDay(plan, tz, plan.day); said.push(t.text); out.rows.push(...t.rows); } else if (!e || !i) said.push('Nothing waits. The time is yours.');
        else { out.items.push(i.id); said.push(`Today is done. ${i.title} comes next, ${mins(e.minutes)}. Do you want to take it now?`); offer([{ label: 'Yes, take it', is: 'yes', act: { do: 'ops', ops: [{ op: 'entry.move', id: e.id, day: plan.day }] } }, { label: 'No, enough', is: 'no', act: { do: 'say', words: 'Good. The time is yours.' } }]); }
        break;
      }
      case 'gone': { const g = await db.asUser(userId, async (tx) => goneOf(tx, await here(tx, userId, now()))); said.push(...goneWords(g, plan.day)); out.items.push(...g.things.filter((t) => !t.done).map((t) => t.id)); if (g.things.length) offer([{ label: 'Go through it', act: { do: 'say', words: '' }, go: '/missed' }]); break; }
      case 'gap': {
        const l = fits(plan, a.minutes), HOW = { whole: 'all of it', bit: 'a piece of it', early: 'from another day', goal: 'a little of it' };
        said.push(l.length ? `This fits into ${mins(a.minutes)}.` : `Nothing in your plan fits into ${mins(a.minutes)}. The time is yours.`); out.items.push(...l.map((f) => f.item.id));
        out.rows.push(...l.map((f) => `${f.item.title}: ${mins(f.minutes)}, ${HOW[f.how]}`)); offer(l.filter((f) => f.how === 'whole' || f.how === 'bit').slice(0, 3).map((f) => ({ label: `Begin ${f.item.title}`.slice(0, 40), act: { do: 'say', words: '' }, go: `/focus/${f.item.id}` })));
        break;
      }
      case 'folder': {
        const f = plan.folders.find((x) => x.id === a.id), s = f && projectOf(plan, f.id, await db.asUser(userId, (tx) => doneBelow(tx, f.id)));
        if (f) { said.push(s ? `${f.name}: ${s.words.join(' ')}` : `Nothing is to do in ${f.name}.`); out.items.push(...(s?.items ?? []).slice(0, 5).map((i) => i.id)); offer([{ label: 'Open it', act: { do: 'say', words: '' }, go: `/folders/${f.id}` }]); }
        break;
      }
      case 'say': if (a.words) said.push(a.words); if (a.go) offer([{ label: 'Open it', act: { do: 'say', words: '' }, go: a.go }]); break;
      case 'ask': said.push(a.words); offer(a.picks); break;
      // The words themselves, never what somebody makes of them. They are only shown, and do not go back to the AI with the talk.
      case 'find': {
        const hits = await search(db, userId, a.text), at = (id: string | null) => plan.folders.find((f) => f.id === id)?.name, first = hits.find((h) => h.folder);
        said.push(hits.length ? `I found this about ${a.text}.` : `Nothing about ${a.text} is in your notes and papers.`);
        out.rows.push(...hits.slice(0, 5).map((h) => `${h.kind === 'page' ? `Your page in ${h.name}` : h.kind === 'done' ? `${h.name}, done` : `${h.name}${at(h.folder) ? `, in ${at(h.folder)}` : ''}`}${h.line ? `: ${h.line}` : ''}`));
        if (first) offer([{ label: `Open ${at(first.folder) ?? 'the folder'}`.slice(0, 40), act: { do: 'say', words: '' }, go: `/folders/${first.folder}${first.kind === 'done' ? '' : `#${first.kind === 'page' ? 'own' : first.id}`}` }]);
        break;
      }
      case 'letter': { const { id } = await inbox.submit(userId, { kind: 'text', name: 'From the chat', pages: [{ text: a.text }] }); said.push('It is in your Inbox. I read it there and show you what I found, before anything goes into the plan.'); offer([{ label: 'Open it', act: { do: 'say', words: '' }, go: `/inbox/${id}` }]); break; }
    }
    return { ...out, text: said.filter(Boolean).join(' ') || 'All right.', items: [...new Set(out.items)] };
  }

  async function reply(userId: string, m: NewLine, l: Row[]): Promise<Reply> {
    const tz = await db.asUser(userId, async (tx) => (await here(tx, userId, now())).tz), p = await changes.plan(userId), q = asked(l), near = l.slice(-NEAR);
    const take = async (n: number): Promise<Act> => { await db.asUser(userId, (tx) => tx.update(messages).set({ data: { ...q!.data, picked: n } }).where(and(eq(messages.id, q!.id)))); return q!.data.picks![n]!.act; };
    const first: Act[] = [];
    let text = m.text.trim();
    if (m.pick) {
      if (q?.id !== m.pick.id || q.data.picked !== undefined || !q.data.picks![m.pick.n]) return { text: 'That question is over already. Nothing was changed.', rows: [], picks: [], items: [] };
      first.push(await take(m.pick.n)); text = '';
    } else if (q && q.data.picked === undefined && near.includes(q)) {
      const a = answers(text, q.data.picks!);
      if (a && (q === l.at(-1) || q.data.picks![a.n]!.is)) { first.push(await take(a.n)); text = a.rest; }
    }
    if (!text) return perform(userId, m.id, first, p, tz);
    if (first[0]?.do === 'say') first.pop(); // "Nah, actually ...": what comes after it is the answer
    if (text.length > LONG || text.split('\n').filter((x) => x.trim()).length > NEAR) return perform(userId, m.id, [...first, { do: 'letter', text }], p, tz);

    // "What if I am away on Friday?": the same sentence, but only tried (TRY-1)
    const trying = WHAT_IF.test(text); if (trying) text = text.replace(WHAT_IF, '');
    const passed = PASSED_ON.test(text), act = passed ? null : understand(text, p, near.findLast((r) => r.who === 'app' && r.data.items?.length === 1)?.data.items![0]);
    if (act) return perform(userId, m.id, [...first, act], p, tz, { trying });
    const words = near.map((r) => ({ who: r.who, text: r.text })), ask = around(p, tz, now(), words, text, await notesFor(db, userId, `${words.filter((w) => w.who === 'me').map((w) => w.text).join('\n')}\n${text}`)), r = await llm.complete({ prompt: promptOf('chat'), text: ask.text, schema: Meant, book: createBook(db, userId) });
    if (!r.ok) { const f = first.length ? await perform(userId, m.id, first, p, tz) : null; return { text: [f?.text, DOWN[r.why]].filter(Boolean).join(' '), rows: [...(f?.rows ?? []), ...EXAMPLES], picks: f?.picks.length ? f.picks : r.why === 'full' || r.why === 'down' ? [{ label: 'Read it later', act: { do: 'letter', text } }] : [], items: f?.items ?? [], ...(f?.change && { change: f.change }) }; }
    const { acts, notes, say } = actsOf(r.data, ask.list, p, tz, text, words.filter((w) => w.who === 'me').map((w) => w.text).join('\n'));
    if (!first.length && !acts.length) return { ...(say ? { text: say, rows: [] } : { text: DOWN.unclear, rows: EXAMPLES }), picks: [], items: [], by: r.prompt };
    return { ...await perform(userId, m.id, [...first, ...acts], p, tz, { careful: passed, trying, notes }), by: r.prompt };
  }

  return {
    lines,
    /** One sentence, or one tap on an answer. The same id a second time gives the same answer and changes nothing twice. */
    say(userId: string, m: NewLine): Promise<Line[]> {
      const run = (busy.get(userId) ?? Promise.resolve()).catch(() => undefined).then(async () => {
        let l = await rows(userId);
        if (l.some((r) => r.data.to === m.id)) return lines(userId);
        if (!l.some((r) => r.id === m.id)) await keep(userId, { id: m.id, who: 'me', text: m.text.replaceAll('\0', ''), data: {} });
        l = l.filter((r) => r.id !== m.id);
        // The server stopped right after the change and before the answer: say what was done, do not do it again
        const [did] = await db.asUser(userId, (tx) => tx.select({ id: changeSets.id, summary: changeSets.summary, ops: changeSets.ops }).from(changeSets).where(eq(changeSets.idempotencyKey, m.id)));
        const r: Reply = did ? { text: did.summary, rows: [], picks: [], items: about(did.ops, await changes.plan(userId)), change: did.id } : await reply(userId, m, l);
        await keep(userId, { id: crypto.randomUUID(), who: 'app', text: r.text, data: { to: m.id, by: r.by ?? 'code', ...(r.did !== undefined && { did: r.did }), ...(r.rows.length && { rows: r.rows }), ...(r.picks.length && { picks: r.picks }), ...(r.change && { change: r.change }), ...(r.items.length && { items: r.items }) } });
        return lines(userId);
      });
      busy.set(userId, run);
      void run.catch(() => undefined).finally(() => { if (busy.get(userId) === run) busy.delete(userId); });
      return run;
    },
  };
}
export type Chat = ReturnType<typeof createChat>;
