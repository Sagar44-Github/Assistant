// A concrete hall. The opening at its end is your free time. Every task is a slab standing in it.
// What the slabs leave open is the light you still have. All drawn in one shader, without models.
export function light({ THREE, renderer }) {
  const W = 2.2, D = 10.5, HT = 4.6, MAX = 6, FOCAL = 1.66;
  const u = { res: { value: new THREE.Vector2() }, t: { value: 0 }, cam: { value: new THREE.Vector3(0, 1.5, 0) }, shift: { value: new THREE.Vector2() }, s: { value: Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, -1, 0)) }, open: { value: 0.2 }, heat: { value: 0 }, focal: { value: FOCAL }, foot: { value: 0.3 } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: /* glsl */`
    uniform vec2 res, shift; uniform float t, open, heat, focal, foot; uniform vec3 cam; uniform vec4 s[${MAX}];
    const float W = ${W.toFixed(2)}, D = ${D.toFixed(2)}, H = ${HT.toFixed(2)}, TOP = 5.9;
    const vec3 L = normalize(vec3(.42, .74, -1.));
    float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float a = .5, r = 0.; for(int i=0;i<4;i++){ r += a*noise(p); p = p*2.03 + 7.1; a *= .5; } return r; }
    float band(float x, float a, float b, float k){ return smoothstep(a-k, a+k, x) - smoothstep(b-k, b+k, x); }
    float gap(vec2 q, float k){ float v = band(q.x, -W, W, k)*(1.-smoothstep(H-k, H+k, q.y)); for(int i=0;i<${MAX};i++){ if(s[i].z < 0.) continue; v *= 1. - band(q.x, s[i].x, s[i].y, k)*(1.-smoothstep(s[i].z-k, s[i].z+k, q.y)); } return v; }
    float sun(vec3 p){ float k = (-D-p.z)/L.z; vec3 q = p + L*k; return q.y < 0. ? 0. : gap(q.xy, .008 + k*.011); }
    float air(vec3 p){ float k = (-D-p.z)/L.z; vec3 q = p + L*k; return q.y < 0. ? 0. : gap(q.xy, .045 + k*.016); }
    vec3 sunCol(){ return mix(vec3(1., .77, .50), vec3(1., .30, .09), heat); }
    vec3 sky(vec3 d){ float h = clamp(d.y*1.7 + .04, 0., 1.); vec3 c = mix(vec3(1., .84, .64), vec3(.50, .62, .74), pow(h, .62)); c += vec3(1., .72, .42)*pow(max(dot(d, normalize(vec3(.2, .13, -1.))), 0.), 26.)*1.3; return mix(c, vec3(1., .34, .1), heat)*1.5; }
    // soft light coming in through what is left of the opening
    float fill(vec3 p, vec3 n){ float r = 0.; for(int i=0;i<6;i++) for(int j=0;j<2;j++){ vec3 q = vec3((float(i)+.5)/6.*2.*W-W, j==0 ? 1.1 : 3.3, -D); float g = gap(q.xy, .3); vec3 v = q-p; float d2 = dot(v,v); r += g*max(dot(n, v)/sqrt(d2), 0.)*max(-v.z/sqrt(d2), 0.)/(d2+1.2); } return r; }
    float wall(vec2 q, vec2 size){ vec2 c = q/size, f = fract(c); vec2 e = min(f, 1.-f)*size; float seam = smoothstep(.004, .016, min(e.x, e.y)); vec2 h = abs(f-.5)*size - size*vec2(.29, .3); float hole = smoothstep(.028, .04, length(h)); float tone = .82 + .22*hash(floor(c)+3.); return tone*mix(.42, 1., seam)*mix(.3, 1., hole)*(.72 + .5*fbm(q*2.3)) * (.93 + .12*noise(q*vec2(34., 9.))); }
    void main(){
      vec2 px = (gl_FragCoord.xy*2. - res)/res.y - shift; vec3 ro = cam, rd = normalize(vec3(px, -focal));
      float tx = ((rd.x > 0. ? W : -W) - ro.x)/rd.x, ty = ((rd.y > 0. ? TOP : 0.) - ro.y)/rd.y, tm = min(tx, ty), te = (-D - ro.z)/rd.z; vec3 n, alb, col; float far;
      vec3 q = ro + rd*te; int hit = 0; float ts = 1e5;
      for(int i=0;i<${MAX};i++){ if(s[i].z <= .001) continue; vec3 a = vec3(s[i].x, 0., -D-.3+s[i].w), b = vec3(s[i].y, s[i].z, -D+.3+s[i].w); vec3 t0 = (a-ro)/rd, t1 = (b-ro)/rd, lo = min(t0,t1), hi = max(t0,t1); float n0 = max(max(lo.x,lo.y),lo.z), f0 = min(min(hi.x,hi.y),hi.z); if(n0 < f0 && n0 > 0. && n0 < ts){ ts = n0; n = -sign(rd)*step(lo.yzx, lo.xyz)*step(lo.zxy, lo.xyz); hit = 3; } }
      if(tm < min(te, ts)){ hit = ty < tx ? (rd.y > 0. ? 2 : 1) : 4; far = tm; } else if(ts < 1e4){ far = ts; } else { far = te; hit = q.y > H ? 5 : 0; }
      vec3 p = ro + rd*far, warm = sunCol(), cool = mix(vec3(.82, .86, .9), vec3(1., .38, .16), heat);
      if(hit == 0) col = sky(rd);
      else {
        if(hit == 1){ n = vec3(0,1,0); alb = vec3(.34,.325,.31)*(.55 + .7*fbm(p.xz*1.1))*mix(.55, 1., smoothstep(.0, .014, min(abs(fract(p.z/2.1)-.5)*2.1, abs(p.x)+.0))); }
        else if(hit == 2){ n = vec3(0,-1,0); alb = vec3(.44,.42,.4)*wall(p.xz, vec2(1.1, 2.1)); }
        else if(hit == 4){ n = vec3(-sign(rd.x),0,0); alb = vec3(.47,.45,.425)*wall(p.zy, vec2(2.1, 1.15)); }
        else if(hit == 5){ n = vec3(0,0,1); alb = vec3(.44,.42,.4)*wall(p.xy, vec2(1.1, 1.3)); }
        else alb = vec3(.50,.48,.455)*wall(abs(n.x) > .5 ? p.zy + 9. : p.xy + 5., vec2(6., 1.55))*(.7 + .6*fbm(p.xy*vec2(5., .8)));
        float direct = hit == 3 && n.z > .5 ? 0. : sun(p + n*.01)*max(dot(n, L), 0.);
        col = alb*(warm*direct*5.2 + cool*fill(p + n*.02, n)*5.5);
        col += alb*warm*open*(.30*exp(-max(p.y,0.)*.42)*smoothstep(-1., -D, p.z) + .035) + alb*vec3(.010,.011,.013) + alb*warm*heat*.02;
        if(hit == 3 && abs(n.x) > .5) col += alb*sky(vec3(0,.1,-1.))*.55*smoothstep(-D+.3, -D-.3, p.z);
        if(hit == 1){ vec3 r = reflect(rd, normalize(n + vec3((fbm(p.xz*5.)-.5)*.05, 0., (fbm(p.zx*5.+4.)-.5)*.05))); float k = (-D-p.z)/r.z; vec2 g = (p + r*k).xy; float fr = .05 + .95*pow(1.-max(dot(-rd, n), 0.), 5.); float worn = smoothstep(.2, .75, fbm(p.xz*.9 + 2.)); col += sky(r)*gap(g, .02 + k*.035)*fr*(.35 + .8*worn); }
      }
      // light in the air
      float j = hash(gl_FragCoord.xy + fract(t*.37)*173.), acc = 0., m = min(far, 11.); const int N = 32;
      for(int i=0;i<N;i++){ vec3 a = ro + rd*m*(float(i)+j)/float(N); acc += air(a)*(.6 + .8*noise(a.xy*1.3 + vec2(t*.05, -t*.03) + a.z)); }
      float ph = pow(max(dot(rd, L), 0.), 3.)*.8 + .2; col += warm*acc/float(N)*m*.085*ph*(1. + heat*2.);
      col *= mix(1.15, 2.6, heat); col = (col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
      col = pow(clamp(col, 0., 1.), vec3(1./2.2)); vec2 v = gl_FragCoord.xy/res; col *= mix(1., .20, smoothstep(foot + .06, foot - .05, v.y)) - .3*smoothstep(.8, 1., v.y); col += (hash(gl_FragCoord.xy + fract(t)*61.) - .5)*.028; gl_FragColor = vec4(col, 1.);
    }` });
  const scene = new THREE.Scene(), camera = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
  const slabs = new Map(); let heat = 0, shake = 0, size = [1, 1];
  return {
    scale: 0.8,
    layout(w, h, foot) { u.foot.value = foot || -1; renderer.getDrawingBufferSize(u.res.value); size = [w, h]; u.focal.value = Math.max(FOCAL, 0); u.shift.value.set(w >= 900 ? (0.5 * 400) / h : 0, 0.02); },
    set(tasks, done, free) {
      const open = tasks.filter((t) => !done.has(t.id)), sum = open.reduce((a, t) => a + t.min, 0), over = sum > free, unit = (2 * W) / Math.max(free, sum), crack = 0.016, space = over ? crack : (2 * W - sum * unit) / (open.length + 1), squeeze = over ? (2 * W - crack * (open.length + 1)) / (2 * W) : 1;
      let x = -W + space; heat = over ? 1 : 0;
      for (const [id, s] of slabs) if (!tasks.some((t) => t.id === id)) { s.gone = true; s.top1 = 0; }
      open.forEach((t, i) => { const w = t.min * unit * squeeze, s = slabs.get(t.id) ?? { a: x, b: x + w, top: 0, v: 0 }; if (s.top < 0.01) { s.a = x; s.b = x + w; } Object.assign(s, { a1: x, b1: x + w, top1: HT, gone: false, z1: over && i % 2 ? 0.16 : 0, z: s.z ?? 0 }); slabs.set(t.id, s); x += w + space; });
      for (const t of tasks) if (done.has(t.id)) { const s = slabs.get(t.id); if (s) s.top1 = 0; }
    },
    pick(p) { const [w, h] = size, a = w / h, x = (p.x * a - u.shift.value.x) / u.focal.value * D + u.cam.value.x, y = ((p.y - u.shift.value.y) / u.focal.value) * D + u.cam.value.y; for (const [id, s] of slabs) if (s.top > 0.3 && x > s.a - 0.06 && x < s.b + 0.06 && y > -0.2 && y < s.top) return id; },
    update(dt, t, look) {
      let i = 0, sinking = [...slabs.values()].some((s) => s.top1 === 0 && s.top > 0.4), openW = 2 * W;
      for (const [id, s] of slabs) {
        const down = s.top1 < s.top; if (down) { s.v = Math.min(s.v + dt * 5.5, 5); s.top = Math.max(s.top1, s.top - s.v * dt); if (s.top === s.top1) { shake = 1; s.v = 0; } } else { s.v = 0; s.top += (s.top1 - s.top) * (1 - Math.exp(-dt * 2.6)); }
        if (!sinking && s.top1) { const k = 1 - Math.exp(-dt * 2.3); s.a += (s.a1 - s.a) * k; s.b += (s.b1 - s.b) * k; s.z += (s.z1 - s.z) * k; }
        if (s.gone && s.top < 0.01) { slabs.delete(id); continue; } if (i < MAX) u.s.value[i++].set(s.a, s.b, s.top > 0.001 ? s.top : -1, s.z ?? 0); openW -= (s.b - s.a) * (s.top / HT);
      }
      for (; i < MAX; i++) u.s.value[i].set(0, 0, -1, 0);
      u.open.value += (Math.max(openW, 0) / (2 * W) - u.open.value) * (1 - Math.exp(-dt * 3)); u.heat.value += (heat - u.heat.value) * (1 - Math.exp(-dt * 1.6)); shake *= Math.exp(-dt * 7);
      u.t.value = t; u.cam.value.set(look.x * 0.34, 1.5 + look.y * 0.12 + Math.sin(t * 60) * 0.012 * shake, 0);
    },
    render() { renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.render(scene, camera); },
  };
}
