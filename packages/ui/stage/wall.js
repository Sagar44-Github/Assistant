import { THREE, Batch, ownMaterials, rng, clamp, lerp, ease, shiftCamera } from './kit.js';
// A wall with real things on it, each one exactly beside its words. 1 unit is 100 pixels, and the wall scrolls with the page.
// A place built on it says what the wall looks like (back), what hangs there (make) and how it moves (tick).
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class Wall {
  constructor(env, { lamp = '#ffd2a1', power = 640, env: e = 0.42, sky = 0.12, look } = {}) {
    this.cam = new THREE.PerspectiveCamera(); this.look = { expo: 1.05, bloom: 0.24, water: -1, ...look }; this.scroll = 0; this.v = 0; this.push = 0; this.par = { x: 0, y: 0, gx: 0, gy: 0 }; this.parts = new Map(); this.pos = V(); const S = (this.scene = new THREE.Scene()); S.environment = env; S.environmentIntensity = e; this.mats = ownMaterials(); this.board = new THREE.Group(); S.add(this.board, new THREE.HemisphereLight('#8a93a8', '#2a1a10', sky));
    const l = (this.light = new THREE.SpotLight(lamp, power, 0, 0.62, 0.9, 2)); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.012; l.shadow.radius = 4; l.shadow.camera.near = 2; l.shadow.camera.far = 30; S.add(l, l.target); this.fill = new THREE.PointLight('#ff9d55', 5, 0, 2); S.add(this.fill);
  }
  layout(L) { this.L = L; }
  // rows: where the words are, in pixels from the top of the scrolled page. fix: a change of it builds the thing again, everything else only moves it.
  rows(list, box) {
    const L = this.L, S = this.board, sig = JSON.stringify([box, list.map((r) => [r.id, Math.round(r.x), Math.round(r.y), r.fix])]); if (sig === this.sig) { for (const q of list) Object.assign(this.parts.get(q.id) ?? {}, { q }); return; } this.sig = sig; for (const o of [...S.children]) { S.remove(o); o.traverse((m) => m.geometry?.dispose()); }
    const old = this.parts, first = !this.had, r = rng(9), s = new Batch(4, this.mats), x0 = box.x / 100, w = box.w / 100, H = box.h / 100 + 9; this.had = true; this.parts = new Map(); this.back(s, r, { x0, w, H, L, list }); this.box = box;
    for (const q of list) { const g = new THREE.Group(), k = old.get(q.id) ?? { seed: r(), fresh: !first }; g.position.set(q.x / 100, -q.y / 100, 0); k.q = q; k.root = g; S.add(g); this.make(k, q, g); this.parts.set(q.id, k); } s.build(S); this.warm = true;
  }
  build(seed, f, parent, o) { const b = new Batch(seed, this.mats); f(b); b.build(parent, o); return parent; }
  px(k) { return [k.root.position.x * 100, -k.root.position.y * 100 - this.scroll]; }
  hit(px, py, rx = 50, ry = 44) { for (const [id, k] of this.parts) { const [a, b] = this.px(k); if (Math.abs(px - a) < rx && Math.abs(py - b) < ry) return id; } return null; }
  point(x, y) { this.par.gx = x; this.par.gy = y; }
  update(dt, t) {
    const L = this.L, p = this.par; if (!L) return; const sc = this.read?.() ?? 0, v = (sc - this.scroll) / Math.max(dt, 1e-3); this.scroll = sc; this.push = this.still ? 0 : clamp((v - this.v) / 100, -14, 14); this.v = lerp(this.v, v, 0.5); p.x = ease(p.x, p.gx, dt, 3); p.y = ease(p.y, p.gy, dt, 3); this.board.position.y = sc / 100;
    const w = L.w / 100, h = L.h / 100; this.pos.set(w / 2 + p.x * 1.3, -h / 2 + 0.6 + p.y * 0.8, 13); shiftCamera(this.cam, this.pos, { x: w / 2, y: -h / 2, w, h }, { x: 0, y: 0, w: L.w, h: L.h }, L.w, L.h, 0, 1, 60); const cx = (L.wide ? L.stage.x + L.stage.w * 0.42 : L.w * 0.3) / 100; this.light.position.set(cx - 2.2, 3.4, 9); this.light.target.position.set(cx + 0.2, -h * 0.47, 0); this.light.angle = clamp(Math.atan((h * 0.62) / 9.5), 0.4, 0.75); this.fill.position.set(cx, 0.4, 2.4);
    for (const k of this.parts.values()) this.tick(k, dt, t);
  }
  tick() {} back() {} draw(stage) { stage.renderer.render(this.scene, this.cam); }
}
