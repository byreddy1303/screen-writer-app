import { above, findPath, foreign, inFrame, joinPath, joinShadow, meet, rectOf, reported, reportOf, stackAt, windowOf } from './frames'
import type { Anchor, Pt, Rect } from './types'

export const OURS = 'data-screen-writer'
const isOurs = (el: Element) => el.hasAttribute(OURS)

/** The page's own elements under a point, topmost first, ignoring Screen Writer's. */
export function elementsAt(x: number, y: number): Element[] {
  return stackAt(x, y).filter(el => !isOurs(el))
}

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

/** Whether what's behind a point is dark. Looks at the actual pixels of a slide where the browser allows it. */
export function darkAt(x: number, y: number): boolean {
  const frame = elementsAt(x, y)[0], told = frame && reportOf(frame)
  if (told?.art) return told.dark
  const pic = graphicAt(x, y, true) ?? document.elementFromPoint(x, y)?.closest('[data-sheet]')?.querySelector('canvas')
  if (pic && pic.localName !== 'video') try {
    const r = rectOf(pic), n = 8, c = new OffscreenCanvas(n, n).getContext('2d')!
    const w = pic.localName === 'canvas' ? (pic as HTMLCanvasElement).width : (pic as HTMLImageElement).naturalWidth, k = w / r.w, half = 14
    c.drawImage(pic as HTMLCanvasElement, (x - r.x - half) * k, (y - r.y - half) * k, 2 * half * k, 2 * half * k, 0, 0, n, n)
    const d = c.getImageData(0, 0, n, n).data
    let light = 0, solid = 0
    for (let i = 0; i < d.length; i += 4) { light += (d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722) * d[i + 3]; solid += d[i + 3] }
    if (solid > 255 * n * n * 0.5) return light / solid / 255 < 0.4
  } catch { /* a picture from another site keeps its pixels private */ }
  for (const el of [...elementsAt(x, y), document.body, document.documentElement]) {
    const m = el && getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number)
    if (!m || m.length < 3 || (m.length > 3 && m[3] < 0.5)) continue
    return (m[0] * 0.2126 + m[1] * 0.7152 + m[2] * 0.0722) / 255 < 0.4
  }
  return matchMedia('(prefers-color-scheme: dark)').matches && /dark/.test(getComputedStyle(document.documentElement).colorScheme)
}

/**
 * Glue a point to the page. Prefers the exact character beneath it, so ink
 * follows a word when text re-wraps; otherwise the element beneath it.
 * `origin` is where the layer's 0,0 is on screen.
 */
export function makeAnchor(x: number, y: number, origin: Pt, slides = false, around: Element | null = null): Anchor | undefined {
  const page = elementsAt(x, y).map(e => e.closest('[data-sheet]')).find(Boolean) ?? nearest('[data-sheet]', x, y)
  if (page) {
    const r = page.getBoundingClientRect()
    return { path: `[data-sheet="${page.getAttribute('data-sheet')}"]`, x: r.left - origin.x, y: r.top - origin.y, w: r.width }
  }
  if (document.querySelector('[data-note]')) {
    // In a typed note, ink belongs to its paragraph, which keeps its id however the text around it changes.
    const block = elementsAt(x, y).map(e => e.closest('[data-id]')).find(Boolean) ?? nearest('[data-id]', x, y)
    if (!block) return undefined
    const r = block.getBoundingClientRect()
    return { path: `[data-id="${block.getAttribute('data-id')}"]`, x: r.left - origin.x, y: r.top - origin.y }
  }
  if (around && around !== document.documentElement && around !== document.body) {
    // Ink that spills out of a small box is glued to the box, not to what scrolls inside it.
    const r = rectOf(around)
    return { path: pathTo(around), x: r.x - origin.x, y: r.y - origin.y }
  }
  const top = graphicAt(x, y, slides)
  // Long PDF viewers throw canvases away when they scroll off, but keep the page around them.
  const pic = top?.closest('.page[data-page-number]') ?? top
  if (pic) {
    const r = rectOf(pic)
    return { path: pathTo(pic), x: r.x - origin.x, y: r.y - origin.y, w: r.w, h: r.h }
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

  const caret = caretAt(x, y, el)
  if (caret) {
    const host = caret.node.parentElement
    if (host && (el === host || el.contains(host) || host.contains(el))) {
      const i = [...host.childNodes].indexOf(caret.node as ChildNode)
      const r = charRect(caret.node, caret.offset)
      // The browser offers the nearest text even when it is far away; only trust it close by.
      if (i >= 0 && r && Math.abs(r.top + r.height / 2 - y) < r.height * 2.5 && x > r.left - 60 && x < r.right + 60) {
        return { path: pathTo(host), text: [i, caret.offset], sig: sigOf(host), x: r.left - origin.x, y: r.top - origin.y }
      }
    }
  }
  const r = el.getBoundingClientRect()
  return { path: pathTo(el), sig: sigOf(el), x: r.left - origin.x, y: r.top - origin.y }
}

const found = new WeakMap<Anchor, Element>()
/** The element ink is glued to, if the page still has it. */
export function thingOf(a: Anchor): Element | null {
  let el = found.get(a) ?? null
  if (!el?.isConnected || !el.ownerDocument.defaultView) {
    el = find(a.path)
    if (!el || (a.sig !== undefined && sigOf(el) !== a.sig)) return null
    found.set(a, el)
  }
  return el
}

/** Ink on something that can move without any event reaching us: a slide, a picture, or anything in a frame. */
export const restless = (a: Anchor) => a.h !== undefined || inFrame(a.path)

/** Where the glued-to thing is now, or null if the page no longer has it. `clip` is the part of the window it can show in. */
export function locate(a: Anchor, origin: Pt, home: Element | null = null): { x: number; y: number; w: number; clip?: Rect } | null {
  const el = thingOf(a)
  if (!el) return null
  let r: Rect | null | undefined = inFrame(a.path) ? reported(a.path, el) : undefined
  const told = r !== undefined
  if (r === undefined) {
    if (a.text) {
      const node = el.childNodes[a.text[0]], c = node instanceof Text ? charRect(node, a.text[1]) : null
      r = c && { x: c.x, y: c.y, w: c.width, h: c.height }
    } else r = rectOf(el)
    if (r && !r.w && !r.h && !r.x && !r.y) r = null
  }
  if (!r) return null
  const clip = restless(a) ? windowOf(el, told) : a.within ? windowOf(el, false, home) : null
  return { x: r.x - origin.x, y: r.y - origin.y, w: r.w, ...(clip && { clip: { ...clip, x: clip.x - origin.x, y: clip.y - origin.y } }) }
}

function nearest(what: string, x: number, y: number): Element | null {
  let best: Element | null = null, near = Infinity
  for (const el of document.querySelectorAll(what)) {
    const r = el.getBoundingClientRect()
    const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))
    if (d < near) { near = d; best = el }
  }
  return best
}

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
  const node = pos?.offsetNode ?? range?.startContainer, offset = pos?.offset ?? range?.startOffset ?? 0
  return node instanceof Text && node.data.trim() ? { node, offset: Math.min(offset, node.data.length - 1) } : null
}

function charRect(node: Text, offset: number): DOMRect | null {
  if (offset >= node.data.length) return null
  const r = document.createRange()
  r.setStart(node, offset); r.setEnd(node, offset + 1)
  const rects = r.getClientRects()
  return rects.length ? rects[rects.length - 1] : null
}
