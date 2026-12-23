import { elementsAt, find, graphicAt, OURS, pathTo } from '../core/anchor'
import { unpack } from '../core/dark'
import { innerDoc, rectOf, reportOf, setReport } from '../core/frames'
import { setFaces } from '../core/paint'
import type { Item, SavedInk } from '../core/types'
import { Writer, type Env } from '../core/writer'
import { kv } from '../platform/kv'
import { backup, dated, fileName, getMeta, goesOn, inkKey, lessonId, loadInk, loadPrefs, pageId, saveInk, savePrefs, watchPrefs, type Meta } from '../platform/library'
import { copyView, savePage } from './capture'
import type { FromFrame, ToFrame } from './frame'
import { hand } from './hand'
import { ask, type State, type ToPage } from './messages'
import { Pager, type Slide } from './pager'
import { copyReport } from './report'

declare global { interface Window { __screenWriter?: Writer } }

setFaces(async face => (await ask<string[]>({ type: 'face', face })).map(s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer))

/* ---------- which page, which lesson ---------- */

/** What a viewer in another site's frame says about itself. */
interface Framed { slide: Slide | null; where: string; download: string | null }
let framed: Framed | null = null
const pager = new Pager()

const big = (f: Element) => { const r = f.getBoundingClientRect(); return r.width * r.height > innerWidth * innerHeight * 0.3 && r.width > 400 }

/** The frame that fills most of the page, as a course player's lesson does. Only frames we can read count. */
function lessonFrame(): HTMLIFrameElement | null {
  for (const f of document.querySelectorAll('iframe')) if (big(f)) {
    const d = innerDoc(f)
    if (d && /^https?:/.test(d.location.href) && d.location.href !== location.href) return f
  }
  return null
}
const SECRET = /token|sig|expires|auth|session|key|policy/i
function whereIs(d: Document) {
  const u = new URL(pageId(d.location.href))
  for (const k of [...u.searchParams.keys()]) if (SECRET.test(k)) u.searchParams.delete(k)
  return (u.origin === location.origin ? '' : u.origin) + u.pathname + u.search
}
/** The address ink is filed under: the page, or one lesson of a course that keeps them all at one address. */
function place(): { id: string; frame: HTMLIFrameElement | null } {
  const page = pageId(location.href), frame = lessonFrame(), d = frame && innerDoc(frame)
  if (d) return { id: lessonId(page, whereIs(d)), frame }
  return { id: framed?.slide ? lessonId(page, framed.where) : page, frame: null }
}

/** A lesson's own name, which players show in their list of lessons, and the course it is part of. */
function naming(): { title: string; within?: string } {
  const page = document.title || location.hostname || 'Page'
  if (!id.includes('#~')) return { title: page }
  const on = document.querySelector('.courseSubItem.selected .title, [aria-current=true], [aria-current=page], [aria-current=step]')
  const text = on?.textContent?.replace(/\s+/g, ' ').trim()
  return text && text.length < 140 && text !== page ? { title: text, within: page.replace(/ - Course$/, '') } : { title: page }
}

let id = place().id
/** What was filed under this address when it was opened. */
let before = new Set<string>()
/**
 * A new chat is given its own address only when its first answer is on the way,
 * and what is on the page stays there. So does the ink on it, then. It takes a
 * while to be certain, because another page may be slow to arrive.
 */
async function stays(w: Writer): Promise<boolean> {
  const held = new Set(w.onWords().map(i => i.id)), ours = (l: readonly Item[]) => l.filter(i => held.has(i.id)).length
  if (!held.size) return false
  for (let to = place().id, since = performance.now(), seen = since; ; ) {
    await new Promise(r => setTimeout(r, 80))
    const now = performance.now(), at = place().id, on = ours(w.onWords())
    if (at !== to) { if (at !== id && !goesOn(id, at)) return false; to = at; since = now }
    if (on && on >= ours(w.doc.items) / 2) seen = now
    else if (now - seen > 500) return false
    if (now - since > 2500 && seen === now) return true
  }
}
/** File the ink under the page's new address. At the old one its words will never be seen again, so only what was there before is left. */
async function goAlong(w: Writer) {
  const old = id, was = before, to = place().id
  if (to === old) return
  const on = new Set(w.onWords().map(i => i.id)), take = w.doc.items.filter(i => !was.has(i.id) || on.has(i.id)).map(i => i.id)
  id = to; named = naming(); looks = 0; listen()
  await loadSkip(); await w.carry(take)
  const left = !w.doc.unsaved && (await loadInk(old))
  if (left) await saveInk({ id: old, kind: 'web', title: left.title }, left.items.filter(i => was.has(i.id)))
}
/**
 * The name to file ink under. Remembered rather than read when saving, because
 * a player's list moves on to the next lesson before the lesson itself does.
 */
let named: { title: string; within?: string } = { title: document.title }, looks = 0
function learnName() {
  if (!id.includes('#~')) named = naming()
  else if (!named.within && looks < 20) { looks++; named = naming() }
}
/** Slides to leave out of the PDF, for the lesson on show. */
let skip = new Set<number>()
const loadSkip = async () => { skip = new Set((await getMeta(id))?.skip ?? []) }
const showPager = (w: Writer, s: Slide | null) => w.setPager(s && { n: s.n, total: s.total, skipped: skip.has(s.n) })
const meta = (): Omit<Meta, 'count' | 'updated'> => ({ id, kind: 'web', ...named, ...(skip.size && { skip: [...skip].sort((a, b) => a - b) }) })

/* ---------- surroundings for the ink ---------- */

/** Chrome cuts off every open tab's copy when the extension is updated. That is expected, so it isn't reported. */
const fail = (e: unknown) => { if (chrome.runtime?.id) console.warn('Screen Writer:', e) }
let heard: (s: SavedInk | undefined) => void = () => {}, stop = () => {}
const listen = () => { stop(); stop = kv.watch<SavedInk>(inkKey(id), s => heard(s)) }
const slidesOnly = (w: Writer) => w.slide !== null
const frames = () => [...document.querySelectorAll('iframe')]
const toFrame = (f: Element | undefined, m: ToFrame) => { (f as HTMLIFrameElement | undefined)?.contentWindow?.postMessage(m, '*') }

const env: Env = {
  kind: 'web',
  async loadInk() { const ink = await loadInk(id); before = new Set(ink?.items.map(i => i.id)); return ink },
  saveInk: items => saveInk(meta(), items),
  watchInk(cb) { heard = cb; listen(); return () => stop() },
  loadPrefs, savePrefs, watchPrefs, ...hand(),
  exports: [
    { id: 'deck', label: 'Download PDF with my ink', when: slidesOnly, hint: w => skip.size ? `Without the ${skip.size === 1 ? 'slide' : `${skip.size} slides`} you left out, of ${w.pager?.total}` : 'Press X on a slide first to leave it out' },
    { id: 'mine', label: 'Download only slides I wrote on', when: slidesOnly },
    { id: 'edit', label: 'Open as a PDF to edit', hint: 'Remove, restore, reorder or add slides', when: slidesOnly },
    { id: 'view', label: 'Picture of this screen', hint: 'PNG' },
    { id: 'copy', label: 'Copy picture of this screen' },
    { id: 'png', label: 'Picture of the whole page', hint: 'PNG' },
    { id: 'pdf', label: 'PDF of the whole page', hint: 'A4 pages, ready to print', when: w => !slidesOnly(w) },
    { id: 'html', label: 'HTML of the whole page', hint: 'Opens in any browser. Ink can be switched off', when: w => !slidesOnly(w) },
    { id: 'backup', label: 'Editable copy of the ink', hint: 'Bring it back from the library' },
  ],
  async export(what, w) {
    const { title, within } = named
    switch (what) {
      case 'deck': case 'mine': case 'edit': {
        const url = pager.download ?? framed?.download
        if (!url) throw new Error('This site has no download link here. If you have the PDF, drag it into the library to write on it.')
        await saveInk(meta(), [...w.doc.items])
        if (what === 'edit') { await ask({ type: 'openPdf', url, from: id, title, within }); return 'Opening your slides in a new tab.' }
        const n = await ask<number>({ type: 'savePdf', url, from: id, title, within, only: what === 'mine' })
        return `Saved ${n} slide${n === 1 ? '' : 's'} in Downloads. The PDF is in your library too.`
      }
      case 'view':
        await w.clean(false, () => ask({ type: 'view', file: fileName(w.slide ? `${title} slide ${w.slide}` : title, 'png') }))
        return 'Saved a picture in Downloads.'
      case 'copy': return copyView(w)
      case 'backup':
        if (!w.doc.size) throw new Error('There is no ink on this page yet.')
        await saveInk(meta(), [...w.doc.items])
        await ask({ type: 'text', file: fileName(dated(title), 'ink.json'), text: JSON.stringify(await backup([id])), mime: 'application/json' })
        return 'Saved an editable copy in Downloads.'
      default: return savePage(w, what as 'png' | 'pdf' | 'html')
    }
  },
  menu: [
    { id: 'home', label: 'Library' }, { id: 'notebook', label: 'New notebook' }, { id: 'pdf', label: 'Open a PDF' },
    { id: 'report', label: 'Ink not staying put?', hint: 'Copies how this page is built, not its words', when: w => w.doc.size > 0 },
  ],
  run(what, w) {
    if (what === 'report') void copyReport(w).then(m => w.toast(m), e => w.toast(e.message))
    else void ask({ type: 'open', what: what as 'home' | 'notebook' | 'pdf' }).catch(fail)
  },
  skip() {
    const w = window.__screenWriter!, n = w.slide
    if (!n) return
    if (!skip.delete(n)) skip.add(n)
    void saveInk(meta(), [...w.doc.items]).catch(fail)
    showPager(w, w.pager)
    const flip = { label: 'Undo', run: () => { if (w.slide === n) env.skip!(); else { if (!skip.delete(n)) skip.add(n); void saveInk(meta(), [...w.doc.items]).catch(fail) } } }
    w.toast(skip.has(n) ? `Slide ${n} will be left out of your PDF.` : `Slide ${n} is back in your PDF.`, flip, 4000)
  },
  step(d) { if (!pager.step(d)) toFrame(frames().find(f => reportOf(f)?.art), { screenWriter: 'turn', d }) },
  wheel(e) {
    const f = elementsAt(e.clientX, e.clientY)[0]
    if (!f || !reportOf(f)) return false
    const r = f.getBoundingClientRect(), k = e.deltaMode === 1 ? 16 : 1
    toFrame(f, { screenWriter: 'roll', x: e.clientX - r.x, y: e.clientY - r.y, dx: e.deltaX * k, dy: e.deltaY * k })
    return true
  },
  watchFor: (f, parts) => toFrame(f, { screenWriter: 'tray', parts }),
  rough: () => void ask({ type: 'rough' }).catch(fail),
  elsewhere: () => !!(window as { __rough?: { listening: boolean } }).__rough?.listening,
  onMode: mode => void ask({ type: 'mode', mode }).catch(fail),
  onClose: () => void ask({ type: 'close' }).catch(fail),
}

/**
 * Ink from before lessons were told apart was filed under the whole course and
 * stuck to the frame. Give it to the slide on show, measured against that slide.
 */
async function adopt(w: Writer, frame: HTMLIFrameElement | null, slide: number): Promise<boolean> {
  const page = pageId(location.href)
  if (id === page || !frame) return true
  const old = await loadInk(page), stuck = old?.items.filter(i => i.anchor && find(i.anchor.path) === frame) ?? []
  if (!old || !stuck.length) return true
  const f = rectOf(frame), art = graphicAt(f.x + f.w / 2, f.y + Math.min(f.h, innerHeight) * 0.4, true)
  if (!art) return false // the slide isn't drawn yet; try again
  const r = rectOf(art), path = pathTo(art)
  w.doc.amend(stuck.map(i => ({ ...i, slide, anchor: { path, x: i.anchor!.x + r.x - f.x, y: i.anchor!.y + r.y - f.y, w: r.w, h: r.h } })))
  await saveInk({ id: page, kind: 'web', title: old.title }, old.items.filter(i => !stuck.includes(i)))
  return true
}

/** Clear away what a cut-off copy of Screen Writer left on this page. */
function takeOver() {
  document.dispatchEvent(new Event(NEWER)) // copies from 1.2.1 on leave by themselves
  // Older ones can't, so put their pen down and hide them.
  const old = [...document.querySelectorAll<HTMLElement>(`[${OURS}]:not([${OURS}=rough])`)]
  const pad = old.map(h => h.shadowRoot?.querySelector('.surface')).find(p => !!p)
  for (let i = 0; i < 4 && pad?.classList.contains('on'); i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
  for (const h of old) h.style.setProperty('display', 'none', 'important')
}
const NEWER = 'screen-writer-new'

async function main() {
  if (window.__screenWriter || !document.documentElement || !/html/.test(document.contentType)) return
  takeOver()
  const w = (window.__screenWriter = new Writer(env))
  /** What to undo when Chrome cuts this copy off. The new version puts a working one in its place. */
  let ends: (() => void)[] | null = []
  const leave = () => {
    if (!ends || chrome.runtime?.id) return
    const all = ends; ends = null
    for (const f of all) try { f() } catch { /* Chrome took it away already */ }
    w.destroy()
  }
  const hear = (t: EventTarget, type: string, f: (e: never) => void) => { t.addEventListener(type, f as EventListener); ends!.push(() => t.removeEventListener(type, f as EventListener)) }
  const every = (ms: number, f: () => void) => { const t = setInterval(f, ms); ends!.push(() => clearInterval(t)) }
  every(500, leave); hear(document, 'visibilitychange', leave); hear(document, NEWER, leave)
  const apply = (s: State) => { w.showBar(s.on); if (s.on) w.setMode(s.mode) }
  const askFrames = () => void ask({ type: 'askFrames' }).catch(() => {})

  let busy = true, greeted = '', adopted = false
  /** Keep up with the page: a new address, another lesson, another slide. */
  const follow = async () => {
    if (busy || document.hidden) return
    if (framed && !frames().some(big)) framed = null
    let at = place()
    if (at.id !== id) {
      busy = true
      try {
        // Save under the old address before switching to the new one.
        void w.flush()
        const same = goesOn(id, at.id) && (await stays(w))
        at = place()
        if (same) await goAlong(w)
        else {
          w.setPager(null); w.setSlide(null)
          id = at.id; named = naming(); looks = 0; listen()
          await loadSkip(); await w.reload()
        }
      } finally { busy = false }
      setTimeout(askFrames, 1500)
    }
    learnName()
    const s = pager.read() ?? framed?.slide ?? null
    w.setSlide(s?.n ?? null); showPager(w, s)
    if (s && !adopted) { busy = true; try { adopted = await adopt(w, at.frame, s.n) } finally { busy = false } }
    if (s && greeted !== id && w.mode === 'draw') {
      if (!greeted) w.toast(`Found ${s.total} slides. Each keeps its own ink. Turn them with ← and →.`, undefined, 6000)
      greeted = id
    }
  }

  /** The light and dark of each frame's slide, as last heard. */
  const shown = new WeakMap<Element, unknown>()
  hear(window, 'message', (e: MessageEvent) => {
    const m = e.data as FromFrame | { screenWriter: 'near' }
    if (m?.screenWriter === 'near') return w.approach()
    if (m?.screenWriter !== 'frame' || !m.scroll) return
    // The page could forge this, so take numbers only, and only from a frame that is really here.
    const f = frames().find(x => x.contentWindow === e.source), num = (v: unknown) => (Number.isFinite(v) ? (v as number) : 0)
    if (!f) return
    const fresh = shown.get(f) !== m.tones
    shown.set(f, m.tones)
    setReport(f, { art: m.art && { x: num(m.art.x), y: num(m.art.y), w: num(m.art.w), h: num(m.art.h) }, tones: unpack(m.tones), scroll: { x: num(m.scroll.x), y: num(m.scroll.y) } })
    if (fresh) w.glance()
  })
  chrome.runtime.onMessage.addListener((m: ToPage, _s, reply) => {
    if (m.type === 'state') { apply(m.state); reply(true) }
    else if (m.type === 'slide') { framed = m; follow().catch(fail); reply(true) }
    else if (m.type === 'downloaded') w.toast(`Downloaded ${m.name.length > 44 ? m.name.slice(0, 42) + '…' : m.name}`, {
      label: 'Write on it',
      run: () => { void w.flush(); void ask({ type: 'openDownload', id: m.id, from: w.slide === null ? null : id }).catch(e => w.toast(e.message)) },
    }, 20000)
  })
  id = place().id; named = naming()
  await loadSkip()
  await w.start()
  busy = false
  await follow()
  apply(await ask<State>({ type: 'hello' }))
  if (!ends) return // cut off while starting up
  askFrames()
  // Frames often arrive after the page. Asking twice is harmless.
  for (const ms of [1500, 5000]) setTimeout(askFrames, ms)
  let soon = 0
  const fresh = new MutationObserver(l => {
    if (soon || !l.some(r => [...r.addedNodes].some(n => n instanceof Element && (n.localName === 'iframe' || n.querySelector('iframe'))))) return
    soon = window.setTimeout(() => { soon = 0; askFrames() }, 1200)
  })
  fresh.observe(document.documentElement, { childList: true, subtree: true })
  ends.push(() => { fresh.disconnect(); clearTimeout(soon) })
  every(150, () => void follow().catch(fail))
}
void main().catch(fail)
