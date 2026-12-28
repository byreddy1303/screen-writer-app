import { Editor, type JSONContent } from '@tiptap/core'
import { clothOf } from '../app/cloths'
import { h } from '../app/ui'
import { HOUSE } from '../core/frames'
import type { Item } from '../core/types'
import { ACROSS, APART, around, boxOf, branch, cardOf, EDGE, folded, HUES, lineOf, makeWay, markOf, meets, sizeIn, SLIDE, TEXT, textOf, treeOf, wideOf, type Board, type Box, type Card, type Pin, type Size, type Tree } from './graph'
import { makeRoom, type Patch } from './carry'
import { drawingIn, titleOf } from './keep'
import { boxed, CHALK, dress, seat, shows, TYPE, typeOf, type Setting } from './onpage'

/** What a note slide asks of whoever runs it. */
export interface Hand {
  boardOf(key: string): Board
  /** Window pixels for one board unit. */
  scaleOf(key: string): number
  picked(key: string): { cards: Set<string>; line: string | null }
  pins(key: string): Pin[]
  /** How typing sits on a page of paper; null for a white slide, which has nothing to keep to. */
  setting(key: string): Setting | null
  /** Shown as a plain list from top to bottom, rather than as a map. */
  list: boolean
  editor(card: Card, key: string): Partial<ConstructorParameters<typeof Editor>[0]>
  /** Only to be looked at or printed, so a slide without any text has no place for it either. */
  still?: boolean
  /** Where the text of a white slide begins while there is none. */
  begins?(key: string): number
  /** The text of a slide has become something else without anybody typing it. */
  refill?(e: Editor, doc: JSONContent | null): void
  /** The nodes that were put on the text itself, and mean to lie there. */
  lying?(key: string): Set<string>
  /** Something settled by itself, such as how tall a card is. Nothing to undo by itself. `sunk` is handwriting that made way, and how far down it went: undoing what made it do so brings it back. */
  quiet(key: string, b: Board, ink?: Item[], sunk?: [string, number][]): void
  /** Handwriting that lies on no note, and the same so much further down. */
  loose?(key: string, b: Board, size: (id: string) => Size): Patch[]
  lower?(key: string, i: Item, by: number): Item
  /** A press that turned out to be more than a click. */
  press(slide: NoteSlide, e: PointerEvent): void
}
export interface CardView { el: HTMLElement; text: HTMLElement; short: HTMLElement; editor: Editor | null; /** The writing it shows now. */ doc: JSONContent | null; card: Card; /** When it was put here. */ born: number }

const svg = (tag: string, a: Record<string, string>) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e }
/** Text on a coloured card has to stay readable, so a branch's colour is only ever a tint behind it. */
export const hueOf = (t: Tree, id: string) => HUES[(t.hue.get(id) ?? 0) % HUES.length]

/** Whether other cards are joined to it, or it to them. */
const mapped = (t: Tree, id: string) => !!t.kids.get(id)?.length || (t.parent.get(id) ?? SLIDE) !== SLIDE

/** One white slide with its cards and lines, or what is typed on a page of paper, while it is on show. */
export class NoteSlide {
  /** Lies where the slide was when it began. Ink is measured from it, and so is everything on the board. */
  readonly origin = h('div', { class: 'origin' })
  readonly board = h('div', { class: 'board', tabindex: '-1', role: 'group' })
  readonly cards = new Map<string, CardView>()
  private lines = svg('svg', { class: 'lines', width: '1', height: '1' }) as SVGSVGElement
  private words = h('div', { class: 'linewords' })
  private hint = h('p', { class: 'hint' }, 'Press anywhere and type, or paste, as in any note. For one you can move about and join to others, press + Note. Or pick up your pen.')
  private guides = h('div', { class: 'guides' })
  private ro = new ResizeObserver(() => this.settleSoon())
  private queued = 0
  private own: Size | null = null
  /** Cards are being dragged, so nothing should be tidied under them. */
  busy = false

  constructor(readonly key: string, readonly el: HTMLElement, private hand: Hand) {
    // Ink is measured from a white slide's own beginning; on a page it is measured from the page.
    if (!this.on) { this.origin.dataset.sheet = key; this.origin.toggleAttribute(HOUSE, true) }
    this.board.append(this.lines, this.words, this.guides); this.origin.append(this.board)
    el.append(this.origin); if (!this.on) el.append(this.hint)
    el.addEventListener('pointerdown', this.down)
    this.draw()
  }
  destroy() {
    cancelAnimationFrame(this.queued); clearTimeout(this.later); this.ro.disconnect(); this.el.removeEventListener('pointerdown', this.down)
    for (const v of this.cards.values()) v.editor?.destroy()
    this.cards.clear(); this.origin.remove(); this.hint.remove()
  }
  private down = (e: PointerEvent) => this.hand.press(this, e)

  /** The page of paper this is on, if it isn't a white slide. */
  get on() { return this.hand.setting(this.key) }
  /** Read from top to bottom. A page stays as it is laid out. */
  private get listed() { return this.hand.list && !this.on }
  get b() { return this.hand.boardOf(this.key) }
  get scale() { return this.hand.scaleOf(this.key) }
  /** How big each card really is, or was when last seen. */
  size = (id: string): Size => {
    const v = this.cards.get(id), c = cardOf(this.b, id), el = !this.listed && v && !v.el.hidden ? v.el : null
    return { w: (c?.fit && el?.offsetWidth) || wideOf(c), h: el?.offsetHeight || c?.h || 44 }
  }
  /** Where a point of the window is on the board. */
  at(p: { clientX: number; clientY: number }) { const r = this.origin.getBoundingClientRect(), k = this.scale; return { x: (p.clientX - r.left) / k, y: (p.clientY - r.top) / k } }
  /** Where a box on the board is in the window. */
  inWindow(b: Box) { const r = this.origin.getBoundingClientRect(), k = this.scale; return new DOMRect(r.left + b.x * k, r.top + b.y * k, b.w * k, b.h * k) }

  /** The slide is shown at another size, or has grown: put the board back where it began. */
  fit(own: Size, shift: { x: number; y: number }, z: number) {
    this.own = own; const s = this.origin.style
    s.left = `${shift.x * z}px`; s.top = `${shift.y * z}px`; s.width = `${own.w * z}px`; s.height = `${own.h * z}px`
    // Drawn larger or smaller rather than laid out again, so lines end at the same word however large it is shown, and in print.
    this.board.style.transform = `scale(${(own.w * z) / ACROSS})`
  }

  /* ---------- drawing ---------- */

  /** Bring what is shown in line with what is on the board. */
  draw() {
    const { b, hand, on: page } = this, t = treeOf(b), gone = folded(b, t), { cards: on, line } = hand.picked(this.key), pins = new Map(hand.pins(this.key).flatMap(p => p.cards.map(c => [c, p.n] as const)))
    // A white slide can always be written on, so its text has a place there before there is any.
    const all = page || hand.still || textOf(b) ? b.cards : [{ id: TEXT, x: 0, y: hand.begins?.(this.key) ?? EDGE, w: ACROSS, doc: null, at: 0 } satisfies Card, ...b.cards], have = new Set(all.map(c => c.id))
    for (const [id, v] of this.cards) if (!have.has(id)) { this.ro.unobserve(v.el); v.editor?.destroy(); v.el.remove(); this.cards.delete(id) }
    if (page) dress(this.el, page)
    this.board.classList.toggle('list', this.listed); this.hint.hidden = b.cards.length > 0
    const place = new Map(t.order.map((o, i) => [o.id, { i, deep: o.deep }]))
    for (const c of all) {
      let v = this.cards.get(c.id)
      if (!v) this.cards.set(c.id, (v = this.make(c)))
      if (c.id === TEXT) { v.card = c; v.el.style.cssText = `left:${c.x}px;top:${c.y}px;width:${c.w}px`; this.fill(v); continue }
      const { el } = v, s = el.style, mark = markOf(c.mark), kids = t.kids.get(c.id)?.length ?? 0, n = pins.get(c.id)
      v.card = c
      el.hidden = gone.has(c.id)
      const frame = boxed(t, c, !page)
      // Words by themselves are as wide as they are, and wrap before the side of the page.
      s.left = `${c.x}px`; s.top = `${c.y}px`; s.width = c.fit ? '' : `${c.w}px`; s.maxWidth = c.fit ? `${page ? Math.max(60, Math.min(c.w, page.w - c.x - 12)) : c.w}px` : ''; s.fontFamily = c.font ?? ''
      // On a page, words are all in one colour until a mark or a branch gives them another.
      s.setProperty('--c', !page ? hueOf(t, c.id) : c.hue !== undefined ? HUES[c.hue % HUES.length] : mark && !mapped(t, c.id) ? mark.c : mapped(t, c.id) ? hueOf(t, c.id) : page.dark ? CHALK : HUES[0])
      el.classList.toggle('sole', !!drawingIn(c)); el.classList.toggle('fit', !!c.fit); el.classList.toggle('boxed', !!page && frame); el.classList.toggle('wordy', !frame); const ink = c.ink && shows(page, c.ink) ? c.ink : ''; el.classList.toggle('inked', !!ink); s.color = ink
      const cloth = ink ? clothOf(c.finish, ink).split(' ') : []; for (const k of [...el.classList]) if (/^(cloth$|c-)/.test(k) && !cloth.includes(k)) el.classList.remove(k); if (cloth[0]) el.classList.add(...cloth)
      // Nothing follows how it begins, so in recall all of it is covered.
      if (page) el.classList.toggle('brief', (c.doc?.content ?? []).filter(n => n.type !== 'paragraph' || n.content?.length).length < 2)
      if (page && c.size) { const { type, lead } = typeOf(page, c); s.setProperty('--type', `${type.toFixed(2)}px`); s.setProperty('--lead', `${lead.toFixed(3)}px`) } else if (c.size) { s.setProperty('--type', `${(TYPE * c.size).toFixed(2)}px`); s.removeProperty('--lead') } else { s.removeProperty('--type'); s.removeProperty('--lead') }
      const { i, deep } = place.get(c.id) ?? { i: 0, deep: 0 }
      s.order = String(i); s.setProperty('--deep', String(deep))
      el.classList.toggle('on', on.has(c.id)); el.classList.toggle('lone', on.size === 1 && on.has(c.id)); el.classList.toggle('min', !!c.min); el.classList.toggle('done', !!c.done); el.classList.toggle('first', deep === 0)
      el.dataset.mark = c.mark ?? ''; el.setAttribute('aria-selected', String(on.has(c.id)))
      const tab = el.querySelector<HTMLElement>('.mark')!, pin = el.querySelector<HTMLElement>('.pin')!, fold = el.querySelector<HTMLButtonElement>('.fold')!
      tab.hidden = !mark; if (mark) { tab.textContent = c.done ? `${mark.name}, cleared` : mark.name; tab.style.setProperty('--m', mark.c) }
      pin.hidden = !n; pin.textContent = n ? String(n) : ''
      fold.hidden = !kids; fold.textContent = c.fold ? String(branch(t, c.id).length - 1) : '−'; fold.classList.toggle('shut', !!c.fold); fold.title = c.fold ? 'Open what is folded away here' : 'Fold away what hangs from this'; fold.setAttribute('aria-label', fold.title)
      fold.dataset.side = this.sideOf(b, t, c)
      if (c.min) { v.short.textContent = titleOf(c); el.setAttribute('aria-label', titleOf(c)) }
      else { el.setAttribute('aria-label', titleOf(c)); this.fill(v) }
    }
    this.drawLines(undefined, t, gone, line)
    this.settleSoon()
  }
  /** Which side of a card its branches leave from. */
  private sideOf(b: Board, t: Tree, c: Card) {
    const k = (t.kids.get(c.id) ?? []).map(id => cardOf(b, id)!).filter(Boolean)
    if (!k.length) return 'r'
    const mid = c.x + c.w / 2, s = this.size(c.id), right = k.filter(x => x.x >= c.x + c.w - 8).length, left = k.filter(x => x.x + x.w <= c.x + 8).length
    return right >= k.length / 2 ? 'r' : left > k.length / 2 ? 'l' : k.every(x => x.y > c.y + s.h / 2) ? 'b' : k[0].x > mid ? 'r' : 'b'
  }

  private make(c: Card): CardView {
    const text = h('div', { class: 'text' }), short = h('p', { class: 'short' })
    if (c.id === TEXT) { const el = h('article', { class: 'flow', 'data-card': TEXT, 'aria-label': 'Text of this slide' }, text); this.lines.before(el); this.ro.observe(el); return { el, text, short, editor: null, doc: null, card: c, born: performance.now() } }
    const el = h('article', { class: 'card', 'data-card': c.id },
      h('span', { class: 'mark', hidden: true }), h('span', { class: 'pin', hidden: true }), short, text,
      ...(['l', 'r', 't', 'b'] as const).map(s => h('i', { class: 'port', 'data-side': s, title: 'Drag to join this to something' })), h('i', { class: 'edge', title: 'Drag to change the width. Double-click for the usual width' }),
      h('button', { type: 'button', class: 'fold', hidden: true }))
    this.board.append(el); this.ro.observe(el)
    return { el, text, short, editor: null, doc: null, card: c, born: performance.now() }
  }
  /** Put a card's writing in it, unless it is there already. */
  private fill(v: CardView) {
    const { card: c } = v
    if (!v.editor) {
      const o = this.hand.editor(c, this.key)
      v.editor = new Editor({ element: v.text, content: c.doc ?? '', editable: false, ...o }); v.doc = c.doc
    } else if (v.doc !== c.doc) { v.doc = c.doc; if (c.id === TEXT && this.hand.refill) this.hand.refill(v.editor, c.doc); else v.editor.commands.setContent(c.doc ?? '', { emitUpdate: false }) }
  }

  private wires = new Map<string, { g: SVGElement; hit: SVGElement; ink: SVGElement; words: HTMLElement | null }>()
  /** The lines between cards. `moved` says how far some of them are being dragged just now. */
  drawLines(moved?: { ids: Set<string>; x: number; y: number }, t = treeOf(this.b), gone = folded(this.b, t), line = this.hand.picked(this.key).line) {
    const { b } = this, shown = new Set<string>()
    if (!this.listed) for (const l of b.links) {
      const a = cardOf(b, l.a), z = cardOf(b, l.b)
      if (!a || !z || gone.has(a.id) || gone.has(z.id)) continue
      const box = (c: Card): Box => { const o = boxOf(c, this.size); return moved?.ids.has(c.id) ? { ...o, x: o.x + moved.x, y: o.y + moved.y } : o }
      const p = lineOf(box(a), box(z)), look = l.look ?? 'line', c = hueOf(t, z.id), kin = t.parent.get(z.id) === a.id || t.parent.get(a.id) === z.id
      // Each line keeps its place in the page while it changes, or a double press on it would go astray.
      let w = this.wires.get(l.id)
      if (!w) { const hit = svg('path', { class: 'hit' }), ink = svg('path', { class: 'ink' }), g = svg('g', { 'data-line': l.id }); g.append(hit, ink); this.lines.append(g); this.wires.set(l.id, (w = { g, hit, ink, words: null })) }
      w.g.setAttribute('class', `${line === l.id ? 'on ' : ''}${look}${kin ? '' : ' cross'}`); w.g.setAttribute('style', `--c:${c}`); w.hit.setAttribute('d', p.d); w.ink.setAttribute('d', p.d)
      while (w.g.childElementCount > 2) w.g.lastElementChild!.remove()
      if (look === 'arrow' || look === 'both') w.g.append(head(p.to, tangent(p.d, true)))
      if (look === 'both') w.g.append(head(p.from, tangent(p.d, false)))
      if (l.text) {
        if (!w.words) this.words.append((w.words = h('span', { 'data-line': l.id })))
        w.words.className = line === l.id ? 'on' : ''; w.words.style.cssText = `left:${p.at.x}px;top:${p.at.y}px;--c:${c}`; if (w.words.textContent !== l.text) w.words.textContent = l.text
      } else { w.words?.remove(); w.words = null }
      shown.add(l.id)
    }
    for (const [id, w] of this.wires) if (!shown.has(id)) { w.g.remove(); w.words?.remove(); this.wires.delete(id) }
  }
  /** A line on its way from a card to the pointer. */
  sketch(from: Box | null, to: Box, c: string) {
    this.lines.querySelector('.new')?.remove()
    if (!from) return
    const g = svg('g', { class: 'new', style: `--c:${c}` }); g.append(svg('path', { class: 'ink', d: lineOf(from, to).d })); this.lines.append(g)
  }
  clearSketch() { this.lines.querySelector('.new')?.remove() }

  /* ---------- settling ---------- */

  private later = 0
  /** Whether some of what a card says isn't there yet. */
  private awaits(v: CardView) { return (performance.now() - v.born < 2500 && !v.el.classList.contains('editing')) || document.fonts.status === 'loading' || !!v.el.querySelector('.coming') || [...v.el.querySelectorAll('img')].some(i => !i.complete) }
  private settleSoon() { if (!this.queued) this.queued = requestAnimationFrame(() => { this.queued = 0; this.settle() }) }
  /** Note how tall each card has turned out, and move whatever a taller one now covers. */
  settle() {
    if (this.listed || this.busy || !this.el.isConnected) return
    let b = this.b
    const tall = new Map<string, { h: number; wide?: number }>(), grew: string[] = []
    for (const [id, v] of this.cards) {
      // A drawing that is only being tried out has to wait.
      if (v.el.querySelector('.trying')) continue
      const c = cardOf(b, id), now = v.el.hidden ? 0 : v.el.offsetHeight, was = c?.h ?? 0, wide = c?.fit ? v.el.offsetWidth : undefined
      if (!c || !now || (Math.abs(now - was) < 1 && (wide === undefined || Math.abs(wide - (c.wide ?? 0)) < 1))) continue
      // Pictures, drawings and typefaces come in a moment later. Taken to be shorter until then, it would seem that what lies on its lower part lies under it.
      if (now < was && !this.hand.still && this.awaits(v)) { clearTimeout(this.later); this.later = window.setTimeout(() => this.settleSoon(), 700); continue }
      tall.set(id, { h: now, ...(wide !== undefined && { wide }) }); if (now > was || (wide ?? 0) > (c.wide ?? 0)) grew.push(id)
    }
    if (!tall.size) return
    b = { ...b, cards: b.cards.map(c => (tall.has(c.id) ? { ...c, ...tall.get(c.id) } : c)) }
    // On ruled paper, what is moved down goes on to the next line.
    const { on } = this, before = this.b, down = (k: string, y: number) => { const c = cardOf(b, k); return on && c ? seat(on, c, y - APART / 2, true) : y }
    // On paper handwriting stays where it was put. Only a ready-made drawing that is given more rows moves what is under it.
    const moves = (id: string) => !on || !!drawingIn(cardOf(before, id)), ink = grew.some(moves) ? this.hand.loose?.(this.key, before, sizeIn(before)) ?? [] : [], was = new Map(ink.map(p => [p.id, p.y])), lying = on ? new Set<string>() : this.hand.lying?.(this.key) ?? new Set<string>()
    for (const id of grew) {
      if (!moves(id)) { b = makeWay(b, sizeIn(b), id, down); continue }
      // On a white slide the handwriting under it makes way as well, unless it touched the note before it grew, and so belongs to it.
      // What only touches the text of the slide isn't on it. A node put on that text stays on it, and the text doesn't get out of its way.
      const old = boxOf(cardOf(before, id)!, sizeIn(before)), text = textOf(before), stay = new Set(lying)
      if (text && id !== TEXT && (lying.has(id) || meets(old, boxOf(text, sizeIn(before))))) stay.add(TEXT)
      b = makeRoom(b, id, sizeIn(b), id === TEXT ? ink : ink.filter(p => !p.parts.some(q => meets(old, q, 6))), down, stay)
    }
    const sunk = ink.filter(p => p.y !== was.get(p.id)).map(p => ({ p, by: p.y - was.get(p.id)! }))
    // A page grows for handwriting that has gone further down, as it does for what is typed.
    if (on && this.own && sunk.length) { const need = (Math.max(...sunk.map(({ p }) => p.y + p.h)) * this.own.w) / ACROSS + 34 - this.own.h; if (need > (b.more?.b ?? 0)) b = { ...b, more: { ...b.more, b: Math.ceil(need / 96) * 96 } } }
    this.hand.quiet(this.key, b, sunk.flatMap(({ p, by }) => p.items.map(i => this.hand.lower!(this.key, i, by))), sunk.flatMap(({ p, by }) => p.items.map((i): [string, number] => [i.id, by])))
  }

  /* ---------- finding things ---------- */

  /** The cards that are to be seen, and where. The text of the slide itself is counted in only when asked for. */
  boxes(skip?: Set<string>, text = false) { const { b } = this, gone = folded(b); return b.cards.filter(c => !gone.has(c.id) && !skip?.has(c.id) && (text || c.id !== TEXT)).map(c => ({ id: c.id, ...boxOf(c, this.size) })) }
  cardAt(e: { clientX: number; clientY: number }, skip?: Set<string>, text = false): string | null { const p = this.at(e); return this.boxes(skip, text).findLast(b => meets(b, { ...p, w: 0.1, h: 0.1 }))?.id ?? null }
  within(r: Box) { return this.boxes().filter(b => meets(b, r)).map(b => b.id) }
  /** The card nearest in a direction, for the arrow keys. */
  next(from: string, dx: number, dy: number): string | null {
    const all = this.boxes(), me = all.find(b => b.id === from)
    if (!me) return all[0]?.id ?? null
    const mid = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 }), m = mid(me)
    let best: string | null = null, near = Infinity
    for (const b of all) {
      if (b.id === from) continue
      const c = mid(b), along = dx ? (c.x - m.x) * dx : (c.y - m.y) * dy, off = dx ? Math.max(0, Math.abs(c.y - m.y) - (b.h + me.h) / 2) : Math.max(0, Math.abs(c.x - m.x) - (b.w + me.w) / 2)
      if (along <= 4) continue
      const d = along + off * 3 + Math.abs(dx ? c.y - m.y : c.x - m.x) * 0.3
      if (d < near) { near = d; best = b.id }
    }
    return best
  }

  /**
   * Edges of other cards near those of the ones being moved, which are drawn to
   * them so that things line up. Shows a thin line where they do.
   */
  snap(box: Box, skip: Set<string>, off = false): { x: number; y: number } {
    this.guides.replaceChildren()
    if (off) return { x: 0, y: 0 }
    const reach = 5 / this.scale, all = this.boxes(skip).filter(b => Math.abs(b.x - box.x) < 700 && Math.abs(b.y - box.y) < 700)
    const pull = (mine: number[], theirs: { v: number; b: Box }[]) => { let best = { d: 0, at: NaN, b: null as Box | null }, near = reach; for (const m of mine) for (const t of theirs) { const d = t.v - m; if (Math.abs(d) < near) { near = Math.abs(d); best = { d, at: t.v, b: t.b } } } return best }
    const x = pull([box.x, box.x + box.w], [...all.flatMap(b => [{ v: b.x, b }, { v: b.x + b.w, b }]), { v: EDGE, b: box }]), y = pull([box.y, box.y + box.h], [...all.flatMap(b => [{ v: b.y, b }, { v: b.y + b.h, b }]), { v: EDGE, b: box }])
    // An even gap under or beside the nearest one counts as lining up as well.
    const gap = x.b || y.b ? null : all.map(b => ({ y: b.y + b.h + APART - box.y, x: b.x + b.w + APART - box.x, over: b.x < box.x + box.w && b.x + b.w > box.x, side: b.y < box.y + box.h && b.y + b.h > box.y })).find(g => (g.over && Math.abs(g.y) < reach) || (g.side && Math.abs(g.x) < reach))
    const line = (css: string) => this.guides.append(h('i', { style: css }))
    if (x.b && x.b !== box) { const a = around([x.b, { ...box, x: box.x + x.d, y: box.y + y.d }]); line(`left:${x.at}px;top:${a.y - 8}px;height:${a.h + 16}px;width:0`) }
    if (y.b && y.b !== box) { const a = around([y.b, { ...box, x: box.x + x.d, y: box.y + y.d }]); line(`top:${y.at}px;left:${a.x - 8}px;width:${a.w + 16}px;height:0`) }
    return { x: x.d || (gap?.side && Math.abs(gap.x) < reach ? gap.x : 0), y: y.d || (gap?.over && Math.abs(gap.y) < reach ? gap.y : 0) }
  }
  clearGuides() { this.guides.replaceChildren() }
}

/** Which way a curve is heading where it ends, or where it begins, looking outwards. */
function tangent(d: string, end: boolean) {
  const n = d.match(/-?[\d.]+/g)!.map(Number), [a, b, c, e] = end ? [n[4], n[5], n[6], n[7]] : [n[2], n[3], n[0], n[1]]
  return Math.atan2(e - b, c - a)
}
function head(at: { x: number; y: number }, turn: number) {
  const p = (r: number, a: number) => `${(at.x + Math.cos(turn + a) * r).toFixed(1)} ${(at.y + Math.sin(turn + a) * r).toFixed(1)}`
  return svg('path', { class: 'head', d: `M${at.x.toFixed(1)} ${at.y.toFixed(1)}L${p(-10, 0.42)}L${p(-10, -0.42)}Z` })
}
export { SLIDE }
