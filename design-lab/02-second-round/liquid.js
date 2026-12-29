import { studio } from './studio.js';
// A black sea of magnetic liquid under a pale sky. Every task pulls the surface up.
// Its size is the work, the length of the spikes is how close the deadline is.
export function liquid({ THREE, renderer, calm }) {
  const SKY = '#d3d6d4', scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400); scene.background = new THREE.Color(SKY);
  scene.environment = studio(THREE, renderer, '#b4b9b8', [[0, -9, 0, 60, 60, '#050607', 1], [0, 13, 4, 9, 5, '#ffffff', 7], [-13, 5, 3, 3.5, 12, '#ffffff', 5], [13, 3.5, -5, 6, 9, '#0a0c0d', 1], [6, 6, 12, 10, 4, '#1a1e20', 1], [-5, 9, -11, 9, 6, '#20262a', 1], [-8, 2, 12, 5, 3, '#f4ead9', 3]]);
  const ink = new THREE.MeshPhysicalMaterial({ color: '#1f2326', metalness: 1, roughness: 0.075, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.1 });
  // cut both halves at the waterline, so nothing shows through while a mound sinks
  renderer.localClippingEnabled = true; const inkBelow = ink.clone(); ink.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)]; inkBelow.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)];
  const real = new THREE.Group(), mirror = new THREE.Group(); mirror.scale.y = -1; scene.add(real, mirror);
  const U = { t: { value: 0 }, k: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 9, 0)) } };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */`varying vec3 p; uniform float t; uniform vec4 k[5];
      void main(){ vec3 v = cameraPosition - p; float d = length(v); v /= d; vec2 g = vec2(0.); for(int i=0;i<5;i++){ vec2 q = p.xz-k[i].xy; float r = length(q)+.001, a = k[i].z; float w = r - a*1.5; g += q/r*sin(w*17.)*exp(-w*w*5.)*exp(-a*1.1)*k[i].w; }
        g += .012*vec2(sin(p.x*2.1+t*.5)+sin(p.z*1.3-t*.4), cos(p.z*1.7+t*.45)+sin(p.x*1.1+t*.3)); g *= exp(-d*.10); vec3 n = normalize(vec3(-g.x, 1., -g.y)); float c = max(dot(n, v), 0.); float f = .035 + .965*pow(1.-c, 4.2); gl_FragColor = vec4(vec3(.010,.012,.013), 1. - clamp(f, 0., 1.)); }` })); sea.renderOrder = 5; scene.add(sea);

  const SP = 0.42, bell = (r) => SP * Math.exp(-r * r * 2.3), slope = (r) => -4.6 * r * bell(r); // height of the mound, for radius 1
  const bellG = new THREE.LatheGeometry(Array.from({ length: 70 }, (_, i) => { const r = (1 - i / 69) * 1.12; return new THREE.Vector2(r + 1e-4, bell(r) - 0.028 - 0.12 * Math.max(0, r - 0.96)); }), 110);
  const spikeG = new THREE.LatheGeometry(Array.from({ length: 34 }, (_, i) => { const y = i / 33; return new THREE.Vector2(Math.max(0.0008, 0.56 * Math.pow(1 - y, 3.6) + 0.42 * Math.pow(1 - y, 1.12) * (1 - 0.35 * y)), y); }), 28);
  const place = { chem: [-0.62, -1.15, 1], report: [0.74, -2.2, 0.72], bank: [0.46, -0.42, 0.6], hist: [-0.95, -3.5, 0.55], phys: [0.35, -4.4, 0.5] };
  const blobs = new Map(), o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(); let strain = 0, strainGoal = 0, waves = 0, lift = 0, risen = 0, size = [1, 1];
  const make = (t) => {
    const R = 0.20 + 0.52 * Math.sqrt(t.min / 120), pts = [], gap = 0.128; for (let q = -9; q <= 9; q++) for (let r = -9; r <= 9; r++) { const x = gap * (q + r / 2) / R, z = (gap * r * 0.866) / R, d = Math.hypot(x, z); if (d < 1.0) pts.push([x, z, d]); }
    const group = [[real, ink], [mirror, inkBelow]].map(([g, mat]) => { const m = new THREE.InstancedMesh(spikeG, mat, pts.length), b = new THREE.Mesh(bellG, mat); m.frustumCulled = false; m.userData.task = b.userData.task = t.id; g.add(m, b); return { m, b }; });
    const [x, z, u] = place[t.id]; return { group, pts, R, x, z, u, h: 0, v: 0, goal: 1 };
  };
  const ray = new THREE.Raycaster();
  return {
    layout(w, h, foot) { camera.aspect = w / h; lift = foot ? Math.max(0, foot - 0.25) * h : 0; size = [w, h]; },
    set(tasks, done, free) { let sum = 0; for (const t of tasks) if (!blobs.has(t.id)) blobs.set(t.id, make(t)); for (const [id, b] of blobs) { const t = tasks.find((k) => k.id === id), goal = t && !done.has(id) ? 1 : 0; if (goal !== b.goal || (!goal && b.h > 0.5)) { U.k.value[waves++ % 5].set(b.x, b.z, 0, 0.16); } b.goal = goal; if (goal) sum += t.min; } strainGoal = Math.max(0, sum / free - 1); },
    pick(p) { ray.setFromCamera(p, camera); return ray.intersectObjects(real.children, false)[0]?.object.userData.task; },
    update(dt, t, look) {
      U.t.value = calm ? 0 : t; for (const k of U.k.value) k.z += dt; strain += (strainGoal - strain) * (1 - Math.exp(-dt * 1.8));
      for (const b of blobs.values()) {
        b.v += ((b.goal - b.h) * (b.goal ? 30 : 42) - b.v * (b.goal ? 7 : 11)) * dt; b.h += b.v * dt; const h = Math.max(b.h, 0), live = h > 0.004, tall = b.R * (1 + strain * 0.25), sink = -0.55 * b.R * Math.pow(1 - Math.min(h, 1), 1.5);
        for (const { m, b: base } of b.group) { m.visible = base.visible = live; base.position.set(b.x, sink, b.z); base.scale.set(b.R, tall * h, b.R); } if (!live) continue;
        const breathe = calm ? 1 : 1 + Math.sin(t * 1.1 + b.x * 5) * 0.04, len0 = b.R * (0.34 + 0.46 * b.u) * (1 + strain * 2.4) * breathe * Math.pow(h, 1.7);
        b.pts.forEach(([x, z, d], i) => { dir.set(-slope(d) * (x / (d || 1)) * 1.5, 1, -slope(d) * (z / (d || 1)) * 1.5).normalize(); const len = Math.max(0.0005, len0 * Math.pow(Math.max(0, 1 - d * 0.94), 0.62) * (1 + (calm ? 0 : Math.sin(t * 13 + i * 2.1) * 0.05 * strain))), wide = 0.152 * Math.min(1, 0.25 + len * 4) * Math.min(1, h); o.position.set(b.x + x * b.R, bell(d) * tall * h - 0.012 + sink, b.z + z * b.R); o.quaternion.setFromUnitVectors(up, dir); o.scale.set(wide, len + 0.012, wide); o.updateMatrix(); for (const { m } of b.group) m.setMatrixAt(i, o.matrix); });
        for (const { m } of b.group) { m.instanceMatrix.needsUpdate = true; m.boundingSphere = null; }
      }
      camera.position.set(look.x * 0.55, 1.32 + look.y * 0.18, 5.6); camera.lookAt(look.x * 0.1, 1.32 + look.y * 0.18 - Math.tan(0.098) * 5.6 , 0); risen += (lift - risen) * (1 - Math.exp(-dt * 3)); camera.setViewOffset(size[0], size[1], size[0] >= 900 ? -200 : 0, risen, size[0], size[1]);
    },
    render() { renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.render(scene, camera); },
  };
}
