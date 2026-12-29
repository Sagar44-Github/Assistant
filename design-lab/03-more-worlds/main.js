import * as THREE from 'three';
import { light } from '../02-second-round/light.js';
import { liquid } from '../02-second-round/liquid.js';
import { dunes } from './dunes.js';
import { windows } from './windows.js';
import { depth } from './depth.js';

const DAY = [{ id: 'chem', name: 'Chemistry notes', min: 95, by: '1 PM' }, { id: 'bank', name: 'Call the bank', min: 15, by: '4 PM' }, { id: 'report', name: 'Report draft', min: 120, by: '6 PM' }];
const MORE = [{ id: 'hist', name: 'History reading', min: 60, by: '8 PM' }, { id: 'phys', name: 'Physics problems', min: 110, by: '9 PM' }];
const FREE = 300, WORLDS = { light: ['Light', light], liquid: ['Liquid', liquid], dunes: ['Dunes', dunes], windows: ['Windows', windows], depth: ['Depth', depth] };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;

const built = {}, done = new Set(), mouse = new THREE.Vector2(), look = new THREE.Vector2();
let key, world, full = false;
const tasks = () => (full ? [...DAY, ...MORE] : DAY);
const clock = (m) => (m >= 60 ? `${Math.floor(m / 60)}\u00a0h${m % 60 ? ` ${m % 60}\u00a0min` : ''}` : `${m}\u00a0min`);

function draw() {
  const open = tasks().filter((t) => !done.has(t.id)), left = FREE - open.reduce((s, t) => s + t.min, 0);
  $('head').textContent = !open.length ? 'Nothing left today' : left < 0 ? `${clock(-left)} more than the day holds` : `${clock(left)} still free`;
  $('list').replaceChildren(...tasks().map((t) => {
    const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('span'), s = document.createElement('small');
    li.className = done.has(t.id) ? 'done' : t === open[0] ? 'next' : ''; b.setAttribute('aria-pressed', done.has(t.id));
    n.textContent = t.name; s.textContent = done.has(t.id) ? 'done' : `${clock(t.min)}, by ${t.by}`;
    b.append(n, s); b.onclick = () => toggle(t.id); li.append(b); return li;
  }));
  world.set(tasks(), done, FREE); layout();
}
function toggle(id) { done.has(id) ? done.delete(id) : done.add(id); draw(); }
function show(k) {
  key = k; document.body.dataset.world = k; $('labels').replaceChildren(); world = built[k] ??= WORLDS[k][1]({ THREE, renderer, calm });
  for (const b of $('nav').children) if (b.dataset.k) b.setAttribute('aria-pressed', b.dataset.k === k);
  draw();
}
function layout() {
  const w = innerWidth, h = innerHeight , bottom = $('list').getBoundingClientRect().top, top = $('head').getBoundingClientRect().bottom;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * (world.scale ?? 1)); renderer.setSize(w, h, false);
  world.layout(w, h, w >= 900 ? 0 : 1 - bottom / h, 1 - top / h);
}
for (const [k, [name]] of Object.entries(WORLDS)) { const b = document.createElement('button'); b.textContent = name; b.dataset.k = k; b.onclick = () => show(k); $('nav').append(b); }
{ const b = document.createElement('button'); b.textContent = 'Overload the day'; b.setAttribute('aria-pressed', false); b.onclick = () => { full = !full; done.clear(); b.setAttribute('aria-pressed', full); draw(); }; $('more').append(b); }
addEventListener('resize', layout);
addEventListener('pointermove', (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2));
let from = null; $('c').addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; });
$('c').addEventListener('pointerup', (e) => { if (!from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 12) return; const id = world.pick(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)); if (id && tasks().some((t) => t.id === id)) toggle(id); });

let last = performance.now(), time = 0;
const step = (dt) => { time += dt; look.lerp(mouse, 1 - Math.exp(-dt * 2)); world.update(dt, time, calm ? { x: 0, y: 0 } : { x: look.x + Math.sin(time * 0.21) * 0.35, y: look.y + Math.sin(time * 0.17) * 0.25 }); };
renderer.setAnimationLoop((now) => { step(Math.min((now - last) / 1000, 0.05)); last = now; world.render(); name(); });
// a few worlds want the task names inside the picture
function name() { const list = world.labels?.() ?? [], box = $('labels'); while (box.children.length < list.length) box.append(document.createElement('span')); [...box.children].forEach((s, i) => { const l = list[i]; s.style.opacity = l?.show ? 1 : 0; if (l) { s.textContent = tasks().find((t) => t.id === l.id)?.name ?? ''; s.style.transform = `translate(${((l.x + 1) / 2) * innerWidth}px, ${((1 - l.y) / 2) * innerHeight}px) translateY(-50%)`; } }); }
window.lab = { show, toggle, full: () => $('more').lastChild.click(), run: (s) => { for (let i = 0; i < s * 60; i++) step(1 / 60); world.render(); name(); }, get world() { return world; }, renderer };
show(location.hash.slice(1) in WORLDS ? location.hash.slice(1) : 'light');
