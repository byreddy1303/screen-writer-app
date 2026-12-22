import { darkAt, makeAnchor, pathTo, scrollerAt, spaceAt } from './anchor'
import { InkDoc } from './doc'
import { innerDoc } from './frames'
import { bounds, dist, inPolygon, rub, samples, textFont, touches, transform, union, LINE, NOTE_FONT, NOTE_PAD } from './geometry'
import { Layer, makeHost, scrollerFor, TOP } from './layers'
import { DARK_MARKER, luminance, paint, paintStroke, strokePath } from './paint'
import { recognise } from './recognise'
import { DEFAULT_PREFS, FONTS, isPen, mergePrefs } from './types'
import type { Anchor, Item, LayerKey, Note, PenKind, PenStyle, Prefs, Pt, Rect, SavedInk, Shape, Stroke, TextItem, Tool } from './types'
import css from './style.css'
import { Toolbar } from './toolbar'

export type Mode = 'draw' | 'browse'
export interface Action { id: string; label: string; hint?: string | ((w: Writer) => string); when?(w: Writer): boolean }

/** What the surroundings (Chrome tab, PDF page, Mac overlay) have to provide. */
export interface Env {
  kind: 'web' | 'sheet' | 'mac'
  loadInk(): Promise<SavedInk | undefined>
  saveInk(items: Item[]): Promise<void>
  watchInk(cb: (saved: SavedInk | undefined) => void): () => void
  loadPrefs(): Promise<Partial<Prefs> | undefined>
  savePrefs(p: Prefs): void
  watchPrefs(cb: (p: Partial<Prefs>) => void): () => void
  /** Ways to save a copy, in menu order. */
  exports: Action[]
  export(id: string, w: Writer): Promise<string>
  menu: Action[]
  run(id: string, w: Writer): void
  onMode?(mode: Mode): void
  onClose(): void
  /** Pass a scroll on to a frame we can't reach into. True if one took it. */
  wheel?(e: WheelEvent): boolean
  /** Turn slides, when `setPager` has said there are some. */
  step?(d: number): void
  /** Leave the slide on show out of the PDF, or put it back in. */
  skip?(): void
  /** Leaves out ink that belongs to something not on show, such as a removed page. */
  shows?(item: Item): boolean
}

interface Live { layer: Layer; pen: PenKind; style: PenStyle; pts: number[]; pointer: string; flat: boolean; held: number; glow: boolean; snapped?: Shape | Stroke; fade: boolean }
type Gesture =
  | { kind: 'pen'; live: Live }
  | { kind: 'erase' }
  | { kind: 'shape'; layer: Layer; a: Pt; b: Pt }
  | { kind: 'cover'; layer: Layer; a: Pt; b: Pt }
  | { kind: 'lasso'; layer: Layer; loop: Pt[] }
  | { kind: 'move'; layer: Layer; from: Pt; start: Item[] }
  | { kind: 'scale'; layer: Layer; box: Rect; start: Item[] }
  | { kind: 'laser' }

export const uid = () => crypto.randomUUID().slice(0, 13)
const HOLD_MS = 480
const FADE_AFTER = 2200, FADE_FOR = 900, LASER_MS = 900

export class Writer {
  readonly doc = new InkDoc()
  prefs: Prefs = structuredClone(DEFAULT_PREFS)
  mode: Mode = 'browse'
  hidden = false
  /** The slide on show, when the page is a slide viewer. */
  slide: number | null = null
  /** Slide buttons on the tray. */
  pager: { n: number; total: number; skipped?: boolean } | null = null
  readonly layers = new Map<LayerKey, Layer>()
  selection = new Set<string>()

  private hl = makeHost('highlighter', TOP - 4)
  private glow = makeHost('glow', TOP - 3)
  private ink = makeHost('ink', TOP - 2)
  private liveHost = makeHost('live', TOP - 1)
  readonly ui = makeHost('ui', TOP)
  private surface = document.createElement('div')
  private live = document.createElement('canvas')
  private lctx = this.live.getContext('2d')!
  private bar: Toolbar
  private gesture: Gesture | null = null
  private pointer: Pt | null = null
  private laser: { x: number; y: number; t: number }[] = []
  private fading: { layer: Layer; item: Stroke; t: number }[] = []
  private editor: { el: HTMLTextAreaElement; place(): void; done(): void } | null = null
  private lastAnchor: { a: Anchor | undefined; box: Rect; t: number; layer: LayerKey } | null = null
  private queued = false
  private liveQueued = false
  private saveTimer = 0
  private stops: (() => void)[] = []
  private listeners = new Set<() => void>()

  constructor(readonly env: Env) {
    if (env.kind === 'sheet') {
      // On our own pages the title bar (z-index 12) stays above the ink and within reach.
      this.hosts.forEach((h, i) => { h.host.style.zIndex = String([9, 10, 11, 13, 14][i]) })
    }
    for (const h of [this.hl, this.glow, this.ink]) h.root.innerHTML = `<style>${css}</style>`
    this.hl.host.style.mixBlendMode = 'multiply'
    Object.assign(this.glow.host.style, { mixBlendMode: 'screen', opacity: DARK_MARKER })
    this.ui.root.innerHTML = `<style>${css}</style>`
    this.live.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;'
    this.liveHost.root.append(this.live)
    this.surface.className = 'surface'
    this.ui.root.append(this.surface)
    this.bar = new Toolbar(this)
    this.doc.here = i => this.visible(i)
    this.doc.onchange = step => this.changed(step)
    this.doc.onsaveable = () => this.saveSoon()
  }

  async start() {
    const [prefs, ink] = await Promise.all([this.env.loadPrefs(), this.env.loadInk()])
    this.prefs = mergePrefs(prefs)
    this.attach()
    this.doc.load(ink?.items ?? [])
    this.listen()
    this.emit()
  }

  onChange(cb: () => void) { this.listeners.add(cb) }
  private emit() { this.listeners.forEach(l => l()) }

  /**
   * Keep our layers where they can be seen and used. In full screen only what
   * is inside the full-screen element can be clicked, so they move into it.
   */
  private attach(again = false) {
    const full = document.fullscreenElement
    let home: Element = document.documentElement, over: Element | null = null
    for (let f = full; f; ) {
      const inner = innerDoc(f)
      if (inner) { home = inner.documentElement; f = inner.fullscreenElement; continue }
      // A video or another site's frame can't hold anything. Ink can still be shown above it.
      if (/^(video|iframe|img|canvas)$/i.test(f.localName)) over = f
      else home = f
      break
    }
    for (const { host } of this.hosts) if (host.parentNode !== home) home.append(host)
    if (home.ownerDocument.defaultView !== this.keysFrom) {
      // The keyboard goes to whichever page is full screen.
      if (this.keysFrom !== window) this.keysFrom.removeEventListener('keydown', this.key, true)
      this.keysFrom = home.ownerDocument.defaultView as Window
      if (this.keysFrom !== window) this.keysFrom.addEventListener('keydown', this.key, true)
    }
    if (over === this.over && !(over && again)) return
    this.over = over
    for (const { host } of this.hosts) {
      if (host.hasAttribute('popover')) { try { host.hidePopover() } catch { /* already down */ } host.removeAttribute('popover') }
      if (over) { host.setAttribute('popover', 'manual'); try { host.showPopover() } catch { host.removeAttribute('popover') } }
    }
  }
  private keysFrom: Window = window
  private over: Element | null = null

  private listen() {
    const on = <T extends EventTarget>(t: T, type: string, f: (e: never) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(type, f as EventListener, o); this.stops.push(() => t.removeEventListener(type, f as EventListener, o))
    }
    const s = this.surface
    on(s, 'pointerdown', this.down); on(s, 'pointermove', this.move); on(s, 'pointerup', this.up); on(s, 'pointercancel', this.up)
    on(s, 'pointerleave', () => { this.pointer = null; this.drawLiveSoon() })
    on(s, 'mousedown', (e: MouseEvent) => e.preventDefault())
    on(s, 'contextmenu', (e: MouseEvent) => e.preventDefault())
    on(s, 'dblclick', this.dbl)
    on(s, 'wheel', this.wheel, { passive: false })
    on(window, 'scroll', this.scrolled, { capture: true, passive: true })
    on(window, 'resize', () => { this.bar.layout(); this.relayoutSoon() })
    on(window, 'keydown', this.key, { capture: true })
    on(document, 'fullscreenchange', () => { this.attach(true); this.bar.layout(); this.relayoutSoon(); setTimeout(() => { this.attach(true); this.bar.layout(); this.refresh() }, 300) })
    on(window, 'pagehide', () => this.flush())
    on(document, 'visibilitychange', () => { if (document.hidden) this.flush(); else this.relayoutSoon() })
    const ro = new ResizeObserver(() => this.relayoutSoon())
    ro.observe(document.documentElement); if (document.body) ro.observe(document.body)
    this.stops.push(() => ro.disconnect())
    // Catches changes that resize nothing we watch: tabs, accordions, late-loading lists.
    const tick = setInterval(() => { if (document.hidden) return
      this.attach(); this.relayout()
    }, 1000)
    this.stops.push(() => clearInterval(tick))
    // Viewers scroll, drag and re-centre their slide in ways that send no event we can hear, so watch the slide itself.
    // This runs only while such ink is on show.
    this.stops.push(() => { cancelAnimationFrame(this.following); this.following = 0 })
    this.stops.push(this.env.watchInk(saved => this.doc.merge(saved?.items ?? [])))
    this.stops.push(this.env.watchPrefs(p => { if (!this.gesture) { this.prefs = mergePrefs(p); this.emit() } }))
  }

  destroy() {
    this.flush(); this.stops.forEach(f => f()); this.stops = []
    this.layers.forEach(l => l.destroy()); this.layers.clear()
    for (const h of this.hosts) h.host.remove()
  }

  /* ---------- state ---------- */

  setMode(mode: Mode) {
    if (this.mode === mode) return
    this.editor?.done()
    this.mode = mode
    this.surface.classList.toggle('on', mode === 'draw')
    if (mode === 'draw') {
      // Shortcuts are single letters, so make sure they aren't typed into the page.
      const a = document.activeElement
      if (a instanceof HTMLElement && a !== document.body && a !== this.ui.host) { if (a.localName !== 'iframe') a.blur(); else if (this.keysFrom === window) { a.blur(); window.focus() } }
      if (this.hidden) this.setHidden(false)
    } else { this.selection.clear(); this.pointer = null }
    this.env.onMode?.(mode)
    this.drawLiveSoon(); this.emit()
  }

  setTool(tool: Tool) {
    this.editor?.done()
    if (tool !== 'select') this.selection.clear()
    this.setPrefs({ tool, ...(isPen(tool) && { pen: tool }) })
    this.setMode('draw')
    this.drawLiveSoon()
  }

  setPrefs(p: Partial<Prefs>) {
    Object.assign(this.prefs, p)
    this.env.savePrefs(this.prefs)
    this.emit()
  }

  /** The style the current tool draws with, if it has one. */
  get style(): PenStyle | null {
    const { tool, pens, pen, shape } = this.prefs
    if (isPen(tool)) return pens[tool]
    if (tool === 'shape') return shape
    if (tool === 'fade') return pens[pen === 'marker' ? 'fountain' : pen]
    return null
  }
  get color(): string | null {
    const { tool, text, note } = this.prefs
    if (tool === 'text') return text.color
    if (tool === 'note') return note.color
    return this.style?.color ?? null
  }

  setColor(color: string) {
    const p = this.prefs, t = p.tool
    if (this.selection.size) {
      const old = this.selected()
      return this.doc.change(old, old.map(i => ({ ...i, color })))
    }
    if (t === 'text') p.text.color = color
    else if (t === 'note') p.note.color = color
    else {
      const s = this.style ?? p.pens[p.pen]
      s.color = color
      if (!this.style) p.tool = p.pen
    }
    this.setPrefs({})
  }

  setSize(size: number) {
    const t = this.prefs.tool
    if (t === 'text') this.prefs.text.size = clamp(Math.round(size), 10, 120)
    else if (t === 'eraser') this.prefs.eraser.size = clamp(Math.round(size), 6, 120)
    else if (this.style) this.style.size = clamp(Math.round(size * 2) / 2, 1, 80)
    this.setPrefs({}); this.drawLiveSoon()
  }
  get size(): number | null {
    const t = this.prefs.tool
    return t === 'text' ? this.prefs.text.size : t === 'eraser' ? this.prefs.eraser.size : this.style?.size ?? null
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden
    for (const h of [this.hl, this.glow, this.ink]) h.host.style.display = hidden ? 'none' : ''
    if (!hidden) this.relayoutSoon()
    this.emit()
  }

  showBar(show: boolean) { this.bar.show(show); if (!show) this.setMode('browse') }
  toast(msg: string, action?: { label: string; run(): void }, stay?: number) { this.bar.toast(msg, action, stay) }

  clear() {
    const here = this.doc.items.filter(i => this.visible(i)), what = this.slide === null ? 'page' : 'slide'
    if (!here.length) return this.toast(`There is no ink on this ${what} yet.`)
    this.selection.clear()
    this.doc.change(here, [])
    this.toast(`Cleared this ${what}.`, { label: 'Undo', run: () => this.doc.undo() })
  }
  undo() { this.selection.clear(); this.doc.undo() }
  redo() { this.selection.clear(); this.doc.redo() }

  /** Everything except the ink itself disappears, for a clean picture. */
  async clean<T>(inkToo: boolean, f: () => Promise<T>): Promise<T> {
    this.editor?.done()
    const hide = inkToo ? this.hosts : [this.ui, this.liveHost]
    const was = hide.map(h => h.host.style.display)
    hide.forEach(h => (h.host.style.display = 'none'))
    try {
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
      return await f()
    } finally { hide.forEach((h, i) => (h.host.style.display = was[i])) }
  }

  /* ---------- saving ---------- */

  private saveSoon() {
    clearTimeout(this.saveTimer)
    this.saveTimer = window.setTimeout(() => this.flush(), 350)
  }
  flush() {
    clearTimeout(this.saveTimer)
    if (!this.doc.unsaved) return
    const ids = this.doc.dirtyIds
    this.env.saveInk(this.doc.takeForSave()).catch(err => {
      this.doc.retry(ids)
      this.toast(String((err as Error)?.message ?? err))
    })
  }

  /** Swap to another page's ink without reloading, for sites that change address in place. */
  async reload() {
    this.flush()
    this.selection.clear(); this.lastAnchor = null; this.fading = []
    const ink = await this.env.loadInk()
    this.doc.load(ink?.items ?? [])
  }

  /* ---------- slides ---------- */

  private get hosts() { return [this.hl, this.glow, this.ink, this.liveHost, this.ui] }

  visible(i: Item) {
    return (this.env.shows?.(i) ?? true) && (!i.slide || i.slide === this.slide)
  }

  /** The page is showing this slide now, or (null) isn't a slide viewer. */
  setSlide(n: number | null) {
    if (n === this.slide) return
    this.editor?.done(); this.selection.clear(); this.lastAnchor = null; this.fading = []
    this.slide = n
    // Anything written before the viewer was noticed belongs to the slide it was written on.
    if (n) this.doc.amend(this.doc.items.filter(i => i.slide === undefined).map(i => ({ ...i, slide: n })))
    this.refresh()
    // The new slide is drawn a moment after its number changes.
    for (const ms of [120, 400, 1000]) setTimeout(() => this.relayout(), ms)
  }

  /** Show slide buttons on the tray, or take them away. */
  setPager(p: { n: number; total: number; skipped?: boolean } | null) {
    if (p?.n === this.pager?.n && p?.total === this.pager?.total && !p?.skipped === !this.pager?.skipped) return
    this.pager = p; this.emit(); this.bar.layout()
  }

  /** What is on show has changed: repaint from scratch. */
  refresh() {
    this.spread()
    for (const l of this.layers.values()) { l.measure(); if (!l.sync()) l.redraw() }
    this.editor?.place(); this.drawLiveSoon(); this.emit()
  }

  /** Keep the writing surface clear of our own bars at the top and left. */
  inset(top: number, left: number) { this.surface.style.top = `${top}px`; this.surface.style.left = `${left}px` }

  /* ---------- layers ---------- */

  layer(key: LayerKey, scroller: Element | null = scrollerFor(key)): Layer | null {
    let l = this.layers.get(key)
    if (l && key.startsWith('in:') && !l.scroller?.isConnected) { l.destroy(); this.layers.delete(key); l = undefined }
    if (l) return l
    if (key.startsWith('in:') && !scroller) return null
    l = new Layer(key, scroller, { ink: this.ink.root, hl: this.hl.root, glow: this.glow.root }, id => this.flip(id))
    this.layers.set(key, l)
    return l
  }

  private following = 0
  private follow = () => {
    this.following = 0
    let any = false
    for (const l of this.layers.values()) if (l.restless) {
      any = true
      if (l.measure()) { if (!l.sync()) l.redraw(); this.editor?.place(); this.drawLiveSoon() }
    }
    if (any) this.following = requestAnimationFrame(this.follow)
  }

  private spread() {
    const by = new Map<LayerKey, Item[]>()
    for (const i of this.doc.items) { if (!this.visible(i)) continue; const a = by.get(i.layer); if (a) a.push(i); else by.set(i.layer, [i]) }
    for (const l of this.layers.values()) if (!by.has(l.key)) l.items = []
    for (const [key, items] of by) { const l = this.layer(key); if (l) l.items = items }
    if (!this.following && [...this.layers.values()].some(l => l.restless)) this.following = requestAnimationFrame(this.follow)
  }

  private changed(step: { del: Item[]; add: Item[] }) {
    this.spread()
    // The common case, one new stroke on top, needs no repaint of everything else.
    const one = step.add.length === 1 && !step.del.length ? step.add[0] : null
    if (one && one.type !== 'cover' && this.visible(one) && one.z >= this.doc.topZ) {
      const l = this.layers.get(one.layer)
      const moved = l?.measure()
      if (l && !l.sync()) { if (moved) l.redraw(); else l.draw(one) }
    } else for (const l of this.layers.values()) { l.measure(); if (!l.sync()) l.redraw() }
    this.drawLiveSoon(); this.emit()
  }

  private relayoutSoon() {
    if (this.queued) return
    this.queued = true
    requestAnimationFrame(() => { this.queued = false; this.relayout() })
  }
  relayout() {
    this.spread()
    for (const l of this.layers.values()) { const moved = l.measure(); if (!l.sync() && moved) l.redraw() }
    this.editor?.place(); this.sizeLive(); this.drawLiveSoon()
  }
  private scrolled = () => { for (const l of this.layers.values()) l.sync(); this.editor?.place(); this.drawLiveSoon() }

  /** Look at the page itself, as if our input surface weren't there. */
  private under<T>(f: () => T): T {
    this.surface.style.pointerEvents = 'none'
    try { return f() } finally { this.surface.style.pointerEvents = '' }
  }

  private layerAt(x: number, y: number): Layer {
    if (this.prefs.pinned || this.env.kind === 'mac') return this.layer('screen')!
    const s = this.under(() => spaceAt(x, y))
    if (typeof s === 'string') return this.layer(s)!
    return this.layer(`in:${pathTo(s)}`, s) ?? this.layer('page')!
  }

  private anchorFor(layer: Layer, box: Rect): Anchor | undefined {
    const glass = layer.key === 'screen'
    if (glass && (this.prefs.pinned || this.env.kind === 'mac')) return undefined
    // Letters of one word must move as one, so writing close in time and place shares its anchor.
    const last = this.lastAnchor, now = performance.now(), near = 90
    if (last && last.layer === layer.key && now - last.t < 5000 &&
      box.x < last.box.x + last.box.w + near && box.x + box.w > last.box.x - near &&
      box.y < last.box.y + last.box.h + near / 2 && box.y + box.h > last.box.y - near / 2) {
      last.t = now; last.box = union(last.box, box)
      return last.a
    }
    const o = layer.origin()
    // An underline belongs to the words above its start; anything else to what is behind its middle.
    const flat = box.w > 40 && box.h < box.w / 4
    const x = o.x + (flat ? box.x + Math.min(14, box.w / 2) : box.x + box.w / 2)
    const y = o.y + (flat ? box.y + box.h / 2 - 4 : box.y + box.h / 2)
    const a = this.under(() => makeAnchor(clamp(x, 1, innerWidth - 2), clamp(y, 1, innerHeight - 2), o, this.slide !== null, glass))
    this.lastAnchor = { a, box, t: now, layer: layer.key }
    return a
  }

  private base(layer: Layer, box: Rect, color: string) {
    const made = { id: uid(), z: this.doc.topZ + 1, layer: layer.key, anchor: this.anchorFor(layer, box), color }
    return this.slide === null ? made : { ...made, slide: this.prefs.pinned ? 0 : this.slide }
  }

  /* ---------- pointer ---------- */

  private pressure(e: PointerEvent) {
    if (!this.prefs.pressure || e.pointerType === 'mouse') return 0.5
    return clamp(Math.pow(e.pressure, 1.8 - 1.4 * this.prefs.touch), 0.02, 1)
  }
  private at(e: { clientX: number; clientY: number }, l: Layer): Pt { const o = l.origin(); return { x: e.clientX - o.x, y: e.clientY - o.y } }

  private down = (e: PointerEvent) => {
    if (this.gesture) return
    // A click inside a frame earlier would leave the keyboard there.
    if (this.keysFrom === window && document.activeElement?.localName === 'iframe') { (document.activeElement as HTMLElement).blur(); window.focus() }
    this.bar.closePopover()
    if (this.editor) { this.editor.done(); return }
    // The pad's second button, and right-click with a mouse, erase for as long as they are held.
    const rubbing = e.button === 2 || e.button === 5
    if (e.button !== 0 && !rubbing) return
    try { this.surface.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    this.pointer = { x: e.clientX, y: e.clientY }
    const tool: Tool = rubbing ? 'eraser' : this.prefs.tool
    if (tool === 'eraser') {
      this.doc.begin(); this.gesture = { kind: 'erase' }
      this.eraseAt(e.clientX, e.clientY)
    } else if (tool === 'laser') {
      this.gesture = { kind: 'laser' }; this.laser.push({ x: e.clientX, y: e.clientY, t: performance.now() })
    } else if (tool === 'spot') { /* follows the pointer, nothing to press */
    } else {
      const layer = this.layerAt(e.clientX, e.clientY), p = this.at(e, layer)
      if (isPen(tool) || tool === 'fade') {
        const pen = isPen(tool) ? tool : this.prefs.pen === 'marker' ? 'fountain' : this.prefs.pen
        const live: Live = {
          layer, pen, style: { ...this.prefs.pens[pen] }, pts: [p.x, p.y, this.pressure(e)],
          pointer: e.pointerType, flat: true, held: 0, fade: tool === 'fade',
          glow: pen === 'marker' && this.under(() => darkAt(e.clientX, e.clientY)),
        }
        if (pen === 'marker' && !live.fade) Object.assign(this.liveHost.host.style, { mixBlendMode: live.glow ? 'screen' : 'multiply', opacity: live.glow ? DARK_MARKER : 1 })
        this.gesture = { kind: 'pen', live }
      } else if (tool === 'shape' || tool === 'cover') this.gesture = { kind: tool, layer, a: p, b: p }
      else if (tool === 'select') this.beginSelect(e, layer)
      else if (tool === 'text' || tool === 'note') this.write(tool, layer, p, e)
    }
    this.drawLiveSoon()
  }

  private move = (e: PointerEvent) => {
    this.pointer = { x: e.clientX, y: e.clientY }
    const g = this.gesture
    if (g) {
      this.bar.stepAside(e.clientX, e.clientY)
      const steps = e.getCoalescedEvents?.() ?? []
      const all = steps.length ? steps : [e]
      if (g.kind === 'pen') this.extend(g.live, all, e.shiftKey)
      else if (g.kind === 'erase') for (const s of all) this.eraseAt(s.clientX, s.clientY)
      else if (g.kind === 'laser') { const t = performance.now(); for (const s of all) this.laser.push({ x: s.clientX, y: s.clientY, t }) }
      else {
        const p = this.at(e, g.layer)
        if (g.kind === 'shape' || g.kind === 'cover') g.b = e.shiftKey ? this.constrain(g.a, p) : p
        else if (g.kind === 'lasso') g.loop.push(p)
        else if (g.kind === 'move') this.dragBy(g.start, p.x - g.from.x, p.y - g.from.y, 1, g.layer)
        else this.dragScale(g, p)
      }
    }
    this.drawLiveSoon()
  }

  private extend(l: Live, all: PointerEvent[], shift: boolean) {
    const o = l.layer.origin()
    if (l.snapped) return
    if (shift) {
      const last = all[all.length - 1], a = { x: l.pts[0], y: l.pts[1] }
      const b = this.constrain(a, { x: last.clientX - o.x, y: last.clientY - o.y }, true)
      l.pts = [a.x, a.y, 0.5, b.x, b.y, 0.5]
      return
    }
    for (const s of all) {
      const x = s.clientX - o.x, y = s.clientY - o.y, n = l.pts.length, pr = this.pressure(s)
      if (dist(x, y, l.pts[n - 3], l.pts[n - 2]) < 0.6) continue
      if (Math.abs(pr - l.pts[2]) > 0.01) l.flat = false
      l.pts.push(round(x), round(y), Math.round(pr * 100) / 100)
      // Holding still at the end of a stroke tidies it into a shape.
      clearTimeout(l.held)
      if (this.prefs.snapShapes) l.held = window.setTimeout(() => this.snap(l), HOLD_MS)
    }
  }

  private snap(l: Live) {
    const g = recognise(l.pts)
    if (!g || this.gesture?.kind !== 'pen' || this.gesture.live !== l) return
    const base = { id: '', z: 0, layer: l.layer.key, color: l.style.color, size: l.style.size, alpha: l.style.alpha }
    if (l.pen === 'marker') {
      if (g.kind !== 'line') return
      l.snapped = { ...base, type: 'stroke', pen: 'marker', pts: [g.a.x, g.a.y, 0.5, g.b.x, g.b.y, 0.5], sim: false, smooth: 0, ...(l.glow && { glow: true }) }
    } else l.snapped = { ...base, type: 'shape', kind: g.kind, a: g.a, b: g.b, fill: false, size: Math.max(1.5, l.style.size * 0.7) }
    this.drawLiveSoon()
  }

  private constrain(a: Pt, b: Pt, line = false): Pt {
    const kind = line ? 'line' : this.prefs.tool === 'cover' ? 'rect' : this.prefs.shape.kind
    if (kind === 'line' || kind === 'arrow') {
      const step = Math.PI / 12, t = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / step) * step
      const r = dist(a.x, a.y, b.x, b.y)
      return { x: a.x + r * Math.cos(t), y: a.y + r * Math.sin(t) }
    }
    const d = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
    return { x: a.x + d * Math.sign(b.x - a.x || 1), y: a.y + d * Math.sign(b.y - a.y || 1) }
  }

  private up = (e: PointerEvent) => {
    const g = this.gesture
    this.gesture = null
    this.bar.stepAside(null)
    if (!g) return
    if (g.kind === 'pen') { this.commitPen(g.live); this.checkContrast(g.live, e) }
    else if (g.kind === 'erase' || g.kind === 'move' || g.kind === 'scale') this.doc.end()
    else if (g.kind === 'lasso') this.closeLasso(g)
    else if (g.kind === 'shape' || g.kind === 'cover') {
      const { a, b, layer } = g
      const box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
      if (Math.max(box.w, box.h) < 5) {
        if (g.kind === 'cover') { const c = this.hit(e.clientX, e.clientY, 2); if (c?.type === 'cover') this.flip(c.id) }
      } else if (g.kind === 'cover') {
        this.doc.change([], [{ ...this.base(layer, box, '#c9d6e8'), type: 'cover', at: { x: box.x, y: box.y }, w: Math.max(16, box.w), h: Math.max(16, box.h), open: false }])
      } else {
        const { kind, size, alpha, fill, color } = this.prefs.shape
        this.doc.change([], [{ ...this.base(layer, box, color), type: 'shape', kind, size, alpha, fill, a, b }])
      }
    }
    Object.assign(this.liveHost.host.style, { mixBlendMode: '', opacity: '' })
    this.drawLiveSoon()
  }

  private liveStroke(l: Live): Stroke {
    return {
      id: '', z: 0, layer: l.layer.key, type: 'stroke', pen: l.pen, ...l.style, pts: l.pts,
      // A pad whose driver sends no pressure reports one constant value.
      sim: l.pen !== 'marker' && l.flat, smooth: this.prefs.smooth, ...(l.glow && { glow: true }),
    }
  }

  private commitPen(l: Live) {
    clearTimeout(l.held)
    const s = l.snapped ?? this.liveStroke(l)
    if (l.fade) { if (s.type === 'stroke') this.fading.push({ layer: l.layer, item: s, t: performance.now() }); return }
    const b = this.base(l.layer, bounds(s), l.style.color)
    this.doc.change([], [{ ...s, ...b }])
  }

  private judged = new Set<string>()
  /** Say so when the ink can barely be seen, such as black on a black slide. Once for each colour and slide. */
  private checkContrast(l: Live, e: PointerEvent) {
    const key = `${this.slide}|${l.style.color}`
    if (l.pen === 'marker' || l.fade || this.judged.has(key) || (this.env.kind === 'mac' && !document.body.className)) return
    this.judged.add(key)
    const dark = this.under(() => darkAt(e.clientX, e.clientY)), light = luminance(l.style.color)
    if (dark ? light > 0.2 : light < 0.92) return
    const it = this.doc.items[this.doc.items.length - 1], color = dark ? '#ffffff' : '#1d2f8f'
    this.toast(dark ? 'Dark ink hardly shows here.' : 'White ink hardly shows here.', {
      label: dark ? 'Use white' : 'Use blue',
      run: () => { this.selection.clear(); this.setColor(color); if (it && this.doc.has(it.id)) this.doc.change([it], [{ ...it, color }]) },
    })
  }

  private flip(id: string) {
    const c = this.doc.get(id)
    if (c?.type === 'cover') this.doc.change([c], [{ ...c, open: !c.open }])
  }

  /* ---------- eraser and selection ---------- */

  /** A window position in the item's own coordinates. */
  private local(item: Item, x: number, y: number): { x: number; y: number; s: number } | null {
    const l = this.layers.get(item.layer)
    if (!l || !l.items.includes(item)) return null
    const o = l.origin(), t = l.tf(item)
    return { x: (x - o.x - t.dx) / t.s, y: (y - o.y - t.dy) / t.s, s: t.s }
  }

  private hit(x: number, y: number, r: number): Item | null {
    for (let i = this.doc.items.length - 1; i >= 0; i--) {
      const it = this.doc.items[i], p = this.local(it, x, y)
      if (p && touches(it, p.x, p.y, r / p.s)) return it
    }
    return null
  }

  private eraseAt(x: number, y: number) {
    const { precise, size } = this.prefs.eraser
    const del: Item[] = [], add: Item[] = []
    for (const it of this.doc.items) {
      const p = this.local(it, x, y)
      if (!p) continue
      const r = (precise ? size / 2 : 5) / p.s
      if (!touches(it, p.x, p.y, r)) continue
      if (precise && it.type === 'stroke') {
        const left = rub(it, p.x, p.y, r)
        if (!left) continue
        del.push(it)
        for (const pts of left) add.push({ ...it, id: uid(), pts: pts.map(v => Math.round(v * 100) / 100), cut: true })
      } else del.push(it)
    }
    this.doc.change(del, add)
  }

  selected(): Item[] { return this.doc.items.filter(i => this.selection.has(i.id)) }
  private selectionBox(): { layer: Layer; box: Rect } | null {
    let box: Rect | null = null, layer: Layer | undefined
    for (const i of this.selected()) { layer = this.layers.get(i.layer); if (layer) box = union(box, layer.box(i)) }
    return box && layer ? { layer, box } : null
  }

  private beginSelect(e: PointerEvent, layer: Layer) {
    const sel = this.selectionBox()
    if (sel) {
      const p = this.at(e, sel.layer), { box } = sel
      if (dist(p.x, p.y, box.x + box.w + 8, box.y + box.h + 8) < 16) {
        this.doc.begin(); this.gesture = { kind: 'scale', layer: sel.layer, box, start: this.selected() }; return
      }
      if (p.x > box.x - 8 && p.x < box.x + box.w + 8 && p.y > box.y - 8 && p.y < box.y + box.h + 8) {
        this.doc.begin(); this.gesture = { kind: 'move', layer: sel.layer, from: p, start: this.selected() }; return
      }
    }
    this.selection.clear()
    const it = this.hit(e.clientX, e.clientY, 6)
    if (it) {
      this.selection.add(it.id)
      const l = this.layers.get(it.layer)!
      this.doc.begin(); this.gesture = { kind: 'move', layer: l, from: this.at(e, l), start: [it] }
    } else this.gesture = { kind: 'lasso', layer, loop: [this.at(e, layer)] }
    this.emit()
  }

  private closeLasso(g: { layer: Layer; loop: Pt[] }) {
    for (const it of g.layer.items) {
      const t = g.layer.tf(it), pts = samples(it)
      const inside = pts.filter(p => inPolygon(p.x * t.s + t.dx, p.y * t.s + t.dy, g.loop)).length
      if (inside > pts.length * 0.6) this.selection.add(it.id)
    }
    this.emit()
  }

  private dragBy(start: Item[], dx: number, dy: number, scale: number, layer: Layer) {
    this.replace(start, i => { const s = layer.tf(i).s; return transform(i, p => ({ x: p.x + dx / s, y: p.y + dy / s }), scale) })
  }
  private dragScale(g: { layer: Layer; box: Rect; start: Item[] }, p: Pt) {
    const k = clamp(Math.max((p.x - 8 - g.box.x) / g.box.w, (p.y - 8 - g.box.y) / g.box.h), 0.1, 10)
    this.replace(g.start, i => {
      const t = g.layer.tf(i), ox = (g.box.x - t.dx) / t.s, oy = (g.box.y - t.dy) / t.s
      return transform(i, q => ({ x: ox + (q.x - ox) * k, y: oy + (q.y - oy) * k }), k)
    })
  }
  private replace(start: Item[], f: (i: Item) => Item) {
    const now = start.map(i => this.doc.get(i.id)).filter(i => !!i)
    this.doc.change(now, start.map(f))
  }

  deleteSelection() { const s = this.selected(); this.selection.clear(); this.doc.change(s, []) }
  duplicateSelection() {
    const copies = this.selected().map((i, n) => ({ ...transform(i, p => ({ x: p.x + 18, y: p.y + 18 }), 1), id: uid(), z: this.doc.topZ + 1 + n }))
    this.selection = new Set(copies.map(c => c.id))
    this.doc.change([], copies)
  }

  /* ---------- text and notes ---------- */

  private write(kind: 'text' | 'note', layer: Layer, p: Pt, e: PointerEvent) {
    const it = this.hit(e.clientX, e.clientY, 2)
    if (it && it.type === kind) this.edit(it)
    else {
      const base = { id: '', z: 0, layer: layer.key }
      this.edit(kind === 'text'
        ? { ...base, type: 'text', color: this.prefs.text.color, at: { x: p.x, y: p.y - this.prefs.text.size * 0.7 }, text: '', size: this.prefs.text.size, font: this.prefs.text.font }
        : { ...base, type: 'note', color: this.prefs.note.color, at: p, w: 210, text: '' })
    }
  }
  private dbl = (e: MouseEvent) => {
    if (this.prefs.tool !== 'select') return
    const it = this.hit(e.clientX, e.clientY, 4)
    if (it?.type === 'text' || it?.type === 'note') { this.selection.clear(); this.edit(it) }
  }

  private edit(item: TextItem | Note) {
    const layer = this.layers.get(item.layer)!, isNew = !item.id
    const el = document.createElement('textarea')
    el.className = `editor ${item.type}`
    el.value = item.text; el.rows = 1; el.spellcheck = false
    el.setAttribute('aria-label', item.type === 'text' ? 'Text' : 'Note')
    el.placeholder = item.type === 'text' ? 'Type here' : 'Write a note'
    const place = () => {
      const o = layer.origin(), t = isNew ? { s: 1, dx: 0, dy: 0 } : layer.tf(item), size = item.type === 'text' ? item.size : NOTE_FONT
      Object.assign(el.style, {
        left: `${o.x + item.at.x * t.s + t.dx}px`, top: `${o.y + item.at.y * t.s + t.dy}px`,
        font: item.type === 'text' ? textFont({ ...item, size: size * t.s }) : `500 ${size * t.s}px ${FONTS.sans}`,
        lineHeight: String(LINE), color: item.type === 'text' ? item.color : luminance(item.color) > 0.45 ? '#17213a' : '#fff',
        background: item.type === 'note' ? item.color : '', width: item.type === 'note' ? `${item.w * t.s}px` : '',
        padding: item.type === 'note' ? `${NOTE_PAD * t.s}px` : '',
      })
      el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'
    }
    let open = true
    const done = () => {
      if (!open) return
      open = false; this.editor = null; el.remove()
      const text = el.value.replace(/\s+$/, '')
      if (isNew) {
        if (!text) return
        const made = { ...item, text } as TextItem | Note
        const box = bounds(made)
        this.lastAnchor = null
        this.doc.change([], [{ ...made, ...this.base(layer, box, item.color) }])
      } else if (!text) this.doc.change([item], [])
      else if (text !== item.text) this.doc.change([item], [{ ...item, text }])
    }
    el.addEventListener('input', place)
    el.addEventListener('blur', done)
    for (const t of ['keydown', 'keyup', 'keypress'] as const) el.addEventListener(t, ev => {
      ev.stopPropagation()
      if (t === 'keydown' && (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)))) { ev.preventDefault(); done() }
    })
    this.ui.root.append(el)
    this.editor = { el, place, done }
    place()
    // The press that opened this is still going; focusing now would be undone when it ends.
    setTimeout(() => { el.focus(); place() }, 0)
  }

  /* ---------- wheel and keys ---------- */

  private wheel = (e: WheelEvent) => {
    if (e.ctrlKey) return
    // The surface covers the page, so movement meant for a scrolling box has to be handed on.
    const el = this.under(() => scrollerAt(e.clientX, e.clientY))
    if (!el) { if (this.under(() => this.env.wheel?.(e))) e.preventDefault(); return }
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1
    const x = el.scrollLeft, y = el.scrollTop
    el.scrollBy({ left: e.deltaX * k, top: e.deltaY * k, behavior: 'instant' })
    if (el.scrollLeft !== x || el.scrollTop !== y) e.preventDefault()
  }

  private key = (e: KeyboardEvent) => {
    if (this.mode !== 'draw' || this.editor) return
    const t = e.composedPath()[0]
    // Compared by name: in full screen this may come from the page inside a frame.
    const el = t as Partial<HTMLInputElement>, typing = el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName ?? '')
    if (typing && !(this.ui.root.contains(t as Node) && el.type === 'range')) return
    if (this.shortcut(e)) { e.preventDefault(); e.stopImmediatePropagation() }
  }

  private shortcut(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey
    if (mod && k === 'z') { if (e.shiftKey) this.redo(); else this.undo(); return true }
    if (mod && k === 'd' && this.selection.size) { this.duplicateSelection(); return true }
    if (mod || e.altKey) return false
    const turn = this.pager && { arrowright: 1, pagedown: 1, arrowleft: -1, pageup: -1 }[k]
    if (turn) { this.env.step?.(turn); return true }
    if (k === 'x' && this.pager && this.env.skip) { this.env.skip(); return true }
    if (k === 'm') { this.setPrefs({ small: !this.prefs.small }); this.bar.layout(); return true }
    if (k === 'escape') {
      if (this.bar.closePopover()) return true
      if (this.selection.size) { this.selection.clear(); this.drawLiveSoon(); this.emit() } else this.setMode('browse')
      return true
    }
    if ((k === 'delete' || k === 'backspace') && this.selection.size) { this.deleteSelection(); return true }
    if (k === '[' || k === ']') { if (this.size) this.setSize(this.size * (k === ']' ? 1.2 : 1 / 1.2) + (k === ']' ? 0.5 : -0.5)); return true }
    if (/^[1-6]$/.test(k)) {
      const list = this.prefs.tool === 'marker' || this.prefs.tool === 'note' ? this.prefs.markerInks : this.prefs.inks
      const c = list[+k - 1]; if (c) this.setColor(c)
      return true
    }
    const tool = KEYS[k]
    if (!tool) return false
    if (tool === 'pen') this.setTool(this.prefs.pen === 'marker' ? 'fountain' : this.prefs.pen)
    else this.setTool(tool)
    return true
  }

  /* ---------- the live canvas ---------- */

  private sizeLive() {
    const k = Math.min(3, devicePixelRatio || 1), w = Math.round(innerWidth * k), h = Math.round(innerHeight * k)
    if (this.live.width !== w || this.live.height !== h) {
      this.live.width = w; this.live.height = h
      this.live.style.width = innerWidth + 'px'; this.live.style.height = innerHeight + 'px'
    }
  }
  private drawLiveSoon() {
    if (this.liveQueued) return
    this.liveQueued = true
    requestAnimationFrame(() => { this.liveQueued = false; this.drawLive() })
  }

  private drawLive() {
    const c = this.lctx, k = Math.min(3, devicePixelRatio || 1), now = performance.now()
    this.sizeLive()
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.live.width, this.live.height)
    const into = (l: Layer) => { const o = l.origin(); c.setTransform(k, 0, 0, k, o.x * k, o.y * k) }
    const g = this.gesture

    this.fading = this.fading.filter(f => now - f.t < FADE_AFTER + FADE_FOR)
    for (const f of this.fading) {
      into(f.layer)
      const left = 1 - Math.max(0, now - f.t - FADE_AFTER) / FADE_FOR
      paint(c, { ...f.item, alpha: f.item.alpha * left })
    }
    if (g?.kind === 'pen') {
      into(g.live.layer)
      if (g.live.snapped) paint(c, g.live.snapped)
      else { const s = this.liveStroke(g.live); paintStroke(c, s, new Path2D(strokePath(s, true))) }
    } else if (g?.kind === 'shape') {
      into(g.layer)
      paint(c, { id: '', z: 0, layer: 'page', type: 'shape', ...this.prefs.shape, a: g.a, b: g.b })
    } else if (g?.kind === 'cover') {
      into(g.layer)
      c.fillStyle = 'rgba(110,140,185,.45)'; c.fillRect(g.a.x, g.a.y, g.b.x - g.a.x, g.b.y - g.a.y)
    } else if (g?.kind === 'lasso' && g.loop.length > 1) {
      into(g.layer)
      c.beginPath(); g.loop.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)))
      c.fillStyle = 'rgba(60,102,214,.10)'; c.fill()
      c.setLineDash([6, 5]); c.lineWidth = 1.5; c.strokeStyle = '#3c66d6'; c.stroke(); c.setLineDash([])
    }

    const sel = this.selection.size ? this.selectionBox() : null
    if (sel) {
      into(sel.layer)
      const { x, y, w, h } = sel.box
      c.lineWidth = 1.5; c.strokeStyle = '#3c66d6'; c.fillStyle = '#fff'
      c.beginPath(); c.roundRect(x - 8, y - 8, w + 16, h + 16, 6); c.stroke()
      c.beginPath(); c.arc(x + w + 8, y + h + 8, 6, 0, 7); c.fill(); c.stroke()
    }

    c.setTransform(k, 0, 0, k, 0, 0)
    this.laser = this.laser.filter(p => now - p.t < LASER_MS)
    const tool = this.prefs.tool, drawing = this.mode === 'draw'
    if (drawing && tool === 'laser' && this.pointer) this.beam(c, now)
    else if (this.laser.length) this.beam(c, now)
    if (drawing && this.pointer) {
      if (tool === 'spot') {
        const r = Math.min(innerWidth, innerHeight) * 0.2, { x, y } = this.pointer
        const hole = c.createRadialGradient(x, y, r * 0.94, x, y, r)
        hole.addColorStop(0, 'rgba(12,18,34,0)'); hole.addColorStop(1, 'rgba(12,18,34,.72)')
        c.fillStyle = hole; c.fillRect(0, 0, innerWidth, innerHeight)
      } else if (tool === 'eraser' || g?.kind === 'erase') {
        const r = this.prefs.eraser.precise ? this.prefs.eraser.size / 2 : 7
        c.beginPath(); c.arc(this.pointer.x, this.pointer.y, r, 0, 7)
        c.fillStyle = 'rgba(255,255,255,.55)'; c.fill()
        c.lineWidth = 1.5; c.strokeStyle = '#17213a'; c.stroke()
      }
    }
    if (this.laser.length || this.fading.length) this.drawLiveSoon()
  }

  private beam(c: CanvasRenderingContext2D, now: number) {
    c.lineCap = 'round'
    for (const [w, a, col] of [[11, 0.22, '#ff2b45'], [5, 0.75, '#ff2b45'], [2, 1, '#fff']] as const) {
      for (let i = 1; i < this.laser.length; i++) {
        const p = this.laser[i - 1], q = this.laser[i]
        if (q.t - p.t > 90) continue
        const life = 1 - (now - q.t) / LASER_MS
        c.globalAlpha = a * life; c.strokeStyle = col; c.lineWidth = w * (0.35 + 0.65 * life)
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke()
      }
    }
    c.globalAlpha = 1
    const p = this.pointer
    if (!p) return
    const glow = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, 16)
    glow.addColorStop(0, '#fff'); glow.addColorStop(0.2, '#ff2b45'); glow.addColorStop(0.36, 'rgba(255,43,69,.45)'); glow.addColorStop(1, 'rgba(255,43,69,0)')
    c.fillStyle = glow; c.beginPath(); c.arc(p.x, p.y, 16, 0, 7); c.fill()
  }

  setCursor(css: string) { this.surface.style.cursor = css }
}

const KEYS: Record<string, Tool | 'pen'> = {
  p: 'pen', h: 'marker', e: 'eraser', s: 'select', g: 'shape', t: 'text', n: 'note', c: 'cover', l: 'laser', f: 'fade', o: 'spot',
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const round = (v: number) => Math.round(v * 10) / 10
