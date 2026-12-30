import { CallList, Changed, Device, Health, KeptLetter, Letter, Line, Me, type NewDevice, type NewLetter, type NewLine, type Op, Plan, Proposal, Problem, TestReminder } from '@app/domain';
import { z } from 'zod';

/** `code` is one of the codes in @app/domain, or OFFLINE when nobody answered. */
export class ApiError extends Error {
  readonly code: string;
  /** Written for the user. */
  readonly detail: string | undefined;
  constructor(code: string, detail?: string) { super(code); this.code = code; this.detail = detail; }
}

async function call(method: string, path: string, body?: unknown, headers?: Record<string, string>, patience = 20_000) {
  let r: Response;
  try {
    r = await fetch(`/v1${path}`, { method, headers: { ...headers, 'x-requested-with': 'assistant', ...(body !== undefined && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(patience) });
  } catch { throw new ApiError('OFFLINE'); }
  if (r.ok) return r.status === 204 ? null : r.json();
  const problem = Problem.safeParse(await r.json().catch(() => null));
  throw problem.success ? new ApiError(problem.data.code, problem.data.detail) : new ApiError(r.status >= 500 ? 'OFFLINE' : 'INTERNAL');
}

export const api = {
  me: async () => Me.parse(await call('GET', '/me')),
  plan: async () => Plan.parse(await call('GET', '/plan')),
  /** The same key sent twice counts once. */
  change: async (ops: Op[], key: string, yes?: number) => z.union([Changed, Proposal]).parse(await call('POST', '/changesets', { ops, yes }, { 'idempotency-key': key })),
  /** Only what it would do. Nothing changes. */
  dry: async (ops: Op[]) => Proposal.parse(await call('POST', '/changesets', { ops, dry: true }, { 'idempotency-key': crypto.randomUUID() })),
  undo: async (id: string) => Changed.parse(await call('POST', '/undo', { id })),
  /** Everything that lies on the table. `wait`: the answer comes when something was read. */
  talk: async () => z.array(Line).parse(await call('GET', '/chat')),
  say: async (l: NewLine) => z.array(Line).parse(await call('POST', '/chat', l, undefined, 90_000)),
  inbox: async (wait: boolean) => z.array(Letter).parse(await call('GET', `/inbox${wait ? '?wait=1' : ''}`)),
  keptLetters: async () => z.array(KeptLetter).parse(await call('GET', '/inbox/kept')),
  letter: async (id: string) => z.object({ text: z.string() }).parse(await call('GET', `/inbox/${id}`)),
  /** Photos take a while on a slow connection */
  throwIn: async (l: NewLetter) => z.object({ id: z.uuid() }).parse(await call('POST', '/inbox', l, undefined, 120_000)),
  readAgain: (id: string) => call('POST', `/inbox/${id}/read`, {}),
  health: async () => Health.parse(await call('GET', '/health')),
  devices: async () => z.array(Device).parse(await call('GET', '/devices')),
  addDevice: async (d: NewDevice) => Device.parse(await call('POST', '/devices', d)),
  removeDevice: (id: string) => call('DELETE', `/devices/${id}`),
  /** What the app said in the last week */
  calls: async () => CallList.parse(await call('GET', '/notifications')),
  seen: (id?: string) => call('POST', '/notifications/read', { ...(id && { id }) }),
  lastTest: async () => TestReminder.nullable().parse(await call('GET', '/notifications/test')),
  test: async (inSeconds: number) => TestReminder.parse(await call('POST', '/notifications/test', { inSeconds })),
  signOut: () => call('POST', '/auth/logout'),
};
