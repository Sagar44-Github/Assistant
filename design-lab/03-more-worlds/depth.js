import { quad, ease, slots } from './quad.js';
// You are under water. The work is what lies between you and the air. Every finished task lets you rise.
export function depth(ctx) {
  const { THREE } = ctx, knots = slots(THREE, 6), deep = { value: 4 }, pitch = { value: 0.45 }, rope = { value: new THREE.Vector2(-0.5, 2.9) };
  const q = quad(ctx, { knots, deep, pitch, rope }, /* glsl */`
    uniform vec4 knots[6]; uniform float deep, pitch; uniform vec2 rope;
    const vec3 K = vec3(.36, .092, .082); const vec3 S = normalize(vec3(-.30, 1., .62));
    vec3 A(vec3 r, float y){ return vec3(.030, .265, .285)*exp(-K*max(y, 0.)*1.9)*mix(.05, 1., pow(.5 + .5*r.y, 2.4)); }
    vec2 slope(vec2 p){ vec2 g = vec2(0.); p += .35*vec2(noise(p*.9 + t*.2), noise(p*.9 - t*.17 + 5.)); float a = .062, f = 1.5; for(int i=0;i<9;i++){ float w = float(i)*2.4 + .6; vec2 v = vec2(cos(w), sin(w)); g += v*cos(dot(p, v)*f + t*(1.15 + .35*float(i)) + float(i)*1.7)*a*f; f *= 1.47; a *= .66; } return g; }
    vec3 above(vec3 r){ float y = max(r.y, 0.), s = max(dot(r, normalize(vec3(-.30, .20, 1.))), 0.); vec3 c = mix(vec3(1.,.80,.60), vec3(.42,.62,.72), smoothstep(0., .5, y)); c = mix(c, vec3(.16,.33,.47), smoothstep(.35, 1., y)); return c + vec3(1.,.75,.45)*(pow(s, 9.)*.45 + pow(s, 420.)*7.); }
    float shaft(vec2 p){ return smoothstep(.42, .80, noise(p*1.25 + t*.13)*.62 + noise(p*2.9 - t*.17 + 3.)*.38); }
    vec3 picture(vec2 fc, out float id){
      vec2 px = (fc*2. - res)/res.y; px.x -= side*(400./res.y); id = 0.; float cp = cos(pitch + look.y*.05), sp = sin(pitch + look.y*.05), yaw = look.x*.10; vec3 rd = normalize(vec3(px, 1.55)); rd = vec3(rd.x, rd.y*cp + rd.z*sp, rd.z*cp - rd.y*sp); rd.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw))*rd.xz; vec3 ro = vec3(0., -deep, 0.), c;
      float line = -deep + rd.y*.30 - .035*sin(rd.x*8. + t*1.4) - .02*sin(rd.x*17. - t*2.1);
      if(line > 0.){ // head above water
        if(rd.y > -.004) c = above(rd); else { float s = max(-deep, .02)/-rd.y; vec2 p = ro.xz + rd.xz*s; vec2 g = slope(p*.8)*1.1*exp(-s*.035); vec3 n = normalize(vec3(-g.x, 1., -g.y)); vec3 r = reflect(rd, n); r.y = abs(r.y); float f = .03 + .97*pow(1. - max(dot(-rd, n), 0.), 5.); c = mix(vec3(.012,.10,.115), above(r), clamp(f, 0., 1.)); c = mix(c, above(vec3(rd.x, 0., rd.z)), 1. - exp(-s*.012)); }
        c *= .82;
      } else {
        float y0 = max(deep, .02), s = rd.y > .012 ? y0/rd.y : 60.; c = A(rd, y0);
        if(s < 60.){ vec2 p = ro.xz + rd.xz*s; vec2 g = slope(p); g *= 1.25/(1. + s*.05); vec3 n = normalize(vec3(g.x, -1., g.y)); float ci = max(dot(-rd, n), 0.), k = 1. - 1.77*(1. - ci*ci); vec3 deepc = A(reflect(rd, n), y0)*1.2 + vec3(.0,.02,.022); vec3 up = vec3(0.); if(k > 0.){ vec3 rf = normalize(1.33*rd + (1.33*ci - sqrt(k))*n); up = vec3(.50,.78,.80)*1.05 + vec3(1.,.93,.78)*(pow(max(dot(rf, S), 0.), 40.)*5. + pow(max(dot(rf, S), 0.), 5.)*.8); } vec3 T = exp(-K*s*.95); vec3 sf = mix(deepc, up, smoothstep(0., .34, k)); c = mix(A(rd, y0), sf, T); }
        float m = min(s, 13.), j = hash(fc + fract(t)*77.), acc = 0.; vec3 g = vec3(0.); for(int i=0;i<24;i++){ float x = m*(float(i)+j)/24.; vec3 p = ro + rd*x; float y = -p.y; vec2 o = p.xz + S.xz/S.y*y; g += shaft(o)*exp(-K*(y*1.25 + x*.55)); } c += g*m/24.*vec3(.55,.92,.86)*(.055 + .16*pow(max(dot(rd, S), 0.), 3.));
        // the rope back to the surface, with a mark for every task
        vec2 L = rope, dxz = normalize(rd.xz); float along = dot(L - ro.xz, dxz)/length(rd.xz), off = dot(L - ro.xz, vec2(dxz.y, -dxz.x)), y = ro.y + rd.y*along, pix = along*1.6/res.y; if(along > 0. && along < s){ float w = .013, bright = 1.; for(int i=0;i<6;i++) if(knots[i].y > .01){ float h = .055; if(abs(y + knots[i].x) < h){ w = max(w, .034*knots[i].y); bright = 2.3; } } float a = smoothstep(w + pix, w - pix, abs(off)); float round_ = sqrt(max(0., 1. - off*off/(w*w))); vec3 lit = vec3(.70,.74,.66)*(.35 + .65*round_)*(.75 + .25*sin((y*70. + off*160.)))*bright*(exp(-K*max(-y, 0.)*1.5)*.62 + .02); vec3 T = exp(-K*along); c = mix(c, lit*T + A(rd, y0)*(1. - T), a*step(y, 0.)); }
        // dust that shows the movement
        for(int i=1;i<5;i++){ float z = float(i)*.75; vec2 g2 = rd.xy/rd.z*z*4. + vec2(sin(t*.1 + float(i))*.3, -deep*4. + t*.05*float(i)) + float(i)*7.3; vec2 f = fract(g2) - .5, o = vec2(hash(floor(g2)), hash(floor(g2) + 9.)) - .5; float r = length(f - o*.8); c += vec3(.5,.8,.75)*smoothstep(.028, .0, r)*.20*exp(-K.g*y0*2.)*step(.62, hash(floor(g2) + 3.)); }
        c = mix(c*1.6, c, smoothstep(0., .02, -line));
      }
      c *= mix(1., .40, smoothstep(3.4, 8., deep)); return film(c*mix(.62, .50, step(line, 0.)), fc, .30);
    }`, 0.75);
  const at = (x) => (x <= 0 ? -0.42 : 0.55 + 4.7 * Math.pow(x, 1.75)), marks = new Map(); let goal = 4, v = 0, size = [1, 1], order = []; const lay = q.layout;
  return Object.assign(q, {
    layout(w, h, foot, head) { lay(w, h, foot, head); size = [w, h]; },
    set(tasks, done, free) { order = tasks.map((t) => t.id); const open = tasks.filter((t) => !done.has(t.id)); let left = open.reduce((s, t) => s + t.min, 0); goal = at(left / free); for (const m of marks.values()) m.on = false; for (const t of open) { const a = at(left / free); left -= t.min; const b = Math.max(at(left / free), 0); marks.set(t.id, { ...(marks.get(t.id) ?? { y: (a + b) / 2, k: 0 }), y1: (a + b) / 2, on: true }); } },
    pick(p) { let best, near = 60; for (const l of this.labels()) { const r = Math.hypot((p.x - l.x) * size[0] / 2 - 40, (p.y - l.y) * size[1] / 2); if (l.show && r < near) { near = r; best = l.id; } } return best; },
    labels() { const out = []; const c = Math.cos(pitch.value + q.u.look.value.y * 0.05), s = Math.sin(pitch.value + q.u.look.value.y * 0.05), yaw = q.u.look.value.x * 0.1; for (const [id, m] of marks) { const X = rope.value.x * Math.cos(yaw) - rope.value.y * Math.sin(yaw), Z = rope.value.x * Math.sin(yaw) + rope.value.y * Math.cos(yaw), Y = deep.value - m.y, zc = Z * c + Y * s, yc = Y * c - Z * s, y = (yc / zc) * 1.55, x = ((X / zc) * 1.55 * size[1] + (size[0] >= 900 ? 400 : 0)) / size[0]; out.push({ id, x: x + 28 / size[0], y, show: m.on && m.k > 0.5 && y < 0.72 && y > -0.36 && deep.value > 0.3 }); } return out; },
    update(dt, t, look) {
      q.u.t.value = t; q.u.look.value.set(look.x, look.y); v += ((goal - deep.value) * 3.2 - v * 3.0) * dt; deep.value += v * dt; pitch.value = ease(pitch.value, deep.value < 0.1 ? 0.02 : 0.47, dt, 1.5); rope.value.y = 2.5 + Math.max(deep.value, 0) * 0.12;
      let i = 0; for (const [id, m] of marks) { m.y = ease(m.y, m.y1, dt, 2); m.k = ease(m.k, m.on ? 1 : 0, dt, 5); if (!m.on && m.k < 0.02) { marks.delete(id); continue; } if (i < 6) knots.value[i++].set(m.y, m.k, 0, 0); } for (; i < 6; i++) knots.value[i].set(0, 0, 0, 0);
    },
  });
}
