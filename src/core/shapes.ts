// Every shape there is, as a line through points. Whichever pen was chosen draws along the same points.
import type { BoxKind, LineKind, Prefs, Pt, ShapeKind, Stroke, WaveKind } from './types'

export type XY = [number, number]
type Cells = [number, number]

/* ---------- lines through points ---------- */

export const gap = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const cents = (v: number) => Math.round(v * 100) / 100
/** Stored points as pairs, and pairs as stored points. */
export const pairs = (flat: readonly number[]) => { const out: XY[] = []; for (let i = 0; i < flat.length; i += 3) out.push([flat[i], flat[i + 1]]); return out }
export const flat3 = (p: readonly XY[]) => p.flatMap(([x, y]) => [cents(x), cents(y), 0.5])
export const long = (p: readonly XY[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += gap(p[i], p[i - 1]); return l }
/** Part of an oval, from one angle to another in degrees. */
export const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 24): XY[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] })
export function edges(p: readonly XY[]) {
  let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity
  for (const q of p) { x = Math.min(x, q[0]); X = Math.max(X, q[0]); y = Math.min(y, q[1]); Y = Math.max(Y, q[1]) }
  return { x, y, w: X - x, h: Y - y }
}
export const turnBy = (p: readonly XY[], angle: number, c: readonly number[]): XY[] => {
  const k = Math.cos(angle), s = Math.sin(angle)
  return p.map(([x, y]) => [c[0] + (x - c[0]) * k - (y - c[1]) * s, c[1] + (x - c[0]) * s + (y - c[1]) * k])
}
export function within(x: number, y: number, p: readonly XY[]) {
  let is = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) is = !is
  return is
}
/** The same line with points no further apart than `step`. */
export function dense(p: readonly XY[], shut: boolean, step = 3): XY[] {
  const q = shut ? [...p, p[0]] : p, out: XY[] = [q[0]]
  for (let i = 1; i < q.length; i++) {
    const n = Math.max(1, Math.round(gap(q[i - 1], q[i]) / step))
    for (let k = 1; k <= n; k++) out.push([q[i - 1][0] + ((q[i][0] - q[i - 1][0]) * k) / n, q[i - 1][1] + ((q[i][1] - q[i - 1][1]) * k) / n])
  }
  return out
}
/** `n` points at even distances round a line that ends where it began. */
export function evenly(p: readonly XY[], n: number): XY[] {
  const q = [...p, p[0]], far = [0]
  for (let i = 1; i < q.length; i++) far.push(far[i - 1] + gap(q[i], q[i - 1]))
  const all = far[far.length - 1], out: XY[] = []
  for (let i = 0, j = 1; i < n; i++) {
    const t = (all * i) / n
    while (j < q.length - 1 && far[j] < t) j++
    const k = (t - far[j - 1]) / (far[j] - far[j - 1] || 1)
    out.push([q[j - 1][0] + (q[j][0] - q[j - 1][0]) * k, q[j - 1][1] + (q[j][1] - q[j - 1][1]) * k])
  }
  return out
}

/* ---------- outlines ---------- */

/** Given as shares of the box. */
const set = (...p: XY[]) => (w: number, h: number): XY[] => p.map(([x, y]) => [x * w, y * h])
const quad = (a: XY, c: XY, b: XY, from = 0, to = 1, n = 12): XY[] => Array.from({ length: n + 1 }, (_, i) => {
  const t = from + ((to - from) * i) / n, u = 1 - t
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]
})
/** Stretched to fill the box exactly. */
const filling = (p: XY[]) => { const b = edges(p); return set(...p.map(q => [(q[0] - b.x) / b.w, (q[1] - b.y) / b.h] as XY)) }
/** Corners on a circle, with a dent of depth `inner` between each two. */
const ring = (n: number, inner = 0) => {
  const k = inner ? n * 2 : n
  return filling(Array.from({ length: k }, (_, i) => { const a = ((-90 + (i * 360) / k) * Math.PI) / 180, r = inner && i % 2 ? inner : 1; return [r * Math.cos(a), r * Math.sin(a)] }))
}
export const HEXAGON = ring(6)
const rounded = (w: number, h: number, r: number, foot: XY[] = []): XY[] =>
  [...arc(w - r, r, r, r, -90, 0, 8), ...arc(w - r, h - r, r, r, 0, 90, 8), ...foot, ...arc(r, h - r, r, r, 90, 180, 8), ...arc(r, r, r, r, 180, 270, 8)]

/** The small circle on a gate's output, then its wire and back. */
const bubble = (w: number, h: number, x: number): XY[] => { const r = 0.05; return [...arc(x + r, 0.5, r, (r * w) / h, 180, 360, 10), [1, 0.5], ...arc(x + r, 0.5, r, (r * w) / h, 0, 180, 10)] }
const output = (w: number, h: number, x: number, not: boolean): XY[] => (not ? bubble(w, h, x) : [[x, 0.5], [1, 0.5], [x, 0.5]])
const and = (not: boolean) => (w: number, h: number) => set([0, 0.25], [0.2, 0.25], [0.2, 0], ...arc(0.5, 0.5, 0.3, 0.5, -90, 0, 14), ...output(w, h, 0.8, not), ...arc(0.5, 0.5, 0.3, 0.5, 0, 90, 14), [0.2, 1], [0.2, 0.75], [0, 0.75], [0.2, 0.75], [0.2, 0.25])(w, h)
const or = (not: boolean, only = false) => (w: number, h: number) => {
  const back = (a: number, b: number, d = 0) => quad([0.15 - d, 0], [0.38 - d, 0.5], [0.15 - d, 1], a, b)
  const top = quad([0.42, 0], [0.68, 0.05], [0.8, 0.5]), low = quad([0.8, 0.5], [0.68, 0.95], [0.42, 1])
  return set([0, 0.25], ...(only ? [[0.156, 0.25] as XY, ...back(0.25, 0, 0.08), ...back(0, 1, 0.08), ...back(1, 0.25, 0.08)] : []), [0.236, 0.25], ...back(0.25, 0), ...top, ...output(w, h, 0.8, not), ...low, [0.15, 1], ...back(1, 0.75), [0, 0.75], [0.236, 0.75], ...back(0.75, 0.25))(w, h)
}
const brace = (w: number, h: number): XY[] => { const r = Math.min(w / 2, h / 4), c = w / 2; return [...arc(w, r, c, r, 270, 180, 10), ...arc(0, h / 2 - r, c, r, 0, 90, 10), ...arc(0, h / 2 + r, c, r, -90, 0, 10), ...arc(w, h - r, c, r, 180, 90, 10)] }
/** Tall when pulled out tall. Pulled out wide, it lies under the words. */
const lying = (f: (w: number, h: number) => XY[]) => (w: number, h: number): XY[] => (h >= w ? f(w, h) : f(h, w).map(([x, y]) => [y, h - x]))
/** All its lines in one go, which means going over some of them twice. */
function table(w: number, h: number, [cols, rows]: Cells): XY[] {
  const p: XY[] = [[0, 0], [w, 0], [w, h], [0, h], [0, 0]]
  let far = false
  for (let i = 1; i < cols; i++) { const x = (w * i) / cols; p.push([x, far ? h : 0], [x, far ? 0 : h]); far = !far }
  p.push([far ? w : 0, far ? h : 0], [0, far ? h : 0], [0, 0])
  far = false
  for (let i = 1; i < rows; i++) { const y = (h * i) / rows; p.push([far ? w : 0, y], [far ? 0 : w, y]); far = !far }
  return p
}
const axes = (w: number, h: number): XY[] => {
  const d = Math.min(14, w * 0.2, h * 0.2), t = d * 0.5
  return [[-0, 0], [t, d], [0, 0], [-t, d], [0, 0], [0, h], [w, h], [w - d, h - t], [w, h], [w - d, h + t], [w, h]]
}

interface Look {
  name: string
  line(w: number, h: number, cells: Cells): XY[]
  /** It ends where it began. */
  shut?: true
  /** Pulled out leftwards or upwards, it is turned over. */
  turns?: true
}
const BOXES: Record<BoxKind, Look> = {
  rect: { name: 'Box', shut: true, line: set([0, 0], [1, 0], [1, 1], [0, 1]) },
  round: { name: 'Rounded box', shut: true, line: (w, h) => rounded(w, h, Math.min(w, h) * 0.22) },
  ellipse: { name: 'Circle', shut: true, line: (w, h) => arc(w / 2, h / 2, w / 2, h / 2, -90, 270, 72).slice(0, -1) },
  triangle: { name: 'Triangle', shut: true, turns: true, line: set([0.5, 0], [1, 1], [0, 1]) },
  rtri: { name: 'Right triangle', shut: true, turns: true, line: set([0, 0], [1, 1], [0, 1]) },
  diamond: { name: 'Diamond', shut: true, line: set([0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]) },
  para: { name: 'Parallelogram', shut: true, turns: true, line: set([0.24, 0], [1, 0], [0.76, 1], [0, 1]) },
  trap: { name: 'Trapezium', shut: true, turns: true, line: set([0.22, 0], [0.78, 0], [1, 1], [0, 1]) },
  penta: { name: 'Pentagon', shut: true, line: ring(5) },
  hexa: { name: 'Hexagon', shut: true, line: set([0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]) },
  star: { name: 'Star', shut: true, line: ring(5, 0.382) },
  cloud: { name: 'Cloud', shut: true, line: filling(Array.from({ length: 126 }, (_, i) => { const t = (i * Math.PI) / 63, r = 0.78 + 0.22 * Math.abs(Math.sin(4.5 * t)); return [r * Math.cos(t), r * Math.sin(t)] })) },
  bubble: { name: 'Speech bubble', shut: true, line: (w, h) => { const H = h * 0.78; return rounded(w, H, Math.min(w, H) * 0.25, [[w * 0.46, H], [w * 0.2, h], [w * 0.27, H]]) } },
  cyl: { name: 'Cylinder', line: (w, h) => { const r = Math.min(h * 0.16, w * 0.3); return [...arc(w / 2, r, w / 2, r, 180, -180, 48), ...arc(w / 2, h - r, w / 2, r, 180, 0, 24), [w, r]] } },
  brace: { name: 'Curly bracket', turns: true, line: lying(brace) },
  bracket: { name: 'Square bracket', turns: true, line: lying((w, h) => [[w, 0], [0, 0], [0, h], [w, h]]) },
  check: { name: 'Tick', line: set([0, 0.55], [0.36, 1], [1, 0]) },
  cross: { name: 'Cross', line: set([0, 0], [1, 1], [0.5, 0.5], [1, 0], [0, 1]) },
  and: { name: 'AND gate', turns: true, line: and(false) },
  or: { name: 'OR gate', turns: true, line: or(false) },
  not: { name: 'NOT gate', turns: true, line: (w, h) => set([0, 0.5], [0.2, 0.5], [0.2, 0], [0.74, 0.5], ...bubble(w, h, 0.74), [0.2, 1], [0.2, 0.5])(w, h) },
  nand: { name: 'NAND gate', turns: true, line: and(true) },
  nor: { name: 'NOR gate', turns: true, line: or(true) },
  xor: { name: 'XOR gate', turns: true, line: or(false, true) },
  flip: { name: 'Flip-flop', turns: true, line: set([0, 0.22], [0.2, 0.22], [0.2, 0], [0.8, 0], [0.8, 0.22], [1, 0.22], [0.8, 0.22], [0.8, 0.78], [1, 0.78], [0.8, 0.78], [0.8, 1], [0.2, 1], [0.2, 0.78], [0, 0.78], [0.2, 0.78], [0.2, 0.61], [0.29, 0.5], [0.2, 0.39], [0.2, 0.22]) },
  axes: { name: 'Axes', turns: true, line: axes },
  table: { name: 'Table', line: table },
}
const LINES: Record<LineKind, string> = { line: 'Line', arrow: 'Arrow', darrow: 'Double arrow', wave: 'Wavy line', zigzag: 'Zigzag', loops: 'Loops', clock: 'Clock signal', curve: 'Curved arrow' }

/** In the order the tray shows them. */
export const SHAPES = [
  'line', 'arrow', 'darrow', 'wave', 'zigzag', 'loops', 'clock',
  'rect', 'round', 'ellipse', 'triangle', 'rtri', 'diamond', 'para',
  'trap', 'penta', 'hexa', 'star', 'cloud', 'bubble', 'cyl',
  'brace', 'bracket', 'check', 'cross', 'and', 'or', 'not',
  'nand', 'nor', 'xor', 'flip', 'curve', 'axes', 'table',
] satisfies ShapeKind[]
export const isLine = (k: string | undefined): k is LineKind => !!k && k in LINES
export const isWave = (k: string | undefined): k is WaveKind => /^(wave|zigzag|loops|clock)$/.test(k ?? '')
export const nameOf = (k: ShapeKind) => (isLine(k) ? LINES[k] : BOXES[k].name)
export const isShut = (k: ShapeKind) => !isLine(k) && !!BOXES[k]?.shut
/** Has an inside to tint. */
export const hasInside = (k: ShapeKind) => !isLine(k) && !/^(brace|bracket|check|cross|axes)$/.test(k)

/** What a shape needs to know besides where it goes. */
export type Way = Pick<Stroke, 'wave' | 'bend' | 'cells'>

/**
 * A line that repeats from `a` to `b`. `length` is one wave, stretched a little
 * so that whole ones fit, and `high` how far it swings to each side.
 */
function waves(kind: WaveKind, a: XY, b: XY, [length, high]: [number, number]): XY[] {
  const L = gap(a, b) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = kind === 'wave' ? Math.max(1, Math.round((L / length) * 2) / 2) : Math.max(1, Math.round(L / length)), w = L / n
  const out: XY[] = [], put = (x: number, y: number) => out.push([a[0] + u[0] * x + u[1] * y, a[1] + u[1] * x - u[0] * y])
  if (kind === 'wave') { const s = Math.max(12, Math.min(28, Math.round(w / 3))); for (let i = 0; i <= n * s + 0.5; i++) put((w * i) / s, high * Math.sin((i / s) * 2 * Math.PI)) }
  else if (kind === 'zigzag') { put(0, -high); for (let i = 0; i < n; i++) { put(w * (i + 0.5), high); put(w * (i + 1), -high) } }
  else if (kind === 'clock') for (let i = 0; i < n; i++) { put(w * i, -high); put(w * (i + 0.5), -high); put(w * (i + 0.5), high); put(w * (i + 1), high); if (i === n - 1) put(L, -high) }
  else {
    const r = Math.min(high, w * 0.8), all = n * 28
    for (let i = 0; i <= all; i++) { const t = (i / 28) * 2 * Math.PI, ease = Math.min(1, i / 8, (all - i) / 8); put((L * i) / all + r * Math.sin(t) * ease, -high * Math.cos(t)) }
  }
  return out
}

/** An arrowhead at `p`, for a line arriving in direction `angle`. It ends back at the tip. */
const head = (p: XY, angle: number, d: number): XY[] => [[p[0] - d * Math.cos(angle + 0.5), p[1] - d * Math.sin(angle + 0.5)], p, [p[0] - d * Math.cos(angle - 0.5), p[1] - d * Math.sin(angle - 0.5)], p]

/** From `a` to `b` in a bow. When the bow is much deeper than it is wide it swells into a loop, such as a state's arrow back to itself. */
export function bow(a: XY, b: XY, bend: number): XY[] {
  const L = Math.max(1, gap(a, b)), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [u[1], -u[0]], deep = bend * L, wide = Math.max(0, Math.abs(deep) - L * 0.6) * 1.3
  const at = (s: number, h: number): XY => [a[0] + u[0] * s + v[0] * h, a[1] + u[1] * s + v[1] * h], c = at(L * 0.25 - wide, (deep * 4) / 3), d = at(L * 0.75 + wide, (deep * 4) / 3)
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32, s = 1 - t, k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
    return [0, 1].map(j => k[0] * a[j] + k[1] * c[j] + k[2] * d[j] + k[3] * b[j]) as XY
  })
}

/** The line of a shape pulled out from `a` to `b`. */
export function between(kind: ShapeKind, a: XY, b: XY, size: number, way: Way = {}): XY[] {
  if (kind === 'line') return [a, b]
  if (isWave(kind)) return waves(kind, a, b, way.wave ?? [28, 5])
  if (kind === 'curve') {
    const p = bow(a, b, way.bend ?? 0.3), far = long(p), d = Math.min(far * 0.4, 9 + size * 2.6)
    // Point the head along the last stretch as long as itself, not along the very tip, or it looks twisted.
    let i = p.length - 2
    while (i > 0 && gap(p[i], b) < d * 0.8) i--
    return [...p, ...head(b, Math.atan2(b[1] - p[i][1], b[0] - p[i][0]), d)]
  }
  if (kind === 'arrow' || kind === 'darrow') {
    const L = gap(a, b) || 1, d = Math.min(L * 0.45, 9 + size * 2.6), t = Math.atan2(b[1] - a[1], b[0] - a[0])
    return kind === 'arrow' ? [a, b, ...head(b, t, d)] : [a, ...head(a, t + Math.PI, d), b, ...head(b, t, d)]
  }
  const s = BOXES[kind] ?? BOXES.rect, w = Math.max(1, Math.abs(b[0] - a[0])), h = Math.max(1, Math.abs(b[1] - a[1])), x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1])
  const over = !!s.turns && b[0] < a[0], up = !!s.turns && b[1] < a[1]
  return s.line(w, h, way.cells ?? [4, 4]).map(([u, v]) => [x + (over ? w - u : u), y + (up ? h - v : v)])
}
/** The same, as it is stored. A shape that closes is brought back to its first corner. */
export const drawn = (kind: ShapeKind, a: XY, b: XY, size: number, way?: Way) => { const p = between(kind, a, b, size, way); return flat3(isShut(kind) ? [...p, p[0]] : p) }

/** How the Shapes tool is set. */
export type Looks = Prefs['shape']
/** What else this kind of shape goes by. */
export const wayOf = (kind: ShapeKind, p: Looks): Way => ({ ...(isWave(kind) && { wave: [140 / p.waves, p.height / 2] as [number, number] }), ...(kind === 'curve' && { bend: p.bend }), ...(kind === 'table' && { cells: [p.cols, p.rows] as Cells }) })
/** What the Shapes tool makes, pulled out from `a` to `b`. */
export function make(p: Looks, a: Pt, b: Pt): Omit<Stroke, 'id' | 'z' | 'layer'> {
  const { kind, color, size, alpha, pen } = p, tint = p.fill && hasInside(kind), way = wayOf(kind, p)
  // Lines meant to run along words rarely start out quite level.
  if (isWave(kind) && Math.abs(b.y - a.y) < Math.abs(b.x - a.x) * 0.14) b = { x: b.x, y: a.y }
  const base = { type: 'stroke' as const, pen, color, ...(p.finish && pen !== 'marker' && { finish: p.finish }), alpha, sim: false, smooth: 0, kind, cut: true, from: [a.x, a.y, b.x, b.y].map(cents), ...way, pts: drawn(kind, [a.x, a.y], [b.x, b.y], size, way) }
  // Tinted in highlighter means coloured in.
  return tint && pen === 'marker' ? { ...base, size: 2, area: true } : { ...base, size, ...(tint && { tint: true }) }
}

/** The line of a shape on its button, 24 by 24. */
export function iconPath(kind: ShapeKind): string {
  const gate = /^(and|or|not|nand|nor|xor|flip)$/.test(kind), w = gate ? 20 : /brace|bracket/.test(kind) ? 7 : 17, h = gate ? 13 : /cloud|bubble|para|trap|round|rect|table/.test(kind) ? 13 : 16, x = 12 - w / 2, y = 12 - h / 2
  const p = isWave(kind) ? waves(kind, [3, 12], [21, 12], kind === 'loops' ? [6, 3.6] : kind === 'clock' ? [9, 4] : [kind === 'wave' ? 7.2 : 6, 3.4])
    : kind === 'curve' ? between(kind, [4, 17.5], [20, 17.5], -1, { bend: 0.62 })
      : isLine(kind) ? between(kind, [5, 19], [19, 5], 0) : BOXES[kind].line(w, h, [3, 3]).map(q => [x + q[0], y + q[1]] as XY)
  return `M${p.map(q => `${cents(q[0])} ${cents(q[1])}`).join('L')}${isShut(kind) ? 'Z' : ''}`
}
