import { find, homesOf, locate, OURS, restless, thingOf, viewOf, waits } from './anchor'
import { above, meet, rectOf, stackAt, windowOf } from './frames'
import { bounds, overlaps, union } from './geometry'
import { atNight, colourCoat, isMarker, onMarker, paint, path2d, washOf, whiteCoat } from './paint'
import type { Anchor, Cover, Item, LayerKey, Pt, Rect, Stroke } from './types'

/** Highest z-index a page can use; the toolbar sits here and ink just below. */
export const TOP = 2147483647

export function makeHost(name: string, z: number): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement('div')
  host.setAttribute(OURS, name)
  host.style.cssText = `all:initial;position:absolute;top:0;left:0;width:0;height:0;z-index:${z};pointer-events:none;`
  return { host, root: host.attachShadow({ mode: 'open' }) }
}

const div = (css: string) => { const d = document.createElement('div'); d.style.cssText = css; return d }

/**
 * What is painted on, from the bottom up: the white that turns dark paper over
 * for the highlighter, the highlighter's colour, and everything else. Each
 * blends with the page in its own way.
 */
export type Kind = 'glow' | 'hl' | 'ink'
export const BLEND: Record<Kind, 'difference' | 'multiply' | 'normal'> = { glow: 'difference', hl: 'multiply', ink: 'normal' }
/**
 * What the writer can tell a layer: whether an item lies on something dark now,
 * whether the paper itself has gone dark for the night, and whether there is no
 * paper at all, only other apps showing through.
 */
export interface Sight { lit(i: Item): boolean; night(): boolean; glass(): boolean }

export interface Tf { s: number; dx: number; dy: number; clip?: Rect }
export const STILL: Tf = { s: 1, dx: 0, dy: 0 }
/** Out of sight, together with what it was written on. */
export const GONE: Tf = { s: 1, dx: 0, dy: 0, clip: { x: 0, y: 0, w: 0, h: 0 } }

/* ---------- pins ---------- */

const PINS = typeof CSS !== 'undefined' && CSS.supports('position-anchor: --a') && CSS.supports('left: anchor(left)')
/** Where a pinned element goes when its pin finds nothing to hold. */
const LOST = -77777
const mark = `--ink-${Math.random().toString(36).slice(2, 7)}-`, names = new WeakMap<Element, string>()
let named = 0
/** The name by which something in the page can be pinned to. Sites use such names too, for their menus, and keep theirs. */
function nameFor(el: HTMLElement): string {
  let n = names.get(el)
  if (!n) names.set(el, (n = `${mark}${++named}x`))
  if (!el.style.getPropertyValue('anchor-name').includes(n)) {
    const own = getComputedStyle(el).getPropertyValue('anchor-name')
    el.style.setProperty('anchor-name', own && own !== 'none' ? `${own}, ${n}` : n)
  }
  return n
}
function unname(el: HTMLElement | null) {
  const n = el && names.get(el), all = n && el.style.getPropertyValue('anchor-name')
  if (!all) return
  const left = all.split(',').map(x => x.trim()).filter(x => x !== n).join(', ')
  if (left) el.style.setProperty('anchor-name', left); else { el.style.removeProperty('anchor-name'); if (!el.getAttribute('style')) el.removeAttribute('style') }
}
/** An element of ours among the page's own, where the page's styles mustn't reach it. */
function ours(what: string) {
  const d = document.createElement('div')
  d.setAttribute(OURS, what)
  d.style.cssText = 'all:initial;' + 'display:block;position:fixed;margin:0;padding:0;border:0;width:0;height:0;pointer-events:none;visibility:inherit;'.replace(/;/g, '!important;') +
    // Seen even when what it is pinned to has been scrolled out of view, as the first message of a long chat mostly is.
    (PINS ? `left:anchor(left,${LOST}px)!important;top:anchor(top,${LOST}px)!important;position-visibility:always!important;` : 'left:0!important;top:0!important;')
  return d
}
/** The element itself, or the web component it is part of: names inside a component aren't known outside it. */
const outside = (el: Element) => { let e = el; for (let r = e.getRootNode(); r instanceof ShadowRoot; r = e.getRootNode()) e = r.host; return e as HTMLElement }
/** Something in a scrolling box that moves with all the rest when it is scrolled. */
function pegIn(el: Element): HTMLElement | null {
  for (const c of el.children) {
    if (!(c instanceof HTMLElement) || c.hasAttribute(OURS) || !c.getClientRects().length) continue
    const cs = getComputedStyle(c)
    if (/^(?:static|relative)$/.test(cs.position) && cs.display !== 'contents' && cs.float === 'none') return c
  }
  return null
}

/**
 * What puts a layer in its place. `wrap` is the window it shows through, and
 * `sheet` carries the ink. For a scrolling box both are pinned to it by the
 * browser: `wrap` to the box, `sheet` to something inside it that scrolls. A
 * pin holds in every frame, however the page is moved and however busy it is.
 *
 * Where there is nothing to pin to inside (a list within a web component), the
 * sheet rides on the box, and `mover` and `across` slide with its scrolling.
 */
interface Nest {
  wrap: HTMLElement; sheet: HTMLElement; across: HTMLElement; mover: HTMLElement
  /** Shifts the ink from where the sheet is to where it belongs. */
  carry: HTMLElement
  /** What the sheet is pinned to, and how. */
  peg: HTMLElement | null; way: 'flows' | 'rides' | 'free'; tried: number
  /** Whether the window itself is pinned. */
  hung: boolean
  /** From the sheet's corner to the layer's 0,0. */
  base: Pt
  clip: string; slides: Partial<Record<'x' | 'y', Animation>>; ways: string
}
/** Further than anything scrolls. */
const FAR = 4000000
interface Sheet { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; /** The part of the layer it covers. */ at: Rect }

/**
 * One coordinate space of ink.
 *
 * The ink is painted on a canvas that lives *in* the scrolled content rather
 * than floating over the window, so the browser moves both together and the ink
 * cannot trail behind. The canvas is a bit taller than the window and is
 * repainted further along only when scrolling nears its edge.
 */
export class Layer {
  private sheets: Partial<Record<Kind, Sheet>> = {}
  private nests: Partial<Record<Kind, Nest>> = {}
  private tile: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private scale = 1
  /** Where every glued-to thing is now, and where it was when the ink was last painted. */
  private tfs = new Map<string, Tf>()
  private painted = new Map<string, Tf>()
  /** How far all of it has moved since. Then what is painted is shifted by as much, and needs no painting. */
  private shift: Pt = { x: 0, y: 0 }
  /** Something has moved since this was last asked. */
  private went = false
  private covers = new Map<string, HTMLButtonElement>()
  items: Item[] = []

  constructor(
    readonly key: LayerKey,
    /** The scrolling box or bar this layer belongs to. */
    public el: Element | null,
    /** The layer around this one, for a box inside a box. */
    readonly parent: Layer | null,
    private hosts: Record<Kind, ShadowRoot>,
    private sight: Sight,
    private onCover: (id: string) => void,
    private onScroll: () => void,
  ) {
    // Scrolling inside a web component is not announced to the page around it.
    if (el && this.how === 'in' && el.getRootNode() !== document) el.addEventListener('scroll', onScroll, { passive: true })
  }

  get how(): 'page' | 'screen' | 'in' | 'on' { return this.key === 'page' || this.key === 'screen' ? this.key : (this.key.slice(0, 2) as 'in' | 'on') }

  /** Where this layer's 0,0 is in the window right now. */
  origin(): Pt {
    if (this.how === 'screen') return { x: 0, y: 0 }
    if (this.how === 'page') return { x: -scrollX, y: -scrollY }
    const el = this.el!, r = rectOf(el)
    return this.how === 'on' ? { x: r.x, y: r.y } : { x: r.x + el.clientLeft - el.scrollLeft, y: r.y + el.clientTop - el.scrollTop }
  }

  /** The part of the layer on show, in its own coordinates. */
  private view(): Rect {
    if (this.how === 'in') { const s = this.el!; return { x: s.scrollLeft, y: s.scrollTop, w: s.clientWidth, h: s.clientHeight } }
    const o = this.origin()
    return { x: -o.x, y: -o.y, w: innerWidth, h: innerHeight }
  }

  /** Whether ink of this layer could show at a point of the window. */
  reaches(x: number, y: number): boolean {
    if (this.how !== 'in') return true
    const v = viewOf(this.el!)
    return x >= v.x && y >= v.y && x <= v.x + v.w && y <= v.y + v.h
  }

  tf(item: Item): Tf { return (item.anchor && this.tfs.get(anchorKey(item))) || STILL }

  /**
   * Measure where every glued-to thing is. If all of it has moved alike, as it
   * does when an answer grows below it, what is painted moves along right away.
   * Returns true if it has to be painted again. `added` is about to be painted
   * for the first time, on top of what there is.
   */
  measure(added: Item | null = null): boolean {
    this.due = 0; this.stamp = ''
    this.full = performance.now(); this.tall = this.height()
    return this.locate(this.items, added)
  }

  /**
   * The same for what is in reach of the window, which is all that can be seen
   * to move. This runs whenever the page changes, so ink a long way off is left
   * for later: until the page has grown or shrunk by a good part of a screen,
   * or a quarter of a second has passed, or it is about to be painted.
   */
  glance(): boolean {
    const now = performance.now()
    if (this.items.length < 40 || now - this.full > 250 || Math.abs(this.height() - this.tall) > 160) return this.measure()
    const { tile, shift, tfs } = this, near: Item[] = [], t = { x: tile.x + shift.x - 200, y: tile.y + shift.y - 400, w: tile.w + 400, h: tile.h + 800 }
    for (const i of this.items) {
      const at = i.anchor ? tfs.get(anchorKey(i)) : STILL
      // Of what is out of sight, only what is folded away: what isn't in the page at all is told of when it comes back.
      if (!at || (at === GONE ? thingOf(i.anchor!, this.el) : overlaps(boxAt(i, at), t))) near.push(i)
    }
    if (near.length < this.items.length) this.due = 1
    const again = this.locate(near, null)
    this.ends = near.length ? [near[0], near[near.length >> 1], near[near.length - 1]] : []
    this.stamp = this.sign()
    return again
  }
  /** Whether the page has moved since the last glance, in this same frame. A few of the strokes tell for all. */
  stirred() { return !this.stamp || this.stamp !== this.sign() }
  private ends: Item[] = []
  private stamp = ''
  private sign() {
    const o = this.origin(), { el } = this
    return `${o.x} ${o.y} ${this.height()} ${el ? `${el.clientWidth} ${el.clientHeight}` : ''} ${this.ends.map(i => { const at = i.anchor && locate(i.anchor, o, el); return at ? `${at.x} ${at.y}` : '' })}`
  }
  /** Some of the ink hasn't been measured since the page last changed. */
  private due = 0
  private full = 0
  private tall = 0
  private height() { return this.how === 'in' ? this.el!.scrollHeight : this.how === 'page' ? document.documentElement.scrollHeight : 0 }

  private locate(items: Item[], added: Item | null): boolean {
    const o = this.origin(), all = items === this.items, next = all ? new Map<string, Tf>() : this.tfs, done = new Set<string>()
    for (const it of items) {
      if (!it.anchor) continue
      const k = anchorKey(it)
      if (done.has(k)) continue
      done.add(k)
      const at = locate(it.anchor, o, this.el), was = this.tfs.get(k)
      // If the page dropped that element for good, leave the ink where it last was.
      let t = was && was !== GONE ? was : STILL
      if (at) {
        const s = it.anchor.w && at.w ? at.w / it.anchor.w : 1
        t = { s, dx: at.x - it.anchor.x * s, dy: at.y - it.anchor.y * s, ...(at.clip && { clip: at.clip }) }
      } else {
        // Folded away, such as a closed section or another tab, or taken out of the page until it is near view again: its ink goes with it.
        // So does ink on a slide or in a frame, which may be loading something else entirely, and on a paragraph deleted
        // from a note, which undo brings back.
        const thing = thingOf(it.anchor, this.el)
        if (thing ? !thing.getClientRects().length : waits(it.anchor, this.el)) t = GONE
        if (restless(it.anchor) || it.anchor.path.startsWith('[data-id')) t = GONE
      }
      if (was && same(was, t, 0.05)) { next.set(k, was); continue }
      if (was || !same(t, STILL, 0.4)) this.went = true
      next.set(k, t)
    }
    this.tfs = next
    return this.settle(items, added)
  }

  /** See whether what is painted can simply be shifted. Returns true if it can't. */
  private settle(items: Item[], added: Item | null): boolean {
    if (!this.tile.w) return this.tfs.size > 0
    const { painted, tfs, shift, tile } = this, votes = new Map<string, { n: number; x: number; y: number }>()
    const was = (i: Item) => (i.anchor ? painted.get(anchorKey(i)) : STILL), now = (i: Item) => (i.anchor ? tfs.get(anchorKey(i))! : STILL)
    // What can be seen decides. A stroke glued to nothing stays where it is.
    for (const i of items) {
      const a = was(i), b = now(i)
      if (!a || a === GONE || b === GONE || Math.abs(a.s - b.s) > 1e-4) continue
      const x = b.dx - a.dx, y = b.dy - a.dy, k = `${Math.round(x * 2)} ${Math.round(y * 2)}`, n = overlaps(boxAt(i, a), tile) ? 1000 : 1, v = votes.get(k)
      if (v) v.n += n; else votes.set(k, { n, x, y })
    }
    let best = { n: 0, ...shift }
    for (const v of votes.values()) if (v.n > best.n) best = v
    // Whole points of the screen, so that a line looks the same wherever it is and never shimmers.
    const to = whole(best), by = 0.5 / (devicePixelRatio || 1) + 0.1
    for (const i of items) {
      const a = was(i), b = now(i)
      if (!a && i === added) continue
      if (a === b && a === GONE) continue
      const here = less(b, to)
      if (a && same(a, here, by)) continue
      // It moved by itself. That matters only where something is painted.
      if ((a && a !== GONE && overlaps(boxAt(i, a), tile)) || (here !== GONE && overlaps(boxAt(i, here), tile))) return true
    }
    if (to.x !== shift.x || to.y !== shift.y) { this.shift = to; this.lift() }
    return false
  }
  /** Where an item is on the sheet. Rounded to whole points of the screen, unless it is drawn at another size. */
  private laid(i: Item): Tf {
    const t = i.anchor ? this.painted.get(anchorKey(i)) : less(STILL, this.shift)
    if (!t) return STILL
    if (t.s !== 1 || t === GONE) return t
    const at = whole({ x: t.dx, y: t.dy })
    return { ...t, dx: at.x, dy: at.y }
  }
  /** Put what is painted where it belongs now. */
  private lift() {
    for (const { carry, base } of Object.values(this.nests)) {
      const x = base.x + this.shift.x, y = base.y + this.shift.y, to = x || y ? `translate(${x}px, ${y}px)` : ''
      if (carry.style.transform !== to) carry.style.transform = to
    }
  }

  /** Whether anything has moved since the last time this was asked. */
  moved(): boolean { const { went } = this; this.went = false; return went }

  /** Whether any ink here sits on something that can move by itself. */
  get restless() { return this.items.length > 0 && (this.how === 'on' || this.items.some(i => i.anchor && restless(i.anchor))) }

  /** Item bounds in layer coordinates. */
  box(item: Item): Rect { return boxAt(item, this.tf(item)) }
  /** Whether what an item was written on is in the page now. Ink that is out of sight can't be picked up or rubbed out. */
  shows(item: Item) { return this.tf(item) !== GONE }

  private nest(which: Kind): Nest {
    const made = this.nests[which]
    if (made) return made
    const point = 'position:absolute;left:0;top:0;width:0;height:0;', across = div(point), mover = div(point), carry = div(point)
    mover.append(carry); across.append(mover)
    let wrap: HTMLElement, sheet: HTMLElement
    if (this.how === 'in' || this.how === 'on') {
      // Only an element in the page's own tree can be pinned to another there. What is in the sheet is out of the page's reach.
      wrap = ours('window'); sheet = ours('sheet')
      const root = sheet.attachShadow({ mode: 'open' })
      // The same looks as in the place it would otherwise be in.
      root.append(this.hosts[which].querySelector('style')!.cloneNode(true), across)
      wrap.append(sheet)
      // A box inside a box shows only through both. A bar that holds still is in the way of nothing.
      ;(this.how === 'in' && this.parent ? this.parent.nest(which).wrap : this.hosts[which].host).append(wrap)
    } else {
      wrap = sheet = div(`position:${this.how === 'screen' ? 'fixed' : 'absolute'};left:0;top:0;pointer-events:none;`)
      wrap.append(across); this.hosts[which].append(wrap)
    }
    const n: Nest = { wrap, sheet, across, mover, carry, peg: null, way: 'free', tried: 0, hung: false, base: { x: 0, y: 0 }, clip: '', slides: {}, ways: '' }
    this.nests[which] = n
    this.lift()
    return n
  }

  private sheet(which: Kind): Sheet {
    const made = this.sheets[which]
    if (made) return made
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;display:block;pointer-events:none;'
    this.nest(which).carry.append(canvas)
    const s: Sheet = { canvas, ctx: canvas.getContext('2d')!, at: this.tile }
    this.sheets[which] = s
    this.fit(which, s)
    return s
  }

  /**
   * How much of the tile a sheet has to cover. Highlighter is blended with the
   * page on every frame, so its sheets are cut down to where there is any.
   */
  private span(kind: Kind): Rect {
    const t = this.tile
    if (kind === 'ink') return t
    let b: Rect | null = null
    for (const i of this.items) if (isMarker(i) && (kind === 'hl' || this.sight.lit(i))) { const r = boxAt(i, this.laid(i)); if (overlaps(r, t)) b = union(b, r) }
    if (!b) return { x: t.x, y: t.y, w: 1, h: 1 }
    const x = Math.floor(b.x) - 8, y = Math.floor(b.y) - 8
    return meet(t, { x, y, w: Math.ceil(b.x + b.w) + 8 - x, h: Math.ceil(b.y + b.h) + 8 - y })
  }

  private fit(kind: Kind, s: Sheet) {
    const at = (s.at = this.span(kind)), w = Math.max(1, Math.round(at.w * this.scale)), h = Math.max(1, Math.round(at.h * this.scale))
    if (s.canvas.width !== w || s.canvas.height !== h) { s.canvas.width = w; s.canvas.height = h }
    Object.assign(s.canvas.style, { left: at.x + 'px', top: at.y + 'px', width: at.w + 'px', height: at.h + 'px' })
  }

  /** Keep the canvas over the visible part. Call on scroll and resize. Returns true if it repainted. */
  sync(): boolean {
    if (!this.items.length) return false
    this.place()
    const v = this.view(), { tile, shift } = this, x = tile.x + shift.x, y = tile.y + shift.y, all = this.extent()
    // Repaint before the visible part reaches the edge of what is painted.
    const slack = Math.min(v.h * 0.25, 200)
    const ok = tile.w && this.scale === this.wantScale() &&
      y <= Math.max(all.y0, v.y - slack) + 1 && y + tile.h >= Math.min(all.y1, v.y + v.h + slack) - 1 &&
      x <= Math.max(all.x0, v.x) + 1 && x + tile.w >= Math.min(all.x1, v.x + v.w) - 1
    if (ok) return false
    if (this.due) this.measure()
    this.retile()
    this.redraw()
    return true
  }

  private wantScale() { return Math.min(3, devicePixelRatio || 1) }

  /** From where to where there is anything to write on, in this layer's coordinates. A list that hangs from the bottom goes up from its first screenful. */
  private extent(): { x0: number; y0: number; x1: number; y1: number } {
    if (this.how === 'screen') return { x0: 0, y0: 0, x1: innerWidth, y1: innerHeight }
    if (this.how === 'on') { const v = this.view(); return { x0: -Infinity, y0: -Infinity, x1: v.x + v.w, y1: v.y + v.h } }
    // In full screen the page behind may be smaller than the window.
    if (document.fullscreenElement) return { x0: 0, y0: 0, x1: scrollX + innerWidth, y1: scrollY + innerHeight }
    const el = this.how === 'page' ? document.documentElement : this.el!, w = Math.max(el.scrollWidth, el.clientWidth), h = Math.max(el.scrollHeight, el.clientHeight), { up, left } = back(el)
    return { x0: left ? el.clientWidth - w : 0, x1: left ? el.clientWidth : w, y0: up ? el.clientHeight - h : 0, y1: up ? el.clientHeight : h }
  }

  private retile() {
    // Our own canvas can prop the page open after its content shrinks, so measure without it.
    const mine = Object.values(this.nests)
    for (const n of mine) n.wrap.style.display = 'none'
    const v = this.view(), all = this.extent()
    for (const n of mine) n.wrap.style.display = ''
    this.scale = this.wantScale()
    this.shift = { x: 0, y: 0 }; this.lift()
    const still = this.how === 'screen' || this.how === 'on'
    const down = still ? 0 : v.h * 0.9, side = still || (all.x1 <= v.x + v.w + 1 && all.x0 >= v.x - 1) ? 0 : v.w * 0.5
    const x = Math.max(all.x0, Math.floor(v.x - side)), y = Math.max(all.y0, Math.floor(v.y - down))
    this.tile = {
      x, y,
      w: Math.max(1, Math.min(all.x1, Math.ceil(v.x + v.w + side)) - x),
      h: Math.max(1, Math.min(all.y1, Math.ceil(v.y + v.h + down)) - y),
    }
  }

  /** Line the layer up with the thing it scrolls with. */
  place() {
    if (this.how === 'screen') return
    this.parent?.place()
    if (this.how === 'page') {
      for (const n of Object.values(this.nests)) {
        const h = (n.wrap.getRootNode() as ShadowRoot).host.getBoundingClientRect()
        n.wrap.style.left = `${-scrollX - h.left}px`; n.wrap.style.top = `${-scrollY - h.top}px`
        this.trim(n)
      }
      return
    }
    const el = this.el as HTMLElement, o = this.origin()
    for (const n of Object.values(this.nests)) {
      this.pin(n, el)
      // Where the pinned thing is, not where the sheet is: just after a scroll the browser hasn't moved the sheet there yet.
      const s = (n.way === 'free' ? n.sheet : n.peg!).getBoundingClientRect(), rides = this.how === 'in' && n.way !== 'flows'
      n.base = { x: o.x - s.x + (rides ? el.scrollLeft : 0), y: o.y - s.y + (rides ? el.scrollTop : 0) }
      if (rides) this.slide(n, el)
      this.trim(n)
    }
    this.lift()
  }

  /** See that the sheet is pinned as well as it can be. */
  private pin(n: Nest, el: HTMLElement) {
    if (!PINS) return
    const whole = outside(el), now = performance.now()
    const to = (e: HTMLElement, peg: HTMLElement) => { const name = nameFor(peg); if (e.style.getPropertyValue('position-anchor') !== name) e.style.setProperty('position-anchor', name, 'important') }
    /** Whether something sits exactly on what it is pinned to. */
    const holds = (e: HTMLElement, peg: HTMLElement) => { const a = e.getBoundingClientRect(), b = peg.getBoundingClientRect(); return Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 }
    to(n.wrap, whole)
    // Pinned well, or as well as it could be a moment ago: something better may have come into the box since.
    if (n.peg?.isConnected && (n.way === 'flows' ? !!n.peg.getClientRects().length : now - n.tried < 1500)) return to(n.sheet, n.peg)
    n.tried = now
    n.hung = holds(n.wrap, whole)
    const inner = this.how === 'in' && whole === el ? pegIn(el) : null
    n.peg = whole; n.way = 'free'
    for (const [peg, way] of [[inner, 'flows'], [whole, 'rides']] as const) {
      if (!peg) continue
      to(n.sheet, peg)
      if (!holds(n.sheet, peg)) continue
      n.peg = peg; n.way = way
      break
    }
    if (n.way === 'flows') this.untie(n)
  }

  /** Now and then, while nothing is moving: are the pins still where they should be? If not, they are set anew. */
  check() {
    if (this.how !== 'in' && this.how !== 'on') return
    const off = (e: HTMLElement, peg: HTMLElement | null) => { if (!peg) return true; const a = e.getBoundingClientRect(), b = peg.getBoundingClientRect(); return Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1 }
    for (const n of Object.values(this.nests)) if ((n.way !== 'free' && off(n.sheet, n.peg)) || (n.hung && off(n.wrap, outside(this.el!)))) { n.peg = null; n.tried = 0 }
  }

  /**
   * Slide with a box that has nothing to pin to. Its own scroll timeline moves
   * the ink without waiting for script. It is tied point for point, over a
   * length no page has, so that it stays right when the contents grow.
   */
  private slide(n: Nest, el: HTMLElement) {
    const Timeline = (window as unknown as { ScrollTimeline?: new (o: object) => AnimationTimeline }).ScrollTimeline, { up, left } = back(el)
    const now = { x: `translateX(${-el.scrollLeft}px)`, y: `translateY(${-el.scrollTop}px)` }
    const ways = `${el.scrollHeight > el.clientHeight ? (up ? '+' : '-') : n.ways[0] ?? '0'}${el.scrollWidth > el.clientWidth ? (left ? '+' : '-') : n.ways[1] ?? '0'}`
    const tie = (box: HTMLElement, axis: 'x' | 'y', was: string, way: string) => {
      if (was === way && Timeline && way !== '0') return
      // Where it is right now, for the moment until the tie takes hold. Once it has, this must be left alone, or the browser drops a frame.
      box.style.transform = now[axis]
      if (was === way) return
      n.slides[axis]?.cancel(); delete n.slides[axis]
      if (!Timeline || way === '0') return
      const go = (px: string) => ({ transform: `translate${axis.toUpperCase()}(${px}px)` })
      n.slides[axis] = box.animate([go('0'), go(way === '-' ? `-${FAR}` : `${FAR}`)], { timeline: new Timeline({ source: el, axis }), rangeStart: '0px', rangeEnd: `${FAR}px`, fill: 'both' } as KeyframeAnimationOptions)
    }
    const was = n.ways || '00'
    n.ways = ways
    tie(n.mover, 'y', was[0], ways[0]); tie(n.across, 'x', was[1], ways[1])
  }
  private untie(n: Nest) {
    n.slides.x?.cancel(); n.slides.y?.cancel()
    n.slides = {}; n.ways = ''; n.mover.style.transform = n.across.style.transform = ''
  }

  /** The parts of the window cut out of the layer. */
  private holes: Rect[] = []
  /** Show the ink only where what it is on can show. */
  private trim(n: Nest) {
    const box = (x: number, y: number, x2: number, y2: number) => `M${tidy(x)} ${tidy(y)}H${tidy(x2)}V${tidy(y2)}H${tidy(x)}Z`, held = this.how === 'in' || this.how === 'on'
    let clip = ''
    if (held || this.holes.length) {
      const o = (n.hung ? outside(this.el!) : n.wrap).getBoundingClientRect(), far = 1e5, r = held ? this.frame() : { x: 0, y: 0, w: innerWidth, h: innerHeight }
      const { left, top, right, bottom, holes } = around(r, this.holes)
      // Beyond the edges of the window there is nothing to cut away.
      const x = held || left > r.x ? left - o.x : -far, y = held || top > r.y ? top - o.y : -far, x2 = held || right < r.x + r.w ? right - o.x : far, y2 = held || bottom < r.y + r.h ? bottom - o.y : far
      // The corners go round clockwise and each hole the same way, so "evenodd" leaves the holes empty.
      clip = `path(evenodd, "${box(x, y, x2, y2)}${holes.map(h => box(Math.round(h.x - o.x), Math.round(h.y - o.y), Math.round(h.x + h.w - o.x), Math.round(h.y + h.h - o.y))).join('')}")`
    }
    if (clip === n.clip) return
    n.clip = clip
    n.wrap.style.setProperty('clip-path', clip, held ? 'important' : '')
  }
  /** Where the ink of a box or bar can show in the window, leaving out what is seen to by the layer around it. */
  private frame(): Rect {
    const el = this.el!, all = { x: 0, y: 0, w: innerWidth, h: innerHeight }
    if (this.how === 'on') { const w = windowOf(el); return w ? meet(all, w) : all }
    const r = rectOf(el), own = { x: r.x + el.clientLeft, y: r.y + el.clientTop, w: el.clientWidth, h: el.clientHeight }, w = windowOf(el, false, this.parent?.el ?? null)
    return w ? meet(own, w) : own
  }

  /** Highlighter lying on something dark, in this layer's coordinates. Pale ink over it is written dark. */
  private bright: { path: Path2D; box: Rect; clip?: Rect }[] = []

  redraw() {
    if (this.due) this.measure()
    const { shift } = this
    if (shift.x || shift.y) {
      // From here on what is painted is where it belongs, so the sheet goes back to its own place.
      this.tile = { ...this.tile, x: Math.round(this.tile.x + shift.x), y: Math.round(this.tile.y + shift.y) }
      this.shift = { x: 0, y: 0 }; this.lift()
    }
    this.painted = new Map(this.tfs)
    if (this.items.length && !this.tile.w) this.retile()
    for (const [kind, s] of Object.entries(this.sheets) as [Kind, Sheet][]) { this.fit(kind, s); s.ctx.setTransform(1, 0, 0, 1, 0, 0); s.ctx.clearRect(0, 0, s.canvas.width, s.canvas.height) }
    this.bright = this.items.filter((i): i is Stroke => isMarker(i) && this.sight.lit(i)).map(item => { const tf = this.laid(item); return { path: whiteCoat([{ item, tf }]), box: boxAt(item, tf), clip: tf.clip } })
    for (const it of this.items) this.draw(it)
    this.layCovers()
    this.place()
  }

  /** Paint one more item on top of what is already there. */
  draw(item: Item) {
    if (!this.tile.w) this.retile()
    const k = item.anchor && anchorKey(item)
    if (k && !this.painted.has(k)) this.painted.set(k, less(this.tfs.get(k) ?? STILL, this.shift))
    if (item.type === 'cover' || !overlaps(boxAt(item, this.laid(item)), this.tile)) return
    if (isMarker(item) && this.outgrown(item)) return this.redraw()
    if (!isMarker(item)) { const now = this.sight.night() && this.sight.lit(item) ? atNight(item) : item; this.put('ink', item, c => paint(c, now), onMarker(now)) }
    // Nothing can be blended with another app, so there the colour is pure and the whole sheet is see-through.
    else if (!this.sight.lit(item)) this.put('hl', item, c => { c.fillStyle = this.sight.glass() ? item.color : washOf(item, false); c.fill(path2d(item)) })
    else {
      this.put('glow', item, c => { c.fillStyle = '#fff'; c.fill(path2d(item)) })
      this.put('hl', item, c => colourCoat(c, item))
    }
  }

  /** New highlighter beyond the edge of the sheets there are. */
  private outgrown(item: Item) {
    const b = meet(boxAt(item, this.laid(item)), this.tile)
    return (['glow', 'hl'] as const).some(k => { const at = this.sheets[k]?.at; return at && (k === 'hl' || this.sight.lit(item)) && (b.x < at.x || b.y < at.y || b.x + b.w > at.x + at.w || b.y + b.h > at.y + at.h) })
  }

  /** `dark` is how the item is written where bright highlighter lies over it. */
  private put(kind: Kind, item: Item, brush: (c: CanvasRenderingContext2D) => void, dark: Item | null = null) {
    const fresh = !this.sheets[kind]
    const { ctx, at: o } = this.sheet(kind), t = this.laid(item), k = this.scale, at = (t: Tf) => ctx.setTransform(k * t.s, 0, 0, k * t.s, (t.dx - o.x) * k, (t.dy - o.y) * k)
    const within = (r?: Rect) => { at(STILL); if (r) { ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip() } }
    if (fresh) this.place()
    ctx.save()
    // A slide scrolled inside a box or frame must not leave ink over the bars around it.
    within(t.clip); at(t); brush(ctx)
    if (dark) for (const b of this.bright) if (overlaps(b.box, boxAt(item, t))) { ctx.save(); within(b.clip); ctx.clip(b.path); at(t); paint(ctx, dark); ctx.restore() }
    ctx.restore()
  }

  private layCovers() {
    const want = this.items.filter((i): i is Cover => i.type === 'cover')
    const ids = new Set(want.map(i => i.id))
    for (const [id, b] of this.covers) if (!ids.has(id)) { b.remove(); this.covers.delete(id) }
    for (const c of want) {
      let b = this.covers.get(c.id)
      if (!b) {
        b = document.createElement('button')
        b.className = 'cover'
        b.addEventListener('click', e => { e.stopPropagation(); this.onCover(c.id) })
        this.covers.set(c.id, b)
        this.nest('ink').carry.append(b)
      }
      const t = this.laid(c), r = t === GONE ? { x: 0, y: 0, w: 0, h: 0 } : boxAt(c, t)
      b.hidden = t === GONE
      b.setAttribute('aria-label', c.open ? 'Hide the answer again' : 'Show what is under this cover')
      b.setAttribute('aria-pressed', String(c.open))
      b.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;--c:${c.color}`
    }
  }

  /** Cut these parts of the window out of the layer. */
  hide(rects: Rect[]) {
    const seen = this.how === 'in' ? viewOf(this.el!) : { x: 0, y: 0, w: innerWidth, h: innerHeight }
    this.holes = apart(rects.map(r => meet(r, seen)).filter(r => r.w > 0 && r.h > 0))
    for (const n of Object.values(this.nests)) this.trim(n)
  }

  destroy() {
    this.el?.removeEventListener('scroll', this.onScroll)
    for (const n of Object.values(this.nests)) { this.untie(n); n.wrap.remove(); unname(n.peg) }
    if (this.el && Object.keys(this.nests).length) unname(outside(this.el))
    this.sheets = {}; this.nests = {}; this.covers.clear()
  }

  /** How the ink is held here, for a report on a page where it won't stay. */
  about() { return { held: Object.entries(this.nests).map(([k, n]) => `${k} ${n.way}${n.hung ? '' : ' loose'}`), shift: this.shift, sheet: this.tile } }

  /** Where the ink canvas is on screen, against where it should be. Used by the tests. */
  drift(): Pt {
    const s = Object.values(this.sheets)[0]
    if (!s) return { x: 0, y: 0 }
    const r = s.canvas.getBoundingClientRect(), o = this.origin()
    return { x: r.left - (o.x + s.at.x + this.shift.x), y: r.top - (o.y + s.at.y + this.shift.y) }
  }
}

/** Whether something scrolls backwards: a chat may hang from the bottom, where its newest end is, and count down from zero there. Text written from right to left does the same sideways. */
export function back(el: Element): { up: boolean; left: boolean } {
  const cs = getComputedStyle(el), flex = /flex/.test(cs.display) ? cs.flexDirection : ''
  return { up: el.scrollTop < 0 || flex === 'column-reverse', left: el.scrollLeft < 0 || (cs.direction === 'rtl') !== (flex === 'row-reverse') }
}
const boxAt = (item: Item, t: Tf): Rect => { const b = bounds(item); return { x: b.x * t.s + t.dx, y: b.y * t.s + t.dy, w: b.w * t.s, h: b.h * t.s } }
const whole = (p: Pt): Pt => { const r = devicePixelRatio || 1; return { x: Math.round(p.x * r) / r, y: Math.round(p.y * r) / r } }
const less = (t: Tf, by: Pt): Tf => (t === GONE || (!by.x && !by.y) ? t : { ...t, dx: t.dx - by.x, dy: t.dy - by.y, ...(t.clip && { clip: { ...t.clip, x: t.clip.x - by.x, y: t.clip.y - by.y } }) })
const same = (a: Tf, b: Tf, by: number) => a === b || (a !== GONE && b !== GONE && Math.abs(a.dx - b.dx) <= by && Math.abs(a.dy - b.dy) <= by && Math.abs(a.s - b.s) <= 1e-4 && !shifted(a.clip, b.clip))
const tidy = (v: number) => Math.round(v * 100) / 100
const shifted = (a?: Rect, b?: Rect) => !!a !== !!b || (!!a && !!b && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) > 1)
const keys = new WeakMap<Anchor, string>()
const anchorKey = (i: Item) => { const a = i.anchor!; let k = keys.get(a); if (!k) keys.set(a, (k = `${a.path}|${a.text ?? ''}|${a.x}|${a.y}|${a.w ?? ''}|${a.near?.[1] ?? ''}`)); return k }

/** The element a layer belongs to, found again from its key. */
export const elementFor = (key: LayerKey): Element | null => (key === 'page' || key === 'screen' ? null : find(key.slice(3)))

/** The parts of a bar that hide what is behind it. */
const solid = (el: Element | null, bar: Element) => {
  for (; el; el = above(el)) {
    if (/^(img|video|canvas|iframe)$/.test(el.localName)) return true
    const cs = getComputedStyle(el), m = cs.backgroundColor.match(/[\d.]+/g)
    if (cs.backgroundImage !== 'none' || (m && (m.length < 4 || +m[3] >= 0.5)) || (cs.backdropFilter && cs.backdropFilter !== 'none')) return true
    if (el === bar) return false
  }
  return false
}

/**
 * Headers, side panels and pop-ups that stay put while the page slides under
 * them. Ink on the page should slide under them too, so it is cut away there.
 */
export class Bars {
  private bars: Element[] = []
  private looked = 0
  /** `ink` is how high the ink lies, on our own pages. What is known to lie higher hides it without any help. */
  constructor(private readonly ink = Infinity) {}

  /** Find them by feeling along the window's edges and middle, which is far cheaper than searching the whole page. */
  look(layers: Layer[], surface: HTMLElement) {
    if (!layers.some(l => l.items.length && l.how !== 'screen')) { this.bars = []; this.cut(layers); return }
    const now = performance.now()
    if (now - this.looked > 400) {
      this.looked = now
      const seen = new Set<Element>(), w = innerWidth, h = innerHeight, was = surface.style.pointerEvents
      surface.style.pointerEvents = 'none'
      const feel = (x: number, y: number) => {
        const top = x > 0 && y > 0 && x < w && y < h && stackAt(x, y)[0]
        if (top) for (const { how, el } of homesOf(top)) if (how === 'on' && !seen.has(el) && !(+getComputedStyle(el).zIndex > this.ink) && solid(top, el)) seen.add(el)
      }
      for (const x of [0.02, 0.15, 0.32, 0.5, 0.68, 0.85, 0.98]) for (const y of [4, 28, 60, 110, h * 0.3, h * 0.5, h * 0.75, h - 60, h - 8]) feel(w * x, y)
      // A heading that sticks to the top of a list, and the box to write in at the foot of a chat, lie along the edges of what scrolls.
      for (const l of layers) if (l.items.length && l.how === 'in') {
        const v = viewOf(l.el!)
        for (const x of [0.06, 0.35, 0.65, 0.94]) for (const y of [3, 20, 48, v.h - 48, v.h - 20, v.h - 3]) feel(v.x + v.w * x, v.y + y)
      }
      surface.style.pointerEvents = was
      this.bars = [...seen]
    }
    this.cut(layers)
  }

  cut(layers: Layer[]) {
    const live = this.bars.filter(b => b.isConnected).map(el => ({ el, r: rectOf(el) })).filter(b => b.r.w > 0 && b.r.h > 0)
    for (const l of layers) {
      if (!l.items.length || l.how === 'screen') continue
      // A bar doesn't hide its own ink, nor that of anything inside it.
      l.hide(live.filter(b => { for (let e = l.el; e; e = above(e)) if (e === b.el) return false; return true }).map(b => b.r))
    }
  }
}

/**
 * What is left of `r` when bars that lie right along an edge of it are taken
 * off: a header, or the box to write in at the foot of a chat. The rest stay as
 * holes. The browser cuts along straight edges for nothing, but has to draw
 * everything twice to leave out a hole.
 */
function around(r: Rect, bars: Rect[]) {
  let left = r.x, top = r.y, right = r.x + r.w, bottom = r.y + r.h, holes = bars
  for (let again = true; again; ) {
    again = false
    holes = holes.filter(h => {
      // A narrow strip beside a bar, such as the margin round a rounded box, goes with it.
      const wide = h.x <= left + 40 && h.x + h.w >= right - 40, high = h.y <= top + 4 && h.y + h.h >= bottom - 4
      if (wide && h.y <= top + 2) top = Math.max(top, h.y + h.h)
      else if (wide && h.y + h.h >= bottom - 2) bottom = Math.min(bottom, h.y)
      else if (high && h.x <= left + 2) left = Math.max(left, h.x + h.w)
      else if (high && h.x + h.w >= right - 2) right = Math.min(right, h.x)
      else return true
      again = true
      return false
    })
  }
  return { left, top, right: Math.max(left, right), bottom: Math.max(top, bottom), holes }
}

/** Cut rectangles up so that none overlap, since two holes on top of each other would make a patch. */
function apart(list: Rect[]): Rect[] {
  const out: Rect[] = []
  for (const r of list) {
    let bits = [r]
    for (const o of out) bits = bits.flatMap(b => {
      const m = meet(b, o)
      if (m.w <= 0 || m.h <= 0) return [b]
      return [
        { x: b.x, y: b.y, w: b.w, h: m.y - b.y }, { x: b.x, y: m.y + m.h, w: b.w, h: b.y + b.h - m.y - m.h },
        { x: b.x, y: m.y, w: m.x - b.x, h: m.h }, { x: m.x + m.w, y: m.y, w: b.x + b.w - m.x - m.w, h: m.h },
      ].filter(q => q.w > 0 && q.h > 0)
    })
    out.push(...bits)
  }
  return out
}
