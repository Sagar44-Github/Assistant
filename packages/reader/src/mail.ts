import { calendarOf } from './calendar.ts';
import { htmlOf, type Paper, paperOf } from './papers.ts';

// A saved mail: who, when, about what, and its words (6.21). Pictures and links in it are never loaded.

const raw = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const decoded = (b: Uint8Array, set = 'utf-8') => { try { return new TextDecoder(set).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } };
const base64 = (s: string) => { try { return raw(atob(s.replace(/[^A-Za-z0-9+/=]/g, ''))); } catch { return new Uint8Array(); } }, quoted = (s: string) => raw(s.replace(/=[ \t]*\r?\n/g, '').replace(/=([\dA-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
const words = (s: string) => s.replace(/(=\?[^?]+\?[BQ]\?[^?]*\?=)\s+(?==\?)/gi, '$1').replace(/=\?([^?*]+)[^?]*\?([BQ])\?([^?]*)\?=/gi, (_, set: string, how: string, t: string) => decoded(how.toUpperCase() === 'B' ? base64(t) : quoted(t.replace(/_/g, ' ')), set));
type Part = { head: Map<string, string>; body: string };
function partOf(s: string): Part { const cut = /\r?\n\r?\n/.exec(s), top = cut ? s.slice(0, cut.index) : s; return { head: new Map(top.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).flatMap((l) => { const m = /^([\w-]+):\s*(.*)$/.exec(l); return m ? [[m[1]!.toLowerCase(), m[2]!] as const] : []; })), body: cut ? s.slice(cut.index + cut[0].length) : '' }; }
const value = (h: string, name: string) => new RegExp(`${name}\\*?=(?:"([^"]*)"|([^;\\s]*))`, 'i').exec(h)?.slice(1).find(Boolean);

/** `bytes`: every byte as one letter, because each part of a mail has its own alphabet */
export function mailOf(bytes: string, zone: string): Paper {
  const whole = partOf(bytes), left: string[] = [], texts: { t: Paper; html: boolean }[] = []; let files = 0, count = 0;
  const look = (p: Part, deep: number) => {
    const kind = p.head.get('content-type') ?? 'text/plain', type = kind.split(';')[0]!.trim().toLowerCase();
    if (++count > 200 || deep > 8) return;
    if (type.startsWith('multipart/')) { const b = value(kind, 'boundary'); if (b) for (const s of p.body.split(new RegExp(`(?:^|\\r?\\n)--${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?[ \\t]*(?=\\r?\\n|$)`)).slice(1)) if (s.trim()) look(partOf(s.replace(/^\r?\n/, '')), deep + 1); return; }
    const how = (p.head.get('content-transfer-encoding') ?? '').trim().toLowerCase(), set = value(kind, 'charset'), body = () => decoded(how === 'base64' ? base64(p.body) : how === 'quoted-printable' ? quoted(p.body) : raw(p.body), set);
    if (type === 'text/calendar') { texts.push({ t: calendarOf(body(), zone), html: false }); return; }
    if (/attachment/i.test(p.head.get('content-disposition') ?? '') || !type.startsWith('text/')) { if (!type.startsWith('image/') || /attachment/i.test(p.head.get('content-disposition') ?? '')) files++; return; }
    if (type === 'text/html') { texts.push({ t: htmlOf(body()), html: true }); return; }
    const l = body().split(/\r?\n/), own = l.filter((x) => !/^\s*>/.test(x)); if (own.length < l.length) left.push('The older mail below it is left out.');
    texts.push({ t: { text: own.join('\n').replace(/\n{3,}/g, '\n\n').trim(), left: [], hidden: '' }, html: false });
  };
  look(whole, 0);
  const plain = texts.filter((t) => !t.html && t.t.text), use = plain.length ? plain : texts.filter((t) => t.html), h = (n: string) => words(whole.head.get(n) ?? '').replace(/\s+/g, ' ').trim();
  if (files) left.push(`It has ${files} attached ${files === 1 ? 'file' : 'files'}. Throw ${files === 1 ? 'it' : 'them'} in too, if you need ${files === 1 ? 'it' : 'them'}.`);
  const top = paperOf([{ kind: 'head', t: h('subject') }, { kind: 'text', t: h('from') && `From: ${h('from').replace(/\s*<[^>]*>/, '').replace(/^"|"$/g, '')}` }, { kind: 'text', t: h('date') && `Date: ${h('date').replace(/(\d\d:\d\d)(?::\d\d)?.*$/, '$1')}` }]).text;
  return { text: [top, ...use.map((t) => t.t.text)].filter(Boolean).join('\n'), left: [...left, ...use.flatMap((t) => t.t.left)], hidden: texts.map((t) => t.t.hidden).join(' ').trim() };
}
