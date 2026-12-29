import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export { THREE };
// Shared tools: chance that repeats, materials made in code, a camera without falling lines.
export const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const ease = (now, goal, dt, speed) => now + (goal - now) * (1 - Math.exp(-dt * speed));

// ---------- pictures for surfaces, calculated once ----------
function field(n, cells, octaves, seed, stretch = 1) {
  const out = new Float32Array(n * n); let amp = 0.5, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const cx = cells << o, cy = Math.max(1, Math.round((cells * stretch) * (1 << o))), r = rng(seed + o * 77), g = Float32Array.from({ length: cx * cy }, r);
    for (let y = 0; y < n; y++) { const v = (y / n) * cy, y0 = v | 0, fy = v - y0, sy = fy * fy * (3 - 2 * fy), a = (y0 % cy) * cx, b = ((y0 + 1) % cy) * cx; for (let x = 0; x < n; x++) { const u = (x / n) * cx, x0 = u | 0, fx = u - x0, sx = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % cx; out[y * n + x] += amp * lerp(lerp(g[a + x0], g[a + x1], sx), lerp(g[b + x0], g[b + x1], sx), sy); } }
    sum += amp; amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum; return out;
}
function picture(n, f) { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n); for (let i = 0; i < n * n; i++) { const v = clamp(f(i, i % n, (i / n) | 0)) * 255; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
let mats;
export function materials() {
  if (mats) return mats;
  const a = field(512, 6, 6, 3), b = field(512, 40, 3, 9), w = field(512, 3, 6, 21, 14), stain = field(512, 3, 5, 44);
  const plaster = picture(512, (i) => 0.62 + 0.34 * a[i] + 0.10 * b[i]), concrete = picture(512, (i, x, y) => (0.42 + 0.62 * a[i] + 0.18 * (b[i] - 0.5) - 0.20 * Math.max(0, stain[i] - 0.52)) * (y % 171 < 2 ? 0.72 : 1)), wood = picture(512, (i) => 0.42 + 0.75 * w[i] * (0.8 + 0.4 * b[i])), grain = picture(512, (i) => 0.35 + 0.5 * a[i] + 0.3 * (b[i] - 0.5));
  const tone = Float32Array.from({ length: 64 }, rng(8)), planks = picture(512, (i, x, y) => { const p = x / (512 / 12), b = p | 0, f = (p - b) * 42.6, at = (y + b * 197) % 512, k = b * 2 + (at > 255 ? 1 : 0); return (0.5 + 0.4 * tone[k] + 0.55 * (w[x * 512 + ((y + b * 90) % 512)] - 0.5)) * (f < 1.7 ? 0.42 : 1) * (at % 256 < 2 ? 0.55 : 1); }), tiles = picture(512, (i, x, y) => (0.72 + 0.2 * tone[((x >> 7) + (y >> 7) * 5) % 64] + 0.16 * (a[i] - 0.5)) * (x % 128 < 3 || y % 128 < 3 ? 0.5 : 1)), brick = picture(512, (i, x, y) => { const row = (y / 32) | 0, X = (x + (row % 2) * 32) % 512; return (0.55 + 0.3 * tone[(((X / 64) | 0) + row * 7) % 64] + 0.3 * (b[i] - 0.5)) * (y % 32 < 4 || X % 64 < 4 ? 0.62 : 1); }), cloth = picture(512, (i, x, y) => 0.74 + 0.14 * ((x + y) % 4 < 2 ? 1 : 0) + 0.2 * (a[i] - 0.5));
  planks.repeat.set(0.46, 0.46); tiles.repeat.set(0.9, 0.9); brick.repeat.set(0.52, 0.52); cloth.repeat.set(3, 3); for (const t of [plaster, wood]) t.repeat.set(0.45, 0.45); concrete.repeat.set(0.32, 0.32); grain.repeat.set(2, 2);
  const M = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), D = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o }); // dull things get the cheap light, shiny things the expensive one
  return (mats = {
    plaster: D({ map: plaster }), concrete: D({ map: concrete, bumpMap: concrete, bumpScale: 2 }), wood: M({ map: wood, roughness: 0.5 }),
    matte: D({ map: grain }), planks: M({ map: planks, roughness: 0.42 }), tiles: M({ map: tiles, roughness: 0.3 }), brick: D({ map: brick, bumpMap: brick, bumpScale: 1.4 }), cloth: D({ map: cloth, side: THREE.DoubleSide }), gloss: M({ roughness: 0.24 }), metal: M({ metalness: 0.92, roughness: 0.34, roughnessMap: grain }), paper: D({ side: THREE.DoubleSide, color: '#c9c5bd' }),
    glass: M({ transparent: true, opacity: 0.26, roughness: 0.06, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }), leaf: D({ side: THREE.DoubleSide }), textures: { plaster, concrete, wood, grain },
  });
}
export const ownMaterials = () => Object.fromEntries(Object.entries(materials()).filter(([, m]) => m.isMaterial).map(([k, m]) => [k, m.clone()]));
// Corners and edges of a room get less light. Calculated in the surface itself, so it costs almost nothing.
export function roomed(mats, u) { for (const m of Object.values(mats)) { if (m.transparent) continue; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = 'varying vec3 vIn; uniform vec3 uAt;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vIn = (modelMatrix*vec4(transformed, 1.)).xyz - uAt;'); s.fragmentShader = 'varying vec3 vIn; uniform vec3 uDim;\n' + s.fragmentShader.replace('#include <aomap_fragment>', `{ vec3 rn = 1. - abs(inverseTransformDirection(normal, viewMatrix)), e0 = exp(-max(vIn + vec3(0., 0., uDim.z), 0.)/vec3(.34, .17, .34)), e1 = exp(-max(uDim - vIn, 0.)/vec3(.34, .40, 9.));
    float ao = (1. - .50*rn.x*(e0.x + e1.x))*(1. - .62*rn.y*e0.y)*(1. - .42*rn.y*e1.y)*(1. - .50*rn.z*e0.z); reflectedLight.indirectDiffuse *= ao; reflectedLight.directDiffuse *= mix(1., ao, .62); reflectedLight.directSpecular *= ao; reflectedLight.indirectSpecular *= ao; }`); }; m.customProgramCacheKey = () => 'room'; } return mats; }
// ---------- many small things, few draw calls ----------
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
export function box(w, h, d, r = 0) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dim[f][0] + r, uv.getY(i) * dim[f][1] + r * 1.7); } return g;
}
export class Batch {
  constructor(seed = 1, mats = materials()) { this.parts = {}; this.r = rng(seed); this.mats = mats; }
  put(kind, geo, color, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(tmpM.compose(new THREE.Vector3(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz, 'YXZ')), one));
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); (this.parts[kind] ??= []).push(g); return this;
  }
  box(kind, color, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) { return this.put(kind, box(w, h, d, this.r() * 3), color, x, y, z, ry, rx, rz); }
  // a tube between two points
  rod(kind, color, r, x0, y0, z0, x1, y1, z1, seg = 8) { const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), len = a.distanceTo(b), g = new THREE.CylinderGeometry(r, r, len, seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())); return this.put(kind, g, color, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); }
  build(parent, { cast = true, receive = true } = {}) { const M = this.mats; for (const [k, list] of Object.entries(this.parts)) { const m = new THREE.Mesh(mergeGeometries(list), M[k]); m.castShadow = cast && k !== 'glass'; m.receiveShadow = receive && k !== 'glass'; if (k === 'glass') m.renderOrder = 5; parent.add(m); } this.parts = {}; return parent; }
}
export const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
export function drawn(w, h, f, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); f(g, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
// a dim studio, only seen in metal and glass
export function reflections(renderer) { const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), new THREE.MeshBasicMaterial({ color: '#141a22', side: THREE.BackSide }))); for (const [x, y, z, w, h, c, p] of [[0, 8, 2, 7, 3, '#ffd2a0', 5], [-9, 3, 4, 3, 7, '#8fa9c9', 2], [9, 2, 3, 2, 8, '#ffbf86', 2.5], [0, 2, 12, 9, 3, '#5e7189', 1.2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(p), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); } return new THREE.PMREMGenerator(renderer).fromScene(s, 0.02).texture; }

// Camera like an architecture photographer uses: it never tilts, so walls stay upright.
// The world rectangle (on the plane z = plane) lands exactly on the pixel rectangle.
export function shiftCamera(cam, pos, world, px, w, h, plane = 0, near = 0.3, far = 400) {
  const s = Math.min(px.w / world.w, px.h / world.h), cx = px.x + px.w / 2, cy = px.y + px.h / 2, D = pos.z - plane, k = near / D;
  const left = world.x - cx / s, right = left + w / s, top = world.y + cy / s, bottom = top - h / s;
  cam.position.copy(pos); cam.quaternion.identity(); cam.updateMatrixWorld(); cam.projectionMatrix.makePerspective((left - pos.x) * k, (right - pos.x) * k, (top - pos.y) * k, (bottom - pos.y) * k, near, far); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); return s;
}
