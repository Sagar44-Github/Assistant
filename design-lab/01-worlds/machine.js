// A rolling-ball machine. The wheel ticks with real seconds, finished tasks roll down and ring the bell.
export function machine({ THREE, env, play, free, calm }) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0d3d30'); scene.environment = env; scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const key = new THREE.DirectionalLight('#fff4dd', 1.9); key.position.set(4, 9, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.normalBias = 0.03; Object.assign(key.shadow.camera, { left: -5, right: 5, top: 6, bottom: -4, near: 1, far: 24 }); scene.add(key);
  const steel = new THREE.MeshStandardMaterial({ color: '#cfdad6', metalness: 1, roughness: 0.16 }), yellow = new THREE.MeshPhysicalMaterial({ color: '#f6c90e', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 }), red = new THREE.MeshPhysicalMaterial({ color: '#e4312b', roughness: 0.35, clearcoat: 1 }), cream = new THREE.MeshPhysicalMaterial({ color: '#f3f8ef', roughness: 0.4, clearcoat: 1 });
  const add = (g, m, x, y, z, p = scene) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const floor = add(new THREE.PlaneGeometry(90, 90), new THREE.ShadowMaterial({ color: '#021a13', opacity: 0.55 }), 0, -0.02, 0); floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
  const base = add(new THREE.CylinderGeometry(2.55, 2.65, 0.22, 96), cream, 0, 0.11, 0); base.castShadow = false; add(new THREE.CylinderGeometry(2.2, 2.2, 0.03, 96), yellow, 0, 0.235, 0);

  const start = V(1.25, 4.45, 1.15), pts = [start.clone(), V(1.62, 4.28, 0.6)], turns = 2.6;
  for (let i = 0; i <= 40; i++) { const u = i / 40, a = 0.05 - u * turns * Math.PI * 2; pts.push(V(Math.cos(a) * (1.72 - 0.1 * Math.sin(u * 9)), 4.02 - u * 3.15, Math.sin(a) * 1.72)); }
  const end = pts.at(-1), out = V(-0.4, 0.62, 1.95); pts.push(out);
  const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), len = path.getLength(), SEG = 520, up = V(0, 1, 0), gap = 0.12;
  const P = path.getSpacedPoints(SEG), side = P.map((_, i) => path.getTangentAt(i / SEG).cross(up).setY(0).normalize());
  const rail = (s) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P.filter((_, i) => i % 3 === 0).map((q, i) => q.clone().addScaledVector(side[i * 3], s * gap))), 520, 0.034, 8), steel, 0, 0, 0);
  rail(-1); rail(1);
  const ties = new THREE.InstancedMesh(new THREE.TorusGeometry(gap, 0.014, 6, 14, Math.PI), steel, 64), q = new THREE.Object3D(); ties.castShadow = true;
  for (let i = 0; i < 64; i++) { const j = Math.round((i / 63) * SEG); q.position.copy(P[j]); q.lookAt(P[j].clone().add(path.getTangentAt(j / SEG).setY(0))); q.rotateZ(Math.PI); q.updateMatrix(); ties.setMatrixAt(i, q.matrix); } scene.add(ties);
  for (let i = 40; i < SEG; i += 58) add(new THREE.CylinderGeometry(0.022, 0.022, P[i].y - 0.3, 8), steel, P[i].x * 1.07, (P[i].y - 0.1) / 2 + 0.1, P[i].z * 1.07);

  const shape = new THREE.Shape(), T = 24; for (let i = 0; i < T * 4; i++) { const a = (i / (T * 4)) * Math.PI * 2, r = i % 4 < 2 ? 1.12 : 0.98; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, h = new THREE.Path(); h.absarc(Math.cos(a) * 0.58, Math.sin(a) * 0.58, 0.22, 0, Math.PI * 2, true); shape.holes.push(h); }
  const gearG = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 28 }).center();
  const gear = add(gearG, yellow, 0, 2.25, 0); const small = add(gearG.clone().scale(0.5, 0.5, 1), red, 0.0, 3.92, 0); small.rotation.z = Math.PI / 24;
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.7, 24), steel, 0, 2.25, 0).rotation.x = Math.PI / 2; add(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 24), steel, 0, 3.92, 0).rotation.x = Math.PI / 2;
  add(new THREE.BoxGeometry(0.2, 4.3, 0.1), cream, 0, 2.35, -0.3);

  const bell = add(new THREE.LatheGeometry([[0, 0.42], [0.1, 0.42], [0.22, 0.36], [0.28, 0.2], [0.32, 0.05], [0.4, 0], [0.37, -0.02], [0.27, 0.05], [0.2, 0.3], [0, 0.36]].map(([x, y]) => new THREE.Vector2(x, y)), 48), new THREE.MeshStandardMaterial({ color: '#ffb52e', metalness: 1, roughness: 0.18, side: THREE.DoubleSide }), -0.95, 0.72, 2.0);
  add(new THREE.CylinderGeometry(0.02, 0.02, 1.35, 8), steel, -1.42, 0.68, 2.0); add(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8), steel, -1.18, 1.34, 2.0).rotation.z = Math.PI / 2;

  // waiting line: rails that bend when the queue gets longer than the free time
  const rack = new THREE.Group(); rack.position.copy(start); scene.add(rack); const slope = 0.13; rack.rotation.set(0, 0.1, 0);
  for (const s of [-1, 1]) { const r = add(new THREE.CylinderGeometry(0.036, 0.036, 3.1, 10), steel, -1.65, slope * 1.65, s * gap, rack); r.position.x = -1.55; r.rotation.z = Math.PI / 2 - slope; }
  for (const dx of [-0.75, -2.2]) add(new THREE.CylinderGeometry(0.035, 0.05, 4.5, 12), cream, start.x + dx, 2.25, start.z - 0.2);
  const flag = add(new THREE.BoxGeometry(0.75, 0.2, 0.04), red, 0.36, 0, 0, new THREE.Group()).parent; flag.position.set(start.x + 0.12, 5.0, start.z); flag.rotation.z = -1.45; scene.add(flag); add(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 8), steel, start.x + 0.12, 4.72, start.z - 0.04);

  const enamel = { chem: red, report: yellow, bank: cream, phys: new THREE.MeshPhysicalMaterial({ color: '#2f7bff', roughness: 0.3, clearcoat: 1 }), hist: new THREE.MeshPhysicalMaterial({ color: '#ff8a1f', roughness: 0.3, clearcoat: 1 }) };
  const balls = new Map(); let order = [], ring = 0, w = V(0, 0, 0);
  const make = (t) => { const r = 0.15 * Math.cbrt(t.min / 15) + 0.04, m = new THREE.Group(); m.userData.task = t.id; add(new THREE.SphereGeometry(r, 48, 32), steel, 0, 0, 0, m); add(new THREE.TorusGeometry(r * 0.985, r * 0.16, 14, 64), enamel[t.id], 0, 0, 0, m); const hit = add(new THREE.SphereGeometry(r * 1.7, 8, 8), new THREE.MeshBasicMaterial({ visible: false }), 0, 0, 0, m); hit.castShadow = false; scene.add(m); return { m, r, min: t.min, mode: 'wait', s: 0, v: 0, x: 3.2, spin: 0, slot: 0 }; };
  const lift = (r) => Math.sqrt(Math.max(r * r - gap * gap, 0.0005)) + 0.02;
  return {
    scene, camera, exposure: 1, frame: { target: V(-0.1, 2.5, 0.3), dir: V(0.16, 0.26, 1).normalize(), rx: 2.7, ry: 3.05 },
    set(tasks, done) { for (const [k, b] of balls) if (!tasks.some((t) => t.id === k)) { scene.remove(b.m); balls.delete(k); } order = tasks.map((t) => t.id); tasks.forEach((t) => { if (!balls.has(t.id)) balls.set(t.id, make(t)); const b = balls.get(t.id); if (done.has(t.id)) b.mode = 'tray'; else if (b.mode !== 'wait') { b.mode = 'wait'; b.x = 3.2; } }); },
    finish(k) { const b = balls.get(k); b.mode = 'hop'; b.t = 0; b.from = b.m.position.clone(); },
    restore(k) { const b = balls.get(k); b.mode = 'wait'; b.x = 3.2; },
    anchor(k, v) { const b = balls.get(k); return b?.mode === 'wait' && b.x < 3.1 && v.copy(b.m.position).add(w.set(0, b.r + 0.24, 0)); },
    update(dt, t) {
      const beat = calm ? 0 : Math.floor(t) + Math.min(1, (t % 1) * 7) + Math.sin(Math.min(1, (t % 1) * 3) * Math.PI) * 0.12; gear.rotation.z = -beat * (Math.PI / 12); small.rotation.z = beat * (Math.PI / 6) + Math.PI / 24;
      const waiting = order.map((k) => balls.get(k)).filter((b) => b.mode === 'wait'), sum = waiting.reduce((s, b) => s + b.min, 0), over = Math.max(0, sum / free - 1);
      const tilt = Math.min(over, 0.5) * 0.35 + (over && !calm ? Math.sin(t * 16) * 0.006 : 0); rack.rotation.z += (tilt - rack.rotation.z) * Math.min(1, dt * 6); flag.rotation.z += ((over ? 0.15 + Math.sin(t * 5) * 0.12 * !calm : -1.45) - flag.rotation.z) * Math.min(1, dt * 7);
      let x = 0; for (const b of waiting) { const goal = x + b.r; x += b.r * 2 + 0.01 + (over ? 0 : 0.26); const d = goal - b.x; b.x += Math.sign(d) * Math.min(Math.abs(d), dt * 3.4); b.spin -= (Math.sign(d) * Math.min(Math.abs(d), dt * 3.4)) / b.r; rack.updateMatrixWorld(); b.m.position.copy(rack.localToWorld(w.set(-b.x, slope * b.x + lift(b.r), 0))); b.m.rotation.set(0, rack.rotation.y, b.spin); }
      let slot = 0; for (const k of order) { const b = balls.get(k);
        if (b.mode === 'hop') { b.t += dt * 3.2; const u = Math.min(b.t, 1); b.m.position.lerpVectors(b.from, w.copy(P[0]).add(V(0, lift(b.r), 0)), u); b.m.position.y += Math.sin(u * Math.PI) * 0.55; if (u === 1) { b.mode = 'roll'; b.s = 0; b.v = 0.9; } }
        if (b.mode === 'roll') { const u = b.s / len, tan = path.getTangentAt(Math.min(u, 1)); b.v += (-tan.y * 9.8 - b.v * b.v * 0.055) * dt; b.s += b.v * dt; b.spin -= (b.v * dt) / b.r; if (b.s >= len) { b.mode = 'fly'; b.vel = tan.multiplyScalar(b.v * 0.45); ring = 1; play('bell'); } else { path.getPointAt(u, b.m.position); b.m.position.y += lift(b.r); b.m.lookAt(w.copy(b.m.position).add(tan)); b.m.rotateY(Math.PI / 2); b.m.rotateZ(b.spin); } }
        if (b.mode === 'fly' || b.mode === 'tray') { slot++; const a = 1.25 + slot * 0.42; w.set(Math.cos(a) * 1.0, 0.25 + b.r, Math.sin(a) * 1.0); b.m.position.lerp(w, b.mode === 'tray' ? 1 : Math.min(1, dt * 4)); if (b.m.position.distanceTo(w) < 0.01) b.mode = 'tray'; } }
      ring = Math.max(0, ring - dt * 0.7); bell.rotation.z = Math.sin(t * 34) * 0.32 * ring * ring; bell.position.x = -0.95 - bell.rotation.z * 0.1;
    },
  };
}
