import { z } from 'zod';

const on = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host);
const secret = z.string().min(32, 'needs at least 32 characters');

// What each value is, in words the user understands. Shown when it is missing or wrong. The value itself is never shown.
const about = {
  PUBLIC_URL: 'The address of the app, for example https://assistant.onrender.com',
  PORT: 'The port to listen on. Render sets it by itself.',
  DATABASE_URL: "The database address for the 'app' role (Supabase: shared pooler, session mode)",
  GOOGLE_CLIENT_ID: 'From the Google Cloud OAuth client',
  GOOGLE_CLIENT_SECRET: 'From the Google Cloud OAuth client',
  ALLOWED_EMAILS: 'Who may sign in, separated by commas',
  TICK_SECRET: 'The same random text as in the Supabase vault',
  DATA_KEY: '32 random bytes as base64, encrypts push keys in the database',
  VAPID_PUBLIC_KEY: 'Public key for push messages',
  VAPID_PRIVATE_KEY: 'Private key for push messages',
  OIDC_ISSUER: 'Who confirms the sign-in. Only different from Google in local tests.',
  FILES_URL: 'Where the files of the folders lie: the address of the Supabase project, for example https://abc.supabase.co. Empty on this computer.',
  FILES_KEY: 'The secret key of the Supabase project, only for the files',
  FILES_DIR: 'Only on this computer: the folder for the files',
  AI_KEY: 'The key from Groq: photos, and the second one for texts. Without any AI key the app works, but nothing is read by itself.',
  AI_KEY_OPENROUTER: 'The key from OpenRouter: GLM 5.3, the first one for texts and the chat',
  AI_KEY_CLOUDFLARE: 'The key from Cloudflare Workers AI, the reserve',
  AI_ACCOUNT_CLOUDFLARE: 'The account number that belongs to the Cloudflare key: 32 letters and digits',
  WELCOME_URL: 'The landing page, where somebody without an account goes first. Empty: they see the sign-in page.',
  WHATSAPP_NUMBER: 'The number the user forwards to, with the country, for example 15551234567. All three together or none.',
  WHATSAPP_SECRET: 'The app secret of the Meta app: 32 letters and digits',
  WHATSAPP_WORD: 'Any text you choose. The same one stands at Meta as the verify token.',
} as const;

const schema = z.object({
  PUBLIC_URL: z.url({ protocol: /^https?$/ }).transform((v) => new URL(v).origin)
    .refine((v) => v.startsWith('https:') || on(new URL(v).hostname), 'must start with https:// (http only on this computer)'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  ALLOWED_EMAILS: z.string().transform((v) => v.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean))
    .pipe(z.array(z.email()).min(1, 'needs at least one address')),
  TICK_SECRET: secret,
  DATA_KEY: z.base64().transform((v) => Buffer.from(v, 'base64')).refine((b) => b.length === 32, 'must be exactly 32 bytes'),
  VAPID_PUBLIC_KEY: z.base64url().min(80),
  VAPID_PRIVATE_KEY: z.base64url().min(40),
  OIDC_ISSUER: z.url().default('https://accounts.google.com')
    .refine((v) => v.startsWith('https:') || on(new URL(v).hostname), 'must start with https://'),
  FILES_URL: z.url({ protocol: /^https$/ }).transform((v) => new URL(v).origin).optional(),
  FILES_KEY: z.string().min(20).optional(),
  FILES_DIR: z.string().optional(),
  AI_KEY: z.string().min(20).optional(),
  AI_KEY_OPENROUTER: z.string().min(20).optional(),
  AI_KEY_CLOUDFLARE: z.string().min(20).optional(),
  AI_ACCOUNT_CLOUDFLARE: z.string().regex(/^[0-9a-f]{32}$/, 'must be 32 letters and digits').optional(),
  WELCOME_URL: z.url({ protocol: /^https?$/ }).refine((v) => v.startsWith('https:') || on(new URL(v).hostname), 'must start with https://').optional(),
  WHATSAPP_NUMBER: z.string().transform((v) => v.replace(/[\s()+-]/g, '')).pipe(z.string().regex(/^\d{8,15}$/, 'must be a telephone number with the country')).optional(),
  WHATSAPP_SECRET: z.string().regex(/^[0-9a-f]{32}$/, 'must be 32 letters and digits').optional(),
  WHATSAPP_WORD: z.string().min(12, 'needs at least 12 characters').optional(),
}).refine((c) => c.PUBLIC_URL.startsWith('http:') || (!!c.FILES_URL && !!c.FILES_KEY), { path: ['FILES_KEY'], message: 'FILES_URL and FILES_KEY are both needed outside of this computer, and one of them is empty. Files would be lost without them.' });

export type Config = z.output<typeof schema>;

export class ConfigError extends Error {
  override name = 'ConfigError';
}

/** Reads all settings once at the start. One wrong value stops the start and names every problem at once. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const given = Object.fromEntries(Object.keys(about).map((k) => [k, env[k] === '' ? undefined : env[k]]));
  const r = schema.safeParse(given);
  if (r.success) return r.data;
  const lines = r.error.issues.map((i) => {
    const key = String(i.path[0]) as keyof typeof about;
    return `  ${key} ${given[key] === undefined ? 'is missing' : `is wrong: ${i.message}`}\n    ${about[key]}`;
  });
  throw new ConfigError(`The app cannot start. These settings need a look (see .env.example):\n${[...new Set(lines)].join('\n')}`);
}

export const isLocal = (c: Pick<Config, 'PUBLIC_URL'>) => c.PUBLIC_URL.startsWith('http:');
