// Trees, graphs, state diagrams, axes and other things that many drawings share.
import { bowed, Draw, wide, type Tone, type XY } from './scene'
import { neat, upTo } from './read'

/* ---------- trees ---------- */

export interface Twig {
  s: string; kids?: (Twig | null)[]
  /** Beside the node, and under it. */
  by?: string; under?: string
  c?: Tone; fill?: Tone; /** On the line leading to it. */ edge?: string
  /** Its words are part of the answer. */ hide?: boolean
  /** The whole node, and the line to it, are. */ ans?: boolean
  box?: boolean; /** Left out, as a branch that needn't be looked at. */ cut?: boolean; tri?: boolean; id?: string
}
export interface Trunk { x?: number; y?: number; r?: number; tall?: number; gap?: number; id?: string; size?: number; /** Places to write in, with nothing in them. */ blank?: boolean }
/** Draw a tree with its top left at x, y. A single child leans to its own side. */
export function trunk(d: Draw, root: Twig | null, o: Trunk = {}): { w: number; h: number; at: Map<Twig, XY> } {
  const { r = 17, tall = 62, gap = 16, id = 'n', size = 15 } = o, at = new Map<Twig, XY>(), rel = new Map<Twig, number>()
  if (!root) return { w: 0, h: 0, at }
  const half = (t: Twig) => Math.max(r, t.s && !t.tri ? wide(t.s, size) / 2 + (t.box ? 8 : 7) : r) + (t.by ? wide(t.by, 12) + 2 : 0) / 1
  const lay = (t: Twig): { l: number[]; r: number[] } => {
    const kids = t.kids ?? [], me = half(t), parts: { t: Twig | null; x: number }[] = [], L: number[] = [], R: number[] = []
    if (!kids.some(k => k)) return { l: [-me], r: [me] }
    for (const k of kids) {
      const c = k ? lay(k) : { l: [-r * 0.5], r: [r * 0.5] }
      let x = 0
      if (parts.length) c.l.forEach((v, i) => { if (R[i] !== undefined) x = Math.max(x, R[i] - v + gap) })
      if (parts.length) x = Math.max(x, parts[parts.length - 1].x + r)
      c.l.forEach((v, i) => { L[i] = Math.min(L[i] ?? Infinity, x + v); R[i] = Math.max(R[i] ?? -Infinity, x + c.r[i]) })
      parts.push({ t: k, x })
    }
    const mid = (parts[0].x + parts[parts.length - 1].x) / 2
    for (const p of parts) if (p.t) rel.set(p.t, p.x - mid)
    return { l: [-me, ...L.map(v => v - mid)], r: [me, ...R.map(v => v - mid)] }
  }
  const out = lay(root), left = -Math.min(...out.l), x0 = (o.x ?? 0) + left, y0 = (o.y ?? 0) + r
  let n = 0, deep = 0
  const later: (() => void)[] = []
  /** From the middle of a node to its edge, on the way to another. */
  const rim = (t: Twig, dx: number, dy: number): number => { const w = Math.max(r, t.s && !t.tri ? wide(t.s, size) / 2 + 7 : r), h = t.box ? r - 2 : r, L = Math.hypot(dx, dy); return t.box || w > r + 1 ? L * Math.min(w / Math.max(1e-6, Math.abs(dx)), h / Math.max(1e-6, Math.abs(dy))) : r }
  const go = (t: Twig, x: number, y: number, up: XY | null, level: number, by?: Twig) => {
    deep = Math.max(deep, level); at.set(t, [x, y])
    const key = t.id ?? `${id}${n++}`, w = Math.max(r, t.s ? wide(t.s, size) / 2 + 7 : r), pill = w > r + 1
    if (up) {
      const dx = x - up[0], dy = y - up[1], L = Math.hypot(dx, dy), ra = rim(by!, dx, dy), rb = t.tri ? r : rim(t, dx, dy), a: XY = [up[0] + (dx / L) * ra, up[1] + (dy / L) * ra], b: XY = [x - (dx / L) * (t.tri ? 0 : rb), y - (dy / L) * rb]
      d.line(a, b, { ans: t.ans })
      if (t.cut) { d.line(a, b, { c: 'paper', w: 3, ans: true }); d.line(a, b, { c: 'faint', dash: true, ans: true }); const m: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; d.line([m[0] - 7, m[1] - 4], [m[0] + 7, m[1] + 4], { c: 'wrong', w: 2, ans: true }); d.line([m[0] - 7, m[1] + 1], [m[0] + 7, m[1] + 9], { c: 'wrong', w: 2, ans: true }) }
      if (t.edge) d.word(t.edge, (a[0] + b[0]) / 2 + (dx < -2 ? -9 : 9), (a[1] + b[1]) / 2 - 2, { size: 12.5, c: 'key', bold: true, halo: true, ans: t.ans })
    }
    if (t.tri) { d.path([[x, y - r], [x + r + 3, y + r + 6], [x - r - 3, y + r + 6]], { shut: true, fill: t.fill ?? 'tint', c: t.c ?? 'rule', ans: t.ans }); d.word(t.s, x, y + 6, { size: 13, ans: t.ans }) }
    else {
      if (t.box || pill) d.rect(x - w, y - r + (t.box ? 2 : 0), 2 * w, 2 * r - (t.box ? 4 : 0), { r: t.box ? 4 : r, c: t.c ?? 'rule', fill: t.fill, ans: t.ans })
      else d.oval(x, y, r, r, { c: t.c ?? 'rule', fill: t.fill, ans: t.ans, w: t.c ? 2 : 1.5 })
      if (t.ans) d.word(t.s, x, y, { size, ans: true, c: 'answer' })
      else d.slot(key, x - w, y - r, 2 * w, 2 * r, { round: !pill && !t.box, size, ...(o.blank ? {} : t.hide ? { answer: t.s } : t.s ? { given: t.s } : {}) })
    }
    // Last of all, or the lines to the children would run through them.
    if (t.by) later.push(() => d.word(t.by!, x + w + 3, y - r * 0.75, { size: 12, at: 'start', c: 'key', ans: true, halo: true }))
    if (t.under) later.push(() => d.word(t.under!, x, y + r + 9, { size: 11.5, c: 'answer', ans: true, halo: true }))
    for (const k of t.kids ?? []) if (k) go(k, x + rel.get(k)!, y + tall, [x, y], level + 1, t)
  }
  go(root, x0, y0, null, 0); later.forEach(f => f())
  return { w: left + Math.max(...out.r), h: 2 * r + deep * tall, at }
}

/* ---------- graphs ---------- */

/** Places for nodes on a ring, the first at the top. */
export const ring = (n: number, r: number, turn = -90): XY[] => upTo(n).map(i => { const t = ((turn + (360 * i) / n) * Math.PI) / 180; return [r * Math.cos(t), r * Math.sin(t)] })
/**
 * Places such that nodes joined by few steps stand near each other. Every pair is pulled to a distance that
 * goes by the steps between them, until nothing moves much. It begins on a ring, so it comes out the same each time.
 */
export function spring(n: number, pairs: readonly (readonly [number, number])[], unit = 96): XY[] {
  if (n < 3) return n === 1 ? [[0, 0]] : [[0, 0], [unit * 1.2, 0]]
  const far = upTo(n).map(() => new Array<number>(n).fill(Infinity)), near = upTo(n).map(() => [] as number[])
  for (const [a, b] of pairs) if (a !== b) { near[a].push(b); near[b].push(a) }
  for (let s = 0; s < n; s++) { far[s][s] = 0; const q = [s]; for (let i = 0; i < q.length; i++) for (const v of near[q[i]]) if (far[s][v] === Infinity) { far[s][v] = far[s][q[i]] + 1; q.push(v) } }
  let p = ring(n, unit * Math.max(1, n / 6))
  for (let k = 0; k < 260; k++) {
    p = p.map((q, i) => {
      let x = 0, y = 0, all = 0
      for (let j = 0; j < n; j++) if (j !== i) {
        const want = unit * (far[i][j] === Infinity ? 2.6 : far[i][j] === 1 ? 1 : far[i][j] * 0.92), w = 1 / want ** 2, dx = q[0] - p[j][0], dy = q[1] - p[j][1], L = Math.hypot(dx, dy) || 0.01
        x += w * (p[j][0] + (want * dx) / L); y += w * (p[j][1] + (want * dy) / L); all += w
      }
      return [x / all, y / all]
    })
  }
  // Lie it along its longer side.
  const cx = p.reduce((a, q) => a + q[0], 0) / n, cy = p.reduce((a, q) => a + q[1], 0) / n
  let xx = 0, yy = 0, xy = 0
  for (const q of p) { const x = q[0] - cx, y = q[1] - cy; xx += x * x; yy += y * y; xy += x * y }
  const t = Math.abs(xx - yy) + Math.abs(xy) < n * unit ? 0 : -0.5 * Math.atan2(2 * xy, xx - yy), c = Math.cos(t), s = Math.sin(t)
  return p.map(q => [(q[0] - cx) * c - (q[1] - cy) * s, (q[0] - cx) * s + (q[1] - cy) * c])
}
/** Columns by how many steps each is from the first ones, as state diagrams and orders are usually drawn. */
export function levels(n: number, pairs: readonly (readonly [number, number])[], from: number[] = [0], across = 112, down = 92): XY[] {
  const at = new Array<number>(n).fill(-1), q = [...from]
  for (const s of from) at[s] = 0
  for (let i = 0; i < q.length; i++) for (const [a, b] of pairs) if (a === q[i] && at[b] < 0) { at[b] = at[a] + 1; q.push(b) }
  const last = Math.max(0, ...at)
  for (let i = 0; i < n; i++) if (at[i] < 0) at[i] = last + 1
  const cols: number[][] = []
  at.forEach((l, i) => (cols[l] ??= []).push(i))
  const y = new Array<number>(n).fill(0)
  cols.filter(Boolean).forEach((c, k) => {
    // In a column, each goes near the middle of what leads to it.
    if (k) { const pull = (i: number) => { const l = pairs.filter(([a, b]) => b === i && at[a] < at[i]).map(([a]) => y[a]); return l.length ? l.reduce((u, v) => u + v, 0) / l.length : 0 }; const want = new Map(c.map(i => [i, pull(i)])); c.sort((a, b) => want.get(a)! - want.get(b)! || a - b) }
    c.forEach((i, j) => { y[i] = (j - (c.length - 1) / 2) * down })
  })
  return at.map((l, i) => [l * across, y[i]])
}

export interface Wire { a: number; b: number; s?: string; to?: boolean; c?: Tone; w?: number; ans?: boolean; dash?: boolean; /** Its words are the answer. */ hide?: boolean; id?: string }
export interface Net {
  x?: number; y?: number; r?: number; id?: string; at: XY[]; names: string[]
  /** Names that nodes can be dragged by. */
  keys?: string[]; where?: Record<string, XY>
  fill?(i: number): Tone | undefined; c?(i: number): Tone | undefined; final?(i: number): boolean; start?: number
  /** Small words under a node. */
  under?(i: number): string | undefined; size?: number; ans?: boolean; box?(i: number): boolean; blank?: boolean; hide?(i: number): boolean
}
/** Draw nodes and the lines between them. Gives back where each node is. */
export function net(d: Draw, o: Net, wires: Wire[]): XY[] {
  const { r = 19, names, id = 'v', size = 15 } = o, at = o.at.map((p, i): XY => { const m = o.keys && o.where?.[o.keys[i]]; return m ?? [p[0] + (o.x ?? 0), p[1] + (o.y ?? 0)] })
  const cx = at.reduce((a, p) => a + p[0], 0) / at.length, cy = at.reduce((a, p) => a + p[1], 0) / at.length, seen = new Set<string>()
  const rx = names.map((s, i) => (o.box?.(i) ? Math.max(r, wide(s, size) / 2 + 9) : Math.max(r, wide(s, size) / 2 + 6)))
  for (const e of wires) {
    const A = at[e.a], B = at[e.b], look = { c: e.c ?? ('rule' as Tone), w: e.w ?? 1.5, ans: e.ans || o.ans, dash: e.dash, ...(e.to && { head: 'end' as const }) }
    const label = (x: number, y: number, at2: 'start' | 'middle' | 'end' = 'middle') => {
      if (e.id) { const w = Math.max(24, wide(e.s ?? '', 13.5) + 10); d.rect(x - w / 2, y - 10, w, 20, { w: 0, fill: 'paper', ans: look.ans }); d.slot(e.id, x - w / 2, y - 10, w, 20, { size: 13.5, ...(e.s && (e.hide ? { answer: e.s, line: true } : { given: e.s })) }) }
      else if (e.s) { const l = e.s.split('\n'), up = y > A[1] && y > B[1] ? 0 : y < A[1] - 4 || y <= B[1] ? 1 : 0.5; l.forEach((s, i) => d.word(s, x, y + (i - (l.length - 1) * up) * 16, { size: 13.5, halo: true, at: at2, ans: look.ans || e.hide, c: e.hide ? 'answer' : e.c ?? 'ink' })) }
    }
    if (e.a === e.b) {
      // A loop stands away from the middle of everything, or on top where that is level.
      const line = o.start !== undefined || at.every(p => Math.abs(p[1] - cy) < 30), flat = line && Math.abs(A[1] - cy) < 30, t = flat ? -Math.PI / 2 : Math.atan2(A[1] - cy, (A[0] - cx) * (line ? 0.25 : 1)), c: XY = [A[0] + Math.cos(t) * (rx[e.a] + 11), A[1] + Math.sin(t) * (r + 11)], k = 14, p: XY[] = upTo(21).map(i => { const u = t + Math.PI + 0.75 + ((2 * Math.PI - 1.5) * i) / 20; return [c[0] + k * Math.cos(u), c[1] + k * Math.sin(u)] })
      d.path(p, look); label(A[0] + Math.cos(t) * (rx[e.a] + 36), A[1] + Math.sin(t) * (r + 35)); continue
    }
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, u: XY = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], pair = `${Math.min(e.a, e.b)}-${Math.max(e.a, e.b)}`, both = wires.some(x => x.a === e.b && x.b === e.a && x !== e), twin = seen.has(pair)
    seen.add(pair)
    // Straight, unless its opposite takes the same way or some other node stands in it.
    const blocked = at.some((p, i) => { if (i === e.a || i === e.b) return false; const s = (p[0] - A[0]) * u[0] + (p[1] - A[1]) * u[1]; return s > 0 && s < L && Math.abs((p[0] - A[0]) * u[1] - (p[1] - A[1]) * u[0]) < r + 5 })
    const bend = blocked ? Math.min(0.42, Math.max(0.16, 46 / L)) : both && e.to ? Math.min(0.22, 17 / L) : twin ? 0.18 : 0
    const edge = (i: number, p: XY, q: XY): XY => { const t = Math.atan2(q[1] - p[1], q[0] - p[0]); if (o.box?.(i)) { const k = Math.min(rx[i] / Math.max(1e-6, Math.abs(Math.cos(t))), r / Math.max(1e-6, Math.abs(Math.sin(t)))); return [p[0] + Math.cos(t) * k, p[1] + Math.sin(t) * k] } return [p[0] + Math.cos(t) * rx[i], p[1] + Math.sin(t) * r] }
    if (!bend) { const a = edge(e.a, A, B), b = edge(e.b, B, A); const t = e.to && Math.abs(u[1]) > 0.15 ? 0.4 : 0.5; d.path([a, b], look); label(a[0] + (b[0] - a[0]) * t + (e.s && !e.id ? u[1] * 11 : 0), a[1] + (b[1] - a[1]) * t - (e.s && !e.id ? u[0] * 11 : 0)); continue }
    const full = bowed(A, B, bend, 40), inside = (p: XY, i: number, C: XY) => ((p[0] - C[0]) / rx[i]) ** 2 + ((p[1] - C[1]) / r) ** 2 < 1.02
    d.path(full.filter(p => !(o.box?.(e.a) ? Math.abs(p[0] - A[0]) < rx[e.a] && Math.abs(p[1] - A[1]) < r : inside(p, e.a, A)) && !(o.box?.(e.b) ? Math.abs(p[0] - B[0]) < rx[e.b] && Math.abs(p[1] - B[1]) < r : inside(p, e.b, B))), look)
    const m = full[20]; label(m[0] + (e.id ? 0 : u[1] * 10), m[1] - (e.id ? 0 : u[0] * 10))
  }
  if (o.start !== undefined) { const p = at[o.start]; d.arrow([p[0] - rx[o.start] - 32, p[1]], [p[0] - rx[o.start], p[1]], { ans: o.ans }) }
  names.forEach((s, i) => {
    const [x, y] = at[i], c = o.c?.(i) ?? 'rule', fill = o.fill?.(i)
    if (o.box?.(i)) d.rect(x - rx[i], y - r, 2 * rx[i], 2 * r, { c, fill: fill ?? 'paper', r: 4, ans: o.ans })
    else d.oval(x, y, rx[i], r, { c, fill: fill ?? 'paper', ans: o.ans })
    if (o.final?.(i)) d.oval(x, y, rx[i] - 3.5, r - 3.5, { c, w: 1.2, ans: o.ans })
    if (o.ans) d.word(s, x, y, { size, ans: true })
    else d.slot(`${id}${i}`, x - rx[i], y - r, 2 * rx[i], 2 * r, { round: !o.box?.(i), size, ...(s && !o.blank && (o.hide?.(i) ? { answer: s } : { given: s })), ...(o.keys && { move: o.keys[i], own: [x, y] as XY }) })
    const u = o.under?.(i); if (u) d.word(u, x, y + r + 10, { size: 12, c: 'answer', ans: true, halo: true })
  })
  return at
}

/* ---------- axes and curves ---------- */

/** Steps that people count in. */
export function stepOf(range: number, most = 9): number { const raw = range / most, k = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map(m => m * k).find(s => s >= raw - 1e-9)! }
export interface Axes { x?: number; y?: number; w: number; h: number; x0: number; x1: number; y0: number; y1: number; grid?: boolean; numbers?: boolean; xs?: string; ys?: string; step?: number; ystep?: number; /** Where numbers along the foot come from, if not from the step. */ ticks?: number[] }
export interface Scale { X(v: number): number; Y(v: number): number; curve(f: (x: number) => number, o?: { c?: Tone; w?: number; ans?: boolean; from?: number; to?: number; fill?: Tone; dash?: boolean }): void }
export function axes(d: Draw, o: Axes): Scale {
  const { x = 0, y = 0, w, h, x0, x1, y0, y1 } = o, X = (v: number) => x + ((v - x0) / (x1 - x0)) * w, Y = (v: number) => y + h - ((v - y0) / (y1 - y0)) * h, ax = Y(Math.max(y0, Math.min(y1, 0))), ay = X(Math.max(x0, Math.min(x1, 0)))
  const sx = o.step ?? stepOf(x1 - x0, Math.max(5, w / 38)), sy = o.ystep ?? stepOf(y1 - y0, Math.max(4, h / 34)), along = (a: number, b: number, s: number) => { const out: number[] = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s) out.push(Math.round(v / s) * s); return out }
  const xs = o.ticks ?? along(x0, x1, sx), ys = along(y0, y1, sy)
  if (o.grid) { for (const v of xs) d.line([X(v), y], [X(v), y + h], { c: 'hair', w: 0.8 }); for (const v of ys) d.line([x, Y(v)], [x + w, Y(v)], { c: 'hair', w: 0.8 }) }
  d.path([[x - (x0 < 0 ? 10 : 0), ax], [x + w + 16, ax]], { head: x0 < 0 ? 'both' : 'end', c: 'ink', w: 1.6 }); d.path([[ay, y + h + (y0 < 0 ? 10 : 0)], [ay, y - 16]], { head: y0 < 0 ? 'both' : 'end', c: 'ink', w: 1.6 })
  if (o.numbers !== false) {
    for (const v of xs) { if (Math.abs(v) > 1e-9 || !(y0 < 0 || x0 < 0)) { d.line([X(v), ax - 3], [X(v), ax + 3], { c: 'ink', w: 1.2 }); d.word(neat(v, 3), X(v), ax + 14, { size: 12, c: 'rule' }) } }
    for (const v of ys) { if (Math.abs(v) > 1e-9) { d.line([ay - 3, Y(v)], [ay + 3, Y(v)], { c: 'ink', w: 1.2 }); d.word(neat(v, 3), ay - 8, Y(v), { size: 12, at: 'end', c: 'rule' }) } }
  }
  if (o.xs) d.word(o.xs, x + w + 22, ax + 1, { at: 'start', size: 14 })
  if (o.ys) d.word(o.ys, ay, y - 26, { size: 14 })
  return { X, Y, curve(f, c = {}) {
    // Broken wherever it leaves the picture or jumps.
    const n = 400, a = c.from ?? x0, b = c.to ?? x1
    let run: XY[] = [], was = NaN
    const flush = () => { if (run.length > 1) { if (c.fill) d.path([[run[0][0], Y(Math.max(y0, 0))], ...run, [run[run.length - 1][0], Y(Math.max(y0, 0))]], { w: 0, shut: true, fill: c.fill, ans: c.ans }); d.path(run, { c: c.c ?? 'hue1', w: c.w ?? 2, ans: c.ans, dash: c.dash }) } run = [] }
    for (let i = 0; i <= n; i++) {
      const v = a + ((b - a) * i) / n, t = f(v), step = (b - a) / n, on = (z: number) => z >= y0 && z <= y1
      if (!Number.isFinite(t) || Math.abs(t - was) > (y1 - y0) * 1.5) { flush(); if (Number.isFinite(t) && on(t)) run.push([X(v), Y(t)]); was = t; continue }
      // Cut off exactly where it crosses the edge.
      const cross = (): XY => { const e = Math.max(was, t) > y1 ? y1 : y0; return [X(v - step + (step * (e - was)) / (t - was || 1)), Y(e)] }
      if (on(t)) { if (Number.isFinite(was) && !on(was)) run.push(cross()); run.push([X(v), Y(t)]) } else if (run.length) { run.push(cross()); flush() }
      was = t
    }
    flush()
  } }
}
/** A square bracket, or an upright bar for a determinant. */
export function bracket(d: Draw, x: number, y: number, h: number, side: 'l' | 'r', kind: '[' | '|' | '(' = '[', ans = false) {
  const k = side === 'l' ? 8 : -8
  if (kind === '[') d.path([[x + k, y], [x, y], [x, y + h], [x + k, y + h]], { c: 'ink', w: 1.8, ans })
  else if (kind === '|') d.line([x + k / 2, y], [x + k / 2, y + h], { c: 'ink', w: 1.8, ans })
  else d.path(upTo(13).map(i => { const t = i / 12; return [x + k * (1 - Math.sin(Math.PI * t)), y + h * t] as XY }), { c: 'ink', w: 1.8, ans })
}
