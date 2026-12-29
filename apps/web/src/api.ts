import { Device, Health, Me, type NewDevice, Problem, TestReminder } from '@app/domain';
import { z } from 'zod';

/** `code` is one of the codes in @app/domain, or OFFLINE when nobody answered. */
export class ApiError extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}

async function call(method: string, path: string, body?: unknown) {
  let r: Response;
  try {
    r = await fetch(`/v1${path}`, { method, headers: { 'x-requested-with': 'assistant', ...(body !== undefined && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20_000) });
  } catch { throw new ApiError('OFFLINE'); }
  if (r.ok) return r.status === 204 ? null : r.json();
  const problem = Problem.safeParse(await r.json().catch(() => null));
  throw new ApiError(problem.success ? problem.data.code : r.status >= 500 ? 'OFFLINE' : 'INTERNAL');
}

export const api = {
  me: async () => Me.parse(await call('GET', '/me')),
  health: async () => Health.parse(await call('GET', '/health')),
  devices: async () => z.array(Device).parse(await call('GET', '/devices')),
  addDevice: async (d: NewDevice) => Device.parse(await call('POST', '/devices', d)),
  removeDevice: (id: string) => call('DELETE', `/devices/${id}`),
  lastTest: async () => TestReminder.nullable().parse(await call('GET', '/notifications/test')),
  test: async (inSeconds: number) => TestReminder.parse(await call('POST', '/notifications/test', { inSeconds })),
  signOut: () => call('POST', '/auth/logout'),
};
