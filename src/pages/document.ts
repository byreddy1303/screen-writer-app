import { PDFDocument, rgb, type PDFPage } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist'
import type { Item, SavedInk } from '../core/types'
import { blobOf, drawInk, type Placed } from '../export/compose'
import { inkOnPage, paperPage, type Matrix } from '../export/inkpdf'
import { files, kv } from '../platform/kv'
import { getMeta, inkKey, metaKey, putMeta, type Meta, type Paper } from '../platform/library'
import { drawPaper, PAGE } from './paper'

pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs'
const pdfOptions = { cMapUrl: 'pdf/cmaps/', cMapPacked: true, standardFontDataUrl: 'pdf/standard_fonts/', wasmUrl: 'pdf/wasm/', iccUrl: 'pdf/iccs/' }
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/**
 * A page and how to draw it. Its key never changes, so ink stays with it when
 * pages are moved or removed. Original pages are "1", "2"…; blank ones added
 * later are "+ruled-960x540-k3f9".
 */
export interface Page {
  key: string; w: number; h: number
  /** PDF points to page units. Pages we made have none. */
  view?: Matrix
  paper?: Paper
  paint(c: Ctx, scale: number): Promise<void>
  words?(box: HTMLElement): Promise<void>
  text?(): Promise<string>
}

export const pathOf = (key: string) => `[data-sheet="${key}"]`
export const keyOf = (i: Item) => i.anchor?.path.match(/^\[data-sheet="(.+)"\]$/)?.[1]
export const isPdf = (b: Uint8Array) => new TextDecoder('latin1').decode(b.slice(0, 1024)).includes('%PDF')
const newId = () => crypto.randomUUID().slice(0, 13)

/** Keep a PDF in the library, recognising it if it has been opened before. */
export async function keepPdf(bytes: Uint8Array, title: string, extra: Partial<Meta> = {}): Promise<Meta> {
  // pdf.js takes ownership of what it is given, and the original is needed again for saving.
  const doc = await pdfjs.getDocument({ data: bytes.slice(), ...pdfOptions }).promise
  const id = `pdf:${doc.fingerprints[0] ?? newId()}`
  await files.put(id, new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const known = await getMeta(id)
  if (known) return known
  const meta: Meta = { id, kind: 'pdf', title, count: 0, updated: Date.now(), pages: doc.numPages, ...extra }
  await putMeta(meta)
  void doc.loadingTask.destroy()
  return meta
}

/** A PDF or notebook: its pages, their order, and how to save it. Knows nothing about the screen. */
export class Doc {
  readonly pages = new Map<string, Page>()
  order: string[] = []
  private original: Uint8Array | null = null
  private pdf: pdfjs.PDFDocumentProxy | null = null

  private constructor(readonly meta: Meta) {}

  static async open(meta: Meta): Promise<Doc> {
    const d = new Doc(meta)
    if (meta.kind === 'book') {
      for (let i = 1; i <= Math.max(1, meta.pages ?? 1); i++) d.bookPage(i)
      meta.view ??= 'scroll'
    } else {
      const blob = await files.get(meta.id)
      if (!blob) throw new Error('The ink for this PDF is here, but the PDF itself isn’t. Drag the PDF onto this window to put them together.')
      d.original = new Uint8Array(await blob.arrayBuffer())
      d.pdf = await pdfjs.getDocument({ data: d.original.slice(), ...pdfOptions }).promise
      for (let i = 1; i <= d.pdf.numPages; i++) await d.pdfPage(i)
      // Lecture slides are wide; one at a time suits them. Documents read better as a scroll.
      const one = d.pages.get('1')!
      meta.view ??= one.w > one.h ? 'slides' : 'scroll'
    }
    for (const k of meta.order ?? []) if (k.startsWith('+')) d.blankPage(k)
    d.order = (meta.order ?? d.originals()).filter(k => d.pages.has(k))
    if (!d.order.length) d.order = d.originals()
    return d
  }
  close() { void this.pdf?.loadingTask.destroy() }

  page(key: string) { return this.pages.get(key)! }
  /** Every page the document came with, in its first order. */
  originals() { return [...this.pages.keys()].filter(k => !k.startsWith('+')) }
  /** Keep these pages, in this order. */
  arrange(next: string[]) {
    const was = this.originals()
    this.order = next
    this.meta.order = next.length === was.length && next.every((k, i) => k === was[i]) ? undefined : [...next]
    if (this.meta.kind === 'book') this.meta.pages = was.length
  }
  /** Return removed pages to where they came from: after the nearest earlier original page that is still here. */
  putBack(keys: string[]) {
    const next = [...this.order]
    for (const k of keys) {
      if (next.includes(k) || !this.pages.has(k)) continue
      let i = -1
      for (let n = +k - 1; n > 0 && i < 0; n--) i = next.indexOf(String(n))
      next.splice(i + 1, 0, k)
    }
    this.arrange(next)
  }
  removed() { return this.originals().filter(k => !this.order.includes(k)) }

  private async pdfPage(i: number) {
    const page = await this.pdf!.getPage(i), vp = page.getViewport({ scale: 1 })
    let text: Promise<string> | undefined
    this.pages.set(String(i), {
      key: String(i), w: vp.width, h: vp.height, view: vp.transform as Matrix,
      async paint(c, scale) {
        await page.render({ canvas: null, canvasContext: c as CanvasRenderingContext2D, viewport: page.getViewport({ scale }) }).promise
      },
      async words(box) {
        await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: box, viewport: page.getViewport({ scale: 1 }) }).render()
      },
      text: () => (text ??= page.getTextContent().then(t => t.items.map(x => ('str' in x ? x.str + (x.hasEOL ? ' ' : '') : '')).join('').replace(/\s+/g, ' '))),
    })
  }
  bookPage(i: number) {
    const { meta } = this
    this.pages.set(String(i), { key: String(i), ...PAGE, get paper() { return meta.paper ?? 'ruled' }, async paint(c, scale) { drawPaper(c, meta.paper ?? 'ruled', scale) } })
  }
  /** A page added by hand. Everything about it is in its key, so nothing else has to be stored. */
  blankPage(key: string) {
    const m = key.match(/^\+(\w+)-(\d+)x(\d+)-/)
    if (!m || this.pages.has(key)) return
    const paper = m[1] as Paper, size = { w: +m[2], h: +m[3] }
    this.pages.set(key, { key, ...size, paper, async paint(c, scale) { drawPaper(c, paper, scale, size) } })
  }

  /** Ink belonging to a page, measured in that page's own units. */
  inkFor(items: readonly Item[], key: string): Placed[] {
    const path = pathOf(key), p = this.page(key)
    return items.filter(it => it.anchor?.path === path).map(item => {
      const a = item.anchor!, k = p.w / a.w!
      return { item, tf: { s: k, dx: -a.x * k, dy: -a.y * k } }
    })
  }
  written(items: readonly Item[]) { return this.order.filter(k => items.some(i => i.anchor?.path === pathOf(k))) }

  async picture(items: readonly Item[], key: string, scale: number, withInk: boolean) {
    const p = this.page(key), c = new OffscreenCanvas(Math.round(p.w * scale), Math.round(p.h * scale)), ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
    await p.paint(ctx, scale)
    if (withInk) drawInk(ctx, this.inkFor(items, key), scale)
    return c
  }

  /** Save these pages with their ink. */
  async toPdf(items: readonly Item[], keys: string[]): Promise<Uint8Array> {
    let from: PDFDocument | null = null
    if (this.original) try { from = await PDFDocument.load(this.original) } catch {
      // Locked PDFs can't be edited, so save pictures of the pages instead.
      const out = await PDFDocument.create()
      for (const k of keys) {
        const p = this.page(k), jpg = await out.embedJpg(await (await blobOf(await this.picture(items, k, Math.min(3, 2200 / p.w), true), 'image/jpeg', 0.92)).arrayBuffer())
        out.addPage([p.w, p.h]).drawImage(jpg, { x: 0, y: 0, width: p.w, height: p.h })
      }
      return out.save()
    }
    const every = this.originals()
    if (from && keys.length === every.length && keys.every((k, i) => k === every[i])) {
      for (const k of keys) await inkOnPage(from, from.getPage(+k - 1), this.page(k).view!, this.inkFor(items, k))
      return from.save()
    }
    // Pages were removed or moved: copy the ones that stay into a new file, so nothing of the others is left inside it.
    const out = await PDFDocument.create()
    out.setTitle(this.meta.title); out.setCreator('Screen Writer')
    const own = from ? keys.filter(k => !k.startsWith('+')) : []
    const copies = new Map<string, PDFPage>()
    if (from) (await out.copyPages(from, own.map(k => +k - 1))).forEach((p, i) => copies.set(own[i], p))
    for (const k of keys) {
      const p = this.page(k), copy = copies.get(k)
      if (copy) await inkOnPage(out, out.addPage(copy), p.view!, this.inkFor(items, k))
      else {
        const { page, view } = paperPage(out, p.paper ?? 'plain', { w: p.w, h: p.h }, from ? 1 : 0.75)
        await inkOnPage(out, page, view, this.inkFor(items, k))
      }
    }
    return out.save()
  }
}

/**
 * Bring over what was done to these slides on the website: the ink, and which
 * slides to leave out. Ink was measured against the slide as shown there, so it
 * fits this page if the shapes match. Each thing is brought once, so ink erased
 * here, or a slide put back, stays that way.
 */
export async function bring(doc: Doc, have: readonly Item[], from: string): Promise<{ add: Item[]; odd: number; out: number }> {
  const { meta } = doc, saved = await kv.getMany<SavedInk & Meta>([inkKey(from), metaKey(from)])
  const items = saved[inkKey(from)]?.items ?? [], skip = saved[metaKey(from)]?.skip ?? []
  const had = new Set(meta.brought ?? []), ids = new Set(have.map(i => i.id)), add: Item[] = []
  let odd = 0
  for (const i of items) {
    if (!i.slide || had.has(i.id) || ids.has(i.id)) continue
    const p = doc.pages.get(String(i.slide)), a = i.anchor
    if (!p || !a?.w || !a.h || Math.abs(a.h / a.w - p.h / p.w) > 0.04 * (p.h / p.w)) { odd++; continue }
    const { slide: _, ...rest } = i
    add.push({ ...rest, layer: 'page', anchor: { path: pathOf(p.key), x: a.x, y: a.y, w: a.w } } as Item)
  }
  if (add.length) meta.brought = [...had, ...add.map(i => i.id)]
  const done = new Set(meta.skipped ?? []), fresh = new Set(skip.filter(n => !done.has(n)).map(String))
  const left = doc.order.filter(k => !fresh.has(k)), out = doc.order.length - left.length
  // Unmarking a slide on the website later puts it back, if it was the mark that took it out.
  const back = (meta.skipped ?? []).filter(n => !skip.includes(n) && !left.includes(String(n))).map(String)
  if ((out && left.length) || back.length) {
    doc.arrange(left.length ? left : doc.order)
    doc.putBack(back)
  }
  meta.skipped = skip.length ? [...skip] : undefined
  return { add, odd, out: left.length ? out : 0 }
}

/**
 * Several pages on each A4 sheet. Dark pages are turned light, since printing
 * a black slide empties the ink.
 */
export async function handout(doc: Doc, items: readonly Item[], keys: string[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create(), part = await PDFDocument.load(await doc.toPdf(items, keys))
  pdf.setTitle(`${doc.meta.title}, handout`); pdf.setCreator('Screen Writer')
  const shapes = await pdf.embedPages(part.getPages())
  const first = doc.page(keys[0]), wide = first.w > first.h, [W, H] = wide ? [595.28, 841.89] : [841.89, 595.28]
  const rows = wide ? 3 : 1, cols = wide ? 1 : 2, edge = 30, gap = 16
  const cw = (W - 2 * edge - (cols - 1) * gap) / cols, ch = (H - 2 * edge - (rows - 1) * gap) / rows
  for (const [i, shape] of shapes.entries()) {
    const n = i % (rows * cols), page = n ? pdf.getPage(pdf.getPageCount() - 1) : pdf.addPage([W, H])
    const p = doc.page(keys[i]), turned = Math.abs(shape.width / shape.height - p.w / p.h) > 0.02 && Math.abs(shape.height / shape.width - p.w / p.h) < 0.02
    // A rotated page is embedded lying down; its picture is used instead so it stands up.
    const k = Math.min(cw / p.w, ch / p.h), w = p.w * k, h = p.h * k
    const x = edge + (n % cols) * (cw + gap) + (cw - w) / 2, y = H - edge - Math.floor(n / cols) * (ch + gap) - (ch - h) / 2 - h
    const dark = await isDark(doc, keys[i])
    if (turned || dark) {
      let c = await doc.picture(items, keys[i], Math.min(4, 1900 / p.w), true)
      if (dark) {
        // Swap light for dark but keep each colour's hue, so yellow text is still yellow.
        const light = new OffscreenCanvas(c.width, c.height), g = light.getContext('2d')!
        g.filter = 'invert(1) hue-rotate(180deg)'; g.drawImage(c, 0, 0); c = light
      }
      const jpg = await pdf.embedJpg(await (await blobOf(c, 'image/jpeg', 0.9)).arrayBuffer())
      page.drawImage(jpg, { x, y, width: w, height: h })
    } else page.drawPage(shape, { x, y, width: w, height: h })
    page.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(0.7, 0.75, 0.82), borderWidth: 0.6 })
  }
  return pdf.save()
}
async function isDark(doc: Doc, key: string) {
  const p = doc.page(key), c = await doc.picture([], key, 48 / p.w, false), d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, light: number[] = []
  for (let i = 0; i < d.length; i += 4) light.push(d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722)
  return light.sort((a, b) => a - b)[light.length >> 1] < 90
}

/**
 * One PDF from several documents: the written pages of each, behind a title
 * page. Documents without ink are left out and reported back.
 */
export async function combine(metas: Meta[], title: string, tell: (done: number) => void): Promise<{ bytes: Uint8Array; pages: number; skipped: number }> {
  const out = await PDFDocument.create()
  out.setTitle(title); out.setCreator('Screen Writer')
  let pages = 0, skipped = 0
  for (const [i, meta] of metas.entries()) {
    tell(i)
    const doc = await Doc.open({ ...meta })
    try {
      const items = (await kv.get<SavedInk>(inkKey(meta.id)))?.items ?? [], keys = doc.written(items)
      if (!keys.length) { skipped++; continue }
      const first = doc.page(keys[0])
      const png = await out.embedPng(await (await blobOf(titlePage(meta, keys.length, first.w / first.h))).arrayBuffer())
      out.addPage([first.w, first.h]).drawImage(png, { x: 0, y: 0, width: first.w, height: first.h })
      const part = await PDFDocument.load(await doc.toPdf(items, keys))
      for (const p of await out.copyPages(part, part.getPageIndices())) out.addPage(p)
      pages += keys.length
    } finally { doc.close() }
  }
  if (!pages) throw new Error('None of those have ink on them yet.')
  return { bytes: await out.save(), pages, skipped }
}

/** Drawn as a picture, so titles in any script come out right. */
function titlePage(meta: Meta, count: number, shape: number): OffscreenCanvas {
  const c = new OffscreenCanvas(1600, Math.round(1600 / shape)), x = c.getContext('2d')!
  x.fillStyle = '#fdfdfb'; x.fillRect(0, 0, c.width, c.height)
  x.strokeStyle = '#b9cfe9'; x.lineWidth = 2
  for (let y = 120; y < c.height; y += 64) { x.beginPath(); x.moveTo(0, y); x.lineTo(c.width, y); x.stroke() }
  x.strokeStyle = '#ee8f9d'; x.lineWidth = 3; x.beginPath(); x.moveTo(180, 0); x.lineTo(180, c.height); x.stroke()
  x.fillStyle = '#17213a'; x.textBaseline = 'alphabetic'
  let size = 84
  const font = () => `700 ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`
  const lines = () => {
    x.font = font()
    const out: string[] = []; let line = ''
    for (const word of meta.title.split(/\s+/)) { if (line && x.measureText(`${line} ${word}`).width > c.width - 320) { out.push(line); line = word } else line = line ? `${line} ${word}` : word }
    return [...out, line]
  }
  while (lines().length > 4 && size > 40) size -= 8
  const all = lines(), step = size * 1.18, top = Math.max(120 + size, c.height * 0.42 - ((all.length - 1) * step) / 2)
  all.forEach((l, i) => x.fillText(l, 230, top + i * step))
  x.font = '500 34px "Avenir Next", "Segoe UI", system-ui, sans-serif'; x.fillStyle = '#4d5a75'
  x.fillText(`${count} page${count === 1 ? '' : 's'} with notes${meta.within ? `, from ${meta.within}` : ''}`, 230, top + (all.length - 1) * step + 76)
  return c
}
