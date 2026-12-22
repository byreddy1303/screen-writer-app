import type { Rect } from './types'

/**
 * Pages embedded in the page. From the same site they can be read directly.
 * From another site the browser keeps them private, so our script inside the
 * frame reports what it shows, and that report stands in for the real thing.
 */
export interface Report { art: Rect | null; dark: boolean; scroll: { x: number; y: number } }
const reports = new WeakMap<Element, Report>()
export const setReport = (frame: Element, r: Report) => { reports.set(frame, r) }
export const reportOf = (frame: Element) => reports.get(frame)

export function innerDoc(el: Element): Document | null {
  if (el.localName !== 'iframe') return null
  try { return (el as HTMLIFrameElement).contentDocument } catch { return null }
}
const outerFrame = (el: Element): Element | null => { try { return el.ownerDocument.defaultView?.frameElement ?? null } catch { return null } }

/** The element above this one, stepping out of a frame when it runs out of page. */
export const above = (el: Element): Element | null => el.parentElement ?? outerFrame(el)
export const foreign = (el: Element) => el.ownerDocument !== document

const inside = (f: Element) => { const r = rectOf(f); return { x: r.x + f.clientLeft, y: r.y + f.clientTop, w: f.clientWidth, h: f.clientHeight } }

/** Where an element is in the window, even from inside frames. */
export function rectOf(el: Element): Rect {
  const r = el.getBoundingClientRect(), f = foreign(el) ? outerFrame(el) : null
  if (!f) return { x: r.x, y: r.y, w: r.width, h: r.height }
  const o = inside(f)
  return { x: r.x + o.x, y: r.y + o.y, w: r.width, h: r.height }
}

/** Everything under a point, topmost first, looking into frames. */
export function stackAt(x: number, y: number, doc: Document = document): Element[] {
  return doc.elementsFromPoint(x, y).flatMap(el => {
    const inner = innerDoc(el)
    if (!inner) return [el]
    const r = el.getBoundingClientRect()
    return [...stackAt(x - r.x - el.clientLeft, y - r.y - el.clientTop, inner), el]
  })
}

const STEP = ' >>> '
export function findPath(path: string): Element | null {
  let doc: Document | null = document, el: Element | null = null
  for (const part of path.split(STEP)) {
    if (part[0] === '@') return el
    if (!doc) return null
    try { el = doc.querySelector(part) } catch { return null }
    doc = el && innerDoc(el)
  }
  return el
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

const clippers = new WeakMap<Element, Element[]>()
/** The part of the window an element can show in: its frames, and any scrolling boxes around it. */
export function windowOf(el: Element, itself = false): Rect | null {
  let list = clippers.get(el)
  if (!list) {
    list = []
    for (let e: Element | null = itself ? el : above(el); e; e = above(e)) {
      const root = e.ownerDocument.documentElement
      if (e.localName === 'iframe' || (e !== root && e !== e.ownerDocument.body && getComputedStyle(e).overflow !== 'visible')) list.push(e)
    }
    clippers.set(el, list)
  }
  let r: Rect | null = null
  for (const e of list) {
    const b = inside(e)
    if (!r) { r = b; continue }
    const x = Math.max(r.x, b.x), y = Math.max(r.y, b.y)
    r = { x, y, w: Math.max(0, Math.min(r.x + r.w, b.x + b.w) - x), h: Math.max(0, Math.min(r.y + r.h, b.y + b.h) - y) }
  }
  return r
}
