import { THREE, lerp, smooth, ease, clamp, shiftCamera } from './kit.js';
import { PANE, FLOOR, HIGH, DEEP, V, setEnv } from './rooms.js';
import { build, extra, empty, lecture, lobby, LOOKS } from './scenes.js';
import { facade, glass, limit, WIDE, GROUND, level } from './front.js';
import { Person } from './people.js';
import { sky } from './stage.js';
import { floors, burning, ROW } from './plan.js';
import { day } from './day.js';
import { potted } from './plants.js';
import { air, ledges } from './air.js';
import { Batch } from './kit.js';
export { WIDE, GROUND, level };
// Today. One floor is one hour, one window is five minutes. The next task is the lowest room. Everything here is read from the day the page hands in.
const USUAL = { rain: 1, snow: 0, cloud: 0.5, fog: 0, storm: 0, white: 0, leaf: 0, moth: 0 };
const SPOT = [9.27, 6.18, 12.1, 8.5, 10.05, 6.95, 5.4, 11.35]; // beside the pillars and between them, never in front of the door
const MOVING = (w) => !['work', 'gone'].includes(w.state), HERE = ['work', 'enter', 'arrive'], C = new THREE.Color(), hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);
const off = (w, quick, box) => { if (quick ? w.state !== 'gone' : HERE.includes(w.state)) w.finish(quick, box); }, on = (w, quick) => { if (quick ? w.state !== 'work' : !HERE.includes(w.state)) w.back(quick); };
export const trash = (S) => S.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) m?.dispose?.(); o.shadow?.map?.dispose(); });

// ---------- somebody whose task found no room waits at the door ----------
const SPOTS = [[4.62, 2.05, -0.5], [5.5, 1.62, -0.95], [2.75, 2.2, 0.35], [7.2, 2.0, -0.7]], COATS = ['#2c2f34', '#4a3a30', '#39424c', '#45433a'];
class Waiter {
  constructor(t, i) { this.id = t.id; const P = (this.p = new Person({ ...(LOOKS[t.scene] ?? LOOKS.wait), wear: 'coat', glasses: false, top: COATS[i % 4], under: '#5a4a3c' })); this.i = i; this.spot = SPOTS[i % 4]; P.pos.set(this.spot[0], 0, this.spot[1]); P.yaw = this.spot[2]; const m = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.28, 0.03), new THREE.MeshLambertMaterial({ color: ['#7b2f26', '#3b4a5a', '#6d5a3c', '#3b4a3a'][i % 4] })); m.position.set(0, 0.1, 0.03); m.castShadow = true; P.handL.add(m); }
  update(dt, t, door) {
    const P = this.p, q = P.rest(), [x, z, yaw] = this.spot, c = (t + this.i * 5.3) % 15;
    if (this.way) { const to = this.way[0]; if (to.z < 1) door.want = 1; if (P.walk(to, dt, 1.5) < 0.14) { this.way.shift(); if (!this.way.length) this.gone = true; } }
    else { q.L = V(0.2, 0.86, 0.1); q.dL = V(0, -1, 0.1); q.nL = V(-1, 0, 0); q.gL = 'hold'; if (this.i % 2 === 0 && c < 8) { q.R = V(-0.05, 1.12, 0.25); q.dR = V(0.7, 0.5, 0.5); q.nR = V(0.1, 0.35, -1); q.gR = 'hold'; q.hp = 0.42; } else if (c < 12) { q.hp = -0.45; q.hy = 0.25 - 0.5 * (this.i % 2); } else { q.hy = this.i % 2 ? -0.6 : 0.6; } q.side = 0.05 * Math.sin(t * 0.33 + this.i); q.quick = 5; P.turn(yaw + 0.3 * Math.sin(t * 0.17 + this.i * 2), dt, 2); }
    P.apply(dt);
  }
  leave(inside) { this.way = inside ? [V(1.55, 0, 1.5), V(1.55, 0, 0.2), V(1.55, 0, -1.6)] : [V(this.p.pos.x + 1.4, 0, 2.3), V(WIDE + 9, 0, 2.2)]; }
}

export class Tower {
  constructor(env) { setEnv(env); Object.assign(this, { cam: new THREE.PerspectiveCamera(), sky: sky(), rooms: [], units: new Map(), pool: new Map(), waits: [], crowd: new Map(), look: { water: -1, expo: 1.05, bloom: 0.3, wet: 1 }, par: { x: 0, y: 0, gx: 0, gy: 0 }, pos: V(), k: 0, turn: 0, shot: 'all', zoom: null, high: 4, mood: { dawn: 0, city: 1, blind: 0, door: 0, ...USUAL }, goal: { dawn: 0, city: 1, blind: 0, door: 0, ...USUAL }, doors: 0 }); }
  outside(rows) { if (this.rows === rows) return; this.rows = rows; if (this.front) { for (const W of this.crowd.values()) this.front.remove(W.p.group); trash(this.front); trash(this.glass); } this.front = facade(rows, 0); this.glass = glass(rows); this.front.userData.lamp.shadow.autoUpdate = false; this.front.userData.lamp.shadow.needsUpdate = true; for (const W of this.crowd.values()) this.front.add(W.p.group); for (const R of [...this.rooms, this.hall, this.desk]) if (R) R.spill = null; }
  // rooms that are not needed now stay for a while: after an undo they are back at once
  take(key) { const R = this.pool.get(key); if (R) { this.pool.delete(key); R.placed = false; } return R; }
  keep(R) { this.pool.set(R.key, R); while (this.pool.size > 8) { const [k, o] = this.pool.entries().next().value; this.pool.delete(k); trash(o.scene); } }
  until(f) { return new Promise((r) => this.waits.push([f, r])); }
  // The building follows the plan. People whose task is gone leave first, then the rooms change.
  async sync(quick = this.still, step = async () => {}, first = false) {
    const my = ++this.turn, old = () => my !== this.turn, today = day.tasks, more = day.goals, all = new Map([...today, ...more].map((t) => [t.id, t])), P = floors(today, more, day.capacity); quick ||= first;
    for (const [id, U] of this.units) { const t = all.get(id); if (!t) off(U.worker, quick, true); else { U.t = t; U.goal = t.u || (t.type === 'goal' ? 0.4 : 0); t.done ? off(U.worker, quick) : on(U.worker, quick); this.dim(U, quick); } }
    const left = () => old() || [...this.units].every(([id, U]) => all.has(id) || U.worker.state === 'gone'); if (!quick && !left()) await this.until(left); if (old()) return;
    this.P = P; this.high = Math.max(P.high, 2); const rows = Math.max(7, this.high + 2), next = [], want = P.parts.map((p) => { const t = all.get(p.id); return { p, t, key: t ? `${t.id} ${p.main ? 'm' : 'x'} ${t.scene} ${p.n} ${p.h}` : `gap ${p.n}` }; }); this.outside(rows); for (let y = Math.ceil(P.used / ROW); y < rows; y++) want.push({ p: { id: null, x: 0, y, n: ROW, h: 1 }, key: `gap ${ROW}` });
    const place = (R, w) => { const x = w.p.x * PANE, y = level(w.p.y); if (!R.placed || R.x0 !== x || R.y !== y) { R.isNew = !R.placed; R.put(x, y); R.placed = true; R.gain = R.isNew ? 1 : 0; } R.part = w.p; R.id = w.t?.id ?? null; R.time(); };
    if (first) { want.sort((a, b) => !!b.t - !!a.t); this.rooms = next; } limit(this.front, P.limit); this.front.userData.line.visible = P.limit > 0;
    for (const w of want) { let R = this.rooms.find((r) => r.key === w.key && !next.includes(r)) ?? this.take(w.key); if (!R) { R = w.t ? (w.p.main ? build : extra)(w.t.scene ?? 'desk', w.p.n, { double: w.p.h > 1, seed: hash(w.t.id) + w.p.y }) : empty(w.p.n, 80 + w.p.y * 3 + w.p.x); R.key = w.key; if (!w.t) R.lights(false, 0, true); if (first) { place(R, w); this.wake(R, w.t, true, true); } await step(); if (old()) { if (!first) this.keep(R); return; } } next.push(R); }
    for (const r of this.rooms) if (!next.includes(r)) this.keep(r); const before = this.units; this.rooms = next; this.units = new Map(); next.forEach((R, i) => place(R, want[i]));
    for (const t of all.values()) { const mine = next.filter((r) => r.id === t.id), room = mine.find((r) => r.part.main), U = { id: t.id, t, rooms: mine, room, worker: room.worker, goal: t.u || (t.type === 'goal' ? 0.4 : 0) }; this.units.set(t.id, U); if (room.isNew && !first) { this.wake(room, t, quick || before.has(t.id)); } room.isNew = false; this.dim(U, quick || first); }
    this.ground(); this.pots(); this.weather(quick); this.signs(); this.blinds(); this.guests(quick); if (this.guest && this.units.has(this.guest.id)) this.unvisit(); if (this.zoom && !this.get(this.zoom)) this.focus(null); else this.go();
  }
  // a new room: on the first look the lamps go on one after the other, later the person comes in and switches them on
  wake(R, t, quick, first) { const w = R.worker; if (w) { w.u = t.u || (t.type === 'goal' ? 0.4 : 0); w.others = []; if (t.done) return w.finish(true); if (w.state !== 'work') w.back(true); if (!quick) { w.finish(true); w.back(false); return; } } if (first && t) { for (const l of R.lamps) { l.k = 0; l.goal = 0; } R.lights(true, 0.14); } }
  dim(U, quick) { const b = burning(U.rooms.map((r) => r.part), U.goal), ex = U.rooms.filter((r) => r !== U.room); U.worker.others = ex.filter((r) => b.get(r.part)); if (U.t.done) { if (quick) for (const r of ex) { r.lights(false, 0, true); r.on = false; } return; } for (const r of ex) { const want = !!b.get(r.part); if (r.on !== want) { r.on = want; r.lights(want, 0.1, quick); } } }
  // what is special right now, shown by things a room really has
  signs() { const first = day.tasks.find((t) => !t.done)?.id, late = day.late; for (const U of this.units.values()) { const lead = U.id === first; for (const R of U.rooms) { R.gainGoal = lead ? 1 : U.t.type === 'goal' ? 0.62 : 0.78; R.coldGoal = late && lead ? 1 : 0; R.time(); } U.worker.late = late && lead; U.room.risk = !!U.t.risk; U.room.attnGoal = lead && !late && U.t.by && U.t.by - day.now < 45 ? 1 : 0; } const n = day.now, over = day.tasks.length > 0 && !first; Object.assign(this.goal, { dawn: n >= 240 && n < 600 ? smooth(600, 420, n) : over ? 0.16 : 0, city: day.offline ? 0 : 1, blind: day.sick ? 1 : 0, door: over ? 1 : 0 }); }
  show(ids = []) { this.breathe = ids; if (!ids.length) this.signs(); }
  blinds() { const U = this.front.userData, M = new THREE.Matrix4(), lit = new Set(); for (const u of this.units.values()) if (!u.t.done) for (const R of u.rooms) for (let y = 0; y < R.part.h; y++) for (let x = 0; x < R.part.n; x++) lit.add((R.part.y + y) * ROW + R.part.x + x); for (let i = 0; i < ROW * this.rows; i++) { M.makeTranslation(((i % ROW) + 0.5) * PANE, level((i / ROW) | 0) + HIGH - 0.03, -0.06); if (lit.has(i)) M.scale(new THREE.Vector3(0, 0, 0)); U.blinds.setMatrixAt(i, M); } U.blinds.instanceMatrix.needsUpdate = true; }
  // The ground floor belongs to what is fixed: the next event of the day. Left of it sits the night watch.
  ground() { const e = day.event, kind = !e || day.sick ? 'none' : e.scene; this.desk ??= lobby().put(0, 0.42); if (this.hallIs === kind) return; if (this.hall) trash(this.hall.scene); this.hallIs = kind; const R = (this.hall = kind === 'lecture' ? lecture() : kind === 'none' ? empty(9, 7) : build(kind, 9, { seed: 31 })); if (kind === 'none') R.lights(false, 0, true); if (R.sash) R.sash.visible = false; R.gain = R.gainGoal = 0.7; R.put(3 * PANE, 0.42); R.time(); if (R.worker) R.worker.u = 0.5; this.event = e; }
  // the weather of the real city: rain, snow, clouds, fog. Nothing known: a fine rain, as always
  weather(quick) {
    const s = day.sky, U = this.front.userData; Object.assign(this.goal, s ? { rain: s.rain, snow: s.snow, cloud: s.cloud, fog: s.fog, storm: s.storm ? 1 : 0, white: s.white, leaf: s.season && !s.rain && !s.snow ? 1 : 0, moth: s.warm ? 1 : 0 } : USUAL); if (quick) for (const k in USUAL) this.mood[k] = this.goal[k];
    if (!U.air) { U.air = air(U.lampAt); U.ledges = ledges(this.rows); this.front.add(U.air.m, U.ledges); } if (s?.season) U.air.u.tone.value.set(s.season === 'autumn' ? '#b5622a' : '#d9a3ad');
  }
  // what is finished stays: up to eight plants along the wall
  pots() {
    const l = (day.plants ?? []).slice(0, SPOT.length), key = JSON.stringify(l); if (this.potted?.key === key && this.potted.on === this.front) return; if (this.potted?.on === this.front) { this.front.remove(this.potted.g); trash(this.potted.g); }
    const g = new THREE.Group(), s = new Batch(6); l.forEach((p, i) => potted(s, p.seed, SPOT[i], 0, 0.66, lerp(0.95, 1.75, p.size))); if (l.length) s.build(g); this.front.add(g); this.front.userData.lamp.shadow.needsUpdate = true; this.potted = { key, g, on: this.front };
  }
  guests(quick) { const who = day.waiting.slice(0, 4), ids = new Set(who.map((t) => t.id)); for (const [id, W] of this.crowd) if (!ids.has(id) && !W.way) { if (quick) { this.front.remove(W.p.group); this.crowd.delete(id); } else W.leave(this.units.has(id)); } let i = 0; for (const t of who) { while ([...this.crowd.values()].some((w) => w.i === i && w.id !== t.id)) i++; if (!this.crowd.has(t.id)) { const W = new Waiter(t, i); this.crowd.set(t.id, W); this.front.add(W.p.group); } i++; } }

  // ---------- the camera ----------
  rect() {
    const L = this.L, asp = L.stage.w / L.stage.h, T = this.get(this.zoom); if (this.shot === 'door' && !T) { const h = Math.max(5.6, 7.2 / asp); return { x: 4.0, y: -0.75 + h / 2, w: h * asp, h, px: 4.6, py: 2.2, d: 15, plane: 0 }; }
    if (this.shot === 'event' && !T) { const R = this.hall, f = R.focus, w = Math.max(f.w + 0.6, 3 * asp); return { x: R.x0 + f.x, y: 1.95, w, h: w / asp, px: R.x0 + f.x + 0.8, py: 1.9, d: 10, plane: -1 }; }
    if (!T) { const top = level(this.high) + 0.5, low = -0.9, w = Math.max(WIDE + 1.9, (top - low) * asp), h = w / asp; return { x: WIDE / 2, y: Math.max(low + h / 2, (top + low) / 2), w, h, px: WIDE / 2 + 1.2, py: 7.5, d: 34, plane: 0 }; }
    const R = T.room, f = R.focus; let x = f.x, w = Math.max(f.w, 2.5 * asp), y = f.y; if (this.leaving) { const a = R.door.x - 0.5, b = T.worker.act.home.x + 0.6; x = (a + b) / 2; w = Math.max(Math.abs(b - a) + 0.4, 2.7 * asp); y = 1.4; } return { x: R.x0 + x, y: R.y + y, w, h: w / asp, px: R.x0 + x + 0.35, py: R.y + 1.5, d: this.leaving ? 9.5 : 7.4, plane: -1.4 };
  }
  get(id) { return id ? this.units.get(id) ?? (this.guest?.id === id ? this.guest : null) : null; }
  focus(id) { const was = this.get(this.zoom); if (was && this.zoom !== id) { was.room.slideGoal = 0; was.worker.person.detail(false); } this.zoom = id; this.leaving = 0; const U = this.get(id); if (U) { U.room.slideGoal = 1; U.worker.person.detail(true); } this.go(); }
  // a task of another day: its room is ready on the top floor, but nobody is there yet and the light is off
  visit(t) { if (this.units.has(t.id)) return; if (this.guest && (this.guest.id !== t.id || this.guest.scene !== t.scene)) this.unvisit(); if (!this.guest) { const R = build(t.scene ?? 'desk', 7, { seed: hash(t.id) }); R.put(2 * PANE, level(this.rows - 1)); R.part = { x: 2, y: this.rows - 1, n: 7, h: 1 }; R.worker.finish(true); R.lights(false, 0, true); R.time(); R.dusk = 2.3; R.doorGoal = 0.42; this.guest = { id: t.id, scene: t.scene, t, room: R, rooms: [R], worker: R.worker, goal: 0 }; } }
  unvisit() { if (this.guest) { trash(this.guest.room.scene); this.guest = null; } }
  look2(shot) { if (this.shot === shot && !this.zoom) return; this.shot = shot; if (this.zoom) this.focus(null); else this.go(); }
  go(quick) { if (!this.L) return; this.from = this.now ? { ...this.now } : null; this.k = quick || !this.from || this.still ? 1 : 0; }
  layout(L) { this.L = L; this.go(true); }
  point(x, y) { this.par.gx = x; this.par.gy = y; }
  hit(px, py) { if (!this.eye) return null; const x = this.eye.left + px / this.eye.s, y = this.eye.top - py / this.eye.s; if (x < -0.3 || x > WIDE + 0.3) return null; if (y < GROUND - 0.3 && y > 0) return x < 3 * PANE ? '@desk' : '@event'; for (const R of this.rooms) if (R.id && x > R.x0 && x < R.x1 && y > R.y - 0.3 && y < R.y + R.H + 0.1) return R.id; return null; }
  update(dt, t) {
    const L = this.L; if (!L) return; this.k = Math.min(1, this.k + dt / (this.zoom ? 1.5 : 1.25)); const to = this.rect(), k = this.k < 1 ? this.k ** 3 * (this.k * (6 * this.k - 15) + 10) : 1, n = (this.now ??= { ...to }), f = this.from ?? to; for (const q in to) n[q] = ['w', 'h', 'd'].includes(q) ? Math.exp(lerp(Math.log(f[q]), Math.log(to[q]), k)) : lerp(f[q], to[q], k);
    const p = this.par, near = smooth(16, 5, n.w); p.x = ease(p.x, p.gx, dt, 3); p.y = ease(p.y, p.gy, dt, 3); const idle = this.still ? 0 : 1, sx = lerp(3.4, 0.5, near), dx = (p.x + 0.35 * Math.sin(t * 0.13) * idle) * sx, dy = (p.y * 0.6 + 0.2 * Math.sin(t * 0.09) * idle) * lerp(1.6, 0.25, near);
    this.pos.set(n.px + dx, n.py + dy, n.d + n.plane); { const s = shiftCamera(this.cam, this.pos, n, L.stage, L.w, L.h, n.plane, 0.3, 160), kk = this.pos.z / n.d, l = n.x - (L.stage.x + L.stage.w / 2) / s, tp = n.y + (L.stage.y + L.stage.h / 2) / s; this.eye = { s: s / kk, left: this.pos.x + (l - this.pos.x) * kk, top: this.pos.y + (tp - this.pos.y) * kk }; }
    const e = this.eye, x0 = e.left - 0.6, x1 = e.left + L.w / e.s + 0.6, y1 = e.top + 0.6, y0 = e.top - L.h / e.s - 0.6, U = this.front.userData, m = this.mood, g = this.goal; for (const q in m) m[q] = this.still ? g[q] : ease(m[q], g[q], dt, q === 'blind' ? 1.6 : 1.1);
    this.sky.follow(this.cam); const S = this.sky.u; S.t.value = t; S.dawn.value = m.dawn; S.city.value = m.city; this.glass.userData.u.cx.value = this.pos.x; U.hemi.intensity = 0.42 + 0.75 * m.dawn; for (const h of U.homes) h.material.color.setScalar(0.06 + 0.94 * m.city); U.red.material.color.setRGB(2 * m.city * (Math.sin(t * 1.6) > -0.2 ? 1 : 0.1), 0.2 * m.city, 0.1 * m.city);
    U.blind.value = m.blind; U.blinds.visible = m.blind > 0.01; U.rain.t.value = t; U.rain.k.value = smooth(0, 0.9, m.rain) * (1 - near) * (1 - m.dawn) * (this.still ? 0 : 1); U.haze.material.opacity = (1 - 0.8 * near) * (1 + 0.7 * m.fog);
    S.cloud.value = m.cloud; S.fog.value = m.fog; U.mist.density = 0.8 * m.fog / this.pos.z; S.flash.value = this.still || m.storm < 0.5 ? 0 : 0.5 * Math.exp(-(t % 17) * 2.4); this.look.wet = lerp(0.24, 1, clamp(Math.max(m.rain * 1.6, m.fog * 0.6, m.white * 0.5)));
    if (U.air) { const A = U.air, on = (1 - near) * (this.still ? 0 : 1); A.u.t.value = t; A.u.snow.value = m.snow * on; A.u.leaf.value = m.leaf * on; A.u.moth.value = m.moth * on; A.u.px.value = this.eye.s * this.pos.z * Math.min(globalThis.devicePixelRatio ?? 1, 2); A.m.visible = A.u.snow.value + A.u.leaf.value + A.u.moth.value > 0.02; if (Math.abs((U.white ?? 0) - m.white) > 0.01) U.ledges.userData.set((U.white = m.white)); }
    for (const T of this.units.values()) if (Math.abs(T.worker.u - T.goal) > 0.001) T.worker.u = ease(T.worker.u, T.goal, dt, 1.6);
    for (const id of this.breathe ?? []) for (const R of this.units.get(id)?.rooms ?? []) R.gainGoal = this.still ? 0.14 : 0.12 + 0.42 * (0.5 + 0.5 * Math.sin(t * 2.6)); // these would go dark: they breathe until you decide
    const calm = this.still && t > (this.calm ??= t + 1.5); if (!this.still) this.calm = undefined; for (const R of [...this.rooms, this.desk, this.hall, this.guest?.room]) { if (!R) continue; if (this.guest && !R.id && R !== this.guest.room && R.y === this.guest.room.y) { R.seen = false; continue; } R.seen = R.x1 > x0 && R.x0 < x1 && R.y + R.H > y0 && R.y < y1; if (R.seen || (R.worker && MOVING(R.worker))) R.update(dt, t, near > 0.5 && R.seen, calm); }
    // people on the street, the doors, and the light that falls out of the windows
    const door = { want: m.door }; for (const [id, W] of this.crowd) { W.update(dt, t, door); if (W.gone) { this.front.remove(W.p.group); this.crowd.delete(id); } } if (this.crowd.size && (this.beat = (this.beat ?? 0) + 1) % 2) U.lamp.shadow.needsUpdate = true; this.doors = ease(this.doors, door.want, dt, 3); U.doors[0].rotation.y = -this.doors * 1.35; U.doors[1].rotation.y = this.doors * 1.35;
    this.spill(U); const o = this.get(this.zoom)?.room; if (o) this.glass.userData.u.open.value.set(o.x0, o.x1, o.y, o.slide); else this.glass.userData.u.open.value.w = ease(this.glass.userData.u.open.value.w, 0, dt, 4);
    { const q = 1 - 0.8 * near, d = 1 - 0.75 * m.dawn; U.lamp.intensity = 95 * (1 - 0.6 * near) * d; U.halo.intensity = 9 * q * d; U.bulb.color.setRGB(5 * q * d, 3.4 * q * d, 1.9 * q * d); }
    const kerb = this.pos.y + (0 - this.pos.y) * (this.pos.z / (this.pos.z - 3.6)); this.look.water = 1 - ((e.top - kerb) * e.s) / L.h; // the wet street starts at the kerb
    this.waits = this.waits.filter(([f2, r]) => !f2() || r());
  }
  spill(U) { let a = false, b = false; const one = (R, set) => { const k = R.level * (0.3 + 0.7 * R.gain), w = R.x0 + R.y * 99; if (R.spill && Math.abs(R.spill[0] - k) < 0.005 && R.spill[1] === w) return false; R.spill = [k, w]; C.copy(R.tone?.spot ?? R.tone?.f1 ?? C.setRGB(0, 0, 0)).multiplyScalar(k * 0.62); set(R); return true; }; for (const R of this.rooms) a = one(R, () => { for (let y = 0; y < R.part.h; y++) for (let x = 0; x < R.part.n; x++) U.spill.setColorAt((R.part.y + y) * ROW + R.part.x + x, C); }) || a; if (a) U.spill.instanceColor.needsUpdate = true; for (const [R, i, n] of [[this.desk, 0, 3], [this.hall, 3, 9]]) if (R) b = one(R, () => { C.multiplyScalar(0.8); for (let x = 0; x < n; x++) U.pool.setColorAt(i + x, C); }) || b; if (b) U.pool.instanceColor.needsUpdate = true; }
  draw(stage) { const c = this.cam, l = [[this.front, c]]; for (const R of [...this.rooms, this.desk, this.hall, this.guest?.room]) if (R?.seen) l.push([R.scene, c]); l.push([this.sky.scene, c], [this.glass, c]); stage.several(l); }
  place(y) { return this.eye ? (this.eye.top - y) * this.eye.s : 0; }
  lineAt() { const n = this.P?.limit ?? 48; return level(Math.ceil(n / ROW)) - 0.112; }
  skip() { for (const { worker: w } of this.units.values()) if (MOVING(w)) (HERE.includes(w.state) ? w.back(true) : w.finish(true, w.box)); for (const [id, W] of this.crowd) if (W.way) { this.front.remove(W.p.group); this.crowd.delete(id); } this.k = 1; }
  busy() { return [...this.units.values()].some((T) => MOVING(T.worker)); }
}
