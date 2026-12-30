import { documentOf, type Font, type Note, type Read, type Rule, type Sheet, sheetOf, type Word } from '@app/reader';
import { answering } from './call.ts';

// The words of a PDF, read beside the page, so the page never stops. The pictures in it are drawn in pdf.ts.

/** What is a picture in a page, or was read out of one */
export type Holes = Pick<Sheet, 'page' | 'w' | 'h' | 'holes'>;
export type Extra = { page: number; words: Word[]; rules: Rule[] };
export type Opened = { total: number; /** Pages that could not be opened */ broken: number[]; pages: Holes[] };
export type Ask = { do: 'open'; key: number; file: Blob; most: number } | { do: 'write'; key: number; extra: Extra[] } | { do: 'close'; key: number };

const within = <T>(p: Promise<T>, ms = 20_000) => { let t = 0; return Promise.race([p, new Promise<never>((_, no) => { t = self.setTimeout(() => no(new Error('slow')), ms); })]).finally(() => clearTimeout(t)); };
/** Opens a PDF and reads the places of its words. It runs no scripts and follows no links. */
async function read(file: Blob, most: number, tell: (share: number) => void): Promise<{ total: number; sheets: Sheet[]; broken: number[] }> {
  const [{ getDocument, GlobalWorkerOptions, AnnotationMode }, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  GlobalWorkerOptions.workerSrc = worker.default;
  // public/pdf: two decoders for scans, copied from pdfjs-dist 6.5.438. Copy them again when the package changes.
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false, wasmUrl: '/pdf/', enableXfa: false, disableFontFace: true /* nothing is drawn here */ });
  try {
    const doc = await within(task.promise), sheets: Sheet[] = [], broken: number[] = [], total = doc.numPages, count = Math.min(total, most);
    const one = async (n: number): Promise<Sheet> => {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), [ops, notes] = await Promise.all([page.getOperatorList({ annotationMode: AnnotationMode.DISABLE }), page.getAnnotations().catch(() => [])]), fonts = new Map<string, Font>();
      const names = new Set(ops.fnArray.flatMap((fn: number, k: number) => (fn === 37 ? [ops.argsArray[k][0] as string] : fn === 9 ? (ops.argsArray[k][0] as [string, [string]][]).flatMap(([key, v]) => (key === 'Font' ? [v[0]] : [])) : [])));
      await Promise.all([...names].map((name) => new Promise<void>((yes) => { page.commonObjs.get(name, (f: Font | null) => { if (f && typeof f === 'object') fonts.set(name, { fontMatrix: f.fontMatrix, bold: !!f.bold, black: !!f.black, vertical: !!f.vertical, name: f.name ?? '' }); yes(); }); })));
      const told = (notes as { subtype: string; fieldType?: string; fieldValue?: unknown; checkBox?: boolean; hidden?: boolean; contentsObj?: { str: string }; rect: number[] }[]).flatMap((a): Note[] => {
        if (a.hidden) return [];
        if (a.subtype === 'Widget') return typeof a.fieldValue === 'string' && a.fieldValue.trim() && (a.fieldType === 'Tx' || a.fieldType === 'Ch') ? [{ text: a.fieldValue.slice(0, 2000), rect: a.rect }] : a.checkBox && a.fieldValue && a.fieldValue !== 'Off' ? [{ text: '[x]', rect: a.rect }] : [];
        const text = a.contentsObj?.str.trim().slice(0, 2000);
        return text && (a.subtype === 'FreeText' || a.subtype === 'Text') ? [{ text, rect: a.rect, loose: a.subtype === 'Text' }] : [];
      });
      const sheet = sheetOf(n - 1, view.transform, view.width, view.height, { fn: ops.fnArray, args: ops.argsArray, font: (name) => fonts.get(name) }, told);
      page.cleanup();
      return sheet;
    };
    for (let n = 1; n <= count; n++) {
      try { sheets.push(await within(one(n))); } catch { broken.push(n); }
      tell(n / count);
    }
    return { total, sheets, broken };
  } finally { await task.destroy(); }
}

const open = new Map<number, Sheet[]>();
answering<Ask>(async (a, tell): Promise<Opened | Read | null> => {
  if (a.do === 'close') { open.delete(a.key); return null; }
  if (a.do === 'write') return documentOf(open.get(a.key)!.map((s) => { const more = a.extra.filter((e) => e.page === s.page); return { ...s, words: [...s.words, ...more.flatMap((e) => e.words)], rules: [...s.rules, ...more.flatMap((e) => e.rules)] }; }));
  const { total, broken, sheets } = await read(a.file, a.most, tell);
  open.set(a.key, sheets.map((s) => (s.garbled ? { ...s, words: [], rules: [], holes: [{ x: 0, y: 0, w: s.w, h: s.h }] } : s))); // broken letters: the page is read like a photo
  return { total, broken, pages: open.get(a.key)!.map(({ page, w, h, holes }) => ({ page, w, h, holes })) };
});
