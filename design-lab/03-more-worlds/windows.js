import { quad, ease } from './quad.js';
// A tower at night. Sixty windows are your free time, five minutes each. Work keeps the light on.
// The floors above belong to the night. If light burns there, the day is too full.
export function windows(ctx) {
  const { THREE } = ctx, COLS = 6, DAY = 10, ROWS = 14, N = COLS * ROWS, data = new Float32Array(N * 4), tex = new THREE.DataTexture(data, COLS, ROWS, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; const lit = { value: tex }, frame = { value: new THREE.Vector4(10, 0.3, 0.85, 0) };
  const q = quad(ctx, { lit, frame }, /* glsl */`
    uniform sampler2D lit; uniform vec4 frame; const vec2 C = vec2(1.12, .98); const float HALF = 3.36;
    vec4 room(vec2 c){ if(c.x < 0. || c.x > 5. || c.y < 0. || c.y > 13.) return vec4(0.); return texture2D(lit, (c + .5)/vec2(6., 14.)); }
    vec3 tint(float k){ return k < .5 ? vec3(1.,.60,.27) : k < 1.5 ? vec3(.80,.90,1.) : k < 2.5 ? vec3(1.,.74,.44) : k < 3.5 ? vec3(1.,.50,.20) : vec3(1.,.86,.66); }
    vec3 dusk(vec3 r){ float y = clamp(r.y*1.6 + .12, 0., 1.); return mix(vec3(.052,.060,.078), vec3(.012,.018,.032), y)*(1. + .5*fbm(r.xy*vec2(2.2, 5.) + t*.01)); }
    // what you see through the glass
    vec3 inside(vec3 p, vec3 r, vec2 c, vec4 s){
      float a = hash(c + 1.7), b2 = hash(c + 8.3), e = hash(c + 21.1); vec3 lo = vec3(-.55, -.47, -2.1), hi = vec3(.55, .47, -.26); vec3 k = max((lo - p)/r, (hi - p)/r); float m = min(min(k.x, k.y), k.z); vec3 h = p + r*m; vec3 lamp = vec3(mix(-.3, .3, a), .30, -1.15), L = lamp - h; float fall = 1./(1. + dot(L, L)*2.6); vec3 col;
      if(m == k.z){ vec2 g = h.xy - vec2(mix(-.2, .2, e), .10); float pic = step(max(abs(g.x)*1.0, abs(g.y)*1.35), .15)*step(.35, a); float shelf = step(.62, b2)*step(abs(h.x - .2), .28)*step(.72, fract(h.y*7.))*.5; col = vec3(.80,.76,.70)*(1. - .75*pic - shelf); } else if(m == k.y) col = r.y > 0. ? vec3(.85) : vec3(.34,.24,.17); else col = vec3(.74,.70,.65)*(.9 + .1*step(.5, fract(h.z*3.)));
      col *= fall*1.9; float zd = (lamp.z - p.z)/r.z; vec2 lp = (p + r*zd).xy - lamp.xy; if(zd < m) col += vec3(2.8)*smoothstep(.085, .055, length(lp*vec2(1., 1.5))) + .30*exp(-dot(lp, lp)*22.);
      float zt = (-1.45 - p.z)/r.z; vec2 f = (p + r*zt).xy; if(zt > 0.){ float desk = step(f.y, -.20)*step(-.23, f.y)*step(abs(f.x - .08), .38) + step(f.y, -.2)*(step(abs(f.x + .27), .012) + step(abs(f.x - .43), .012)); float man = step(.70, e)*max(smoothstep(.062, .052, length((f - vec2(.1 + .02*sin(t*.3 + a*9.), .035))*vec2(1.,.86))), smoothstep(.15, .14, length((f - vec2(.1, -.19))*vec2(1., .72)))*step(-.23, f.y)); col = mix(col, vec3(.030,.024,.022), clamp(desk + man, 0., 1.)); }
      float zc = (-.32 - p.z)/r.z; vec2 g = (p + r*zc).xy; float open = mix(.14, .52, b2), fold = .62 + .38*sin(g.x*70. + sin(g.y*3. + a*9.)*1.5); if(abs(g.x) > open) col = mix(col, vec3(.88,.76,.60)*fold*.62, .86); if(e < .16) col = mix(col, vec3(.9,.86,.8)*.50, step(.12, fract(g.y*17.))*step(-.05, g.y - (a - .5)*.3));
      return col*tint(s.y)*s.x;
    }
    vec3 facade(vec3 p, vec3 r, out float who){
      who = 0.; vec2 q = vec2(p.x + HALF, p.y)/C, c = floor(q); vec2 f = (fract(q) - .5)*C; vec4 s = room(c); vec2 w = vec2(.445, .345); float day = c.y > 9.5 ? .55 : 1.; vec3 amb = vec3(.030,.037,.052);
      vec3 spill = vec3(0.); for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){ vec2 o = vec2(float(i), float(j)); vec4 k = room(c + o); vec2 e = max(abs(f - o*C) - w, 0.); spill += tint(k.y)*k.x*exp(-length(e)*7.); }
      if(abs(f.x) < w.x && abs(f.y) < w.y){ who = s.z; vec3 lp = vec3(f, 0.); vec3 k = (sign(r)*vec3(w, 0.) - lp)/r; float side_ = min(k.x, k.y), back = -.24/r.z; if(side_ < back){ vec3 h = lp + r*side_; return vec3(.32,.33,.35)*(amb*.7 + tint(s.y)*s.x*.62*smoothstep(0., .24, -h.z)); }
        vec3 h = lp + r*back; float bar = step(abs(h.x - mix(-.13, .13, step(.5, hash(c + 3.)))), .016) + step(w.x - .028, abs(h.x)) + step(w.y - .026, abs(h.y)); if(bar > .5) return vec3(.020,.022,.026) + tint(s.y)*s.x*.035; vec3 col = inside(h, r, c, s) + vec3(.010,.011,.014); float fr = .05 + .5*pow(1. - abs(r.z), 3.); return col + dusk(vec3(r.x, abs(r.y) + .15, -r.z))*fr*2.4; }
      float seam = min(abs(fract(q.y) - .985)*C.y, abs(fract(q.x) - .5 + .5*step(0., f.x) - .5*step(f.x, 0.))*9.); float tex = .70 + .38*fbm(p.xy*vec2(3., 1.1)) + .12*noise(p.xy*38.), drip = .82 + .3*noise(vec2(p.x*9., p.y*.5)); vec3 con = vec3(.33,.335,.345)*tex*drip*mix(.55, 1., smoothstep(0., .02, seam)); float sill = smoothstep(.05, .0, abs(f.y + w.y + .035))*step(abs(f.x), w.x + .05); return con*(amb*(1. + sill*1.6) + spill*(.050 + .10*sill));
    }
    vec3 picture(vec2 fc, out float id){
      vec2 px = (fc*2. - res)/res.y; px.x -= side*(400./res.y); id = 0.; float low = frame.y*2. - 1., hi = frame.z*2. - 1., focal = 2.6, dist = frame.x*C.y*focal/(hi - low); float yaw = .20 + look.x*.07; vec3 rd = normalize(vec3(px.x, px.y - low, -focal)); rd.xz = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw))*rd.xz; vec3 ro = vec3(sin(yaw)*dist, 0., cos(yaw)*dist); ro.y = .02; vec3 c = dusk(rd);
      // other buildings, far away
      { vec2 g = vec2(rd.x/-rd.z, rd.y/-rd.z)*26. + 40.; float col = floor(g.x/2.6), top = 41. + hash(vec2(col, 2.))*7.; if(g.y < top){ vec2 k = vec2(fract(g.x/2.6)*17., g.y*5.2); c = vec3(.018,.021,.029); float on = step(.93, hash(floor(k) + col*13.))*step(.25, fract(k.x))*step(.35, fract(k.y)); c += on*vec3(.30,.19,.09)*.55; } }
      float s = -ro.z/rd.z, g = -.02 - ro.y; float gs = rd.y < 0. ? (-.02 - ro.y)/rd.y : 1e5; vec3 p = ro + rd*s; float who = 0.;
      if(gs < s){ vec3 h = ro + rd*gs; float wet = fbm(h.xz*vec2(1.3, .8)); vec3 r = normalize(vec3(rd.x + (noise(h.xz*vec2(5., 11.)) - .5)*.014, -rd.y + (noise(h.xz*vec2(3., 14.)) - .5)*.016, rd.z)); float k = -h.z/r.z; vec3 f = h + r*k; vec3 col = vec3(.010,.012,.016); if(abs(f.x) < HALF){ vec2 q = vec2(f.x + HALF, f.y)/C; vec3 e = vec3(0.); for(int j=-3;j<=3;j++){ vec2 o = q + vec2(0., float(j)*.16*(1. + abs(h.z)*.5)); vec4 z = room(floor(o)); vec2 l = abs(fract(o) - .5); e += tint(z.y)*z.x*smoothstep(.47, .27, l.x)*smoothstep(.42, .30, l.y)*.24; } col += e*(.16 + .62*smoothstep(.35, .65, wet)); } c = col; }
      else if(abs(p.x) < HALF + .16 && p.y < 14.*C.y + .35){ if(abs(p.x) > HALF || p.y > 14.*C.y) c = vec3(.012,.014,.019)*(.7 + .6*fbm(p.xy*2.)); else c = facade(p, rd, who); id = who; }
      else { float e = (sign(rd.x)*0. - HALF - .16 - ro.x)/rd.x; vec3 h = ro + rd*e; if(e > s && h.z > -6. && h.y < 14.*C.y + .35 && h.y > 0.) c = vec3(.010,.012,.016); }
      // damp air around the light
      if(s > 0.){ vec2 q = vec2(p.x + HALF, p.y)/C, b = floor(q); vec3 a = vec3(0.); for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++){ vec2 o = b + vec2(float(i), float(j)); vec4 k = room(o); vec2 e = (q - o - .5)*C; a += tint(k.y)*k.x*exp(-dot(e, e)*.75); } c += a*.0085; }
      return film(c*1.55, fc, .24);
    }`, 0.85);
  // which task sits in which window
  const own = Array(N).fill(null), glow = new Float32Array(N), when = new Float32Array(N), off = new Float32Array(N).fill(1e9), kind = new Float32Array(N); let order = [], rows = DAY, now = 0;
  const rnd = (i) => { const x = Math.sin(i * 91.7) * 4375.5; return x - Math.floor(x); };
  return Object.assign(q, {
    set(tasks, done) {
      order = tasks.map((t) => t.id); const open = tasks.filter((t) => !done.has(t.id)); const free = () => own.findIndex((o) => !o);
      for (let i = 0; i < N; i++) if (own[i] && !open.some((t) => t.id === own[i])) { own[i] = null; when[i] = off[i] = now + rnd(i) * 0.9; }
      open.forEach((t) => { let need = Math.round(t.min / 5) - own.filter((o) => o === t.id).length; while (need-- > 0) { const i = free(); if (i < 0) break; own[i] = t.id; when[i] = now + 0.15 + rnd(i + 5) * 1.1; } });
      // light that burns in the night floors moves down as soon as there is room
      for (let i = N - 1; i >= COLS * DAY; i--) if (own[i]) { const j = free(); if (j >= 0 && j < COLS * DAY) { own[j] = own[i]; own[i] = null; when[i] = off[i] = now + 1.1 + rnd(i) * 0.7; when[j] = when[i] + 0.15; } }
      rows = own.some((o, i) => o && i >= COLS * DAY) ? ROWS : DAY + 0.8;
    },
    pick(p) { return order[q.probe(p) - 1]; },
    update(dt, t, look) {
      now += dt; q.u.t.value = t; q.u.look.value.set(look.x, look.y); frame.value.set(ease(frame.value.x, rows, dt, 1.2), q.u.foot.value + 0.075, q.u.head.value - 0.02, 0);
      for (let i = 0; i < N; i++) { const o = own[i], k = order.indexOf(o), late = i >= COLS * DAY; if (now >= when[i]) { if (o) kind[i] = late ? 3 : k; const goal = o ? (k === order.findIndex((id) => own.includes(id)) ? 1.25 : 0.92) * (0.30 + rnd(i + 40) * 0.24) : 0; off[i] = 1e9; glow[i] = Math.abs(goal - glow[i]) < 0.01 ? goal : ease(glow[i], goal, dt, o ? 9 : 16); } else if (now >= off[i]) glow[i] = ease(glow[i], 0, dt, 16); data[i * 4] = glow[i]; data[i * 4 + 1] = kind[i]; data[i * 4 + 2] = o ? k + 1 : 0; data[i * 4 + 3] = 1; }
      tex.needsUpdate = true;
    },
  });
}
