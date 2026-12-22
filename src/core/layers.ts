import { find, homesOf, locate, OURS, restless, thingOf, viewOf } from './anchor'
import { above, meet, rectOf, stackAt, windowOf } from './frames'
import { bounds, overlaps, union } from './geometry'
import { atNight, colourCoat, isMarker, onMarker, paint, path2d, washOf, whiteCoat } from './paint'
import type { Cover, Item, LayerKey, Pt, Rect, Stroke } from './types'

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
const GONE: Tf = { s: 1, dx: 0, dy: 0, clip: { x: 0, y: 0, w: 0, h: 0 } }

/**
 * Two boxes that put a layer in its place: `wrap` is the window it shows
 * through, `mover` carries the ink and scrolls. A layer inside another sits in
 * the outer one's mover, so it is carried along and cut off by both.
 */
interface Nest { wrap: HTMLElement; across: HTMLElement; mover: HTMLElement; slides: Partial<Record<'x' | 'y', Animation>>; travel: string }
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
  private tfs = new Map<string, Tf>()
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

  /** Measure where every glued-to thing is. Returns true if anything moved. */
  measure(): boolean {
    let moved = false
    const o = this.origin(), next = new Map<string, Tf>()
    for (const it of this.items) {
      if (!it.anchor) continue
      const k = anchorKey(it)
      if (next.has(k)) continue
      const at = locate(it.anchor, o, this.el), was = this.tfs.get(k)
      // If the page dropped that element, leave the ink where it last was.
      let t = was ?? STILL
      // Folded away, such as a closed section or another tab: its ink goes with it.
      const thing = at ? null : thingOf(it.anchor)
      if (thing && !thing.getClientRects().length) t = GONE
      // ...unless it was on a slide or in a frame, which may be loading something else entirely.
      // A paragraph deleted from a note takes its ink with it, and undo brings both back.
      if (!at && (restless(it.anchor) || it.anchor.path.startsWith('[data-id'))) t = GONE
      if (at) {
        const s = it.anchor.w && at.w ? at.w / it.anchor.w : 1
        t = { s, dx: at.x - it.anchor.x * s, dy: at.y - it.anchor.y * s, clip: at.clip }
      }
      if (!was ? t !== STILL && (Math.abs(t.dx) > 0.4 || Math.abs(t.dy) > 0.4 || t.s !== 1 || !!t.clip)
        : Math.abs(t.dx - was.dx) > 0.4 || Math.abs(t.dy - was.dy) > 0.4 || Math.abs(t.s - was.s) > 1e-4 || shifted(t.clip, was.clip)) moved = true
      else if (was) t = was
      next.set(k, t)
    }
    this.tfs = next
    return moved
  }

  /** Whether any ink here sits on something that can move by itself. */
  get restless() { return this.items.length > 0 && (this.how === 'on' || this.items.some(i => i.anchor && restless(i.anchor))) }

  /** Item bounds in layer coordinates. */
  box(item: Item): Rect {
    const b = bounds(item), t = this.tf(item)
    return { x: b.x * t.s + t.dx, y: b.y * t.s + t.dy, w: b.w * t.s, h: b.h * t.s }
  }

  private nest(which: Kind): Nest {
    const made = this.nests[which]
    if (made) return made
    const wrap = div(`position:${this.how === 'screen' || this.how === 'on' ? 'fixed' : 'absolute'};left:0;top:0;pointer-events:none;${this.how === 'in' || this.how === 'on' ? 'overflow:clip;' : ''}`)
    const across = div('position:absolute;left:0;top:0;width:0;height:0;'), mover = div('position:absolute;left:0;top:0;width:0;height:0;')
    across.append(mover); wrap.append(across)
    // A bar that holds still takes its place from the window, so it isn't put inside what scrolls past it.
    ;(this.how === 'in' && this.parent ? this.parent.nest(which).mover : this.hosts[which]).append(wrap)
    return (this.nests[which] = { wrap, across, mover, slides: {}, travel: '' })
  }

  private sheet(which: Kind): Sheet {
    const made = this.sheets[which]
    if (made) return made
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;display:block;pointer-events:none;'
    this.nest(which).mover.append(canvas)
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
    for (const i of this.items) if (isMarker(i) && (kind === 'hl' || this.sight.lit(i))) { const r = this.box(i); if (overlaps(r, t)) b = union(b, r) }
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
    const v = this.view(), t = this.tile, max = this.extent()
    // Repaint before the visible part reaches the edge of what is painted.
    const slackY = Math.min(v.h * 0.25, 200)
    const need = { top: Math.max(0, v.y - slackY), bottom: Math.min(max.h, v.y + v.h + slackY) }
    const ok = t.w && this.scale === this.wantScale() && t.y <= need.top + 1 && t.y + t.h >= need.bottom - 1 &&
      t.x <= Math.max(0, v.x) + 1 && t.x + t.w >= Math.min(max.w, v.x + v.w) - 1
    if (ok) return false
    this.retile()
    this.redraw()
    return true
  }

  private wantScale() { return Math.min(3, devicePixelRatio || 1) }

  private extent() {
    if (this.how === 'screen') return { w: innerWidth, h: innerHeight }
    if (this.how === 'on') { const v = this.view(); return { w: v.x + v.w, h: v.y + v.h } }
    // In full screen the page behind may be smaller than the window.
    if (document.fullscreenElement) return { w: scrollX + innerWidth, h: scrollY + innerHeight }
    const el = this.how === 'page' ? document.documentElement : this.el!
    return { w: Math.max(el.scrollWidth, el.clientWidth), h: Math.max(el.scrollHeight, el.clientHeight) }
  }

  private retile() {
    // Our own canvas can prop the page open after its content shrinks, so measure without it.
    const mine = Object.values(this.nests)
    for (const n of mine) n.wrap.style.display = 'none'
    const v = this.view(), max = this.extent()
    for (const n of mine) n.wrap.style.display = ''
    this.scale = this.wantScale()
    const still = this.how === 'screen' || this.how === 'on', free = this.how === 'on' ? -Infinity : 0
    const down = still ? 0 : v.h * 0.9, side = still || max.w <= v.x + v.w + 1 && v.x <= 0 ? 0 : v.w * 0.5
    const x = Math.max(free, Math.floor(v.x - side)), y = Math.max(free, Math.floor(v.y - down))
    this.tile = {
      x, y,
      w: Math.max(1, Math.min(max.w, Math.ceil(v.x + v.w + side)) - x),
      h: Math.max(1, Math.min(max.h, Math.ceil(v.y + v.h + down)) - y),
    }
  }

  /** Line the layer up with the thing it scrolls with. */
  place() {
    if (this.how === 'screen') return
    this.parent?.place()
    for (const n of Object.values(this.nests)) {
      // Where our box starts from. Inside another layer that is worked out, not measured, because the browser
      // moves its scrolled boxes a moment after telling us about the scroll.
      const h = this.how === 'in' && this.parent ? null : (n.wrap.getRootNode() as ShadowRoot).host.getBoundingClientRect()
      const o = h ?? this.parent!.origin(), base = { left: o.x, top: o.y }
      if (this.how === 'page') { n.wrap.style.left = `${-scrollX - base.left}px`; n.wrap.style.top = `${-scrollY - base.top}px`; continue }
      const el = this.el as HTMLElement, r = rectOf(el)
      if (this.how === 'on') {
        // Show only where the bar itself could show, then move to the bar.
        const all = { x: 0, y: 0, w: innerWidth, h: innerHeight }, w = windowOf(el), v = w ? meet(all, w) : all
        Object.assign(n.wrap.style, { left: `${v.x}px`, top: `${v.y}px`, width: `${v.w}px`, height: `${v.h}px` })
        n.across.style.left = `${r.x - v.x}px`; n.mover.style.top = `${r.y - v.y}px`
        continue
      }
      Object.assign(n.wrap.style, {
        left: `${r.x + el.clientLeft - base.left}px`, top: `${r.y + el.clientTop - base.top}px`,
        width: `${el.clientWidth}px`, height: `${el.clientHeight}px`,
      })
      this.slide(n, el)
    }
  }

  /**
   * Move with a scrolling box. Tying the movement to the box's own scroll
   * timeline lets the browser keep the two in step without waiting for script.
   */
  private slide(n: Nest, el: HTMLElement) {
    const down = el.scrollHeight - el.clientHeight, side = el.scrollWidth - el.clientWidth, travel = `${down} ${side}`
    const Timeline = (window as unknown as { ScrollTimeline?: new (o: object) => AnimationTimeline }).ScrollTimeline
    if (n.travel !== travel) {
      n.travel = travel
      n.slides.x?.cancel(); n.slides.y?.cancel(); n.slides = {}
      n.mover.style.top = n.across.style.left = '0px'
      const cs = getComputedStyle(el)
      const tie = (box: HTMLElement, axis: 'x' | 'y', far: number) => {
        const move = (px: number) => `translate${axis.toUpperCase()}(${px}px)`
        n.slides[axis] = box.animate([{ transform: move(0) }, { transform: move(-far) }], { timeline: new Timeline!({ source: el, axis }), fill: 'both' } as KeyframeAnimationOptions)
      }
      // Boxes that start from the bottom or the right count backwards, so those are placed by hand.
      if (Timeline && down > 0 && el.scrollTop >= 0 && cs.flexDirection !== 'column-reverse') tie(n.mover, 'y', down)
      if (Timeline && side > 0 && el.scrollLeft >= 0 && cs.direction !== 'rtl' && cs.flexDirection !== 'row-reverse') tie(n.across, 'x', side)
    }
    if (!n.slides.y) n.mover.style.top = `${-el.scrollTop}px`
    if (!n.slides.x) n.across.style.left = `${-el.scrollLeft}px`
  }

  /** Highlighter lying on something dark, in this layer's coordinates. Pale ink over it is written dark. */
  private bright: { path: Path2D; box: Rect; clip?: Rect }[] = []

  redraw() {
    if (this.items.length && !this.tile.w) this.retile()
    for (const [kind, s] of Object.entries(this.sheets) as [Kind, Sheet][]) { this.fit(kind, s); s.ctx.setTransform(1, 0, 0, 1, 0, 0); s.ctx.clearRect(0, 0, s.canvas.width, s.canvas.height) }
    this.bright = this.items.filter((i): i is Stroke => isMarker(i) && this.sight.lit(i)).map(item => { const tf = this.tf(item); return { path: whiteCoat([{ item, tf }]), box: this.box(item), clip: tf.clip } })
    for (const it of this.items) this.draw(it)
    this.layCovers()
    this.place()
  }

  /** Paint one more item on top of what is already there. */
  draw(item: Item) {
    if (!this.tile.w) this.retile()
    if (item.type === 'cover' || !overlaps(this.box(item), this.tile)) return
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
    const b = meet(this.box(item), this.tile)
    return (['glow', 'hl'] as const).some(k => { const at = this.sheets[k]?.at; return at && (k === 'hl' || this.sight.lit(item)) && (b.x < at.x || b.y < at.y || b.x + b.w > at.x + at.w || b.y + b.h > at.y + at.h) })
  }

  /** `dark` is how the item is written where bright highlighter lies over it. */
  private put(kind: Kind, item: Item, brush: (c: CanvasRenderingContext2D) => void, dark: Item | null = null) {
    const fresh = !this.sheets[kind]
    const { ctx, at: o } = this.sheet(kind), t = this.tf(item), k = this.scale, at = (t: Tf) => ctx.setTransform(k * t.s, 0, 0, k * t.s, (t.dx - o.x) * k, (t.dy - o.y) * k)
    const within = (r?: Rect) => { at(STILL); if (r) { ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip() } }
    if (fresh) this.place()
    ctx.save()
    // A slide scrolled inside a box or frame must not leave ink over the bars around it.
    within(t.clip); at(t); brush(ctx)
    if (dark) for (const b of this.bright) if (overlaps(b.box, this.box(item))) { ctx.save(); within(b.clip); ctx.clip(b.path); at(t); paint(ctx, dark); ctx.restore() }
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
        this.nest('ink').mover.append(b)
      }
      const r = this.box(c)
      b.setAttribute('aria-label', c.open ? 'Hide the answer again' : 'Show what is under this cover')
      b.setAttribute('aria-pressed', String(c.open))
      b.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;--c:${c.color}`
    }
  }

  private hidden = ''
  /** Cut these parts of the window out of the layer. */
  hide(rects: Rect[]) {
    const seen = this.how === 'in' ? viewOf(this.el!) : { x: 0, y: 0, w: innerWidth, h: innerHeight }
    const over = rects.map(r => meet(r, seen)).filter(r => r.w > 0 && r.h > 0)
    for (const n of Object.values(this.nests)) {
      if (!over.length) { if (this.hidden) n.wrap.style.clipPath = ''; continue }
      // The corners go round clockwise and each hole the same way, so "evenodd" leaves the holes empty.
      const b = n.wrap.getBoundingClientRect(), far = 1e5
      const box = (x: number, y: number, x2: number, y2: number) => `M${x} ${y}H${x2}V${y2}H${x}Z`
      const path = this.how === 'in' ? box(0, 0, b.width, b.height) : box(-far, -far, far, far)
      n.wrap.style.clipPath = `path(evenodd, "${path}${apart(over).map(r => box(Math.round(r.x - b.x), Math.round(r.y - b.y), Math.round(r.x + r.w - b.x), Math.round(r.y + r.h - b.y))).join('')}")`
    }
    this.hidden = over.length ? 'some' : ''
  }

  destroy() {
    this.el?.removeEventListener('scroll', this.onScroll)
    for (const n of Object.values(this.nests)) { n.slides.x?.cancel(); n.slides.y?.cancel(); n.wrap.remove() }
    this.sheets = {}; this.nests = {}; this.covers.clear()
  }

  /** Where the ink canvas is on screen, against where it should be. Used by the tests. */
  drift(): Pt {
    const s = Object.values(this.sheets)[0]
    if (!s) return { x: 0, y: 0 }
    const r = s.canvas.getBoundingClientRect(), o = this.origin()
    return { x: r.left - (o.x + s.at.x), y: r.top - (o.y + s.at.y) }
  }
}

const shifted = (a?: Rect, b?: Rect) => !!a !== !!b || (!!a && !!b && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) > 1)
const anchorKey = (i: Item) => { const a = i.anchor!; return `${a.path}|${a.text ?? ''}|${a.x}|${a.y}|${a.w ?? ''}` }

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

  /** Find them by feeling along the window's edges and middle, which is far cheaper than searching the whole page. */
  look(layers: Layer[], surface: HTMLElement) {
    if (!layers.some(l => l.items.length && l.how !== 'screen')) { this.bars = []; this.cut(layers); return }
    const now = performance.now()
    if (now - this.looked > 400) {
      this.looked = now
      const seen = new Set<Element>(), w = innerWidth, h = innerHeight, was = surface.style.pointerEvents
      surface.style.pointerEvents = 'none'
      for (const x of [w * 0.02, w * 0.15, w * 0.32, w * 0.5, w * 0.68, w * 0.85, w * 0.98]) for (const y of [4, 28, 60, 110, h * 0.3, h * 0.5, h * 0.75, h - 60, h - 8]) {
        const top = stackAt(x, y)[0]
        if (!top) continue
        for (const { how, el } of homesOf(top)) if (how === 'on' && !seen.has(el) && solid(top, el)) seen.add(el)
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
