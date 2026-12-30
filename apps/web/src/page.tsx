import { type Folder, OwnPage, type Plan } from '@app/domain';
import { Button } from '@app/ui';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import Mention from '@tiptap/extension-mention';
import { PluginKey, TextSelection } from '@tiptap/pm/state';
import { type Editor, EditorContent, Extension, type JSONContent, Node, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Suggestion, { type SuggestionProps } from '@tiptap/suggestion';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { Send } from './changes.ts';
import { remember, stored } from './device.ts';
import { type Say, said } from './pages.tsx';

/** A box that stands out, for what must not be missed */
const Callout = Node.create({ name: 'callout', group: 'block', content: 'block+', defining: true, parseHTML: () => [{ tag: 'aside' }], renderHTML: () => ['aside', 0] });
const BLOCKS: [name: string, about: string, make: (e: Editor) => void][] = [
  ['Text', 'Just write', (e) => e.chain().focus().setParagraph().run()],
  ['Heading', 'A bigger line', (e) => e.chain().focus().setHeading({ level: 2 }).run()],
  ['Tick box', 'Something to tick off', (e) => e.chain().focus().toggleTaskList().run()],
  ['List', 'One point below the other', (e) => e.chain().focus().toggleBulletList().run()],
  ['Numbers', 'First, second, third', (e) => e.chain().focus().toggleOrderedList().run()],
  ['Fold', 'A line that hides more', (e) => e.chain().focus().setDetails().run()],
  ['Box', 'It must not be missed', (e) => e.chain().focus().wrapIn('callout').run()],
  ['Quote', 'Somebody else said it', (e) => e.chain().focus().toggleBlockquote().run()],
  ['Line', 'Between two parts', (e) => e.chain().focus().setHorizontalRule().run()],
];
const asContent = (p: OwnPage | null) => (p ?? { type: 'doc', content: [{ type: 'paragraph' }] }) as JSONContent;
type Row = { key: string; name: string; about: string; run(): void };
type Menu = { rows: Row[]; on: number } | null;

/** Your page in a folder: write, "/" for blocks, "@" for a task (04, section 7.10). It saves itself when you leave it, and until then every letter is safe on this phone. */
export function Own({ folder, page, plan, send, say, onOpen }: { folder: Folder; page: OwnPage | null; plan: Plan; send: Send; say: Say; onOpen(id: string): void }) {
  const q = useQueryClient(), place = `page/${folder.id}`, [menu, show] = useState<Menu>(null), now = useRef<Menu>(null), things = useRef(plan.items), box = useRef<HTMLDivElement>(null);
  const [first] = useState(() => { const d = OwnPage.safeParse(JSON.parse(stored(place) ?? 'null')); return d.success ? d.data : null; }), was = useRef(JSON.stringify(page)); // what the server has
  useEffect(() => { things.current = plan.items; });
  // eslint-disable-next-line react-hooks/refs -- they are read later, when a key is pressed, never while drawing
  const [extensions] = useState(() => {
    const set = (m: Menu) => { now.current = m; show(m); };
    // the menu is drawn by the page itself. The keyboard stays in the text and only moves the light.
    const render = <T,>(rows: (p: SuggestionProps<T>) => Row[]) => () => ({
      onStart: (p: SuggestionProps<T>) => set({ rows: rows(p), on: 0 }), onUpdate: (p: SuggestionProps<T>) => set({ rows: rows(p), on: 0 }), onExit: () => set(null),
      onKeyDown: ({ event: e }: { event: KeyboardEvent }) => { const m = now.current; if (!m?.rows.length) return false; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { set({ ...m, on: (m.on + (e.key === 'ArrowDown' ? 1 : m.rows.length - 1)) % m.rows.length }); return true; } if (e.key === 'Enter' || e.key === 'Tab') { m.rows[m.on]!.run(); return true; } return false; },
    });
    const Slash = Extension.create({ name: 'slash', addProseMirrorPlugins() {
      return [Suggestion<(typeof BLOCKS)[number], (typeof BLOCKS)[number]>({ editor: this.editor, pluginKey: new PluginKey('slash'), char: '/', startOfLine: true, items: ({ query }) => BLOCKS.filter(([n]) => n.toLowerCase().startsWith(query.toLowerCase())), command: ({ editor, range, props }) => { editor.chain().focus().deleteRange(range).run(); props[2](editor); }, render: render((p) => p.items.map((b) => ({ key: b[0], name: b[0], about: b[1], run: () => p.command(b) }))) })];
    } });
    return [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, defaultProtocol: 'https', protocols: ['http', 'https'] } }), TaskList, TaskItem.configure({ nested: true, a11y: { checkboxLabel: (n) => `Done: ${n.textContent || 'empty line'}` } }), Details.configure({ persist: true }), DetailsSummary, DetailsContent, Callout, Slash,
      Mention.configure({ renderText: ({ node }) => String(node.attrs['label']), renderHTML: ({ node }) => ['a', { href: `/items/${node.attrs['id']}` }, String(node.attrs['label'])], suggestion: { items: ({ query }) => things.current.filter((i) => i.title.toLowerCase().includes(query.toLowerCase())).slice(0, 6), render: render<{ id: string; title: string }>((p) => p.items.map((i) => ({ key: i.id, name: i.title, about: '', run: () => p.command({ id: i.id, label: i.title } as never) }))) } }),
    ];
  });
  const editor = useEditor({
    extensions, content: asContent(first ?? page), injectCSS: false,
    editorProps: { attributes: { 'aria-label': `Your page in ${folder.name}`, role: 'textbox', 'aria-multiline': 'true' }, handleClickOn: (_v, _p, node) => { if (node.type.name === 'mention') { onOpen(String(node.attrs['id'])); return true; } return false; } },
    onUpdate: ({ editor: e }) => remember(place, JSON.stringify(e.getJSON())),
  });

  // saved when the text is left, the app is hidden, or the page is closed
  const save = useRef(() => {});
  useEffect(() => {
    save.current = () => {
      const text = stored(place), next = text ? OwnPage.safeParse(JSON.parse(text)) : null;
      if (!next) return;
      if (!next.success) return say(next.error.issues.find((i) => i.message.startsWith('This page'))?.message ?? 'This page cannot be saved. Take out what you put in last.');
      if (JSON.stringify(next.data) === was.current) return remember(place, null);
      const before = was.current; was.current = JSON.stringify(next.data);
      void send({ op: 'folder.write', id: folder.id, page: next.data }).then(() => { if (stored(place) === text) remember(place, null); q.setQueryData<{ page: OwnPage | null }>(['folder', folder.id], (o) => o && { ...o, page: next.data }); }).catch((e) => { was.current = before; say(`${said(e)} What you wrote is safe on this phone.`); });
    };
  });
  useEffect(() => {
    const hide = () => { if (document.hidden) save.current(); };
    if (first) save.current(); // it was not saved the last time
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); save.current(); };
  }, [first]);
  // taken back with "Undo", or changed somewhere else
  useEffect(() => { const next = JSON.stringify(page); if (stored(place) || next === was.current) return; was.current = next; editor?.commands.setContent(asContent(page), { emitUpdate: false }); }, [page, editor, place]);
  useEffect(() => { box.current?.querySelector('.slashes [aria-current=true]')?.scrollIntoView({ block: 'nearest' }); }, [menu]);

  /** The block in which the cursor is changes places with its neighbour */
  const move = (by: -1 | 1) => editor?.chain().focus().command(({ state, tr, dispatch }) => {
    const { $from } = state.selection, n = $from.index(0), other = n + by, doc = state.doc; if (other < 0 || other >= doc.childCount) return false;
    const a = Math.min(n, other), one = doc.child(a), two = doc.child(a + 1); let at = 0; for (let i = 0; i < a; i++) at += doc.child(i).nodeSize;
    if (dispatch) { tr.replaceWith(at, at + one.nodeSize + two.nodeSize, [two, one]); const start = by < 0 ? at : at + two.nodeSize; tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(start + $from.pos - $from.before(1), tr.doc.content.size)))); }
    return true;
  }).run();
  return (
    <div ref={box} className="own" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) save.current(); }}>
      <EditorContent editor={editor} />
      {menu && menu.rows.length > 0 && <div className="slashes" role="group" aria-label="What to put in">{menu.rows.map((r, n) => <button key={r.key} type="button" aria-current={n === menu.on || undefined} onPointerDown={(e) => e.preventDefault()} onClick={r.run}><b>{r.name}</b>{r.about}</button>)}</div>}
      <div className="actions" role="toolbar" aria-label="Write" onPointerDown={(e) => e.preventDefault()}>
        <Button onClick={() => { const empty = !editor?.state.selection.$from.parent.textContent; editor?.chain().focus().command(({ commands }) => (empty ? true : commands.splitBlock())).insertContent('/').run(); }}>Add a block</Button><Button onClick={() => editor?.chain().focus().toggleBold().run()}>Bold</Button><Button onClick={() => move(-1)}>Up</Button><Button onClick={() => move(1)}>Down</Button>
      </div>
      <p className="small">I read this page when I guess how long something takes.</p>
    </div>
  );
}
