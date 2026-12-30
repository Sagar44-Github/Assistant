import { MOST, type NewLetter, type NewPage } from '@app/domain';

/** Said to the user as it is. */
export class Unreadable extends Error {}
export type Part = { kind: NewLetter['kind']; name: string; pages: NewPage[]; /** What was left out */ note?: string; /** As it is kept in a folder: a PDF as it came, a photo drawn again without its place */ file?: Original };
export type Original = { form: 'pdf' | 'photo'; name: string; blob: Blob };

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

/** A page with words gives its words, a scanned page gives a picture. The reader (pdf.js) is only loaded when somebody has a PDF. */
async function pdf(file: File, name: string): Promise<Part> {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  GlobalWorkerOptions.workerSrc = worker.default;
  // public/pdf: two decoders for scans, copied from pdfjs-dist 6.5.438. Copy them again when the package changes.
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false, wasmUrl: '/pdf/', enableXfa: false });
  try {
    const doc = await task.promise.catch((e: Error) => { throw new Unreadable(e.name === 'PasswordException' ? `${name} has a password. I cannot open it.` : `I cannot open ${name}. Is it a whole PDF?`); });
    const pages: NewPage[] = []; let pictures = 0, left = 0;
    for (let n = 1; n <= Math.min(doc.numPages, MOST.pages); n++) {
      const page = await doc.getPage(n), text = (await page.getTextContent()).items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join('').trim();
      // a table loses its columns as text, and with them the days. So a timetable is read as a picture.
      const week = new Set(text.toLowerCase().match(/\b(?:mon|tue|wed|thu|fri|sat)/g)).size >= 3;
      if (text.length >= 20 && (!week || pictures === MOST.pictures)) pages.push({ text });
      else if (pictures === MOST.pictures) left++;
      else {
        pictures++;
        const size = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: MOST.side / Math.max(size.width, size.height) }), canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
        await page.render({ canvas, viewport }).promise;
        pages.push(draw(canvas.width, canvas.height, (g, w, h) => g.drawImage(canvas, 0, 0, w, h)));
      }
      page.cleanup();
    }
    const note = [doc.numPages > MOST.pages && `I take the first ${MOST.pages} of ${doc.numPages} pages.`, left && `${left} scanned pages are left out, ${MOST.pictures} at once is the most.`].filter(Boolean).join(' ');
    return { kind: 'pdf', name, pages, file: { form: 'pdf', name, blob: file }, ...(note && { note }) };
  } finally { await task.destroy(); }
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
