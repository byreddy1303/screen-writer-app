import { degrees, PDFDocument, rgb, type PDFPage } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist'
import { loadPictures, setPictures } from '../core/paint'
import { transform } from '../core/geometry'
import { isLine } from '../core/shapes'
import type { Item, SavedInk } from '../core/types'
import { lightFigures, tonesOf } from '../core/dark'
import { isMarker } from '../core/paint'
import { blobOf, drawInk, judge, type Placed } from '../export/compose'
import { inkOnPage, paperPage, roomOnPage, type Matrix } from '../export/inkpdf'
import { files, kv } from '../platform/kv'
import { getMeta, inkKey, metaKey, putMeta, type Added, type Meta, type Paper, type Room } from '../platform/library'
import { drawPaper, PAGE } from './paper'

pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs'
const pdfOptions = { cMapUrl: 'pdf/cmaps/', cMapPacked: true, standardFontDataUrl: 'pdf/standard_fonts/', wasmUrl: 'pdf/wasm/', iccUrl: 'pdf/iccs/' }
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
setPictures(src => files.get(src))

/**
 * A page and how to draw it. Its key never changes, so ink stays with it when
 * pages are moved or removed. Original pages are "1", "2"…; blank ones added
 * later are "+ruled-960x540-k3f9", and pages from elsewhere "+x-k3f9", with
 * the document remembering where each came from.
 */
export interface Page {
  key: string; w: number; h: number
  /** The page itself, without any room added for notes. */
  own: { w: number; h: number }
  /** Which PDF, and which of its pages. */
  from?: { file: string; page: number }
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

/** What each page of a PDF says, for searching. */
export async function pagesText(bytes: Uint8Array): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: bytes, ...pdfOptions }).promise, out: string[] = []
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i)
      out.push(wordsIn(await p.getTextContent())); p.cleanup()
    }
  } finally { void doc.loadingTask.destroy() }
  return out
}
type Words = Awaited<ReturnType<pdfjs.PDFPageProxy['getTextContent']>>
const wordsIn = (t: Words) => t.items.map(x => ('str' in x ? x.str + (x.hasEOL ? ' ' : '') : '')).join('').replace(/\s+/g, ' ').trim()

/** A PDF just to look through, page by page. */
export async function openPlain(bytes: Uint8Array) {
  const pdf = await pdfjs.getDocument({ data: bytes, ...pdfOptions }).promise
  return {
    pages: pdf.numPages, close: () => void pdf.loadingTask.destroy(),
    async draw(n: number, c: HTMLCanvasElement) {
      const p = await pdf.getPage(n), v = p.getViewport({ scale: 1 }), scale = c.width / v.width
      c.height = Math.round(v.height * scale)
      await p.render({ canvas: null, canvasContext: c.getContext('2d')!, viewport: p.getViewport({ scale }) }).promise
    },
  }
}

/** The first page as it stands, ink and all, for the library. */
export async function firstPage(meta: Meta): Promise<Blob> {
  const doc = await Doc.open({ ...meta }, true)
  try {
    const items = (await kv.get<SavedInk>(inkKey(meta.id)))?.items ?? [], key = doc.order[0], p = doc.page(key)
    await loadPictures(items)
    return await blobOf(await doc.picture(items, key, 420 / Math.max(p.w, p.h * 0.75), true), 'image/jpeg', 0.86)
  } finally { doc.close() }
}

/** Keep a PDF in the library, recognising it if it has been opened before. */
export async function keepPdf(bytes: Uint8Array, title: string, extra: Partial<Meta> = {}): Promise<Meta> {
  // pdf.js takes ownership of what it is given, and the original is needed again for saving.
  const doc = await pdfjs.getDocument({ data: bytes.slice(), ...pdfOptions }).promise
  const id = `pdf:${doc.fingerprints[0] ?? newId()}`
  await files.put(id, new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  try {
    const known = await getMeta(id)
    if (known) return known
    // Lecture slides are wide; one at a time suits them. Documents read better as a scroll.
    const one = (await doc.getPage(1)).getViewport({ scale: 1 })
    const meta: Meta = { id, kind: 'pdf', title, count: 0, updated: Date.now(), pages: doc.numPages, view: one.width > one.height ? 'slides' : 'scroll', ...extra }
    await putMeta(meta)
    return meta
  } finally { void doc.loadingTask.destroy() }
}

/** A PDF or notebook: its pages, their order, and how to save it. Knows nothing about the screen. */
export class Doc {
  readonly pages = new Map<string, Page>()
  order: string[] = []
  private original: Uint8Array | null = null
  /** This PDF, and any others pages were brought in from. */
  private pdfs = new Map<string, { bytes: Uint8Array; pdf: pdfjs.PDFDocumentProxy }>()

  private constructor(readonly meta: Meta) {}

  /** `quick` reads only the first page, for a glance at the front. */
  static async open(meta: Meta, quick = false): Promise<Doc> {
    const d = new Doc(meta)
    if (meta.kind === 'book') {
      for (let i = 1; i <= Math.max(1, meta.pages ?? 1); i++) d.bookPage(i)
      meta.view ??= 'scroll'
    } else {
      const blob = await files.get(meta.id)
      if (!blob) throw new Error('The ink for this PDF is here, but the PDF itself isn’t. Drag the PDF onto this window to put them together.')
      const { bytes, pdf } = await d.source(meta.id)
      d.original = bytes
      const lead = quick ? +(meta.order ?? ['1'])[0] || 1 : 0
      if (quick) await d.pdfPage(String(lead), meta.id, lead)
      else for (let i = 1; i <= pdf.numPages; i++) await d.pdfPage(String(i), meta.id, i)
      // Lecture slides are wide; one at a time suits them. Documents read better as a scroll.
      const one = d.pages.values().next().value!
      if (!quick) meta.view ??= one.w > one.h ? 'slides' : 'scroll'
    }
    for (const k of meta.order ?? []) if (k.startsWith('+')) await d.extraPage(k)
    d.order = (meta.order ?? d.originals()).filter(k => d.pages.has(k))
    if (!d.order.length) d.order = d.originals()
    return d
  }
  close() { for (const { pdf } of this.pdfs.values()) void pdf.loadingTask.destroy() }
  private async source(file: string) {
    let s = this.pdfs.get(file)
    if (!s) {
      const blob = await files.get(file)
      if (!blob) throw new Error('The PDF this page came from is missing.')
      const bytes = new Uint8Array(await blob.arrayBuffer())
      s = { bytes, pdf: await pdfjs.getDocument({ data: bytes.slice(), ...pdfOptions }).promise }
      this.pdfs.set(file, s)
    }
    return s
  }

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

  private async pdfPage(key: string, file: string, n: number) {
    const page = await (await this.source(file)).pdf.getPage(n)
    let text: Promise<string> | undefined
    const turn = () => (page.rotate + 90 * (this.meta.turned?.[key] ?? 0)) % 360, at = (scale: number) => page.getViewport({ scale, rotation: turn() })
    this.pages.set(key, this.roomy(key, () => { const v = at(1); return { w: v.width, h: v.height } }, {
      from: { file, page: n },
      get view() { return at(1).transform as Matrix },
      async paint(c, scale) { await page.render({ canvas: null, canvasContext: c as CanvasRenderingContext2D, viewport: at(scale) }).promise },
      async words(box) { await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: box, viewport: at(1) }).render() },
      text: () => (text ??= page.getTextContent().then(wordsIn)),
    }))
  }
  bookPage(i: number) {
    const { meta } = this, key = String(i)
    this.pages.set(key, this.roomy(key, () => PAGE, { get paper() { return meta.paper ?? 'ruled' }, async paint(c, scale) { drawPaper(c, meta.paper ?? 'ruled', scale) } }))
  }
  /** A page added by hand. For plain paper everything about it is in its key; the rest is looked up. */
  async extraPage(key: string) {
    if (this.pages.has(key)) return
    const m = key.match(/^\+([a-z]+)-(\d+)x(\d+)-/), a = this.meta.added?.[key]
    if (m) {
      const paper = m[1] as Paper, size = { w: +m[2], h: +m[3] }
      this.pages.set(key, this.roomy(key, () => size, { paper, async paint(c, scale) { drawPaper(c, paper, scale, size) } }))
    } else if (a && 'file' in a) await this.pdfPage(key, a.file, a.page).catch(() => {})
    else if (a) {
      const pic = await files.get(a.src).then(b => (b ? createImageBitmap(b) : null)).catch(() => null)
      this.pages.set(key, this.roomy(key, () => a, { async paint(c, scale) { if (pic) { c.save(); c.setTransform(scale, 0, 0, scale, 0, 0); c.imageSmoothingQuality = 'high'; c.drawImage(pic, 0, 0, a.w, a.h); c.restore() } } }))
    }
  }

  /** A page together with any room made beside or beneath it. Its size follows the room, so it can change while open. */
  private roomy(key: string, size: () => { w: number; h: number }, p: Pick<Page, 'paint'> & Partial<Page>): Page {
    const { meta } = this, room = () => meta.room?.[key], base = p.paint, made = p as Page
    made.key = key
    Object.defineProperties(made, {
      own: { get: size, enumerable: true }, w: { get: () => size().w + (room()?.right ?? 0), enumerable: true }, h: { get: () => size().h + (room()?.below ?? 0), enumerable: true },
    })
    made.paint = async (c, scale) => {
      const r = room(), s = size()
      if (!r?.right && !r?.below) return base(c, scale)
      drawPaper(c, r.paper, scale, { w: s.w + (r.right ?? 0), h: s.h + (r.below ?? 0) }, { x: s.w, y: s.h, right: r.right ?? 0 })
      // Drawn apart first, because a PDF page clears whatever is behind it.
      const own = new OffscreenCanvas(Math.max(1, Math.round(s.w * scale)), Math.max(1, Math.round(s.h * scale))), g = own.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, own.width, own.height)
      await base(g, scale)
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(own, 0, 0); c.restore()
    }
    return made
  }

  /** Put pages that aren't from this PDF into it. Returns their keys, in order. */
  async bringPages(list: Added[]): Promise<string[]> {
    const keys: string[] = []
    for (const a of list) { const key = `+x-${newId().slice(0, 8)}`; this.meta.added = { ...this.meta.added, [key]: a }; await this.extraPage(key); if (this.pages.has(key)) keys.push(key) }
    return keys
  }
  /** Where a page came from, so it can be copied into this or another document. */
  origin(key: string): Added | null {
    const p = this.page(key)
    if (p.from) return p.from
    const a = this.meta.added?.[key]
    return a ?? null
  }
  setRoom(key: string, r: Room | undefined) {
    const all = { ...this.meta.room }
    if (r && (r.right || r.below)) all[key] = r; else delete all[key]
    this.meta.room = Object.keys(all).length ? all : undefined
  }
  /** Ink on a page after room was added: it was measured against the page's old width. */
  rescale(items: readonly Item[], key: string, was: number): Item[] {
    const now = this.page(key).w, path = pathOf(key)
    return items.filter(i => i.anchor?.path === path).map(i => ({ ...i, anchor: { ...i.anchor!, w: (i.anchor!.w! * now) / was } }))
  }
  /** Turn a page a quarter to the right, and its ink with it. */
  turn(items: readonly Item[], key: string): Item[] {
    const p = this.page(key), { w, h } = p, path = pathOf(key)
    const r = this.meta.room?.[key]
    this.meta.turned = { ...this.meta.turned, [key]: ((this.meta.turned?.[key] ?? 0) + 1) % 4 }
    if (r) this.setRoom(key, undefined)
    const wide = p.w
    return items.filter(i => i.anchor?.path === path).map(i => {
      // In page units: x becomes h - y, and y becomes x.
      const a = i.anchor!, k = w / a.w!, on = (q: { x: number; y: number }) => ({ x: h - (q.y - a.y) * k, y: (q.x - a.x) * k })
      const made = { ...transform(i, on, k), anchor: { path, x: 0, y: 0, w: wide } }
      // A shape is drawn upright between its two points, so one lying on its side has to go by its corners from now on.
      if (made.type === 'stroke' && made.from && !isLine(made.kind)) delete made.from
      return made
    })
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
    if (withInk) await loadPictures(items)
    const p = this.page(key), c = new OffscreenCanvas(Math.round(p.w * scale), Math.round(p.h * scale)), ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
    await p.paint(ctx, scale)
    if (withInk) drawInk(ctx, judge(this.inkFor(items, key), c, scale), scale)
    return c
  }
  /** The ink on a page, with its highlighter told whether it lies on something dark there. */
  private async settled(items: readonly Item[], key: string): Promise<Placed[]> {
    const ink = this.inkFor(items, key)
    if (!ink.some(p => isMarker(p.item))) return ink
    const p = this.page(key), c = await this.picture([], key, 60 / p.w, false)
    return judge(ink, tonesOf(c, c.width, c.height), 1, p)
  }

  /** Save these pages with their ink. */
  async toPdf(items: readonly Item[], keys: string[]): Promise<Uint8Array> {
    await loadPictures(items)
    const from = new Map<string, PDFDocument>()
    try {
      for (const k of keys) { const f = this.page(k).from?.file; if (f && !from.has(f)) from.set(f, await PDFDocument.load((await this.source(f)).bytes)) }
    } catch {
      // Locked PDFs can't be edited, so save pictures of the pages instead.
      const out = await PDFDocument.create()
      for (const k of keys) {
        const p = this.page(k), jpg = await out.embedJpg(await (await blobOf(await this.picture(items, k, Math.min(3, 2200 / p.w), true), 'image/jpeg', 0.92)).arrayBuffer())
        out.addPage([p.w, p.h]).drawImage(jpg, { x: 0, y: 0, width: p.w, height: p.h })
      }
      return out.save()
    }
    /** Everything done to a page here, in order: turned, given room, written on. */
    const finish = async (pdf: PDFDocument, page: PDFPage, k: string) => {
      const p = this.page(k), turn = this.meta.turned?.[k]
      if (turn) page.setRotation(degrees((page.getRotation().angle + 90 * turn) % 360))
      const r = this.meta.room?.[k]
      if (r) roomOnPage(page, p.view!, p.own, r)
      await inkOnPage(pdf, page, p.view!, await this.settled(items, k))
    }
    const every = this.originals(), main = this.original && from.get(this.meta.id)
    if (main && keys.length === every.length && keys.every((k, i) => k === every[i])) {
      for (const k of keys) await finish(main, main.getPage(+k - 1), k)
      return main.save()
    }
    // Pages were removed, moved or added: copy the ones wanted into a new file, so nothing of the others is left inside it.
    const out = await PDFDocument.create()
    out.setTitle(this.meta.title); out.setCreator('Kalam')
    const copies = new Map<string, PDFPage>()
    for (const [file, pdf] of from) { const mine = keys.filter(k => this.page(k).from?.file === file); (await out.copyPages(pdf, mine.map(k => this.page(k).from!.page - 1))).forEach((p, i) => copies.set(mine[i], p)) }
    for (const k of keys) {
      const p = this.page(k), copy = copies.get(k), a = this.meta.added?.[k]
      if (copy) { await finish(out, out.addPage(copy), k); continue }
      const scale = this.original ? 1 : 0.75, { page, view } = paperPage(out, p.paper ?? 'plain', p.own, scale)
      if (a && 'src' in a) { const b = await files.get(a.src); if (b) { const bytes = await b.arrayBuffer(), img = b.type === 'image/jpeg' ? await out.embedJpg(bytes) : await out.embedPng(await (await blobOf(await this.picture([], k, Math.min(4, 2600 / p.w), false))).arrayBuffer()); page.drawImage(img, { x: 0, y: 0, width: p.own.w * scale, height: p.own.h * scale }) } }
      const r = this.meta.room?.[k]
      if (r) roomOnPage(page, view, p.own, r)
      await inkOnPage(out, page, view, await this.settled(items, k))
    }
    return out.save()
  }
}

/** What a tab has for these slides: its ink, measured against the pages here, and the slides it leaves out. */
async function inTab(doc: Doc, from: string): Promise<{ marks: Item[]; ids: Set<string>; odd: Set<string>; skip: number[] }> {
  const saved = await kv.getMany<SavedInk & Meta>([inkKey(from), metaKey(from)]), marks: Item[] = [], ids = new Set<string>(), odd = new Set<string>()
  for (const i of saved[inkKey(from)]?.items ?? []) {
    if (!i.slide) continue
    ids.add(i.id)
    const p = doc.pages.get(String(i.slide)), a = i.anchor
    // Ink was measured against the slide as shown there, so it fits this page if the shapes match.
    if (!p || !a?.w || !a.h || Math.abs(a.h / a.w - p.h / p.w) > 0.04 * (p.h / p.w)) { odd.add(i.id); continue }
    const { slide: _, ...rest } = i
    marks.push({ ...rest, layer: 'page', anchor: { path: pathOf(p.key), x: a.x, y: a.y, w: a.w } } as Item)
  }
  return { marks, ids, odd, skip: saved[metaKey(from)]?.skip ?? [] }
}
/** Marks carried here from one tab. Older documents didn't note which tab, so theirs are taken to be from this one. */
function carried({ brought = [], sources = {} }: Meta, from: string): Set<string> {
  const known = new Set(Object.values(sources).flat())
  return new Set([...(sources[from] ?? []), ...brought.filter(id => !known.has(id))])
}

/**
 * Keep up with what was done to these slides on the website: ink added there,
 * ink erased there, and which slides to leave out. Each mark is brought once,
 * so one erased here, or a slide put back here, stays that way.
 */
export async function bring(doc: Doc, have: readonly Item[], from: string): Promise<{ add: Item[]; gone: Item[]; odd: number; out: number }> {
  const { meta } = doc, tab = await inTab(doc, from), mine = carried(meta, from), had = new Set(meta.brought ?? []), here = new Set(have.map(i => i.id))
  const add = tab.marks.filter(i => !had.has(i.id) && !here.has(i.id))
  // A tab with no ink at all says nothing about what was erased: its record may simply have been cleared.
  const gone = tab.ids.size ? have.filter(i => mine.has(i.id) && !tab.ids.has(i.id)) : []
  // What was erased there is forgotten, so that it is brought again if undo puts it back.
  if (tab.ids.size) for (const id of mine) if (!tab.ids.has(id)) { mine.delete(id); had.delete(id) }
  for (const i of add) { mine.add(i.id); had.add(i.id) }
  meta.brought = had.size ? [...had] : undefined
  if (mine.size) meta.sources = { ...meta.sources, [from]: [...mine] }

  const { skip } = tab, done = new Set(meta.skipped ?? []), fresh = new Set(skip.filter(n => !done.has(n)).map(String))
  const left = doc.order.filter(k => !fresh.has(k)), out = doc.order.length - left.length
  // Unmarking a slide on the website later puts it back, if it was the mark that took it out.
  const back = (meta.skipped ?? []).filter(n => !skip.includes(n) && !left.includes(String(n))).map(String)
  if ((out && left.length) || back.length) {
    doc.arrange(left.length ? left : doc.order)
    doc.putBack(back)
  }
  meta.skipped = skip.length ? [...skip] : undefined
  return { add, gone, odd: [...tab.odd].filter(id => !had.has(id)).length, out: left.length ? out : 0 }
}

/**
 * The PDF that a tab stands for: its ink exactly as it is there now, and none
 * of the slides it leaves out, whatever was brought here before. Marks and
 * pages added only here are in it too.
 */
export async function asInTab(doc: Doc, have: readonly Item[], from: string): Promise<{ items: Item[]; keys: string[] }> {
  const { marks, skip } = await inTab(doc, from), mine = carried(doc.meta, from), theirs = new Set(marks.map(i => i.id)), out = new Set(skip.map(String))
  return { items: [...have.filter(i => !mine.has(i.id) && !theirs.has(i.id)), ...marks], keys: doc.order.filter(k => !out.has(k)) }
}

/**
 * Several pages on each A4 sheet. Dark pages are turned light, since printing
 * a black slide empties the ink.
 */
export async function handout(doc: Doc, items: readonly Item[], keys: string[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create(), part = await PDFDocument.load(await doc.toPdf(items, keys))
  pdf.setTitle(`${doc.meta.title}, handout`); pdf.setCreator('Kalam')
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
      const scale = Math.min(4, 1900 / p.w), marker = (i: Item) => isMarker(i)
      let c = await doc.picture(dark ? items.filter(i => !marker(i)) : items, keys[i], scale, true)
      if (dark) {
        // Swap light for dark but keep each colour's hue, so yellow text is still yellow. Highlighter goes on after that, as on any light page.
        const light = new OffscreenCanvas(c.width, c.height), g = light.getContext('2d')!
        g.filter = 'invert(1) hue-rotate(180deg)'; g.drawImage(c, 0, 0); g.filter = 'none'
        // A white figure pasted on a black slide is as it should be already. Found on the slide itself, before there was any ink on it.
        for (const r of lightFigures(await doc.picture([], keys[i], scale, false))) g.drawImage(c, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h)
        c = light
        drawInk(g, judge(doc.inkFor(items.filter(marker), keys[i]), c, scale), scale)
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
  out.setTitle(title); out.setCreator('Kalam')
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
