import { PDFDocument, type PDFPage } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist'
import { Writer, uid, type Env } from '../core/writer'
import { luminance } from '../core/paint'
import type { Item, SavedInk } from '../core/types'
import { blobOf, drawInk, html, type HtmlPage, type Placed } from '../export/compose'
import { inkOnPage, paperPage, type Matrix } from '../export/inkpdf'
import { files, inExtension, kv } from '../platform/kv'
import { backup, fileName, getMeta, inkKey, loadInk, loadPrefs, putMeta, saveInk, savePrefs, watchPrefs, type Meta, type Paper } from '../platform/library'
import { Panel } from './panel'
import { drawPaper, PAGE, PAPERS } from './paper'

pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs'
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = $('stage')
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/**
 * A page and how to draw it. Its key never changes, so ink stays with it when
 * pages are moved or removed. Original pages are "1", "2"…; blank ones added
 * later are "+ruled-960x540-k3f9".
 */
export interface Sheet {
  key: string; el: HTMLElement; w: number; h: number
  /** PDF points to page units. Pages we made have none. */
  view?: Matrix
  paper?: Paper
  paint(c: Ctx, scale: number): Promise<void>
  words?(box: HTMLElement): Promise<void>
}
const made = new Map<string, Sheet>()
let order: string[] = [], meta: Meta, zoom = 1, now = 0, w: Writer, original: Uint8Array | null = null, doc: pdfjs.PDFDocumentProxy | null = null
let panel: Panel
const HEAD = 46, SIDE = 196
const slides = () => meta.view === 'slides'
const at = (i: number) => made.get(order[i])!

/* ---------- opening ---------- */

const pdfOptions = { cMapUrl: 'pdf/cmaps/', cMapPacked: true, standardFontDataUrl: 'pdf/standard_fonts/', wasmUrl: 'pdf/wasm/', iccUrl: 'pdf/iccs/' }

async function openPdf(bytes: Uint8Array, title: string, src?: string) {
  original = bytes
  // pdf.js takes ownership of what it is given, and the original is needed again for saving.
  doc = await pdfjs.getDocument({ data: bytes.slice(), ...pdfOptions }).promise
  const id = `pdf:${doc.fingerprints[0] ?? uid()}`
  if (!(await files.get(id))) await files.put(id, new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: string } | undefined
  const known = await getMeta(id)
  meta = known ?? { id, kind: 'pdf', title: info?.Title?.trim() || title, count: 0, updated: Date.now(), src, pages: doc.numPages }
  for (let i = 1; i <= doc.numPages; i++) await originalPage(i)
  if (!meta.view) {
    // Lecture slides are wide; one at a time suits them. Documents read better as a scroll.
    const one = made.get('1')!
    meta.view = one.w > one.h ? 'slides' : 'scroll'
  }
  if (!known) await putMeta(meta)
  arrange()
}

async function originalPage(i: number) {
  const page = await doc!.getPage(i), vp = page.getViewport({ scale: 1 })
  add({
    key: String(i), w: vp.width, h: vp.height, view: vp.transform as Matrix,
    async paint(c, scale) {
      await page.render({ canvas: null, canvasContext: c as CanvasRenderingContext2D, viewport: page.getViewport({ scale }) }).promise
    },
    async words(box) {
      await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: box, viewport: page.getViewport({ scale: 1 }) }).render()
    },
  })
}

function openBook() {
  for (let i = 1; i <= Math.max(1, meta.pages ?? 1); i++) bookPage(i)
  meta.view ??= 'scroll'
  arrange()
}
function bookPage(i: number) {
  add({ key: String(i), ...PAGE, get paper() { return meta.paper ?? 'ruled' }, async paint(c, scale) { drawPaper(c, meta.paper ?? 'ruled', scale) } })
}
/** A page added by hand. Everything about it is in its key, so nothing else has to be stored. */
function blankPage(key: string) {
  const [, paper, wide, tall] = key.match(/^\+(\w+)-(\d+)x(\d+)-/)!, size = { w: +wide, h: +tall }
  add({ key, ...size, paper: paper as Paper, async paint(c, scale) { drawPaper(c, paper as Paper, scale, size) } })
}

const allKeys = () => [...made.keys()].filter(k => !k.startsWith('+'))
function arrange() {
  history.replaceState(null, '', `?id=${encodeURIComponent(meta.id)}`)
  for (const k of meta.order ?? []) if (k.startsWith('+') && !made.has(k)) blankPage(k)
  order = (meta.order ?? allKeys()).filter(k => made.has(k))
  if (!order.length) order = allKeys()
}

const nameOf = (url: string) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || 'PDF').replace(/\.pdf$/i, '') } catch { return 'PDF' } }

/** fetch() won't read files on disk, but the older request can once the person allows it. */
const readLocal = (url: string) => new Promise<Uint8Array>((ok, no) => {
  const x = new XMLHttpRequest()
  x.open('GET', url); x.responseType = 'arraybuffer'
  x.onload = () => (x.response?.byteLength ? ok(new Uint8Array(x.response)) : no(new Error('empty')))
  x.onerror = () => no(new Error('blocked')); x.send()
})
const isPdf = (b: Uint8Array) => new TextDecoder('latin1').decode(b.slice(0, 1024)).includes('%PDF')

async function openDownload(id: number) {
  const [f] = await chrome.downloads.search({ id }), name = f?.filename.split('/').pop() ?? 'the PDF'
  const tries = [() => readLocal('file://' + f.filename.split('/').map(encodeURIComponent).join('/')),
    async () => new Uint8Array(await (await fetch(f.finalUrl || f.url, { credentials: 'include' })).arrayBuffer())]
  for (const t of f ? tries : []) {
    const bytes = await t().catch(() => null)
    if (bytes && isPdf(bytes)) return openPdf(bytes, name.replace(/\.pdf$/i, ''))
  }
  throw new Error(`Drag “${name}” from your Downloads folder onto this window. Your ink from the website will be added to it.`)
}

async function open() {
  const q = new URLSearchParams(location.search), src = q.get('src'), fresh = q.get('new'), id = q.get('id'), dl = q.get('download')
  if (fresh) {
    const day = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
    meta = { id: `book:${uid()}`, kind: 'book', title: `Notes, ${day}`, count: 0, updated: Date.now(), paper: fresh as Paper, pages: 1 }
    await putMeta(meta)
    return openBook()
  }
  if (dl) return openDownload(+dl)
  if (src) {
    if (src.startsWith('file:')) {
      const bytes = await readLocal(src).catch(() => null)
      if (bytes) return openPdf(bytes, nameOf(src), src)
      throw new Error('Chrome keeps files on your Mac private from extensions. Drag the PDF onto this window to open it.')
    }
    const res = await fetch(src, { credentials: 'include' }).catch(() => null)
    if (!res) throw new Error('This PDF couldn’t be downloaded. Check your connection, or download it yourself and drag it onto this window.')
    if (!res.ok) throw new Error(`The site refused to hand over this PDF (error ${res.status}). Download it, then drag it onto this window.`)
    return openPdf(new Uint8Array(await res.arrayBuffer()), nameOf(src), src)
  }
  if (id) {
    const m = await getMeta(id)
    if (!m) throw new Error('This was deleted from your library.')
    meta = m
    if (m.kind === 'book') return openBook()
    const blob = await files.get(id)
    if (blob) return openPdf(new Uint8Array(await blob.arrayBuffer()), m.title, m.src)
    throw new Error('The ink for this PDF is here, but the PDF itself isn’t. Drag the PDF onto this window to put them together.')
  }
  throw new Error('Drag a PDF onto this window to open it.')
}

/* ---------- pages on the desk ---------- */

const seen = new IntersectionObserver(es => {
  for (const e of es) {
    const s = made.get((e.target as HTMLElement).dataset.sheet!)
    if (!s) continue
    if (e.isIntersecting) void show(s)
    else hide(s)
  }
}, { rootMargin: '900px 0px' })

function add(s: Omit<Sheet, 'el'>) {
  const el = document.createElement('section')
  el.className = 'sheet'; el.dataset.sheet = s.key
  // Object.assign would freeze a notebook's paper at what it is today.
  made.set(s.key, Object.defineProperties({ el } as Sheet, Object.getOwnPropertyDescriptors(s)))
}
const size = (s: Sheet) => { s.el.style.width = `${s.w * zoom}px`; s.el.style.height = `${s.h * zoom}px` }

/** Put the kept pages on the desk in their order. */
function layPages() {
  const keep = new Set(order)
  for (const s of made.values()) if (!keep.has(s.key) && s.el.isConnected) { seen.unobserve(s.el); hide(s); s.el.remove() }
  order.forEach((k, i) => {
    const s = made.get(k)!
    size(s)
    s.el.setAttribute('aria-label', `Page ${i + 1}`)
    if (stage.children[i] !== s.el) stage.insertBefore(s.el, stage.children[i] ?? null)
    seen.observe(s.el)
  })
  now = Math.min(now, order.length - 1)
  mark()
}

const turns = new WeakMap<Sheet, number>(), drawn = new WeakMap<Sheet, number>()
async function show(s: Sheet, again = false) {
  const k = Math.min(zoom * devicePixelRatio, 5000 / Math.max(s.w, s.h))
  if (!again && drawn.get(s) === k) return
  const t = (turns.get(s) ?? 0) + 1
  turns.set(s, t)
  const c = document.createElement('canvas')
  c.width = Math.round(s.w * k); c.height = Math.round(s.h * k)
  await s.paint(c.getContext('2d')!, k)
  if (turns.get(s) !== t) return
  s.el.querySelector('canvas')?.remove(); s.el.prepend(c); drawn.set(s, k)
  s.el.style.setProperty('--total-scale-factor', String(zoom)); s.el.style.setProperty('--scale-factor', String(zoom))
  if (s.words && !s.el.querySelector('.textLayer')) {
    const box = document.createElement('div')
    box.className = 'textLayer'
    s.el.append(box)
    await s.words(box)
  }
}
function hide(s: Sheet) { turns.set(s, (turns.get(s) ?? 0) + 1); drawn.delete(s); s.el.replaceChildren() }

const side = () => (panel?.open && !document.body.classList.contains('full') ? SIDE : 0)
/** The zoom at which a page fills the room there is. In slide view that includes its height. */
function fitted(s: Sheet) {
  const full = document.body.classList.contains('full'), room = document.documentElement.clientWidth - side() - (full ? 24 : 64)
  if (!slides()) return Math.min(room, 980) / s.w
  return Math.min(room / s.w, (innerHeight - (full ? 0 : HEAD) - (full ? 90 : 108)) / s.h)
}
function setZoom(z: number) {
  z = Math.max(0.2, Math.min(5, z))
  const el = at(now).el, r = el.getBoundingClientRect(), part = r.height ? (innerHeight / 2 - r.top) / r.height : 0
  zoom = z
  for (const k of order) size(made.get(k)!)
  if (!slides()) { const n = el.getBoundingClientRect(); scrollBy(0, n.top + n.height * part - innerHeight / 2) }
  for (const k of order) { const s = made.get(k)!; if (s.el.firstChild) void show(s) }
  w?.refresh()
  $('zoom').textContent = `${Math.round(z * 100)}%`
}
const refit = () => setZoom(fitted(slides() ? at(now) : order.map(k => made.get(k)!).reduce((a, b) => (b.w > a.w ? b : a))))

function scrolledTo(): number {
  let best = 0, near = Infinity
  order.forEach((k, i) => {
    const r = made.get(k)!.el.getBoundingClientRect(), d = Math.abs((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2 - innerHeight / 2) + (r.bottom < 0 || r.top > innerHeight ? 1e5 : 0)
    if (d < near) { near = d; best = i }
  })
  return best
}

/** Show which page is current everywhere that says so. */
function mark() {
  order.forEach((k, i) => made.get(k)!.el.classList.toggle('now', i === now))
  const n = $<HTMLInputElement>('page')
  if (document.activeElement !== n) n.value = String(now + 1)
  $('total').textContent = `/ ${order.length}`
  $<HTMLButtonElement>('prev').disabled = now === 0; $<HTMLButtonElement>('next').disabled = now === order.length - 1
  panel?.mark()
}

async function go(i: number) {
  i = Math.max(0, Math.min(order.length - 1, i))
  const s = at(i)
  if (!slides()) { now = i; mark(); s.el.scrollIntoView({ block: 'start', behavior: 'instant' }); return }
  const key = s.key
  now = i
  // Have the slide ready before it appears, so turning never flashes white.
  const z = custom ? zoom : fitted(s)
  if (z !== zoom) { zoom = z; size(s); $('zoom').textContent = `${Math.round(z * 100)}%` }
  size(s)
  await show(s)
  if (order[now] !== key) return
  mark(); scrollTo(0, 0); w?.refresh()
  for (const near of [now + 1, now - 1]) if (order[near]) { size(at(near)); void show(at(near)) }
}
let custom = false

function setView(v: 'scroll' | 'slides') {
  if (!slides()) now = scrolledTo()
  meta.view = v; custom = false
  document.body.classList.toggle('slides', slides())
  $('view').textContent = slides() ? 'Scroll view' : 'Slide view'
  refit(); void go(now); keep()
}
function present(on: boolean) {
  if (on) void document.documentElement.requestFullscreen()
  else if (document.fullscreenElement) void document.exitFullscreen()
}

/* ---------- removing, moving and adding pages ---------- */

const keep = () => void putMeta({ ...meta, count: w?.doc.size ?? meta.count, updated: Date.now() })
function reorder(next: string[], land?: string) {
  const stay = order[now]
  order = next
  const was = allKeys(), same = next.length === was.length && next.every((k, i) => k === was[i])
  meta.order = same ? undefined : [...next]
  meta.pages = meta.kind === 'book' ? was.length : meta.pages
  now = Math.max(0, order.indexOf(land ?? stay))
  layPages(); keep(); panel.render(); w.refresh()
  if (slides() || land) void go(now)
}
const many = (n: number) => `${n} ${slides() ? 'slide' : 'page'}${n === 1 ? '' : 's'}`

export const pages = {
  order: () => order, now: () => now, sheet: (k: string) => made.get(k)!, go, inkFor,
  gone: () => allKeys().filter(k => !order.includes(k)),
  remove(keys: string[]) {
    const out = new Set(keys), left = order.filter(k => !out.has(k)), was = [...order], here = order[now]
    if (!left.length) return w.toast('Keep at least one. A PDF can’t be empty.')
    const land = out.has(here) ? (order.slice(now).find(k => !out.has(k)) ?? left[left.length - 1]) : here
    reorder(left, land)
    w.toast(`Removed ${many(was.length - left.length)}.`, { label: 'Undo', run: () => reorder(was, here) }, 8000)
  },
  /** Put removed pages back where they came from: after the nearest earlier original page that is still here. */
  restore() {
    const next = [...order], back = pages.gone()
    for (const k of back) {
      let i = -1
      for (let n = +k - 1; n > 0 && i < 0; n--) i = next.indexOf(String(n))
      next.splice(i + 1, 0, k)
    }
    reorder(next, back[0]); w.toast(`Put back ${many(back.length)}.`)
  },
  move(keys: string[], before: number) {
    const moving = order.filter(k => keys.includes(k)), next = order.slice(0, before).filter(k => !keys.includes(k)), rest = order.slice(before).filter(k => !keys.includes(k))
    reorder([...next, ...moving, ...rest])
  },
  insert(after: string) {
    const s = made.get(after)!, paper = meta.kind === 'book' ? (meta.paper ?? 'ruled') : 'plain'
    const key = `+${paper}-${Math.round(s.w)}x${Math.round(s.h)}-${uid().slice(0, 6)}`, i = order.indexOf(after) + 1
    blankPage(key)
    reorder([...order.slice(0, i), key, ...order.slice(i)], key)
  },
}

/* ---------- saving ---------- */

const pathOf = (key: string) => `[data-sheet="${key}"]`
const keyOf = (i: Item) => i.anchor?.path.match(/^\[data-sheet="(.+)"\]$/)?.[1]

/** Ink belonging to a page, measured in that page's own units. */
function inkFor(key: string): Placed[] {
  const path = pathOf(key), s = made.get(key)!
  return (w?.doc.items ?? []).filter(it => it.anchor?.path === path).map(item => {
    const a = item.anchor!, k = s.w / a.w!
    return { item, tf: { s: k, dx: -a.x * k, dy: -a.y * k } }
  })
}
async function pictureOf(key: string, scale: number, withInk: boolean) {
  const s = made.get(key)!, c = new OffscreenCanvas(Math.round(s.w * scale), Math.round(s.h * scale)), ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  await s.paint(ctx, scale)
  if (withInk) drawInk(ctx, inkFor(key), scale)
  return c
}

async function toPdf(keys: string[]): Promise<Blob> {
  const done = async (pdf: PDFDocument) => new Blob([await pdf.save() as BlobPart], { type: 'application/pdf' })
  let from: PDFDocument | null = null
  if (original) try { from = await PDFDocument.load(original) } catch {
    // Locked PDFs can't be edited, so save pictures of the pages instead.
    const pdf = await PDFDocument.create()
    for (const k of keys) {
      const s = made.get(k)!, jpg = await pdf.embedJpg(await (await blobOf(await pictureOf(k, Math.min(3, 2200 / s.w), true), 'image/jpeg', 0.92)).arrayBuffer())
      pdf.addPage([s.w, s.h]).drawImage(jpg, { x: 0, y: 0, width: s.w, height: s.h })
    }
    return done(pdf)
  }
  const every = allKeys()
  if (from && keys.length === every.length && keys.every((k, i) => k === every[i])) {
    for (const k of keys) await inkOnPage(from, from.getPage(+k - 1), made.get(k)!.view!, inkFor(k))
    return done(from)
  }
  // Pages were removed or moved: copy the ones that stay into a new file, so nothing of the others is left inside it.
  const pdf = await PDFDocument.create()
  pdf.setTitle(meta.title); pdf.setCreator('Screen Writer')
  const own = from ? keys.filter(k => !k.startsWith('+')) : []
  const copies = new Map<string, PDFPage>()
  if (from) (await pdf.copyPages(from, own.map(k => +k - 1))).forEach((p, i) => copies.set(own[i], p))
  for (const k of keys) {
    const s = made.get(k)!, copy = copies.get(k)
    if (copy) await inkOnPage(pdf, pdf.addPage(copy), s.view!, inkFor(k))
    else {
      const { page, view } = paperPage(pdf, s.paper ?? 'plain', { w: s.w, h: s.h }, from ? 1 : 0.75)
      await inkOnPage(pdf, page, view, inkFor(k))
    }
  }
  return done(pdf)
}

function give(b: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(b); a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
/** The blank page waiting at the end of a notebook isn't worth printing. */
const worth = () => (meta.kind === 'book' && order.length > 1 && !inkFor(order[order.length - 1]).length ? order.slice(0, -1) : order)

const env: Env = {
  kind: 'sheet',
  loadInk: () => loadInk(meta.id),
  saveInk: items => saveInk(meta, items),
  watchInk: cb => kv.watch<SavedInk>(inkKey(meta.id), cb),
  loadPrefs, savePrefs, watchPrefs,
  shows(i) { const k = keyOf(i); return !k || (slides() ? k === order[now] : order.includes(k)) },
  exports: [
    { id: 'pdf', label: 'PDF with your ink', hint: 'Only the pages you kept. Text stays selectable' },
    { id: 'inked', label: 'PDF of written pages only', hint: 'Leaves out pages without ink' },
    { id: 'png', label: 'Picture of this page', hint: 'PNG' },
    { id: 'html', label: 'HTML of every page', hint: 'Opens in any browser. Ink can be switched off' },
    { id: 'backup', label: 'Editable copy of the ink', hint: 'Bring it back from the library' },
  ],
  async export(what) {
    if (what === 'pdf') give(await toPdf(worth()), fileName(meta.title, 'pdf'))
    else if (what === 'inked') {
      const keys = order.filter(k => inkFor(k).length)
      if (!keys.length) throw new Error('No page has ink on it yet.')
      give(await toPdf(keys), fileName(`${meta.title} my notes`, 'pdf'))
    } else if (what === 'png') { const k = order[slides() ? now : scrolledTo()]; give(await blobOf(await pictureOf(k, Math.min(4, 2400 / made.get(k)!.w), true)), fileName(`${meta.title} page ${order.indexOf(k) + 1}`, 'png')) }
    else if (what === 'html') {
      const out: HtmlPage[] = []
      for (const k of worth()) { const s = made.get(k)!, scale = Math.min(2, 2000 / s.w); out.push({ base: await pictureOf(k, scale, false), placed: inkFor(k), scale, width: Math.min(1100, s.w * 1.3) }) }
      give(await html(out, meta.title, meta.src ?? ''), fileName(meta.title, 'html'))
    } else {
      await saveInk(meta, [...w.doc.items])
      give(new Blob([JSON.stringify(await backup([meta.id]))], { type: 'application/json' }), fileName(meta.title, 'ink.json'))
    }
    return 'Saved in Downloads.'
  },
  menu: [{ id: 'home', label: 'Library' }, { id: 'notebook', label: 'New notebook' }],
  run: id => { location.href = id === 'home' ? 'home.html' : 'sheet.html?new=ruled' },
  onClose: () => { w.setMode('browse'); w.toast('Press P to pick the pen up again.') },
}

/**
 * Bring over what was written on these slides on the website. It was measured
 * against the slide as shown there, so it fits this page if the shapes match.
 */
async function bringInk(from: string) {
  const items = (await loadInk(from))?.items ?? []
  const add: Item[] = []
  let odd = 0
  for (const i of items) {
    if (!i.slide || w.doc.has(i.id)) continue
    const s = made.get(String(i.slide)), a = i.anchor
    if (!s || !a?.w || !a.h || Math.abs(a.h / a.w - s.h / s.w) > 0.04 * (s.h / s.w)) { odd++; continue }
    const { slide: _, ...rest } = i
    add.push({ ...rest, layer: 'page', anchor: { path: pathOf(s.key), x: a.x, y: a.y, w: a.w } } as Item)
  }
  if (add.length) { w.doc.change([], add); panel.render() }
  const on = new Set(add.map(keyOf)).size
  if (add.length) w.toast(`Added your ink from ${on} slide${on === 1 ? '' : 's'} on the website.${odd ? ` ${odd} mark${odd === 1 ? '' : 's'} didn’t line up and stayed there.` : ''}`, undefined, 7000)
  else if (odd) w.toast('Your ink on the website doesn’t line up with this PDF, so it stayed there.', undefined, 7000)
}

/* ---------- start ---------- */

function say(message: string) { $('message').textContent = message; $('message').hidden = false }

async function useFile(f: File) {
  if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) return say('Only PDF files can be opened here.')
  const bytes = new Uint8Array(await f.arrayBuffer())
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), ...pdfOptions }).promise.catch(() => null)
  if (!pdf) return say('That file is damaged or isn’t really a PDF.')
  const id = `pdf:${pdf.fingerprints[0] ?? uid()}`
  await files.put(id, new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  if (!(await getMeta(id))) await putMeta({ id, kind: 'pdf', title: f.name.replace(/\.pdf$/i, ''), count: 0, updated: Date.now(), pages: pdf.numPages })
  const from = new URLSearchParams(location.search).get('from')
  location.href = `sheet.html?${new URLSearchParams({ id, ...(from && { from }) })}`
}
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() })
addEventListener('drop', e => { const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); void useFile(f) } })

async function main() {
  const from = new URLSearchParams(location.search).get('from')
  try { await open() } catch (e) {
    const err = e as Error
    return say(/Password/i.test(err.name) ? 'This PDF needs a password. Open it in Preview, save a copy without one, and drag the copy here.' : err.message)
  }
  const title = $<HTMLInputElement>('title')
  title.value = meta.title; document.title = meta.title; title.hidden = false
  title.addEventListener('change', () => { meta.title = title.value.trim() || meta.title; title.value = document.title = meta.title; keep() })
  title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur() })

  document.body.classList.toggle('slides', slides())
  $('view').textContent = slides() ? 'Scroll view' : 'Slide view'
  zoom = fitted(at(0))
  w = new Writer(env)
  panel = new Panel(pages, $('panel'))
  const room = () => {
    const full = document.body.classList.contains('full')
    document.body.classList.toggle('paneled', side() > 0)
    w.inset(full ? 0 : HEAD, side())
  }
  layPages()
  await w.start()
  room(); $('controls').hidden = $('tools').hidden = false
  $('zoom').textContent = `${Math.round(zoom * 100)}%`
  w.showBar(true); w.setMode('draw'); panel.render()
  if (slides()) await go(0)
  const lighten = () => { if (meta.paper === 'black' && luminance(w.color ?? '#ffffff') < 0.35) w.setColor('#ffffff') }
  lighten()
  if (from && meta.kind === 'pdf') await bringInk(from)

  w.onChange(() => {
    // Writing on the last page of a notebook brings out a fresh one.
    const last = order[order.length - 1]
    if (meta.kind === 'book' && inkFor(last).length) {
      const n = allKeys().length + 1
      bookPage(n); meta.pages = n
      reorder([...order, String(n)])
    }
    panel.inked()
  })
  if (meta.kind === 'book') {
    const pick = $<HTMLSelectElement>('paper')
    pick.replaceChildren(...PAPERS.map(p => new Option(p.label, p.id, false, p.id === meta.paper)))
    $('paperbox').hidden = false
    pick.addEventListener('change', () => {
      meta.paper = pick.value as Paper; keep()
      for (const k of order) if (made.get(k)!.el.firstChild) void show(made.get(k)!, true)
      panel.render(true); lighten(); pick.blur()
    })
  }

  addEventListener('scroll', () => { if (!slides()) { const i = scrolledTo(); if (i !== now) { now = i; mark() } } }, { passive: true })
  const zoomBy = (k: number) => { custom = true; setZoom(zoom * k) }
  $('in').onclick = () => zoomBy(1.2); $('out').onclick = () => zoomBy(1 / 1.2)
  $('zoom').onclick = () => { custom = false; refit() }
  $('prev').onclick = () => void go(now - 1); $('next').onclick = () => void go(now + 1)
  $('view').onclick = () => setView(slides() ? 'scroll' : 'slides')
  $('present').onclick = () => { if (!slides()) setView('slides'); present(true) }
  $('drop').onclick = () => pages.remove([order[now]])
  $('pages').onclick = () => { panel.toggle(); $('pages').setAttribute('aria-expanded', String(panel.open)); room(); if (!custom) refit(); w.relayout() }
  const num = $<HTMLInputElement>('page')
  num.onchange = () => { const n = parseInt(num.value); if (n) void go(n - 1); num.blur(); mark() }
  num.onkeydown = e => { if (e.key === 'Enter') num.blur() }
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('full', !!document.fullscreenElement)
    room(); custom = false; refit()
  })
  let sizing = 0
  addEventListener('resize', () => { clearTimeout(sizing); sizing = window.setTimeout(() => { if (slides() && !custom) refit() }, 120) })

  addEventListener('keydown', e => {
    const t = e.composedPath()[0]
    if (e.metaKey || e.ctrlKey || e.altKey || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return
    if (w.mode === 'browse' && e.key.toLowerCase() === 'p') return w.setMode('draw')
    if (panel.has(t)) return
    const step = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1, ...(slides() && { ArrowDown: 1, ArrowUp: -1, ' ': e.shiftKey ? -1 : 1 }) }[e.key]
    if (step && !(e.key === ' ' && t instanceof HTMLButtonElement)) { e.preventDefault(); void go(now + step) }
    else if (e.key === 'Home') { e.preventDefault(); void go(0) } else if (e.key === 'End') { e.preventDefault(); void go(order.length - 1) }
  })
}
if (!inExtension) document.documentElement.classList.add('mac')
void main()
