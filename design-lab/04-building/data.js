// One example, the same on every page. Today is Tuesday, 29 December 2026.
export const DAY = { name: 'Tuesday', date: '29 December', limit: 240 };
export const mins = (m) => (m < 60 ? `${m} min` : m % 60 ? `${(m / 60) | 0} h ${m % 60} min` : `${m / 60} h`).replaceAll(' ', '\u00a0');
export const TASKS = {
  chem: { name: 'Chemistry notes', min: 95, by: 'by 1 PM', folder: 'chemistry', done: 0.35, why: ['The exam is in 6 days', 'Two chapters are still open, one is planned for today'], decided: ['The exam is close', 'You marked it as important', 'The most work is left here'] },
  call: { name: 'Call the bank', min: 15, by: 'by 4 PM', folder: 'bank', done: 0, why: ['It is due today', 'It is short, so it fits between two longer tasks'], decided: ['Last possible day', 'Only 15 minutes'] },
  report: { name: 'Report draft', min: 120, by: 'by 6 PM', folder: 'project', done: 0.4, why: ['It is due on Friday', 'Two more parts have to follow after this one'], decided: ['The deadline is close', 'It needs three days, so it has to start now'] },
};
TASKS.physics = { name: 'Physics problems', min: 110, by: 'due on Thursday', folder: 'physics', done: 0.15, why: ['You brought it into today yourself', 'The report draft moved to Thursday for it'] };
TASKS.history = { name: 'History reading', min: 50, by: 'over your limit', folder: 'history', done: 0.2, why: ['It is above your limit'] };
export const FIXED = [{ name: 'Physics lecture', when: '9 to 11 AM' }];
export const NOT_TODAY = [
  { id: 'physics', name: 'Physics problems', min: 110, tag: 'Thursday', why: 'Today was full. Chemistry and the report came first.', cost: 'The report draft moves to Thursday. Thursday then has 3 h of 5 h, and the report still makes its deadline on Friday.', can: true },
  { id: 'maths', name: 'Maths sheet', min: 60, tag: 'Thursday', why: 'You put it on Thursday yourself.' },
  { id: 'history', name: 'History reading', min: 50, tag: 'Friday', why: 'You did a part this morning. The next one is on Friday.' },
  { id: 'revision', name: 'Chemistry revision', min: 60, tag: 'Saturday', why: 'Revision belongs in the last days before the exam.' },
  { id: 'fishing', name: 'Fishing with Arun', tag: 'Saturday', why: 'It happens on Saturday, 2 January.' },
  { id: 'essay', name: 'English essay', min: 120, tag: 'Monday', why: 'It had to make room for the chemistry exam.' },
  { id: 'bike', name: 'Fix the bike', tag: 'No date', why: 'It has no deadline. It comes when a day has room.' },
  { id: 'photos', name: 'Sort old photos', tag: 'No date', why: 'It has no deadline, and nothing waits for it.' },
];

// Folders. A folder can hold folders. Everything that belongs to one thing lies in one place.
export const FOLDERS = {
  home0: { name: 'Folders', kids: ['sem5', 'project', 'home'] },
  sem5: { name: 'Semester 5', up: 'home0', kids: ['chemistry', 'physics', 'maths', 'history'], files: [{ kind: 'table', name: 'Timetable', note: 'Photo from 3 August. I read 14 classes in it.' }, { kind: 'list', name: 'Exam dates', note: 'PDF, 1 page. All 5 exams are in your plan.' }] },
  chemistry: { name: 'Chemistry', up: 'sem5', kids: [], tasks: ['Chemistry notes, today', 'Revision, Saturday', 'Exam, 4 January'], files: [{ kind: 'syllabus', name: 'Syllabus', note: 'PDF, 4 pages. I read 6 chapters in it. That is why 9 hours are planned until the exam.' }, { kind: 'table', name: 'Lab timetable', note: 'Photo. The lab is every Wednesday at 2 PM.' }, { kind: 'notes', name: 'Notes, chapter 4', note: '6 photos of your own notes.' }, { kind: 'formula', name: 'Formula sheet', note: 'PDF, 2 pages. Useful on Saturday.' }, { kind: 'card', name: 'Titration, explained', note: 'Link to a video, 12 minutes.' }] },
  physics: { name: 'Physics', up: 'sem5', kids: [], tasks: ['Physics problems, Thursday'], files: [{ kind: 'syllabus', name: 'Syllabus', note: 'PDF, 5 pages. I read 7 chapters in it.' }, { kind: 'formula', name: 'Problem set 8', note: 'PDF, due on Thursday. 11 problems.' }, { kind: 'notes', name: 'Lecture notes', note: '9 photos.' }] },
  maths: { name: 'Maths', up: 'sem5', kids: [], tasks: ['Maths sheet, Thursday'], files: [{ kind: 'formula', name: 'Sheet 6', note: 'PDF, 2 pages.' }, { kind: 'notes', name: 'Integrals', note: '4 photos.' }] },
  history: { name: 'History', up: 'sem5', kids: [], tasks: ['History reading, Friday'], files: [{ kind: 'list', name: 'Reading list', note: '8 texts, 5 are done.' }, { kind: 'card', name: 'Museum archive', note: 'Link.' }] },
  project: { name: 'Report project', up: 'home0', kids: [], tasks: ['Report draft, today', 'Hand in, Friday'], files: [{ kind: 'notes', name: 'First ideas', note: '2 photos.' }, { kind: 'list', name: 'Sources', note: '12 links and books.' }, { kind: 'syllabus', name: 'What the report needs', note: 'PDF, 1 page. I made 3 parts out of it.' }] },
  home: { name: 'Home', up: 'home0', kids: ['bank', 'bike'], files: [] },
  bank: { name: 'Bank', up: 'home', kids: [], tasks: ['Call the bank, today'], files: [{ kind: 'syllabus', name: 'Letter', note: 'Photo. They want an answer by 4 PM today.' }] },
  bike: { name: 'Bike', up: 'home', kids: [], tasks: ['Fix the bike, no date'], files: [{ kind: 'card', name: 'New brake pads', note: 'Link to a shop.' }] },
};

// The week. 'last' is the last day a task may lie on, counted from today.
export const DAYS = [['Tue', 29, 'Tuesday'], ['Wed', 30, 'Wednesday'], ['Thu', 31, 'Thursday'], ['Fri', 1, 'Friday'], ['Sat', 2, 'Saturday'], ['Sun', 3, 'Sunday'], ['Mon', 4, 'Monday']];
export const CAPS = [240, 300, 300, 240, 360, 360, 240];
export const EVENTS = [['Physics lecture, 9 to 11 AM'], ['Chemistry lab, 2 PM'], [], [], ['Fishing with Arun'], [], ['Chemistry exam, 10 AM']];
export const WEEK = [
  { id: 'chem5', name: 'Chemistry, chapter 5', min: 95, day: 1, last: 5, due: 'the exam', hue: 1 }, { id: 'src', name: 'Report, sources', min: 60, day: 1, last: 3, due: 'Friday', hue: 0 }, { id: 'physics', name: 'Physics problems', min: 110, day: 2, last: 2, due: 'Thursday', hue: 2 }, { id: 'maths', name: 'Maths sheet', min: 60, day: 2, last: 3, due: 'Friday', hue: 2 },
  { id: 'final', name: 'Report, last part', min: 60, day: 3, last: 3, due: 'Friday', hue: 0 }, { id: 'history', name: 'History reading', min: 50, day: 3, last: 6, due: 'Monday', hue: 0 }, { id: 'chem6', name: 'Chemistry, chapter 6', min: 95, day: 3, last: 5, due: 'the exam', hue: 1 }, { id: 'rev1', name: 'Chemistry revision', min: 60, day: 4, last: 5, due: 'the exam', hue: 1 }, { id: 'rev2', name: 'Chemistry, old exams', min: 120, day: 5, last: 5, due: 'the exam', hue: 1 }, { id: 'essay', name: 'English essay', min: 120, day: 6, last: 9, due: '7 January', hue: 0 },
];
// Minutes after midnight as a clock time.
export const clock = (m) => { const h = Math.floor(m / 60) % 24, n = m % 60; return h === 12 && !n ? '12 noon' : h === 0 && !n ? 'midnight' : `${h % 12 || 12}${n ? ':' + String(n).padStart(2, '0') : ''}\u00a0${h < 12 ? 'AM' : 'PM'}`; };
