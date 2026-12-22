import { PDFDocument } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist'
import { Writer, uid, type Env } from '../core/writer'
import { luminance } from '../core/paint'
import type { Item, SavedInk } from '../core/types'
import { blobOf, drawInk, html, type HtmlPage, type Placed } from '../export/compose'
import { inkOnPage, paperPage, type Matrix } from '../export/inkpdf'
import { files, kv } from '../platform/kv'
import { backup, fileName, getMeta, inkKey, loadInk, loadPrefs, putMeta, saveInk, savePrefs, watchPrefs, type Meta, type Paper } from '../platform/library'
import { drawPaper, PAGE, PAPERS } from './paper'

pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs'
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = $('stage')

interface Sheet {
  el: HTMLElement; w: number; h: number
  /** PDF points to page units. Notebook pages have none. */
  view?: Matrix
  paint(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, scale: number): Promise<void>
  words?(box: HTMLElement): Promise<void>
}
let sheets: Sheet[] = [], meta: Meta, zoom = 1, w: Writer, original: Uint8Array | null = null

/* ---------- opening ---------- */

const pdfOptions = { cMapUrl: 'pdf/cmaps/', cMapPacked: true, standardFontDataUrl: 'pdf/standard_fonts/', wasmUrl: 'pdf/wasm/', iccUrl: 'pdf/iccs/' }

async function openPdf(bytes: Uint8Array, title: string, src?: string) {
  original = bytes
  // pdf.js takes ownership of what it is given, and the original is needed again for saving.
  const doc = await pdfjs.getDocument({ data: bytes.slice(), ...pdfOptions }).promise
  const id = `pdf:${doc.fingerprints[0] ?? uid()}`
  if (!(await files.get(id))) await files.put(id, new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: string } | undefined
  const known = await getMeta(id)
  meta = known ?? { id, kind: 'pdf', title: info?.Title?.trim() || title, count: 0, updated: Date.now(), src, pages: doc.numPages }
  if (!known) await putMeta(meta)
  history.replaceState(null, '', `?id=${encodeURIComponent(id)}`)
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i), vp = page.getViewport({ scale: 1 })
    addSheet({
      w: vp.width, h: vp.height, view: vp.transform as Matrix,
      async paint(c, scale) {
        await page.render({ canvas: null, canvasContext: c as CanvasRenderingContext2D, viewport: page.getViewport({ scale }) }).promise
      },
      async words(box) {
        const layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: box, viewport: page.getViewport({ scale: 1 }) })
        await layer.render()
      },
    })
  }
}

function openBook() {
  for (let i = 0; i < Math.max(1, meta.pages ?? 1); i++) addBookPage()
}
function addBookPage() {
  addSheet({ ...PAGE, async paint(c, scale) { drawPaper(c, meta.paper ?? 'ruled', scale) } })
}

const nameOf = (url: string) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || 'PDF').replace(/\.pdf$/i, '') } catch { return 'PDF' } }

async function open() {
  const q = new URLSearchParams(location.search), src = q.get('src'), fresh = q.get('new'), id = q.get('id')
  if (fresh) {
    const day = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
    meta = { id: `book:${uid()}`, kind: 'book', title: `Notes, ${day}`, count: 0, updated: Date.now(), paper: fresh as Paper, pages: 1 }
    await putMeta(meta)
    history.replaceState(null, '', `?id=${encodeURIComponent(meta.id)}`)
    return openBook()
  }
  if (src) {
    let res: Response
    try { res = await fetch(src, { credentials: 'include' }) }
    catch {
      throw new Error(src.startsWith('file:')
        ? 'Chrome keeps files on your Mac private from extensions. Drag the PDF onto this window to open it.'
        : 'This PDF couldn’t be downloaded. Check your connection, or download it yourself and drag it onto this window.')
    }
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
    const s = sheets.find(x => x.el === e.target)
    if (!s) continue
    if (e.isIntersecting) void show(s)
    else hide(s)
  }
}, { rootMargin: '900px 0px' })

function addSheet(s: Omit<Sheet, 'el'>) {
  // Fill the window's width from the start, so the first paint is already the right size.
  if (!sheets.length) zoom = fitted(s.w)
  const el = document.createElement('section')
  el.className = 'sheet'
  el.dataset.sheet = String(sheets.length + 1)
  el.setAttribute('aria-label', `Page ${sheets.length + 1}`)
  sheets.push({ ...s, el })
  size(sheets[sheets.length - 1])
  stage.append(el)
  seen.observe(el)
}
const size = (s: Sheet) => { s.el.style.width = `${s.w * zoom}px`; s.el.style.height = `${s.h * zoom}px` }

const turn = new WeakMap<Sheet, number>()
async function show(s: Sheet) {
  const t = (turn.get(s) ?? 0) + 1
  turn.set(s, t)
  const k = Math.min(zoom * devicePixelRatio, 5000 / Math.max(s.w, s.h)), c = document.createElement('canvas')
  c.width = Math.round(s.w * k); c.height = Math.round(s.h * k)
  await s.paint(c.getContext('2d')!, k)
  if (turn.get(s) !== t) return
  s.el.querySelector('canvas')?.remove(); s.el.prepend(c)
  if (s.words && !s.el.querySelector('.textLayer')) {
    const box = document.createElement('div')
    box.className = 'textLayer'
    s.el.append(box)
    await s.words(box)
  }
  s.el.style.setProperty('--total-scale-factor', String(zoom)); s.el.style.setProperty('--scale-factor', String(zoom))
}
function hide(s: Sheet) { turn.set(s, (turn.get(s) ?? 0) + 1); s.el.replaceChildren() }

function setZoom(z: number) {
  z = Math.max(0.3, Math.min(4, z))
  if (!sheets.length || Math.abs(z - zoom) < 0.001) return
  const i = current(), el = sheets[i].el, r = el.getBoundingClientRect(), part = (innerHeight / 2 - r.top) / r.height
  zoom = z
  sheets.forEach(size)
  const n = el.getBoundingClientRect()
  scrollBy(0, n.top + n.height * part - innerHeight / 2)
  for (const s of sheets) if (s.el.firstChild) void show(s)
  w?.relayout()
  $('zoom').textContent = `${Math.round(z * 100)}%`
}
const fitted = (width: number) => Math.min(document.documentElement.clientWidth - 64, 980) / width

function current(): number {
  let best = 0, near = Infinity
  sheets.forEach((s, i) => {
    const r = s.el.getBoundingClientRect(), d = Math.abs((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2 - innerHeight / 2) + (r.bottom < 0 || r.top > innerHeight ? 1e5 : 0)
    if (d < near) { near = d; best = i }
  })
  return best
}

/* ---------- saving ---------- */

/** Ink belonging to a page, measured in that page's own units. */
function inkFor(i: number): Placed[] {
  const path = `[data-sheet="${i + 1}"]`, s = sheets[i]
  return w.doc.items.filter(it => it.anchor?.path === path).map((item: Item) => {
    const a = item.anchor!, k = s.w / a.w!
    return { item, tf: { s: k, dx: -a.x * k, dy: -a.y * k } }
  })
}
async function pictureOf(i: number, scale: number, withInk: boolean) {
  const s = sheets[i], c = new OffscreenCanvas(Math.round(s.w * scale), Math.round(s.h * scale)), ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  await s.paint(ctx, scale)
  if (withInk) drawInk(ctx, inkFor(i), scale, w.dark)
  return c
}

async function toPdf(): Promise<Blob> {
  let pdf: PDFDocument
  const own = meta.kind === 'pdf' && original
  if (own) {
    try { pdf = await PDFDocument.load(original!) }
    catch {
      // Locked PDFs can't be edited, so save pictures of the pages instead.
      pdf = await PDFDocument.create()
      for (let i = 0; i < sheets.length; i++) {
        const s = sheets[i], jpg = await pdf.embedJpg(await (await blobOf(await pictureOf(i, 2, true), 'image/jpeg', 0.92)).arrayBuffer())
        pdf.addPage([s.w, s.h]).drawImage(jpg, { x: 0, y: 0, width: s.w, height: s.h })
      }
      return new Blob([await pdf.save() as BlobPart], { type: 'application/pdf' })
    }
    for (let i = 0; i < sheets.length; i++) await inkOnPage(pdf, pdf.getPage(i), sheets[i].view!, inkFor(i), false)
  } else {
    pdf = await PDFDocument.create()
    pdf.setTitle(meta.title); pdf.setCreator('Screen Writer')
    // The blank page waiting at the end isn't worth printing.
    const last = Math.max(1, sheets.length - (sheets.length > 1 && !inkFor(sheets.length - 1).length ? 1 : 0))
    for (let i = 0; i < last; i++) {
      const { page, view } = paperPage(pdf, meta.paper ?? 'ruled')
      await inkOnPage(pdf, page, view, inkFor(i), w.dark)
    }
  }
  return new Blob([await pdf.save() as BlobPart], { type: 'application/pdf' })
}

function give(b: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(b); a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}

const env: Env = {
  kind: 'sheet',
  loadInk: () => loadInk(meta.id),
  saveInk: items => saveInk(meta, items),
  watchInk: cb => kv.watch<SavedInk>(inkKey(meta.id), cb),
  loadPrefs, savePrefs, watchPrefs,
  exports: [
    { id: 'pdf', label: 'PDF with your ink', hint: 'Text in the original stays selectable' },
    { id: 'png', label: 'Picture of this page', hint: 'PNG' },
    { id: 'html', label: 'HTML of every page', hint: 'Opens in any browser. Ink can be switched off' },
    { id: 'backup', label: 'Editable copy of the ink', hint: 'Bring it back from the library' },
  ],
  async export(what) {
    if (what === 'pdf') give(await toPdf(), fileName(meta.title, 'pdf'))
    else if (what === 'png') { const i = current(); give(await blobOf(await pictureOf(i, Math.min(3, 2400 / sheets[i].w), true)), fileName(`${meta.title} page ${i + 1}`, 'png')) }
    else if (what === 'html') {
      const pages: HtmlPage[] = []
      for (let i = 0; i < sheets.length; i++) {
        const base = await pictureOf(i, 2, false), ink = new OffscreenCanvas(base.width, base.height)
        drawInk(ink.getContext('2d')!, inkFor(i), 2, w.dark, false)
        pages.push({ base, ink, width: sheets[i].w * 1.3 })
      }
      give(await html(pages, meta.title, meta.src ?? '', w.dark), fileName(meta.title, 'html'))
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

/* ---------- start ---------- */

function say(message: string) { $('message').textContent = message; $('message').hidden = false }

async function useFile(f: File) {
  if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) return say('Only PDF files can be opened here.')
  const bytes = new Uint8Array(await f.arrayBuffer())
  const doc = await pdfjs.getDocument({ data: bytes.slice(), ...pdfOptions }).promise.catch(() => null)
  if (!doc) return say('That file is damaged or isn’t really a PDF.')
  const id = `pdf:${doc.fingerprints[0] ?? uid()}`
  await files.put(id, new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  if (!(await getMeta(id))) await putMeta({ id, kind: 'pdf', title: f.name.replace(/\.pdf$/i, ''), count: 0, updated: Date.now(), pages: doc.numPages })
  location.href = `sheet.html?id=${encodeURIComponent(id)}`
}
addEventListener('dragover', e => e.preventDefault())
addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) void useFile(f) })

async function main() {
  try { await open() } catch (e) {
    const err = e as Error
    return say(/Password/i.test(err.name) ? 'This PDF needs a password. Open it in Preview, save a copy without one, and drag the copy here.' : err.message)
  }
  const title = $<HTMLInputElement>('title')
  title.value = meta.title; document.title = meta.title; title.hidden = false
  title.addEventListener('change', () => {
    meta.title = title.value.trim() || meta.title; title.value = document.title = meta.title
    void putMeta({ ...meta, count: w.doc.size, updated: Date.now() })
  })
  title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur() })
  $('zoom').textContent = `${Math.round(zoom * 100)}%`

  w = new Writer(env)
  const settlePaper = () => {
    const dark = meta.paper === 'black'
    w.setDark(dark)
    document.body.classList.toggle('board', dark)
  }
  await w.start()
  settlePaper(); w.showBar(true); w.setMode('draw')
  if (meta.paper === 'black' && luminance(w.color ?? '#ffffff') < 0.35) w.setColor('#ffffff')

  // Writing on the last page brings out a fresh one.
  if (meta.kind === 'book') w.onChange(() => {
    if (inkFor(sheets.length - 1).length) { addBookPage(); meta.pages = sheets.length; count() }
  })
  if (meta.kind === 'book') {
    const pick = $<HTMLSelectElement>('paper')
    pick.replaceChildren(...PAPERS.map(p => new Option(p.label, p.id, false, p.id === meta.paper)))
    $('paperbox').hidden = false
    pick.addEventListener('change', () => {
      meta.paper = pick.value as Paper
      void putMeta({ ...meta, count: w.doc.size, updated: Date.now() })
      for (const s of sheets) if (s.el.firstChild) void show(s)
      settlePaper()
      if (meta.paper === 'black' && luminance(w.color ?? '#ffffff') < 0.35) w.setColor('#ffffff')
      pick.blur()
    })
  }
  const count = () => { $('count').textContent = `Page ${current() + 1} of ${sheets.length}` }
  count(); addEventListener('scroll', count, { passive: true })
  $('controls').hidden = false
  $('in').onclick = () => setZoom(zoom * 1.2)
  $('out').onclick = () => setZoom(zoom / 1.2)
  $('zoom').onclick = () => setZoom(fitted(Math.max(...sheets.map(s => s.w))))
  addEventListener('keydown', e => {
    if (w.mode === 'browse' && e.key.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey && !(e.target instanceof HTMLInputElement)) w.setMode('draw')
  })
}
void main()
