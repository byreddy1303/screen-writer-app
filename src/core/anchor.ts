import type { Anchor, Pt } from './types'

export const OURS = 'data-screen-writer'
const isOurs = (el: Element) => el.hasAttribute(OURS)

/** The page's own elements under a point, topmost first, ignoring Screen Writer's. */
export function elementsAt(x: number, y: number): Element[] {
  return document.elementsFromPoint(x, y).filter(el => !isOurs(el))
}

function canScroll(el: Element): boolean {
  if (el === document.scrollingElement || el === document.documentElement) return false
  if (el.scrollHeight <= el.clientHeight + 1) return false
  const cs = getComputedStyle(el)
  if (el === document.body && getComputedStyle(document.documentElement).overflowY === 'visible') return false
  return /auto|scroll|overlay/.test(cs.overflowY)
}

/** Any scrolling box under the point, however small. Used to pass wheel movement through. */
export function scrollerAt(x: number, y: number): Element | null {
  for (let el: Element | null = elementsAt(x, y)[0] ?? null; el; el = el.parentElement) if (canScroll(el)) return el
  return null
}

/**
 * Where ink written at this point belongs. Small scrolling boxes (a code
 * sample, a menu) are treated as part of the page, since writing usually runs
 * past their edges and would be cut off.
 */
export function spaceAt(x: number, y: number): 'page' | 'screen' | Element {
  for (let el: Element | null = elementsAt(x, y)[0] ?? null; el && el !== document.documentElement; el = el.parentElement) {
    if (canScroll(el) && el.clientHeight >= innerHeight * 0.4 && el.clientWidth >= innerWidth * 0.3) return el
    if (getComputedStyle(el).position === 'fixed') return 'screen'
  }
  return 'page'
}

export function pathTo(el: Element): string {
  const parts: string[] = []
  for (let e: Element | null = el; e && e !== document.documentElement; e = e.parentElement) {
    if (e === document.body) { parts.unshift('body'); break }
    // An id is a good landmark unless it looks machine-made, such as ":r3:" or "ember1042".
    if (e.id && !/\d{3,}|[:.]/.test(e.id) && document.querySelectorAll('#' + CSS.escape(e.id)).length === 1) {
      parts.unshift('#' + CSS.escape(e.id)); break
    }
    let i = 1
    for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.localName === e.localName) i++
    parts.unshift(`${CSS.escape(e.localName)}:nth-of-type(${i})`)
  }
  return parts.join('>') || 'html'
}

export function find(path: string): Element | null {
  try { return document.querySelector(path) } catch { return null }
}

const sigOf = (el: Element) => (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24)

/**
 * Glue a point to the page. Prefers the exact character beneath it, so ink
 * follows a word when text re-wraps; otherwise the element beneath it.
 * `origin` is where the layer's 0,0 is on screen.
 */
export function makeAnchor(x: number, y: number, origin: Pt): Anchor | undefined {
  const page = elementsAt(x, y).map(e => e.closest('[data-sheet]')).find(Boolean) ?? nearestSheet(x, y)
  if (page) {
    const r = page.getBoundingClientRect()
    return { path: `[data-sheet="${page.getAttribute('data-sheet')}"]`, x: r.left - origin.x, y: r.top - origin.y, w: r.width }
  }
  const el = elementsAt(x, y)[0]
  if (!el || el === document.documentElement || el === document.body) return undefined
  // Something that sticks to the window has no fixed place in the page to be glued to.
  for (let e: Element | null = el; e; e = e.parentElement) if (/sticky|fixed/.test(getComputedStyle(e).position)) return undefined

  const caret = caretAt(x, y)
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

/** Where the glued-to thing is now, or null if the page no longer has it. */
export function locate(a: Anchor, origin: Pt): { x: number; y: number; w: number } | null {
  let el = found.get(a) ?? null
  if (!el?.isConnected) {
    el = find(a.path)
    if (!el || (a.sig !== undefined && sigOf(el) !== a.sig)) return null
    found.set(a, el)
  }
  let r: DOMRect | null
  if (a.text) {
    const node = el.childNodes[a.text[0]]
    r = node instanceof Text ? charRect(node, a.text[1]) : null
  } else r = el.getBoundingClientRect()
  if (!r || (!r.width && !r.height && !r.x && !r.y)) return null
  return { x: r.left - origin.x, y: r.top - origin.y, w: r.width }
}

function nearestSheet(x: number, y: number): Element | null {
  let best: Element | null = null, near = Infinity
  for (const el of document.querySelectorAll('[data-sheet]')) {
    const r = el.getBoundingClientRect()
    const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))
    if (d < near) { near = d; best = el }
  }
  return best
}

function caretAt(x: number, y: number): { node: Text; offset: number } | null {
  const d = document as Document & {
    caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?(x: number, y: number): Range | null
  }
  const pos = d.caretPositionFromPoint?.(x, y)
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
