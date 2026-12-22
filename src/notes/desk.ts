import type { Editor, JSONContent } from '@tiptap/core'
import { borderMenu, editMath, putIn } from '../app/asks'
import { blocks, type Host } from '../app/blocks'
import { suggest } from '../app/suggest'
import { Typing } from '../app/typing'
import { h, menu, open, pageFor, type Choice } from '../app/ui'
import { fetchPicture, lookAt } from '../app/web'
import { bounds, transform } from '../core/geometry'
import type { Item } from '../core/types'
import { uid, type Writer } from '../core/writer'
import { isNotes, pathOf, type Doc } from '../pages/document'
import { files, kv } from '../platform/kv'
import { wordsKey, type Meta } from '../platform/library'
import { draw } from './diagram'
import { ACROSS, addCard, amend, amendLink, APART, arrange, branch, CARD, cardOf, clearOf, copyIn, copyOut, EDGE, EMPTY, freshSize, hang, HUES, MARKS, newId, opened, pinsOf, placeFor, remove, roomFor, settled, sheetFor, shift, shrunk, SLIDE, stretch, tie, treeOf, untie, type Board, type Card, type Link, type Look, type MarkKind, type More, type Spot, type Way } from './graph'
import { blank, titleOf, wordsOf } from './keep'
import { read, sectionCount, sections, type Section } from './paste'
import { hueOf, NoteSlide, type Hand } from './slide'

/** What the reader does for the notes in it. */
export interface Reader {
  readonly doc: Doc; readonly meta: Meta; readonly w: Writer
  items(): readonly Item[]
  /** The page being read, which is never a note slide. */
  slide(): string
  el(key: string): HTMLElement
  /** Window pixels per page unit, where this page is shown. */
  zoomOf(key: string): number
  /** A note slide has another size now. */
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
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const away = '.float, .menu, dialog, #notebar, #cardbar, #toast, #wall'

/**
 * Runs the notes: which cards are picked, the one being written in, dragging,
 * the keyboard, the clipboard and undo. The reader shows the note slides and
 * this makes them work.
 */
export class Desk implements Hand {
  readonly slides = new Map<string, NoteSlide>()
  list = false
  /** The note slide the keyboard belongs to. */
  at: string | null = null
  private sel = new Set<string>()
  private line: string | null = null
  editing: { key: string; id: string; before: Board; was: JSONContent; fresh: boolean; pen: boolean } | null = null
  readonly typing: Typing
  private dirty = new Set<string>()
  private timer = 0
  private chain: Promise<void> = Promise.resolve()
  /** The latest thing done, so that what settles by itself afterwards is undone with it. */
  private last: { key: string; before: Board; after: Board } | null = null
  /** White slides waiting for their first note, by page. */
  private waiting = new Map<string, string>()
  private urls = new Map<string, Promise<string | null>>()
  /** Told when what is picked, or being written in, changes. */
  onlook: () => void = () => {}
  /** Told when notes themselves change. */
  onnotes: () => void = () => {}
  private pointer = { clientX: 0, clientY: 0 }

  constructor(readonly r: Reader) {
    this.typing = new Typing({ own: r.meta.id, addFile: this.addFile, way: () => 0, busy: () => !this.editing, pages: () => r.doc.slides().map((k, i) => ({ page: k, label: `${this.word} ${i + 1}` })) })
    // Ahead of the page's own keys: with a note picked, arrows move between notes rather than slides.
    addEventListener('keydown', this.key, true)
    addEventListener('pointermove', e => { this.pointer = { clientX: e.clientX, clientY: e.clientY } }, { passive: true })
    // A press anywhere else ends the writing, except on what helps with it.
    addEventListener('pointerdown', e => {
      const t = e.target as Element
      if (this.editing && !this.view(this.editing)?.el.contains(t) && !t.closest?.(away) && !t.closest?.('[data-pen]')) this.done()
      else if (!this.editing && this.sel.size + (this.line ? 1 : 0) && !t.closest?.('.noted') && !t.closest?.(away)) this.pick(null)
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
  }

  /* ---------- what is on show ---------- */

  boardOf = (key: string) => this.r.doc.boardOf(key)
  scaleOf = (key: string) => (this.r.zoomOf(key) * this.r.doc.page(key).own.w) / ACROSS
  picked(key: string) { return key === this.at ? { cards: this.sel, line: this.line } : { cards: new Set<string>(), line: null } }
  pins(key: string) { const { doc } = this.r, slide = doc.slideOf(key); return pinsOf(this.notesOf(slide).map(k => doc.boardOf(k))) }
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
    const s = new NoteSlide(key, el, this); el.classList.toggle('listed', this.list)
    this.slides.set(key, s); this.fit(key)
    s.board.addEventListener('dragstart', e => { if (!this.editing || !this.view(this.editing)?.el.contains(e.target as Node)) e.preventDefault() })
    el.addEventListener('dblclick', this.double); el.addEventListener('contextmenu', this.context); el.addEventListener('change', this.ticked, true)
  }
  unmount(key: string) {
    const s = this.slides.get(key)
    if (!s) return
    if (this.editing?.key === key) this.done()
    if (this.at === key) this.pick(null)
    s.el.removeEventListener('dblclick', this.double); s.el.removeEventListener('contextmenu', this.context); s.el.removeEventListener('change', this.ticked, true)
    s.destroy(); this.slides.delete(key)
  }
  fit(key: string) { const s = this.slides.get(key), p = this.r.doc.page(key); if (s) s.fit(p.own, p.shift ?? { x: 0, y: 0 }, this.r.zoomOf(key)) }
  /** The notes are under a cloth. Handwriting lies above everything on the page, so it has to be left out instead. */
  veiled = false
  veil(on: boolean) { if (this.veiled !== on) { this.veiled = on; this.r.w.refresh() } }
  setList(on: boolean) { this.done(); this.list = on; for (const s of this.slides.values()) { s.el.classList.toggle('listed', on); s.draw() } this.r.w.refresh(); this.onlook() }
  redraw() { for (const s of this.slides.values()) s.draw() }

  /* ---------- changing ---------- */

  private put(key: string, b: Board) {
    const { doc } = this.r
    if (doc.boardOf(key) === b) return
    const p = doc.page(key), was = { w: p.w, h: p.h, x: p.shift!.x, y: p.shift!.y }
    doc.boards.set(key, b)
    const now = { w: p.w, h: p.h, x: p.shift!.x, y: p.shift!.y }
    if (!same(was, now)) this.r.sized(key)
    // A spot on the slide is numbered across all its note slides, so the others may change as well.
    for (const s of this.slides.values()) if (s.key === key || doc.slideOf(s.key) === doc.slideOf(key)) s.draw()
    if (this.at === key) { this.sel = new Set([...this.sel].filter(id => cardOf(b, id))); if (this.line && !b.links.some(l => l.id === this.line)) this.line = null }
    if (doc.hasNotes(key)) { this.dirty.add(key); this.saveSoon() }
    this.onlook(); this.onnotes(); this.r.stale()
  }
  quiet = (key: string, b: Board) => { if (this.last?.key === key && this.last.after === this.boardOf(key)) this.last.after = b; this.put(key, b) }
  /** Something was done to a note slide, and can be undone, with any ink that went with it. */
  change(key: string, next: Board, ink: { del: Item[]; add: Item[] } = { del: [], add: [] }, before = this.boardOf(key)) {
    if (next === before && !ink.del.length && !ink.add.length) return
    this.adopt(key)
    const s = (this.last = { key, before, after: next })
    this.put(key, next)
    this.r.w.doc.alongside({ undo: () => this.back(s, s.before), redo: () => this.back(s, s.after), here: () => this.slides.has(key) }, ink.del, ink.add)
  }
  private back(s: { key: string }, b: Board) { this.done(); this.last = null; this.put(s.key, b) }
  /** The blank slide that was waiting has something on it now, so it belongs to the document. */
  adopt(key: string) {
    const { doc } = this.r
    if (doc.hasNotes(key)) return
    doc.keepNotes(key); this.waiting.delete(doc.slideOf(key)); this.dirty.add(key); this.saveSoon(); this.r.keep(); this.r.laid()
  }
  /** A slide with nothing on it any more goes back to waiting. */
  prune(slide: string) {
    const { doc } = this.r, inked = new Set(this.r.items().map(i => i.anchor?.path)), empty = doc.notesOf(slide).filter(k => !doc.boardOf(k).cards.length && !inked.has(pathOf(k)))
    if (!empty.length) return
    for (const k of empty) doc.dropNotes(k)
    if (!doc.notesOf(slide).length) this.waiting.set(slide, empty[0])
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
  private words() { const { doc } = this.r, out: Record<string, string> = {}; for (const s of doc.slides()) { const t = doc.notesOf(s).flatMap(k => doc.boardOf(k).cards.map(c => wordsOf(c.doc))).join(' ').replace(/\s+/g, ' ').trim(); if (t) out[s] = t } return out }

  /* ---------- picking ---------- */

  get chosen(): Card[] { const b = this.at ? this.boardOf(this.at) : EMPTY; return b.cards.filter(c => this.sel.has(c.id)) }
  get chosenLine(): Link | undefined { return this.at && this.line ? this.boardOf(this.at).links.find(l => l.id === this.line) : undefined }
  pick(key: string | null, ids: Iterable<string> = [], line: string | null = null, focus = true) {
    const was = this.at
    this.at = key; this.sel = new Set(ids); this.line = line
    if (was && was !== key) this.slides.get(was)?.draw()
    const s = key ? this.slides.get(key) : null
    s?.draw(); if (s && focus && !this.editing) s.board.focus({ preventScroll: true })
    this.onlook()
  }
  /** Bring a card into view if it isn't. */
  reveal(key: string, id: string, smooth = true) {
    const s = this.slides.get(key), v = s?.cards.get(id)
    if (v) v.el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: smooth ? 'smooth' : 'instant' })
  }
  /** Go to a note, wherever it is. */
  async show(key: string, id: string) {
    const { doc } = this.r
    if (!this.r.paired() || this.r.slide() !== doc.slideOf(key)) { await this.r.go(doc.slideOf(key)); if (!this.slides.has(key)) this.r.pair(true) }
    // Folded away or shrunk, it would be hard to find.
    let b = this.boardOf(key); const t = treeOf(b)
    for (let up = t.parent.get(id); up && up !== SLIDE; up = t.parent.get(up)) if (cardOf(b, up)?.fold) b = amend(b, up, { fold: undefined })
    if (b !== this.boardOf(key)) this.quiet(key, b)
    for (let i = 0; i < 20 && !this.slides.get(key)?.cards.has(id); i++) await new Promise(r => setTimeout(r, 50))
    this.pick(key, [id]); this.reveal(key, id)
    this.view({ key, id })?.el.animate([{ outlineColor: 'transparent', outlineOffset: '10px' }, { outlineColor: 'var(--c)', outlineOffset: '2px' }], { duration: 420, easing: 'ease-out' })
  }

  /* ---------- writing in a card ---------- */

  editor(card: Card) {
    const ask = () => (this.editing?.fresh ? 'Write, or press / to insert' : 'Write, or press / to insert')
    const mine = () => this.editing && this.view(this.editing)?.editor
    return {
      extensions: [...blocks(this.host, n => (n.type.name === 'heading' ? 'Heading' : n.type.name === 'detailsSummary' ? 'What it’s about' : ask())), suggest('insert', '/', this.typing.findInsert), suggest('docs', '[[', this.typing.findDocs, { spaces: true, empty: 'No note or PDF by that name.' })],
      editorProps: {
        attributes: { 'aria-label': 'Note', spellcheck: 'true' },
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
  private whose(e: Editor): { key: string; id: string } | null { for (const s of this.slides.values()) for (const [id, v] of s.cards) if (v.editor === e) return { key: s.key, id }; return null }

  edit(key: string, id: string, where?: { clientX: number; clientY: number } | 'end' | 'all', o: { fresh?: boolean; before?: Board; pen?: boolean } = {}) {
    if (this.editing?.key === key && this.editing.id === id) return
    this.done()
    const s = this.slides.get(key)
    if (!s) return
    const pen = o.pen ?? this.r.w.mode === 'draw', before = o.before ?? this.boardOf(key)
    if (this.r.w.mode === 'draw') this.r.w.setMode('browse')
    if (cardOf(this.boardOf(key), id)?.min) this.quiet(key, amend(this.boardOf(key), id, { min: undefined }))
    const v = s.cards.get(id)
    if (!v?.editor) return
    this.pick(key, [id], null, false)
    this.editing = { key, id, before, was: v.editor.getJSON(), fresh: !!o.fresh, pen }
    v.el.classList.add('editing'); v.editor.setEditable(true, false); this.typing.e = v.editor
    const spot = where && typeof where === 'object' ? v.editor.view.posAtCoords({ left: where.clientX, top: where.clientY })?.pos : undefined
    if (where === 'all') v.editor.chain().focus(undefined, { scrollIntoView: false }).selectAll().run()
    else v.editor.commands.focus(spot ?? 'end', { scrollIntoView: false })
    this.typing.bar(); this.reveal(key, id); this.onlook()
  }
  /** Keep what has been typed so far, now and then, in case something goes wrong. */
  private typingTimer = 0
  private saveTyping() { this.typing.bar(); clearTimeout(this.typingTimer); this.typingTimer = window.setTimeout(() => this.typed(), 700) }
  private typed() {
    clearTimeout(this.typingTimer)
    const at = this.editing, v = this.view(at)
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
    if (v?.editor) {
      const doc = v.editor.getJSON(), now = this.boardOf(at.key), empty = blank({ doc } as Card)
      v.editor.setEditable(false, false); v.el.classList.remove('editing'); getSelection()?.removeAllRanges()
      if (empty && at.fresh) this.put(at.key, at.before)
      else if (empty) { v.doc = null; this.change(at.key, remove(now, [at.id]), undefined, at.before) }
      else if (at.fresh || !same(doc, at.was)) { v.doc = doc; this.change(at.key, amend(now, at.id, { doc }), undefined, at.before) }
    }
    if (at.pen) this.r.w.setMode('draw')
    this.onlook()
    return at.id
  }
  private typingKey(e: KeyboardEvent): boolean {
    const at = this.editing, ed = this.typing.e
    if (!at || !ed || document.querySelector('.menu[role=listbox]')) return false
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); at.pen = false; this.done(); if (this.at) this.pick(this.at, this.sel); return true }
    const inside = ed.isActive('listItem') || ed.isActive('taskItem') || ed.isActive('table') || ed.isActive('codeBlock') || ed.isActive('details')
    if (e.key === 'Tab' && !inside && !e.altKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); at.pen = false; const id = this.done(); if (id && cardOf(this.boardOf(at.key), id)) this.add(e.shiftKey ? 'after' : 'under', at.key, id); return true }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); at.pen = false; const id = this.done(); if (id && cardOf(this.boardOf(at.key), id)) this.add('after', at.key, id); return true }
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

  /** The note slide to put something on when none has been pointed to. */
  target(): string { return this.at && this.slides.has(this.at) ? this.at : this.notesOf(this.r.slide()).find(k => this.slides.has(k)) ?? this.notesOf(this.r.slide())[0] }
  /** A new card, ready to be written in: hanging from another, following it, or by itself. */
  add(how: 'under' | 'after' | 'free', key = this.target(), from: string | null = [...this.sel].at(-1) ?? null, at?: { x: number; y: number }, extra: Partial<Card> = {}, spot?: Spot) {
    this.done()
    const pen = this.r.w.mode === 'draw', before = this.boardOf(key), t = treeOf(before), s = this.slides.get(key), size = s?.size ?? (id => ({ w: cardOf(before, id)?.w ?? CARD, h: cardOf(before, id)?.h ?? 44 }))
    const up = how === 'free' || !from ? SLIDE : how === 'under' ? from : (t.parent.get(from) ?? SLIDE), w = extra.w ?? (from && how !== 'free' ? cardOf(before, from)?.w ?? CARD : CARD), box = { w, h: 46 }
    let b = before
    if (up !== SLIDE && cardOf(b, up)?.fold) b = amend(b, up, { fold: undefined })
    const p = at ?? (how === 'after' && from && up === SLIDE ? this.below(b, size, from, box) : placeFor(b, size, this.base(key), up, box))
    const made = addCard(b, { ...p, ...extra, w, ...(from && how !== 'free' && cardOf(before, from)?.font ? { font: cardOf(before, from)!.font } : {}) }, { id: up, spot })
    b = made.board
    // It comes straight after the one it follows.
    if (how === 'after' && from && up !== SLIDE) { const kin = t.kids.get(up) ?? [], next = kin[kin.indexOf(from) + 1]; if (next) b = hang(b, made.card.id, up, next) }
    this.put(key, b); this.edit(key, made.card.id, 'end', { fresh: true, before, pen })
    return made.card.id
  }
  /** Straight under a card, if there is room, or the next free place. */
  private below(b: Board, size: (id: string) => { w: number; h: number }, id: string, s: { w: number; h: number }) {
    const c = cardOf(b, id)!, at = { x: c.x, y: c.y + size(id).h + APART }
    return b.cards.some(o => o.id !== id && at.x < o.x + size(o.id).w + APART - 2 && o.x < at.x + s.w + APART - 2 && at.y < o.y + size(o.id).h + APART - 2 && o.y < at.y + s.h + APART - 2) ? placeFor(b, size, freshSize({ w: ACROSS, h: 450 }), SLIDE, s) : at
  }
  /** Cards that come ready written, such as from the clipboard. Returns the new cards. */
  async put_(docs: JSONContent[], key = this.target(), o: { at?: { x: number; y: number }; from?: string | null; spot?: Spot; mark?: MarkKind } = {}): Promise<string[]> {
    this.done()
    const ids: string[] = [], before = this.boardOf(key), s = this.slides.get(key)
    let b = before
    const size = (id: string) => (cardOf(before, id) && s ? s.size(id) : { w: cardOf(b, id)?.w ?? CARD, h: cardOf(b, id)?.h ?? 120 })
    for (const doc of docs) {
      const w = await widthFor(doc, this.picture), box = { w, h: 120 }, up = o.from ?? SLIDE, p = o.at && !ids.length ? clearOf(b, size, o.at, box) : placeFor(b, size, this.base(key), up, box)
      const made = addCard(b, { ...p, w, doc, mark: o.mark, h: 60 }, { id: up, spot: ids.length ? undefined : o.spot })
      b = made.board; ids.push(made.card.id)
    }
    this.change(key, b); this.pick(key, ids); if (ids[0]) this.reveal(key, ids[0])
    return ids
  }

  /* ---------- clipboard ---------- */

  /** Turn what was copied into notes. `at` is a place on the board. */
  async paste(data: DataTransfer | null, key = this.target(), at?: { x: number; y: number }, spot?: Spot): Promise<boolean> {
    if (!data) return false
    const own = data.getData(KIND)
    if (own) { this.pasteCards(JSON.parse(own) as Copied, key, at); return true }
    const pics = [...data.files].filter(f => f.type.startsWith('image/')), html = data.getData('text/html'), text = data.getData('text/plain'), from = this.sel.size === 1 ? [...this.sel][0] : null
    if (pics.length && !text.trim()) { const l: JSONContent[] = []; for (const f of pics) l.push({ type: 'doc', content: [{ type: 'picture', attrs: { src: await this.addFile(f) } }] }); await this.put_(l, key, { at, from, spot }); return true }
    const r = read({ html, text })
    if (r.kind === 'link') { void this.addLink(r.url, key, at, from, spot); return true }
    if (r.kind === 'none') return false
    const doc = this.parse(r.kind === 'rich' ? r.html : html || text.split(/\n{2,}/).map(p => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`).join('')), cut = sections(doc)
    const [id] = await this.put_([doc], key, { at, from, spot })
    const n = cut ? sectionCount(cut) : 0
    if (cut && n > 1) this.r.w.toast('Pasted as one note.', { label: `Split it into ${n} notes`, run: () => this.split(key, id) }, 12000)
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
    this.quiet(key, amend(this.boardOf(key), id, { ...(src ? { w: 300 } : {}), doc: { type: 'doc', content: [{ type: 'webCard', attrs: { url, title: p.title ?? '', site: p.site ?? '', about: p.about ?? '', src } }] } }))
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
    const size = s?.size ?? (() => ({ w: CARD, h: 60 })), w = Math.max(...fresh.cards.map(x => x.x + x.w)) - left, tall = Math.max(...fresh.cards.map(x => x.y + (x.h ?? 60))) - top
    const p = at ? clearOf(b, size, at, { w, h: tall }) : placeFor(b, size, this.base(key), SLIDE, { w, h: tall }), by = { x: Math.round(p.x - left), y: Math.round(p.y - top) }
    // Spots belong to the slide they were made on.
    const next = copyIn(b, { ...fresh, links: fresh.links.map(l => ({ ...l, spot: undefined })) }, by, SLIDE), u = this.r.doc.page(key).own.w / ACROSS
    const ink = c.ink.map(i => { const k = i.anchor!.w! / this.r.doc.page(key).own.w; return { ...transform(i, q => ({ x: q.x + by.x * u * k, y: q.y + by.y * u * k }), 1), id: uid(), anchor: { ...i.anchor!, path: pathOf(key) } } as Item })
    this.change(key, next, { del: [], add: ink }); this.pick(key, fresh.cards.map(x => x.id)); this.reveal(key, fresh.cards[0].id)
  }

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
    if (!s || !b.cards.length) return
    const next = settled(stretch(arrange(b, s.size, this.base(key), way)))
    this.glide(key, () => (quietly ? this.quiet(key, next) : this.change(key, next, this.carry(key, b, next))))
    this.ontidy(key)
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
    const { doc } = this.r, s = this.slides.get(key), p = doc.page(key), u = p.own.w / ACROSS, boxes = this.boardOf(key).cards.filter(c => ids.has(c.id)).map(c => ({ x: c.x, y: c.y, ...(s?.size(c.id) ?? { w: c.w, h: c.h ?? 44 }) }))
    return doc.inkFor(this.r.items(), key).filter(({ item, tf }) => { const b = bounds(item), x = ((b.x + b.w / 2) * tf.s + tf.dx - p.shift!.x) / u, y = ((b.y + b.h / 2) * tf.s + tf.dy - p.shift!.y) / u; return boxes.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) })
  }
  /** Ink moved by so much on the board. */
  private shifted(key: string, i: Item, x: number, y: number): Item { const p = this.r.doc.page(key), k = ((p.own.w / ACROSS) * i.anchor!.w!) / p.own.w; return transform(i, q => ({ x: q.x + x * k, y: q.y + y * k }), 1) }
  /** Handwriting goes wherever the card under it goes. */
  private carry(key: string, from: Board, to: Board) {
    const del: Item[] = [], add: Item[] = []
    for (const c of from.cards) { const z = cardOf(to, c.id); if (!z || (z.x === c.x && z.y === c.y)) continue; for (const { item } of this.inkOn(key, new Set([c.id]))) if (!del.includes(item)) { del.push(item); add.push(this.shifted(key, item, z.x - c.x, z.y - c.y)) } }
    return { del, add }
  }

  /** Shrink cards to their first line, or open them again. */
  shrink(on: boolean, ids?: Iterable<string>, key = this.target()) {
    const b = this.boardOf(key), pick = new Set(ids ?? b.cards.map(c => c.id))
    if (!pick.size) return
    let next: Board, lost: string[] = []
    // The whole graph is packed together while it is shrunk, and put back as it was when it is opened.
    if (ids) next = { ...b, cards: b.cards.map(c => (pick.has(c.id) && !!c.min !== on ? { ...c, min: on || undefined, ...(on ? { h: 40 } : {}) } : c)) }
    else if (on) next = shrunk(b, this.base(key))
    else ({ board: next, lost } = opened(b))
    this.glide(key, () => this.change(key, next, this.carry(key, b, next)))
    // How tall the rest are is known only once they are drawn, so they find their room after that.
    if (lost.length) requestAnimationFrame(() => requestAnimationFrame(() => {
      const s = this.slides.get(key), now = this.boardOf(key)
      if (!s) return
      if (lost.length === now.cards.length) this.tidy('auto', key, true)
      else { const to = roomFor(now, lost, s.size, this.base(key)); if (to !== now) this.glide(key, () => this.quiet(key, to)) }
    }))
  }
  foldUp(id: string, key = this.target()) { const b = this.boardOf(key), c = cardOf(b, id); if (c && treeOf(b).kids.get(id)?.length) this.change(key, amend(b, id, { fold: c.fold ? undefined : true })) }
  /** Set something on every picked card. */
  set(p: Partial<Card>, key = this.target(), ids: Iterable<string> = this.sel) { const pick = new Set(ids), b = this.boardOf(key); this.change(key, { ...b, cards: b.cards.map(c => (pick.has(c.id) ? { ...c, ...p } : c)) }) }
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
    const to = this.notesOf(slide)[0], fresh = copyOut(c.board, c.board.cards.map(x => x.id)), b = this.boardOf(to), left = Math.min(...fresh.cards.map(x => x.x)), top = Math.min(...fresh.cards.map(x => x.y)), size = (id: string) => ({ w: cardOf(b, id)?.w ?? CARD, h: cardOf(b, id)?.h ?? 60 })
    const wide = Math.max(...fresh.cards.map(x => x.x + x.w)) - left, tall = Math.max(...fresh.cards.map(x => x.y + (x.h ?? 60))) - top, p = placeFor(b, size, this.base(to), SLIDE, { w: wide, h: tall }), by = { x: Math.round(p.x - left), y: Math.round(p.y - top) }
    this.adopt(to)
    const was = this.boardOf(from), ids = c.board.cards.map(x => x.id), left2 = remove(was, ids, true), next = copyIn(b, { ...fresh, links: fresh.links.map(l => ({ ...l, spot: undefined })) }, by, SLIDE)
    const u = doc.page(to).own.w / ACROSS, add = c.ink.map(i => { const k = i.anchor!.w! / doc.page(from).own.w; return { ...transform(i, q => ({ x: q.x + by.x * u * k, y: q.y + by.y * u * k }), 1), anchor: { ...i.anchor!, path: pathOf(to) } } as Item })
    const set = (x: Board, y: Board) => { this.done(); this.last = null; this.put(from, x); this.put(to, y) }
    set(left2, next); w.doc.alongside({ undo: () => set(was, b), redo: () => set(left2, next), here: () => this.slides.has(from) || this.slides.has(to) }, c.ink, add)
    this.pick(null)
    w.toast(`Moved to ${this.word.toLowerCase()} ${doc.numberOf(slide)}.`, { label: 'Go there', run: () => void this.show(to, fresh.cards[0].id) }, 7000)
  }

  /* ---------- the pointer ---------- */

  private slideAt(t: EventTarget | null) { const el = (t as Element | null)?.closest?.<HTMLElement>('.noted'); return el ? this.slides.get(el.dataset.own!) : undefined }
  /** Joining: the next thing pressed is what it is joined to. */
  joining: string | null = null

  press = (s: NoteSlide, e: PointerEvent) => {
    const t = e.target as HTMLElement, el = t.closest<HTMLElement>('.card'), id = el?.dataset.card, line = t.closest<HTMLElement>('[data-line]')?.dataset.line
    if (e.button === 1) { e.preventDefault(); return this.pan(s, e) }
    if (e.button !== 0) return
    if (this.editing?.key === s.key && this.editing.id === id && !t.closest('.port, .edge')) return
    this.done()
    if (this.joining && this.at === s.key) { const from = this.joining; this.stopJoining(); if (id && id !== from) this.change(s.key, tie(this.boardOf(s.key), from, id)); this.pick(s.key, [from]); return }
    if (this.list) { if (id) this.pick(s.key, e.shiftKey || e.metaKey ? new Set([...this.sel, id]) : [id]); else this.pick(s.key); return }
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
  private edging(e: { clientX: number; clientY: number }) {
    if (!this.hauling) return false
    const pane = document.getElementById('beside'), r = pane && this.r.paired() ? pane.getBoundingClientRect() : new DOMRect(0, 46, innerWidth, innerHeight - 46), by = (v: number, lo: number, hi: number) => (v < lo + 34 ? -Math.ceil((lo + 34 - v) / 4) : v > hi - 34 ? Math.ceil((v - hi + 34) / 4) : 0)
    const x = Math.max(-14, Math.min(14, by(e.clientX, r.left, r.right))), y = Math.max(-14, Math.min(14, by(e.clientY, r.top, r.bottom)))
    if (!x && !y) return false
    ;(pane && this.r.paired() ? pane : window).scrollBy(x, y); return true
  }

  /** Move a card, and everything hanging from it, or only it with ⌥ held. */
  private lift(s: NoteSlide, e: PointerEvent, id: string) {
    const more = e.shiftKey || e.metaKey || e.ctrlKey, was = this.sel.has(id) && this.at === s.key, from = s.at(e)
    if (more) { const n = new Set(this.at === s.key ? this.sel : []); if (!n.delete(id)) n.add(id); this.pick(s.key, n) } else if (!was) this.pick(s.key, [id])
    let ids: Set<string> | null = null, by = { x: 0, y: 0 }, into: string | null = null, other: NoteSlide | null = null, ink: Item[] = [], shown: Item[] = []
    const b = this.boardOf(s.key), t = treeOf(b), start = { x: e.clientX, y: e.clientY }
    const roots = () => [...this.sel].filter(x => { for (let up = t.parent.get(x); up && up !== SLIDE; up = t.parent.get(up)) if (this.sel.has(up)) return false; return true })
    const lit = (x: string | null) => { if (x === into) return; if (into) s.cards.get(into)?.el.classList.remove('into'); into = x; if (x) s.cards.get(x)?.el.classList.add('into') }
    let box = { x: 0, y: 0, w: 0, h: 0 }
    this.follow(e, m => {
      if (!ids) {
        if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < 5) return
        if (!this.sel.has(id)) this.pick(s.key, [...this.sel, id])
        ids = new Set(m.altKey ? this.sel : [...this.sel].flatMap(x => branch(t, x))); ink = this.inkOn(s.key, ids).map(x => x.item); shown = ink
        s.busy = this.hauling = true; document.body.classList.add('hauling'); s.el.classList.add('loose')
        for (const x of ids) s.cards.get(x)?.el.classList.add('lifted')
        const c = cardOf(b, id)!; box = { x: c.x, y: c.y, ...s.size(id) }
      }
      const p = s.at(m); by = { x: p.x - from.x, y: p.y - from.y }
      const over = this.slideAt(document.elementFromPoint(m.clientX, m.clientY)); other = over && over !== s ? over : null
      lit(other ? null : s.cardAt(m, ids))
      const pull = into || other ? (s.clearGuides(), { x: 0, y: 0 }) : s.snap({ ...box, x: box.x + by.x, y: box.y + by.y }, ids, m.metaKey || m.ctrlKey)
      by = { x: Math.round(by.x + pull.x), y: Math.round(by.y + pull.y) }
      for (const x of ids) { const v = s.cards.get(x); if (v) v.el.style.translate = `${by.x}px ${by.y}px` }
      s.drawLines({ ids, ...by }, t)
      if (ink.length) { const next = ink.map(i => this.shifted(s.key, i, by.x, by.y)); this.r.w.doc.amend(next); shown = next }
    }, (u, cancelled) => {
      if (!ids) { if (!more && was && this.sel.size > 1) this.pick(s.key, [id]); return }
      s.busy = this.hauling = false; document.body.classList.remove('hauling'); s.el.classList.remove('loose'); s.clearGuides()
      for (const x of ids) { const v = s.cards.get(x); if (v) { v.el.style.translate = ''; v.el.classList.remove('lifted') } }
      const on = into; lit(null)
      if (shown.length) this.r.w.doc.amend(ink)
      // The click that follows a drag isn't meant for a link or a picture under it.
      addEventListener('click', c => { c.stopPropagation(); c.preventDefault() }, { capture: true, once: true }); setTimeout(() => dispatchEvent(new Event('unclick')), 0)
      if (cancelled || (!by.x && !by.y)) return s.draw()
      if (other) { const c = this.copied(); s.draw(); if (c) this.across(c, s, other, other.at(u), from, id); return }
      if (on) {
        let next = b
        for (const x of roots()) next = hang(next, x, on)
        next = amend(next, on, { fold: undefined })
        // They go beside what they now hang from, keeping their own shape.
        const size = s.size
        for (const x of roots()) { const c = cardOf(next, x)!, limb = new Set(branch(treeOf(next), x)), rest = { ...next, cards: next.cards.filter(k => !limb.has(k.id)) }, p = placeFor(rest, size, this.base(s.key), on, size(x)); next = settled({ ...next, cards: next.cards.map(k => (limb.has(k.id) ? { ...k, x: k.x + p.x - c.x, y: k.y + p.y - c.y } : k)) }, limb) }
        return this.glide(s.key, () => this.change(s.key, next, this.carry(s.key, b, next)))
      }
      const moved = ids
      this.change(s.key, shift(b, moved, by.x, by.y), { del: ink, add: shown })
    })
  }
  /** Cards dragged from one note slide onto another of the same page. */
  private across(c: Copied, s: NoteSlide, o: NoteSlide, at: { x: number; y: number }, grabbed: { x: number; y: number }, id: string) {
    const was = this.boardOf(s.key), had = this.boardOf(o.key), one = cardOf(was, id)!, fresh = copyOut(c.board, c.board.cards.map(x => x.id)), first = c.board.cards.findIndex(x => x.id === id)
    const by = { x: Math.round(at.x - (grabbed.x - one.x) - fresh.cards[first].x), y: Math.round(at.y - (grabbed.y - one.y) - fresh.cards[first].y) }
    const left = remove(was, c.board.cards.map(x => x.id), true), next = copyIn(had, fresh, by, SLIDE), { doc, w } = this.r
    const add = c.ink.map(i => ({ ...this.shifted(s.key, i, by.x, by.y), anchor: { ...i.anchor!, path: pathOf(o.key) } } as Item))
    this.adopt(o.key)
    const set = (x: Board, y: Board) => { this.done(); this.last = null; this.put(s.key, x); this.put(o.key, y) }
    set(left, next); w.doc.alongside({ undo: () => set(was, had), redo: () => set(left, next), here: () => this.slides.has(s.key) || this.slides.has(o.key) }, c.ink, add)
    this.pick(o.key, fresh.cards.map(x => x.id)); void doc
  }

  /** Change how wide a card is. */
  private widen(s: NoteSlide, e: PointerEvent, id: string) {
    e.preventDefault()
    const ids = this.sel.has(id) && this.at === s.key ? [...this.sel] : [id], from = s.at(e).x, was = cardOf(this.boardOf(s.key), id)!.w
    if (!this.sel.has(id)) this.pick(s.key, [id])
    let w = was
    this.follow(e, m => {
      w = Math.max(96, Math.min(1600, Math.round((was + s.at(m).x - from) / 4) * 4))
      for (const x of ids) { const v = s.cards.get(x); if (v) v.el.style.width = `${w}px` }
      s.drawLines()
    }, (_u, no) => { if (no || w === was) s.draw(); else this.set({ w }, s.key, ids) })
  }

  /** Draw a line from a card to another card, to a place on the slide, or out to where a new card should be. */
  private thread(s: NoteSlide, e: PointerEvent, id: string) {
    e.preventDefault(); e.stopPropagation()
    const c = cardOf(this.boardOf(s.key), id)!, box = { x: c.x, y: c.y, ...s.size(id) }, hue = hueOf(treeOf(this.boardOf(s.key)), id), start = { x: e.clientX, y: e.clientY }
    let to: string | null = null, page: { key: string; spot: Spot } | null = null, moved = false
    const lit = (x: string | null) => { if (to) s.cards.get(to)?.el.classList.remove('into'); to = x; if (x) s.cards.get(x)?.el.classList.add('into') }
    this.hauling = true; document.body.classList.add('threading')
    this.follow(e, m => {
      moved ||= Math.hypot(m.clientX - start.x, m.clientY - start.y) > 6
      lit(s.cardAt(m, new Set([id]))); page = to ? null : this.spotAt(m); document.body.classList.toggle('spotting', !!page)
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
      this.add('under', s.key, id, { x: Math.round(side ? p.x - CARD : p.x), y: Math.round(p.y - 22) })
    })
  }
  /** A free place on one side of a card. */
  private besides(s: NoteSlide, id: string, side: string): { x: number; y: number } | undefined {
    if (side === 'r') return undefined
    const b = this.boardOf(s.key), c = cardOf(b, id)!, h = s.size(id).h, all = s.boxes(new Set([id]))
    let p = side === 'l' ? { x: c.x - CARD - 58, y: c.y + h / 2 - 22 } : side === 't' ? { x: c.x, y: c.y - 46 - 40 } : { x: c.x, y: c.y + h + 40 }
    for (let i = 0; i < 40; i++) { const hit = all.find(o => p.x < o.x + o.w + 14 && o.x < p.x + CARD + 14 && p.y < o.y + o.h + 14 && o.y < p.y + 46 + 14); if (!hit) break; p = side === 't' ? { x: hit.x + hit.w + APART, y: p.y } : { x: p.x, y: hit.y + hit.h + APART } }
    return { x: Math.round(p.x), y: Math.round(p.y) }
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
    this.pick(s.key, had)
    this.follow(e, m => {
      const p = s.at(m)
      if (!moved && Math.hypot(p.x - from.x, p.y - from.y) * s.scale < 5) return
      if (!moved) { moved = this.hauling = true; s.board.append(box) }
      const r = { x: Math.min(p.x, from.x), y: Math.min(p.y, from.y), w: Math.abs(p.x - from.x), h: Math.abs(p.y - from.y) }
      box.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`
      const hit = new Set([...had, ...s.within(r)])
      if (hit.size !== this.sel.size || [...hit].some(x => !this.sel.has(x))) this.pick(s.key, hit)
    }, () => { this.hauling = false; box.remove() })
  }
  /** Move about, with the middle button or ⌥. */
  private pan(_s: NoteSlide, e: PointerEvent) {
    const pane = this.r.paired() ? document.getElementById('beside') : null
    let { clientX: x, clientY: y } = e
    document.body.classList.add('panning')
    this.follow(e, m => { (pane ?? window).scrollBy(x - m.clientX, y - m.clientY); x = m.clientX; y = m.clientY }, () => document.body.classList.remove('panning'))
  }

  private double = (e: MouseEvent) => {
    // The first press may have drawn things afresh, so look at what is there now.
    const t = (document.elementFromPoint(e.clientX, e.clientY) ?? e.target) as HTMLElement, s = this.slideAt(t)
    if (!s || this.r.w.mode === 'draw') return
    const id = t.closest<HTMLElement>('.card')?.dataset.card, line = t.closest<HTMLElement>('[data-line]')?.dataset.line
    if (id && t.closest('.edge')) { const c = cardOf(this.boardOf(s.key), id); if (c?.doc) void widthFor(c.doc, this.picture).then(w => this.set({ w: w === c.w ? CARD : w }, s.key, [id])); return }
    if (id) { if (!t.closest('.fold, .port, input') && !(this.editing?.id === id)) this.edit(s.key, id, e); return }
    if (line) return this.wordsOn(s.key, line)
    if (this.list) return void this.add('free', s.key, null)
    const p = s.at(e); this.add('free', s.key, null, { x: Math.round(p.x - 16), y: Math.round(p.y - 18) })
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
    const s = this.slides.get(this.at), k = e.key, mod = e.metaKey || e.ctrlKey, one = [...this.sel].at(-1) ?? null, use = (f: () => void) => { e.preventDefault(); e.stopImmediatePropagation(); f() }
    if (!s) return
    if (this.onkey(e)) return use(() => {})
    if (mod) {
      const c = k.toLowerCase()
      if (c === 'a') return use(() => this.pick(this.at, this.boardOf(this.at!).cards.map(x => x.id)))
      if (c === 'd' && one) return use(() => this.duplicate())
      if (k === 'Enter' && one) return use(() => this.add('after', this.at!, one))
      return
    }
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[k]
    if (dir && one) {
      if (e.altKey) return use(() => this.nudge(dir[0] * (e.shiftKey ? 1 : 10), dir[1] * (e.shiftKey ? 1 : 10)))
      const next = this.list ? this.inList(one, dir[1] || dir[0]) : s.next(one, dir[0], dir[1])
      return use(() => { if (next) { this.pick(this.at, e.shiftKey ? [...this.sel, next] : [next]); this.reveal(this.at!, next) } })
    }
    if (dir && !one) { const first = treeOf(this.boardOf(this.at)).order[0]?.id; if (first) use(() => { this.pick(this.at, [first]); this.reveal(this.at!, first) }); return }
    if (e.altKey) return
    if (k === 'Tab') return use(() => { if (one) this.add(e.shiftKey ? 'after' : 'under', this.at!, one); else this.add('free', this.at!) })
    if (k === 'Enter' || k === 'F2') return use(() => { if (this.line) this.wordsOn(this.at!, this.line); else if (e.shiftKey && one) this.add('after', this.at!, one); else if (one) this.edit(this.at!, one, 'end'); else this.add('free', this.at!) })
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
    const key = this.at!, b = this.boardOf(key), t = treeOf(b), ids = new Set([...this.sel].flatMap(id => branch(t, id))), next = shift(b, ids, x, y)
    this.change(key, next, this.carry(key, b, next))
  }
  startJoining(id: string) { this.joining = id; document.body.classList.add('joining'); this.r.w.toast('Now press what it should be joined to: another note, or a place on the slide.', { label: 'Cancel', run: () => this.stopJoining() }, 20000) }
  stopJoining() { this.joining = null; document.body.classList.remove('joining') }

  /* ---------- menus ---------- */

  /** What else can be done to a card, or to the slide. Filled in by the bar. */
  menuFor: (key: string, id: string | null, line: string | null, at: { x: number; y: number }) => (Choice | '-' | { title: string } | Node)[] = () => []
  private context = (e: MouseEvent) => {
    const s = this.slideAt(e.target), t = e.target as HTMLElement
    if (!s || (this.editing && t.closest('.editing'))) return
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
      const { doc } = this.r, p = doc.page(s.key), ink = doc.inkFor(this.r.items(), s.key), u = p.own.w / ACROSS
      if (!ink.length) continue
      this.adopt(s.key)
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
  /** An editor for one card, opened large. */
  openLarge(box: HTMLElement, c: Card): Editor {
    const e = new EditorClass({
      element: box, content: c.doc ?? '', autofocus: 'end', extensions: [...blocks(this.host, () => 'Write, or press / to insert'), suggest('insert', '/', this.typing.findInsert), suggest('docs', '[[', this.typing.findDocs, { spaces: true, empty: 'No note or PDF by that name.' })],
      editorProps: { attributes: { 'aria-label': 'Note', spellcheck: 'true' }, handlePaste: (_v, x) => !!x.clipboardData && putIn(e, x.clipboardData, { link: url => void this.typing.putLink(url), pictures: l => void this.typing.putPictures(l) }) },
      onTransaction: () => { if (this.typing.e === e) { this.typing.bar(); this.typing.around() } },
    })
    this.typing.e = e; return e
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
  }
  const long = all.reduce((a, n) => a + (/^(paragraph|bulletList|orderedList|taskList|blockquote|heading)$/.test(n.type ?? '') ? wordsOf(n).length : 0), 0)
  return Math.max(w, long > 900 ? 492 : long > 320 ? 360 : CARD)
}

import { Editor as EditorClass } from '@tiptap/core'
import { DOMParser as PmParser } from '@tiptap/pm/model'
const DOMParserOf = (e: Editor, box: HTMLElement): JSONContent => PmParser.fromSchema(e.schema).parse(box, { preserveWhitespace: false }).toJSON() as JSONContent
export { arrange, EMPTY }
