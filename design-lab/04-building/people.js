import { THREE, clamp, lerp, smooth, ease } from './kit.js';
// Grown-up people, made in code: a body is described by soft shapes, turned into a surface once, and then moved by bones.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), S35 = 0.574, C35 = 0.819;
const UA = 0.285, FA = 0.262, J = { hips: V(0, 0.94, 0), spine: V(0, 1.06, 0), chest: V(0, 1.2, 0), neck: V(0, 1.47, -0.012), head: V(0, 1.57, 0) };
for (const [s, k] of [['L', 1], ['R', -1]]) { J['sh' + s] = V(k * 0.172, 1.425, -0.01); J['el' + s] = V(k * (0.172 + UA * S35), 1.425 - UA * C35, -0.01); J['wr' + s] = V(k * (0.172 + (UA + FA) * S35), 1.425 - (UA + FA) * C35, -0.01); J['hp' + s] = V(k * 0.09, 0.9, 0); J['kn' + s] = V(k * 0.096, 0.495, 0.012); J['an' + s] = V(k * 0.1, 0.085, -0.012); }
const THIGH = J.hpL.distanceTo(J.knL), SHIN = J.knL.distanceTo(J.anL);

// ---------- soft shapes ----------
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const cone = (x, y, z, ax, ay, az, bx, by, bz, ra, rb) => { const ux = bx - ax, uy = by - ay, uz = bz - az, px = x - ax, py = y - ay, pz = z - az, t = clamp((px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz)); return Math.hypot(px - ux * t, py - uy * t, pz - uz * t) - (ra + (rb - ra) * t); };
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => { const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k0 = Math.hypot(a, b, c); if (k0 < 1e-4) return -Math.min(rx, ry, rz); return (k0 * (k0 - 1)) / Math.hypot(a / rx, b / ry, c / rz); };
let part = 0; // which material the last asked point belongs to: 0 top, 1 legs, 2 shoes, 3 skin, 4 hair

function bodyShape({ woman, coat }) {
  const w = woman ? 0.9 : 1, E = J.elL, W = J.wrL, H = J.hpL, K = J.knL, A = J.anL;
  return (X, y, z) => {
    const x = Math.abs(X), fold = 0.0024 * Math.sin(y * 41 + 4 * Math.sin(X * 13 + z * 19 + 1) + X * 22) * Math.sin(X * 17 - z * 23 + y * 9 + 2) + 0.0012 * Math.sin(X * 71 + y * 33 - z * 52);
    let top = ell(x, y, z, 0, 1.3, 0.004, 0.166 * w, 0.2, 0.114 * w); top = smin(top, ell(x, y, z, 0, 1.1, 0.004, (woman ? 0.128 : 0.148), 0.17, woman ? 0.092 : 0.108), 0.07);
    top = smin(top, cone(x, y, z, 0, 1.415, -0.012, 0.16 * w, 1.422, -0.012, 0.07, 0.058), 0.05); top = smin(top, cone(x, y, z, 0.1, 1.45, -0.018, 0.035, 1.5, -0.02, 0.036, 0.046), 0.05);
    if (woman) top = smin(top, ell(x, y, z, 0.066, 1.285, 0.074, 0.058, 0.062, 0.05), 0.05);
    let arm = cone(x, y, z, J.shL.x, J.shL.y, J.shL.z, E.x, E.y, E.z, 0.056 * w, 0.045 * w); arm = smin(arm, cone(x, y, z, E.x, E.y, E.z, W.x, W.y, W.z, 0.047 * w, 0.035), 0.03); top = smin(top, arm, 0.045);
    if (coat) { const k = clamp((1.02 - y) / 0.5), rx = lerp(0.186 * w, 0.228, k), rz = lerp(0.150 * w, 0.176, k), pleat = 0.012 * k * Math.sin(Math.atan2(z, x) * 9), skirt = Math.max((Math.hypot(x / rx, (z + 0.022) / rz) - 1) * Math.min(rx, rz) + pleat, 0.52 - y, y - 1.06); top = smin(top, smax(skirt, -(Math.max(x - 0.010 - 0.05 * k, -z)), 0.01), 0.05); top = smin(top, cone(x, y, z, 0.03, 1.36, 0.105, 0.062, 1.49, 0.018, 0.012, 0.016), 0.02); }
    else top = smin(top, Math.max((Math.hypot(x / (0.172 * (woman ? 0.97 : 1)), (z + 0.014) / 0.142) - 1) * 0.142, 0.915 - y, y - 1.03), 0.06);
    top = smin(top, Math.hypot(Math.hypot(x, z + 0.012) - 0.058, y - 1.488 + 0.25 * z) - 0.013, 0.02) + fold * (0.7 + 0.8 * smooth(0.12, 0.02, Math.abs(y - 1.12)) + 0.8 * smooth(0.09, 0.02, Math.hypot(x - E.x, y - E.y)));
    let legs = cone(x, y, z, H.x, H.y, H.z, K.x, K.y, K.z, woman ? 0.084 : 0.088, 0.06); legs = smin(legs, cone(x, y, z, K.x, K.y, K.z, A.x, A.y + 0.01, A.z, 0.058, 0.05), 0.04); legs = smin(legs, ell(x, y, z, 0, 0.945, -0.006, woman ? 0.168 : 0.158, 0.12, 0.116), 0.05); legs = smin(legs, ell(x, y, z, 0.066, 0.92, -0.062, 0.083, 0.085, 0.074), 0.05) + (coat ? 0.034 * smooth(0.5, 0.62, y) : 0) + fold * (0.6 + 1.3 * smooth(0.2, 0.03, Math.abs(y - 0.16)) + smooth(0.12, 0.02, Math.abs(y - 0.5)));
    const shoe = Math.max(smin(cone(x, y, z, 0.1, 0.05, -0.05, 0.106, 0.03, 0.135, 0.043, 0.036), ell(x, y, z, 0.1, 0.075, -0.012, 0.045, 0.05, 0.055), 0.03), -y);
    const neck = cone(x, y, z, 0, 1.45, -0.018, 0, 1.585, 0.0, 0.055 * w, 0.05 * w);
    let d = top; part = 0; if (legs < d) { d = legs; part = 1; } if (shoe < d) { d = shoe; part = 2; } if (neck < d) { d = neck; part = 3; } return d;
  };
}
function headShape({ woman, hair }) {
  return (X, y, z) => {
    const x = Math.abs(X), w = woman ? 0.95 : 1;
    let f = ell(x, y, z, 0, 1.69, -0.012, 0.073 * w, 0.088, 0.092); f = smin(f, ell(x, y, z, 0, 1.64, 0.026, 0.057 * w, 0.085, 0.062), 0.03); f = smin(f, cone(x, y, z, 0.036 * w, 1.597, 0.012, 0, 1.573, 0.068, 0.028, 0.019), 0.03); f = smin(f, ell(x, y, z, 0.034, 1.63, 0.05, 0.028, 0.026, 0.028), 0.02);
    f = smax(f, -ell(x, y, z, 0.03, 1.661, 0.1, 0.018, 0.012, 0.022), 0.02); f = smin(f, cone(x, y, z, 0, 1.677, 0.079, 0.036, 1.678, 0.066, 0.008, 0.007), 0.016); f = smin(f, cone(x, y, z, 0, 1.664, 0.083, 0, 1.633, 0.1, 0.008, 0.0115), 0.014); f = smin(f, ell(x, y, z, 0.009, 1.63, 0.092, 0.009, 0.007, 0.01), 0.008);
    f = smin(f, ell(x, y, z, 0, 1.607, 0.083, 0.021, 0.0065, 0.01), 0.008); f = smin(f, ell(x, y, z, 0, 1.597, 0.081, 0.017, 0.006, 0.009), 0.007); f = smin(f, ell(x, y, z, 0.073 * w, 1.65, -0.006, 0.009, 0.028, 0.018), 0.008); f = smin(f, cone(x, y, z, 0, 1.5, -0.012, 0, 1.6, -0.004, 0.049, 0.046), 0.03);
    const strands = 0.0016 * Math.sin(Math.atan2(x, z + 0.02) * 46 + y * 60) + 0.0012 * Math.sin(x * 420 + y * 120);
    let h = ell(x, y, z, 0, 1.704, -0.02, 0.082, 0.088, 0.1); if (hair === 'bun') { h = ell(x, y, z, 0, 1.7, -0.02, 0.079, 0.085, 0.1); h = smin(h, ell(x, y, z, 0, 1.722, -0.128, 0.042, 0.04, 0.038), 0.018); } else if (hair === 'long') { h = smin(h, ell(x, y, z, 0, 1.61, -0.045, 0.092, 0.14, 0.066), 0.05); h = smin(h, ell(x, y, z, 0.066, 1.61, 0.002, 0.02, 0.1, 0.04), 0.03); }
    h = smax(h, -ell(x, y, z, 0, 1.632, 0.088, 0.064, hair === 'short' ? 0.082 : 0.086, 0.074), 0.012); if (hair !== 'long') h = smax(h, -(y - (hair === 'bun' ? 1.6 : 1.612) - 0.55 * Math.max(z + 0.03, 0)), 0.02); h += strands;
    let d = f; part = 3; if (h < d) { d = h; part = 4; } const eye = Math.hypot(x - 0.03, (y - 1.6595) * 1.5, z - 0.071) - 0.0105; if (eye < d) { d = eye; part = 4; } return d;
  };
}
// a right hand: fingers to +y, palm to +z, thumb to +x
function handShape(x, y, z) {
  let d = ell(x, y, z, 0, 0.042, -0.002, 0.041, 0.052, 0.0155); d = smin(d, cone(x, y, z, 0, -0.03, 0, 0, 0.02, 0, 0.0245, 0.026), 0.02);
  for (let i = 0; i < 4; i++) { const fx = -0.029 + i * 0.0195, len = [0.82, 0.98, 1.05, 0.97][i]; d = smin(d, Math.min(cone(x, y, z, fx, 0.078, 0, fx, 0.078 + 0.036 * len, 0.008, 0.0092, 0.0085), cone(x, y, z, fx, 0.078 + 0.036 * len, 0.008, fx, 0.078 + 0.058 * len, 0.030, 0.0085, 0.0068)), 0.008); }
  d = smin(d, cone(x, y, z, 0.026, 0.02, 0.006, 0.05, 0.052, 0.018, 0.0135, 0.0105), 0.014); d = smin(d, cone(x, y, z, 0.05, 0.052, 0.018, 0.046, 0.08, 0.032, 0.0102, 0.0078), 0.006); part = 3; return d;
}
// ---------- from soft shape to surface ----------
function surface(f, [x0, y0, z0], [x1, y1, z1], h) {
  const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1, v = new Float32Array(nx * ny * nz), B = 4, id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) { const c = f(x0 + (i + 1.5) * h, y0 + (j + 1.5) * h, z0 + (k + 1.5) * h), far = Math.abs(c) > h * 5.2; for (let c3 = k; c3 < Math.min(k + B, nz); c3++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++) v[at(a, b, c3)] = far ? c : f(x0 + a * h, y0 + b * h, z0 + c3 * h); }
  const pos = [], idx = [], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; for (let q = 0; q < 8; q++) { c[q] = v[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (c[q] < 0) m |= 1 << q; } if (!m || m === 255) continue;
    let px = 0, py = 0, pz = 0, n = 0; for (const [a, b] of E) if (((m >> a) & 1) !== ((m >> b) & 1)) { const t = c[a] / (c[a] - c[b]); px += lerp(a & 1, b & 1, t); py += lerp((a >> 1) & 1, (b >> 1) & 1, t); pz += lerp(a >> 2, b >> 2, t); n++; }
    id[at(i, j, k)] = pos.length / 3; pos.push(x0 + (i + px / n) * h, y0 + (j + py / n) * h, z0 + (k + pz / n) * h);
  }
  const quad = (a, b, c2, d, flip) => { if (a < 0 || b < 0 || c2 < 0 || d < 0) return; flip ? idx.push(a, c2, b, b, c2, d) : idx.push(a, b, c2, b, d, c2); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = v[at(i, j, k)] < 0; if (s !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j - 1, k)], id[at(i, j, k)], !s); if (s !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], s); if (s !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i - 1, j, k)], id[at(i, j, k)], !s); }
  const N = pos.length / 3, nor = new Float32Array(N * 3), parts = new Uint8Array(N), uv = new Float32Array(N * 2), e = h * 0.6;
  for (let i = 0; i < N; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), d = f(x, y, z + e) - f(x, y, z - e); const l = Math.hypot(a, b, d) || 1; nor[i * 3] = a / l; nor[i * 3 + 1] = b / l; nor[i * 3 + 2] = d / l; f(x, y, z); parts[i] = part; uv[i * 2] = (x + z) * 2.2; uv[i * 2 + 1] = y * 2.2; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.userData.parts = parts; return g;
}
const BONES = ['hips', 'spine', 'chest', 'neck', 'uaL', 'faL', 'uaR', 'faR', 'thL', 'shinL', 'ftL', 'thR', 'shinR', 'ftR'], REST = { hips: J.hips, spine: J.spine, chest: J.chest, neck: J.neck, uaL: J.shL, faL: J.elL, uaR: J.shR, faR: J.elR, thL: J.hpL, shinL: J.knL, ftL: J.anL, thR: J.hpR, shinR: J.knR, ftR: J.anR };
const SEG = [['hips', V(-0.05, 0.94, 0), V(0.05, 0.94, 0), 0.115], ['spine', V(0, 1.04, 0), V(0, 1.15, 0), 0.11], ['chest', V(-0.09, 1.34, 0), V(0.09, 1.34, 0), 0.115], ['neck', V(0, 1.49, -0.01), V(0, 1.6, 0), 0.05], ...['L', 'R'].flatMap((s) => [['ua' + s, J['sh' + s], J['el' + s], 0.05], ['fa' + s, J['el' + s], J['wr' + s], 0.04], ['th' + s, J['hp' + s], J['kn' + s], 0.075], ['shin' + s, J['kn' + s], J['an' + s], 0.052], ['ft' + s, J['an' + s], V(J['an' + s].x, 0.03, 0.12), 0.04]])];
function skin(g, coat) {
  const p = g.attributes.position, n = p.count, I = new Uint16Array(n * 4), W = new Float32Array(n * 4), a = V(), l = new THREE.Line3(), q = V();
  for (let i = 0; i < n; i++) {
    a.fromBufferAttribute(p, i); let list = SEG.map(([b, s, e, r]) => { l.set(s, e); return [BONES.indexOf(b), l.closestPointToPoint(a, true, q).distanceTo(a) - r]; }), min = Math.min(...list.map((x) => x[1])); list = list.map(([b, d]) => [b, Math.exp(-(d - min) / 0.02)]);
    if (coat && g.userData.parts[i] === 0 && a.y < 0.98 && Math.abs(a.x) < 0.3) { const k = smooth(0.98, 0.8, a.y), s = smooth(-0.09, 0.09, a.x); list = [[0, 1 - 0.5 * k], [BONES.indexOf('thL'), 0.5 * k * s], [BONES.indexOf('thR'), 0.5 * k * (1 - s)]]; }
    list.sort((x, y) => y[1] - x[1]); const top = list.slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0); top.forEach(([b, w], k) => { I[i * 4 + k] = b; W[i * 4 + k] = w / sum; });
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); return g;
}
const made = {}; const once = (k, f) => (made[k] ??= f());
function painted(g, look) { const c = g.clone(), cols = ['top', 'legs', 'shoes', 'skin', 'hair'].map((k) => new THREE.Color(look[k])), n = c.attributes.position.count, a = new Float32Array(n * 3), parts = g.userData.parts; for (let i = 0; i < n; i++) cols[parts[i]].toArray(a, i * 3); c.setAttribute('color', new THREE.BufferAttribute(a, 3)); return c; }

const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
export class Person {
  constructor({ style = 'short', ...look }) {
    const cloth = new THREE.MeshLambertMaterial({ vertexColors: true }), bare = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
    const { woman = false, coat = false } = look, hair = style, body = once(`b${woman}${coat}`, () => skin(surface(bodyShape({ woman, coat }), [-0.56, -0.012, -0.21], [0.56, 1.57, 0.25], 0.0125), coat)), head = once(`h${woman}${hair}`, () => surface(headShape({ woman, hair }), [-0.115, 1.5, -0.185], [0.115, 1.81, 0.125], 0.0062)), hand = once('hand', () => surface(handShape, [-0.06, -0.06, -0.035], [0.075, 0.155, 0.06], 0.0042));
    this.group = new THREE.Group(); this.bones = {}; const list = BONES.map((b) => { const o = new THREE.Bone(); this.bones[b] = o; this.group.add(o); return o; });
    this.mesh = new THREE.SkinnedMesh(painted(body, look), cloth); this.mesh.bind(new THREE.Skeleton(list, BONES.map((b) => new THREE.Matrix4().makeTranslation(-REST[b].x, -REST[b].y, -REST[b].z))), new THREE.Matrix4()); this.head = new THREE.Group(); const hm = new THREE.Mesh(painted(head, look), bare); hm.position.set(0, -J.head.y, 0); this.head.add(hm);
    const hg = painted(hand, look), hl = hg.clone(); hl.scale(-1, 1, 1); hl.index.array.reverse(); this.handR = new THREE.Mesh(hg, bare); this.handL = new THREE.Mesh(hl, bare); this.group.add(this.mesh, this.head, this.handL, this.handR);
    this.group.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } }); this.height = look.height ?? 1; this.group.scale.setScalar(this.height);
    this.pos = V(); this.yaw = 0; this.gait = 0; this.dist = 0; this.s = { lean: 0, side: 0, twist: 0, hy: 0, hp: 0, hip: 0, L: V(0.235, 0.9, 0.05), R: V(-0.235, 0.9, 0.05), nL: V(-1, 0, 0), nR: V(1, 0, 0), dL: V(0, -1, 0), dR: V(0, -1, 0), pL: V(0.4, -0.3, -0.8), pR: V(-0.4, -0.3, -0.8) }; this.rest();
  }
  // everything a pose can ask for. Hands, palms and directions are given relative to the person (forward is +z).
  rest() { this.p = { lean: 0, side: 0, twist: 0, hy: 0, hp: 0, sit: 0, L: null, R: null, nL: null, nR: null, dL: null, dR: null, pL: null, pR: null, quick: 7 }; return this.p; }
  toLocal(v, out = V()) { return out.copy(v).divideScalar(this.height).sub(t4.copy(this.pos).divideScalar(this.height)).applyAxisAngle(Y, -this.yaw); }
  limb(A, T, l1, l2, pole, mid, end) { t1.subVectors(T, A); const d = clamp(t1.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.0015), a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - a * a, 0)); t1.normalize(); t2.copy(pole).addScaledVector(t1, -pole.dot(t1)).normalize(); mid.copy(A).addScaledVector(t1, a).addScaledVector(t2, h); end.copy(A).addScaledVector(t1, d); }
  aim(name, at, restDir, to, parentQ) { const b = this.bones[name]; b.position.copy(at); t3.copy(restDir).applyQuaternion(parentQ); b.quaternion.setFromUnitVectors(t3, t2.subVectors(to, at).normalize()).multiply(parentQ); return b.quaternion; }
  apply(dt) {
    const p = this.p, s = this.s, k = 1 - Math.exp(-dt * p.quick), slow = 1 - Math.exp(-dt * 5), g = this.gait, ph = this.dist / 1.08, B = this.bones; for (const n of ['lean', 'side', 'twist', 'hy', 'hp']) s[n] += (p[n] - s[n]) * slow; s.hip += ((p.sit ? p.sit + 0.1 : 0.937) - s.hip) * slow; if (!s.hipSet) { s.hip = p.sit ? p.sit + 0.1 : 0.937; s.hipSet = 1; }
    const swing = Math.sin(ph * Math.PI * 2) * 0.17 * g; s.L.lerp(p.L ?? t1.set(0.232, 0.905, 0.05 - swing), p.L ? k : Math.min(1, k * 2)); s.R.lerp(p.R ?? t1.set(-0.232, 0.905, 0.05 + swing), p.R ? k : Math.min(1, k * 2)); s.nL.lerp(p.nL ?? t1.set(-1, 0, 0.1), k); s.nR.lerp(p.nR ?? t1.set(1, 0, 0.1), k); s.pL.lerp(p.pL ?? t1.set(0.35, -0.35, -0.8), k); s.pR.lerp(p.pR ?? t1.set(-0.35, -0.35, -0.8), k);
    const Q = (this.Q ??= { yaw: new THREE.Quaternion(), hips: new THREE.Quaternion(), spine: new THREE.Quaternion(), chest: new THREE.Quaternion(), head: new THREE.Quaternion() }), tilt = (out, pitch, roll, yaw) => out.copy(Q.yaw).multiply(q1.setFromAxisAngle(Y, yaw)).multiply(q1.setFromAxisAngle(X, pitch)).multiply(q1.setFromAxisAngle(Z, roll)), P = (this.P ??= Object.fromEntries(['hips', 'spine', 'chest', 'neck', 'head', 'sh', 'el', 'wr', 'hp', 'kn', 'an', 'T', 'pole'].map((n) => [n, V()])));
    Q.yaw.setFromAxisAngle(Y, this.yaw); const sway = Math.sin(ph * Math.PI * 2); tilt(Q.hips, s.lean * 0.3, s.side * 0.3 - 0.03 * sway * g, s.twist * 0.2 + 0.10 * sway * g); tilt(Q.spine, s.lean * 0.7 + 0.03 * g, s.side * 0.7, s.twist * 0.6); tilt(Q.chest, s.lean + 0.05 * g, s.side, s.twist - 0.10 * sway * g);
    const base = this.pos; P.hips.set(0.014 * sway * g, s.hip - 0.047 * g + 0.018 * Math.cos(ph * Math.PI * 4) * g, -0.04 * s.lean).applyQuaternion(Q.yaw).addScaledVector(base, 1 / this.height);
    const chain = (a, b, q, from) => P[b].subVectors(J[b], J[a]).applyQuaternion(q).add(P[a]); chain('hips', 'spine', Q.hips); chain('spine', 'chest', Q.spine); chain('chest', 'neck', Q.chest); B.hips.position.copy(P.hips); B.hips.quaternion.copy(Q.hips); B.spine.position.copy(P.spine); B.spine.quaternion.copy(Q.spine); B.chest.position.copy(P.chest); B.chest.quaternion.copy(Q.chest);
    tilt(Q.head, s.hp + s.lean * 0.4, s.side * 0.3, s.twist + s.hy); B.neck.position.copy(P.neck); B.neck.quaternion.copy(Q.chest).slerp(Q.head, 0.5); P.head.subVectors(J.head, J.neck).applyQuaternion(B.neck.quaternion).add(P.neck); this.head.position.copy(P.head); this.head.quaternion.copy(Q.head);
    for (const [sd, sign] of [['L', 1], ['R', -1]]) {
      P.sh.subVectors(J['sh' + sd], J.chest).applyQuaternion(Q.chest).add(P.chest); P.T.copy(s[sd]).applyQuaternion(Q.yaw).addScaledVector(base, 1 / this.height); P.pole.copy(s['p' + sd]).applyQuaternion(Q.yaw); this.limb(P.sh, P.T, UA, FA, P.pole, P.el, P.wr);
      const rest = (this['rest' + sd] ??= V().subVectors(J['el' + sd], J['sh' + sd]).normalize()), qa = this.aim('ua' + sd, P.sh, rest, P.el, Q.chest); this.aim('fa' + sd, P.el, rest, P.wr, qa);
      const h = this['hand' + sd], want = p['d' + sd], sm = s['d' + sd]; t1.subVectors(P.wr, P.el).normalize(); if (want) t1.copy(want).applyQuaternion(Q.yaw).normalize(); sm.lerp(t1, k * 1.5 > 1 ? 1 : k * 1.5); t1.copy(sm).normalize(); t2.copy(s['n' + sd]).applyQuaternion(Q.yaw); t2.addScaledVector(t1, -t2.dot(t1)).normalize(); t3.crossVectors(t1, t2); h.quaternion.setFromRotationMatrix(m1.makeBasis(t3, t1, t2)); h.position.copy(P.wr);
      P.hp.subVectors(J['hp' + sd], J.hips).applyQuaternion(Q.hips).add(P.hips); const f = (ph + (sign > 0 ? 0 : 0.5)) % 1, st = f < 0.6; let rel, lift, toe; if (st) { const u = f / 0.6; rel = lerp(0.315, -0.315, u); lift = 0.05 * smooth(0.7, 1, u); toe = 0.55 * smooth(0.7, 1, u) - 0.28 * smooth(0.16, 0, u); } else { const u = (f - 0.6) / 0.4; rel = lerp(-0.315, 0.315, u * u * (3 - 2 * u)); lift = 0.05 * (1 - u) + 0.055 * Math.sin(u * Math.PI); toe = lerp(0.55, -0.28, smooth(0, 0.8, u)); }
      if (p.sit) P.T.set(sign * 0.1, 0.085, p.feet ?? 0.4); else P.T.set(sign * lerp(0.115, 0.075, g), 0.085 + lift * g, lerp((sign > 0 ? 0.05 : -0.03) - 0.012, rel - 0.012, g)); P.T.applyQuaternion(Q.yaw).addScaledVector(base, 1 / this.height); P.pole.set(sign * (p.sit ? 0.12 : 0.18), 0, 1).applyQuaternion(Q.yaw); this.limb(P.hp, P.T, THIGH, SHIN, P.pole, P.kn, P.an);
      const rt = (this['rt' + sd] ??= V().subVectors(J['kn' + sd], J['hp' + sd]).normalize()), rs = (this['rs' + sd] ??= V().subVectors(J['an' + sd], J['kn' + sd]).normalize()), qt = this.aim('th' + sd, P.hp, rt, P.kn, Q.hips); this.aim('shin' + sd, P.kn, rs, P.an, qt); B['ft' + sd].position.copy(P.an); B['ft' + sd].quaternion.copy(Q.yaw).multiply(q1.setFromAxisAngle(X, toe * g)).multiply(q1.setFromAxisAngle(Y, sign * 0.12));
    }
  }
  // one step towards a place. Returns the distance that is left.
  walk(to, dt, speed = 1.3) {
    const dx = to.x - this.pos.x, dz = to.z - this.pos.z, left = Math.hypot(dx, dz); if (left < 0.03) { this.gait = ease(this.gait, 0, dt, 9); return 0; }
    let turn = Math.atan2(dx, dz) - this.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); this.yaw += turn * (1 - Math.exp(-dt * 7)); const v = Math.min(speed * clamp(Math.cos(turn) * 1.3, 0.05, 1) * clamp(left * 4, 0.25, 1), left / Math.max(dt, 1e-4)), d = v * dt; this.pos.x += (dx / left) * d; this.pos.z += (dz / left) * d; this.dist += d / this.height; this.gait = ease(this.gait, clamp(v / 1.0), dt, 9); return left - d;
  }
  turn(yaw, dt, speed = 6) { let d = yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * (1 - Math.exp(-dt * speed)); this.gait = ease(this.gait, 0, dt, 9); return Math.abs(d); }
}
