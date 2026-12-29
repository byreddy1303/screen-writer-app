import { find, homesOf, locate, OURS, restless, thingOf, viewOf, waits } from './anchor'
import { above, HOUSE, meet, rectOf, stackAt, windowOf } from './frames'
import { bounds, overlaps, union } from './geometry'
import { atNight, brightInk, colourCoat, isMarker, onMarker, paint, path2d, whiteCoat } from './paint'
import type { Anchor, Cover, Item, LayerKey, Pt, Rect, Stroke } from './types'

/** Highest z-index a page can use; the toolbar sits here and ink just below. */
export const TOP = 2147483647

export function makeHost(name: string, z: number): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement('div')
  host.setAttribute(OURS, name)
  host.style.cssText = `all:initial;position:absolute;top:0;left:0;width:0;height:0;z-index:${z};pointer-events:none;`
  return { host, root: host.attachShadow({ mode: 'open' }) }
}

/** Some pages enlarge or shrink everything in them. What is ours doesn't go along, or ink would land beside the pen. */
export function even(host: HTMLElement) {
  const by = (host.parentElement as { currentCSSZoom?: number } | null)?.currentCSSZoom ?? 1, z = Math.abs(by - 1) < 0.001 ? '' : String(1 / by)
  if (host.style.zoom !== z) host.style.zoom = z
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
export interface Sight {
  lit(i: Item): boolean; night(): boolean; glass(): boolean
  /** Whether this is written on a page of our own, which carries its ink itself. */
  housed(i: Item): boolean
}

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
const KINDS: Kind[] = ['glow', 'hl', 'ink']
/** How tall a strip of ink is, more or less. */
const STRIP = 512
/** More points of the screen than this the strips of a layer don't have between them, four bytes each. Those furthest away go first. */
const ROOM = 3e7
/** What lies on a strip, and for each kind of sheet from where to where. */
interface Row { items: Item[]; at: Partial<Record<Kind, Rect>> }
/** From where to where something reaches. */
interface Ends { x0: number; y0: number; x1: number; y1: number }

/* ---------- ink inside its page ---------- */

/** More points of the screen than this in one picture would take too much memory. */
const MOST = 2.4e7
/** Whether a page is small enough, at the size it is shown at, to have its ink painted on it all at once. */
const roomy = (el: Element, k: number) => { const { width: w, height: h } = el.getBoundingClientRect(); return w * h * k * k <= MOST }

/**
 * The ink on one such page. It is painted once, when the page is, which is well
 * before that comes into sight, and from then on it lies in the page like
 * anything printed there. So however fast the pages go by, and however busy the
 * browser is with the next ones, none is ever seen without what was written on it.
 */
class House {
  readonly host = document.createElement('div')
  private root = this.host.attachShadow({ mode: 'open' })
  private sheets: Partial<Record<Kind, Sheet>> = {}
  private covers: HTMLElement | null = null
  private items: Item[] = []
  private how = ''
  private wide = 0
  private later = 0
  private bright: { path: Path2D; box: Rect }[] = []

  constructor(readonly el: HTMLElement, private sight: Sight, looks: Node, private onCover: (id: string) => void) {
    this.host.setAttribute(OURS, 'ink')
    // It has no depth of its own, or the highlighter couldn't blend with the page under it. `--ink` is how all of it is put out of sight at once.
    this.host.style.cssText = 'all:initial;display:var(--ink-shown,block);position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;'
    this.root.append(looks)
  }
  private signs(items: Item[]) { return `${devicePixelRatio} ${this.sight.night()} ${items.map(i => (i.type === 'cover' ? (i.open ? 3 : 2) : isMarker(i) && this.sight.lit(i) ? 1 : 0)).join('')}` }
  private tf(i: Item): Tf { const a = i.anchor!, s = a.w ? this.wide / a.w : 1; return { s, dx: -a.x * s, dy: -a.y * s } }

  /** See that what is painted is what should be. */
  paint(items: Item[]) {
    const w = this.el.getBoundingClientRect().width, was = this.items, in_ = this.host.parentElement === this.el
    if (!w) return
    const alike = in_ && was.every((i, n) => i === items[n]), how = this.signs(items)
    if (alike && items.length === was.length && how === this.how) {
      if (Math.abs(w - this.wide) < 0.01) return
      // Only its size has changed. Until that comes to rest the picture there is grows and shrinks with the page, as the page's own does.
      clearTimeout(this.later); this.later = window.setTimeout(() => this.all(items), 120)
      return
    }
    // The common case: one more stroke on top of what is there.
    if (alike && items.length === was.length + 1 && Math.abs(w - this.wide) < 0.01 && this.add(items[was.length])) { this.items = items; this.how = how; return }
    this.all(items)
  }
  private all(items: Item[]) {
    clearTimeout(this.later)
    const { el } = this, r = el.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1)
    if (!r.width || !r.height) return
    if (this.host.parentElement !== el) el.append(this.host)
    this.items = items; this.how = this.signs(items); this.wide = r.width
    // Its points fall on those of the screen, so that lines are as sharp as they can be.
    const snap = (v: number, o: number) => Math.floor((v + o) * k) / k - o
    this.bright = items.filter((i): i is Stroke => isMarker(i) && this.sight.lit(i)).map(item => { const tf = this.tf(item); return { path: whiteCoat([{ item, tf }]), box: boxAt(item, tf) } })
    for (const kind of ['glow', 'hl', 'ink'] as const) {
      const mine = items.filter(i => i.type !== 'cover' && (kind === 'ink' ? !isMarker(i) : isMarker(i) && (kind === 'hl' || this.sight.lit(i))))
      let b: Rect | null = null
      for (const i of mine) b = union(b, boxAt(i, this.tf(i)))
      if (!b) { this.drop(kind); continue }
      b = { x: b.x - 8, y: b.y - 8, w: b.w + 16, h: b.h + 16 }
      // More is likely to be written on this page, so there is room for it from the start. Highlighter is blended in every frame, so its sheet is only as large as it has to be.
      if (kind === 'ink') { const page = union({ x: 0, y: 0, w: r.width, h: r.height }, b); if (page.w * page.h * k * k <= MOST) b = page }
      const x = snap(b.x, r.left), y = snap(b.y, r.top)
      this.lay(kind, { x, y, w: Math.ceil((b.x + b.w - x) * k) / k, h: Math.ceil((b.y + b.h - y) * k) / k }, k)
      for (const i of mine) this.brush(kind, i)
    }
    this.layCovers()
  }
  /** Lengths on the page grow with it by themselves. */
  private grows() { const z = parseFloat(getComputedStyle(this.el).getPropertyValue('--z')); return z > 0 ? (v: number) => `calc(var(--z) * ${v / z}px)` : (v: number) => `${v}px` }
  private lay(kind: Kind, at: Rect, k: number) {
    let s = this.sheets[kind]
    if (!s) {
      const canvas = document.createElement('canvas')
      canvas.style.cssText = `position:absolute;display:block;pointer-events:none;z-index:${{ glow: 10, hl: 11, ink: 12 }[kind]};mix-blend-mode:${BLEND[kind]};`
      this.root.append(canvas); s = this.sheets[kind] = { canvas, ctx: canvas.getContext('2d')!, at }
    }
    k = Math.min(k, Math.sqrt(MOST / (at.w * at.h)), 16000 / Math.max(at.w, at.h))
    const { canvas, ctx } = s, W = Math.max(1, Math.round(at.w * k)), H = Math.max(1, Math.round(at.h * k)), px = this.grows()
    s.at = at; ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H } else ctx.clearRect(0, 0, W, H)
    Object.assign(canvas.style, { left: px(at.x), top: px(at.y), width: px(at.w), height: px(at.h) })
  }
  private brush(kind: Kind, item: Item) {
    const { canvas, ctx, at: o } = this.sheets[kind]!, k = canvas.width / o.w, t = this.tf(item), to = (t: Tf) => ctx.setTransform(k * t.s, 0, 0, k * t.s, (t.dx - o.x) * k, (t.dy - o.y) * k)
    ctx.save(); to(t)
    lay(ctx, kind, item, this.sight)
    const dark = kind === 'ink' && onMarker(seen(item, this.sight))
    if (dark) for (const b of this.bright) if (overlaps(b.box, boxAt(item, t))) { ctx.save(); to(STILL); ctx.clip(b.path); to(t); paint(ctx, dark); ctx.restore() }
    ctx.restore()
  }
  /** Says no if one more takes painting all of it again. */
  private add(item: Item): boolean {
    const kind: Kind = isMarker(item) ? 'hl' : 'ink', s = this.sheets[kind]
    if (!s || item.type === 'cover' || (isMarker(item) && this.sight.lit(item))) return false
    const b = boxAt(item, this.tf(item)), { at } = s
    if (b.x < at.x + 2 || b.y < at.y + 2 || b.x + b.w > at.x + at.w - 2 || b.y + b.h > at.y + at.h - 2) return false
    this.brush(kind, item)
    return true
  }
  private layCovers() {
    this.covers?.remove(); this.covers = null
    const list = this.items.filter((i): i is Cover => i.type === 'cover')
    if (!list.length) return
    const px = this.grows()
    this.covers = div('position:absolute;left:0;top:0;width:0;height:0;z-index:13;')
    for (const c of list) {
      const b = coverFor(c, () => this.onCover(c.id)), r = boxAt(c, this.tf(c))
      b.style.cssText = `left:${px(r.x)};top:${px(r.y)};width:${px(r.w)};height:${px(r.h)};--c:${c.color}`
      this.covers.append(b)
    }
    this.root.append(this.covers)
  }
  private drop(kind: Kind) { const s = this.sheets[kind]; if (!s) return; s.canvas.width = s.canvas.height = 0; s.canvas.remove(); delete this.sheets[kind] }
  /** Out of the page. The memory is given back at once, not when the browser gets round to it. */
  leave() { clearTimeout(this.later); this.host.remove(); this.covers?.remove(); for (const k of Object.keys(this.sheets) as Kind[]) this.drop(k); this.items = []; this.how = '' }
  /** Where its ink is in the window, against where the page is. */
  drift(): Pt { const s = Object.values(this.sheets)[0], r = this.el.getBoundingClientRect(), c = s?.canvas.getBoundingClientRect(); return s && c ? { x: c.left - r.left - (s.at.x * r.width) / this.wide, y: c.top - r.top - (s.at.y * r.width) / this.wide } : { x: 0, y: 0 } }
}
/** An item as it is to be seen now: at night, ink meant for white paper is turned light. */
const seen = (i: Item, sight: Sight) => (sight.night() && sight.lit(i) ? atNight(i) : i)
/** Put one item on one of the sheets. */
function lay(ctx: CanvasRenderingContext2D, kind: Kind, i: Item, sight: Sight) {
  if (kind === 'ink') return paint(ctx, seen(i, sight))
  const s = i as Stroke
  if (kind === 'glow') { ctx.fillStyle = '#fff'; ctx.fill(path2d(s)) }
  else if (sight.lit(s)) colourCoat(ctx, s)
  // Nothing can be blended with another app, so there the colour is pure and the whole sheet is see-through.
  else { ctx.fillStyle = brightInk(ctx, s, false, sight.glass()); ctx.fill(path2d(s)) }
}
/** What hides an answer until it is pressed. */
function coverFor(c: Cover, flip: () => void) {
  const b = document.createElement('button')
  b.className = 'cover'
  // Nothing under it is to think that it was pressed itself.
  for (const t of ['pointerdown', 'mousedown', 'dblclick']) b.addEventListener(t, e => e.stopPropagation())
  b.addEventListener('click', e => { e.stopPropagation(); flip() })
  tell(b, c)
  return b
}
function tell(b: HTMLElement, c: Cover) {
  b.setAttribute('aria-label', c.open ? 'Hide the answer again' : 'Show what is under this cover')
  b.setAttribute('aria-pressed', String(c.open))
}
interface Sheet { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; /** The part of the layer it covers. */ at: Rect }

/**
 * One coordinate space of ink.
 *
 * The ink is painted on canvases that live *in* the scrolled content rather
 * than floating over the window, so the browser moves both together and the ink
 * cannot trail behind. They lie one below the other in strips, only there where
 * something is written. What is in view is painted at once, and then all the
 * rest, a strip at a time, as far as memory allows. So scrolling as a rule takes
 * no painting at all, and however busy the page is, the ink is there already.
 */
export class Layer {
  private sheets: Record<Kind, Map<number, Sheet>> = { glow: new Map(), hl: new Map(), ink: new Map() }
  private nests: Partial<Record<Kind, Nest>> = {}
  /** The strips that are painted as they should be, and what part of the layer each covers. */
  private done = new Map<number, Rect>()
  /** From where to where across. Null while nothing is painted. */
  private wide: { x: number; w: number } | null = null
  private scale = 1
  /** How tall a strip is: a whole number of points of the screen, or there would be a seam between it and the next. */
  private high = STRIP
  /** Where every glued-to thing is now, and where it was when the ink was last painted. */
  private tfs = new Map<string, Tf>()
  private painted = new Map<string, Tf>()
  /** How far all of it has moved since. Then what is painted is shifted by as much, and needs no painting. */
  private shift: Pt = { x: 0, y: 0 }
  /** Something has moved since this was last asked. */
  private went = false
  private covers = new Map<string, HTMLButtonElement>()
  /** All the ink that belongs here. */
  private all: Item[] = []
  /** What of it is painted over the window. The rest lies in pages that carry it themselves. */
  private loose: Item[] = []
  private inside = new Map<HTMLElement, Item[]>()
  private houses = new Map<HTMLElement, House>()
  get items() { return this.all }
  set items(list: Item[]) { this.all = list; this.sort() }
  /** Whether any of it is painted over the window, where it has to be kept in its place. */
  get over() { return this.loose.length > 0 }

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

  /** The page of our own that an item is written on. */
  pageOf(i: Item): HTMLElement | null { return this.sight.housed(i) ? (thingOf(i.anchor!, this.el) as HTMLElement | null) : null }
  private sizes = new Map<HTMLElement, boolean>()
  private sort() {
    const inside = new Map<HTMLElement, Item[]>(), loose: Item[] = [], k = this.wantScale()
    this.sizes.clear()
    for (const i of this.all) {
      if (!this.sight.housed(i)) { loose.push(i); continue }
      const el = this.pageOf(i)
      if (!el) continue
      let fits = this.sizes.get(el)
      if (fits === undefined) this.sizes.set(el, (fits = roomy(el, k)))
      // A page blown up to many times the window would take too much memory. There only what is near the window is painted.
      if (!fits) { loose.push(i); continue }
      const at = inside.get(el)
      if (at) at.push(i); else inside.set(el, [i])
    }
    this.inside = inside; this.loose = loose
  }
  /** See that every page that is drawn has its ink on it, and that no other keeps any. */
  tend() {
    const k = this.wantScale()
    for (const [el, fits] of this.sizes) if (el.hasAttribute(HOUSE) && roomy(el, k) !== fits) { this.sort(); break }
    for (const [el, h] of this.houses) if (!this.inside.has(el) || !el.isConnected || !el.hasAttribute(HOUSE)) { h.leave(); this.houses.delete(el) }
    for (const [el, items] of this.inside) {
      if (!el.isConnected || !el.hasAttribute(HOUSE)) continue
      let h = this.houses.get(el)
      if (!h) this.houses.set(el, (h = new House(el, this.sight, this.hosts.ink.querySelector('style')!.cloneNode(true), this.onCover)))
      h.paint(items)
    }
  }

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
    this.due = 0; this.stamp = ''; clearTimeout(this.late)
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
    const { tfs } = this, near: Item[] = [], v = this.view(), t = (this.known = { x: v.x - v.w, y: v.y - v.h * 1.5, w: v.w * 3, h: v.h * 4 })
    for (const i of this.items) {
      const at = i.anchor ? tfs.get(anchorKey(i)) : STILL
      // Of what is out of sight, only what is folded away: what isn't in the page at all is told of when it comes back.
      if (!at || (at === GONE ? thingOf(i.anchor!, this.el) : overlaps(boxAt(i, at), t))) near.push(i)
    }
    if (near.length < this.items.length) { this.due = 1; clearTimeout(this.late); this.late = window.setTimeout(() => { if (this.due && this.loose.length) { this.measure(); this.sync() } }, 300) }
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
  /** Some of the ink hasn't been measured since the page last changed: what lies outside `known`. It is as soon as there is time for it. */
  private due = 0
  private late = 0
  private known: Rect = { x: 0, y: 0, w: 0, h: 0 }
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

  /**
   * See whether what is painted can simply be shifted. What has moved by itself
   * is painted anew, and nothing else is. Returns true if there is any.
   */
  private settle(items: Item[], added: Item | null): boolean {
    if (!this.loose.length || !this.wide) return this.loose.length > 0
    if (this.inside.size) { const loose = new Set(this.loose); items = items.filter(i => loose.has(i)) }
    const { painted, shift } = this, votes = new Map<string, { n: number; x: number; y: number }>(), v = this.view(), eye = { x: v.x - 60, y: v.y - 60, w: v.w + 120, h: v.h + 120 }, now = (k: string) => (k ? this.tfs.get(k)! : STILL)
    // What can be seen decides. A stroke glued to nothing stays where it is.
    for (const i of items) {
      const k = keyOf(i), a = painted.get(k), b = now(k)
      if (!a || a === GONE || b === GONE || Math.abs(a.s - b.s) > 1e-4) continue
      const x = b.dx - a.dx, y = b.dy - a.dy, way = `${Math.round(x * 2)} ${Math.round(y * 2)}`, n = overlaps(boxAt(i, b), eye) ? 1000 : 1, had = votes.get(way)
      if (had) had.n += n; else votes.set(way, { n, x, y })
    }
    let best = { n: 0, ...shift }
    for (const o of votes.values()) if (o.n > best.n) best = o
    // Whole points of the screen, so that a line looks the same wherever it is and never shimmers.
    const to = whole(best), by = 0.5 / (devicePixelRatio || 1) + 0.1, off = new Set<string>()
    if (to.x !== shift.x || to.y !== shift.y) { this.shift = to; this.lift() }
    for (const i of items) {
      const k = keyOf(i), a = painted.get(k), b = now(k)
      if ((!a && i === added) || (a === b && a === GONE)) continue
      if (!a || !same(a, less(b, to), by)) off.add(k)
    }
    if (!off.size) return false
    const mine = this.loose.filter(i => off.has(keyOf(i)))
    for (const i of mine) if (painted.has(keyOf(i))) this.spoil(i)
    for (const k of off) painted.set(k, less(now(k), to))
    for (const i of mine) this.spoil(i)
    this.plan = null
    if (this.covers.size) this.layCovers()
    return true
  }
  /** Where an item is on the sheet. Rounded to whole points of the screen, unless it is drawn at another size. */
  private laid(i: Item): Tf {
    const k = keyOf(i)
    let t = this.painted.get(k)
    // Not seen before.
    if (!t) this.painted.set(k, (t = less((k ? this.tfs.get(k) : null) ?? STILL, this.shift)))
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

  /* ---------- the strips ---------- */

  /** What lies on each strip that has anything on it. Worked out anew once anything was added, taken away or has moved by itself. */
  private plan: Map<number, Row> | null = null
  private chart(): Map<number, Row> {
    if (this.plan) return this.plan
    const plan = (this.plan = new Map<number, Row>())
    this.bright = []
    for (const i of this.loose) {
      if (i.type === 'cover') continue
      const t = this.laid(i)
      if (t === GONE) continue
      const b = boxAt(i, t), kinds = this.kindsOf(i)
      if (kinds.includes('glow')) this.bright.push({ path: whiteCoat([{ item: i as Stroke, tf: t }]), box: b, clip: t.clip })
      for (const n of this.rows(b)) {
        let r = plan.get(n)
        if (!r) plan.set(n, (r = { items: [], at: {} }))
        r.items.push(i)
        for (const k of kinds) r.at[k] = union(r.at[k] ?? null, b)
      }
    }
    return plan
  }
  private kindsOf(i: Item): Kind[] { return !isMarker(i) ? ['ink'] : this.sight.lit(i) ? ['glow', 'hl'] : ['hl'] }
  /** The strips that something lies on. */
  private rows(b: Rect): number[] { const a = Math.floor(b.y / this.high), z = Math.floor((b.y + b.h) / this.high); return Array.from({ length: Math.max(0, Math.min(z - a + 1, 2000)) }, (_, n) => a + n) }
  /** What is painted where this lies is no longer true. */
  private spoil(i: Item) { const t = i.type === 'cover' ? GONE : this.laid(i); if (t !== GONE) for (const n of this.rows(boxAt(i, t))) this.done.delete(n) }

  /** What a strip covers, as far as there is anything to write on there. */
  private strip(n: number, all: Ends): Rect {
    const { high, scale: k, shift } = this, { x, w } = this.wide!, y = Math.max(n * high, Math.ceil((all.y0 - shift.y) * k) / k), end = Math.min((n + 1) * high, Math.floor((all.y1 - shift.y) * k) / k)
    return { x, y, w, h: Math.max(0, end - y) }
  }
  /** How much of a strip a sheet has to cover for what lies on it: only there does it cost anything. */
  private piece(b: Rect, r: Rect): Rect {
    const k = this.scale, x = Math.floor((b.x - 8) * k) / k, y = Math.floor((b.y - 8) * k) / k
    return meet(r, { x, y, w: Math.ceil((b.x + b.w + 8 - x) * k) / k, h: Math.ceil((b.y + b.h + 8 - y) * k) / k })
  }
  /** Paint one strip afresh. Where somebody is writing just now, there is room for more beside it. */
  private paintStrip(n: number, all: Ends, writing = false) {
    const had = Object.keys(this.nests).length, row = this.chart().get(n), r = this.strip(n, all)
    this.done.set(n, r)
    for (const kind of KINDS) {
      const b = row?.at[kind], was = this.sheets[kind].get(n)
      let at = b && r.h > 0 ? this.piece(b, r) : null
      if (!at || at.w <= 0 || at.h <= 0) { this.give(kind, n); continue }
      if (writing && kind === 'ink') { const v = this.view(); at = this.piece(union(at, meet(r, { x: v.x - this.shift.x, y: r.y, w: v.w, h: r.h })), r) }
      // A sheet that is large enough stays as it is.
      if (was && holds(was.at, at) && holds(r, was.at)) at = was.at
      let s = was
      if (!s) {
        const canvas = document.createElement('canvas')
        canvas.style.cssText = 'position:absolute;display:block;pointer-events:none;'
        this.nest(kind).carry.append(canvas)
        this.sheets[kind].set(n, (s = { canvas, ctx: canvas.getContext('2d')!, at }))
      }
      const { canvas, ctx } = s, w = Math.max(1, Math.round(at.w * this.scale)), h = Math.max(1, Math.round(at.h * this.scale))
      s.at = at; ctx.setTransform(1, 0, 0, 1, 0, 0)
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h } else ctx.clearRect(0, 0, w, h)
      Object.assign(canvas.style, { left: at.x + 'px', top: at.y + 'px', width: at.w + 'px', height: at.h + 'px' })
    }
    for (const it of row?.items ?? []) for (const kind of this.kindsOf(it)) if (this.sheets[kind].has(n)) this.put(kind, n, it)
    if (Object.keys(this.nests).length !== had) this.place()
  }
  /** Take a sheet away. The memory is given back at once, not when the browser gets round to it. */
  private give(kind: Kind, n: number) { const s = this.sheets[kind].get(n); if (!s) return; this.sheets[kind].delete(n); s.canvas.width = s.canvas.height = 0; s.canvas.remove() }
  private drop(n: number) { this.done.delete(n); for (const k of KINDS) this.give(k, n) }

  private going = 1
  private last = 0
  private soon = 0
  /**
   * See that everything in view is painted, and then all the rest, one strip at
   * a time: first those that lie the way things are going. What is painted as it
   * should be already is left alone.
   */
  private reach(all: Ends) {
    const plan = this.chart(), v = this.view(), { shift, high, done } = this, still = this.how === 'screen' || this.how === 'on', top = v.y - shift.y, end = top + v.h, middle = (top + end) / 2, slack = still ? 0 : Math.min(v.h * 0.25, 200)
    for (const k of KINDS) for (const n of [...this.sheets[k].keys()]) if (!plan.get(n)?.at[k]) this.give(k, n)
    for (const n of [...done.keys()]) if (!plan.has(n)) done.delete(n)
    if (Math.abs(middle - this.last) > 1) { this.going = middle > this.last ? 1 : -1; this.last = middle }
    const far = (n: number) => Math.max(0, n * high - end, top - (n + 1) * high)
    const rows = [...plan.keys()].filter(n => (n + 1) * high > all.y0 - shift.y && n * high < all.y1 - shift.y && (!still || far(n) <= 0)).map(n => ({ n, far: far(n) })).sort((a, b) => a.far - b.far)
    // The page may have grown since, so that more of it shows.
    const lacks = (n: number) => { const had = done.get(n), r = this.strip(n, all); return !had || (Object.values(plan.get(n)!.at).some(b => (b.y + b.h > had.y + had.h + 1 && r.y + r.h > had.y + had.h + 1) || (b.y < had.y - 1 && r.y < had.y - 1))) }
    const cost = (n: number) => { const r = this.strip(n, all), at = plan.get(n)!.at; let c = 0; for (const k of KINDS) if (at[k]) { const p = this.sheets[k].get(n)?.at ?? meet(at[k], r); c += Math.max(0, p.w) * Math.max(0, p.h) } return c * this.scale ** 2 }
    let room = ROOM, now: number[] = [], next: { n: number; far: number }[] = []
    for (const { n, far } of rows) {
      room -= cost(n)
      if (far > slack && room < -ROOM * 0.3) { this.drop(n); continue }
      if ((far > slack && room < 0) || !lacks(n)) continue
      if (far <= slack) now.push(n); else next.push({ n, far: (n * high > middle ? 1 : -1) === this.going ? far : far * 2 + high })
    }
    const more = now.length ? next.length : next.length - 1
    if (!now.length && next.length) now = [next.reduce((a, b) => (b.far < a.far ? b : a)).n]
    if (!now.length) return
    // Our own canvases can prop the page open after its content has shrunk, so its size is measured without them.
    all = this.bare(() => this.extent())
    for (const n of now) this.paintStrip(n, all)
    if (more > 0) this.soon ||= requestAnimationFrame(() => { this.soon = 0; if (this.loose.length && this.wide) this.reach(this.extent()) })
  }
  private bare<T>(f: () => T): T {
    if (this.how !== 'page') return f()
    const mine = Object.values(this.nests)
    for (const n of mine) n.wrap.style.display = 'none'
    try { return f() } finally { for (const n of mine) n.wrap.style.display = '' }
  }

  /**
   * Keep the ink painted, and where it belongs. Call on scroll and resize, and
   * when anything has changed: `changed` is what was drawn, altered or taken
   * away, as it was and as it is.
   */
  sync(changed?: readonly Item[]) {
    this.tend()
    if (!this.loose.length) return this.empty()
    this.place()
    const v = this.view(), { known } = this
    // Some of what is coming into view may not have been looked for since the page last changed.
    if (this.due && (v.y < known.y || v.x < known.x || v.y + v.h > known.y + known.h || v.x + v.w > known.x + known.w)) this.measure()
    const all = this.extent(), { wide } = this, x = wide ? wide.x + this.shift.x : 0
    if (!wide || this.scale !== this.wantScale() || x > Math.max(all.x0, v.x) + 1 || x + wide.w < Math.min(all.x1, v.x + v.w) - 1) return this.redraw()
    if (changed) {
      const mine = changed.length > 8 ? new Set(this.loose) : null
      // What was taken away isn't here any more, but it was painted.
      for (const i of changed) if (!i.anchor || this.painted.has(keyOf(i)) || (mine ? mine.has(i) : this.loose.includes(i))) this.spoil(i)
      this.plan = null; this.layCovers()
    }
    this.reach(all)
  }

  private wantScale() { return Math.min(3, devicePixelRatio || 1) }

  /** From where to where there is anything to write on, in this layer's coordinates. A list that hangs from the bottom goes up from its first screenful. */
  private extent(): Ends {
    if (this.how === 'screen') return { x0: 0, y0: 0, x1: innerWidth, y1: innerHeight }
    if (this.how === 'on') { const v = this.view(); return { x0: -Infinity, y0: -Infinity, x1: v.x + v.w, y1: v.y + v.h } }
    // In full screen the page behind may be smaller than the window.
    if (document.fullscreenElement) return { x0: 0, y0: 0, x1: scrollX + innerWidth, y1: scrollY + innerHeight }
    const el = this.how === 'page' ? document.documentElement : this.el!, w = Math.max(el.scrollWidth, el.clientWidth), h = Math.max(el.scrollHeight, el.clientHeight), { up, left } = back(el)
    return { x0: left ? el.clientWidth - w : 0, x1: left ? el.clientWidth : w, y0: up ? el.clientHeight - h : 0, y1: up ? el.clientHeight : h }
  }

  /** How sharp, and from where to where across, everything is painted. */
  private across() {
    const [v, all] = this.bare(() => [this.view(), this.extent()] as const), k = this.wantScale(), was = this.wide
    // All of it, unless that is many times as wide as the window.
    const still = this.how === 'screen' || this.how === 'on', side = still ? 0 : all.x1 - all.x0 <= v.w * 3 ? Infinity : v.w
    const x = Math.max(all.x0, Math.floor((v.x - side) * k) / k)
    this.wide = { x, w: Math.max(1, Math.min(all.x1, Math.ceil((v.x + v.w + side) * k) / k) - x) }
    // The sheets there are can be used again, unless they would lie elsewhere from now on.
    if (was && was.x === x && was.w === this.wide.w && k === this.scale && !this.shift.x && !this.shift.y) return
    for (const which of KINDS) for (const n of [...this.sheets[which].keys()]) this.give(which, n)
    this.scale = k; this.high = Math.round(STRIP * k) / k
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
    if (this.how === 'page') {
      // The page may have become shorter than the ink on it reaches, and that must not keep it as long as it was.
      const { shift } = this, low = document.documentElement.scrollHeight - 2, ends = KINDS.flatMap(k => [...this.sheets[k]]).filter(([, s]) => s.at.y + s.at.h + shift.y >= low)
      if (!ends.length) return
      const all = this.bare(() => this.extent()), past = ends.filter(([, s]) => s.at.y + s.at.h + shift.y > all.y1 + 1)
      for (const [n] of past) this.done.delete(n)
      if (past.length) this.reach(all)
      return
    }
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

  /** Paint all of it afresh. */
  redraw() {
    this.tend()
    if (!this.loose.length) return this.empty()
    if (this.due) this.measure()
    this.across()
    // From here on what is painted is where it belongs.
    this.shift = { x: 0, y: 0 }; this.lift()
    this.painted = new Map(this.tfs); this.plan = null; this.done.clear()
    this.reach(this.extent())
    this.layCovers()
    this.place()
  }

  /** Nothing is painted over the window any more. */
  private empty() {
    if (!this.wide) return
    for (const k of KINDS) for (const n of [...this.sheets[k].keys()]) this.give(k, n)
    this.covers.forEach(b => b.remove()); this.covers.clear()
    cancelAnimationFrame(this.soon); this.soon = 0; clearTimeout(this.late)
    this.done.clear(); this.painted = new Map(); this.plan = null; this.bright = []; this.wide = null; this.shift = { x: 0, y: 0 }; this.lift()
  }

  /** Paint one more item on top of what is already there. */
  draw(item: Item) {
    if (this.sight.housed(item) && !this.loose.includes(item)) return this.tend()
    if (!this.wide) return this.redraw()
    if (item.type === 'cover') return this.layCovers()
    this.plan = null
    const t = this.laid(item)
    if (t === GONE) return
    const b = boxAt(item, t), kinds = this.kindsOf(item)
    let all: Ends | null = null
    for (const n of this.rows(b)) {
      const r = this.done.get(n), part = r && meet(b, r), room = part && kinds.every(k => { const at = this.sheets[k].get(n)?.at; return at && holds(at, part) })
      // The first of its kind here, or beyond the edge of the sheet there is.
      if (room) for (const k of kinds) this.put(k, n, item); else this.paintStrip(n, (all ??= this.bare(() => this.extent())), true)
    }
  }

  private put(kind: Kind, i: number, item: Item) {
    const { ctx, at: o } = this.sheets[kind].get(i)!, t = this.laid(item), k = this.scale, at = (t: Tf) => ctx.setTransform(k * t.s, 0, 0, k * t.s, (t.dx - o.x) * k, (t.dy - o.y) * k)
    const within = (r?: Rect) => { at(STILL); if (r) { ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip() } }
    ctx.save()
    // A slide scrolled inside a box or frame must not leave ink over the bars around it.
    within(t.clip); at(t); lay(ctx, kind, item, this.sight)
    // Where bright highlighter lies over it, pale ink is written dark.
    const dark = kind === 'ink' && this.bright.length ? onMarker(seen(item, this.sight)) : null
    if (dark) for (const b of this.bright) if (overlaps(b.box, boxAt(item, t))) { ctx.save(); within(b.clip); ctx.clip(b.path); at(t); paint(ctx, dark); ctx.restore() }
    ctx.restore()
  }

  private layCovers() {
    const want = this.loose.filter((i): i is Cover => i.type === 'cover')
    const ids = new Set(want.map(i => i.id))
    for (const [id, b] of this.covers) if (!ids.has(id)) { b.remove(); this.covers.delete(id) }
    for (const c of want) {
      let b = this.covers.get(c.id)
      if (!b) {
        b = coverFor(c, () => this.onCover(c.id))
        this.covers.set(c.id, b)
        this.nest('ink').carry.append(b)
      }
      const t = this.laid(c), r = t === GONE ? { x: 0, y: 0, w: 0, h: 0 } : boxAt(c, t)
      b.hidden = t === GONE; tell(b, c)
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
    for (const h of this.houses.values()) h.leave()
    this.empty()
    this.nests = {}; this.covers.clear(); this.houses.clear()
  }

  /** How the ink is held here, for a report on a page where it won't stay. */
  about() { return { held: Object.entries(this.nests).map(([k, n]) => `${k} ${n.way}${n.hung ? '' : ' loose'}`), shift: this.shift, sheet: this.wide, strips: this.done.size } }

  /** Where the ink canvas is on screen, against where it should be. Used by the tests. */
  drift(): Pt {
    const [s] = KINDS.flatMap(k => [...this.sheets[k].values()]), [h] = this.houses.values()
    if (!s) return h?.drift() ?? { x: 0, y: 0 }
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
const holds = (a: Rect, b: Rect) => b.x >= a.x - 0.01 && b.y >= a.y - 0.01 && b.x + b.w <= a.x + a.w + 0.01 && b.y + b.h <= a.y + a.h + 0.01
const whole = (p: Pt): Pt => { const r = devicePixelRatio || 1; return { x: Math.round(p.x * r) / r, y: Math.round(p.y * r) / r } }
const less = (t: Tf, by: Pt): Tf => (t === GONE || (!by.x && !by.y) ? t : { ...t, dx: t.dx - by.x, dy: t.dy - by.y, ...(t.clip && { clip: { ...t.clip, x: t.clip.x - by.x, y: t.clip.y - by.y } }) })
const same = (a: Tf, b: Tf, by: number) => a === b || (a !== GONE && b !== GONE && Math.abs(a.dx - b.dx) <= by && Math.abs(a.dy - b.dy) <= by && Math.abs(a.s - b.s) <= 1e-4 && !shifted(a.clip, b.clip))
const tidy = (v: number) => Math.round(v * 100) / 100
const shifted = (a?: Rect, b?: Rect) => !!a !== !!b || (!!a && !!b && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) > 1)
const keys = new WeakMap<Anchor, string>()
/** Things with the same key move as one. What is glued to nothing has none. */
const keyOf = (i: Item) => (i.anchor ? anchorKey(i) : '')
const anchorKey = (i: Item) => { const a = i.anchor!; let k = keys.get(a); if (!k) keys.set(a, (k = `${a.path}|${a.text ?? ''}|${a.at ?? ''}${a.side ? 's' : ''}${a.lost ? '-' : ''}${a.within ? 'i' : ''}|${a.x}|${a.y}|${a.w ?? ''}|${a.near?.[1] ?? ''}`)); return k }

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
    if (!layers.some(l => l.over && l.how !== 'screen')) { this.bars = []; this.cut(layers); return }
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
      for (const l of layers) if (l.over && l.how === 'in') {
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
      if (!l.over || l.how === 'screen') continue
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
