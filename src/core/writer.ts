import { chooseHome, darkAt, homesOf, makeAnchor, pathTo, scrollerAt, thingOf, viewOf } from './anchor'
import { above, meet, windowOf } from './frames'
import { InkDoc } from './doc'
import { innerDoc, setCovered } from './frames'
import { bounds, dist, inPolygon, layText, rub, samples, textFont, touches, transform, union, LINE, NOTE_FONT, NOTE_PAD } from './geometry'
import { Bars, BLEND, elementFor, Layer, makeHost, STILL, TOP, type Sight, type Tf } from './layers'
import { shape, type Sample } from './hand'
import { mostly } from './dark'
import { atNight, colourCoat, isMarker, isWriting, loadPictures, luminance, paint, paintStroke, strokeShape } from './paint'
import { recognise } from './recognise'
import { DEFAULT_PREFS, FONTS, isPen, mergePrefs } from './types'
import type { Stamp, Tape, Cover, Anchor, Item, LayerKey, Note, PenKind, PenStyle, Prefs, Pt, Rect, SavedInk, Shape, Stroke, TextItem, Tool } from './types'
import { tidy } from './tidy'
import css from './style.css'
import { Toolbar } from './toolbar'
import { dressIn } from './woven'

export type Mode = 'draw' | 'browse'
export interface Action { id: string; label: string; hint?: string | ((w: Writer) => string); when?(w: Writer): boolean }

/** What the surroundings (Chrome tab, PDF page, Mac overlay) have to provide. */
export interface Env {
  kind: 'web' | 'sheet' | 'note' | 'mac'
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
  /** Where the page's own printed line lies nearest this point of the window, if it has lines. */
  line?(x: number, y: number): number | null
  /** Choose a picture to put on the page. */
  picture?(): void
  /** Leaves out ink that belongs to something not on show, such as a removed page. */
  shows?(item: Item): boolean
  /** Another site's frame fills the screen. Have it say when the pointer reaches one of these parts of it. */
  watchFor?(frame: Element, parts: Rect[]): void
  /** For a typed note: its paper is dark now, so ink meant for white paper is shown pale. */
  night?(): boolean
}

interface Live { layer: Layer; pen: PenKind; style: PenStyle; pts: number[]; /** When each point arrived. */ at: number[]; ahead: Sample[]; ruled: boolean; pointer: string; flat: boolean; held: number; /** Whether it lies on something dark, and when that was last looked at. Only highlighter needs to know, and at night all ink in a note. */ glow: boolean; judged: number; hub?: Pt; snapped?: Shape | Stroke; fade: boolean }
type Gesture =
  | { kind: 'pen'; live: Live }
  | { kind: 'erase' }
  | { kind: 'shape'; layer: Layer; a: Pt; b: Pt }
  | { kind: 'cover'; layer: Layer; a: Pt; b: Pt }
  | { kind: 'lasso'; layer: Layer; loop: Pt[] }
  | { kind: 'move'; layer: Layer; from: Pt; start: Item[] }
  | { kind: 'scale'; layer: Layer; box: Rect; start: Item[] }
  | { kind: 'laser' }
  | { kind: 'press'; layer: Layer; a: Pt; b: Pt }
  | { kind: 'write'; layer: Layer; a: Pt; b: Pt; tool: 'text' | 'note'; at: Pt }
  | { kind: 'hub' }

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

  private glow = makeHost('glow', TOP - 4)
  private hl = makeHost('highlighter', TOP - 3)
  private ink = makeHost('ink', TOP - 2)
  private liveHost = makeHost('live', TOP - 1)
  readonly ui = makeHost('ui', TOP)
  private surface = document.createElement('div')
  private live = document.createElement('canvas')
  private lctx = this.live.getContext('2d')!
  /** Under the stroke being made with the highlighter: the white that turns dark paper over. */
  private coat = document.createElement('canvas')
  private cctx = this.coat.getContext('2d')!
  private coated = false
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
    if (env.kind === 'sheet' || env.kind === 'note') {
      // On our own pages the title bar (z-index 12) stays above the ink and within reach.
      this.hosts.forEach((h, i) => { h.host.style.zIndex = String([9, 10, 11, 13, 14][i]) })
    }
    for (const h of [this.glow, this.hl, this.ink]) h.root.innerHTML = `<style>${css}</style>`
    this.hl.host.style.mixBlendMode = BLEND.hl; this.glow.host.style.mixBlendMode = BLEND.glow
    this.ui.root.innerHTML = `<style>${css}</style>`
    this.live.style.cssText = this.coat.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;'
    this.liveHost.root.append(this.live); this.glow.root.append(this.coat)
    this.coat.style.display = 'none'
    this.surface.className = 'surface'
    // Inside our own app the tray wears the app's colours.
    if (document.documentElement.dataset.look) this.ui.host.dataset.look = document.documentElement.dataset.look
    // Its woven edges are inherited from the app, or carried along into other people's pages.
    else dressIn({}, this.ui.host)
    this.ui.host.dataset.woven = ''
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
  private emit() { this.listeners.forEach(l => l()); this.stage() }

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
    if (over !== this.over || (over && again)) {
      this.over = over
      if (!over) this.near = false
      this.unstage()
      for (const { host } of this.hosts) {
        if (host.hasAttribute('popover')) { try { host.hidePopover() } catch { /* already down */ } host.removeAttribute('popover') }
        if (over) { host.setAttribute('popover', 'manual'); try { host.showPopover() } catch { host.removeAttribute('popover') } }
      }
    }
    this.stage()
  }
  private keysFrom: Window = window
  /** The video or other site's frame that fills the screen, if one does. */
  private over: Element | null = null

  /** The pointer is on the tray. */
  private near = false
  private glass: HTMLDialogElement | null = null
  /** Where the tray, its menus and the text box live: normally straight in our own root. */
  get holder(): ParentNode & Node { return this.glass ?? this.ui.root }
  /**
   * While a video or another site's frame fills the screen, nothing outside it
   * can be clicked or typed into, except a modal dialog. So the tray and the
   * writing surface go into one: for as long as the pen is out, or the pointer
   * is on the tray. The rest of the time the page has the screen to itself.
   */
  private stage() {
    const { over, bar } = this, want = !!over && bar.shown && (this.mode === 'draw' || this.near)
    if (want && !this.glass) {
      const d = document.createElement('dialog')
      d.className = 'glass'; d.tabIndex = -1; d.setAttribute('aria-label', 'Screen Writer')
      d.addEventListener('cancel', e => e.preventDefault())
      d.append(...[...this.ui.root.children].filter(c => c.localName !== 'style'))
      this.ui.root.append(d); this.glass = d
      // It takes the focus itself, or the browser would give it to the first button on the tray.
      try { d.showModal(); d.focus({ preventScroll: true }); setCovered(over) } catch { this.unstage() }
    } else if (!want) this.unstage()
    if (over?.localName === 'iframe') this.env.watchFor?.(over, this.glass ? [] : bar.zone)
  }
  private unstage() {
    const d = this.glass
    if (!d) return
    this.glass = null; setCovered(null)
    this.ui.root.append(...d.children); d.close(); d.remove()
  }
  /** The frame that fills the screen says the pointer has come to the tray. */
  approach() { if (this.over && !this.near) { this.near = true; this.stage() } }
  private hover = (e: PointerEvent) => {
    if (!this.over) return
    const near = this.bar.open || this.bar.zone.some(r => e.clientX > r.x && e.clientX < r.x + r.w && e.clientY > r.y && e.clientY < r.y + r.h)
    if (near !== this.near) { this.near = near; this.stage() }
  }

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
    on(window, 'pointermove', this.hover, { capture: true, passive: true }); on(window, 'pointerdown', this.hover, { capture: true, passive: true })
    on(window, 'resize', () => { this.bar.layout(); this.relayoutSoon() })
    on(window, 'keydown', this.key, { capture: true })
    on(document, 'fullscreenchange', () => { this.attach(true); this.bar.layout(); this.relayoutSoon(); setTimeout(() => { this.attach(true); this.bar.layout(); this.refresh() }, 300) })
    on(window, 'pagehide', () => void this.flush())
    on(document, 'visibilitychange', () => { if (document.hidden) void this.flush(); else this.relayoutSoon() })
    const ro = new ResizeObserver(() => this.relayoutSoon())
    ro.observe(document.documentElement); if (document.body) ro.observe(document.body)
    this.stops.push(() => ro.disconnect())
    // Catches changes that resize nothing we watch: tabs, accordions, late-loading lists.
    const tick = setInterval(() => { if (document.hidden) return
      this.attach(); this.rehome(); this.relayout(); this.look()
    }, 1000)
    this.stops.push(() => { clearInterval(tick); clearTimeout(this.lookTimer) })
    // Viewers scroll, drag and re-centre their slide in ways that send no event we can hear, so watch the slide itself.
    // This runs only while such ink is on show.
    this.stops.push(() => { cancelAnimationFrame(this.following); this.following = 0 })
    this.stops.push(this.env.watchInk(saved => this.doc.merge(saved?.items ?? [])))
    this.stops.push(this.env.watchPrefs(p => { if (!this.gesture) { this.prefs = mergePrefs(p); this.emit() } }))
  }

  destroy() {
    void this.flush()
    this.unstage()
    for (const f of this.stops) try { f() } catch { /* an update cut us off from it already */ }
    this.stops = []
    if (this.keysFrom !== window) try { this.keysFrom.removeEventListener('keydown', this.key, true) } catch { /* that page has gone */ }
    // With no ink left, a repaint already on its way has nothing to draw.
    this.doc.load([])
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
    if (tool === 'stamp') return this.prefs.stamp.color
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
    else if (t === 'stamp') { p.stamp.color = color; p.stamp.what = 'motif' }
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
    else if (t === 'stamp') this.prefs.stamp.size = clamp(Math.round(size), 24, 600)
    else if (t === 'eraser') this.prefs.eraser.size = clamp(Math.round(size), 6, 120)
    else if (this.style) this.style.size = clamp(Math.round(size * 2) / 2, 1, 80)
    this.setPrefs({}); this.drawLiveSoon()
  }
  get size(): number | null {
    const t = this.prefs.tool
    return t === 'text' ? this.prefs.text.size : t === 'stamp' ? this.prefs.stamp.size : t === 'eraser' ? this.prefs.eraser.size : this.style?.size ?? null
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden
    for (const h of [this.glow, this.hl, this.ink]) h.host.style.display = hidden ? 'none' : ''
    if (!hidden) this.relayoutSoon()
    this.emit()
  }

  showBar(show: boolean) { this.bar.show(show); if (!show) this.setMode('browse'); this.stage() }
  toast(msg: string, action?: { label: string; run(): void }, stay?: number) { this.bar.toast(msg, action, stay); this.stage() }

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
    this.saveTimer = window.setTimeout(() => void this.flush(), 350)
  }
  /** Save now. Resolves once it is on the disk. */
  async flush() {
    clearTimeout(this.saveTimer)
    if (!this.doc.unsaved) return
    const ids = this.doc.dirtyIds
    await this.env.saveInk(this.doc.takeForSave()).catch(err => {
      this.doc.retry(ids)
      this.toast(String((err as Error)?.message ?? err))
    })
  }

  /** Swap to another page's ink without reloading, for sites that change address in place. */
  async reload() {
    void this.flush()
    this.selection.clear(); this.lastAnchor = null; this.fading = []; this.lit.clear(); this.sure = false
    const ink = await this.env.loadInk()
    this.doc.load(ink?.items ?? [])
  }

  /* ---------- slides ---------- */

  /** From the bottom up. */
  private get hosts() { return [this.glow, this.hl, this.ink, this.liveHost, this.ui] }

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
    for (const l of this.layers.values()) l.measure()
    this.look(false)
    for (const l of this.layers.values()) if (!l.sync()) l.redraw()
    this.editor?.place(); this.drawLiveSoon(); this.emit()
  }

  /** Keep the writing surface clear of our own bars at the top and left. */
  inset(top: number, left: number) { this.surface.style.top = `${top}px`; this.surface.style.left = `${left}px` }

  /* ---------- layers ---------- */

  layer(key: LayerKey, el: Element | null = elementFor(key)): Layer | null {
    let l = this.layers.get(key)
    const inside = key !== 'page' && key !== 'screen'
    if (l && inside && !l.el?.isConnected) { this.drop(l); l = undefined }
    if (l) return l
    if (inside && !el) return null
    // A box inside a box is carried by the outer one.
    let parent: Layer | null = null
    if (key.startsWith('in:')) {
      const around = homesOf(el).find(h => h.el !== el || h.how === 'on')
      if (around) parent = this.layer(`${around.how}:${pathTo(around.el)}`, around.el)
    }
    l = new Layer(key, inside ? el : null, parent, { ink: this.ink.root, hl: this.hl.root, glow: this.glow.root }, this.sight, id => this.flip(id), this.scrolledNow)
    this.layers.set(key, l)
    return l
  }
  /** Forget a layer whose box has gone from the page, and any that sat inside it. */
  private drop(l: Layer) {
    this.layers.delete(l.key)
    for (const c of [...this.layers.values()]) if (c.parent === l) this.drop(c)
    l.destroy()
  }

  private following = 0
  private follow = () => {
    this.following = 0
    let any = false
    for (const l of this.layers.values()) if (l.restless) {
      any = true
      if (l.measure()) { if (!l.sync()) l.redraw(); this.editor?.place(); this.drawLiveSoon() }
      else if (l.how === 'on') l.place()
    }
    if (any) this.following = requestAnimationFrame(this.follow)
  }

  private spread() {
    void loadPictures(this.doc.items).then(fresh => { if (fresh) this.refresh() })
    const by = new Map<LayerKey, Item[]>()
    for (const i of this.doc.items) { if (!this.visible(i)) continue; const a = by.get(i.layer); if (a) a.push(i); else by.set(i.layer, [i]) }
    for (const l of this.layers.values()) if (!by.has(l.key)) l.items = []
    for (const [key, items] of by) { const l = this.layer(key); if (l) l.items = items }
    this.bars.look([...this.layers.values()], this.surface)
    if (!this.following && [...this.layers.values()].some(l => l.restless)) this.following = requestAnimationFrame(this.follow)
  }

  private changed(step: { del: Item[]; add: Item[] }) {
    this.spread()
    // The common case, one new stroke on top, needs no repaint of everything else.
    const one = step.add.length === 1 && !step.del.length ? step.add[0] : null
    if (one && one.type !== 'cover' && this.visible(one) && one.z >= this.doc.topZ) {
      const l = this.layers.get(one.layer)
      const moved = l?.measure()
      // Highlighter over pale ink on a dark slide changes that ink, so then everything is painted again.
      if (l && !l.sync()) { if (moved || (isMarker(one) && this.sight.lit(one))) l.redraw(); else l.draw(one) }
    } else {
      for (const l of this.layers.values()) l.measure()
      this.look(false)
      for (const l of this.layers.values()) if (!l.sync()) l.redraw()
    }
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
    this.editor?.place(); this.drawLiveSoon()
  }
  private bars = new Bars()
  private scrolledNow = () => this.scrolled()
  private scrolled = (e?: Event) => {
    const box = e?.target instanceof Element ? e.target : null
    this.look(true, true)
    for (const l of this.layers.values()) {
      // Ink that isn't carried by this box but is glued to something in it has to be moved by hand.
      const stuck = box && l.el !== box && !(l.el && box.contains(l.el)) && l.items.some(i => { const t = i.anchor && thingOf(i.anchor); return t && t !== box && box.contains(t) })
      if (!l.sync() && stuck && l.measure()) l.redraw()
    }
    this.bars.cut([...this.layers.values()])
    this.editor?.place(); this.drawLiveSoon()
  }

  /** Look at the page itself, as if our input surface weren't there. */
  private under<T>(f: () => T): T {
    this.surface.style.pointerEvents = 'none'
    try { return f() } finally { this.surface.style.pointerEvents = '' }
  }

  /* ---------- highlighter on dark and light ---------- */

  /** Whether each highlighter stroke seen so far lies on something dark just now, and at night in a note, all other ink. */
  private lit = new Map<string, boolean>()
  private get night() { return !!this.env.night?.() }
  /**
   * Whether every stroke that was made on something dark, and has been seen
   * since, still lies on something dark. Then one not seen yet surely does too.
   * Any other is taken to be on light paper until it is seen: a highlight that
   * shows a moment late is better than a black bar.
   */
  private sure = false
  private readonly sight: Sight = {
    lit: i => this.lit.get(i.id) ?? (!isMarker(i) || ((!!i.glow || this.night) && this.sure)),
    night: () => this.night,
  }
  /** The paper itself has changed, as when night falls. */
  relight() { this.lit.clear(); this.sure = false; this.refresh() }

  private onDark(l: Layer, i: Item | number[], t: Tf = STILL): boolean | null {
    const o = l.origin(), b = Array.isArray(i) || isMarker(i) ? null : bounds(i), pts = Array.isArray(i) ? i : isMarker(i) ? i.pts : [b!.x + b!.w / 2, b!.y + b!.h / 2, 0]
    return this.under(() => mostly(pts, (px, py) => {
      const x = px * t.s + t.dx + o.x, y = py * t.s + t.dy + o.y
      return x < 0 || y < 0 || x >= innerWidth || y >= innerHeight ? null : darkAt(x, y)
    }))
  }

  private lookTimer = 0
  private retries = 0
  private from = 0
  /** What lies beneath has just changed, such as a slide being turned. */
  glance() { clearTimeout(this.lookTimer); this.lookTimer = 0; this.retries = 0; this.lookSoon(20) }
  private lookSoon(ms = 110) { if (!this.lookTimer) this.lookTimer = window.setTimeout(() => { this.lookTimer = 0; this.look() }, ms) }
  /**
   * See what the highlighter in view lies on. Paper that is light must never be
   * turned over, or it shows a black bar, and what is beneath can change:
   * slides load late, sites have a day and a night, videos move on.
   */
  private look(repaint = true, onlyNew = false) {
    if (this.gesture || document.hidden) return
    const seen: [Layer, Item, Tf][] = [], { night } = this
    for (const l of this.layers.values()) {
      const o = l.origin()
      for (const i of l.items) {
        if (!isMarker(i) && !(night && isWriting(i))) continue
        const b = l.box(i), x = b.x + o.x, y = b.y + o.y
        if (x < innerWidth && y < innerHeight && x + b.w > 0 && y + b.h > 0) seen.push([l, i, l.tf(i)])
      }
    }
    // Everything new, and a few of the rest in turn, so a page full of highlighter costs no more than a page with a little.
    const fresh = seen.filter(([, i]) => !this.lit.has(i.id)), changed = new Set<Layer>(), before = this.sure
    if (onlyNew && !fresh.length) return
    const known = onlyNew ? [] : seen.filter(([, i]) => this.lit.has(i.id)), some = known.length > 8 ? Array.from({ length: 8 }, (_, k) => known[(this.from + k) % known.length]) : known
    if (!onlyNew) this.from += 8
    for (const [l, i, t] of [...fresh, ...some]) {
      const is = this.onDark(l, i, t)
      if (is === null) continue
      if (is !== this.sight.lit(i)) changed.add(l)
      this.lit.set(i.id, is)
    }
    const met = this.doc.items.filter(i => this.lit.has(i.id) && isMarker(i) && (i.glow || night))
    this.sure = met.length > 0 && met.every(i => this.lit.get(i.id))
    if (this.sure !== before) for (const l of this.layers.values()) if (l.items.some(i => isMarker(i) && !this.lit.has(i.id))) changed.add(l)
    if (repaint) for (const l of changed) l.redraw()
    // A slide that should be dark and isn't is probably still being drawn.
    if (seen.some(([, i]) => isMarker(i) && i.glow && this.lit.get(i.id) === false)) { if (this.retries++ < 30) this.lookSoon(150) } else this.retries = 0
  }

  /** After something is moved: is it on something dark now? */
  private rejudge(items: Item[]) {
    const fresh: Item[] = []
    for (const i of items) {
      const l = (isMarker(i) || this.night) && this.layers.get(i.layer)
      if (!l) continue
      const is = this.onDark(l, i, l.tf(i))
      if (is === null) continue
      this.lit.set(i.id, is)
      if (isMarker(i) && is !== !!i.glow) { const { glow: _, ...rest } = i; fresh.push(is ? { ...rest, glow: true } : rest) }
    }
    if (fresh.length) this.doc.amend(fresh)
    this.refresh()
  }

  private get glassy() { return this.prefs.pinned || this.env.kind === 'mac' }

  /** The layer to draw on while a stroke is under way. Where it finally belongs is decided when it is finished. */
  private layerAt(x: number, y: number): Layer {
    if (this.glassy) return this.layer('screen')!
    if (this.env.kind === 'note') return this.layer('page')!
    const { home } = this.under(() => chooseHome(x, y, r => (x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h ? 1 : 0)))
    return (home && this.layer(`${home.how}:${pathTo(home.el)}`, home.el)) ?? this.layer('page')!
  }

  /**
   * Put finished ink where it belongs. `box` is its size and place on `from`,
   * the layer it was drawn on. Returns what to store with it, and how far to
   * shift it if it ends up somewhere else.
   */
  private settle(from: Layer, box: Rect): { layer: LayerKey; anchor?: Anchor; dx: number; dy: number } {
    if (this.glassy) return { layer: 'screen', dx: 0, dy: 0 }
    const o = from.origin(), win: Rect = { x: o.x + box.x, y: o.y + box.y, w: box.w, h: box.h }
    const fat: Rect = { x: win.x - 2, y: win.y - 2, w: win.w + 4, h: win.h + 4 }
    const share = (r: Rect) => { const m = meet(fat, r); return (m.w * m.h) / (fat.w * fat.h) }
    // Letters of one word must move as one, so writing close in time and place shares its home and anchor.
    const last = this.lastAnchor, now = performance.now(), near = 90, was = last && this.layers.get(last.layer)
    if (last && was && now - last.t < 5000) {
      const p = was.origin(), here: Rect = { ...win, x: win.x - p.x, y: win.y - p.y }
      if (here.x < last.box.x + last.box.w + near && here.x + here.w > last.box.x - near &&
        here.y < last.box.y + last.box.h + near / 2 && here.y + here.h > last.box.y - near / 2 &&
        (was.how !== 'in' || share(viewOf(was.el!)) >= 0.6)) {
        last.t = now; last.box = union(last.box, here)
        return { layer: last.layer, anchor: last.a, dx: o.x - p.x, dy: o.y - p.y }
      }
    }
    // An underline belongs to the words above its start; anything else to what is behind its middle.
    const flat = win.w > 40 && win.h < win.w / 4
    const x = clamp(win.x + (flat ? Math.min(14, win.w / 2) : win.w / 2), 1, innerWidth - 2)
    const y = clamp(win.y + (flat ? win.h / 2 - 4 : win.h / 2), 1, innerHeight - 2)
    return this.under(() => {
      const { home, around } = this.env.kind === 'note' ? { home: null, around: null } : chooseHome(x, y, share)
      const to = (home && this.layer(`${home.how}:${pathTo(home.el)}`, home.el)) ?? this.layer('page')!, p = to.origin()
      const a = makeAnchor(x, y, p, this.slide !== null, around)
      if (a && !around) {
        const el = thingOf(a), seen = el && windowOf(el, false, to.el)
        if (seen && share(seen) >= 0.92) a.within = true
      }
      this.lastAnchor = { a, box: { ...win, x: win.x - p.x, y: win.y - p.y }, t: now, layer: to.key }
      return { layer: to.key, anchor: a, dx: o.x - p.x, dy: o.y - p.y }
    })
  }

  /** Finish a new item drawn on `from`: give it a place in the pile, and a home. */
  private home<T extends Item>(from: Layer, item: T, box: Rect = bounds(item)): T {
    const { layer, anchor, dx, dy } = this.settle(from, box)
    const at = dx || dy ? transform(item, p => ({ x: p.x + dx, y: p.y + dy }), 1) : item
    const made = { ...at, id: uid(), z: this.doc.topZ + 1, layer, anchor }
    if (!anchor) delete made.anchor
    return this.slide === null ? made : { ...made, slide: this.prefs.pinned ? 0 : this.slide }
  }

  /** Ink saved by an older version, or dragged elsewhere, may sit in the wrong place. Move it to the box its words are in. */
  private placed = new Set<string>()
  private rehome() {
    if (this.env.kind !== 'web' || !this.doc.items.length) return
    const moves: Item[] = []
    for (const i of this.doc.items) {
      if (this.placed.has(i.id) || i.layer !== 'page' || !i.anchor || i.anchor.h !== undefined || !this.visible(i)) continue
      const l = this.layers.get('page'), el = l && thingOf(i.anchor)
      if (el) this.placed.add(i.id)
      const box = el && homesOf(above(el))[0]
      if (!l || !box || box.how !== 'in' || box.el === el) continue
      l.measure()
      const o = l.origin(), b = l.box(i), v = viewOf(box.el), x = o.x + b.x
      // Only when it fits across the box; otherwise it was meant to spill out.
      if (x < v.x - 4 || x + b.w > v.x + v.w + 4 || i.type === 'cover') continue
      const to = this.layer(`in:${pathTo(box.el)}`, box.el)
      if (!to) continue
      const p = to.origin(), t = l.tf(i), a = i.anchor
      const go = (q: Pt) => ({ x: q.x * t.s + t.dx + o.x - p.x, y: q.y * t.s + t.dy + o.y - p.y })
      moves.push({ ...transform(i, go, t.s), layer: to.key, anchor: { ...a, ...go(a) } })
    }
    if (moves.length) { this.doc.amend(moves); this.spread() }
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
    } else if (this.mirrored && this.onHub(e.clientX, e.clientY)) { this.gesture = { kind: 'hub' }
    } else {
      const layer = this.layerAt(e.clientX, e.clientY), p = this.at(e, layer)
      if (isPen(tool) || tool === 'fade') {
        const pen = isPen(tool) ? tool : this.prefs.pen === 'marker' ? 'fountain' : this.prefs.pen
        const live: Live = {
          layer, pen, style: { ...this.prefs.pens[pen] }, pts: [p.x, p.y, this.pressure(e)], at: [e.timeStamp], ahead: [], ruled: false,
          pointer: e.pointerType, flat: true, held: 0, fade: tool === 'fade', judged: e.timeStamp,
          glow: (pen === 'marker' || this.night) && this.under(() => darkAt(e.clientX, e.clientY)),
        }
        if (this.mirrored) { const h = this.hubFor(e.clientX, e.clientY), o = layer.origin(); live.hub = { x: h.x - o.x, y: h.y - o.y } }
        if (pen === 'marker' && !live.fade) this.liveHost.host.style.mixBlendMode = BLEND.hl
        this.gesture = { kind: 'pen', live }
      } else if (tool === 'shape' || tool === 'cover') this.gesture = { kind: tool, layer, a: p, b: p }
      else if (tool === 'select') this.beginSelect(e, layer)
      else if (tool === 'stamp') this.gesture = { kind: 'press', layer, a: p, b: p }
      else if (tool === 'text' || tool === 'note') this.gesture = { kind: 'write', layer, a: p, b: p, tool, at: { x: e.clientX, y: e.clientY } }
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
      if (g.kind === 'pen') {
        this.extend(g.live, all, e.shiftKey); this.foresee(g.live, e)
        // A stroke may start on a white figure and run on over black.
        if (g.live.pen === 'marker' && e.timeStamp - g.live.judged > 120) { g.live.judged = e.timeStamp; g.live.glow = this.onDark(g.live.layer, g.live.pts) ?? g.live.glow }
      }
      else if (g.kind === 'erase') for (const s of all) this.eraseAt(s.clientX, s.clientY)
      else if (g.kind === 'laser') { const t = performance.now(); for (const s of all) this.laser.push({ x: s.clientX, y: s.clientY, t }) }
      else {
        const p = g.kind === 'hub' ? { x: 0, y: 0 } : this.at(e, g.layer)
        if (g.kind === 'hub') { const r = this.sheetAt(e.clientX, e.clientY); this.hub = { x: clamp((e.clientX - r.x) / r.w, 0.02, 0.98), y: clamp((e.clientY - r.y) / r.h, 0.02, 0.98) } }
        else if (g.kind === 'press' || g.kind === 'write') g.b = p
        else if (g.kind === 'shape' || g.kind === 'cover') g.b = e.shiftKey ? this.constrain(g.a, p) : p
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
      l.pts = [a.x, a.y, 0.5, b.x, b.y, 0.5]; l.at = [0, 1]; l.ruled = true
      return
    }
    l.ruled = false
    for (const s of all) {
      const x = s.clientX - o.x, y = s.clientY - o.y, n = l.pts.length, pr = this.pressure(s)
      if (dist(x, y, l.pts[n - 3], l.pts[n - 2]) < 0.4) continue
      if (Math.abs(pr - l.pts[2]) > 0.01) l.flat = false
      l.pts.push(round(x), round(y), Math.round(pr * 100) / 100); l.at.push(s.timeStamp)
      // Holding still at the end of a stroke tidies it into a shape.
      clearTimeout(l.held)
      if (this.prefs.snapShapes) l.held = window.setTimeout(() => this.snap(l), HOLD_MS)
    }
  }

  /** Where the browser expects the pen to be by the time this is on the glass. Drawn, but never kept. */
  private foresee(l: Live, e: PointerEvent) {
    const o = l.layer.origin()
    l.ahead = l.ruled ? [] : (e.getPredictedEvents?.() ?? []).slice(0, 3).map(p => ({ x: p.clientX - o.x, y: p.clientY - o.y, p: this.pressure(p), t: p.timeStamp }))
  }

  private snap(l: Live) {
    const g = recognise(l.pts)
    if (!g || this.gesture?.kind !== 'pen' || this.gesture.live !== l || (l.hub && g.kind !== 'line')) return
    const base = { id: '', z: 0, layer: l.layer.key, color: l.style.color, size: l.style.size, alpha: l.style.alpha }
    if (l.pen === 'marker') {
      if (g.kind !== 'line') return
      l.snapped = { ...base, type: 'stroke', pen: 'marker', pts: [g.a.x, g.a.y, 0.5, g.b.x, g.b.y, 0.5], sim: false, smooth: 0, made: 1 }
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
    else if (g.kind === 'move' || g.kind === 'scale') { this.resettle(g.start); this.doc.end(); this.rejudge(this.selected()) }
    else if (g.kind === 'erase') this.doc.end()
    else if (g.kind === 'lasso') this.closeLasso(g)
    else if (g.kind === 'press') { const made = this.pressed(g); this.doc.change([], [this.home(g.layer, made)]) }
    else if (g.kind === 'write') this.write(g.tool, g.layer, g.a, g.at, Math.abs(g.b.x - g.a.x))
    else if (g.kind === 'shape' || g.kind === 'cover') {
      const { a, b, layer } = g
      const box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
      if (Math.max(box.w, box.h) < 5) {
        if (g.kind === 'cover') { const c = this.hit(e.clientX, e.clientY, 2); if (c?.type === 'cover') this.flip(c.id) }
      } else if (g.kind === 'cover') {
        this.doc.change([], [this.home<Cover>(layer, { id: '', z: 0, layer: layer.key, color: '#c9d6e8', type: 'cover', at: { x: box.x, y: box.y }, w: Math.max(16, box.w), h: Math.max(16, box.h), open: false })])
      } else {
        const { kind, size, alpha, fill, color } = this.prefs.shape
        this.doc.change([], [this.home<Shape>(layer, { id: '', z: 0, layer: layer.key, color, type: 'shape', kind, size, alpha, fill, a, b })])
      }
    }
    this.liveHost.host.style.mixBlendMode = ''
    this.drawLiveSoon()
  }

  /** How fast this hand usually writes, in pixels a millisecond. Learnt as it goes, so quick and careful writers both get lively lines. */
  private pace = 0.5
  private liveStroke(l: Live, done = false): Stroke {
    // A pad whose driver sends no pressure reports one constant value.
    const sim = l.pen !== 'marker' && l.flat
    let pts: number[]
    if (l.ruled) pts = l.pts.map((v, i) => (i % 3 === 2 ? 0.5 : v))
    else {
      const raw: Sample[] = l.at.map((t, i) => ({ x: l.pts[i * 3], y: l.pts[i * 3 + 1], p: l.pts[i * 3 + 2], t }))
      if (!done) raw.push(...l.ahead)
      pts = shape(raw, { pen: l.pen, size: l.style.size, smooth: this.prefs.smooth, sim, pace: this.pace }, !done)
      if (done && raw.length > 8) {
        let far = 0
        for (let i = 1; i < raw.length; i++) far += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y)
        const took = raw[raw.length - 1].t - raw[0].t
        if (far > 24 && took > 30) this.pace = clamp(this.pace * 0.92 + (far / took) * 0.08, 0.12, 2.5)
      }
    }
    return { id: '', z: 0, layer: l.layer.key, type: 'stroke', pen: l.pen, ...l.style, pts, sim: false, smooth: 0, made: 1 }
  }

  private commitPen(l: Live) {
    clearTimeout(l.held)
    let s = l.snapped ?? this.liveStroke(l, true)
    if (isMarker(s) && !l.fade) { l.glow = this.onDark(l.layer, s.pts) ?? l.glow; if (l.glow) s = { ...s, glow: true } }
    if (l.fade) { if (s.type === 'stroke') this.fading.push({ layer: l.layer, item: s, t: performance.now() }); return }
    const first = this.home(l.layer, s)
    if (isMarker(first) || this.night) this.lit.set(first.id, l.glow)
    if (!l.hub) { this.doc.change([], [first]); this.neatSoon(first); return }
    // Repeats share the first one's place, so the whole figure moves as one.
    const to = this.layer(first.layer) ?? l.layer, o = l.layer.origin(), p = to.origin(), hub = { x: l.hub.x + o.x - p.x, y: l.hub.y + o.y - p.y }
    this.doc.change([], this.turns(hub).map((f, i) => (i ? { ...transform(first, f, 1), id: uid(), z: first.z + i } : first)))
  }

  /* ---------- neatening ---------- */

  private fresh: string[] = []
  private neatTimer = 0
  private static writes(i: Item): i is Stroke { return i.type === 'stroke' && i.pen !== 'marker' }

  /** Once a word is finished, tidy it to match the writing around it. */
  private neatSoon(i: Item) {
    clearTimeout(this.neatTimer)
    if (!this.prefs.neat || !Writer.writes(i)) return
    this.fresh.push(i.id)
    this.neatTimer = window.setTimeout(() => {
      if (this.gesture) return this.neatSoon(i)
      const mine = this.fresh.map(id => this.doc.get(id)).filter((x): x is Stroke => !!x && Writer.writes(x))
      this.fresh = []
      if (!mine.length) return
      const { layer } = mine[0], path = mine[0].anchor?.path, near = this.doc.items.filter((x): x is Stroke => Writer.writes(x) && x.layer === layer && x.anchor?.path === path && !mine.includes(x)).slice(-40)
      this.neaten([...near, ...mine], this.prefs.neat, new Set(mine), true)
    }, 900)
  }

  /** Neaten what is selected, or everything on show. */
  neatenNow(amount = 0.75) {
    const all = (this.selection.size ? this.selected() : this.doc.items.filter(i => this.visible(i))).filter(Writer.writes)
    if (!all.length) return this.toast('There is no handwriting here to neaten.')
    const groups = new Map<string, Stroke[]>()
    for (const i of all) { const k = `${i.layer}|${i.anchor?.path.startsWith('[data-') ? i.anchor.path : ''}`, g = groups.get(k); if (g) g.push(i); else groups.set(k, [i]) }
    this.doc.begin()
    for (const g of groups.values()) this.neaten(g, amount, new Set(g))
    this.doc.end()
    this.toast('Neatened.', { label: 'Undo', run: () => this.doc.undo() })
  }

  private neaten(group: Stroke[], amount: number, change: Set<Stroke>, still = false) {
    const l = this.layers.get(group[0].layer)
    if (!l) return
    l.measure()
    // Worked out in the layer's own space, so writing done at different zooms is compared fairly.
    const o = l.origin(), ts = group.map(i => l.tf(i)), first = l.box(group[0])
    const flat = group.map((i, n) => ({ made: i.made, pts: i.pts.map((v, j) => (j % 3 === 0 ? v * ts[n].s + ts[n].dx : j % 3 === 1 ? v * ts[n].s + ts[n].dy : v)) }))
    const line = this.env.line && ((y: number) => { const at = this.env.line!(o.x + first.x + first.w / 2, o.y + y); return at === null ? null : at - o.y })
    const done = tidy(flat, amount, { line, still }), del: Item[] = [], add: Item[] = []
    group.forEach((i, n) => {
      if (!change.has(i) || !this.doc.has(i.id)) return
      const t = ts[n], pts = done[n].map((v, j) => (j % 3 === 2 ? v : Math.round(((v - (j % 3 ? t.dy : t.dx)) / t.s) * 100) / 100))
      if (pts.every((v, j) => Math.abs(v - i.pts[j]) < 0.05)) return
      del.push(i); add.push({ ...i, pts })
    })
    if (add.length) this.doc.change(del, add)
  }

  /* ---------- muggu: strokes repeated around a centre ---------- */

  /** The centre, as a fraction of the page, so every page has it in the same spot. */
  private hub: Pt = { x: 0.5, y: 0.5 }
  private get mirrored() { return this.prefs.mirror > 0 && isPen(this.prefs.tool) && this.prefs.tool !== 'marker' }
  private sheetAt(x: number, y: number): Rect {
    const el = this.env.kind === 'sheet' ? this.under(() => document.elementFromPoint(x, y)?.closest('[data-sheet]')) : null
    const r = el?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : { x: 0, y: 0, w: innerWidth, h: innerHeight }
  }
  private hubFor(x: number, y: number): Pt { const r = this.sheetAt(x, y); return { x: r.x + r.w * this.hub.x, y: r.y + r.h * this.hub.y } }
  private onHub(x: number, y: number) { const h = this.hubFor(x, y); return dist(x, y, h.x, h.y) < 13 }
  /** Every place a point is repeated: turned round the centre, and each turn reflected. The first is where it was drawn. */
  private turns(hub: Pt): ((p: Pt) => Pt)[] {
    const spokes = this.prefs.mirror / 2
    return Array.from({ length: spokes * 2 }, (_, i) => {
      const a = ((i >> 1) / spokes) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), flip = i % 2 ? -1 : 1
      return p => { const x = (p.x - hub.x) * flip, y = p.y - hub.y; return { x: hub.x + x * c - y * s, y: hub.y + x * s + y * c } }
    })
  }

  /* ---------- stamps, borders and pictures ---------- */

  private pressed(g: { layer: Layer; a: Pt; b: Pt }): Stamp | Tape {
    const s = this.prefs.stamp, base = { id: '', z: 0, layer: g.layer.key }, far = dist(g.a.x, g.a.y, g.b.x, g.b.y)
    if (s.what === 'motif') return { ...base, type: 'stamp', color: s.color, motif: s.motif, at: g.a, size: far > 14 ? far * 2 : s.size }
    // A tap lays a short strip; dragging pulls it out to any length. It settles level when nearly so.
    const deep = Math.max(16, s.size * 0.42), b = far > 14 ? { ...g.b } : { x: g.a.x + deep * 5, y: g.a.y }
    if (Math.abs(b.y - g.a.y) < Math.abs(b.x - g.a.x) * 0.06) b.y = g.a.y
    if (Math.abs(b.x - g.a.x) < Math.abs(b.y - g.a.y) * 0.06) b.x = g.a.x
    return { ...base, type: 'tape', color: s.color, border: s.border, way: s.way, a: g.a, b, size: deep }
  }

  /** The next stroke finds its own place, even if it lands close to the last one. */
  startAfresh() { this.lastAnchor = null }

  /** Put a picture on the page in view, ready to be moved. */
  addPicture(src: string, w: number, h: number, at: Pt = { x: innerWidth / 2, y: innerHeight / 2 }) {
    const r = this.sheetAt(at.x, at.y), k = Math.min(1, (r.w * 0.55) / w, (Math.min(r.h, innerHeight) * 0.55) / h), layer = this.layerAt(at.x, at.y), o = layer.origin()
    this.lastAnchor = null
    const it = this.home<Item>(layer, { id: '', z: 0, layer: layer.key, color: '#000000', type: 'image', src, w: w * k, h: h * k, at: { x: at.x - o.x - (w * k) / 2, y: at.y - o.y - (h * k) / 2 } })
    this.lastAnchor = null
    this.doc.change([], [it])
    this.setTool('select'); this.selection.add(it.id); this.drawLiveSoon(); this.emit()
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
    if (!l || !l.items.includes(item) || !l.reaches(x, y)) return null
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
        for (const pts of left) { const id = uid(), lit = this.lit.get(it.id); if (lit !== undefined) this.lit.set(id, lit); add.push({ ...it, id, pts: pts.map(v => Math.round(v * 100) / 100), cut: true }) }
      } else del.push(it)
    }
    this.doc.change(del, add)
  }

  selected(): Item[] { return this.doc.items.filter(i => this.selection.has(i.id)) }
  private selectionBox(): { layer: Layer; box: Rect } | null {
    // Measured on the first item's layer; the others may scroll with something else.
    let box: Rect | null = null, layer: Layer | undefined, o: Pt = { x: 0, y: 0 }
    for (const i of this.selected()) {
      const l = this.layers.get(i.layer)
      if (!l) continue
      if (!layer) { layer = l; o = l.origin() }
      const p = l.origin(), b = l.box(i)
      box = union(box, { ...b, x: b.x + p.x - o.x, y: b.y + p.y - o.y })
    }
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
    const o = g.layer.origin()
    for (const l of this.layers.values()) {
      const q = l.origin(), sx = q.x - o.x, sy = q.y - o.y
      for (const it of l.items) {
        const t = l.tf(it), pts = samples(it)
        const inside = pts.filter(p => { const x = p.x * t.s + t.dx, y = p.y * t.s + t.dy; return l.reaches(q.x + x, q.y + y) && inPolygon(x + sx, y + sy, g.loop) }).length
        if (inside > pts.length * 0.6) this.selection.add(it.id)
      }
    }
    this.emit()
  }

  /** How an item's own numbers relate to `layer`, which may not be the one it is on. */
  private tfOn(i: Item, layer: Layer) {
    const l = this.layers.get(i.layer) ?? layer, t = l.tf(i)
    if (l === layer) return t
    const p = l.origin(), o = layer.origin()
    return { s: t.s, dx: t.dx + p.x - o.x, dy: t.dy + p.y - o.y }
  }
  private dragBy(start: Item[], dx: number, dy: number, scale: number, layer: Layer) {
    this.replace(start, i => { const s = this.tfOn(i, layer).s; return transform(i, p => ({ x: p.x + dx / s, y: p.y + dy / s }), scale) })
  }
  private dragScale(g: { layer: Layer; box: Rect; start: Item[] }, p: Pt) {
    const k = clamp(Math.max((p.x - 8 - g.box.x) / g.box.w, (p.y - 8 - g.box.y) / g.box.h), 0.1, 10)
    this.replace(g.start, i => {
      const t = this.tfOn(i, g.layer), ox = (g.box.x - t.dx) / t.s, oy = (g.box.y - t.dy) / t.s
      return transform(i, q => ({ x: ox + (q.x - ox) * k, y: oy + (q.y - oy) * k }), k)
    })
  }
  private replace(start: Item[], f: (i: Item) => Item) {
    const now = start.map(i => this.doc.get(i.id)).filter(i => !!i)
    this.doc.change(now, start.map(f))
  }

  /** Things that were dragged belong to wherever they were let go, all of them together. */
  private resettle(start: Item[]) {
    const now = start.map(i => this.doc.get(i.id)).filter(i => !!i)
    if (this.glassy || !now.length || now.every(i => start.includes(i))) return
    const sel = this.selected().length ? this.selectionBox() : null
    if (!sel) return
    this.lastAnchor = null
    const { layer, anchor, dx, dy } = this.settle(sel.layer, sel.box)
    this.lastAnchor = null
    this.doc.change(now, now.map(i => {
      const t = this.tfOn(i, sel.layer)
      const made = { ...transform(i, p => ({ x: p.x * t.s + t.dx + dx, y: p.y * t.s + t.dy + dy }), t.s), layer, anchor }
      if (!anchor) delete made.anchor
      return made
    }))
  }

  deleteSelection() { const s = this.selected(); this.selection.clear(); this.doc.change(s, []) }
  /** Whether any of what is selected is handwriting. */
  get canNeaten() { return this.selected().some(Writer.writes) }
  /** Lift the selection above everything else, or push it beneath. */
  restack(up: boolean) {
    const s = this.selected().sort((a, b) => a.z - b.z), low = Math.min(...this.doc.items.map(i => i.z))
    const next = s.map((i, n) => ({ ...i, z: up ? this.doc.topZ + 1 + n : low - s.length + n }))
    this.doc.change(s, next); this.selection = new Set(next.map(i => i.id))
  }
  duplicateSelection() {
    const copies = this.selected().map((i, n) => ({ ...transform(i, p => ({ x: p.x + 18, y: p.y + 18 }), 1), id: uid(), z: this.doc.topZ + 1 + n }))
    this.selection = new Set(copies.map(c => c.id))
    this.doc.change([], copies)
  }

  /* ---------- text and notes ---------- */

  /** `wide` is how far the pen was dragged, to choose where lines wrap. */
  private write(kind: 'text' | 'note', layer: Layer, p: Pt, at: Pt, wide: number) {
    const it = this.hit(at.x, at.y, 2)
    if (it && it.type === kind) { if (it.type !== 'text' || !this.tick(it, at)) this.edit(it) }
    else {
      const base = { id: '', z: 0, layer: layer.key }
      this.edit(kind === 'text'
        ? { ...base, type: 'text', color: this.prefs.text.color, at: { x: p.x, y: p.y - this.prefs.text.size * 0.7 }, text: '', size: this.prefs.text.size, font: this.prefs.text.font,
          ...(this.prefs.text.bold && { bold: true as const }), ...(wide > 60 ? { w: wide } : this.env.kind === 'sheet' && { w: this.lineRoom(at) }) }
        : { ...base, type: 'note', color: this.prefs.note.color, at: p, w: 210, text: '' })
    }
  }
  /** On our own pages, typing runs to the page's right margin and wraps there. */
  private lineRoom(at: Pt) { const r = this.sheetAt(at.x, at.y); return Math.max(90, r.x + r.w * 0.95 - at.x) }
  /** Tick or untick a box on a list, if that is what was pressed. */
  private tick(it: TextItem, at: Pt): boolean {
    const p = this.local(it, at.x, at.y)
    if (!p || p.x > it.at.x + it.size * 1.2) return false
    const line = layText(it).find(l => l.mark && l.mark !== 'dot' && p.y > it.at.y + l.y && p.y < it.at.y + l.y + l.h)
    if (!line) return false
    const rows = it.text.split('\n')
    rows[line.row] = rows[line.row].replace(/\[( |x|X)?\]/, m => (/x/i.test(m) ? '[ ]' : '[x]'))
    this.doc.change([it], [{ ...it, text: rows.join('\n') }])
    return true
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
    if (item.type === 'text' && item.w) el.classList.add('wraps')
    el.value = item.text; el.rows = 1; el.spellcheck = false
    el.setAttribute('aria-label', item.type === 'text' ? 'Text' : 'Note')
    el.placeholder = item.type === 'text' ? 'Type here' : 'Write a note'
    const place = () => {
      const o = layer.origin(), t = isNew ? { s: 1, dx: 0, dy: 0 } : layer.tf(item), size = item.type === 'text' ? item.size : NOTE_FONT
      Object.assign(el.style, {
        left: `${o.x + item.at.x * t.s + t.dx}px`, top: `${o.y + item.at.y * t.s + t.dy}px`,
        font: item.type === 'text' ? textFont({ ...item, size: size * t.s }) : `500 ${size * t.s}px ${FONTS.sans}`,
        lineHeight: String(LINE), color: item.type === 'text' ? (this.night ? atNight(item) : item).color : luminance(item.color) > 0.45 ? '#17213a' : '#fff',
        background: item.type === 'note' ? item.color : '', width: item.w ? `${item.w * t.s}px` : '',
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
        this.lastAnchor = null
        this.doc.change([], [this.home(layer, made)])
      } else if (!text) this.doc.change([item], [])
      else if (text !== item.text) this.doc.change([item], [{ ...item, text }])
    }
    el.addEventListener('input', place)
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || item.type !== 'text') return
      // Carry a list on to the next line, and end it on an empty one.
      const from = el.value.lastIndexOf('\n', el.selectionStart - 1) + 1, line = el.value.slice(from, el.selectionStart), m = line.match(/^(\s*)(-|•|\*|\[[ xX]?\])(\s+)/)
      if (!m) return
      e.preventDefault()
      if (line.length === m[0].length) el.setRangeText('', from, el.selectionStart, 'end')
      else el.setRangeText(`\n${m[1]}${m[2].startsWith('[') ? '[ ]' : m[2]}${m[3]}`, el.selectionStart, el.selectionEnd, 'end')
      place()
    })
    el.addEventListener('blur', done)
    for (const t of ['keydown', 'keyup', 'keypress'] as const) el.addEventListener(t, ev => {
      ev.stopPropagation()
      if (t === 'keydown' && (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)))) { ev.preventDefault(); done() }
    })
    this.holder.append(el)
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

  /** The part of the window the live sheet covers. */
  private field: Rect = { x: 0, y: 0, w: 0, h: 0 }
  /**
   * All of the window, except for the highlighter: that has to be blended with
   * the page on every frame, so its sheets reach only a little way round the stroke.
   */
  private reach(): Rect {
    const all: Rect = { x: 0, y: 0, w: innerWidth, h: innerHeight }, l = this.gesture?.kind === 'pen' ? this.gesture.live : null
    if (l?.pen !== 'marker' || l.hub || l.fade || this.fading.length || this.laser.length) return all
    const o = l.layer.origin(), pad = l.style.size + 24, step = 160
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let i = 0; i < l.pts.length; i += 3) { x0 = Math.min(x0, l.pts[i]); y0 = Math.min(y0, l.pts[i + 1]); x1 = Math.max(x1, l.pts[i]); y1 = Math.max(y1, l.pts[i + 1]) }
    const x = Math.floor((x0 + o.x - pad) / step) * step, y = Math.floor((y0 + o.y - pad) / step) * step
    return meet(all, { x, y, w: Math.ceil((x1 + o.x + pad - x) / step) * step, h: Math.ceil((y1 + o.y + pad - y) / step) * step })
  }
  private fitLive(c: HTMLCanvasElement, k: number) {
    const { x, y, w, h } = this.field, W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k))
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
    Object.assign(c.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' })
  }
  private drawLiveSoon() {
    if (this.liveQueued) return
    this.liveQueued = true
    requestAnimationFrame(() => { this.liveQueued = false; this.drawLive() })
  }

  private drawLive() {
    const c = this.lctx, k = Math.min(3, devicePixelRatio || 1), now = performance.now()
    const f = (this.field = this.reach())
    this.fitLive(this.live, k)
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.live.width, this.live.height)
    const wasCoated = this.coated
    this.coated = false
    const into = (l: Layer) => { const o = l.origin(); c.setTransform(k, 0, 0, k, (o.x - f.x) * k, (o.y - f.y) * k) }
    const g = this.gesture

    this.fading = this.fading.filter(f => now - f.t < FADE_AFTER + FADE_FOR)
    for (const f of this.fading) {
      into(f.layer)
      const left = 1 - Math.max(0, now - f.t - FADE_AFTER) / FADE_FOR
      const shown = this.night ? atNight(f.item) : f.item
      paint(c, { ...shown, alpha: shown.alpha * left })
    }
    if (g?.kind === 'pen') {
      into(g.live.layer)
      const made = g.live.snapped ?? this.liveStroke(g.live), s = this.night && g.live.glow ? atNight(made) : made, hub = g.live.hub
      const path = s.type === 'stroke' ? strokeShape(s) : null, lit = isMarker(s) && g.live.glow
      if (lit) { this.fitLive(this.coat, k); this.cctx.setTransform(1, 0, 0, 1, 0, 0); this.cctx.clearRect(0, 0, this.coat.width, this.coat.height) }
      const one = () => {
        if (lit) { this.cctx.setTransform(c.getTransform()); this.cctx.fillStyle = '#fff'; this.cctx.fill(path!); this.coated = true; colourCoat(c, s, path!) }
        else if (path) paintStroke(c, s as Stroke, path)
        else paint(c, s)
      }
      if (!hub) one()
      else for (const f of this.turns(hub)) {
        const a = f({ x: 0, y: 0 }), b = f({ x: 1, y: 0 }), d = f({ x: 0, y: 1 })
        c.save(); c.transform(b.x - a.x, b.y - a.y, d.x - a.x, d.y - a.y, a.x, a.y); one(); c.restore()
      }
      // An empty sheet over the whole window would still cost the browser a blend on every frame, so it is there only while needed.
      if (this.coated !== wasCoated) this.coat.style.display = this.coated ? '' : 'none'
    } else if (g?.kind === 'shape') {
      into(g.layer)
      const made: Shape = { id: '', z: 0, layer: 'page', type: 'shape', ...this.prefs.shape, a: g.a, b: g.b }
      paint(c, this.night ? atNight(made) : made)
    } else if (g?.kind === 'press') { into(g.layer); paint(c, this.pressed(g))
    } else if (g?.kind === 'write' && Math.abs(g.b.x - g.a.x) > 60) {
      into(g.layer); c.strokeStyle = '#b0135a'; c.lineWidth = 1.5; c.strokeRect(g.a.x, g.a.y - 20, g.b.x - g.a.x, 40)
    } else if (g?.kind === 'cover') {
      into(g.layer)
      c.fillStyle = 'rgba(110,140,185,.45)'; c.fillRect(g.a.x, g.a.y, g.b.x - g.a.x, g.b.y - g.a.y)
    } else if (g?.kind === 'lasso' && g.loop.length > 1) {
      into(g.layer)
      c.beginPath(); g.loop.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)))
      c.fillStyle = 'rgba(60,102,214,.10)'; c.fill()
      c.setLineDash([6, 5]); c.lineWidth = 1.5; c.strokeStyle = '#b0135a'; c.stroke(); c.setLineDash([])
    }

    const sel = this.selection.size ? this.selectionBox() : null, so = sel?.layer.origin()
    this.bar.actions(sel && so && !g ? { x: so.x + sel.box.x, y: so.y + sel.box.y, w: sel.box.w, h: sel.box.h } : null)
    if (sel) {
      into(sel.layer)
      const { x, y, w, h } = sel.box
      c.lineWidth = 1.5; c.strokeStyle = '#b0135a'; c.fillStyle = '#fff'
      c.beginPath(); c.roundRect(x - 8, y - 8, w + 16, h + 16, 6); c.stroke()
      c.beginPath(); c.arc(x + w + 8, y + h + 8, 6, 0, 7); c.fill(); c.stroke()
    }

    c.setTransform(k, 0, 0, k, -f.x * k, -f.y * k)
    this.laser = this.laser.filter(p => now - p.t < LASER_MS)
    const tool = this.prefs.tool, drawing = this.mode === 'draw'
    if (drawing && tool === 'laser' && this.pointer) this.beam(c, now)
    else if (this.laser.length) this.beam(c, now)
    if (drawing && this.mirrored) {
      const at = this.pointer ?? { x: innerWidth / 2, y: innerHeight / 2 }, h = this.hubFor(at.x, at.y), r = this.sheetAt(at.x, at.y), far = Math.hypot(r.w, r.h)
      c.save(); c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip()
      c.setLineDash([2, 7]); c.lineWidth = 1; c.strokeStyle = 'rgba(176,19,90,.4)'
      for (let i = 0; i < this.prefs.mirror; i++) { const a = -Math.PI / 2 + (i / this.prefs.mirror) * Math.PI * 2; c.beginPath(); c.moveTo(h.x, h.y); c.lineTo(h.x + Math.cos(a) * far, h.y + Math.sin(a) * far); c.stroke() }
      c.restore()
      paint(c, { id: '', z: 0, layer: 'page', type: 'stamp', motif: 'marigold', color: '#b0135a', at: h, size: 22 })
    }
    if (drawing && this.pointer) {
      if (tool === 'stamp' && !g) {
        c.globalAlpha = 0.45
        c.save(); c.translate(this.pointer.x, this.pointer.y); c.globalAlpha = 0.45
        const ghost = this.pressed({ layer: this.layer('page')!, a: { x: 0, y: 0 }, b: { x: 0, y: 0 } })
        // paint() sets its own strength for some items, so fade the whole thing by drawing the block alone.
        paint(c, ghost); c.restore(); c.globalAlpha = 1
      }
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
    if (wasCoated && !this.coated) { this.coat.style.display = 'none'; this.coat.width = this.coat.height = 1 }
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
  p: 'pen', h: 'marker', e: 'eraser', b: 'stamp', s: 'select', g: 'shape', t: 'text', n: 'note', c: 'cover', l: 'laser', f: 'fade', o: 'spot',
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const round = (v: number) => Math.round(v * 10) / 10
