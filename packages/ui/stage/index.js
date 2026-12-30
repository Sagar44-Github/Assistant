import { reflections, clamp, ease } from './kit.js';
import { Stage } from './stage.js';
import { Tower, trash } from './tower.js';
import { day as shown } from './day.js';

// Where a place lies on the free part of the screen, from the left and from below. The camera leaves towards it and comes back out of it.
const PLACE = { garden: [0.6, 0.95], routine: [0.88, 0.5], week: [0.5, 0.25], why: [0.25, 0.12], calls: [0.75, 0.12], prio: [0.5, 0.4], later: [0.1, 0.06], month: [0.5, 0.25], inbox: [0.5, 0.1], folders: [0.75, 0.06], chat: [0.5, 0.35], settings: [0.2, 0.1], desk: [0.2, 0.1] };
// The other places are made when they are opened for the first time. `show`: what is seen there.
const MAKE = { garden: async (env) => new (await import('./garden.js')).Garden(env), chat: async (_, tower) => new (await import('./flat.js')).Flat(tower, _), routine: async (env) => new (await import('./blinds.js')).Blinds(env), week: async () => new (await import('./week.js')).Week(), why: async (env) => new (await import('./keys.js')).Keys(env), calls: async (env) => new (await import('./bells.js')).Bells(env), later: async (env) => new (await import('./cases.js')).Cases(env), settings: async (env) => new (await import('./fuse.js')).Fuse(env), month: async () => new (await import('./month.js')).Month(),
  inbox: async (env) => { const [{ Mail }] = await Promise.all([import('./mail.js'), ...['400 40px Barlow', '500 40px Barlow'].map((f) => document.fonts.load(f).catch(() => {}))]); return new Mail(env); },
  folders: async (env) => { const [{ Archive }] = await Promise.all([import('./archive.js'), ...['400 40px Barlow', '500 40px Barlow'].map((f) => document.fonts.load(f).catch(() => {}))]); return new Archive(env); },
  prio: async () => { const { Board } = await import('./board.js'); await document.fonts.load('400 25px Barlow').catch(() => {}); return new Board(); } };
const SHOW = { garden(W, p) { W.show(p); }, folders(W, p) { W.show(p); }, routine(W, p, fresh) { W.plans = p.days; W.show(p.side, p.minute, p.quick || fresh); }, week(W, p, fresh) { if (fresh || W.from !== p.from) W.dark(); W.from = p.from; W.sel = p.sel; W.set(p.days); }, inbox(W, p, fresh) { W.show(p, fresh); }, chat(W, p, fresh) { if (fresh) { W.enter(); W.seen = p.changed; } W.show(p.ids); if (p.ids.length) W.watch(); else if (W.seen !== p.changed) W.watch(7); else W.rest(); W.seen = p.changed; }, ...Object.fromEntries(['why', 'calls', 'prio', 'later', 'settings', 'month'].map((k) => [k, (W, p) => { W.show(p); }])) };
// Everything a place has drawn, to give the graphics memory back
const SCENES = { routine: (W) => [W.F.S, W.glass, ...W.flats.map((f) => f.R.scene)], week: (W) => [W.sky.scene], folders: (W) => [W.hall.S, W.desk.S] }, scenes = (at, W) => [...(SCENES[at]?.(W) ?? []), W.scene].filter(Boolean);
/** Pictures too. One that another place uses as well is simply loaded again there. What was mirrored cannot be loaded again, so it stays. */
const pictures = (S) => S.traverse((o) => { for (const m of [o.material].flat()) if (m) for (const v of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map((u) => u?.value)]) if (v?.isTexture && !v.isRenderTargetTexture) v.dispose(); });
const KEEP = 5; // so many places stay ready besides the building
// The one canvas of the app and its one drawing loop. Words never wait for it, and it never changes data.
export function createBuilding(host, { effects = 'full', onTap, onReady, onLost, onCord, onLine, onStreet } = {}) {
  const canvas = host.appendChild(document.createElement('canvas'));
  let stage; try { stage = new Stage(canvas); } catch (e) { canvas.remove(); throw e; }
  const env = reflections(stage.renderer), tower = new Tower(env), goal = { foot: 0.3, head: 0.9, side: 0 };
  let L, still = effects === 'light', last = 0, T = 0, loop = 0, quality = still ? 0.8 : 1, slow = 0, seen = 0, until = 0, started = false, over = false, paused = false;
  tower.still = still; tower.ready = false;
  // `want`: the other place that is open now, or null for the building. `made`: the ones that exist.
  const made = {}; let want = null, was = tower, cord = null;
  // From place to place: one push of the camera, under a second, a touch skips it. `trip` leaves, `rest` arrives.
  let trip = null, rest = null, later = null, leaving = false, eye = null;
  const there = () => (want && made[want.at]) || tower, world = () => (trip ? trip.from : there());
  function travel(place, home) {
    if (still || paused || !L || (world() === tower && !tower.ready)) return false;
    const s = L.stage, [x, y] = PLACE[place]; rest = null; trip = { from: world(), k: 0, home, at: [(s.x + x * s.w) / L.w, 1 - (s.y + s.h * (1 - y)) / L.h] }; return true;
  }
  function move(dt, u) {
    if (trip && (trip.k = Math.min(1, trip.k + dt / 0.3)) === 1 && (leaving || !want || made[want.at])) {
      rest = { ...trip, k: 0 }; trip = null; if (leaving) { leaving = false; paused = true; rest.home = true; u.dim.value = 0; return; } // the next page has no picture
      stage.cut = 0; if (later) { const h = later; later = null; put(h); }
    }
    if (trip) { const k = trip.k; u.push.value.set(...trip.at, trip.home ? 1 - 0.04 * k : 1 - 0.34 * k * k, 0.1 * k); u.dim.value = 1 - k * k; }
    else if (rest) { rest.k = Math.min(1, rest.k + dt / 0.62); const k = 1 - (1 - rest.k) ** 3; u.push.value.set(...rest.at, rest.home ? 0.62 + 0.38 * k : 0.9 + 0.1 * k, 0.07 * (1 - k)); u.dim.value = 1; if (rest.k === 1) { rest = null; u.push.value.set(0.5, 0.5, 1, 0); } }
  }
  const settle = () => { trip = rest = null; stage.finish.u.push.value.set(0.5, 0.5, 1, 0); stage.finish.u.dim.value = 1; };
  // One thing and its window. What is not there today has its room ready on the top floor, dark.
  function aim() {
    if (!tower.ready) return;
    if (eye === 'door') { tower.unvisit(); return tower.look2('door'); } // who found no room waits there
    const mine = eye ? [...tower.units.values()].filter((U) => U.id.startsWith(`${eye.id}/`)) : [], event = !!eye && tower.event?.id === eye.id;
    if (mine.some((U) => U.id === tower.zoom)) return;
    if (mine.length || !eye?.task) tower.unvisit(); else tower.visit(eye);
    if (!mine.length && !eye?.task) return tower.look2(event ? 'event' : 'all');
    tower.focus((mine.find((U) => !U.t.done) ?? mine[0] ?? eye).id);
  }

  // ---------- the loop: it stops when the app is hidden, and at level "light" as soon as nothing changes any more ----------
  const go = () => { cancelAnimationFrame(loop); if (!over && !paused) loop = requestAnimationFrame(frame); };
  const poke = () => { until = performance.now() + 2600; if (still) { last = performance.now(); go(); } };
  function frame(now, once) {
    const before = last, dt = clamp((now - last) / 1000, 0.001, 0.12), u = stage.finish.u; last = now; if (!L || over) return;
    move(dt, u); if (paused) return;
    for (const k in goal) u[k].value = still || Math.abs(u[k].value - goal[k]) > 0.2 ? goal[k] : ease(u[k].value, goal[k], dt, 12);
    const w = world(); if (w === tower && tower.L !== L) { tower.L = L; tower.go(true); } // the flat had it further away
    const at = w === tower ? '' : trip ? host.dataset.at ?? '' : want?.at ?? ''; if (w !== was) { was = w; stage.cut = 0; }
    if (host.dataset.at !== at) host.dataset.at = at; // which place is really seen. The letter board draws the words of the page itself.
    if (w !== tower || tower.ready) { T += dt; w.update(dt, T); stage.render(w, T); if (w === tower) onLine?.(trip || tower.zoom || tower.shot !== 'all' || !tower.front.userData.line.visible ? null : tower.place(tower.lineAt())); else if (w === made.week && w.view) onStreet?.(w.px(0) - (w.step * w.view.s) / 2, w.step * w.view.s);
      // too slow for this device: fewer pixels, never fewer things
      if (!once && !still && T > 3) { seen++; slow += now - before; if (seen === 50) { const avg = slow / seen; if (avg > 26 && avg < 200 && quality > 0.6) { quality -= 0.15; stage.size(L.w, L.h, quality); } seen = slow = 0; } } }
    if (!once && !document.hidden && (!still || now < until)) go();
  }
  const seenAgain = () => { if (!document.hidden) { last = performance.now(); poke(); go(); } }, next = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { frame(performance.now(), true); setTimeout(r, 0); }; c.port2.postMessage(0); });
  document.addEventListener('visibilitychange', seenAgain);

  // ---------- hands ----------
  const listen = new AbortController(), on = (el, type, f) => el.addEventListener(type, f, { passive: true, signal: listen.signal }); let down, hand = false;
  on(canvas, 'pointerdown', (e) => { if (trip || rest) { if (trip) trip.k = 1; else rest.k = 1; poke(); return; } if (want?.at === 'routine' && world() === made.routine && made.routine.hit(e.clientX, e.clientY)) { cord = e.clientY; made.routine.pull(0); onCord?.(0); try { canvas.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ } return; } down = [e.clientX, e.clientY]; if (want?.at === 'folders' && world() === made.folders && made.folders.grab(e.clientX, e.clientY)) { hand = true; poke(); try { canvas.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ } } });
  const letGo = () => { if (hand) { hand = false; made.folders.drop(); poke(); } if (cord === null) return; cord = null; made.routine.release(); onCord?.(null); poke(); };
  on(canvas, 'pointerup', letGo); on(canvas, 'pointercancel', letGo);
  on(canvas, 'pointerup', (e) => { const d = down; down = null; if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 8) return; const w = world(); if (w !== tower) { const k = w === made.week ? w.hit(e.clientX, e.clientY) : -1; if (k >= 0) onTap?.(`@day/${k}`); const paper = w === made.inbox ? w.hit(e.clientX, e.clientY) : w === made.folders && w.tap(e.clientX, e.clientY); if (paper) onTap?.(paper); return; } if (tower.busy()) tower.skip(); else { const id = tower.zoom ? null : tower.hit(e.clientX, e.clientY); if (id) onTap?.(id); } poke(); });
  on(window, 'pointermove', (e) => { if (hand) { made.folders.drag(e.clientX, e.clientY); poke(); } else if (cord !== null) { made.routine.pull(e.clientY - cord); onCord?.(e.clientY - cord); poke(); } else if (still) { if (want?.at === 'prio' && e.buttons) poke(); } else world().point((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); });
  on(window, 'deviceorientation', (e) => { if (!still && e.gamma !== null) world().point(clamp(e.gamma / 25, -1, 1), clamp((e.beta - 45) / 35, -1, 1)); });
  window.addEventListener('scroll', () => { if (still && want) poke(); }, { capture: true, passive: true, signal: listen.signal }); // the keys go with the words
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!over) onLost?.(); }, { signal: listen.signal });

  // The free place on the screen, in pixels
  function put(hole) {
    const w = innerWidth, h = innerHeight, wide = w >= 600, n = { w, h, wide, stage: { x: hole.x, y: hole.y, w: Math.max(hole.w, 40), h: Math.max(hole.h, 40) } };
    if (JSON.stringify(n) === JSON.stringify(L)) return;
    const size = !L || L.w !== w || L.h !== h; L = n; if (size) stage.size(w, h, quality);
    goal.side = wide ? hole.x / w : 0; goal.foot = wide ? -1 : 1 - (hole.y + hole.h) / h; goal.head = wide ? 1.2 : 1 - hole.y / h; for (const W of Object.values(made)) W.layout(L);
    if (size) tower.layout(L); else { tower.L = L; tower.go(); } poke(); if (!still) go();
  }

  return {
    /** The day changed. On the first call the building is put up, floor by floor. */
    async show(day) {
      Object.assign(shown, day); poke();
      if (started) { await tower.sync(still, next); if (!over) { aim(); poke(); } return; }
      started = true; tower.outside(7); await tower.sync(true, async () => { if (over) return new Promise(() => {}); if (!tower.ready) { tower.ready = true; if (L) tower.layout(L); go(); if (!want) onReady?.(); } await next(); }, true); if (!over) aim(); poke(); go();
    },
    /** Another place instead of the building, or null for the building. */
    async visit(to) {
      const fresh = !!to && (want?.at !== to.at || !made[to.at]); if (want?.at !== to?.at && !leaving) travel((to ?? want).at, !to); if (want?.at === 'chat' && to?.at !== 'chat') made.chat?.show([]); want = to; canvas.style.touchAction = to?.at === 'routine' || to?.at === 'folders' ? 'none' : '';
      if (to && !made[to.at]) { const W = await MAKE[to.at](env, tower); if (over) return; if (!made[to.at]) { made[to.at] = W; W.onNews = poke; W.still = still; if (L) W.layout(L); } }
      if (to && made[to.at]) { const W = made[to.at]; delete made[to.at]; made[to.at] = W; for (const at of Object.keys(made).slice(0, -KEEP)) if (made[at] !== world() && made[at] !== was && at !== want?.at) { const gone = made[at]; delete made[at]; for (const S of scenes(at, gone)) { pictures(S); trash(S); } } } // the one that was open longest ago goes first
      if (want && made[want.at]) { SHOW[want.at](made[want.at], want, fresh); if (fresh) { last = performance.now(); onReady?.(); } } poke(); go();
    },
    /** The free place on the screen, in pixels. The words lie around it on the dark part. */
    place(hole) { if (trip) later = hole; else put(hole); },
    /** One thing: the camera flies across the street to its window. null: back to the whole building. */
    look(at) { eye = at; aim(); poke(); if (!still) go(); },
    /** Another page without this picture is open. */
    pause(yes) {
      if (yes) { if (paused || leaving) return; if (travel('desk', false)) { leaving = true; go(); } else { paused = true; cancelAnimationFrame(loop); } return; }
      if (leaving) { leaving = false; settle(); } else if (paused) { stage.cut = 0; stage.finish.u.dim.value = 1; }
      paused = false; if (later) { const h = later; later = null; put(h); } seenAgain();
    },
    effects(level) { still = level === 'light'; tower.still = still; if (still) settle(); for (const W of Object.values(made)) W.still = still; quality = still ? 0.8 : 1; if (L) stage.size(L.w, L.h, quality); poke(); go(); },
    stop() { over = true; cancelAnimationFrame(loop); listen.abort(); document.removeEventListener('visibilitychange', seenAgain); for (const S of new Set([...Object.entries(made).flatMap(([at, W]) => scenes(at, W)), tower.front, tower.glass, tower.sky.scene, ...[...tower.rooms, ...tower.pool.values(), tower.desk, tower.hall].map((r) => r?.scene)])) if (S) trash(S); env.dispose(); stage.composer.dispose(); stage.target.dispose(); stage.renderer.dispose(); stage.renderer.forceContextLoss(); canvas.remove(); },
  };
}
