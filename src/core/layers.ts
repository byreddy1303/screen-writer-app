import { find, locate, OURS, restless } from './anchor'
import { bounds, overlaps } from './geometry'
import { paint } from './paint'
import type { Cover, Item, LayerKey, Pt, Rect } from './types'

/** Highest z-index a page can use; the toolbar sits here and ink just below. */
export const TOP = 2147483647

export function makeHost(name: string, z: number): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement('div')
  host.setAttribute(OURS, name)
  host.style.cssText = `all:initial;position:absolute;top:0;left:0;width:0;height:0;z-index:${z};pointer-events:none;`
  return { host, root: host.attachShadow({ mode: 'open' }) }
}

const div = (css: string) => { const d = document.createElement('div'); d.style.cssText = css; return d }

/** Ordinary ink, highlighter that darkens, and highlighter that lightens. Each blends with the page differently. */
export type Kind = 'ink' | 'hl' | 'glow'
export const kindOf = (i: Item): Kind => (i.type !== 'stroke' || i.pen !== 'marker' ? 'ink' : i.glow ? 'glow' : 'hl')

export interface Tf { s: number; dx: number; dy: number; clip?: Rect }
const STILL: Tf = { s: 1, dx: 0, dy: 0 }
const GONE: Tf = { s: 1, dx: 0, dy: 0, clip: { x: 0, y: 0, w: 0, h: 0 } }

interface Sheet { wrap: HTMLElement; mover: HTMLElement; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; slide?: Animation }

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
  private tile: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private scale = 1
  private tfs = new Map<string, Tf>()
  private covers = new Map<string, HTMLButtonElement>()
  items: Item[] = []

  constructor(
    readonly key: LayerKey,
    public scroller: Element | null,
    private hosts: Record<Kind, ShadowRoot>,
    private onCover: (id: string) => void,
  ) {}

  /** Where this layer's 0,0 is in the window right now. */
  origin(): Pt {
    if (this.key === 'screen') return { x: 0, y: 0 }
    if (this.key === 'page') return { x: -scrollX, y: -scrollY }
    const r = this.scroller!.getBoundingClientRect()
    return {
      x: r.left + this.scroller!.clientLeft - this.scroller!.scrollLeft,
      y: r.top + this.scroller!.clientTop - this.scroller!.scrollTop,
    }
  }

  private view(): Rect {
    const o = this.origin()
    if (this.key.startsWith('in:')) {
      const s = this.scroller!
      return { x: s.scrollLeft, y: s.scrollTop, w: s.clientWidth, h: s.clientHeight }
    }
    return { x: -o.x, y: -o.y, w: innerWidth, h: innerHeight }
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
      const at = locate(it.anchor, o), was = this.tfs.get(k)
      // If the page dropped that element, leave the ink where it last was.
      let t = was ?? STILL
      // ...unless it was on a slide or in a frame, which may be loading something else entirely.
      if (!at && restless(it.anchor)) t = GONE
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
  get restless() { return this.items.some(i => i.anchor && restless(i.anchor)) }

  /** Item bounds in layer coordinates. */
  box(item: Item): Rect {
    const b = bounds(item), t = this.tf(item)
    return { x: b.x * t.s + t.dx, y: b.y * t.s + t.dy, w: b.w * t.s, h: b.h * t.s }
  }

  private sheet(which: Kind): Sheet {
    const made = this.sheets[which]
    if (made) return made
    const nested = this.key.startsWith('in:')
    const wrap = div(`position:${this.key === 'screen' ? 'fixed' : 'absolute'};left:0;top:0;pointer-events:none;${nested ? 'overflow:clip;' : ''}`)
    const mover = div('position:absolute;left:0;top:0;width:0;height:0;')
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;display:block;pointer-events:none;'
    mover.append(canvas); wrap.append(mover)
    this.hosts[which].append(wrap)
    const s: Sheet = { wrap, mover, canvas, ctx: canvas.getContext('2d')! }
    this.sheets[which] = s
    this.fit(s)
    return s
  }

  private fit(s: Sheet) {
    const w = Math.max(1, Math.round(this.tile.w * this.scale)), h = Math.max(1, Math.round(this.tile.h * this.scale))
    if (s.canvas.width !== w || s.canvas.height !== h) { s.canvas.width = w; s.canvas.height = h }
    Object.assign(s.canvas.style, { left: this.tile.x + 'px', top: this.tile.y + 'px', width: this.tile.w + 'px', height: this.tile.h + 'px' })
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
    if (this.key === 'screen') return { w: innerWidth, h: innerHeight }
    // In full screen the page behind may be smaller than the window.
    if (document.fullscreenElement) return { w: scrollX + innerWidth, h: scrollY + innerHeight }
    const el = this.key === 'page' ? document.documentElement : this.scroller!
    return { w: Math.max(el.scrollWidth, el.clientWidth), h: Math.max(el.scrollHeight, el.clientHeight) }
  }

  private retile() {
    // Our own canvas can prop the page open after its content shrinks, so measure without it.
    for (const s of Object.values(this.sheets)) s.wrap.style.display = 'none'
    const v = this.view(), max = this.extent()
    for (const s of Object.values(this.sheets)) s.wrap.style.display = ''
    this.scale = this.wantScale()
    const over = this.key === 'screen' ? 0 : v.h * 0.9
    const y = Math.max(0, Math.floor(v.y - over)), x = Math.max(0, Math.floor(v.x))
    this.tile = {
      x, y,
      w: Math.max(1, Math.min(max.w, Math.ceil(v.x + v.w)) - x),
      h: Math.max(1, Math.min(max.h, Math.ceil(v.y + v.h + over)) - y),
    }
    for (const s of Object.values(this.sheets)) this.fit(s)
  }

  /** Line the layer up with the thing it scrolls with. */
  private place() {
    for (const s of Object.values(this.sheets)) {
      if (this.key === 'screen') continue
      const host = (s.wrap.getRootNode() as ShadowRoot).host.getBoundingClientRect()
      if (this.key === 'page') {
        s.wrap.style.left = `${-scrollX - host.left}px`; s.wrap.style.top = `${-scrollY - host.top}px`
        continue
      }
      const el = this.scroller as HTMLElement, r = el.getBoundingClientRect()
      Object.assign(s.wrap.style, {
        left: `${r.left + el.clientLeft - host.left}px`, top: `${r.top + el.clientTop - host.top}px`,
        width: `${el.clientWidth}px`, height: `${el.clientHeight}px`,
      })
      s.mover.style.left = `${-el.scrollLeft}px`
      this.slide(s, el)
    }
  }

  /**
   * Move with a scrolling box. Tying the movement to the box's own scroll
   * timeline lets the browser keep the two in step without waiting for script.
   */
  private slide(s: Sheet, el: HTMLElement) {
    const travel = el.scrollHeight - el.clientHeight
    const tag = `${travel}`
    const Timeline = (window as unknown as { ScrollTimeline?: new (o: object) => AnimationTimeline }).ScrollTimeline
    if (Timeline && s.mover.dataset.travel !== tag) {
      s.slide?.cancel()
      s.slide = undefined
      s.mover.dataset.travel = tag
      s.mover.style.top = '0px'
      if (el.scrollTop >= 0 && getComputedStyle(el).flexDirection !== 'column-reverse') {
        s.slide = s.mover.animate(
          [{ transform: 'translateY(0)' }, { transform: `translateY(${-travel}px)` }],
          { timeline: new Timeline({ source: el, axis: 'block' }), fill: 'both' } as KeyframeAnimationOptions,
        )
      }
    }
    // Boxes that scroll upwards from the bottom, or no timeline support: place it by hand.
    if (!s.slide) s.mover.style.top = `${-el.scrollTop}px`
  }

  redraw() {
    if (this.items.length && !this.tile.w) this.retile()
    for (const s of Object.values(this.sheets)) { s.ctx.setTransform(1, 0, 0, 1, 0, 0); s.ctx.clearRect(0, 0, s.canvas.width, s.canvas.height) }
    for (const it of this.items) this.draw(it)
    this.layCovers()
    this.place()
  }

  /** Paint one more item on top of what is already there. */
  draw(item: Item) {
    if (!this.tile.w) this.retile()
    if (item.type === 'cover' || !overlaps(this.box(item), this.tile)) return
    const fresh = !this.sheets[kindOf(item)]
    const { ctx } = this.sheet(kindOf(item)), t = this.tf(item), k = this.scale
    if (fresh) this.place()
    if (t.clip) {
      // A slide scrolled inside a box or frame must not leave ink over the bars around it.
      ctx.save(); ctx.setTransform(k, 0, 0, k, -this.tile.x * k, -this.tile.y * k)
      ctx.beginPath(); ctx.rect(t.clip.x, t.clip.y, t.clip.w, t.clip.h); ctx.clip()
    }
    ctx.setTransform(k * t.s, 0, 0, k * t.s, (t.dx - this.tile.x) * k, (t.dy - this.tile.y) * k)
    paint(ctx, item)
    if (t.clip) ctx.restore()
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
        this.sheet('ink').mover.append(b)
      }
      const r = this.box(c)
      b.setAttribute('aria-label', c.open ? 'Hide the answer again' : 'Show what is under this cover')
      b.setAttribute('aria-pressed', String(c.open))
      b.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;--c:${c.color}`
    }
  }

  destroy() {
    for (const s of Object.values(this.sheets)) { s.slide?.cancel(); s.wrap.remove() }
    this.sheets = {}; this.covers.clear()
  }

  /** Where the ink canvas is on screen, against where it should be. Used by the tests. */
  drift(): Pt {
    const s = Object.values(this.sheets)[0]
    if (!s) return { x: 0, y: 0 }
    const r = s.canvas.getBoundingClientRect(), o = this.origin()
    return { x: r.left - (o.x + this.tile.x), y: r.top - (o.y + this.tile.y) }
  }
}

const shifted = (a?: Rect, b?: Rect) => !!a !== !!b || (!!a && !!b && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) > 1)
const anchorKey = (i: Item) => { const a = i.anchor!; return `${a.path}|${a.text ?? ''}|${a.x}|${a.y}|${a.w ?? ''}` }

export function scrollerFor(key: LayerKey): Element | null {
  return key.startsWith('in:') ? find(key.slice(3)) : null
}
