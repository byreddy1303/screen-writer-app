import type { Editor, JSONContent } from '@tiptap/core'
import type { Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { borderMenu, editMath, followLink, putIn } from '../app/asks'
import { blocks, freshId, type Host } from '../app/blocks'
import { suggest } from '../app/suggest'
import { openFor, Typing } from '../app/typing'
import { h, menu, open, pageFor, type Choice } from '../app/ui'
import { fetchPicture, lookAt } from '../app/web'
import { faceOf } from '../core/faces'
import type { Also } from '../core/doc'
import { bounds } from '../core/geometry'
import { FONTS, type Item, type Prefs } from '../core/types'
import { uid, type Writer } from '../core/writer'
import { isNotes, pathOf, type Doc } from '../pages/document'
import { keyOf } from '../pages/keys'
import type { Kept } from '../ready/read'
import { files, kv } from '../platform/kv'
import { wordsKey, type Meta } from '../platform/library'
import { draw } from './diagram'
import { ACROSS, addCard, amend, amendLink, APART, around, arrange, boxOf, branch, CARD, cardOf, clearOf, copyIn, copyOut, EDGE, EMPTY, folded, freshSize, hang, HUES, makeWay, MARKS, meets, newId, nodesOf, opened, pinsOf, placeFor, placeOn, redone, remove, roomFor, settled, sheetFor, shift, shrunk, sizeIn, SLIDE, stretch, TEXT, tie, treeOf, untie, wideOf, type Board, type Box, type Card, type Link, type Look, type MarkKind, type More, type Size, type Spot, type Way } from './graph'
import { carried, crowded, lyingOn, patches, taken, uncrowded, type Patch } from './carry'
import { cursorAt, Flow, freshLine, pasteInto, roomOf } from './flow'
import { blank, drawingIn, titleOf, wordsOf } from './keep'
import { boxed, dropOf, PAD, roomAt, seat, settingOf, shows, startAt, TYPE, within, type Setting } from './onpage'
import { read, sectionCount, sections, type Section } from './paste'
import { hueOf, NoteSlide, type Hand } from './slide'

/** What the reader does for the notes in it. */
export interface Reader {
  readonly doc: Doc; readonly meta: Meta; readonly w: Writer
  items(): readonly Item[]
  /** The page being read, which is never a note slide. */
  slide(): string
  /** What is on show in the middle of the window, which may be a note slide. */
  now(): string
  el(key: string): HTMLElement
  /** Window pixels per page unit, where this page is shown. */
  zoomOf(key: string): number
  /** A note slide, or a page that is typed on, has another size now. */
  sized(key: string): void
  /** Note slides were added or taken away. */
  laid(): void
  /** Remember what the document is made of. */
  keep(): void
  go(key: string): void | Promise<void>
  /** The small pages at the side may need drawing again. */
  stale(): void
  paired(): boolean
  pair(on: boolean): void
  unsaved(is: boolean): void
}
export type Copied = { board: Board; ink: Item[] }
export const KIND = 'application/x-kalam-notes'
/** How the text tool is set, as a card on a page has it. A colour that wouldn't show on this paper is left out. */
const lookOf = (on: Setting | null, t: Prefs['text']): Partial<Card> => ({
  ...(shows(on, t.color) && { ink: t.color, ...(t.finish && { finish: t.finish }) }), ...(t.size !== 22 && { size: Math.max(0.6, Math.min(4, Math.round((t.size / 22) * 100) / 100)) }), ...(t.face ? { font: faceOf(t.face) } : t.font !== 'sans' && { font: FONTS[t.font] }),
})
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const away = '.float, .rfloat, .menu, dialog, #notebar, #cardbar, #toast, #wall'

/** One thing that was done to a board, as it is kept for undo. */
interface Done { key: string; before: Board; after: Board; also: Also }
/**
 * Runs the notes: which cards are picked, the one being written in, dragging,
 * the keyboard, the clipboard and undo. The reader shows the note slides and
 * this makes them work. It does the same for what is typed straight on a page
 * of paper: such a page has a board under its own key.
 */
export class Desk implements Hand {
  readonly slides = new Map<string, NoteSlide>()
  list = false
  /** The note slide the keyboard belongs to. */
  at: string | null = null
  private sel = new Set<string>()
  private line: string | null = null
  editing: { key: string; id: string; before: Board; /** The ink as it was when it was begun. */ stood: readonly Item[]; was: JSONContent; fresh: boolean; /** The pen was out, and comes back afterwards. */ pen: boolean; /** It was begun with the text tool, which goes on being the tool in hand. */ tool?: boolean } | null = null
  readonly typing: Typing
  /** What is typed straight on white slides. */
  readonly flow = new Flow(this)
  private dirty = new Set<string>()
  private timer = 0
  private chain: Promise<void> = Promise.resolve()
  /** The latest thing done, so that what settles by itself afterwards is undone with it. */
  private last: Done | null = null
  /** White slides waiting for their first note, by page. */
  private waiting = new Map<string, string>()
  private urls = new Map<string, Promise<string | null>>()
  /** Told when what is picked, or being written in, changes. */
  onlook: () => void = () => {}
  /** Told when notes themselves change. */
  onnotes: () => void = () => {}
  private pointer = { clientX: 0, clientY: 0 }

  constructor(readonly r: Reader) {
    this.typing = new Typing({
      own: r.meta.id, addFile: this.addFile, way: () => 0, busy: () => !this.editing, hand: () => this.editing?.id === TEXT,
      undo: forth => { if (this.editing?.id === TEXT) this.flow.undo(forth); else this.typing.do(c => (forth ? c.redo() : c.undo())) },
      more: { icon: 'graph', label: 'Make a note of this, to move about and join to others', when: () => this.editing?.id === TEXT, run: () => void this.flow.out() },
      pages: () => r.doc.slides().map((k, i) => ({ page: k, label: `${this.word} ${i + 1}` })),
    })
    // Ahead of the page's own keys: with a note picked, arrows move between notes rather than slides.
    addEventListener('keydown', this.key, true)
    addEventListener('pointermove', e => { this.pointer = { clientX: e.clientX, clientY: e.clientY } }, { passive: true })
    // A press anywhere else ends the writing, except on what helps with it.
    addEventListener('pointerdown', e => {
      const t = e.target as Element
      // The tray's inks and the text tool's own panel are about what is being typed.
      const helps = !!this.editing?.tool && e.composedPath().some(n => n instanceof Element && n.matches('.pop, .ink, [data-tool=text]'))
      // An empty place beside the text being written belongs to that text.
      const beside = this.editing?.id === TEXT && !!t.closest?.('.noted') && this.slideAt(t)?.key === this.editing.key && !t.closest('.card, .flow, [data-line]')
      if (this.editing && !helps && !beside && !this.view(this.editing)?.el.contains(t) && !t.closest?.(away)) this.done()
      else if (!this.editing && (this.sel.size || this.line || this.caret) && !t.closest?.('.noted') && !t.closest?.(away)) this.pick(null)
    }, true)
    addEventListener('pagehide', () => void this.flush())
    document.addEventListener('visibilitychange', () => { if (document.hidden) void this.flush() })
  }
  get word() { return this.r.meta.view === 'slides' ? 'Slide' : 'Page' }

  /* ---------- pictures and links ---------- */

  addFile = async (b: Blob) => { const src = `${this.r.meta.id}:pic-${uid()}`; await files.put(src, b); return src }
  picture = (src: string) => { let u = this.urls.get(src); if (!u) this.urls.set(src, (u = files.get(src).then(b => (b ? URL.createObjectURL(b) : null)).catch(() => null))); return u }
  readonly host: Host = {
    white: true, picture: this.picture, editMath, borderMenu, settled: () => !!this.editing,
    takePen: () => this.r.w.setMode('draw'),
    openDoc: (id, page) => { if (id !== this.r.meta.id) return open(pageFor(id, page)); if (page) void this.r.go(page) },
    adopt: async src => { const b = await fetchPicture(src); return b ? this.addFile(b) : null },
    ready: { haul: (el, e) => this.haul(el, e), drop: el => this.alone(el, () => this.erase()), twin: el => this.alone(el, c => void this.putReady({ ...drawingIn(c)!.attrs as { fig: string; name: string }, kept: { ...(drawingIn(c)!.attrs?.kept as Kept | null), t: undefined } })), out: el => { const key = this.slideAt(el)?.key; return key && el.closest('.flow') ? () => void this.flow.outOf(key, el) : null } },
  }
  /** Do something to the card that a drawing has to itself. False where it is part of something longer. */
  private alone(el: HTMLElement, f: (c: Card) => void): boolean {
    const s = this.slideAt(el), id = el.closest<HTMLElement>('.card')?.dataset.card, c = s && id ? cardOf(this.boardOf(s.key), id) : undefined
    if (!s || !c || !drawingIn(c)) return false
    this.done(); this.pick(s.key, [c.id], null, false); f(c); if (this.r.w.mode === 'draw') this.pick(null)
    return true
  }
  /** Taken hold of by the small bar over it, which can be done with the pen out as well. What is written on it goes along. */
  private haul(el: HTMLElement, e: PointerEvent) {
    const s = this.slideAt(el), id = el.closest<HTMLElement>('.card')?.dataset.card
    if (!s || !id) return
    this.done(); this.lift(s, e, id)
    if (this.r.w.mode === 'draw') addEventListener('pointerup', () => setTimeout(() => { if (this.r.w.mode === 'draw') this.pick(null) }), { once: true })
  }
  /** Put a ready-made drawing on a page or a white slide, and open its panel. Its rows are about as tall as the lines of ruled paper, unless it is too wide for that. */
  async putReady(f: { fig: string; name: string; kept?: Kept }, key = this.target(), at?: { x: number; y: number }) {
    const { usualOf } = await import('../ready/view'), on = this.setting(key), { w } = usualOf(f.fig, f.kept), room = on ? roomAt(on, on.left) - 30 : 700, k = Math.round(Math.max(0.6, Math.min(1, room / w)) * 100) / 100, id = freshId()
    // Near the side of the page there isn't room for all of it, so it begins further in.
    const to = at && on ? { x: Math.max(4, Math.min(at.x, on.w - w * k - 34)), y: at.y } : at
    const node = { type: 'ready', attrs: { id, fig: f.fig, name: f.name, kept: f.kept ?? null, k } }, [card] = await this.put_([{ type: 'doc', content: [node] }], key, { at: to, room: await roomOf(node) })
    if (this.r.w.mode === 'draw') this.pick(null)
    void openFor(id); return card
  }

  /* ---------- what is on show ---------- */

  boardOf = (key: string) => this.r.doc.boardOf(key)
  scaleOf = (key: string) => (this.r.zoomOf(key) * this.r.doc.page(key).own.w) / ACROSS
  picked(key: string) { return key === this.at ? { cards: this.sel, line: this.line } : { cards: new Set<string>(), line: null } }
  pins(key: string) { const { doc } = this.r, slide = doc.slideOf(key); return isNotes(key) ? pinsOf(this.notesOf(slide).map(k => doc.boardOf(k))) : [] }
  private settings = new Map<string, { of: string; set: Setting }>()
  /** How typing sits on a page of paper. Null for a white slide, which has nothing to keep to. */
  setting = (key: string): Setting | null => {
    const p = this.r.doc.page(key)
    if (!p?.paper || p.about) return null
    const of = `${p.paper} ${p.own.w} ${p.own.h} ${p.w}`, had = this.settings.get(key)
    if (had?.of === of) return had.set
    const set = settingOf(p.paper, p.own, p.w); this.settings.set(key, { of, set }); return set
  }
  /** The white slides of a page. A page without any has a blank one waiting. */
  notesOf(slide: string): string[] {
    const { doc } = this.r, has = doc.notesOf(slide)
    if (has.length || isNotes(slide)) return has
    let k = this.waiting.get(slide)
    if (!k || !doc.page(k)) this.waiting.set(slide, (k = doc.blankNotes(slide)))
    return [k]
  }
  private base(key: string) { return freshSize(this.r.doc.page(key).own) }
  view(at: { key: string; id: string } | null) { return at ? this.slides.get(at.key)?.cards.get(at.id) : undefined }

  mount(key: string, el: HTMLElement) {
    if (this.slides.has(key)) return this.fit(key)
    const s = new NoteSlide(key, el, this); el.classList.toggle('listed', this.list && isNotes(key))
    this.slides.set(key, s); this.fit(key)
    // What stands in the text of a slide may be about to become larger or smaller. This is the last moment to see what lies where.
    for (const what of ['stir', 'pointerdown']) s.board.addEventListener(what, e => { if ((e.target as Element).closest('.flow')) this.flow.grip(key) }, true)
    s.board.addEventListener('dragstart', e => { if (!this.editing || !this.view(this.editing)?.el.contains(e.target as Node)) e.preventDefault() })
    el.addEventListener('dblclick', this.double); el.addEventListener('contextmenu', this.context); el.addEventListener('change', this.ticked, true)
  }
  unmount(key: string) {
    const s = this.slides.get(key)
    if (!s) return
    if (this.editing?.key === key) this.done()
    this.flow.keep(key)
    if (this.at === key) this.pick(null)
    s.el.removeEventListener('dblclick', this.double); s.el.removeEventListener('contextmenu', this.context); s.el.removeEventListener('change', this.ticked, true)
    s.destroy(); this.slides.delete(key)
  }
  fit(key: string) { const s = this.slides.get(key), p = this.r.doc.page(key); if (s) s.fit(p.own, p.shift ?? { x: 0, y: 0 }, this.r.zoomOf(key)) }
  /** The notes are under a cloth. Handwriting lies above everything on the page, so it has to be left out instead. */
  veiled = false
  veil(on: boolean) { if (this.veiled !== on) { this.veiled = on; this.r.w.refresh() } }
  setList(on: boolean) {
    this.done()
    if (on) for (const k of this.slides.keys()) this.flow.grip(k)
    this.list = on
    for (const s of this.slides.values()) { s.el.classList.toggle('listed', on && !s.on); s.draw() }
    if (!on) for (const k of this.slides.keys()) this.flow.catchUp(k)
    this.r.w.refresh(); this.onlook()
  }
  /** The paper may be of another colour now, which drawings have to go along with. */
  redraw() { for (const s of this.slides.values()) s.draw(); dispatchEvent(new Event('repaper')) }
  /** The notebook has other paper now: what is typed moves to the nearest line of that. */
  reseat() {
    for (const key of this.r.doc.meta.typed ?? []) { const on = this.setting(key), b = this.boardOf(key); if (on && b.cards.length) this.quiet(key, { ...b, cards: b.cards.map(c => ({ ...c, y: seat(on, c, c.y) })) }) }
    this.redraw()
  }

  /* ---------- changing ---------- */

  begins = (key: string) => this.flow.begins(key)
  refill = (e: Editor, doc: JSONContent | null) => this.flow.refill(e, doc)
  lying = (key: string) => this.flow.lying(key)
  put(key: string, b: Board) {
    const { doc } = this.r
    if (doc.boardOf(key) === b) return
    const p = doc.page(key), size = () => ({ w: p.w, h: p.h, x: p.shift?.x, y: p.shift?.y }), was = size()
    doc.boards.set(key, b)
    if (!same(was, size())) this.r.sized(key)
    // Words brought back by undo make it a page that is typed on again.
    if (!isNotes(key) && b.cards.some(c => c.doc)) doc.keepNotes(key)
    // A spot on the slide is numbered across all its note slides, so the others may change as well.
    for (const s of this.slides.values()) if (s.key === key || doc.slideOf(s.key) === doc.slideOf(key)) s.draw()
    if (this.at === key) { this.sel = new Set([...this.sel].filter(id => cardOf(b, id))); if (this.line && !b.links.some(l => l.id === this.line)) this.line = null }
    if (doc.hasNotes(key)) { this.dirty.add(key); this.saveSoon() }
    this.onlook(); this.onnotes(); this.r.stale()
  }
  /** Nothing may lie outside a page of paper, except below, where it grows. */
  private inside(key: string, b: Board) { const on = this.setting(key); return on ? within(on, b) : b }
  quiet = (key: string, b: Board, ink: Item[] = []) => {
    // A card that makes way for one being written in takes what was drawn on it along.
    const was = this.boardOf(key), c = this.carry(key, was, b), moved = [...c.add, ...ink], { doc } = this.r.w, mine = this.last?.key === key && this.last.after === was ? this.last : null
    if (mine) mine.after = c.board
    this.put(key, c.board)
    if (this.flow.along(key, was, c.board, moved)) return
    // It is part of what was done last, and goes back with it. While a note is being written, that is seen to when it is done.
    if (mine && this.editing?.key !== key) doc.extend(mine.also, moved.flatMap(i => doc.get(i.id) ?? []), moved); else doc.amend(moved)
  }
  /** Something was done to a note slide, and can be undone, with any ink that went with it. `along` makes it part of what was done just before. */
  change(key: string, next: Board, ink: { del: Item[]; add: Item[] } = { del: [], add: [] }, before = this.boardOf(key), along = false) {
    next = this.inside(key, next)
    if (next === before && !ink.del.length && !ink.add.length) return
    this.adopt(key)
    const s: Done = (this.last = { key, before, after: next, also: { undo: () => this.back(s, s.after, s.before), redo: () => this.back(s, s.before, s.after), here: () => this.slides.has(key) } })
    this.put(key, next)
    const { doc } = this.r.w
    if (along) { doc.along(s.also); s.also = doc.last!; doc.extend(s.also, ink.del, ink.add) } else doc.alongside(s.also, ink.del, ink.add)
  }
  /** Handwriting that has had to make way since these were the strokes, as it was then and as it is now. It is back where it was after this, until that is made one step with whatever it made way for. */
  private pushed(key: string, stood: readonly Item[]): { del: Item[]; add: Item[] } {
    const { doc } = this.r.w, del = stood.filter(i => { const now = doc.get(i.id); return now && now !== i && keyOf(i) === key }), add = del.map(i => doc.get(i.id)!)
    doc.amend(del)
    return { del, add }
  }
  private back(s: { key: string }, from: Board, to: Board) { this.done(); this.last = null; this.put(s.key, redone(this.boardOf(s.key), from, to)) }
  /** The blank slide that was waiting has something on it now, so it belongs to the document. */
  adopt(key: string) {
    const { doc } = this.r
    if (doc.hasNotes(key)) return
    doc.keepNotes(key); this.dirty.add(key); this.saveSoon(); this.r.keep()
    if (isNotes(key)) { this.waiting.delete(doc.slideOf(key)); this.r.laid() }
  }
  /** Whether anything at all is on a note slide. */
  private bare(key: string) { return !this.r.doc.boardOf(key).cards.length && !this.r.items().some(i => i.anchor?.path === pathOf(key)) }
  /**
   * A page's only note slide goes back to waiting once nothing is on it any
   * more. Where there are several, somebody added them, so they stay until they
   * are taken away, empty or not.
   */
  prune(slide: string) {
    const { doc } = this.r, [k, more] = doc.notesOf(slide)
    if (!k || more || !this.bare(k)) return
    doc.dropNotes(k); this.waiting.set(slide, k)
    this.r.keep(); this.r.laid()
  }

  /** Another white slide for the same page. */
  addSlide(slide = this.r.slide()) {
    const { doc, w } = this.r, before = doc.notesOf(slide), first = this.notesOf(slide)[0]
    if (!doc.hasNotes(first)) this.adopt(first)
    const key = doc.addNotes(slide), after = doc.notesOf(slide), set = (l: string[]) => { doc.setNotes(slide, l); this.r.keep(); this.r.laid() }
    set(after); w.doc.alongside({ undo: () => set(before.length ? before : [first]), redo: () => set(after), here: () => this.r.slide() === slide })
    return key
  }
  /** And bring it into sight, ready to be written on: with the pen, if that is in hand, or else with the cursor in it. */
  async another(slide = this.r.slide()) {
    this.done()
    const key = this.addSlide(slide), { w } = this.r
    if (this.r.paired()) this.pick(key); else await this.r.go(key)
    for (let i = 0; i < 20 && !this.flow.editorOf(key); i++) await new Promise(ok => setTimeout(ok, 16))
    if (this.r.paired()) this.r.el(key).scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    if (w.mode === 'browse' && !this.editing && this.r.slide() === slide) this.flow.begin(key)
    return key
  }
  /** Take a note slide away, with everything on it. Its ink is kept aside, and undo brings all of it back. */
  dropSlide(key: string) {
    const { doc, w } = this.r, slide = doc.slideOf(key), before = doc.notesOf(slide), after = before.filter(k => k !== key), set = (l: string[]) => { doc.setNotes(slide, l); this.r.keep(); this.r.laid() }
    if (!before.includes(key)) return
    this.done(); set(after); w.doc.alongside({ undo: () => set(before), redo: () => set(after), here: () => this.r.slide() === slide })
    w.toast('Took the note slide away.', { label: 'Undo', run: () => w.undo() }, 8000)
  }

  /* ---------- saving ---------- */

  private saveSoon() { this.r.unsaved(true); clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.flush(), 500) }
  get waitingToSave() { return this.dirty.size > 0 }
  flush(): Promise<void> {
    clearTimeout(this.timer); this.typed()
    const keys = [...this.dirty]
    this.dirty.clear()
    if (!keys.length) return this.chain
    return (this.chain = this.chain.then(async () => {
      await this.r.doc.saveBoards(keys)
      await kv.set({ [`${wordsKey(this.r.meta.id)}|notes`]: this.words() })
      this.r.keep(); if (!this.dirty.size) this.r.unsaved(false)
    }).catch((why: Error) => { keys.forEach(k => this.dirty.add(k)); this.r.w.toast(`These notes haven’t been saved. ${why.message}`, { label: 'Try again', run: () => void this.flush() }) }))
  }
  /** What the notes say, by page, for searching. */
  private words() { const { doc } = this.r, out: Record<string, string> = {}; for (const s of doc.slides()) { const t = doc.boardsOf(s).flatMap(k => doc.boardOf(k).cards.map(c => wordsOf(c.doc))).join(' ').replace(/\s+/g, ' ').trim(); if (t) out[s] = t } return out }

  /* ---------- picking ---------- */

  get chosen(): Card[] { const b = this.at ? this.boardOf(this.at) : EMPTY; return b.cards.filter(c => this.sel.has(c.id)) }
  get chosenLine(): Link | undefined { return this.at && this.line ? this.boardOf(this.at).links.find(l => l.id === this.line) : undefined }
  pick(key: string | null, ids: Iterable<string> = [], line: string | null = null, focus = true) {
    const was = this.at
    this.at = key; this.sel = new Set(ids); this.sel.delete(TEXT); this.line = line; this.stand(null)
    if (key && isNotes(key)) this.lately.set(this.r.doc.slideOf(key), key)
    if (was && was !== key) this.slides.get(was)?.draw()
    const s = key ? this.slides.get(key) : null
    s?.draw(); if (s && focus && !this.editing) s.board.focus({ preventScroll: true })
    this.onlook()
  }

  /* ---------- where typing would begin ---------- */

  /**
   * An empty place that was pressed. A cursor stands there, and whatever is
   * typed next begins there, as it would in any document. While it stands,
   * letters are letters; without it they are the keys the menus show.
   */
  private caret: { key: string; x: number; y: number } | null = null
  private standing = h('i', { class: 'stand', 'aria-hidden': 'true' })
  private stand(s: NoteSlide | null, p?: { x: number; y: number }) {
    if (!s || !p) { if (this.caret) { this.caret = null; this.standing.remove() } return }
    const at = this.startAt(s.key, p); this.caret = { key: s.key, ...at }
    this.standing.style.cssText = `left:${at.x + PAD.x}px;top:${at.y + PAD.y}px;height:${s.on?.lead ?? TYPE * 1.5}px`; s.board.append(this.standing)
  }
  /** Where something pasted should go, if a place was pressed for it. */
  get waitingAt() { return this.caret && this.slides.has(this.caret.key) ? { key: this.caret.key, at: { x: this.caret.x, y: this.caret.y } } : null }
  /** Begin typing at the cursor. */
  private begin(): boolean {
    const c = this.caret
    if (!c || !this.slides.has(c.key)) return false
    this.add('free', c.key, null, { x: c.x, y: c.y }, this.asWords(c.key, c.x)); return true
  }
  /** What makes a new note on a white slide only words, with no card behind them, that run on to its far side. On paper they are that already. */
  private asWords(key: string, x: number): Partial<Card> { return this.setting(key) ? {} : { box: false, fit: true, wide: 0, w: Math.max(170, Math.round(this.side(key) - x - EDGE)) } }

  /** Bring a card into view if it isn't. */
  reveal(key: string, id: string, smooth = true) {
    const s = this.slides.get(key), v = s?.cards.get(id)
    if (id === TEXT) return void s?.el.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'instant' })
    if (v) v.el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: smooth ? 'smooth' : 'instant' })
  }
  /** Go to a note, wherever it is. */
  async show(key: string, id: string) {
    const { doc } = this.r
    // With the pen down, so that it can be written in or moved at once.
    if (!isNotes(key)) { if (this.r.w.mode === 'draw') this.r.w.setMode('browse'); if (this.r.slide() !== key || !this.slides.has(key)) await this.r.go(key) }
    else if (!this.r.paired() || this.r.slide() !== doc.slideOf(key)) { await this.r.go(doc.slideOf(key)); if (!this.slides.has(key)) this.r.pair(true) }
    // Folded away or shrunk, it would be hard to find.
    let b = this.boardOf(key); const t = treeOf(b)
    for (let up = t.parent.get(id); up && up !== SLIDE; up = t.parent.get(up)) if (cardOf(b, up)?.fold) b = amend(b, up, { fold: undefined })
    if (b !== this.boardOf(key)) this.turn(key, b)
    for (let i = 0; i < 20 && !this.slides.get(key)?.cards.has(id); i++) await new Promise(r => setTimeout(r, 50))
    this.pick(key, [id]); this.reveal(key, id)
    if (id !== TEXT) this.view({ key, id })?.el.animate([{ outlineColor: 'transparent', outlineOffset: '10px' }, { outlineColor: 'var(--c)', outlineOffset: '2px' }], { duration: 420, easing: 'ease-out' })
  }

  /* ---------- writing in a card ---------- */

  editor(card: Card, key: string) {
    if (card.id === TEXT) return this.page(key)
    const ask = () => (this.editing?.fresh ? 'Write, or press / to insert' : 'Write, or press / to insert')
    const mine = () => this.editing && this.view(this.editing)?.editor
    return {
      extensions: [...blocks(this.host, n => (n.type.name === 'heading' ? 'Heading' : n.type.name === 'detailsSummary' ? 'What it’s about' : ask())), suggest('insert', '/', this.typing.findInsert, { spaces: true, quiet: true }), suggest('docs', '[[', this.typing.findDocs, { spaces: true, empty: 'No note or PDF by that name.' })],
      editorProps: {
        attributes: { 'aria-label': 'Note', spellcheck: 'true' }, scrollThreshold: this.clear, scrollMargin: this.clear,
        handlePaste: (_v: unknown, e: ClipboardEvent) => { const ed = mine(); return !!ed && !!e.clipboardData && !e.clipboardData.types.includes(KIND) && putIn(ed, e.clipboardData, { link: url => void this.typing.putLink(url), pictures: l => void this.typing.putPictures(l) }) },
        handleDrop: (_v: unknown, e: DragEvent, _s: unknown, moved: boolean) => { const l = [...(e.dataTransfer?.files ?? [])]; if (moved || !l.length || !mine()) return false; void this.typing.putPictures(l); return true },
        handleKeyDown: (_v: unknown, e: KeyboardEvent) => this.typingKey(e),
      },
      // Ticks, captions and picture sizes can be changed without going in to write.
      onUpdate: ({ editor, transaction }: { editor: Editor; transaction: { getMeta(k: string): unknown } }) => {
        const at = this.whose(editor)
        if (!at) return
        if (this.editing?.id === at.id && this.editing.key === at.key) { this.saveTyping(); return }
        const doc = editor.getJSON(), v = this.view(at)!
        v.doc = doc
        const next = amend(this.boardOf(at.key), at.id, { doc })
        if (transaction.getMeta('addToHistory') === false) this.quiet(at.key, next); else this.change(at.key, next)
      },
      onTransaction: ({ editor }: { editor: Editor }) => { if (editor === this.typing.e) { this.typing.bar(); this.typing.around() } },
      onBlur: () => setTimeout(() => { if (!this.typing.e?.isFocused) this.typing.float.hidden = true }, 150),
      ...(card.doc ? {} : {}),
    }
  }
  /** The text of a white slide. It can be written in at any time, by pressing it, as in any note. */
  private page(key: string) {
    const steps = (t: Transaction, more?: Transaction[]) => [t, ...(more ?? [])]
    return {
      editable: true,
      extensions: [...blocks(this.host, n => (n.type.name === 'heading' ? 'Heading' : n.type.name === 'detailsSummary' ? 'What it’s about' : this.editing?.id === TEXT ? 'Write, or press / to insert' : '')), suggest('insert', '/', this.typing.findInsert, { spaces: true, quiet: true }), suggest('docs', '[[', this.typing.findDocs, { spaces: true, empty: 'No note or PDF by that name.' })],
      editorProps: {
        attributes: { 'aria-label': 'Text of this slide', spellcheck: 'true' }, scrollThreshold: this.clear, scrollMargin: this.clear,
        handlePaste: (_v: unknown, x: ClipboardEvent) => { this.enter(key); const e = this.flow.editorOf(key); return !!e && !!x.clipboardData && !x.clipboardData.types.includes(KIND) && putIn(e, x.clipboardData, { link: url => void this.typing.putLink(url), pictures: l => void this.typing.putPictures(l) }) },
        handleDrop: (v: EditorView, x: DragEvent, _s: unknown, moved: boolean) => { const l = [...(x.dataTransfer?.files ?? [])]; if (moved || !l.length) return false; this.enter(key); void this.typing.putPictures(l, v.posAtCoords({ left: x.clientX, top: x.clientY })?.pos); return true },
        handleKeyDown: (_v: unknown, x: KeyboardEvent) => {
          if (document.querySelector('.menu[role=listbox]')) return false
          if (x.key === 'Escape') { x.preventDefault(); x.stopPropagation(); const at = this.editing; if (at && !at.tool) at.pen = false; this.done(); this.pick(at?.tool ? null : key); return true }
          if ((x.metaKey || x.ctrlKey) && !x.altKey && x.key.toLowerCase() === 'z') { x.preventDefault(); x.stopPropagation(); this.flow.undo(x.shiftKey); return true }
          return false
        },
        // A letter that is typed is in the page before the editor hears of it, so this is the last moment to see where everything was. The rest is undo, from the Edit menu.
        handleDOMEvents: { beforeinput: (_v: unknown, x: InputEvent) => { this.flow.grip(key); if (!/^history/.test(x.inputType)) return false; x.preventDefault(); this.flow.undo(x.inputType === 'historyRedo'); return true } },
        handleClickOn: (_v: unknown, _p: number, _n: unknown, _np: number, x: MouseEvent) => followLink(this.flow.editorOf(key), x),
      },
      onFocus: () => this.enter(key),
      onBeforeCreate: ({ editor }: { editor: Editor }) => void editor.on('beforeTransaction', ({ transaction }) => this.flow.before(editor, key, transaction)),
      onTransaction: ({ editor, transaction, appendedTransactions }: { editor: Editor; transaction: Transaction; appendedTransactions?: Transaction[] }) => { this.flow.after(editor, key, steps(transaction, appendedTransactions)); if (editor === this.typing.e) { this.typing.bar(); this.typing.around() } },
      onUpdate: () => this.saveTyping(),
      onBlur: () => setTimeout(() => { if (!this.typing.e?.isFocused) this.typing.float.hidden = true }, 150),
    }
  }
  /** The keyboard has gone to the text of a slide, by a press or in any other way. */
  enter(key: string) {
    const v = this.view({ key, id: TEXT })
    if (!v?.editor || (this.editing?.key === key && this.editing.id === TEXT)) return
    this.done(); this.pick(key, [], null, false)
    this.editing = { key, id: TEXT, before: this.boardOf(key), stood: [], was: {}, fresh: false, pen: false }
    v.el.classList.add('editing'); this.typing.e = v.editor; this.typing.bar(); this.onlook()
  }
  /** Write in the text of a slide, where it was pressed. */
  private write(key: string, where: { clientX: number; clientY: number } | 'end' | 'all' = 'end', o: { pen?: boolean; tool?: boolean } = {}) {
    const e = this.flow.editorOf(key), pen = o.pen ?? this.r.w.mode === 'draw'
    if (!e) return
    if (this.r.w.mode === 'draw') this.r.w.setMode('browse')
    this.enter(key); Object.assign(this.editing!, { pen, tool: o.tool })
    cursorAt(e, typeof where === 'object' ? e.view.posAtCoords({ left: where.clientX, top: where.clientY })?.pos : undefined)
  }
  /** On a page, the line being written keeps clear of the bars at the top of the window and the tray of pens at the bottom. */
  private readonly clear = ((d: Desk) => {
    const page = () => !!d.editing && !isNotes(d.editing.key), text = () => d.editing?.id === TEXT, foot = () => { const t = d.r.w.bar.place; return t?.edge === 'bottom' ? t.deep + 18 : 30 }
    return { get top() { return page() ? 112 : text() ? (d.r.paired() ? 62 : 112) : 5 }, get bottom() { return page() || text() ? foot() : 5 }, left: 5, right: 5 }
  })(this)
  private whose(e: Editor): { key: string; id: string } | null { for (const s of this.slides.values()) for (const [id, v] of s.cards) if (v.editor === e) return { key: s.key, id }; return null }

  /** Open the panel of a drawing that is on show. */
  private async askReady(el: Element | null | undefined) { const { viewIn, change } = await import('../ready/tools'), v = viewIn(el); if (v) change(v) }
  edit(key: string, id: string, where?: { clientX: number; clientY: number } | 'end' | 'all', o: { fresh?: boolean; before?: Board; stood?: readonly Item[]; pen?: boolean; tool?: boolean } = {}) {
    if (this.editing?.key === key && this.editing.id === id) return
    if (id === TEXT) return this.write(key, where, o)
    this.done()
    const s = this.slides.get(key)
    if (!s) return
    const pen = o.pen ?? this.r.w.mode === 'draw'
    if (this.r.w.mode === 'draw') this.r.w.setMode('browse')
    if (cardOf(this.boardOf(key), id)?.min) this.turn(key, amend(this.boardOf(key), id, { min: undefined }))
    const before = o.before ?? this.boardOf(key), stood = o.stood ?? this.r.items()
    const v = s.cards.get(id)
    if (!v?.editor) return
    this.pick(key, [id], null, false)
    this.editing = { key, id, before, stood, was: v.editor.getJSON(), fresh: !!o.fresh, pen, tool: o.tool }
    v.el.classList.add('editing'); v.editor.setEditable(true, false); this.typing.e = v.editor
    const spot = where && typeof where === 'object' ? v.editor.view.posAtCoords({ left: where.clientX, top: where.clientY })?.pos : undefined
    // It takes the keyboard at once, or the first letter typed would be taken for a command.
    if (where === 'all') { v.editor.commands.selectAll(); v.editor.view.focus() } else cursorAt(v.editor, spot, false)
    this.typing.bar(); this.reveal(key, id); this.onlook()
  }
  /** Keep what has been typed so far, now and then, in case something goes wrong. */
  private typingTimer = 0
  private saveTyping() { this.typing.bar(); clearTimeout(this.typingTimer); this.typingTimer = window.setTimeout(() => this.typed(), 700) }
  private typed() {
    clearTimeout(this.typingTimer)
    const at = this.editing, v = this.view(at), { big } = this
    this.flow.keepAll()
    if (at?.id === TEXT) return
    if (big) { const doc = big.e.getJSON(), b = this.boardOf(big.key); if (!same(doc, cardOf(b, big.id)?.doc)) this.quiet(big.key, amend(b, big.id, { doc })); return }
    if (!at || !v?.editor) return
    const doc = v.editor.getJSON()
    if (same(doc, v.doc) || blank({ doc } as Card)) return
    this.adopt(at.key); v.doc = doc; this.quiet(at.key, amend(this.boardOf(at.key), at.id, { doc }))
  }
  /** Stop writing in a card. One left empty isn't kept. */
  done(): string | null {
    const at = this.editing
    if (!at) return null
    clearTimeout(this.typingTimer); this.editing = null
    const v = this.view(at)
    this.typing.e = null; this.typing.rest()
    if (at.id === TEXT) { v?.el.classList.remove('editing'); this.flow.rest(at.key) } else if (v?.editor) {
      const doc = v.editor.getJSON(), now = this.boardOf(at.key), empty = blank({ doc } as Card)
      v.editor.setEditable(false, false); v.el.classList.remove('editing'); getSelection()?.removeAllRanges()
      if (empty && at.fresh) { this.put(at.key, at.before); this.pushed(at.key, at.stood) }
      else if (empty) { v.doc = null; this.change(at.key, remove(now, [at.id]), this.pushed(at.key, at.stood), at.before) }
      else if (at.fresh || !same(doc, at.was)) { v.doc = doc; this.change(at.key, amend(now, at.id, { doc }), this.pushed(at.key, at.stood), at.before) }
    }
    if (at.pen) this.r.w.setMode('draw')
    this.onlook()
    return at.id
  }
  private typingKey(e: KeyboardEvent): boolean {
    const at = this.editing, ed = this.typing.e
    if (!at || !ed || document.querySelector('.menu[role=listbox]')) return false
    // The text tool stays in hand, as it does for anything written with it.
    if (e.key === 'Escape' && at.tool && at.pen) { e.preventDefault(); e.stopPropagation(); this.done(); this.pick(null); return true }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); at.pen = false; this.done(); if (this.at) this.pick(this.at, this.sel); return true }
    const on = (how: 'under' | 'after') => { const back = { pen: at.pen, tool: at.tool }; at.pen = false; const id = this.done(); if (id && cardOf(this.boardOf(at.key), id)) this.add(how, at.key, id, undefined, {}, undefined, back) }
    const inside = ed.isActive('listItem') || ed.isActive('taskItem') || ed.isActive('table') || ed.isActive('codeBlock') || ed.isActive('details')
    if (e.key === 'Tab' && !inside && !e.altKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); on(e.shiftKey ? 'after' : 'under'); return true }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); on('after'); return true }
    return false
  }
  /** A box was ticked without going in to write. */
  private ticked = (e: Event) => {
    const box = e.target as HTMLInputElement, el = box.closest<HTMLElement>('.card'), s = this.slideAt(box)
    if (box.type !== 'checkbox' || !el || !s) return
    const v = s.cards.get(el.dataset.card!), li = box.closest('li')
    if (!v?.editor || v.editor.isEditable || !li) return
    e.stopPropagation()
    const { view, state } = v.editor, pos = view.posAtDOM(li, 0) - 1, node = state.doc.nodeAt(pos)
    if (node?.type.name === 'taskItem') view.dispatch(state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: box.checked }))
  }

  /* ---------- making ---------- */

  /** What to put something on when nothing has been pointed to: a note slide, or the page of paper being read. */
  target(): string {
    const now = this.r.now(), here = this.r.slide(), at = this.at && this.slides.has(this.at) ? this.at : null
    // A page that was typed on and has been scrolled past isn't meant any more.
    if (at && (isNotes(at) || at === here)) return at
    if (!this.r.paired() && (isNotes(now) || this.setting(now))) return now
    const all = this.notesOf(here), up = all.filter(k => this.slides.has(k)), l = this.lately.get(here)
    if (up.length < 2) return up[0] ?? all[0]
    // Of several, the one that was worked on last, as long as it can be seen. Or else the one there is most to see of.
    const seen = (k: string) => { const r = this.slides.get(k)!.el.getBoundingClientRect(); return Math.min(r.bottom, innerHeight) - Math.max(r.top, 100) }
    return l && up.includes(l) && seen(l) > 40 ? l : up.reduce((a, b) => (seen(b) > seen(a) + 1 ? b : a))
  }
  /** Which of its note slides was worked on last, for every slide. */
  private lately = new Map<string, string>()
  /** Where a new card goes for its writing to begin at a place that was pressed. */
  startAt(key: string, p: { x: number; y: number }, c: Partial<Card> = {}) { const on = this.setting(key); return on ? startAt(on, c, p) : { x: Math.round(p.x - PAD.x), y: Math.round(p.y - PAD.y - TYPE * 0.75 * (c.size ?? 1)) } }
  /** How far to the right a slide or page reaches, on its board. */
  private side(key: string) { const p = this.r.doc.page(key); return ((p.w - (p.shift?.x ?? 0)) * ACROSS) / p.own.w }
  /** Where something goes when nobody has said where. */
  private placed(b: Board, size: (id: string) => Size, key: string, up: string, box: Size, c: Partial<Card> = {}): { x: number; y: number } {
    const on = this.setting(key)
    if (!on) { const [all, of] = this.crowd(key, this.clearly(key, b, up), size); return placeFor(all, of, this.base(key), up, box) }
    const foot = up === SLIDE ? this.inkFoot(key) : 0
    if (up === SLIDE && !foot && !b.cards.length) return { x: Math.round(on.left), y: seat(on, c, on.top - dropOf(on, c)) }
    const p = placeOn(b, size, on, up, box, foot); return { x: p.x, y: seat(on, c, p.y, true) }
  }
  /** Handwriting that lies on no note. */
  loose = (key: string, b = this.boardOf(key), size = this.sizeOn(key)): Patch[] => patches(this.r.doc, this.r.items(), key, b, size)
  lower = (key: string, i: Item, by: number): Item => this.taken(i, key, 0, by)
  /** A white slide with that counted in, so that nothing new comes to lie on top of it. On paper, typing goes under all the handwriting there is. */
  private crowd(key: string, b: Board, size: (id: string) => Size, all = !this.setting(key)): [Board, (id: string) => Size] {
    const ink = all ? this.loose(key, b) : []
    return [crowded(b, ink), id => ink.find(p => p.id === id) ?? size(id)]
  }
  /** The nearest place up or down a page of paper with room for something as large as this, handwriting counted in. */
  private level(key: string, b: Board, size: (id: string) => Size, on: Setting, at: { x: number; y: number }, s: Size): { x: number; y: number } | undefined {
    const [all, of] = this.crowd(key, b, size, true), boxes = all.cards.map(c => boxOf(c, of)), ys = [at.y, ...boxes.flatMap(o => [o.y + o.h + 6, o.y - s.h - 6, o.y - s.h - 6 - on.lead])].map(y => seat(on, {}, y, true))
    const y = ys.filter(y => y >= 0 && !boxes.some(o => meets({ x: at.x, y, ...s }, o, 3))).sort((p, q) => Math.abs(p - at.y) - Math.abs(q - at.y))[0]
    return y === undefined ? undefined : { x: at.x, y }
  }
  /** Beside a node that was put on the text of a slide, that text is not in the way. */
  private clearly(key: string, b: Board, up: string): Board { return up !== SLIDE && this.lying(key).has(up) ? { ...b, cards: nodesOf(b) } : b }
  /**
   * How large something is that came ready written is known only once it lies
   * there. If it turns out to cover handwriting, it goes to the nearest place
   * with room for all of it; on paper that is under everything.
   */
  private keepOff(key: string, ids: string[], at?: { x: number; y: number }) {
    const s = this.slides.get(key), on = this.setting(key)
    if (!s || (on && !at)) return
    for (const id of ids) {
      const b = this.boardOf(key), c = cardOf(b, id), up = treeOf(b).parent.get(id) ?? SLIDE, rest = { ...b, cards: b.cards.filter(x => x.id !== id) }
      if (!c) continue
      const real = s.size(id), ink = this.loose(key, rest)
      if (!ink.some(p => meets({ x: c.x, y: c.y, ...real }, p, 2))) continue
      const size = (i: string) => ink.find(p => p.id === i) ?? s.size(i), all = crowded(rest, ink), p = on ? this.placed(rest, s.size, key, SLIDE, real, c) : at && up === SLIDE ? clearOf(all, size, at, real) : placeFor(all, size, this.base(key), up, real)
      // What it lay over for a moment isn't its own, so none of that comes along.
      const next = this.inside(key, amend(b, id, p))
      if (this.last?.key === key && this.last.after === b) this.last.after = next
      this.put(key, next)
    }
  }
  /** Move a card to the free place nearest to this one, as part of what was done last. */
  near(key: string, id: string, at: { x: number; y: number }) {
    const b = this.boardOf(key), s = this.slides.get(key), rest = { ...b, cards: b.cards.filter(c => c.id !== id) }
    if (s && cardOf(b, id)) this.quiet(key, amend(b, id, clearOf(...this.crowd(key, rest, s.size), { x: Math.round(at.x), y: Math.round(at.y) }, s.size(id))))
  }
  /** Boxes of the handwriting on a page or slide, on its board. */
  private inkBoxes(key: string): Box[] { const p = this.r.doc.page(key), u = p.own.w / ACROSS; return this.r.doc.inkFor(this.r.items(), key).map(({ item, tf }) => { const b = bounds(item); return { x: (b.x * tf.s + tf.dx - (p.shift?.x ?? 0)) / u, y: (b.y * tf.s + tf.dy - (p.shift?.y ?? 0)) / u, w: (b.w * tf.s) / u, h: (b.h * tf.s) / u } }) }
  inkFoot(key: string) { return this.inkBoxes(key).reduce((m, b) => Math.max(m, b.y + b.h), 0) }
  /** A new card, ready to be written in: hanging from another, following it, or by itself. */
  add(how: 'under' | 'after' | 'free', key = this.target(), from: string | null = [...this.sel].at(-1) ?? null, at?: { x: number; y: number }, extra: Partial<Card> = {}, spot?: Spot, back: { pen?: boolean; tool?: boolean } = {}) {
    this.done()
    const pen = back.pen ?? this.r.w.mode === 'draw', before = this.boardOf(key), stood = this.r.items(), t = treeOf(before), s = this.slides.get(key), size = s?.size ?? sizeIn(before), on = this.setting(key), was = from && how !== 'free' ? cardOf(before, from) : undefined
    const up = how === 'free' || !from ? SLIDE : how === 'under' ? from : (t.parent.get(from) ?? SLIDE), like: Partial<Card> = { ...(was?.font && { font: was.font }), ...(was?.ink && { ink: was.ink }), ...(was?.size && { size: was.size }), ...(was?.box === false && how === 'after' && { box: false, fit: was.fit, wide: 0 }), ...extra }
    // Words on a page may run on to its other side; a branch stays as narrow as the rest of its tree.
    const box = { w: extra.w ?? (on ? CARD : was?.w ?? CARD), h: 46 }
    let b = before
    if (up !== SLIDE && cardOf(b, up)?.fold) b = amend(b, up, { fold: undefined })
    const p = at ?? (how === 'after' && from && up === SLIDE ? this.below(b, size, from, box, key, like) : this.placed(b, size, key, up, box, like)), w = extra.w ?? (on ? (up === SLIDE ? roomAt(on, p.x) : Math.min(CARD + 60, roomAt(on, p.x))) : box.w)
    const made = addCard(b, { ...p, ...(on && { fit: true, wide: 0 }), ...like, w }, { id: up, spot })
    b = made.board
    // It comes straight after the one it follows.
    if (how === 'after' && from && up !== SLIDE) { const kin = t.kids.get(up) ?? [], next = kin[kin.indexOf(from) + 1]; if (next) b = hang(b, made.card.id, up, next) }
    this.put(key, b); this.edit(key, made.card.id, 'end', { fresh: true, before, stood, pen, tool: back.tool })
    return made.card.id
  }
  /** The text tool was pressed here: write in what is there already, or begin something new. `wide` is how far it was dragged, to choose where lines wrap. */
  typeAt(key: string, e: { clientX: number; clientY: number }, wide = 0) {
    const s = this.slides.get(key), { text } = this.r.w.prefs
    if (!s) return
    const id = s.cardAt(e, undefined, true)
    if (id) return this.edit(key, id, e, { tool: true })
    // Its own colour, size and typeface, unless that colour wouldn't show on this paper. On a white slide too it is only words, with no card behind them.
    const look = lookOf(s.on, text), p = this.startAt(key, s.at(e), look)
    this.add('free', key, null, p, { ...look, ...this.asWords(key, p.x), ...(wide && { w: Math.round(wide / s.scale) + PAD.x + 13, fit: undefined }) }, undefined, { pen: true, tool: true })
    if (text.bold) this.typing.do(c => c.setBold())
  }
  /** The text tool has been set to something else: what is being typed with it takes that on. True if there is something. */
  restyle(p: Partial<Prefs['text']>): boolean {
    const { editing: e } = this, on = e && this.setting(e.key)
    if (!e?.tool) return false
    const all = lookOf(on, { ...this.r.w.prefs.text, ...p }), look: Partial<Card> = { ...('color' in p && { ink: all.ink, finish: all.finish }), ...('size' in p && { size: all.size }), ...('font' in p && { font: all.font }) }
    if (Object.keys(look).length) this.quiet(e.key, amend(this.boardOf(e.key), e.id, look))
    if ('bold' in p) this.typing.do(c => (p.bold ? c.setBold() : c.unsetBold()))
    return true
  }
  /** Something typed lies at this point of the window: put the pen down and pick it up. */
  grab(e: { clientX: number; clientY: number }): boolean {
    const s = this.slideAt(document.elementsFromPoint(e.clientX, e.clientY).find(x => x.closest('.noted')) ?? null), id = s?.cardAt(e, undefined, true)
    if (!s || !id) return false
    if (id === TEXT) { this.write(s.key, e, { pen: false }); return true }
    this.r.w.setMode('browse'); this.pick(s.key, [id]); return true
  }
  /** Straight under a card, if there is room, or the next free place. */
  private below(b: Board, size: (id: string) => Size, id: string, s: Size, key: string, look: Partial<Card> = {}) {
    const c = cardOf(b, id)!, at = { x: c.x, y: c.y + size(id).h + APART }, on = this.setting(key)
    if (on) { const p = { x: c.x, y: seat(on, look, c.y + size(id).h, true) }; return b.cards.some(o => o.id !== id && meets({ ...p, ...s }, boxOf(o, size))) ? this.placed(b, size, key, SLIDE, s, look) : p }
    const [all, of] = this.crowd(key, b, size)
    return all.cards.some(o => o.id !== id && meets({ ...at, ...s }, boxOf(o, of), APART - 2)) ? placeFor(all, of, freshSize({ w: ACROSS, h: 450 }), SLIDE, s) : at
  }
  /** Cards that come ready written, such as from the clipboard. Returns the new cards. */
  async put_(docs: JSONContent[], key = this.target(), o: { at?: { x: number; y: number }; from?: string | null; spot?: Spot; mark?: MarkKind; size?: number; /** How large it will be, where that is known. */ room?: Size } = {}): Promise<string[]> {
    this.done()
    const ids: string[] = [], before = this.boardOf(key), s = this.slides.get(key)
    let b = before
    const on = this.setting(key), size = (id: string) => (cardOf(before, id) && s ? s.size(id) : { w: wideOf(cardOf(b, id)), h: cardOf(b, id)?.h ?? 120 })
    for (const doc of docs) {
      // On a page, words run from side to side; a picture or a drawing is as large as it would be on a white slide.
      const own = o.room?.w ?? Math.min(ACROSS - 2 * EDGE, Math.round((await widthFor(doc, this.picture)) * (o.size ?? 1))), alone = !!doc.content?.every(n => /^(picture|diagram|webCard|ready)$/.test(n.type ?? '') || (n.type === 'paragraph' && !n.content?.length)), drawing = !!drawingIn({ doc }), box = { w: on ? Math.min(own, on.w - 40) : own, h: o.room?.h ?? 120 }, up = o.from ?? SLIDE
      // Pressed near the edge of a page, words would come out as a thin strip down it. They begin as far to the left as they need to.
      const wants = on && !alone ? Math.min(box.w, roomAt(on, on.left)) : 0, at = o.at && !ids.length ? (wants && roomAt(on!, o.at.x) < wants ? { x: Math.round(on!.left), y: o.at.y } : o.at) : null
      let free = at ? clearOf(...this.crowd(key, b, size), at, box) : this.placed(b, size, key, up, box); if (at && wants && roomAt(on!, free.x) < wants) free = this.placed(b, size, key, up, box)
      const near = on && at && o.room ? this.level(key, b, size, on, at, box) : undefined, p = near ?? (on && at ? { x: free.x, y: seat(on, {}, free.y, true) } : free)
      // A ready-made drawing takes what room it needs, as that changes with what is put into it.
      const made = addCard(b, { ...p, ...((on && !alone) || drawing ? { w: !on ? 760 : up === SLIDE ? roomAt(on, p.x) : Math.min(own, roomAt(on, p.x)), fit: true } : { w: box.w }), doc, mark: o.mark, ...(o.size && { size: o.size }), h: o.room?.h ?? 60, ...(drawing && { wide: box.w }) }, { id: up, spot: ids.length ? undefined : o.spot })
      b = made.board; ids.push(made.card.id)
    }
    this.change(key, b); if (!o.room) this.keepOff(key, ids, o.at); this.pick(key, ids); if (ids[0]) this.reveal(key, ids[0])
    return ids
  }

  /* ---------- clipboard ---------- */

  /** What is pasted on a white slide goes into its text, as it does in any note, or into the one node that is picked. Nobody gets a node who hasn't asked for one. */
  private async into(data: DataTransfer, key: string, at?: { x: number; y: number }): Promise<boolean> {
    for (let i = 0; i < 80 && !this.flow.editorOf(key); i++) await new Promise(r => setTimeout(r, 25))
    const one = this.at === key && this.sel.size === 1 && !at ? [...this.sel][0] : null
    if (!one || !cardOf(this.boardOf(key), one)) return this.flow.paste(data, key, at)
    this.edit(key, one, 'end', { pen: false })
    const e = this.view({ key, id: one })?.editor
    if (!e) return false
    freshLine(e); return pasteInto(e, data)
  }
  /** Take in what was copied. `at` is a place on the board, and `spot` one on the slide, which only a node of its own can be joined to. `apart` asks for a node too. */
  async paste(data: DataTransfer | null, key = this.target(), at?: { x: number; y: number }, spot?: Spot, apart = false): Promise<boolean> {
    if (!data) return false
    const own = data.getData(KIND)
    if (own) { this.pasteCards(JSON.parse(own) as Copied, key, at); return true }
    if (isNotes(key) && !spot && !apart) return this.into(data, key, at)
    // On a white slide what is pasted hangs from the note that is picked. On a page only something that has branches takes another.
    const one = this.sel.size === 1 ? [...this.sel][0] : null, from = one && this.at === key && boxed(treeOf(this.boardOf(key)), cardOf(this.boardOf(key), one)!, isNotes(key)) ? one : null
    const on = this.setting(key), under = one && !from && !at && this.at === key ? cardOf(this.boardOf(key), one) : null
    if (under) at = { x: under.x, y: under.y + (this.slides.get(key)?.size(under.id).h ?? under.h ?? 44) }
    const pics = [...data.files].filter(f => f.type.startsWith('image/')), html = data.getData('text/html'), text = data.getData('text/plain')
    if (pics.length && !text.trim()) { const l: JSONContent[] = []; for (const f of pics) l.push({ type: 'doc', content: [{ type: 'picture', attrs: { src: await this.addFile(f) } }] }); await this.put_(l, key, { at, from, spot }); return true }
    const r = read({ html, text })
    if (r.kind === 'link') { void this.addLink(r.url, key, at, from, spot); return true }
    if (r.kind === 'none') return false
    const doc = this.parse(r.kind === 'rich' ? r.html : html || text.split(/\n{2,}/).map(p => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`).join('')), cut = sections(doc)
    const [id] = await this.put_([doc], key, { at, from, spot })
    const n = cut ? sectionCount(cut) : 0
    // On a page a long answer reads on as one piece of writing. It can still be split from its menu.
    if (cut && n > 1 && !on) this.r.w.toast('Pasted as one note.', { label: `Split it into ${n} notes`, run: () => this.split(key, id) }, 12000)
    return true
  }
  /** HTML as the content of a card. */
  parse(html: string): JSONContent {
    const any = [...this.slides.values()].flatMap(s => [...s.cards.values()]).find(v => v.editor)?.editor ?? this.scribe
    const box = document.createElement('div'); box.innerHTML = html
    return any.view.someProp('clipboardParser')?.parse(box)?.toJSON() ?? DOMParserOf(any, box)
  }
  /** An editor nobody sees, for reading HTML when no card is open. */
  private get scribe(): Editor { return (this.hidden ??= new EditorClass({ extensions: blocks(this.host, () => ''), content: '' })) }
  private hidden?: Editor

  async addLink(url: string, key = this.target(), at?: { x: number; y: number }, from: string | null = null, spot?: Spot) {
    const [id] = await this.put_([{ type: 'doc', content: [{ type: 'webCard', attrs: { url } }] }], key, { at, from, spot }), p = await lookAt(url).catch(() => null)
    if (!p || !cardOf(this.boardOf(key), id)) return
    const src = p.picture ? await this.addFile(p.picture) : null
    this.quiet(key, amend(this.boardOf(key), id, { ...(src ? { w: this.setting(key) ? 380 : 300 } : {}), doc: { type: 'doc', content: [{ type: 'webCard', attrs: { url, title: p.title ?? '', site: p.site ?? '', about: p.about ?? '', src } }] } }))
  }

  /** What is picked, to be put down elsewhere, with any handwriting lying on it. */
  copied(whole = true): Copied | null {
    const key = this.at
    if (!key || !this.sel.size) return null
    const b = this.boardOf(key), t = treeOf(b), ids = new Set(whole ? [...this.sel].flatMap(id => branch(t, id)) : this.sel)
    return { board: { ...EMPTY, cards: b.cards.filter(c => ids.has(c.id)), links: b.links.filter(l => ids.has(l.b) && (ids.has(l.a) || l.a === SLIDE)) }, ink: this.inkOn(key, ids).map(x => x.item) }
  }
  private pasteCards(c: Copied, key: string, at?: { x: number; y: number }) {
    const fresh = copyOut(c.board, c.board.cards.map(x => x.id)), b = this.boardOf(key), s = this.slides.get(key), left = Math.min(...fresh.cards.map(x => x.x)), top = Math.min(...fresh.cards.map(x => x.y))
    const size = s?.size ?? (() => ({ w: CARD, h: 60 })), w = Math.max(...fresh.cards.map(x => x.x + wideOf(x))) - left, tall = Math.max(...fresh.cards.map(x => x.y + (x.h ?? 60))) - top
    const p = this.landing(key, fresh.cards, at ? clearOf(...this.crowd(key, b, size), at, { w, h: tall }) : this.placed(b, size, key, SLIDE, { w, h: tall })), by = { x: Math.round(p.x - left), y: Math.round(p.y - top) }
    // Spots belong to the slide they were made on.
    const next = copyIn(b, { ...fresh, links: fresh.links.map(l => ({ ...l, spot: undefined })) }, by, SLIDE)
    const ink = c.ink.map(i => ({ ...this.taken(i, key, by.x, by.y), id: uid() }) as Item)
    this.change(key, next, { del: [], add: ink }); this.pick(key, fresh.cards.map(x => x.id)); this.reveal(key, fresh.cards[0].id)
  }

  /** On ruled paper, cards moved together keep their shape, and the topmost comes to sit on a line. */
  private landing(key: string, cards: Card[], p: { x: number; y: number }) { const on = this.setting(key), top = cards.reduce((a, c) => (c.y < a.y ? c : a), cards[0]); return on ? { x: Math.max(0, Math.min(p.x, on.w - 60)), y: seat(on, top, p.y, true) } : p }
  /** Ink that went along to a slide or page, so much further on. It is measured against the width of where it is. */
  private taken(i: Item, to: string, x: number, y: number): Item { return taken(this.r.doc, i, to, x, y) }

  /** Cut a long note up by its headings: one note for each, hanging from the first. */
  split(key: string, id: string) {
    const b = this.boardOf(key), c = cardOf(b, id), cut = c?.doc && sections(c.doc)
    if (!c || !cut) return
    let next = b
    const made: string[] = [], say = (s: Section): JSONContent => ({ type: 'doc', content: s.content })
    const grow = (s: Section, on: string) => { for (const k of s.kids) { const m = addCard(next, { x: c.x, y: c.y, doc: say(k), h: 90, w: CARD, font: c.font }, { id: on }); next = m.board; made.push(m.card.id); grow(k, m.card.id) } }
    if (cut.content.some(n => wordsOf(n).trim())) { next = amend(next, id, { doc: say(cut), w: CARD, h: 60 }); grow(cut, id) } else { const up = treeOf(b).parent.get(id) ?? SLIDE; next = remove(next, [id]); grow(cut, up) }
    void Promise.all(next.cards.map(async x => (made.includes(x.id) || x.id === id) && x.doc ? { ...x, w: await widthFor(x.doc, this.picture) } : x)).then(cards => {
      this.change(key, { ...next, cards }); this.pick(key, made)
      // Lay them out once it is known how tall each has turned out.
      requestAnimationFrame(() => requestAnimationFrame(() => { this.tidy('auto', key, true); this.r.w.toast(`Split into ${made.length} notes.`, { label: 'Undo', run: () => this.r.w.undo() }) }))
    })
  }

  /* ---------- arranging ---------- */

  tidy(way: Way = 'auto', key = this.target(), quietly = false) {
    const b = this.boardOf(key), s = this.slides.get(key)
    if (!s || !nodesOf(b).length) return
    const next = s.on ? this.tidied(b, key, s.on, s.size, way) : settled(stretch(arrange(b, s.size, this.base(key), way)))
    // Handwriting in the way of that goes under it all, together and as it is.
    const ink = s.on ? [] : this.loose(key), hit = ink.filter(p => next.cards.some(c => meets(boxOf(c, s.size), p, 4))), foot = Math.max(...next.cards.map(c => c.y + s.size(c.id).h), ...ink.filter(p => !hit.includes(p)).map(p => p.y + p.h))
    const by = hit.length ? foot + APART * 2 - Math.min(...hit.map(p => p.y)) : 0, off = hit.flatMap(p => p.items), on = off.map(i => this.lower(key, i, by))
    this.glide(key, () => (quietly ? this.quiet(key, next, on) : this.turn(key, next, { del: off, add: on })))
    if (!s.on) this.ontidy(key)
  }
  /** Everything typed on a page, laid out within its width, on its lines and clear of the handwriting. */
  private tidied(b: Board, key: string, on: Setting, size: (id: string) => Size, way: Way): Board {
    const base = { w: Math.min(on.w, ACROSS), h: this.base(key).h }, wide = (x: Board) => around(x.cards.map(c => boxOf(c, size))).w, ids = new Set(b.cards.map(c => c.id))
    let next = [way, 'down', 'columns'].map(w => arrange(b, size, base, w as Way)).find((x, i) => i === 2 || wide(x) <= on.w - 24)!
    const a = around(next.cards.map(c => boxOf(c, size))), left = Math.max(4, Math.min(on.left, on.w - a.w - 12)), lying = new Set(this.inkOn(key, ids).map(x => x.item)), { doc } = this.r
    next = { ...next, cards: next.cards.map(c => ({ ...c, x: Math.round(c.x - a.x + left), y: Math.round(c.y - a.y) })) }
    // Handwriting that lies on a card goes with it. All the rest stays where it is, and the typing keeps off it.
    const p = doc.page(key), u = p.own.w / ACROSS, ink = doc.inkFor(this.r.items(), key).filter(x => !lying.has(x.item)).map(({ item, tf }) => { const k = bounds(item); return { x: (k.x * tf.s + tf.dx) / u, y: (k.y * tf.s + tf.dy) / u, w: (k.w * tf.s) / u, h: (k.h * tf.s) / u } })
    let y = Math.max(0, on.top - 40), n = 0
    const clash = () => next.cards.some(c => { const o = { ...boxOf(c, size), y: c.y + y }; return ink.some(i => meets(o, i, 6)) })
    while (n++ < 400 && clash()) y += on.lead
    next = { ...next, cards: next.cards.map(c => ({ ...c, y: seat(on, c, c.y + y, true) })) }
    for (const c of [...next.cards].sort((m, k) => m.y - k.y)) next = makeWay(next, size, c.id, (id, v) => seat(on, cardOf(next, id)!, v - APART / 2, true))
    return settled(stretch(next))
  }
  /** Once arranged, the notes should all be in sight if they can be read that way. */
  ontidy: (key: string) => void = () => {}
  /** Let cards slide to where they are going rather than jump. */
  private glide(key: string, f: () => void) {
    const s = this.slides.get(key), was = new Map([...(s?.cards ?? [])].map(([id, v]) => [id, { x: parseFloat(v.el.style.left), y: parseFloat(v.el.style.top) }]))
    f()
    if (!s || document.documentElement.classList.contains('calm')) return
    for (const [id, v] of s.cards) { const o = was.get(id), x = o ? o.x - parseFloat(v.el.style.left) : 0, y = o ? o.y - parseFloat(v.el.style.top) : 0; if (x || y) v.el.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' }) }
  }

  /** Handwriting lying on some cards, and where it is on the board. */
  inkOn(key: string, ids: Set<string>) {
    const b = this.boardOf(key), size = this.sizeOn(key), hid = folded(b)
    return lyingOn(this.r.doc, this.r.items(), key, b.cards.filter(c => ids.has(c.id) && !hid.has(c.id)).map(c => ({ x: c.x, y: c.y, ...size(c.id) })))
  }
  /** How big each card is, as it is shown, or as it last was. */
  private sizeOn(key: string) { const s = this.slides.get(key), b = this.boardOf(key); return (id: string): Size => { if (s) return s.size(id); const c = cardOf(b, id); return { w: wideOf(c), h: c?.h ?? 44 } } }
  /** Ink moved by so much on the board. */
  private shifted(key: string, i: Item, x: number, y: number): Item { return this.taken(i, key, x, y) }
  /** Handwriting goes wherever the card under it goes. */
  private carry(key: string, from: Board, to: Board) { return carried(this.r.doc, this.r.items(), key, from, to, this.sizeOn(key)) }
  /** Change a note slide and take the handwriting on its cards along. */
  private turn(key: string, next: Board, ink: { del: Item[]; add: Item[] } = { del: [], add: [] }) { const c = this.carry(key, this.boardOf(key), next); this.change(key, c.board, { del: [...c.del, ...ink.del], add: [...c.add, ...ink.add] }) }

  /** Shrink cards to their first line, or open them again. */
  shrink(on: boolean, ids?: Iterable<string>, key = this.target()) {
    const b = this.boardOf(key), pick = new Set(ids ?? nodesOf(b).map(c => c.id))
    if (!pick.size) return
    let next: Board, lost: string[] = []
    // The whole graph is packed together while it is shrunk, and put back as it was when it is opened. On a page everything keeps its place.
    if (ids || this.setting(key)) next = { ...b, cards: b.cards.map(c => (pick.has(c.id) && !!c.min !== on ? { ...c, min: on || undefined, ...(on ? { h: 40 } : {}) } : c)) }
    else if (on) next = shrunk(b, this.base(key))
    else ({ board: next, lost } = opened(b))
    this.glide(key, () => this.turn(key, next))
    // How tall the rest are is known only once they are drawn, so they find their room after that.
    if (lost.length) requestAnimationFrame(() => requestAnimationFrame(() => {
      const s = this.slides.get(key), now = this.boardOf(key)
      if (!s) return
      if (lost.length === nodesOf(now).length) this.tidy('auto', key, true)
      else { const [all, of] = this.crowd(key, now, s.size), to = uncrowded(roomFor(all, lost, of, this.base(key))); if (to.cards.some((c, i) => c !== now.cards[i])) this.glide(key, () => this.quiet(key, to)) }
    }))
  }
  foldUp(id: string, key = this.target()) { const b = this.boardOf(key), c = cardOf(b, id); if (c && treeOf(b).kids.get(id)?.length) this.turn(key, amend(b, id, { fold: c.fold ? undefined : true })) }
  /** Set something on every picked card. */
  set(p: Partial<Card>, key = this.target(), ids: Iterable<string> = this.sel) { const pick = new Set(ids), b = this.boardOf(key); this.change(key, { ...b, cards: b.cards.map(c => (pick.has(c.id) ? { ...c, ...p } : c)) }) }
  /** How large the writing in what is picked is. On ruled paper its first line stays on a line. */
  resize(size: number) {
    const key = this.at
    if (!key) return
    const b = this.boardOf(key), v = size === 1 ? undefined : size, on = this.setting(key)
    this.change(key, { ...b, cards: b.cards.map(c => { if (!this.sel.has(c.id)) return c; const n = { ...c, size: v }; return on && on.first !== null ? { ...n, y: seat(on, n, c.y + dropOf(on, c) - dropOf(on, n)) } : n }) })
  }
  mark(m: MarkKind | undefined) { const all = this.chosen.every(c => c.mark === m); this.set({ mark: all ? undefined : m, done: undefined }) }
  setLine(p: Partial<Link>) { if (this.at && this.line) this.change(this.at, amendLink(this.boardOf(this.at), this.line, p)) }
  cut() { if (this.at && this.line) { const id = this.line; this.line = null; this.change(this.at, untie(this.boardOf(this.at), id)) } }
  erase(whole = false) {
    const key = this.at
    if (!key || !this.sel.size) return
    const b = this.boardOf(key), t = treeOf(b), ids = new Set([...this.sel].flatMap(id => (whole ? branch(t, id) : [id]))), del = this.inkOn(key, ids).map(x => x.item), n = ids.size
    // The one beside it is picked next, so several can be taken away one after another.
    const last = [...this.sel].at(-1)!, kin = t.kids.get(t.parent.get(last) ?? SLIDE) ?? [], near = kin[kin.indexOf(last) + 1] ?? kin[kin.indexOf(last) - 1] ?? t.parent.get(last)
    this.change(key, remove(b, this.sel, whole), { del, add: [] }); this.pick(key, near && near !== SLIDE && !ids.has(near) ? [near] : [])
    if (n > 1) this.r.w.toast(`Took away ${n} notes.`, { label: 'Undo', run: () => this.r.w.undo() })
  }
  duplicate() { const c = this.copied(false); if (c && this.at) { const l = Math.min(...c.board.cards.map(x => x.x)), t = Math.min(...c.board.cards.map(x => x.y)); this.pasteCards(c, this.at, { x: l + 24, y: t + 24 }) } }
  /** White space on one side of the slide. */
  widenSlide(more: More | undefined, key = this.target()) { this.change(key, stretch(this.boardOf(key), more)) }

  /** Put what is picked on another page's note slide. */
  async send(slide: string) {
    const c = this.copied(), from = this.at, { doc, w } = this.r
    if (!c || !from) return
    const to = !isNotes(from) && this.setting(slide) ? slide : this.notesOf(slide)[0], fresh = copyOut(c.board, c.board.cards.map(x => x.id)), b = this.boardOf(to), left = Math.min(...fresh.cards.map(x => x.x)), top = Math.min(...fresh.cards.map(x => x.y)), size = (id: string) => ({ w: wideOf(cardOf(b, id)), h: cardOf(b, id)?.h ?? 60 })
    const wide = Math.max(...fresh.cards.map(x => x.x + wideOf(x))) - left, tall = Math.max(...fresh.cards.map(x => x.y + (x.h ?? 60))) - top, p = this.landing(to, fresh.cards, this.placed(b, size, to, SLIDE, { w: wide, h: tall })), by = { x: Math.round(p.x - left), y: Math.round(p.y - top) }
    this.adopt(to)
    const was = this.boardOf(from), ids = c.board.cards.map(x => x.id), left2 = remove(was, ids, true), next = this.inside(to, copyIn(b, { ...fresh, links: fresh.links.map(l => ({ ...l, spot: undefined })) }, by, SLIDE))
    const add = c.ink.map(i => this.taken(i, to, by.x, by.y))
    this.last = null; this.put(from, left2); this.put(to, next)
    w.doc.alongside({ undo: () => { this.back({ key: from }, left2, was); this.back({ key: to }, next, b) }, redo: () => { this.back({ key: from }, was, left2); this.back({ key: to }, b, next) }, here: () => this.slides.has(from) || this.slides.has(to) }, c.ink, add)
    this.pick(null)
    w.toast(`Moved to ${this.word.toLowerCase()} ${doc.numberOf(slide)}.`, { label: 'Go there', run: () => void this.show(to, fresh.cards[0].id) }, 7000)
  }

  /* ---------- the pointer ---------- */

  private slideAt(t: EventTarget | null) { const el = (t as Element | null)?.closest?.<HTMLElement>('.noted'); return el ? this.slides.get(el.dataset.own!) : undefined }
  /** Joining: the next thing pressed is what it is joined to. */
  joining: string | null = null

  press = (s: NoteSlide, e: PointerEvent) => {
    const t = e.target as HTMLElement, el = t.closest<HTMLElement>('.card, .flow'), id = el?.dataset.card, line = t.closest<HTMLElement>('[data-line]')?.dataset.line
    if (e.button === 1) { e.preventDefault(); return this.pan(s, e) }
    if (e.button !== 0) return
    if (this.editing?.key === s.key && this.editing.id === id && !t.closest('.port, .edge')) return
    // The text of a white slide answers to a press by itself.
    if (id === TEXT && !this.joining) return
    // Beside or under it, the press is for that text as well.
    if (this.editing?.key === s.key && this.editing.id === TEXT && !id && !line && !e.altKey) return this.marquee(s, e)
    this.done()
    if (this.joining && this.at === s.key) { const from = this.joining; this.stopJoining(); if (id && id !== from) this.change(s.key, tie(this.boardOf(s.key), from, id)); this.pick(s.key, [from]); return }
    if (this.list && !s.on) { if (id) this.pick(s.key, e.shiftKey || e.metaKey ? new Set([...this.sel, id]) : [id]); else this.pick(s.key); return }
    if (t.closest('.fold')) { e.stopPropagation(); if (id) t.addEventListener('click', () => this.foldUp(id, s.key), { once: true }); return }
    if (id && t.closest('.port')) return this.thread(s, e, id)
    if (id && t.closest('.edge')) return this.widen(s, e, id)
    if (id) return this.lift(s, e, id)
    if (line) { e.preventDefault(); return this.pick(s.key, [], line) }
    if (e.altKey) return this.pan(s, e)
    this.marquee(s, e)
  }
  /** Follow the pointer until it is let go. */
  private follow(e: PointerEvent, move: (e: PointerEvent) => void, up: (e: PointerEvent, cancelled: boolean) => void) {
    const id = e.pointerId, mine = (f: (e: PointerEvent) => void) => (x: PointerEvent) => { if (x.pointerId === id) f(x) }
    let last = e
    const go = mine(x => { last = x; move(x) })
    // Near the edge of the window or pane, what is behind scrolls along.
    const tick = setInterval(() => { if (this.edging(last)) move(last) }, 16)
    const stop = (cancelled: boolean) => mine(x => { clearInterval(tick); removeEventListener('pointermove', go, true); removeEventListener('pointerup', ok, true); removeEventListener('pointercancel', no, true); removeEventListener('keydown', esc, true); up(x, cancelled) })
    const ok = stop(false), no = stop(true), esc = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); no(last) } }
    addEventListener('pointermove', go, true); addEventListener('pointerup', ok, true); addEventListener('pointercancel', no, true); addEventListener('keydown', esc, true)
  }
  /** Notes are being dragged. */
  hauling = false
  /** On this slide, or this page. */
  private hauled: NoteSlide | null = null
  private edging(e: { clientX: number; clientY: number }) {
    if (!this.hauling) return false
    const pane = this.hauled?.on ? null : document.getElementById('beside'), r = pane && this.r.paired() ? pane.getBoundingClientRect() : new DOMRect(0, 46, innerWidth, innerHeight - 46), by = (v: number, lo: number, hi: number) => (v < lo + 34 ? -Math.ceil((lo + 34 - v) / 4) : v > hi - 34 ? Math.ceil((v - hi + 34) / 4) : 0)
    const x = Math.max(-14, Math.min(14, by(e.clientX, r.left, r.right))), y = Math.max(-14, Math.min(14, by(e.clientY, r.top, r.bottom)))
    if (!x && !y) return false
    ;(pane && this.r.paired() ? pane : window).scrollBy(x, y); return true
  }

  /** Move a card, and everything hanging from it, or only it with ⌥ held. */
  private lift(s: NoteSlide, e: PointerEvent, id: string) {
    const more = e.shiftKey || e.metaKey || e.ctrlKey, was = this.sel.has(id) && this.at === s.key, from = s.at(e)
    if (more) { const n = new Set(this.at === s.key ? this.sel : []); if (!n.delete(id)) n.add(id); this.pick(s.key, n) } else if (!was) this.pick(s.key, [id])
    let ids: Set<string> | null = null, by = { x: 0, y: 0 }, into: string | null = null, other: NoteSlide | null = null, ink: Item[] = [], shown: Item[] = []
    const b = this.boardOf(s.key), t = treeOf(b), start = { x: e.clientX, y: e.clientY }, { on } = s
    // Only something shown as a card takes in what is dropped on it. Words stay words.
    const takes = (x: string | null) => (x && boxed(t, cardOf(b, x)!, !on) ? x : null)
    const roots = () => [...this.sel].filter(x => { for (let up = t.parent.get(x); up && up !== SLIDE; up = t.parent.get(up)) if (this.sel.has(up)) return false; return true })
    const lit = (x: string | null) => { if (x === into) return; if (into) s.cards.get(into)?.el.classList.remove('into'); into = x; if (x) s.cards.get(x)?.el.classList.add('into') }
    let box = { x: 0, y: 0, w: 0, h: 0 }, all: Box = box
    this.follow(e, m => {
      if (!ids) {
        if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < 5) return
        if (!this.sel.has(id)) this.pick(s.key, [...this.sel, id])
        ids = new Set(m.altKey ? this.sel : [...this.sel].flatMap(x => branch(t, x))); ink = this.inkOn(s.key, ids).map(x => x.item); shown = ink
        s.busy = this.hauling = true; this.hauled = s; document.body.classList.add('hauling'); s.el.classList.add('loose')
        for (const x of ids) s.cards.get(x)?.el.classList.add('lifted')
        const c = cardOf(b, id)!; box = { x: c.x, y: c.y, ...s.size(id) }; all = around(b.cards.filter(x => ids!.has(x.id)).map(x => boxOf(x, s.size)))
      }
      const p = s.at(m); by = { x: p.x - from.x, y: p.y - from.y }
      const over = this.slideAt(document.elementFromPoint(m.clientX, m.clientY)); other = over && over !== s ? over : null
      lit(other ? null : takes(s.cardAt(m, ids)))
      const free = m.metaKey || m.ctrlKey, pull = into || other ? (s.clearGuides(), { x: 0, y: 0 }) : s.snap({ ...box, x: box.x + by.x, y: box.y + by.y }, ids, free)
      by = { x: Math.round(by.x + pull.x), y: Math.round(by.y + pull.y) }
      // On a page it stays on the page, and on ruled paper on the lines.
      if (on && !other) { if (!free && !into) by.y = seat(on, cardOf(b, id)!, box.y + by.y) - box.y; by = { x: Math.max(-all.x, Math.min(by.x, Math.max(-all.x, Math.floor(on.w - all.x - all.w)))), y: Math.max(-all.y, by.y) } }
      for (const x of ids) { const v = s.cards.get(x); if (v) v.el.style.translate = `${by.x}px ${by.y}px` }
      s.drawLines({ ids, ...by }, t)
      if (ink.length) { const next = ink.map(i => this.shifted(s.key, i, by.x, by.y)); this.r.w.doc.amend(next); shown = next }
    }, (u, cancelled) => {
      if (!ids) { if (!more && was && this.sel.size > 1) this.pick(s.key, [id]); return }
      s.busy = this.hauling = false; document.body.classList.remove('hauling'); s.el.classList.remove('loose'); s.clearGuides()
      for (const x of ids) { const v = s.cards.get(x); if (v) { v.el.style.translate = ''; v.el.classList.remove('lifted') } }
      const onto = into; lit(null)
      if (shown.length) this.r.w.doc.amend(ink)
      // The click that follows a drag isn't meant for a link or a picture under it.
      addEventListener('click', c => { c.stopPropagation(); c.preventDefault() }, { capture: true, once: true }); setTimeout(() => dispatchEvent(new Event('unclick')), 0)
      if (cancelled || (!by.x && !by.y)) return s.draw()
      if (other) { const c = this.copied(); s.draw(); if (c) this.across(c, s, other, other.at(u), from, id); return }
      if (onto) {
        let next = b
        for (const x of roots()) next = hang(next, x, onto)
        next = amend(next, onto, { fold: undefined })
        // They go beside what they now hang from, keeping their own shape.
        const size = s.size
        for (const x of roots()) { const c = cardOf(next, x)!, limb = new Set(branch(treeOf(next), x)), rest = { ...next, cards: next.cards.filter(k => !limb.has(k.id)) }, p = this.placed(rest, size, s.key, onto, size(x), c); next = settled({ ...next, cards: next.cards.map(k => (limb.has(k.id) ? { ...k, x: k.x + p.x - c.x, y: k.y + p.y - c.y } : k)) }, limb) }
        return this.glide(s.key, () => this.turn(s.key, next))
      }
      const moved = ids
      this.change(s.key, shift(b, moved, by.x, by.y), { del: ink, add: shown })
    })
  }
  /** Cards dragged from one note slide onto another of the same page. */
  private across(c: Copied, s: NoteSlide, o: NoteSlide, at: { x: number; y: number }, grabbed: { x: number; y: number }, id: string) {
    const was = this.boardOf(s.key), had = this.boardOf(o.key), one = cardOf(was, id)!, fresh = copyOut(c.board, c.board.cards.map(x => x.id)), first = c.board.cards.findIndex(x => x.id === id)
    const spot = this.landing(o.key, [fresh.cards[first]], { x: at.x - (grabbed.x - one.x), y: at.y - (grabbed.y - one.y) }), by = { x: Math.round(spot.x - fresh.cards[first].x), y: Math.round(spot.y - fresh.cards[first].y) }
    const left = remove(was, c.board.cards.map(x => x.id), true), next = this.inside(o.key, copyIn(had, fresh, by, SLIDE)), { doc, w } = this.r
    const add = c.ink.map(i => this.taken(i, o.key, by.x, by.y))
    this.adopt(o.key)
    this.done(); this.last = null; this.put(s.key, left); this.put(o.key, next)
    w.doc.alongside({ undo: () => { this.back(s, left, was); this.back(o, next, had) }, redo: () => { this.back(s, was, left); this.back(o, had, next) }, here: () => this.slides.has(s.key) || this.slides.has(o.key) }, c.ink, add)
    this.pick(o.key, fresh.cards.map(x => x.id)); void doc
  }

  /** Change how wide a card is. */
  private widen(s: NoteSlide, e: PointerEvent, id: string) {
    e.preventDefault()
    const ids = this.sel.has(id) && this.at === s.key ? [...this.sel] : [id], from = s.at(e).x, was = s.size(id).w, { on } = s, most = on ? on.w - cardOf(this.boardOf(s.key), id)!.x : 1600
    if (!this.sel.has(id)) this.pick(s.key, [id])
    let w = was
    this.follow(e, m => {
      w = Math.max(96, Math.min(most, Math.round((was + s.at(m).x - from) / 4) * 4))
      for (const x of ids) { const v = s.cards.get(x); if (v) { v.el.style.width = `${w}px`; v.el.style.maxWidth = '' } }
      s.drawLines()
    }, (_u, no) => { if (no || w === was) s.draw(); else this.set({ w, fit: undefined, wide: undefined }, s.key, ids) })
  }

  /** Draw a line from a card to another card, to a place on the slide, or out to where a new card should be. */
  private thread(s: NoteSlide, e: PointerEvent, id: string) {
    e.preventDefault(); e.stopPropagation()
    const c = cardOf(this.boardOf(s.key), id)!, box = { x: c.x, y: c.y, ...s.size(id) }, hue = hueOf(treeOf(this.boardOf(s.key)), id), start = { x: e.clientX, y: e.clientY }
    let to: string | null = null, page: { key: string; spot: Spot } | null = null, moved = false
    const lit = (x: string | null) => { if (to) s.cards.get(to)?.el.classList.remove('into'); to = x; if (x) s.cards.get(x)?.el.classList.add('into') }
    this.hauling = true; this.hauled = s; document.body.classList.add('threading')
    this.follow(e, m => {
      moved ||= Math.hypot(m.clientX - start.x, m.clientY - start.y) > 6
      lit(s.cardAt(m, new Set([id]))); page = to || s.on ? null : this.spotAt(m); document.body.classList.toggle('spotting', !!page)
      const p = s.at(m), t = to && cardOf(this.boardOf(s.key), to)
      s.sketch(box, t ? { x: t.x, y: t.y, ...s.size(t.id) } : { x: p.x, y: p.y, w: 1, h: 1 }, hue)
    }, (u, no) => {
      const on = to; lit(null); s.clearSketch(); this.hauling = false; document.body.classList.remove('threading', 'spotting')
      if (no) return
      // A press without a drag asks for a new card on that side.
      if (!moved) return void this.add('under', s.key, id, this.besides(s, id, (e.target as HTMLElement).dataset.side ?? 'r'))
      if (on) return this.change(s.key, tie(this.boardOf(s.key), id, on))
      if (page) return this.pin(s.key, id, page.spot)
      const p = s.at(u), side = p.x < box.x
      const x = Math.round(side ? p.x - CARD : p.x)
      this.add('under', s.key, id, s.on ? { x: Math.max(0, Math.min(x, s.on.w - 130)), y: seat(s.on, {}, p.y - 22) } : { x, y: Math.round(p.y - 22) })
    })
  }
  /** A free place on one side of a card. */
  private besides(s: NoteSlide, id: string, side: string): { x: number; y: number } | undefined {
    if (side === 'r') return undefined
    const { on } = s, land = (p: { x: number; y: number }) => (on ? { x: Math.round(Math.max(0, Math.min(p.x, on.w - CARD))), y: seat(on, {}, p.y, side !== 't') } : { x: Math.round(p.x), y: Math.round(p.y) })
    const b = this.boardOf(s.key), c = cardOf(b, id)!, h = s.size(id).h, all = s.boxes(new Set([id]))
    let p = side === 'l' ? { x: c.x - CARD - 58, y: c.y + h / 2 - 22 } : side === 't' ? { x: c.x, y: c.y - 46 - 40 } : { x: c.x, y: c.y + h + 40 }
    for (let i = 0; i < 40; i++) { const hit = all.find(o => p.x < o.x + o.w + 14 && o.x < p.x + CARD + 14 && p.y < o.y + o.h + 14 && o.y < p.y + 46 + 14); if (!hit) break; p = side === 't' ? { x: hit.x + hit.w + APART, y: p.y } : { x: p.x, y: hit.y + hit.h + APART } }
    return land(p)
  }
  /** Which place on the slide itself a point of the window is. */
  spotAt(e: { clientX: number; clientY: number }): { key: string; spot: Spot } | null {
    const el = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.matches('.sheet[data-sheet]')) as HTMLElement | undefined, key = el?.dataset.sheet
    if (!el || !key) return null
    const r = el.getBoundingClientRect(), p = this.r.doc.page(key), z = this.r.zoomOf(key), x = (e.clientX - r.left) / (p.own.w * z), y = (e.clientY - r.top) / (p.own.h * z)
    return x >= 0 && y >= 0 && x <= 1 && y <= 1 ? { key, spot: { x: +x.toFixed(4), y: +y.toFixed(4) } } : null
  }
  /** Join a card to a place on its slide. */
  pin(key: string, id: string, spot: Spot | undefined) {
    const b = this.boardOf(key), l = b.links.find(x => x.a === SLIDE && x.b === id)
    this.change(key, l ? { ...b, links: b.links.map(x => (x === l ? { ...x, spot } : x)) } : { ...b, links: [...b.links, { id: newId(), a: SLIDE, b: id, spot }] })
  }

  /** Pick everything in a box. */
  private marquee(s: NoteSlide, e: PointerEvent) {
    const from = s.at(e), had = e.shiftKey || e.metaKey ? new Set(this.at === s.key ? this.sel : []) : new Set<string>(), box = h('i', { class: 'marquee' })
    let moved = false
    e.preventDefault()
    if (this.editing?.id !== TEXT) this.pick(s.key, had)
    this.follow(e, m => {
      const p = s.at(m)
      if (!moved && Math.hypot(p.x - from.x, p.y - from.y) * s.scale < 5) return
      if (!moved) { this.done(); moved = this.hauling = true; this.hauled = s; s.board.append(box) }
      const r = { x: Math.min(p.x, from.x), y: Math.min(p.y, from.y), w: Math.abs(p.x - from.x), h: Math.abs(p.y - from.y) }
      box.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`
      const hit = new Set([...had, ...s.within(r)])
      if (hit.size !== this.sel.size || [...hit].some(x => !this.sel.has(x))) this.pick(s.key, hit)
    }, (u, cancelled) => { this.hauling = false; box.remove(); if (moved || cancelled || had.size || this.at !== s.key || (this.list && !s.on)) return; if (s.on) this.stand(s, from); else this.flow.begin(s.key, from) })
  }
  /** Move about, with the middle button or ⌥. */
  private pan(s: NoteSlide, e: PointerEvent) {
    const pane = this.r.paired() && !s.on ? document.getElementById('beside') : null
    let { clientX: x, clientY: y } = e
    document.body.classList.add('panning')
    this.follow(e, m => { (pane ?? window).scrollBy(x - m.clientX, y - m.clientY); x = m.clientX; y = m.clientY }, () => document.body.classList.remove('panning'))
  }

  private double = (e: MouseEvent) => {
    // The first press may have drawn things afresh, so look at what is there now.
    const t = (document.elementFromPoint(e.clientX, e.clientY) ?? e.target) as HTMLElement, s = this.slideAt(t)
    if (this.r.w.mode === 'draw') return
    // Words that were made from handwriting are typed over where they stand.
    if (!t.closest('.card, .menu, dialog') && this.r.w.amend(e.clientX, e.clientY)) return
    if (!s) return
    const id = t.closest<HTMLElement>('.card, .flow')?.dataset.card, line = t.closest<HTMLElement>('[data-line]')?.dataset.line
    if (id === TEXT) return
    if (id && t.closest('.edge')) { const c = cardOf(this.boardOf(s.key), id); if (c && s.on) this.set({ w: roomAt(s.on, c.x), fit: true }, s.key, [id]); else if (c?.doc) void widthFor(c.doc, this.picture).then(w => this.set({ w: w === c.w ? CARD : w }, s.key, [id])); return }
    const drawn = t.closest<HTMLElement>('.readymade')
    if (id && drawn && drawingIn(cardOf(this.boardOf(s.key), id))) { if (!t.closest('.fold, .port, input, button, .grip')) void this.askReady(drawn); return }
    if (id) { if (!t.closest('.fold, .port, input') && !(this.editing?.id === id)) this.edit(s.key, id, e); return }
    if (line) return this.wordsOn(s.key, line)
    if (this.list && !s.on) return void this.add('free', s.key, null)
    this.add('free', s.key, null, this.startAt(s.key, s.at(e)))
  }
  /** Write on a line. */
  wordsOn(key: string, id: string) {
    const s = this.slides.get(key), l = this.boardOf(key).links.find(x => x.id === id), at = s?.board.querySelector<SVGPathElement>(`[data-line="${id}"] .ink`)
    if (!s || !l || !at) return
    this.pick(key, [], id, false)
    const p = at.getPointAtLength(at.getTotalLength() / 2), box = h('input', { class: 'online', value: l.text ?? '', placeholder: 'such as “leads to”', 'aria-label': 'Words on the line', style: `left:${p.x}px;top:${p.y}px` })
    let over = false
    const end = (keep: boolean) => { if (over) return; over = true; const text = box.value.trim(); box.remove(); if (keep && text !== (l.text ?? '')) this.change(key, amendLink(this.boardOf(key), id, { text: text || undefined })); this.pick(key, [], id) }
    box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false) }); box.addEventListener('blur', () => end(true)); box.addEventListener('pointerdown', e => e.stopPropagation())
    s.board.append(box); box.focus({ preventScroll: true }); box.select()
  }

  /* ---------- the keyboard ---------- */

  /** Whether keys belong to the notes just now. */
  has(t: EventTarget | undefined | null) { return !!(t as Element | null)?.closest?.('.noted, #cardbar') }
  /** What the bar and menus do for keys that they show. */
  onkey: (e: KeyboardEvent) => boolean = () => false
  private key = (e: KeyboardEvent) => {
    if (e.defaultPrevented || this.editing || !this.at || !this.has(e.target) || (e.target as HTMLElement).isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return
    const s = this.slides.get(this.at), k = e.key, mod = e.metaKey || e.ctrlKey, one = [...this.sel].at(-1) ?? null, idle = !!s?.on && !one && !this.line, use = (f: () => void) => { e.preventDefault(); e.stopImmediatePropagation(); f() }
    if (!s) return
    // The letter itself arrives in what has just been opened, whichever keyboard it is typed on.
    if (this.caret && !mod && !e.altKey && ((k.length === 1 && k !== ' ') || k === 'Process' || k === 'Dead' || e.isComposing) && this.begin()) return e.stopImmediatePropagation()
    if (this.caret && !mod && k === 'Enter' && !e.shiftKey) return use(() => this.begin())
    // With nothing picked on a page, the keys go on turning pages and scrolling as they always do.
    if (idle && !mod && !/^(n|Escape)$/i.test(k)) return
    if (this.onkey(e)) return use(() => {})
    if (mod) {
      const c = k.toLowerCase()
      if (c === 'a') return use(() => this.pick(this.at, nodesOf(this.boardOf(this.at!)).map(x => x.id)))
      if (c === 'd' && one) return use(() => this.duplicate())
      if (k === 'Enter' && one) return use(() => this.add('after', this.at!, one))
      return
    }
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[k]
    if (dir && one) {
      const down = s.on?.first != null ? s.on.lead : e.shiftKey ? 1 : 10
      if (e.altKey) return use(() => this.nudge(dir[0] * (e.shiftKey ? 1 : 10), dir[1] * down))
      const next = this.list && !s.on ? this.inList(one, dir[1] || dir[0]) : s.next(one, dir[0], dir[1])
      // With no note further that way, and with none picked, the arrows do what they do everywhere else: they go to another slide.
      if (!next || next === one) return
      return use(() => { this.pick(this.at, e.shiftKey ? [...this.sel, next] : [next]); this.reveal(this.at!, next) })
    }
    if (dir) return
    if (e.altKey) return
    if (k === 'Tab') return use(() => { if (one) this.add(e.shiftKey ? 'after' : 'under', this.at!, one); else this.add('free', this.at!) })
    if (k === 'Enter' || k === 'F2') return use(() => { if (this.line) this.wordsOn(this.at!, this.line); else if (e.shiftKey && one) this.add('after', this.at!, one); else if (one && drawingIn(cardOf(this.boardOf(this.at!), one))) void this.askReady(s.cards.get(one)?.el); else if (one) this.edit(this.at!, one, 'end'); else if (isNotes(this.at!)) this.flow.begin(this.at!); else this.add('free', this.at!) })
    if (k === 'Backspace' || k === 'Delete') return use(() => { if (this.line) this.cut(); else this.erase(e.shiftKey) })
    if (k === 'Escape') { if (this.joining) return use(() => this.stopJoining()); if (this.sel.size || this.line) return use(() => this.pick(this.at)); return use(() => { (document.activeElement as HTMLElement | null)?.blur(); this.pick(null) }) }
    const c = k.toLowerCase()
    if (c === 'n') return use(() => this.add('free', this.at!, null))
    if (c === 'm' && one) return use(() => this.shrink(!this.chosen.every(x => x.min), this.sel, this.at!))
    if (c === 'f' && one) return use(() => this.foldUp(one, this.at!))
    if (c === 'j' && one) return use(() => this.startJoining(one))
    if (/^[1-6]$/.test(k) && one) return use(() => this.mark(MARKS[+k - 1].id))
    if (k === '0' && one) return use(() => this.set({ mark: undefined, done: undefined }))
  }
  private inList(id: string, d: number) { const o = treeOf(this.boardOf(this.at!)).order, i = o.findIndex(x => x.id === id); return o[Math.max(0, Math.min(o.length - 1, i + d))]?.id ?? null }
  private nudge(x: number, y: number) {
    const key = this.at!, on = this.setting(key), b = this.boardOf(key), t = treeOf(b), ids = new Set([...this.sel].flatMap(id => branch(t, id))), moved = this.inside(key, shift(b, ids, x, y))
    const next = on && y ? { ...moved, cards: moved.cards.map(c => (ids.has(c.id) ? { ...c, y: seat(on, c, c.y) } : c)) } : moved
    this.turn(key, next)
  }
  startJoining(id: string) { this.joining = id; document.body.classList.add('joining'); this.r.w.toast(this.at && !isNotes(this.at) ? 'Now press what it should be joined to.' : 'Now press what it should be joined to: another note, or a place on the slide.', { label: 'Cancel', run: () => this.stopJoining() }, 20000) }
  stopJoining() { this.joining = null; document.body.classList.remove('joining') }

  /* ---------- menus ---------- */

  /** What else can be done to a card, or to the slide. Filled in by the bar. */
  menuFor: (key: string, id: string | null, line: string | null, at: { x: number; y: number }) => (Choice | '-' | { title: string } | Node)[] = () => []
  private context = (e: MouseEvent) => {
    const s = this.slideAt(e.target), t = e.target as HTMLElement
    if (!s || (this.editing && t.closest('.editing')) || t.closest('.flow')) return
    e.preventDefault(); this.done()
    const id = t.closest<HTMLElement>('.card')?.dataset.card ?? null, line = t.closest<HTMLElement>('[data-line]')?.dataset.line ?? null
    if (id && !(this.at === s.key && this.sel.has(id))) this.pick(s.key, [id]); else if (line) this.pick(s.key, [], line); else if (!id) this.pick(s.key)
    menu({ x: e.clientX, y: e.clientY }, this.menuFor(s.key, id, line, s.at(e)))
  }
  /** Which note slide something was dropped on, and where. */
  over(e: { clientX: number; clientY: number }): { key: string; at: { x: number; y: number } } | null { const s = this.slideAt(document.elementFromPoint(e.clientX, e.clientY)); return s ? { key: s.key, at: s.at(e) } : null }
  /** Where the pointer is on a note slide, if it is on one. */
  under(): { key: string; at: { x: number; y: number } } | null { const s = this.slideAt(document.elementFromPoint(this.pointer.clientX, this.pointer.clientY)); return s ? { key: s.key, at: s.at(this.pointer) } : null }

  /** Ink that nears an edge of a note slide makes it grow, ahead of the pen. */
  inked() {
    for (const s of this.slides.values()) {
      const { doc } = this.r
      if (s.on || !doc.inkFor(this.r.items(), s.key).length) continue
      // This may look at the ink itself, and make the slide grow, so nothing is measured before it.
      this.adopt(s.key)
      const p = doc.page(s.key), ink = doc.inkFor(this.r.items(), s.key), u = p.own.w / ACROSS
      const r = sheetFor(this.boardOf(s.key), s.size, this.base(s.key)), base = this.base(s.key), more: More = {}, room = 150
      for (const { item, tf } of ink) {
        const b = bounds(item), x = (b.x * tf.s + tf.dx - p.shift!.x) / u, y = (b.y * tf.s + tf.dy - p.shift!.y) / u, w = (b.w * tf.s) / u, h2 = (b.h * tf.s) / u
        if (y + h2 > r.y + r.h - EDGE) more.b = Math.max(more.b ?? 0, y + h2 + room - base.h)
        if (x + w > r.x + r.w - 6) more.r = Math.max(more.r ?? 0, x + w + room - base.w)
        if (x < r.x + 2) more.l = Math.max(more.l ?? 0, room - x)
        if (y < r.y + 2) more.t = Math.max(more.t ?? 0, room - y)
      }
      for (const k of Object.keys(more) as (keyof More)[]) more[k] = Math.ceil(more[k]! / 20) * 20
      if (Object.keys(more).length) this.quiet(s.key, stretch(this.boardOf(s.key), more))
    }
  }
  /** Cards as they would be in a document, for pasting into another app. */
  htmlOf(b: Board): string { const e = this.scribe, t = treeOf(b); return t.order.map(({ id }) => { e.commands.setContent(cardOf(b, id)?.doc ?? '', { emitUpdate: false }); return e.getHTML() }).join('\n') }
  /** What a card says, as Markdown. */
  markdown(doc: JSONContent): string { const e = this.scribe; e.commands.setContent(doc, { emitUpdate: false }); return e.getMarkdown() }
  /** The note that has the window to itself just now. */
  private big: { key: string; id: string; e: Editor; before: Board; stood: readonly Item[] } | null = null
  /** An editor for one card, opened large. */
  openLarge(box: HTMLElement, key: string, c: Card): Editor {
    const e = new EditorClass({
      element: box, content: c.doc ?? '', autofocus: 'end', extensions: [...blocks(this.host, () => 'Write, or press / to insert'), suggest('insert', '/', this.typing.findInsert, { spaces: true, quiet: true }), suggest('docs', '[[', this.typing.findDocs, { spaces: true, empty: 'No note or PDF by that name.' })],
      editorProps: { attributes: { 'aria-label': 'Note', spellcheck: 'true' }, handlePaste: (_v, x) => !!x.clipboardData && putIn(e, x.clipboardData, { link: url => void this.typing.putLink(url), pictures: l => void this.typing.putPictures(l) }) },
      onTransaction: () => { if (this.typing.e === e) { this.typing.bar(); this.typing.around() } }, onUpdate: () => this.saveTyping(),
    })
    this.big = { key, id: c.id, e, before: this.boardOf(key), stood: this.r.items() }; this.typing.e = e; this.typing.bar(); e.commands.focus('end'); e.view.focus(); return e
  }
  /** It is put back in its place, with what was written in it. One undo takes back all of that. */
  closeLarge() {
    const { big } = this
    if (!big) return
    clearTimeout(this.typingTimer); this.big = null; this.typing.e = null; this.typing.rest()
    const doc = big.e.getJSON(), now = this.boardOf(big.key), had = cardOf(big.before, big.id)?.doc
    big.e.destroy()
    if (blank({ doc } as Card)) this.change(big.key, remove(now, [big.id]), this.pushed(big.key, big.stood), big.before)
    else if (!same(doc, had)) this.change(big.key, amend(now, big.id, { doc }), this.pushed(big.key, big.stood), big.before)
  }
  look(l: Look) { this.setLine({ look: l === 'line' ? undefined : l }) }
  hues = HUES
  title = titleOf
}

/** How wide a card should be for what is in it: tables, code and drawings need more room than words. */
export async function widthFor(doc: JSONContent, picture: (src: string) => Promise<string | null>): Promise<number> {
  let w = 0
  const all = doc.content ?? [], hold = (v: number, lo = CARD, hi = 748) => Math.max(lo, Math.min(hi, Math.round(v / 4) * 4))
  for (const n of all) {
    if (n.type === 'table') { const rows = n.content ?? [], cols = Math.max(1, ...rows.map(r => (r.content ?? []).reduce((a, c) => a + ((c.attrs?.colspan as number) ?? 1), 0))), long = Math.max(...rows.flatMap(r => (r.content ?? []).map(c => Math.min(26, wordsOf(c).length)))); w = Math.max(w, hold(cols * Math.max(64, Math.min(170, long * 7.4 + 22)) + 34)) }
    else if (n.type === 'codeBlock') w = Math.max(w, hold(Math.max(...wordsOf(n).split('\n').map(l => l.length)) * 7.9 + 62))
    else if (n.type === 'diagram') { const d = await draw(n.attrs!.kind, n.attrs!.code, { hand: n.attrs!.hand }).catch(() => null); if (d) w = Math.max(w, hold(d.w * 0.86 + 34)) }
    else if (n.type === 'picture' && n.attrs?.src) { const u = /^(data|https?):/.test(n.attrs.src) ? n.attrs.src as string : await picture(n.attrs.src).catch(() => null); const wide = u ? await new Promise<number>(ok => { const i = new Image(); i.onload = () => ok(i.naturalWidth); i.onerror = () => ok(0); i.src = u; setTimeout(() => ok(0), 4000) }) : 0; if (wide) w = Math.max(w, hold(wide / 2 + 34, 180, 480)) }
    else if (n.type === 'blockMath') w = Math.max(w, hold(String(n.attrs?.latex ?? '').replace(/\\[a-z]+|[{}^_\\]/gi, '').length * 9.4 + 60, CARD, 560))
    else if (n.type === 'webCard') w = Math.max(w, n.attrs?.src ? 300 : CARD)
    else if (n.type === 'ready') w = Math.max(w, hold((await import('../ready/view')).usualOf(String(n.attrs?.fig), (n.attrs?.kept ?? {}) as Kept).w * (n.attrs?.k ?? 1) + 34))
  }
  const long = all.reduce((a, n) => a + (/^(paragraph|bulletList|orderedList|taskList|blockquote|heading)$/.test(n.type ?? '') ? wordsOf(n).length : 0), 0)
  return Math.max(w, long > 900 ? 492 : long > 320 ? 360 : CARD)
}

import { Editor as EditorClass } from '@tiptap/core'
import { DOMParser as PmParser } from '@tiptap/pm/model'
const DOMParserOf = (e: Editor, box: HTMLElement): JSONContent => PmParser.fromSchema(e.schema).parse(box, { preserveWhitespace: false }).toJSON() as JSONContent
export { arrange, EMPTY }
