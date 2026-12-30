import { type Ask as Spot, type Pixels, repaired, type Sheet } from '@app/reader';
import { answering } from './call.ts';
import { engineOf, readPicture, shelved } from './engine.ts';

// Everything heavy about pictures happens here, beside the page, so the page never stops.

export type Ask = { do: 'ready' } | { do: 'load' } | { do: 'see'; picture: Blob | ImageBitmap; page: number; /** It is a scan out of a file, not a photo of a table with a page on it */ scan: boolean; /** Read the words too */ read: boolean } | { do: 'cut'; pieces: Piece[] };
/** A line, and the picture it is in. `on`: where this picture lies on its page, in thousandths. */
export type Piece = { picture: Blob; on: [number, number, number, number]; spot: Pick<Spot, 'x' | 'y' | 'w' | 'h'> };
export type Look = { /** Straight, cut out and evenly lit */ picture: Blob; /** As it was taken, but smaller and without what the camera wrote into it */ own: Blob; w: number; h: number; /** Why it should be taken again */ bad: string | null; sheet?: Sheet };

const MOST = 2600, LONG = 1900, SMALL = 1600;
/** Smaller, and nothing but the picture itself */
const jpeg = (a: OffscreenCanvas) => { const k = Math.min(1, SMALL / Math.max(a.width, a.height)); if (k === 1) return a.convertToBlob({ type: 'image/jpeg', quality: 0.82 }); const b = new OffscreenCanvas(Math.round(a.width * k), Math.round(a.height * k)), g = b.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, b.width, b.height); return b.convertToBlob({ type: 'image/jpeg', quality: 0.82 }); };
const canvasOf = (p: Pixels) => { const a = new OffscreenCanvas(p.w, p.h); a.getContext('2d')!.putImageData(new ImageData(p.d as Uint8ClampedArray<ArrayBuffer>, p.w, p.h), 0, 0); return a; };

async function see(a: Ask & { do: 'see' }): Promise<Look> {
  const image = a.picture instanceof Blob ? await createImageBitmap(a.picture, { imageOrientation: 'from-image' }) : a.picture, k = Math.min(1, MOST / Math.max(image.width, image.height)), canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k))), g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, canvas.width, canvas.height); image.close();
  const { width: w, height: h, data: d } = g.getImageData(0, 0, canvas.width, canvas.height), fixed = repaired({ w, h, d }, LONG, a.scan), { page, sheet } = a.read ? await readPicture(await engineOf(), fixed.page, a.page) : { page: fixed.page, sheet: undefined };
  return { picture: await jpeg(canvasOf(page)), own: await jpeg(canvas), w: page.w, h: page.h, bad: a.scan ? null : fixed.bad, ...(sheet && { sheet }) };
}

/** The doubtful lines under each other in one picture, each with its number, so one question is enough for all of them */
async function cut(pieces: Piece[]): Promise<Blob> {
  const open = new Map<Blob, ImageBitmap>(), W = 1400, SIDE = 64, HIGH = 54, STEP = 66, c = new OffscreenCanvas(W, pieces.length * STEP), g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height); g.imageSmoothingQuality = 'high'; g.font = '600 26px sans-serif'; g.textBaseline = 'middle';
  for (const [k, { picture, on: [X, Y, w0, h0], spot }] of pieces.entries()) {
    const image = open.get(picture) ?? await createImageBitmap(picture); open.set(picture, image);
    const kx = image.width / (w0 || 1000), ky = image.height / (h0 || 1000), h = spot.h * ky, x = Math.max(0, (spot.x - X) * kx - h * 0.5), y = Math.max(0, (spot.y - Y) * ky - h * 0.3), w = Math.min(image.width - x, spot.w * kx + h), H = Math.min(image.height - y, h * 1.6), z = Math.min(HIGH / H, (W - SIDE - 10) / w, 3);
    g.fillStyle = '#000'; g.fillText(`${k + 1}`, 8, k * STEP + STEP / 2); g.fillStyle = '#999'; g.fillRect(0, (k + 1) * STEP - 1, W, 1);
    g.drawImage(image, x, y, w, H, SIDE, k * STEP + (STEP - H * z) / 2, w * z, H * z);
  }
  for (const i of open.values()) i.close();
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}

answering<Ask>(async (a, tell) => (a.do === 'ready' ? shelved() : a.do === 'load' ? engineOf(tell).then(() => true) : a.do === 'cut' ? cut(a.pieces) : see(a)));
