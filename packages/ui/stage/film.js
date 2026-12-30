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
  rect() { this.k = 1; return this.free ? this.at : super.rect(); } // through the window of the flat it stands where it always stands
  go() { this.k = 1; this.from = null; }
  update(dt, t) {
    super.update(dt, t); if (!this.L) return; const near = this.at.w < 9; this.turnOf = ((this.turnOf ?? 0) + 1) % 12; let i = 0;
    for (const R of [...this.rooms, this.hall, this.desk]) { if (!R) continue; const s = R.spot.shadow; if (R.drawn && !(near && R.seen) && i++ % 12 !== this.turnOf) s.needsUpdate = false; else if (R.seen && s.needsUpdate) R.drawn = true; }
  }
}

const MAKE = {
  mail: async (env) => new (await import('./mail.js')).Mail(env),
  archive: async (env) => new (await import('./archive.js')).Archive(env),
  week: async () => new (await import('./week.js')).Week(),
  flat: async (env, tower) => new (await import('./flat.js')).Flat(tower, env),
  board: async () => new (await import('./board.js')).Board(),
};

export function createFilm(host, { onLost } = {}) {
  const canvas = host.appendChild(document.createElement('canvas')); let stage; try { stage = new Stage(canvas); } catch (e) { canvas.remove(); throw e; }
  const env = reflections(stage.renderer), tower = new House(env), places = { tower }, panes = new Panes(), u = stage.finish.u, L = { w: 1, h: 1, wide: true, stage: { x: 0, y: 0, w: 1, h: 1 } };
  // Cheaper than in the app, because here the picture fills a big screen: the glow at half size, softer edges, and only one room a time draws its shadows again
  const { bloom, composer } = stage, whole = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => whole(w / 2, h / 2); const edges = (n) => { for (const t of [composer.renderTarget1, composer.renderTarget2]) if (t.samples !== n) { t.samples = n; t.dispose(); } }; edges(2);
  const M = stage.finish.mat, a = M.fragmentShader.indexOf('if(side > 0.) c *='), b = M.fragmentShader.indexOf('vec2 e = v - .5; c *='); // the words lie on other sides here than in the app, so the dark comes from all of them, and softer
  M.fragmentShader = `${M.fragmentShader.slice(0, a)}c *= mix(.09, 1., smoothstep(side - .20, side + .14, v.x))*mix(1., .09, smoothstep(foot + .16, foot - .14, v.y))*mix(1., .07, smoothstep(head - .12, head + .12, v.y)); ${M.fragmentShader.slice(b)}`;
  stage.composer.addPass(panes); tower.ready = false; const low = devicePixelRatio >= 1.5 ? 0.45 : 0.64; let T = 0, quality = 1, cap = 1, good = 0, slow = 0, seen = 0, was = null, last = 0, over = false, fresh = false;
  const next = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => setTimeout(r, 0); c.port2.postMessage(0); });
  // Every room has its own lamps and so its own programs for the graphics chip. All of them are made at the same time, before the first picture: one after another, the page would stand still for seconds.
  const ready = async (scenes) => { const all = []; for (const [scene, cam] of scenes) { all.push(stage.renderer.compileAsync(scene, cam).catch(() => {})); await next(); } await Promise.all(all); };
  const drawnBy = (W) => { const r = stage.renderer, real = r.render, list = []; r.render = (scene, cam) => list.push([scene, cam]); try { W.draw(stage); } finally { r.render = real; } return list; };
  // Once through everything without showing it, one scene a time, so that shadows and surfaces do not arrive all at once
  const rehearse = async (W) => { const r = stage.renderer; for (const [scene, cam] of drawnBy(W)) { if (over) return; const t = r.getRenderTarget(); r.setRenderTarget(composer.readBuffer); r.render(scene, cam); r.setRenderTarget(t); await next(); } };
  const lens = () => { const S = new THREE.Scene(), flat = new THREE.PlaneGeometry(1, 1), B = stage.bloom; for (const m of [B.materialHighPassFilter, ...B.separableBlurMaterials, B.compositeMaterial, B.blendMaterial, B._basic, stage.finish.mat, panes.quad.material]) if (m) S.add(new THREE.Mesh(flat, m)); return [S, tower.cam]; };
  const pose = (v) => { tower.free = true; tower.L = L; const r = L.stage; r.x = v.hx * L.w; r.y = v.hy * L.h; r.w = v.hw * L.w; r.h = v.hh * L.h; const a = tower.at; a.x = v.x; a.y = v.y; a.w = Math.exp(v.w); a.h = Math.exp(v.h); a.px = v.px; a.py = v.py; a.d = Math.exp(v.d); a.plane = v.plane; };
  const point = (e) => { const x = (e.clientX / innerWidth) * 2 - 1, y = 1 - (e.clientY / innerHeight) * 2; for (const k in places) places[k].point?.(x, y); };
  if (matchMedia('(pointer: fine)').matches) addEventListener('pointermove', point, { passive: true });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!over) onLost?.(); });

  return {
    canvas, tower, places, stage, finish: u, day,
    size(w, h) { L.w = w; L.h = h; L.wide = w >= 600; fresh = true; panes.u.asp.value = w / h; panes.u.rows.value = w > h ? 5 : 8; for (const k in places) this.lay(k); },
    board: 1,
    busy: true, // while the other places get ready, slow pictures say nothing about the device
    lay(k) { if (k === 'tower') return; const s = k === 'board' ? this.board : 1; places[k].layout({ ...L, w: L.w / s, h: L.h / s, stage: this.hole(k) }); },
    /** The free place of each picture, in pixels. The page sets this function. */
    hole: () => ({ x: 0, y: 0, w: L.w, h: L.h }),
    /** Puts up the building, room by room. Whoever waits at the door is only prepared, and comes when the page says so. `step` is told how far it is. */
    async open(first, step, v) { Object.assign(day, first); tower.outside(7); let n = 0; await tower.sync(true, async () => { step?.(++n); await next(); }, true); await Promise.all([...tower.crowd.values()].map((W) => W.p.dress('lo'))).catch(() => {}); await ready([lens(), ...[tower.front, ...[...tower.rooms, tower.desk, tower.hall].filter(Boolean).map((R) => R.scene), tower.sky.scene, tower.glass].map((s) => [s, tower.cam])]); if (v) { pose(v); tower.update(0.016, 0); await rehearse(tower); } day.waiting = []; tower.guests(true); tower.ready = true; },
    /** Another place gets ready in the background. */
    async make(name) { if (places[name] || over) return places[name]; const W = await MAKE[name](env, tower); if (over) return; places[name] = W; this.lay(name); return W; },
    /** So the first picture of a place does not have to wait for its shaders. */
    async warm(name) { const W = places[name]; if (!W || over) return; W.update(0.016, T); await ready(drawnBy(W)); await rehearse(W); },
    /** One picture. `v` comes from the timeline of the page. */
    draw(v, now, moving = false) {
      const dt = clamp((now - last) / 1000, 0.001, 0.1), gap = now - last; last = now; const W = places[v.place]; T += dt; if (!W || (W === tower && !tower.ready)) return false;
      const cut = was !== v.place; was = v.place;
      tower.free = W === tower; if (tower.free) pose(v);
      else if (W === places.week || W === places.mail) { const s = W.L.stage; s.x = v.hx * L.w; s.y = v.hy * L.h; s.w = v.hw * L.w; s.h = v.hh * L.h; }
      if (W === places.archive) { W.z = W.zGoal = v.z; W.step = -v.z; const bay = clamp(Math.floor((1.2 - v.z) / 1.9), 0, 11); if (bay !== W.bay) W.lightAll(bay); }
      W.update(dt, T); if (W === places.week) { W.dim.fill(1); for (const c of W.caps) c.material.color.setRGB(1.5, 0.96, 0.45); }
      if (fresh) { fresh = false; stage.size(L.w, L.h, quality); } // a new size empties the canvas, so it is only allowed right before drawing
      u.push.value.set(0.62, 0.5, 1 / v.zoom, 0); u.side.value = v.side; u.foot.value = v.foot; u.head.value = v.head; u.dim.value = 1; panes.u.k.value = v.dark; panes.enabled = v.dark > 0.002; if (cut) stage.cutAt = now - 999;
      stage.render(W, T);
      // too slow for this device: fewer pixels, never fewer things. It was only busy for a while: back up, but never again to what was too much
      if (!this.busy && gap < 200) { seen++; slow += gap; if (seen === 40) { const avg = slow / seen, less = avg > (moving ? 24 : 40) && quality > low; if (less) { if (good < 0) cap = quality - 0.12; good = 0; } else good++; const more = !less && !moving && good > 2 && quality < cap; if (less || more) { quality = clamp(quality + (less ? -0.12 : 0.12), low, cap); if (more) good = -4; fresh = true; } seen = slow = 0; } }
      return true;
    },
    get quality() { return quality; }, set quality(q) { quality = q; fresh = true; },
    /** Gets the finer version of a person ready before the camera comes close. */
    near(id) { return tower.units.get(id)?.worker.person.dress('hi'); },
    /** A room, its lamps on or off. The person stays in the dark, or is gone. */
    light(id, on, quick) { const U = tower.units.get(id); if (!U || U.lit === on) return; U.lit = on; const w = U.worker; if (on && w.state !== 'work') w.back(true); for (const R of U.rooms) { if (quick) R.lights(on, 0, true); else if (on) { for (const l of R.lamps) { l.k = 0; l.goal = 0; } R.lights(true, 0.16); } else R.lights(false, 0.12); } },
    /** The ground floor: the event of the day and the hall. */
    ground(on, quick) { for (const R of [tower.hall, tower.desk]) R?.lights(on, 0.3, quick); },
    /** The person finishes, goes to the switch, and the light goes off. */
    leave(id) { const U = tower.units.get(id); if (U && U.worker.state === 'work') { U.lit = false; U.worker.finish(false); } },
    home(id) { const U = tower.units.get(id); if (U && U.worker.state !== 'work') { U.lit = true; U.worker.back(true); } },
    /** What lies under the finger: the id of a task, or null. */
    hit: (x, y) => tower.hit(x, y),
    stop() { over = true; removeEventListener('pointermove', point); env.dispose(); stage.composer.dispose(); stage.target.dispose(); stage.renderer.dispose(); stage.renderer.forceContextLoss(); canvas.remove(); },
  };
}
