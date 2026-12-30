import type { Day, Street, Table, Visit } from '@app/ui/stage';
import type { PlaceName, View } from '@app/ui/film';
import { gsap } from 'gsap';

// What happens on this page, and where the camera is. Everything is counted in story time:
// part 0 runs from 0 to 1, the way to the next part from 1 to 2, part 1 from 2 to 3, and so on.
export const PARTS = ['evening', 'letters', 'plan', 'rooms', 'folders', 'week', 'talk', 'rules', 'night'] as const;
export type Part = (typeof PARTS)[number];
export const PLACES: PlaceName[] = ['tower', 'mail', 'tower', 'tower', 'archive', 'week', 'flat', 'board', 'tower'];
/** Story time of a moment in a part. */
export const at = (part: Part, p = 0) => PARTS.indexOf(part) * 2 + p;

// ---------- one made-up evening ----------
const task = (id: string, min: number, scene: string, by: number) => ({ id, type: 'task' as const, min, scene, done: false, u: 0.2, by });
export const EVENING: Day = {
  now: 19 * 60 + 10, capacity: 300, late: false, offline: false, sick: false, goals: [], waiting: [], event: { id: 'physics', scene: 'lecture' },
  tasks: [task('report', 60, 'chem', 1290), task('bank', 15, 'call', 1200), task('site', 45, 'code', 1320), task('guitar', 60, 'music', 1380), task('spanish', 25, 'language', 1300), task('dinner', 35, 'cook', 1260), task('poster', 60, 'draw', 1380)],
};
export const NAMES: Record<string, string> = { report: 'Lab report, 1 h', bank: 'Call the bank, 15 min', site: 'Fix the website, 45 min', guitar: 'Guitar, 1 h', spanish: 'Spanish, 25 min', dinner: 'Cook dinner, 35 min', poster: 'Poster for the play, 1 h' };
/** Floor by floor, from below: what stands beside the building. */
export const FLOORS = [['report'], ['bank', 'site'], ['guitar'], ['spanish', 'dinner'], ['poster']];
export const WAITING = [{ id: 'tax', scene: 'forms' }, { id: 'maths', scene: 'maths' }];

/** Which lights burn. Only the story time decides, so it is the same in both directions. */
const ON: Record<string, number> = { report: 0.07, bank: 0.15, site: 0.18, guitar: 0.24, spanish: 0.31, dinner: 0.34, poster: 0.4 }, OFF: Record<string, number> = { bank: 0.04, dinner: 0.12, site: 0.2, spanish: 0.29 };
export function burns(id: string, s: number) {
  if (s < at('letters', 0.5)) return true;
  if (s < at('rooms')) return s > at('plan', ON[id]!);
  if (s < at('folders', -0.5)) return true;
  if (id === 'report' || (id === 'poster' && s > at('talk', 0.7))) return false;
  return s < at('night', OFF[id] ?? 9);
}

// ---------- the letter ----------
const TEXT = 'Dear students,\nthe Chemistry mid-term is on Friday, 15 January at 10 AM in Hall B.\nHand in your lab report by Wednesday, 13 January.\nPlease bring your student card.\nThe library stays open until 9 PM all week.', mark = (words: string, n: number) => ({ at: TEXT.indexOf(words), to: TEXT.indexOf(words) + words.length, n });
export function table(s: number): Table {
  const p = s - at('letters'), exam = p > 0.66 ? 'kept' : 'open', report = p > 0.8 ? 'kept' : 'open';
  return {
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], open: p > 0.27 && p < 0.97 ? { id: 'exam', n: p > 0.5 && p < 0.63 ? 1 : p > 0.69 ? 1 : 0 } : null,
    letters: [
      { id: 'exam', from: 'Exam notice', what: 'PDF, two things found', note: false, text: TEXT, marks: [mark('Chemistry mid-term is on Friday, 15 January at 10 AM', 0), mark('Hand in your lab report by Wednesday, 13 January', 1)], finds: [{ state: exam, hole: 4 }, { state: report, hole: 2 }] },
      { id: 'times', from: 'Timetable', what: 'Photo, nine classes', note: false, finds: [] },
      { id: 'meera', from: 'Meera', what: '“Dinner on Saturday?”', note: true, finds: [] },
      { id: 'bank', from: 'Bank', what: 'Letter, one thing found', note: false, finds: [] },
    ],
  };
}

export const ARCHIVE: Extract<Visit, { at: 'folders' }> = { at: 'folders', folder: null, name: '', desk: false, picked: null, papers: [], signs: ['Semester 5', 'Chemistry', 'Physics', 'The play', 'Home', 'Guitar', 'Bank', 'Spanish', 'Trip in spring'].map((name, i) => ({ id: `f${i}`, name, hot: i === 1, dark: false })) };

// ---------- the week, and what a sick day does to it ----------
const DAYS: [number, boolean, number[]][] = [[300, false, [60, 60, 60, 60, 60]], [300, true, [80, 60, 60]], [240, false, [60, 60]], [300, true, [80, 40]], [240, true, [60, 40]], [420, false, [60, 80]], [420, false, [60]]], MOVED: Record<number, number[]> = { 2: [60, 60], 3: [80], 5: [60] };
export const week = (step: 0 | 1 | 2): Street['days'] => DAYS.map(([cap, event, mins], i) => ({ cap, event: event && !(i === 1 && step), tasks: [...(i === 1 && step ? [] : mins.map((min, k) => ({ id: `${i}${k}`, min, scene: ['desk', 'chem', 'board'][(i + k) % 3]! }))), ...(step === 2 ? (MOVED[i] ?? []).map((min, k) => ({ id: `moved${i}${k}`, min, scene: 'desk' })) : [])] }));

// ---------- the camera ----------
type Shot = Partial<View>; type Key = [s: number, shot: Shot, ease?: string];
const lens = ({ w, h, d, ...rest }: Shot): Shot => ({ ...rest, ...(w && { w: Math.log(w) }), ...(h && { h: Math.log(h) }), ...(d && { d: Math.log(d) }) });
const hole = (hx: number, hy: number, hw: number, hh: number): Shot => ({ hx, hy, hw, hh });
/** On a low phone the words need a bigger part of the height, so the picture starts lower. */
export const roomy = (H: number) => Math.max(1, 844 / H);
const floor = (n: number) => 4.1 + n * 3.12;

/** `who`: where the person of a task stands, in metres from the left corner of the building. */
export function camera(wide: boolean, who: (id: string) => number, W: number, H: number): Key[] {
  // the names of the tasks stand to the right of the building, so on a narrow window it gets smaller
  const names = Math.min(H / 21, (W * 0.58 - 280) / 12.75), beside: Shot = { x: (0.28 * W) / names, w: (0.6 * W) / names, h: H / names };
  const right = hole(0.4, 0, 0.6, 1), all = hole(0, 0, 1, 1), k = roomy(H), top = (v: number) => 1 - (1 - v) * k, under = (y: number, foot: number, x = 0, w = 1) => hole(x, y * k, w, 1 - foot - y * k), low = under(0.3, 0);
  if (wide) return [
    // evening: the whole building from across the street, then towards its door
    [0, { x: 5.6, y: 11.6, w: 17, h: 26, px: 11, py: 10, d: 58, ...right, side: 0.38 }],
    [0.45, { x: 6.2, y: 9.4, w: 15, h: 20, px: 12, py: 4, d: 36 }, 'sine.inOut'],
    [1.5, { x: 3.2, y: 2.3, w: 5.4, h: 3.8, px: 4.4, py: 1.7, d: 9, ...hole(0.2, 0, 0.8, 1), side: 0.1 }, 'power1.inOut'],
    // letters
    [1.501, { ...hole(0.4, 0.05, 0.56, 0.93), side: 0.38, head: 1.02 }], [3.5, {}],
    // plan: along the front, up with the lights
    [3.501, { x: 5, y: 3.9, w: 11, h: 7.6, px: -1, py: 1.7, d: 13, ...right, side: 0.4, head: 1.6 }],
    [4.1, { x: 5.6, y: 5.2, w: 12, h: 8, px: 2, py: 2.4, d: 14 }, 'sine.inOut'],
    [4.4, { x: 6.2, y: 16.3, w: 13.5, h: 10, px: 10, py: 17, d: 15 }, 'sine.inOut'],
    [4.52, { ...beside, y: 11.4, px: 9, py: 12, d: 36 }, 'sine.inOut'],
    [4.73, { y: 11.8, py: 15, d: 35 }],
    [4.84, { x: 4.5, y: 2.2, w: 8.6, h: 5.4, px: 6.4, py: 1.75, d: 11, ...hole(0.38, 0, 0.62, 1), side: 0.4 }, 'power2.inOut'],
    [5, { x: 4.3, px: 5.4 }],
    // rooms: the elevator goes down past the windows
    [6, { x: 6.2, y: floor(4) + 0.7, w: 11.4, h: 6.2, px: 1.5, py: floor(4) + 2, d: 10, ...all, side: -0.4, foot: 0.38 }, 'power2.inOut'],
    [6.18, { px: 2.6 }], [6.31, { x: who('poster') + 0.6, w: 8.6, h: 4.8, px: 4, y: floor(4) + 0.7, py: floor(4) + 1.8, d: 8 }, 'sine.inOut'],
    [6.445, { x: who('spanish') + 2.4, y: floor(3) + 0.7, py: floor(3) + 1.8, px: 7 }, 'power1.inOut'],
    [6.575, { x: who('guitar') - 0.4, y: floor(2) + 0.7, py: floor(2) + 1.8, px: 9 }, 'power1.inOut'],
    [6.705, { x: who('site') - 1.4, y: floor(1) + 0.7, py: floor(1) + 1.8, px: 3.4 }, 'power1.inOut'],
    [6.8, { x: who('report') + 0.5, y: floor(0) + 1.36, w: 5.6, h: 3.1, px: who('report') + 0.9, py: floor(0) + 1.5, d: 7.4, plane: -1.4, ...hole(0.34, 0, 0.66, 1), side: 0.36, foot: -0.4 }, 'power2.inOut'],
    [7, { w: 5.2, h: 2.9, px: who('report') + 0.2 }], [7.5, { w: 4.4, h: 2.5 }],
    // folders: down the corridor
    [7.501, { ...all, z: 3.6, side: -0.4, foot: 0.3, head: 1.03 }], [9.5, { z: -14.5 }, 'sine.inOut'],
    // week: first Tuesday, then the whole street
    [9.501, { ...hole(-0.05, -0.72, 1.7, 1.72), side: -0.4, foot: -0.4, head: 0.62 }], [10.3, { ...hole(0.2, -0.02, 0.86, 0.94), head: 0.7 }, 'sine.inOut'], [11, { ...hole(0.16, 0.12, 0.8, 0.8), head: 0.68 }, 'sine.inOut'], [11.5, {}],
    // chat, in your own flat
    [11.501, { side: 0.3, foot: -0.4, head: 1.6, zoom: 1 }], [13.5, { zoom: 1.12 }],
    [13.501, { zoom: 1, side: -0.4 }], [15.5, {}],
    // night: the lights go out while the camera walks away, and then back to the last one
    [15.501, { x: 6.2, y: 9.6, w: 14, h: 19, px: 4, py: 6, d: 30, plane: 0, ...right, side: 0.38 }],
    [16.42, { x: 6.2, y: 12.6, w: 18, h: 31, px: 11, py: 11, d: 64 }, 'sine.inOut'],
    [16.62, { x: who('guitar') + 0.3, y: floor(2) + 1.36, w: 5.6, h: 3.3, px: who('guitar') + 1, py: floor(2) + 1.5, d: 8, plane: -1.4 }, 'power2.inOut'], [17, { w: 5.2, h: 3 }],
  ];
  return [
    [0, { x: 6.2, y: 10.4, w: 13, h: 23.4, px: 10, py: 10, d: 58, ...under(0.33, 0.12), head: top(0.68) }],
    [0.45, { ...low, y: 9.6, w: 12.8, h: 20, px: 11, py: 4, d: 36 }, 'sine.inOut'], [1.5, { x: 3, y: 2.6, w: 4.4, h: 5.6, px: 4, py: 1.7, d: 9, head: top(0.95) }, 'power1.inOut'],
    [1.501, { ...under(0.36, 0.04), head: top(0.66) }], [3.5, {}],
    [3.501, { x: 5, y: 4.6, w: 9, h: 8, px: -1, py: 1.7, d: 13, ...low, head: top(0.7) }], [4.1, { x: 5.6, y: 5.6, w: 10, h: 9, px: 2, py: 2.4, d: 14 }, 'sine.inOut'],
    [4.4, { x: 6.2, y: 15.6, w: 12.6, h: 12, px: 9, py: 17, d: 18 }, 'sine.inOut'], [4.52, { y: 11, w: 13, h: 20, py: 12, d: 36 }, 'sine.inOut'], [4.73, { y: 11.6 }],
    [4.84, { x: 5, y: 3, w: 5.6, h: 6, px: 6, py: 1.75, d: 11 }, 'power2.inOut'], [5, { x: 4.6, px: 5.2 }],
    [6, { x: who('poster'), y: floor(4) + 1.4, w: 5.6, h: 6, px: 2, py: floor(4) + 2, d: 9 }, 'power2.inOut'], [6.31, { x: who('poster') + 0.3, w: 4.8, px: 4, d: 8 }, 'sine.inOut'],
    [6.445, { x: who('dinner'), y: floor(3) + 1.4, py: floor(3) + 1.8, px: 8 }, 'power1.inOut'], [6.575, { x: who('guitar'), y: floor(2) + 1.4, py: floor(2) + 1.8, px: 8 }, 'power1.inOut'], [6.705, { x: who('site'), y: floor(1) + 1.4, py: floor(1) + 1.8, px: 5 }, 'power1.inOut'],
    [6.8, { x: who('report') + 0.3, y: floor(0) + 1.36, w: 3.3, h: 3.4, px: who('report') + 0.7, py: floor(0) + 1.5, d: 7.4, plane: -1.4 }, 'power2.inOut'], [7.5, { w: 2.9, px: who('report') }],
    [7.501, { ...under(0.18, 0), z: 3.6, head: top(0.57) }], [9.5, { z: -14.5 }, 'sine.inOut'],
    [9.501, { ...hole(-0.5, 0.05, 3.2, 0.9), head: top(0.66) }], [10.3, { ...under(0.3, 0.1, -0.2, 1.5) }, 'sine.inOut'], [10.8, { ...under(0.36, 0.1, 0.02, 0.96) }, 'sine.inOut'], [11.5, {}],
    [11.501, { zoom: 1, head: top(0.56) }], [13.5, { zoom: 1.1 }], [13.501, { zoom: 1, head: 1.6 }], [15.5, {}],
    [15.501, { x: 6.2, y: 9.6, w: 12.8, h: 19, px: 4, py: 6, d: 30, plane: 0, ...low, head: top(0.7) }], [16.42, { y: 12.6, w: 14.4, h: 28, px: 11, py: 11, d: 64 }, 'sine.inOut'],
    [16.62, { x: who('guitar'), y: floor(2) + 1.36, w: 3.6, h: 3.6, px: who('guitar') + 0.6, py: floor(2) + 1.5, d: 8, plane: -1.4 }, 'power2.inOut'], [17, { w: 3.3 }],
  ];
}
/** When the last light is off: back across the street, and it gets morning. */
export const dawn = (wide: boolean, H: number) => lens(wide ? { x: 5.4, y: 17.2, w: 20, h: 37, px: 2, py: 9, d: 74, plane: 0 } : { x: 6.2, y: 15.5, w: 16, h: 33, px: 2, py: 9, d: 70, plane: 0, head: 1 - 0.4 * roomy(H) });

export const START: View = { place: 'tower', x: 6, y: 9, w: 3, h: 3, px: 6, py: 7, d: 3.5, plane: 0, hx: 0, hy: 0, hw: 1, hh: 1, side: -0.4, foot: -0.4, head: 1.6, dark: 1, z: 2.4, zoom: 1 };
/** The very first picture, before anybody scrolls. */
export const opening = (wide: boolean, W: number, H: number): View => ({ ...START, dark: 0, ...lens(camera(wide, () => 0, W, H)[0]![1]) });
/** Every key becomes a whole picture, so a jump into the middle of the page shows the right one. */
export function reel(view: View, keys: Key[]) {
  const line = gsap.timeline({ paused: true, defaults: { immediateRender: false } }); let now: Record<string, unknown> = { ...START, ...lens(keys[0]![1]) }, from = 0; delete now['place']; delete now['dark'];
  for (const [s, shot, ease = 'none'] of keys) { const next = { ...now, ...lens(shot) }; line.fromTo(view, { ...now }, { ...next, ease, duration: Math.max(s - from, 0.0001) }, from); now = next; from = Math.max(s, 0.0001); }
  return line;
}
