import { z } from 'zod';

export * from './board.ts';
export * from './calls.ts';
export * from './copied.ts';
export * from './folders.ts';
export * from './project.ts';
export * from './review.ts';
export * from './again.ts';
export * from './compare.ts';
export * from './gap.ts';
export * from './glance.ts';
export * from './gone.ts';
export * from './habit.ts';
export * from './inbox.ts';
export * from './pace.ts';
export * from './plan.ts';
export * from './search.ts';
export * from './talk.ts';
export * from './tell.ts';
export * from './time.ts';
export * from './long.ts';
export * from './weather.ts';
export * from './when.ts';
export * from './wrong.ts';

// ---------- errors: one list for the server and the app ----------
export const PROBLEMS = {
  VALIDATION_FAILED: [422, 'Something in this request is not right'],
  UNAUTHENTICATED: [401, 'Please sign in'],
  NOT_ALLOWED: [403, 'This account may not use the app'],
  REQUEST_REFUSED: [403, 'This request did not come from the app'],
  SIGN_IN_FAILED: [400, 'The sign-in did not work'],
  NOT_FOUND: [404, 'Not found'],
  CHANGED_MEANWHILE: [409, 'This changed in the meantime'],
  TOO_LARGE: [413, 'This is too large'],
  RATE_LIMITED: [429, 'Too many requests'],
  NOT_READY: [503, 'The app is not ready'],
  INTERNAL: [500, 'Something went wrong'],
} as const satisfies Record<string, readonly [number, string]>;
export type ProblemCode = keyof typeof PROBLEMS;

/** An error the user may hear about. `detail` is shown to them, so it never holds what they wrote or any key. */
export class AppError extends Error {
  override name = 'AppError';
  readonly code: ProblemCode;
  readonly detail: string | undefined;
  constructor(code: ProblemCode, detail?: string, options?: ErrorOptions) {
    super(code, options);
    this.code = code;
    this.detail = detail;
  }
}

export const Problem = z.object({ type: z.string(), title: z.string(), status: z.number(), detail: z.string().optional(), code: z.string(), traceId: z.string() });
export type Problem = z.infer<typeof Problem>;

// ---------- what the app and the server tell each other ----------
const when = z.iso.datetime();

export const Me = z.object({ id: z.uuid(), email: z.email(), name: z.string(), pushKey: z.string(), timezone: z.string() });
export type Me = z.infer<typeof Me>;

export const NewDevice = z.strictObject({
  endpoint: z.url({ protocol: /^https$/ }).max(1000),
  keys: z.strictObject({ p256dh: z.base64url().min(80).max(100), auth: z.base64url().min(16).max(40) }),
  label: z.string().trim().min(1).max(80),
});
export type NewDevice = z.infer<typeof NewDevice>;

export const Device = z.object({ id: z.uuid(), label: z.string(), endpoint: z.string(), addedAt: when, lastSuccessAt: when.nullable() });
export type Device = z.infer<typeof Device>;

/** A test reminder goes the same way as every real one: into the database, then out with the timer. */
export const NewTestReminder = z.strictObject({ inSeconds: z.int().min(0).max(3600) });
export const TestReminder = z.object({ id: z.uuid(), at: when, status: z.enum(['pending', 'sending', 'sent', 'suppressed', 'failed', 'cancelled']), sentAt: when.nullable(), error: z.string().nullable() });
export type TestReminder = z.infer<typeof TestReminder>;

export const Health = z.object({ lastTick: when.nullable(), lastBackup: when.nullable(), startedAt: when, /** Bytes, 500 MB are free */ size: z.number(), /** Questions to the AI today */ asked: z.int() });
export type Health = z.infer<typeof Health>;
/** The place for photos and files. `here`: a folder on this computer. `missing`: these settings are empty. `down`: it does not answer, that is mostly over soon. The others are mistakes in the settings. */
export const FileRoom = z.object({ state: z.enum(['ready', 'here', 'missing', 'key', 'bucket', 'address', 'down']), missing: z.array(z.string()) });
export type FileRoom = z.infer<typeof FileRoom>;
