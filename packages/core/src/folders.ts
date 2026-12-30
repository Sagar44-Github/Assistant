import { and, asc, eq, folders, inArray, inboxSources, isNull, items, papers, sql, type Tx } from '@app/db';
import { AppError, below, inside, type InverseOp, KINDS_OF_PAPER, misplaced, names, type Op, ROOM, rows } from '@app/domain';
import type { Now } from './planning.ts';

type Mine = Extract<Op, { op: `folder.${string}` | 'folders.sort' | `paper.${string}` | 'letter.file' }> | Extract<InverseOp, { op: `folder.${string}` | 'folders.sort' | `paper.${string}` }>;
export const isMine = (o: Op | InverseOp): o is Mine => /^(folders?\.|paper\.|letter\.file)/.test(o.op);
const many = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`, meanwhile = () => new AppError('CHANGED_MEANWHILE', 'This changed in the meantime. Look again.');

/** How many things are finished in it and in the folders below */
export async function doneBelow(tx: Tx, id: string) {
  const all = await tx.select({ id: folders.id, up: folders.upId, name: folders.name }).from(folders).where(isNull(folders.goneAt));
  return tx.$count(items, and(inArray(items.folderId, below(all, id)), eq(items.status, 'done'), eq(items.type, 'work')));
}
export const allFolders = (tx: Tx) => tx.select({ id: folders.id, up: folders.upId, name: folders.name, away: folders.away, sort: folders.sort, usedAt: folders.usedAt, page: sql<boolean>`${folders.page} is not null` }).from(folders).where(isNull(folders.goneAt)).orderBy(asc(folders.sort), asc(folders.name));
export async function folderOf(tx: Tx, id: string) { const [f] = await tx.select().from(folders).where(and(eq(folders.id, id), isNull(folders.goneAt))); if (!f) throw new AppError('VALIDATION_FAILED', 'That folder is gone.'); return f; }
const used = (tx: Tx, id: string, n: Now) => tx.update(folders).set({ usedAt: n.at }).where(eq(folders.id, id)); // only for "nobody was here for weeks", so an undo leaves it
const paperOf = async (tx: Tx, id: string) => { const [p] = await tx.select().from(papers).where(and(eq(papers.id, id), isNull(papers.goneAt))); if (!p) throw meanwhile(); return p; };
const dated = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, k.endsWith('At') && typeof v === 'string' ? new Date(v) : v]));

/** Folders and papers. Every step has its exact opposite, like all changes. None of them touches the plan. */
export async function runFolder(tx: Tx, n: Now, op: Mine): Promise<{ back: InverseOp | InverseOp[]; words?: string }> {
  switch (op.op) {
    case 'folder.create': {
      const l = await allFolders(tx), wrong = l.length >= ROOM.folders ? `${ROOM.folders} folders are the most.` : misplaced(l, null, op.up);
      if (wrong) throw new AppError('VALIDATION_FAILED', wrong);
      await tx.insert(folders).values({ id: op.id, userId: n.userId, upId: op.up, name: op.name, sort: inside(l, op.up).length, usedAt: n.at, createdAt: n.at });
      return { back: { op: 'folder.gone', id: op.id }, words: `The folder ${op.name} is new${op.up ? ` in ${l.find((f) => f.id === op.up)!.name}` : ''}.` };
    }
    case 'folder.gone': // it was new a moment ago
      await tx.delete(folders).where(eq(folders.id, op.id));
      return { back: [] };
    case 'folder.update': {
      const f = await folderOf(tx, op.id), l = await allFolders(tx), wrong = op.up !== undefined ? misplaced(l, f.id, op.up) : '';
      if (wrong) throw new AppError('VALIDATION_FAILED', wrong);
      await tx.update(folders).set({ ...(op.name !== undefined && { name: op.name }), ...(op.up !== undefined && { upId: op.up, sort: inside(l, op.up).length }), away: op.away ?? f.away, usedAt: n.at }).where(eq(folders.id, f.id));
      const name = op.name ?? f.name;
      return { back: { op: 'folder.put', id: f.id, row: { name: f.name, upId: f.upId, sort: f.sort, away: f.away, usedAt: f.usedAt } }, words: op.up !== undefined ? (op.up ? `${name} is in ${l.find((x) => x.id === op.up)!.name} now.` : `${name} stands on its own now.`) : op.away !== undefined ? (op.away ? `${name} is put away. You find it at the end of all folders.` : `${name} is back on its shelf.`) : `The folder is called ${name} now.` };
    }
    case 'folder.put':
      await tx.update(folders).set(dated(op.row)).where(eq(folders.id, op.id));
      return { back: op };
    case 'folders.sort': {
      const l = (await allFolders(tx)).filter((f) => op.ids.includes(f.id));
      if (l.length !== op.ids.length || l.some((f) => f.up !== l[0]!.up)) throw meanwhile();
      for (const [sort, id] of op.ids.entries()) await tx.update(folders).set({ sort }).where(eq(folders.id, id));
      return { back: { op: 'folders.sort', ids: l.map((f) => f.id) }, words: 'Your folders have a new order.' };
    }
    case 'folder.write': {
      const f = await folderOf(tx, op.id), page = rows(op.page).length || op.page.content.some((b) => b.type === 'horizontalRule') ? op.page : null;
      await tx.update(folders).set({ page, usedAt: n.at, away: false }).where(eq(folders.id, f.id));
      return { back: { op: 'folder.put', id: f.id, row: { page: f.page, usedAt: f.usedAt, away: f.away } }, words: page ? `Your page in ${f.name} is saved.` : `Your page in ${f.name} is empty now.` };
    }
    case 'folder.drop': {
      const f = await folderOf(tx, op.id), theirs = { items: await tx.select({ id: items.id, status: items.status }).from(items).where(eq(items.folderId, f.id)), folders: inside(await allFolders(tx), f.id), papers: await tx.select({ id: papers.id }).from(papers).where(and(eq(papers.folderId, f.id), isNull(papers.goneAt))) };
      const ids = (l: { id: string }[]) => l.map((x) => x.id), up = f.upId ? (await folderOf(tx, f.upId)).name : null, open = theirs.items.filter((i) => i.status === 'open').length, move = [open && many(open, 'task'), theirs.folders.length && many(theirs.folders.length, 'folder')].filter((s) => !!s) as string[];
      await tx.update(folders).set({ goneAt: n.at }).where(eq(folders.id, f.id));
      await tx.update(items).set({ folderId: f.upId }).where(eq(items.folderId, f.id));
      await tx.update(folders).set({ upId: f.upId }).where(eq(folders.upId, f.id));
      await tx.update(papers).set({ goneAt: n.at }).where(and(eq(papers.folderId, f.id), isNull(papers.goneAt)));
      const gone = [theirs.papers.length && many(theirs.papers.length, 'paper'), f.page && 'your page'].filter((s) => !!s) as string[];
      return { back: { op: 'folder.back', id: f.id, items: ids(theirs.items), folders: ids(theirs.folders), papers: ids(theirs.papers) }, words: [`${f.name} is deleted.`, gone.length && `${names(gone).replace(/^./, (c) => c.toUpperCase())} in it ${theirs.papers.length + (f.page ? 1 : 0) > 1 ? 'go' : 'goes'} with it.`, move.length && `${names(move)} from it ${open + theirs.folders.length > 1 ? (up ? 'move' : 'stay') : up ? 'moves' : 'stays'}${up ? ` to ${up}` : ', in no folder'}.`].filter(Boolean).join(' ') };
    }
    case 'folder.back': {
      const [f] = await tx.update(folders).set({ goneAt: null }).where(eq(folders.id, op.id)).returning();
      if (!f) throw new AppError('CHANGED_MEANWHILE', 'That was too long ago. The folder is really gone.');
      if (op.items.length) await tx.update(items).set({ folderId: f.id }).where(inArray(items.id, op.items));
      if (op.folders.length) await tx.update(folders).set({ upId: f.id }).where(inArray(folders.id, op.folders));
      if (op.papers.length) await tx.update(papers).set({ goneAt: null }).where(inArray(papers.id, op.papers));
      return { back: [] };
    }
    case 'paper.link': {
      const f = await folderOf(tx, op.folder);
      await tx.insert(papers).values({ id: op.id, userId: n.userId, folderId: f.id, form: 'link', kind: 'material', name: op.name, url: op.url, createdAt: n.at });
      await used(tx, f.id, n);
      return { back: { op: 'paper.drop', id: op.id }, words: `The link ${op.name} lies in ${f.name} now.` };
    }
    case 'paper.set': {
      const p = await paperOf(tx, op.id), { name, kind, used: use } = op, f = op.folder && op.folder !== p.folderId ? await folderOf(tx, op.folder) : null;
      if (!f && !p.folderId) throw meanwhile();
      await tx.update(papers).set({ ...(f && { folderId: f.id }), ...(name && { name }), ...(kind && { kind }), ...(use !== undefined && { used: use || null }) }).where(eq(papers.id, p.id));
      if (f) await used(tx, f.id, n);
      return { back: { op: 'paper.put', id: p.id, row: { folderId: p.folderId, name: p.name, kind: p.kind, used: p.used } }, words: f ? `${name ?? p.name} lies in ${f.name} now.` : name && name !== p.name ? `It is called ${name} now.` : kind && kind !== p.kind ? `${p.name}: ${KINDS_OF_PAPER[kind].toLowerCase()}.` : use !== undefined ? `The note on ${p.name} is saved.` : 'Nothing changed.' };
    }
    case 'paper.put': // what it holds stays, only where it lies and how it is called goes back
      await tx.update(papers).set(dated(op.row)).where(eq(papers.id, op.id));
      return { back: op };
    case 'paper.drop': {
      const p = await paperOf(tx, op.id);
      await tx.update(papers).set({ goneAt: n.at }).where(eq(papers.id, p.id));
      return { back: { op: 'paper.put', id: p.id, row: { goneAt: null } }, words: `${p.name} is deleted. What I made out of it stays.` };
    }
    case 'letter.file': {
      const f = await folderOf(tx, op.folder), [l] = await tx.select().from(inboxSources).where(eq(inboxSources.id, op.id)), text = l?.pages.flatMap((p) => ('text' in p ? [p.text] : [])).join('\n\n').trim();
      if (!l) throw meanwhile();
      const came = await tx.select().from(papers).where(and(eq(papers.letterId, l.id), isNull(papers.goneAt))), id = l.id;
      await used(tx, f.id, n);
      if (came.length) {
        await tx.update(papers).set({ folderId: f.id, kind: op.kind }).where(inArray(papers.id, came.map((p) => p.id)));
        return { back: came.map((p) => ({ op: 'paper.put', id: p.id, row: { folderId: p.folderId, kind: p.kind } })), words: `${came.length > 1 ? many(came.length, 'paper') : came[0]!.name} ${came.length > 1 ? 'lie' : 'lies'} in ${f.name} now.` };
      }
      if (!text) throw new AppError('VALIDATION_FAILED', 'There are no words in it to keep yet.');
      await tx.insert(papers).values({ id, userId: n.userId, folderId: f.id, letterId: l.id, form: 'text', kind: op.kind, name: l.name, words: text, createdAt: n.at });
      return { back: { op: 'paper.drop', id }, words: `${l.name} lies in ${f.name} now.` };
    }
  }
}
