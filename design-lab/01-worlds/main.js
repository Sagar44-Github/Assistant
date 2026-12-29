import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { cloth } from './cloth.js';
import { shadow } from './shadow.js';
import { machine } from './machine.js';
import { water } from './water.js';

// The same example day in every world. Minutes and "finish by" hours.
const DAY = [
  { id: 'chem', name: 'Chemistry notes', min: 95, by: 13, color: '#ff3d7f' },
  { id: 'report', name: 'Report draft', min: 120, by: 18, color: '#ffb000' },
  { id: 'bank', name: 'Call the bank', min: 15, by: 16, color: '#25d0b8' },
];
const MORE = [
  { id: 'phys', name: 'Physics problems', min: 110, by: 21, color: '#5b8cff' },
  { id: 'hist', name: 'History reading', min: 60, by: 20, color: '#ff6b35' },
];
const FREE = 300;
const WORLDS = {
  cloth: ['Cloth', cloth, 'Every task is a weight on the cloth. Lift one off and feel the day spring back.'],
  shadow: ['Shadow', shadow, 'Each tower stands at the hour it must be finished. The shadow is the time.'],
  machine: ['Machine', machine, 'Every task is a steel ball. Finish one and it runs down to the bell.'],
  water: ['Water', water, 'Your day is a tank. Work fills it, finished work drains out.'],
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const built = {};
let key = 'cloth', world, many = false, done = new Set(), sound = null;
const tasks = () => (many ? [...DAY, ...MORE] : DAY);
const clock = (m) => (m >= 60 ? `${Math.floor(m / 60)}\u00a0h${m % 60 ? ` ${m % 60}\u00a0min` : ''}` : `${m}\u00a0min`);
const hour = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;

// Small made-up sounds, only when switched on.
function play(kind) {
  if (!sound) return;
  const t = sound.currentTime, out = sound.createGain(); out.connect(sound.destination);
  const tone = (f, f2, len, type, vol, at = 0) => { const o = sound.createOscillator(), g = sound.createGain(); o.type = type; o.frequency.setValueAtTime(f, t + at); o.frequency.exponentialRampToValueAtTime(f2, t + at + len); g.gain.setValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(0.001, t + at + len); o.connect(g).connect(out); o.start(t + at); o.stop(t + at + len); };
  const noise = (len, freq, vol) => { const b = sound.createBuffer(1, sound.sampleRate * len, sound.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length); const s = sound.createBufferSource(), f = sound.createBiquadFilter(), g = sound.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol; s.connect(f).connect(g).connect(out); s.start(t); };
  ({ lift: () => { tone(90, 260, 0.35, 'sine', 0.5); noise(0.3, 900, 0.15); }, land: () => { tone(110, 45, 0.35, 'sine', 0.8); }, stone: () => { noise(0.9, 320, 0.8); tone(60, 40, 0.8, 'triangle', 0.3); }, bell: () => { tone(1320, 1310, 1.6, 'sine', 0.35); tone(2790, 2770, 0.9, 'sine', 0.12); noise(0.03, 4000, 0.4); }, drain: () => { for (let i = 0; i < 7; i++) tone(260 + Math.random() * 380, 700 + Math.random() * 300, 0.12, 'sine', 0.2, i * 0.13); } })[kind]?.();
}

function show(k) {
  key = k; document.body.dataset.world = k;
  world = built[k] ??= WORLDS[k][1]({ THREE, env, calm, play, free: FREE });
  world.set(tasks(), done); layout(); draw();
  for (const b of $('worlds').children) b.setAttribute('aria-pressed', b.dataset.k === k);
}
function toggle(id) {
  if (done.has(id)) { done.delete(id); world.restore(id); } else { done.add(id); world.finish(id); }
  draw();
}
function draw() {
  const open = tasks().filter((t) => !done.has(t.id)), sum = open.reduce((s, t) => s + t.min, 0), over = sum - FREE;
  $('head').textContent = !open.length ? 'All done. The day is yours.' : over > 0 ? `This doesn’t fit. ${clock(over)} too much.` : `${clock(sum)} to do, ${clock(FREE)} free.`;
  $('why').textContent = WORLDS[key][2];
  document.body.style.setProperty('--squash', `${Math.round(142 - Math.min(sum / FREE, 1.35) * 52)}%`);
  document.body.classList.toggle('many', many);
  $('list').replaceChildren(...tasks().map((t, at) => {
    const li = document.createElement('li'), b = document.createElement('button');
    li.className = done.has(t.id) ? 'done' : ''; li.style.setProperty('--dot', t.color);
    b.setAttribute('aria-pressed', done.has(t.id));
    const i = document.createElement('i'), n = document.createElement('span'), s = document.createElement('small');
    i.textContent = done.has(t.id) ? '\u2713' : at + 1; n.textContent = t.name; s.textContent = `${clock(t.min)}, by ${hour(t.by)}`;
    b.append(i, n, s); b.onclick = () => toggle(t.id); li.append(b); return li;
  }));
  $('tags').replaceChildren(...tasks().map((t, at) => { const s = document.createElement('span'); s.textContent = at + 1; s.style.opacity = 0; s.dataset.id = t.id; return s; }));
  layout();
}

// Fits the 3D scene into the free space between the texts.
function layout() {
  const w = innerWidth, h = innerHeight, wide = w >= 860;
  renderer.setSize(w, h, false);
  const f = $('free').getBoundingClientRect(), r = wide ? { x: 430, y: 20, w: w - 450, h: h - 40 } : { x: 0, y: f.top, w, h: Math.max(f.height, 120) };
  const { camera: c, frame } = world, fov = 26; c.fov = fov;
  const perPx = Math.max((2 * frame.rx) / r.w, (2 * frame.ry) / r.h), dist = (perPx * h) / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2));
  c.position.copy(frame.target).addScaledVector(frame.dir, dist); c.lookAt(frame.target);
  c.aspect = w / h; c.near = 0.5; c.far = dist + 60;
  c.setViewOffset(w, h, w / 2 - (r.x + r.w / 2), h / 2 - (r.y + r.h / 2), w, h); c.updateProjectionMatrix();
}
addEventListener('resize', () => layout());

const ray = new THREE.Raycaster(), p = new THREE.Vector2();
let down = null;
$('c').addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
$('c').addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 12) return;
  p.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); ray.setFromCamera(p, world.camera);
  for (const hit of ray.intersectObjects(world.scene.children, true)) {
    let o = hit.object; while (o && !o.userData.task) o = o.parent;
    if (o && tasks().some((t) => t.id === o.userData.task)) { toggle(o.userData.task); return; }
  }
});

for (const [k, [name]] of Object.entries(WORLDS)) { const b = document.createElement('button'); b.textContent = name; b.dataset.k = k; b.onclick = () => show(k); $('worlds').append(b); }
$('mode').onclick = () => { many = !many; $('mode').setAttribute('aria-pressed', many); done = new Set(); world.set(tasks(), done); draw(); };
$('sound').onclick = () => { sound = sound ? null : new AudioContext(); $('sound').setAttribute('aria-pressed', !!sound); };

const v = new THREE.Vector3();
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  world.update(dt, now / 1000);
  renderer.toneMappingExposure = world.exposure ?? 1;
  renderer.render(world.scene, world.camera);
  for (const s of $('tags').children) {
    const a = !done.has(s.dataset.id) && world.anchor(s.dataset.id, v);
    s.style.opacity = a ? 1 : 0; if (!a) continue;
    a.project(world.camera);
    s.style.transform = `translate(${((a.x + 1) / 2) * innerWidth}px, ${((1 - a.y) / 2) * innerHeight}px) translate(-50%, -50%)`;
  }
});
const run = (s) => { for (let i = 0; i < s * 60; i++) world.update(1 / 60, last / 1000 + i / 60); }; // jump ahead, for pictures
window.lab = { show, run, toggle, many: () => $('mode').click(), get world() { return world; }, tasks, renderer };
show(location.hash.slice(1) in WORLDS ? location.hash.slice(1) : 'cloth');
