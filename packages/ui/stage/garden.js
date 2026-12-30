import { THREE, clamp, ease, lerp } from './kit.js';
import { Wall } from './wall.js';
import { potted } from './plants.js';
// What is finished. The wall of the roof terrace at night: every finished project is a plant on its shelf, every month a small frame with as many windows as things were done in it.
const BR = '#b98d4c', LIT = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc98a').multiplyScalar(1.5) }), DARK = new THREE.MeshBasicMaterial({ color: '#15171b' });
export class Garden extends Wall {
  constructor(env) { super(env, { power: 700, env: 0.36, sky: 0.3 }); }
  layout(L) { this.L = L; this.hang(); }
  show(p) { this.p = p; this.read = p.read; this.hang(); }
  hang() { if (this.L && this.p) this.rows(this.p.rows.map((q) => ({ ...q, fix: `${q.seed} ${q.size} ${q.n}` })), this.p.box); }
  back(s, r, { x0, w, H, L }) {
    s.box('brick', '#33292a', L.w / 100 + 4, H + 6, 0.2, L.w / 200, 3 - H / 2, -0.36); s.box('concrete', '#6a655e', L.w / 100 + 4, 0.16, 0.5, L.w / 200, 0.35, -0.2); // the edge of the roof
    for (let i = 0; i < 2; i++) s.rod('metal', '#2a2c2e', 0.016, x0 + 0.24 + i * 0.84, 1, -0.2, x0 + 0.24 + i * 0.84, 3 - H, -0.2); // two rails, the shelves hang on them
    if (L.wide) s.rod('metal', '#1d1f21', 0.03, x0 + w, 3, -0.1, x0 + w, 3 - H, -0.1);
  }
  make(k, q, g) {
    if (q.n) { // a month
      const many = Math.min(12, q.n), f = new THREE.Group(); g.add(f); f.position.set(0, -0.12, -0.12); this.build(3, (b) => { b.box('metal', '#26282a', 0.8, 0.62, 0.05, 0, 0, 0); b.box('metal', BR, 0.3, 0.05, 0.02, 0, -0.38, 0.02); }, f);
      for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), i < many ? LIT : DARK); m.position.set(((i % 4) - 1.5) * 0.18, (((i / 4) | 0) - 1) * 0.18, 0.03); f.add(m); } return;
    }
    const y = -0.62, h = lerp(0.62, 1.02, clamp(q.size)); this.build(2, (b) => { b.box('wood', '#5a3d28', 1.02, 0.045, 0.42, 0, y, 0); for (const d of [-0.42, 0.42]) b.rod('metal', '#2a2c2e', 0.012, d, y - 0.02, 0.16, d, y - 0.24, -0.2, 6); b.box('metal', BR, 0.26, 0.05, 0.012, 0, y - 0.005, 0.215); }, g);
    const p = new THREE.Group(); p.position.set(0, y + 0.022, 0); this.build(q.seed % 97, (b) => potted(b, q.seed, 0, 0, 0, h), p); g.add(p); k.plant = p; k.up ??= this.still ? 1 : 0; k.wait ??= 0.2 + this.parts.size * 0.08; p.scale.setScalar(Math.max(0.01, k.up));
  }
  // it grows the first time it is seen, and moves a little when the page does
  tick(k, dt, t) { if (!k.plant) return; if (this.still) k.up = 1; else if (k.wait > 0) k.wait -= dt; else k.up = ease(k.up, 1, dt, 3.4); k.plant.scale.setScalar(Math.max(0.01, k.up)); k.lean = ease(k.lean ?? 0, clamp(-this.push * 0.02, -0.12, 0.12), dt, 6); k.plant.rotation.z = k.lean + (this.still ? 0 : 0.008 * Math.sin(t * 0.9 + k.seed * 20)); }
}
