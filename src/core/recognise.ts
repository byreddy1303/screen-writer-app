// What did the hand mean? Rough drawings in, perfect shapes out.
import { between, cents, dense, edges, evenly, flat3, gap, HEXAGON, long, pairs, turnBy, within, type XY } from './shapes'
import type { Item, Rect, ShapeKind, Stroke } from './types'

/**
 * `pts` are its corners. Lines that repeat, and arrows, also say where they
 * run from and to, so that they can be drawn again at another size.
 */
export interface Guess { kind: ShapeKind | 'poly'; pts: XY[]; shut?: true; from?: number[]; wave?: [number, number] }

const DEG = 180 / Math.PI
const middle = (b: Rect): XY => [b.x + b.w / 2, b.y + b.h / 2]
/** Which way a cloud of points runs, how far it stretches that way against the other, and its centre. */
function run(p: readonly XY[], about?: XY) {
  const c = about ?? ([0, 1].map(k => p.reduce((s, q) => s + q[k], 0) / p.length) as XY)
  let xx = 0, yy = 0, xy = 0
  for (const q of p) { const u = q[0] - c[0], v = q[1] - c[1]; xx += u * u; yy += v * v; xy += u * v }
  const spread = Math.hypot(xx - yy, 2 * xy)
  return { c, angle: Math.atan2(2 * xy, xx - yy) / 2, stretch: Math.sqrt((xx + yy + spread) / Math.max(1, xx + yy - spread)) }
}
function hull(p: readonly XY[]): XY[] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), side = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (l: XY[]) => { const h: XY[] = []; for (const q of l) { while (h.length > 1 && side(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q) } h.pop(); return h }
  return [...half(s), ...half(s.reverse())]
}
const crosses = (a: XY, b: XY, c: XY, d: XY) => { const s = (p: XY, q: XY, r: XY) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0 }
/** Nearly level or upright lines become exactly so. */
function level(a: XY, b: XY): XY {
  const t = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])), near = Math.PI / 45
  return t < near || Math.PI - t < near ? [b[0], a[1]] : Math.abs(t - Math.PI / 2) < near ? [a[0], b[1]] : b
}

/* ---------- loops ---------- */

/** The loop someone meant: ends that overran each other are cut where they come closest. */
function loop(p: XY[]): XY[] {
  const n = p.length, at = [0]
  for (let i = 1; i < n; i++) at.push(at[i - 1] + gap(p[i], p[i - 1]))
  const all = at[n - 1], b = edges(p), far = Math.min(all * 0.24, Math.hypot(b.w, b.h) * 0.5)
  let best = [0, n - 1], cost = gap(p[0], p[n - 1]) * 1.15
  for (let i = 0; i < n && at[i] < far; i++) for (let j = n - 1; j > i && all - at[j] < far; j--) { const c = gap(p[i], p[j]) + (at[i] + all - at[j]) * 0.22; if (c < cost) { cost = c; best = [i, j] } }
  return p.slice(best[0], best[1] + 1)
}
/** Even points round the loop, with the tremor taken out. */
function calm(p: XY[], n = 96, times = 2): XY[] {
  let r = evenly(p, n)
  while (times--) r = r.map((q, i) => { const a = r[(i + n - 1) % n], c = r[(i + 1) % n]; return [(a[0] + 2 * q[0] + c[0]) / 4, (a[1] + 2 * q[1] + c[1]) / 4] })
  return r
}
const areaOf = (p: readonly XY[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1] } return Math.abs(a) / 2 }
/** How much of the line runs in `k` directions evenly round the clock, and which: 4 finds boxes, 6 triangles and hexagons, 10 pentagons and stars. */
function grain(r: XY[], k: number, step = 3) {
  let x = 0, y = 0, all = 0
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + step) % r.length], l = gap(a, b), t = Math.atan2(b[1] - a[1], b[0] - a[0]) * k; x += l * Math.cos(t); y += l * Math.sin(t); all += l }
  return { on: Math.hypot(x, y) / all, turn: Math.atan2(y, x) / k }
}
/** The box through the four sides that were drawn, rather than round their furthest bumps. */
function boxThrough(r: XY[]): Rect {
  const b = edges(r), [cx, cy] = middle(b), n = r.length
  const side = (tall: boolean, low: boolean) => {
    const v: number[] = []
    for (let i = 0; i < n; i++) {
      const a = r[i], q = r[(i + 1) % n], m = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2], dx = Math.abs(q[0] - a[0]), dy = Math.abs(q[1] - a[1])
      if (tall ? dy > dx * 1.6 && m[0] < cx === low : dx > dy * 1.6 && m[1] < cy === low) v.push(tall ? m[0] : m[1])
    }
    v.sort((a, q) => a - q)
    const k = Math.floor(v.length * 0.15), w = v.slice(k, v.length - k || 1)
    return v.length > 3 ? w.reduce((a, q) => a + q, 0) / w.length : tall ? (low ? b.x : b.x + b.w) : low ? b.y : b.y + b.h
  }
  const x = side(true, true), y = side(false, true)
  return { x, y, w: side(true, false) - x, h: side(false, false) - y }
}
/** How many times a loop reaches out from its middle and comes back in. */
function points(r: XY[]): number {
  const c = [0, 1].map(k => r.reduce((s, q) => s + q[k], 0) / r.length) as XY, d = r.map(q => gap(q, c)), n = d.length, far = Math.max(...d), dip = (far - Math.min(...d)) * 0.35
  // Begin at the furthest point, so that no reach is cut in two.
  const from = d.indexOf(far)
  let out = true, edge = far, k = 1
  for (let i = 1; i <= n; i++) {
    const v = d[(from + i) % n]
    if (out) { if (v > edge) edge = v; else if (edge - v > dip) { out = false; edge = v } }
    else if (v < edge) edge = v
    else if (v - edge > dip) { out = true; edge = v; if (i < n) k++ }
  }
  // The last reach is the first one again.
  return out && k > 1 ? k - 1 : k
}
/** A long loop whose line leaves out a corner of its box on the way back. */
function flatTriangle(r: XY[]): boolean {
  const t = triangle(r, areaOf(r)), b = edges(r)
  return !!t && areaOf(t) / (b.w * b.h) > 0.4 && areaOf(r) / (b.w * b.h) < 0.62
}
/** Nearly as wide as it is tall: make it exactly so. */
function squared(b: Rect, near: number): Rect {
  if (Math.max(b.w, b.h) > Math.min(b.w, b.h) * near) return b
  const m = Math.max(b.w, b.h) * 0.7 + Math.min(b.w, b.h) * 0.3
  return { x: b.x + (b.w - m) / 2, y: b.y + (b.h - m) / 2, w: m, h: m }
}
/** A stepped outline, such as one drawn round a few lines of text: only level and upright sides. */
function stepped(r: XY[]): XY[] | null {
  const n = r.length, b = edges(r), least = Math.max(9, Math.min(b.w, b.h) * 0.16)
  const seg = r.map((q, i) => { const t = r[(i + 1) % n]; return { tall: Math.abs(t[1] - q[1]) > Math.abs(t[0] - q[0]), len: gap(q, t), x: (q[0] + t[0]) / 2, y: (q[1] + t[1]) / 2 } })
  for (;;) {
    // Runs of level and of upright line. The shortest one that is only a bump joins its neighbours.
    const first = seg.findIndex((q, i) => q.tall !== seg[(i + n - 1) % n].tall)
    if (first < 0) return null
    const runs: { tall: boolean; len: number; s: typeof seg }[] = []
    for (let k = 0; k < n; k++) { const q = seg[(first + k) % n]; if (!runs.length || runs[runs.length - 1].tall !== q.tall) runs.push({ tall: q.tall, len: 0, s: [] }); const u = runs[runs.length - 1]; u.s.push(q); u.len += q.len }
    const small = runs.reduce((a, q) => (q.len < a.len ? q : a))
    if (small.len < least && runs.length > 4) { for (const q of small.s) q.tall = !q.tall; continue }
    if (runs.length < 6 || runs.length > 14) return null
    const at = runs.map(u => { const v = u.s.map(q => [u.tall ? q.x : q.y, q.len]).sort((a, q) => a[0] - q[0]), k = Math.floor(v.length * 0.2), w = v.slice(k, v.length - k); return w.reduce((t, q) => t + q[0] * q[1], 0) / w.reduce((t, q) => t + q[1], 0) })
    return runs.map((u, k): XY => { const m = (k + 1) % runs.length; return u.tall ? [at[k], at[m]] : [at[m], at[k]] })
  }
}
/** The biggest triangle that fits, grown to the size of the drawing. Nearly level or upright sides become exactly so. */
function triangle(r: XY[], area: number): XY[] | null {
  const q = r.filter((_, i) => i % 2 === 0), n = q.length
  let best: number[] | null = null, m = 0
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) { const a = Math.abs((q[j][0] - q[i][0]) * (q[k][1] - q[i][1]) - (q[k][0] - q[i][0]) * (q[j][1] - q[i][1])); if (a > m) { m = a; best = [i, j, k] } }
  if (!best) return null
  let t = best.map(i => q[i])
  const c = [0, 1].map(k => (t[0][k] + t[1][k] + t[2][k]) / 3), s = Math.min(1.12, Math.max(1, Math.sqrt(area / (m / 2))))
  t = t.map(u => [c[0] + (u[0] - c[0]) * s, c[1] + (u[1] - c[1]) * s])
  const D = Math.max(gap(t[0], t[1]), gap(t[1], t[2]), gap(t[0], t[2]))
  for (const k of [1, 0]) for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) if (Math.abs(t[i][k] - t[j][k]) < D * 0.13 && Math.abs(t[i][1 - k] - t[j][1 - k]) > D * 0.4) {
    const v = (t[i][k] + t[j][k]) / 2, top = t[3 - i - j]
    t[i][k] = t[j][k] = v
    if (k && Math.abs(top[0] - (t[i][0] + t[j][0]) / 2) < D * 0.1) top[0] = (t[i][0] + t[j][0]) / 2
    break
  }
  return t
}

/* ---------- the shape ---------- */

/**
 * The perfect shape nearest to what was drawn, or null. `closed` is for the
 * free-form tool, where a loop is meant even if its ends don't quite meet.
 */
export function perfect(raw: XY[], closed: boolean): Guess | null {
  let p: XY[] = []
  for (const q of raw) if (!p.length || gap(p[p.length - 1], q) > 1.5) p.push(q)
  const all = long(p)
  if (p.length < 4 || all < 40) return null
  const a = p[0], z = p[p.length - 1], chord = gap(a, z), n = [(z[1] - a[1]) / (chord || 1), (a[0] - z[0]) / (chord || 1)], off = Math.max(...p.map(q => Math.abs((q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1])))
  if (chord > all * 0.9 && off < chord * 0.08) return { kind: 'line', pts: [a, level(a, z)] }
  const first = edges(p)
  if (Math.min(first.w, first.h) < (closed ? 12 : 16) || chord > Math.max(first.w, first.h) * (closed ? 0.55 : 0.3)) return null
  // The pen rests before it is lifted, and shakes there.
  let end = p.length - 1
  while (end > 3 && gap(p[end - 1], z) < 6) end--
  p = p.slice(0, end + 1)

  const round = calm(loop(p)), four = grain(round, 4), six = grain(round, 6).on, ten = grain(round, 10).on, near = closed ? 1.2 : 1.15, upright = edges(round), c = middle(upright)
  // Straighten it first. Right angles say which way is up, or else its length does. A lean of less than 17 degrees was not meant.
  const { angle, stretch } = run(round, c), quarter = (t: number) => t - (Math.round(t / (Math.PI / 2)) * Math.PI) / 2, lean = four.on > 0.4 ? four.turn : stretch > 1.45 ? quarter(angle) : 0
  const keep = Math.abs(lean * DEG) > 17, r = lean ? turnBy(round, -lean, c) : round, back = (q: XY[]) => (keep ? turnBy(q, lean, c) : q)
  const b = edges(r), longer = Math.max(b.w, b.h) / Math.min(b.w, b.h), area = areaOf(r), fill = area / (b.w * b.h), solid = area / areaOf(hull(r))
  // How far apart two outlines are, with the drawing scaled to a square so that long flat loops are judged like any other.
  const flat = (s: XY[], q: Rect) => s.map((u): XY => [(u[0] - q.x) / q.w, (u[1] - q.y) / q.h])
  const far = (s: XY[], t: XY[]) => { let m = 0; for (const q of s) { let k = 9; for (const u of t) k = Math.min(k, gap(q, u)); m += k } return m / s.length }
  const miss = (pts: XY[], of = r, q: Rect = b) => { const s = flat(evenly(pts, 90), q), t = flat(of, q); return Math.max(far(t, s), far(s, t)) }
  const place = (kind: ShapeKind, q: Rect) => between(kind, [q.x, q.y], [q.x + q.w, q.y + q.h], 0)
  const give = (kind: Guess['kind'], pts: XY[]): Guess => ({ kind, pts, shut: true }), slack = closed ? 1.5 : 1
  const stand = squared(upright, near), share = areaOf(round) / (upright.w * upright.h)

  let knots = 0
  for (let i = 0; i < 96; i++) for (let j = i + 14; j < 96 && j - i < 83; j++) if (crosses(round[i], round[i + 1] ?? round[0], round[j], round[j + 1] ?? round[0])) knots++
  if ((knots > 2 && knots < 9 && ten > 0.14) || (solid < 0.9 && share < 0.66 && points(round) === 5)) { const s = place('star', stand); if (miss(s, round, upright) < 0.1 * slack) return give('star', s) }
  const box = place('rect', squared(boxThrough(r), near)), boxMiss = miss(box), oval = place('ellipse', squared(b, near)), ovalMiss = miss(oval)
  if (four.on > 0.48) { const s = stepped(r); if (s && miss(s) < boxMiss * 0.62 && miss(s) < 0.06 * slack) return give('poly', back(s)) }
  // Four directions at right angles: a box, or a diamond when it stands on a corner. Most of a long loop runs level whatever it is,
  // so there the better fit decides. That tells a box from an oval at any length, however shaky the hand.
  if (longer > 1.5 ? ovalMiss > boxMiss * 0.8 && (share > 0.7 || !flatTriangle(r)) : four.on + 1.5 * (fill - 0.8) > 0.42) {
    if (Math.abs(lean * DEG) > 28 && longer < 1.35) { const d = place('diamond', stand); if (miss(d, round, upright) < 0.09 * slack) return give('diamond', d) }
    if (boxMiss < (longer > 1.5 ? 0.11 : 0.095) * slack) return give('rect', back(box))
  }
  if (share < 0.7) {
    const t = triangle(round, area), d = place('diamond', stand), e = t ? miss(t, round, upright) : 1, f = share < 0.66 ? miss(d, round, upright) : 1
    if (Math.min(e, f) < 0.045 * slack && Math.min(e, f) < miss(place('ellipse', b))) return e < f ? give('triangle', t!) : give('diamond', d)
  }
  if (longer < 1.35 && share > 0.6 && (six > 0.33 || ten > 0.3)) {
    const tall = HEXAGON(stand.w, stand.h).map((q): XY => [q[0] + stand.x, q[1] + stand.y])
    const [kind, pts, m] = ([['hexa', place('hexa', stand)], ['hexa', tall], ['penta', place('penta', stand)]] as [ShapeKind, XY[]][])
      .map(([k, q]) => [k, q, miss(q, round, upright) + ((k === 'hexa' ? six < 0.3 : ten < 0.27) ? 0.1 : 0)] as const).reduce((q, t) => (t[2] < q[2] ? t : q))
    if (m < 0.055 * slack) return give(kind, pts)
  }
  return ovalMiss < 0.075 * slack ? give('ellipse', back(oval)) : null
}

/** An arrow drawn in one go: a straight run, then the head, back and forth across its tip. */
export function arrow(raw: XY[]): Guess | null {
  const p: XY[] = []
  for (const q of raw) if (!p.length || gap(p[p.length - 1], q) > 1.5) p.push(q)
  if (p.length < 6) return null
  const a = p[0]
  let tip = 0
  for (let i = 1; i < p.length; i++) if (gap(a, p[i]) > gap(a, p[tip])) tip = i
  // The head may be drawn from one wing over the tip to the other, so the tip is the furthest point, but the shaft can end before it.
  const b = p[tip], L = gap(a, b), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], on = (q: XY) => [(q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1], (q[0] - a[0]) * -u[1] + (q[1] - a[1]) * u[0]]
  if (L < 36) return null
  let turn = 0
  while (turn < tip && on(p[turn + 1])[0] >= on(p[turn])[0] - 1.5 && Math.abs(on(p[turn + 1])[1]) < L * 0.09) turn++
  if (on(p[turn])[0] < L * 0.82) return null
  const rest = p.slice(turn + 1).map(on)
  if (rest.length < 3) return null
  const reach = Math.max(...rest.map(q => L - q[0])), up = Math.max(...rest.map(q => q[1])), down = Math.min(...rest.map(q => q[1])), went = long([on(p[turn]) as XY, ...(rest as XY[])])
  // Two wings, one each side, both swept back from the tip, and nothing else.
  if (up < L * 0.03 + 3 || down > -(L * 0.03 + 3) || reach < 5 || reach > L * 0.55 || up - down > L * 0.95 || went > (reach + up - down) * 3.2) return null
  const wing = (s: number) => rest.reduce((m, q) => (q[1] * s > m[1] * s ? q : m)), sweep = (q: number[]) => Math.atan2(Math.abs(q[1]), L - q[0]) * DEG
  if ([wing(1), wing(-1)].some(q => sweep(q) < 10 || sweep(q) > 82)) return null
  const to = level(a, b)
  return { kind: 'arrow', pts: [], from: [...a, ...to].map(cents) }
}

/** A wavy line drawn by hand, made even: the same ends, as many waves, and their usual height. */
export function wavy(p: XY[]): Guess | null {
  if (p.length < 8 || gap(p[0], p[p.length - 1]) < 60) return null
  const { c, angle } = run(p), last = p[p.length - 1], t = Math.cos(angle) * (last[0] - p[0][0]) + Math.sin(angle) * (last[1] - p[0][1]) < 0 ? angle + Math.PI : angle
  const r = turnBy(p, -t, c), b = edges(r), high = b.h
  if (b.w < high * 2.2 || high < Math.max(5, b.w * 0.02)) return null
  let back = 0
  for (let i = 1; i < r.length; i++) back += Math.max(0, r[i - 1][0] - r[i][0])
  if (back > b.w * 0.12) return null
  const tips: XY[] = []
  let dir = 0, tip = r[0]
  for (const q of r) { if (dir && dir * (q[1] - tip[1]) >= 0) tip = q; else if (Math.abs(q[1] - tip[1]) > high * 0.28) { if (dir) tips.push(tip); dir = Math.sign(q[1] - tip[1]); tip = q } }
  if (tips.length < 3) return null
  let h = 0
  for (let i = 1; i < tips.length; i++) h += Math.abs(tips[i][1] - tips[i - 1][1]) / 2
  h /= tips.length - 1
  const one = (2 * (tips[tips.length - 1][0] - tips[0][0])) / (tips.length - 1), mid = tips.reduce((s, q) => s + q[1], 0) / tips.length
  let ends = turnBy([[b.x, mid], [b.x + b.w, mid]], t, c)
  const lean = Math.abs(Math.atan2(ends[1][1] - ends[0][1], ends[1][0] - ends[0][0])) * DEG
  if (Math.min(lean, 180 - lean) < 10) { const y = (ends[0][1] + ends[1][1]) / 2; ends = [[ends[0][0], y], [ends[1][0], y]] }
  const wave: [number, number] = [cents(one), cents(h)]
  return { kind: 'wave', from: ends.flat().map(cents), wave, pts: between('wave', ends[0], ends[1], 0, { wave }) }
}

/* ---------- scribbling out ---------- */

/** Back and forth, or round and round, over the same place. */
export function isScribble(p: XY[]): boolean {
  const all = long(p), b = edges(p), D = Math.hypot(b.w, b.h)
  if (all < 90 || all < D * 2.3) return false
  const { angle } = run(p)
  const turns = (a: number) => {
    const v = p.map(q => q[0] * Math.cos(a) + q[1] * Math.sin(a)), tol = Math.max(6, (Math.max(...v) - Math.min(...v)) * 0.22)
    let dir = 0, tip = v[0], k = 0
    for (const u of v) { if (dir && dir * (u - tip) >= 0) tip = u; else if (Math.abs(u - tip) > tol) { if (dir) k++; dir = Math.sign(u - tip); tip = u } }
    return k
  }
  const q = dense(p, false, 5).filter((_, i) => i % 2 === 0)
  let round = 0
  for (let i = 2; i < q.length; i++) {
    const d = Math.atan2(q[i][1] - q[i - 1][1], q[i][0] - q[i - 1][0]) - Math.atan2(q[i - 1][1] - q[i - 2][1], q[i - 1][0] - q[i - 2][0])
    round += d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d
  }
  return Math.max(turns(angle), turns(angle + Math.PI / 2)) >= 4 || Math.abs(round) > 2.5 * 2 * Math.PI
}

/** A mark that a scribble might be meant for, and points along it as they lie on the screen. */
export interface Mark { item: Item; at: XY[]; marker: boolean; area: boolean }
/** Which of these a scribble was meant for. */
export function meant(scribble: XY[], marks: Mark[]): Item[] {
  const over = hull(scribble), b = edges(over), s = scribble.filter((_, i) => i % 3 === 0 || i === scribble.length - 1)
  const seen = marks.flatMap(m => {
    const e = edges(m.at)
    if (e.x > b.x + b.w || e.x + e.w < b.x || e.y > b.y + b.h || e.y + e.h < b.y) return []
    const k = Math.max(1, Math.floor(m.at.length / 60)), q = m.at.filter((_, i) => i % k === 0 || i === m.at.length - 1)
    let crossed = 0
    for (let i = 1; i < q.length; i++) for (let j = 1; j < s.length; j++) if (crosses(q[i - 1], q[i], s[j - 1], s[j])) crossed++
    return [{ ...m, inside: q.filter(r => within(r[0], r[1], over)).length / q.length, crossed }]
  })
  // Ink before highlights, and marks it covers before marks it only runs across: a table line under a crossed-out digit stays.
  for (const group of [seen.filter(m => !m.marker), seen.filter(m => m.marker)])
    for (const is of [(m: (typeof seen)[0]) => m.inside >= 0.5, (m: (typeof seen)[0]) => m.crossed >= 3]) { const r = group.filter(is); if (r.length) return r.map(m => m.item) }
  // Nothing of the kind: a highlighted region it was drawn in.
  const [x, y] = middle(b), r = marks.filter(m => m.area && within(x, y, m.at))
  return r.length ? [r[r.length - 1].item] : []
}

/* ---------- the free-form tool ---------- */

/** What a loop becomes when the pen is lifted: a region, a line of highlighter if it was only a swipe, or nothing. */
export function region<T extends Stroke>(s: T, size: number): Stroke | null {
  const p = pairs(s.pts), all = long(p), b = edges(p)
  if (p.length < 3 || Math.max(b.w, b.h) < 8) return null
  if ((areaOf(p) * 2) / all < 6) { const { area: _, ...line } = s; return { ...line, size } }
  return { ...s, pts: flat3(evenly(p, Math.max(24, Math.min(220, Math.round(all / 6))))) }
}
