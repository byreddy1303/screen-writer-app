import { BlendMode, concatTransformationMatrix, LineCapStyle, LineJoinStyle, PDFDocument, popGraphicsState, pushGraphicsState, rgb, setLineJoin, type PDFPage } from 'pdf-lib'
import { bounds } from '../core/geometry'
import { kindOf } from '../core/layers'
import { DARK_MARKER, hasGrain, pathOf } from '../core/paint'
import type { Item, Shape, Stroke } from '../core/types'
import { backdrop, marks, PAGE, roomMarks } from '../pages/paper'
import type { Paper, Room } from '../platform/library'
import { blobOf, drawInk, type Placed } from './compose'

export type Matrix = [number, number, number, number, number, number]
const hex = (c: string) => { const v = parseInt(c.slice(1, 7), 16); return rgb((v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255) }

export function invert([a, b, c, d, e, f]: Matrix): Matrix {
  const k = a * d - b * c
  return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k]
}

/** Smooth pens go in as real curves. Textured pens, lettering and notes go in as sharp pictures. */
const asCurve = (i: Item): i is Stroke | Shape => i.type === 'shape' || (i.type === 'stroke' && !hasGrain(i.pen))

/**
 * Add ink to a PDF page. `view` is the page's own view transform (PDF points to
 * an upright page measured from the top left), so rotated and cropped pages
 * come out right.
 */
export async function inkOnPage(pdf: PDFDocument, page: PDFPage, view: Matrix, placed: Placed[]) {
  if (!placed.length) return
  const [a, b, c, d, e, f] = invert(view)
  // pdf-lib measures upwards; flipping here lets everything below use top-left coordinates.
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(a, b, -c, -d, e, f), setLineJoin(LineJoinStyle.Round))
  const marker = (p: Placed) => kindOf(p.item) !== 'ink'
  const ordered = [...placed.filter(marker), ...placed.filter(p => !marker(p))]
  for (let i = 0; i < ordered.length; i++) {
    const { item, tf } = ordered[i]
    if (asCurve(item)) {
      const color = hex(item.color), at = { x: tf.dx, y: -tf.dy, scale: tf.s }
      const d = pathOf(item)
      if (!d) continue
      if (item.type === 'stroke') {
        page.drawSvgPath(d, { ...at, color, opacity: item.alpha * (kindOf(item) === 'glow' ? DARK_MARKER : 1),
          blendMode: { hl: BlendMode.Multiply, glow: BlendMode.Screen, ink: undefined }[kindOf(item)] })
      } else {
        const solid = item.fill && item.kind !== 'line' && item.kind !== 'arrow'
        if (solid) page.drawSvgPath(d, { ...at, color, opacity: item.alpha * 0.22 })
        page.drawSvgPath(d, { ...at, borderColor: color, borderWidth: item.size, borderOpacity: item.alpha, borderLineCap: LineCapStyle.Round })
      }
      continue
    }
    // Gather neighbours in the pile into one picture, keeping what is on top on top.
    const run: Placed[] = []
    while (i < ordered.length && !asCurve(ordered[i].item)) run.push(ordered[i++])
    i--
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const p of run) {
      const r = bounds(p.item), m = 18
      x0 = Math.min(x0, r.x * p.tf.s + p.tf.dx - m); y0 = Math.min(y0, r.y * p.tf.s + p.tf.dy - m)
      x1 = Math.max(x1, (r.x + r.w) * p.tf.s + p.tf.dx + m); y1 = Math.max(y1, (r.y + r.h) * p.tf.s + p.tf.dy + m)
    }
    const k = Math.min(4, 4000 / Math.max(x1 - x0, y1 - y0))
    const cv = new OffscreenCanvas(Math.max(1, Math.ceil((x1 - x0) * k)), Math.max(1, Math.ceil((y1 - y0) * k)))
    drawInk(cv.getContext('2d')!, run.map(p => ({ item: p.item, tf: { ...p.tf, dx: p.tf.dx - x0, dy: p.tf.dy - y0 } })), k)
    const png = await pdf.embedPng(await (await blobOf(cv)).arrayBuffer())
    page.drawImage(png, { x: x0, y: -y1, width: cv.width / k, height: cv.height / k })
  }
  page.pushOperators(popGraphicsState())
}

/** Widen or lengthen a page and rule the new part. `view` maps PDF points to the page as it is read, whichever way round it was scanned. */
export function roomOnPage(page: PDFPage, view: Matrix, own: { w: number; h: number }, r: Room) {
  const back = invert(view), at = (x: number, y: number) => ({ x: back[0] * x + back[2] * y + back[4], y: back[1] * x + back[3] * y + back[5] })
  const w = own.w + (r.right ?? 0), h = own.h + (r.below ?? 0), c = [at(0, 0), at(w, h)], x = Math.min(c[0].x, c[1].x), y = Math.min(c[0].y, c[1].y), W = Math.abs(c[0].x - c[1].x), H = Math.abs(c[0].y - c[1].y)
  page.setMediaBox(x, y, W, H); page.setCropBox(x, y, W, H)
  const fill = (x0: number, y0: number, x1: number, y1: number, color: string) => { const p = at(x0, y0), q = at(x1, y1); page.drawRectangle({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(p.x - q.x), height: Math.abs(p.y - q.y), color: hex(color) }) }
  if (r.right) fill(own.w, 0, w, h, backdrop(r.paper))
  if (r.below) fill(0, own.h, own.w, h, backdrop(r.paper))
  const k = Math.hypot(back[0], back[1])
  for (const m of roomMarks(r.paper, { w, h }, { x: own.w, y: own.h, right: r.right ?? 0 })) {
    if (m.x1 === m.x2 && m.y1 === m.y2) page.drawCircle({ ...at(m.x1, m.y1), size: (m.w / 2) * k, color: hex(m.color) })
    else page.drawLine({ start: at(m.x1, m.y1), end: at(m.x2, m.y2), thickness: m.w * k, color: hex(m.color) })
  }
}

/** A fresh PDF page with notebook paper on it, and the view transform for it. */
export function paperPage(pdf: PDFDocument, paper: Paper, size = PAGE, k = 0.75): { page: PDFPage; view: Matrix } {
  const h = size.h * k, page = pdf.addPage([size.w * k, h])
  page.drawRectangle({ x: 0, y: 0, width: size.w * k, height: h, color: hex(backdrop(paper)) })
  for (const m of marks(paper, size)) {
    if (m.x1 === m.x2 && m.y1 === m.y2) page.drawCircle({ x: m.x1 * k, y: h - m.y1 * k, size: (m.w / 2) * k, color: hex(m.color) })
    else page.drawLine({ start: { x: m.x1 * k, y: h - m.y1 * k }, end: { x: m.x2 * k, y: h - m.y2 * k }, thickness: m.w * k, color: hex(m.color) })
  }
  return { page, view: [1 / k, 0, 0, -1 / k, 0, h / k] }
}
