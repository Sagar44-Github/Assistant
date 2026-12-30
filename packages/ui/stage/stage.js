import { THREE } from './kit.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
// One picture for the whole app: draws a place, lets lamps bleed a little, adds the wet street, darkens the ground under the words.
class Draw extends Pass { constructor() { super(); this.needsSwap = false; } render(r, _, read) { r.setRenderTarget(read); r.setClearColor(0x000000, 1); r.clear(); this.world?.draw(this.stage); } }
class Finish extends Pass {
  constructor() {
    super(); this.u = { tDiffuse: { value: null }, res: { value: new THREE.Vector2() }, t: { value: 0 }, foot: { value: 0.3 }, head: { value: 0.88 }, side: { value: 0 }, water: { value: -1 }, wet: { value: 1 }, expo: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, floorDark: { value: 0.16 }, fade: { value: 1 }, blur: { value: 0 }, push: { value: new THREE.Vector4(0.5, 0.5, 1, 0) }, dim: { value: 1 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: /* glsl */`
      varying vec2 v; uniform sampler2D tDiffuse; uniform vec2 res; uniform vec3 tint; uniform vec4 push; uniform float t, foot, head, side, water, wet, expo, floorDark, fade, blur, dim;
      float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      vec3 pic(vec2 v){
        vec2 q = v; vec3 c; float asp = res.x/res.y;
        if(v.y < water){ float d = water - v.y; vec3 s = vec3(0.); float sum = 0.; vec2 w = vec2(v.x*asp*26., d*150.); float n = noise(w*vec2(.5, .34) + vec2(0., t*.12)) - .5, m = noise(vec2(v.x*asp*5., d*16.)); for(int i=0;i<9;i++){ float k = (float(i) - 4.)/4., g = exp(-k*k*1.4); vec2 p = vec2(v.x + n*(.006 + d*.035)/asp, water + d*1.04 + k*(.006 + d*.14)); if(p.y > .985) p.y = .985; s += texture2D(tDiffuse, p).rgb*g; sum += g; } c = s/sum*(.10 + .42*smoothstep(.30, .72, m))*wet*exp(-d*1.3) + vec3(.0035,.0045,.0065); c += texture2D(tDiffuse, v).rgb; }
        else { c = texture2D(tDiffuse, q).rgb; if(blur > .001){ c *= .2; for(int i=0;i<12;i++){ float a = float(i)*2.4, r = sqrt(float(i) + .5)*blur; c += texture2D(tDiffuse, q + vec2(cos(a)/asp, sin(a))*r).rgb*.8/12.; } } }
        return c; }
      // going to another place: the picture moves towards it, a little blurred along the way
      void main(){ vec2 q = (v - push.xy)*push.z + push.xy; vec3 c = pic(q); if(push.w > .002){ for(int i=1;i<5;i++) c += pic((v - push.xy)*push.z*(1. - push.w*float(i)*.25) + push.xy); c /= 5.; }
        c *= expo*tint; c = (c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c = pow(clamp(c, 0., 1.), vec3(1./2.2)); c = mix(c, c*c*(3.-2.*c), .22);
        if(side > 0.) c *= mix(floorDark, 1., smoothstep(side - .12, side + .10, v.x)); else c *= mix(1., floorDark, smoothstep(foot + .05, foot - .05, v.y));
        c *= mix(1., .40, smoothstep(head - .07, head + .06, v.y)*(side > 0. ? smoothstep(side + .1, side - .2, v.x) : 1.)); vec2 e = v - .5; c *= 1. - .34*dot(e, e); c += (hash(gl_FragCoord.xy + fract(t)*61.) - .5)*.022; gl_FragColor = vec4(c*fade*dim, 1.);
      }` });
    this.quad = new FullScreenQuad(this.mat);
  }
  render(r, _, read) { this.u.tDiffuse.value = read.texture; r.setRenderTarget(this.renderToScreen ? null : _); this.quad.render(r); }
}
export class Stage {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })); r.autoClear = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
    // A place is drawn as many scenes (one for each room, with its own lamps). three.js smooths the edges after each of them; once, after the last one, is enough.
    const gl = r.getContext(), blit = gl.blitFramebuffer.bind(gl); this.several = (list) => { const n = list.length - 1; list.forEach(([scene, cam], i) => { hold = i < n; r.render(scene, cam); }); hold = false; }; let hold = false; gl.blitFramebuffer = (...a) => { if (!hold) blit(...a); };
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.composer = new EffectComposer(r, this.target); this.drawing = new Draw(); this.drawing.stage = this; this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.75, 1.1); this.finish = new Finish(); for (const p of [this.drawing, this.bloom, this.finish]) this.composer.addPass(p);
  }
  size(w, h, quality = 1) { const pr = Math.min(devicePixelRatio, 2) * quality; this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.renderer.getDrawingBufferSize(this.finish.u.res.value); }
  render(world, t) { this.drawing.world = world; const u = this.finish.u, l = world.look; u.t.value = t; u.expo.value = l.expo ?? 1; u.water.value = l.water ?? -1; u.wet.value = l.wet ?? 1; u.blur.value = l.blur ?? 0; if (l.tint) u.tint.value.fromArray(l.tint); else u.tint.value.set(1, 1, 1); this.bloom.strength = l.bloom ?? 0.32; const now = performance.now(); if (this.cut === 0) this.cutAt = now; this.cut = Math.min(1, Math.max(0.02, (now - (this.cutAt ?? now - 999)) / 380)); u.fade.value = (l.fade ?? 1) * this.cut; this.composer.render(0.016); }
}
// Night sky with the city far behind. It follows the camera, so things far away move less.
export function sky() {
  const u = { l: { value: new THREE.Vector4() }, cam: { value: new THREE.Vector3() }, t: { value: 0 }, dawn: { value: 0 }, near: { value: 1 }, away: { value: 1 }, city: { value: 1 }, cloud: { value: 0.5 }, fog: { value: 0 }, flash: { value: 0 } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, depthFunc: THREE.LessEqualDepth, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 1., 1.); }', fragmentShader: /* glsl */`
    varying vec2 v; uniform vec4 l; uniform vec3 cam; uniform float t, dawn, near, away, city, cloud, fog, flash;
    float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float a = .5, r = 0.; for(int i=0;i<5;i++){ r += a*noise(p); p = p*2.03 + 7.1; a *= .5; } return r; }
    void main(){
      vec3 d = vec3(mix(l.x, l.y, v.x), mix(l.z, l.w, v.y), -near); d /= near; float y = clamp(d.y*1.7 + .10, 0., 1.);
      vec3 c = mix(vec3(.060,.066,.086), vec3(.0075,.013,.027), pow(y, .75)); c += vec3(.10,.050,.026)*exp(-max(d.y + .02, 0.)*13.); c = mix(c, mix(vec3(.62,.33,.19), vec3(.07,.12,.19), pow(y, .6)), dawn*.8); float f0 = fbm(d.xy*vec2(2.4, 7.) + t*.004); c *= .72 + .7*mix(.5, f0, min(1., cloud*2.)); float over = max(cloud - .5, 0.)*2.; c = mix(c, mix(vec3(.021,.024,.031) + vec3(.034,.022,.015)*exp(-max(d.y, 0.)*4.) + .022*(f0 - .5), vec3(.155,.165,.18)*(.55 + .9*f0), dawn), over*min(1., .72 + .6*f0)); c += vec3(.30,.34,.46)*flash*pow(f0, 2.)*smoothstep(-.02, .25, d.y);
      if(cloud < .5){ vec2 g = d.xy*150., i = floor(g), q = fract(g) - .5; float s = hash(i), star = step(.987, s)*smoothstep(.32, .04, length(q + (vec2(hash(i + 3.), hash(i + 8.)) - .5)*.5)); c += vec3(.62,.70,.86)*star*(.25 + .75*hash(i + 21.))*(.8 + .2*sin(t*(.6 + s) + s*400.))*smoothstep(.02, .22, d.y)*(1. - cloud*2.)*(1. - dawn); }
      for(int i=2;i>=0;i--){ float D = (70. + float(i)*75.)*away, k = float(i); vec2 p = cam.xy + d.xy*D; float w = 13. + k*7., b = floor(p.x/w + k*3.7), h = (hash(vec2(b, k)) < .28 ? .55 : 1.)*(12. + 25.*hash(vec2(b, 3. + k)) + k*13.); float e = fract(p.x/w + k*3.7); if(p.y < h && e > .03){ vec3 wall = mix(vec3(.0085,.010,.014), vec3(.040,.040,.052), k*.42)*(1. + dawn*1.2); vec2 g = vec2(e*floor(w/2.1), p.y/3.2), f = fract(g); float on = step(.90 - .02*k, hash(floor(g) + b*13. + k))*step(.24, f.x)*step(f.x, .80)*step(.30, f.y)*step(f.y, .78); c = wall + city*on*mix(vec3(.42,.21,.075), vec3(.20,.25,.30), step(.86, hash(floor(g) + 5.)))*(.5 + .5*hash(floor(g) + 9.))*(1. - .24*k); } }
      c = mix(c, vec3(.050,.052,.056)*(1. + dawn), fog*.9*exp(-max(d.y, 0.)*.7));
      if(cam.y + d.y*70.*away < 0.) c = vec3(.0035,.0042,.006); gl_FragColor = vec4(c, 1.); }` }));
  m.frustumCulled = false; const s = new THREE.Scene(); s.add(m);
  return { u, scene: s, follow(cam, near = 0.3) { const p = cam.projectionMatrix.elements, w = near / p[0], h = near / p[5]; u.l.value.set((p[8] - 1) * w, (p[8] + 1) * w, (p[9] - 1) * h, (p[9] + 1) * h); u.near.value = near; u.cam.value.copy(cam.position); } };
}
