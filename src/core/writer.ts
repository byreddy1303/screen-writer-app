import { chooseHome, darkAt, homesOf, keepOnly, locate, lookAgain, makeAnchor, markedAt, pathTo, refind, relearn, scrollerAt, sheetUnder, stale, thingOf, viewOf } from './anchor'
import { InkDoc } from './doc'
import { above, foreign, innerDoc, meet, rectOf, setCovered, windowOf } from './frames'
import { bounds, dist, inPolygon, layText, lettering, overlaps, piece, rub, sag, samples, segDist, needs, noteFont, textFont, textWidth, touches, transform, union, LINE, NOTE_FONT, NOTE_PAD } from './geometry'
import { Bars, BLEND, elementFor, even, Layer, makeHost, STILL, TOP, type Sight, type Tf } from './layers'
import { Steady } from './steady'
import { shape, type Sample } from './hand'
import { darkSpot, mostly, type Tones } from './dark'
import { finishOf, ownColours, pictureOf, spread as reach, standIn, styleOf } from './finish'
import { atNight, brightInk, isMarker, isWriting, loadFace, loadPictures, luminance, paint, paintStroke, strokeShape } from './paint'
import { boxOf, dotsOf, endsOf, isFormed, lookUnder, refit, restyled, type Dot } from './fit'
import { arrow, isScribble, meant, perfect, region, wavy, type Mark } from './recognise'
import { between, bow, dense, drawn, edges, flat3, gap, hasInside, isLine, isWave, make, pairs, type Looks, type XY } from './shapes'
import { DEFAULT_PREFS, isPen, mergePrefs } from './types'
import type { Stamp, Tape, Cover, Anchor, FontKind, Item, LayerKey, Note, PenKind, PenStyle, Prefs, Pt, Rect, SavedInk, Shape, Stroke, TextItem, Tool } from './types'
import { hear, latest, plan, typeset } from './convert'
import { tidy } from './tidy'
import colours from './colours.css'
import css from './style.css'
import { Toolbar } from './toolbar'
import { bare, type Read } from './guesses'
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
  /** The tray has come out, moved or been put away. */
  placed?(): void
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
  /** Choose a ready-made drawing, such as a K-map, to write on. */
  ready?(): void
  /** Bring out the rough sheet, or put it away. */
  rough?(): void
  /** There is a button for it nearby already, so the tray, which is short of room here, goes without. */
  roughNearby?: boolean
  /** Keys are meant for the rough sheet just now, because the pointer is on it. */
  elsewhere?(): boolean
  /** Leaves out ink that belongs to something not on show, such as a removed page. */
  shows?(item: Item): boolean
  /** The scrolling area an item is drawn in now, where that can change after it was written. */
  home?(item: Item): LayerKey | undefined
  /** The scrolling area holding the page at this point of the window, for a reader that has several. Null is the window itself. */
  homeAt?(x: number, y: number): Element | null
  /** Another site's frame fills the screen. Have it say when the pointer reaches one of these parts of it. */
  watchFor?(frame: Element, parts: Rect[]): void
  /** Dark and white pages are open side by side, so ink that wouldn't show on one of them should change as the pen crosses over. */
  suits?(): boolean
  /** For a typed note: its paper is dark now, so ink meant for white paper is shown pale. */
  night?(): boolean
  /** What a page of our own looks like from far off, dark and light. Null while that isn't known yet, and nothing at all for one that has no picture, as a white slide hasn't. */
  tones?(page: Element): Tones | null | undefined
  /** This place has typing of its own, with more to it than a plain box among the ink. True if it has taken it over. `wide` is how far the pen was dragged. */
  type?(at: Pt, wide: number): boolean
  /** Words that are being typed there just now. What the tray's text tool is set to goes for them as well. */
  typed?: { on(): boolean; words(): string; /** Where in the window. */ at(): Rect | null; wear(p: Partial<Prefs['text']>): void; resume(): void }
  /** Something typed lies at this point, which isn't ink and can't be picked with it. True if it has been taken up. */
  grab?(at: Pt): boolean
  /**
   * What each line of handwriting says. A line is a list of strokes, each x, y, x, y and so on, in points of
   * an A4 page. Left out where nothing here can read.
   */
  read?(lines: number[][][], /** For something about it that is worth saying with the result. */ tell?: (note: string) => void): Promise<Read[]>
  /** Words that were read here have been put right, which may help the next time. Both are the whole of what was read together. */
  taught?(was: string, now: string): void
}

interface Live { layer: Layer; pen: PenKind; style: PenStyle; pts: number[]; /** When each point arrived. */ at: number[]; ahead: Sample[]; ruled: boolean; pointer: string; flat: boolean; held: number; /** Whether it lies on something dark, and when that was last looked at. Only highlighter needs to know, and at night all ink in a note. */ glow: boolean; judged: number; hub?: Pt; snapped?: Stroke; fade: boolean;
  /** Drawn with the free-form highlighter: its inside is what matters. */
  area?: true
  /** Moving on from here means the shape wasn't finished. */
  loose?: boolean
  /** When it was last asked what this could be. */
  asked?: number }
type Gesture =
  | { kind: 'pen'; live: Live }
  | { kind: 'erase' }
  | { kind: 'shape'; layer: Layer; a: Pt; b: Pt; /** Made with the highlighter, on something dark. */ glow: boolean }
  | { kind: 'fit'; layer: Layer; dot: Dot; item: Stroke | Shape; /** From the pointer to the dot itself. */ off: Pt }
  | { kind: 'cover'; layer: Layer; a: Pt; b: Pt }
  | { kind: 'lasso'; layer: Layer; loop: Pt[] }
  | { kind: 'move'; layer: Layer; from: Pt; start: Item[] }
  | { kind: 'scale'; layer: Layer; box: Rect; start: Item[] }
  | { kind: 'laser' }
  | { kind: 'press'; layer: Layer; a: Pt; b: Pt }
  | { kind: 'write'; layer: Layer; a: Pt; b: Pt; tool: 'text' | 'note'; at: Pt }
  | { kind: 'hub' }
  /** It has done its work, and the rest of the movement means nothing. */
  | { kind: 'spent' }

export const uid = () => crypto.randomUUID().slice(0, 13)
const HOLD_MS = 480, HOLD_AREA_MS = 380
const FADE_AFTER = 2200, FADE_FOR = 900, LASER_MS = 900

/** What a finish can be given to. */
const canWear = (i: Item): i is Stroke | TextItem => i.type === 'text' || i.type === 'stroke'
/** Something in a new colour. A finish that has colours of its own makes way for it. */
const plainer = (i: Item): Item => { if (!i.finish || finishOf(i.finish)?.tinted) return i; const { finish: _, ...rest } = i; return rest as Item }
/** A colour as Convert carries it along, with what the ink is made of. */
const lookOf = (c: string) => { const [color, finish] = c.split(' '); return { color, ...(finish && { finish }) } }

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
  /** The stroke being made with the highlighter goes on the same sheet as those already there, so that it joins them. */
  private wash = document.createElement('canvas')
  private wctx = this.wash.getContext('2d')!
  private washed = false
  readonly bar: Toolbar
  private gesture: Gesture | null = null
  /** The pen is down. What it is writing on must not be taken away from under it. */
  get penDown() { return !!this.gesture }
  private pointer: Pt | null = null
  private laser: { x: number; y: number; t: number }[] = []
  private fading: { layer: Layer; item: Stroke; t: number }[] = []
  private editor: { el: HTMLTextAreaElement; place(): void; done(): void; item(): TextItem | Note; wear(f: (i: TextItem | Note) => TextItem | Note): void } | null = null
  /** The words being typed in a box just now, if there are any. */
  get typing(): TextItem | Note | null { const e = this.editor; return e ? { ...e.item(), text: e.el.value } : null }
  /** Where they are in the window. */
  get typingAt(): Rect | null { const r = this.editor?.el.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : this.busy ? this.env.typed!.at() : null }
  /** Something is being typed with the text tool just now, here or in a place that has typing of its own. */
  get busy() { return !!this.editor || (this.prefs.tool === 'text' && !!this.env.typed?.on()) }
  /** Go back to typing after something else had the keys, such as a slider. */
  resume() { if (this.editor) this.editor.el.focus(); else if (this.busy) this.env.typed!.resume() }
  private lastAnchor: { a: Anchor | undefined; /** Around all that shares it, and around the last of that. */ box: Rect; one: Rect; t: number; layer: LayerKey } | null = null
  private queued = false
  private liveQueued = false
  private saveTimer = 0
  private stops: (() => void)[] = []
  private listeners = new Set<() => void>()

  constructor(readonly env: Env) {
    if (env.kind === 'sheet' || env.kind === 'note') {
      // On our own pages the title bar (z-index 12) stays above the ink and within reach.
      this.hosts.forEach((h, i) => { h.host.style.zIndex = String([9, 10, 11, 13, 14][i]) })
      this.bars = new Bars(11)
    }
    for (const h of [this.glow, this.hl, this.ink]) h.root.innerHTML = `<style>${css}</style><slot></slot>`
    this.hl.host.style.mixBlendMode = BLEND.hl; this.glow.host.style.mixBlendMode = BLEND.glow
    this.ui.root.innerHTML = `<style>${css}</style><style>${colours}</style>`
    this.live.style.cssText = this.coat.style.cssText = this.wash.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;'
    this.liveHost.root.append(this.live); this.glow.root.append(this.coat); this.hl.root.append(this.wash)
    this.wash.style.zIndex = '1'
    this.coat.style.display = this.wash.style.display = 'none'
    this.surface.className = 'surface'
    // Inside our own app the tray wears the app's colours.
    if (document.documentElement.dataset.look) this.ui.host.dataset.look = document.documentElement.dataset.look
    // Its woven edges are inherited from the app, or carried along into other people's pages.
    else dressIn({}, this.ui.host)
    this.ui.host.dataset.woven = ''
    this.ui.root.append(this.surface)
    this.steady = new Steady(this.liveHost.root, (fresh, once) => this.keepUp(fresh, once), stale)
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
  private emit() {
    this.listeners.forEach(l => l()); this.stage()
    this.hl.host.style.opacity = this.glassOnly ? String(this.prefs.pens.marker.alpha) : ''
  }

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
    for (const { host } of this.hosts) { if (host.parentNode !== home) home.append(host); even(host) }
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
    on(document, 'visibilitychange', () => { if (document.hidden) void this.flush(); else { this.relayoutSoon(); this.steady.wake() } })
    const ro = new ResizeObserver(() => this.relayoutSoon())
    ro.observe(document.documentElement); if (document.body) ro.observe(document.body)
    this.stops.push(() => ro.disconnect())
    // Catches changes that resize nothing we watch: tabs, accordions, late-loading lists.
    const tick = setInterval(() => { if (document.hidden) return
      this.attach()
      // What is waiting for its words is looked for everywhere, but only if the page has changed. Every few seconds even so, for what we aren't told of.
      if (this.steady.changedSince() || ++this.idle % 5 === 0) { lookAgain(); keepOnly(this.anchors()) }
      if (performance.now() - this.rolled > 400) for (const l of this.layers.values()) l.check()
      this.rehome(); this.relearn(); this.relayout(); this.look()
    }, 1000)
    this.stops.push(() => { clearInterval(tick); clearTimeout(this.lookTimer); clearTimeout(this.minding); this.steady.destroy() })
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
    } else { this.selection.clear(); this.fitted = null; this.pointer = null }
    this.env.onMode?.(mode)
    this.drawLiveSoon(); this.emit()
  }

  setTool(tool: Tool) {
    this.editor?.done()
    // Pressing the tool already in hand opens its settings, and those are for the shape that is picked.
    if (tool !== 'select' && tool !== this.prefs.tool) this.selection.clear()
    if (tool !== this.prefs.tool) this.fitted = null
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
  get style(): Omit<PenStyle, 'size'> & Partial<PenStyle> | null {
    const { tool, pens, pen, shape, area } = this.prefs
    if (tool === 'area') return area
    if (isPen(tool)) return pens[tool]
    if (tool === 'shape') return shape
    if (tool === 'fade') return pens[pen === 'marker' ? 'fountain' : pen]
    return null
  }
  get color(): string | null {
    const { tool, text, note } = this.prefs
    if (this.editor) return this.editor.item().color
    if (tool === 'text') return text.color
    if (tool === 'note') return note.color
    if (tool === 'stamp') return this.prefs.stamp.color
    return this.style?.color ?? null
  }

  get kind() { return this.env.kind }
  /** Another typeface for the words that are picked. */
  async setFace(font: FontKind, face: string | undefined) {
    const old = this.selected().filter((i): i is TextItem | Note => i.type === 'text' || i.type === 'note')
    await loadFace(needs({ font, face }))
    this.doc.change(old, old.map(i => { const { face: _, ...rest } = i; return { ...rest, ...(i.type === 'text' && { font }), ...(face && { face }) } as Item }))
  }

  setColor(color: string) {
    const p = this.prefs, t = p.tool
    if (this.selection.size) {
      const old = this.selected()
      return this.doc.change(old, old.map(i => ({ ...plainer(i), color })))
    }
    this.fitted = null
    if (this.editor) { this.editor.wear(i => ({ ...plainer(i), color }) as TextItem | Note); if (t !== this.editor.item().type) return }
    const now = t === 'text' ? p.text : this.style
    if (now && 'finish' in now) Object.assign(now, { finish: finishOf(now.finish)?.tinted ? now.finish : undefined })
    if (t === 'text') { p.text.color = color; this.env.typed?.wear({ color, finish: p.text.finish }) }
    else if (t === 'note') p.note.color = color
    else if (t === 'stamp') { p.stamp.color = color; p.stamp.what = 'motif' }
    else {
      const s = this.style ?? p.pens[p.pen]
      s.color = color
      if (!this.style) p.tool = p.pen
    }
    this.setPrefs({})
  }

  /** Whether something lies on dark paper, where that makes a difference to it: colours that a finish brings along are paler there. A note's own night is seen to as it is drawn, and highlighter has its own way with the dark. */
  private clothed<T extends Item>(i: T, l = this.on(i), t = l ? l.tf(i) : STILL): T {
    const dark = ownColours(i.finish) && !isMarker(i) && !this.env.night && !!l && (this.onDark(l, i, t) ?? !!i.onDark)
    if (dark === !!i.onDark) return i
    const { onDark: _, ...rest } = i
    return (dark ? { ...rest, onDark: true } : rest) as T
  }
  /** Whether what the colour panel is about lies on dark paper. */
  get onBoard(): boolean {
    if (this.night || this.env.night) return this.night
    const i = this.selected()[0], l = i && this.on(i), at = this.typingAt
    return l ? !!this.onDark(l, i, l.tf(i)) : this.under(() => (at ? darkAt(at.x + 4, at.y + 4) : darkAt(innerWidth / 2, innerHeight / 2)))
  }
  /** What the ink in hand is made of, or what is selected. */
  get finish(): string | undefined {
    if (this.selection.size) return this.selected().find(canWear)?.finish
    if (this.editor) return this.editor.item().finish
    return this.prefs.tool === 'text' ? this.prefs.text.finish : this.style?.finish
  }
  /** Whether there is something in hand, or selected, that a finish can be given to. */
  get wearable() { return this.selection.size ? this.selected().some(canWear) : this.editor ? this.editor.item().type === 'text' : this.prefs.tool === 'text' || !!this.style }
  setFinish(id: string | undefined) {
    const f = finishOf(id), wear = <T extends { color: string; finish?: string }>(x: T, bright = false): T => {
      const { finish: _, ...rest } = x
      // One with colours of its own brings them.
      return { ...rest, color: f && !f.tinted ? standIn(f, bright) : x.color, ...(f && { finish: f.id }) } as T
    }
    if (this.selection.size) { const old = this.selected().filter(canWear); return this.doc.change(old, old.map(i => this.clothed(wear(i, isMarker(i))))) }
    if (this.editor) { this.editor.wear(i => (canWear(i) ? this.clothed(wear(i)) : i)); if (this.prefs.tool !== 'text') return this.emit() }
    const p = this.prefs, s = p.tool === 'text' ? p.text : this.style as PenStyle | null
    if (!s) return
    const now = wear(s, this.bright); s.color = now.color; s.finish = now.finish
    if (s === p.text) this.env.typed?.wear({ color: now.color, finish: now.finish })
    this.setPrefs({})
  }
  /** How typed words are lettered from now on, and with them the ones being typed just now. */
  setLetters(v: Partial<Pick<Prefs['text'], 'font' | 'face' | 'bold'>>) {
    const t = Object.assign(this.prefs.text, v)
    this.editor?.wear(i => { if (i.type !== 'text') return i; const { face: _, bold: _b, ...rest } = i; return { ...rest, font: t.font, ...(t.face && { face: t.face }), ...(t.bold && { bold: true as const }) } })
    void loadFace(needs(t)).then(() => this.editor?.place())
    this.env.typed?.wear(v)
    this.setPrefs({})
  }
  /** Go on writing in the colour, and what it is made of, of the words or strokes that are selected. */
  adopt() {
    const i = this.selected().find(canWear), p = this.prefs
    if (!i) return
    // What a highlighter was given is kept for the highlighters, and the rest for the pen.
    const bright = isMarker(i), to = bright ? 'marker' : p.pen === 'marker' ? 'fountain' : p.pen
    for (const s of bright ? [p.pens.marker, p.area] : [p.pens[to]]) { s.color = i.color; s.finish = i.finish }
    this.selection.clear(); this.setTool(bright && i.type === 'stroke' && i.area ? 'area' : to)
    this.toast(bright ? 'Your highlighters now have this.' : 'Your pen now writes in this, and W keeps it.')
  }

  setSize(size: number) {
    const t = this.prefs.tool
    if (t === 'shape') return this.setShape({ size: clamp(Math.round(size * 2) / 2, 1, 80) })
    if (t === 'text') { const tall = (this.prefs.text.size = clamp(Math.round(size), 10, 120)); this.editor?.wear(i => (i.type === 'text' ? { ...i, size: tall } : i)); this.env.typed?.wear({ size: tall }) }
    else if (t === 'stamp') this.prefs.stamp.size = clamp(Math.round(size), 24, 600)
    else if (t === 'eraser') this.prefs.eraser.size = clamp(Math.round(size), 6, 120)
    else if (this.style?.size) this.style.size = clamp(Math.round(size * 2) / 2, 1, 80)
    this.setPrefs({}); this.drawLiveSoon()
  }
  get size(): number | null {
    const t = this.prefs.tool
    if (this.picked) return this.picked.size
    return t === 'text' ? this.prefs.text.size : t === 'stamp' ? this.prefs.stamp.size : t === 'eraser' ? this.prefs.eraser.size : this.style?.size ?? null
  }

  /** A shape that was clicked, whose looks are what the tray changes. */
  private get picked(): Stroke | null {
    const [i, more] = this.prefs.tool === 'shape' && this.selection.size === 1 ? this.selected() : []
    return i && !more && i.type === 'stroke' && isFormed(i) && !!i.kind ? i : null
  }
  /** How shapes are drawn: the one that is picked, or else the next one. */
  get shapeStyle(): Looks {
    const p = this.prefs.shape, i = this.picked
    if (!i) return p
    return {
      ...p, color: i.color, finish: i.finish, size: i.area ? p.size : i.size, alpha: i.alpha, pen: i.pen, fill: !!i.tint || !!i.area, ...(i.kind !== 'poly' && i.kind !== 'cut' && { kind: i.kind! }),
      ...(i.wave && { waves: Math.round(280 / i.wave[0]) / 2, height: Math.round(i.wave[1] * 2) }), ...(i.bend !== undefined && { bend: i.bend }), ...(i.cells && { cols: i.cells[0], rows: i.cells[1] }),
    }
  }
  setShape(p: Partial<Looks>) {
    // While the dots of a shape just made are still out, its sliders tune that one as well as the next. Choosing another shape or pen is about the next one only.
    const tuning = Object.keys(p).every(k => /^(size|waves|height|bend|cols|rows|fill)$/.test(k)), made = this.prefs.tool === 'shape' && tuning && this.fitted ? this.doc.get(this.fitted) : null, i = this.picked ?? (made?.type === 'stroke' && made.kind ? made : null)
    if (!this.picked) { Object.assign(this.prefs.shape, p); if (!tuning) this.fitted = null; this.setPrefs({}) }
    if (!i) return this.drawLiveSoon()
    // A slider sends a stream of small changes. Together they are one thing to undo.
    if (!this.styling) this.doc.begin()
    clearTimeout(this.styling)
    this.styling = window.setTimeout(this.styled, 700)
    const next = this.clothed(restyled(i, p, this.prefs.shape))
    this.doc.change([i], [next])
    if (isMarker(next) && !isMarker(i)) this.rejudge([next])
    this.emit()
  }
  private styling = 0
  private styled = () => { if (!this.styling) return; clearTimeout(this.styling); this.styling = 0; this.doc.end() }

  setHidden(hidden: boolean) {
    this.hidden = hidden
    for (const h of [this.glow, this.hl, this.ink]) h.host.style.display = hidden ? 'none' : ''
    this.showPages(!hidden)
    if (!hidden) this.relayoutSoon()
    this.emit()
  }

  /** The ink that lies in pages of our own is shown or put out of sight all at once. */
  private showPages(on: boolean) { if (this.env.kind !== 'sheet') return; if (on) document.documentElement.style.removeProperty('--ink-shown'); else document.documentElement.style.setProperty('--ink-shown', 'none') }

  showBar(show: boolean) { this.bar.show(show); if (!show) this.setMode('browse'); this.stage() }
  toast(msg: string, action?: { label: string; run(): void }, stay?: number, picks?: { label: string; run(): void }[]) { this.bar.toast(msg, action, stay, picks); this.stage() }

  clear() {
    const here = this.doc.items.filter(i => this.visible(i)), what = this.slide === null ? 'page' : 'slide'
    if (!here.length) return this.toast(`There is no ink on this ${what} yet.`)
    this.selection.clear()
    this.doc.change(here, [])
    this.toast(`Cleared this ${what}.`, { label: 'Undo', run: () => this.doc.undo() })
  }
  undo() { this.styled(); this.selection.clear(); this.doc.undo() }
  redo() { this.styled(); this.selection.clear(); this.doc.redo() }

  /** Everything except the ink itself disappears, for a clean picture. */
  async clean<T>(inkToo: boolean, f: () => Promise<T>): Promise<T> {
    this.editor?.done()
    const hide = inkToo ? this.hosts : [this.ui, this.liveHost]
    const was = hide.map(h => h.host.style.display)
    hide.forEach(h => (h.host.style.display = 'none')); if (inkToo) this.showPages(false)
    try {
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
      return await f()
    } finally { hide.forEach((h, i) => (h.host.style.display = was[i])); if (inkToo) this.showPages(!this.hidden) }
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
    await this.env.saveInk(this.doc.takeForSave()).then(() => this.doc.saved(ids), err => {
      this.doc.retry(ids)
      this.toast(String((err as Error)?.message ?? err))
    })
  }

  /** Swap to another page's ink without reloading, for sites that change address in place. */
  async reload() {
    void this.flush()
    this.selection.clear(); this.fitted = null; this.lastAnchor = null; this.grip = null; this.fading = []; this.lit.clear(); this.sure = false
    const ink = await this.env.loadInk()
    this.doc.load(ink?.items ?? [])
  }
  /** The ink on words that are in the page now. */
  onWords(): Item[] { return this.doc.items.filter(i => { const a = i.anchor, l = (a?.near || a?.names) && this.where.get(i.id); return !!l && l.shows(i) && !!locate(a!, l.origin(), l.el) }) }
  /** The page has been given another address, and what is on it has stayed. This ink is filed there too, with what there is already. */
  async carry(ids: string[]) {
    this.doc.retry(ids)
    this.doc.merge((await this.env.loadInk())?.items ?? [])
    await this.flush()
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
    this.editor?.done(); this.selection.clear(); this.fitted = null; this.lastAnchor = null; this.fading = []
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
    for (const l of this.layers.values()) l.redraw()
    this.editor?.place(); this.drawLiveSoon(); this.emit()
  }

  /** Keep the writing surface clear of our own bars at the top and left. */
  inset(top: number, left: number, right = 0) {
    this.surface.style.top = `${top}px`; this.surface.style.left = `${left}px`
    const { margin } = this
    if (margin.top === top && margin.left === left && margin.right === right) return
    Object.assign(margin, { top, left, right }); this.bar?.layout()
  }
  /** How much of the window belongs to buttons at its top and sides, which the tray must never cover. */
  readonly margin = { top: 0, left: 0, right: 0 }

  /* ---------- layers ---------- */

  layer(key: LayerKey, el: Element | null = elementFor(key)): Layer | null {
    let l = this.layers.get(key)
    const inside = key !== 'page' && key !== 'screen'
    if (l && inside && !l.el?.isConnected) { this.drop(l); l = undefined }
    if (l) return l
    if (inside && !el) return null
    // The same box under another name: something was put before it in the page since.
    if (inside) for (const o of this.layers.values()) if (o.el === el && o.how === key.slice(0, 2)) return o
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

  /* ---------- keeping still ---------- */

  private readonly steady: Steady
  private idle = 0
  private minding = 0
  /**
   * The page has just been laid out and is about to be painted. Whatever has
   * moved in it, the ink on that moves in this same frame. `fresh` is what has
   * come into the page: a message that was scrolled back to brings its ink.
   * Null if nothing was put in or taken out. `once` is said when this has been
   * asked before in the same frame.
   */
  private keepUp(fresh: Element[] | null, once: boolean): boolean {
    const back = !!fresh && refind(fresh), all = () => [...this.layers.values()]
    this.keepStill()
    if (back || all().some(l => l.el && !l.el.isConnected)) this.spread()
    let any = back
    for (const l of all()) {
      if (once && !fresh && !l.stirred()) continue
      const again = back ? l.measure() : l.glance()
      l.sync()
      if (!l.moved()) continue
      any = true
      const { shift } = l.about()
      this.moves.push([Math.round(performance.now()), again ? 'painted' : 'shifted', Math.round(shift.x), Math.round(shift.y), Math.round(l.el?.scrollTop ?? scrollY), l.el?.scrollHeight ?? 0])
      if (this.moves.length > 60) this.moves.shift()
    }
    this.bars.cut(all())
    if (any) { this.editor?.place(); if (this.selection.size || this.fitted || this.gesture) this.drawLive() }
    // Viewers scroll, drag and re-centre their slide in ways that send no event we can hear, so while there is ink on one it is looked at in every frame.
    if (all().some(l => l.restless)) this.steady.stir()
    return any
  }
  /**
   * While the pen is at work, the words it began on stay where they are in the
   * window. An answer being written further down would otherwise push them
   * along beneath the pen, in the middle of a word. The page is scrolled by as
   * much as it moved, before anything is painted, so nothing is seen of it.
   */
  private grip: { a: Anchor; layer: Layer; box: Element; home: Element | null; /** Its height in the window, and its place in the layer. */ y: number; at: Pt; tall: number; top: number; until: number } | null = null
  private takeHold(e: PointerEvent) {
    if (this.env.kind !== 'web' || this.glassy) return
    const l = this.layerAt(e.clientX, e.clientY), home = l.how === 'in' ? l.el : null, box = home ?? (l.how === 'page' ? document.scrollingElement : null), g = this.grip
    // The next letter of the same stretch of writing.
    if (g && g.box === box && performance.now() < g.until) { g.until = Infinity; return }
    const o = l.origin(), a = box && this.under(() => makeAnchor(e.clientX, e.clientY, o, true, null, home))
    this.grip = a ? { a, layer: l, box, home, y: a.y + o.y, at: { x: a.x, y: a.y }, tall: box.scrollHeight, top: box.scrollTop, until: Infinity } : null
    if (a) this.steady.run(true)
  }
  /** Lines of writing follow one another quickly, so the page is let go only a little after the last. */
  private letGo() { if (this.grip) this.grip.until = performance.now() + 900 }
  private keepStill() {
    const g = this.grip
    if (!g) return
    if (performance.now() > g.until || this.mode !== 'draw' || !g.box.isConnected) { this.grip = null; return }
    const { scrollHeight: tall, scrollTop: top } = g.box, place = () => locate(g.a, g.layer.origin(), g.home)
    let now = place()
    if (!now) return
    // Only when the page itself has grown or been scrolled: something that moves by itself, such as a news ticker, isn't followed.
    if (tall !== g.tall || top !== g.top) {
      const by = now.y + g.layer.origin().y - g.y
      if (Math.abs(by) >= 0.5) { g.box.scrollTo({ top: top + by, behavior: 'instant' }); now = place()! }
      g.tall = tall; g.top = g.box.scrollTop
    }
    // What is being drawn lies on the same paper, so it goes wherever that has gone.
    const dx = now.x - g.at.x, dy = now.y - g.at.y
    if (Math.abs(dx) + Math.abs(dy) < 0.01) return
    g.at = { x: now.x, y: now.y }
    const go = (p: Pt) => { p.x += dx; p.y += dy }, d = this.gesture
    if (d?.kind === 'pen') {
      const { live } = d
      for (let i = 0; i < live.pts.length; i += 3) { live.pts[i] += dx; live.pts[i + 1] += dy }
      live.ahead.forEach(go); if (live.hub) go(live.hub)
      if (live.snapped) live.snapped = transform(live.snapped, p => ({ x: p.x + dx, y: p.y + dy }), 1)
    } else if (d?.kind === 'shape' || d?.kind === 'cover' || d?.kind === 'press' || d?.kind === 'write') { go(d.a); if (d.b !== d.a) go(d.b) }
    else if (d?.kind === 'lasso') d.loop.forEach(go)
    else if (d?.kind === 'move') go(d.from)
    else if (d?.kind === 'scale') go(d.box)
  }

  /** The latest times ink was moved along with its page, for a report. */
  readonly moves: (string | number)[][] = []
  private *anchors() { if (this.grip) yield this.grip.a; for (const i of this.doc.items) if (i.anchor) yield i.anchor; if (this.lastAnchor?.a) yield this.lastAnchor.a }
  /** Watch what the ink on show is glued to. */
  private mind() {
    if (this.grip && performance.now() > this.grip.until) this.grip = null
    const glued = !!this.grip || (this.env.kind !== 'mac' && this.doc.items.some(i => i.anchor && this.visible(i)))
    this.steady.run(glued)
    if (!glued) return
    if ([...this.layers.values()].some(l => l.restless)) this.steady.stir()
    this.minding ||= window.setTimeout(() => {
      this.minding = 0
      const things = new Set<Element>()
      for (const l of this.layers.values()) {
        if (!l.items.length) continue
        if (l.el) things.add(l.el)
        for (const i of l.items) { let t = i.anchor && thingOf(i.anchor, l.el); while (t && foreign(t)) t = above(t); if (t) things.add(t) }
      }
      this.steady.watch(things)
    }, 60)
  }

  /** The layer each item on show is drawn on. */
  private where = new Map<string, Layer>()
  /** Which scrolling area an item is drawn in. A page can be moved from one to another, so the reader may know better than the item. */
  private homeOf(i: Item): LayerKey { return this.where.get(i.id)?.key ?? this.env.home?.(i) ?? i.layer }
  private on(i: Item) { return this.where.get(i.id) ?? this.layers.get(this.env.home?.(i) ?? i.layer) }
  /** Ink on a website goes by where its words are now. The box around them may have been built again, or be known by another path. */
  private layerFor(i: Item): Layer | null {
    const own = this.env.home?.(i), l = this.layer(own ?? i.layer), a = i.anchor
    if (own || !a || this.env.kind !== 'web' || i.layer === 'page' || i.layer === 'screen') return l
    const el = thingOf(a, l?.el ?? null)
    if (!el) return l
    for (let e: Element | null = el; l && e; e = above(e)) if (e === l.el) return l
    const how = i.layer.slice(0, 2), r = rectOf(el), b = bounds(i), x = r.x - a.x + b.x
    const home = homesOf(above(el)).find(h => { if (h.how !== how) return false; const v = viewOf(h.el); return how === 'on' || (x >= v.x - 4 && x + b.w <= v.x + v.w + 4) })
    return home ? this.layer(`${home.how}:${pathTo(home.el)}`, home.el) : l ?? this.layer('page')
  }

  private spread() {
    void loadPictures(this.doc.items).then(fresh => { if (fresh) this.refresh() })
    const by = new Map<Layer, Item[]>()
    this.where.clear()
    for (const i of this.doc.items) {
      const l = this.visible(i) && this.layerFor(i)
      if (!l) continue
      this.where.set(i.id, l)
      // While its words are being changed, the text box stands in for it.
      if (i.id === this.editing) continue
      const a = by.get(l); if (a) a.push(i); else by.set(l, [i])
    }
    for (const l of this.layers.values()) l.items = by.get(l) ?? []
    this.bars.look([...this.layers.values()], this.surface)
    this.mind()
  }

  private changed(step: { del: Item[]; add: Item[] }) {
    this.spread()
    // The common case, one new stroke on top, needs no repaint of everything else.
    const one = step.add.length === 1 && !step.del.length ? step.add[0] : null
    if (one && one.type !== 'cover' && this.visible(one) && one.z >= this.doc.topZ) {
      const l = this.on(one)
      l?.measure(one)
      // Highlighter over pale ink on a dark slide changes that ink, so then everything is painted again.
      if (l) { const lit = isMarker(one) && this.sight.lit(one); if (!lit) l.draw(one); l.sync(lit ? [one] : undefined) }
    } else {
      for (const l of this.layers.values()) l.measure()
      const all = [...step.del, ...step.add, ...this.look(false)]
      for (const l of this.layers.values()) l.sync(all)
    }
    this.drawLiveSoon(); this.emit()
  }

  private relayoutSoon() {
    if (this.queued) return
    this.queued = true
    requestAnimationFrame(() => { this.queued = false; this.relayout() })
  }
  relayout() {
    for (const { host } of this.hosts) even(host)
    this.spread()
    for (const l of this.layers.values()) { l.measure(); l.sync() }
    this.editor?.place(); this.drawLiveSoon()
  }
  private bars = new Bars()
  private scrolledNow = () => this.scrolled()
  private rolled = 0
  private scrolled = (e?: Event) => {
    this.rolled = performance.now()
    if (this.grip) this.steady.wake()
    const box = e?.target instanceof Element ? e.target : null
    this.look(true, true)
    for (const l of this.layers.values()) {
      // Ink that isn't carried by this box but is glued to something in it has to be moved by hand.
      const stuck = box && l.el !== box && !(l.el && box.contains(l.el)) && l.items.some(i => { const t = i.anchor && thingOf(i.anchor); return t && t !== box && box.contains(t) })
      l.sync(); if (stuck && l.measure()) l.sync()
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
  get night() { return !!this.env.night?.() }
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
    glass: () => this.glassOnly,
    housed: i => this.env.kind === 'sheet' && !!i.anchor?.path.startsWith('[data-sheet="'),
  }
  /**
   * A page of our own has just been drawn, or has been put away: its ink comes
   * and goes with it, in the same moment.
   */
  tend(el?: Element) {
    for (const l of this.layers.values()) {
      // What the highlighter lies on can be told from the page's own picture, before any of it is in view.
      if (el) for (const i of l.items) if (isMarker(i) && l.pageOf(i) === el) { const is = this.onPage(i, el); if (is !== null) this.lit.set(i.id, is) }
      l.tend()
    }
  }
  /** Whether a highlighter stroke lies on something dark in the picture of its page. Null if the page has none. */
  private onPage(i: Item, el: Element): boolean | null {
    const t = this.env.tones?.(el), a = i.anchor!, k = a.w ? 1 / a.w : 0, r = el.getBoundingClientRect()
    if (t === undefined || !k || !r.width) return null
    const all = { x: 0, y: 0, w: 1, h: r.height / r.width }
    return !!t && !!mostly(lookUnder(i as Stroke), (x, y) => { const px = (x - a.x) * k, py = (y - a.y) * k; return px < 0 || py < 0 || px > 1 || py > all.h ? null : darkSpot(t, all, px, py) })
  }
  /** Writing over other apps, with no board behind the ink. */
  private get glassOnly() { return this.env.kind === 'mac' && !document.body.className }
  /** The paper itself has changed, as when night falls. */
  relight() { this.lit.clear(); this.sure = false; this.refresh() }

  private onDark(l: Layer, i: Item | number[], t: Tf = STILL): boolean | null {
    const page = Array.isArray(i) || !isMarker(i) ? null : l.pageOf(i), known = page && this.onPage(i as Item, page)
    if (known !== null) return known
    const o = l.origin(), b = Array.isArray(i) || isMarker(i) ? null : bounds(i), pts = Array.isArray(i) ? i : isMarker(i) ? lookUnder(i) : [b!.x + b!.w / 2, b!.y + b!.h / 2, 0]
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
  private look(repaint = true, onlyNew = false): Item[] {
    if (this.gesture || document.hidden) return []
    const seen: [Layer, Item, Tf][] = [], { night } = this
    for (const l of this.layers.values()) {
      const o = l.origin()
      for (const i of l.items) {
        if ((!isMarker(i) && !(night && isWriting(i))) || !l.shows(i)) continue
        const b = l.box(i), x = b.x + o.x, y = b.y + o.y
        if (x < innerWidth && y < innerHeight && x + b.w > 0 && y + b.h > 0) seen.push([l, i, l.tf(i)])
      }
    }
    // Everything new, and a few of the rest in turn, so a page full of highlighter costs no more than a page with a little.
    const fresh = seen.filter(([, i]) => !this.lit.has(i.id)), changed: Item[] = [], before = this.sure
    if (onlyNew && !fresh.length) return changed
    const known = onlyNew ? [] : seen.filter(([, i]) => this.lit.has(i.id)), some = known.length > 8 ? Array.from({ length: 8 }, (_, k) => known[(this.from + k) % known.length]) : known
    if (!onlyNew) this.from += 8
    for (const [l, i, t] of [...fresh, ...some]) {
      const is = this.onDark(l, i, t)
      if (is === null) continue
      if (is !== this.sight.lit(i)) changed.push(i)
      this.lit.set(i.id, is)
    }
    const met = this.doc.items.filter(i => this.lit.has(i.id) && isMarker(i) && (i.glow || night))
    this.sure = met.length > 0 && met.every(i => this.lit.get(i.id))
    if (this.sure !== before) for (const l of this.layers.values()) changed.push(...l.items.filter(i => isMarker(i) && !this.lit.has(i.id)))
    if (repaint && changed.length) for (const l of this.layers.values()) { const mine = changed.filter(i => l.items.includes(i)); if (mine.length) l.sync(mine) }
    // A slide that should be dark and isn't is probably still being drawn.
    if (seen.some(([, i]) => isMarker(i) && i.glow && this.lit.get(i.id) === false)) { if (this.retries++ < 30) this.lookSoon(150) } else this.retries = 0
    return changed
  }

  /** After something is moved: is it on something dark now? */
  private rejudge(items: Item[]) {
    const fresh: Item[] = []
    for (const i of items) {
      if (ownColours(i.finish) && !isMarker(i) && !this.night) { const now = this.clothed(i); if (now !== i) fresh.push(now); continue }
      const l = (isMarker(i) || this.night) && this.on(i)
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
    const { homeAt } = this.env, box = homeAt && this.under(() => homeAt(x, y))
    if (homeAt) return (box && this.layer(`in:${pathTo(box)}`, box)) ?? this.layer('page')!
    const { home } = this.under(() => chooseHome(x, y, r => (x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h ? 1 : 0)))
    return (home && this.layer(`${home.how}:${pathTo(home.el)}`, home.el)) ?? this.layer('page')!
  }

  /**
   * Put finished ink where it belongs. `box` is its size and place on `from`,
   * the layer it was drawn on. Returns what to store with it, and how far to
   * shift it if it ends up somewhere else.
   */
  private settle(from: Layer, box: Rect, own = false, round = false): { layer: LayerKey; anchor?: Anchor; dx: number; dy: number } {
    if (this.glassy) return { layer: 'screen', dx: 0, dy: 0 }
    const o = from.origin(), win: Rect = { x: o.x + box.x, y: o.y + box.y, w: box.w, h: box.h }
    const fat: Rect = { x: win.x - 2, y: win.y - 2, w: win.w + 4, h: win.h + 4 }
    const share = (r: Rect) => { const m = meet(fat, r); return (m.w * m.h) / (fat.w * fat.h) }
    // Whether nearly all of it is where what it is glued to can be seen. Ink that is gets cut at the edges of that, as the thing itself is.
    const inside = (a: Anchor, home: Element | null) => { const el = thingOf(a, home), seen = el && windowOf(el, false, home); return !!seen && share(seen) >= 0.92 }
    // An underline or a ring belongs to the printed words it marks; anything else to what is behind its middle.
    const flat = win.w > 40 && win.h < win.w / 4, on = (flat || round) && !this.env.homeAt ? this.under(() => markedAt(win, flat ? 'flat' : 'round')) : null
    // Letters of one word must move as one, so writing close in time and place shares its home and anchor.
    // What marks the words it lies on goes with those, unless it touches the last thing made.
    const alone = own || !!on, last = this.lastAnchor, now = performance.now(), near = alone ? 0 : 90, was = last && this.layers.get(last.layer)
    if (last && was && now - last.t < 5000) {
      // The page may have moved on between two letters, so the second is placed as if it hadn't.
      const q = was.origin(), at = last.a && locate(last.a, q, was.el), still = !last.a || (at && (!last.a.w || !at.w || Math.abs(at.w / last.a.w - 1) < 1e-3))
      const p = at ? { x: q.x + at.x - last.a!.x, y: q.y + at.y - last.a!.y } : q, here: Rect = { ...win, x: win.x - p.x, y: win.y - p.y }, to = alone ? last.one : last.box
      if (still && here.x < to.x + to.w + near && here.x + here.w > to.x - near && here.y < to.y + to.h + near / 2 && here.y + here.h > to.y - near / 2 &&
        (was.how !== 'in' || share(viewOf(was.el!)) >= 0.6) && (!last.a?.within || inside(last.a, was.el))) {
        last.t = now; last.box = union(last.box, here); last.one = here
        return { layer: last.layer, anchor: last.a, dx: o.x - p.x, dy: o.y - p.y }
      }
    }
    const x = clamp(on?.x ?? win.x + (flat ? Math.min(14, win.w / 2) : win.w / 2), 1, innerWidth - 2)
    const y = clamp(on?.y ?? win.y + (flat ? win.h / 2 - 4 : win.h / 2), 1, innerHeight - 2)
    return this.under(() => {
      const own = this.env.homeAt?.(x, y)
      const { home, around } = this.env.homeAt ? { home: own ? { how: 'in' as const, el: own } : null, around: null } : this.env.kind === 'note' ? { home: null, around: null } : chooseHome(x, y, share)
      const to = (home && this.layer(`${home.how}:${pathTo(home.el)}`, home.el)) ?? this.layer('page')!, p = to.origin()
      const a = makeAnchor(x, y, p, this.slide !== null, around, to.how === 'in' ? to.el : null, alone ? { r: win, line: flat && on ? on.y : null } : null)
      if (a && !around && inside(a, to.el)) a.within = true
      const here = { ...win, x: win.x - p.x, y: win.y - p.y }
      this.lastAnchor = { a, box: here, one: here, t: now, layer: to.key }
      return { layer: to.key, anchor: a, dx: o.x - p.x, dy: o.y - p.y }
    })
  }

  /** Finish a new item drawn on `from`: give it a place in the pile, and a home. */
  private home<T extends Item>(from: Layer, item: T, box: Rect = bounds(item)): T {
    const { layer, anchor, dx, dy } = this.settle(from, box, item.type === 'stroke' && (item.pen === 'marker' || isWave(item.kind)), item.type === 'stroke' && isRing(item, box))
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

  /** Ink from before 2.4.1, or on an answer that was still being written, learns the lasting names and the words of what it is on. */
  private relearn() {
    if (this.env.kind !== 'web' || this.gesture) return
    const seen = new Map<Anchor, Anchor | null>(), next: Item[] = []
    for (const [id, l] of this.where) {
      const i = this.doc.get(id), a = i?.anchor
      if (!i || !a) continue
      let more = seen.get(a)
      if (more === undefined) seen.set(a, (more = relearn(a, l.how === 'in' ? l.el : null)))
      if (more) next.push({ ...i, anchor: more })
    }
    this.doc.amend(next)
  }

  /* ---------- pointer ---------- */

  private pressure(e: PointerEvent) {
    if (!this.prefs.pressure || e.pointerType === 'mouse') return 0.5
    return clamp(Math.pow(e.pressure, 1.8 - 1.4 * this.prefs.touch), 0.02, 1)
  }
  private at(e: { clientX: number; clientY: number }, l: Layer): Pt { const o = l.origin(); return { x: e.clientX - o.x, y: e.clientY - o.y } }

  private down = (e: PointerEvent) => {
    if (this.gesture) return
    this.styled()
    // A click inside a frame earlier would leave the keyboard there.
    if (this.keysFrom === window && document.activeElement?.localName === 'iframe') { (document.activeElement as HTMLElement).blur(); window.focus() }
    this.bar.closePopover()
    if (this.editor) { this.editor.done(); return }
    // The pad's second button, and right-click with a mouse, erase for as long as they are held.
    const rubbing = e.button === 2 || e.button === 5
    if (e.button !== 0 && !rubbing) return
    try { this.surface.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    this.pointer = { x: e.clientX, y: e.clientY }
    // The dots of a shape come first. A press anywhere else puts them away and goes on as usual.
    if (!rubbing && this.grab(e)) return this.drawLiveSoon()
    this.fitted = null
    const tool: Tool = rubbing ? 'eraser' : this.prefs.tool
    if (tool !== 'select' && this.selection.size) { this.selection.clear(); this.emit() }
    if (tool !== 'laser' && tool !== 'spot') this.takeHold(e)
    if (tool === 'eraser') {
      this.doc.begin(); this.gesture = { kind: 'erase' }
      this.eraseAt(e.clientX, e.clientY)
    } else if (tool === 'laser') {
      this.gesture = { kind: 'laser' }; this.laser.push({ x: e.clientX, y: e.clientY, t: performance.now() })
    } else if (tool === 'spot') { /* follows the pointer, nothing to press */
    } else if (this.mirrored && this.onHub(e.clientX, e.clientY)) { this.gesture = { kind: 'hub' }
    } else {
      const layer = this.layerAt(e.clientX, e.clientY), p = this.at(e, layer)
      if ((isPen(tool) && tool !== 'marker') || tool === 'text' || (tool === 'shape' && this.prefs.shape.pen !== 'marker')) this.suited(e)
      if (isPen(tool) || tool === 'fade') {
        const pen = isPen(tool) ? tool : this.prefs.pen === 'marker' ? 'fountain' : this.prefs.pen
        const live: Live = {
          layer, pen, style: { ...this.prefs.pens[pen] }, pts: [p.x, p.y, this.pressure(e)], at: [e.timeStamp], ahead: [], ruled: false,
          pointer: e.pointerType, flat: true, held: 0, fade: tool === 'fade', judged: e.timeStamp,
          glow: (pen === 'marker' || this.night || ownColours(this.prefs.pens[pen].finish)) && this.under(() => darkAt(e.clientX, e.clientY)),
        }
        if (this.mirrored) { const h = this.hubFor(e.clientX, e.clientY), o = layer.origin(); live.hub = { x: h.x - o.x, y: h.y - o.y } }
        this.gesture = { kind: 'pen', live }
      } else if (tool === 'area') {
        this.gesture = { kind: 'pen', live: { layer, pen: 'marker', area: true, style: { ...this.prefs.area, size: 2 }, pts: [p.x, p.y, 0.5], at: [e.timeStamp], ahead: [], ruled: false, pointer: e.pointerType, flat: true, held: 0, fade: false, judged: e.timeStamp, glow: this.under(() => darkAt(e.clientX, e.clientY)) } }
      } else if (tool === 'shape') this.gesture = { kind: 'shape', layer, a: p, b: p, glow: (this.prefs.shape.pen === 'marker' || this.night || ownColours(this.prefs.shape.finish)) && this.under(() => darkAt(e.clientX, e.clientY)) }
      else if (tool === 'cover') this.gesture = { kind: tool, layer, a: p, b: p }
      else if (tool === 'select') this.beginSelect(e, layer)
      else if (tool === 'stamp') this.gesture = { kind: 'press', layer, a: p, b: p }
      else if (tool === 'text' || tool === 'note') this.gesture = { kind: 'write', layer, a: p, b: p, tool, at: { x: e.clientX, y: e.clientY } }
    }
    this.drawLiveSoon()
  }

  private move = (e: PointerEvent) => {
    this.pointer = { x: e.clientX, y: e.clientY }
    const g = this.gesture
    if (!g) this.point(e)
    else if (g.kind !== 'spent') {
      this.bar.stepAside(e.clientX, e.clientY)
      const steps = e.getCoalescedEvents?.() ?? []
      const all = steps.length ? steps : [e]
      if (g.kind === 'pen') {
        this.extend(g.live, all, e.shiftKey && !g.live.area); this.foresee(g.live, e)
        // A stroke may start on a white figure and run on over black.
        if (g.live.pen === 'marker' && e.timeStamp - g.live.judged > 120) { g.live.judged = e.timeStamp; g.live.glow = this.onDark(g.live.layer, g.live.area ? lookUnder(this.liveStroke(g.live)) : g.live.pts) ?? g.live.glow }
      }
      else if (g.kind === 'erase') for (const s of all) this.eraseAt(s.clientX, s.clientY)
      else if (g.kind === 'fit') this.stretch(g, e)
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
    if (l.snapped && l.loose) {
      // Resting at a corner on the way round isn't the end of it: go on drawing.
      const s = all[all.length - 1], n = l.pts.length
      if (dist(s.clientX - o.x, s.clientY - o.y, l.pts[n - 3], l.pts[n - 2]) > 12) l.snapped = undefined
    }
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
    }
    // Holding still at the end of a stroke tidies it into a shape, or rubs out what was scribbled over.
    const now = l.at[l.at.length - 1]
    clearTimeout(l.held)
    if ((l.area || this.prefs.snapShapes || this.prefs.scribble) && now - (l.asked ?? -1e4) > 300)
      l.held = window.setTimeout(() => { l.asked = l.at[l.at.length - 1]; this.snap(l) }, Math.max(0, (l.area ? HOLD_AREA_MS : HOLD_MS) - (now - this.restedSince(l))))
  }
  /** Since when the pen has stayed in one small space. Hands shake, so it is never quite still, but slow careful drawing soon leaves a space this small. */
  private restedSince(l: Live): number {
    const room = l.area ? 16 : 9
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, since = l.at[l.at.length - 1]
    for (let i = l.at.length - 1; i >= 0; i--) {
      const x = l.pts[i * 3], y = l.pts[i * 3 + 1]
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      if (x1 - x0 > room || y1 - y0 > room) break
      since = l.at[i]
    }
    return since
  }

  /** Where the browser expects the pen to be by the time this is on the glass. Drawn, but never kept. */
  private foresee(l: Live, e: PointerEvent) {
    const o = l.layer.origin()
    l.ahead = l.ruled || l.area || l.pen !== 'marker' ? [] : (e.getPredictedEvents?.() ?? []).slice(0, 3).map(p => ({ x: p.clientX - o.x, y: p.clientY - o.y, p: this.pressure(p), t: p.timeStamp }))
  }

  /** The pen has come to rest. Was it scribbling something out, or drawing a shape? */
  private snap(l: Live) {
    if (this.gesture?.kind !== 'pen' || this.gesture.live !== l) return
    const p = pairs(l.pts), marker = l.pen === 'marker'
    if (this.prefs.scribble && !marker && !l.fade && !l.hub && isScribble(p)) {
      const out = this.struck(l.layer, p)
      if (out.length) {
        this.gesture = { kind: 'spent' }
        this.doc.change(out, [])
        this.toast(out.length === 1 ? 'Scribbled out.' : `Scribbled out ${out.length} marks.`, { label: 'Undo', run: () => this.undo() }, 4000)
        return this.drawLiveSoon()
      }
    }
    if (!l.area && !this.prefs.snapShapes) return
    const g = l.area ? perfect(p, true) : marker ? perfect(p, false) : wavy(p) ?? arrow(p) ?? perfect(p, false)
    if (!g || ((l.hub || (marker && !l.area)) && g.kind !== 'line')) return
    const b = edges(p), base = { id: '', z: 0, layer: l.layer.key, type: 'stroke' as const, pen: l.pen, ...l.style, sim: false, smooth: 0 }
    l.loose = g.kind === 'line' || gap(p[0], p[p.length - 1]) > 0.35 * Math.max(b.w, b.h)
    if (l.area && g.kind !== 'line') l.snapped = { ...base, area: true, pts: flat3(g.pts) }
    else if (marker) l.snapped = { ...base, size: this.prefs.pens.marker.size, pts: flat3(g.pts), made: 1 }
    else if (g.from && g.kind !== 'poly') l.snapped = { ...base, kind: g.kind, cut: true, from: g.from, ...(g.wave && { wave: g.wave }), pts: drawn(g.kind, [g.from[0], g.from[1]], [g.from[2], g.from[3]], l.style.size, { wave: g.wave }) }
    else l.snapped = { ...base, kind: g.kind, cut: true, pts: flat3(g.shut ? [...g.pts, g.pts[0]] : g.pts) }
    this.drawLiveSoon()
  }

  /** The ink that a scribble was meant to rub out. */
  private struck(from: Layer, p: XY[]): Item[] {
    const o = from.origin(), b = edges(p), marks: Mark[] = []
    for (const l of this.layers.values()) {
      const q = l.origin(), dx = q.x - o.x, dy = q.y - o.y
      for (const i of l.items) {
        const r = l.box(i)
        if (i.type === 'cover' || !l.shows(i) || !overlaps({ ...r, x: r.x + dx, y: r.y + dy }, b)) continue
        const t = l.tf(i), k = bounds(i), line: XY[] = i.type === 'stroke' ? pairs(i.pts) : i.type === 'shape' ? between(i.kind, [i.a.x, i.a.y], [i.b.x, i.b.y], i.size)
          : [[0.15, 0.15], [0.85, 0.15], [0.5, 0.5], [0.15, 0.85], [0.85, 0.85]].map(([u, v]) => [k.x + k.w * u, k.y + k.h * v])
        const area = i.type === 'stroke' && !!i.area
        marks.push({ item: i, marker: isMarker(i), area, at: (i.type === 'stroke' || i.type === 'shape' ? dense(line, area, 6 / t.s) : line).map(([x, y]) => [x * t.s + t.dx + dx, y * t.s + t.dy + dy]) })
      }
    }
    return meant(p, marks)
  }

  private constrain(a: Pt, b: Pt, line = false): Pt {
    const kind = line ? 'line' : this.prefs.tool === 'cover' ? 'rect' : this.prefs.shape.kind
    if (isLine(kind)) {
      const step = Math.PI / 12, t = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / step) * step
      const r = dist(a.x, a.y, b.x, b.y)
      return { x: a.x + r * Math.cos(t), y: a.y + r * Math.sin(t) }
    }
    const d = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
    return { x: a.x + d * Math.sign(b.x - a.x || 1), y: a.y + d * Math.sign(b.y - a.y || 1) }
  }

  private up = (e: PointerEvent) => {
    const g = this.gesture
    this.letGo()
    this.gesture = null
    this.bar.stepAside(null)
    if (!g) return
    if (g.kind === 'pen') { if (this.commitPen(g.live) && g.live.pen !== 'marker' && !g.live.fade) this.checkContrast(g.live.style.color, e) }
    // A click on its dots or frame, without pulling, picks the shape.
    else if ((g.kind === 'move' && g.start.every(i => this.doc.get(i.id) === i)) || (g.kind === 'fit' && this.doc.get(g.item.id) === g.item)) { this.doc.end(); if (this.prefs.tool !== 'select') this.pick(e.clientX, e.clientY) }
    else if (g.kind === 'move' || g.kind === 'scale') { this.resettle(g.start); this.doc.end(); this.rejudge(g.start.map(i => this.doc.get(i.id)).filter(i => !!i)) }
    else if (g.kind === 'fit') { this.doc.end(); const i = this.doc.get(g.item.id); if (i) this.rejudge([i]) }
    else if (g.kind === 'erase') this.doc.end()
    else if (g.kind === 'lasso') { this.closeLasso(g); if (!this.selection.size && g.loop.every(p => dist(p.x, p.y, g.loop[0].x, g.loop[0].y) < 5)) this.env.grab?.({ x: e.clientX, y: e.clientY }) }
    else if (g.kind === 'press') { const made = this.pressed(g); this.doc.change([], [this.home(g.layer, made)]) }
    else if (g.kind === 'write') this.write(g.tool, g.layer, g.a, g.at, Math.abs(g.b.x - g.a.x))
    else if (g.kind === 'shape' || g.kind === 'cover') {
      const { a, b, layer } = g
      const box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
      if (Math.max(box.w, box.h) < 5) {
        if (g.kind === 'cover') { const c = this.hit(e.clientX, e.clientY, 2); if (c?.type === 'cover') this.flip(c.id) }
        else this.pick(e.clientX, e.clientY)
      } else if (g.kind === 'cover') {
        this.doc.change([], [this.home<Cover>(layer, { id: '', z: 0, layer: layer.key, color: '#c9d6e8', type: 'cover', at: { x: box.x, y: box.y }, w: Math.max(16, box.w), h: Math.max(16, box.h), open: false })])
      } else {
        this.place(layer, { id: '', z: 0, layer: layer.key, ...make(this.prefs.shape, a, b) }, g.kind === 'shape' && g.glow)
        if (this.prefs.shape.pen !== 'marker') this.checkContrast(this.prefs.shape.color, e)
      }
    }
    this.drawLiveSoon()
  }

  /**
   * Handwriting is kept as the hand made it: the pen's own trail and pressure,
   * drawn with a light steadying. From 2.0.0 to 2.1.0 it was reshaped first
   * (hand.ts), and Kalyan found that it no longer looked like his writing. Ink
   * from then, and the highlighter, are still drawn that way.
   */
  private liveStroke(l: Live, done = false): Stroke {
    const base = { id: '', z: 0, layer: l.layer.key, type: 'stroke' as const, pen: l.pen, ...l.style }
    if (l.area) return { ...base, pen: 'marker', pts: l.pts, sim: false, smooth: 0.45, area: true }
    // A pad whose driver sends no pressure reports one constant value.
    if (l.pen !== 'marker') return { ...base, pts: l.pts, sim: l.flat && !l.ruled, smooth: this.prefs.smooth }
    if (l.ruled) return { ...base, pts: l.pts, sim: false, smooth: 0, made: 1 }
    const raw: Sample[] = l.at.map((t, i) => ({ x: l.pts[i * 3], y: l.pts[i * 3 + 1], p: 0.5, t }))
    if (!done) raw.push(...l.ahead)
    return { ...base, pts: shape(raw, { pen: 'marker', size: l.style.size, smooth: this.prefs.smooth, sim: false, pace: 0.5 }, !done), sim: false, smooth: 0, made: 1 }
  }

  /** Keep a finished stroke. False if it turned out to be only a click. */
  private commitPen(l: Live): boolean {
    clearTimeout(l.held)
    let s: Stroke | null = l.snapped ?? this.liveStroke(l, true)
    if (l.area && !l.snapped) {
      s = region(s, this.prefs.pens.marker.size)
      // Not a loop but a swipe, so it is a line of highlighter like any other.
      if (s && !s.area) { l.area = undefined; l.style = { ...l.style, size: this.prefs.pens.marker.size }; s = this.liveStroke(l, true) }
      if (!s) { if (this.pointer) this.pick(this.pointer.x, this.pointer.y); return false }
    }
    if (l.fade) { this.fading.push({ layer: l.layer, item: s, t: performance.now() }); return true }
    if (!l.hub) { const made = this.place(l.layer, s, l.glow); this.when.set(made.id, performance.now()); return true }
    const first = this.home(l.layer, s)
    if (this.night) this.lit.set(first.id, l.glow)
    // Repeats share the first one's place, so the whole figure moves as one.
    const to = this.layer(first.layer) ?? l.layer, o = l.layer.origin(), p = to.origin(), hub = { x: l.hub.x + o.x - p.x, y: l.hub.y + o.y - p.y }
    this.doc.change([], this.turns(hub).map((f, i) => (i ? { ...transform(first, f, 1), id: uid(), z: first.z + i } : first)))
    return true
  }
  /** Put a finished stroke on the page. `glow` is whether it seemed to lie on something dark while it was drawn. If it is a shape, its dots come out. */
  private place(layer: Layer, s: Stroke, glow: boolean): Stroke {
    if (isMarker(s)) { glow = this.onDark(layer, lookUnder(s)) ?? glow; if (glow) s = { ...s, glow: true } } else if (glow && !this.night) s = { ...(s as Stroke), onDark: true }
    const made = this.home(layer, s)
    if (isMarker(made) || this.night) this.lit.set(made.id, glow)
    this.fitted = isFormed(made) ? made.id : null
    this.doc.change([], [made])
    return made
  }

  /** Highlight printed words, given as boxes in the window, one for each line of them. One undo takes it all away. */
  highlight(lines: Rect[]) {
    const { color, alpha, finish } = this.prefs.pens.marker
    const made = lines.map(r => {
      const layer = this.layerAt(r.x + r.w / 2, r.y + r.h / 2), o = layer.origin(), y = r.y + r.h / 2 - o.y, n = Math.max(1, Math.round(r.w / 12)), pts: number[] = []
      for (let i = 0; i <= n; i++) pts.push(r.x - o.x + (r.w * i) / n, y, 0.5)
      let s: Stroke = { id: '', z: 0, layer: layer.key, type: 'stroke', pen: 'marker', color, ...(finish && { finish }), alpha, size: Math.max(5, r.h * 0.92), pts, sim: false, smooth: 0 }
      const glow = this.onDark(layer, lookUnder(s)) ?? false
      if (glow) s = { ...s, glow: true }
      this.lastAnchor = null
      const it = this.home(layer, s)
      this.lit.set(it.id, glow)
      return it
    })
    this.lastAnchor = null
    if (made.length) this.doc.change([], made)
  }

  /* ---------- resizing a shape by its dots ---------- */

  /** The shape that was just made. Its dots are out until something else is pressed. */
  private fitted: string | null = null
  private get penning() { return isPen(this.prefs.tool) || this.prefs.tool === 'fade' }
  /** The shape whose dots are out: the one just made, or the only thing selected. */
  private get target(): Stroke | Shape | null {
    const i = (this.fitted && this.doc.get(this.fitted)) || (this.selection.size === 1 ? this.selected()[0] : null)
    return i && this.mode === 'draw' && !this.hidden && isFormed(i) && this.visible(i) ? i : null
  }
  /** Where its dots are in the window, and the frame or line that joins them. */
  private handles(i: Stroke | Shape): { dots: [Dot, number, number][]; frame?: Rect; line?: XY[]; stems?: [XY, XY][] } | null {
    const l = this.on(i)
    if (!l?.items.includes(i)) return null
    const t = l.tf(i), o = l.origin(), to = (x: number, y: number): XY => [x * t.s + t.dx + o.x, y * t.s + t.dy + o.y], dots = dotsOf(i), ends = endsOf(i)
    if (ends && this.penning) {
      // The next line may well begin just where this one ended, as in a tree. So for a pen the dots stand a little way beyond the ends.
      const a = to(...ends[0]), b = to(...ends[1]), far = (17 + (i.size * t.s) / 2) / (gap(a, b) || 1), u = (b[0] - a[0]) * far, v = (b[1] - a[1]) * far, p: XY = [a[0] - u, a[1] - v], q: XY = [b[0] + u, b[1] + v]
      return { dots: [['a', ...p], ['b', ...q]], stems: [[a, p], [b, q]] }
    }
    if (ends) return { dots: dots.map(([k, x, y]) => [k, ...to(x, y)]), line: (i.kind === 'curve' ? bow(ends[0], ends[1], (i as Stroke).bend ?? 0) : ends).map(q => to(q[0], q[1])) }
    const pad = (i.type === 'stroke' && i.area ? 0 : (i.size * t.s) / 2) + (this.penning ? 12 : 5), b = boxOf(i), [x, y] = to(b.x, b.y), frame = { x: x - pad, y: y - pad, w: b.w * t.s + 2 * pad, h: b.h * t.s + 2 * pad }
    // On something small the dots in the middle of its sides would crowd the corners.
    // With a pen in hand the middles are left out too: that is just where an arrow would start from a circle.
    const roomy = (k: Dot) => k.length > 1 || (!this.penning && (/n|s/.test(k) ? frame.w : frame.h) > 46)
    return { frame, dots: dots.filter(d => roomy(d[0])).map(([k, u, v]) => { const q = to(u, v); return [k, q[0] + (k.includes('w') ? -pad : k.includes('e') ? pad : 0), q[1] + (k.includes('n') ? -pad : k.includes('s') ? pad : 0)] }) }
  }
  private dotAt(i: Stroke | Shape, x: number, y: number): Dot | 'move' | null {
    const h = this.handles(i)
    if (!h) return null
    const [k, far] = h.dots.map(d => [d[0], Math.hypot(d[1] - x, d[2] - y)] as const).reduce((a, b) => (b[1] < a[1] ? b : a))
    if (far <= (this.penning ? 9 : 13)) return k
    // The next stroke may well begin on the edge of the last, so a pen takes hold of nothing but dots.
    if (this.penning) return null
    if (h.line) return h.line.some((q, n) => n && segDist(x, y, h.line![n - 1][0], h.line![n - 1][1], q[0], q[1]) < 7) ? 'move' : null
    const f = h.frame!, off = Math.max(f.x - x, x - f.x - f.w, f.y - y, y - f.y - f.h)
    return Math.abs(off) < 5 ? 'move' : null
  }
  /** A press on a dot pulls the shape, and one on its frame moves it. */
  private grab(e: PointerEvent): boolean {
    const i = this.target, k = i && this.dotAt(i, e.clientX, e.clientY), layer = i && this.on(i), p = i && this.local(i, e.clientX, e.clientY)
    if (!i || !k || !layer || !p) return false
    this.doc.begin()
    if (k === 'move') this.gesture = { kind: 'move', layer, from: this.at(e, layer), start: [i] }
    else { const d = dotsOf(i).find(d => d[0] === k)!; this.gesture = { kind: 'fit', layer, dot: k, item: i, off: { x: d[1] - p.x, y: d[2] - p.y } } }
    return true
  }
  private stretch(g: Extract<Gesture, { kind: 'fit' }>, e: PointerEvent) {
    const now = this.doc.get(g.item.id), p = now && this.local(now, e.clientX, e.clientY)
    if (p) this.replace([g.item], i => refit(i as Stroke | Shape, g.dot, p.x + g.off.x, p.y + g.off.y, e.shiftKey))
  }
  /** A click on a shape, with a tool that makes them, picks it up again. */
  private pick(x: number, y: number) {
    const find = (is: (i: Stroke | Shape, p: { x: number; y: number; s: number }) => boolean) => {
      for (let n = this.doc.items.length - 1; n >= 0; n--) { const i = this.doc.items[n], p = isFormed(i) && this.visible(i) && this.local(i, x, y); if (p && is(i as Stroke, p)) return i }
      return undefined
    }
    const i = find((i, p) => touches(i, p.x, p.y, 9 / p.s)) ?? find((i, p) => { const b = !endsOf(i) && boxOf(i); return !!b && p.x > b.x && p.y > b.y && p.x < b.x + b.w && p.y < b.y + b.h })
    this.fitted = null
    this.selection = new Set(i ? [i.id] : [])
    this.drawLiveSoon(); this.emit()
  }
  private pointing: string | null = null
  /** Show what a press here would do. */
  private point(e: PointerEvent) {
    const i = this.target, k = i ? this.dotAt(i, e.clientX, e.clientY) : null
    if (k === this.pointing) return
    this.pointing = k
    if (!k) return this.bar.cursor()
    this.setCursor({ nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', a: 'grab', b: 'grab', m: 'grab', move: 'move' }[k])
  }
  private drawHandles(c: CanvasRenderingContext2D, i: Stroke | Shape) {
    const h = this.handles(i)
    if (!h) return
    for (const [w, col] of [[4, 'rgba(255,255,255,.8)'], [1.5, '#b0135a']] as const) if (h.frame) { c.lineWidth = w; c.strokeStyle = col; c.strokeRect(h.frame.x, h.frame.y, h.frame.w, h.frame.h) }
    for (const [a, b] of h.stems ?? []) for (const [w, col] of [[4, 'rgba(255,255,255,.8)'], [1.5, '#b0135a']] as const) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke() }
    c.fillStyle = '#fff'; c.strokeStyle = '#b0135a'; c.lineWidth = 2
    for (const [k, x, y] of h.dots) { c.beginPath(); c.arc(x, y, k === 'm' ? 4.5 : 5.5, 0, 7); c.fillStyle = k === 'm' ? '#ffe3a3' : '#fff'; c.fill(); c.stroke() }
  }

  /* ---------- neatening ---------- */

  private static writes(i: Item): i is Stroke { return i.type === 'stroke' && i.pen !== 'marker' && !i.kind }

  /** Neaten what is selected, or everything on show. Only ever when asked: what has been written stays where it was written. */
  neatenNow(amount = 0.75) {
    const all = (this.selection.size ? this.selected() : this.doc.items.filter(i => this.visible(i))).filter(Writer.writes)
    if (!all.length) return this.toast('There is no handwriting here to neaten.')
    this.doc.begin()
    for (const g of this.together(all)) this.neaten(g, amount)
    this.doc.end()
    this.toast('Neatened.', { label: 'Undo', run: () => this.doc.undo() })
  }

  /** Items that share a home: those in the same box, and on our own pages those on the same page. */
  private pageOf(i: Item) { return `${this.homeOf(i)}|${i.anchor?.path.startsWith('[data-') ? i.anchor.path : ''}` }
  private together(all: Stroke[]): Stroke[][] {
    const groups = new Map<string, Stroke[]>()
    for (const i of all) { const k = this.pageOf(i), g = groups.get(k); if (g) g.push(i); else groups.set(k, [i]) }
    return [...groups.values()]
  }
  /** Handwriting in its layer's own space, so writing done at different zooms is compared fairly, and where a printed line lies there. */
  private laid(group: Stroke[]) {
    const l = this.on(group[0])
    if (!l) return null
    l.measure()
    const o = l.origin(), ts = group.map(i => l.tf(i)), first = l.box(group[0])
    const flat = group.map((i, n) => ({ made: i.made, color: i.finish ? `${i.color} ${i.finish}` : i.color, pts: i.pts.map((v, j) => (j % 3 === 0 ? v * ts[n].s + ts[n].dx : j % 3 === 1 ? v * ts[n].s + ts[n].dy : v)) }))
    const line = this.env.line && ((y: number) => { const at = this.env.line!(o.x + first.x + first.w / 2, o.y + y); return at === null ? null : at - o.y })
    return { l, ts, flat, line }
  }

  private neaten(group: Stroke[], amount: number) {
    const at = this.laid(group)
    if (!at) return
    const { ts, flat, line } = at, done = tidy(flat, amount, { line }), del: Item[] = [], add: Item[] = []
    group.forEach((i, n) => {
      if (!this.doc.has(i.id)) return
      const t = ts[n], pts = done[n].map((v, j) => (j % 3 === 2 ? v : Math.round(((v - (j % 3 ? t.dy : t.dx)) / t.s) * 100) / 100))
      if (pts.every((v, j) => Math.abs(v - i.pts[j]) < 0.05)) return
      del.push(i); add.push({ ...i, pts })
    })
    if (add.length) this.doc.change(del, add)
  }

  /* ---------- handwriting into type ---------- */

  /** Some handwriting is being read just now. */
  private reading = false
  /** When each stroke was made, for those made since this was opened. */
  private when = new Map<string, number>()
  /** What was read here, by the words it became, so that it shows when some are put right. */
  private heard = new Map<string, string>()
  /** Ink that couldn't be read. It isn't tried again unless it is selected. */
  private unread = new Set<string>()
  /** Whether handwriting is selected, and there is something here that can read it. */
  get canConvert() { return !!this.env.read && this.canNeaten }

  /** What was written last and is still ink: back to a pause, another page, or words that have been converted already. */
  private lately(): Stroke[] {
    const seen = (i: Item) => { const l = this.on(i), o = l?.origin(), b = l?.box(i); return !!l && !!o && !!b && o.x + b.x < innerWidth && o.x + b.x + b.w > 0 && o.y + b.y < innerHeight && o.y + b.y + b.h > 0 }
    const out: Stroke[] = []
    for (const i of [...this.doc.items].reverse()) {
      if (out.length > 1500) break
      if (this.heard.has(i.id) && out.length) break
      if (!Writer.writes(i) || this.unread.has(i.id) || !this.visible(i) || !seen(i) || (out.length && this.pageOf(i) !== this.pageOf(out[0]))) continue
      out.push(i)
    }
    out.reverse()
    const at = out.length ? this.laid(out) : null
    return at ? latest(at.flat, out.map(i => this.when.get(i.id))).map(n => out[n]) : []
  }

  /**
   * Have handwriting read, and set its words in handwritten lettering where it
   * stood: what is selected, or else what was written last. What can't be read
   * stays ink.
   */
  async convertNow() {
    if (!this.env.read || this.reading || this.gesture) return
    const chosen = this.selected().filter(Writer.writes), all = chosen.length ? chosen : this.selection.size ? [] : this.lately()
    if (!all.length) return this.toast(this.selection.size ? 'There is no handwriting in what is selected.' : this.doc.items.some(i => this.unread.has(i.id) && this.visible(i)) ? 'What is left as ink couldn’t be read. Select it to try again.' : 'There is no handwriting left here to convert.')
    const letters = this.prefs.words
    this.reading = true
    const slow = setTimeout(() => this.toast('Reading your handwriting…', undefined, 2e5), 350)
    let aside = ''
    try {
      const jobs = this.together(all).flatMap(group => {
        const at = this.laid(group)
        if (!at) return []
        const kin = this.doc.items.flatMap(i => (i.type === 'text' && i.font === letters.font && i.face === letters.face && this.pageOf(i) === this.pageOf(group[0]) ? [i.size * at.l.tf(i).s] : []))
        return [{ group, ts: at.ts, flat: at.flat, kin, of: plan(at.flat, at.line) }]
      })
      const [said] = await Promise.all([Promise.all(jobs.map(j => hear(j.of, j.flat, lines => this.env.read!(lines, t => { aside = t })))), loadFace(needs(letters)), document.fonts.load(textFont({ size: 20, ...letters }))])
      const del: Item[] = [], add: TextItem[] = [], type = lettering(letters.font, letters.face), unsure: { id: string; at: number; was: string; or: string[]; by: number }[] = []
      let stepped = false, left = 0, sums = false
      jobs.forEach(({ group, ts, flat, kin, of }, n) => {
        const kept = said[n].filter(s => !s.said.text)
        for (const { piece } of kept) for (const i of piece.strokes) this.unread.add(group[i].id)
        sums ||= kept.some(s => s.said.formula); left += kept.filter(s => !s.said.formula).length
        for (const { piece: p, text, doubts, x, y, size } of typeset(of, said[n], type, kin)) {
          const was = p.strokes.map(i => group[i]), i = was[0], t = ts[p.strokes[0]], to = (v: number) => Math.round(v * 100) / 100
          // It may have been rubbed out or moved while it was being read.
          if (was.some(s => this.doc.get(s.id) !== s)) continue
          stepped ||= p.stepped && /\d|\b(?![ai]\b)[a-z]\b/i.test(text)
          const id = uid(), words = text.split(' ')
          del.push(...was); this.heard.set(id, text)
          add.push({
            id, z: Math.max(...was.map(s => s.z)), layer: i.layer, ...(i.anchor && { anchor: i.anchor }), ...(i.slide !== undefined && { slide: i.slide }),
            type: 'text', at: { x: to((x - t.dx) / t.s), y: to((y - t.dy) / t.s) }, text, size: to(size / t.s), ...letters, ...lookOf(flat[p.strokes[0]].color), ...(i.onDark && { onDark: true }),
          })
          for (const d of doubts) if (words[d.at]) unsure.push({ id, at: d.at, was: bare(words[d.at]), or: d.or.map(bare), by: d.by })
        }
      })
      if (!add.length) return this.toast(sums && !left ? 'That is a formula, so it is still ink.' : 'That couldn’t be read, so it is still ink.')
      // What was selected stays selected, with the words in place of the ink, ready to be moved or resized.
      if (chosen.length && del.some(i => this.selection.has(i.id))) { for (const i of del) this.selection.delete(i.id); for (const i of add) this.selection.add(i.id) }
      this.doc.change(del, add)
      // The four likeliest mistakes, in the order they are read. A word that stands there twice is told by the one before it.
      const words = add.flatMap(i => i.text.toLowerCase().split(' ').map(bare)), before = (u: { id: string; at: number; was: string }) => (words.filter(w => w === u.was.toLowerCase()).length > 1 && u.at ? `${add.find(i => i.id === u.id)!.text.split(' ')[u.at - 1]} ` : '')
      const picks = unsure.flatMap((u, n) => u.or.map((now, r) => ({ n, by: u.by + r, label: `${before(u)}${u.was} → ${now}`, run: () => this.swap(u.id, u.at, now) }))).sort((a, b) => a.by - b.by).slice(0, 4).sort((a, b) => a.n - b.n || a.by - b.by)
      const how = left ? `${left === 1 ? 'One part' : `${left} parts`} couldn’t be read and ${left === 1 ? 'is' : 'are'} still ink.` : sums ? 'The formula is as you wrote it.' : stepped ? 'Powers and small numbers come out level, so check those.' : ''
      this.toast(['Converted.', aside, how, picks.length ? 'Tap to change:' : how || aside ? '' : chosen.length ? 'Double-click the words to correct them.' : ''].filter(Boolean).join(' '), { label: 'Undo', run: () => this.undo() }, picks.length ? 20000 : 8000, picks)
    } catch (e) { this.toast((e as Error).message || 'That couldn’t be read just now.', undefined, 9000) } finally { clearTimeout(slow); this.reading = false }
  }
  /** Put another reading of a word in its place. */
  private swap(id: string, at: number, now: string) {
    const it = this.doc.get(id)
    // It may have been typed over since.
    if (it?.type !== 'text' || it.text !== this.heard.get(id)) return
    const text = it.text.split(' ').map((w, i) => (i === at ? w.replace(bare(w), () => now) : w)).join(' ')
    this.doc.change([it], [{ ...it, text }]); this.putRight(id, text)
  }
  /** Learn from words that were read wrongly. */
  private putRight(id: string, now: string) {
    const was = this.heard.get(id)
    if (was === undefined) return
    this.heard.set(id, now); this.env.taught?.(was, now)
  }

  /* ---------- muggu: strokes repeated around a centre ---------- */

  /** The centre, as a fraction of the page, so every page has it in the same spot. */
  private hub: Pt = { x: 0.5, y: 0.5 }
  private get mirrored() { return this.prefs.mirror > 0 && isPen(this.prefs.tool) && this.prefs.tool !== 'marker' }
  private sheetAt(x: number, y: number): Rect {
    const el = this.env.kind === 'sheet' ? this.under(() => sheetUnder(document.elementFromPoint(x, y))) : null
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

  /** The colour last written in on each kind of page, and whether changing over has been turned down. */
  private suit = { dark: '#ffffff', light: '#1d2f8f', said: false, off: false }
  /** White ink doesn't show on a white slide, nor blue on a black one. With both in sight, the pen takes up the colour it last had on this kind. */
  private suited(e: PointerEvent) {
    const now = this.color
    if (!now || ownColours(this.finish) || this.suit.off || !this.env.suits?.()) return
    const dark = this.under(() => darkAt(e.clientX, e.clientY)), light = luminance(now), here = dark ? 'dark' : 'light'
    if (dark ? light >= 0.22 : light <= 0.72) { this.suit[here] = now; return }
    this.setColor(this.suit[here])
    if (this.suit.said) return
    this.suit.said = true
    this.toast(`That colour wouldn’t show on a ${dark ? 'black' : 'white'} slide, so the pen changed. It changes back on the other.`, { label: 'Don’t do this', run: () => { this.suit.off = true; this.setColor(now) } }, 7000)
  }
  private judged = new Set<string>()
  /** Say so when the ink can barely be seen, such as black on a black slide. Once for each colour and slide. */
  private checkContrast(ink: string, e: PointerEvent) {
    const key = `${this.slide}|${ink}`
    if (this.judged.has(key) || this.glassOnly || ownColours(this.finish)) return
    this.judged.add(key)
    const dark = this.under(() => darkAt(e.clientX, e.clientY)), light = luminance(ink)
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
    const l = this.on(item)
    if (!l || !l.items.includes(item) || !l.shows(item) || !l.reaches(x, y)) return null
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
        for (const pts of left) { const id = uid(), lit = this.lit.get(it.id); if (lit !== undefined) this.lit.set(id, lit); add.push({ ...piece(it, pts.map(v => Math.round(v * 100) / 100)), id }) }
      } else del.push(it)
    }
    this.doc.change(del, add)
  }

  selected(): Item[] { return this.doc.items.filter(i => this.selection.has(i.id)) }
  private selectionBox(items = this.selected()): { layer: Layer; box: Rect } | null {
    // Measured on the first item's layer; the others may scroll with something else.
    let box: Rect | null = null, layer: Layer | undefined, o: Pt = { x: 0, y: 0 }
    for (const i of items) {
      const l = this.on(i)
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
      const l = this.on(it)!
      this.doc.begin(); this.gesture = { kind: 'move', layer: l, from: this.at(e, l), start: [it] }
    } else this.gesture = { kind: 'lasso', layer, loop: [this.at(e, layer)] }
    this.emit()
  }

  private closeLasso(g: { layer: Layer; loop: Pt[] }) {
    const o = g.layer.origin()
    for (const l of this.layers.values()) {
      const q = l.origin(), sx = q.x - o.x, sy = q.y - o.y
      for (const it of l.items) {
        if (!l.shows(it)) continue
        const t = l.tf(it), pts = samples(it)
        const inside = pts.filter(p => { const x = p.x * t.s + t.dx, y = p.y * t.s + t.dy; return l.reaches(q.x + x, q.y + y) && inPolygon(x + sx, y + sy, g.loop) }).length
        if (inside > pts.length * 0.6) this.selection.add(it.id)
      }
    }
    this.emit()
  }

  /** How an item's own numbers relate to `layer`, which may not be the one it is on. */
  private tfOn(i: Item, layer: Layer) {
    const l = this.on(i) ?? layer, t = l.tf(i)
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
    const sel = this.selectionBox(now)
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
    if (it && it.type === kind) { if (it.type !== 'text') this.edit(it); else if (!this.tick(it, at)) { const n = this.textAt(it, at.x, at.y).at; this.edit(it, [n, n]) } }
    else if (kind === 'text' && this.env.type?.(at, wide > 60 ? wide : 0)) return
    else {
      const base = { id: '', z: 0, layer: layer.key }
      this.edit(kind === 'text'
        ? { ...base, type: 'text', color: this.prefs.text.color, at: { x: p.x, y: p.y - this.prefs.text.size * 0.7 }, text: '', size: this.prefs.text.size, font: this.prefs.text.font, ...(this.prefs.text.face && { face: this.prefs.text.face }), ...(this.prefs.text.finish && { finish: this.prefs.text.finish }),
          ...(this.prefs.text.bold && { bold: true as const }), ...(wide > 60 ? { w: wide } : this.env.kind === 'sheet' && { w: this.lineRoom(at) }) }
        : { ...base, type: 'note', color: this.prefs.note.color, at: p, w: 210, text: '', ...(this.prefs.note.face && { face: this.prefs.note.face }) })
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
  private dbl = (e: MouseEvent) => { if (this.prefs.tool === 'select') this.amend(e.clientX, e.clientY) }
  /** Type over the words at this point, if there are any, beginning with the word that lies there. */
  amend(x: number, y: number): boolean {
    const it = this.hit(x, y, 4)
    if (it?.type !== 'text' && it?.type !== 'note') return false
    this.selection.clear(); this.edit(it, it.type === 'text' ? this.textAt(it, x, y).word : undefined)
    return true
  }
  /** Which letter of its text lies at a point of the window, and where the word around it begins and ends. */
  private textAt(it: TextItem, x: number, y: number): { at: number; word: [number, number] } {
    const p = this.local(it, x, y), n = it.text.length
    if (!p) return { at: n, word: [n, n] }
    let from = 0, line = { text: '', x: 0, font: '' }, start = 0
    for (const l of layText(it)) {
      const at = it.text.indexOf(l.text, from)
      if (at < 0) continue
      from = at + l.text.length; line = l; start = at
      if (p.y - it.at.y < l.y + l.h) break
    }
    const word = /[\p{L}\p{M}\p{N}'’]/u, room = p.x - it.at.x - line.x
    let k = 0
    while (k < line.text.length && textWidth(line.text.slice(0, k + 1), line.font) < room) k++
    let a = k, b = k
    while (a > 0 && word.test(line.text[a - 1])) a--
    while (b < line.text.length && word.test(line.text[b])) b++
    return { at: start + k, word: [start + a, start + b] }
  }

  /** What is being typed over just now. The box shows it, so it isn't drawn as well. */
  private editing = ''
  private edit(was: TextItem | Note, pick?: [number, number]) {
    let item = was, worn = '', lie = '', altered = false
    const layer = this.on(item)!, isNew = !item.id, { words } = this.prefs
    // Words that stand on a line of their own are done with when Return is pressed.
    const single = !isNew && item.type === 'text' && (item.font === 'hand' || (item.font === words.font && item.face === words.face)) && !item.w && !item.text.includes('\n')
    const swap = (id: string) => { this.editing = id; this.spread(); layer.redraw() }
    const el = document.createElement('textarea')
    el.className = `editor ${item.type}`
    if (item.type === 'text' && item.w) el.classList.add('wraps')
    el.value = item.text; el.rows = 1; el.spellcheck = false
    el.setAttribute('aria-label', item.type === 'text' ? 'Text' : 'Note')
    el.placeholder = item.type === 'text' ? 'Type here' : 'Write a note'
    const place = () => {
      const o = layer.origin(), t = isNew ? { s: 1, dx: 0, dy: 0 } : layer.tf(item), size = item.type === 'text' ? item.size : NOTE_FONT
      const font = item.type === 'text' ? textFont({ ...item, size: size * t.s }) : noteFont(item, size * t.s)
      // The words in the box lie exactly where they are drawn on the page, with some room around for tall letters.
      const pad = item.type === 'text' ? Math.round(size * t.s * 0.2) : 0, low = item.type === 'text' ? sag(font) : 0
      Object.assign(el.style, {
        left: `${o.x + item.at.x * t.s + t.dx - pad}px`, top: `${o.y + item.at.y * t.s + t.dy - pad - low}px`, font,
        lineHeight: String(LINE), color: item.type === 'text' ? (this.night ? atNight(item) : item).color : luminance(item.color) > 0.45 ? '#17213a' : '#fff',
        ...(item.type === 'note' && { background: item.color }), width: item.w ? `${item.w * t.s + pad * 2}px` : '',
        padding: item.type === 'note' ? `${NOTE_PAD * t.s}px` : `${pad}px`,
      })
      el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'
      // The cloth begins where it does on the page, so nothing moves when the box closes.
      lie = `${pad}px ${pad + low}px / ${reach(size * t.s).map(v => `${v}px`).join(' ')}`
      dress()
    }
    /** Gold is gold while it is being typed, too. */
    const dress = () => {
      const f = item.type === 'text' ? finishOf(item.finish) : undefined, night = this.night || !!item.onDark, ink = (this.night ? atNight(item) : item).color, now = f ? `${f.id} ${ink} ${night} ${lie}` : ''
      if (now === worn || item.type !== 'text') return
      worn = now
      if (!f) { el.classList.remove('worn'); for (const k of Object.keys(styleOf(finishOf('zari')!, ink, ''))) el.style.removeProperty(k); return }
      void pictureOf(f.id, ink, night).then(url => { if (worn === now) { el.classList.add('worn'); for (const [k, v] of Object.entries(styleOf(f, ink, url, night, lie))) el.style.setProperty(k, v) } })
    }
    let open = true
    const done = () => {
      if (!open) return
      open = false; this.editor = null; el.remove()
      const text = el.value.replace(/\s+$/, '')
      if (!isNew) swap('')
      this.emit()
      if (isNew) {
        if (!text) return
        const made = { ...item, text } as TextItem | Note
        this.lastAnchor = null
        this.doc.change([], [this.home(layer, made)])
      } else if (!text) this.doc.change([was], [])
      else if (text !== was.text || altered) { this.doc.change([was], [{ ...item, text }]); if (text !== was.text) this.putRight(was.id, text) }
    }
    el.addEventListener('input', place)
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || item.type !== 'text' || e.isComposing) return
      if (single) { e.preventDefault(); return done() }
      // Carry a list on to the next line, and end it on an empty one.
      const from = el.value.lastIndexOf('\n', el.selectionStart - 1) + 1, line = el.value.slice(from, el.selectionStart), m = line.match(/^(\s*)(-|•|\*|\[[ xX]?\])(\s+)/)
      if (!m) return
      e.preventDefault()
      if (line.length === m[0].length) el.setRangeText('', from, el.selectionStart, 'end')
      else el.setRangeText(`\n${m[1]}${m[2].startsWith('[') ? '[ ]' : m[2]}${m[3]}`, el.selectionStart, el.selectionEnd, 'end')
      place()
    })
    // A slider in the tray has the keys for a moment. The box stays open, and they come back to it.
    el.addEventListener('blur', e => { if (!this.bar.holds(e.relatedTarget as Node | null)) done() })
    for (const t of ['keydown', 'keyup', 'keypress'] as const) el.addEventListener(t, ev => {
      ev.stopPropagation()
      if (t === 'keydown' && (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)))) { ev.preventDefault(); done() }
    })
    this.holder.append(el)
    this.editor = { el, place, done, item: () => item, wear: f => { item = f(item); altered = true; place(); this.emit() } }
    item = this.clothed(item, layer)
    if (!isNew) swap(item.id)
    place(); this.emit()
    // The press that opened this is still going; focusing now would be undone when it ends.
    setTimeout(() => { el.focus(); if (pick) el.setSelectionRange(...pick); place() }, 0)
  }

  /* ---------- wheel and keys ---------- */

  private wheel = (e: WheelEvent) => {
    if (e.ctrlKey) return
    this.grip = null
    // The surface covers the page, so movement meant for a scrolling box has to be handed on.
    const el = this.under(() => scrollerAt(e.clientX, e.clientY))
    if (!el) { if (this.under(() => this.env.wheel?.(e))) e.preventDefault(); return }
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1
    const x = el.scrollLeft, y = el.scrollTop
    el.scrollBy({ left: e.deltaX * k, top: e.deltaY * k, behavior: 'instant' })
    if (el.scrollLeft !== x || el.scrollTop !== y) e.preventDefault()
  }

  private key = (e: KeyboardEvent) => {
    if (this.mode !== 'draw' || this.editor || this.env.elsewhere?.()) return
    const t = e.composedPath()[0]
    // Compared by name: in full screen this may come from the page inside a frame.
    const el = t as Partial<HTMLInputElement>, typing = el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName ?? '')
    if (typing && !(this.ui.root.contains(t as Node) && el.type === 'range')) return
    if (/^(?:Page|Home|End|Arrow| )/.test(e.key)) this.grip = null
    if (this.shortcut(e)) { e.preventDefault(); e.stopImmediatePropagation() }
  }

  /** The tool in hand takes the highlighter's colours. */
  get bright() { const { tool } = this.prefs; return tool === 'marker' || tool === 'note' || tool === 'area' || (tool === 'shape' && this.shapeStyle.pen === 'marker') }

  private shortcut(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey
    if (mod && k === 'z') { if (e.shiftKey) this.redo(); else this.undo(); return true }
    if (mod && k === 'd' && this.selection.size) { this.duplicateSelection(); return true }
    if (mod || e.altKey) return false
    const turn = this.pager && { arrowright: 1, pagedown: 1, arrowleft: -1, pageup: -1 }[k]
    if (turn) { this.env.step?.(turn); return true }
    if (k === 'x' && this.pager && this.env.skip) { this.env.skip(); return true }
    if (k === 'r' && this.env.rough) { this.env.rough(); return true }
    if (k === 'k' && this.env.ready) { this.env.ready(); return true }
    if (k === 'm') { this.setPrefs({ small: !this.prefs.small }); this.bar.layout(); return true }
    if (k === 'w' && this.env.read) { void this.convertNow(); return true }
    if (k === 'escape') {
      if (this.bar.closePopover()) return true
      if (this.selection.size) { this.selection.clear(); this.drawLiveSoon(); this.emit() } else this.setMode('browse')
      return true
    }
    if (k === 'delete' || k === 'backspace') {
      const i = this.fitted && this.doc.get(this.fitted)
      if (i) { this.fitted = null; this.doc.change([i], []); return true }
      if (this.selection.size) { this.deleteSelection(); return true }
    }
    // Straight to the wavy underline, or whichever repeating line was used last.
    if (k === 'u') { if (!isWave(this.prefs.shape.kind)) this.prefs.shape.kind = 'wave'; this.setTool('shape'); return true }
    if (k === '[' || k === ']') { if (this.size) this.setSize(this.size * (k === ']' ? 1.2 : 1 / 1.2) + (k === ']' ? 0.5 : -0.5)); return true }
    if (/^[1-6]$/.test(k)) {
      const list = this.bright ? this.prefs.markerInks : this.prefs.inks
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
    const all: Rect = { x: 0, y: 0, w: innerWidth, h: innerHeight }, g = this.gesture, l = g?.kind === 'pen' && g.live.pen === 'marker' && !g.live.hub && !g.live.fade ? g.live : null
    const shape = g?.kind === 'shape' && this.prefs.shape.pen === 'marker' ? g : null, on = l?.layer ?? shape?.layer
    if (!on || this.fading.length || this.laser.length) return all
    const o = on.origin(), pts = l ? l.pts : [shape!.a.x, shape!.a.y, 0, shape!.b.x, shape!.b.y, 0], pad = (l ? l.style.size : this.prefs.shape.size + this.prefs.shape.height) + 24, step = 160
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let i = 0; i < pts.length; i += 3) { x0 = Math.min(x0, pts[i]); y0 = Math.min(y0, pts[i + 1]); x1 = Math.max(x1, pts[i]); y1 = Math.max(y1, pts[i + 1]) }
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
    const wasCoated = this.coated, wasWashed = this.washed
    this.coated = this.washed = false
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
      const made = g.live.snapped ?? this.liveStroke(g.live), hub = g.live.hub
      if (!hub) this.drawWet(c, k, made, g.live.glow)
      else for (const f of this.turns(hub)) {
        const a = f({ x: 0, y: 0 }), b = f({ x: 1, y: 0 }), d = f({ x: 0, y: 1 })
        c.save(); c.transform(b.x - a.x, b.y - a.y, d.x - a.x, d.y - a.y, a.x, a.y); this.drawWet(c, k, made, g.live.glow); c.restore()
      }
    } else if (g?.kind === 'shape') {
      into(g.layer)
      if (dist(g.a.x, g.a.y, g.b.x, g.b.y) >= 3) this.drawWet(c, k, { id: '', z: 0, layer: 'page', ...make(this.prefs.shape, g.a, g.b) }, g.glow)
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

    const sel = this.selection.size ? this.selectionBox() : null, so = sel?.layer.origin(), target = !g || g.kind === 'fit' || g.kind === 'move' ? this.target : null
    this.bar.actions(sel && so && !g ? { x: so.x + sel.box.x, y: so.y + sel.box.y, w: sel.box.w, h: sel.box.h } : null)
    if (target) { c.setTransform(k, 0, 0, k, -f.x * k, -f.y * k); this.drawHandles(c, target) }
    else if (sel) {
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
    // An empty sheet over the whole window would still cost the browser a blend on every frame, so these are there only while needed.
    for (const [c, is, was] of [[this.coat, this.coated, wasCoated], [this.wash, this.washed, wasWashed]] as const) if (is !== was) { c.style.display = is ? '' : 'none'; if (!is) c.width = c.height = 1 }
    if (this.laser.length || this.fading.length) this.drawLiveSoon()
  }

  /** Paint the stroke being made. Highlighter goes on the sheets that the finished ones are on, so that it already joins them. `c` says where. */
  private drawWet(c: CanvasRenderingContext2D, k: number, s: Stroke, dark: boolean) {
    const path = strokeShape(s)
    if (!isMarker(s)) { const i = s as Stroke; return paintStroke(c, !dark ? i : this.night ? atNight(i) : ownColours(i.finish) ? { ...i, onDark: true } : i, path) }
    const at = c.getTransform(), on = (cv: HTMLCanvasElement, x: CanvasRenderingContext2D, color: string | CanvasPattern) => {
      this.fitLive(cv, k)
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height)
      x.setTransform(at); x.fillStyle = x.strokeStyle = color; x.fill(path)
      // A region has no inside until it bends back, so its edge shows as well while it is being drawn.
      if (s.area && s.smooth) { x.lineWidth = 2.5; x.lineJoin = x.lineCap = 'round'; x.beginPath(); for (let i = 0; i < s.pts.length; i += 3) x.lineTo(s.pts[i], s.pts[i + 1]); x.stroke() }
    }
    if (dark) { on(this.coat, this.cctx, '#fff'); this.coated = true }
    on(this.wash, this.wctx, brightInk(this.wctx, s, dark, this.glassOnly)); this.washed = true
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
  p: 'pen', h: 'marker', a: 'area', e: 'eraser', b: 'stamp', s: 'select', g: 'shape', t: 'text', n: 'note', c: 'cover', l: 'laser', f: 'fade', o: 'spot',
}
/** Whether a stroke goes round something: it ends about where it began, or is a shape that does. */
const isRing = (s: Stroke, { w, h }: Rect) => {
  if (w < 24 || h < 14) return false
  if (s.kind && s.kind !== 'cut') return s.kind === 'poly' || hasInside(s.kind)
  const { pts } = s, n = pts.length
  return n > 12 && Math.hypot(pts[n - 3] - pts[0], pts[n - 2] - pts[1]) < Math.max(w, h) * 0.35
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const round = (v: number) => Math.round(v * 10) / 10
