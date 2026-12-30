import { MOST, type NewLetter, type NewPage } from '@app/domain';
import { asksOf, documentOf, type Leaf, placed, poor, say } from '@app/reader';
import type { Original } from './outbox.ts';
import { canRead, cutOf, look, type Piece } from './reading/eyes.ts';
import type { Extra } from './reading/pages.ts';
import { openPdf } from './reading/pdf.ts';

export type { Original };

/** Said to the user as it is. */
export class Unreadable extends Error {}
export type Part = { kind: NewLetter['kind']; name: string; pages: NewPage[]; /** Doubtful lines, for a second reader */ help?: NewPage; /** What was left out */ note?: string; /** The photo should be taken again, and why */ bad?: string; /** Has pictures that this device could read itself, if it had the models */ unread?: File; /** As it is kept in a folder: a PDF as it came, a photo drawn again without its place */ file?: Original };

const BIG = 1_400_000; // letters of a picture, a little below what the server takes
/** Drawn again and smaller. What the camera wrote into the file, such as the place, is gone with that. */
function draw(w: number, h: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void): NewPage {
  const k = Math.min(1, MOST.side / Math.max(w, h)), c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  paint(g, c.width, c.height);
  return { picture: [0.85, 0.7, 0.5, 0.3].map((q) => c.toDataURL('image/jpeg', q)).find((url) => url.length < BIG)! };
}
async function drawn(source: Blob | ImageBitmap): Promise<NewPage> {
  const image = await createImageBitmap(source, { imageOrientation: 'from-image' }).catch(() => { throw new Unreadable('I cannot open this picture. A JPEG or a PNG works.'); });
  try { return draw(image.width, image.height, (g, w, h) => g.drawImage(image, 0, 0, w, h)); } finally { image.close(); }
}
const urlOf = (b: Blob) => new Promise<string>((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result as string); r.onerror = () => no(new Unreadable('I cannot open this picture.')); r.readAsDataURL(b); });
const pictureOf = async (b: Blob): Promise<NewPage> => { const picture = await urlOf(b); return picture.length < BIG ? { picture } : drawn(b); };
/** The lines that are not sure, all in one picture. Only these leave the device, not the whole page. */
async function helpFor(leaves: Leaf[], pages: number[], pictures: { page: number; blob: Blob; on: Piece['on'] }[]): Promise<NewPage | undefined> {
  const all = leaves.flatMap((l, k) => asksOf(l).flatMap((a) => { const p = pictures.find((q) => q.page === l.from[0]?.[2] && a.x + a.w / 2 >= q.on[0] && a.x + a.w / 2 <= q.on[0] + q.on[2] && a.y + a.h / 2 >= q.on[1] && a.y + a.h / 2 <= q.on[1] + q.on[3]); return p ? [{ line: [pages[k]!, a.at, a.to] as [number, number, number], piece: { picture: p.blob, on: p.on, spot: a } }] : []; })).slice(0, 24);
  if (!all.length) return undefined;
  const picture = await cutOf(all.map((a) => a.piece)).then(urlOf).catch(() => ''); // without it the words stay marked
  return picture && picture.length < BIG ? { picture, lines: all.map((a) => a.line) } : undefined;
}
/** A photo is straightened and read here on the device. What it cannot read well goes on as a picture. */
async function photo(file: File, name: string): Promise<Part> {
  const seen = await look(file, 0), good = seen?.sheet && !poor(seen.sheet) ? documentOf([seen.sheet]).pages[0] : undefined, own = seen ? null : await drawn(file);
  const guess = seen?.sheet && !good ? say(seen.sheet.words).slice(0, 20_000) : '', help = good?.text ? await helpFor([good], [0], [{ page: 0, blob: seen!.picture, on: [0, 0, 1000, 1000] }]) : undefined;
  return { kind: 'photo', name, pages: [good?.text ? good : own ?? { ...await pictureOf(seen!.picture), ...(guess && { guess }) } as NewPage], ...(help && { help }), file: { form: 'photo', name, blob: seen?.own ?? new Blob([Uint8Array.from(atob((own as { picture: string }).picture.split(',')[1]!), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }) }, ...(seen?.bad && { bad: seen.bad }), ...(!seen?.sheet && { unread: file }) };
}

/** A PDF gives its words in the order one reads them (`packages/reader`). What is a picture in it, or has broken letters, is read like a photo. */
async function pdf(file: File, name: string): Promise<Part> {
  const doc = await openPdf(file, MOST.pages).catch((e: Error) => { throw new Unreadable(e.message === 'PasswordException' ? `${name} has a password. I cannot open it.` : `I cannot open ${name}. Is it a whole PDF?`); });
  try {
    const extra: Extra[] = [], pictures = new Map<number, NewPage[]>(), shots: { page: number; blob: Blob; on: Piece['on'] }[] = [], able = doc.pages.some((p) => p.holes.length) && await canRead(); let many = 0, left = 0, unread = false;
    for (const { page, w, h, holes } of doc.pages) for (const box of holes) {
      const big = box.w * box.h > 0.2 * w * h;
      if (!able && !big) continue; // a small picture is mostly a logo
      const part = await doc.picture(page, box).catch(() => null), seen = part && await look(part, page, true);
      if (seen?.sheet && !poor(seen.sheet)) { extra.push({ page, ...placed(seen.sheet, box) }); shots.push({ page, blob: seen.picture, on: [box.x / w, box.y / h, box.w / w, box.h / h].map((v) => Math.round(v * 1000)) as Piece['on'] }); continue; }
      if (!big) continue;
      unread ||= !able;
      const kept = seen?.picture ?? null;
      if (!part || many === MOST.pictures) { left++; continue; }
      many++; pictures.set(page, [...(pictures.get(page) ?? []), kept ? await pictureOf(kept) : await doc.picture(page, box).then(drawn)]); // the first drawing went to the worker
    }
    const { pages: read, hidden } = await doc.write(extra), where: number[] = [], pages = doc.pages.reduce<NewPage[]>((l, s, k) => { where.push(l.length); return [...l, ...(read[k]!.text ? [read[k]!] : []), ...(pictures.get(s.page) ?? [])]; }, []), help = shots.length ? await helpFor(read, where, shots) : undefined;
    const note = [doc.total > MOST.pages && `I take the first ${MOST.pages} of ${doc.total} pages.`, left && `${left} pictures in it are left out, ${MOST.pictures} at once is the most.`, doc.broken.length && `I cannot open page ${doc.broken.join(', ')}.`, hidden.length > 3 && 'It has words that one cannot see. I did not use them.'].filter(Boolean).join(' ');
    return { kind: 'pdf', name, pages, ...(help && { help }), file: { form: 'pdf', name, blob: file }, ...(note && { note }), ...(unread && { unread: file }) };
  } finally { await doc.close(); }
}

/** Makes pages out of a file, here on this device. What it is says its content, not its name. */
export async function partOf(file: File): Promise<Part> {
  const name = file.name.trim().slice(0, 120) || 'A photo', head = new Uint8Array(await file.slice(0, 1024).arrayBuffer()), is = (at: number, ...bytes: number[]) => bytes.every((b, k) => head[at + k] === b);
  if (file.size > MOST.megabytes * 1e6) throw new Unreadable(`${name} is over ${MOST.megabytes} MB, that is too much.`);
  if (is(0, 0x25, 0x50, 0x44, 0x46)) return pdf(file, name);
  if (is(0, 0xff, 0xd8, 0xff) || is(0, 0x89, 0x50, 0x4e, 0x47) || (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50))) return photo(file, name);
  if (file.type.startsWith('image/')) throw new Unreadable('I cannot open this kind of picture. A JPEG or a PNG works.');
  let text = '';
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()).trim(); } catch { /* not a text */ }
  if (!text || text.includes('\0')) throw new Unreadable(`I can read photos, PDFs and plain text. ${name} is none of them.`);
  return { kind: 'file', name, pages: [{ text: text.slice(0, MOST.letters) }], ...(text.length > MOST.letters && { note: `${name} is very long. I take the first part.` }) };
}

/** Everything that came in together is one letter. */
export function letterOf(text: string, parts: Part[]): NewLetter {
  const words = text.trim(), own: NewPage[] = words ? [{ text: words }] : [], start = parts.map((_, k) => own.length + parts.slice(0, k).reduce((n, p) => n + p.pages.length, 0)), pages: NewPage[] = [...own, ...parts.flatMap((p) => p.pages), ...parts.flatMap((p, k) => (p.help && 'lines' in p.help ? [{ ...p.help, lines: p.help.lines.map(([n, a, b]): [number, number, number] => [n + start[k]!, a, b]) }] : []))], first = words.split('\n')[0]!.trim();
  if (!pages.length) throw new Unreadable('Write something, or give me a photo or a file.');
  if (pages.length > MOST.pages + 1 || pages.filter((p) => 'picture' in p).length > MOST.pictures) throw new Unreadable(`That is too much at once: ${MOST.pictures} pictures and ${MOST.pages} pages are the most.`);
  if (pages.reduce((n, p) => n + ('text' in p ? p.text.length : 0), 0) > MOST.letters) throw new Unreadable('That is too long for one letter. Throw it in as two.');
  return { kind: parts[0]?.kind ?? 'text', name: parts[0]?.name ?? (first.length > 60 ? `${first.slice(0, 57).trim()}…` : first), pages };
}
