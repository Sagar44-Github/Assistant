import { reflections, clamp, ease } from './kit.js';
import { Stage } from './stage.js';
import { Tower, trash } from './tower.js';
import { day as shown } from './day.js';

// The one canvas of the app and its one drawing loop. Words never wait for it, and it never changes data.
export function createBuilding(host, { effects = 'full', onTap, onReady, onLost } = {}) {
  const canvas = host.appendChild(document.createElement('canvas'));
  let stage; try { stage = new Stage(canvas); } catch (e) { canvas.remove(); throw e; }
  const env = reflections(stage.renderer), tower = new Tower(env), goal = { foot: 0.3, head: 0.9, side: 0 };
  let L, still = effects === 'light', last = 0, T = 0, loop = 0, quality = still ? 0.8 : 1, slow = 0, seen = 0, until = 0, started = false, over = false, paused = false;
  tower.still = still; tower.ready = false;

  // ---------- the loop: it stops when the app is hidden, and at level "light" as soon as nothing changes any more ----------
  const go = () => { cancelAnimationFrame(loop); if (!over && !paused) loop = requestAnimationFrame(frame); };
  const poke = () => { until = performance.now() + 2600; if (still) { last = performance.now(); go(); } };
  function frame(now, once) {
    const before = last, dt = clamp((now - last) / 1000, 0.001, 0.12), u = stage.finish.u; last = now; if (!L || over) return;
    for (const k in goal) u[k].value = still || Math.abs(u[k].value - goal[k]) > 0.2 ? goal[k] : ease(u[k].value, goal[k], dt, 12);
    if (tower.ready) { T += dt; tower.update(dt, T); stage.render(tower, T);
      // too slow for this device: fewer pixels, never fewer things
      if (!once && !still && T > 3) { seen++; slow += now - before; if (seen === 50) { const avg = slow / seen; if (avg > 26 && avg < 200 && quality > 0.6) { quality -= 0.15; stage.size(L.w, L.h, quality); } seen = slow = 0; } } }
    if (!once && !document.hidden && (!still || now < until)) go();
  }
  const seenAgain = () => { if (!document.hidden) { last = performance.now(); poke(); go(); } }, next = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { frame(performance.now(), true); setTimeout(r, 0); }; c.port2.postMessage(0); });
  document.addEventListener('visibilitychange', seenAgain);

  // ---------- hands ----------
  const listen = new AbortController(), on = (el, type, f) => el.addEventListener(type, f, { passive: true, signal: listen.signal }); let down;
  on(canvas, 'pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  on(canvas, 'pointerup', (e) => { const d = down; down = null; if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 8) return; if (tower.busy()) tower.skip(); else { const id = tower.hit(e.clientX, e.clientY); if (id) onTap?.(id); } poke(); });
  on(window, 'pointermove', (e) => { if (!still) tower.point((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); });
  on(window, 'deviceorientation', (e) => { if (!still && e.gamma !== null) tower.point(clamp(e.gamma / 25, -1, 1), clamp((e.beta - 45) / 35, -1, 1)); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!over) onLost?.(); }, { signal: listen.signal });

  return {
    /** The day changed. On the first call the building is put up, floor by floor. */
    async show(day) {
      Object.assign(shown, day); poke();
      if (started) return tower.sync(still, next);
      started = true; tower.outside(7); await tower.sync(true, async () => { if (over) return new Promise(() => {}); if (!tower.ready) { tower.ready = true; if (L) tower.layout(L); go(); onReady?.(); } await next(); }, true); poke(); go();
    },
    /** The free place on the screen, in pixels. The words lie around it on the dark part. */
    place(hole) {
      const w = innerWidth, h = innerHeight, wide = w >= 600, n = { w, h, wide, stage: { x: hole.x, y: hole.y, w: Math.max(hole.w, 40), h: Math.max(hole.h, 40) } };
      if (JSON.stringify(n) === JSON.stringify(L)) return;
      const size = !L || L.w !== w || L.h !== h; L = n; if (size) stage.size(w, h, quality);
      goal.side = wide ? hole.x / w : 0; goal.foot = wide ? -1 : 1 - (hole.y + hole.h) / h; goal.head = wide ? 1.2 : 1 - hole.y / h;
      if (size) tower.layout(L); else { tower.L = L; tower.go(); } poke(); if (!still) go();
    },
    /** Another page without this picture is open. */
    pause(yes) { paused = yes; if (yes) cancelAnimationFrame(loop); else seenAgain(); },
    effects(level) { still = level === 'light'; tower.still = still; quality = still ? 0.8 : 1; if (L) stage.size(L.w, L.h, quality); poke(); go(); },
    stop() { over = true; cancelAnimationFrame(loop); listen.abort(); document.removeEventListener('visibilitychange', seenAgain); for (const S of [tower.front, tower.glass, tower.sky.scene, ...[...tower.rooms, ...tower.pool.values(), tower.desk, tower.hall].map((r) => r?.scene)]) if (S) trash(S); env.dispose(); stage.composer.dispose(); stage.target.dispose(); stage.renderer.dispose(); stage.renderer.forceContextLoss(); canvas.remove(); },
  };
}
