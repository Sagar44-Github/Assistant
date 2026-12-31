import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { afterAll, expect, it } from 'vitest';
import { chooseStore, supabaseStore } from './store.ts';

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

it('tells a mistake in the settings from a storage that is only down, and asks once for many questions', async () => {
  let answer: [number, unknown] = [200, { name: 'papers' }], asked = 0;
  const place = createServer((req, res) => { req.resume(); asked++; res.writeHead(answer[0], { 'content-type': 'application/json' }).end(typeof answer[1] === 'string' ? answer[1] : JSON.stringify(answer[1])); });
  await new Promise<void>((go) => { place.listen(0, '127.0.0.1', go); });
  const url = `http://127.0.0.1:${(place.address() as AddressInfo).port}`, look = (...a: [number, unknown]) => { answer = a; return supabaseStore({ url, key: 'sb_secret_made_up' }).check(); };
  try {
    expect((await look(200, { name: 'papers' })).state).toBe('ready');
    expect((await look(400, { statusCode: '404', error: 'Bucket not found', code: 'NoSuchBucket' })).state).toBe('bucket');
    expect((await look(400, { statusCode: '403', error: 'Unauthorized' })).state).toBe('key');
    expect((await look(401, { message: 'Invalid API key' })).state).toBe('key');
    expect((await look(404, '<html>nothing here</html>')).state).toBe('address');
    expect((await look(503, 'busy')).state).toBe('down');
    // it is remembered, until a file did not get through
    const store = supabaseStore({ url, key: 'sb_secret_made_up' }); answer = [200, {}]; asked = 0;
    await Promise.all([store.check(), store.check()]); await store.check();
    expect(asked).toBe(1);
    answer = [400, { statusCode: '404', error: 'Bucket not found' }];
    await expect(store.put('me/1', Readable.from([Buffer.from('%PDF')]), 'application/pdf')).rejects.toMatchObject({ code: 'NOT_READY', detail: expect.stringContaining('Settings') as string });
    expect((await store.check()).state).toBe('bucket');
  } finally { place.close(); }
  expect((await supabaseStore({ url, key: 'sb_secret_made_up' }).check()).state).toBe('down'); // nobody listens there any more
  expect((await supabaseStore({ url: 'https://nobody.invalid', key: 'sb_secret_made_up' }).check()).state).toBe('address');
});
it('without its settings nothing is stored anywhere, and it says which ones are empty', async () => {
  const none = chooseStore({ url: undefined, key: undefined, dir: undefined }), half = chooseStore({ url: 'https://abc.supabase.co', key: undefined, dir: 'somewhere' });
  expect([await none.check(), await half.check()]).toEqual([{ state: 'missing', missing: ['FILES_URL', 'FILES_KEY'] }, { state: 'missing', missing: ['FILES_KEY'] }]);
  await expect(half.put('me/1', Readable.from(['x']), 'text/plain')).rejects.toMatchObject({ code: 'NOT_READY' });
  expect((await chooseStore({ url: undefined, key: undefined, dir: 'somewhere' }).check()).state).toBe('here');
});
