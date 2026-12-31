import { City, Sky, Finished, Gone, Kept, Review, CallList, Changed, Device, FileRoom, FolderInside, Health, Hit, KeptLetter, Letter, Line, Me, type NewDevice, type NewLetter, type NewLine, type NewWrong, type Op, Papers, Plan, Proposal, Problem, TestReminder, Spot, Wrong } from '@app/domain';
import { z } from 'zod';

/** `code` is one of the codes in @app/domain, or OFFLINE when nobody answered. */
export class ApiError extends Error {
  readonly code: string;
  /** Written for the user. */
  readonly detail: string | undefined;
  constructor(code: string, detail?: string) { super(code); this.code = code; this.detail = detail; }
}

async function call(method: string, path: string, body?: unknown, headers?: Record<string, string>, patience = 20_000, raw = false) {
  let r: Response;
  try {
    r = await fetch(`/v1${path}`, { method, headers: { ...headers, 'x-requested-with': 'assistant', ...(body !== undefined && { 'content-type': body instanceof Blob ? 'application/octet-stream' : 'application/json' }) }, ...(body !== undefined && { body: body instanceof Blob ? body : JSON.stringify(body) }), signal: AbortSignal.timeout(patience) });
  } catch { throw new ApiError('OFFLINE'); }
  if (r.ok) return raw ? r.blob() : r.status === 204 ? null : r.json();
  const problem = Problem.safeParse(await r.json().catch(() => null));
  throw problem.success ? new ApiError(problem.data.code, problem.data.detail) : new ApiError(r.status >= 500 ? 'OFFLINE' : 'INTERNAL');
}

const Linked = z.object({ linked: z.boolean(), state: z.enum(['ok', 'gone']).optional(), at: z.string().optional(), count: z.int().optional() });

export const api = {
  me: async () => Me.parse(await call('GET', '/me')),
  plan: async () => Plan.parse(await call('GET', '/plan')),
  /** The same key sent twice counts once. */
  change: async (ops: Op[], key: string, yes?: number) => z.union([Changed, Proposal]).parse(await call('POST', '/changesets', { ops, yes }, { 'idempotency-key': key })),
  /** Only what it would do. Nothing changes. */
  dry: async (ops: Op[]) => Proposal.parse(await call('POST', '/changesets', { ops, dry: true }, { 'idempotency-key': crypto.randomUUID() })),
  undo: async (id: string) => Changed.parse(await call('POST', '/undo', { id })),
  /** Forwarding from WhatsApp: is it connected, the link that connects it, and the way out. */
  finished: async () => z.array(Finished).parse(await call('GET', '/done')),
  weather: async () => z.object({ sky: Sky.nullable() }).parse(await call('GET', '/weather')).sky,
  places: async (name: string) => z.array(City).parse(await call('POST', '/weather/places', { name })),
  gone: async () => Gone.parse(await call('GET', '/gone')),
  kept: async () => Kept.parse(await call('GET', '/kept')),
  review: async (back: number) => Review.parse(await call('GET', `/review?back=${back}`)),
  calendar: async () => Linked.parse(await call('GET', '/calendar')),
  calendarLink: async (address: string) => Linked.parse(await call('POST', '/calendar', { address })),
  calendarLook: async () => Linked.parse(await call('POST', '/calendar/look')),
  calendarLeave: async () => { await call('DELETE', '/calendar'); },
  whatsapp: async () => z.object({ on: z.boolean(), connected: z.boolean() }).parse(await call('GET', '/whatsapp')),
  whatsappLink: async () => z.object({ url: z.url(), words: z.string() }).parse(await call('POST', '/whatsapp')),
  whatsappLeave: async () => { await call('DELETE', '/whatsapp'); },
  /** "This was wrong": note it, see the notes, throw them away. */
  wrong: async (w: NewWrong) => { await call('POST', '/wrong', w); },
  wrongs: async () => z.array(Wrong).parse(await call('GET', '/wrong')),
  unwrong: async (ids: string[]) => { await call('DELETE', '/wrong', { ids }); },
  /** Everything that lies on the table. `wait`: the answer comes when something was read. */
  talk: async () => z.array(Line).parse(await call('GET', '/chat')),
  say: async (l: NewLine) => z.array(Line).parse(await call('POST', '/chat', l, undefined, 90_000)),
  inbox: async (wait: boolean) => z.array(Letter).parse(await call('GET', `/inbox${wait ? '?wait=1' : ''}`)),
  keptLetters: async () => z.array(KeptLetter).parse(await call('GET', '/inbox/kept')),
  letter: async (id: string) => z.object({ text: z.string(), spots: z.array(Spot) }).parse(await call('GET', `/inbox/${id}`)),
  /** Photos take a while on a slow connection */
  throwIn: async (l: NewLetter) => z.object({ id: z.uuid() }).parse(await call('POST', '/inbox', l, undefined, 120_000)),
  readAgain: (id: string) => call('POST', `/inbox/${id}/read`, {}),
  search: async (q: string) => z.array(Hit).parse(await call('POST', '/search', { q })),
  papers: async () => Papers.parse(await call('GET', '/papers')),
  /** The file goes as it is. What it is stands in a header, so its name is in no address. */
  addPaper: async (what: { /** The same for every try, so it is only one paper */ id?: string; form: 'pdf' | 'photo' | 'text'; name: string; letter?: string }, file: Blob) => z.object({ id: z.uuid() }).parse(await call('POST', '/papers', new Blob([file]), { 'x-paper': encodeURIComponent(JSON.stringify(what)) }, 180_000)),
  setWords: (id: string, text: string) => call('POST', `/papers/${id}/words`, { text }),
  paperWords: async (id: string) => z.object({ text: z.string() }).parse(await call('GET', `/papers/${id}/words`)),
  paperFile: async (id: string) => (await call('GET', `/papers/${id}/file`, undefined, undefined, 120_000, true)) as Blob,
  folder: async (id: string) => FolderInside.parse(await call('GET', `/folders/${id}`)),
  health: async () => Health.parse(await call('GET', '/health')),
  /** Can photos and files be kept? */
  files: async () => FileRoom.parse(await call('GET', '/files')),
  devices: async () => z.array(Device).parse(await call('GET', '/devices')),
  addDevice: async (d: NewDevice) => Device.parse(await call('POST', '/devices', d)),
  removeDevice: (id: string) => call('DELETE', `/devices/${id}`),
  /** What the app said in the last week */
  calls: async () => CallList.parse(await call('GET', '/notifications')),
  seen: (id?: string) => call('POST', '/notifications/read', { ...(id && { id }) }),
  lastTest: async () => TestReminder.nullable().parse(await call('GET', '/notifications/test')),
  test: async (inSeconds: number) => TestReminder.parse(await call('POST', '/notifications/test', { inSeconds })),
  signOut: () => call('POST', '/auth/logout'),
  leave: () => call('DELETE', '/me', { word: 'delete' }),
};
