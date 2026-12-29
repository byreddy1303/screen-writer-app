import { darkSpot, toneOf, tonesHere } from './dark'
import { above, artOf, findPath, foreign, inFrame, joinPath, joinShadow, meet, pictureOf, rectOf, reported, reportOf, stackAt, windowOf } from './frames'
import type { Anchor, Pt, Rect } from './types'
import { agrees, around, flat, headOf, letterAt, namesOf, seek, sortOf, squash, type Flat } from './words'

export { OURS } from './frames'
/** The page's own elements under a point, topmost first. */
export const elementsAt = (x: number, y: number): Element[] => stackAt(x, y)

function canScroll(el: Element): boolean {
  const doc = el.ownerDocument
  if (el === doc.scrollingElement || el === doc.documentElement) return foreign(el) && el === doc.scrollingElement && el.scrollHeight > el.clientHeight + 1
  if (el.scrollHeight <= el.clientHeight + 1) return false
  const cs = getComputedStyle(el)
  if (el === doc.body && getComputedStyle(doc.documentElement).overflowY === 'visible') return false
  return /auto|scroll|overlay/.test(cs.overflowY)
}

/** Any scrolling box under the point, however small. Used to pass wheel movement through. */
export function scrollerAt(x: number, y: number): Element | null {
  for (let el: Element | null = elementsAt(x, y)[0] ?? null; el; el = above(el)) if (canScroll(el)) return el
  return null
}

/** A box that keeps its contents behind its own edges and can scroll them, whether or not there is enough to scroll yet. */
function isBox(el: Element): boolean {
  const doc = el.ownerDocument
  if (el === doc.scrollingElement || el === doc.documentElement) return false
  const cs = getComputedStyle(el), flow = `${cs.overflowX} ${cs.overflowY}`
  if (flow === 'visible visible' || el.clientHeight < 24 || el.clientWidth < 24) return false
  if (el === doc.body && getComputedStyle(doc.documentElement).overflowY === 'visible') return false
  if (/auto|scroll|overlay/.test(flow)) return true
  // Some sites hide the real scrollbar and draw their own.
  return /hidden/.test(flow) && (el.scrollTop !== 0 || el.scrollLeft !== 0 || (el.scrollHeight > el.clientHeight + 24 && el.clientHeight >= 80))
}

/** Something with its own idea of what stays still: `in` a scrolling box, or `on` a bar that sticks. */
export interface Home { how: 'in' | 'on'; el: Element }

/** Every home around an element, innermost first. Things inside frames are followed one by one instead, so only the frame's own place counts. */
export function homesOf(el: Element | null): Home[] {
  const out: Home[] = []
  while (el && foreign(el)) el = above(el)
  for (; el && el !== document.documentElement; el = above(el)) {
    if (isBox(el)) out.push({ how: 'in', el })
    if (/fixed|sticky/.test(getComputedStyle(el).position)) out.push({ how: 'on', el })
  }
  return out
}

/**
 * Choose where ink belongs: the innermost home that holds nearly all of it.
 * Ink that runs past the edge of a small box belongs to whatever is around it,
 * or it would be cut off. `share` says how much of the ink lies in a rectangle.
 */
export function chooseHome(x: number, y: number, share: (r: Rect) => number): { home: Home | null; around: Element | null } {
  let around: Element | null = null
  for (const home of homesOf(elementsAt(x, y)[0] ?? null)) {
    const { how, el } = home
    if (how === 'on') { if (share(rectOf(el)) >= 0.6) return { home, around }; around = above(el); continue }
    if (share(viewOf(el)) >= 0.92) return { home, around }
    around = el
  }
  return { home: null, around }
}

/** The part of the window a scrolling box shows its contents in. */
export function viewOf(el: Element): Rect {
  const r = rectOf(el), own = { x: r.x + el.clientLeft, y: r.y + el.clientTop, w: el.clientWidth, h: el.clientHeight }, w = windowOf(el)
  return w ? meet(own, w) : own
}

export function pathTo(el: Element): string {
  const parts: string[] = [], doc = el.ownerDocument
  const root = el.getRootNode()
  if (root.nodeType === 11 && 'host' in root) return joinShadow(pathTo((root as ShadowRoot).host), el)
  if (foreign(el)) return joinPath(pathTo(doc.defaultView!.frameElement!), localPath(el, doc, parts))
  return localPath(el, doc, parts)
}
function localPath(el: Element, doc: Document, parts: string[]): string {
  for (let e: Element | null = el; e && e !== doc.documentElement; e = e.parentElement) {
    if (e === doc.body) { parts.unshift('body'); break }
    // An id is a good landmark unless it looks machine-made, such as ":r3:" or "ember1042".
    if (e.id && !/\d{3,}|[:.]/.test(e.id) && doc.querySelectorAll('#' + CSS.escape(e.id)).length === 1) {
      parts.unshift('#' + CSS.escape(e.id)); break
    }
    let i = 1
    for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.localName === e.localName) i++
    parts.unshift(`${CSS.escape(e.localName)}:nth-of-type(${i})`)
  }
  return parts.join('>') || 'html'
}

export const find = findPath

const sigOf = (el: Element) => (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24)

/**
 * A slide, picture or video under the point, big enough to be written on. Ink
 * on one grows and shrinks with it. A canvas counts even beneath other things,
 * because PDF viewers lay invisible text over theirs.
 */
export function graphicAt(x: number, y: number, slides: boolean): Element | null {
  return elementsAt(x, y).find((el, i) => {
    // Compared by name, because an element from a frame isn't an instance of this window's classes.
    if (!(el.localName === 'canvas' || ((i === 0 || slides) && /^(img|video)$/.test(el.localName)))) return false
    const r = rectOf(el)
    return r.w >= 240 && r.h >= 135
  }) ?? null
}

/** Whether what's behind a point is dark. Looks at the actual pixels of a slide, picture or video where the browser allows it. */
export function darkAt(x: number, y: number): boolean {
  const all = elementsAt(x, y), frame = all[0], told = frame && reportOf(frame)
  const art = told?.tones && artOf(frame)
  if (art) return darkSpot(told.tones!, art, x, y)
  const pic = graphicAt(x, y, true) ?? all.map(sheetUnder).find(Boolean)?.querySelector('canvas'), seen = pic && tonesHere(pic)
  if (seen) return darkSpot(seen, pictureOf(pic), x, y)
  for (const el of [...all, document.body, document.documentElement]) {
    const c = el && toneOf(getComputedStyle(el).backgroundColor)
    if (c && c.solid >= 0.5) return c.light < 0.4
  }
  return matchMedia('(prefers-color-scheme: dark)').matches && /dark/.test(getComputedStyle(document.documentElement).colorScheme)
}

/** The page something is on. A note slide can grow to the left and upwards, so ink there is measured from a mark on the corner it began with. */
export const sheetUnder = (e: Element | null | undefined): Element | null => { const s = e?.closest('[data-sheet], [data-own]') ?? null; return s?.hasAttribute('data-own') ? s.querySelector(':scope > [data-sheet]') : s }
/** In a typed note it is the editor that knows its letters. It tells through this. */
export interface Print {
  /** Where a letter of a block is in the window. */
  place(block: Element, at: number): Pt | null
  /** The letter nearest a point, and whether the point is on it rather than beside its line. */
  letter(block: Element, x: number, y: number): { at: number; x: number; y: number; on: boolean } | null
  /** The words that a stroke of this size marks: their first letter, and where they end. `line` is the height of the line it is on, if it is on one. */
  words(block: Element, r: Rect, line: number | null): { at: number; to: number; x: number; y: number } | null
}
let print: Print | null = null
export const setPrint = (p: Print | null) => { print = p }

/**
 * Glue a point to the page. Prefers the exact character beneath it, so ink
 * follows a word when text re-wraps; otherwise the element beneath it.
 * `origin` is where the layer's 0,0 is on screen. `marks` is the size of a
 * stroke that marks the words it lies on, and the height of their line.
 */
export function makeAnchor(x: number, y: number, origin: Pt, slides = false, around: Element | null = null, home: Element | null = null, marks: { r: Rect; line: number | null } | null = null): Anchor | undefined {
  const page = elementsAt(x, y).map(sheetUnder).find(Boolean) ?? sheetUnder(nearest('[data-sheet], [data-own]', x, y, el => scrollerOf(el) === home))
  if (page) {
    const r = page.getBoundingClientRect()
    return { path: `[data-sheet="${page.getAttribute('data-sheet')}"]`, x: r.left - origin.x, y: r.top - origin.y, w: r.width }
  }
  if (document.querySelector('[data-note]')) {
    // In a typed note, ink belongs to its paragraph, which keeps its id however the text around it changes.
    const block = elementsAt(x, y).map(e => e.closest('[data-id]')).find(Boolean) ?? nearest('[data-id]', x, y)
    if (!block) return undefined
    // And in that to the words it marks, or else to the letter it is on, or beside.
    const r = block.getBoundingClientRect(), path = `[data-id="${block.getAttribute('data-id')}"]`, l = print?.letter(block, x, y), m = l?.on && marks ? print!.words(block, marks.r, marks.line) : null
    if (m) return { path, at: m.at, to: m.to, x: m.x - origin.x, y: m.y - origin.y }
    if (l) return { path, at: l.at, ...(!l.on && { side: true as const }), x: (l.on ? l.x : r.left) - origin.x, y: l.y - origin.y }
    return { path, x: r.left - origin.x, y: r.top - origin.y }
  }
  if (around && around !== document.documentElement && around !== document.body) {
    // Ink that spills out of a small box is glued to the box, not to what scrolls inside it.
    const r = rectOf(around)
    return { path: pathTo(around), ...known(around, home), x: r.x - origin.x, y: r.y - origin.y }
  }
  const top = graphicAt(x, y, slides)
  // Long PDF viewers throw canvases away when they scroll off, but keep the page around them.
  const pic = top?.closest('.page[data-page-number]') ?? top
  if (pic) {
    const r = pictureOf(pic)
    return { path: pathTo(pic), ...known(pic, home, null), x: r.x - origin.x, y: r.y - origin.y, w: r.w, h: r.h }
  }
  const el = elementsAt(x, y)[0], told = el && reportOf(el)
  if (told) {
    const path = joinPath(pathTo(el), told.art ? '@art' : '@doc'), r = reported(path, el)
    if (r) return { path, x: r.x - origin.x, y: r.y - origin.y, ...(told.art && { w: r.w, h: r.h }) }
  }
  if (el && foreign(el)) {
    const r = rectOf(el)
    return { path: pathTo(el), sig: sigOf(el), x: r.x - origin.x, y: r.y - origin.y }
  }
  if (!el || el === document.documentElement || el === document.body) return undefined

  const at = wordAt(x, y, el)
  if (at) {
    const host = at.node.parentElement!, i = [...host.childNodes].indexOf(at.node as ChildNode), r = charRect(at.node, at.offset)!
    return { path: pathTo(host), text: [i, at.offset], sig: sigOf(host), ...known(host, home, at), x: r.left - origin.x, y: r.top - origin.y }
  }
  const block = blockBy(el, x, y) ?? el, r = block.getBoundingClientRect()
  return { path: pathTo(block), sig: sigOf(block), ...known(block, home), x: r.left - origin.x, y: r.top - origin.y }
}

/** The word a point is on, or close beside. */
function wordAt(x: number, y: number, el: Element): { node: Text; offset: number } | null {
  const caret = caretAt(x, y, el), host = caret?.node.parentElement
  if (!caret || !host || !(el === host || el.contains(host) || host.contains(el))) return null
  const r = charRect(caret.node, caret.offset)
  // The browser offers the nearest text even when it is far away; only trust it close by.
  return r && Math.abs(r.top + r.height / 2 - y) < r.height * 2.5 && x > r.left - 60 && x < r.right + 60 ? caret : null
}

/** What else is remembered about a place on a website: the names around it, and its words. A box is known by the words it begins with, a picture (null) by none. */
function known(el: Element, home: Element | null, at?: { node: Text; offset: number } | null): Pick<Anchor, 'names' | 'near'> {
  if (foreign(el) || document.querySelector('[data-sheet]')) return {}
  const names = namesOf(el, home), scope = home?.contains(el) ? home : document.body, node = at === undefined ? first(el) : at?.node
  const near = node && around(node, at?.offset ?? node.data.search(/\S/), scope)
  return { ...(names.length && { names }), ...(near && { near }) }
}

const BLOCKS = 'p,li,h1,h2,h3,h4,h5,h6,pre,blockquote,td,th,dt,dd,figure,figcaption,summary,img,video,canvas,label,button'
/**
 * Written in an empty place, such as a margin: the nearest paragraph. The box
 * that is really there may hold the whole page, and its corner moves whenever
 * anything in it grows. What is level with the ink counts as nearer than what
 * is above or below, because pages mostly change by moving up and down.
 */
function blockBy(el: Element, x: number, y: number): Element | null {
  const all = el.getBoundingClientRect()
  // A small box is a good enough landmark by itself.
  if (all.height < 260 && all.width < 900) return null
  let best: Element | null = null, least = Infinity, looked = 0
  for (const b of el.querySelectorAll(BLOCKS)) {
    if (++looked > 4000) break
    const r = b.getBoundingClientRect()
    if (r.width < 8 || r.height < 8 || r.bottom < -200 || r.top > innerHeight + 200) continue
    const far = Math.max(r.left - x, 0, x - r.right) * 0.35 + Math.max(r.top - y, 0, y - r.bottom)
    if (far < least) { least = far; best = b }
  }
  return least < 420 ? best : null
}

/* ---------- finding it again ---------- */

/** Where the thing that ink is glued to is now. Strokes glued to the same thing share this. */
interface Spot {
  key: string
  a: Anchor
  el: Element | null
  /** The piece of text and the letter in it, for ink on a word, and what that text said when last looked at. */
  node: Text | null; off: number; say: string
  /** The message it is in, if that has a name. Lists use the same box for another message later. */
  own: string
  /** Found only by how its element begins, which another message may do as well. */
  guess: boolean
  /** It has been in the page since the page was opened. */
  seen: boolean
  /** When it was taken away. */
  gone: number
  /** The round in which the whole page was last searched for it, and how often that has been in vain. */
  asked: number; vain: number
}
let spots = new Map<string, Spot>()
const mine = new WeakMap<Anchor, Spot>()
let round = 1, called = new Map<string, Element | null>(), sorts = new Map<string, Element[]>(), flats = new Map<Node, Flat>()
/** Something in the page has changed, so nothing noted down about it can be relied on. */
export const stale = () => { if (called.size) called = new Map(); if (sorts.size) sorts = new Map(); if (flats.size) flats = new Map() }
/** It is worth looking everywhere again for what couldn't be found: `all` of it, however often that has been in vain. */
export const lookAgain = (all = false) => { round++; stale(); if (all) for (const s of spots.values()) s.vain = 0 }
/** Only this ink is left. */
export function keepOnly(all: Iterable<Anchor>) { const next = new Map<string, Spot>(); for (const a of all) { const s = mine.get(a); if (s) next.set(s.key, s) } spots = next }

const heads = new Map<string, string>()
const head = (name: string) => { let h = heads.get(name); if (h === undefined) heads.set(name, (h = headOf(name))); return h }
const named = (name: string) => { const own = head(name); let el = called.get(own); if (el === undefined) called.set(own, (el = document.querySelector(own))); return el }
const series = new Map<string, string | null>()
/** The messages, posts or rows of the same sort as the one an anchor is in, in the page's order. */
const kin = (name: string) => { let sort = series.get(name); if (sort === undefined) series.set(name, (sort = sortOf(name))); if (!sort) return []; let l = sorts.get(sort); if (!l) sorts.set(sort, (l = [...document.querySelectorAll(sort)])); return l }
const flatOf = (n: Node): Flat => { let f = flats.get(n); if (!f) flats.set(n, (f = flat(n))); return f }

function spotOf(a: Anchor, home: Element | null = null): Spot {
  let s = mine.get(a)
  if (!s) {
    const key = JSON.stringify([a.path, a.text, a.sig, a.near, a.names])
    s = spots.get(key)
    if (!s) spots.set(key, (s = { key, a, el: null, node: null, off: 0, say: '', own: a.names?.[0] && sortOf(a.names[0]) ? headOf(a.names[0]) : '', guess: false, seen: false, gone: 0, asked: 0, vain: 0 }))
    mine.set(a, s)
  }
  if (s.el) { if (stands(s)) return s; lose(s) }
  // What has been looked for many times is looked for less often. If it comes into the page, that is noticed at once (refind).
  if (s.asked === round || (s.vain > 5 && round % 8)) return s
  s.asked = round
  if (!spots.has(s.key)) spots.set(s.key, s)
  if (hunt(s, home)) { s.seen = true; s.vain = 0 } else s.vain++
  return s
}
function lose(s: Spot) { s.el = s.node = null; s.asked = s.vain = 0; s.gone = performance.now() }

/** Whether what was found is still in the page and still says the same just there. */
function stands(s: Spot): boolean {
  const { el, node, off, say } = s
  if (!el!.isConnected || !el!.ownerDocument.defaultView) return false
  if (!s.a.text) return !s.own || !!el!.closest(s.own)
  if (!node?.isConnected) return false
  const { data } = node
  if (data === say) return true
  // Text that is still being written only grows. The letters around the spot tell whether they are the same ones.
  const from = Math.max(0, off - 8), was = say.slice(from, off + 8)
  if (data.slice(from, from + was.length) !== was) return false
  s.say = data
  return true
}

function hold(s: Spot, el: Element, node: Text | null = null, off = 0): true {
  s.el = el; s.node = node; s.off = off; s.say = node?.data ?? ''; s.guess = false
  return true
}

/** Take an element if it is the one that was written on. */
function fits(s: Spot, el: Element | null): boolean {
  const { text, sig, near } = s.a
  if (!el) return false
  if (text) {
    const node = el.childNodes[text[0]]
    // By its type, because text from a frame isn't an instance of this window's classes.
    if (node?.nodeType !== 3 || text[1] >= (node as Text).data.length) return false
    if (near ? !agrees(node as Text, text[1], near) : sig !== undefined && !starts(sigOf(el), sig)) return false
    return hold(s, el, node as Text, text[1])
  }
  if (sig !== undefined && !starts(sigOf(el), sig)) return false
  return hold(s, el)
}
/** The same beginning, though one of them may have been read while it was still being written. */
const starts = (now: string, then: string) => now === then || (then.length > 2 && now.startsWith(then)) || (now.length > 7 && then.startsWith(now))

/** Search the whole page. */
function hunt(s: Spot, home: Element | null): boolean {
  const { path, names, near, sig } = s.a
  let here = false
  for (const n of names ?? []) {
    const own = named(n)
    if (!own) continue
    if (fits(s, find(n)) || (near && search(s, flatOf(own), home))) return true
    here ||= kin(n).length > 1
  }
  // Its own message is in the page, but empty or with other words in it. The same words anywhere else belong to another.
  if (here) return false
  const el = find(path), scope = home?.isConnected && !foreign(home) ? home : document.body
  if (inFrame(path) || path.startsWith('[data-')) return fits(s, el)
  if (away(s)) return !!near && s.vain < 2 && search(s, flatOf(scope), home, 0.8)
  if (fits(s, el)) return true
  if (near ? search(s, flatOf(scope), home) || (scope !== document.body && search(s, flatOf(document.body), home)) : sig && begun(s, flatOf(scope))) return true
  // In its old place, with the words only a little different, such as "3 hours ago".
  return !!el && !s.a.text && !!sig && alike(sigOf(el), sig) && hold(s, el)
}
/** Its own message isn't in the page, though others are: it isn't loaded. */
const away = (s: Spot) => { const { names } = s.a; return !!names && !names.some(named) && names.some(n => kin(n).length > 0) }
/**
 * A message that has just been written can be given another name when it is
 * finished. So ink whose message isn't there may be found in another, but only
 * in one of the newest, at either end of the list.
 */
function newest(s: Spot, node: Node): boolean {
  const n = s.a.names?.findLast(n => kin(n).length > 0)
  if (!n || named(n)?.contains(node)) return true
  const all = kin(n).filter((e, _, l) => !l.some(o => o !== e && o.contains(e))), i = all.findIndex(e => e.contains(node))
  return i < 2 || i > all.length - 3
}

function alike(a: string, b: string): boolean {
  const x = a.toLowerCase().split(' '), y = new Set(b.toLowerCase().split(' '))
  return x.length > 1 && x.filter(w => y.has(w)).length >= Math.max(x.length, y.size) / 2
}

/** Look for the remembered words. `least` is how much of them has to be there. */
function search(s: Spot, f: Flat, home: Element | null, least = 0.45): boolean {
  const { near, text, path } = s.a, r = seek(f.text, near!)
  if (!r.at.length || r.fit < least || r.fit * (near![0].length + near![1].length) < 3) return false
  const o = r.at.length > 1 ? startOf(home) : null
  let best: [Text, number] | null = null, far = Infinity
  for (const i of r.at.slice(0, 40)) {
    // The letter before the spot may be all there is left, when the words after it are gone.
    const at = letterAt(f, i) ?? letterAt(f, i - 1)
    if (!at?.[0].parentElement || !newest(s, at[0])) continue
    // The same words several times over: the one nearest to where the ink was.
    const c = o && charRect(at[0], at[1]), d = c ? Math.hypot(c.x - o.x - s.a.x, c.y - o.y - s.a.y) : 1e9
    if (d < far) { far = d; best = at }
  }
  if (!best) return false
  const host = best[0].parentElement!
  if (text) return hold(s, host, best[0], best[1])
  // Glued to a box: the outermost one of its kind that begins with these words.
  const tag = path.match(/(?:^|>)([a-z][\w-]*)[^>]*$/i)?.[1]
  let box: Element = host
  for (let e: Element | null = host; e && e !== document.body && first(e) === best[0]; e = e.parentElement) if (e.localName === tag) { box = e; break }
  return hold(s, box)
}
/** Where the contents of a scrolling box begin, or the page. */
function startOf(home: Element | null): Pt {
  if (!home || foreign(home)) return { x: -scrollX, y: -scrollY }
  const r = rectOf(home)
  return { x: r.x + home.clientLeft - home.scrollLeft, y: r.y + home.clientTop - home.scrollTop }
}
const first = (e: Element): Text | null => { const w = e.ownerDocument.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let t = w.nextNode() as Text | null; t; t = w.nextNode() as Text | null) if (squash(t.data)) return t; return null }

/** Ink from before 2.4.1 knows only how its element began. Good enough if just one of that kind begins so. */
function begun(s: Spot, f: Flat): boolean {
  const { path, sig, text } = s.a, want = squash(sig!), tag = path.match(/(?:^|>)([a-z][\w-]*)[^>]*$/i)?.[1], hits = new Set<Element>()
  if (want.length < 6 || !tag) return false
  for (let i = f.text.indexOf(want), k = 0; i >= 0 && k < 60; i = f.text.indexOf(want, i + 1), k++) {
    const at = letterAt(f, i)
    if (!at || squash(at[0].data.slice(0, at[1]))) continue
    for (let e: Element | null = at[0].parentElement; e && e !== document.body && first(e) === at[0]; e = e.parentElement) if (e.localName === tag) { hits.add(e); break }
  }
  if (hits.size !== 1) return false
  const [el] = hits, node = text && el.childNodes[text[0]]
  if (text && !(node instanceof Text && text[1] < node.data.length)) return false
  hold(s, el, text ? (node as Text) : null, text?.[1])
  return (s.guess = true)
}

/**
 * New words have come into the page. See at once whether any ink was waiting
 * for them, so that it is there in the same frame as they are. This runs with
 * every few letters of an answer, so it looks no further than what is new.
 */
export function refind(fresh: Element[]): boolean {
  const waiting: Spot[] = [], now = performance.now()
  for (const s of spots.values()) { if (s.el && !stands(s)) lose(s); if (!s.el && !inFrame(s.a.path)) waiting.push(s) }
  if (!waiting.length) return false
  // Of things inside one another, the outer one is enough.
  const all = new Set(fresh), roots = fresh.filter(e => { if (!e.isConnected) return false; for (let o = e.parentElement; o; o = o.parentElement) if (all.has(o)) return false; return true })
  let any = false, here = new Map<string, Element | null>(), from: Element | null = null
  /** The message of that name which this is part of, or which is part of this. Many strokes ask for the same one. */
  const owner = (root: Element, head: string) => {
    if (from !== root) { from = root; here = new Map() }
    let e = here.get(head)
    if (e === undefined) here.set(head, (e = root.closest(head) ?? root.querySelector(head)))
    return e
  }
  for (const root of roots) for (const s of waiting) {
    if (s.el) continue
    const { names, near, sig, path } = s.a
    let is = false
    if (path.startsWith('[data-')) is = fits(s, find(path))
    else if (names?.length) {
      for (const n of names) {
        const own = owner(root, head(n))
        if (own && (fits(s, find(n)) || (near && search(s, flatOf(own), null)))) { is = true; break }
      }
      // It was here a moment ago, so its message may only have been given another name.
      is ||= !!near && now - s.gone < 1500 && search(s, flatOf(root), null, 0.8)
    } else is = near ? search(s, flatOf(root), null, 0.6) : !!sig && begun(s, flatOf(root))
    if (is) any = s.seen = true
  }
  return any
}

/** The element ink is glued to, if the page still has it. */
export const thingOf = (a: Anchor, home: Element | null = null): Element | null => spotOf(a, home).el

/** What only pages that keep a part of themselves loaded have in them. */
const PIECES = '[data-message-id],[data-turn-id],[data-turn-id-container],[data-turn-key],[data-testid^="conversation-turn"],[data-virtualized-turn],[data-testid="cellInnerDiv"],[data-testid^="virtuoso"],[data-virtuoso-scroller],[data-rocksteady-sizer],[aria-posinset],[data-index][style*="translate"],[data-index][style*="absolute"]'
const pieces = new WeakMap<Element, { yes: boolean; at: number }>()
/**
 * Whether ink whose words can't be found should wait out of sight. It should if
 * they were here and have been taken out, or if this page is known to hold
 * only the messages near view. On any other page the words may have been
 * rewritten since, and then ink in its old place is better than none.
 */
export function waits(a: Anchor, home: Element | null): boolean {
  const s = spotOf(a, home)
  if (s.el) return false
  if (s.seen || a.names?.some(n => kin(n).length > 1)) return true
  return inPieces(home)
}
/** Whether a page keeps only a part of itself loaded. */
export function inPieces(home: Element | null): boolean {
  const box = home?.isConnected && !foreign(home) ? home : document.body, now = performance.now()
  let p = pieces.get(box)
  if (!p || now - p.at > 1500) pieces.set(box, (p = { yes: !!box.querySelector(PIECES), at: now }))
  return p.yes
}

const learnt = new WeakSet<Anchor>(), lessons = new WeakMap<Anchor, number>()
/** The names and words around ink from an older version, or whose message has been given another name since. Null if there is nothing to add. */
export function relearn(a: Anchor, home: Element | null): Anchor | null {
  if (learnt.has(a)) return null
  const s = spotOf(a, home), { el } = s
  // Where only some of the messages are loaded, one that begins alike may not be the one.
  if (!el || (s.guess && inPieces(home))) return null
  if (inFrame(a.path) || a.path.startsWith('[data-') || (a.names && ((lessons.get(a) ?? 0) > 2 || a.names.every(n => named(n)?.contains(el)))) || (a.near && !a.names && !namesOf(el, home).length)) { if (!a.names) learnt.add(a); return null }
  const { names: _, near: __, ...rest } = a, more = known(el, home, a.h !== undefined ? null : s.node ? { node: s.node, offset: s.off } : undefined)
  if (!more.near && !more.names) { learnt.add(a); return null }
  const next = { ...rest, ...more }
  // Some sites make up new names all the time. There is no use in following those.
  lessons.set(next, (lessons.get(a) ?? 0) + 1)
  return next
}
/** Ink on something that can move without any event reaching us: a slide, a picture, or anything in a frame. */
export const restless = (a: Anchor) => a.h !== undefined || inFrame(a.path)

/** Where the glued-to thing is now, or null if the page no longer has it. `clip` is the part of the window it can show in. */
export function locate(a: Anchor, origin: Pt, home: Element | null = null): { x: number; y: number; w: number; clip?: Rect } | null {
  const spot = spotOf(a, home), { el } = spot
  if (!el || a.lost) return null
  let r: Rect | null | undefined = inFrame(a.path) ? reported(a.path, el) : undefined
  const told = r !== undefined
  if (r === undefined) {
    if (a.text) {
      const c = spot.node && charRect(spot.node, spot.off)
      r = c && { x: c.x, y: c.y, w: c.width, h: c.height }
    } else r = a.h === undefined ? rectOf(el) : pictureOf(el)
    const l = a.at !== undefined && r && (r.w || r.h) ? print?.place(el, a.at) : null
    if (l) r = { x: a.side ? r!.x : l.x, y: l.y, w: 1, h: 1 }
    if (r && !r.w && !r.h && !r.x && !r.y) r = null
  }
  if (!r) return null
  const clip = restless(a) ? windowOf(el, told) : a.within ? windowOf(el, false, home) : null
  return { x: r.x - origin.x, y: r.y - origin.y, w: r.w, ...(clip && { clip: { ...clip, x: clip.x - origin.x, y: clip.y - origin.y } }) }
}

/** `fits` may rule some out. It is only asked about those that are nearer than any that fits. */
function nearest(what: string, x: number, y: number, fits?: (el: Element) => boolean): Element | null {
  let best: Element | null = null, near = Infinity
  for (const el of document.querySelectorAll(what)) {
    const r = el.getBoundingClientRect()
    const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))
    if (d < near && (!fits || fits(el))) { near = d; best = el }
  }
  return best
}
/** The box that something is scrolled in, unless that is the page itself. A slide in the pane beside another is never the one meant by what is written next to that. */
const scrollerOf = (el: Element) => homesOf(above(el)).find(h => h.how === 'in')?.el ?? null

function caretAt(x: number, y: number, el: Element): { node: Text; offset: number } | null {
  const d = document as Document & {
    caretPositionFromPoint?(x: number, y: number, o?: { shadowRoots: ShadowRoot[] }): { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?(x: number, y: number): Range | null
  }
  // The browser won't mention text inside a web component unless told which ones we know of.
  const roots: ShadowRoot[] = []
  for (let r = el.getRootNode(); r.nodeType === 11 && 'host' in r; r = (r as ShadowRoot).host.getRootNode()) roots.push(r as ShadowRoot)
  const pos = d.caretPositionFromPoint?.(x, y, { shadowRoots: roots })
  const range = pos ? null : d.caretRangeFromPoint?.(x, y)
  let node = pos?.offsetNode ?? range?.startContainer, offset = pos?.offset ?? range?.startOffset ?? 0
  if (node && !(node instanceof Text)) {
    // On a picture or a sign among the words: the letter just before it, or else just after.
    const { childNodes } = node, left = childNodes[offset - 1], right = childNodes[offset], here = childNodes[offset - 2]
    const text = [left, here, right, childNodes[offset + 1]].find(n => n instanceof Text && !!n.data.trim()) as Text | undefined
    if (!text) return null
    node = text; offset = text === left || text === here ? text.data.trimEnd().length - 1 : text.data.search(/\S/)
  }
  return node instanceof Text && node.data.trim() ? { node, offset: Math.min(offset, node.data.length - 1) } : null
}

/**
 * The printed words that a stroke marks, as a point on them: those a flat one
 * goes through or lies close under, or those a ring goes round. Null if it
 * marks none. An underline is on the upper of two lines, though its middle is
 * mostly nearer to the box of the lower one.
 */
export function markedAt(r: Rect, how: 'flat' | 'round'): Pt | null {
  const print = (x: number, y: number) => {
    const el = elementsAt(x, y)[0], c = el && !foreign(el) ? caretAt(x, y, el) : null, b = c && charRect(c.node, c.offset)
    return b && b.height && x > b.left - 14 && x < b.right + 14 ? b : null
  }
  const x = r.x + r.w / 2, y = r.y + r.h / 2
  if (how === 'round') { const b = print(x, y); return b && y > b.top - 2 && y < b.bottom + 2 ? { x, y } : null }
  for (const part of [0.15, 0.5, 0.85]) for (const up of [0, 8, 16, 24]) {
    const at = r.x + r.w * part, b = print(at, y - up)
    if (b && y > b.top + b.height * 0.2 && y < b.bottom + b.height * 0.6) return { x: at, y: b.top + b.height / 2 }
  }
  return null
}

/** One for each document, used again and again: the browser has to keep every range there is up to date with each change to the page. */
const rulers = new WeakMap<Document, Range>()
function charRect(node: Text, offset: number): DOMRect | null {
  if (offset >= node.data.length) return null
  const doc = node.ownerDocument
  let r = rulers.get(doc)
  if (!r) rulers.set(doc, (r = doc.createRange()))
  r.setStart(node, offset); r.setEnd(node, offset + 1)
  const rects = r.getClientRects()
  return rects.length ? rects[rects.length - 1] : null
}
