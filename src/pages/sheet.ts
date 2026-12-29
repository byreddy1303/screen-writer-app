import { Writer, uid, type Env } from '../core/writer'
import { luminance } from '../core/paint'
import { HOUSE } from '../core/frames'
import { I, type Icon } from '../app/icons'
import { hand } from '../app/hand'
import { dress, dressPlainly, h, iconButton, menu, tell, type Choice } from '../app/ui'
import { drawAcross, enliven, foldPicture, petals, unroll } from '../app/flourish'
import { coverOf } from '../app/store'
import { keepTo } from '../core/woven'
import { EDGE_OF, groundSvg } from '../core/cloth'
import type { Item, SavedInk } from '../core/types'
import { blobOf, html, type HtmlPage, judge } from '../export/compose'
import { inExtension, kv } from '../platform/kv'
import { files } from '../platform/kv'
import { backup, dated, fileName, getMeta, inkKey, loadInk, loadPrefs, putMeta, saveInk, savePrefs, watchPrefs, type Added, type Meta, type Paper } from '../platform/library'
import { markPlaces, placesOf } from './found'
import { bring, Doc, handout, isNotes, isPdf, keepPdf, keyOf, type Page } from './document'
import { choosePages } from './choose'
import { Easel } from './easel'
import { Eyes } from './eyes'
import { pickedWords } from './picked'
import { Panel } from './panel'
import { drawPaper, isDark, PAPERS } from './paper'
import { amend, copyIn, copyOut, EMPTY, SLIDE, turned, type Card } from '../notes/graph'
import type { Desk, Reader } from '../notes/desk'
import type { DeskBar } from '../notes/bar'
import type { Which } from '../notes/recall'
import { onOwnPage, summon } from '../rough/summon'

/** True in the Mac app, where this page sits in a tab. Set when the app is built. */
declare const APP: boolean

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const stage = $('stage')
let doc: Doc, meta: Meta, w: Writer, panel: Panel, zoom = 1, now = 0, custom = false
const els = new Map<string, HTMLElement>()
const HEAD = 46, SIDE = 196
const slides = () => meta.view === 'slides'
const full = () => document.body.classList.contains('full')
const items = () => w?.doc.items ?? []
/** The page being read, by its key, since its place in the order can change. */
let here = ''
/** A long scroll can have pages in it shrunk to a strip with their name on. */
const strip = (k: string) => !!meta.small?.includes(k) && (!slides() || isNotes(k))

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

/* ---------- notes beside the page ---------- */

const beside = $('beside'), stack = beside.firstElementChild as HTMLElement
let desk: Desk | null = null, bar: DeskBar | null = null, opening: Promise<Desk> | null = null
/**
 * How much of the window the notes take, how large they are shown (1 is a
 * blank one as wide as the pane), whether each slide's notes choose that for
 * themselves, and whether the notes have the window to themselves.
 */
let part = 0.5, mag = 1, auto = true, /** The note slide that was asked to be shown top to bottom. */ whole = '', alone = false
const paired = () => document.body.classList.contains('pair')
/** What lies on the desk itself. With notes open beside it, their slides are over there instead. */
const laid = () => (paired() ? doc.slides() : doc.order)
const wide = () => Math.round(alone ? innerWidth - side() : Math.max(320, Math.min(innerWidth - side() - 220, (innerWidth - side()) * part)))
/** What is beside a note slide in its pane: the margins, and the bar it is scrolled by. With a hair less, it could be scrolled sideways too. */
const EDGES = 46
const zoomOf = (k: string) => (isNotes(k) && paired() ? (mag * (wide() - EDGES)) / doc.page(k).own.w : zoom)

const reader: Reader = {
  get doc() { return doc }, get meta() { return meta }, get w() { return w },
  items: () => items(), slide: () => doc.slideOf(doc.order[now]), now: () => doc.order[now], el: k => elOf(k), zoomOf, paired, pair: on => void pair(on), keep: () => keep(), stale: () => { panel?.inked(); runOn() },
  go: k => goto(k), unsaved: is => { if (is) tell('unsaved', true); else if (!w.doc.unsaved) tell('unsaved', false) },
  sized(k) {
    // A page of paper only grows longer, and its paper with it.
    if (!isNotes(k)) { repaint(k); w?.relayout(); return }
    // It may have grown to the left or upwards. Whatever is on it should stay where it is in the window.
    const mark = elOf(k).querySelector('.origin'), at = mark?.getBoundingClientRect(), was = elOf(k).style.width
    size(doc.page(k))
    // Notes that spread sideways stay in sight as a whole, as long as they can be read. Not while the pen is out, nor for what was written with it before.
    const p = doc.page(k), to = Math.max(0.6, p.own.w / p.w)
    if (auto && paired() && w?.mode === 'browse' && !desk?.hauling && elOf(k).style.width !== was && (to < mag - 0.01 || (to > mag + 0.01 && whole !== k))) { mag = Math.min(1, to); zoomPane() }
    if (mark && at) stay(mark, at)
    w?.relayout()
  },
  laid() { now = Math.max(0, doc.order.indexOf(here)); layPages(); sync(); panel.render(); w.refresh() },
}
/** The notes are only loaded once something needs them. Typing on the pages themselves is part of them. */
const notes = () => (opening ??= Promise.all([import('../notes/desk'), import('../notes/bar')]).then(([{ Desk }, { DeskBar }]) => {
  desk = new Desk(reader); for (const k of drawn.keys()) layTyping(k)
  bar = new DeskBar(desk, {
    ready: () => void readyMade(), recall: () => void import('../notes/recall').then(m => m.recall(desk!, bar!)), wall: () => void import('../notes/wall').then(m => m.wall(desk!, bar!)), make: () => makePdf(),
    alone: on => { alone = on; if (!paired()) void pair(true); else fitPair() }, isAlone: () => alone, close: () => void pair(false), pager: () => doc.nameOf(doc.order[now]),
    zoomed: () => `${Math.round(zoomOf(sized()) * (doc.page(sized()).own.w / 800) * 100)}%`,
    zoom(k) {
      const key = sized(), p = doc.page(key)
      if (!paired()) { if (k === 'fit' || k === 'all') { custom = false; refit() } else { custom = true; setZoom(zoom * k) } return }
      auto = k === 'fit' || k === 'all'; whole = k === 'all' ? key : ''
      if (k === 'fit') mag = p.own.w / p.w
      else if (k === 'all') { const z = Math.min((wide() - EDGES) / p.w, (innerHeight - beside.getBoundingClientRect().top - 78) / p.h); mag = z / ((wide() - EDGES) / p.own.w) } else mag = Math.max(0.15, Math.min(6, mag * k))
      zoomPane()
      if (k === 'all' || k === 'fit') elOf(key).scrollIntoView({ block: 'start', inline: 'center', behavior: 'instant' })
    },
  })
  return desk
}))
/** What the buttons for size are about: with notes open beside a page, always the notes. */
const sized = () => { const k = desk!.target(); return paired() && !isNotes(k) ? desk!.notesOf(doc.slideOf(k))[0] : k }
/** The notes are shown at another size: keep hold of the point given, or the middle. */
function zoomPane(at?: { x: number; y: number }) {
  const r = beside.getBoundingClientRect(), { x, y } = at ?? { x: r.left + r.width / 2, y: r.top + r.height / 2 }, all = [...stack.querySelectorAll<HTMLElement>('.noted')]
  // The slide that point is on, or else the one nearest to it.
  const far = (e: Element) => { const q = e.getBoundingClientRect(); return q.height ? Math.max(q.top - y, y - q.bottom, 0) : Infinity }, el = all.reduce((a, b) => (far(b) < far(a) ? b : a), elOf(sized())), was = el.getBoundingClientRect()
  relax(stack)
  for (const e of all) size(doc.page(e.dataset.own!))
  const now = el.getBoundingClientRect()
  if (was.width && was.height) beside.scrollBy({ left: now.left + (now.width * (x - was.left)) / was.width - x, top: now.top + (now.height * (y - was.top)) / was.height - y, behavior: 'instant' })
  w.relayout(); bar?.look()
}

/* ---------- staying put ---------- */

/** Empty space round the pages, there only so that they can be scrolled far enough for something to stay where it is. */
interface Slack { l: number; t: number; r: number; b: number }
const slack = new Map<HTMLElement, Slack>()
const relax = (box: HTMLElement, s: Slack = { l: 0, t: 0, r: 0, b: 0 }) => { slack.set(box, s); box.style.borderWidth = `${s.t}px ${s.r}px ${s.b}px ${s.l}px` }
/** A page has grown to the left or upwards, or is held in the middle and has grown at all. This, which was there in the window, is to be there again. */
function stay(mark: Element, at: DOMRect) {
  const pane = beside.contains(mark), box = pane ? stack : stage, on = pane ? beside : document.scrollingElement!, off = () => { const n = mark.getBoundingClientRect(); return [n.left - at.left, n.top - at.top] }, there = ([x, y]: number[]) => Math.abs(x) < 0.4 && Math.abs(y) < 0.4
  for (let i = 0; i < 12; i++) {
    let by = off()
    if (there(by)) return
    on.scrollBy({ left: by[0], top: by[1], behavior: 'instant' })
    if (there((by = off()))) return
    // It can't be scrolled that far yet. What stands in the middle goes only half as far as it is given room, so it takes a few turns.
    const s = slack.get(box) ?? { l: 0, t: 0, r: 0, b: 0 }
    relax(box, { l: s.l + Math.max(0, -by[0]), r: s.r + Math.max(0, by[0]), t: s.t + Math.max(0, -by[1]), b: s.b + Math.max(0, by[1]) })
  }
}
/** That space goes again as soon as it can without anything moving. */
let trimming = 0
function trim(box: HTMLElement, on: Element) {
  clearTimeout(trimming)
  const s = slack.get(box)
  if (!s || (!s.b && !s.r)) return
  trimming = window.setTimeout(() => {
    const s = slack.get(box)!, b = Math.min(s.b, Math.max(0, on.scrollTop - (on.scrollHeight - s.b - on.clientHeight))), r = on.scrollWidth - s.r > on.clientWidth ? Math.min(s.r, Math.max(0, on.scrollLeft - (on.scrollWidth - s.r - on.clientWidth))) : s.r
    if (w?.penDown || (b >= s.b && r >= s.r)) return
    // While the bars come and go it may be scrolled back a little by itself, so it is set right again, or else left as it was.
    const at = { left: on.scrollLeft, top: on.scrollTop, behavior: 'instant' as const }, there = () => { on.scrollTo(at); return Math.abs(on.scrollLeft - at.left) < 0.6 && Math.abs(on.scrollTop - at.top) < 0.6 }
    relax(box, { ...s, b, r }); if (!there()) { relax(box, s); there() }
  }, 250)
}

/** What is typed on a page of paper lies between the paper and the ink. */
function layTyping(k: string) {
  if (!desk || !doc.typable(k) || strip(k)) return
  const el = elOf(k)
  let on = el.querySelector<HTMLElement>(':scope > .typed')
  if (!on) el.append((on = h('div', { class: 'noted typed', 'data-own': k })))
  desk.mount(k, on)
}
/** Begin typing on the page on show, under what is there already. */
async function typeHere() {
  const d = await notes(), k = doc.order[now]
  if (!doc.typable(k) || strip(k)) return
  await show(doc.page(k)); layTyping(k); d.add('free', k, null)
}
/** The bar over the notes is there for a white slide, and on a page of paper while the pen is down. */
const barShown = () => { const k = doc.order[now]; document.body.classList.toggle('onnotes', !paired() && isNotes(k)); $('notebar')?.toggleAttribute('hidden', !paired() && !isNotes(k) && !(doc.typable(k) && !strip(k) && w.mode === 'browse')); $('type').hidden = !doc.typable(k) }

/** Open the notes beside the page, or put them away. */
async function pair(on: boolean, quiet = false) {
  if (on === paired()) return
  const d = await notes()
  d.done(); if (!slides()) now = scrolledTo()
  now = doc.order.indexOf(doc.slideOf(doc.order[now]))
  const was = slides() ? undefined : elOf(doc.order[now]).getBoundingClientRect()
  document.body.classList.toggle('pair', on); beside.hidden = $('split').hidden = !on
  if (!on) { alone = false; for (const el of stack.querySelectorAll<HTMLElement>('.noted')) { hide(doc.page(el.dataset.own!)); el.remove() } stack.replaceChildren(); d.prune(doc.order[now]) }
  $('notes').setAttribute('aria-pressed', String(on))
  meta.beside = on || undefined
  layPages(); fitPair(was)
  // Beside its notes a slide is shown from the top, unless it was made larger to look at a part of it. Put away, they leave it where it is.
  if (!slides()) { if (on && !custom) elOf(doc.order[now]).scrollIntoView({ block: 'start', behavior: 'instant' }); else held = { key: doc.order[now], y: scrollY } }
  if (!on || quiet) return
  // Typing should work at once, so the pen is put down.
  if (w.mode === 'draw') w.setMode('browse')
  // What comes next goes on the white slide, even if the page itself was being typed on.
  d.pick(null); d.pick(d.target())
  $('notebar').animate([{ opacity: 0, translate: '24px 0' }, { opacity: 1, translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' })
  stack.animate([{ opacity: 0, translate: '40px 0' }, { opacity: 1, translate: '0 0' }], { duration: 280, easing: 'cubic-bezier(.2,.7,.2,1)' })
}
/** The tray keeps clear of the bar at the top, the list of pages, and the buttons at the side of the page. */
const RAIL = 50, clearings = () => { w?.inset(full() ? 0 : HEAD, side(), full() ? 0 : RAIL + (paired() ? wide() : 0)); makeWay() }
/** Slides are laid out in what the tray leaves free. Standing at a side it would hide that side of all of them; at the foot, only of one shown by itself. */
let way = { top: 0, bottom: 0, left: 0, right: 0 }
function makeWay() {
  const at = w && !full() ? w.bar.place : null, next = { top: 0, bottom: 0, left: 0, right: 0, ...(at && ((slides() && !paired()) || /left|right/.test(at.edge)) && { [at.edge]: at.deep }) }
  if (Object.entries(next).every(([k, v]) => way[k as keyof typeof way] === v)) return
  way = next
  for (const [k, v] of Object.entries(way)) if (k !== 'bottom') document.body.style.setProperty(`--tray-${k}`, `${v}px`)
  if (!custom && els.get(doc.order[now])?.parentElement === stage) refit()
}
/** Share the window out again. */
function fitPair(was?: DOMRect) {
  clearings()
  document.body.style.setProperty('--pane', paired() ? `${wide()}px` : '0px'); document.body.classList.toggle('alone', paired() && alone)
  if (!custom) refit(was); else setZoom(zoom, resting(was), was)
  sync(); w?.relayout(); barShown(); bar?.look()
}
/** Put the white slides of the page being read in the pane beside it. */
function sync() {
  if (!paired() || !desk) return
  // The pages may still be rolling on when the pen comes down on the notes. They are changed once it is up again.
  if (w?.penDown) { clearTimeout(syncing); syncing = window.setTimeout(sync, 120); return }
  const slide = doc.slideOf(doc.order[now]), want = desk.notesOf(slide), d = desk, fresh: string[] = []
  for (const leaf of [...stack.querySelectorAll<HTMLElement>('.leaf')]) if (!want.includes(leaf.dataset.key!)) { const k = leaf.dataset.key!; hide(doc.page(k)); elOf(k).remove(); leaf.remove() }
  want.forEach((k, i) => {
    let leaf = stack.querySelector<HTMLElement>(`.leaf[data-key="${k}"]`)
    if (!leaf) {
      fresh.push(k)
      const small = iconButton('small', 'Shrink this note slide to a strip', () => shrinkPages([k])), more = iconButton('more', 'More', e => menu(e.currentTarget as HTMLElement, noteMenu(k)))
      leaf = h('div', { class: 'leaf', 'data-key': k }, h('div', { class: 'cap' }, h('span'), small, more), elOf(k))
    }
    if (stack.children[i] !== leaf) stack.insertBefore(leaf, stack.children[i] ?? null)
    const shut = strip(k), n = doc.boardOf(k).cards.length, b = leaf.querySelector<HTMLButtonElement>('.ic')!
    leaf.classList.toggle('shut', shut); leaf.querySelector('span')!.textContent = `Notes for ${slides() ? 'slide' : 'page'} ${doc.numberOf(k)}${want.length > 1 ? `, ${i + 1} of ${want.length}` : ''}${shut && n ? `, ${n} note${n === 1 ? '' : 's'}` : ''}`
    b.title = shut ? 'Open this note slide' : 'Shrink this note slide to a strip'; b.setAttribute('aria-label', b.title); b.innerHTML = I[shut ? 'big' : 'small']
    size(doc.page(k)); if (shut) hide(doc.page(k)); else void show(doc.page(k))
  })
  if (fresh.length) relax(stack)
  // Come to another slide, notes that have spread sideways are all shown at once, as far as they can still be read.
  if (auto && fresh.length) { whole = ''; mag = Math.max(0.6, Math.min(1, ...want.filter(k => !strip(k)).map(k => { const p = doc.page(k); return p.own.w / p.w }))); for (const k of want) size(doc.page(k)) }
  let end = stack.querySelector<HTMLElement>(':scope > .another')
  if (!end) end = h('button', { type: 'button', class: 'another', html: I.plus, onclick: () => void d.another() }, 'Another note slide')
  stack.append(end); bar?.pins(); bar?.look()
}
const noteMenu = (k: string): (Choice | '-')[] => [{ label: 'A copy of this note slide', icon: 'copy', run: () => void copyPages([k]) }, { label: 'Save it as a picture', icon: 'picture', run: async () => give(await blobOf(await photo(k)), fileName(`${meta.title} ${doc.nameOf(k)}`, 'png')) }, ...(doc.hasNotes(k) ? ['-' as const, { label: 'Take it away', hint: 'Undo brings it back', icon: 'trash', danger: true, run: () => desk?.dropSlide(k) } as Choice] : [])]
/** Shrink pages to a strip, or open them again. */
function shrinkPages(keys: string[], on = !keys.every(strip)) {
  const all = new Set(meta.small)
  for (const k of keys) if (on) all.add(k); else all.delete(k)
  meta.small = all.size ? [...all] : undefined
  for (const k of keys) { if (on) hide(doc.page(k)); size(doc.page(k)); if (!on && elOf(k).isConnected) void show(doc.page(k)) }
  keep(); sync(); w.refresh(); rail()
}
const makePdf = () => void import('./maker').then(m => m.maker({ doc, meta, items, now: () => doc.order[now], picked: () => panel.chosen(), give, slides: slides() }))

/* ---------- pages on the desk ---------- */

/** The pages in the window and those that may soon be. */
const near = new Set<string>()
const seen = new IntersectionObserver(es => {
  for (const e of es) {
    const { sheet, own } = (e.target as HTMLElement).dataset, p = doc.page(sheet ?? own!)
    if (e.isIntersecting) { near.add(p.key); void show(p) }
    // One that has been drawn stays so for as long as there is room for it.
    else { near.delete(p.key); if (p.about || !drawn.has(p.key)) hide(p) }
  }
}, { rootMargin: '2000px 0px' })
/** When anything was last pressed, typed or scrolled. */
let stirred = 0
const still = (ms: number) => performance.now() - stirred > ms && innerWidth > 0 && !document.querySelector('#maker, #wall')
const easel = new Easel({
  page: k => doc?.page(k),
  sharp: p => Math.min(zoom * devicePixelRatio, 5000 / Math.max(p.w, p.h)),
  // Of slides shown one at a time, those next to it come first.
  far(k) { const el = els.get(k), r = el?.getBoundingClientRect(); return k === doc.order[now] ? 0 : !el || !r ? Infinity : r.height ? Math.max(0, r.top - innerHeight, -r.bottom) : Math.abs(doc.order.indexOf(k) - now) * 1200 },
  near: k => near.has(k) || Math.abs(doc.order.indexOf(k) - now) < (slides() ? 2 : 1),
  put(k, c) {
    const el = elOf(k)
    el.querySelector(':scope > canvas')?.remove(); el.prepend(c)
    w?.tend(el); layTyping(k); skirts(); bar?.pins()
  },
  hint(k, url) { const el = elOf(k); if (url) el.style.setProperty('--far', `url(${url})`); else el.style.removeProperty('--far'); if (el.hasAttribute(HOUSE)) w?.tend(el) },
  clear: k => hide(doc.page(k)),
  words: async p => { if (!elOf(p.key).querySelector('.textLayer')) await layWords(p) },
  all: () => { const l = doc?.order.filter(k => !isNotes(k)) ?? [], i = Math.max(0, l.indexOf(doc?.slideOf(doc.order[now]) ?? '')); return [...l.slice(i), ...l.slice(0, i).reverse()] },
  quiet: () => still(1200),
}), { drawn } = easel

function elOf(key: string): HTMLElement {
  let el = els.get(key)
  if (!el) {
    el = document.createElement('section')
    el.className = 'sheet'
    if (isNotes(key)) { el.classList.add('noted'); el.dataset.own = key } else el.dataset.sheet = key
    els.set(key, el)
  }
  return el
}
const size = (p: Page) => {
  const el = elOf(p.key), z = zoomOf(p.key), shut = strip(p.key) && !(paired() && p.about)
  el.classList.toggle('strip', shut); el.style.setProperty('--z', String(z))
  el.style.width = `${shut ? Math.min(p.w * z, 760) : p.w * z}px`; el.style.height = shut ? '' : `${p.h * z}px`
  // Its words grow and shrink along with it.
  for (const v of ['--total-scale-factor', '--scale-factor']) el.style.setProperty(v, String(z))
  if (shut) stripe(p, el); else el.querySelector('.stripe')?.remove()
  past(el, z); desk?.fit(p.key)
}
/** How far beside a page something may still be seen. This can't be worked out by the style itself. */
const past = (el: HTMLElement, z: number) => { if (el.dataset.past) el.style.overflowClipMargin = `${Math.max(60, Math.ceil(+el.dataset.past * z))}px` }
/** Paper under what was written past the edges of the pages on show. It lies behind them, so nothing moves when it comes. */
function skirts() {
  for (const k of new Set([...drawn.keys(), ...near])) {
    const p = doc.page(k)
    if (!p || p.about) continue
    const el = elOf(k), s = strip(k) || !el.hasAttribute(HOUSE) ? null : doc.skirt(items(), k), had = el.querySelector<HTMLElement>(':scope > .skirt')
    if (!s) { if (had) { had.remove(); delete el.dataset.past; el.style.overflowClipMargin = '' } continue }
    const on = had ?? h('i', { class: 'skirt', 'aria-hidden': 'true' }), z = (v: number) => `calc(var(--z) * ${v}px)`
    on.style.cssText = `left:${z(-s.l)};top:${z(-s.t)};width:${z(p.w + s.l + s.r)};height:${z(p.h + s.t + s.b)};background:${s.tone}`
    el.dataset.past = String(Math.max(s.l, s.t, s.r, s.b) + 20); past(el, zoomOf(k)); if (!had) el.append(on)
  }
}
/** A shrunk page: its number, how it begins, and a way to open it. */
function stripe(p: Page, el: HTMLElement) {
  if (el.querySelector('.stripe')) return
  const say = h('span'), n = doc.boardOf(p.key).cards.length, b = h('button', { type: 'button', class: 'stripe', title: 'Open it again', onclick: () => shrinkPages([p.key], false) }, h('b', {}, p.about ? `Notes for page ${doc.numberOf(p.key)}` : `Page ${doc.numberOf(p.key)}`), say)
  b.insertAdjacentHTML('beforeend', I.big); el.append(b)
  if (p.about) say.textContent = n ? `${n} note${n === 1 ? '' : 's'}` : ''
  else void p.text?.().then(t => { say.textContent = t.slice(0, 90) })
}

/** Put the kept pages on the desk in their order. */
function layPages() {
  const list = laid(), keep = new Set(list)
  for (const [k, el] of els) if (!keep.has(k) && el.parentElement === stage) { seen.unobserve(el); hide(doc.page(k)); el.remove() }
  list.forEach((k, i) => {
    const el = elOf(k), name = doc.nameOf(k)
    if (el.parentElement !== stage) el.closest('.leaf')?.remove()
    size(doc.page(k))
    el.setAttribute('aria-label', isNotes(k) ? `Notes for page ${doc.numberOf(k)}` : `Page ${name}`); el.dataset.n = isNotes(k) ? `Notes for ${doc.numberOf(k)}` : name
    if (stage.children[i] !== el) stage.insertBefore(el, stage.children[i] ?? null)
    seen.observe(el)
  })
  now = Math.max(0, Math.min(now, doc.order.length - 1))
  mark()
}

/** Have a page on the desk, drawn as sharp as it is shown. */
async function show(p: Page, again = false) {
  if (strip(p.key)) return
  const el = elOf(p.key)
  if (p.about) { if (desk) { desk.mount(p.key, el); w?.tend() } return }
  // What is written on it is there from the start, whatever there is to see yet of the page itself.
  if (!el.hasAttribute(HOUSE)) { el.toggleAttribute(HOUSE, true); w?.tend(el); skirts() }
  await easel.show(p, again)
}
/** A jump may land on pages that the browser hasn't said anything about yet. What is in view is seen to before it is shown. */
function landed() { for (const k of laid()) { const r = elOf(k).getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight && !near.has(k) && !elOf(k).hasAttribute(HOUSE)) void show(doc.page(k)) } }
/** What a page looks like has changed: draw it again, now or when it is next wanted. */
const repaint = (k: string) => { size(doc.page(k)); if (drawn.has(k) || near.has(k)) void show(doc.page(k), true); else easel.forget(k) }
/** Its words, laid over it unseen so they can be selected. */
async function layWords(p: Page) {
  if (!p.words) return
  const box = document.createElement('div'), el = elOf(p.key)
  box.className = 'textLayer'
  el.querySelector('.textLayer')?.remove(); el.append(box)
  await p.words(box)
}
function hide(p: Page) { desk?.unmount(p.key); if (p.about) { w?.tend(); return } easel.hide(p.key); const el = elOf(p.key); el.removeAttribute(HOUSE); el.querySelectorAll(':scope > :not(.stripe)').forEach(x => x.remove()); w?.tend() }

const side = () => (panel?.open && !full() ? SIDE : 0)
/** The zoom at which a page fills the room there is. In slide view that includes its height. */
function fitted(p: Page) {
  const room = Math.max(120, document.documentElement.clientWidth - side() - way.left - way.right - (paired() ? wide() + (full() ? 20 : 84) : full() ? 24 : 108)), tall = innerHeight - (full() ? 0 : HEAD) - (full() ? 90 : paired() ? 186 : way.top + way.bottom + 32 + (p.about ? 50 : 0))
  // A note slide that has grown is shown whole as long as it can still be read; past that it scrolls. So does a page made longer by its typing.
  const { w: pw, h: ph } = p.about ? { w: Math.min(p.w, p.own.w * 1.7), h: Math.min(p.h, p.own.h * 1.7) } : { w: p.w, h: Math.min(p.h, p.own.h + (meta.room?.[p.key]?.below ?? 0)) }
  if (!slides()) return Math.min(room, 980) / pw
  return Math.min(room / pw, tall / ph)
}
const percent = () => { $('zoom').textContent = `${Math.round(zoom * 100)}%` }
function setZoom(z: number, at = { x: innerWidth / 2, y: innerHeight / 2 }, was?: DOMRect) {
  if (doc.order[now] && els.get(doc.order[now])?.parentElement !== stage) { zoom = Math.max(0.1, Math.min(6, z)); percent(); return }
  const el = elOf(doc.order[now]), r = was ?? el.getBoundingClientRect(), into = r.height ? (at.y - r.top) / r.height : 0, over = r.width ? (at.x - r.left) / r.width : 0
  zoom = Math.max(0.1, Math.min(6, z)); relax(stage)
  for (const k of doc.order) size(doc.page(k))
  { const n = el.getBoundingClientRect(); scrollBy({ left: n.left + n.width * over - at.x, top: slides() && z <= fitted(doc.page(doc.order[now])) ? 0 : n.top + n.height * into - at.y, behavior: 'instant' }) }
  for (const k of laid()) if (near.has(k) || k === doc.order[now]) void show(doc.page(k))
  w?.refresh(); percent()
}
/** What stays where it is while the room for the pages changes: the top edge of the one being read, if that can be seen, or else whatever is in the middle of the window. */
const resting = (was = elOf(doc.order[now]).getBoundingClientRect()) => { const t = was.top; return { x: innerWidth / 2, y: t > (full() ? 0 : HEAD) - 8 && t < innerHeight * 0.7 ? t : innerHeight / 2 } }
const refit = (was?: DOMRect) => setZoom(fitted(slides() ? doc.page(doc.order[now]) : doc.slides().map(k => doc.page(k)).reduce((a, b) => (b.w > a.w ? b : a))), resting(was), was)

/** A page pressed on is the one being read, until the pages are scrolled on from it. */
let held: { key: string; y: number } | null = null
function scrolledTo(): number {
  if (held && Math.abs(scrollY - held.y) < 90 && doc.order.includes(held.key)) return doc.order.indexOf(held.key)
  held = null
  // With notes beside them the pages are small and several show at once: the one near the top is being read.
  const line = paired() ? HEAD + (innerHeight - HEAD) * 0.27 : innerHeight / 2
  let best = 0, near = Infinity
  doc.order.forEach((k, i) => {
    const el = elOf(k)
    if (el.parentElement !== stage) return
    const r = el.getBoundingClientRect(), d = (paired() ? (r.top <= line && r.bottom >= line ? 0 : Math.min(Math.abs(r.top - line), Math.abs(r.bottom - line))) : Math.abs((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2 - line)) + (r.bottom < 0 || r.top > innerHeight ? 1e5 : 0)
    if (d < near) { near = d; best = i }
  })
  return best
}

/** Show which page is current everywhere that says so. */
let syncing = 0
function mark() {
  const { order } = doc, k = order[now], was = here, list = laid(), at = list.indexOf(k), n = doc.numberOf(k), total = doc.slides().length
  here = k
  order.forEach((x, i) => elOf(x).classList.toggle('now', i === now))
  const box = $<HTMLInputElement>('page')
  if (document.activeElement !== box) box.value = String(n)
  $('total').textContent = `/ ${total}${isNotes(k) ? ', notes' : ''}`
  $<HTMLButtonElement>('prev').disabled = at <= 0; $<HTMLButtonElement>('next').disabled = at === list.length - 1
  rail()
  // With the bar hidden, the tray takes over the slide buttons.
  w?.setPager(full() ? { n, total } : null)
  panel?.mark()
  if (was !== k && desk) {
    if (was && doc.slideOf(was) !== doc.slideOf(k)) { desk.done(); const old = doc.slideOf(was); setTimeout(() => { if (doc.slideOf(here) !== old && doc.page(old)) desk!.prune(old) }, 400) }
    // While scrolling past many pages, wait for it to stop before changing the notes beside them.
    clearTimeout(syncing); if (slides()) sync(); else syncing = window.setTimeout(sync, 130)
    if (!paired()) bar?.look()
  }
  if (w) barShown()
}
/** The page so many places along, among those on the desk. */
const along = (d: number) => { const l = laid(), i = l.indexOf(doc.order[now]); return doc.order.indexOf(l[Math.max(0, Math.min(l.length - 1, i + d))]) }
const step = (d: number) => go(along(d))
/** Go to a page by its key. With notes open beside the pages, a note slide is found there. */
async function goto(k: string) {
  if (!doc.page(k)) return
  const i = doc.order.indexOf(paired() ? doc.slideOf(k) : k)
  if (i >= 0) await go(i)
  if (paired() && isNotes(k)) elOf(k).scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

async function go(i: number) {
  i = Math.max(0, Math.min(doc.order.length - 1, i))
  const key = doc.order[i], p = doc.page(key), from = now
  now = i
  if (paired() && isNotes(key)) return goto(key)
  if (!slides()) { mark(); elOf(key).scrollIntoView({ block: 'start', behavior: 'instant' }); return }
  const z = custom ? zoom : fitted(p)
  if (z !== zoom) { zoom = z; percent() }
  size(p)
  // Have the slide ready before it appears, so turning never flashes white. If there is a small picture to show meanwhile, that needs no long wait.
  const ready = show(p)
  await (easel.hinted(key) ? Promise.race([ready, new Promise(ok => setTimeout(ok, 60))]) : ready)
  if (doc.order[now] !== key) return
  mark(); relax(stage); scrollTo(0, 0); w?.refresh()
  if (from !== i) drawAcross(elOf(key), i > from ? 1 : -1)
  for (const near of [along(1), along(-1)]) { const k = doc.order[near]; if (k && near !== now) { size(doc.page(k)); void show(doc.page(k)) } }
}

function setView(v: 'scroll' | 'slides') {
  if (!slides()) now = scrolledTo()
  meta.view = v; custom = false; stage.querySelectorAll('.stripe').forEach(x => x.remove())
  sayView(); refit(); void go(now); keep()
}
function sayView() {
  document.body.classList.toggle('slides', slides())
  $('view').textContent = slides() ? 'Scroll view' : 'Slide view'
}

/* ---------- removing, moving and adding pages ---------- */

const keep = () => { meta.updated = Date.now(); void putMeta({ ...meta, count: w?.doc.size ?? meta.count }) }
function reorder(next: string[], land?: string) {
  const stay = doc.order[now]
  doc.arrange(next)
  now = Math.max(0, doc.order.indexOf(land ?? stay))
  layPages(); keep(); panel.render(); w.refresh()
  return slides() || land ? go(now) : Promise.resolve()
}
/** The same, and undone in its turn like anything that was written: after taking out a slide, ⌘Z brings it back. */
function shuffle(next: string[], land?: string, was = doc.slides()) {
  const from = doc.slideOf(doc.order[now]), step = { undo: () => void reorder(was, from), redo: () => void reorder(next, land), here: () => true }
  w.doc.alongside(step)
  return { step, done: reorder(next, land) }
}
const many = (n: number) => `${n} ${slides() ? 'slide' : 'page'}${n === 1 ? '' : 's'}`

/** Where the words looked for are on the page gone to, and which of them it is at. */
let hunt: Range[] = [], nth = 0
function lookThere() {
  const r = hunt[nth]
  markPlaces(hunt, r); if (!r) return
  const b = r.getBoundingClientRect(), pane = beside.contains(r.startContainer) ? beside : null, v = pane?.getBoundingClientRect() ?? { top: HEAD, height: innerHeight - HEAD, left: side(), width: innerWidth - side() }
  const down = b.top < v.top + 24 || b.bottom > v.top + v.height - 120 ? b.top - v.top - v.height * 0.35 : 0, across = b.left < v.left + 12 || b.right > v.left + v.width - 24 ? b.left - v.left - v.width * 0.3 : 0, at = pane ?? document.scrollingElement!
  if (down || across) at.scrollTo({ top: at.scrollTop + down, left: at.scrollLeft + across, behavior: 'smooth' })
}
export const pages = {
  order: () => doc.order, now: () => now, page: (k: string) => doc.page(k), go,
  inkFor: (k: string) => doc.inkFor(items(), k),
  gone: () => doc.removed(),
  remove(keys: string[]) {
    // A note slide goes with its page. Taken away by itself, it is something done to the notes.
    const pagesOut = keys.filter(k => !isNotes(k)), alone = keys.filter(k => isNotes(k) && !pagesOut.includes(doc.slideOf(k)))
    for (const k of alone) desk?.dropSlide(k)
    if (!pagesOut.length) return
    const out = new Set(pagesOut), was = doc.slides(), left = was.filter(k => !out.has(k)), at = doc.slideOf(doc.order[now]), el = elOf(at)
    if (!left.length) return w.toast('Keep at least one. A PDF can’t be empty.')
    if (out.has(at)) foldPicture(el)
    const { step } = shuffle(left, out.has(at) ? (was.slice(was.indexOf(at)).find(k => !out.has(k)) ?? left[left.length - 1]) : at)
    w.toast(`Removed ${many(was.length - left.length)}.`, { label: 'Undo', run: () => w.doc.withdraw(step) }, 8000)
  },
  restore() {
    const back = doc.removed(), was = doc.slides()
    doc.putBack(back); shuffle(doc.slides(), back[0], was); w.toast(`Put back ${many(back.length)}.`)
  },
  move(keys: string[], before: number) {
    const { order } = doc
    // Note slides dragged by themselves go to the page they are dropped behind.
    if (keys.every(isNotes)) {
      const to = doc.slideOf(order[Math.max(0, before - 1)]), was = structuredClone(meta.notes)
      for (const k of keys) { const from = doc.slideOf(k); if (from === to) continue; doc.setNotes(from, doc.notesOf(from).filter(x => x !== k)); doc.belong(k, to); doc.setNotes(to, [...doc.notesOf(to), k]) }
      const set = (n: typeof was) => { meta.notes = structuredClone(n); for (const [s2, l] of Object.entries(n ?? {})) for (const k of l) doc.belong(k, s2); doc.arrange(doc.order); keep(); reader.laid(); sync() }, now2 = structuredClone(meta.notes)
      w.doc.alongside({ undo: () => set(was), redo: () => set(now2), here: () => true }); return set(now2)
    }
    const not = (k: string) => !keys.includes(k)
    shuffle([...order.slice(0, before).filter(not), ...order.filter(k => keys.includes(k)), ...order.slice(before).filter(not)])
  },
  insert(after: string, at?: HTMLElement) { addMenu(at ?? $('rail'), after) },
  at: (k: string) => doc.slideOf(k) === doc.slideOf(doc.order[now]),
  async place(k: string, want: string, d: number) {
    const p = doc.page(k), el = elOf(k)
    if (p.words && !el.querySelector('.textLayer')) { await show(p); await layWords(p) }
    hunt = placesOf(el, want); nth = d < 0 ? hunt.length - 1 : 0; lookThere()
  },
  more(want: string, d: number) { if (!want || !hunt[nth + d]?.startContainer.isConnected) return false; nth += d; lookThere(); return true },
  light(want: string) { hunt = []; nth = 0; const k = doc.slideOf(doc.order[now]); markPlaces(want ? [k, ...doc.notesOf(k)].flatMap(k => placesOf(elOf(k), want)) : []) },
  starred: (k: string) => !!meta.stars?.includes(k),
  star(keys: string[]) {
    const now = new Set(meta.stars), all = keys.every(k => now.has(k))
    for (const k of keys) if (all) now.delete(k); else now.add(k)
    meta.stars = now.size ? [...now] : undefined
    keep(); panel.render(); rail()
    if (!all) { const b = $('rail').querySelector('[aria-label^="Take the star"]')?.getBoundingClientRect(); if (b) petals(b.left + b.width / 2, b.top + b.height / 2, 8, ['#f2c230', '#e9a21b', '#ffd76a']) }
  },
  menu: (k: string, at: HTMLElement | { x: number; y: number }, picked: string[]) => menu(at, isNotes(k) && !(picked.includes(k) && picked.length > 1) ? noteMenu(k) : pageMenu(k, picked)),
  name: (k: string) => doc.nameOf(k), notes: isNotes, knows: (k: string) => meta.knows?.[k]?.how, stamp: (k: string) => (isNotes(k) || doc.typable(k) ? doc.boardOf(k) : null),
  written: (k: string) => pages.inkFor(k).length > 0 || doc.typedOn(k) || doc.notesOf(k).some(n => doc.boardOf(n).cards.length > 0 || pages.inkFor(n).length > 0),
}
/** Writing on the last page of a notebook brings out a fresh one. Never in the middle of a word. */
function runOn() {
  const last = doc.slides().at(-1)!
  if (meta.kind !== 'book' || !w || desk?.editing || (!pages.inkFor(last).length && !doc.typedOn(last))) return
  const n = doc.originals().length + 1
  doc.bookPage(n); void reorder([...doc.slides(), String(n)])
}

/* ---------- adding to the document ---------- */

/** Slip pages in after this one, and go to the first of them. */
function slip(keys: string[], after: string) {
  if (!keys.length) return
  const i = doc.order.indexOf(doc.slideOf(after)) + 1
  // Undone, they are only taken out, like any other.
  void shuffle([...doc.order.slice(0, i), ...keys, ...doc.order.slice(i)], keys[0]).done.then(() => unroll(elOf(keys[0]), 460))
}
async function addPaper(paper: Paper, after: string, a4: boolean) {
  const p = doc.page(doc.slideOf(after)), s = a4 ? { w: 794, h: 1123 } : p.own
  // In a slide deck, A4 is laid on its side to match.
  const size = a4 && meta.kind === 'pdf' ? { w: 595, h: 842 } : s, key = `+${paper}-${Math.round(size.w)}x${Math.round(size.h)}-${uid().slice(0, 6)}`
  await doc.extraPage(key); slip([key], after); void notes()
  if (isDark(paper) && luminance(w.color ?? '#ffffff') < 0.35) w.setColor('#ffffff')
}
async function addPicturePage(after: string) {
  const f = await pick('image/*')
  if (!f) return
  const pic = await createImageBitmap(f), p = doc.page(after).own, k = Math.min(p.w / pic.width, (p.h * 1.4) / pic.height), src = `${meta.id}:pic-${uid()}`
  await files.put(src, f)
  slip(await doc.bringPages([{ src, w: Math.round(pic.width * k), h: Math.round(pic.height * k) }]), after)
}
async function addFrom(after: string) {
  const list = await choosePages(meta.id)
  if (list?.length) { w.toast('Adding pages…'); const keys = await doc.bringPages(list); slip(keys, after); w.toast(`Added ${many(keys.length)}.`) }
}
async function copyPages(keys: string[]) {
  const after = keys[keys.length - 1], made: string[] = []
  for (const k of keys) {
    // A copy of a note slide goes to the same page. One whose page is being copied goes along with it below.
    if (isNotes(k)) {
      if (keys.includes(doc.slideOf(k))) continue
      const d = await notes(), key = d.addSlide(doc.slideOf(k)), b = doc.boardOf(k)
      d.change(key, copyIn(EMPTY, copyOut(b, b.cards.map(c => c.id), true), { x: 0, y: 0 }, SLIDE), { del: [], add: items().filter(i => keyOf(i) === k).map(i => ({ ...i, id: uid(), anchor: { ...i.anchor!, path: `[data-sheet="${key}"]` } }) as Item) })
      sync(); w.toast('Copied.'); continue
    }
    const from = doc.origin(k), p = doc.page(k)
    let key: string | undefined
    if (from) [key] = await doc.bringPages([from as Added]); else { key = `+${p.paper ?? 'plain'}-${Math.round(p.own.w)}x${Math.round(p.own.h)}-${uid().slice(0, 6)}`; await doc.extraPage(key) }
    if (!key) continue
    if (meta.turned?.[k]) meta.turned = { ...meta.turned, [key]: meta.turned[k] }
    if (meta.room?.[k]) doc.setRoom(key, { ...meta.room[k] })
    // The copy starts with the same ink, free to go its own way.
    const ink = items().filter(i => keyOf(i) === k).map(i => ({ ...i, id: uid(), anchor: { ...i.anchor!, path: `[data-sheet="${key}"]` } }) as Item)
    if (doc.boardsOf(k).length) ink.push(...doc.copyNotes(doc, k, key, items())), await doc.saveBoards(doc.boardsOf(key))
    if (ink.length) w.doc.change([], ink)
    made.push(key)
  }
  if (!made.length) return
  slip(made, after); w.toast(made.length > 1 ? `Copied ${many(made.length)}.` : 'Copied.')
}
function room(key: string, side: 'right' | 'below' | null, paper?: Paper) {
  const p = doc.page(key), was = p.w, old = meta.room?.[key]
  doc.setRoom(key, side === null ? undefined : { paper: paper ?? old?.paper ?? 'ruled', ...(side === 'right' ? { right: Math.round(p.own.w * 0.62) } : { below: Math.round(p.own.h * 0.62) }) })
  w.doc.amend(doc.rescale(items(), key, was))
  redo([key])
}
function turn(keys: string[]) { for (const k of keys) if (doc.page(k).from) { w.doc.amend(doc.turn(items(), k)); for (const n of doc.notesOf(k)) desk?.quiet(n, turned(doc.boardOf(n))) } redo(keys) }
/** Pages have changed shape: draw them again. */
function redo(keys: string[]) {
  for (const k of keys) { elOf(k).querySelector('.textLayer')?.remove(); repaint(k) }
  keep(); panel.render(true); custom = false
  if (slides()) void go(now); else { refit(); w.refresh() }
}
const pick = (accept: string) => new Promise<File | null>(ok => { const i = h('input', { type: 'file', accept }); i.onchange = () => ok(i.files?.[0] ?? null); i.click() })

/** The kinds of page that can go in after this one, each shown as itself. */
function papersFor(size: { w: number; h: number }, now: Paper | undefined, done: (p: Paper) => void) {
  const box = h('div', { class: 'papers' }), k = 88 / size.w
  for (const p of PAPERS) {
    const c = h('canvas', { width: 176, height: Math.round(size.h * k * 2) })
    drawPaper(c.getContext('2d')!, p.id, k * 2, size)
    box.append(h('button', { type: 'button', 'aria-pressed': p.id === now, onclick: () => done(p.id) }, c, p.label))
  }
  return box
}
let a4 = false
function addMenu(at: HTMLElement | { x: number; y: number }, after: string) {
  after = doc.slideOf(after)
  const own = doc.page(after).own, wide = own.w > own.h, size = a4 ? { w: 595, h: 842 } : own
  const m = menu(at, [
    { title: `New ${slides() ? 'slide' : 'page'} after this one` },
    ...(wide || Math.abs(own.h / own.w - 1.414) > 0.05 ? [h('div', { class: 'sizes' }, ...([[false, slides() ? 'Slide shape' : 'Same shape'], [true, 'Upright A4']] as const).map(([v, t]) => h('button', { type: 'button', 'aria-pressed': a4 === v, onclick: () => { a4 = v; m.close(); addMenu(at, after) } }, t)))] : []),
    papersFor({ w: size.w, h: Math.min(size.h, size.w * 1.1) }, meta.kind === 'book' ? meta.paper : undefined, p => { m.close(); void addPaper(p, after, a4) }), '-',
    { label: 'From another PDF', hint: 'Choose exactly which pages', icon: 'import', run: () => void addFrom(after) }, { label: 'A picture as a page', icon: 'picture', run: () => void addPicturePage(after) }, { label: 'A copy of this one', hint: 'With its ink', icon: 'copy', run: () => void copyPages([after]) },
  ])
}
function roomMenu(at: HTMLElement, key: string) {
  const r = meta.room?.[key]
  // Someone looking for the white note slides may well come here first.
  menu(at, [...(paired() ? [] : [{ label: 'Notes on a white slide of their own', hint: 'Any number, joined up as you like  B', icon: 'beside' as const, run: () => void pair(true) }, '-' as const]), { title: `Or stretch this ${slides() ? 'slide' : 'page'} itself, to write on` },
    { label: 'Beside this page', icon: 'widen', checked: !!r?.right, run: () => room(key, 'right') }, { label: 'Below this page', icon: 'widen', checked: !!r?.below, run: () => room(key, 'below') },
    ...(r ? ['-' as const, ...(['ruled', 'grid', 'dots', 'plain'] as const).map((p): Choice => ({ label: `${PAPERS.find(x => x.id === p)!.label} lines`.replace('Plain lines', 'No lines'), checked: r.paper === p, run: () => room(key, r.right ? 'right' : 'below', p) })), '-' as const, { label: 'Take the room away', hint: 'Ink written there is hidden, not lost', icon: 'close', run: () => room(key, null) } as Choice] : []),
    '-', { label: 'Beside every page', icon: 'widen', run: () => { for (const k of doc.slides()) if (!meta.room?.[k]) { const was = doc.page(k).w; doc.setRoom(k, { paper: 'ruled', right: Math.round(doc.page(k).own.w * 0.62) }); w.doc.amend(doc.rescale(items(), k, was)) } redo(doc.slides()) } }, ...(meta.room ? [{ label: 'Take away all added room', icon: 'close', run: () => { for (const k of Object.keys(meta.room!)) { const p = doc.page(k); if (!p) continue; const was = p.w; doc.setRoom(k, undefined); w.doc.amend(doc.rescale(items(), k, was)) } redo(doc.slides()) } } as Choice] : [])])
}
function pageMenu(k: string, picked: string[]): (Choice | '-')[] {
  const all = picked.includes(k) && picked.length > 1 ? doc.order.filter(x => picked.includes(x) && !isNotes(x)) : [k], n = all.length, some = n > 1 ? ` ${n} pages` : ''
  return [
    { label: 'Add a page after this', icon: 'plus', run: () => addMenu($('rail'), all[n - 1]) }, { label: n > 1 ? `Copy${some}` : 'Make a copy', icon: 'copy', run: () => void copyPages(all) },
    ...(slides() ? [] : [{ label: all.every(strip) ? 'Open again' : 'Shrink to a strip', icon: all.every(strip) ? 'big' : 'small', run: () => shrinkPages(all) } as Choice]),
    ...(all.some(x => doc.page(x).from) ? [{ label: 'Turn to the right', icon: 'rotate', run: () => turn(all) } as Choice] : []), { label: all.every(pages.starred) ? 'Take the star off' : 'Star', hint: 'Find it again quickly', icon: 'star', run: () => pages.star(all) }, '-',
    { label: 'Make a PDF…', hint: 'Choose slides, and how their notes go with them', icon: 'make', run: () => makePdf() },
    { label: n > 1 ? `Save${some} as a PDF` : 'Save this page as a PDF', hint: 'With its notes', icon: 'save', run: async () => { try { desk?.done(); await desk?.flush(); give(await doc.toPdf(items(), worth(all)), fileName(`${meta.title} ${n > 1 ? 'pages' : `page ${doc.nameOf(k)}`}`, 'pdf')); w.toast('Saved in Downloads.') } catch (e) { w.toast((e as Error).message) } } },
    { label: n > 1 ? `Remove${some}` : 'Remove', hint: 'You can put it back', icon: 'trash', danger: true, run: () => pages.remove(all) },
  ]
}

/** What can be done to the page on show, always within reach at the side. */
let railFor = ''
function rail() {
  const k = doc.order[now], el = $('rail'), star = pages.starred(k), key = `${k}|${star}|${!!meta.room?.[k]}|${doc.order.length}|${paired()}|${slides()}|${strip(k)}|${doc.notesOf(k).length}`
  if (!w || key === railFor) return
  railFor = key
  const b = (i: Icon, label: string, run: (at: HTMLElement) => void, on = false, tip?: string) => { const x = iconButton(i, label, () => run(x), tip); if (on) x.setAttribute('aria-pressed', 'true'); return x }
  const what = slides() ? 'slide' : 'page', open = b('beside', paired() ? 'Close the notes' : `Notes for this ${what}`, () => void pair(!paired()), paired(), 'B')
  const typing = doc.typable(k) && !strip(k) ? [b('text', `Type on this ${what}`, () => void typeHere(), false, 'N')] : []
  if (!paired() && doc.notesOf(doc.slideOf(k)).length) open.dataset.n = String(doc.notesOf(doc.slideOf(k)).reduce((n, x) => n + doc.boardOf(x).cards.length, 0) || '')
  if (isNotes(k)) { el.replaceChildren(open, b('copy', 'Copy this note slide', () => void copyPages([k])), ...(slides() ? [] : [b('small', 'Shrink it to a strip', () => shrinkPages([k]))]), b('trash', 'Take this note slide away', () => desk?.dropSlide(k))); return }
  el.replaceChildren(open, ...typing, b('plus', `Add a page after this ${what}`, at => addMenu(at, k)), b('widen', `Stretch this ${what} to write on`, at => roomMenu(at, k), !!meta.room?.[k]), b('star', star ? 'Take the star off' : `Star this ${what}`, () => pages.star([k]), star), b('copy', 'Make a copy', () => void copyPages([k])), ...(doc.page(k).from ? [b('rotate', 'Turn to the right', () => turn([k]))] : []),
    ...(slides() ? [] : [b(strip(k) ? 'big' : 'small', 'Shrink pages to strips', at => menu(at, [{ label: strip(k) ? 'Open this page' : 'Shrink this page', run: () => shrinkPages([k]) }, { label: 'Shrink every page', run: () => shrinkPages(doc.order, true) }, { label: 'Open every page', run: () => shrinkPages(doc.order, false) }]))]), b('trash', `Remove this ${what}`, () => pages.remove([k])))
}

/* ---------- saving ---------- */

function give(b: Blob | Uint8Array, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(b instanceof Blob ? b : new Blob([b as BlobPart], { type: 'application/pdf' })); a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
/** A page as a sharp picture, with everything written on it and round it. */
const photo = (k: string) => { const all = doc.whole(items(), k); return doc.picture(items(), k, Math.min(4, 2400 / all.w), true, all) }
/** The blank page waiting at the end of a notebook isn't worth printing, and neither is a note slide with nothing on it. */
const worth = (only?: string[]) => { const has = (k: string) => doc.boardOf(k).cards.length > 0 || pages.inkFor(k).length > 0, o = doc.order.filter(k => (!isNotes(k) || has(k)) && (!only || only.includes(doc.slideOf(k)))); return meta.kind === 'book' && o.length > 1 && !has(o[o.length - 1]) ? o.slice(0, -1) : o }

const env: Env = {
  kind: 'sheet',
  loadInk: () => loadInk(meta.id),
  async saveInk(list) {
    Object.assign(meta, { count: list.length, updated: Date.now() })
    await saveInk(meta, list)
    if (!w.doc.unsaved && !desk?.waitingToSave) tell('unsaved', false)
  },
  watchInk: cb => kv.watch<SavedInk>(inkKey(meta.id), cb),
  loadPrefs, savePrefs, watchPrefs, ...hand(),
  shows(i) {
    const k = keyOf(i)
    if (!k) return true
    if (strip(k)) return false
    if (isNotes(k)) return !desk?.list && !desk?.veiled && (paired() ? !!desk?.slides.has(k) : slides() ? k === doc.order[now] : doc.order.includes(k))
    return !(paired() && alone) && (slides() ? k === doc.order[now] : doc.order.includes(k))
  },
  // Ink on a note slide is drawn wherever the note slide is just now: in the pane, or among the pages.
  home: i => { const k = keyOf(i); return k && isNotes(k) ? (paired() ? 'in:#beside' : 'page') : undefined },
  suits: () => paired(),
  tones: el => { const k = (el as HTMLElement).dataset.sheet; return !k || isNotes(k) ? undefined : easel.tones.get(k) ?? null },
  homeAt: (x, y) => (paired() && document.elementFromPoint(x, y)?.closest('#beside') ? beside : null),
  step: d => void step(d),
  skip: () => takeOut(),
  exports: [
    { id: 'pdf', label: 'PDF with your ink', hint: 'Only the pages you kept. Text stays selectable' },
    { id: 'make', label: 'Make a PDF…', hint: 'Choose slides, notes and layout' },
    { id: 'inked', label: 'PDF of written pages only', hint: 'Leaves out pages without ink' },
    { id: 'handout', label: 'Handout to print', hint: 'Several to a sheet. Dark slides turn white' },
    { id: 'png', label: 'Picture of this page', hint: 'PNG' },
    { id: 'html', label: 'HTML of every page', hint: 'Opens in any browser. Ink can be switched off' },
    { id: 'backup', label: 'Editable copy of the ink', hint: 'Bring it back from the library' },
  ],
  async export(what) {
    // What is being typed just now goes in as well.
    desk?.done(); await desk?.flush()
    if (what === 'make') { makePdf(); return '' }
    if (what === 'pdf') give(await doc.toPdf(items(), worth()), fileName(meta.title, 'pdf'))
    else if (what === 'inked') {
      const keys = doc.written(items())
      if (!keys.length) throw new Error('No page has ink on it yet.')
      give(await doc.toPdf(items(), keys), fileName(`${meta.title} my notes`, 'pdf'))
    } else if (what === 'handout') give(await handout(doc, items(), worth()), fileName(`${meta.title} handout`, 'pdf'))
    else if (what === 'png') {
      const i = slides() ? now : scrolledTo(), k = doc.order[i]
      give(await blobOf(await photo(k)), fileName(`${meta.title} page ${doc.nameOf(k)}`, 'png'))
    } else if (what === 'html') {
      const out: HtmlPage[] = []
      const keys = worth(), s = await doc.spread(items(), keys)
      for (const k of keys) { const all = s.doc.whole(s.items, k), scale = Math.min(2, 2000 / all.w), base = await s.doc.picture([], k, scale, false, all); out.push({ base, placed: judge(s.doc.inkOn(s.items, k, all), base, scale), scale, width: Math.min(1100, all.w * 1.3) }) }
      give(await html(out, meta.title, meta.src ?? ''), fileName(meta.title, 'html'))
    } else {
      await saveInk(meta, [...items()])
      give(new Blob([JSON.stringify(await backup([meta.id]))], { type: 'application/json' }), fileName(dated(meta.title), 'ink.json'))
    }
    return 'Saved in Downloads.'
  },
  menu: APP ? [{ id: 'cloth', label: 'Rename' }] : [{ id: 'home', label: 'Library' }, { id: 'notebook', label: 'New notebook' }],
  run: id => { if (APP) $('title').focus(); else location.href = id === 'home' ? 'home.html' : 'sheet.html?new=ruled' },
  // In the app it floats over the whole window, so it is the window around this tab that has it.
  rough: APP ? () => tell('rough') : summon, roughNearby: APP, elsewhere: () => !!((APP ? parent : window) as { __rough?: { listening: boolean } }).__rough?.listening || !!document.activeElement?.closest('.rfloat, dialog'),
  ready: () => void readyMade(),
  picture: async () => {
    const f = await pick('image/*')
    if (f) await putPicture(f)
  },
  line(x, y) {
    const el = document.elementsFromPoint(x, clampY(y)).find(n => (n as HTMLElement).dataset?.sheet) as HTMLElement | undefined, p = el && doc.page(el.dataset.sheet!)
    if (!p || !el || !/ruled|khadi/.test(p.paper ?? '')) return null
    const r = el.getBoundingClientRect(), k = r.width / p.w, top = p.own.h > 800 ? 112 : 64
    return r.top + (top + Math.round(((y - r.top) / k - top) / 32) * 32) * k
  },
  placed: () => makeWay(),
  onMode(m) {
    if (!doc || !w) return
    barShown()
    // What was picked is let go of once there is a pen to write with, and so are the keys that went with it.
    if (m === 'draw' && desk?.at && !desk.editing) desk.pick(null)
  },
  // Paper and white slides have typing of their own, with headings, tables, formulas and all the rest.
  type(at, wide) {
    const el = document.elementsFromPoint(at.x, clampY(at.y)).find(n => n.matches('.sheet')) as HTMLElement | undefined, k = el?.dataset.own ?? el?.dataset.sheet
    if (!k || !(isNotes(k) || doc.typable(k)) || strip(k)) return false
    // The press isn't over yet, and what is given the keyboard now would lose it again.
    setTimeout(() => void notes().then(d => { layTyping(k); d.typeAt(k, { clientX: at.x, clientY: at.y }, wide) })); return true
  },
  grab: at => !!desk?.grab({ clientX: at.x, clientY: at.y }),
  typed: { on: () => !!desk?.editing?.tool, words: () => desk?.typing.e?.getText().slice(0, 200) ?? '', at: () => { const r = desk?.typing.e?.view.dom.closest('.card')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null }, wear: p => void desk?.restyle(p), resume: () => desk?.typing.e?.commands.focus(undefined, { scrollIntoView: false }) },
  onClose: () => { if (document.fullscreenElement) void document.exitFullscreen(); else { w.setMode('browse'); w.toast('Press P to pick the pen up again.') } },
}

/** Choose a ready-made drawing. It goes where the pointer was, or under what there is, on paper that can be typed on. A page of a PDF has it on the white slide beside it. */
async function readyMade() {
  // Only a pointer on the page itself says where: it may be on the tray or on the button that was pressed.
  const at = { ...nib }, top = document.elementFromPoint(at.x, at.y), bare = !!top?.closest('.sheet') || (w.mode === 'draw' && !!top?.matches('[data-screen-writer]') && !w.bar.zone.some(r => at.x > r.x && at.x < r.x + r.w && at.y > r.y && at.y < r.y + r.h))
  const el = bare ? (document.elementsFromPoint(at.x, at.y).find(n => n.matches('.sheet')) as HTMLElement | undefined) : undefined, over = el?.dataset.own ?? el?.dataset.sheet ?? null, [d, { choose }] = await Promise.all([notes(), import('../ready/shelf')]), f = await choose({ pen: w.mode === 'draw' })
  if (!f) return
  const good = (k: string | null): k is string => !!k && (isNotes(k) || doc.typable(k)) && !strip(k), here = doc.order[now]
  let k = good(over) ? over : !paired() && good(here) ? here : null
  if (!k) { if (!paired() && !isNotes(here)) await pair(true); k = d.target() }
  if (!isNotes(k)) { await show(doc.page(k)); layTyping(k) }
  const p = k === over ? d.slides.get(k)?.at({ clientX: at.x, clientY: at.y }) : undefined
  await d.putReady({ fig: f.id, name: f.name }, k, p && { x: Math.round(p.x), y: Math.round(p.y) })
}
/** Where the pointer was last. */
let nib = { x: 0, y: 0 }
addEventListener('pointermove', e => { nib = { x: e.clientX, y: e.clientY } }, { capture: true, passive: true })

const clampY = (y: number) => Math.max(HEAD, Math.min(innerHeight - 1, y))
async function putPicture(f: Blob, at?: { x: number; y: number }) {
  const pic = await createImageBitmap(f).catch(() => null)
  if (!pic) return w.toast('That picture couldn’t be read.')
  const src = `${meta.id}:pic-${uid()}`
  await files.put(src, f)
  w.addPicture(src, pic.width, pic.height, at)
}

async function bringOver(from: string) {
  const { add, gone, odd, out } = await bring(doc, items(), from)
  if (add.length || gone.length) w.doc.change(gone, add)
  keep()
  if (out) { now = 0; layPages(); w.refresh() }
  panel.render()
  const on = new Set(add.map(keyOf)).size, said = [
    add.length && `Added your ink from ${on} slide${on === 1 ? '' : 's'} on the website.`,
    gone.length && `Took away ${gone.length === 1 ? 'a mark' : `${gone.length} marks`} you erased there.`,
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
addEventListener('drop', e => {
  const f = e.dataTransfer?.files[0], on = desk && !e.defaultPrevented && e.dataTransfer ? desk.over(e) : null
  if (on && !typingIn(e.composedPath()[0])) { e.preventDefault(); return void desk!.paste(hold(e.dataTransfer!), on.key, { x: Math.round(on.at.x), y: Math.round(on.at.y) }) }
  if (!f) return
  if (f.type.startsWith('image/') && w) { e.preventDefault(); void putPicture(f, { x: e.clientX, y: e.clientY }) } else if (!APP) { e.preventDefault(); void useFile(f) }
})
/** What was dropped or pasted, kept past the moment the browser lets go of it. */
function hold(d: DataTransfer): DataTransfer {
  const c = new DataTransfer()
  for (const t of d.types) if (t !== 'Files') c.setData(t, d.getData(t))
  for (const f of d.files) c.items.add(f)
  return c
}
/** One letter alone shouldn't be able to take a page out of a document: it is typed too easily. A second press does it. */
let asked = '', askedAt = 0
function takeOut() {
  const k = doc.slideOf(doc.order[now])
  if (asked === k && Date.now() - askedAt < 5000) { asked = ''; return pages.remove([k]) }
  asked = k; askedAt = Date.now()
  w.toast(`Press X again to take out ${slides() ? 'slide' : 'page'} ${doc.numberOf(k)}.`, { label: 'Take it out', run: () => { asked = ''; pages.remove([k]) } }, 5000)
}
const typingIn = (t: EventTarget | undefined) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
// Anything pasted while reading becomes a note about the page on show. With the notes put away, a picture goes on the page itself.
addEventListener('paste', e => {
  const d = e.clipboardData
  if (!d || !w || e.defaultPrevented || typingIn(e.composedPath()[0]) || document.querySelector('dialog[open], #large')) return
  const f = [...d.files].find(x => x.type.startsWith('image/')), here = doc.order[now], paper = !paired() && doc.typable(here) && !strip(here), open = paired() || isNotes(here) || paper
  if ((!open || (paper && w.mode === 'draw')) && f && !d.getData('text/plain').trim()) { e.preventDefault(); return void putPicture(f) }
  if (!d.types.length) return
  e.preventDefault()
  const kept = hold(d)
  void (async () => {
    const k = await notes()
    if (!open) await pair(true)
    // On paper it goes under what is there, and can be moved at once.
    if (paper) { if (w.mode === 'draw') w.setMode('browse'); layTyping(here) }
    const stood = k.chosen.length ? null : k.waitingAt, at = k.chosen.length ? null : stood ?? k.under(); await k.paste(kept, at?.key, at && (stood || isNotes(at.key)) ? { x: Math.round(at.at.x), y: Math.round(at.at.y) } : undefined)
  })()
})
for (const what of ['copy', 'cut'] as const) addEventListener(what, e => {
  if (!desk || desk.editing || typingIn(e.composedPath()[0]) || !getSelection()?.isCollapsed) return
  const c = desk.copied()
  if (!c || !e.clipboardData) return
  e.preventDefault()
  e.clipboardData.setData('application/x-kalam-notes', JSON.stringify(c)); e.clipboardData.setData('text/plain', bar!.textOf(desk.at!, new Set(c.board.cards.map(x => x.id)))); e.clipboardData.setData('text/html', desk.htmlOf(c.board))
  if (what === 'cut') desk.erase(true)
})

async function main() {
  const q = new URLSearchParams(location.search), from = q.get('from')
  try {
    meta = await find(q)
    doc = await Doc.open(meta)
  } catch (e) { return say(reason(e as Error)) }
  document.body.classList.remove('loading')
  history.replaceState(null, '', `?id=${encodeURIComponent(meta.id)}`)
  tell('title', { id: meta.id, title: meta.title })
  { const c = coverOf(meta); keepTo(EDGE_OF[c.cloth], c.way) }
  if (APP) document.body.prepend(h('div', { id: 'ground', 'aria-hidden': 'true', html: groundSvg('river') }))

  const title = $<HTMLInputElement>('title')
  title.value = document.title = meta.title; title.hidden = false
  title.addEventListener('change', () => { meta.title = title.value.trim() || meta.title; title.value = document.title = meta.title; keep(); tell('title', { id: meta.id, title: meta.title }); tell('changed') })
  title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur() })

  sayView()
  zoom = fitted(doc.page(doc.order[0]))
  w = new Writer(env)
  panel = new Panel(pages, $('panel'))
  const room = () => { document.body.classList.toggle('paneled', side() > 0); clearings(); document.body.style.setProperty('--pane', paired() ? `${wide()}px` : '0px') }
  { const saved = await kv.get<{ part?: number }>('beside'); if (saved?.part) part = saved.part }
  if (meta.notes || meta.beside || meta.typed) await notes()
  layPages()
  await w.start()
  room(); percent(); $('controls').hidden = $('tools').hidden = false
  // With notes beside the page there is as much to press and move as to write on.
  w.showBar(true); w.setMode(meta.beside ? 'browse' : 'draw'); panel.render()
  if (slides()) await go(0)
  rail()
  pickedWords({
    on: () => w.mode === 'browse' && !document.querySelector('#maker, #wall, #large'), highlight: l => w.highlight(l.map(r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))),
    note: (text, el, at) => void notes().then(() => {
      const key = el.dataset.sheet!, p = doc.page(key), r = el.getBoundingClientRect(), z = zoomOf(key), x = p.own.w * z, y = p.own.h * z
      return bar!.quote(text, key, { x: (at.x - r.x) / x, y: (at.y - r.y) / y, w: at.width / x, h: at.height / y })
    }),
  })
  // Reading words off pages that are pictures waits until nobody is writing.
  for (const t of ['pointerdown', 'pointerup', 'keydown', 'wheel', 'scroll'] as const) addEventListener(t, () => { stirred = performance.now() }, { capture: true, passive: true })
  addEventListener('pointermove', e => { if (e.buttons) stirred = performance.now() }, { capture: true, passive: true })
  const eyes = new Eyes(doc, { now: () => doc.order[now], quiet: () => still(1500), read: keys => {
    for (const k of keys) { const el = doc.page(k) && doc.order.includes(k) ? elOf(k) : null; if (el?.querySelector(':scope > canvas')) void layWords(doc.page(k)) }
    panel.read(eyes.left); if (keys.length) tell('read', meta.id)
  } })
  void eyes.start()
  // Typing on paper should be ready by the time it is asked for.
  if (doc.slides().some(k => doc.typable(k))) void notes()
  // A link to one page, by its number in the PDF as it came.
  const goTo = (n: string) => { const k = doc.page(n) ? n : doc.slides()[+n - 1]; if (k) void goto(k) }
  w.onChange(() => { if (w.doc.unsaved) tell('unsaved', true) })
  Object.assign(window, { goto: goTo, flush: async () => { await desk?.flush(); await w.flush() }, reader: { get doc() { return doc }, get w() { return w }, get desk() { return desk }, get bar() { return bar } }, absorb: async (c: Partial<Meta>) => {
    Object.assign(meta, c)
    if (c.cover) { keepTo(EDGE_OF[c.cover.cloth], c.cover.way); tell('cloth', c.cover) }
    if (c.title) { $<HTMLInputElement>('title').value = document.title = c.title; tell('title', { id: meta.id, title: c.title }) }
    await putMeta({ ...meta, count: w.doc.size })
  } })
  if (meta.beside) await pair(true, true)
  /** Where an address leads inside this document: a page, one note, or a round of recall. */
  const arrive = async (at: URLSearchParams) => {
    const n = at.get('page'), card = at.get('card')?.split('|'), round = at.get('recall')
    if (n) goTo(n)
    if (card) { const d = await notes(); if (doc.page(card[0]) || doc.boards.has(card[0])) await d.show(card[0], card[1]) }
    if (round) { await notes(); (await import('../notes/recall')).recall(desk!, bar!, round as Which) }
  }
  Object.assign(window, {
    arrive: (s: string) => void arrive(new URLSearchParams(s)),
    takeSheet: () => (!paired() && doc.typable(doc.order[now]) ? {
      label: `Put this sheet on page ${doc.numberOf(doc.order[now])}`, why: 'As a picture, under what is there',
      async run(p: Blob) {
        const d = await notes(), k = doc.order[now], data = new DataTransfer()
        layTyping(k); data.items.add(new File([p], 'Rough work.png', { type: p.type })); await d.paste(data, k)
        return `It’s on page ${doc.numberOf(k)} now.`
      },
    } : {
      label: `Put this sheet with the notes for ${slides() ? 'slide' : 'page'} ${doc.numberOf(doc.slideOf(doc.order[now]))}`, why: 'As a picture, on its white note slide',
      async run(p: Blob) {
        const d = await notes(), data = new DataTransfer()
        if (!paired()) await pair(true)
        data.items.add(new File([p], 'Rough work.png', { type: p.type })); await d.paste(data)
        return `It’s with the notes for ${slides() ? 'slide' : 'page'} ${doc.numberOf(doc.slideOf(doc.order[now]))} now.`
      },
    }),
    async amendNote(key: string, card: string, c: Partial<Card>) { const d = await notes(); if (!doc.boards.has(key)) return false; d.change(key, amend(doc.boardOf(key), card, c)); await d.flush(); return true },
  })
  setTimeout(() => void arrive(q))
  const lighten = () => { if (isDark(meta.paper) && luminance(w.color ?? '#ffffff') < 0.35) w.setColor('#ffffff') }
  lighten()
  if (from && meta.kind === 'pdf') await bringOver(from)

  w.onChange(() => {
    desk?.inked(); runOn(); skirts(); panel.inked()
  })
  if (meta.kind === 'book') {
    const pick = $<HTMLSelectElement>('paper')
    pick.replaceChildren(...PAPERS.map(p => new Option(p.label, p.id, false, p.id === meta.paper)))
    $('paperbox').hidden = false
    pick.addEventListener('change', () => {
      meta.paper = pick.value as Paper; keep()
      for (const k of doc.slides()) repaint(k)
      desk?.reseat(); panel.render(true); lighten(); pick.blur()
    })
  }

  stage.addEventListener('pointerdown', e => { const k = (e.target as Element).closest<HTMLElement>('.sheet[data-sheet]')?.dataset.sheet; if (!slides() && paired() && k && doc.order[now] !== k) { held = { key: k, y: scrollY }; now = doc.order.indexOf(k); mark() } })
  beside.addEventListener('scroll', () => trim(stack, beside), { passive: true }); addEventListener('scroll', () => trim(stage, document.scrollingElement!), { passive: true })
  addEventListener('scroll', () => { if (!slides()) { landed(); const i = scrolledTo(); if (i !== now) { now = i; mark() } } }, { passive: true })
  const zoomBy = (k: number) => { custom = true; setZoom(zoom * k) }
  $('in').onclick = () => zoomBy(1.2); $('out').onclick = () => zoomBy(1 / 1.2)
  $('zoom').onclick = () => { custom = false; refit() }
  $('prev').onclick = () => void step(-1); $('next').onclick = () => void step(1)
  $('notes').onclick = () => void pair(!paired()); $('type').onclick = () => void typeHere()
  $('view').onclick = () => setView(slides() ? 'scroll' : 'slides')
  $('save').onclick = () => menu($('save'), env.exports.filter(x => x.when?.(w) ?? true).map(x => ({ label: x.label, hint: typeof x.hint === 'function' ? x.hint(w) : x.hint, run: () => void w.bar.saveAs(x.id) })))
  $('present').onclick = () => { if (!slides()) setView('slides'); void document.documentElement.requestFullscreen() }
  $('add').onclick = () => addMenu($('add'), doc.order[now])
  $('pages').onclick = () => { panel.toggle(); $('pages').setAttribute('aria-expanded', String(panel.open)); room(); if (paired()) fitPair(); else if (!custom) refit(); w.relayout() }
  const num = $<HTMLInputElement>('page')
  num.onchange = () => { const n = parseInt(num.value), all = doc.slides(); if (n) void goto(all[Math.max(0, Math.min(all.length - 1, n - 1))]); num.blur(); mark() }
  num.onkeydown = e => { if (e.key === 'Enter') num.blur() }
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('full', !!document.fullscreenElement)
    room(); mark(); custom = false; if (paired()) fitPair(); else refit()
  })
  // Pinching on the trackpad, or ⌃ with the wheel, makes whatever is under the pointer bigger or smaller.
  addEventListener('wheel', e => {
    if (!e.ctrlKey) return
    e.preventDefault()
    const k = Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.01), t = document.elementsFromPoint(e.clientX, e.clientY)
    if (paired() && t.some(x => x === beside)) { auto = false; mag = Math.max(0.15, Math.min(6, mag * k)); zoomPane({ x: e.clientX, y: e.clientY }) } else if (t.some(x => x === stage || x.classList.contains('sheet'))) { custom = true; setZoom(zoom * k, { x: e.clientX, y: e.clientY }) }
  }, { passive: false })
  // The edge between the page and its notes can be dragged, and a double press puts it back in the middle.
  const split = $('split')
  split.addEventListener('pointerdown', e => {
    if ((e.target as HTMLElement).closest('button')) return
    e.preventDefault(); split.setPointerCapture(e.pointerId); document.body.classList.add('splitting')
    let queued = 0
    const move = (m: PointerEvent) => { alone = false; part = Math.max(0.18, Math.min(0.85, (innerWidth - m.clientX) / (innerWidth - side()))); cancelAnimationFrame(queued); queued = requestAnimationFrame(() => { document.body.style.setProperty('--pane', `${wide()}px`); for (const el of stack.querySelectorAll<HTMLElement>('.noted')) size(doc.page(el.dataset.own!)); if (!custom) { zoom = fitted(doc.page(doc.order[now])); for (const k of laid()) size(doc.page(k)) } w.relayout() }) }
    split.addEventListener('pointermove', move)
    split.addEventListener('pointerup', () => { split.removeEventListener('pointermove', move); cancelAnimationFrame(queued); document.body.classList.remove('splitting'); void kv.set({ beside: { part } }); fitPair() }, { once: true })
  })
  const share = (p: number) => { alone = false; part = p; void kv.set({ beside: { part } }); fitPair() }
  split.addEventListener('dblclick', () => share(0.5))
  $('tuck-page').onclick = () => share(part > 0.7 ? 0.5 : 0.8); $('tuck-notes').onclick = () => { if (part < 0.35) void pair(false); else share(part > 0.7 ? 0.5 : 0.26) }
  let sizing = 0
  const settle = () => { clearTimeout(sizing); room(); if (paired()) fitPair(); else if (!custom) refit() }
  Object.assign(window, { settle })
  addEventListener('resize', () => { clearTimeout(sizing); sizing = window.setTimeout(settle, 120) })

  addEventListener('keydown', e => {
    const t = e.composedPath()[0]
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); if (!panel.open) $('pages').click(); return panel.find() }
    if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); return void pair(!paired()) }
    const typing = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable)
    // The pen answers to these itself; while it is put down they still have to work.
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing && w.mode === 'browse') { e.preventDefault(); if (e.shiftKey) w.redo(); else w.undo(); return }
    if (e.metaKey || e.ctrlKey || e.altKey || typing || document.querySelector('#aim, #large, #wall, #maker, .menu')) return
    if (w.mode === 'browse' && e.key.toLowerCase() === 'p') return w.setMode('draw')
    if (panel.has(t)) return
    const c = e.key.toLowerCase()
    if (w.mode === 'browse' && c === 'b') return void pair(!paired())
    if (w.mode === 'browse' && c === 'n' && paired()) { e.preventDefault(); desk!.add('free', desk!.target(), null); return }
    if (w.mode === 'browse' && c === 'n' && doc.typable(doc.order[now])) { e.preventDefault(); return void typeHere() }
    if (w.mode === 'browse' && c === 's') return void notes().then(() => bar!.snip())
    if (w.mode === 'browse' && c === 'k') { e.preventDefault(); return void readyMade() }
    if (c === 'x' && !desk?.has(t) && !e.repeat) return takeOut()
    asked = ''
    if (w.mode === 'browse' && c === 't') { w.setTool('text'); return w.setMode('draw') }
    const by = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1, ...(slides() && { ArrowDown: 1, ArrowUp: -1, ' ': e.shiftKey ? -1 : 1 }) }[e.key]
    if (by && !(e.key === ' ' && t instanceof HTMLButtonElement)) { e.preventDefault(); void step(by) }
    else if (e.key === 'Home') { e.preventDefault(); void go(0) } else if (e.key === 'End') { e.preventDefault(); void go(doc.order.length - 1) }
  })
}
if (!inExtension) document.documentElement.classList.add('mac')
if (APP) void dress(); else dressPlainly()
enliven()
if (!APP) onOwnPage()
void main()
