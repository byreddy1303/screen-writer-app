import { edgeTile, motifPath, paintTile, WAYS, type Motif } from './cloth'
import { getStroke } from 'perfect-freehand'
import { outline as inkEdge, trace, type Pencil } from './hand'
import { drawnIn, filesOf, ownName, TELUGU } from './faces'
import { brightFor, clothFor, edgeOf, finishOf, ownColours } from './finish'
import { LINE, NOTE_FONT, NOTE_PAD, bounds, layText, measureAgain, needs, noteFont, wrap } from './geometry'
import { turned } from './dark'
import { insidePath, regionPath, ribbon } from './ribbon'
import type { Item, PenKind, Shape, Stroke, TextItem } from './types'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

interface Feel { thin: number; start: number; end: number; grain?: 'pencil' | 'chalk' | 'brush'; cap?: false }
/** How each pen behaves: how much pressure changes its width, and how its ends taper (in pen widths). */
const FEEL: Record<Exclude<PenKind, 'nib'>, Feel> = {
  fountain: { thin: 0.62, start: 0.6, end: 2.2 },
  ball: { thin: 0.14, start: 0, end: 0 },
  pencil: { thin: 0.34, start: 0, end: 0.8, grain: 'pencil' },
  brush: { thin: 0.8, start: 0.8, end: 4.5, grain: 'brush' },
  chalk: { thin: 0.18, start: 0, end: 0, grain: 'chalk' },
  marker: { thin: 0, start: 0, end: 0, cap: false },
}
export const hasGrain = (pen: PenKind) => pen !== 'nib' && !!FEEL[pen].grain

const n = (v: number) => Math.round(v * 100) / 100
const paths = new WeakMap<Item, string>()
const path2ds = new WeakMap<Item, Path2D>()

type Line = Pick<Stroke, 'pen' | 'pts' | 'size' | 'sim' | 'smooth' | 'cut' | 'made' | 'kind' | 'area'>
/** Straight to the screen. `live`: the pen is still down, so the line has no end yet. */
export function strokeShape(s: Line, live = true): Path2D {
  if (!s.made || s.pen !== 'marker' || s.kind || s.area) return new Path2D(strokePath(s, live))
  const p = new Path2D()
  inkEdge(s.pts, s.size, p, true)
  return p
}
export function strokePath(s: Line, live = false): string {
  if (s.area) return regionPath(s)
  if (s.kind) return s.pen === 'nib' ? nibPath(s.pts, s.size, 0) : ribbon(s)
  if (s.pen === 'nib') return nibPath(s.made ? trace(s.pts) : s.pts, s.size, s.made ? 0 : s.smooth)
  if (s.made && s.pen === 'marker') {
    let d = ''
    const pen: Pencil = {
      moveTo: (x, y) => { d += `M${n(x)} ${n(y)}` }, lineTo: (x, y) => { d += `L${n(x)} ${n(y)}` },
      quadraticCurveTo: (a, b, x, y) => { d += `Q${n(a)} ${n(b)} ${n(x)} ${n(y)}` }, closePath: () => { d += 'Z' },
    }
    inkEdge(s.pts, s.size, pen, true)
    return d
  }
  const f = FEEL[s.pen], from = s.made ? trace(s.pts) : s.pts
  const pts: [number, number, number][] = []
  for (let i = 0; i < from.length; i += 3) pts.push([from[i], from[i + 1], from[i + 2]])
  // Ink from 2.0.0 to 2.1.0 was shaped before it was kept: its points are the finished line, and the third number is half its width.
  const outline = getStroke(pts, s.made ? { size: s.size, thinning: 1, smoothing: 0.5, streamline: 0, simulatePressure: false, last: true, start: { taper: 0, cap: true }, end: { taper: 0, cap: true } } : {
    size: s.size, thinning: f.thin, smoothing: 0.5, streamline: 0.1 + s.smooth * 0.65,
    simulatePressure: s.sim, last: !live,
    start: { taper: s.cut ? 0 : f.start * s.size, cap: f.cap ?? true },
    end: { taper: s.cut || live ? 0 : f.end * s.size, cap: f.cap ?? true },
  })
  if (outline.length < 3) return ''
  // Highlighter goes round the same way as strokes made now. Joined into one shape, two that wound against each other would leave a hole where they cross.
  if (s.pen === 'marker') outline.reverse()
  let d = `M${n(outline[0][0])} ${n(outline[0][1])}Q`
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i], [x1, y1] = outline[(i + 1) % outline.length]
    d += `${n(x0)} ${n(y0)} ${n((x0 + x1) / 2)} ${n((y0 + y1) / 2)} `
  }
  return d + 'Z'
}

/** A flat nib held at 40 degrees: strokes across it are broad, strokes along it are hairlines. */
function nibPath(raw: number[], size: number, smooth: number): string {
  const k = 1 - smooth * 0.6
  const p: number[] = raw.slice(0, 3)
  for (let i = 3; i < raw.length; i += 3) for (let c = 0; c < 3; c++) p.push(p[i - 3 + c] + (raw[i + c] - p[i - 3 + c]) * k)
  if (raw.length > 3) p.push(...raw.slice(-3))
  const ang = (-40 * Math.PI) / 180
  const half = (pr: number) => (size / 2) * (0.7 + 0.6 * pr)
  const hx = (pr: number) => Math.cos(ang) * half(pr), hy = (pr: number) => Math.sin(ang) * half(pr)
  const t = Math.max(0.5, size * 0.09) // the nib has some thickness, so hairlines never vanish
  const quad = (q: number[][]) => {
    // Every piece must wind the same way, or overlaps would punch holes.
    let a = 0
    for (let i = 0; i < q.length; i++) { const m = q[(i + 1) % q.length]; a += q[i][0] * m[1] - m[0] * q[i][1] }
    if (a < 0) q.reverse()
    return 'M' + q.map(c => `${n(c[0])} ${n(c[1])}`).join('L') + 'Z'
  }
  let d = ''
  const foot = (x: number, y: number, pr: number) => {
    const ax = hx(pr), ay = hy(pr), px = (-ay / half(pr)) * t, py = (ax / half(pr)) * t
    return quad([[x - ax - px, y - ay - py], [x + ax - px, y + ay - py], [x + ax + px, y + ay + py], [x - ax + px, y - ay + py]])
  }
  d += foot(p[0], p[1], p[2])
  for (let i = 3; i < p.length; i += 3) {
    const [x0, y0, p0, x1, y1, p1] = p.slice(i - 3, i + 3)
    d += quad([[x0 - hx(p0), y0 - hy(p0)], [x0 + hx(p0), y0 + hy(p0)], [x1 + hx(p1), y1 + hy(p1)], [x1 - hx(p1), y1 - hy(p1)]])
    // A thin ribbon down the middle keeps hairlines smooth where the broad edge is side-on.
    const len = Math.hypot(x1 - x0, y1 - y0) || 1, ux = ((x1 - x0) / len) * t, uy = ((y1 - y0) / len) * t
    d += quad([[x0 - ux - uy, y0 - uy + ux], [x0 - ux + uy, y0 - uy - ux], [x1 + ux + uy, y1 + uy - ux], [x1 + ux - uy, y1 + uy + ux]])
  }
  if (p.length > 3) d += foot(p[p.length - 3], p[p.length - 2], p[p.length - 1])
  return d
}

export function shapePath(s: Pick<Shape, 'kind' | 'a' | 'b' | 'size'>): string {
  const { a, b } = s
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y)
  const w = x1 - x0, h = y1 - y0
  switch (s.kind) {
    case 'line': return `M${n(a.x)} ${n(a.y)}L${n(b.x)} ${n(b.y)}`
    case 'arrow': {
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const head = Math.min(len * 0.6, 8 + s.size * 2.6), t = Math.atan2(b.y - a.y, b.x - a.x)
      const wing = (o: number) => `${n(b.x - head * Math.cos(t + o))} ${n(b.y - head * Math.sin(t + o))}`
      return `M${n(a.x)} ${n(a.y)}L${n(b.x)} ${n(b.y)}M${wing(0.5)}L${n(b.x)} ${n(b.y)}L${wing(-0.5)}`
    }
    case 'triangle': return `M${n((x0 + x1) / 2)} ${n(y0)}L${n(x1)} ${n(y1)}L${n(x0)} ${n(y1)}Z`
    case 'ellipse': {
      const rx = n(w / 2), ry = n(h / 2), cy = n(y0 + h / 2)
      return `M${n(x0)} ${cy}A${rx} ${ry} 0 1 0 ${n(x1)} ${cy}A${rx} ${ry} 0 1 0 ${n(x0)} ${cy}Z`
    }
    case 'rect': {
      const r = n(Math.min(6, w / 4, h / 4))
      return `M${n(x0 + r)} ${n(y0)}L${n(x1 - r)} ${n(y0)}Q${n(x1)} ${n(y0)} ${n(x1)} ${n(y0 + r)}L${n(x1)} ${n(y1 - r)}Q${n(x1)} ${n(y1)} ${n(x1 - r)} ${n(y1)}L${n(x0 + r)} ${n(y1)}Q${n(x0)} ${n(y1)} ${n(x0)} ${n(y1 - r)}L${n(x0)} ${n(y0 + r)}Q${n(x0)} ${n(y0)} ${n(x0 + r)} ${n(y0)}Z`
    }
  }
}

export function pathOf(item: Stroke | Shape): string {
  let d = paths.get(item)
  if (d === undefined) paths.set(item, (d = item.type === 'stroke' ? strokePath(item) : shapePath(item)))
  return d
}
export function path2d(item: Stroke | Shape) {
  let p = path2ds.get(item)
  if (!p) path2ds.set(item, (p = item.type === 'stroke' ? strokeShape(item, false) : new Path2D(pathOf(item))))
  return p
}

/* ---------- textures ---------- */

const TILE = 256
const masks = new Map<string, OffscreenCanvas>()
const tinted = new Map<string, CanvasPattern>()

/** Repeatable noise that tiles without seams. `cell` is the size of a grain in texels. */
function noise(cellX: number, cellY: number, seed: number) {
  const nx = Math.round(TILE / cellX), ny = Math.round(TILE / cellY)
  let s = seed
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const g = Float32Array.from({ length: nx * ny }, rnd)
  return (x: number, y: number) => {
    const fx = (x / TILE) * nx, fy = (y / TILE) * ny
    const ix = Math.floor(fx), iy = Math.floor(fy)
    const u = fx - ix, v = fy - iy, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
    const at = (i: number, j: number) => g[(((j % ny) + ny) % ny) * nx + (((i % nx) + nx) % nx)]
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * a
    const bot = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * a
    return top + (bot - top) * b
  }
}

function mask(kind: string): OffscreenCanvas {
  const hit = masks.get(kind)
  if (hit) return hit
  const c = new OffscreenCanvas(TILE, TILE), ctx = c.getContext('2d')!
  const img = ctx.createImageData(TILE, TILE)
  const ramp = (v: number, lo: number, hi: number) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)))
  const tooth = noise(1.4, 1.4, 11), fine = noise(2, 2, 7), mid = noise(5, 5, 19), big = noise(24, 24, 31), hair = noise(3, 42, 53), hair2 = noise(2, 90, 71)
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    let a: number
    if (kind === 'pencil') a = 0.38 + 0.62 * ramp(tooth(x, y) * 0.7 + mid(x, y) * 0.3, 0.25, 0.6)
    else if (kind === 'chalk') a = ramp(fine(x, y) * 0.4 + mid(x, y) * 0.42 + big(x, y) * 0.18, 0.36, 0.52)
    else a = 0.55 + 0.45 * ramp(hair(x, y) * 0.5 + hair2(x, y) * 0.5, 0.28, 0.5)
    img.data[(y * TILE + x) * 4 + 3] = a * 255
  }
  ctx.putImageData(img, 0, 0)
  masks.set(kind, c)
  return c
}

function grain(ctx: Ctx, kind: string, color: string): CanvasPattern | string {
  const key = kind + color
  let p = tinted.get(key)
  if (!p) {
    const c = new OffscreenCanvas(TILE, TILE), t = c.getContext('2d')!
    t.fillStyle = color; t.fillRect(0, 0, TILE, TILE)
    t.globalCompositeOperation = 'destination-in'; t.drawImage(mask(kind), 0, 0)
    const made = ctx.createPattern(c, 'repeat')
    if (!made) return color
    // Half size, so a grain is one device pixel on a Retina screen. Brush hairs run at a slant.
    made.setTransform(kind === 'brush' ? new DOMMatrix().rotate(62).scale(0.5) : new DOMMatrix().scale(0.5))
    tinted.set(key, (p = made))
    if (tinted.size > 60) tinted.delete(tinted.keys().next().value!)
  }
  return p
}

/* ---------- pictures and blocks ---------- */

const pictures = new Map<string, ImageBitmap | null>()
let fetchPicture: (src: string) => Promise<Blob | undefined> = async () => undefined
/** Say where picture files are kept. */
export const setPictures = (f: typeof fetchPicture) => { fetchPicture = f }
const places = new Set<typeof fetchPicture>()
/** Another place to look for what isn't there. Rough sheets keep their own pictures, and can share a page with a PDF that has others. */
export const alsoPictures = (f: typeof fetchPicture) => { places.add(f) }
const pictureOf = (src: string) => pictures.get(src) ?? undefined
/** Reads a typeface's files where the page has no rules for them, as on other people's websites. */
let fetchFace: ((face: string) => Promise<ArrayBuffer[]>) | null = null
export const setFaces = (f: (face: string) => Promise<ArrayBuffer[]>) => { fetchFace = f }
const faces = new Map<string, Promise<void>>()
/** Have a typeface ready to draw with. True if it wasn't before. */
export async function loadFace(face: string | undefined): Promise<boolean> {
  if (!face || typeof document === 'undefined') return false
  const had = faces.get(face)
  if (had) { await had; return false }
  const get = async () => {
    const from = filesOf(face)
    if (fetchFace && from) {
      for (const [i, bytes] of (await fetchFace(face)).entries()) document.fonts.add(await new FontFace(ownName(face), bytes, { weight: from.weight, ...(i && { unicodeRange: TELUGU }) }).load())
    } else await document.fonts.load(`20px ${drawnIn(face)}`, 'Aa అ')
    measureAgain()
  }
  const f = get().catch(() => { faces.delete(face) })
  faces.set(face, f); await f
  return true
}

/** Have every picture and typeface these items need ready to draw. True if anything had to be fetched. */
export async function loadPictures(items: readonly Item[]): Promise<boolean> {
  const lettering = [...new Set(items.flatMap(i => (i.type === 'text' || i.type === 'note' ? needs(i) ?? [] : [])))], fresh = (await Promise.all(lettering.map(loadFace))).some(Boolean)
  const need = new Set(items.flatMap(i => (i.type === 'image' && !pictures.has(i.src) ? [i.src] : [])))
  await Promise.all([...need].map(async src => {
    pictures.set(src, null)
    let blob = await fetchPicture(src).catch(() => undefined)
    for (const f of places) blob ??= await f(src).catch(() => undefined)
    if (blob) pictures.set(src, await createImageBitmap(blob).catch(() => null))
    else pictures.delete(src)
  }))
  return need.size > 0 || fresh
}
const blocks = new Map<Motif, Path2D>()
const cut = (m: Motif) => { let p = blocks.get(m); if (!p) blocks.set(m, (p = new Path2D(motifPath(m)))); return p }

/* ---------- drawing ---------- */

/** How strong the highlighter comes out of the box. On dark paper that is the full colour. */
const USUAL = 0.75
export const isMarker = (i: Item): i is Stroke => i.type === 'stroke' && i.pen === 'marker'

const mixed = new Map<string, string>()
export const strengthOf = (s: Stroke, lit: boolean) => (lit ? Math.min(1, s.alpha / USUAL) : s.alpha)
/**
 * The colour a highlighter is painted in: solid, and paler the weaker it is.
 * Multiplying a page by a paler solid colour looks the same as multiplying it
 * by the colour at some strength. But painted solid on one sheet, strokes that
 * cross leave no trace, so however much is scribbled it looks like one stroke.
 * `lit`: it lies on something dark, where the usual strength is the full colour.
 */
export function washOf(s: Stroke, lit: boolean): string {
  const a = strengthOf(s, lit), key = s.color + a
  let c = mixed.get(key)
  if (!c) {
    const v = parseInt(s.color.slice(1, 7), 16)
    if (mixed.size > 400) mixed.clear()
    mixed.set(key, (c = '#' + [16, 8, 0].map(k => Math.round(((v >> k) & 255) * a + 255 * (1 - a)).toString(16).padStart(2, '0')).join('')))
  }
  return c
}
/** What a highlighter is painted with: its colour, or the light twin of what it is made of. `glass`: there is no page to blend it with, so the whole sheet is made see-through instead. */
export function brightInk(ctx: Ctx, s: Stroke, lit: boolean, glass = false): string | CanvasPattern {
  const f = finishOf(s.finish)
  return (f && brightFor(ctx, f.id, s.color, glass ? 1 : strengthOf(s, lit), HAND)) || (glass ? s.color : washOf(s, lit))
}
/**
 * Highlighter on something dark goes on in two coats: white that turns the
 * paper over, so black is white and white words are black, and then the colour,
 * just as on a light page. This is the second coat.
 */
export function colourCoat(ctx: Ctx, s: Stroke, p = path2d(s)) { ctx.fillStyle = brightInk(ctx, s, true); ctx.fill(p) }
/** The first coat, as one shape however many strokes there are, because paper turned over twice is dark again. */
export function whiteCoat(strokes: { item: Stroke; tf: { s: number; dx: number; dy: number } }[]): Path2D {
  const all = new Path2D()
  for (const { item, tf } of strokes) all.addPath(path2d(item), new DOMMatrix([tf.s, 0, 0, tf.s, tf.dx, tf.dy]))
  return all
}

const dyed = new WeakMap<Item, Item>()
function dye<T extends Item>(i: T): T {
  let d = dyed.get(i)
  if (!d) dyed.set(i, (d = { ...i, color: turned(i.color), ...(i.finish && { onDark: !i.onDark }) }))
  return d as T
}
const other = new WeakMap<Item, Item>()
/** The same finish, for the other kind of paper. */
const flip = <T extends Item>(i: T): T => { let d = other.get(i); if (!d) other.set(i, (d = { ...i, onDark: !i.onDark })); return d as T }
export const PALE = 0.45
/** Handwriting, shapes and typed words. The rest brings its own background or colours. */
export const isWriting = (i: Item): i is Stroke | Shape | TextItem => (i.type === 'stroke' ? i.pen !== 'marker' : i.type === 'shape' || i.type === 'text')
/** Ink pale enough for dark paper can't be read on a bright highlighter, so there it is written dark. Null if it needs no change. */
export const onMarker = (i: Item): Item | null => (!isWriting(i) ? null : luminance(i.color) >= PALE ? dye(i) : i.onDark && ownColours(i.finish) ? flip(i) : null)
/** The other way about: ink chosen for white paper, seen at night on dark. */
export const atNight = <T extends Item>(i: T): T => (isWriting(i) && luminance(i.color) < PALE ? dye(i) : i)

/** The height of letters that a finish is made to fit, for writing whose letters nobody has measured. */
export const HAND = 30
/** How strong a shape's tint is, beside its line. */
export const TINT = 0.22

export function luminance(hex: string) {
  const v = parseInt(hex.slice(1, 7), 16)
  return (0.2126 * (v >> 16) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255
}

export function paintStroke(ctx: Ctx, s: Stroke, p: Path2D) {
  if (s.pen === 'marker') { ctx.fillStyle = brightInk(ctx, s, false); return ctx.fill(p) }
  // One piece of cloth lies under the whole page, so it runs on from stroke to stroke.
  const f = finishOf(s.finish), cloth = f && clothFor(ctx, f.id, s.color, HAND, 0, 0, s.onDark)
  if (s.tint) { ctx.globalAlpha = s.alpha * TINT; ctx.fillStyle = cloth || s.color; ctx.fill(new Path2D(insidePath(s))) }
  ctx.globalAlpha = s.alpha
  const g = s.pen === 'nib' ? undefined : FEEL[s.pen].grain
  const edge = cloth && edgeOf(f!, s.color, s.onDark), over = !!f?.edge?.holds, line = () => { if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = f!.edge!.w * HAND * (over ? 1 : 1.6); ctx.lineJoin = 'round'; ctx.stroke(p) } }
  if (!over) line()
  ctx.fillStyle = cloth || (g ? grain(ctx, g, s.color) : s.color)
  ctx.fill(p)
  if (over) line()
  ctx.globalAlpha = 1
}

/** Draw one item. The context must already be set to the item's own coordinates. */
export function paint(ctx: Ctx, item: Item, forExport = false) {
  switch (item.type) {
    case 'stroke': return paintStroke(ctx, item, path2d(item))
    case 'shape': {
      ctx.globalAlpha = item.alpha
      ctx.strokeStyle = ctx.fillStyle = item.color
      ctx.lineWidth = item.size; ctx.lineCap = ctx.lineJoin = 'round'
      const p = path2d(item)
      if (item.fill && item.kind !== 'line' && item.kind !== 'arrow') { ctx.globalAlpha = item.alpha * TINT; ctx.fill(p); ctx.globalAlpha = item.alpha }
      ctx.stroke(p)
      ctx.globalAlpha = 1
      return
    }
    case 'text': {
      const { x, y } = item.at, z = item.size
      const f = finishOf(item.finish), cloth = f && clothFor(ctx, f.id, item.color, z, x, y, item.onDark), ink = cloth || item.color, edge = cloth && edgeOf(f!, item.color, item.onDark)
      ctx.fillStyle = ctx.strokeStyle = ink; ctx.textBaseline = 'middle'
      for (const l of layText(item)) {
        const mid = y + l.y + l.h / 2
        ctx.font = l.font
        if (l.mark === 'done') ctx.globalAlpha = 0.5
        // Some typefaces are made of parts that overlap. With its line underneath, only the outside of a letter shows.
        const over = !!f?.edge?.holds, body = (f?.body ?? 0) * z, line = () => { if (edge) { ctx.lineJoin = 'round'; ctx.strokeStyle = edge; ctx.lineWidth = over ? f!.edge!.w * z : body + f!.edge!.w * z * 1.6; ctx.strokeText(l.text, x + l.x, mid); ctx.strokeStyle = ink } }
        if (!over) line()
        ctx.fillText(l.text, x + l.x, mid)
        if (cloth && body) { ctx.lineJoin = 'round'; ctx.lineWidth = body; ctx.strokeText(l.text, x + l.x, mid) }
        if (over) line()
        ctx.globalAlpha = 1
        if (l.mark === 'dot') { ctx.beginPath(); ctx.arc(x + z * 0.55, mid, z * 0.13, 0, 7); ctx.fill() }
        else if (l.mark) {
          const b = z * 0.78, bx = x + z * 0.12, by = mid - b / 2
          ctx.lineWidth = Math.max(1, z * 0.075); ctx.lineCap = ctx.lineJoin = 'round'
          ctx.beginPath(); ctx.roundRect(bx, by, b, b, z * 0.16)
          if (l.mark === 'done') { ctx.moveTo(bx + b * 0.22, by + b * 0.52); ctx.lineTo(bx + b * 0.43, by + b * 0.74); ctx.lineTo(bx + b * 0.8, by + b * 0.26) }
          ctx.stroke()
        }
      }
      return
    }
    case 'note': {
      const b = bounds(item)
      ctx.save()
      ctx.shadowColor = 'rgba(20,28,50,.28)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4
      ctx.fillStyle = item.color
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, [2, 2, 14, 2]); ctx.fill()
      ctx.restore()
      ctx.font = noteFont(item); ctx.fillStyle = luminance(item.color) > 0.45 ? '#17213a' : '#ffffff'; ctx.textBaseline = 'middle'
      wrap(item.text, noteFont(item), item.w - 2 * NOTE_PAD).forEach((l, i) =>
        ctx.fillText(l, b.x + NOTE_PAD, b.y + NOTE_PAD + (i + 0.5) * NOTE_FONT * LINE))
      return
    }
    case 'image': {
      const pic = pictureOf(item.src)
      if (pic) { ctx.imageSmoothingQuality = 'high'; ctx.drawImage(pic, item.at.x, item.at.y, item.w, item.h) }
      else { ctx.fillStyle = 'rgba(120,130,150,.18)'; ctx.fillRect(item.at.x, item.at.y, item.w, item.h) }
      return
    }
    case 'stamp': {
      ctx.save(); ctx.translate(item.at.x, item.at.y); ctx.rotate(item.turn ?? 0); ctx.scale(item.size / 100, item.size / 100)
      ctx.fillStyle = item.color; ctx.fill(cut(item.motif), 'evenodd')
      ctx.restore()
      return
    }
    case 'tape': {
      const { a, b, size } = item, far = Math.hypot(b.x - a.x, b.y - a.y), ways = WAYS[item.way % WAYS.length].c, t = edgeTile(item.border), k = size / t.h
      if (far < 2) return
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x)); ctx.translate(0, -size / 2); ctx.scale(k, k)
      // Ends are cut with pinking shears, as cloth is.
      const w = far / k, teeth = 8, nick = 3
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0)
      for (let i = 0; i < teeth; i++) { ctx.lineTo(w - nick, ((i + 0.5) * t.h) / teeth); ctx.lineTo(w, ((i + 1) * t.h) / teeth) }
      ctx.lineTo(0, t.h)
      for (let i = teeth; i > 0; i--) { ctx.lineTo(nick, ((i - 0.5) * t.h) / teeth); ctx.lineTo(0, ((i - 1) * t.h) / teeth) }
      ctx.clip()
      ctx.fillStyle = ways[0]; ctx.fillRect(0, 0, w, t.h)
      // Whole repeats only, centred, so a motif is never sliced by the end.
      const n = Math.max(1, Math.round(w / t.w)), squeeze = w / (n * t.w)
      ctx.scale(squeeze, 1)
      for (let i = 0; i < n; i++) { ctx.save(); ctx.translate(i * t.w, 0); paintTile(ctx as CanvasRenderingContext2D, t, ways); ctx.restore() }
      ctx.restore()
      return
    }
    case 'cover':
      // On screen covers are real buttons, so they can be tapped open while browsing.
      if (forExport && !item.open) { ctx.fillStyle = item.color; ctx.beginPath(); ctx.roundRect(item.at.x, item.at.y, item.w, item.h, 6); ctx.fill() }
  }
}
