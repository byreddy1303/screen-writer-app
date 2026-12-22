import { PDFDocument } from 'pdf-lib'
import { kindOf, type Kind, type Tf } from '../core/layers'
import { DARK_MARKER, paint } from '../core/paint'
import type { Item, Rect } from '../core/types'

/** An item together with where to put it in the finished picture. `clip` keeps it inside its scrolling box. */
export interface Placed { item: Item; tf: Tf; clip?: Rect }
/** `from` is in CSS pixels of the screenshot; `k` is how many image pixels make one of those. */
export interface Shot { image: ImageBitmap; k: number; from: Rect; to: { x: number; y: number } }

const MAX_SIDE = 65000, MAX_AREA = 1.3e8

/** The sharpest scale a canvas this big can manage. */
export const fitScale = (w: number, h: number, want: number) =>
  Math.min(want, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_AREA / (w * h)))

const HOW: Record<Kind, { blend: 'multiply' | 'screen' | 'normal'; alpha: number }> = {
  hl: { blend: 'multiply', alpha: 1 }, glow: { blend: 'screen', alpha: DARK_MARKER }, ink: { blend: 'normal', alpha: 1 },
}
const KINDS: Kind[] = ['hl', 'glow', 'ink']

/** Paint ink. Highlighter goes under the rest and tints the page, unless `flat` asks for plain paint. */
export function drawInk(ctx: OffscreenCanvasRenderingContext2D, placed: Placed[], scale: number, only: Kind[] = KINDS, flat = false) {
  for (const kind of only) {
    const { blend, alpha } = HOW[kind]
    ctx.globalCompositeOperation = flat || blend === 'normal' ? 'source-over' : blend
    for (const { item, tf, clip } of placed) {
      if (kindOf(item) !== kind) continue
      ctx.save()
      if (clip) { ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.beginPath(); ctx.rect(clip.x, clip.y, clip.w, clip.h); ctx.clip() }
      ctx.setTransform(scale * tf.s, 0, 0, scale * tf.s, tf.dx * scale, tf.dy * scale)
      paint(ctx, alpha < 1 && item.type === 'stroke' ? { ...item, alpha: item.alpha * alpha } : item, true)
      ctx.restore()
    }
  }
  ctx.globalCompositeOperation = 'source-over'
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
    const base = await dataUrl(await blobOf(p.base, 'image/jpeg', 0.92)), layers: string[] = []
    // One transparent picture for each way ink blends with the page.
    for (const kind of KINDS) {
      if (!p.placed.some(x => kindOf(x.item) === kind)) continue
      const c = new OffscreenCanvas(p.base.width, p.base.height)
      drawInk(c.getContext('2d')!, p.placed, p.scale, [kind], true)
      layers.push(`<img class="ink" style="mix-blend-mode:${HOW[kind].blend}" src="${await dataUrl(await blobOf(c))}" alt="Ink">`)
    }
    return `<figure style="width:${Math.round(p.width)}px"><img src="${base}" alt="The page">${layers.join('')}</figure>`
  }))
  const web = /^https?:/.test(source)
  return new Blob([`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${esc(title)}</title>
<style>
body{margin:0;background:#d2dbe7;color:#17213a;font:500 14px/1.4 "Avenir Next","Segoe UI",system-ui,sans-serif}
header{position:sticky;top:0;z-index:1;display:flex;gap:16px;align-items:center;justify-content:space-between;padding:10px 20px;background:#e4eaf2;box-shadow:0 1px 0 #17213a24}
header div{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}a{color:#2c52bd}
button{font:inherit;padding:7px 14px;border:0;border-radius:9px;background:#17213a;color:#fff;cursor:pointer;flex:none}
button:focus-visible{outline:3px solid #3c66d6;outline-offset:2px}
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
