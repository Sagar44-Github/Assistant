import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { crc32, createDeflateRaw } from 'node:zlib';

/** A zip file that is written while it is sent, so nothing lies in memory as a whole. shortcut: at most 4 GB, that is four times what the storage holds. */
export async function* zip(parts: AsyncIterable<{ name: string; body: Readable }>, at: Date): AsyncGenerator<Buffer> {
  const list: Buffer[] = [], time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1), date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  let offset = 0;
  for await (const { name, body } of parts) {
    const n = Buffer.from(name), start = offset, head = Buffer.alloc(30);
    // 0x0808: the name is UTF-8, and the sizes come after the contents, because nobody knows them before
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0808, 6); head.writeUInt16LE(8, 8); head.writeUInt16LE(time, 10); head.writeUInt16LE(date, 12); head.writeUInt16LE(n.length, 26);
    yield head; yield n; offset += 30 + n.length;
    let crc = 0, size = 0, packed = 0;
    const small = createDeflateRaw(), feed = pipeline(body, async function* (source: AsyncIterable<Buffer>) { for await (const c of source) { crc = crc32(c, crc); size += c.length; yield c; } }, small);
    feed.catch(() => {}); // it breaks the loop below as well
    for await (const c of small) { packed += (c as Buffer).length; yield c as Buffer; }
    await feed;
    const tail = Buffer.alloc(16), entry = Buffer.alloc(46);
    tail.writeUInt32LE(0x08074b50, 0); tail.writeUInt32LE(crc, 4); tail.writeUInt32LE(packed, 8); tail.writeUInt32LE(size, 12);
    yield tail; offset += packed + 16;
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); head.copy(entry, 6, 4, 14); entry.writeUInt32LE(crc, 16); entry.writeUInt32LE(packed, 20); entry.writeUInt32LE(size, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(start, 42);
    list.push(entry, n);
  }
  const all = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(list.length / 2, 8); end.writeUInt16LE(list.length / 2, 10); end.writeUInt32LE(all.length, 12); end.writeUInt32LE(offset, 16);
  yield all; yield end;
}
