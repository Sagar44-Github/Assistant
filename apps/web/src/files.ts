import { MOST, type NewLetter, type NewPage } from '@app/domain';
import { documentOf } from '@app/reader';
import type { Original } from './outbox.ts';
import { openPdf } from './reading/pdf.ts';

export type { Original };

/** Said to the user as it is. */
export class Unreadable extends Error {}
export type Part = { kind: NewLetter['kind']; name: string; pages: NewPage[]; /** What was left out */ note?: string; /** As it is kept in a folder: a PDF as it came, a photo drawn again without its place */ file?: Original };

const BIG = 1_400_000; // letters of a picture, a little below what the server takes
/** Drawn again and smaller. What the camera wrote into the file, such as the place, is gone with that. */
function draw(w: number, h: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void): NewPage {
  const k = Math.min(1, MOST.side / Math.max(w, h)), c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  paint(g, c.width, c.height);
  return { picture: [0.85, 0.7, 0.5, 0.3].map((q) => c.toDataURL('image/jpeg', q)).find((url) => url.length < BIG)! };
}
async function photo(file: File) {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Unreadable('I cannot open this picture. A JPEG or a PNG works.'); });
  try { return draw(image.width, image.height, (g, w, h) => g.drawImage(image, 0, 0, w, h)); } finally { image.close(); }
}

/** A PDF gives its words in the order one reads them (`packages/reader`). Only what is a picture in it, or has broken letters, goes on as a picture. */
async function pdf(file: File, name: string): Promise<Part> {
  const doc = await openPdf(file, MOST.pages).catch((e: Error) => { throw new Unreadable(e.name === 'PasswordException' ? `${name} has a password. I cannot open it.` : `I cannot open ${name}. Is it a whole PDF?`); });
  try {
    const { pages: read, hidden } = documentOf(doc.sheets.map((s) => (s.garbled ? { ...s, words: [], rules: [], holes: [] } : s))), pages: NewPage[] = []; let pictures = 0, left = 0;
    for (const [k, sheet] of doc.sheets.entries()) {
      const leaf = read[k]!, holes = sheet.garbled ? [undefined] : sheet.holes.filter((b) => b.w * b.h > 0.2 * sheet.w * sheet.h);
      if (leaf.text) pages.push(leaf);
      for (const box of holes) {
        if (pictures === MOST.pictures) { left++; continue; }
        const canvas = await doc.picture(sheet.page, box).catch(() => null);
        if (!canvas) { left++; continue; }
        pictures++; pages.push(draw(canvas.width, canvas.height, (g, w, h) => g.drawImage(canvas, 0, 0, w, h)));
      }
    }
    const note = [doc.total > MOST.pages && `I take the first ${MOST.pages} of ${doc.total} pages.`, left && `${left} pictures in it are left out, ${MOST.pictures} at once is the most.`, doc.broken.length && `I cannot open page ${doc.broken.join(', ')}.`, hidden.length > 3 && 'It has words that one cannot see. I did not use them.'].filter(Boolean).join(' ');
    return { kind: 'pdf', name, pages, file: { form: 'pdf', name, blob: file }, ...(note && { note }) };
  } finally { await doc.close(); }
}

/** Makes pages out of a file, here on this device. What it is says its content, not its name. */
export async function partOf(file: File): Promise<Part> {
  const name = file.name.trim().slice(0, 120) || 'A photo', head = new Uint8Array(await file.slice(0, 1024).arrayBuffer()), is = (at: number, ...bytes: number[]) => bytes.every((b, k) => head[at + k] === b);
  if (file.size > MOST.megabytes * 1e6) throw new Unreadable(`${name} is over ${MOST.megabytes} MB, that is too much.`);
  if (is(0, 0x25, 0x50, 0x44, 0x46)) return pdf(file, name);
  if (is(0, 0xff, 0xd8, 0xff) || is(0, 0x89, 0x50, 0x4e, 0x47) || (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50))) { const page = await photo(file), jpeg = atob((page as { picture: string }).picture.split(',')[1]!); return { kind: 'photo', name, pages: [page], file: { form: 'photo', name, blob: new Blob([Uint8Array.from(jpeg, (c) => c.charCodeAt(0))]) } }; }
  if (file.type.startsWith('image/')) throw new Unreadable('I cannot open this kind of picture. A JPEG or a PNG works.');
  let text = '';
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()).trim(); } catch { /* not a text */ }
  if (!text || text.includes('\0')) throw new Unreadable(`I can read photos, PDFs and plain text. ${name} is none of them.`);
  return { kind: 'file', name, pages: [{ text: text.slice(0, MOST.letters) }], ...(text.length > MOST.letters && { note: `${name} is very long. I take the first part.` }) };
}

/** Everything that came in together is one letter. */
export function letterOf(text: string, parts: Part[]): NewLetter {
  const words = text.trim(), pages: NewPage[] = [...(words ? [{ text: words }] : []), ...parts.flatMap((p) => p.pages)], first = words.split('\n')[0]!.trim();
  if (!pages.length) throw new Unreadable('Write something, or give me a photo or a file.');
  if (pages.length > MOST.pages + 1 || pages.filter((p) => 'picture' in p).length > MOST.pictures) throw new Unreadable(`That is too much at once: ${MOST.pictures} pictures and ${MOST.pages} pages are the most.`);
  if (pages.reduce((n, p) => n + ('text' in p ? p.text.length : 0), 0) > MOST.letters) throw new Unreadable('That is too long for one letter. Throw it in as two.');
  return { kind: parts[0]?.kind ?? 'text', name: parts[0]?.name ?? (first.length > 60 ? `${first.slice(0, 57).trim()}…` : first), pages };
}
