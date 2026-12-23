// Pulling a shape into another size by its dots, and knowing which ink is a shape at all.
import { bow, cents, drawn, edges, flat3, gap, hasInside, isLine, pairs, wayOf, within, type Looks, type XY } from './shapes'
import type { Item, Shape, ShapeKind, Stroke } from './types'

type Formed = Stroke | Shape
/** Ruled with the highlighter: just its two ends, far enough apart to be a line and not a dab. */
const ruled = (s: Stroke) => s.pen === 'marker' && s.smooth === 0 && s.pts.length === 6 && Math.hypot(s.pts[3] - s.pts[0], s.pts[4] - s.pts[1]) > 12
/** Anything that was formed: made with the Shapes tool, tidied by holding still, or a highlighted region. */
export const isFormed = (i: Item | null | undefined): i is Formed => !!i && (i.type === 'shape' || (i.type === 'stroke' && (!!i.area || (!!i.kind && i.kind !== 'cut') || ruled(i))))

/** The two ends of a line or an arrow, or null for everything that has a box. */
export function endsOf(i: Formed): [XY, XY] | null {
  if (i.type === 'shape') return isLine(i.kind) ? [[i.a.x, i.a.y], [i.b.x, i.b.y]] : null
  if (isLine(i.kind) && i.from) return [[i.from[0], i.from[1]], [i.from[2], i.from[3]]]
  if (i.area || i.pts.length !== 6) return null
  const p = pairs(i.pts)
  return [p[0], p[1]]
}
/** The box a shape was drawn in. Its line runs along the edge of it. */
export const boxOf = (i: Formed) => edges(i.type === 'shape' ? [[i.a.x, i.a.y], [i.b.x, i.b.y]] : i.from ? [[i.from[0], i.from[1]], [i.from[2], i.from[3]]] : pairs(i.pts))

/** A box that leans can only grow evenly, or it would stop being a box. */
function leans(i: Formed): boolean {
  if (i.type !== 'stroke' || i.smooth !== 0) return false
  const p = pairs(i.pts), m = p.length > 4 && gap(p[0], p[p.length - 1]) < 0.5 ? p.slice(0, -1) : p
  if (m.length !== 4 || m.some((q, k) => { const t = m[(k + 1) % 4]; return Math.abs(q[0] - t[0]) < 0.6 || Math.abs(q[1] - t[1]) < 0.6 })) return false
  return Math.abs(gap(m[0], m[2]) - gap(m[1], m[3])) < 0.04 * gap(m[0], m[2])
}

/** `a` and `b` are the ends of a line, `m` the middle of a curved one, and the rest are compass points on a box. */
export type Dot = 'a' | 'b' | 'm' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
/** The dots to pull it by, and where they are in the shape's own coordinates. */
export function dotsOf(i: Formed): [Dot, number, number][] {
  const e = endsOf(i)
  if (e) {
    const ends: [Dot, number, number][] = [['a', ...e[0]], ['b', ...e[1]]]
    if (i.type === 'stroke' && i.kind === 'curve') ends.push(['m', ...bow(e[0], e[1], i.bend ?? 0)[16]])
    return ends
  }
  const b = boxOf(i), x = [b.x, b.x + b.w / 2, b.x + b.w], y = [b.y, b.y + b.h / 2, b.y + b.h]
  const all: [Dot, number, number][] = [['nw', x[0], y[0]], ['n', x[1], y[0]], ['ne', x[2], y[0]], ['e', x[2], y[1]], ['se', x[2], y[2]], ['s', x[1], y[2]], ['sw', x[0], y[2]], ['w', x[0], y[1]]]
  return leans(i) ? all.filter(d => d[0].length > 1) : all
}

const way = (s: Stroke) => ({ wave: s.wave, bend: s.bend, cells: s.cells })
/** The same shape between two other points. */
const redrawn = (s: Stroke, a: XY, b: XY): Stroke => ({ ...s, from: [...a, ...b].map(cents), pts: drawn(s.kind as ShapeKind, a, b, s.size, way(s)) })
/**
 * The same shape drawn another way: another pen or thickness, more waves, or
 * another kind altogether. `usual` is how the next shape would be drawn.
 */
export function restyled(i: Stroke, p: Partial<Looks>, usual: Looks): Stroke {
  const n: Stroke = { ...i }
  for (const k of ['color', 'alpha', 'pen', 'size'] as const) if (p[k] !== undefined) Object.assign(n, { [k]: p[k] })
  if ('finish' in p) n.finish = p.finish
  if (!n.finish || n.pen === 'marker') delete n.finish
  if (p.kind && p.kind !== i.kind) {
    const e = endsOf(i), b = boxOf(i), from = i.from ?? (e ? e.flat() : [b.x, b.y, b.x + b.w, b.y + b.h])
    // A line has no height to give a box.
    if (!isLine(p.kind) && Math.abs(from[3] - from[1]) < 12) from[3] = from[1] + Math.max(24, Math.abs(from[2] - from[0]) * 0.6)
    n.kind = p.kind; n.from = from
    delete n.wave; delete n.bend; delete n.cells
    Object.assign(n, wayOf(p.kind, usual))
  }
  if (n.wave) n.wave = [p.waves ? 140 / p.waves : n.wave[0], p.height ? p.height / 2 : n.wave[1]]
  if (n.kind === 'curve') n.bend = p.bend ?? n.bend
  if (n.cells) n.cells = [p.cols ?? n.cells[0], p.rows ?? n.cells[1]]
  const tint = (p.fill ?? (!!i.tint || !!i.area)) && (n.kind === 'poly' || hasInside(n.kind as ShapeKind))
  delete n.tint; delete n.area
  if (tint && n.pen === 'marker') { n.area = true; n.size = 2 } else { if (tint) n.tint = true; if (i.area) n.size = p.size ?? usual.size }
  // Something formed by hand has only its corners, and keeps them.
  return n.from ? redrawn(n, [n.from[0], n.from[1]], [n.from[2], n.from[3]]) : n
}

const LEAST = 8
/** The shape after dot `k` was pulled to (x, y). `even`: keep its proportions, or for a line, a straight angle. */
export function refit<T extends Formed>(i: T, k: Dot, x: number, y: number, even: boolean): T {
  const e = endsOf(i)
  if (k === 'm' && e && i.type === 'stroke') {
    // How far the point is from the straight line between the ends.
    const [a, b] = e, L = Math.max(1, gap(a, b)), h = ((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0])) / L, bend = Math.max(-12, Math.min(12, h / L))
    return redrawn({ ...i, bend: Math.abs(bend) < 0.04 ? 0 : Math.round(bend * 1000) / 1000 }, a, b) as T
  }
  if ((k === 'a' || k === 'b') && e) {
    const n = k === 'a' ? 0 : 1, o = e[1 - n]
    let q: XY = [x, y]
    if (even) { const t = (Math.round(Math.atan2(y - o[1], x - o[0]) / (Math.PI / 12)) * Math.PI) / 12, l = gap(o, q); q = [o[0] + l * Math.cos(t), o[1] + l * Math.sin(t)] }
    e[n] = q
    if (i.type === 'shape') return { ...i, a: { x: e[0][0], y: e[0][1] }, b: { x: e[1][0], y: e[1][1] } }
    return (i.from ? redrawn(i, e[0], e[1]) : { ...i, pts: flat3(e) }) as T
  }
  const b = boxOf(i)
  let l = b.x, t = b.y, r = b.x + b.w, d = b.y + b.h
  if (k.includes('w')) l = Math.min(x, r - LEAST)
  if (k.includes('e')) r = Math.max(x, l + LEAST)
  if (k.includes('n')) t = Math.min(y, d - LEAST)
  if (k.includes('s')) d = Math.max(y, t + LEAST)
  if ((even || leans(i)) && k.length > 1) {
    const s = Math.max((r - l) / (b.w || 1), (d - t) / (b.h || 1))
    if (k.includes('w')) l = r - b.w * s; else r = l + b.w * s
    if (k.includes('n')) t = d - b.h * s; else d = t + b.h * s
  }
  const sx = b.w > 0.5 ? (r - l) / b.w : 1, sy = b.h > 0.5 ? (d - t) / b.h : 1, f = (px: number, py: number): XY => [l + (px - b.x) * sx, t + (py - b.y) * sy]
  if (i.type === 'shape') { const p = f(i.a.x, i.a.y), q = f(i.b.x, i.b.y); return { ...i, a: { x: p[0], y: p[1] }, b: { x: q[0], y: q[1] } } }
  if (i.from) return redrawn(i, f(i.from[0], i.from[1]), f(i.from[2], i.from[3])) as T
  return { ...i, pts: flat3(pairs(i.pts).map(q => f(q[0], q[1]))) } as T
}

const looks = new WeakMap<Stroke, number[]>()
/** Points to look under when asking whether highlighter lies on something dark. For a region those are inside it, not round its edge. */
export function lookUnder(s: Stroke): number[] {
  if (!s.area) return s.pts
  let out = looks.get(s)
  if (!out) {
    const p = pairs(s.pts), b = edges(p)
    out = []
    for (let j = 1; j < 6; j++) for (let i = 1; i < 6; i++) { const x = b.x + (b.w * i) / 6, y = b.y + (b.h * j) / 6; if (within(x, y, p)) out.push(x, y, 0.5) }
    if (!out.length) out = s.pts
    looks.set(s, out)
  }
  return out
}
