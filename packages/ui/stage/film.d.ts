import type { Archive, Day, Street, Table } from './index.d.ts';
/** What the timeline of the page moves. w, h and d are logarithms, so that a zoom feels even. */
export type View = {
  place: PlaceName;
  /** The tower: what must fit into the free place (x, y the middle, w, h), where the eye is (px, py, d) */
  x: number; y: number; w: number; h: number; px: number; py: number; d: number; plane: number;
  /** The free place on the screen, as parts of it */
  hx: number; hy: number; hw: number; hh: number;
  /** Where it gets dark for the words: from the left, from below, from above */
  side: number; foot: number; head: number;
  /** 0: the picture is there, 1: every window is dark */
  dark: number;
  /** Archive: how far down the corridor. All others: a slow push into the picture, 1 is none. */
  z: number; zoom: number;
};
export type PlaceName = 'tower' | 'mail' | 'archive' | 'week' | 'flat' | 'board';
type Unit = { id: string; rooms: { x1: number; y: number }[]; room: { risk: boolean }; worker: { state: string; person: { detail(yes: boolean): void } } };
export type Film = {
  tower: { ready: boolean; still: boolean; units: Map<string, Unit>; eye?: { s: number; left: number; top: number }; goal: { dawn: number; city: number; blind: number; door: number }; focus(id: string | null): void; show(ids: string[]): void; guests(quick: boolean): void; lineAt(): number };
  places: { mail?: { show(t: Table, fresh?: boolean): void; enter(): void }; archive?: { show(a: Archive): void }; week?: { set(d: Street['days']): void; dark(): void; px(i: number): number; step: number; view?: { s: number } }; flat?: { show(ids: string[]): void; watch(seconds?: number): void; rest(): void }; board?: { show(b: { words: string[]; font: string; read(): { box: number[]; rows: { id: string; x: number; y: number; h: number; up: boolean }[]; slots: never[] } }): void } };
  day: Day;
  size(w: number, h: number): void;
  hole: (place: PlaceName) => { x: number; y: number; w: number; h: number };
  /** The letter board is drawn for a phone. This makes it bigger on a big screen. */
  board: number;
  /** True while other places get ready: then it does not judge how fast the device is. */
  busy: boolean;
  open(day: Day, step?: (n: number) => void, view?: View): Promise<void>;
  make(name: Exclude<PlaceName, 'tower'>): Promise<unknown>;
  warm(name: PlaceName): Promise<void>;
  draw(view: View, now: number, moving?: boolean): boolean;
  light(id: string, on: boolean, quick?: boolean): void;
  ground(on: boolean, quick?: boolean): void;
  near(id: string): Promise<void> | undefined;
  leave(id: string): void;
  home(id: string): void;
  hit(x: number, y: number): string | null;
  quality: number;
  stop(): void;
};
export const WIDE: number, GROUND: number;
export function level(floor: number): number;
/** Throws when the device cannot draw 3D. */
export function createFilm(host: HTMLElement, options?: { onLost?(): void }): Film;
