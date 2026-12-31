import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { afterAll, expect, it } from 'vitest';
import { supabaseStore } from './store.ts';

const seen: { headers: IncomingHttpHeaders; body: string }[] = [];
const cloud = createServer((req, res) => { let body = ''; req.on('data', (c) => { body += String(c); }).on('end', () => { seen.push({ headers: req.headers, body }); res.end('{}'); }); });
await new Promise<void>((go) => { cloud.listen(0, '127.0.0.1', go); });
afterAll(() => { cloud.close(); });
const put = async (key: string) => { await supabaseStore({ url: `http://127.0.0.1:${(cloud.address() as AddressInfo).port}`, key }).put('me/1', Readable.from([Buffer.from('%P'), Buffer.from('DF')]), 'application/pdf', 4); return seen.at(-1)!; };

it('sends a new secret key only as apikey, and says how long the file is', async () => {
  const { headers, body } = await put('sb_secret_made_up');
  expect(headers).toMatchObject({ apikey: 'sb_secret_made_up', 'content-length': '4', 'content-type': 'application/pdf' });
  expect(headers).not.toHaveProperty('authorization'); expect(headers).not.toHaveProperty('transfer-encoding'); expect(body).toBe('%PDF');
});
it('sends an older key in both places', async () => { expect((await put('eyJ.made.up')).headers).toMatchObject({ apikey: 'eyJ.made.up', authorization: 'Bearer eyJ.made.up' }); });
