import { degrees, PDFDocument, rgb, type PDFEmbeddedPage, type PDFPage } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist'
import { loadPictures, setPictures } from '../core/paint'
import { bounds, transform } from '../core/geometry'
import { isLine } from '../core/shapes'
import type { Item, SavedInk } from '../core/types'
import { lightFigures, tonesOf } from '../core/dark'
import { isMarker, luminance } from '../core/paint'
import { blobOf, drawInk, judge, type Placed } from '../export/compose'
import { inkOnPage, paperPage, roomOnPage, skirtOnPage, type Matrix } from '../export/inkpdf'
import { files, kv } from '../platform/kv'
import { getMeta, inkKey, metaKey, putMeta, type Added, type Meta, type Paper, type Room } from '../platform/library'
import { backdrop, drawPaper, PAGE } from './paper'
import { ACROSS, copyOut, EMPTY, freshSize, sheetFor, sizeIn, type Board } from '../notes/graph'
import { boardKey, loadBoards, shutIn, wordsOf } from '../notes/keep'
import type { Drop } from '../notes/carry'
import { longer } from '../notes/onpage'
import { said, type Seen } from '../platform/seen'
import { isNotes, keyOf, pathOf } from './keys'
import { layLines } from './lines'
import { linksOnto } from './links'
import { cutter, portion } from './parting'
import { LONGEST, partsOf } from './plan'

pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs'
const pdfOptions = { cMapUrl: 'pdf/cmaps/', cMapPacked: true, standardFontDataUrl: 'pdf/standard_fonts/', wasmUrl: 'pdf/wasm/', iccUrl: 'pdf/iccs/' }
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
setPictures(src => files.get(src))

/**
 * A page and how to draw it. Its key never changes, so ink stays with it when
 * pages are moved or removed. Original pages are "1", "2"…; blank ones added
 * later are "+ruled-960x540-k3f9", and pages from elsewhere "+x-k3f9", with
 * the document remembering where each came from. The white note slides that
 * belong to a page are "+notes-960x540-k3f9"; they always stand right behind it.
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
  /** `bare` leaves out what is typed on it, for a place where that is laid over it as it can be changed. */
  paint(c: Ctx, scale: number, bare?: boolean, stop?: AbortSignal): Promise<void>
  words?(box: HTMLElement): Promise<void>
  /** What it says, printed or read off the picture it is. */
  text?(): Promise<string>
  /** Only what is printed on it as text. */
  printed?(): Promise<string>
  /** The page as it came, so wide, for reading what a picture says. */
  bare?(wide: number): Promise<OffscreenCanvas>
  /** The page this is a note slide of. */
  about?: string
  /** Where the corner it began with lies, on a note slide that has grown to the left or upwards. */
  shift?: { x: number; y: number }
}
/** Paper round a page, under what was written past its edges: how far on each side, in the page's own units. */
export interface Skirt { l: number; t: number; r: number; b: number; tone: string }
/** A page as it is saved: how big it is with that paper, and where the page itself lies on it. */
export interface Whole { w: number; h: number; x: number; y: number; skirt: Skirt | null }
/** White paper, unless what is written on it wouldn't show there. Then dark, or something between the two where there is both pale ink and deep. */
function under(inks: Map<string, number>): string {
  const total = [...inks.values()].reduce((a, b) => a + b, 0), l = [...inks].filter(([, much]) => much > total * 0.04).map(([c]) => luminance(c))
  const least = (tone: string) => { const t = luminance(tone); return Math.min(21, ...l.map(v => (Math.max(v, t) + 0.05) / (Math.min(v, t) + 0.05))) }
  const tones = ['#ffffff', '#14181f', '#7d899f']
  return tones.find(t => least(t) >= 2.1) ?? tones.reduce((a, b) => (least(b) > least(a) ? b : a))
}
/** Lays out what is on note slides, which takes a page to do. */
export interface Artist {
  /** How tall everything on a changed note slide turns out, with room made for it. */ settle(key: string, b: Board): Promise<Board>
  /** How far down opening the answers folded away in each note moves what lies under them. */ drops(key: string, shut: Board, open: Board): Promise<Map<string, Drop[]>>
  /** A page written as HTML, drawn as a picture. */ picture_(html: string, w: number, h: number, scale: number): Promise<OffscreenCanvas | null>
  /** A note slide written out as HTML. */ html(key: string): Promise<string>; /** Loose notes, one after another on A4. */ sheet(title: string, parts: string[]): Promise<string>; face(key: string, scale: number): Promise<CanvasImageSource | null>; print(keys: string[], scale: number): AsyncIterable<{ keys: string[]; bytes: Uint8Array }> }

export { isNotes, keyOf, pathOf }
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
/** With so few letters, a page is a picture. A site's name along the bottom doesn't make it text. */
export const isPicture = (printed: string) => printed.replace(/\s/g, '').length < 40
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
  /** What is on each note slide. */
  readonly boards = new Map<string, Board>()
  /** Words read off pages that are pictures. */
  seen: Seen = {}
  private artist: Artist | null = null
  /** Lays note slides out. It needs everything a note can hold, so it is only loaded when there is one. */
  async press(): Promise<Artist> { return (this.artist ??= new (await import('../notes/face')).Press(this)) }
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
    // What is typed on the pages themselves. A glance only needs that of the first.
    const typed = (meta.typed ?? []).filter(k => d.typable(k) && (!quick || k === (meta.order?.find(x => !isNotes(x)) ?? '1')))
    // Something begun and never written in, with the window closed on it, isn't there any more.
    for (const [k, b] of await loadBoards(meta.id, typed)) d.boards.set(k, b.cards.every(c => c.doc) ? b : { ...b, cards: b.cards.filter(c => c.doc), links: b.links.filter(l => b.cards.some(c => c.id === l.b && c.doc)) })
    if (!quick && meta.notes) {
      const all = Object.values(meta.notes).flat()
      for (const [k, b] of await loadBoards(meta.id, all)) d.boards.set(k, b)
      for (const k of all) await d.extraPage(k)
    }
    const order = (meta.order ?? d.originals()).filter(k => d.pages.has(k) && !isNotes(k))
    d.order = d.behind(order.length ? order : d.originals())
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
  /** Keep these pages, in this order. Note slides needn't be mentioned: each goes wherever its page goes. */
  arrange(all: string[]) {
    const was = this.originals(), next = all.filter(k => !isNotes(k))
    this.order = this.behind(next)
    this.meta.order = next.length === was.length && next.every((k, i) => k === was[i]) ? undefined : next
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
  /** Pages with their note slides behind them. */
  private behind(pages: string[]) { return pages.flatMap(k => [k, ...this.notesOf(k)]) }

  /* ---------- note slides ---------- */

  notesOf(key: string): string[] { return (this.meta.notes?.[key] ?? []).filter(k => this.pages.has(k)) }
  /** The page a key belongs to: itself, or the one it is a note slide of. */
  slideOf(key: string): string { return this.page(key)?.about ?? key }
  /** Pages without their note slides, which is what page numbers count. */
  slides() { return this.order.filter(k => !isNotes(k)) }
  numberOf(key: string) { return this.slides().indexOf(this.slideOf(key)) + 1 }
  /** "12", or "12 notes" for what belongs to it. */
  nameOf(key: string) { const n = this.numberOf(key), mine = isNotes(key) ? this.notesOf(this.slideOf(key)) : []; return isNotes(key) ? `${n} notes${mine.length > 1 ? ` ${mine.indexOf(key) + 1}` : ''}` : String(n) }
  boardOf(key: string): Board { return this.boards.get(key) ?? EMPTY }
  /** Pages of paper can be typed on themselves, in among the handwriting. */
  typable(key: string) { const p = this.pages.get(key); return !!p?.paper && !p.about }
  /** Whether anything is typed on the page itself. */
  typedOn(key: string) { return !isNotes(key) && this.boardOf(key).cards.length > 0 }
  /** Every board that belongs to a page: its own, if something is typed on it, and those of its note slides. */
  boardsOf(slide: string): string[] { return [...(this.typedOn(slide) ? [slide] : []), ...this.notesOf(slide)] }
  /** Give a page a white slide of its own, the same shape. */
  addNotes(slide: string, board: Board = EMPTY): string { const key = this.blankNotes(slide); this.boards.set(key, board); this.keepNotes(key); return key }
  /** A white slide ready to be written on. It isn't part of the document until something is on it. */
  blankNotes(slide: string): string { const { w, h } = this.page(slide).own, key = `+notes-${Math.round(w)}x${Math.round(h)}-${newId().slice(0, 8)}`; this.notePage(key, slide); return key }
  /** A note slide that was moved to another page. */
  belong(key: string, slide: string) { const p = this.page(key); if (p) p.about = slide }
  /** Whether a board belongs to the document yet, as one that something was put on does. */
  hasNotes(key: string) { return isNotes(key) ? !!this.meta.notes?.[this.slideOf(key)]?.includes(key) : !!this.meta.typed?.includes(key) }
  keepNotes(key: string) {
    const slide = this.slideOf(key)
    if (this.hasNotes(key)) return
    if (!isNotes(key)) { this.meta.typed = [...(this.meta.typed ?? []), key]; return }
    this.meta.notes = { ...this.meta.notes, [slide]: [...(this.meta.notes?.[slide] ?? []), key] }; this.arrange(this.order)
  }
  /** Take a note slide away. Its cards are kept until the document is closed, so it can be brought back. */
  dropNotes(key: string) {
    const slide = this.slideOf(key), left = (this.meta.notes?.[slide] ?? []).filter(k => k !== key), all = { ...this.meta.notes }
    if (left.length) all[slide] = left; else delete all[slide]
    this.meta.notes = Object.keys(all).length ? all : undefined
    this.arrange(this.order)
  }
  /** Which note slides a page has, in order, as they were before. */
  setNotes(slide: string, keys: string[]) {
    const all = { ...this.meta.notes }
    if (keys.length) all[slide] = keys; else delete all[slide]
    this.meta.notes = Object.keys(all).length ? all : undefined
    this.arrange(this.order)
  }
  /** Note slides copied for another page, with their ink, and what is typed on the page itself. */
  copyNotes(from: Doc, slide: string, to: string, items: readonly Item[]): Item[] {
    const ink: Item[] = []
    if (from.typedOn(slide) && this.typable(to)) { const b = from.boardOf(slide); this.boards.set(to, { ...copyOut(b, b.cards.map(c => c.id), true), ...(b.more && { more: b.more }) }); this.keepNotes(to) }
    for (const k of from.notesOf(slide)) {
      const b = from.boardOf(k), key = this.addNotes(to, copyOut(b, b.cards.map(c => c.id), true))
      for (const i of items) if (i.anchor?.path === pathOf(k)) ink.push({ ...structuredClone(i), id: crypto.randomUUID(), anchor: { ...i.anchor, path: pathOf(key) } } as Item)
    }
    return ink
  }
  async saveBoards(keys: Iterable<string>) {
    const o: Record<string, Board> = {}, bare: string[] = []
    for (const k of keys) { o[boardKey(this.meta.id, k)] = this.boardOf(k); if (!isNotes(k) && !this.boardOf(k).cards.length) bare.push(k) }
    await kv.set(o)
    // A page with nothing typed on it any more is a page like any other.
    if (bare.length) { const left = this.meta.typed?.filter(k => !bare.includes(k)); this.meta.typed = left?.length ? left : undefined }
  }
  private notePage(key: string, about: string) {
    const m = key.match(/^\+notes-(\d+)x(\d+)-/)
    if (!m) return
    const own = { w: +m[1], h: +m[2] }, u = own.w / ACROSS, base = freshSize(own), doc = this
    // Its size is worked out again only when something on it has changed.
    let of: Board | null = null, box = { x: 0, y: 0, ...base }
    const rect = () => { const b = doc.boardOf(key); if (b !== of) { of = b; box = sheetFor(b, sizeIn(b), base) } return box }
    this.pages.set(key, {
      key, own, about, text: async () => doc.boardOf(key).cards.map(c => wordsOf(c.doc)).join(' '), get w() { return rect().w * u }, get h() { return rect().h * u }, get shift() { const r = rect(); return { x: -r.x * u, y: -r.y * u } },
      async paint(c, scale) {
        c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#fff'; c.fillRect(0, 0, c.canvas.width, c.canvas.height)
        const pic = doc.boardOf(key).cards.length ? await (await doc.press()).face(key, scale).catch(() => null) : null
        if (pic) c.drawImage(pic, 0, 0, this.w * scale, this.h * scale)
        c.restore()
      },
    })
  }

  removed() { return this.originals().filter(k => !this.order.includes(k)) }

  private async pdfPage(key: string, file: string, n: number) {
    const page = await (await this.source(file)).pdf.getPage(n)
    let text: Promise<string> | undefined
    const printed = () => (text ??= page.getTextContent().then(wordsIn))
    const turn = () => (page.rotate + 90 * (this.meta.turned?.[key] ?? 0)) % 360, at = (scale: number) => page.getViewport({ scale, rotation: turn() })
    this.pages.set(key, this.roomy(key, () => { const v = at(1); return { w: v.width, h: v.height } }, {
      from: { file, page: n },
      get view() { return at(1).transform as Matrix },
      async paint(c, scale, _, stop) {
        const t = page.render({ canvas: null, canvasContext: c as CanvasRenderingContext2D, viewport: at(scale) }), end = () => t.cancel()
        stop?.addEventListener('abort', end); try { await t.promise } finally { stop?.removeEventListener('abort', end) }
      },
      words: async box => {
        await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: box, viewport: at(1) }).render()
        const v = page.getViewport({ scale: 1 })
        if (this.seen[key]?.length && isPicture(await printed())) layLines(box, this.seen[key], { w: v.width, h: v.height }, (90 * (this.meta.turned?.[key] ?? 0)) % 360)
      },
      printed, text: async () => { const t = await printed(); return isPicture(t) && this.seen[key]?.length ? said(this.seen[key]) : t },
      async bare(wide) { const v = page.getViewport({ scale: Math.min(4, wide / page.getViewport({ scale: 1 }).width) }), c = new OffscreenCanvas(Math.round(v.width), Math.round(v.height)); await page.render({ canvas: null, canvasContext: c.getContext('2d') as unknown as CanvasRenderingContext2D, viewport: v }).promise; return c },
    }))
  }
  bookPage(i: number) {
    const { meta } = this, key = String(i)
    this.pages.set(key, this.roomy(key, () => PAGE, { get paper() { return meta.paper ?? 'ruled' }, async paint(c, scale) { drawPaper(c, meta.paper ?? 'ruled', scale) }, text: async () => this.saidOn(key) }))
  }
  private saidOn(key: string) { return this.boardOf(key).cards.map(c => wordsOf(c.doc)).join(' ') }
  /** A page added by hand. For plain paper everything about it is in its key; the rest is looked up. */
  async extraPage(key: string) {
    if (this.pages.has(key)) return
    if (isNotes(key)) { const slide = Object.entries(this.meta.notes ?? {}).find(([, l]) => l.includes(key))?.[0]; if (slide && this.pages.has(slide)) this.notePage(key, slide); return }
    const m = key.match(/^\+([a-z]+)-(\d+)x(\d+)-/), a = this.meta.added?.[key]
    if (m) {
      const paper = m[1] as Paper, size = { w: +m[2], h: +m[3] }
      this.pages.set(key, this.roomy(key, () => size, { paper, async paint(c, scale) { drawPaper(c, paper, scale, size) }, text: async () => this.saidOn(key) }))
    } else if (a && 'file' in a) await this.pdfPage(key, a.file, a.page).catch(() => {})
    else if (a) {
      const pic = await files.get(a.src).then(b => (b ? createImageBitmap(b) : null)).catch(() => null)
      this.pages.set(key, this.roomy(key, () => a, { async paint(c, scale) { if (pic) { c.save(); c.setTransform(scale, 0, 0, scale, 0, 0); c.imageSmoothingQuality = 'high'; c.drawImage(pic, 0, 0, a.w, a.h); c.restore() } },
        text: async () => said(this.seen[key] ?? []),
        words: async box => { Object.assign(box.style, { inset: '0 auto auto 0', width: `calc(var(--total-scale-factor) * ${a.w}px)`, height: `calc(var(--total-scale-factor) * ${a.h}px)` }); layLines(box, this.seen[key] ?? [], a, 0) },
        ...(pic && { async bare(wide: number) { const k = Math.min(1, wide / pic.width), c = new OffscreenCanvas(Math.round(pic.width * k), Math.round(pic.height * k)), g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(pic, 0, 0, c.width, c.height); return c } }),
      }))
    }
  }

  /**
   * A page together with any room made beside or beneath it, and as long as what
   * is typed on it needs it to be. Its size follows those, so it can change
   * while open.
   */
  private roomy(key: string, size: () => { w: number; h: number }, p: Pick<Page, 'paint'> & Partial<Page>): Page {
    const { meta } = this, doc = this, room = () => meta.room?.[key], base = p.paint, made = p as Page
    // How much longer is worked out again only when something typed on it has changed.
    let of: Board | undefined, more = 0
    const below = () => { const b = doc.boards.get(key); if (b !== of) { of = b; more = longer(b, size()) } return Math.max(room()?.below ?? 0, more) }
    made.key = key
    Object.defineProperties(made, {
      own: { get: size, enumerable: true }, w: { get: () => size().w + (room()?.right ?? 0), enumerable: true }, h: { get: () => size().h + below(), enumerable: true },
    })
    made.paint = async (c, scale, bare, stop) => {
      await ground(c, scale, bare, stop)
      if (bare || !doc.typedOn(key)) return
      const pic = await (await doc.press()).face(key, scale).catch(() => null)
      if (pic) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(pic, 0, 0, made.w * scale, made.h * scale); c.restore() }
    }
    const ground: Page['paint'] = async (c, scale, bare, stop) => {
      const r = room(), s = size(), on = below()
      if (!r?.right && !r?.below) return on && made.paper ? drawPaper(c, made.paper, scale, { w: s.w, h: s.h + on }, undefined, s.h) : base(c, scale, bare, stop)
      drawPaper(c, r.paper, scale, { w: s.w + (r.right ?? 0), h: s.h + on }, { x: s.w, y: s.h, right: r.right ?? 0 }, s.h + (r.below ?? 0))
      // Drawn apart first, because a PDF page clears whatever is behind it.
      const own = new OffscreenCanvas(Math.max(1, Math.round(s.w * scale)), Math.max(1, Math.round(s.h * scale))), g = own.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, own.width, own.height)
      await base(g, scale, bare, stop)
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
      // On a note slide ink is measured from the corner it began with, so it stays put as the slide grows.
      const a = item.anchor!, k = (p.about ? p.own.w : p.w) / a.w!
      return { item, tf: { s: k, dx: -a.x * k + (p.shift?.x ?? 0), dy: -a.y * k + (p.shift?.y ?? 0) } }
    })
  }
  /**
   * There is often more room beside and under a slide than on it, and what is
   * written there is as much a part of the notes as the rest. So the page gets
   * paper under it, on screen and in everything that is saved. The end of a
   * highlighter that slipped over the edge isn't worth any.
   */
  skirt(items: readonly Item[], key: string): Skirt | null {
    const p = this.page(key), out = { l: 0, t: 0, r: 0, b: 0 }, margin = p.w * 0.022
    const inks = new Map<string, number>()
    for (const { item, tf } of this.inkFor(items, key)) {
      const q = bounds(item), x = q.x * tf.s + tf.dx, y = q.y * tf.s + tf.dy, w = q.w * tf.s, h = q.h * tf.s, past = { l: -x, t: -y, r: x + w - p.w, b: y + h - p.h }, most = Math.max(past.l, past.t, past.r, past.b)
      if (!(most > 0)) continue
      const inside = x + w / 2 > 0 && x + w / 2 < p.w && y + h / 2 > 0 && y + h / 2 < p.h
      if (inside && most <= p.w * (isMarker(item) ? 0.05 : 0.009)) continue
      for (const k of ['l', 't', 'r', 'b'] as const) if (past[k] > 0) out[k] = Math.max(out[k], Math.ceil((past[k] + margin) / 10) * 10)
      if (item.type !== 'image' && !isMarker(item)) inks.set(item.color, (inks.get(item.color) ?? 0) + w + h)
    }
    if (!out.l && !out.t && !out.r && !out.b) return null
    return { ...out, tone: p.about ? '#ffffff' : p.paper ? backdrop(p.paper) : under(inks) }
  }
  whole(items: readonly Item[], key: string): Whole { const p = this.page(key), skirt = this.skirt(items, key); return skirt ? { w: p.w + skirt.l + skirt.r, h: p.h + skirt.t + skirt.b, x: skirt.l, y: skirt.t, skirt } : { w: p.w, h: p.h, x: 0, y: 0, skirt: null } }
  /** The ink on a page, measured from the corner of the paper round it. */
  inkOn(items: readonly Item[], key: string, all: Whole): Placed[] { const l = this.inkFor(items, key); return all.x || all.y ? l.map(q => ({ ...q, tf: { ...q.tf, dx: q.tf.dx + all.x, dy: q.tf.dy + all.y } })) : l }
  /** Pages with something of yours: ink, typing, or a note slide with anything on it. */
  written(items: readonly Item[]) {
    const inked = new Set(items.map(keyOf)), has = (k: string) => inked.has(k) || this.boardOf(k).cards.length > 0
    return this.order.filter(k => has(k) || (!isNotes(k) && this.notesOf(k).some(has)))
  }

  /** A page as a picture, or all of it with the paper round it, where that is given. */
  async picture(items: readonly Item[], key: string, scale: number, withInk: boolean, all?: Whole) {
    if (withInk) await loadPictures(items)
    const p = this.page(key), size = all ?? p, c = new OffscreenCanvas(Math.max(1, Math.round(size.w * scale)), Math.max(1, Math.round(size.h * scale))), ctx = c.getContext('2d')!
    ctx.fillStyle = all?.skirt?.tone ?? '#fff'; ctx.fillRect(0, 0, c.width, c.height)
    if (all?.skirt) {
      // Drawn apart first, because a page clears whatever is behind it.
      const own = new OffscreenCanvas(Math.max(1, Math.round(p.w * scale)), Math.max(1, Math.round(p.h * scale))), g = own.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, own.width, own.height); await p.paint(g, scale); ctx.drawImage(own, Math.round(all.x * scale), Math.round(all.y * scale))
    } else await p.paint(ctx, scale)
    if (withInk) drawInk(ctx, judge(all ? this.inkOn(items, key, all) : this.inkFor(items, key), c, scale), scale)
    return c
  }
  /** The ink on a page, with its highlighter told whether it lies on something dark there. */
  private async settled(items: readonly Item[], key: string, all: Whole): Promise<Placed[]> {
    const ink = this.inkFor(items, key)
    if (!ink.some(p => isMarker(p.item))) return ink
    const c = await this.picture([], key, 60 / all.w, false, all), told = judge(this.inkOn(items, key, all), tonesOf(c, c.width, c.height), 1, all)
    return ink.map((q, i) => ({ ...q, item: told[i].item }))
  }

  /**
   * This document as it goes into something saved. Notes that are shrunk or
   * folded away on screen are open there, with their handwriting back on them:
   * a PDF has nothing to press, so what isn't on its pages is as good as lost.
   */
  async spread(items: readonly Item[], keys: string[]): Promise<{ doc: Doc; items: readonly Item[] }> {
    const shut = keys.filter(k => this.boardOf(k).cards.some(c => c.min || c.fold || shutIn(c.doc)))
    if (!shut.length) return { doc: this, items }
    const { spread } = await import('../notes/carry'), press = await this.press(), d = new Doc(this.meta)
    d.original = this.original; d.pdfs = this.pdfs; d.seen = this.seen; d.order = this.order
    for (const [k, b] of this.boards) d.boards.set(k, b)
    let ink = [...items]
    for (const k of shut) { const c = await spread(this, press, ink, k), out = new Set(c.del); d.boards.set(k, c.board); ink = [...ink.filter(i => !out.has(i)), ...c.add] }
    for (const k of new Set(keys.flatMap(k => [this.slideOf(k), k]))) { if (k.startsWith('+')) await d.extraPage(k); else if (this.meta.kind === 'book') d.bookPage(+k); else await d.pdfPage(k, this.meta.id, +k) }
    return { doc: d, items: ink }
  }
  /** How large a page of this comes out in a saved PDF: a PDF as it was, and paper at 96 to the inch. */
  get saved() { return this.original ? 1 : 0.75 }
  /** Save these pages with their ink. `open` is for notes to come out open, unless that has been seen to already. */
  async toPdf(items: readonly Item[], keys: string[], open = true): Promise<Uint8Array> {
    if (open) { const s = await this.spread(items, keys); return goingOn(s.doc, s.items, keys, await s.doc.toPdf(s.items, keys, false)) }
    await loadPictures(items)
    const from = new Map<string, PDFDocument>()
    try {
      for (const k of keys) { const f = this.page(k).from?.file; if (f && !from.has(f)) from.set(f, await PDFDocument.load((await this.source(f)).bytes)) }
    } catch {
      // Locked PDFs can't be edited, so save pictures of the pages instead.
      const out = await PDFDocument.create()
      for (const k of keys) {
        const p = this.whole(items, k), jpg = await out.embedJpg(await (await blobOf(await this.picture(items, k, Math.min(3, 2200 / p.w), true, p), 'image/jpeg', 0.92)).arrayBuffer())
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
      await write(pdf, page, p.view!, k)
    }
    /** What was written on it, with paper under anything that ran past its edges. */
    const write = async (pdf: PDFDocument, page: PDFPage, view: Matrix, k: string) => {
      const all = this.whole(items, k)
      if (all.skirt) skirtOnPage(page, view, this.page(k), all.skirt)
      await inkOnPage(pdf, page, view, await this.settled(items, k, all))
    }
    const every = this.originals(), main = this.original && from.get(this.meta.id) // Nothing moved, removed or added: write into the PDF itself.
    if (main && keys.length === every.length && keys.every((k, i) => k === every[i])) {
      for (const k of keys) await finish(main, main.getPage(+k - 1), k)
      return main.save()
    }
    // Pages were removed, moved or added: copy the ones wanted into a new file, so nothing of the others is left inside it.
    const out = await PDFDocument.create()
    out.setTitle(this.meta.title); out.setCreator('Kalam')
    const copies = new Map<string, PDFPage>(), noted = keys.filter(k => isNotes(k) && this.boardOf(k).cards.length)
    // Note slides are laid out as real words where that is possible, and as pictures where it isn't.
    const own = this.saved
    if (noted.length) for await (const { keys: some, bytes } of (await this.press()).print(noted, own)) { const pdf = await PDFDocument.load(bytes); if (pdf.getPageCount() === some.length) (await out.copyPages(pdf, some.map((_, i) => i))).forEach((p, i) => copies.set(some[i], p)) }
    // What is typed on a page of paper lies over it, between the paper and the ink.
    const typed = keys.filter(k => this.typedOn(k)), laid = new Map<string, PDFEmbeddedPage>(), sources = new Map<string, PDFPage>()
    if (typed.length) for await (const { keys: some, bytes } of (await this.press()).print(typed, own)) { const pdf = await PDFDocument.load(bytes).catch(() => null); if (pdf?.getPageCount() === some.length) (await out.embedPages(pdf.getPages())).forEach((f, i) => { laid.set(some[i], f); sources.set(some[i], pdf.getPage(i)) }) }
    for (const [file, pdf] of from) { const mine = keys.filter(k => this.page(k).from?.file === file); (await out.copyPages(pdf, mine.map(k => this.page(k).from!.page - 1))).forEach((p, i) => copies.set(mine[i], p)) }
    for (const k of keys) {
      const p = this.page(k), copy = copies.get(k), a = this.meta.added?.[k]
      if (copy && !p.about) { await finish(out, out.addPage(copy), k); continue }
      if (p.about) {
        // The printer may round a page up a hair, so ink is measured from its top edge.
        const page = out.addPage(copy ?? [p.w * own, p.h * own]), view: Matrix = [1 / own, 0, 0, -1 / own, 0, page.getHeight() / own]
        if (!copy && noted.includes(k)) { const png = await out.embedPng(await (await blobOf(await this.picture([], k, Math.min(4, 2600 / p.w), false))).arrayBuffer()); page.drawImage(png, { x: 0, y: 0, width: p.w * own, height: p.h * own }) }
        await write(out, page, view, k); continue
      }
      // A page grown longer by its typing goes on as it began. With room made beside or beneath it, the room does.
      const scale = own, r = this.meta.room?.[k], tall = r ? p.own.h : p.h, { page, view } = paperPage(out, p.paper ?? 'plain', { w: p.own.w, h: tall }, scale, p.own.h)
      if (a && 'src' in a) { const b = await files.get(a.src); if (b) { const bytes = await b.arrayBuffer(), img = b.type === 'image/jpeg' ? await out.embedJpg(bytes) : await out.embedPng(await (await blobOf(await this.picture([], k, Math.min(4, 2600 / p.w), false))).arrayBuffer()); page.drawImage(img, { x: 0, y: 0, width: p.own.w * scale, height: p.own.h * scale }) } }
      if (r) roomOnPage(page, view, p.own, { ...r, below: p.h - p.own.h }, p.own.h + (r.below ?? 0))
      if (this.typedOn(k)) {
        const f = laid.get(k)
        if (f) { const at = { x: 0, y: tall * scale - f.height }; page.drawPage(f, { ...at, width: f.width, height: f.height }); linksOnto(page, sources.get(k)!, { ...at, w: f.width }) }
        else { const z = Math.min(4, 2600 / p.w), c = await (await this.press()).face(k, z); if (c) page.drawImage(await out.embedPng(await (await blobOf(c as OffscreenCanvas)).arrayBuffer()), { x: 0, y: (tall - p.h) * scale, width: p.w * scale, height: p.h * scale }) }
      }
      await write(out, page, view, k)
    }
    return out.save()
  }
}

/** A page longer than PDF readers can be counted on to show goes on over several, with nothing cut through. */
async function goingOn(doc: Doc, items: readonly Item[], keys: string[], bytes: Uint8Array): Promise<Uint8Array> {
  const long = keys.filter(k => doc.whole(items, k).h * doc.saved > LONGEST)
  if (!long.length) return bytes
  const pdf = await PDFDocument.load(bytes), cut = await cutter(doc, items, long)
  if (pdf.getPageCount() !== keys.length) return bytes
  // From the last to the first, so that the numbers of those before stay as they are.
  for (const k of long.reverse()) {
    const i = keys.indexOf(k), page = pdf.getPage(i), c = page.getCropBox(), parts = partsOf(k, c.width, c.height, 1, LONGEST, cut, 1)
    const shapes = await pdf.embedPages(parts.map(() => page), parts.map(p => ({ left: c.x, right: c.x + c.width, bottom: c.y + c.height * (1 - (p?.to ?? 1)), top: c.y + c.height * (1 - (p?.from ?? 0)) })))
    shapes.forEach((s, n) => { const p = pdf.insertPage(i + 1 + n, [s.width, s.height]); p.drawPage(s, { x: 0, y: 0 }); linksOnto(p, page, { x: 0, y: 0, w: s.width }, parts[n]) })
    pdf.removePage(i)
  }
  return pdf.save()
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
export async function handout(whole: Doc, all: readonly Item[], keys: string[]): Promise<Uint8Array> {
  const { doc, items } = await whole.spread(all, keys), pdf = await PDFDocument.create(), part = await PDFDocument.load(await doc.toPdf(items, keys, false))
  pdf.setTitle(`${doc.meta.title}, handout`); pdf.setCreator('Kalam')
  const first = doc.page(keys[0]), wide = first.w > first.h, [W, H] = wide ? [595.28, 841.89] : [841.89, 595.28]
  const rows = wide ? 3 : 1, cols = wide ? 1 : 2, edge = 30, gap = 16
  const cw = (W - 2 * edge - (cols - 1) * gap) / cols, ch = (H - 2 * edge - (rows - 1) * gap) / rows
  // A long note goes on from place to place, no smaller than the slides are.
  const size = (k: string) => doc.whole(items, k), usual = Math.min(cw / first.w, ch / first.h), scale = (p: { w: number }) => Math.min(cw / p.w, usual), cut = await cutter(doc, items, keys.filter(k => ch / size(k).h < 0.6 * scale(size(k))))
  const pieces = keys.flatMap((k, i) => { const p = size(k); return partsOf(k, p.w, p.h, scale(p), ch, cut).map(on => ({ k, i, p, on: on ?? { from: 0, to: 1 }, z: on ? scale(p) : Math.min(cw / p.w, ch / p.h) })) })
  const shapes = await pdf.embedPages(pieces.map(q => part.getPage(q.i)), pieces.map(q => { const c = part.getPage(q.i).getCropBox(); return { left: c.x, right: c.x + c.width, bottom: c.y + c.height * (1 - q.on.to), top: c.y + c.height * (1 - q.on.from) } }))
  for (const [i, { k: key, i: i0, p, on, z }] of pieces.entries()) {
    const shape = shapes[i], n = i % (rows * cols), page = n ? pdf.getPage(pdf.getPageCount() - 1) : pdf.addPage([W, H]), tall = p.h * (on.to - on.from)
    const turned = Math.abs(shape.width / shape.height - p.w / tall) > 0.02 && Math.abs(shape.height / shape.width - p.w / tall) < 0.02
    // A rotated page is embedded lying down; its picture is used instead so it stands up.
    const w = p.w * z, h = tall * z
    const x = edge + (n % cols) * (cw + gap) + (cw - w) / 2, y = H - edge - Math.floor(n / cols) * (ch + gap) - (ch - h) / 2 - h
    const dark = await isDark(doc, key)
    if (turned || dark) {
      const c = portion(await inLight(doc, items, key, Math.min(4, 1900 / p.w, 30000 / p.h), dark, p), on), jpg = await pdf.embedJpg(await (await blobOf(c, 'image/jpeg', 0.9)).arrayBuffer())
      page.drawImage(jpg, { x, y, width: w, height: h })
    } else page.drawPage(shape, { x, y, width: w, height: h })
    page.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(0.7, 0.75, 0.82), borderWidth: 0.6 })
    linksOnto(page, part.getPage(i0), { x, y, w }, on)
  }
  return pdf.save()
}
/** A page with its ink as a picture, and if it is dark, turned light so that printing it doesn't empty the ink. */
export async function inLight(doc: Doc, items: readonly Item[], key: string, scale: number, dark: boolean, all = doc.whole(items, key)): Promise<OffscreenCanvas> {
  const c = await doc.picture(dark ? items.filter(i => !isMarker(i)) : items, key, scale, true, all)
  if (!dark) return c
  // Swap light for dark but keep each colour's hue, so yellow text is still yellow. Highlighter goes on after that, as on any light page.
  const light = new OffscreenCanvas(c.width, c.height), g = light.getContext('2d')!
  g.filter = 'invert(1) hue-rotate(180deg)'; g.drawImage(c, 0, 0); g.filter = 'none'
  // A white figure pasted on a black slide is as it should be already. Found on the slide itself, before there was any ink on it.
  const at = { x: Math.round(all.x * scale), y: Math.round(all.y * scale) }
  for (const r of lightFigures(await doc.picture([], key, scale, false)).map(q => ({ ...q, x: q.x + at.x, y: q.y + at.y }))) g.drawImage(c, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h)
  drawInk(g, judge(doc.inkOn(items.filter(isMarker), key, all), c, scale), scale)
  return light
}
export async function isDark(doc: Doc, key: string) {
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
