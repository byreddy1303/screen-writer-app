import type { Item, Pt, Rect, Stroke, TextItem } from './types'
import { FONTS } from './types'

export const NOTE_FONT = 15
export const NOTE_PAD = 12
export const LINE = 1.35

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by)

export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0
  return dist(px, py, ax + t * dx, ay + t * dy)
}

export function inPolygon(x: number, y: number, poly: Pt[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export const union = (a: Rect | null, b: Rect): Rect => {
  if (!a) return b
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}
export const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

let measurer: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null
export function textWidth(text: string, font: string) {
  measurer ??= new OffscreenCanvas(1, 1).getContext('2d')
  if (!measurer) return text.length * 8
  measurer.font = font
  return measurer.measureText(text).width
}

export function wrap(text: string, font: string, width: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/(?<=\s)/)) {
      if (line && textWidth((line + word).trimEnd(), font) > width) { out.push(line.trimEnd()); line = '' }
      line += word
      while (textWidth(line.trimEnd(), font) > width && line.length > 1) {
        let n = line.length - 1
        while (n > 1 && textWidth(line.slice(0, n), font) > width) n--
        out.push(line.slice(0, n)); line = line.slice(n)
      }
    }
    out.push(line.trimEnd())
  }
  return out
}

export const textFont = (t: Pick<TextItem, 'size' | 'font'>) => `${t.font === 'sans' ? 500 : 400} ${t.size}px ${FONTS[t.font]}`
export const noteFont = `500 ${NOTE_FONT}px ${FONTS.sans}`

const boxes = new WeakMap<Item, Rect>()

/** Bounds in the item's own coordinates, including the width of the line. */
export function bounds(item: Item): Rect {
  let r = boxes.get(item)
  if (!r) boxes.set(item, (r = measure(item)))
  return r
}

function measure(item: Item): Rect {
  switch (item.type) {
    case 'stroke': {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (let i = 0; i < item.pts.length; i += 3) {
        x0 = Math.min(x0, item.pts[i]); x1 = Math.max(x1, item.pts[i])
        y0 = Math.min(y0, item.pts[i + 1]); y1 = Math.max(y1, item.pts[i + 1])
      }
      const m = item.size
      return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m }
    }
    case 'shape': {
      const m = item.size * (item.kind === 'arrow' ? 4 : 1)
      return {
        x: Math.min(item.a.x, item.b.x) - m, y: Math.min(item.a.y, item.b.y) - m,
        w: Math.abs(item.a.x - item.b.x) + 2 * m, h: Math.abs(item.a.y - item.b.y) + 2 * m,
      }
    }
    case 'text': {
      const lines = item.text.split('\n'), font = textFont(item)
      return { ...item.at, w: Math.max(8, ...lines.map(l => textWidth(l, font))), h: lines.length * item.size * LINE }
    }
    case 'note': {
      const lines = wrap(item.text, noteFont, item.w - 2 * NOTE_PAD)
      return { ...item.at, w: item.w, h: Math.max(64, lines.length * NOTE_FONT * LINE + 2 * NOTE_PAD) }
    }
    case 'cover':
      return { ...item.at, w: item.w, h: item.h }
  }
}

/** Points that stand for the item when testing it against a lasso. */
export function samples(item: Item): Pt[] {
  if (item.type === 'stroke') {
    const out: Pt[] = []
    for (let i = 0; i < item.pts.length; i += 3) out.push({ x: item.pts[i], y: item.pts[i + 1] })
    return out
  }
  const b = bounds(item)
  return [
    { x: b.x + b.w / 2, y: b.y + b.h / 2 },
    { x: b.x + b.w * 0.15, y: b.y + b.h * 0.15 }, { x: b.x + b.w * 0.85, y: b.y + b.h * 0.15 },
    { x: b.x + b.w * 0.15, y: b.y + b.h * 0.85 }, { x: b.x + b.w * 0.85, y: b.y + b.h * 0.85 },
  ]
}

export function touches(item: Item, x: number, y: number, r: number): boolean {
  const b = bounds(item)
  if (x < b.x - r || y < b.y - r || x > b.x + b.w + r || y > b.y + b.h + r) return false
  if (item.type === 'stroke') {
    const reach = r + item.size / 2, p = item.pts
    if (p.length === 3) return dist(x, y, p[0], p[1]) <= reach
    for (let i = 3; i < p.length; i += 3)
      if (segDist(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) <= reach) return true
    return false
  }
  if (item.type === 'shape' && !item.fill) {
    const reach = r + item.size / 2 + 2
    const { a, b: c, kind } = item
    if (kind === 'line' || kind === 'arrow') return segDist(x, y, a.x, a.y, c.x, c.y) <= reach
    const x0 = Math.min(a.x, c.x), x1 = Math.max(a.x, c.x), y0 = Math.min(a.y, c.y), y1 = Math.max(a.y, c.y)
    if (kind === 'ellipse') {
      const rx = Math.max(1, (x1 - x0) / 2), ry = Math.max(1, (y1 - y0) / 2)
      const d = Math.hypot((x - (x0 + x1) / 2) / rx, (y - (y0 + y1) / 2) / ry)
      return Math.abs(d - 1) * Math.min(rx, ry) <= reach
    }
    const c4: Pt[] = kind === 'triangle'
      ? [{ x: (x0 + x1) / 2, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
      : [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
    return c4.some((p, i) => { const q = c4[(i + 1) % c4.length]; return segDist(x, y, p.x, p.y, q.x, q.y) <= reach })
  }
  return true
}

/**
 * Rub a circle out of a stroke. Returns the pieces that survive, or null if
 * the circle missed it.
 */
export function rub(stroke: Stroke, x: number, y: number, r: number): number[][] | null {
  if (!touches(stroke, x, y, r)) return null
  const reach = r + stroke.size / 4
  // Fast strokes have points far apart; fill in so the cut lands where the eraser was.
  const p = stroke.pts, dense: number[] = p.slice(0, 3)
  const step = Math.max(1, reach / 3)
  for (let i = 3; i < p.length; i += 3) {
    const n = Math.ceil(dist(p[i - 3], p[i - 2], p[i], p[i + 1]) / step)
    for (let k = 1; k <= n; k++) for (let c = 0; c < 3; c++) dense.push(p[i - 3 + c] + ((p[i + c] - p[i - 3 + c]) * k) / n)
  }
  const pieces: number[][] = []
  let run: number[] = [], hit = false
  for (let i = 0; i < dense.length; i += 3) {
    if (dist(dense[i], dense[i + 1], x, y) <= reach) {
      hit = true
      if (run.length > 3) pieces.push(run)
      run = []
    } else run.push(dense[i], dense[i + 1], dense[i + 2])
  }
  if (run.length > 3) pieces.push(run)
  return hit ? pieces : null
}

export function transform<T extends Item>(item: T, f: (p: Pt) => Pt, scale: number): T {
  const it = structuredClone(item) as Item
  if (it.type === 'stroke') {
    for (let i = 0; i < it.pts.length; i += 3) {
      const q = f({ x: it.pts[i], y: it.pts[i + 1] }); it.pts[i] = q.x; it.pts[i + 1] = q.y
    }
    it.size *= scale
  } else if (it.type === 'shape') { it.a = f(it.a); it.b = f(it.b); it.size *= scale }
  else {
    it.at = f(it.at)
    if (it.type === 'text') it.size *= scale
    else { it.w *= scale; if (it.type === 'cover') it.h *= scale }
  }
  return it as T
}
