import { THREE, rng } from './kit.js';
import { WIDE, level } from './front.js';
// What is in the air in front of the house: snow, falling leaves or blossoms, moths around the lamp. One cloud of points, its numbers say what it is.
const N = 2400, TOP = level(13);
export function air(lampAt) {
  const p = new Float32Array(N * 3), a = new Float32Array(N), r = rng(41); for (let i = 0; i < N; i++) { p.set([-15 + (WIDE + 30) * r(), TOP * r(), 0.7 + 7 * r()], i * 3); a[i] = r(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('a', new THREE.BufferAttribute(a, 1));
  const u = { t: { value: 0 }, snow: { value: 0 }, leaf: { value: 0 }, moth: { value: 0 }, tone: { value: new THREE.Color('#a8602c') }, px: { value: 600 }, lamp: { value: lampAt }, high: { value: TOP } };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: /* glsl */`
    attribute float a; uniform float t, snow, leaf, moth, px, high; uniform vec3 lamp, tone; varying vec4 c;
    void main(){
      float b = fract(a*97.), k = fract(a*13.); vec3 p = position; float size = 0.; c = vec4(0.);
      if(b < .005*moth){ float w = t*(1.4 + 2.*k) + a*60.; p = lamp + vec3(sin(w)*.5 + .2*sin(w*2.7), -.12 + .34*sin(w*1.3 + a*9.), .15 + cos(w*.9)*.42); size = .045; c = vec4(1., .82, .58, .9); }
      else if(snow > .01){ p.y = mod(p.y - t*(.55 + .5*k), high); p.x += .35*sin(t*(.4 + .5*k) + a*50.); size = .06 + .07*k; c = vec4(.62, .70, .84, step(b, snow)*.8); }
      else if(b < .03*leaf){ p.y = mod(p.y - t*(.32 + .3*k), high); p.x += .8*sin(t*(.5 + .4*k) + a*50.); size = .17*(.45 + .55*abs(sin(t*(1.6 + k) + a*30.))); c = vec4(tone*(.75 + .5*k), .9); }
      float d = distance(p, lamp); c.rgb *= .42 + 1.3*exp(-d*d*.16); vec4 q = modelViewMatrix*vec4(p, 1.); gl_Position = projectionMatrix*q; gl_PointSize = clamp(size*px/-q.z, 0., 40.); if(c.a <= 0.) gl_PointSize = 0.;
    }`, fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - .5); if(c.a <= 0. || d > .5) discard; gl_FragColor = vec4(c.rgb, c.a*smoothstep(.5, .18, d)); }' }));
  m.frustumCulled = false; m.renderOrder = 6; m.visible = false; return { m, u };
}
/** Snow that lies on every ledge. It grows from nothing. */
export function ledges(floors) { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(WIDE + 0.03, 1, 0.17).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#c9d3e2', emissive: '#232c3a' }), floors + 1), M = new THREE.Matrix4(); m.userData.set = (k) => { for (let i = 0; i <= floors; i++) m.setMatrixAt(i, M.makeScale(1, 0.001 + 0.07 * k, 1).setPosition(WIDE / 2, level(i), 0.215)); m.instanceMatrix.needsUpdate = true; m.visible = k > 0.02; }; m.userData.set(0); m.receiveShadow = true; return m; }
