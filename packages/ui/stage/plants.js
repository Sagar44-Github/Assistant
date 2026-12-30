import { THREE, lathe, lerp, rng } from './kit.js';
// A plant in a pot, for something that is finished. Its kind comes from its number, its size from the work that was in it.
const POTS = ['#7a4a34', '#4a4642', '#59606a', '#8a7a62'], GREEN = [['#2f4a2c', '#3e5e36', '#27401f'], ['#35503a', '#4a6a4a', '#2a4331'], ['#4a5f38', '#6a7d4a', '#3a4d2c'], ['#2c4a34', '#3c6044', '#233d2a']];
/** `h`: how high it is from the foot of the pot. Everything stays inside h / 2 to each side. */
export function potted(s, seed, x, y, z, h) {
  const r = rng(seed * 131 + 7), kind = seed % 4, c = GREEN[kind], p = h * 0.34, w = h * 0.19, leaf = (n, px, py, pz, a, tilt, len, wide) => s.put('leaf', new THREE.CircleGeometry(len, 9).scale(wide, 1, 1).translate(0, len * 0.9, 0), c[n % 3], px, py, pz, a, tilt, 0);
  s.put('matte', lathe([[0, 0], [w * 0.7, 0], [w, p], [w * 1.1, p], [w * 1.1, p * 1.12], [w * 0.92, p * 1.12], [w * 0.86, p * 0.94], [0, p * 0.94]], 22), POTS[(seed >> 2) % 4], x, y, z); const top = y + p * 0.94, up = h - p;
  if (kind === 0) for (let i = 0; i < 16; i++) { const a = i * 2.4, e = lerp(0.3, 1, r()), t = top + up * lerp(0.35, 0.92, r()), dx = Math.cos(a) * w * 1.5 * e, dz = Math.sin(a) * w * 1.5 * e; s.rod('leaf', '#23301f', h * 0.006, x, top, z, x + dx, t, z + dz, 4); leaf(i, x + dx, t - h * 0.03, z + dz, a, 0.6, h * 0.085, 0.62); } // a small tree
  else if (kind === 1) for (let i = 0; i < 20; i++) { const a = i * 2.4 + r(), tilt = lerp(0.12, 1.05, i / 20); leaf(i, x, top, z, a, tilt, up * lerp(0.52, 0.38, i / 20), 0.13); } // long blades
  else if (kind === 2) for (let i = 0; i < 26; i++) { const a = i * 2.4, k = i / 26; leaf(i, x + Math.cos(a) * w * 0.3 * k, top + up * 0.1, z - Math.sin(a) * w * 0.3 * k, a, lerp(0.15, 1.25, k), up * lerp(0.2, 0.3, k), 0.42); } // a rosette
  else { for (let i = 0; i < 14; i++) leaf(i, x, top, z, i * 2.4, lerp(0.5, 1.2, r()), up * 0.26, 0.4); for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(), t = top + up * lerp(0.6, 0.95, r()), dx = Math.cos(a) * w * 1.1 * r(), dz = Math.sin(a) * w * 1.1 * r(); s.rod('leaf', '#3a5232', h * 0.005, x, top, z, x + dx, t, z + dz, 4); for (let q = 0; q < 5; q++) s.put('leaf', new THREE.CircleGeometry(h * 0.032, 8).translate(0, h * 0.03, 0), ['#d8a35c', '#c9705a', '#d9cfb8'][seed % 3], x + dx, t, z + dz + 0.004 * q, 0, 0, q * 1.257); } } // flowers
}
