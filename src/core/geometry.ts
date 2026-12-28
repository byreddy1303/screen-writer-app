import { drawnIn, ownName } from './faces'
import { trace } from './hand'
import { dense, pairs, within } from './shapes'
import type { FontKind, Item, Pt, Rect, Stroke, TextItem } from './types'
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

/** How one of our letterings measures at size 1: the width of words, how high they reach, and how far below the middle of its line a letter stands. */
export function lettering(font: FontKind, face?: string) {
  const at = textFont({ size: 100, font, face }), wide = (text: string) => textWidth(text, at) / 100
  const reach = (text: string, from: 'middle' | 'alphabetic') => { wide(text); const c = measurer!, was = c.textBaseline; c.textBaseline = from; const m = c.measureText(text); c.textBaseline = was; return m }
  return { wide, top: (text: string) => reach(text, 'alphabetic').actualBoundingBoxAscent / 100, foot: reach('x', 'middle').actualBoundingBoxDescent / 100 }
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

/** The built-in typeface that must be there for these words. Handwritten lettering is Kalam, which a website hasn't got. */
export const needs = (t: { font?: TextItem['font']; face?: string }) => t.face ?? (t.font === 'hand' ? 'kalam' : undefined)
export const textFont = (t: Pick<TextItem, 'size' | 'font' | 'face'> & { bold?: boolean }) => `${t.bold ? 700 : t.font === 'sans' && !t.face ? 500 : 400} ${t.size}px ${t.face ? drawnIn(t.face) : t.font === 'hand' ? `"${ownName('kalam')}", ${FONTS.hand}` : FONTS[t.font]}`

/**
 * How much lower a line of words lies in a text box of the browser's than where we draw it, in the same font. We centre
 * the letters, and a box centres the room that the typeface asks for, which some want more of above than below.
 */
export function sag(font: string): number {
  textWidth('x', font)
  if (!measurer) return 0
  const was = measurer.textBaseline
  measurer.textBaseline = 'middle'
  const m = measurer.measureText('x')
  measurer.textBaseline = was
  return (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2
}

/** One laid-out line of a text box. `mark` is drawn in the space before it. */
export interface TextLine { text: string; x: number; y: number; h: number; font: string; mark?: 'dot' | 'box' | 'done'; row: number }
let laid = new WeakMap<TextItem, TextLine[]>()
/** Where each line of a text box goes, measured from its top left. */
export function layText(t: TextItem): TextLine[] {
  const hit = laid.get(t)
  if (hit) return hit
  const out: TextLine[] = []
  let y = 0
  t.text.split('\n').forEach((raw, row) => {
    const list = raw.match(/^\s*(?:[-•*]|\[( |x|X)?\])\s+/), head = !list && raw.match(/^(#{1,3})\s+/)
    const size = head ? t.size * [1.7, 1.4, 1.18][head[1].length - 1] : t.size, font = textFont({ ...t, size, bold: !!head || !!t.bold })
    const mark = !list ? undefined : !list[0].includes('[') ? 'dot' : /x/i.test(list[1] ?? '') ? 'done' : 'box'
    const x = list ? t.size * 1.35 : 0, words = raw.slice((list || head || [''])[0].length)
    const lines = t.w ? wrap(words, font, Math.max(20, t.w - x)) : [words]
    lines.forEach((text, i) => { out.push({ text, x, y, h: size * LINE, font, row, ...(mark && !i && { mark }) }); y += size * LINE })
  })
  laid.set(t, out)
  return out
}
export const noteFont = (n: { face?: string }, size = NOTE_FONT) => `${n.face ? 400 : 500} ${size}px ${n.face ? drawnIn(n.face) : FONTS.sans}`
/** A typeface has only just arrived, so everything measured without it was measured wrong. */
export function measureAgain() { laid = new WeakMap(); boxes = new WeakMap() }

let boxes = new WeakMap<Item, Rect>()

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
      const lines = layText(item), end = lines[lines.length - 1]
      return { ...item.at, w: item.w ?? Math.max(8, ...lines.map(l => l.x + textWidth(l.text, l.font))), h: end.y + end.h }
    }
    case 'note': {
      const lines = wrap(item.text, noteFont(item), item.w - 2 * NOTE_PAD)
      return { ...item.at, w: item.w, h: Math.max(64, lines.length * NOTE_FONT * LINE + 2 * NOTE_PAD) }
    }
    case 'cover': case 'image':
      return { ...item.at, w: item.w, h: item.h }
    case 'stamp':
      return { x: item.at.x - item.size / 2, y: item.at.y - item.size / 2, w: item.size, h: item.size }
    case 'tape': {
      const m = item.size / 2
      return { x: Math.min(item.a.x, item.b.x) - m, y: Math.min(item.a.y, item.b.y) - m, w: Math.abs(item.a.x - item.b.x) + 2 * m, h: Math.abs(item.a.y - item.b.y) + 2 * m }
    }
  }
}

/** Points that stand for the item when testing it against a lasso. */
export function samples(item: Item): Pt[] {
  if (item.type === 'stroke') {
    // A shape is only corners, and a long side must count for as much as it is long.
    if (item.kind || item.area) { const p = pairs(item.pts), b = bounds(item); return dense(p, !!item.area, Math.max(4, (b.w + b.h) / 40)).map(([x, y]) => ({ x, y })) }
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
    if (item.area || item.tint) {
      const q = pairs(p), z = q[q.length - 1]
      if (within(x, y, q) || segDist(x, y, z[0], z[1], q[0][0], q[0][1]) <= reach) return true
    }
    if (p.length === 3) return dist(x, y, p[0], p[1]) <= reach
    for (let i = 3; i < p.length; i += 3)
      if (segDist(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) <= reach) return true
    return false
  }
  if (item.type === 'tape') return segDist(x, y, item.a.x, item.a.y, item.b.x, item.b.y) <= r + item.size / 2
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

/** What an item becomes when only some of its line is left. A piece of a shape isn't a shape. */
export function piece(s: Stroke, pts: number[]): Stroke {
  const { kind, from: _f, wave: _w, bend: _b, cells: _c, tint: _t, ...rest } = s
  return { ...rest, pts, cut: true, ...(kind && { kind: 'cut' as const }) }
}

/**
 * Rub a circle out of a stroke. Returns the pieces that survive, or null if
 * the circle missed it.
 */
export function rub(stroke: Stroke, x: number, y: number, r: number): number[][] | null {
  if (!touches(stroke, x, y, r)) return null
  // A region is one piece of colour, so it goes all at once.
  if (stroke.area) return []
  const reach = r + stroke.size / 4
  // Fast strokes have points far apart; fill in so the cut lands where the eraser was.
  const p = stroke.made ? trace(stroke.pts, 2.5) : stroke.pts, dense: number[] = p.slice(0, 3)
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
    if (it.from) { const a = f({ x: it.from[0], y: it.from[1] }), b = f({ x: it.from[2], y: it.from[3] }); it.from = [a.x, a.y, b.x, b.y] }
    if (it.wave) it.wave = [it.wave[0] * scale, it.wave[1] * scale]
    it.size *= scale
  } else if (it.type === 'shape' || it.type === 'tape') { it.a = f(it.a); it.b = f(it.b); it.size *= scale }
  else {
    it.at = f(it.at)
    if (it.type === 'text') { it.size *= scale; if (it.w) it.w *= scale }
    else if (it.type === 'stamp') it.size *= scale
    else { it.w *= scale; if (it.type !== 'note') it.h *= scale }
  }
  return it as T
}
