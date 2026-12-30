import { caller } from './call.ts';
import type { Ask, Look, Piece } from './worker.ts';

export type { Look, Piece };
/** What comes over the line, once: the two models, and what runs them */
export const MEGABYTES = 30;
const ask = caller<Ask>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));

let here: boolean | null = null;
/** Are the models on this device? Nothing is loaded by asking. */
export const canRead = async () => here ??= await ask<boolean>({ do: 'ready' }).catch(() => false);
/** Loads them once. They stay on this device. */
export const learnToRead = async (tell: (share: number) => void) => { try { here = await ask<boolean>({ do: 'load' }, tell, [], 600_000); void navigator.storage.persist?.().catch(() => false); return here; } catch { return false; } };

/** Straightens a picture, and reads its words if the models are here. `null`: this device cannot do it, everything goes on as before. `scan`: it is a picture out of a file, not a photo. */
export const look = async (picture: Blob | ImageBitmap, page: number, scan = false): Promise<Look | null> => ask<Look>({ do: 'see', picture, page, scan, read: await canRead() }, undefined, picture instanceof ImageBitmap ? [picture] : []).catch(() => null);
/** Many lines as one picture, each with its number */
export const cutOf = (pieces: Piece[]) => ask<Blob>({ do: 'cut', pieces });
