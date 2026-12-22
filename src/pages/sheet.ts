import { Writer, uid, type Env } from '../core/writer'
import { luminance } from '../core/paint'
import type { SavedInk } from '../core/types'
import { blobOf, html, type HtmlPage } from '../export/compose'
import { inExtension, kv } from '../platform/kv'
import { backup, fileName, getMeta, inkKey, loadInk, loadPrefs, putMeta, saveInk, savePrefs, watchPrefs, type Meta, type Paper } from '../platform/library'
import { bring, Doc, handout, isPdf, keepPdf, keyOf, type Page } from './document'
import { Panel } from './panel'
import { PAPERS } from './paper'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = $('stage')
let doc: Doc, meta: Meta, w: Writer, panel: Panel, zoom = 1, now = 0, custom = false
const els = new Map<string, HTMLElement>()
const HEAD = 46, SIDE = 196
const slides = () => meta.view === 'slides'
const full = () => document.body.classList.contains('full')
const items = () => w?.doc.items ?? []

/* ---------- opening ---------- */

const nameOf = (url: string) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || 'PDF').replace(/\.pdf$/i, '') } catch { return 'PDF' } }

/** fetch() won't read files on disk, but the older request can once the person allows it. */
const readLocal = (url: string) => new Promise<Uint8Array>((ok, no) => {
  const x = new XMLHttpRequest()
  x.open('GET', url); x.responseType = 'arraybuffer'
  x.onload = () => (x.response?.byteLength ? ok(new Uint8Array(x.response)) : no(new Error('empty')))
  x.onerror = () => no(new Error('blocked')); x.send()
})

async function openDownload(id: number): Promise<Meta> {
  const [f] = await chrome.downloads.search({ id }), name = f?.filename.split('/').pop() ?? 'the PDF'
  const tries = [() => readLocal('file://' + f.filename.split('/').map(encodeURIComponent).join('/')),
    async () => new Uint8Array(await (await fetch(f.finalUrl || f.url, { credentials: 'include' })).arrayBuffer())]
  for (const t of f ? tries : []) {
    const bytes = await t().catch(() => null)
    if (bytes && isPdf(bytes)) return keepPdf(bytes, name.replace(/\.pdf$/i, ''))
  }
  throw new Error(`Drag “${name}” from your Downloads folder onto this window. Your ink from the website will be added to it.`)
}

async function find(q: URLSearchParams): Promise<Meta> {
  const src = q.get('src'), fresh = q.get('new'), id = q.get('id'), dl = q.get('download'), title = q.get('title'), from = q.get('from')
  if (fresh) {
    const day = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
    const m: Meta = { id: `book:${uid()}`, kind: 'book', title: `Notes, ${day}`, count: 0, updated: Date.now(), paper: fresh as Paper, pages: 1 }
    await putMeta(m)
    return m
  }
  if (dl) return openDownload(+dl)
  if (src?.startsWith('file:')) {
    const bytes = await readLocal(src).catch(() => null)
    if (bytes) return keepPdf(bytes, nameOf(src), { src })
    throw new Error('Chrome keeps files on your Mac private from extensions. Drag the PDF onto this window to open it.')
  }
  if (src) {
    const own = 'Press the site’s own download button instead, then drag the PDF from your Downloads folder onto this window.' + (from ? ' Your ink will be added to it.' : '')
    const res = await fetch(src, { credentials: 'include' }).catch(() => null)
    if (!res) throw new Error(`This PDF couldn’t be fetched. ${own}`)
    if (!res.ok) throw new Error(`The site refused to hand over this PDF (error ${res.status}). ${own}`)
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (!isPdf(bytes)) throw new Error(`The site sent something that isn’t a PDF. ${own}`)
    return keepPdf(bytes, title || nameOf(src), { src: from ? undefined : src, within: q.get('within') ?? undefined })
  }
  if (id) {
    const m = await getMeta(id)
    if (m) return m
    throw new Error('This was deleted from your library.')
  }
  throw new Error('Drag a PDF onto this window to open it.')
}

/* ---------- pages on the desk ---------- */

const seen = new IntersectionObserver(es => {
  for (const e of es) {
    const p = doc.page((e.target as HTMLElement).dataset.sheet!)
    if (e.isIntersecting) void show(p)
    else hide(p)
  }
}, { rootMargin: '900px 0px' })

function elOf(key: string): HTMLElement {
  let el = els.get(key)
  if (!el) {
    el = document.createElement('section')
    el.className = 'sheet'; el.dataset.sheet = key
    els.set(key, el)
  }
  return el
}
const size = (p: Page) => { const s = elOf(p.key).style; s.width = `${p.w * zoom}px`; s.height = `${p.h * zoom}px` }

/** Put the kept pages on the desk in their order. */
function layPages() {
  const keep = new Set(doc.order)
  for (const [k, el] of els) if (!keep.has(k) && el.isConnected) { seen.unobserve(el); hide(doc.page(k)); el.remove() }
  doc.order.forEach((k, i) => {
    const el = elOf(k)
    size(doc.page(k))
    el.setAttribute('aria-label', `Page ${i + 1}`)
    if (stage.children[i] !== el) stage.insertBefore(el, stage.children[i] ?? null)
    seen.observe(el)
  })
  now = Math.min(now, doc.order.length - 1)
  mark()
}

const turns = new Map<string, number>(), drawn = new Map<string, number>()
async function show(p: Page, again = false) {
  const el = elOf(p.key), k = Math.min(zoom * devicePixelRatio, 5000 / Math.max(p.w, p.h))
  if (!again && drawn.get(p.key) === k) return
  const t = (turns.get(p.key) ?? 0) + 1
  turns.set(p.key, t)
  const c = document.createElement('canvas')
  c.width = Math.round(p.w * k); c.height = Math.round(p.h * k)
  await p.paint(c.getContext('2d')!, k)
  if (turns.get(p.key) !== t) return
  el.querySelector('canvas')?.remove(); el.prepend(c); drawn.set(p.key, k)
  el.style.setProperty('--total-scale-factor', String(zoom)); el.style.setProperty('--scale-factor', String(zoom))
  if (p.words && !el.querySelector('.textLayer')) {
    const box = document.createElement('div')
    box.className = 'textLayer'
    el.append(box)
    await p.words(box)
  }
}
function hide(p: Page) { turns.set(p.key, (turns.get(p.key) ?? 0) + 1); drawn.delete(p.key); elOf(p.key).replaceChildren() }

const side = () => (panel?.open && !full() ? SIDE : 0)
/** The zoom at which a page fills the room there is. In slide view that includes its height. */
function fitted(p: Page) {
  const room = document.documentElement.clientWidth - side() - (full() ? 24 : 64)
  if (!slides()) return Math.min(room, 980) / p.w
  return Math.min(room / p.w, (innerHeight - (full() ? 0 : HEAD) - (full() ? 90 : 108)) / p.h)
}
const percent = () => { $('zoom').textContent = `${Math.round(zoom * 100)}%` }
function setZoom(z: number) {
  const el = elOf(doc.order[now]), r = el.getBoundingClientRect(), part = r.height ? (innerHeight / 2 - r.top) / r.height : 0
  zoom = Math.max(0.2, Math.min(5, z))
  for (const k of doc.order) size(doc.page(k))
  if (!slides()) { const n = el.getBoundingClientRect(); scrollBy(0, n.top + n.height * part - innerHeight / 2) }
  for (const k of doc.order) if (elOf(k).firstChild) void show(doc.page(k))
  w?.refresh(); percent()
}
const refit = () => setZoom(fitted(slides() ? doc.page(doc.order[now]) : doc.order.map(k => doc.page(k)).reduce((a, b) => (b.w > a.w ? b : a))))

function scrolledTo(): number {
  let best = 0, near = Infinity
  doc.order.forEach((k, i) => {
    const r = elOf(k).getBoundingClientRect(), d = Math.abs((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2 - innerHeight / 2) + (r.bottom < 0 || r.top > innerHeight ? 1e5 : 0)
    if (d < near) { near = d; best = i }
  })
  return best
}

/** Show which page is current everywhere that says so. */
function mark() {
  const { order } = doc
  order.forEach((k, i) => elOf(k).classList.toggle('now', i === now))
  const n = $<HTMLInputElement>('page')
  if (document.activeElement !== n) n.value = String(now + 1)
  $('total').textContent = `/ ${order.length}`
  $<HTMLButtonElement>('prev').disabled = now === 0; $<HTMLButtonElement>('next').disabled = now === order.length - 1
  // With the bar hidden, the tray takes over the slide buttons.
  w?.setPager(full() ? { n: now + 1, total: order.length } : null)
  panel?.mark()
}

async function go(i: number) {
  i = Math.max(0, Math.min(doc.order.length - 1, i))
  const key = doc.order[i], p = doc.page(key)
  now = i
  if (!slides()) { mark(); elOf(key).scrollIntoView({ block: 'start', behavior: 'instant' }); return }
  const z = custom ? zoom : fitted(p)
  if (z !== zoom) { zoom = z; percent() }
  size(p)
  // Have the slide ready before it appears, so turning never flashes white.
  await show(p)
  if (doc.order[now] !== key) return
  mark(); scrollTo(0, 0); w?.refresh()
  for (const near of [now + 1, now - 1]) { const k = doc.order[near]; if (k) { size(doc.page(k)); void show(doc.page(k)) } }
}

function setView(v: 'scroll' | 'slides') {
  if (!slides()) now = scrolledTo()
  meta.view = v; custom = false
  sayView(); refit(); void go(now); keep()
}
function sayView() {
  document.body.classList.toggle('slides', slides())
  $('view').textContent = slides() ? 'Scroll view' : 'Slide view'
}

/* ---------- removing, moving and adding pages ---------- */

const keep = () => void putMeta({ ...meta, count: w?.doc.size ?? meta.count, updated: Date.now() })
function reorder(next: string[], land?: string) {
  const stay = doc.order[now]
  doc.arrange(next)
  now = Math.max(0, next.indexOf(land ?? stay))
  layPages(); keep(); panel.render(); w.refresh()
  if (slides() || land) void go(now)
}
const many = (n: number) => `${n} ${slides() ? 'slide' : 'page'}${n === 1 ? '' : 's'}`

export const pages = {
  order: () => doc.order, now: () => now, page: (k: string) => doc.page(k), go,
  inkFor: (k: string) => doc.inkFor(items(), k),
  gone: () => doc.removed(),
  remove(keys: string[]) {
    const out = new Set(keys), was = [...doc.order], left = was.filter(k => !out.has(k)), here = was[now]
    if (!left.length) return w.toast('Keep at least one. A PDF can’t be empty.')
    reorder(left, out.has(here) ? (was.slice(now).find(k => !out.has(k)) ?? left[left.length - 1]) : here)
    w.toast(`Removed ${many(was.length - left.length)}.`, { label: 'Undo', run: () => reorder(was, here) }, 8000)
  },
  restore() {
    const back = doc.removed()
    doc.putBack(back); reorder(doc.order, back[0]); w.toast(`Put back ${many(back.length)}.`)
  },
  move(keys: string[], before: number) {
    const { order } = doc, not = (k: string) => !keys.includes(k)
    reorder([...order.slice(0, before).filter(not), ...order.filter(k => keys.includes(k)), ...order.slice(before).filter(not)])
  },
  insert(after: string) {
    const p = doc.page(after), paper = meta.kind === 'book' ? (meta.paper ?? 'ruled') : 'plain'
    const key = `+${paper}-${Math.round(p.w)}x${Math.round(p.h)}-${uid().slice(0, 6)}`, i = doc.order.indexOf(after) + 1
    doc.blankPage(key)
    reorder([...doc.order.slice(0, i), key, ...doc.order.slice(i)], key)
  },
}

/* ---------- saving ---------- */

function give(b: Blob | Uint8Array, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(b instanceof Blob ? b : new Blob([b as BlobPart], { type: 'application/pdf' })); a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
/** The blank page waiting at the end of a notebook isn't worth printing. */
const worth = () => { const o = doc.order; return meta.kind === 'book' && o.length > 1 && !pages.inkFor(o[o.length - 1]).length ? o.slice(0, -1) : o }

const env: Env = {
  kind: 'sheet',
  loadInk: () => loadInk(meta.id),
  saveInk: list => saveInk(meta, list),
  watchInk: cb => kv.watch<SavedInk>(inkKey(meta.id), cb),
  loadPrefs, savePrefs, watchPrefs,
  shows(i) { const k = keyOf(i); return !k || (slides() ? k === doc.order[now] : doc.order.includes(k)) },
  step: d => void go(now + d),
  skip: () => pages.remove([doc.order[now]]),
  exports: [
    { id: 'pdf', label: 'PDF with your ink', hint: 'Only the pages you kept. Text stays selectable' },
    { id: 'inked', label: 'PDF of written pages only', hint: 'Leaves out pages without ink' },
    { id: 'handout', label: 'Handout to print', hint: 'Several to a sheet. Dark slides turn white' },
    { id: 'png', label: 'Picture of this page', hint: 'PNG' },
    { id: 'html', label: 'HTML of every page', hint: 'Opens in any browser. Ink can be switched off' },
    { id: 'backup', label: 'Editable copy of the ink', hint: 'Bring it back from the library' },
  ],
  async export(what) {
    if (what === 'pdf') give(await doc.toPdf(items(), worth()), fileName(meta.title, 'pdf'))
    else if (what === 'inked') {
      const keys = doc.written(items())
      if (!keys.length) throw new Error('No page has ink on it yet.')
      give(await doc.toPdf(items(), keys), fileName(`${meta.title} my notes`, 'pdf'))
    } else if (what === 'handout') give(await handout(doc, items(), worth()), fileName(`${meta.title} handout`, 'pdf'))
    else if (what === 'png') {
      const i = slides() ? now : scrolledTo(), k = doc.order[i]
      give(await blobOf(await doc.picture(items(), k, Math.min(4, 2400 / doc.page(k).w), true)), fileName(`${meta.title} page ${i + 1}`, 'png'))
    } else if (what === 'html') {
      const out: HtmlPage[] = []
      for (const k of worth()) { const p = doc.page(k), scale = Math.min(2, 2000 / p.w); out.push({ base: await doc.picture([], k, scale, false), placed: pages.inkFor(k), scale, width: Math.min(1100, p.w * 1.3) }) }
      give(await html(out, meta.title, meta.src ?? ''), fileName(meta.title, 'html'))
    } else {
      await saveInk(meta, [...items()])
      give(new Blob([JSON.stringify(await backup([meta.id]))], { type: 'application/json' }), fileName(meta.title, 'ink.json'))
    }
    return 'Saved in Downloads.'
  },
  menu: [{ id: 'home', label: 'Library' }, { id: 'notebook', label: 'New notebook' }],
  run: id => { location.href = id === 'home' ? 'home.html' : 'sheet.html?new=ruled' },
  onClose: () => { if (document.fullscreenElement) void document.exitFullscreen(); else { w.setMode('browse'); w.toast('Press P to pick the pen up again.') } },
}

async function bringOver(from: string) {
  const { add, odd, out } = await bring(doc, items(), from)
  if (add.length) w.doc.change([], add)
  keep()
  if (out) { now = 0; layPages(); w.refresh() }
  panel.render()
  const on = new Set(add.map(keyOf)).size, said = [
    add.length && `Added your ink from ${on} slide${on === 1 ? '' : 's'} on the website.`,
    out && `Left out the ${out === 1 ? 'slide' : `${out} slides`} you marked.`,
    odd && (add.length ? `${odd} mark${odd === 1 ? '' : 's'} didn’t line up and stayed there.` : 'Your ink on the website doesn’t line up with this PDF, so it stayed there.'),
  ].filter(Boolean)
  if (said.length) w.toast(said.join(' '), out ? { label: 'Put back', run: () => pages.restore() } : undefined, 8000)
  // Start where the notes start.
  const first = doc.order.findIndex(k => pages.inkFor(k).length)
  if (first > 0 || out) await go(Math.max(0, first))
}

/* ---------- start ---------- */

function say(message: string) { document.body.classList.remove('loading'); $('message').textContent = message; $('message').hidden = false }

async function useFile(f: File) {
  if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) return say('Only PDF files can be opened here.')
  const m = await keepPdf(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.pdf$/i, '')).catch(why => void say(reason(why)))
  if (!m) return
  const from = new URLSearchParams(location.search).get('from')
  location.href = `sheet.html?${new URLSearchParams({ id: m.id, ...(from && { from }) })}`
}
const reason = (e: Error) => /Password/i.test(e.name) ? 'This PDF needs a password. Open it in Preview, save a copy without one, and drag the copy here.'
  : /InvalidPDF|FormatError/i.test(e.name) ? 'That file is damaged or isn’t really a PDF.' : e.message
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() })
addEventListener('drop', e => { const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); void useFile(f) } })

async function main() {
  const q = new URLSearchParams(location.search), from = q.get('from')
  try {
    meta = await find(q)
    doc = await Doc.open(meta)
  } catch (e) { return say(reason(e as Error)) }
  document.body.classList.remove('loading')
  history.replaceState(null, '', `?id=${encodeURIComponent(meta.id)}`)

  const title = $<HTMLInputElement>('title')
  title.value = document.title = meta.title; title.hidden = false
  title.addEventListener('change', () => { meta.title = title.value.trim() || meta.title; title.value = document.title = meta.title; keep() })
  title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur() })

  sayView()
  zoom = fitted(doc.page(doc.order[0]))
  w = new Writer(env)
  panel = new Panel(pages, $('panel'))
  const room = () => { document.body.classList.toggle('paneled', side() > 0); w.inset(full() ? 0 : HEAD, side()) }
  layPages()
  await w.start()
  room(); percent(); $('controls').hidden = $('tools').hidden = false
  w.showBar(true); w.setMode('draw'); panel.render()
  if (slides()) await go(0)
  const lighten = () => { if (meta.paper === 'black' && luminance(w.color ?? '#ffffff') < 0.35) w.setColor('#ffffff') }
  lighten()
  if (from && meta.kind === 'pdf') await bringOver(from)

  w.onChange(() => {
    // Writing on the last page of a notebook brings out a fresh one.
    if (meta.kind === 'book' && pages.inkFor(doc.order[doc.order.length - 1]).length) {
      const n = doc.originals().length + 1
      doc.bookPage(n)
      reorder([...doc.order, String(n)])
    }
    panel.inked()
  })
  if (meta.kind === 'book') {
    const pick = $<HTMLSelectElement>('paper')
    pick.replaceChildren(...PAPERS.map(p => new Option(p.label, p.id, false, p.id === meta.paper)))
    $('paperbox').hidden = false
    pick.addEventListener('change', () => {
      meta.paper = pick.value as Paper; keep()
      for (const k of doc.order) if (elOf(k).firstChild) void show(doc.page(k), true)
      panel.render(true); lighten(); pick.blur()
    })
  }

  addEventListener('scroll', () => { if (!slides()) { const i = scrolledTo(); if (i !== now) { now = i; mark() } } }, { passive: true })
  const zoomBy = (k: number) => { custom = true; setZoom(zoom * k) }
  $('in').onclick = () => zoomBy(1.2); $('out').onclick = () => zoomBy(1 / 1.2)
  $('zoom').onclick = () => { custom = false; refit() }
  $('prev').onclick = () => void go(now - 1); $('next').onclick = () => void go(now + 1)
  $('view').onclick = () => setView(slides() ? 'scroll' : 'slides')
  $('present').onclick = () => { if (!slides()) setView('slides'); void document.documentElement.requestFullscreen() }
  $('drop').onclick = () => pages.remove([doc.order[now]])
  $('pages').onclick = () => { panel.toggle(); $('pages').setAttribute('aria-expanded', String(panel.open)); room(); if (!custom) refit(); w.relayout() }
  const num = $<HTMLInputElement>('page')
  num.onchange = () => { const n = parseInt(num.value); if (n) void go(n - 1); num.blur(); mark() }
  num.onkeydown = e => { if (e.key === 'Enter') num.blur() }
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('full', !!document.fullscreenElement)
    room(); mark(); custom = false; refit()
  })
  let sizing = 0
  addEventListener('resize', () => { clearTimeout(sizing); sizing = window.setTimeout(() => { if (slides() && !custom) refit() }, 120) })

  addEventListener('keydown', e => {
    const t = e.composedPath()[0]
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); if (!panel.open) $('pages').click(); return panel.find() }
    if (e.metaKey || e.ctrlKey || e.altKey || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return
    if (w.mode === 'browse' && e.key.toLowerCase() === 'p') return w.setMode('draw')
    if (panel.has(t)) return
    if (e.key.toLowerCase() === 'x') return pages.remove([doc.order[now]])
    const step = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1, ...(slides() && { ArrowDown: 1, ArrowUp: -1, ' ': e.shiftKey ? -1 : 1 }) }[e.key]
    if (step && !(e.key === ' ' && t instanceof HTMLButtonElement)) { e.preventDefault(); void go(now + step) }
    else if (e.key === 'Home') { e.preventDefault(); void go(0) } else if (e.key === 'End') { e.preventDefault(); void go(doc.order.length - 1) }
  })
}
if (!inExtension) document.documentElement.classList.add('mac')
void main()
