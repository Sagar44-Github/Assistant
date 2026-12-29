import { THREE, Batch, ownMaterials, lathe, drawn, rng, clamp, lerp, ease, smooth, shiftCamera } from './kit.js';
// Why today. Every task has a hook with its key. A key that is gone is a room with light in it. Here 1 unit = 100 pixels, so every key hangs exactly beside its words.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), BRASS = '#b98d4c';
const fobShape = lathe([[0, 0], [0.05, 0.004], [0.125, 0.03], [0.15, 0.075], [0.152, 0.10], [0.142, 0.108], [0.142, 0.118], [0.150, 0.126], [0.146, 0.2], [0.118, 0.30], [0.074, 0.385], [0.052, 0.42], [0.052, 0.435], [0.066, 0.447], [0.066, 0.462], [0.040, 0.478], [0.03, 0.50], [0, 0.505]], 40);
// where a key hung for years the wood stayed dark
const ghost = () => drawn(128, 192, (c) => { c.clearRect(0, 0, 128, 192); c.filter = 'blur(0.9px)'; c.fillStyle = '#0a0503'; c.beginPath(); c.arc(46, 62, 15, 0, 7); c.arc(46, 62, 7, 0, 7, true); c.fill(); c.fillRect(42, 70, 8, 74); c.fillRect(48, 122, 12, 6); c.fillRect(48, 134, 9, 6); c.beginPath(); c.ellipse(84, 118, 21, 40, 0.06, 0, 7); c.fill(); });

export class Keys {
  constructor(env) {
    this.cam = new THREE.PerspectiveCamera(); this.look = { expo: 1.05, bloom: 0.22, water: -1 }; this.scroll = 0; this.par = { x: 0, y: 0, gx: 0, gy: 0 }; this.keys = new Map(); this.pos = V(); this.v = 0;
    const S = (this.scene = new THREE.Scene()); S.environment = env; S.environmentIntensity = 0.42; this.mats = ownMaterials(); this.board = new THREE.Group(); S.add(this.board, new THREE.HemisphereLight('#8a93a8', '#2a1a10', 0.12));
    const l = (this.light = new THREE.SpotLight('#ffd2a1', 640, 0, 0.62, 0.9, 2)); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.012; l.shadow.radius = 4; l.shadow.camera.near = 2; l.shadow.camera.far = 30; S.add(l, l.target); this.fill = new THREE.PointLight('#ff9d55', 5, 0, 2); S.add(this.fill); this.ghost = ghost();
    this.tagMat = {}; this.brass = this.mats.metal; this.brass.roughness = 0.3; this.wood = this.mats.wood; this.wood.roughness = 0.62; this.wood.map = this.wood.map.clone(); this.wood.map.repeat.set(0.16, 0.16); this.wood.bumpMap = this.wood.map; this.wood.bumpScale = 1.2;
  }
  layout(L) { this.L = L; }
  // rows: where the words are, in pixels from the top of the scrolled content
  rows(list, box) {
    const L = this.L, S = this.board, x0 = box.x / 100, w = box.w / 100, h = box.h / 100, sig = JSON.stringify([box, list.map((r) => [r.id, Math.round(r.y), r.out])]); if (sig === this.sig) return; this.sig = sig; for (const o of [...S.children]) { S.remove(o); o.traverse((m) => m.geometry?.dispose()); } const old = this.keys; this.keys = new Map();
    const s = new Batch(4, this.mats), r = rng(9), H = h + 9, plank = 1.34; for (let i = 0; i * plank < H; i++) { const c = new THREE.Color('#40342b').multiplyScalar(0.78 + 0.34 * r()); s.box('wood', c, w + 0.5, plank - 0.012, 0.2, x0 + w / 2, 3 - (i + 0.5) * plank, -0.1 + 0.008 * r()); } s.box('wood', '#15110e', L.w / 100 + 3, H + 6, 0.1, L.w / 200, 3 - H / 2, -0.34);
    if (L.wide) for (const x of [x0 - 0.02]) { s.box('wood', '#2a201a', 0.2, H, 0.42, x, 3 - H / 2, 0.02); s.rod('metal', '#6d5128', 0.012, x + 0.112, 3, 0.2, x + 0.112, 3 - H, 0.2); }
    for (const q of list) {
      const x = q.x / 100, y = -q.y / 100, g = new THREE.Group(); g.position.set(x, y, 0); S.add(g); const b = new Batch(2, this.mats); b.put('metal', new THREE.CylinderGeometry(0.085, 0.095, 0.03, 28), BRASS, 0, 0, 0.012, 0, Math.PI / 2); b.rod('metal', BRASS, 0.019, 0, 0, 0, 0, -0.012, 0.2, 12); b.put('metal', new THREE.TorusGeometry(0.045, 0.019, 10, 16, Math.PI * 0.62), BRASS, 0, 0.033, 0.2, Math.PI / 2, 0, -Math.PI / 2 - 0.5); b.put('metal', new THREE.SphereGeometry(0.026, 14, 10), BRASS, 0, 0.055, 0.243); for (const [a, c] of [[0.05, 0.05], [-0.05, -0.05]]) b.put('metal', new THREE.SphereGeometry(0.011, 8, 6), '#7a5a2c', a, c, 0.028); b.build(g);
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.47), new THREE.MeshBasicMaterial({ map: this.ghost, transparent: true, opacity: 0.62, depthWrite: false })); mark.position.set(0.12, -0.34, 0.014); g.add(mark);
      const k = old.get(q.id) ?? { a: (r() - 0.5) * 0.1, va: 0, b: 0, vb: 0, up: q.out ? 1 : 0, seed: r() }; k.goal = q.out ? 1 : 0; k.at = [x, y]; k.root = g; k.mark = mark; this.key(k, q); this.keys.set(q.id, k);
    }
    s.build(S); this.bounds = box;
  }
  key(k, q) {
    const g = new THREE.Group(), bow = new THREE.Group(), fob = new THREE.Group(), tag = new THREE.Group(), ring = new Batch(1, this.mats), a = new Batch(3, this.mats), f = new Batch(5, this.mats), t = new Batch(6, this.mats), iron = ['#8f7b5c', '#7d7468', '#a08355'][(k.seed * 3) | 0];
    ring.put('metal', new THREE.TorusGeometry(0.115, 0.0115, 10, 40), '#c7b48c', 0, -0.10, 0, 0.35); ring.build(g);
    a.put('metal', new THREE.TorusGeometry(0.088, 0.021, 12, 32), iron, 0, -0.09, 0); a.put('metal', new THREE.CylinderGeometry(0.034, 0.03, 0.035, 18), iron, 0, -0.196, 0); a.rod('metal', iron, 0.0205, 0, -0.18, 0, 0, -0.74, 0, 14); a.put('metal', new THREE.SphereGeometry(0.0215, 12, 8), iron, 0, -0.74, 0); for (const [y, w, h] of [[-0.615, 0.115, 0.042], [-0.665, 0.07, 0.034], [-0.712, 0.12, 0.036]]) a.box('metal', iron, w, h, 0.022, w / 2 + 0.012, y, 0); a.build(bow);
    f.put('metal', fobShape, BRASS, 0, -0.63, 0); f.put('metal', new THREE.TorusGeometry(0.034, 0.009, 8, 20), '#c7b48c', 0, -0.10, 0, Math.PI / 2); f.build(fob);
    if (q.tag) { const m = (this.tagMat[q.tag] ??= new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, map: drawn(150, 236, (c, w, h) => { const r = rng(q.tag.length * 7); c.fillStyle = '#cdbb95'; c.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(90,60,25,${0.05 * r()})`; c.fillRect(r() * w, r() * h, 26 * r(), 2); } c.strokeStyle = '#8b6b3c77'; c.lineWidth = 3; c.strokeRect(9, 9, w - 18, h - 18); c.fillStyle = '#2a1c10'; c.font = `500 ${q.tag.length > 3 ? 46 : 60}px Barlow, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(q.tag, w / 2, h * 0.68); c.beginPath(); c.arc(w / 2, 24, 9, 0, 7); c.fill(); }) })), p = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.47, 1, 10), m), at = p.geometry.attributes.position; for (let i = 0; i < at.count; i++) at.setZ(i, 0.03 * Math.sin((at.getY(i) + 0.2) * 5)); p.geometry.computeVertexNormals(); p.position.set(0, -0.62, 0.0); p.castShadow = p.receiveShadow = true; tag.add(p); t.rod('matte', '#cbbf9f', 0.004, 0, -0.03, 0, 0, -0.42, 0, 5); t.build(tag); }
    bow.position.set(-0.035, -0.17, 0.05); fob.position.set(0.085, -0.12, 0.02); tag.position.set(-0.09, -0.14, -0.085); g.add(bow, fob, tag); g.position.set(0, 0.012, 0.185); k.root.add(g); Object.assign(k, { g, bow, fob, tag });
  }
  take(id, yes = true) { const k = this.keys.get(id); if (k) { k.goal = yes ? 1 : 0; k.va += 1.2; } }
  swing(id, v = 3) { const k = this.keys.get(id); if (k) k.va += v; }
  point(x, y, e) { this.par.gx = x; this.par.gy = y; if (e && this.L) { const X = e.clientX, Y = e.clientY, v = X - (this.lx ?? X); this.lx = X; for (const k of this.keys.values()) { const [a, b] = this.px(k); if (Math.abs(X - a) < 34 && Y > b - 8 && Y < b + 78) k.va += clamp(v * 0.05, -1.1, 1.1); } } }
  px(k) { return [k.at[0] * 100, -k.at[1] * 100 - this.scroll]; }
  hit(px, py) { for (const [id, k] of this.keys) { const [a, b] = this.px(k); if (Math.abs(px - a) < 44 && py > b - 20 && py < b + 90) return id; } return null; }
  update(dt, t) {
    const L = this.L, p = this.par; if (!L) return; const sc = this.read?.() ?? 0, v = (sc - this.scroll) / Math.max(dt, 1e-3); this.scroll = sc; const push = this.still ? 0 : clamp((v - this.v) / 100, -14, 14); this.v = lerp(this.v, v, 0.5); p.x = ease(p.x, p.gx, dt, 3); p.y = ease(p.y, p.gy, dt, 3);
    this.board.position.y = sc / 100; const w = L.w / 100, h = L.h / 100; this.pos.set(w / 2 + p.x * 1.3, -h / 2 + 0.6 + p.y * 0.8, 13); shiftCamera(this.cam, this.pos, { x: w / 2, y: -h / 2, w, h }, { x: 0, y: 0, w: L.w, h: L.h }, L.w, L.h, 0, 1, 60);
    const cx = (L.wide ? L.stage.x + L.stage.w * 0.42 : L.w * 0.3) / 100; this.light.position.set(cx - 2.2, 3.4, 9); this.light.target.position.set(cx + 0.2, -h * 0.47, 0); this.light.angle = clamp(Math.atan((h * 0.62) / 9.5), 0.4, 0.75); this.fill.position.set(cx, 0.4, 2.4);
    for (const k of this.keys.values()) {
      if (!this.still) { const wind = 0.12 * Math.sin(t * 0.7 + k.seed * 9) * Math.sin(t * 0.23 + k.seed * 4), dir = k.seed > 0.5 ? 1 : -1; k.va += (-26 * Math.sin(k.a) - 1.05 * k.va + push * 0.09 * dir + wind) * dt; k.a += k.va * dt; k.a = clamp(k.a, -0.9, 0.9); k.vb += (-60 * (k.b - k.a) - 2.0 * k.vb) * dt; k.b += k.vb * dt; } else k.a = k.b = 0.02;
      k.up = this.still ? k.goal : k.up + clamp(k.goal - k.up, -dt / 0.9, dt / 0.9); const u = k.up, e = u * u * (3 - 2 * u); k.g.visible = u < 0.999; k.g.position.set(e * e * 3.2, 0.012 + 0.22 * smooth(0, 0.25, u) - 3.8 * smooth(0.3, 1, u) ** 2, 0.185 + 1.5 * smooth(0.05, 0.6, u)); k.g.rotation.set(0, 0, 0); k.bow.rotation.set(0.03, 0.16 + 0.5 * k.b, k.a * 0.95 - 0.05); k.fob.rotation.set(0.02, 0.4 * k.a, k.b * 1.1 + 0.30); k.tag.rotation.set(-0.02, -0.3 * k.b + 0.08, k.a * 1.25 - 0.46); k.mark.material.opacity = 0.62 * smooth(0.1, 0.5, u);
    }
  }
  draw(stage) { stage.renderer.render(this.scene, this.cam); }
}
