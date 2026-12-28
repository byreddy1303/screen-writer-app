import type { Tones } from './dark'
import type { Rect } from './types'

/**
 * Pages embedded in the page. From the same site they can be read directly.
 * From another site the browser keeps them private, so our script inside the
 * frame reports what it shows, and that report stands in for the real thing.
 */
/** Marks what we add to a page, so that we never mistake it for part of the page. */
export const OURS = 'data-screen-writer'
/**
 * A page of our own, such as a slide in the reader, carries its ink itself. It
 * has this mark for as long as it is drawn: a page that is only a blank keeping
 * its place has no ink either.
 */
export const HOUSE = 'data-house'

export interface Report { art: Rect | null; tones: Tones | null; scroll: { x: number; y: number } }
const reports = new WeakMap<Element, Report>()
export const setReport = (frame: Element, r: Report) => { reports.set(frame, r) }
export const reportOf = (frame: Element) => reports.get(frame)

export function innerDoc(el: Element): Document | null {
  if (el.localName !== 'iframe') return null
  try { return (el as HTMLIFrameElement).contentDocument } catch { return null }
}
const outerFrame = (el: Element): Element | null => { try { return el.ownerDocument.defaultView?.frameElement ?? null } catch { return null } }

/** Web components keep their insides in a private tree. An extension may look into closed ones too. */
export function shadowOf(el: Element): ShadowRoot | null {
  if (el.shadowRoot) return el.shadowRoot
  if (!el.localName.includes('-')) return null
  const dom = (globalThis as { chrome?: { dom?: { openOrClosedShadowRoot?(e: Element): ShadowRoot | null } } }).chrome?.dom
  try { return dom?.openOrClosedShadowRoot?.(el) ?? null } catch { return null }
}
const isShadow = (n: Node): n is ShadowRoot => n.nodeType === 11 && 'host' in n

/**
 * The element this one is laid out inside, stepping out of slots, web components
 * and frames. It never leaves the window we are in ourselves: every tab of Kalam
 * is a frame too, and what lies around that is no part of the page.
 */
export function above(el: Element): Element | null {
  if (el.assignedSlot) return el.assignedSlot
  if (el.parentElement) return el.parentElement
  const root = el.getRootNode()
  return isShadow(root) ? root.host : foreign(el) ? outerFrame(el) : null
}
export const foreign = (el: Element) => el.ownerDocument !== document

const inside = (f: Element) => { const r = rectOf(f); return { x: r.x + f.clientLeft, y: r.y + f.clientTop, w: f.clientWidth, h: f.clientHeight } }

/** Where an element is in the window, even from inside frames. */
export function rectOf(el: Element): Rect {
  const r = el.getBoundingClientRect(), f = foreign(el) ? outerFrame(el) : null
  if (!f) return { x: r.x, y: r.y, w: r.width, h: r.height }
  const o = inside(f)
  return { x: r.x + o.x, y: r.y + o.y, w: r.width, h: r.height }
}

let covered: Element | null = null
/** Say what fills the screen beneath our own dialog. While that is open the browser won't tell what is under a point. */
export const setCovered = (el: Element | null) => { covered = el }

/** Where the picture inside a video or image is. A video that fills the screen usually has black bars beside it, which are no part of it. */
export function within(el: Element, r: Rect): Rect {
  const v = el as HTMLVideoElement & HTMLImageElement, w = el.localName === 'video' ? v.videoWidth : el.localName === 'img' ? v.naturalWidth : 0, h = el.localName === 'video' ? v.videoHeight : v.naturalHeight
  if (!w || !h || Math.abs(r.w / r.h - w / h) < 0.004 || getComputedStyle(el).objectFit !== 'contain') return r
  const k = Math.min(r.w / w, r.h / h)
  return { x: r.x + (r.w - w * k) / 2, y: r.y + (r.h - h * k) / 2, w: w * k, h: h * k }
}
export const pictureOf = (el: Element): Rect => within(el, rectOf(el))

/** Everything of the page's own under a point, topmost first, looking into frames and web components. */
export function stackAt(x: number, y: number, doc: Document | ShadowRoot = document): Element[] {
  if (covered && doc === covered.ownerDocument) return [covered]
  return doc.elementsFromPoint(x, y).filter(el => el.getRootNode() === doc && !el.hasAttribute(OURS)).flatMap(el => {
    const shadow = shadowOf(el)
    if (shadow) return [...stackAt(x, y, shadow), el]
    const inner = innerDoc(el)
    if (!inner) return [el]
    const r = el.getBoundingClientRect()
    return [...stackAt(x - r.x - el.clientLeft, y - r.y - el.clientTop, inner), el]
  })
}

const STEP = ' >>> ', INTO = ' >> '
/** Follow a path written by `pathTo`, into frames (" >>> ") and web components (" >> "). */
export function findPath(path: string): Element | null {
  let root: Document | ShadowRoot | null = document, el: Element | null = null
  for (const part of path.split(/ >>>? /)) {
    if (part[0] === '@') return el
    if (!root) return null
    if (part[0] === '/') {
      // Selectors can't say "directly under the root", so a component's insides are found by counting.
      let at: ParentNode | undefined = root
      for (const n of part.slice(1).split('/')) at = at?.children[+n]
      el = (at as Element | undefined) ?? null
    } else try { el = root.querySelector(part) } catch { return null }
    root = el && (innerDoc(el) ?? shadowOf(el))
  }
  return el
}
export const joinShadow = (host: string, el: Element) => {
  const steps: number[] = []
  for (let e: Element | null = el; e; e = e.parentElement) steps.unshift([...(e.parentNode?.children ?? [])].indexOf(e))
  return `${host}${INTO}/${steps.join('/')}`
}
export const joinPath = (outer: string, inner: string) => outer + STEP + inner
export const inFrame = (path: string) => path.includes(STEP)

/** Stand-ins for things in another site's frame: the slide on show, or failing that the frame's scrolled page. */
export function reported(path: string, frame: Element): Rect | null | undefined {
  const what = path.slice(path.lastIndexOf(STEP) + STEP.length)
  if (what !== '@art' && what !== '@doc') return undefined
  const r = reports.get(frame), o = inside(frame)
  if (!r || !o.w) return null
  if (what === '@doc') return { x: o.x - r.scroll.x, y: o.y - r.scroll.y, w: o.w, h: 0 }
  return r.art && { x: o.x + r.art.x, y: o.y + r.art.y, w: r.art.w, h: r.art.h }
}

/** Where the slide in another site's frame is in the window. */
export const artOf = (frame: Element) => reported(joinPath('', '@art'), frame) ?? null

const clippers = new WeakMap<Element, Element[]>()
/**
 * The part of the window an element can show in: its frames, and any boxes
 * around it that hide what overflows. Stops at `until`, whose own edges are
 * looked after elsewhere.
 */
export function windowOf(el: Element, itself = false, until: Element | null = null): Rect | null {
  const key = itself ? el : above(el)
  if (!key) return null
  let list = clippers.get(key)
  if (!list) {
    list = []
    for (let e: Element | null = key; e; e = above(e)) {
      const root = e.ownerDocument.documentElement
      if (e.localName === 'iframe' || (e !== root && e !== e.ownerDocument.body && getComputedStyle(e).overflow !== 'visible')) list.push(e)
    }
    clippers.set(key, list)
  }
  let r: Rect | null = null
  for (const e of list) {
    if (e === until) break
    r = r ? meet(r, inside(e)) : inside(e)
  }
  return r
}
export function meet(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y)
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) }
}
