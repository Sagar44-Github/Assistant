// A sheet of fabric on four poles. Tasks are iron weights. Own small cloth simulation.
export function cloth({ THREE, env, play, free }) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#efb8ae'); scene.environment = env; scene.environmentIntensity = 0.35;
  const camera = new THREE.PerspectiveCamera();
  const sun = new THREE.DirectionalLight('#fff1e0', 2.7); sun.position.set(-4, 9, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 }); sun.shadow.radius = 6; sun.shadow.normalBias = 0.04;
  scene.add(sun, new THREE.HemisphereLight('#ffd9d0', '#c4213c', 0.7));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ color: '#8a1230', opacity: 0.38 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  const N = 30, S = 4.4, TOP = 2.9, step = S / (N - 1), n2 = N * N;
  const pos = new Float32Array(n2 * 3), old = new Float32Array(n2 * 3), pin = new Uint8Array(n2), links = [];
  const id = (x, z) => z * N + x;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = id(x, z) * 3; pos[i] = (x / (N - 1) - 0.5) * S; pos[i + 1] = TOP; pos[i + 2] = (z / (N - 1) - 0.5) * S;
    if (x < N - 1) links.push(id(x, z), id(x + 1, z), step); if (z < N - 1) links.push(id(x, z), id(x, z + 1), step);
    if (x < N - 1 && z < N - 1) { links.push(id(x, z), id(x + 1, z + 1), step * Math.SQRT2, id(x + 1, z), id(x, z + 1), step * Math.SQRT2); }
  }
  old.set(pos); const L = new Float32Array(links); for (const [x, z] of [[0, 0], [N - 1, 0], [0, N - 1], [N - 1, N - 1]]) pin[id(x, z)] = 1;

  const geo = new THREE.PlaneGeometry(S, S, N - 1, N - 1); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); // woven threads
  for (let y = 0; y < 64; y += 8) for (let x = 0; x < 64; x += 8) { const up = ((x + y) / 8) % 2; g.fillStyle = up ? '#d8d8d8' : '#8a8a8a'; g.fillRect(x, y, 8, 8); g.fillStyle = up ? '#fff' : '#aaa'; up ? g.fillRect(x, y + 2, 8, 4) : g.fillRect(x + 2, y, 4, 8); }
  const weave = new THREE.CanvasTexture(cv); weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(26, 26); weave.anisotropy = 8;
  const sheet = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: '#cf0a2c', roughness: 0.8, sheen: 0.35, sheenColor: new THREE.Color('#ff6a7a'), sheenRoughness: 0.5, side: THREE.DoubleSide, bumpMap: weave, bumpScale: 2 }));
  sheet.castShadow = sheet.receiveShadow = true; sheet.frustumCulled = false; scene.add(sheet);
  const wood = new THREE.MeshStandardMaterial({ color: '#f7ded2', roughness: 0.5 });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const a = new THREE.Vector3(x * S * 0.5, TOP, z * S * 0.5), b = new THREE.Vector3(x * (S * 0.5 + 0.55), 0, z * (S * 0.5 + 0.55)), d = a.clone().sub(b), len = d.length() + 0.25;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, len, 16), wood); pole.position.copy(b).addScaledVector(d.normalize(), len / 2); pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); pole.castShadow = true; scene.add(pole);
  }

  const iron = new THREE.MeshStandardMaterial({ color: '#2b2526', metalness: 0.75, roughness: 0.42 }), brass = new THREE.MeshStandardMaterial({ color: '#e2a13a', metalness: 1, roughness: 0.25 });
  const spot = { chem: [-0.75, 0.15], report: [0.45, -0.35], bank: [0.35, 0.75], phys: [-0.4, -0.95], hist: [1.15, 0.45] };
  const balls = new Map();
  const make = (t) => {
    const r = 0.2 * Math.cbrt(t.min / 15) + 0.02, m = new THREE.Group(); m.userData.task = t.id;
    const body = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), iron), band = new THREE.Mesh(new THREE.TorusGeometry(r * 1.0, r * 0.07, 12, 64), brass), ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.3, r * 0.09, 12, 32), brass);
    band.rotation.x = Math.PI / 2; ring.position.y = r * 1.22; const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 12, 8), wood); cord.position.y = r * 1.5 + 6; cord.visible = false;
    for (const o of [body, band, ring]) o.castShadow = o.receiveShadow = true; m.add(body, band, ring, cord); scene.add(m);
    const [x, z] = spot[t.id]; return { m, cord, r, mass: t.min, x, z, hx: x, hz: z, y: 9, vy: 0, on: false, up: 0, hit: false, wait: 0 };
  };
  const drop = (b, wait) => { Object.assign(b, { on: true, up: 0, y: TOP + 2.6, vy: 0, hit: false, wait }); b.cord.visible = false; };

  function sim(dt) {
    for (let i = 0; i < n2; i++) { if (pin[i]) continue; const k = i * 3; for (let a = 0; a < 3; a++) { const v = (pos[k + a] - old[k + a]) * 0.985; old[k + a] = pos[k + a]; pos[k + a] += v; } pos[k + 1] -= 5 * dt * dt; }
    const act = [...balls.values()].filter((b) => b.on && b.wait <= 0);
    for (const b of act) { b.vy = (b.vy - 16 * dt) * 0.996; b.py = b.y; b.y += b.vy * dt; }
    for (let it = 0; it < 11; it++) {
      for (let i = 0; i < L.length; i += 3) {
        const a = L[i] * 3, b = L[i + 1] * 3, dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), wa = pin[L[i]] ? 0 : 1, wb = pin[L[i + 1]] ? 0 : 1, k = ((d - L[i + 2]) / d / (wa + wb || 1)) * 0.5;
        pos[a] += dx * k * wa; pos[a + 1] += dy * k * wa; pos[a + 2] += dz * k * wa; pos[b] -= dx * k * wb; pos[b + 1] -= dy * k * wb; pos[b + 2] -= dz * k * wb;
      }
      for (const b of act) {
        let most = 0; const share = 1.6 / (1.6 + b.mass);
        for (let i = 0; i < n2; i++) { const k = i * 3, dx = pos[k] - b.x, dz = pos[k + 2] - b.z, q = b.r * b.r - dx * dx - dz * dz; if (q <= 0) continue; const pen = pos[k + 1] - (b.y - Math.sqrt(q)); if (pen > 0) { if (pen > most) most = pen; pos[k + 1] -= pen * (1 - share); } }
        if (most) { b.y += most * share; if (!b.hit) { b.hit = true; play('land'); } }
        if (b.y < b.r) b.y = b.r;
      }
    }
    for (const b of act) b.vy = (b.y - b.py) / dt;
  }
  let acc = 0;
  return {
    scene, camera, exposure: 1, frame: { target: new THREE.Vector3(0, 1.45, 0), dir: new THREE.Vector3(0.22, 0.62, 1).normalize(), rx: 3.05, ry: 2.5 },
    set(tasks, done) {
      for (const [k, b] of balls) if (!tasks.some((t) => t.id === k)) { scene.remove(b.m); balls.delete(k); }
      tasks.forEach((t, i) => { if (!balls.has(t.id)) { const b = make(t); balls.set(t.id, b); if (!done.has(t.id)) drop(b, i * 0.18); } else if (!done.has(t.id) && !balls.get(t.id).on) drop(balls.get(t.id), i * 0.18); else if (done.has(t.id)) { balls.get(t.id).on = false; balls.get(t.id).up = 9; } });
    },
    finish(k) { const b = balls.get(k); b.on = false; b.up = 0.001; b.cord.visible = true; play('lift'); },
    restore(k) { drop(balls.get(k), 0); },
    anchor(k, v) { const b = balls.get(k); return b?.on && b.wait <= 0 && v.set(b.x, b.y + b.r * 1.35 + 0.22, b.z); },
    update(dt) {
      for (const b of balls.values()) { if (b.wait > 0) b.wait -= dt; if (!b.on && b.up) { b.up += dt; b.y += (0.4 + b.up * b.up * 16) * dt; } }
      acc += dt; while (acc > 1 / 60) { sim(1 / 60); acc -= 1 / 60; }
      for (const b of balls.values()) { b.m.position.set(b.x, b.y, b.z); b.m.visible = (b.on && b.wait <= 0) || (!b.on && b.y < 11); }
      geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
    },
  };
}
