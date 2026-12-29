import { THREE, Batch, ownMaterials, lathe, rng, clamp, ease, shiftCamera } from './kit.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
// Chat. You sit in your dark flat. Through the wet window you see your own tower, the real one from Today: what you say here changes its lights.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HASH = `float h(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }`;
const GLASS = /* glsl */`
  uniform sampler2D sharp, soft; uniform vec2 res; uniform vec4 pane; uniform float t, unit, focus, water; ${HASH}
  float dome(float d, float r){ float x = clamp(1. - d/max(r, .001), 0., 1.); return x*(2. - x)*r; }
  float path(float y, float a){ return .5 + (a - .5)*.44 + .055*sin(y*3.1 + a*30.) + .03*sin(y*7.3 + a*11.); }
  // a drop that runs down, waits, runs on, and leaves a clear trail with small beads
  vec2 run(vec2 p){ float col = floor(p.x), k = h(vec2(col, 3.)), G = 3.6; p.y += t*(.05 + .10*k) + k*31.; vec2 id = vec2(col, floor(p.y/G)); float x = p.x - col, y = p.y - id.y*G, a = h(id), b = h(id + 17.); if(b < .38) return vec2(0.);
    float u = fract(t*(.035 + .06*b) + a), w = smoothstep(0., .07, u)*smoothstep(1., .93, u), Y = mix(G - .4, .35, clamp(u + .05*sin(u*22. + a*9.), 0., 1.)), R = .19*(.62 + .5*b)*w; vec2 d = vec2(x - path(Y, a), y - Y); d.y *= d.y > 0. ? .6 : 1.05; float H = dome(length(d), R);
    float up = y - Y, tr = step(0., up)*smoothstep(G*.9, .2, up)*w, off = x - path(y, a), n = floor(y*3.4), by = (fract(y*3.4) - .5)/3.4; H = max(H, dome(length(vec2(off*1.2, by)), .062*(.25 + h(vec2(n, a*50.)))*tr)); return vec2(H, smoothstep(R*.95, R*.4, abs(off))*tr); }
  float bead(vec2 p, float many){ vec2 i = floor(p), f = p - i - .5; float a = h(i + 2.), b = h(i + 5.); if(h(i + 9.) > many) return 0.; vec2 c = (vec2(a, b) - .5)*.5; return dome(length((f - c)*vec2(1., .88)), (.09 + .24*a*b)*(.8 + .2*sin(t*.3*a + b*40.))); }
  vec2 drops(vec2 p){ vec2 a = run(p), b = run(p*1.75 + 5.3); float c = clamp(a.y + b.y, 0., 1.), s = max(bead(p*2.3, .62)/2.3, bead(p*4.6 + 9., .75)/4.6); return vec2(max(max(a.x, b.x/1.75), s*(1. - c)), c); }
  vec3 far(sampler2D m, vec2 q){ float k = 1.; if(q.y < water){ q.y = 2.*water - q.y; q.x += .004*sin(q.y*190. + t); k = .34; } return texture2D(m, clamp(q, .002, .998)).rgb*k*1.7; }
  void main(){
    vec2 uv = gl_FragCoord.xy/res, p = gl_FragCoord.xy/unit, asp = vec2(res.y/res.x, 1.); float e = .02; vec2 a = drops(p); vec2 n = vec2(drops(p + vec2(e, 0.)).x - a.x, drops(p + vec2(0., e)).x - a.x)/e;
    vec2 w = (gl_FragCoord.xy - pane.xy)/pane.zw; float R = mix(.0085, .0008, focus)*(1. - .6*a.y), mist = (.10 + .45*ns(p*.5) + .5*smoothstep(.40, 0., w.y))*(1. - a.y)*(1. - .92*focus); vec3 bg = vec3(0.);
    if(R > .0012) { for(int i=0;i<18;i++){ float g = float(i)*2.39996, r = sqrt((float(i) + .5)/18.)*R; bg += far(soft, uv + vec2(cos(g), sin(g))*r*asp); } bg /= 18.; }
    bg = mix(bg, far(sharp, uv), smoothstep(.55, 1., focus)); bg = mix(bg, bg*.62 + vec3(.0085,.0105,.016), clamp(mist, 0., .85));
    float wet = smoothstep(.004, .03, a.x)*(1. - .72*focus); vec3 lens = far(soft, uv + n*asp*.085)*1.35 + vec3(.002,.0025,.004); lens *= 1. - .55*smoothstep(1.0, 1.9, length(n)); lens += vec3(.42,.50,.62)*pow(clamp(dot(normalize(vec3(-n, 1.1)), normalize(vec3(-.35, .75, .55))), 0., 1.), 60.)*.22;
    vec3 c = mix(bg, lens, wet); vec2 l = (w - vec2(.78, .60))*vec2(pane.z/pane.w, 1.); c += vec3(.030,.016,.0065)*exp(-dot(l, l)*13.) + vec3(.0035,.0028,.0022)*(1. - w.y); // your own lamp, mirrored in the glass
    gl_FragColor = vec4(c, 1.); }`;

// what always stands on your window sill: a cup, two books, a plant. Seen from inside in Chat, from outside in Routine.
export function sillThings(b, mx, px, top, z = 0.13) {
  b.put('gloss', lathe([[0, 0], [0.036, 0], [0.041, 0.006], [0.042, 0.09], [0.038, 0.09], [0.036, 0.012], [0, 0.01]], 28), '#a39b8c', mx, top, z); b.put('gloss', new THREE.CircleGeometry(0.037, 24), '#120a06', mx, top + 0.075, z, 0, -Math.PI / 2); b.put('gloss', new THREE.TorusGeometry(0.024, 0.0055, 8, 18, Math.PI), '#a39b8c', mx + 0.041, top + 0.047, z, 0, 0, -Math.PI / 2);
    for (const [i, c, bw] of [[0, '#5b3a2e', 0.25], [1, '#39444a', 0.22]]) { b.box('matte', c, bw, 0.026, 0.17, mx - 0.24 + i * 0.012, top + 0.013 + i * 0.028, z - 0.01, 0.12 - i * 0.3); b.box('paper', '#b5ab97', bw - 0.012, 0.018, 0.166, mx - 0.238 + i * 0.012, top + 0.013 + i * 0.028, z - 0.006, 0.12 - i * 0.3); }
    const r = rng(9); b.put('matte', lathe([[0, 0], [0.06, 0], [0.078, 0.12], [0.07, 0.12], [0.065, 0.10], [0, 0.10]], 28), '#55483c', px, top, z - 0.03); for (let i = 0; i < 11; i++) { const a = i * 2.4, len = 0.22 + 0.26 * r(), g = new THREE.PlaneGeometry(0.034, len, 2, 8), P = g.attributes.position; for (let n = 0; n < P.count; n++) { const k = P.getY(n) / len + 0.5; P.setXYZ(n, P.getX(n) * (1 - k ** 3) * (0.7 + 0.6 * Math.sin(k * 3)), k * len, 0.10 * k * k * (0.4 + r() * 0.05) + Math.abs(P.getX(n)) * 0.3); } g.computeVertexNormals(); b.put('leaf', g, ['#3a4b34', '#46573a', '#2e3f2c'][i % 3], px + Math.cos(a) * 0.022, top + 0.09, z - 0.03 + Math.sin(a) * 0.022, a); }
}

export class Flat {
  constructor(tower, env) {
    this.tower = tower; this.env = env; this.cam = new THREE.PerspectiveCamera(); this.look = { expo: 1.12, bloom: 0.4, water: -1 }; this.par = { x: 0, y: 0, gx: 0, gy: 0 }; this.pos = V(); this.focus = 0; this.goal = 0; this.preview = []; this.warm = 1;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.soft = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.small = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { m: { value: this.rt.texture }, px: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D m; uniform vec2 px; void main(){ vec3 c = vec3(0.); for(int y=-2;y<3;y++) for(int x=-2;x<3;x++) c += min(texture2D(m, v + vec2(x, y)*px*1.1).rgb, vec3(6.)); gl_FragColor = vec4(c/25., 1.); }' }));
    this.u = { sharp: { value: this.rt.texture }, soft: { value: this.soft.texture }, res: { value: new THREE.Vector2(1, 1) }, pane: { value: new THREE.Vector4() }, t: { value: 0 }, unit: { value: 50 }, focus: { value: 0 }, water: { value: 0 } };
    this.glass = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: 'void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: GLASS });
  }
  layout(L) {
    this.L = L; const st = L.stage, s = (this.s = Math.min(st.w, st.h) / 1.75), W = st.w / s, H = st.h / s, x0 = -W / 2 + 0.13, x1 = W / 2 - 0.10, y0 = -H / 2 + 0.20, y1 = H / 2 - 0.09, w = x1 - x0, h = y1 - y0; this.open = { x0, x1, y0, y1 };
    this.S?.traverse((o) => { o.geometry?.dispose(); }); const S = (this.S = new THREE.Scene()), mats = (this.mats ??= ownMaterials()), b = new Batch(4, mats), WALL = '#6f675d', FR = '#8d867a'; S.environment = this.env; S.environmentIntensity = 0.03;
    b.box('plaster', WALL, 9, 9, 0.3, x0 - 4.5, 0, -0.02); b.box('plaster', WALL, 9, 9, 0.3, x1 + 4.5, 0, -0.02); b.box('plaster', WALL, w, 6, 0.3, 0.015, y1 + 3, -0.02); b.box('plaster', WALL, w, 6, 0.3, 0.015, y0 - 3, -0.02);
    // two wings and a small upper light, like in an old flat
    const f = 0.05, mid = x0 + w * (this.split = 0.31), tr = h > 1.5 ? y1 - h * 0.24 : null, bar = (a, c, d, e, z = -0.1, dep = 0.07) => b.box('gloss', FR, a, c, dep, d, e, z);
    for (const x of [x0 + f / 2, x1 - f / 2]) bar(f, h, x, (y0 + y1) / 2); for (const y of [y0 + f / 2, y1 - f / 2]) bar(w, f, 0.015, y); bar(0.075, h, mid, (y0 + y1) / 2, -0.085, 0.09); if (tr) bar(w, 0.07, 0.015, tr, -0.085, 0.09); for (const [a, c] of [[x0 + f, mid - 0.0375], [mid + 0.0375, x1 - f]]) for (const x of [a + 0.017, c - 0.017]) bar(0.034, h, x, (y0 + y1) / 2, -0.115, 0.05);
    b.rod('metal', '#b89a68', 0.007, mid + 0.02, y0 + h * 0.30, -0.02, mid + 0.02, y0 + h * 0.30 + 0.11, -0.02); b.box('metal', '#b89a68', 0.03, 0.05, 0.03, mid + 0.02, y0 + h * 0.30 + 0.055, -0.035);
    // the sill, and what always lies there
    const sy = y0 - 0.012; b.box('gloss', '#7f786d', w + 0.34, 0.04, 0.42, 0.015, sy - 0.02, 0.10); const top = sy; const mx = x0 + w * 0.30, px = x1 - 0.17; sillThings(b, mx, px, top);
    const rw = Math.min(w * 0.72, 1.9), n = Math.round(rw / 0.075), rx = x0 + w * 0.56, ry = y0 - 0.62; for (let i = 0; i < n; i++) { const x = rx + (i - (n - 1) / 2) * 0.075; b.put('gloss', new THREE.CapsuleGeometry(0.028, 0.62, 6, 14), '#8b8478', x, ry, 0.20); b.put('gloss', new THREE.CapsuleGeometry(0.024, 0.60, 6, 10), '#7d766b', x, ry, 0.12); } for (const y of [ry - 0.29, ry + 0.29]) b.rod('gloss', '#7d766b', 0.02, rx - rw / 2, y, 0.16, rx + rw / 2, y, 0.16); b.rod('metal', '#6b6459', 0.013, rx - rw / 2 - 0.08, ry - 0.29, 0.16, rx - rw / 2, ry - 0.29, 0.16); b.rod('metal', '#6b6459', 0.013, rx - rw / 2 - 0.08, ry - 0.29, 0.16, rx - rw / 2 - 0.08, ry - 3, 0.16); b.put('gloss', new THREE.CylinderGeometry(0.03, 0.034, 0.06, 18), '#a49a88', rx - rw / 2 - 0.05, ry - 0.29, 0.21, 0, Math.PI / 2);
    b.build(S, { cast: false, receive: false });
    // the curtain on the left, heavy cloth
    const cw = 0.30, ch = H + 0.7, g = new THREE.PlaneGeometry(cw, ch, 90, 10), P = g.attributes.position, q = rng(3), o1 = q() * 6; for (let n = 0; n < P.count; n++) { const x = P.getX(n) / cw + 0.5, y = P.getY(n) / ch + 0.5, k = 1 + 0.10 * Math.sin(y * 4); P.setX(n, (x * k - 0.5) * cw + 0.012 * Math.sin(y * 6 + o1)); P.setZ(n, 0.032 * Math.sin(x * 38 + o1 + 0.5 * Math.sin(y * 3)) + 0.010 * Math.sin(x * 97)); } g.computeVertexNormals();
    this.curtain = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#4a3f3a', side: THREE.DoubleSide })); this.curtain.position.set(-W / 2 + 0.05, 0, 0.27); S.add(this.curtain);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.glass); pane.position.set((x0 + x1) / 2, (y0 + y1) / 2, -0.13); S.add(pane);
    // light: cold from outside, warm from the lit rooms over there, and a small lamp behind you
    const cold = new THREE.DirectionalLight('#8aa2cf', 0.55); cold.position.set(0.4, 0.9, -1); this.glow = new THREE.PointLight('#ffb878', 0, 5, 2); this.glow.position.set(0, y0 + 0.35, -0.34); this.lamp = new THREE.PointLight('#ffb070', 0.95, 9, 2); this.lamp.position.set(1.1, 0.1, 1.7); S.add(cold, this.glow, this.lamp, new THREE.HemisphereLight('#6f83a8', '#2a211a', 0.055));
    // the tower stands a little further away than on Today
    const a = { x: st.x + (x0 + W / 2 + 0.07) * s, w: (w - 0.14) * s, y: st.y + (H / 2 - y1) * s + 6, h: h * s - 6 }; this.TL = { w: L.w, h: L.h, wide: L.wide, stage: { x: a.x + a.w * (this.split + 0.03), y: a.y + a.h * 0.05, w: a.w * (0.94 - this.split), h: a.h * 0.93 } }; this.rect = { x: 0, y: 0, w: W, h: H };
  }
  point(x, y) { this.par.gx = x; this.par.gy = y; this.tower.point(x * 0.8, y * 0.6); }
  enter() { this.tower.zoom = null; this.focus = this.still ? this.goal : 1; }
  // look at the tower for a moment (seconds), or until told otherwise
  watch(sec) { this.goal = 1; this.until = sec === undefined ? Infinity : (this.now ?? 0) + sec; }
  rest() { this.goal = 0; this.until = 0; }
  // these rooms would go dark: they breathe until you decide
  show(ids) { this.preview = ids; if (!ids.length) this.tower.sort(); }
  update(dt, t) {
    const L = this.L; if (!L || !this.tower.ready) return; this.now = t; const T = this.tower, p = this.par; if (T.L !== this.TL) { T.L = this.TL; T.go(); } if (this.until !== Infinity && t > (this.until ?? 0)) this.goal = 0; this.focus = this.still ? this.goal : ease(this.focus, this.goal, dt, this.goal > this.focus ? 2.6 : 1.1);
    for (const id of this.preview) for (const R of T.tasks[id]?.rooms ?? []) { R.gainGoal = this.still ? 0.12 : 0.10 + 0.42 * (0.5 + 0.5 * Math.sin(t * 2.6)); } T.update(dt, t); p.x = ease(p.x, p.gx, dt, 3); p.y = ease(p.y, p.gy, dt, 3);
    this.pos.set(p.x * 0.10, 0.05 + p.y * 0.06, 2.6); shiftCamera(this.cam, this.pos, this.rect, L.stage, L.w, L.h, 0, 0.2, 30); let lit = 0, n = 0; for (const k of Object.values(T.tasks)) for (const R of k.rooms) { lit += R.level * R.gain; n++; } this.warm = ease(this.warm, n ? lit / n : 0, dt, 3); this.glow.intensity = 0.05 + 0.4 * this.warm; this.curtain.scale.x = 1 + (this.still ? 0 : 0.012 * Math.sin(t * 0.5) + 0.006 * Math.sin(t * 1.3)); this.u.t.value = this.still ? 7 : t; this.u.focus.value = clamp(this.focus); this.u.water.value = T.look.water;
  }
  draw(stage) {
    const r = stage.renderer, main = r.getRenderTarget(), res = stage.finish.u.res.value, L = this.L, pr = res.x / L.w, k = 0.66, w = Math.round(res.x * k), h = Math.round(res.y * k); if (!this.S || !this.tower.view) return;
    if (this.rt.width !== w || this.rt.height !== h) { this.rt.setSize(w, h); this.soft.setSize(w >> 2, h >> 2); this.small.material.uniforms.px.value.set(1 / w, 1 / h); } const o = this.open, s = this.s, st = L.stage, cx = st.x + st.w / 2, cy = st.y + st.h / 2, X = cx + o.x0 * s - 24, Y = L.h - (cy - o.y0 * s) - 24, B = [X, Y, (o.x1 - o.x0) * s + 48, (o.y1 - o.y0) * s + 48];
    this.rt.scissorTest = true; this.rt.scissor.set(Math.max(0, B[0] * pr * k), Math.max(0, B[1] * pr * k), B[2] * pr * k, B[3] * pr * k); this.u.res.value.copy(res); this.u.pane.value.set((B[0] + 24) * pr, (B[1] + 24) * pr, (B[2] - 48) * pr, (B[3] - 48) * pr); this.u.unit.value = 50 * pr;
    r.setRenderTarget(this.rt); r.clear(); this.tower.draw(stage); r.setRenderTarget(this.soft); this.small.render(r); r.setRenderTarget(main); r.render(this.S, this.cam);
  }
}
