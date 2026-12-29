import { THREE, ease } from './kit.js';
// The month. One stone front, every window is a day. It is drawn straight onto the windows of the page, so light and number always belong together.
const N = 42;
export class Month {
  constructor() {
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.look = { expo: 1.12, bloom: 0.34, water: -1 }; this.par = { x: 0, y: 0, gx: 0, gy: 0 }; this.on = new Float32Array(N); this.goal = new Float32Array(N); this.wait = new Float32Array(N); this.key = null;
    this.u = { res: { value: new THREE.Vector2() }, grid: { value: new THREE.Vector4(0, 0, 40, 50) }, gap: { value: new THREE.Vector2(6, 6) }, win: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, more: { value: Array.from({ length: N }, () => new THREE.Vector2()) }, eye: { value: new THREE.Vector2() }, t: { value: 0 }, rows: { value: 5 }, foot: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: /* glsl */`
      varying vec2 v; uniform vec2 res, gap, eye; uniform vec4 grid, win[${N}]; uniform vec2 more[${N}]; uniform float t, rows, foot;
      float h(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ return ns(p)*.5 + ns(p*2.1 + 7.)*.27 + ns(p*4.3 + 3.)*.15 + ns(p*9. + 1.)*.08; }
      // looking into a lit room: back wall, floor, ceiling, shelf, lamp, sometimes somebody
      vec3 room(vec2 a, vec2 S, vec3 d, float s, float who, float hot){ float D = 3.2, tz = D/-d.z, tx = d.x > 0. ? (S.x - a.x)/d.x : a.x/max(-d.x, 1e-4), ty = d.y > 0. ? (S.y - a.y)/d.y : a.y/max(-d.y, 1e-4), T = min(tz, min(tx, ty)); vec3 p = vec3(a, 0.) + d*T, lamp = mix(mix(vec3(1., .60, .28), vec3(1., .80, .56), s), vec3(1., .36, .17), hot), m = mix(vec3(.50,.40,.31), vec3(.38,.42,.42), step(.7, s)*.7);
        if(T == ty) m = d.y > 0. ? vec3(.5,.47,.43) : vec3(.23,.15,.10); else if(T == tz){ vec2 b = p.xy; if(step(.35, s)*step(.10, b.x)*step(b.x, S.x*(.5 + .4*s))*step(b.y, 1.9) > .5){ float row = floor(b.y/.33), bk = h(vec2(floor(b.x*21.), row + s*40.)); m = mix(vec3(.30,.12,.07), mix(vec3(.12,.17,.20), vec3(.42,.34,.22), h(vec2(bk, 3.))), step(.3, bk))*(fract(b.y/.33) > .12 + .15*bk ? 1. : .25); } }
        vec3 L = vec3(S.x*.5, S.y - .45, -1.4) - p; vec3 o = m*lamp*(1.3/(.35 + dot(L, L)*.7))*1.6 + m*lamp*.08; vec2 bl = a + d.xy*(1.4/-d.z) - vec2(S.x*.5, S.y - .40); o += lamp*2.6*smoothstep(.12, .05, length(bl*vec2(1., 1.5)));
        if(who > .5){ vec2 b = a + d.xy*(.9/-d.z); b.x -= S.x*(.36 + .3*s) + .03*sin(t*.5 + s*30.); float head = length((b - vec2(0., 1.56))*vec2(1.15, 1.)) - .115, neck = max(abs(b.x) - .05, abs(b.y - 1.41) - .08), sho = length(vec2(max(abs(b.x) - .12, 0.), b.y - 1.24)) - .11, body = max(abs(b.x) - mix(.17, .22, smoothstep(.8, 1.25, b.y)), abs(b.y - .6) - .66), e = min(min(head, neck), min(sho, body)); o *= mix(.06, 1., smoothstep(-.01, .02, e)); } return o; }
      void main(){
        vec2 p = vec2(v.x, 1. - v.y)*res, C = grid.zw + gap, g = (p - grid.xy)/C; float U = grid.z/1.34; vec2 m = p/U; // metres
        // stone, laid in courses
        float ch = .42, cy = m.y/ch, row = floor(cy), cx = m.x/1.05 + .5*mod(row, 2.) + .13*h(vec2(row, 1.)); vec2 f = vec2(fract(cx)*1.05, fract(cy)*ch); float edge = min(min(f.x, 1.05 - f.x), min(f.y, ch - f.y)), tone = h(vec2(floor(cx), row)), grit = fbm(m*vec2(7., 9.)), big = fbm(m*.42 + 3.);
        vec3 stone = mix(vec3(.40,.365,.32), vec3(.52,.48,.42), tone*.55 + big*.45)*(.62 + .62*grit)*mix(.32, 1., smoothstep(.0, .022, edge)); float lipT = smoothstep(.05, .02, f.y)*.35;
        float up = (foot - p.y)/res.y; vec3 light = vec3(.030,.038,.055)*(1. + lipT) + vec3(.36,.19,.085)*exp(-max(up, 0.)*3.4)*.62; vec3 spill = vec3(0.), col;
        vec2 id = floor(g); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 q = id + vec2(i, j); if(q.x < 0. || q.x > 6. || q.y < 0. || q.y >= rows) continue; int k = int(q.x + q.y*7. + .5); vec4 w = win[k]; if(w.w < .5 || w.x < .004) continue; vec2 c0 = grid.xy + q*C, c1 = c0 + grid.zw, d = max(max(c0 - p, p - c1), 0.)/U; float below = smoothstep(-.1, .3, (p.y - c1.y)/U); spill += mix(vec3(1.,.60,.29), vec3(1.,.34,.15), more[k].y)*w.x*exp(-length(d*vec2(1., .85))*(7. - 2.6*below))*.34; }
        col = stone*(light + spill); bool inG = g.x >= 0. && g.x < 7. && g.y >= 0. && g.y < rows; vec2 a = (p - grid.xy - id*C)/U, S = grid.zw/U; int k = inG ? int(id.x + id.y*7. + .5) : 0; vec4 w = inG ? win[k] : vec4(0.);
        if(inG && w.w > .5){ vec2 o = a - S*.5, dd = abs(o) - S*.5; float dist = max(dd.x, dd.y);
          if(dist < 0.){ float s = h(vec2(w.z, 3.7)), rev = .085; vec2 e = eye*.05; vec2 lo = vec2(rev + max(e.x, 0.), rev*.9), hi = S - vec2(rev - min(e.x, 0.), rev*.45);
            if(a.x > lo.x && a.x < hi.x && a.y > lo.y && a.y < hi.y){ vec2 G = hi - lo, b = vec2(a.x - lo.x, hi.y - a.y); vec3 dir = normalize(vec3((vec2(p.x, -p.y) - vec2(res.x*.5, -res.y*.45))/res.y*1.25 + eye*vec2(.35, .2), -1.6)); float past = more[k].x; vec3 r = vec3(.010,.014,.024)*(.6 + .8*ns(m*.7 + 3.)) + vec3(.02,.026,.04)*smoothstep(G.y*.4, G.y, b.y)*(.5 + .5*ns(m*2.));
              if(w.x > .004) r += room(b + vec2(0., .35), vec2(G.x, G.y + .35), dir, s, step(.5, w.y), more[k].y)*w.x; float cur = step(.55, h(vec2(s, 2.)))*step(b.x, G.x*.2) + step(.62, h(vec2(s, 5.)))*step(G.x*.82, b.x); if(cur > .5) r = r*.2 + vec3(.55,.40,.27)*w.x*.20*(.7 + .3*sin(b.x*46.));
              if(past > .5){ float sl = fract(b.y*13.); r = vec3(.060,.058,.055)*(.35 + .65*smoothstep(.0, .5, sl)*smoothstep(1., .8, sl))*(.7 + .5*up); }
              float bar = min(abs(b.x - G.x*.5), abs(b.y - G.y*.66)); r = mix(vec3(.16,.14,.12)*(light*2. + spill*.7 + .04*w.x), r, smoothstep(.016, .024, bar)); r *= mix(.35, 1., smoothstep(0., .05, min(b.x, min(G.x - b.x, G.y - b.y)))); col = r; }
            else { float side = a.x < lo.x ? 1. : a.x > hi.x ? .75 : a.y > hi.y ? 1.35 : .55; col = vec3(.52,.47,.40)*(.7 + .5*grit)*(light*.9 + vec3(1.,.62,.32)*w.x*.42*side); } }
          else if(dist < .055) col = vec3(.60,.55,.47)*(.75 + .45*grit)*(light*1.5 + spill*1.25); 
          if(w.y > 1.5){ vec2 q = o - vec2(0., -S.y*.5 + .02); float l = length(q*vec2(1., 1.2)); col += vec3(2.6,.32,.14)*smoothstep(.055, .035, l) + vec3(.9,.10,.04)*exp(-l*9.)*.5; } }
        // the sill of every row catches the light from its windows
        float yy = (p.y - grid.y)/C.y, sy = fract(yy)*C.y - grid.w; if(yy > 0. && yy < rows && sy > 1. && sy < gap.y*.55 && p.x > grid.x - 8. && p.x < grid.x + C.x*7. - gap.x + 8.) col = vec3(.60,.55,.47)*(.7 + .5*grit)*(light*1.7 + spill*1.7);
        gl_FragColor = vec4(col, 1.); }` });
    this.scene = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); q.frustumCulled = false; this.scene.add(q);
  }
  layout(L) { this.L = L; this.hang(); }
  show(p) { this.p = p; this.read = p.read; this.hang(); }
  hang() { if (!this.L || !this.p) return; const at = this.p.read(); if (at[0]?.w) this.set(at.map((r, i) => ({ ...r, ...this.p.days[i] })), this.p.month, this.p); }
  point(x, y) { this.par.gx = x; this.par.gy = y; }
  // list: where the windows of the page are, and how full each day is
  set(list, key, { pad }) {
    if (!list.length) return; const a = list[0], col = pad % 7, r = list.find((q) => q.y === a.y && q.x > a.x), b = list.find((q) => q.y > a.y + 4), gx = r ? r.x - a.x - a.w : 6, gy = b ? b.y - a.y - a.h : 6; this.u.grid.value.set(a.x - col * (a.w + gx), a.y, a.w, a.h); this.u.gap.value.set(gx, gy); this.u.rows.value = Math.ceil((pad + list.length) / 7); const fresh = this.key !== key; this.key = key; this.u.foot.value = this.L.wide ? this.L.h : this.L.stage.y + this.L.stage.h;
    this.goal.fill(0); this.u.win.value.forEach((w) => w.set(0, 0, 0, 0)); list.forEach((d, i) => { const k = pad + i; this.goal[k] = d.past ? 0 : d.load ? 0.20 + 0.80 * Math.min(1.1, d.load) : d.ev ? 0.12 : 0; if (fresh) { this.on[k] = 0; this.wait[k] = this.still ? 0 : 0.03 * ((k % 7) + ((k / 7) | 0) * 2); } this.u.win.value[k].set(0, d.ev, d.seed, 1); this.u.more.value[k].set(d.past ? 1 : 0, d.over ? 1 : 0); });
  }
  update(dt, t) { const L = this.L, p = this.par; if (!L) return; p.x = ease(p.x, p.gx, dt, 3); p.y = ease(p.y, p.gy, dt, 3); this.u.res.value.set(L.w, L.h); this.u.eye.value.set(p.x, p.y); this.u.t.value = this.still ? 0 : t; for (let k = 0; k < N; k++) { if (this.wait[k] > 0) this.wait[k] -= dt; else this.on[k] = this.still ? this.goal[k] : ease(this.on[k], this.goal[k], dt, 6); this.u.win.value[k].x = this.on[k]; } }
  draw(stage) { stage.renderer.render(this.scene, this.cam); }
}
