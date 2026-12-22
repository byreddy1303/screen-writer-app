import { PDFDocument } from 'pdf-lib'
import { darkSpot, mostly, tonesOfPage, type Tones } from '../core/dark'
import { bounds, overlaps } from '../core/geometry'
import { BLEND, STILL, type Kind, type Tf } from '../core/layers'
import { colourCoat, isMarker, onMarker, paint, path2d, whiteCoat } from '../core/paint'
import type { Item, Rect, Stroke } from '../core/types'

/** An item together with where to put it in the finished picture. `clip` keeps it inside its scrolling box. */
export interface Placed { item: Item; tf: Tf; clip?: Rect }
/** `from` is in CSS pixels of the screenshot; `k` is how many image pixels make one of those. */
export interface Shot { image: ImageBitmap; k: number; from: Rect; to: { x: number; y: number } }

const MAX_SIDE = 65000, MAX_AREA = 1.3e8

/** The sharpest scale a canvas this big can manage. */
export const fitScale = (w: number, h: number, want: number) =>
  Math.min(want, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_AREA / (w * h)))

/** From the bottom up. */
const KINDS: Kind[] = ['glow', 'hl', 'ink']

/** Highlighter lying on something dark. `judge` settles which that is. */
export const isLit = (p: Placed): p is Placed & { item: Stroke } => isMarker(p.item) && !!p.item.glow
const inPlace = (p: Placed): Rect => { const b = bounds(p.item); return { x: b.x * p.tf.s + p.tf.dx, y: b.y * p.tf.s + p.tf.dy, w: b.w * p.tf.s, h: b.h * p.tf.s } }

/**
 * Settle which highlighter lies on something dark, by looking at the very page
 * it is about to be drawn on, not at what was true when it was made. `scale` is
 * how many pixels of the page make one unit of the ink's coordinates.
 */
export function judge(placed: Placed[], page: OffscreenCanvas | Tones | null, scale: number, size?: { w: number; h: number }): Placed[] {
  if (!placed.some(p => isMarker(p.item))) return placed
  const tones = page instanceof OffscreenCanvas ? tonesOfPage(page, scale) : page, whole = page instanceof OffscreenCanvas ? { x: 0, y: 0, w: page.width / scale, h: page.height / scale } : { x: 0, y: 0, w: size!.w, h: size!.h }
  return placed.map(p => {
    const { item, tf } = p
    if (!isMarker(item)) return p
    const lit = !!tones && !!mostly(item.pts, (x, y) => { const at = { x: x * tf.s + tf.dx, y: y * tf.s + tf.dy }; return at.x < 0 || at.y < 0 || at.x > whole.w || at.y > whole.h ? null : darkSpot(tones, whole, at.x, at.y) })
    return lit === !!item.glow ? p : { ...p, item: { ...item, glow: lit } }
  })
}

/** Tall pages are blended a strip at a time, so that no second picture as big as the page is needed. */
const STRIP = 2048

/**
 * Paint ink. Highlighter goes under the rest and tints the page, unless `flat`
 * asks for plain paint. `bright` is the highlighter that pale ink may be lying
 * on, when that isn't among what is being painted.
 */
export function drawInk(ctx: OffscreenCanvasRenderingContext2D, placed: Placed[], scale: number, { only = KINDS, flat = false, bright = placed.filter(isLit) }: { only?: Kind[]; flat?: boolean; bright?: (Placed & { item: Stroke })[] } = {}) {
  /** Put one item on `c`, whose corner is at `ox`, `oy` of the picture. */
  const lay = (c: OffscreenCanvasRenderingContext2D, kind: Kind, p: Placed, ox = 0, oy = 0) => {
    const { item, tf } = p, at = (t: Tf) => c.setTransform(scale * t.s, 0, 0, scale * t.s, t.dx * scale - ox, t.dy * scale - oy)
    const within = (r?: Rect) => { at(STILL); if (r) { c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip() } }
    c.save(); within(p.clip); at(tf)
    if (kind === 'glow') { c.fillStyle = '#fff'; c.fill(path2d(item as Stroke)) }
    else if (isLit(p)) colourCoat(c, p.item)
    else paint(c, item, true)
    const dark = kind === 'ink' && bright.length ? onMarker(item) : null
    if (dark) for (const b of bright) if (overlaps(inPlace(b), inPlace(p))) { c.save(); within(b.clip); c.clip(whiteCoat([b])); at(tf); paint(c, dark, true); c.restore() }
    c.restore()
  }
  for (const kind of only) {
    const list = placed.filter(p => (kind === 'glow' ? isLit(p) : isMarker(p.item) === (kind === 'hl')))
    if (!list.length) continue
    if (flat || kind === 'ink') { for (const p of list) lay(ctx, kind, p); continue }
    // As on screen, all of it goes on one sheet and the sheet is blended with the page once, however often strokes cross.
    const px = list.map(p => { const b = inPlace(p); return { p, x0: b.x * scale - 3, y0: b.y * scale - 3, x1: (b.x + b.w) * scale + 3, y1: (b.y + b.h) * scale + 3 } })
    const { width, height } = ctx.canvas, lo = (k: 'x0' | 'y0') => Math.max(0, Math.floor(Math.min(...px.map(q => q[k])))), x = lo('x0'), right = Math.min(width, Math.ceil(Math.max(...px.map(q => q.x1)))), end = Math.min(height, Math.ceil(Math.max(...px.map(q => q.y1))))
    ctx.globalCompositeOperation = BLEND[kind] as GlobalCompositeOperation; ctx.setTransform(1, 0, 0, 1, 0, 0)
    for (let y = lo('y0'); right > x && y < end; y += STRIP) {
      const h = Math.min(STRIP, end - y), here = px.filter(q => q.y1 > y && q.y0 < y + h)
      if (!here.length) continue
      const strip = new OffscreenCanvas(right - x, h), c = strip.getContext('2d')!
      for (const q of here) lay(c, kind, q.p, x, y)
      ctx.drawImage(strip, x, y)
    }
    ctx.globalCompositeOperation = 'source-over'
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

export function stitch(shots: Shot[], w: number, h: number, scale: number): OffscreenCanvas {
  const c = new OffscreenCanvas(Math.round(w * scale), Math.round(h * scale)), ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  for (const { image, k, from, to } of shots) {
    // Round both edges rather than the size, so neighbouring strips meet without a seam.
    const x = Math.round(to.x * scale), y = Math.round(to.y * scale)
    ctx.drawImage(image, from.x * k, from.y * k, from.w * k, from.h * k,
      x, y, Math.round((to.x + from.w) * scale) - x, Math.round((to.y + from.h) * scale) - y)
  }
  return c
}

export const blobOf = (c: OffscreenCanvas, type = 'image/png', quality?: number) => c.convertToBlob({ type, quality })

export function crop(c: OffscreenCanvas, y: number, h: number): OffscreenCanvas {
  const o = new OffscreenCanvas(c.width, h)
  o.getContext('2d')!.drawImage(c, 0, y, c.width, h, 0, 0, c.width, h)
  return o
}

/**
 * Cut a tall picture into A4-shaped pages. Each cut moves up to the emptiest
 * row nearby, so lines of text aren't sliced through.
 */
export function pageCuts(c: OffscreenCanvas): number[] {
  const full = Math.round(c.width * Math.SQRT2), cuts = [0]
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  while (c.height - cuts[cuts.length - 1] > full * 1.02) {
    const ideal = cuts[cuts.length - 1] + full, reach = Math.round(full * 0.14)
    const strip = ctx.getImageData(0, ideal - reach, c.width, reach).data
    let best = reach - 1, calm = Infinity
    for (let y = reach - 1; y >= 0; y--) {
      let busy = 0
      for (let x = 4; x < c.width; x += 4) {
        const i = (y * c.width + x) * 4
        busy += Math.abs(strip[i] - strip[i - 16]) + Math.abs(strip[i + 1] - strip[i - 15]) + Math.abs(strip[i + 2] - strip[i - 14])
      }
      if (busy < calm) { calm = busy; best = y }
      if (busy === 0) break
    }
    cuts.push(ideal - reach + best)
  }
  cuts.push(c.height)
  return cuts
}

export async function picturePdf(c: OffscreenCanvas, title: string, source: string): Promise<Blob> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(title); pdf.setSubject(source); pdf.setCreator('Screen Writer')
  const width = 595.28, k = width / c.width, cuts = pageCuts(c)
  for (let i = 1; i < cuts.length; i++) {
    const h = cuts[i] - cuts[i - 1]
    const jpg = await pdf.embedJpg(await (await blobOf(crop(c, cuts[i - 1], h), 'image/jpeg', 0.93)).arrayBuffer())
    const height = cuts.length === 2 ? h * k : Math.max(h * k, width * Math.SQRT2)
    const page = pdf.addPage([width, height])
    page.drawImage(jpg, { x: 0, y: height - h * k, width, height: h * k })
  }
  return new Blob([await pdf.save() as BlobPart], { type: 'application/pdf' })
}

const dataUrl = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b)
})
const esc = (s: string) => s.replace(/[&<>"]/g, ch => `&#${ch.charCodeAt(0)};`)

export interface HtmlPage { base: OffscreenCanvas; placed: Placed[]; scale: number; width: number }

/** One self-contained file: the page as a picture, with the ink on its own layer so it can be switched off. */
export async function html(pages: HtmlPage[], title: string, source: string): Promise<Blob> {
  const parts = await Promise.all(pages.map(async p => {
    const base = await dataUrl(await blobOf(p.base, 'image/jpeg', 0.92)), layers: string[] = [], has: Record<Kind, boolean> = { glow: p.placed.some(isLit), hl: p.placed.some(x => isMarker(x.item)), ink: p.placed.some(x => !isMarker(x.item)) }
    // One transparent picture for each way ink blends with the page.
    for (const kind of KINDS) {
      if (!has[kind]) continue
      const c = new OffscreenCanvas(p.base.width, p.base.height)
      drawInk(c.getContext('2d')!, p.placed, p.scale, { only: [kind], flat: true })
      layers.push(`<img class="ink" style="mix-blend-mode:${BLEND[kind]}" src="${await dataUrl(await blobOf(c))}" alt="Ink">`)
    }
    return `<figure style="width:${Math.round(p.width)}px"><img src="${base}" alt="The page">${layers.join('')}</figure>`
  }))
  const web = /^https?:/.test(source)
  return new Blob([`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${esc(title)}</title>
<style>
body{margin:0;background:#e6ece7;color:#1b2142;font:500 14px/1.4 "Avenir Next","Segoe UI",system-ui,sans-serif}
header{position:sticky;top:0;z-index:1;display:flex;gap:16px;align-items:center;justify-content:space-between;padding:10px 20px;background:#e4eaf2;box-shadow:0 1px 0 #17213a24}
header div{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}a{color:#2c52bd}
button{font:inherit;padding:7px 14px;border:0;border-radius:9px;background:#b0135a;color:#fff;cursor:pointer;flex:none}
button:focus-visible{outline:3px solid #b0135a;outline-offset:2px}
figure{position:relative;margin:24px auto;max-width:calc(100% - 32px);background:#fff;box-shadow:0 6px 24px -8px #17213a66}
img{display:block;width:100%}.ink{position:absolute;inset:0}.off .ink{visibility:hidden}
@media print{header{display:none}body{background:none}figure{margin:0;box-shadow:none;max-width:none}}
</style>
<header><div>${esc(title)}${web ? ` <a href="${esc(source)}">Original page</a>` : ''}</div><button aria-pressed="true">Hide ink</button></header>
${parts.join('\n')}
<script>
const b=document.querySelector('button');
b.onclick=()=>{const off=document.body.classList.toggle('off');b.textContent=off?'Show ink':'Hide ink';b.setAttribute('aria-pressed',!off)}
</script></html>`], { type: 'text/html' })
}
