import { THREE, reflections, clamp, ease } from './kit.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Stage } from './stage.js';
import { Tower, WIDE, GROUND, level } from './tower.js';
import { day } from './day.js';
export { WIDE, GROUND, level };
// The landing page: the same building and the same places as in the app, but the camera follows the scroll bar.
// The page says where in the story it is. Nothing in here remembers a direction, so scrolling back shows the same pictures.

// Between two places the picture goes dark window by window, and the next one lights up the same way.
class Panes extends Pass {
  constructor() {
    super(); this.enabled = false; this.u = { tDiffuse: { value: null }, asp: { value: 1 }, k: { value: 0 }, rows: { value: 5 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: /* glsl */`
      varying vec2 v; uniform sampler2D tDiffuse; uniform float asp, k, rows; float h(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
      void main(){
        vec2 g = vec2((v.x - .5)*asp*rows*1.55 + .5, v.y*rows), i = floor(g), f = fract(g); float r = h(i + 3.), off = smoothstep(r*.80, r*.80 + .10, k), near = smoothstep(0., .16, k);
        float bar = max(smoothstep(.030, .018, min(f.x, 1. - f.x)), smoothstep(.020, .012, min(f.y, 1. - f.y))), thin = max(smoothstep(.010, .005, abs(f.x - .5)), smoothstep(.007, .003, abs(f.y - .70)));
        vec3 c = texture2D(tDiffuse, v).rgb, glass = vec3(.030, .036, .047)*(.55 + .5*f.y + .35*h(i + 9.)); c = mix(c, glass, off); c = mix(c, vec3(.016, .017, .020), max(bar, thin*.8)*near); gl_FragColor = vec4(c, 1.);
      }` }));
  }
  render(r, write, read) { this.u.tDiffuse.value = read.texture; r.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(r); }
}

/** The tower with a camera that is told where to be. `shot`: x, y, w, h what must fit into the free place, px, py, d where the eye is. */
class House extends Tower {
  constructor(env) { super(env); this.at = { x: WIDE / 2, y: 9, w: 30, h: 22, px: WIDE / 2, py: 7, d: 34, plane: 0 }; }
  rect() { this.k = 1; return this.at; }
  go() { this.k = 1; this.from = null; }
}

const MAKE = {
  mail: async (env) => new (await import('./mail.js')).Mail(env),
  archive: async (env) => new (await import('./archive.js')).Archive(env),
  week: async () => new (await import('./week.js')).Week(),
  flat: async (env, tower) => new (await import('./flat.js')).Flat(tower, env),
  board: async () => new (await import('./board.js')).Board(),
};

export function createFilm(host, { still = false, onLost } = {}) {
  const canvas = host.appendChild(document.createElement('canvas')); let stage; try { stage = new Stage(canvas); } catch (e) { canvas.remove(); throw e; }
  const env = reflections(stage.renderer), tower = new House(env), places = { tower }, panes = new Panes(), u = stage.finish.u, L = { w: 1, h: 1, wide: true, stage: { x: 0, y: 0, w: 1, h: 1 } };
  stage.composer.addPass(panes); tower.still = still; tower.ready = false; let T = 0, quality = 1, slow = 0, seen = 0, was = null, last = 0, over = false;
  const next = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => setTimeout(r, 0); c.port2.postMessage(0); });
  const point = (e) => { const x = (e.clientX / innerWidth) * 2 - 1, y = 1 - (e.clientY / innerHeight) * 2; for (const k in places) places[k].point?.(x, y); };
  if (!still && matchMedia('(pointer: fine)').matches) addEventListener('pointermove', point, { passive: true });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!over) onLost?.(); });

  return {
    canvas, tower, places, stage, finish: u,
    size(w, h) { L.w = w; L.h = h; L.wide = w >= 600; stage.size(w, h, quality); panes.u.asp.value = w / h; panes.u.rows.value = w > h ? 5 : 8; for (const k in places) if (k !== 'tower') places[k].layout({ ...L, stage: this.hole(k) }); },
    /** The free place of each picture, in pixels. The page sets this function. */
    hole: () => ({ x: 0, y: 0, w: L.w, h: L.h }),
    /** Puts up the building, room by room. `step` is told how far it is. */
    async open(first, step) { Object.assign(day, first); tower.outside(7); let n = 0; await tower.sync(true, async () => { step?.(++n); await next(); }, true); tower.ready = true; },
    /** Another place gets ready in the background. */
    async make(name) { if (places[name] || over) return places[name]; const W = await MAKE[name](env, tower); if (over) return; W.still = still; places[name] = W; W.layout({ ...L, stage: this.hole(name) }); return W; },
    /** So the first picture of a place does not have to wait for its shaders. */
    async warm(name) { const W = places[name], S = W?.S ?? W?.scene ?? W?.hall?.S; if (S?.isScene && W.cam) await stage.renderer.compileAsync(S, W.cam).catch(() => {}); },
    /** One picture. `v` comes from the timeline of the page. */
    draw(v, now) {
      const dt = clamp((now - last) / 1000, 0.001, 0.1), gap = now - last; last = now; const W = places[v.place]; T += dt; if (!W || (W === tower && !tower.ready)) return false;
      const cut = was !== v.place; was = v.place;
      if (W === tower) { tower.L = L; L.stage = { x: v.hx * L.w, y: v.hy * L.h, w: v.hw * L.w, h: v.hh * L.h }; const a = tower.at; a.x = v.x; a.y = v.y; a.w = Math.exp(v.w); a.h = Math.exp(v.h); a.px = v.px; a.py = v.py; a.d = Math.exp(v.d); a.plane = v.plane; }
      W.update(dt, T); u.side.value = v.side; u.foot.value = v.foot; u.head.value = v.head; u.dim.value = 1; panes.u.k.value = v.dark; panes.enabled = v.dark > 0.002; if (cut) stage.cutAt = now - 999;
      stage.render(W, T);
      // too slow for this device: fewer pixels, never fewer things
      if (T > 2 && gap < 200) { seen++; slow += gap; if (seen === 40) { const avg = slow / seen; if (avg > 25 && quality > 0.45) { quality = Math.max(0.45, quality - 0.12); stage.size(L.w, L.h, quality); } seen = slow = 0; } }
      return true;
    },
    get quality() { return quality; }, set quality(q) { quality = q; stage.size(L.w, L.h, q); },
    /** A room, its lamps on or off. The person stays in the dark, or is gone. */
    light(id, on, quick) { const U = tower.units.get(id); if (!U || U.lit === on) return; U.lit = on; const w = U.worker; if (on && w.state !== 'work') w.back(true); for (const R of U.rooms) { if (quick) R.lights(on, 0, true); else if (on) { for (const l of R.lamps) { l.k = 0; l.goal = 0; } R.lights(true, 0.16); } else R.lights(false, 0.12); } },
    /** The person finishes, goes to the switch, and the light goes off. */
    leave(id) { const U = tower.units.get(id); if (U && U.worker.state === 'work') { U.lit = false; U.worker.finish(false); } },
    home(id) { const U = tower.units.get(id); if (U && U.worker.state !== 'work') { U.lit = true; U.worker.back(true); } },
    /** What lies under the finger: the id of a task, or null. */
    hit: (x, y) => tower.hit(x, y),
    stop() { over = true; removeEventListener('pointermove', point); env.dispose(); stage.composer.dispose(); stage.target.dispose(); stage.renderer.dispose(); stage.renderer.forceContextLoss(); canvas.remove(); },
  };
}
