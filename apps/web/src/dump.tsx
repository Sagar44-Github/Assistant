import { MOST, type NewLetter } from '@app/domain';
import { Button, Sheet } from '@app/ui';
import { type FormEvent, useRef, useState } from 'react';
import { api } from './api.ts';
import { type Part, partOf, Unreadable } from './files.ts';
import { said } from './pages.tsx';

type Props = { onSent(id: string): void; onHand(): void; onClose(): void };
let draft = ''; // a tap beside the sheet must not cost a long text

/** Anything goes in here (CAP-1, CAP-2): a text, a photo, a PDF. What is in it together becomes one letter in the Inbox. */
export const Dump = ({ open, ...rest }: Props & { open: boolean }) => <Sheet title="Throw something in" open={open} onClose={rest.onClose}><Slot {...rest} /></Sheet>;
function Slot({ onSent, onHand, onClose }: Props) {
  const [text, write] = useState(draft), [parts, put] = useState<Part[]>([]), [busy, wait] = useState(''), [wrong, tell] = useState(''), camera = useRef<HTMLInputElement>(null), files = useRef<HTMLInputElement>(null);
  const type = (s: string) => { draft = s; write(s); };
  const take = async (list: Iterable<File>) => {
    tell('');
    let all = parts;
    for (const file of list) {
      wait(`I open ${file.name || 'the picture'}…`);
      try {
        const next = [...all, await partOf(file)], pages = next.flatMap((p) => p.pages);
        if (pages.length > MOST.pages || pages.filter((p) => 'picture' in p).length > MOST.pictures) throw new Unreadable(`That is too much at once: ${MOST.pictures} pictures and ${MOST.pages} pages are the most. Throw the rest in after this.`);
        put(all = next);
      } catch (e) { tell(e instanceof Unreadable ? e.message : 'I cannot open this. Try a photo of it, or paste its text.'); }
    }
    wait('');
  };
  const paste = async () => {
    tell('');
    const images: File[] = [];
    try {
      for (const c of await navigator.clipboard.read()) {
        const image = c.types.find((t) => t.startsWith('image/'));
        if (c.types.includes('text/plain')) { const s = await (await c.getType('text/plain')).text(); type(text ? `${text}\n${s}` : s); }
        else if (image) images.push(new File([await c.getType(image)], 'A picture', { type: image }));
      }
    } catch { tell('I may not look at what you copied. Hold your finger on the field and choose Paste.'); }
    if (images.length) await take(images);
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const words = text.trim(), pages: NewLetter['pages'] = [...(words ? [{ text: words }] : []), ...parts.flatMap((p) => p.pages)], first = words.split('\n')[0]!.trim();
    if (!pages.length) return tell('Write something, or give me a photo or a file.');
    if (pages.reduce((n, p) => n + ('text' in p ? p.text.length : 0), 0) > MOST.letters) return tell('That is too long for one letter. Throw it in as two.');
    wait('I put it on the table…'); tell('');
    try {
      const { id } = await api.throwIn({ kind: parts[0]?.kind ?? 'text', name: parts[0]?.name ?? (first.length > 60 ? `${first.slice(0, 57).trim()}…` : first), pages });
      draft = ''; onSent(id);
    } catch (x) { wait(''); tell(said(x)); } // everything stays where it is
  };
  const pick = (list: HTMLInputElement) => { void take([...list.files!]); list.value = ''; };
  return (
    <form className="form" onSubmit={(e) => void send(e)}>
      <label><span className="unseen">What is it?</span><textarea className="dump" data-first="" value={text} maxLength={MOST.letters} placeholder="A message, a notice, a few words. I look for dates and for things to do." onChange={(e) => type(e.target.value)}
        onPaste={(e) => { if (e.clipboardData.files.length && !e.clipboardData.types.includes('text/plain')) { e.preventDefault(); void take([...e.clipboardData.files]); } }} /></label>
      {parts.length > 0 && <ul className="list parts">{parts.map((p, k) => <li key={k}><span><b>{p.name}</b><span className="small">{p.note ?? (p.kind === 'photo' ? 'A photo' : `${p.pages.length} ${p.pages.length === 1 ? 'page' : 'pages'}`)}</span></span><Button aria-label={`Take ${p.name} out`} onClick={() => put(parts.filter((x) => x !== p))}>Take out</Button></li>)}</ul>}
      <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={(e) => pick(e.target)} />
      <input ref={files} hidden type="file" multiple accept="image/*,application/pdf,text/plain,.txt,.md,.csv" onChange={(e) => pick(e.target)} />
      <div className="actions"><Button onClick={() => camera.current?.click()}>Take a photo</Button><Button onClick={() => files.current?.click()}>Photo, PDF or file</Button><Button onClick={() => void paste()}>Paste</Button></div>
      <p className={wrong ? 'alarm' : 'small'} role={wrong ? 'alert' : 'status'}>{wrong || busy}</p>
      <div className="actions"><Button look="main" type="submit" disabled={!!busy}>Read it</Button><Button onClick={onHand}>Fill it in by hand</Button><Button onClick={onClose}>Leave it</Button></div>
    </form>
  );
}
