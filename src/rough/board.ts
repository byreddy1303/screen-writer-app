import { InkDoc } from '../core/doc'
import { boxOf, dotsOf, endsOf, isFormed, refit, type Dot } from '../core/fit'
import { bounds, dist, inPolygon, LINE, overlaps, piece, rub, samples, textFont, touches, transform, union } from '../core/geometry'
import { finishOf, ownColours, standIn } from '../core/finish'
import { shape, type Sample } from '../core/hand'
import { atNight, brightInk, isMarker, loadPictures, luminance, paint, paintStroke, path2d, strokeShape } from '../core/paint'
import { arrow, isScribble, meant, perfect, wavy, type Mark } from '../core/recognise'
import { dense, drawn, edges, flat3, gap, pairs, type XY } from '../core/shapes'
import type { Item, Picture, Pt, Rect, Shape, Stroke, TextItem } from '../core/types'
import { drag, ICONS } from './dom'
import type { Bare } from './frames'

export type Tool = 'pen' | 'marker' | 'eraser' | 'text' | 'select' | 'hand'
export type Paper = 'squares' | 'ruled' | 'dots' | 'plain'
/** What the board needs to know to draw. */
export interface Style {
  tool: Tool
  pen: 'ball' | 'fountain' | 'pencil'
  color: string
  /** What the ink is made of, such as gold. Empty for plain ink. */
  finish: string
  size: number
  marker: { color: string; size: number; finish: string }
  eraser: { precise: boolean; size: number }
  paper: Paper
  dark: boolean
  /** How far the page shows through the paper, from 0 to 1. */
  clear: number
  shapes: boolean
  scribble: boolean
}
/** How this hand presses, as set for the pens that write on pages. */
export interface Feel { pressure: boolean; touch: number; smooth: number }
/** Told to the window around the board. */
export interface Heard {
  /** Ink, selection, undo or zoom is not what it was. */
  change(): void
  press(): void
  say(msg: string, undo?: boolean): void
  /** Whether the keyboard can be had without taking it from a test. */
  mayType(): boolean
}
/**
 * Something ready-made, or a picture, is printed on the paper as one piece:
 * the eraser passes over it, and it is moved or deleted whole.
 */
type Kept = Item & { set?: string }

/** A stroke on its way. Points are on the glass, in pixels from the board's corner. */
interface Live { marker: boolean; pts: number[]; at: number[]; ahead: Sample[]; flat: boolean; ruled: boolean; held: number; asked?: number; formed?: Stroke; loose?: boolean }
type Gesture =
  | { kind: 'pen'; live: Live }
  | { kind: 'erase'; last: Pt }
  | { kind: 'pan'; from: Pt; x: number; y: number }
  | { kind: 'lasso'; loop: Pt[] }
  | { kind: 'move'; from: Pt; dx: number; dy: number; start: Item[] }
  | { kind: 'scale'; box: Rect; s: number; start: Item[] }
  | { kind: 'fit'; dot: Dot; item: Stroke | Shape; now: Stroke | Shape; off: Pt }
  | { kind: 'spent' }

const HOLD_MS = 480, GRID = 24, KEY = '#b0135a'
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const uid = () => crypto.randomUUID().slice(0, 13)
/** What can be given another colour, or be made of something else. */
export const inky = (i: Item): i is Stroke | TextItem => i.type === 'stroke' || i.type === 'text'
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) => { const e = document.createElement(tag); e.className = cls; return e }

/** A sheet of paper without end, and everything a hand does to it. */
export class Board {
  readonly el = make('div', 'board')
  private paper = make('div', 'paper')
  private marks = make('canvas', 'glaze')
  private ink = make('canvas', 'writing')
  private live = make('canvas', 'nib')
  private mc = this.marks.getContext('2d')!
  private ic = this.ink.getContext('2d')!
  private lc = this.live.getContext('2d')!
  /** The column beside the paper, with everything that moves it. On the paper itself the pen only ever writes. */
  readonly side = make('div', 'side')
  private thumb = make('i', 'thumb')
  private more = make('button', 'more')
  private back = make('button', 'back')
  doc = new InkDoc()
  /** The top left corner of what is in view, on the sheet, and how much it is enlarged. */
  x = 0; y = 0; k = 1
  w = 0; h = 0
  readonly selection = new Set<string>()
  private g: Gesture | null = null
  /** Which pointer that is. */
  private pressed = -1
  private pointer: Pt | null = null
  /** The shape just made. With the select tool in hand its dots are out, until something else is pressed. */
  private formed: string | null = null
  /** What is being moved is drawn with the pointer rather than on the sheet. */
  private lifted: Set<string> | null = null
  private area = new DOMRect()
  private queued = 0
  private liveQueued = 0
  private marked = false
  private work: Rect | null | undefined
  private latest: Rect | null = null
  /** The space bar is down, so dragging moves the paper. */
  space = false
  /** When the paper was last rolled, whether ⌘ was down as that began, and whether the rest of it is to be let go by. */
  private rolled = -1e9
  private meta = false
  private deaf = false
  private stops: (() => void)[] = []
  private waiting: (() => void)[] = []
  private editor: { el: HTMLTextAreaElement; done(): void } | null = null

  constructor(readonly style: Style, readonly feel: Feel, private heard: Heard) {
    for (const [b, label, icon] of [[this.back, 'Back to my work', ICONS.up], [this.more, 'More paper', ICONS.down]] as const) { b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = icon }
    this.back.hidden = true
    this.side.append(this.back, this.thumb, this.more)
    this.el.append(this.paper, this.marks, this.ink, this.live)
    this.el.addEventListener('pointerdown', this.down); this.el.addEventListener('pointermove', this.move)
    this.el.addEventListener('pointerup', this.up); this.el.addEventListener('pointercancel', this.up)
    this.el.addEventListener('pointerleave', () => { this.pointer = null; this.drawSoon() })
    this.el.addEventListener('wheel', this.wheel, { passive: false })
    this.el.addEventListener('contextmenu', e => e.preventDefault())
    this.more.addEventListener('click', () => this.glide(this.x, this.y + (this.h * 0.6) / this.k))
    this.back.addEventListener('click', () => this.home())
    drag(this.side, this.pull)
    const ro = new ResizeObserver(() => this.fit())
    ro.observe(this.el)
    this.stops.push(() => ro.disconnect())
    this.use(this.doc)
  }
  destroy() { this.stops.forEach(f => f()); cancelAnimationFrame(this.queued); cancelAnimationFrame(this.liveQueued) }

  private get win() { return this.el.ownerDocument.defaultView ?? window }
  private get dpr() { return Math.min(3, this.win.devicePixelRatio || 1) }
  /** False once the page was zoomed or the window went to another screen. Anything painted then would land beside the pen, so the canvases are made anew first. */
  private get sharp() { return !this.w || this.ink.width === Math.round(this.w * this.dpr) }
  get busy() { return !!this.g }
  /** Resolves when no stroke is under way. */
  idle(): Promise<void> { return this.g ? new Promise(r => this.waiting.push(r)) : Promise.resolve() }

  /* ---------- which sheet ---------- */

  /** Put another sheet in front. It keeps its own undo. */
  use(doc: InkDoc, view?: [number, number, number]) {
    this.editor?.done()
    this.doc.onchange = () => {}
    this.doc = doc; this.selection.clear(); this.formed = null; this.lifted = null; this.latest = null
    doc.onchange = s => this.changed(s)
    ;[this.x, this.y, this.k] = view ?? [0, 0, 1]
    this.foot(false)
    this.work = undefined
    this.pictures()
    this.paintNow(); this.drawLive(); this.heard.change()
  }
  get view(): [number, number, number] { return [Math.round(this.x), Math.round(this.y), Math.round(this.k * 1000) / 1000] }
  private pictures() { void loadPictures(this.doc.items).then(news => { if (news) this.paintSoon() }) }

  private changed({ del, add }: { del: Item[]; add: Item[] }) {
    this.work = undefined
    for (const d of del) if (!this.doc.has(d.id)) this.selection.delete(d.id)
    // One more stroke on top needs nothing else painted again.
    if (!del.length && add.length === 1 && !isMarker(add[0]) && add[0].type !== 'image' && add[0].z >= this.doc.topZ && !this.queued && this.sharp) { this.to(this.ic); paint(this.ic, this.shown(add[0])); this.bars() } else { if (add.some(a => a.type === 'image')) this.pictures(); this.paintSoon() }
    this.drawSoon(); this.heard.change()
  }

  /** The box round all the ink. */
  get used(): Rect | null { return (this.work ??= this.doc.items.reduce<Rect | null>((r, i) => union(r, bounds(i)), null)) }
  private get seen(): Rect { return { x: this.x, y: this.y, w: this.w / this.k, h: this.h / this.k } }

  /* ---------- painting ---------- */

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.el, d = this.dpr
    if (!w || !h) return
    this.w = w; this.h = h
    for (const c of [this.marks, this.ink, this.live]) { c.width = Math.round(w * d); c.height = Math.round(h * d); c.style.width = `${w}px`; c.style.height = `${h}px` }
    this.marked = true
    this.paintNow(); this.drawLive()
  }
  /** Colours, paper or see-through have changed. */
  restyle() { this.paintSoon(); this.drawSoon() }
  /** From here on the context is in the sheet's own coordinates. */
  private to(c: CanvasRenderingContext2D) { const s = this.k * this.dpr; c.setTransform(s, 0, 0, s, -this.x * s, -this.y * s) }
  /** On dark paper, ink meant for white is shown pale. It is stored as it was, so it prints on white. */
  private shown<T extends Item>(i: T): T { return this.style.dark ? atNight(i) : i }

  paintSoon() { this.queued ||= requestAnimationFrame(() => this.paintNow()) }
  private paintNow() {
    cancelAnimationFrame(this.queued); this.queued = 0
    if (!this.sharp) return this.fit()
    const c = this.ic, see = this.seen
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.ink.width, this.ink.height)
    this.to(c)
    for (const i of this.doc.items) if (!isMarker(i) && !this.lifted?.has(i.id) && overlaps(bounds(i), see)) paint(c, this.shown(i))
    this.paintMarks(); this.layPaper(); this.bars()
  }
  /** Highlighter lies on a sheet of its own beneath the ink, so that strokes which cross leave no seam. */
  private paintMarks(extra?: Stroke) {
    const see = this.seen, list = this.doc.items.filter(isMarker).filter(i => !this.lifted?.has(i.id) && overlaps(bounds(i), see))
    if (!list.length && !extra && !this.marked) return
    const c = this.mc, glass = this.style.dark || this.style.clear > 0.04
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.marks.width, this.marks.height)
    this.to(c)
    for (const s of list) { c.fillStyle = brightInk(c, s, false, glass); c.fill(path2d(s)) }
    if (extra) { c.fillStyle = brightInk(c, extra, false, glass); c.fill(strokeShape(extra)) }
    this.marks.style.opacity = this.style.dark ? '.42' : glass ? '.55' : '1'
    this.marked = !!list.length || !!extra
  }
  private layPaper() {
    const p = this.paper, { paper, clear } = this.style
    let g = (paper === 'ruled' ? 32 : GRID) * this.k
    while (g < 10) g *= 2
    p.dataset.paper = paper
    p.style.opacity = String(1 - clear)
    p.style.backgroundSize = paper === 'ruled' ? `100% ${g}px` : `${g}px ${g}px`
    p.style.backgroundPosition = `${-((this.x * this.k) % g)}px ${-((this.y * this.k) % g)}px`
  }

  private drawSoon() { this.liveQueued ||= requestAnimationFrame(() => this.drawLive()) }
  /** Everything that comes and goes: the stroke being made, what is being moved, boxes and dots. */
  private drawLive() {
    cancelAnimationFrame(this.liveQueued); this.liveQueued = 0
    if (!this.sharp) return this.fit()
    const c = this.lc, d = this.dpr, g = this.g
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.live.width, this.live.height)
    const glass = () => c.setTransform(d, 0, 0, d, 0, 0)
    if (g?.kind === 'pen') {
      const s = g.live.formed ?? this.stroke(g.live)
      if (g.live.marker) this.paintMarks(s); else { this.to(c); const t = this.shown(s); paintStroke(c, t, strokeShape(t)) }
    } else if (g?.kind === 'move' || g?.kind === 'scale') {
      this.to(c)
      if (g.kind === 'move') c.translate(g.dx, g.dy)
      else { c.translate(g.box.x, g.box.y); c.scale(g.s, g.s); c.translate(-g.box.x, -g.box.y) }
      for (const i of g.start) paint(c, this.shown(i))
    } else if (g?.kind === 'fit') { this.to(c); paint(c, this.shown(g.now))
    } else if (g?.kind === 'lasso' && g.loop.length > 1) {
      glass(); c.beginPath()
      for (const p of g.loop) c.lineTo((p.x - this.x) * this.k, (p.y - this.y) * this.k)
      c.fillStyle = 'rgba(176,19,90,.07)'; c.fill()
      c.setLineDash([6, 5]); c.lineWidth = 1.5; c.strokeStyle = this.key; c.stroke(); c.setLineDash([])
    }
    glass()
    const f = g?.kind === 'fit' ? g.now : g ? null : this.dotted
    if (f) this.drawDots(c, f)
    const box = this.selectionBox
    if (box && (!g || g.kind === 'move' || g.kind === 'scale')) {
      const s = g?.kind === 'scale' ? g.s : 1, [mx, my] = g?.kind === 'move' ? [g.dx, g.dy] : [0, 0]
      const r = this.frame({ x: box.x + mx, y: box.y + my, w: box.w * s, h: box.h * s })
      c.lineWidth = 1.5; c.strokeStyle = this.key; c.fillStyle = '#fff'
      c.beginPath(); c.roundRect(r.x, r.y, r.w, r.h, 6); c.stroke()
      // One corner to carry it by, whichever tool is in hand, and one to size it by.
      c.beginPath(); c.arc(r.x, r.y, 11, 0, 7); c.fill(); c.stroke()
      c.beginPath()
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(r.x, r.y); c.lineTo(r.x + a * 6.5, r.y + b * 6.5); c.moveTo(r.x + a * 6.5 - (a || 1) * 2.4, r.y + b * 6.5 - (b || 1) * 2.4); c.lineTo(r.x + a * 6.5, r.y + b * 6.5); c.lineTo(r.x + a * 6.5 - (a || -1) * 2.4, r.y + b * 6.5 - (b || -1) * 2.4) }
      c.lineWidth = 1.2; c.stroke(); c.lineWidth = 1.5
      c.beginPath(); c.arc(r.x + r.w, r.y + r.h, 7, 0, 7); c.fill(); c.stroke()
    }
    if (this.pointer && (g?.kind === 'erase' || (!g && this.style.tool === 'eraser' && !this.space))) {
      c.beginPath(); c.arc(this.pointer.x, this.pointer.y, this.reach, 0, 7)
      c.fillStyle = 'rgba(255,255,255,.55)'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = this.style.dark ? '#fff' : '#17213a'; c.stroke()
    }
  }
  private get key() { return this.style.dark ? '#ff7db4' : KEY }
  /** The shape whose dots are out. A pen gets none: the next stroke often begins just where the last one ended, as in a tree or a table, and it has to write there. */
  private get dotted(): Stroke | Shape | null { const f = this.formed && this.style.tool === 'select' ? this.doc.get(this.formed) : null; return isFormed(f) ? f : null }
  private drawDots(c: CanvasRenderingContext2D, i: Stroke | Shape) {
    const on = (x: number, y: number): XY => [(x - this.x) * this.k, (y - this.y) * this.k]
    c.lineWidth = 1.5; c.strokeStyle = this.key; c.fillStyle = '#fff'
    if (!endsOf(i)) { const b = boxOf(i), [x, y] = on(b.x, b.y); c.globalAlpha = 0.5; c.strokeRect(x, y, b.w * this.k, b.h * this.k); c.globalAlpha = 1 }
    for (const [, x, y] of dotsOf(i)) { const p = on(x, y); c.beginPath(); c.arc(p[0], p[1], 5, 0, 7); c.fill(); c.stroke() }
  }

  /* ---------- moving about ---------- */

  /** Look at another part of the sheet. It has a top and a left side, and no other end. */
  private look(x: number, y: number) {
    this.editor?.done(); this.foot(false)
    const u = this.used
    this.x = Math.max(Math.min(0, u ? u.x - 24 : 0), x); this.y = Math.max(Math.min(0, u ? u.y - 24 : 0), y)
    this.paintSoon(); this.drawSoon()
  }
  zoom(k: number, cx = this.w / 2, cy = this.h / 2) {
    const n = clamp(Math.abs(k - 1) < 0.04 ? 1 : k, 0.3, 5), sx = this.x + cx / this.k, sy = this.y + cy / this.k
    this.k = n
    this.look(sx - cx / n, sy - cy / n)
    this.heard.change()
  }
  private glide(x: number, y: number) {
    if (this.win.matchMedia('(prefers-reduced-motion: reduce)').matches) return this.look(x, y)
    const from = [this.x, this.y], t0 = performance.now()
    const step = () => {
      if (this.g) return
      const t = Math.min(1, (performance.now() - t0) / 180), e = 1 - (1 - t) ** 3
      this.look(from[0] + (x - from[0]) * e, from[1] + (y - from[1]) * e)
      if (t < 1) requestAnimationFrame(step)
    }
    step()
  }
  /** Bring what was written last back into view. */
  home() {
    const b = this.latest ?? this.doc.items.reduce<{ z: number; b: Rect } | null>((m, i) => (!m || i.z > m.z ? { z: i.z, b: bounds(i) } : m), null)?.b
    if (b) this.glide(b.x + b.w > this.w / this.k ? b.x + b.w / 2 - this.w / this.k / 2 : 0, b.y + b.h / 2 - this.h / this.k / 2)
  }
  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    // After a flick the paper glides on by itself for a second or two. Once the pen is down that is over, or every letter would land a little further along.
    if (e.timeStamp - this.rolled > 160) { this.deaf = false; this.meta = e.metaKey }
    this.rolled = e.timeStamp
    if (this.g && this.g.kind !== 'pan') this.deaf = true
    if (this.deaf) return
    const u = e.deltaMode === 1 ? 16 : 1
    if (e.ctrlKey || (e.metaKey && this.meta)) { this.area = this.el.getBoundingClientRect(); const p = this.at(e); return this.zoom(this.k * Math.exp(clamp(-e.deltaY * u, -60, 60) * 0.009), p.x, p.y) }
    let dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
    // Fingers wander sideways as they go down. The paper shouldn't.
    if (Math.abs(dy) > Math.abs(dx) * 1.6) dx = 0; else if (Math.abs(dx) > Math.abs(dy) * 1.6) dy = 0
    this.look(this.x + (dx * u) / this.k, this.y + (dy * u) / this.k)
    this.heard.change()
  }
  /** The bar beside the paper, for moving with the pen alone. Its length is what is written, with room after it. */
  private span(): [number, number] {
    const u = this.used, s = this.seen, a = Math.min(0, s.y, u ? u.y - 24 : 0), b = Math.max(s.y + s.h, u ? u.y + u.h + s.h * 0.7 : 0)
    return [a, b]
  }
  /** Where the bar runs, between the two buttons, and how long its handle is. */
  private track() {
    const [a, b] = this.span(), s = this.seen, all = b - a, from = 28, tall = Math.max(40, this.h - from - 32), long = Math.max(30, (s.h / all) * tall)
    return { a, b, s, from, all, long, by: Math.max(1, tall - long) / Math.max(1, all - s.h), whole: s.h >= all - 1 }
  }
  private bars() {
    const t = this.track()
    this.thumb.hidden = t.whole
    this.thumb.style.height = `${t.long}px`; this.thumb.style.transform = `translateY(${t.from + (t.s.y - t.a) * t.by}px)`
    this.back.hidden = !this.doc.size || this.doc.items.some(i => overlaps(bounds(i), t.s))
  }
  /** The last stroke was near the foot of the paper, so the button for more of it lights up. It stands beside the paper: a button on it would come up just where the pen is. */
  private foot(near: boolean) { this.more.classList.toggle('on', near) }
  /** It goes by how far it is pulled, and a mere press moves nothing. */
  private pull = (e: PointerEvent) => {
    if ((e.target as Element).closest('button') || this.g) return
    this.heard.press()
    const t = this.track(), y0 = this.y
    let from = e.clientY, on = false
    if (t.whole) return
    return (m: PointerEvent, done: boolean) => {
      if (!on && Math.abs(m.clientY - from) > 4) { on = true; from = m.clientY }
      if (on) this.look(this.x, clamp(y0 + (m.clientY - from) / t.by, t.a, t.b))
      this.side.classList.toggle('on', on && !done)
      if (done) this.heard.change()
    }
  }

  /* ---------- the pen ---------- */

  /** Where the pointer is, from the corner of the board. Some pages draw everything a little larger or smaller, the sheet as well. */
  private at(e: { clientX: number; clientY: number }): Pt { const r = this.area, f = r.width && this.w ? this.w / r.width : 1, s = Math.abs(f - 1) < 0.004 ? 1 : f; return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s } }
  private on(p: Pt): Pt { return { x: this.x + p.x / this.k, y: this.y + p.y / this.k } }
  private press(e: PointerEvent) {
    if (!this.feel.pressure || e.pointerType === 'mouse') return 0.5
    return clamp(Math.pow(e.pressure, 1.8 - 1.4 * this.feel.touch), 0.02, 1)
  }

  /** Whether this is just outside the paper, within a few points of its edge. */
  beside(e: { clientX: number; clientY: number }): boolean {
    const r = this.el.getBoundingClientRect(), out = Math.max(r.left - e.clientX, e.clientX - r.right, r.top - e.clientY, e.clientY - r.bottom)
    return out >= 0 && out < 6
  }
  /** A stroke that begins there is meant for the paper all the same. */
  begin(e: PointerEvent) { this.down(e) }
  private down = (e: PointerEvent) => {
    if (this.g) {
      // The end of the last stroke never reached us, as when another window came up in the middle of it.
      if (e.pointerId !== this.pressed && this.el.hasPointerCapture(this.pressed)) return
      this.up()
    }
    this.heard.press()
    // The pen's second button, and right-click with a mouse, rub out for as long as they are held.
    const rubbing = e.button === 2 || e.button === 5, panning = e.button === 1 || (this.space && e.button === 0)
    if (e.button !== 0 && !rubbing && !panning) return
    // A new sheet slides in. It has arrived when the pen comes down, or its first stroke would slide along.
    for (const a of this.el.getAnimations?.() ?? []) a.finish()
    if (e.timeStamp - this.rolled < 160) this.deaf = true
    this.area = this.el.getBoundingClientRect()
    this.pressed = e.pointerId
    try { this.el.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    // A press elsewhere finishes what was being typed, and does nothing more.
    if (this.editor) { this.editor.done(); if (this.style.tool === 'text') return }
    const p = (this.pointer = this.at(e)), tool: Tool = rubbing ? 'eraser' : panning ? 'hand' : this.style.tool
    if (tool !== 'hand' && !rubbing && this.grab(p)) return this.drawSoon()
    this.formed = null
    if (tool === 'hand') { this.g = { kind: 'pan', from: p, x: this.x, y: this.y }; this.el.classList.add('panning') }
    else if (tool === 'eraser') { this.pick([]); this.doc.begin(); this.g = { kind: 'erase', last: p }; this.erase(p) }
    else if (tool === 'select') this.choose(p)
    else if (tool === 'text') { this.pick([]); this.g = { kind: 'spent' }; const on = this.hit(p); this.write(on?.type === 'text' && !(on as Kept).set ? on : null, this.on(p)) }
    else {
      this.pick([])
      this.g = { kind: 'pen', live: { marker: tool === 'marker', pts: [p.x, p.y, this.press(e)], at: [e.timeStamp], ahead: [], flat: true, ruled: false, held: 0 } }
    }
    this.drawSoon()
  }

  private move = (e: PointerEvent) => {
    const g = this.g
    if (!g) { this.area = this.el.getBoundingClientRect(); this.pointer = this.at(e); this.hint(this.pointer); return this.drawSoon() }
    const p = (this.pointer = this.at(e)), steps = e.getCoalescedEvents?.() ?? [], all = steps.length ? steps : [e]
    if (g.kind === 'pen') { this.extend(g.live, all, e.shiftKey); g.live.ahead = g.live.ruled || !g.live.marker ? [] : (e.getPredictedEvents?.() ?? []).slice(0, 3).map(q => ({ ...this.at(q), p: this.press(q), t: q.timeStamp })) }
    else if (g.kind === 'erase') for (const s of all) {
      // A quick sweep leaves gaps between points. Nothing in them is missed.
      const q = this.at(s), n = Math.max(1, Math.ceil(dist(q.x, q.y, g.last.x, g.last.y) / Math.max(3, this.reach * 0.7)))
      for (let i = 1; i <= n; i++) this.erase({ x: g.last.x + ((q.x - g.last.x) * i) / n, y: g.last.y + ((q.y - g.last.y) * i) / n })
      g.last = q
    }
    else if (g.kind === 'pan') this.look(g.x + (g.from.x - p.x) / this.k, g.y + (g.from.y - p.y) / this.k)
    else if (g.kind === 'lasso') g.loop.push(this.on(p))
    else if (g.kind === 'move') { const q = this.on(p); g.dx = q.x - g.from.x; g.dy = q.y - g.from.y }
    else if (g.kind === 'scale') { const q = this.on(p), { box: b } = g; g.s = clamp(Math.max((q.x - b.x) / Math.max(1, b.w), (q.y - b.y) / Math.max(1, b.h)), 0.15, 8) }
    else if (g.kind === 'fit') { const q = this.on(p); g.now = refit(g.item, g.dot, q.x + g.off.x, q.y + g.off.y, e.shiftKey) }
    this.drawSoon()
  }

  private up = () => {
    const g = this.g
    this.g = null
    if (!g) return
    this.el.classList.remove('panning')
    if (g.kind === 'pen') this.commit(g.live)
    else if (g.kind === 'erase') this.doc.end()
    else if (g.kind === 'pan') this.heard.change()
    else if (g.kind === 'lasso') {
      if (g.loop.length > 3) this.pick(this.doc.items.filter(i => { const s = samples(i); return s.filter(p => inPolygon(p.x, p.y, g.loop)).length >= s.length / 2 }))
    } else if (g.kind === 'move') {
      this.lifted = null
      if (Math.hypot(g.dx, g.dy) * this.k > 1.5) this.doc.change(g.start, g.start.map(i => transform(i, p => ({ x: p.x + g.dx, y: p.y + g.dy }), 1)))
      else this.paintNow()
    } else if (g.kind === 'scale') {
      this.lifted = null
      if (Math.abs(g.s - 1) > 0.01) this.doc.change(g.start, g.start.map(i => transform(i, p => ({ x: g.box.x + (p.x - g.box.x) * g.s, y: g.box.y + (p.y - g.box.y) * g.s }), g.s)))
      else this.paintNow()
    } else if (g.kind === 'fit') {
      this.lifted = null
      if (g.now !== g.item) this.doc.change([g.item], [g.now]); else this.paintNow()
    }
    this.drawLive(); this.heard.change()
    this.waiting.splice(0).forEach(f => f())
  }

  private extend(l: Live, all: PointerEvent[], ruled: boolean) {
    // Resting at a corner on the way round isn't the end of a shape: go on drawing.
    if (l.formed && l.loose) { const q = this.at(all[all.length - 1]), n = l.pts.length; if (dist(q.x, q.y, l.pts[n - 3], l.pts[n - 2]) > 12) l.formed = undefined }
    if (l.formed) return
    if (ruled) {
      // Shift keeps it straight, level, upright or at an even slant.
      const a = { x: l.pts[0], y: l.pts[1] }, b = this.at(all[all.length - 1]), r = dist(a.x, a.y, b.x, b.y), t = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 12)) * (Math.PI / 12)
      l.pts = [a.x, a.y, 0.5, a.x + r * Math.cos(t), a.y + r * Math.sin(t), 0.5]; l.at = [0, 1]; l.ruled = true
      return
    }
    l.ruled = false
    for (const s of all) {
      const q = this.at(s), n = l.pts.length, p = this.press(s)
      if (dist(q.x, q.y, l.pts[n - 3], l.pts[n - 2]) < 0.4) continue
      if (Math.abs(p - l.pts[2]) > 0.01) l.flat = false
      l.pts.push(Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10, Math.round(p * 100) / 100); l.at.push(s.timeStamp)
    }
    const now = l.at[l.at.length - 1]
    clearTimeout(l.held)
    if ((this.style.shapes || this.style.scribble) && now - (l.asked ?? -1e4) > 300) l.held = window.setTimeout(() => { l.asked = l.at[l.at.length - 1]; this.rest(l) }, Math.max(0, HOLD_MS - (now - this.rested(l))))
  }
  /** Since when the pen has stayed in one small space. Hands shake, so it is never quite still. */
  private rested(l: Live): number {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, since = l.at[l.at.length - 1]
    for (let i = l.at.length - 1; i >= 0; i--) {
      const x = l.pts[i * 3], y = l.pts[i * 3 + 1]
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      if (x1 - x0 > 9 || y1 - y0 > 9) break
      since = l.at[i]
    }
    return since
  }
  /** The pen has come to rest. Was it scribbling something out, or drawing a shape? */
  private rest(l: Live) {
    if (this.g?.kind !== 'pen' || this.g.live !== l) return
    const p = pairs(l.pts)
    if (this.style.scribble && !l.marker && isScribble(p)) {
      const out = this.struck(p)
      if (out.length) {
        this.g = { kind: 'spent' }
        this.doc.change(out, [])
        this.heard.say(out.length === 1 ? 'Scribbled out.' : `Scribbled out ${out.length} marks.`, true)
        return this.drawSoon()
      }
    }
    const found = this.style.shapes ? (l.marker ? perfect(p, false) : wavy(p) ?? arrow(p) ?? perfect(p, false)) : null
    if (!found || (l.marker && found.kind !== 'line')) return
    // Hands stop to think in the middle of a sum. Figures, letters and signs stay as they were written; only what is too big to be one becomes a shape.
    const b = edges(p)
    if (!l.marker && (found.kind === 'line' ? gap(p[0], p[p.length - 1]) < 90 : Math.max(b.w, b.h) < 56)) return
    // It was judged as it looked on the glass. On the sheet it may be another size.
    const s = 1 / this.k, on = ([x, y]: readonly number[]): XY => [this.x + x * s, this.y + y * s], base = { ...this.blank(l.marker), sim: false, smooth: 0 }
    l.loose = found.kind === 'line' || gap(p[0], p[p.length - 1]) > 0.35 * Math.max(b.w, b.h)
    if (l.marker) l.formed = { ...base, pts: flat3(found.pts.map(on)), made: 1 }
    else if (found.from && found.kind !== 'poly') {
      const a = on(found.from.slice(0, 2)), z = on(found.from.slice(2)), wave = found.wave && ([found.wave[0] * s, found.wave[1] * s] as [number, number])
      l.formed = { ...base, kind: found.kind, cut: true, from: [...a, ...z], ...(wave && { wave }), pts: drawn(found.kind, a, z, base.size, { wave }) }
    } else l.formed = { ...base, kind: found.kind, cut: true, pts: flat3((found.shut ? [...found.pts, found.pts[0]] : found.pts).map(on)) }
    this.drawSoon()
  }
  private struck(p: XY[]): Item[] {
    const b = edges(p), k = this.k, marks: Mark[] = []
    for (const i of this.doc.items as readonly Kept[]) {
      if (i.set || i.type !== 'stroke') continue
      const r = bounds(i)
      if (overlaps({ x: (r.x - this.x) * k, y: (r.y - this.y) * k, w: r.w * k, h: r.h * k }, b)) marks.push({ item: i, marker: isMarker(i), area: false, at: dense(pairs(i.pts), false, 6 / k).map(([x, y]) => [(x - this.x) * k, (y - this.y) * k]) })
    }
    const words = (this.doc.items as readonly Kept[]).filter(i => i.type === 'text' && !i.set).filter(i => { const r = bounds(i), c = { x: (r.x + r.w / 2 - this.x) * k, y: (r.y + r.h / 2 - this.y) * k }; return c.x > b.x && c.x < b.x + b.w && c.y > b.y - 8 && c.y < b.y + b.h + 8 })
    return [...meant(p, marks), ...words]
  }

  private blank(marker: boolean): Stroke {
    const s = this.style, finish = marker ? s.marker.finish : s.finish
    return { id: '', z: 0, layer: 'page', type: 'stroke', pen: marker ? 'marker' : s.pen, ...(finish && { finish }), color: marker ? s.marker.color : s.color, size: marker ? s.marker.size : s.size, alpha: marker ? 0.75 : s.pen === 'pencil' ? 0.92 : 1, pts: [], sim: false, smooth: 0 }
  }
  /** Handwriting is kept as the hand made it, just as on the page: see `liveStroke` in the Writer. */
  private stroke(l: Live, done = false): Stroke {
    const base = this.blank(l.marker), s = 1 / this.k, on = (pts: number[]) => pts.map((v, i) => (i % 3 === 2 ? v : Math.round(((i % 3 ? this.y : this.x) + v * s) * 100) / 100))
    if (!l.marker) return { ...base, pts: on(l.pts), sim: l.flat && !l.ruled, smooth: this.feel.smooth }
    if (l.ruled) return { ...base, pts: on(l.pts), made: 1 }
    const raw: Sample[] = l.at.map((t, i) => ({ x: l.pts[i * 3], y: l.pts[i * 3 + 1], p: 0.5, t }))
    if (!done) raw.push(...l.ahead)
    return { ...base, pts: on(shape(raw, { pen: 'marker', size: base.size * this.k, smooth: this.feel.smooth, sim: false, pace: 0.5 }, !done)), made: 1 }
  }
  private commit(l: Live) {
    clearTimeout(l.held)
    // A press beside the paper that never came on to it leaves nothing.
    if (pairs(l.pts).every(([x, y]) => x < 0 || y < 0 || x > this.w || y > this.h)) return
    const made: Stroke = { ...(l.formed ?? this.stroke(l, true)), id: uid(), z: this.doc.topZ + 1 }
    this.formed = l.formed && isFormed(made) && !l.marker ? made.id : null
    this.doc.change([], [made])
    const b = (this.latest = bounds(made))
    this.foot((b.y + b.h - this.y) * this.k > this.h - 64)
  }

  /* ---------- rubbing out ---------- */

  private get reach() { return this.style.eraser.precise ? this.style.eraser.size / 2 : 8 }
  private erase(p: Pt) {
    const q = this.on(p), r = this.reach / this.k, del: Item[] = [], add: Item[] = []
    for (const i of this.doc.items as readonly Kept[]) {
      if (i.set || !touches(i, q.x, q.y, r)) continue
      if (!this.style.eraser.precise || i.type !== 'stroke') { del.push(i); continue }
      const left = rub(i, q.x, q.y, r)
      if (left) { del.push(i); left.forEach((pts, n) => add.push({ ...piece(i, pts), id: uid(), z: i.z + n / 1e4 })) }
    }
    if (del.length) this.doc.change(del, add)
  }
  clear() {
    const all = [...this.doc.items]
    if (!all.length) return
    this.selection.clear(); this.formed = null
    this.doc.change(all, []); this.look(0, 0)
    this.heard.say('Cleared this sheet.', true)
  }

  /* ---------- choosing, moving, sizing ---------- */

  /** Whether the pen was last in the lower part of what is in view, so that a message can stand clear of it. */
  get low() { const l = this.latest; return !!l && (l.y + l.h - this.y) * this.k > this.h * 0.55 }
  get chosen(): Item[] { return this.doc.items.filter(i => this.selection.has(i.id)) }
  private get selectionBox(): Rect | null { return this.selection.size ? this.chosen.reduce<Rect | null>((r, i) => union(r, bounds(i)), null) : null }
  /** Where the box round the selection is on the glass. */
  private frame(b: Rect): Rect { return { x: (b.x - this.x) * this.k - 8, y: (b.y - this.y) * this.k - 8, w: b.w * this.k + 16, h: b.h * this.k + 16 } }
  get handleBox(): Rect | null { const b = this.selectionBox; return b && !this.g ? this.frame(b) : null }
  pick(items: readonly Item[]) {
    const sets = new Set((items as readonly Kept[]).flatMap(i => (i.set ? [i.set] : [])))
    if (!items.length && !this.selection.size) return
    this.selection.clear()
    for (const i of this.doc.items as readonly Kept[]) if (items.includes(i) || (i.set && sets.has(i.set))) this.selection.add(i.id)
    this.drawSoon(); this.heard.change()
  }
  private lift(items: readonly Item[]) { this.lifted = new Set(items.map(i => i.id)); this.paintNow() }
  /** A press on a dot or a corner of what is chosen, with any tool in hand. */
  private grab(p: Pt): boolean {
    const f = this.dotted, box = this.selectionBox, near = this.style.tool === 'select' ? 16 : 12
    if (f) {
      const dots = dotsOf(f).map(([k, x, y]) => ({ k, x, y, far: dist((x - this.x) * this.k, (y - this.y) * this.k, p.x, p.y) })).sort((a, b) => a.far - b.far)
      if (dots[0]?.far < 12) { const q = this.on(p), { k, x, y } = dots[0]; this.g = { kind: 'fit', dot: k, item: f, now: f, off: { x: x - q.x, y: y - q.y } }; this.lift([f]); return true }
    }
    if (!box) return false
    const r = this.frame(box), start = this.chosen
    if (dist(p.x, p.y, r.x + r.w, r.y + r.h) < near) { this.g = { kind: 'scale', box, s: 1, start }; this.lift(start); return true }
    if (dist(p.x, p.y, r.x, r.y) < near || (this.style.tool === 'select' && p.x > r.x && p.y > r.y && p.x < r.x + r.w && p.y < r.y + r.h)) { this.g = { kind: 'move', from: this.on(p), dx: 0, dy: 0, start }; this.lift(start); return true }
    return false
  }
  private hit(p: Pt): Item | null {
    const q = this.on(p), under = this.doc.items.filter(i => touches(i, q.x, q.y, 7 / this.k)) as Kept[]
    return under.filter(i => !i.set).at(-1) ?? under.at(-1) ?? null
  }
  private choose(p: Pt) {
    const on = this.hit(p)
    if (!on) { this.pick([]); this.g = { kind: 'lasso', loop: [this.on(p)] }; return }
    this.pick([on])
    // A single shape shows its dots as well, to be pulled into another size.
    if (isFormed(on) && !(on as Kept).set) { this.selection.clear(); this.formed = on.id; if (this.grab(p)) return; this.selection.add(on.id) }
    const start = this.chosen
    this.g = { kind: 'move', from: this.on(p), dx: 0, dy: 0, start }; this.lift(start)
  }
  /** Show what a press here would do. */
  private hint(p: Pt) {
    const r = this.handleBox, f = this.dotted, near = this.style.tool === 'select' ? 16 : 12
    const on = r && dist(p.x, p.y, r.x + r.w, r.y + r.h) < near ? 'size' : r && dist(p.x, p.y, r.x, r.y) < near ? 'move' : f && dotsOf(f).some(([, x, y]) => dist((x - this.x) * this.k, (y - this.y) * this.k, p.x, p.y) < 12) ? 'dot' : ''
    if (this.el.dataset.over !== on) this.el.dataset.over = on
  }
  removeChosen() { const all = this.chosen; if (all.length) { this.selection.clear(); this.doc.change(all, []) } }
  recolour(c: string) {
    const all = this.chosen.filter(inky)
    // Something that has colours of its own makes way for the new one.
    if (all.length) this.doc.change(all, all.map(i => { const { finish, ...rest } = i; return { ...rest, color: c, ...(finish && !ownColours(finish) && { finish }) } as Item }))
  }
  /** Make what is chosen of something, such as gold, or of plain ink again. */
  dress(id: string | undefined) {
    const f = finishOf(id), all = this.chosen.filter(inky)
    if (all.length) this.doc.change(all, all.map(i => { const { finish: _, ...rest } = i; return { ...rest, ...(f && { finish: f.id }), ...(f && !f.tinted && { color: standIn(f, isMarker(i)) }) } as Item }))
  }
  /** Put copies down beside what they were copied from, or in view on another sheet. */
  paste(items: readonly Item[], beside = false) {
    if (!items.length) return
    const box = items.reduce<Rect | null>((r, i) => union(r, bounds(i)), null)!, sets = new Map<string, string>(), z = this.doc.topZ
    const by = beside ? { x: 18, y: 18 } : (({ x, y }) => ({ x: x - box.x, y: y - box.y }))(this.free(box.w, box.h))
    const add = (items as readonly Kept[]).map((i, n) => {
      const set = i.set && (sets.get(i.set) ?? (sets.set(i.set, uid()), sets.get(i.set)))
      return { ...transform(i, p => ({ x: p.x + by.x, y: p.y + by.y }), 1), id: uid(), z: z + n + 1, ...(set && { set }) }
    })
    this.doc.change([], add); this.pick(add)
  }

  /* ---------- things put down ready-made ---------- */

  /** A clear place in view for something this big: below what is written, if there is nowhere else. */
  private free(w: number, h: number): Pt {
    const s = this.seen, x = s.x + Math.max(12, (s.w - w) / 2), all = this.doc.items.map(bounds)
    for (let y = s.y + 28; y + Math.min(h, 60) < s.y + s.h; y += 16) if (!all.some(b => overlaps(b, { x: x - 8, y: y - 8, w: w + 16, h: h + 16 }))) return { x, y }
    const u = this.used!
    return { x, y: u.y + u.h + 28 }
  }
  /** Set something down as one piece, in a clear place, picked up so that it can be moved or sized at once. */
  lay(list: Bare[] | Omit<Picture, 'id' | 'z' | 'layer'>[]) {
    const set = uid(), z = this.doc.topZ
    let items = (list as Item[]).map((b, i) => ({ ...b, id: uid(), z: z + i + 1, layer: 'page' as const, set }) as Kept)
    const box = items.reduce<Rect | null>((r, i) => union(r, bounds(i)), null)!, s = Math.min(1, (this.w / this.k - 36) / box.w), at = this.free(box.w * s, box.h * s)
    items = items.map(i => transform(i, p => ({ x: at.x + (p.x - box.x) * s, y: at.y + (p.y - box.y) * s }), s))
    this.formed = null
    this.doc.change([], items)
    this.pick(items)
    this.latest = { x: at.x, y: at.y, w: box.w * s, h: box.h * s }
    const foot = at.y + Math.min(box.h * s, this.h / this.k - 40)
    if (foot > this.y + this.h / this.k) this.glide(this.x, at.y - 24)
  }
  /** Write words where the pen was last, on a line of their own. */
  type(text: string) {
    const l = this.latest, s = this.seen, size = 18
    const at = l && overlaps(l, s) ? { x: Math.max(s.x + 12, Math.min(l.x, s.x + s.w - 120)), y: l.y + l.h + 8 } : { x: s.x + 16, y: s.y + 16 }
    const item: Item = { id: uid(), z: this.doc.topZ + 1, layer: 'page', type: 'text', text, size, font: 'sans', color: this.style.color, ...(this.style.finish && { finish: this.style.finish }), at }
    const b = bounds(item)
    this.doc.change([], [b.x + b.w > s.x + s.w - 12 ? { ...item, w: Math.max(140, s.x + s.w - 16 - b.x) } : item])
    this.latest = bounds(this.doc.items[this.doc.items.length - 1])
    if (this.latest.y + this.latest.h > s.y + s.h - 8) this.glide(this.x, this.latest.y + this.latest.h - s.h * 0.6)
  }

  /** Type at a place, or into words that are there already. */
  private write(old: TextItem | null, at: Pt) {
    if (!this.heard.mayType()) return
    const size = old?.size ?? 18, t: TextItem = old ?? { id: uid(), z: this.doc.topZ + 1, layer: 'page', type: 'text', text: '', size, font: 'sans', color: this.style.color, ...(this.style.finish && { finish: this.style.finish }), at: { x: at.x, y: at.y - (size * LINE) / 2 } }
    const el = make('textarea', 'editor typing')
    el.value = t.text; el.spellcheck = false; el.setAttribute('aria-label', 'Type on the sheet')
    const place = () => {
      Object.assign(el.style, { left: `${(t.at.x - this.x) * this.k}px`, top: `${(t.at.y - this.y) * this.k}px`, font: textFont({ ...t, size: size * this.k }), lineHeight: String(LINE), color: this.shown(t).color, maxWidth: `${Math.max(60, this.w - (t.at.x - this.x) * this.k - 14)}px`, ...(t.w && { width: `${t.w * this.k}px` }) })
      el.rows = el.value.split('\n').length
    }
    if (old) { this.lifted = new Set([old.id]); this.paintNow() }
    const done = () => {
      if (this.editor?.el !== el) return
      this.editor = null; this.lifted = null
      const text = el.value.replace(/\s+$/, ''), wide = el.offsetWidth / this.k, wraps = !!t.w || (!!text && el.offsetHeight > (text.split('\n').length + 0.6) * size * LINE * this.k)
      el.remove()
      const made: TextItem = { ...t, text, ...(wraps && { w: t.w ?? Math.ceil(wide) }) }
      if (text !== t.text || (!old && text)) this.doc.change(old ? [old] : [], text ? [made] : []); else this.paintNow()
      if (text) this.latest = bounds(made)
      this.heard.change()
    }
    this.editor = { el, done }
    el.addEventListener('input', place); el.addEventListener('blur', done); el.addEventListener('pointerdown', e => e.stopPropagation())
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done() } })
    this.el.append(el); place()
    // After the press that began it, or the browser would take the focus away again.
    requestAnimationFrame(() => { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length) })
  }
  /** Finish anything half done, such as words being typed. */
  settle() { this.editor?.done() }

  /** This sheet as a picture on white paper. */
  async photo(): Promise<Blob> {
    const u = this.used ?? { x: 0, y: 0, w: 200, h: 100 }, m = 24, w = u.w + 2 * m, h = u.h + 2 * m, s = Math.min(2, 8000 / Math.max(w, h)), c = new OffscreenCanvas(Math.ceil(w * s), Math.ceil(h * s)), x = c.getContext('2d')!
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height)
    x.setTransform(s, 0, 0, s, (m - u.x) * s, (m - u.y) * s)
    for (const i of this.doc.items) if (isMarker(i)) paint(x, i)
    for (const i of this.doc.items) if (!isMarker(i)) paint(x, i)
    return c.convertToBlob({ type: 'image/png' })
  }

  cursor() {
    const { tool, color, size, marker, dark } = this.style
    this.el.dataset.tool = this.space ? 'hand' : tool
    if (tool !== 'pen' && tool !== 'marker') return void (this.el.style.cursor = '')
    const c = tool === 'marker' ? marker.color : dark ? atNight({ ...this.blank(false), color }).color : color, r = clamp(((tool === 'marker' ? marker.size : size) * this.k) / 2, 2, 24), d = Math.ceil(r * 2 + 6)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d}" height="${d}"><circle cx="${d / 2}" cy="${d / 2}" r="${r}" fill="${c}" stroke="${luminance(c) > 0.6 ? '#17213a' : '#fff'}" stroke-width="1.5"/></svg>`
    this.el.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${d / 2} ${d / 2}, crosshair`
  }
}
