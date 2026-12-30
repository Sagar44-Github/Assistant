import type { Box, Read } from '@app/reader';
import { caller } from './call.ts';
import type { Ask, Extra, Opened } from './pages.ts';

const ask = caller<Ask>(() => new Worker(new URL('./pages.ts', import.meta.url), { type: 'module' })), LONG = 2400; let next = 0;
export type Pdf = Opened & { /** A page or a part of it as a picture */ picture(page: number, box: Box): Promise<ImageBitmap>; write(extra: Extra[]): Promise<Read>; close(): Promise<void> };

async function drawer(file: Blob) {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  GlobalWorkerOptions.workerSrc = worker.default;
  // public/pdf: two decoders for scans, copied from pdfjs-dist 6.5.438. Copy them again when the package changes.
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false, wasmUrl: '/pdf/', enableXfa: false });
  return { d: await task.promise, end: () => task.destroy() };
}
async function drawn(page: import('pdfjs-dist').PDFPageProxy, b: Box, scale: number) {
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(b.w * scale)); canvas.height = Math.max(1, Math.round(b.h * scale));
  const task = page.render({ canvas, viewport: page.getViewport({ scale, offsetX: -b.x * scale, offsetY: -b.y * scale }) }), late = window.setTimeout(() => task.cancel(), 20_000);
  try { await task.promise; } finally { clearTimeout(late); page.cleanup(); }
  return canvas;
}
/** One piece of a page, to show it. `part` is in ‰ of the page. */
export async function pagePicture(file: Blob, n: number, part: Box, wide: number): Promise<string> {
  const doc = await drawer(file);
  try {
    const page = await doc.d.getPage(n + 1), { width: W, height: H } = page.getViewport({ scale: 1 }), b = { x: (part.x / 1000) * W, y: (part.y / 1000) * H, w: (part.w / 1000) * W, h: (part.h / 1000) * H };
    return (await drawn(page, b, Math.min(wide / b.w, 4))).toDataURL('image/jpeg', 0.85);
  } finally { await doc.end(); }
}

/** A PDF: its words come from the worker. Only when a part of it is a picture, this part is drawn here. */
export async function openPdf(file: Blob, most: number, tell?: (share: number) => void): Promise<Pdf> {
  const key = ++next, opened = await ask<Opened>({ do: 'open', key, file, most }, tell, [], 300_000);
  let doc: ReturnType<typeof drawer> | null = null;
  return {
    ...opened, write: (extra) => ask<Read>({ do: 'write', key, extra }),
    async close() { void ask({ do: 'close', key }).catch(() => null); await doc?.then((x) => x.end()).catch(() => null); },
    async picture(n, b) {
      const page = await (await (doc ??= drawer(file))).d.getPage(n + 1);
      return createImageBitmap(await drawn(page, b, Math.min(LONG / Math.max(b.w, b.h), 6)));
    },
  };
}
