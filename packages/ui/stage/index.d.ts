/** One task as the building sees it. All of it is worked out before: the building never plans anything. */
export type SceneTask = {
  id: string;
  type: 'task' | 'goal';
  /** One window is five minutes. */
  min: number;
  /** One of the 27 scenes, see the design system, section 3. */
  scene: string;
  done: boolean;
  /** 0 to 1: how much of it is finished. */
  u: number;
  /** Finish by, in minutes since midnight. */
  by?: number;
  risk?: boolean;
};
export type Day = {
  /** Minutes since midnight. */
  now: number;
  tasks: SceneTask[];
  goals: SceneTask[];
  /** The brass line, in minutes. 0 hides it. */
  capacity: number;
  /** Found no room today: they wait at the door. */
  waiting: { id: string; scene: string }[];
  /** The next fixed thing, on the ground floor. */
  event: { id: string; scene: string } | null;
  late: boolean;
  offline: boolean;
  sick: boolean;
  /** Finished projects, the newest first. They stand in front of the house (MEM-4). `size`: 0 to 1 */
  plants?: { seed: number; size: number }[];
  /** The real weather, everything from 0 to 1 (WEA-1). Empty: a fine rain, as always. */
  sky?: { rain: number; snow: number; cloud: number; fog: number; storm: boolean; /** Snow lies on the house */ white: number; warm: boolean; season: 'spring' | 'autumn' | null } | null;
};
/** A usual day, in minutes from 4 AM (240) to 4 AM (1680). */
export type SillDay = { wake: number; sleep: number; blocks: { at: number; len: number; kind: 'breakfast' | 'meal' | 'sport' | 'away' | 'own' }[] };
/** The own window from outside: a weekday (0) on the left, a day of the weekend (1) on the right. `quick`: jump to the minute. */
export type Sill = { days: [SillDay, SillDay]; side: 0 | 1; minute: number; quick?: boolean };
/** Seven days as seven buildings along the street. A new `from` switches all lights on again. */
export type Street = { from: string; /** The chosen one, 0 to 6 */ sel: number; days: { /** The brass line, in minutes */ cap: number; event: boolean; tasks: { id: string; min: number; scene: string }[] }[] };
/** The key board. One hook for each thing, exactly beside its words, in pixels from the top of what scrolls. `out`: the key is gone, its room has light. */
export type Keys = { rows: { id: string; x: number; y: number; tag: string; out: boolean }[]; box: { x: number; w: number; h: number }; /** How far the words are scrolled */ read(): number };
/** The call board. One small window for each message, beside its words. `on`: its flag has fallen, nobody looked at it yet. */
export type Bells = { rows: { id: string; x: number; y: number; kind: 'brief' | 'check' | 'event' | 'deadline'; on: boolean }[]; box: Keys['box']; read(): number };
/** The letter board. The letters are drawn exactly where the words of the page are, so `read` is asked for every picture. `up`: the line in the hand. */
export type Letters = { words: string[]; font: string; read(): { box: [x: number, y: number, w: number, h: number]; rows: { id: string; x: number; y: number; h: number; up: boolean }[]; slots: { x: number; y: number; h: number }[] } | null };
/** The left luggage. One case for each thing without a date. `fix`: for how many days it waits, that is its dust. `carry`: this one gets its tag and is taken away. */
export type Luggage = { rows: { id: string; x: number; y: number; fix: number }[]; carry: { id: string; tag: string } | null; box: Keys['box']; read(): number };
/** The fuse box. `fix`: what sits beside the words. `on`: its place, 0 or 1 for a switch and a lamp, 0 to 1 for a gauge, one of `n` for a dial. */
export type Fuses = { rows: { id: string; x: number; y: number; fix: 'dial' | 'switch' | 'gauge' | 'lamp' | 'push'; on: number; n?: number; bad?: boolean; red?: boolean }[]; box: Keys['box']; read(): number };
/** One window for each day of a month, drawn onto the windows of the page. `pad`: empty places before the first. `load`: 1 is full. `ev`: 1 something is on that day, 2 an exam. */
export type Month = { month: string; pad: number; days: { load: number; ev: number; past: boolean; over: boolean; seed: number }[]; read(): { x: number; y: number; w: number; h: number }[] };
/** The sorting table. `days`: the names on the pigeonholes, one more is for later. `hole`: which one a found thing goes into. The open letter has its words, and `marks` where the things were found. */
export type Table = { days: string[]; open: { id: string; /** The thing that is looked at */ n: number } | null; letters: { id: string; from: string; what: string; note: boolean; finds: { state: 'open' | 'kept' | 'gone'; hole: number }[]; text?: string; marks?: { at: number; to: number; n: number }[] }[] };
/** The wall of the roof terrace. A plant for each finished project, or `n` for a month: a frame with so many lit windows, twelve at most. */
export type Terrace = { rows: { id: string; x: number; y: number; seed: number; size: number; n: number }[]; box: Keys['box']; read(): number };
/** A place that is not the building itself. */
/** Your flat, with the building across the street. `ids`: rooms that would change, they breathe until you decide. `changed`: another value, and you look over there for a moment. */
export type Flat = { ids: string[]; changed: string | null };
/** The archive in the cellar. `signs`: the folders on the shelves, `hot`: something is due soon, `dark`: nobody was here for weeks. `desk`: the papers of the open folder lie there, each with its own first words or its photo. */
export type Archive = { folder: string | null; name: string; desk: boolean; /** This one is held up to the eyes */ picked: string | null; signs: { id: string; name: string; hot: boolean; dark: boolean }[]; papers: { id: string; look: 'syllabus' | 'timetable' | 'material' | 'notes' | 'other' | 'photo' | 'link' | 'own'; name: string; words: string; photo?: string; rows?: { kind: 'text' | 'head' | 'point' | 'open' | 'done'; text: string }[] }[] };
export type Visit = ({ at: 'garden' } & Terrace) | ({ at: 'folders' } & Archive) | ({ at: 'chat' } & Flat) | ({ at: 'routine' } & Sill) | ({ at: 'week' } & Street) | ({ at: 'why' } & Keys) | ({ at: 'calls' } & Bells) | ({ at: 'prio' } & Letters) | ({ at: 'later' } & Luggage) | ({ at: 'settings' } & Fuses) | ({ at: 'month' } & Month) | ({ at: 'inbox' } & Table);
export type Building = {
  /** The day changed. On the first call the building is put up, floor by floor. */
  show(day: Day): Promise<void>;
  /** Another place instead of the building, or null for the building. */
  visit(to: Visit | null): Promise<void>;
  /** The free place on the screen, in pixels. The words lie around it on the dark part. */
  place(hole: { x: number; y: number; w: number; h: number }): void;
  /** One thing: the camera flies across the street to its window. `task`: work, which has a dark room when it is not planned for today. 'door': the front door, where waits what found no room. null: back to the whole building. */
  look(at: { id: string; scene: string; task: boolean } | 'door' | null): void;
  /** Another page without this picture is open. */
  pause(yes: boolean): void;
  effects(level: 'full' | 'light'): void;
  stop(): void;
};
/** Throws when the device cannot draw 3D. Then the words are enough. */
export function createBuilding(host: HTMLElement, options?: { effects?: 'full' | 'light'; onTap?(id: string): void /** `@day/3` is the fourth building of the week, `@letter/…` lies on the table, `@find/0` is the first thing in the open letter, `@folder/…` is a sign in the archive, `@paper/…` lies on the desk */; /** The first room can be seen. */ onReady?(): void; onLost?(): void; /** The cord of the blinds: how far it is pulled, in pixels. null: let go. */ onCord?(dy: number | null): void; /** Where the brass line lies now, in pixels from above. null: it cannot be seen. */ onLine?(y: number | null): void; /** Where the first building of the week begins and how far it is to the next, in pixels. */ onStreet?(x: number, step: number): void }): Building;
