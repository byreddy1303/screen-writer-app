import { dist, segDist } from './geometry'
import type { Pt, ShapeKind } from './types'

export interface Guess { kind: ShapeKind; a: Pt; b: Pt }

/** Turn a hand-drawn stroke into a clean shape, or null when it isn't clearly one. */
export function recognise(pts: number[]): Guess | null {
  const p: Pt[] = []
  for (let i = 0; i < pts.length; i += 3) {
    const last = p[p.length - 1]
    if (!last || dist(last.x, last.y, pts[i], pts[i + 1]) > 1.5) p.push({ x: pts[i], y: pts[i + 1] })
  }
  if (p.length < 4) return null
  const first = p[0], last = p[p.length - 1]
  let len = 0
  for (let i = 1; i < p.length; i++) len += dist(p[i].x, p[i].y, p[i - 1].x, p[i - 1].y)
  if (len < 40) return null

  const span = dist(first.x, first.y, last.x, last.y)
  const stray = Math.max(...p.map(q => segDist(q.x, q.y, first.x, first.y, last.x, last.y)))
  if (span > len * 0.9 && stray < span * 0.08) return { kind: 'line', a: first, b: level(first, last) }

  const xs = p.map(q => q.x), ys = p.map(q => q.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const w = x1 - x0, h = y1 - y0
  if (span > Math.max(w, h) * 0.3 || w < 16 || h < 16) return null

  // Share of the bounding box a closed outline fills: box 1, circle 0.785, triangle 0.5.
  let area = 0
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; area += p[i].x * q.y - q.x * p[i].y }
  const share = Math.abs(area) / 2 / (w * h)
  const a = { x: x0, y: y0 }, b = { x: x1, y: y1 }
  if (share > 0.88) return { kind: 'rect', a, b }
  if (share > 0.68) {
    // Nearly round means they were drawing a circle.
    if (Math.abs(w - h) < 0.15 * Math.max(w, h)) {
      const r = (w + h) / 4, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
      return { kind: 'ellipse', a: { x: cx - r, y: cy - r }, b: { x: cx + r, y: cy + r } }
    }
    return { kind: 'ellipse', a, b }
  }
  // Only an upright triangle: narrow at the top, both feet at the bottom.
  const apex = p.reduce((m, q) => (q.y < m.y ? q : m))
  if (share > 0.38 && share < 0.62 && Math.abs(apex.x - (x0 + x1) / 2) < w * 0.25) return { kind: 'triangle', a, b }
  return null
}

/** Straighten lines that are within 4 degrees of level or upright. */
function level(a: Pt, b: Pt): Pt {
  const slope = Math.abs(Math.atan2(b.y - a.y, b.x - a.x))
  const four = (4 * Math.PI) / 180
  if (slope < four || Math.PI - slope < four) return { x: b.x, y: a.y }
  if (Math.abs(slope - Math.PI / 2) < four) return { x: a.x, y: b.y }
  return b
}
