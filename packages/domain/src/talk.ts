import { z } from 'zod';
import { belongs } from './folders.ts';
import { askDay, type DayChange, endOfPart, type Item, type Op, type Plan, USUAL, usual } from './plan.ts';
import { mins, addDays, dayWords, hhmm } from './time.ts';
import { againOf, EVERY } from './again.ts';
import { timeOf, whenOf } from './when.ts';

// Talking to the app. Simple sentences are understood here, by code. Everything else goes to the AI, which only says what is meant (D41).

/** What a sentence asks for. Every word, day and number of the answer is made from the plan, never by the AI. */
export type Act =
  | { do: 'done'; id: string; /** Not only the part of today */ all?: boolean } | { do: 'progress'; id: string; percent: number } | { do: 'undo' | 'fits' | 'more' | 'well' | /** What did I miss? */ 'gone' } | { do: 'letter' | 'find'; text: string } | { do: 'why' | 'when'; id: string }
  | { do: 'day'; day: string; days: number } | /** What fits into this time, right now? */ { do: 'gap'; minutes: number } | /** How does this project stand? */ { do: 'folder'; id: string }
  /** `yes`: the number of the plan the user agreed to */
  | { do: 'ops'; ops: Op[]; yes?: number; /** Said when it is done */ and?: string }
  | { do: 'say'; words: string; go?: string }
  | { do: 'ask'; words: string; picks: Choice[] };
export type Choice = { label: string; act: Act; /** A typed "yes" or "nah" means this one */ is?: 'yes' | 'no'; /** Opens a page instead */ go?: string };

/** One line of the conversation, as the page sees it. */
export const Line = z.object({
  id: z.uuid(), who: z.enum(['me', 'app']), text: z.string(), /** More than one sentence: a day, thing by thing */ rows: z.array(z.string()).default([]),
  /** Answers to tap. Empty when it was answered. */ picks: z.array(z.object({ label: z.string(), go: z.string().optional() })).default([]),
  /** This was changed, and can be taken back */ change: z.uuid().nullable().default(null), /** The things it is about: their rooms are seen from the flat */ items: z.array(z.uuid()).default([]), at: z.iso.datetime(),
});
export type Line = z.infer<typeof Line>;
export const NewLine = z.strictObject({ id: z.uuid(), text: z.string().trim().min(1).max(4000), /** The user tapped an answer: of which line, and which one */ pick: z.strictObject({ id: z.uuid(), n: z.int().min(0).max(20) }).optional() });
export type NewLine = z.infer<typeof NewLine>;

// ---------- which thing is meant ----------
const FILL = new Set('the and for with a an of to at on in my this that it is was task part thing work'.split(' '));
const wordsOf = (s: string) => { const all = s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\d]+/gu) ?? [], real = all.filter((w) => !FILL.has(w)); return real.length ? real : all; };
/** The same word, its beginning, or one slip of the finger. */
function near(a: string, b: string) {
  if (a === b || (Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a)))) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
  return (x.length <= 1 && y.length <= 1) || (x.length === 2 && y === `${x[1]}${x[0]}`);
}
/** The things these words can mean. More than one: they fit equally well. All words have to be known, otherwise something else is meant. */
export function find(words: string, plan: Plan, from: Item[] = plan.items): Item[] {
  const said = wordsOf(words);
  const fits = from.flatMap((i) => { const title = wordsOf(i.title); return said.length && said.every((w) => title.some((t) => near(w, t))) ? [{ i, whole: Math.min(1, said.length / title.length) }] : []; });
  const best = fits.filter((f) => f.whole === Math.max(...fits.map((x) => x.whole))).map((f) => f.i), today = best.filter((i) => plan.entries.some((e) => e.itemId === i.id && e.day === plan.day && !e.done));
  return today.length === 1 ? today : best;
}
export const which = (l: Item[], plan: Plan, act: (i: Item) => Act, words = 'Which one do you mean?'): Act => (l.length === 1 ? act(l[0]!) : { do: 'ask', words, picks: l.slice(0, 6).map((i) => ({ label: l.some((x) => x !== i && x.title === i.title) ? `${i.title}, ${dayWords(i.day, plan.day)}` : i.title, act: act(i) })) });
/** What is still open today, or else what comes next */
export const openNow = (p: Plan) => { const l = p.entries.filter((e) => !e.done && e.kind !== 'goal').sort((a, b) => a.day.localeCompare(b.day) || endOfPart(a, p).localeCompare(endOfPart(b, p))), today = l.filter((e) => e.day === p.day); return [...new Set((today.length ? today : l.slice(0, 4)).map((e) => e.itemId))].flatMap((id) => p.items.find((i) => i.id === id) ?? []); };

// ---------- life changes ----------
export const bedtime = (p: Plan, day: string) => hhmm(usual(p.routine ?? USUAL, day).sleep % 1440);
/** "8" in the evening is 8 PM, and so is a time that is over already. */
export function evening(words: string, late: boolean, end = '') { const t = timeOf(words, end); return t && t.check && late && t.time < '12:00' ? hhmm(+t.time.slice(0, 2) * 60 + 720 + +t.time.slice(3)) : t?.time ?? null; }
const life = (change: DayChange): Act => ({ do: 'ops', ops: [{ op: 'day.change', change }] });
export const away = (p: Plan, day: string, from: string | null, to: string | null): Act => (from ? life({ kind: 'away', day, from, to: to ?? bedtime(p, day) })
  : { do: 'ask', words: 'From when?', picks: ['17:00', '18:00', '19:00', '20:00', '21:00'].filter((t) => t < bedtime(p, day) || bedtime(p, day) < '05:00').map((t) => ({ label: `${+t.slice(0, 2) - 12}\u00a0PM`, act: away(p, day, t, to) })) });
/** After days in bed it gets more again slowly (SUD-4). */
export const less = (from: string, to: string, percent: number, and?: string): Act => ({ do: 'ops', ops: [{ op: 'day.change', change: { kind: 'less', from, to, percent, ease: percent === 0 && to > from ? 2 : 0 } }], ...(and && { and }) });
export const CARE = 'Take care.';
export const howMuch = (from: string, to: string): Act => ({ do: 'ask', words: 'How much can you still do?', picks: ([['Nothing', 0], ['A little', 25], ['Half of it', 50], ['Most of it', 75]] as const).map(([label, percent]) => ({ label, act: less(from, to, percent) })) });

// ---------- words for how much ----------
const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }, five = (n: string | number) => Math.round(+n / 5) * 5;
/** "an hour and a half", "90 min", "2h" in minutes */
export function minutesOf(words: string): number | null {
  const s = words.toLowerCase(), n = '(\\d+(?:[.,]\\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten)', of = (x: string) => COUNT[x] ?? +x.replace(',', '.');
  if (/\bhalf an? hour\b/.test(s)) return 30;
  const h = new RegExp(`\\b${n} ?(?:h|hrs?|hours?)\\b( and a half)?`).exec(s) ?? /\b(\d+)( )?and a half hours\b/.exec(s), m = new RegExp(`\\b${n} ?(?:m|mins?|minutes?)\\b`).exec(s);
  return h || m ? five((h ? of(h[1]!) * 60 + (h[2] ? 30 : 0) : 0) + (m ? of(m[1]!) : 0)) : null;
}
/** "40%", "a third", "3 of 5" as a percentage */
export function shareOf(words: string): number | null {
  const s = words.toLowerCase(), p = /(\d{1,3}) ?(?:%|percent)/.exec(s), of = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten) (?:out )?of (?:the )?(\d+|two|three|four|five|six|seven|eight|nine|ten)\b/.exec(s), num = (x: string) => COUNT[x] ?? +x;
  if (p) return +p[1]! > 100 ? null : five(p[1]!);
  if (of) return num(of[1]!) <= num(of[2]!) ? five((100 * num(of[1]!)) / num(of[2]!)) : null;
  return ([[/three quarters/, 75], [/two thirds/, 65], [/\bhalf/, 50], [/\bthird\b/, 35], [/\bquarter\b/, 25], [/\b(?:almost|nearly)\b/, 90], [/\bmost\b/, 75], [/\b(?:nothing|none|not at all|not? .*at all)\b/, 0], [/\b(?:little|a bit|bit of)\b/, 25]] as const).find(([re]) => re.test(s))?.[1] ?? null;
}

// ---------- sentences ----------
const DAY = /^(?:today|tonight|tomorrow|tmrw|tmr|day after tomorrow|(?:this |next )?(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|(?:the )?\d{1,2}(?:st|nd|rd|th)?(?: (?:of )?[a-z]{3,9})?)$/;
const IT = /^(?:it|that|this|this one|that one)?$/, MAYBE = /\b(?:not|never|almost|nearly|if|but|because|before|until|unless|when|should|must|have to|need to|want|will|would|could|and|or|except|by|tomorrow|yesterday)\b|n't/;
/** null: not simple enough, somebody smarter has to read it. `topic`: what was talked about last. */
export function understand(text: string, plan: Plan, topic?: string): Act | null {
  const raw = text.trim().replace(/[’`]/g, "'").replace(/\s+/g, ' '), s = raw.toLowerCase().replace(/[.!?…]+$/, '').replace(/^(?:hey|ok|okay|so|well|please)[, ]+/, '').replace(/[, ]+(?:please|thanks|thank you|finally)$/, '').trim(), last = plan.items.find((i) => i.id === topic);
  const slash = /^\/(\w+) ?(.*)$/.exec(s), rest = slash?.[2] ?? '', cmd = slash?.[1], work = plan.items.filter((i) => i.type === 'work' || i.type === 'later'), open = openNow(plan);
  const meant = (words: string, from = work) => (IT.test(words.trim()) ? (last && from.includes(last) ? [last] : []) : find(words, plan, from));
  const done = (words: string, all = false): Act | null => { const l = meant(words), one = (i: Item): Act => ({ do: 'done', id: i.id, ...(all && { all }) }); return l.length ? which(l, plan, one) : !IT.test(words.trim()) ? null : open.length ? which(open.slice(0, 6), plan, one, 'Which one is done?') : { do: 'say', words: 'Nothing is open, so there is nothing to tick off.' }; };
  const far = (words: string, percent: number): Act | null => { const l = meant(words), one = (i: Item): Act => ({ do: 'progress', id: i.id, percent }); return percent > 100 ? null : l.length ? which(l, plan, one) : IT.test(words.trim()) && open.length ? which(open.slice(0, 6), plan, one, 'Of which one?') : null; };

  if (/^(?:undo(?: (?:it|that|this|the last (?:one|change|thing)))?|take (?:it|that) back)$/.test(s) || cmd === 'undo') return { do: 'undo' };
  if (cmd === 'done') return done(rest);
  if (cmd === 'progress') { const m = /^(.*?) ?(\d{1,3}) ?%?$/.exec(rest); return m ? far(m[1]!, five(m[2]!)) : { do: 'say', words: 'Say it like this: /progress report 50' }; }
  if (cmd === 'add' && !rest) return { do: 'say', words: 'Write what it is right after it: /add essay by Friday, 2 hours' };
  if (cmd && !['why', 'day'].includes(cmd)) return null;

  // "laundry every 10 days", "pay the rent every month on the 1st" (RPT-1)
  const rep = againOf(s), often = rep && !cmd && /^(?:add |remind me to |i (?:have|need) to |i must )?(.+?)[, ]+(?:(?:every|each|once an?) .+|\w+ly)$/i.exec(raw.replace(/[.!?]+$/, ''));
  if (rep && often && !MAYBE.test(often[1]!) && !/\?|^(?:what|when|which|who|why|how|do|does|is|are|can)\b/.test(raw.toLowerCase())) {
    const [tail = ''] = raw.slice(raw.search(EVERY)).split(EVERY).slice(-1), words = tail.replace(/[.!]+$/, '').replace(/^[ ,]*(?:on|from|starting|beginning|by)?[ ,]*(?:the )?/i, '').trim(), when = words && !minutesOf(words) ? whenOf(words, plan.day) : null, m = minutesOf(often[1]!), title = often[1]!.trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase()), there = plan.items.find((i) => (i.type === 'work' || i.type === 'event') && i.title.toLowerCase() === title.toLowerCase());
    if ((!words || (when && !when.or)) && !m && title.length <= 80 && !there) { const feast = /\b(?:birthday|anniversary)\b/i.test(title), day = when?.day ?? (rep.unit === 'day' || rep.unit === 'week' ? addDays(plan.day, 1) : null); if (day && day >= plan.day) return { do: 'ops', ops: [{ op: 'item.create', item: feast ? { type: 'event', title, scene: 'friends', day, again: rep } : { type: 'work', kind: 'task', title, scene: 'desk', day, minutes: 30, guessed: true, again: rep } }], and: feast ? undefined : `I guessed ${mins(30)} for it.` } as Act; }
  }

  // "print the report after writing it", "first the essay, then the slides" (PLN-10). Only when both are there already.
  const turns = raw.replace(/[.!]+$/, ''), o = cmd || /\?|^(?:what|when|which|who|why|how|do i|does|is|are|can|move|put|add|remind|i'?m|i am|i've|i have|i did|i finished)\b/i.test(raw) ? null
    : /^(?:first|start with|begin with) (?<a>.+?),? (?:and then|only then|then|before) (?<b>.+)$/i.exec(turns) ?? /^(?:do )?(?<a>.+?) (?:(?:comes|goes|is|(?:has to|must) (?:come|be done|be finished)) )?before (?<b>.+)$/i.exec(turns) ?? /^(?:do |i can only |only )?(?<b>.+?) (?:(?:comes|goes) )?(?:only )?(?:after|once|when) (?<a>.+?)(?: is (?:done|finished|ready))?$/i.exec(turns);
  if (o) {
    const works = plan.items.filter((i) => i.type === 'work' && i.left), of = (w: string) => (DAY.test(w.toLowerCase()) ? [] : meant(w.toLowerCase(), works)), a = of(o.groups!['a']!), b = of(o.groups!['b']!);
    const pair = (x: Item) => b.filter((y) => y !== x);
    if (a.length && b.length && a.every((x) => pair(x).length)) return which(a, plan, (x) => which(pair(x), plan, (y) => ({ do: 'ops', ops: [{ op: 'item.after', id: y.id, after: [...new Set([...y.after, x.id])] }] })), 'What comes first?');
  }

  // "the report waits for Ravi", "waiting for Ravi on the report" (WAI-1)
  const w = /^(?:i'm |i am |we are |we're )?waiting (?:for|on) (?<who>.+?) (?:for|about|on|with|to finish) (?<what>.+)$/i.exec(raw.replace(/[.!]+$/, '')) ?? /^(?<what>.+?) (?:waits|(?:is |am )?waiting) (?:for|on) (?<who>.+)$/i.exec(raw.replace(/[.!]+$/, ''));
  if (w && !/^(?:what|which|who|why|when)\b/i.test(raw)) { const l = meant(w.groups!['what']!), who = w.groups!['who']!.slice(0, 80); if (l.length) return which(l, plan, (i) => ({ do: 'ops', ops: [{ op: 'item.wait', id: i.id, waiting: { for: who, ask: askDay(plan.day, i.type === 'work' ? i.day : null) } }] })); }

  // what is written down somewhere (MEM-2)
  const hunt = /^(?:search|find|look (?:up|for)) (?:for )?(.+) in (?:my |the )?(?:notes?|papers?|folders?|pages?)$/.exec(s) ?? /^what (?:did i (?:write|note)(?: down)?|(?:do|does) my (?:notes?|papers?|pages?|folders?) say) (?:about|on|for) (.+)$/.exec(s) ?? /^where did i (?:write|note) (?:down )?(.+)$/.exec(s);
  if (hunt) return { do: 'find', text: hunt[1]! };

  let m = /^(?:i'm |i am |i've |i have |i )?(?:just |already |all |completely )?(?:done|finished|completed|did|ticked off)(?: with)?\b ?(.*)$/.exec(s) ?? /^(.+?) (?:is |are )?(?:all |now )?(?:done|finished|completed)(?: now)?$/.exec(s);
  if (m && !MAYBE.test(s) && !/\d ?%|\bhalf|^(?:what|which|who|is|are|how)\b/.test(s)) { const all = /\b(?:all of|completely|entirely|the whole)\b/; return done(m[1]!.replace(all, '').trim(), all.test(s)); }

  m = /\b(\d{1,3}) ?(?:%|percent)|\bhalf(?:way)?\b/.exec(s);
  if (m && !MAYBE.test(s) && !/^(?:what|how|is)\b/.test(s)) { const l = far(s.replace(m[0], ' ').replace(/\b(?:i'm|i am|i've|i have|i|am|done|finished|did|with|of|through|about|at|are|now)\b|'s\b/g, ' ').replace(/\s+/g, ' ').trim(), m[1] ? five(m[1]) : 50); if (l) return l; }

  if ((/^why\b/.test(s) && s !== 'why not') || cmd === 'why') {
    const words = (cmd ? rest : s).replace(/\b(?:why|did|do|does|you|i|move|moved|put|plan|planned|today|tomorrow|not|have|there|here|now|so|are|these|those|has|be|late|early)\b|n't\b|'s\b/g, ' ').trim(), l = meant(words, plan.items);
    return l.length ? which(l, plan, (i) => ({ do: 'why', id: i.id })) : IT.test(words) ? { do: 'say', words: 'The board says for each thing why it is on today, and why the others wait.', go: '/why' } : null;
  }
  if (/^(?:when|what day|which day)\b/.test(s)) { const l = meant(s.replace(/\b(?:when|what day|which day|do|does|i|have|must|should|will|be|due|planned|start|again|next|am)\b|'s\b/g, ' ').trim(), plan.items); return l.length ? which(l, plan, (i) => ({ do: 'when', id: i.id })) : null; }

  if (/^(?:(?:this|it) is |it's )?(?:way )?too (?:much|full)$|^i (?:can't|cannot) do (?:it |this |that )?all(?: of (?:it|this|that))?$|^what (?:do|should|can) i do now$|^does (?:it|everything|this) (?:all )?fit$|^i'm (?:completely |totally |so |really )?(?:overwhelmed|stressed)$|^help(?: me)?$/.test(s)) return { do: 'fits' };
  if (/^what (?:did i|have i|did we) miss(?:ed)?(?: .*)?$|^(?:what|anything|did anything) (?:happened|happen|new|changed)(?: here)? (?:while|when) i was (?:gone|away|out|on holiday|on vacation|sick|ill)$/.test(s)) return { do: 'gone' };
  if (/^(?:i (?:have|got) |i've (?:got )?)?(?:some |more |free )*time left$|^i have (?:some |more )?free time$|^what else(?: can i do)?$|^i'm (?:bored|ahead)$/.test(s)) return { do: 'more' };
  m = /^(?:i(?:'ve| have)?(?: got)?(?: only)?(?: have)?|what (?:fits|can i do) in(?:to)?)(?: only| just| about)? ((?:\d+|an?|one|two|three|half an) ?(?:h|hrs?|hours?|m|mins?|minutes?)(?: and a half)?)(?: (?:left|free|now|right now|to spare|of time|time))*$/.exec(s);
  const gap = m && minutesOf(m[1]!);
  if (gap && gap <= 480) return { do: 'gap', minutes: gap };
  // "I think best in the morning", "my head is fresh from 9 to 12" (PLN-11)
  m = /^(?:my head is (?:fresh|clear)|(?:i'm|i am) (?:fresh|sharpest|most awake|at my best)|i (?:think|work|study|focus|concentrate|learn) best) (?:in the (mornings?|afternoons?|evenings?)|at (nights?)|from ([\d:.]+ ?(?:[ap]\.?m\.?)?) (?:to|until|till) ([\d:.]+ ?(?:[ap]\.?m\.?)?))$/.exec(s);
  if (m) {
    const part = (m[1] ?? m[2] ?? '').replace(/s$/, ''), late = usual(plan.routine ?? USUAL, plan.day).sleep, early = usual(plan.routine ?? USUAL, plan.day).wake + 30, set = part === 'morning' ? [hhmm(early), hhmm(Math.max(720, early + 120))] : part === 'afternoon' ? ['14:00', '17:00'] : part === 'evening' ? ['18:00', '21:00'] : part ? [hhmm((late - 210) % 1440), hhmm((late - 30) % 1440)] : [evening(m[3]!, false, m[4]), evening(m[4]!, false)];
    if (set[0] && set[1] && set[0] !== set[1]) return { do: 'ops', ops: [{ op: 'fresh.set', fresh: { from: set[0], to: set[1] } }] };
  }
  if (/^(?:i'm |i am |i feel |feeling )(?:much |a bit |all )?(?:better|well again|fine again|healthy|good again)(?: now| again)?$|^i have time again$/.test(s)) return { do: 'well' };
  if (/^(?:i'm |i am |i feel |feeling )?(?:a bit |really |so |very )?(?:sick|unwell|ill|not (?:feeling )?(?:well|good))(?: today)?$/.test(s)) return less(plan.day, plan.day, 0, CARE);
  m = /^(?:i'm |i am )?(?:going out|away|going to a party|out)(?: with (?:some )?(?:friends|family))?(?: tonight| this evening| today)?(?: (?:from|at) ([\d:.]+ ?(?:[ap]\.?m\.?)?))?(?: (?:to|until|till) ([\d:.]+ ?(?:[ap]\.?m\.?)?))?(?: tonight| this evening| today)?$/.exec(s);
  if (m && /going|out|tonight/.test(s)) return away(plan, plan.day, m[1] ? evening(m[1], true, m[2]) : null, m[2] ? evening(m[2], true) : null);

  // "I am gone from Friday to Sunday", "away for the weekend"
  m = /^(?:i'm |i am |i'll be |i )?(?:go(?:ing)? away|away|gone|off|on (?:holiday|vacation))(?: for| on| over| from)?(?: the| this)? (.+?)(?: (?:to|until|till) (.+))?$/.exec(s);
  if (m) {
    const at = (w: string) => { const d = DAY.test(w) ? whenOf(w, plan.day) : null; return d && !d.or && d.day >= plan.day ? d.day : null; }, weekend = m[1] === 'weekend' && !m[2] ? addDays(plan.day, (6 - new Date(plan.day).getUTCDay() + 7) % 7) : null, from = weekend ?? at(m[1]!), to = weekend ? addDays(weekend, 1) : m[2] ? at(m[2]) : from;
    if (from && to && to >= from) return less(from, to, 0);
  }

  m = /^(?:how (?:is|are|far (?:is|are|am i (?:with|in|on)))|how's|(?:what is |what's )?(?:the )?(?:status|state) of|where (?:do i stand|am i) (?:with|in|on)) (?:my |the )?(.+?)(?: project| folder)?(?: going| doing| coming along| standing)?$/.exec(s);
  const project = m && !DAY.test(m[1]!) && belongs(m[1]!, plan.folders);
  if (project) return { do: 'folder', id: project.id };

  if (cmd === 'day' || DAY.test(s) || /^(?:this|next) week$/.test(s) || /^(?:show(?: me)?|tell me|what(?:'?s| is| are| do| does| have)?|how(?:'s| is| does)|my) /.test(s)) {
    const words = (cmd ? rest : s).replace(/'s\b|\b(?:whats?|is|are|do|does|i|have|got|to|show|tell|me|my|the|on|for|about|plan|plans|planned|schedule|agenda|day|look|like|how|left|next(?! week| [mtwfs]\w+day)|up|coming|all|there)\b/g, ' ').replace(/\s+/g, ' ').trim(), at = DAY.test(words) ? whenOf(words, plan.day) : null;
    if (!words && (cmd || /\b(?:day|plan|left|next|agenda|schedule|to do)\b/.test(s))) return { do: 'day', day: plan.day, days: 1 };
    if (/^(?:this )?week$/.test(words)) return { do: 'day', day: plan.day, days: 7 };
    if (words === 'next week') return { do: 'day', day: addDays(plan.day, (8 - new Date(plan.day).getUTCDay()) % 7 || 7), days: 7 };
    if (at && !at.or && at.day >= plan.day) return { do: 'day', day: at.day, days: 1 };
  }
  return null;
}

const YES = /^(?:yes|yep|yeah|yup|y|sure|ok|okay|do it|go ahead|please do|sounds good|alright|all right|good)(?: please|,? do it)?(?=$|[\s,.!])[\s,.!]*/i, NO = /^(?:no|nah|nope|n|leave it|not now|rather not|never mind|don't)(?: thanks| thank you|,? leave it)?(?=$|[\s,.!])[\s,.!]*/i;
/** Is this an answer to the open question? `rest`: what else was said. */
export function answers(text: string, picks: Choice[]): { n: number; rest: string } | null {
  const t = text.trim().replace(/[’`]/g, "'"), same = picks.findIndex((p) => p.label.toLowerCase() === t.toLowerCase().replace(/[.!]+$/, ''));
  if (same >= 0) return { n: same, rest: '' };
  for (const [is, re] of [['yes', YES], ['no', NO]] as const) { const m = re.exec(t), n = picks.findIndex((p) => p.is === is); if (m && n >= 0) return { n, rest: t.slice(m[0].length).replace(/^(?:and|but|actually|then|also)\b[, ]*/i, '').trim() }; }
  const said = wordsOf(t), l = picks.flatMap((p, n) => (!p.is && said.length < 5 && said.every((w) => wordsOf(p.label).some((x) => near(w, x))) ? [n] : []));
  return l.length === 1 ? { n: l[0]!, rest: '' } : null;
}
