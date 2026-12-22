// The ink of a shape: straight sides, exact corners, and each pen's own way of changing its width.
import { arc, cents, gap, pairs, type XY } from './shapes'
import type { PenKind, Stroke } from './types'

type Line = Pick<Stroke, 'pts' | 'size' | 'pen' | 'smooth'>
const at = (q: XY) => `${cents(q[0])} ${cents(q[1])}`
const between = (a: XY, b: XY): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

/** The edge of a region: straight between its points when it is a perfect shape, smooth when it was drawn by hand. */
export function regionPath(s: Line): string {
  const p = pairs(s.pts)
  if (p.length < 3) return ''
  if (s.smooth === 0) return `M${p.map(at).join('L')}Z`
  return `M${at(between(p[p.length - 1], p[0]))}Q${p.map((q, i) => `${at(q)} ${at(between(q, p[(i + 1) % p.length]))} `).join('')}Z`
}
/** The inside of a shape, for its tint. */
export const insidePath = (s: Pick<Stroke, 'pts'>) => `M${pairs(s.pts).map(at).join('L')}Z`

/** Where a long straight side runs into a curve, a point close to the join keeps the side straight. */
const eased = (p: XY[]) => p.flatMap((q, i): XY[] => {
  const n = p[i + 1]
  if (!n) return [q]
  const far = gap(q, n), before = i ? gap(p[i - 1], q) : far, after = p[i + 2] ? gap(n, p[i + 2]) : far, on = (t: number): XY => [q[0] + (n[0] - q[0]) * t, q[1] + (n[1] - q[1]) * t]
  return [q, ...(far > before * 2.5 && before > 0.5 ? [on(before / far)] : []), ...(far > after * 2.5 && after > 0.5 ? [on(1 - after / far)] : [])]
})
/** The narrowest a pen's line gets, as a share of its size, and how much wider it is going straight down. */
const LEAN: Partial<Record<PenKind, [number, number]>> = { fountain: [0.6, 0.4], brush: [0.5, 0.55], pencil: [0.9, 0] }

/** One band for each smooth run of the line, round at both ends, so that corners stay exactly where they are. */
export function ribbon(s: Line): string {
  const p = eased(pairs(s.pts).filter((q, i, a) => !i || gap(q, a[i - 1]) > 0.05)), [low, by] = LEAN[s.pen] ?? [1, 0], R = s.size / 2, deg = 180 / Math.PI
  if (!p.length) return ''
  if (p.length < 2) return `M${arc(p[0][0], p[0][1], R, R, 0, 330, 11).map(at).join('L')}Z`
  const d = p.slice(1).map((q, i) => { const l = gap(p[i], q); return [(q[0] - p[i][0]) / l, (q[1] - p[i][1]) / l] })
  const side = (e: XY[]) => (e.length < 4 ? e.map(at).join('L') : `${at(e[0])}Q${e.slice(1, -1).map((q, i) => `${at(q)} ${i === e.length - 3 ? at(e[e.length - 1]) : at(between(q, e[i + 2]))} `).join('')}`)
  const loop = gap(p[0], p[p.length - 1]) < 0.5
  let from = 0, out = ''
  for (let i = 1; i < p.length; i++) {
    // Go on unless it turns sharply, or more tightly than the line is wide.
    if (i < d.length) {
      const c = d[i - 1][0] * d[i][0] + d[i - 1][1] * d[i][1]
      if (c > 0.94 && Math.min(gap(p[i - 1], p[i]), gap(p[i], p[i + 1])) > R * 1.05 * Math.acos(Math.min(1, c))) continue
    }
    const left: XY[] = [], right: XY[] = [], wide: number[] = [], way: number[] = []
    for (let k = from; k <= i; k++) {
      const a = d[Math.max(from, k - 1)], b = d[Math.min(i - 1, k)], l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1, t = [(a[0] + b[0]) / l, (a[1] + b[1]) / l]
      const before = d[k - 1] ?? (loop ? d[d.length - 1] : d[0]), after = d[k] ?? (loop ? d[0] : d[d.length - 1]), r = R * (low + (by * (Math.abs(before[1]) + Math.abs(after[1]))) / 2)
      wide.push(r); way.push(Math.atan2(t[1], t[0]) * deg)
      left.push([p[k][0] - t[1] * r, p[k][1] + t[0] * r]); right.unshift([p[k][0] + t[1] * r, p[k][1] - t[0] * r])
    }
    const cap = (q: XY, r: number, a: number) => arc(q[0], q[1], r, r, a, a - 180, 8).slice(1, -1).map(at).join('L')
    out += `M${side(left)}L${cap(p[i], wide[wide.length - 1], way[way.length - 1] + 90)}L${side(right)}L${cap(p[from], wide[0], way[0] - 90)}Z`
    from = i
  }
  return out
}
