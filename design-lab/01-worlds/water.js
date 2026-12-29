// Glass tanks with coloured water in front of a lamp. Minutes are litres.
export function water({ THREE, env, play, free, calm }) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#06222c'); scene.environment = env; scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(), time = { value: 0 };
  const lamp = new THREE.PointLight('#dff6ee', 60, 30); lamp.position.set(0, 4, -3); const front = new THREE.DirectionalLight('#bfe8ff', 1.6); front.position.set(-4, 7, 7); front.castShadow = true; front.shadow.mapSize.set(1024, 1024); Object.assign(front.shadow.camera, { left: -5, right: 5, top: 6, bottom: -3 }); scene.add(lamp, front);
  const add = (g, m, x, y, z, p = scene) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; };
  const steel = new THREE.MeshStandardMaterial({ color: '#9fb7b8', metalness: 1, roughness: 0.28 }), copper = new THREE.MeshStandardMaterial({ color: '#f08a4b', metalness: 1, roughness: 0.25 });
  const floor = add(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ color: '#000a10', opacity: 0.6 }), 0, 0, 0); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const disc = add(new THREE.CircleGeometry(2.7, 96), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 p; void main(){ p = position.xy/2.7; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 p; void main(){ float d = length(p); vec3 c = mix(vec3(.95,1.,.93), vec3(.55,.86,.82), smoothstep(.1,1.,d)); gl_FragColor = vec4(c,1.); }' }), 0.1, 2.75, -2.2);

  const liquid = (color) => new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color(color) }, lo: { value: 0 }, hi: { value: 0 }, amp: { value: 0.02 }, ampLo: { value: 0.02 }, t: time },
    vertexShader: `uniform float lo, hi, amp, ampLo, t; varying vec3 n, e; varying float h, y;
      float w(vec2 q){ return sin(q.x*3.1+t*3.7)*.6 + sin(q.y*4.3-t*2.9)*.4 + sin((q.x+q.y)*6.+t*5.)*.18; }
      void main(){ vec3 p = position; h = uv.y; if(normal.y > .5) h = 1.; float k = position.y > 0. ? 1. : 0.; p.y = mix(lo + w(p.xz)*ampLo, hi + w(p.xz)*amp, k); y = p.y; n = normalize(normalMatrix*normal); vec4 m = modelViewMatrix*vec4(p,1.); e = -m.xyz; gl_Position = projectionMatrix*m; }`,
    fragmentShader: `uniform vec3 c; uniform float t, lo, hi; varying vec3 n, e; varying float h, y;
      void main(){ float f = abs(dot(normalize(n), normalize(e))); vec3 deep = c*c*.62; vec3 col = mix(deep, c*1.12 + .08, smoothstep(.05,.95,f)); float s = sin(y*9. + n.x*7. + t*.9)*sin(n.x*11. - t*.7 + y*3.); col += c*smoothstep(.55,1.,s)*.22;
      col = mix(col, vec3(1.), smoothstep(.045,.0,abs(y-hi))*.45*step(h,.999)); if(n.y>.5 || h>.999) col = mix(c, vec3(1.), .35); gl_FragColor = vec4(col,1.);
#include <colorspace_fragment>
      }` });
  const glass = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec3 n,e; varying vec2 u; void main(){ u=uv; n=normalize(normalMatrix*normal); vec4 m=modelViewMatrix*vec4(position,1.); e=-m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'varying vec3 n,e; varying vec2 u; void main(){ float f=1.-abs(dot(normalize(n),normalize(e))); float a=pow(f,3.)*.75+.05; float s=smoothstep(.03,.0,abs(normalize(n).x+.62)-.05)*.5; gl_FragColor=vec4(mix(vec3(.75,.95,.93),vec3(1.),s), a+s); }' });
  const tank = (x, z, r, h, y) => { const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g); add(new THREE.CylinderGeometry(r + 0.05, r + 0.05, h, 96, 1, true), glass, 0, h / 2, 0, g).renderOrder = 5; for (const k of [0, h]) { const o = add(new THREE.TorusGeometry(r + 0.05, 0.05, 14, 96), steel, 0, k, 0, g); o.rotation.x = Math.PI / 2; o.castShadow = true; } const foot = add(new THREE.CylinderGeometry(r + 0.06, r - 0.25, 0.26, 64), steel, 0, -0.15, 0, g); foot.castShadow = true; for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, l = add(new THREE.CylinderGeometry(0.05, 0.05, y, 12), steel, Math.cos(a) * r * 0.85, -y / 2 - 0.1, Math.sin(a) * r * 0.85, g); l.castShadow = true; } return g; };
  const R = 1.25, H = 3.3, Y = 1.15, UNIT = H / free, main = tank(-0.55, 0.2, R, H, Y), next = tank(1.85, -0.7, 0.72, 2.3, 1.55);
  const cyl = (r) => new THREE.CylinderGeometry(r, r, 1, 72, 1); const tm = new THREE.Mesh(cyl(0.72), liquid('#8fb7ff')); tm.material.uniforms.hi.value = 0.95; tm.material.uniforms.amp.value = 0.012; tm.frustumCulled = false; next.add(tm);
  const pipe = (pts, r = 0.085) => { const o = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.12), 90, r, 16), copper, 0, 0, 0); o.castShadow = true; };
  pipe([[0.5, 1.02, 0.2], [0.95, 1.0, 0.1], [1.0, 1.0, 0.1], [1.0, 1.05, -0.2], [1.0, 4.4, -0.7], [1.05, 4.5, -0.7], [1.8, 4.5, -0.7], [1.85, 4.42, -0.7], [1.85, 4.0, -0.7]]); pipe([[-0.55, 0.9, 0.2], [-0.55, 0.6, 0.2], [-0.55, 0.5, 0.3], [-0.55, 0.46, 1.3], [-0.55, 0.4, 1.42], [-0.55, 0.3, 1.45]], 0.11);
  const valve = new THREE.Group(); valve.position.set(-0.55, 0.72, 0.95); scene.add(valve); add(new THREE.TorusGeometry(0.2, 0.035, 12, 40), new THREE.MeshPhysicalMaterial({ color: '#ff3d2e', roughness: 0.3, clearcoat: 1 }), 0, 0, 0, valve); for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.018, 0.018, 0.38, 8), steel, 0, 0, 0, valve).rotation.z = (i * Math.PI) / 3; add(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 10), steel, 0, 0, -0.14, valve).rotation.x = Math.PI / 2;
  const stream = add(new THREE.CylinderGeometry(0.085, 0.12, 0.3, 24), new THREE.MeshBasicMaterial({ color: '#fff' }), -0.55, 0.15, 1.46); stream.visible = false;
  const puddle = add(new THREE.CircleGeometry(1, 72), new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.08, transparent: true, opacity: 0.9 }), -0.55, 0.012, 0.7); puddle.rotation.x = -Math.PI / 2; puddle.scale.setScalar(0.001);
  const spill = add(new THREE.CylinderGeometry(R + 0.1, R + 0.12, H + 0.35, 96, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: time, k: { value: 0 }, c: { value: new THREE.Color() } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `uniform float t,k; uniform vec3 c; varying vec2 u; void main(){ float a=u.x*60.; float lane=smoothstep(.35,.95,sin(a)*.5+sin(a*.37+1.3)*.5+sin(a*2.1)*.2); float run=.55+.45*sin(u.y*26.+t*11.+sin(a)*3.); float head=step(1.-u.y, k*1.3); gl_FragColor=vec4(c*(.8+.4*run), lane*head*k*(.55+.4*run));
#include <colorspace_fragment>
}` }), -0.55, Y + H / 2 - 0.1, 0.2); spill.renderOrder = 6;

  const layers = new Map(); let order = [], slosh = 0, drip = 0, dripColor = null;
  const make = (t) => { const m = new THREE.Mesh(cyl(R), liquid(t.color)); m.userData.task = t.id; m.frustumCulled = false; main.add(m); const pick = add(new THREE.CylinderGeometry(R, R, 1, 24), new THREE.MeshBasicMaterial({ visible: false }), 0, 0, 0, main); pick.userData.task = t.id; return { m, pick, min: t.min, h: 0, goal: t.min * UNIT, lo: 0, color: t.color }; };
  for (const o of [main, next]) o.traverse((x) => { if (x.isMesh && x.material === steel) x.receiveShadow = true; });
  return {
    scene, camera, exposure: 1.0, frame: { target: new THREE.Vector3(0.35, 2.7, 0), dir: new THREE.Vector3(0.12, 0.24, 1).normalize(), rx: 2.75, ry: 3.2 },
    set(tasks, done) { for (const [k, b] of layers) if (!tasks.some((t) => t.id === k)) { main.remove(b.m, b.pick); layers.delete(k); } order = tasks.map((t) => t.id); for (const t of tasks) { if (!layers.has(t.id)) layers.set(t.id, make(t)); layers.get(t.id).goal = done.has(t.id) ? 0 : t.min * UNIT; } slosh = 1; },
    finish(k) { const b = layers.get(k); b.goal = 0; drip = 1; dripColor = b.color; slosh = 1; play('drain'); }, restore(k) { const b = layers.get(k); b.goal = b.min * UNIT; slosh = 1; },
    anchor(k, v) { const b = layers.get(k); return b && b.h > 0.08 && b.lo < H - 0.05 && v.set(-0.55, Y + (b.lo + Math.min(b.lo + b.h, H)) / 2, 0.2 + R); },
    update(dt, t) {
      time.value = t; slosh = Math.max(0, slosh - dt * 0.55); const amp = calm ? 0 : 0.012 + slosh * slosh * 0.085; let y = 0, total = 0, top = null, draining = false;
      for (const k of order) { const b = layers.get(k), d = b.goal - b.h, sp = (d < 0 ? 1.15 : 2.2) * dt; b.h += Math.sign(d) * Math.min(Math.abs(d), sp); if (d < -0.01) draining = true; b.lo = y; const hi = Math.min(y + b.h, H - 0.02), u = b.m.material.uniforms; u.lo.value = Math.min(y, H - 0.02); u.hi.value = hi; u.ampLo.value = y ? amp * 0.8 : 0; u.amp.value = Math.min(amp, b.h * 0.3); b.m.visible = b.pick.visible = b.h > 0.01 && hi - u.lo.value > 0.005; b.pick.scale.y = Math.max(hi - y, 0.01); b.pick.position.y = (hi + y) / 2; y += b.h; total += b.h; if (b.h > 0.05) top = b; }
      const over = Math.max(0, total / H - 1), ku = spill.material.uniforms; ku.k.value += ((over > 0.01 ? 1 : 0) - ku.k.value) * Math.min(1, dt * 2.2); if (over > 0.01 && top) { ku.c.value.set(top.color); puddle.material.color.set(top.color); }
      const s = over > 0.01 ? 1.2 + over * 0.8 : 0.001; puddle.scale.setScalar(puddle.scale.x + (s - puddle.scale.x) * Math.min(1, dt * 0.9)); spill.visible = ku.k.value > 0.02;
      drip = draining ? 1 : 0; stream.visible = !!drip; if (drip) stream.material.color.set(dripColor); valve.rotation.z += drip * dt * 5;
    },
  };
}
