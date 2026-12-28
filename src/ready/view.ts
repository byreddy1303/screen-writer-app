// A ready-made drawing in a note or on a page: how it is shown, typed into and moved about.
import { h } from '../app/ui'
import { compose, figureOf } from './catalogue'
import type { Kept } from './read'
import { same, toSvg, type Picture, type Scene, type Slot, type XY } from './scene'
import { attend, forget } from './tools'

/** What is kept of one: which it is, what was put into it, how large it is, and whether its answer stays in sight. */
export interface Made { fig: string; kept: Kept; k: number | null; open: boolean }
/** What the place it is in provides. */
export interface Place {
  night(): boolean
  /** The colour behind it, for what has to cover the lines of the paper. */
  paper(): string
  /** It may be changed. */
  free(): boolean
  keep(m: Partial<Made>): void
  /** Take it away, or put another like it after it. */
  drop(): void
  twin(): void
  /** The pointer has taken hold of it, to move it about the page. Left out where it has no place of its own there. */
  haul?(e: PointerEvent): void
  /** It stands in the text of a white slide. This takes it out, to be moved about there. */
  out?(): (() => void) | null
}
const tidy = (k: Kept): Kept => Object.fromEntries(Object.entries(k).filter(([, v]) => v && Object.keys(v).length))
export const usualOf = (fig: string, kept: Kept = {}) => { const { w, h: tall } = toSvg(compose(fig, kept)); return { w, h: tall } }

export class View {
  readonly art = h('div', { class: 'art' })
  readonly frame = h('div', { class: 'frame' }, this.art)
  private why = h('p', { class: 'why', hidden: true })
  made!: Made
  pic!: Picture
  scene!: Scene
  /** What it said last that could be drawn, to go on showing while something is half typed. */
  private good: { fig: string; scene: Scene } | null = null
  private tried: Kept | null = null
  /** Tried out, and not kept yet. Until it is, nothing on the page makes way for it, so that undoing it puts everything back. */
  private get draft() { return this.tried }
  private set draft(k: Kept | null) { if (k && !this.tried) this.stir(); this.tried = k; this.el.classList.toggle('trying', !!k) }
  /** About to look different. Whoever has to move what is written round it can still see where all of that is. */
  private stir() { this.el.dispatchEvent(new Event('stir', { bubbles: true })) }
  private box: HTMLInputElement | null = null
  private at: string | null = null
  private queued = 0
  private moved = false
  /** Told when it is drawn afresh. */
  onshow: (() => void) | null = null

  constructor(readonly el: HTMLElement, readonly place: Place) {
    const grip = h('div', { class: 'grip right', role: 'separator', 'aria-label': 'Make it larger or smaller', title: 'Drag to make it larger or smaller', onpointerdown: (e: Event) => this.stretch(e as PointerEvent) })
    this.frame.append(grip); el.append(this.frame, this.why)
    this.art.addEventListener('click', this.click); this.art.addEventListener('pointerdown', this.press)
    // A place that is being typed in, or a node that is being moved, must not carry the whole drawing off.
    el.addEventListener('dragstart', e => { if (this.box || this.moved || (e.target as Element).closest?.('[data-move], .grip')) { e.preventDefault(); e.stopPropagation() } }, true)
    attend(this)
  }
  destroy() { cancelAnimationFrame(this.queued); forget(this); this.box?.remove(); this.box = null }

  get kept(): Kept { return this.draft ?? this.made.kept }
  get figure() { return figureOf(this.made.fig) }
  get wrong() { return this.scene.wrong }
  /** Window pixels, and the page's own, for one unit of the drawing. */
  get scale() { return this.art.getBoundingClientRect().width / this.pic.w || 1 }
  private get unit() { return this.art.offsetWidth / this.pic.w || 1 }

  show(m: Made) {
    const was = this.made
    this.made = m
    if (was && JSON.stringify(m) === JSON.stringify(was)) return
    if (was && JSON.stringify(m.kept) !== JSON.stringify(was.kept)) this.draft = null
    this.draw()
  }
  draw = () => {
    const { fig, open } = this.made, kept = this.kept, s = compose(fig, kept)
    // Half a word is no reason to go back to the example.
    if (!s.wrong) this.good = { fig, scene: s }
    this.scene = s.wrong && this.good?.fig === fig ? { ...this.good.scene, wrong: s.wrong } : s
    this.pic = toSvg(this.scene, { night: this.place.night(), show: open, mine: kept.t, paper: this.place.paper() })
    const box = document.createElement('div'); box.innerHTML = this.pic.svg
    const svg = box.firstElementChild!, had = this.art.querySelector('svg')
    if (had) had.replaceWith(svg); else this.art.prepend(svg)
    this.el.setAttribute('aria-label', this.figure?.name ?? 'Drawing'); this.el.dataset.fig = fig
    this.why.hidden = !s.wrong; this.why.textContent = s.wrong ?? ''
    this.size(); this.onshow?.()
  }
  private drawSoon() { if (!this.queued) this.queued = requestAnimationFrame(() => { this.queued = 0; this.draw() }) }
  size(k = this.made.k ?? 1) { this.frame.style.width = `${Math.round(this.pic.w * k)}px` }

  /** Show what it would be with this in it. Nothing is kept until `keep`. */
  attempt(k: Kept) { this.draft = tidy(k); this.draw() }
  keep(k: Kept = this.kept) { const next = tidy(k); if (!this.draft) this.stir(); this.draft = null; if (JSON.stringify(next) !== JSON.stringify(this.made.kept)) { this.made = { ...this.made, kept: next }; this.draw(); this.place.keep({ kept: next }) } }
  set(m: Partial<Made>) { this.stir(); this.made = { ...this.made, ...m }; this.draw(); this.place.keep(m) }

  /** There is something to work out from what is in it. */
  get solves() { return !!this.figure?.answers && (this.scene.parts.some(p => p.ans || (p.t === 'slot' && p.answer !== undefined)) || this.scene.says.some(s => s.ans)) }
  /** The same, worked out, with what was typed marked right or wrong. */
  solved(night: boolean, paper: string) { return toSvg(this.scene, { night, show: true, mine: this.kept.t, paper }) }
  /** How much of what was typed is right. */
  get score(): { right: number; of: number } {
    const t = this.kept.t ?? {}, l = toSvg(this.scene, { show: true }).slots.filter(s => t[s.id]?.trim() && s.answer !== undefined)
    return { right: l.filter(s => same(t[s.id], s.answer!)).length, of: l.length }
  }

  /* ---------- places to fill in ---------- */

  private slotAt(e: Event, what = '[data-slot]') { const g = (e.target as Element).closest<SVGGElement>(what); return g ? this.pic.slots.find(s => s.id === g.dataset.slot) : undefined }
  private valueOf(s: Slot) { return this.kept.t?.[s.id] ?? s.given ?? '' }
  private click = (e: MouseEvent) => {
    if (this.moved) { this.moved = false; return }
    const s = this.slotAt(e)
    if (!s || !this.place.free()) return
    e.stopPropagation()
    if (s.cycle) this.turn(s)
    this.fill(s)
  }
  /** Pressed: on to the next of the few things it can be. */
  private turn(s: Slot) { const c = ['', ...s.cycle!], i = c.findIndex(x => x.toUpperCase() === this.valueOf(s).toUpperCase()); this.put(s, c[(i + 1) % c.length]) }
  private put(s: Slot, v: string) {
    const t = { ...this.kept.t }, was = t[s.id]
    if (v === (s.given ?? '')) delete t[s.id]; else t[s.id] = v
    if (was !== t[s.id]) this.keep({ ...this.kept, t })
  }

  /** Type in a place. Tab goes on to the next empty one, Return to the one below. */
  fill(s: Slot) {
    if (this.box && this.at === s.id) { this.box.value = this.valueOf(s); this.box.select(); return }
    this.leave()
    const { box: b, w, h: tall } = this.pic, part = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`, one = !!s.cycle
    const box = h('input', { class: `spot${s.round ? ' round' : ''}${one ? ' one' : ''}`, value: this.valueOf(s), 'aria-label': 'Fill in', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' })
    Object.assign(box.style, { left: part(s.x - b.x, w), top: part(s.y - b.y, tall), width: part(s.w, w), height: part(s.h, tall), fontSize: `${(Math.max(9, Math.min(s.size, s.h * 0.62)) * this.unit).toFixed(1)}px`, textAlign: s.at === 'start' ? 'left' : s.at === 'end' ? 'right' : 'center' })
    this.box = box; this.at = s.id
    const take = () => { if (!one) this.put(s, box.value.trim()) }
    box.addEventListener('input', () => {
      if (!one) return
      // One letter is all there is room for, so the last one typed counts.
      const c = box.value.slice(-1).toUpperCase(), hit = s.cycle!.find(x => x.toUpperCase() === c)
      if (hit || !c.trim()) this.put(s, hit ?? '')
      box.value = this.valueOf(s); box.select()
    })
    box.addEventListener('pointerdown', e => e.stopPropagation()); box.addEventListener('dblclick', e => e.stopPropagation())
    box.addEventListener('click', e => { e.stopPropagation(); if (one) { this.turn(s); box.value = this.valueOf(s); box.select() } })
    box.addEventListener('blur', () => { if (this.box === box) { take(); this.box = this.at = null; box.remove() } })
    box.addEventListener('keydown', e => {
      e.stopPropagation()
      const { key } = e, edge = one || (box.selectionStart === box.selectionEnd && (key === 'ArrowLeft' ? box.selectionStart === 0 : box.selectionEnd === box.value.length)) || (box.selectionStart === 0 && box.selectionEnd === box.value.length)
      const go = key === 'Tab' ? this.next(s, e.shiftKey ? -1 : 1) : key === 'Enter' ? this.near(s, 0, 1) ?? this.next(s, 1) : key === 'ArrowDown' ? this.near(s, 0, 1) : key === 'ArrowUp' ? this.near(s, 0, -1) : key === 'ArrowRight' && edge ? this.near(s, 1, 0) : key === 'ArrowLeft' && edge ? this.near(s, -1, 0) : undefined
      if (key === 'Escape') { e.preventDefault(); take(); this.leave(); return }
      if (one && (key === 'Backspace' || key === 'Delete')) { e.preventDefault(); this.put(s, ''); box.value = ''; return }
      if (go === undefined && !/^(Tab|Enter|ArrowUp|ArrowDown)$/.test(key)) return
      e.preventDefault(); take()
      if (go) this.fill(this.pic.slots.find(x => x.id === go.id) ?? go); else this.leave()
    })
    this.art.append(box); box.focus({ preventScroll: true }); box.select()
  }
  private leave() { const { box } = this; if (!box) return; this.box = null; this.at = null; box.remove() }
  /** The next place that is still empty, in the order they were drawn. */
  private next(s: Slot, d: 1 | -1): Slot | null {
    const all = this.pic.slots, i = all.findIndex(x => x.id === s.id)
    for (let k = 1; k <= all.length; k++) { const x = all[i + d * k]; if (!x) return null; if (x.given === undefined || this.kept.t?.[x.id] === '') return x }
    return null
  }
  private near(s: Slot, dx: number, dy: number): Slot | null {
    const mx = s.x + s.w / 2, my = s.y + s.h / 2
    let best: Slot | null = null, least = Infinity
    for (const o of this.pic.slots) {
      if (o.id === s.id) continue
      const x = o.x + o.w / 2 - mx, y = o.y + o.h / 2 - my, along = dx ? x * dx : y * dy, off = Math.abs(dx ? y : x)
      if (along < 4 || off > (dx ? (s.h + o.h) / 2 : (s.w + o.w) / 2)) continue
      if (along + off * 2 < least) { least = along + off * 2; best = o }
    }
    return best
  }

  /* ---------- moving nodes, and the whole of it larger ---------- */

  private follow(e: PointerEvent, move: (x: number, y: number) => void, up: (far: boolean) => void) {
    const x = e.clientX, y = e.clientY, id = e.pointerId
    let far = false
    const go = (m: PointerEvent) => { if (m.pointerId !== id) return; far ||= Math.hypot(m.clientX - x, m.clientY - y) > 4; if (far) move(m.clientX - x, m.clientY - y) }
    const end = (m: PointerEvent) => { if (m.pointerId !== id) return; removeEventListener('pointermove', go, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true); up(far) }
    addEventListener('pointermove', go, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true)
  }
  private press = (e: PointerEvent) => {
    const s = e.button === 0 && this.place.free() ? this.slotAt(e, '[data-move]') : undefined
    this.moved = false
    if (!s?.own || !s.move) return
    e.stopPropagation()
    const { scale } = this, base = this.kept, own = s.own, name = s.move
    this.follow(e, (x, y) => { this.moved = true; this.leave(); this.draft = { ...base, at: { ...base.at, [name]: [Math.round(own[0] + x / scale), Math.round(own[1] + y / scale)] as XY } }; this.drawSoon() }, far => {
      if (!far) return
      cancelAnimationFrame(this.queued); this.queued = 0; this.keep()
      // The click that ends it isn't meant for the place under the pointer.
      setTimeout(() => { this.moved = false })
    })
  }
  private stretch(e: PointerEvent) {
    e.preventDefault(); e.stopPropagation()
    // One that stands in the middle of a line grows on both sides at once.
    const r = this.frame.getBoundingClientRect(), z = r.width / this.frame.offsetWidth || 1, both = getComputedStyle(this.el).justifyItems === 'center' ? 2 : 1
    let k = r.width / z / this.pic.w
    const from = r.width
    this.stir()
    this.follow(e, x => { k = Math.max(0.35, Math.min(3, (from + x * both) / z / this.pic.w)); this.size(k); this.onshow?.() }, far => { if (far) this.set({ k: Math.round(k * 100) / 100 }) })
  }
  /** A step larger or smaller, for a pen that can't reach the edge. */
  grow(by: number) { const now = this.frame.offsetWidth / this.pic.w; this.set({ k: Math.max(0.35, Math.min(3, Math.round(now * by * 100) / 100)) }) }
}
