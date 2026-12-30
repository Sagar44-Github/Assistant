// Every word knows where it comes from (D45): page, box, who read it, how sure. Nothing here knows a browser, a network or a clock.

/** data: the file says it itself. pdf: a word inside a PDF. ocr: the reader on the phone. ai: the photo model. */
export const READERS = ['data', 'pdf', 'ocr', 'ai'] as const;
export type Reader = (typeof READERS)[number];
/** From the upper left corner, in units of the page */
export type Box = { x: number; y: number; w: number; h: number };
export type Word = Box & { t: string; page: number; by: Reader; /** 0 to 1 */ sure: number; bold?: boolean; /** Places of letters that can be another one */ odd?: number[]; /** Nobody can see it: white, tiny, covered or beside the page */ unseen?: true; /** Written upwards or downwards */ turned?: true; /** Where it is in the picture, if the page there was not flat. The other place is the one on a flat page, for rows and tables. */ seen?: Box };
/** A drawn line, straight across or straight down */
export type Rule = { x1: number; y1: number; x2: number; y2: number };
export type Sheet = { page: number; w: number; h: number; words: Word[]; rules: Rule[]; /** Parts that are only a picture, so their words are missing */ holes: Box[]; /** The letters look right, but the file tells others */ garbled?: true };

/** Below this a word is shown as doubtful */
export const SURE = 0.9;
export const right = (b: Box) => b.x + b.w, bottom = (b: Box) => b.y + b.h, midX = (b: Box) => b.x + b.w / 2, midY = (b: Box) => b.y + b.h / 2;
export const around = (all: Box[]): Box => { const x = Math.min(...all.map((b) => b.x)), y = Math.min(...all.map((b) => b.y)); return { x, y, w: Math.max(...all.map(right)) - x, h: Math.max(...all.map(bottom)) - y }; };
export const inside = (b: Box, x: number, y: number) => x >= b.x && x <= right(b) && y >= b.y && y <= bottom(b);
export const median = (l: number[]) => (l.length ? [...l].sort((a, b) => a - b)[l.length >> 1]! : 0);
export const say = (words: Word[]) => words.map((w) => w.t).join(' ');
