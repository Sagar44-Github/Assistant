// A sundial city. The big stair in the middle throws the shadow that shows the time.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export function shadow({ THREE, play, calm }) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#79cdc4'); scene.fog = new THREE.Fog('#79cdc4', 40, 75);
  const camera = new THREE.PerspectiveCamera();
  const sun = new THREE.DirectionalLight('#ffcf70', 7.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.03; sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }); scene.add(sun, sun.target, new THREE.HemisphereLight('#3f8cff', '#2f6bff', 1.5));
  // The blue glow of the material is what turns the shadows blue instead of grey.
  const M = (c, glow = 0.26) => new THREE.MeshLambertMaterial({ color: c, emissive: '#0536b8', emissiveIntensity: glow }), saffron = M('#ff9d1c'), sand = M('#ffd06a'), brick = M('#f2542d'), night = M('#101c5c', 0.12);
  const box = (w, h, d, m, x, y, z, p = scene) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  // hour 7 is on the left, hour 21 on the right, in front of the stair
  const at = (h) => Math.PI * (1 - (h - 6) / 16), R = 3.7;
  const disc = (r, y, m, seg = 96) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, seg), m); o.position.y = y - 0.15; o.castShadow = o.receiveShadow = true; scene.add(o); };
  disc(5.15, -0.48, brick); disc(4.75, -0.24, sand); disc(4.4, 0, saffron);
  for (let h = 7; h <= 21; h++) { const big = h % 3 === 0, a = at(h), o = box(big ? 0.9 : 0.5, 0.06, 0.07, big ? night : brick, Math.cos(a) * (R + 0.35), 0.03, Math.sin(a) * (R + 0.35)); o.rotation.y = -a; }
  const stair = new THREE.Group(); scene.add(stair);
  for (let i = 0; i < 16; i++) { const h = 0.2 + i * 0.235; box(0.34, h, 0.24, i % 2 ? sand : saffron, 0, h / 2, 1.2 - i * 0.24, stair); }
  for (const s of [-1, 1]) for (let i = 0; i < 16; i++) { const h = 0.42 + i * 0.235; box(0.1, h, 0.241, saffron, s * 0.22, h / 2, 1.2 - i * 0.24, stair); }
  box(0.9, 4.0, 0.5, brick, 0, 2.0, -2.75, stair); box(1.05, 0.14, 0.65, sand, 0, 4.05, -2.75, stair);
  for (const [x, z, w, h] of [[-2.9, -2.1, 1.0, 0.8], [-1.9, -3.1, 0.9, 1.2], [2.9, -2.1, 1.0, 0.7], [1.9, -3.1, 0.9, 1.1]]) { box(w, h, w, brick, x, h / 2, z); box(w * 0.7, 0.25, w * 0.7, sand, x, h + 0.12, z); box(w * 0.22, h * 0.4, 0.05, night, x, h * 0.2, z + w / 2); }

  // glue the parts that never move into one piece per colour, that is much faster
  scene.updateMatrixWorld(true); const still = new Map(); scene.traverse((o) => { if (o.isMesh) still.set(o.material, [...(still.get(o.material) ?? []), o]); });
  for (const [m, list] of still) { const one = new THREE.Mesh(mergeGeometries(list.map((o) => o.geometry.applyMatrix4(o.matrixWorld))), m); one.castShadow = one.receiveShadow = true; for (const o of list) o.removeFromParent(); scene.add(one); }

  const towers = new Map();
  const make = (t) => {
    const h = 0.55 + t.min / 48, w = 0.86, g = new THREE.Group(), a = at(t.by); g.userData.task = t.id; g.position.set(Math.cos(a) * (R - 0.55), 0, Math.sin(a) * (R - 0.55)); g.rotation.y = Math.PI / 2 - a;
    const n = Math.max(1, Math.round(h / 0.62)); for (let i = 0; i < n; i++) { const s = w * (1 - i * 0.13); box(s, h / n, s, i % 2 ? sand : brick, 0, (h / n) * (i + 0.5), 0, g); box(s * 0.26, (h / n) * 0.55, 0.03, night, 0, (h / n) * (i + 0.32), s / 2, g); }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(w * (1 - n * 0.13) * 0.42, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M('#fff1cf')); dome.position.y = h; dome.castShadow = true; g.add(dome);
    scene.add(g); return { g, h, y: -h - 0.5, goal: 0, v: 0 };
  };
  let hour = calm ? 11.3 : 6.4, goal = 11.3; const v0 = new THREE.Vector3();
  return {
    scene, camera, exposure: 1, frame: { target: new THREE.Vector3(0, 0.75, 0.1), dir: new THREE.Vector3(0.42, 0.8, 1).normalize(), rx: 4.95, ry: 4.35 },
    set(tasks, done) { hour = calm ? goal : 6.4; for (const [k, b] of towers) if (!tasks.some((t) => t.id === k)) { scene.remove(b.g); towers.delete(k); } for (const t of tasks) { if (!towers.has(t.id)) towers.set(t.id, make(t)); const b = towers.get(t.id); b.goal = done.has(t.id) ? -b.h - 0.2 : 0; } goal = tasks.length > 3 ? 12.75 : 11.3; },
    finish(k) { const b = towers.get(k); b.goal = -b.h - 0.2; play('stone'); }, restore(k) { towers.get(k).goal = 0; play('stone'); },
    anchor(k, v) { const b = towers.get(k); return b && b.y > -b.h * 0.6 && v.copy(b.g.position).add(v0.set(0, b.h + 0.55, 0)); },
    update(dt, t) {
      hour += (goal - hour) * Math.min(1, dt * 1.6);
      const a = at(hour + (calm ? 0 : Math.sin(t * 0.25) * 0.06)); sun.position.set(-Math.cos(a) * 11, 8.4, -Math.sin(a) * 11);
      for (const b of towers.values()) { const d = b.goal - b.y; b.y += Math.sign(d) * Math.min(Math.abs(d), dt * (b.goal < 0 ? 2.1 : 3.4)); const shake = Math.abs(d) > 0.01 && !calm ? 0.012 : 0; b.g.position.y = b.y; b.g.children[0].position.x = Math.sin(t * 70) * shake; b.g.visible = b.y > -b.h - 0.15; }
    },
  };
}
