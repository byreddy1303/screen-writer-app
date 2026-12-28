import { appendBezierCurve, clip, closePath, concatTransformationMatrix, drawObject, endPath, fill, LineCapStyle, LineJoinStyle, lineTo, moveTo, PDFDocument, popGraphicsState, pushGraphicsState, rgb, setFillingRgbColor, setGraphicsState, setLineJoin, type PDFImage, type PDFOperator, type PDFPage } from 'pdf-lib'
import { brightOf, finishOf, spread } from '../core/finish'
import { bounds, overlaps } from '../core/geometry'
import { HAND, hasGrain, isMarker, onMarker, pathOf, strengthOf, TINT, washOf } from '../core/paint'
import { insidePath } from '../core/ribbon'
import type { Item, Rect, Shape, Stroke } from '../core/types'
import { backdrop, marks, PAGE, roomMarks } from '../pages/paper'
import type { Paper, Room } from '../platform/library'
import { blobOf, drawInk, isLit, type Placed } from './compose'

export type Matrix = [number, number, number, number, number, number]
const hex = (c: string) => { const v = parseInt(c.slice(1, 7), 16); return rgb((v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255) }

export function invert([a, b, c, d, e, f]: Matrix): Matrix {
  const k = a * d - b * c
  return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k]
}

/** Smooth pens go in as real curves. Textured pens, lettering and notes go in as sharp pictures. */
const asCurve = (i: Item): i is Stroke | Shape => i.type === 'shape' || (i.type === 'stroke' && !i.finish && !hasGrain(i.pen))

/** A highlighter stroke's outline where it lies on the page. Its path is made of points alone, so they can simply be moved. */
const outlineOn = (p: Placed & { item: Stroke }) => pathOf(p.item).replace(/(-?[\d.]+(?:e-?\d+)?) (-?[\d.]+(?:e-?\d+)?)/g, (_, x, y) => `${+(x * p.tf.s + p.tf.dx).toFixed(2)} ${+(y * p.tf.s + p.tf.dy).toFixed(2)}`)
/** The same outline as PDF drawing steps, turned the way up that the rest of the page is drawn. */
function steps(d: string): PDFOperator[] {
  const out: PDFOperator[] = []
  let x = 0, y = 0
  for (const [, op, args] of d.matchAll(/([MLQZ])([^MLQZ]*)/g)) {
    const n = (args.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map((v, i) => (i % 2 ? -v : +v))
    if (op === 'Z') { out.push(closePath()); continue }
    for (let i = 0; i + 1 < n.length; i += op === 'Q' ? 4 : 2) {
      if (op === 'Q') { const [a, b, u, v] = n.slice(i, i + 4); out.push(appendBezierCurve(x + ((a - x) * 2) / 3, y + ((b - y) * 2) / 3, u + ((a - u) * 2) / 3, v + ((b - v) * 2) / 3, u, v)); x = u; y = v }
      else { x = n[i]; y = n[i + 1]; out.push(op === 'M' ? moveTo(x, y) : lineTo(x, y)) }
    }
  }
  return out
}
/** How far a tile reaches past its edge, in its own pixels, so that no gap shows where the next begins. */
const LAP = 3
const tiles = new WeakMap<PDFDocument, Map<string, Promise<PDFImage>>>()
/** What a highlighter is made of, as one picture in the PDF for all the strokes that have it. */
function tileOf(pdf: PDFDocument, s: Stroke, lit: boolean): Promise<PDFImage> | null {
  const f = finishOf(s.finish), a = strengthOf(s, lit), piece = f && brightOf(f.id, s.color, a)
  if (!piece) return null
  let all = tiles.get(pdf)
  if (!all) tiles.set(pdf, (all = new Map()))
  const key = `${f.id} ${f.tinted ? s.color : ''} ${a.toFixed(2)}`, had = all.get(key)
  if (had) return had
  const c = new OffscreenCanvas(piece.width + 2 * LAP, piece.height + 2 * LAP), x = c.getContext('2d')!
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) x.drawImage(piece, LAP + i * piece.width, LAP + j * piece.height)
  const made = blobOf(c, 'image/jpeg', 0.92).then(b => b.arrayBuffer()).then(b => pdf.embedJpg(b))
  all.set(key, made)
  return made
}
/** Highlighter, all painted on one sheet that is then blended with the page once, as it is on screen. */
async function sheet(pdf: PDFDocument, page: PDFPage, how: 'Multiply' | 'Difference', list: (Placed & { item: Stroke })[], look: (p: Placed & { item: Stroke }) => string) {
  if (!list.length) return
  const ops: PDFOperator[] = [], used = new Map<PDFImage, string>(), [wide, high] = spread(HAND)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of list) {
    const v = parseInt(look(p).slice(1, 7), 16), b = spanOf(p), tile = how === 'Multiply' ? await tileOf(pdf, p.item, !!p.item.glow) : null
    if (tile) {
      // The stroke is a hole, and the cloth is laid behind it from the corner of the page, just as on screen.
      const name = used.get(tile) ?? `Cloth${used.size}`, w = wide * p.tf.s, t = high * p.tf.s, over = (LAP * w) / (tile.width - 2 * LAP), W = w + 2 * over, T = t + 2 * over
      used.set(tile, name)
      ops.push(pushGraphicsState(), ...steps(outlineOn(p)), clip(), endPath())
      for (let j = Math.floor((b.y - 2 - p.tf.dy) / t); j * t + p.tf.dy < b.y + b.h + 2; j++) for (let i = Math.floor((b.x - 2 - p.tf.dx) / w); i * w + p.tf.dx < b.x + b.w + 2; i++) {
        ops.push(pushGraphicsState(), concatTransformationMatrix(W, 0, 0, T, i * w + p.tf.dx - over, -(j * t + p.tf.dy - over + T)), drawObject(name), popGraphicsState())
      }
      ops.push(popGraphicsState())
    } else ops.push(setFillingRgbColor((v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255), ...steps(outlineOn(p)), fill())
    x0 = Math.min(x0, b.x - 2); y0 = Math.min(y0, b.y - 2); x1 = Math.max(x1, b.x + b.w + 2); y1 = Math.max(y1, b.y + b.h + 2)
  }
  const form = pdf.context.formXObject(ops, { BBox: [x0, -y1, x1, -y0], Group: { Type: 'Group', S: 'Transparency', CS: 'DeviceRGB', I: true }, Resources: { XObject: Object.fromEntries([...used].map(([t, name]) => [name, t.ref])) } } as never)
  const drawn = page.node.newXObject('Marks', pdf.context.register(form)), blend = page.node.newExtGState('Blend', pdf.context.obj({ Type: 'ExtGState', BM: how }))
  page.pushOperators(pushGraphicsState(), setGraphicsState(blend), drawObject(drawn), popGraphicsState())
}
const spanOf = (p: Placed): Rect => { const b = bounds(p.item); return { x: b.x * p.tf.s + p.tf.dx, y: b.y * p.tf.s + p.tf.dy, w: b.w * p.tf.s, h: b.h * p.tf.s } }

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
  const ordered = placed.filter(p => !isMarker(p.item)), bright = placed.filter(isLit)
  // On something dark: white that turns the page over. Then all the colours, on it and on light paper.
  await sheet(pdf, page, 'Difference', bright, () => '#ffffff')
  await sheet(pdf, page, 'Multiply', placed.filter((p): p is Placed & { item: Stroke } => isMarker(p.item)), p => washOf(p.item, !!p.item.glow))
  for (let i = 0; i < ordered.length; i++) {
    const { item, tf } = ordered[i]
    if (asCurve(item)) {
      const color = hex(item.color), at = { x: tf.dx, y: -tf.dy, scale: tf.s }
      const d = pathOf(item)
      if (!d) continue
      const lay = (item: Stroke | Shape, color = hex(item.color)) => {
        if (item.type === 'stroke') {
          if (item.tint) page.drawSvgPath(insidePath(item), { ...at, color, opacity: item.alpha * TINT })
          return page.drawSvgPath(d, { ...at, color, opacity: item.alpha })
        }
        const solid = item.fill && item.kind !== 'line' && item.kind !== 'arrow'
        if (solid) page.drawSvgPath(d, { ...at, color, opacity: item.alpha * TINT })
        page.drawSvgPath(d, { ...at, borderColor: color, borderWidth: item.size, borderOpacity: item.alpha, borderLineCap: LineCapStyle.Round })
      }
      lay(item, color)
      // Pale ink over bright highlighter is written dark, but only there.
      const dark = bright.length ? onMarker(item) as Stroke | Shape | null : null, here = dark && spanOf(ordered[i])
      if (dark && here) for (const b of bright) if (overlaps(spanOf(b), here)) {
        page.pushOperators(pushGraphicsState(), ...steps(outlineOn(b)), clip(), endPath())
        lay(dark); page.pushOperators(popGraphicsState())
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
    const here = <T extends Placed>(p: T): T => ({ ...p, tf: { ...p.tf, dx: p.tf.dx - x0, dy: p.tf.dy - y0 } })
    drawInk(cv.getContext('2d')!, run.map(here), k, { bright: bright.map(here) })
    const png = await pdf.embedPng(await (await blobOf(cv)).arrayBuffer())
    page.drawImage(png, { x: x0, y: -y1, width: cv.width / k, height: cv.height / k })
  }
  page.pushOperators(popGraphicsState())
}

/** Widen or lengthen a page and rule the new part. `view` maps PDF points to the page as it is read, whichever way round it was scanned. */
export function roomOnPage(page: PDFPage, view: Matrix, own: { w: number; h: number }, r: Room, tall = own.h + (r.below ?? 0)) {
  const back = invert(view), at = (x: number, y: number) => ({ x: back[0] * x + back[2] * y + back[4], y: back[1] * x + back[3] * y + back[5] })
  const w = own.w + (r.right ?? 0), h = own.h + (r.below ?? 0), c = [at(0, 0), at(w, h)], x = Math.min(c[0].x, c[1].x), y = Math.min(c[0].y, c[1].y), W = Math.abs(c[0].x - c[1].x), H = Math.abs(c[0].y - c[1].y)
  page.setMediaBox(x, y, W, H); page.setCropBox(x, y, W, H)
  const fill = (x0: number, y0: number, x1: number, y1: number, color: string) => { const p = at(x0, y0), q = at(x1, y1); page.drawRectangle({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(p.x - q.x), height: Math.abs(p.y - q.y), color: hex(color) }) }
  if (r.right) fill(own.w, 0, w, h, backdrop(r.paper))
  if (r.below) fill(0, own.h, own.w, h, backdrop(r.paper))
  const k = Math.hypot(back[0], back[1])
  for (const m of roomMarks(r.paper, { w, h }, { x: own.w, y: own.h, right: r.right ?? 0 }, tall)) {
    if (m.x1 === m.x2 && m.y1 === m.y2) page.drawCircle({ ...at(m.x1, m.y1), size: (m.w / 2) * k, color: hex(m.color) })
    else page.drawLine({ start: at(m.x1, m.y1), end: at(m.x2, m.y2), thickness: m.w * k, color: hex(m.color) })
  }
}

/** Paper for what was written past the edges of a page. The page keeps its place, and what lies round it is covered in `tone`. */
export function skirtOnPage(page: PDFPage, view: Matrix, size: { w: number; h: number }, s: { l: number; t: number; r: number; b: number; tone: string }) {
  const back = invert(view), at = (x: number, y: number) => ({ x: back[0] * x + back[2] * y + back[4], y: back[1] * x + back[3] * y + back[5] })
  const box = (x0: number, y0: number, x1: number, y1: number) => { const p = at(x0, y0), q = at(x1, y1); return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(p.x - q.x), height: Math.abs(p.y - q.y) } }
  const all = box(-s.l, -s.t, size.w + s.r, size.h + s.b), color = hex(s.tone)
  page.setMediaBox(all.x, all.y, all.width, all.height); page.setCropBox(all.x, all.y, all.width, all.height)
  for (const [x0, y0, x1, y1] of [[-s.l, -s.t, size.w + s.r, 0], [-s.l, size.h, size.w + s.r, size.h + s.b], [-s.l, 0, 0, size.h], [size.w, 0, size.w + s.r, size.h]]) if (x1 - x0 > 0.01 && y1 - y0 > 0.01) page.drawRectangle({ ...box(x0, y0, x1, y1), color })
}

/** A fresh PDF page with notebook paper on it, and the view transform for it. `tall` is how long the page was before it grew. */
export function paperPage(pdf: PDFDocument, paper: Paper, size = PAGE, k = 0.75, tall = size.h): { page: PDFPage; view: Matrix } {
  const h = size.h * k, page = pdf.addPage([size.w * k, h])
  page.drawRectangle({ x: 0, y: 0, width: size.w * k, height: h, color: hex(backdrop(paper)) })
  for (const m of marks(paper, size, tall)) {
    if (m.x1 === m.x2 && m.y1 === m.y2) page.drawCircle({ x: m.x1 * k, y: h - m.y1 * k, size: (m.w / 2) * k, color: hex(m.color) })
    else page.drawLine({ start: { x: m.x1 * k, y: h - m.y1 * k }, end: { x: m.x2 * k, y: h - m.y2 * k }, thickness: m.w * k, color: hex(m.color) })
  }
  return { page, view: [1 / k, 0, 0, -1 / k, 0, h / k] }
}
