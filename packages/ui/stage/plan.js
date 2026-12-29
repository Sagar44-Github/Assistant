// Which window belongs to which task. One window is five minutes, twelve windows are one floor and one hour. The next task is the lowest one.
export const ROW = 12;
export function floors(tasks, goals, cap) {
  const limit = Math.round(cap / 5), size = (t) => Math.max(1, Math.round(t.min / 5)), waiting = goals.map((g) => ({ g, n: size(g) })), out = []; let at = 0, rest = tasks.reduce((s, t) => s + size(t), 0) + waiting.reduce((s, w) => s + w.n, 0);
  const gap = (n) => { if (n > 0) out.push({ id: null, x: at % ROW, y: Math.floor(at / ROW), n, h: 1, main: true }); at += n; };
  // A task can run over several floors. The person works in the biggest part. Two whole floors make one high room.
  const put = (t, n) => { rest -= n; const parts = []; let left = n; while (left > 0) { const x = at % ROW, y = Math.floor(at / ROW), high = !x && left >= ROW * 2 && !parts.some((p) => p.h > 1), k = high ? ROW : Math.min(left, ROW - x); parts.push({ id: t.id, x, y, n: k, h: high ? 2 : 1, main: false }); at += high ? k * 2 : k; left -= high ? k * 2 : k; } parts.reduce((a, b) => (b.n * b.h > a.n * a.h ? b : a)).main = true; out.push(...parts); };
  for (const t of tasks) {
    const n = size(t), r = (ROW - (at % ROW)) % ROW; // what is left on this floor
    if (r && n > r) { const fit = []; let f = 0; for (const w of waiting) if (f + w.n <= r) { fit.push(w); f += w.n; } if (limit - at - rest >= r - f) { for (const w of fit) { waiting.splice(waiting.indexOf(w), 1); put(w.g, w.n); } gap(r - f); } }
    put(t, n);
  }
  for (const w of waiting) { const r = (ROW - (at % ROW)) % ROW; if (r && w.n > r && limit - at - rest >= r) gap(r); put(w.g, w.n); }
  const used = at; if (at % ROW) gap(ROW - (at % ROW)); return { parts: out, used, limit, high: Math.max(Math.ceil(limit / ROW), Math.ceil(used / ROW)) };
}
// how much of a task still burns: the parts without a person go dark first
export const burning = (parts, u) => { let dark = Math.floor(u * parts.reduce((s, p) => s + p.n * p.h, 0) + 0.01); return new Map([...parts].reverse().map((p) => { if (p.main) return [p, true]; const off = dark >= p.n * 0.9; if (off) dark -= p.n; return [p, !off]; })); };
