import { quad, ease, slots } from './quad.js';
// The day ahead as a desert. Every task is a dune: how high is the work, how near is the deadline.
export function dunes(ctx) {
  const { THREE } = ctx, d = slots(THREE, 5), storm = { value: 0 }, high = { value: 3.3 };
  const q = quad(ctx, { d, storm, high }, /* glsl */`
    uniform vec4 d[5]; uniform float storm, high;
    const vec3 S = normalize(vec3(.90, .215, .34));
    float crest(float x, float i, float z){ return z + sin(x*.31 + i*2.1)*1.0 + sin(x*.83 + i*4.3)*.26 + x*(mod(i, 2.) < .5 ? .42 : -.50); }
    float tall(float x, float i, float a){ return a*(.80 + .20*cos(x*.30 + i*2.6 + .4)); }
    float H(vec2 p){ float h = .16*noise(p*.4) + .10*noise(p*.9 + 4.); for(int k=0;k<5;k++){ float a = d[k].y; if(a < .004) continue; float i = float(k), u = p.y - crest(p.x, i, d[k].x), w = (u < 0. ? 3.6 : 1.5)*(.55 + .42*a); float e = clamp(1. - abs(u)/w, 0., 1.); h += tall(p.x, i, a)*pow(e, u < 0. ? 1.5 : 1.15); } return h; }
    vec3 sky(vec3 r){ float y = max(r.y, 0.), s = max(dot(r, S), 0.); vec3 c = mix(vec3(.86,.47,.25), vec3(.20,.29,.38), smoothstep(0., .36, y)); c = mix(c, vec3(.05,.10,.17), smoothstep(.2, .8, y)); c += vec3(1.,.55,.25)*pow(s, 5.)*.35; return mix(c, vec3(.50,.27,.13)*(.75 + .4*s), storm*.88); }
    vec3 picture(vec2 fc, out float id){
      vec2 px = (fc*2. - res)/res.y; px.x -= side*(400./res.y); px.y -= mix(.26, .1, side) + (foot - .26)*1.1; vec3 ro = vec3(look.x*.5, high + look.y*.15, 0.), rd = normalize(vec3(px, 1.55));
      float x = .2, last = 0.; bool hit = false; for(int i=0;i<150;i++){ vec3 p = ro + rd*x; float g = p.y - H(p.xz); if(g < .002*x){ hit = true; break; } if(x > 70.) break; last = x; x += max(g*.55, .003 + x*.0011); }
      if(hit){ float a = last, b = x; for(int i=0;i<5;i++){ float m = (a+b)*.5; vec3 p = ro + rd*m; if(p.y < H(p.xz)) b = m; else a = m; } x = b; }
      vec3 haze = mix(vec3(.80,.52,.36), vec3(1.,.66,.40), pow(max(dot(rd, S), 0.), 3.)); haze = mix(haze, vec3(.46,.24,.11), storm*.85); vec3 c = sky(rd); id = 0.;
      if(hit){
        vec3 p = ro + rd*x; float e = .006 + x*.0022; vec3 n = normalize(vec3(H(p.xz - vec2(e,0)) - H(p.xz + vec2(e,0)), 2.*e, H(p.xz - vec2(0,e)) - H(p.xz + vec2(0,e))));
        float best = 1e3; for(int k=0;k<5;k++) if(d[k].y > .05){ float u = p.z - crest(p.x, float(k), d[k].x); float r = abs(u + 1.); if(u < .1 && u > -3.8 && r < best){ best = r; id = float(k) + 1.; } }
        // wind ripples
        float fade = exp(-x*.13); vec2 w = p.xz + vec2(noise(p.xz*1.3), noise(p.xz*1.3 + 9.))*.55; float a = w.x*15. + w.y*30.; n = normalize(n + vec3(cos(a)*.15, 0., cos(a)*.27)*fade*smoothstep(.75, .97, n.y + .06) + (vec3(hash(floor(p.xz*260.)), 0., hash(floor(p.zx*260.))) - .5)*.10*fade);
        float sh = 1., s = .05; for(int i=0;i<22;i++){ vec3 k = p + S*s; float g = k.y - H(k.xz); sh = min(sh, 9.*g/s + .5); if(sh < .0 || k.y > 7.) break; s += clamp(g, .05, .8); } sh = smoothstep(0., 1., clamp(sh, 0., 1.));
        vec3 sand = mix(vec3(.60,.34,.17), vec3(.72,.45,.25), noise(p.xz*.7)); float l = max(dot(n, S), 0.);
        c = sand*(vec3(1.,.58,.28)*l*sh*4.6*(1.-storm*.72) + vec3(.10,.17,.27)*(.35 + .65*n.y)*(1. - storm*.4) + vec3(.42,.22,.10)*max(-n.x*.5 + .3, 0.)*.35);
        c += vec3(1.,.6,.3)*pow(max(dot(reflect(rd, n), S), 0.), 14.)*sh*.10; float f = 1. - exp(-pow(x*(.028 + storm*.022), 1.25)); c = mix(c, haze, f);
      }
      // sand in the wind, strongest where a dune is being blown away
      float m = min(x, 45.), dust = 0., j = hash(fc + fract(t)*91.); for(int i=0;i<16;i++){ float s = m*(float(i)+j)/16.; vec3 p = ro + rd*s; for(int k=0;k<5;k++){ if(d[k].w < .01) continue; float u = p.z - crest(p.x, float(k), d[k].x), a = tall(p.x, float(k), d[k].w); float v = exp(-(u-.5)*(u-.5)*.5)*smoothstep(-.3, a*.9, p.y)*exp(-max(p.y - a, 0.)*2.6); dust += v*(.05*smoothstep(.2,.6,d[k].y) + d[k].z*1.5)*smoothstep(.35, .85, noise(vec2(p.x*.9 + t*2.6, p.y*3.2 - t*.25 + p.z)) + .3*d[k].z)*m/16.; } } c = mix(c, haze*1.12, 1. - exp(-dust*.85));
      float air = storm*(.15 + .8*fbm(vec2(px.x*1.6 + t*.5, px.y*4.)))*.42; c = mix(c, haze*.8, air);
      return film(c*mix(.40, .52, storm), fc, .16);
    }`, 0.7);
  const state = new Map(); let order = [], stormGoal = 0;
  const Z = [7.6, 12, 18, 25.5, 34];
  return Object.assign(q, {
    set(tasks, done, free) { order = tasks.map((t) => t.id); const sum = tasks.reduce((s, t) => s + (done.has(t.id) ? 0 : t.min), 0); stormGoal = sum > free ? 1 : 0; tasks.forEach((t, i) => { const s = state.get(t.id) ?? { a: 0, plume: 0, full: 0 }; s.i = i; s.z = Z[i]; s.size = (0.75 + t.min / 62) * Math.pow(Z[i] / 6.2, 0.62); s.on = !done.has(t.id); state.set(t.id, s); }); for (const [id, s] of state) if (!order.includes(id)) s.on = false; },
    pick(p) { return order[q.probe(p) - 1]; },
    update(dt, t, look) {
      q.u.t.value = t; q.u.look.value.set(look.x, look.y); storm.value = ease(storm.value, stormGoal, dt, 1.1); high.value = 3.3 + storm.value * 1.15;
      for (const s of state.values()) { const goal = s.on ? s.size * (1 + stormGoal * (0.1 + s.i * 0.14)) : 0; if (s.on) { s.a = ease(s.a, goal, dt, 1.7); s.full = s.a; s.plume = ease(s.plume, 0, dt, 2); } else if (s.a > 0) { s.a = Math.max(0, s.a - dt * (0.5 + s.full * 0.55)); s.plume = ease(s.plume, s.a > 0.15 ? 1 : 0, dt, 4); if (s.a === 0) s.full = ease(s.full, 0, dt, 1.2); } else { s.plume = ease(s.plume, 0, dt, 1.4); if (s.plume < 0.02) s.full = 0; } d.value[s.i].set(s.z, s.a, s.plume, s.full); }
      const used = new Set([...state.values()].map((s) => s.i)); d.value.forEach((v, i) => { if (!used.has(i)) v.set(50, 0, 0, 0); });
    },
  });
}
