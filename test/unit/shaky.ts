// A hand that isn't steady: sides lean and bow, corners are rounded, ends overrun or fall short, and the whole thing trembles.
export type XY = [number, number]
let seed = 1
export const reset = (n: number) => { seed = n }
export const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const bell = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd())

/** Slow wandering plus a little fast shaking, as a hand has. */
function tremble(p: XY[], amount: number): XY[] {
  const waves = Array.from({ length: 4 }, () => [0.02 + rnd() * 0.1, rnd() * 7, bell() * amount * 0.7, bell() * amount * 0.7])
  return p.map(([x, y], i) => { let dx = bell() * 0.25 * amount, dy = bell() * 0.25 * amount; for (const [f, a, u, v] of waves) { dx += u * Math.sin(i * f + a); dy += v * Math.cos(i * f + a) } return [Math.round((x + dx) * 10) / 10, Math.round((y + dy) * 10) / 10] })
}
/** The pen rests before it is lifted, and shakes there. */
const rest = (p: XY[], m: number): XY[] => { const e = p[p.length - 1]; return [...p, ...Array.from({ length: 6 }, (): XY => [e[0] + bell() * 0.8 * m, e[1] + bell() * 0.8 * m])] }

/** `m` is how messy: 0 is a ruler, 1 an ordinary hand, 1.6 a bad one. */
export function polygon(corners: XY[], m: number): XY[] {
  const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]), D = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), n = corners.length
  const from = Math.floor(rnd() * n), way = rnd() < 0.5 ? 1 : -1, c = Array.from({ length: n }, (_, i) => corners[(((from + i * way) % n) + n) % n]).map((q): XY => [q[0] + bell() * D * 0.022 * m, q[1] + bell() * D * 0.022 * m])
  const line: XY[] = []
  for (let i = 0; i < n; i++) {
    const a = c[i], b = c[(i + 1) % n], bow = bell() * D * 0.018 * m, l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], k = Math.max(4, Math.round(l / 3))
    for (let j = 0; j < k; j++) { const t = j / k, h = Math.sin(t * Math.PI) * bow; line.push([a[0] + u[0] * l * t - u[1] * h, a[1] + u[1] * l * t + u[0] * h]) }
  }
  // Stop short of the start, or run past it.
  const over = Math.round(bell() * line.length * 0.03 * m), open = over < 0 ? line.slice(0, over) : [...line, ...line.slice(0, over + 1)]
  // Corners are cut a little, more the messier it is.
  const r = Math.round(1 + m * 2)
  const soft = open.map((_, i): XY => { const w = open.slice(Math.max(0, i - r), i + r + 1); return [w.reduce((s, q) => s + q[0], 0) / w.length, w.reduce((s, q) => s + q[1], 0) / w.length] })
  return rest(tremble(soft, m), m)
}
export function oval(cx: number, cy: number, rx: number, ry: number, m: number): XY[] {
  const from = rnd() * 7, way = rnd() < 0.5 ? 1 : -1, dent = [bell() * 0.035 * m, rnd() * 7, bell() * 0.025 * m, rnd() * 7], turn = 2 * Math.PI * (1 + bell() * 0.03 * m), n = Math.max(24, Math.round((rx + ry) * 1.05)), drift = bell() * 0.05 * m
  return rest(tremble(Array.from({ length: n + 1 }, (_, i): XY => { const t = (i / n) * turn, a = from + way * t, r = 1 + dent[0] * Math.sin(2 * a + dent[1]) + dent[2] * Math.sin(3 * a + dent[3]) + (drift * t) / turn; return [cx + rx * r * Math.cos(a), cy + ry * r * Math.sin(a)] }), m), m)
}
export const ring = (n: number, r: number, inner = 0): XY[] => Array.from({ length: inner ? n * 2 : n }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI * 2) / (inner ? n * 2 : n), k = inner && i % 2 ? inner * r : r; return [200 + k * Math.cos(a), 200 + k * Math.sin(a)] })
/** Through these points without closing. */
export function open(points: XY[], m: number): XY[] {
  const D = Math.max(...points.map(p => p[0])) - Math.min(...points.map(p => p[0])), c = points.map((q): XY => [q[0] + bell() * D * 0.008 * m, q[1] + bell() * D * 0.008 * m]), line: XY[] = []
  for (let i = 1; i < c.length; i++) { const l = Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]), k = Math.max(2, Math.round(l / 3)); for (let j = 0; j < k; j++) line.push([c[i - 1][0] + ((c[i][0] - c[i - 1][0]) * j) / k, c[i - 1][1] + ((c[i][1] - c[i - 1][1]) * j) / k]) }
  return rest(tremble([...line, c[c.length - 1]], m * 0.8), m)
}
