// One full-screen picture, calculated by a shader. Shared by the worlds in this folder.
export function quad({ THREE, renderer }, extra, body, scale) {
  const u = { res: { value: new THREE.Vector2() }, t: { value: 0 }, look: { value: new THREE.Vector2() }, foot: { value: 0.3 }, head: { value: 0.88 }, side: { value: 0 }, probe: { value: new THREE.Vector2() }, picking: { value: 0 }, ...extra };
  const mat = new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: /* glsl */`
    uniform vec2 res, look, probe; uniform float t, foot, head, side, picking;
    float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float a = .5, r = 0.; for(int i=0;i<5;i++){ r += a*noise(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 3.1; a *= .5; } return r; }
    vec3 film(vec3 c, vec2 fc, float dark){ c = max(c, 0.); c = (c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c = pow(clamp(c, 0., 1.), vec3(1./2.2)); float y = fc.y/res.y; if(side < .5) c *= mix(1., dark, smoothstep(foot + .07, foot - .06, y))*mix(1., .64, smoothstep(head - .06, head + .04, y)); return c + (hash(fc + fract(t)*61.) - .5)*.026; }
    ${body}
    void main(){ vec2 fc = gl_FragCoord.xy + probe; float id = 0.; vec3 c = picture(fc, id); gl_FragColor = picking > .5 ? vec4(id/255., 0., 0., 1.) : vec4(c, 1.); }` });
  const scene = new THREE.Scene(), camera = new THREE.Camera(), mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); mesh.frustumCulled = false; scene.add(mesh);
  const dot = new THREE.WebGLRenderTarget(1, 1), px = new Uint8Array(4);
  return {
    u, scale: devicePixelRatio < 1.5 ? 1 : scale,
    layout(w, h, foot, head) { renderer.getDrawingBufferSize(u.res.value); u.side.value = w >= 900 ? 1 : 0; u.foot.value = foot || 0.12; u.head.value = foot ? head : 0.9; },
    // which task is under the finger: draw only that one pixel, with numbers instead of colours
    probe(p) { u.probe.value.set(Math.floor((p.x * 0.5 + 0.5) * u.res.value.x), Math.floor((p.y * 0.5 + 0.5) * u.res.value.y)); u.picking.value = 1; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.setRenderTarget(dot); renderer.render(scene, camera); renderer.readRenderTargetPixels(dot, 0, 0, 1, 1, px); renderer.setRenderTarget(null); u.picking.value = 0; u.probe.value.set(0, 0); return px[0]; },
    render() { renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.render(scene, camera); },
  };
}
export const ease = (now, goal, dt, speed) => now + (goal - now) * (1 - Math.exp(-dt * speed));
export const slots = (THREE, n) => ({ value: Array.from({ length: n }, () => new THREE.Vector4()) });
