import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AppError } from '@app/domain';

/** The private place for files. Nobody reaches it but the server, and a file never lies in memory as a whole. */
export type Store = { put(key: string, body: Readable, type: string, /** In bytes, 0 if nobody said */ length?: number): Promise<void>; get(key: string): Promise<Readable>; drop(key: string): Promise<void> };
const down = (cause?: unknown) => new AppError('NOT_READY', 'I cannot reach the place where the files lie. Try it again in a while.', { cause });

/** On this computer: a folder. */
export function folderStore(dir: string): Store {
  const at = (key: string) => join(dir, ...key.split('/'));
  return {
    async put(key, body) { await mkdir(dirname(at(key)), { recursive: true }); await pipeline(body, createWriteStream(at(key), { flags: 'wx' })); },
    get: (key) => new Promise((yes, no) => { const s = createReadStream(at(key)); s.once('open', () => yes(s)).once('error', (e) => no(down(e))); }),
    drop: (key) => rm(at(key), { force: true }),
  };
}
/** In the cloud: a private bucket at Supabase. The key stays on the server, the web app never sees it. */
/** The new secret keys (sb_secret_…) are no sign-in tokens, Supabase wants them only as `apikey`. The older long ones go into both. */
export function supabaseStore({ url, key: secret, bucket = 'papers' }: { url: string; key: string; bucket?: string }): Store {
  const who: Record<string, string> = { apikey: secret, ...(!secret.startsWith('sb_') && { authorization: `Bearer ${secret}` }) };
  const ask = async (method: string, path: string, more: RequestInit & { duplex?: 'half' } = {}) => {
    const r = await fetch(`${url}/storage/v1/object/${path}`, { method, ...more, headers: { ...who, ...more.headers }, signal: AbortSignal.timeout(120_000) }).catch((e: unknown) => { throw down(e); });
    if (!r.ok && !(method === 'DELETE' && r.status < 500)) { // what is gone already is gone
      // Supabase says 400 to nearly everything and the real reason in the body. Only the short code is kept, its sentence can hold a path.
      const said = (await r.json().catch(() => null)) as { statusCode?: unknown; error?: unknown; code?: unknown } | null;
      throw down(Object.assign(new Error('storage'), { code: ['storage', r.status, said?.statusCode, said?.error, said?.code].filter((x) => /^[\w ]{1,40}$/.test(String(x ?? ''))).join(' ') }));
    }
    return r;
  };
  return {
    put: async (key, body, type, length) => { await ask('POST', `${bucket}/${key}`, { body: Readable.toWeb(body) as ReadableStream, duplex: 'half', headers: { 'content-type': type, ...(length && { 'content-length': String(length) }) } }); },
    get: async (key) => Readable.fromWeb((await ask('GET', `authenticated/${bucket}/${key}`)).body as never),
    drop: async (key) => { await ask('DELETE', bucket, { body: JSON.stringify({ prefixes: [key] }), headers: { 'content-type': 'application/json' } }); },
  };
}
