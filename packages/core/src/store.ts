import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AppError, type FileRoom } from '@app/domain';

/** The private place for files. Nobody reaches it but the server, and a file never lies in memory as a whole. `check` really asks, and remembers the answer for a while. */
export type Store = { put(key: string, body: Readable, type: string, /** In bytes, 0 if nobody said */ length?: number): Promise<void>; get(key: string): Promise<Readable>; drop(key: string): Promise<void>; check(): Promise<FileRoom> };
const down = (cause?: unknown) => new AppError('NOT_READY', 'I cannot reach the place where the files lie. Try it again in a while.', { cause });
const wrong = (cause?: unknown) => new AppError('NOT_READY', 'I cannot keep photos and files, because their place is not set up right. Settings says what is wrong.', { cause });
/** How long an answer of `check` counts. A bad one only for a moment, so "Look again" helps. */
const GOOD = 10 * 60_000, BAD = 10_000;

/** Which place it is: the one in the cloud, a folder on this computer (`dir`), or none. */
export function chooseStore({ url, key, dir }: { url: string | undefined; key: string | undefined; /** Only on this computer, anywhere else it would be lost with the next start */ dir: string | undefined }): Store {
  if (url && key) return supabaseStore({ url, key });
  if (dir && !url && !key) return folderStore(dir);
  const no = () => Promise.reject(wrong({ code: 'storage settings missing' }));
  return { put: no, get: no, drop: no, check: async () => ({ state: 'missing', missing: [...(url ? [] : ['FILES_URL']), ...(key ? [] : ['FILES_KEY'])] }) };
}

/** On this computer: a folder. */
export function folderStore(dir: string): Store {
  const at = (key: string) => join(dir, ...key.split('/'));
  return {
    async put(key, body) { await mkdir(dirname(at(key)), { recursive: true }); await pipeline(body, createWriteStream(at(key), { flags: 'wx' })); },
    get: (key) => new Promise((yes, no) => { const s = createReadStream(at(key)); s.once('open', () => yes(s)).once('error', (e) => no(down(e))); }),
    drop: (key) => rm(at(key), { force: true }),
    check: async () => ({ state: 'here', missing: [] }),
  };
}
/** In the cloud: a private bucket at Supabase. The key stays on the server, the web app never sees it. */
/** The new secret keys (sb_secret_…) are no sign-in tokens, Supabase wants them only as `apikey`. The older long ones go into both. */
export function supabaseStore({ url, key: secret, bucket = 'papers' }: { url: string; key: string; bucket?: string }): Store {
  const who: Record<string, string> = { apikey: secret, ...(!secret.startsWith('sb_') && { authorization: `Bearer ${secret}` }) };
  let known: { state: FileRoom['state']; until: number } | null = null, looking: Promise<FileRoom['state']> | null = null;
  const fail = (state: FileRoom['state'], cause: unknown) => { known = null; return Object.assign(state === 'down' ? down(cause) : wrong(cause), { state }); };
  const ask = async (method: string, path: string, more: RequestInit & { duplex?: 'half' } = {}, patience = 120_000) => {
    const r = await fetch(`${url}/storage/v1/${path}`, { method, ...more, headers: { ...who, ...more.headers }, signal: AbortSignal.timeout(patience) })
      .catch((e: Error & { cause?: { code?: string } }) => { throw fail(e.cause?.code === 'ENOTFOUND' ? 'address' : 'down', e.cause ?? e); });
    if (!r.ok && !(method === 'DELETE' && r.status < 500)) { // what is gone already is gone
      // Supabase says 400 to nearly everything and the real reason in the body. Only the short code is kept, its sentence can hold a path.
      const said = (await r.json().catch(() => null)) as { statusCode?: unknown; error?: unknown; code?: unknown } | null;
      const real = Number(said?.statusCode) || r.status, state = real === 401 || real === 403 ? 'key' : real !== 404 ? 'down' : !said ? 'address' : /bucket/i.test(`${String(said.error)} ${String(said.code)}`) ? 'bucket' : 'down';
      throw fail(state, Object.assign(new Error('storage'), { code: ['storage', r.status, said?.statusCode, said?.error, said?.code].filter((x) => /^[\w ]{1,40}$/.test(String(x ?? ''))).join(' ') }));
    }
    return r;
  };
  return {
    put: async (key, body, type, length) => { await ask('POST', `object/${bucket}/${key}`, { body: Readable.toWeb(body) as ReadableStream, duplex: 'half', headers: { 'content-type': type, ...(length && { 'content-length': String(length) }) } }); },
    get: async (key) => Readable.fromWeb((await ask('GET', `object/authenticated/${bucket}/${key}`)).body as never),
    drop: async (key) => { await ask('DELETE', `object/${bucket}`, { body: JSON.stringify({ prefixes: [key] }), headers: { 'content-type': 'application/json' } }); },
    // It asks for the place itself. That shows the address, the key and the name are right, and costs no file.
    async check() {
      if (known && known.until > Date.now()) return { state: known.state, missing: [] };
      looking ??= ask('GET', `bucket/${bucket}`, {}, 8000).then(async (r) => { await r.arrayBuffer(); return 'ready' as const; }).catch((e: { state?: FileRoom['state'] }) => e.state ?? 'down').finally(() => { looking = null; });
      const state = await looking;
      known = { state, until: Date.now() + (state === 'ready' ? GOOD : BAD) };
      return { state, missing: [] };
    },
  };
}
