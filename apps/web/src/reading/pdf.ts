import { type Box, type Font, type Note, type Sheet, sheetOf } from '@app/reader';

export type Pdf = { total: number; sheets: Sheet[]; /** Pages that could not be opened */ broken: number[]; picture(page: number, box?: Box): Promise<HTMLCanvasElement>; close(): Promise<void> };
const TIME = 20_000, LONG = 2400;
const within = <T>(p: Promise<T>, ms = TIME) => { let t = 0; return Promise.race([p, new Promise<never>((_, no) => { t = window.setTimeout(() => no(new Error('slow')), ms); })]).finally(() => clearTimeout(t)); };

/** Opens a PDF and reads the places of its words. The library is only loaded when somebody has a PDF. It runs no scripts and follows no links. */
export async function openPdf(file: Blob, most: number, tell?: (page: number, of: number) => void): Promise<Pdf> {
  const [{ getDocument, GlobalWorkerOptions, AnnotationMode }, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  GlobalWorkerOptions.workerSrc = worker.default;
  // public/pdf: two decoders for scans, copied from pdfjs-dist 6.5.438. Copy them again when the package changes.
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false, wasmUrl: '/pdf/', enableXfa: false });
  try {
    const doc = await within(task.promise), sheets: Sheet[] = [], broken: number[] = [], total = doc.numPages, count = Math.min(total, most);
    const read = async (n: number): Promise<Sheet> => {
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
      tell?.(n, count);
      try { sheets.push(await within(read(n))); } catch { broken.push(n); }
      if (n % 2 === 0) await new Promise((r) => setTimeout(r)); // the page stays usable
    }
    return { total, sheets, broken, close: () => task.destroy().then(() => undefined), async picture(n, box) {
      const page = await doc.getPage(n + 1), size = page.getViewport({ scale: 1 }), b = box ?? { x: 0, y: 0, w: size.width, h: size.height }, scale = Math.min(LONG / Math.max(b.w, b.h), 6), canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(b.w * scale)); canvas.height = Math.max(1, Math.round(b.h * scale));
      await within(page.render({ canvas, viewport: page.getViewport({ scale, offsetX: -b.x * scale, offsetY: -b.y * scale }) }).promise);
      page.cleanup();
      return canvas;
    } };
  } catch (e) { await task.destroy(); throw e; }
}
