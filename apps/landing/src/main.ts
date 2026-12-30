import type { Film, PlaceName, View } from '@app/ui/film';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { ARCHIVE, at, burns, camera, dawn, EVENING, FLOORS, NAMES, opening, PARTS, type Part, PLACES, reel, roomy, START, table, WAITING, week } from './story.ts';

const root = document.documentElement, $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!, all = <T extends HTMLElement>(q: string, from: ParentNode = document) => [...from.querySelectorAll<T>(q)];
const keep = (on: boolean) => { try { sessionStorage.removeItem('flat'); localStorage.setItem('film', on ? 'on' : 'off'); } catch { /* private window: it is asked again next time */ } }, film01 = (on: boolean) => { keep(on); location.replace(`${location.pathname}?film=${on ? 'on' : 'off'}`); };
const moves = root.classList.contains('film'), knob = $('.move'); knob.setAttribute('aria-checked', String(moves));
knob.addEventListener('click', () => film01(!moves)); $('.go').addEventListener('click', () => film01(true)); $('.stay').addEventListener('click', () => { keep(false); root.classList.remove('asks'); });

/** Words and pictures without movement. Also the way out when a device cannot draw 3D. */
const first = $('#evening .poster');
// This device cannot draw it, or lost the picture on the way: the still page, until the window is closed or somebody asks for the film again
const stand = () => { try { sessionStorage.setItem('flat', '1'); location.reload(); } catch { root.classList.replace('film', 'still'); } };
if (moves) play().catch((e: unknown) => { console.error(e); stand(); });

async function play() {
  gsap.registerPlugin(ScrollTrigger, SplitText); await document.fonts.ready; await Promise.all(['300 80px Barlow', '400 40px Barlow', '500 40px Barlow'].map((f) => document.fonts.load(f)));
  $('#stage').before(first); first.setAttribute('aria-hidden', 'true'); // behind the film, so the film can cover it. The words say what is there
  const parts = PARTS.map((id) => document.getElementById(id)!), wide = () => innerWidth >= 900, view: View = { ...START };
  let s = 0, goal = 0, veil = 1, film: Film | null = null, pictures = gsap.timeline(), words = gsap.timeline();

  // ---------- where in the story: from the scroll bar, and back ----------
  let tops: number[] = [], lens: number[] = [];
  const measure = () => { const h = parts[0]!.firstElementChild!.getBoundingClientRect().height; tops = parts.map((e) => e.getBoundingClientRect().top + scrollY); lens = parts.map((e) => e.offsetHeight - h); };
  const story = (y: number) => { let i = tops.length - 1; while (i > 0 && y < tops[i]!) i--; const p = (y - tops[i]!) / lens[i]!; if (p <= 1 || i === tops.length - 1) return i * 2 + Math.min(1, Math.max(0, p)); const end = tops[i]! + lens[i]!; return i * 2 + 1 + (y - end) / (tops[i + 1]! - end); };
  const scrollOf = (t: number) => { const i = Math.floor(t / 2), p = t - i * 2; return p <= 1 ? tops[i]! + p * lens[i]! : tops[i]! + lens[i]! + (p - 1) * (tops[i + 1]! - tops[i]! - lens[i]!); };

  const lenis = new Lenis({ autoRaf: false, lerp: 0.085, wheelMultiplier: 1.15 }); lenis.on('scroll', ScrollTrigger.update); gsap.ticker.lagSmoothing(0);
  measure(); ScrollTrigger.create({ start: 0, end: 'max', onRefresh: () => { measure(); goal = story(scrollY); }, onUpdate: () => { goal = story(scrollY); } });

  // ---------- the words: each letter goes on like a window, in no order, and off again ----------
  const beats = all('.beat').map((el) => { const part = el.closest<HTMLElement>('.ch')!.id as Part, on = el.dataset['on'], off = el.dataset['off']; return { el, on: on === undefined ? -9 : at(part, +on), off: off === undefined ? 99 : at(part, +off), first: on === undefined }; });
  const heads = all('.beat :is(h1, h2, h3)').map((h) => new SplitText(h, { type: 'words,chars', wordsClass: 'word' })), chars = (el: ParentNode) => heads.filter((h) => el.contains(h.elements[0]!)).flatMap((h) => h.chars);
  const rest = (el: ParentNode) => all(':scope > p, :scope > .ways, :scope > .lines', el).filter((e) => !e.closest('.end'));
  function speak() {
    words.kill(); words = gsap.timeline({ paused: true, defaults: { immediateRender: false, ease: 'none' } });
    for (const { el, on, off, first } of beats) {
      const c = chars(el), r = rest(el).filter((e) => !e.matches('.lines')), small = el.matches('.task');
      if (!first) { const from = on % 2 === 0 ? on - 0.46 : on, d = small ? 0.05 : on % 2 === 0 ? 0.42 : 0.05; /* the first words of a part come on while the picture is still dark */ words.fromTo(c, { opacity: 0, color: '#ffcb8a' }, { opacity: 1, duration: d * 0.25, stagger: { amount: d * 0.6, from: 'random' }, immediateRender: true }, from).to(c, { color: '#f0e9dc', duration: d * 0.3, stagger: { amount: d * 0.5, from: 'random' } }, from + d * 0.4); if (r.length) words.fromTo(r, { opacity: 0 }, { opacity: 1, duration: d * 0.4, stagger: d * 0.12, immediateRender: true }, from + d * 0.6); }
      if (off < 90) { const edge = off % 2 === 1, d = edge ? 0.22 : small ? 0.025 : 0.04, from = edge ? off : off - d; words.fromTo(c, { opacity: 1 }, { opacity: 0, duration: d * 0.3, stagger: { amount: d * 0.6, from: 'random' } }, from); if (r.length) words.fromTo(r, { opacity: 1 }, { opacity: 0, duration: d * 0.6 }, from); }
    }
    for (const li of all('.lines li')) { const t = at('talk', +li.dataset['at']!); words.fromTo(li, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.03, immediateRender: true }, t); }
    words.fromTo(first, { opacity: 1 }, { opacity: 0, duration: 0.4 }, 0.3).fromTo('.lines', { opacity: 1 }, { opacity: 0, duration: 0.14 }, at('talk', 1)).fromTo('.board', { opacity: 1 }, { opacity: 1, duration: 0.01 }, 0).fromTo('.hint', { opacity: 1 }, { opacity: 0, duration: 0.06 }, 0.06).fromTo('.days', { opacity: 0 }, { opacity: 1, duration: 0.08, immediateRender: true }, at('week', 0.22)).to('.days', { opacity: 0, duration: 0.1 }, at('week', 1));
    words.time(s, true);
  }

  // ---------- the small building on the right ----------
  const nav = $('.floors'), signs = parts.map((e, i) => { const a = Object.assign(document.createElement('a'), { href: `#${e.id}` }); a.append(Object.assign(document.createElement('span'), { textContent: e.dataset['name']! })); a.classList.add('off'); a.dataset['i'] = `${i}`; return a; }); nav.append(...[...signs].reverse()); // the evening is on the ground, the night on the roof
  let part = -1; const mark = () => { const now = Math.min(PARTS.length - 1, Math.floor((s + 0.5) / 2)); if (now === part) return; part = now; signs.forEach((a, i) => { a.classList.toggle('off', i < now); if (i === now) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); };

  // ---------- names beside the rooms ----------
  const tags = $('.tags'), tag = (html: string[], cls = '') => { const e = document.createElement('div'); e.className = `tag ${cls}`; for (const [i, t] of html.entries()) e.append(i ? Object.assign(document.createElement('small'), { textContent: t }) : t); tags.append(e); return e; };
  const beside = FLOORS.map((ids, i) => ({ y: 4.1 + i * 3.12 + 1.75, ids, el: tag(ids.map((id) => NAMES[id]!)) })), brass = tag(['Your limit today, 5 h'], 'line'), over = tag([''], 'over'); let pointer: [number, number] | null = null;
  const show = (e: HTMLElement, on: number) => { const v = on.toFixed(2); if (e.style.opacity !== v) e.style.opacity = v; }, fade = (t: number, a: number, b: number, d = 0.02) => Math.min(1, Math.max(0, (t - a) / d), Math.max(0, (b - t) / d));
  function names(f: Film) {
    const e = f.tower.eye, p = s - at('plan'), on = view.place === 'tower' && !!e && p > -0.4 && p < 0.8, near = s < 0.4 && view.dark < 0.05 && !!pointer && !!e, id = near ? f.hit(...pointer!) : null, name = id && !finished.has(id) ? NAMES[id] : undefined;
    for (const b of beside) { const k = on && wide() ? fade(p, Math.max(...b.ids.map((i) => LIT[i]!)) + 0.01, 0.74) : 0; show(b.el, k); if (k) b.el.style.transform = `translate(${((12.75 - e!.left) * e!.s).toFixed(1)}px, ${((e!.top - b.y) * e!.s - 14).toFixed(1)}px)`; }
    const k = on ? fade(p, 0.5, 0.75) : 0; show(brass, k); if (k) { const x = wide() ? (12.75 - e!.left) * e!.s : 20; brass.style.transform = `translate(${x.toFixed(1)}px, ${((e!.top - 19.6) * e!.s - (wide() ? 12 : 30)).toFixed(1)}px)`; }
    over.textContent = name ?? over.textContent; show(over, name ? 1 : 0); if (name) over.style.transform = `translate(${pointer![0] + 18}px, ${pointer![1] - 44}px)`; document.body.style.cursor = name ? 'pointer' : '';
  }
  const LIT: Record<string, number> = { report: 0.07, bank: 0.15, site: 0.18, guitar: 0.24, spanish: 0.31, dinner: 0.34, poster: 0.4 };

  // ---------- what happens at a moment, forwards and backwards ----------
  const finished = new Set<string>(), end = { k: 0 }; let ended = false, letter = '', street = -1, talk = '', door = false, close = '', below = true, byHand = false;
  function happen(f: Film) {
    const seen = view.place === 'tower' || view.place === 'flat', quick = !seen || view.dark > 0.9;
    if (s > 1.2 && s < 6) finished.delete('report'); if (s > 1.2) for (const id of [...finished]) if (id === 'guitar' ? !ended : id !== 'report') finished.delete(id);
    if (s > 6 && s < at('rooms', 0.72)) { byHand = false; finished.delete('report'); } else if (s > at('rooms', 0.99) && s < 8 && !byHand) finished.add('report'); // whoever only scrolls sees the light go off too
    if (s < at('night', 0.45) && ended) wake();
    for (const { id } of EVENING.tasks) { const U = f.tower.units.get(id)!, on = burns(id, s); if (finished.has(id)) { if (U.worker.state === 'work') f.leave(id); continue; } if (on && U.worker.state !== 'work') f.home(id); f.light(id, on, quick); }
    const off = finished.has('report'), label = off ? 'Take it back' : 'Done, light off'; if (done.textContent !== label) { done.textContent = label; note.textContent = off ? 'One light less. Everything you do here can be taken back.' : 'Finished? Then the light goes off.'; }
    const open = s < at('night', 0.36); if (open !== below) { below = open; f.ground(open, quick); }
    const wait = s > 3 && s < 6.2; if (wait !== door) { door = wait; f.day.waiting = wait ? WAITING : []; f.tower.guests(true); }
    const zoom = s > at('rooms', 0.72) && s < 7.6 ? 'report' : s > at('night', 0.5) && !ended ? 'guitar' : ''; if (zoom !== close) { close = zoom; f.tower.focus(zoom || null); }
    const mail = f.places.mail; if (mail) { const t = table(s), key = JSON.stringify([t.open, t.letters[0]!.finds]); if (key !== letter) { mail.show(t, !letter); letter = key; } }
    const w = f.places.week, n = s < at('week', 0.4) ? 0 : s < at('week', 0.68) ? 1 : 2; if (w && n !== street) { street = n; w.set(week(n)); }
    const flat = f.places.flat, p = s - at('talk'), say = p > 0.37 && p < 0.68 ? 'breathe' : p > 0.1 && p < 0.9 ? 'look' : ''; if (flat && say !== talk) { talk = say; flat.show(say === 'breathe' ? ['poster'] : []); if (say) flat.watch(); else flat.rest(); }
    if (view.place === 'tower' && s > 16) { f.tower.goal.dawn = end.k; f.tower.goal.door = ended ? 1 : 0; } else f.tower.goal.dawn = f.tower.goal.door = 0;
  }
  // the last light
  function sleep() {
    if (ended || !film) return; ended = true; finished.add('guitar'); const last = $('.last'), none = $('.none');
    gsap.timeline().to(all('.one', last), { opacity: 0, duration: 0.6 }).add(() => { all('.one', last).forEach((e) => { e.hidden = true; }); none.hidden = false; }, 3.4).fromTo(chars(none), { opacity: 0, color: '#ffcb8a' }, { opacity: 1, color: '#f0e9dc', duration: 0.5, stagger: { amount: 0.8, from: 'random' } }, 3.5).fromTo('.end', { autoAlpha: 0 }, { autoAlpha: 1, duration: 1 }, 4.6);
    gsap.to(end, { k: 1, duration: 6, delay: 2.6, ease: 'power2.inOut' });
  }
  function wake() { ended = false; finished.delete('guitar'); gsap.killTweensOf(end); end.k = 0; for (const e of all('.last .one')) { e.hidden = false; e.style.opacity = ''; } $('.none').hidden = true; gsap.set('.end', { autoAlpha: 0 }); speak(); }
  $('#off').addEventListener('click', sleep); const done = $('#done'), note = $('#say'); done.addEventListener('click', () => { byHand = true; if (!finished.delete('report')) finished.add('report'); });

  // ---------- every picture ----------
  const target = () => dawn(wide(), innerHeight) as Record<string, number>, shown: View = { ...view }; let morning = target(), odd = false;
  function place() { // in the middle of the way, when all windows are dark, the picture changes
    const i = Math.min(PARTS.length - 1, Math.floor(s / 2)), g = s - i * 2 - 1, from = PLACES[i]!, to = PLACES[i + 1]; let now = from, dark = 0;
    if (to && to !== from && g > 0) { const missing = film && !(film.places as Record<string, unknown>)[to]; now = g > 0.5 && !missing ? to : from; dark = missing && g > 0.5 ? 1 : 1 - Math.abs(g - 0.5) / 0.5; }
    view.place = now; view.dark = Math.max(dark, veil);
  }
  function tick(time: number, delta: number) {
    lenis.raf(time * 1000); const was = s; s += (goal - s) * (1 - Math.exp(-delta / 90)); if (Math.abs(goal - s) < 0.0002) s = goal; const moving = Math.abs(s - was) > 0.00005;
    if (moving) words.time(s); mark(); place(); for (const b of beats) b.el.classList.toggle('lit', s > b.on - 0.2 && s < b.off + 0.02);
    if (!film?.tower.ready) return; pictures.time(Math.max(s, 0.001)); happen(film);
    if (!moving && veil === 0 && !(odd = !odd)) return; // nobody scrolls: half as many pictures are enough for the people in the rooms
    Object.assign(shown, view); if (end.k) for (const q in morning) (shown as unknown as Record<string, number>)[q] = gsap.utils.interpolate((view as unknown as Record<string, number>)[q]!, morning[q]!, end.k);
    film.draw(shown, performance.now(), moving); names(film); if (view.place === 'week') days(film);
  }
  const dayNames = all('.days li');
  function days(f: Film) { const w = f.places.week; if (!w?.view) return; const half = (w.step * w.view.s) / 2; dayNames.forEach((li, i) => { li.style.transform = `translateX(${(w.px(i) - (w.step * w.view!.s * 0.05)).toFixed(1)}px)`; li.style.visibility = half > 18 ? '' : 'hidden'; }); }

  // ---------- going somewhere by a link ----------
  const jump = (t: number) => { lenis.scrollTo(scrollOf(t), { immediate: true, force: true }); goal = s = t; words.time(s); };
  function go(id: string) {
    const i = PARTS.indexOf(id as Part), t = i ? i * 2 + 0.06 : 0, far = Math.abs(t - s); document.getElementById(id)?.setAttribute('tabindex', '-1');
    if (far < 3) lenis.scrollTo(scrollOf(t), { duration: 1.6 + far * 1.3, easing: (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2) });
    else gsap.timeline({ defaults: { duration: 0.55, ease: 'power1.inOut', onUpdate: () => { veil = v.k; } } }).to(v, { k: 1 }).add(() => jump(t)).to(v, { k: 0, duration: 0.9 }, '+=.08');
    history.replaceState(null, '', `#${id}`); document.getElementById(id)?.focus({ preventScroll: true });
  }
  const v = { k: 0 };
  document.addEventListener('click', (e) => { const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]'); if (a) { e.preventDefault(); go(a.hash.slice(1)); return; } if (s < 0.4 && film && !(e.target as Element).closest('a, button')) { const id = film.hit(e.clientX, e.clientY); if (id && NAMES[id]) { if (finished.has(id)) finished.delete(id); else finished.add(id); } } });
  addEventListener('pointermove', (e) => { pointer = e.pointerType === 'mouse' ? [e.clientX, e.clientY] : null; }, { passive: true });
  // whoever walks through with the keyboard is taken to where the words are
  document.addEventListener('focusin', (e) => { const b = beats.find((q) => q.el.contains(e.target as Node)); if (b && (e.target as Element).matches(':focus-visible') && !b.el.classList.contains('lit')) jump(b.first ? 0 : Math.min(b.on + 0.08, (b.on + Math.min(b.off, b.on + 0.4)) / 2)); });

  // ---------- begin ----------
  speak(); goal = s = story(scrollY); words.time(s); if (location.hash && PARTS.includes(location.hash.slice(1) as Part)) jump(at(location.hash.slice(1) as Part, 0.06)); const intro = beats[0]!;
  if (s < 0.3) { gsap.from(chars(intro.el), { opacity: 0, color: '#ffcb8a', duration: 0.5, stagger: { amount: 1.3, from: 'random' }, delay: 0.15 }); gsap.from(rest(intro.el), { opacity: 0, duration: 0.8, stagger: 0.15, delay: 1 }); }
  gsap.ticker.add(tick);
  // Until the film is ready, a picture of the same moment hangs there. The words come on first, undisturbed.
  const [{ createFilm }] = await Promise.all([import('@app/ui/film'), new Promise((r) => setTimeout(r, s < 0.3 ? 1900 : 0))]), f = createFilm($('#stage'), { onLost: stand });
  f.hole = (name: PlaceName) => { const w = innerWidth, h = innerHeight, b = (x: number, y: number, W: number, H: number) => ({ x: x * w, y: y * h, w: W * w, h: H * h }); return name === 'flat' ? (wide() ? b(0.4, 0.03, 0.59, 0.95) : b(0, 0.42 * roomy(h), 1, 0.98 - 0.42 * roomy(h))) : b(0, 0, 1, 1); };
  const scale = () => { f.board = wide() ? Math.min(1.5, innerHeight / 640, innerWidth / 1150) : Math.min(1, innerWidth / 440); root.style.setProperty('--k', f.board.toFixed(3)); }, frame = () => { scale(); f.size(innerWidth, wide() ? innerHeight : Math.max(innerHeight, $('#stage').clientHeight)); };
  frame(); const light = (n: number) => signs[Math.min(signs.length - 1, Math.floor(n * 0.75))]?.classList.remove('off');
  await f.open({ ...EVENING, waiting: WAITING }, light, opening(wide(), innerWidth, innerHeight)); film = f;
  const who = (id: string) => { const R = f.tower.units.get(id)!.room as unknown as { x0: number; focus: { x: number } }; return R.x0 + R.focus.x; }, cut = () => { pictures.kill(); pictures = reel(view, camera(wide(), who, innerWidth, innerHeight)); pictures.time(Math.max(s, 0.001), true); morning = target(); };
  const breath = () => new Promise((r) => setTimeout(r, 60)), readBoard = () => { const box = $('.board').getBoundingClientRect(), k = f.board; return { box: [box.left / k, box.top / k, box.width / k, box.height / k], rows: all('.board li').map((li) => { const r = li.getBoundingClientRect(); return { id: li.textContent!, x: r.left / k, y: r.top / k, h: r.height / k, up: false }; }), slots: [] as never[] }; };
  const bring = async (name: Exclude<PlaceName, 'tower'>) => {
    await breath(); await f.make(name);
    if (name === 'archive') f.places.archive!.show(ARCHIVE); if (name === 'board') f.places.board!.show({ words: all('.board li').map((l) => l.textContent!), font: '400 25px Barlow', read: readBoard });
    happen(f); await breath(); await f.warm(name);
  };
  cut(); place(); const here = view.place; if (here !== 'tower') await bring(here); // somebody came by a link into the middle: that place first
  part = -1; mark(); root.classList.add('live'); $('#stage').classList.add('ready'); if (s < 0.5) veil = 0; else { v.k = 1; gsap.to(v, { k: 0, duration: 1.8, ease: 'power1.inOut', onUpdate: () => { veil = v.k; } }); }
  let w0 = innerWidth, h0 = innerHeight; addEventListener('resize', () => { if (innerWidth === w0 && !wide() && Math.abs(innerHeight - h0) < 160) return; w0 = innerWidth; h0 = innerHeight; frame(); cut(); speak(); odd = false; }); // the address bar of a phone comes and goes

  // The other places get ready while you look at the first one
  for (const name of ['mail', 'archive', 'flat', 'week', 'board'] as const) if (name !== here) await bring(name);
  for (const id of ['report', 'guitar']) { await breath(); await f.near(id); }
  f.busy = false; Object.assign(window, { ready: true, film: f, jump, view });
}
