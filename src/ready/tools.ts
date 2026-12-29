// The small bar over a ready-made drawing, the panel the question's data goes into, and its answer beside it.
import { I } from '../app/icons'
import { h, iconButton, menu, type Choice } from '../app/ui'
import { V, type Ask, type Vals } from './read'
import type { View } from './view'

const views = new Map<Element, View>()
/** The drawing at a point of the window, with or without the pen's own sheet over it. */
export const viewAt = (x: number, y: number): View | null => { for (const el of document.elementsFromPoint(x, y)) { const r = el.closest('.readymade'); if (r) return views.get(r) ?? null } return null }
export const viewIn = (el: Element | null | undefined): View | null => { const r = el?.closest('.readymade') ?? el?.querySelector('.readymade'); return (r && views.get(r)) || null }
export const attend = (v: View) => { views.set(v.el, v); watch(); for (const f of [panel, shown]) f?.back(v) }
export const forget = (v: View) => { views.delete(v.el); if (over === v) hide(); for (const f of [panel, shown]) f?.lost(v) }

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), n))
const TOP = 54
/** Put something beside the drawing, wherever there is room for it and nothing else of ours stands. */
function beside(el: HTMLElement, r: DOMRect, keepOff: (HTMLElement | undefined)[]) {
  const b = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, y = clamp(r.top, TOP, H - b.height - 10), x = clamp(r.left, 10, W - b.width - 10), full = keepOff.filter(k => k?.isConnected).map(k => k!.getBoundingClientRect())
  const fits = ([X, Y]: number[]) => X >= 8 && X + b.width <= W - 8 && Y >= TOP - 6 && Y + b.height <= H - 6, free = ([X, Y]: number[]) => !full.some(k => X < k.right + 8 && k.left < X + b.width + 8 && Y < k.bottom + 8 && k.top < Y + b.height + 8)
  const spots = [[r.right + 14, y], [x, r.bottom + 14], [r.left - 14 - b.width, y], [x, r.top - 14 - b.height], ...full.flatMap(k => [[k.right + 14, y], [k.left - 14 - b.width, y], [k.left, k.bottom + 12]])], last = [[W - b.width - 14, y], [14, y], [W - b.width - 14, H - b.height - 10]]
  const [X, Y] = spots.find(s => fits(s) && free(s)) ?? last.find(free) ?? last[0]
  Object.assign(el.style, { left: `${clamp(X, 8, W - b.width - 8)}px`, top: `${clamp(Y, 8, H - b.height - 8)}px` })
}
/** Something of ours that floats, and can be moved by its head. */
class Float {
  readonly el: HTMLElement
  protected id: string
  private was = document.activeElement as HTMLElement | null
  private gone = 0
  constructor(public view: View, cls: string, label: string, protected onclose: () => void) {
    this.id = view.el.dataset.id ?? ''; this.el = h('div', { class: `rfloat ${cls}`, role: 'dialog', 'aria-label': label })
    this.el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); this.close() } })
  }
  protected head(title: string, ...more: Node[]) {
    const top = h('header', {}, h('h3', {}, title), ...more, iconButton('close', 'Close', () => this.close(), 'Esc'))
    top.addEventListener('pointerdown', e => {
      if (e.button || (e.target as Element).closest('button')) return
      e.preventDefault(); const r = this.el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, go = (m: PointerEvent) => Object.assign(this.el.style, { left: `${clamp(m.clientX - x, 60 - r.width, innerWidth - 60)}px`, top: `${clamp(m.clientY - y, 4, innerHeight - 40)}px` })
      const end = () => { removeEventListener('pointermove', go, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true) }
      addEventListener('pointermove', go, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true)
    })
    return top
  }
  /** Undo puts what is in a card back afresh, so the drawing may go and be there again a moment later. */
  lost(v: View) { if (v === this.view) { clearTimeout(this.gone); this.gone = window.setTimeout(() => this.close(), 500) } }
  back(v: View) { if (this.id && v.el.dataset.id === this.id && v !== this.view) { clearTimeout(this.gone); this.view = v; this.renew() } }
  protected renew() {}
  close() { clearTimeout(this.gone); const had = this.el.contains(document.activeElement); this.el.remove(); this.onclose(); if (had && this.was?.isConnected && this.was !== document.body) this.was.focus({ preventScroll: true }) }
}

/* ---------- what goes into it ---------- */

let panel: Data | null = null
class Data extends Float {
  private vals: Vals
  private rows: { ask: Ask; el: HTMLElement; put(): void }[] = []
  private said = h('p', { class: 'said', role: 'status' })
  private timer = 0
  private reset: HTMLButtonElement
  constructor(view: View) {
    const f = view.figure!
    super(view, 'rdata', f.name, () => { panel = null; this.save(); view.onshow = null })
    this.vals = { ...view.kept.v }
    this.rows = (f.asks ?? []).map(a => this.row(a))
    this.reset = h('button', { type: 'button', class: 'plain', onclick: () => { this.vals = {}; this.rows.forEach(r => r.put()); this.changed() } }, 'Back to the example')
    this.el.append(this.head(f.name), h('div', { class: 'asks' }, ...this.rows.map(r => r.el)), this.said, h('footer', {}, this.reset, h('button', { type: 'button', class: 'act', onclick: () => this.close() }, 'Done')))
    this.el.addEventListener('keydown', e => { const t = e.target as HTMLElement; if (e.key === 'Enter' && (t.localName === 'input' || (t.localName === 'textarea' && (e.metaKey || e.ctrlKey)))) { e.preventDefault(); this.close() } })
    document.body.append(this.el); this.look(); beside(this.el, view.frame.getBoundingClientRect(), [shown?.el])
    // What has to be typed comes first, and is replaced by typing.
    const first = (what: string) => [...this.el.querySelectorAll<HTMLElement>(what)].find(x => !x.closest('.ask')?.hasAttribute('hidden'))
    ;(first('.ask textarea, .ask > input') ?? first('.count input, select, .few button'))?.focus({ preventScroll: true })
  }
  private get now() { return new V(this.view.figure!.asks ?? [], { v: this.vals }) }
  private get(a: Ask) { return this.now.get(a.k) ?? a.was }
  private put(a: Ask, v: string | number | boolean) { delete this.vals[a.k]; if (v !== this.get(a)) this.vals[a.k] = v; this.changed() }
  private changed() {
    this.view.attempt({ ...this.view.kept, v: this.vals }); this.look(); shown?.draw()
    clearTimeout(this.timer); this.timer = window.setTimeout(() => this.save(), 900)
  }
  /** Which questions there are goes by the answers to others. */
  private look() {
    const v = this.now
    // An example that goes by another choice changes with it, as long as nothing was typed over it.
    for (const r of this.rows) { r.el.hidden = !!r.ask.when && !r.ask.when(v); if (r.ask.first && this.vals[r.ask.k] === undefined && !r.el.contains(document.activeElement)) r.put() }
    this.said.textContent = this.view.wrong ?? ''; this.reset.disabled = !Object.keys(this.vals).length
  }
  private save() { clearTimeout(this.timer); if (this.view.el.isConnected) this.view.keep({ ...this.view.kept, v: this.vals }) }
  /** It was changed from elsewhere, such as by undo. */
  protected override renew() { this.vals = { ...this.view.kept.v }; this.rows.forEach(r => r.put()); this.look() }

  private row(a: Ask): { ask: Ask; el: HTMLElement; put(): void } {
    const name = h('span', { class: 'name' }, a.label)
    if (a.t === 'tick') {
      const box = h('input', { type: 'checkbox', class: 'lotus', role: 'switch', onchange: () => this.put(a, box.checked) }), put = () => { box.checked = !!this.get(a) }
      put(); return { ask: a, el: h('label', { class: 'ask level' }, name, box), put }
    }
    if (a.t === 'num') {
      const box = h('input', { inputmode: 'numeric', 'aria-label': a.label, autocomplete: 'off' }), put = () => { box.value = String(this.get(a)) }, set = (n: number) => { this.put(a, clamp(n, a.min, a.max)) }, step = (d: number) => { set(Number(this.get(a)) + d); put() }
      box.addEventListener('input', () => { const n = parseInt(box.value.replace('−', '-'), 10); if (!Number.isNaN(n)) set(n) }); box.addEventListener('blur', put); box.addEventListener('focus', () => box.select())
      box.addEventListener('keydown', e => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); step(d); box.select() } })
      put(); return { ask: a, el: h('div', { class: 'ask level' }, name, h('span', { class: 'count' }, h('button', { type: 'button', 'aria-label': `Less: ${a.label}`, onclick: () => step(-1) }, '−'), box, h('button', { type: 'button', 'aria-label': `More: ${a.label}`, onclick: () => step(1) }, '+'))), put }
    }
    if (a.t === 'pick') {
      // A few short ones are shown side by side, and longer lists are opened.
      if (a.of.length <= 4 && a.of.reduce((n, o) => n + o[1].length, 0) < 34) {
        const b = a.of.map(([v, label]) => h('button', { type: 'button', role: 'radio', onclick: () => { this.put(a, v); put() } }, label)), put = () => b.forEach((x, i) => x.setAttribute('aria-checked', String(a.of[i][0] === this.get(a))))
        put(); return { ask: a, el: h('div', { class: 'ask' }, name, h('span', { class: 'few', role: 'radiogroup', 'aria-label': a.label }, ...b)), put }
      }
      const box = h('select', { onchange: () => this.put(a, box.value) }, ...a.of.map(([v, label]) => new Option(label, v))), put = () => { box.value = String(this.get(a)) }
      put(); return { ask: a, el: h('label', { class: 'ask' }, name, box), put }
    }
    const box = a.t === 'long' ? h('textarea', { rows: 2, spellcheck: 'false', autocapitalize: 'off' }) : h('input', { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' }), put = () => { box.value = String(this.get(a)) }
    // What stands there is only an example, so the first thing typed takes its place.
    box.addEventListener('input', () => this.put(a, box.value)); box.addEventListener('focus', () => { if (this.vals[a.k] === undefined) box.select() })
    put(); return { ask: a, el: h('label', { class: 'ask' }, name, box, a.eg ? h('small', {}, a.eg) : null), put }
  }
}
/** Open the panel for a drawing, or put it away if it is open. */
export function change(v: View) {
  const same = panel?.view === v
  panel?.close(); hide()
  if (!same && v.figure?.asks?.length) panel = new Data(v)
}

/* ---------- its answer ---------- */

let shown: Answer | null = null
/** Covered, with each part to be uncovered by pressing it: for a hint, and then to go on alone. */
let covered = false
class Answer extends Float {
  private body = h('div', { class: 'body' }); private score = h('span', { class: 'score' })
  private cover = h('button', { type: 'button', class: 'plain', onclick: () => { covered = !covered; this.body.querySelectorAll('.out').forEach(x => x.classList.remove('out')); this.veil() } })
  constructor(view: View) {
    super(view, 'ranswer', 'Answer', () => { shown = null })
    this.el.append(this.head('Answer', this.score, this.cover, h('button', { type: 'button', class: 'plain', title: 'It stays there when this is closed', onclick: () => { this.view.set({ open: true }); this.close() } }, 'Keep it in the drawing')), this.body)
    this.body.addEventListener('click', e => { if (covered) (e.target as Element).closest('[data-ans]')?.classList.toggle('out') })
    document.body.append(this.el); this.draw(); this.fit()
  }
  private veil() { this.body.classList.toggle('covered-up', covered); this.cover.textContent = covered ? 'All at once' : 'One by one'; this.cover.title = covered ? 'Uncover all of it' : 'Cover it up, and press one place at a time to see it'; this.cover.hidden = !this.body.querySelector('[data-ans]') }
  private size = 1
  /** Beside the drawing at the same size where that can be, or a little smaller, and only over it where there is no other room. */
  private fit() {
    const svg = this.body.querySelector('svg'), r = this.view.frame.getBoundingClientRect()
    if (svg) {
      const b = this.el.getBoundingClientRect(), s = svg.getBoundingClientRect(), more = { w: b.width - s.width, h: b.height - s.height }, W = innerWidth - 16, H = innerHeight - TOP - 6
      const k = (w: number, h2: number) => Math.min(1, (w - more.w) / s.width, (h2 - more.h) / s.height), best = Math.max(k(innerWidth - r.right - 22, H), k(r.left - 22, H), k(W, innerHeight - r.bottom - 22), k(W, r.top - TOP - 14))
      if (best >= 0.66 && best < 1) { this.size = Math.floor(best * 100) / 100; this.draw() }
    }
    beside(this.el, r, [panel?.el])
  }
  draw() {
    const { view: v } = this
    if (!v.solves) { this.score.textContent = ''; this.cover.hidden = true; this.body.replaceChildren(h('p', {}, 'There is nothing to work out yet. It needs what the question gives.'), h('button', { type: 'button', class: 'act', onclick: () => { this.close(); change(v) } }, 'Put that in')); return }
    const p = v.solved(document.documentElement.classList.contains('night'), 'var(--paper)'), { right, of } = v.score
    this.body.innerHTML = p.svg
    const svg = this.body.firstElementChild as SVGElement; svg.style.width = `${Math.round(p.w * clamp(v.scale, 0.8, 1.6) * this.size)}px`; svg.style.height = 'auto'
    this.score.textContent = of ? (of === 1 ? (right ? 'What you typed is right' : 'What you typed isn’t right') : right === of ? `All ${of} of yours are right` : `${right} of your ${of} ${right === 1 ? 'is' : 'are'} right`) : ''; this.veil()
  }
  protected override renew() { this.draw() }
}
/** Show what it comes to, beside the drawing, so that nothing written on it is in the way. */
export function answer(v: View) {
  const same = shown?.view === v
  shown?.close(); hide()
  if (same) return
  if (v.made.open) return v.set({ open: false })
  shown = new Answer(v)
}

/* ---------- the bar ---------- */

export function more(v: View): (Choice | '-')[] {
  const { t, at } = v.kept, out = v.place.out?.()
  return [
    { label: 'Larger', icon: 'plus', run: () => v.grow(1.15) }, { label: 'Smaller', icon: 'minus', run: () => v.grow(1 / 1.15) }, ...(v.made.k && v.made.k !== 1 ? [{ label: 'Its usual size', icon: 'size', run: () => v.set({ k: 1 }) } as Choice] : []),
    ...(v.solves ? ['-' as const, { label: v.made.open ? 'Hide the answer' : 'Keep the answer in sight', icon: v.made.open ? 'hide' : 'eye', run: () => v.set({ open: !v.made.open }) } as Choice] : []),
    ...(t ? [{ label: 'Clear what I filled in', icon: 'close', run: () => v.keep({ ...v.kept, t: undefined }) } as Choice] : []), ...(at ? [{ label: 'Put the nodes back', icon: 'back', run: () => v.keep({ ...v.kept, at: undefined }) } as Choice] : []),
    '-', ...(out ? [{ label: 'Take it out of the text, to move it about', icon: 'graph', run: out } as Choice] : []), { label: 'Another like it', icon: 'copy', run: () => v.place.twin() }, { label: 'Take it away', icon: 'trash', danger: true, run: () => v.place.drop() },
  ]
}
const wordy = (i: 'tune' | 'eye' | 'hide', label: string, title: string, run: () => void) => h('button', { type: 'button', class: 'wordy', title, html: `${I[i]}<span>${label}</span>`, onclick: run })
let bar: HTMLElement | undefined, over: View | null = null, leaving = 0, queued = 0, spot = { x: 0, y: 0 }
export function hide() { clearTimeout(leaving); leaving = 0; over = null; if (bar) bar.hidden = true }
function show(v: View) {
  clearTimeout(leaving); leaving = 0
  if (over === v || !v.place.free()) return
  over = v
  const { figure } = v, open = v.made.open
  if (!bar) { bar = h('div', { class: 'float rbar', role: 'toolbar', 'aria-label': 'This drawing' }); bar.addEventListener('pointerdown', e => e.preventDefault()); document.body.append(bar) }
  const grip = v.place.haul && v.el.closest('.noted .card') && h('button', { type: 'button', class: 'hold', title: 'Drag to move it, with what is written on it', 'aria-label': 'Move', html: I.grip, onpointerdown: (e: Event) => { const at = e as PointerEvent; hide(); v.place.haul!(at) } })
  bar.replaceChildren(...(grip ? [grip] : []), ...(figure?.asks?.length ? [wordy('tune', 'Change', 'Put in what the question gives', () => change(v))] : []), ...(figure?.answers ? [wordy(open ? 'hide' : 'eye', open ? 'Hide the answer' : 'Answer', open ? 'Take the answer out again' : 'See what it comes to', () => answer(v))] : []), iconButton('more', 'More', e => { const at = e.currentTarget as HTMLElement; menu(at, more(v)) }))
  bar.hidden = false; seat()
}
/** Over the top right corner, or under the drawing where its top is out of sight. */
function seat() {
  if (!over || !bar) return
  const r = over.frame.getBoundingClientRect(), b = bar.getBoundingClientRect(), up = r.top - b.height - 7, y = up >= TOP - 4 ? up : r.bottom + 7 + b.height < innerHeight - 10 ? r.bottom + 7 : TOP
  Object.assign(bar.style, { left: `${clamp(r.right - b.width, 8, innerWidth - b.width - 8)}px`, top: `${y}px` })
}
function look() {
  queued = 0
  if (document.querySelector('.menu, dialog[open]')) return
  const at = document.elementFromPoint(spot.x, spot.y)
  if (at && bar?.contains(at)) { clearTimeout(leaving); leaving = 0; return }
  const v = at?.closest('.rfloat') ? null : viewAt(spot.x, spot.y)
  // A card that is picked has a bar of its own, with the same in it.
  if (v && !(v.el.closest('.card.on') && !v.el.closest('.editing'))) return show(v)
  if (over && !leaving) leaving = window.setTimeout(hide, 420)
}
let watching = false
function watch() {
  if (watching) return
  watching = true
  addEventListener('pointermove', e => { if (e.buttons) { if (over && !leaving) leaving = window.setTimeout(hide, 120); return } spot = { x: e.clientX, y: e.clientY }; if (!queued) queued = requestAnimationFrame(look) }, { capture: true, passive: true })
  addEventListener('scroll', () => { if (over) hide() }, { capture: true, passive: true }); addEventListener('resize', hide)
  // A press anywhere else means that the panel is done with. The answer stays, to be written beside.
  addEventListener('pointerdown', e => { const t = e.target as Element; if (panel && !t.closest?.('.rfloat, .rbar, .menu') && !panel.view.art.contains(t)) panel.close() }, true)
  const again = () => { for (const v of views.values()) v.draw(); shown?.draw() }
  new MutationObserver(again).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }); addEventListener('repaper', again)
}
/** Keys go to one of the panels just now. */
export const busy = () => !!document.activeElement?.closest('.rfloat')
