import type { Editor, JSONContent } from '@tiptap/core'
import { closeHistory, undoDepth } from '@tiptap/pm/history'
import type { Node as Doc } from '@tiptap/pm/model'
import { Selection, TextSelection, type Transaction } from '@tiptap/pm/state'
import { blockAt, blocksOf, changedIn, lettersOf, lineIn, lineOf } from '../app/letters'
import type { Also } from '../core/doc'
import type { Item } from '../core/types'
import { uid } from '../core/writer'
import type { Kept } from '../ready/read'
import { boxesOf, patches, taken, wentIn, type Patch } from './carry'
import type { Desk } from './desk'
import { ACROSS, amend, boxOf, cardOf, EDGE, folded, nodesOf, remove, sizeIn, TEXT, textOf, treeOf, type Board, type Box, type Card, type More, type Size } from './graph'
import { blank, drawingIn } from './keep'
import type { NoteSlide } from './slide'

type Place = { x: number; y: number }
/** A stretch of typing on a slide, as it is undone in one go: what the text was and what it became, where the cursor stood, and where nodes were that had to move for it. */
interface Step extends Also { key: string; before: Doc; after: Doc; from: [number, number]; to: [number, number]; nodes: Map<string, Place>; /** The white space the slide had, if it has more of it since. */ more?: { was: More | undefined } }
/** Handwriting that lies on the text, or a node, and the place in the text that it belongs to. */
interface Held extends Place {
  ink?: string[]; node?: string
  /** The letter, or what stands there whole, such as a picture. */
  pos: number; whole: boolean
  /** It marks these words, so it goes wherever they go, and with them when they are taken out. */
  to?: number
}
/** What the handwriting on some words is called among the things a copy of them brings along. */
const INK = 'application/x-kalam-slide-ink'
/** Those words as one line, and the ink with the letter of them that it belongs to, and where that was. */
interface Lifted { text: string; marks: { k: number; whole: boolean; x: number; y: number; ink: Item[] }[] }
/** How large the words of a slide's text are beside those of a node. */
const SAME = 1.25
/** Handwriting taller than this is no single remark, so each stroke of it belongs to its own line. */
const TALL = 260
/** How much room a ready-made drawing takes on a slide or a page, with what stands round it there. */
export async function roomOf(n: JSONContent): Promise<Size> { const { usualOf } = await import('../ready/view'), { w, h } = usualOf(String(n.attrs?.fig), (n.attrs?.kept ?? {}) as Kept), k = (n.attrs?.k as number | null) ?? 1; return { w: Math.round(w * k) + 26, h: Math.round(h * k) + 26 } }
const empty = (d: Doc) => { for (let i = 0; i < d.childCount; i++) { const c = d.child(i); if (c.type.name !== 'paragraph' || c.content.size) return false } return true }
const within = (o: Box, b: Box) => { const x = b.x + b.w / 2, y = b.y + b.h / 2; return x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h }

/** Make a text what it was, or is to be, touching only the paragraphs that differ. */
function become(e: Editor, doc: Doc, [a, h]: [number, number]) {
  const next = doc.type.schema === e.schema ? doc : e.schema.nodeFromJSON(doc.toJSON()), now = e.state.doc, tr = e.state.tr
  let i = 0, from = 0, j = now.childCount, k = next.childCount, to = now.content.size
  while (i < j && i < k && now.child(i).eq(next.child(i))) from += now.child(i++).nodeSize
  while (j > i && k > i && now.child(j - 1).eq(next.child(k - 1))) { to -= now.child(--j).nodeSize; k-- }
  if (from < to || i < k) { const put: Doc[] = []; for (let n = i; n < k; n++) put.push(next.child(n)); tr.replaceWith(from, to, put) }
  const at = (p: number) => tr.doc.resolve(Math.max(0, Math.min(tr.doc.content.size, p)))
  e.view.dispatch(tr.setSelection(TextSelection.between(at(a), at(h))).setMeta('addToHistory', false).scrollIntoView())
}

/** Whether two texts say the same, though they may be from two editors. */
const alike = (a: Doc, b: Doc) => a === b || (a.content.size === b.content.size && JSON.stringify(a.toJSON()) === JSON.stringify(b.toJSON()))

/** Put the cursor somewhere, or at the end, and the keyboard with it. The editor's own way does the second part a moment later, by which time somebody may have gone on to something else. */
export function cursorAt(e: Editor, pos?: number, show = true) {
  const { doc, tr } = e.state, at = pos === undefined ? Selection.atEnd(doc) : TextSelection.near(doc.resolve(Math.max(0, Math.min(doc.content.size, pos))))
  if (!e.state.selection.eq(at)) e.view.dispatch(tr.setSelection(at))
  e.view.focus()
  if (show) e.commands.scrollIntoView()
}
/** Go to the end of a text, on a line of its own. Says whether there had to be a new one. */
export function freshLine(e: Editor): boolean {
  const last = e.state.doc.lastChild, new_ = !(last?.type.name === 'paragraph' && !last.content.size)
  if (new_) e.commands.insertContentAt(e.state.doc.content.size, { type: 'paragraph' })
  cursorAt(e, undefined, false)
  return new_
}
/** As if it had been pasted by the keys. Says whether there was anything to paste. */
export const pasteInto = (e: Editor, data: DataTransfer) => !e.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))

/**
 * Runs what is typed straight on a white slide, which behaves as the text of
 * any note does. A press puts the cursor in it, what is pasted goes into it as
 * it came, and typing is undone a stretch at a time, in one order with the
 * handwriting. Handwriting that lies on the text, and nodes put there, go
 * along with the line they are at; whatever lies under it makes way.
 */
export class Flow {
  /** The latest stretch of typing, and whether it is still going on. */
  private latest: Step | null = null
  private open = false
  /** The text is being put back, so none of it is typing. */
  private turning = false
  /** Whatever is done now is one with what was done just before, however long ago that was. */
  private whole = false
  /** A space is being left for what lies there, so none of that has to make way. */
  private roomy = false
  /** What is done next is part of what was done just before. */
  private joined = false
  private deep = new WeakMap<Editor, number>()
  private sel: [number, number] = [0, 0]
  /** What lies on the text of each slide, for as long as neither that nor the nodes have changed. */
  private held = new Map<string, { ink: readonly Item[]; nodes: string; list: Held[] }>()
  private starts = new Map<string, number>()
  /** A space left under a slide's text for what lies there, by a press after which nothing has been typed yet. */
  private spaced: { key: string; before: Doc; after: Doc; step: Step } | null = null
  /** Slides whose text has changed since it was last kept. */
  private stirred = new Set<string>()

  constructor(private d: Desk) {
    // Words that are copied, cut or dragged take the handwriting on them along. Pasted as plain text they come without.
    let had = '', bare = false
    const text = (x: Event) => { const at = d.editing, e = at?.id === TEXT ? this.editorOf(at.key) : null; return e?.view.dom.contains(x.composedPath()[0] as Node) ? { key: at!.key, e } : null }
    const take = (x: Event, gone: boolean) => { const t = text(x); had = t ? this.lift(t.key, t.e) : ''; this.leaving = gone && had ? new Set((JSON.parse(had) as Lifted).marks.flatMap(m => m.ink.map(i => i.id))) : null }
    for (const k of ['copy', 'cut'] as const) {
      addEventListener(k, x => take(x, k === 'cut'), true)
      addEventListener(k, x => { if (had && x.defaultPrevented) x.clipboardData?.setData(INK, had); this.leaving = null })
    }
    addEventListener('keydown', k => { if (k.metaKey || k.ctrlKey) bare = k.shiftKey }, true)
    addEventListener('paste', x => { this.coming = bare ? '' : (x.clipboardData?.getData(INK) ?? '') }, true)
    addEventListener('paste', () => { this.coming = '' })
    addEventListener('dragstart', x => { take(x, false) }, true)
    addEventListener('drop', x => { const t = text(x); if (had && t?.e.view.dragging) { this.coming = had; if (!x.altKey) this.leaving = new Set((JSON.parse(had) as Lifted).marks.flatMap(m => m.ink.map(i => i.id))) } }, true)
    addEventListener('drop', () => { this.coming = ''; this.leaving = null })
  }
  /** The handwriting that comes with what is being pasted. */
  private coming = ''
  /** Handwriting that goes with words being cut, though it is on none of them in particular. */
  private leaving: Set<string> | null = null

  editorOf(key: string): Editor | null { const e = this.d.view({ key, id: TEXT })?.editor; return e && !e.isDestroyed ? e : null }
  /** Where the text begins on a slide that has none yet. */
  begins(key: string) { return this.starts.get(key) ?? EDGE }

  /* ---------- what lies on it ---------- */

  lying(key: string): Set<string> {
    const b = this.d.boardOf(key), t = textOf(b), size = sizeIn(b)
    if (!t) return new Set()
    const gone = folded(b), box = boxOf(t, size)
    return new Set(nodesOf(b).filter(c => !gone.has(c.id) && within(box, boxOf(c, size))).map(c => c.id))
  }
  private nodesAt(b: Board) { return nodesOf(b).map(c => `${c.id} ${c.x} ${c.y} ${c.fold ? 1 : 0}`).join() }

  /** The place in the text that a point of the window is at. A line drawn a little below a paragraph is still at its last line. */
  private under(e: Editor, x: number, y: number, line = false) {
    let el: HTMLElement | null = null, far = Infinity
    // What is level with it counts as nearer than what is above or below. Of two, one in the other, the inner one is meant.
    for (const b of e.view.dom.querySelectorAll<HTMLElement>('[data-id]')) { const r = b.getBoundingClientRect(), d = Math.max(r.top - y, 0, y - r.bottom) * 4 + Math.max(r.left - x, 0, x - r.right); if (r.height && d <= far) { far = d; el = b } }
    const b = el && blockAt(e, el)
    if (line && el) { const foot = el.getBoundingClientRect().bottom; if (y > foot && y - foot < lineIn(el) * 0.6) y = foot - 1 }
    return el && b ? { el, node: b.node, pos: b.pos, letter: b.node.isTextblock ? lettersOf(e).letter(el, x, y) : null } : null
  }
  private whereIs(e: Editor, s: NoteSlide, pos: number, whole: boolean): Place | null {
    try {
      // A picture or a drawing stands in the middle of its line in the text, and at the side in a node.
      const el = whole ? (e.view.nodeDOM(pos) as HTMLElement | null) : null, r = whole ? (el?.querySelector(':scope > .frame') ?? el)?.getBoundingClientRect() : e.view.coordsAtPos(pos, 1)
      // Folded away, it is nowhere.
      return r && r.bottom > r.top ? s.at({ clientX: r.left, clientY: r.top }) : null
    } catch { return null }
  }
  /** A line drawn between two paragraphs, clear of the letters of the lower, is under the last line of the upper: a heading is mostly underlined so. */
  private upper(e: Editor, r: DOMRect, low: HTMLElement) {
    const x = r.left + r.width / 2, y = r.top + r.height / 2, top = low.getBoundingClientRect().top, cell = low.closest('td, th')
    if (y > top + lineIn(low) * 0.34) return null
    let el: HTMLElement | null = null, foot = -Infinity
    for (const b of e.view.dom.querySelectorAll<HTMLElement>('[data-id]')) { const q = b.getBoundingClientRect(); if (q.bottom > foot && q.bottom <= top + 2 && x >= q.left && x <= q.right && blockAt(e, b)?.node.isTextblock) { foot = q.bottom; el = b } }
    if (!el || y - foot > lineIn(el) * 0.6 || (cell && el.closest('td, th') !== cell && y > cell.getBoundingClientRect().top)) return null
    const letter = lettersOf(e).letter(el, x, foot - lineIn(el) * 0.4)
    return letter?.on ? { el, ...blockAt(e, el)!, letter } : null
  }
  /** What a patch of handwriting, or a node, belongs to. */
  private belongs(e: Editor, s: NoteSlide, key: string, p: Box, ink: readonly Item[] | null): Omit<Held, 'ink' | 'node'> | null {
    // A line that is much longer than high is an underline, though it may slant a little or be wavy.
    const node = !ink, marker = !!ink?.every(i => i.type === 'stroke' && i.pen === 'marker'), went = ink && wentIn(this.d.r.doc, ink, key), flat = went ? went.h < Math.max(10, Math.min(24, went.w * 0.2)) : !node && p.h < 16
    if (went && flat) p = went
    const r = s.inWindow(p), k = s.scale
    // An underline is under its words, so what is just above it counts. A node is level with its first line.
    let hit = this.under(e, flat ? r.left + Math.min(8 * k, r.width / 5) : r.left + r.width / 2, node ? r.top + Math.min(16 * k, r.height / 2) : flat && !marker ? r.top - 4 * k : r.top + r.height / 2, flat && !marker)
    if (!hit) return null
    if (flat && !marker && hit.node.isTextblock) hit = this.upper(e, r, hit.el) ?? hit
    const whole = !hit.node.isTextblock, l = hit.letter
    if (l?.on && !node && (flat || marker || p.h < 76)) {
      const on = lettersOf(e), h = Math.max(r.height, 2), box = hit.el.getBoundingClientRect()
      // Between two lines of a paragraph it is under the upper one, for as long as it is clear of the letters of the lower. Where that one has ended already, it isn't.
      let y = r.y
      if (flat && !marker) { const up = Math.min(Math.max(r.y + h / 2 - lineIn(hit.el) * 0.4, box.top + 2), box.bottom - 2); y = (on.letter(hit.el, r.left + r.width / 2, up)?.on ? up : r.y - 6 * k + h / 2) - h / 2 }
      const w = on.words(hit.el, { x: r.x, y, w: r.width, h }, null), at = w && this.whereIs(e, s, hit.pos + 1 + w.at, false)
      if (at) return { pos: hit.pos + 1 + w.at, to: hit.pos + 1 + w.to, whole: false, ...at }
    }
    const pos = whole ? hit.pos : hit.pos + 1 + (l?.at ?? 0), at = this.whereIs(e, s, pos, whole)
    return at && { pos, whole, ...at }
  }
  /** Before the text changes: note down what lies on it, and at which letter. It holds until the handwriting or the nodes have changed. */
  grip(key: string) {
    const { d } = this, items = d.r.items(), b = d.boardOf(key), t = textOf(b), s = d.slides.get(key), e = this.editorOf(key), nodes = this.nodesAt(b), had = this.held.get(key)
    // Read as a list, nothing lies where it does on the slide.
    if (d.list || (had?.ink === items && had.nodes === nodes)) return
    this.held.delete(key)
    if (!t || !s || !e) return
    const size = sizeIn(b), list: Held[] = [], { doc } = d.r
    const all: Pick<Patch, 'items' | 'x' | 'y' | 'w' | 'h'>[] = patches(doc, items, key, b, size, TEXT).flatMap(p => (p.h > TALL ? boxesOf(doc, p.items, key).map(o => ({ items: [o.item], ...o.box })) : [p]))
    for (const p of all) { const to = this.belongs(e, s, key, p, p.items); if (to) list.push({ ink: p.items.map(i => i.id), ...to }) }
    for (const id of this.lying(key)) { const to = this.belongs(e, s, key, boxOf(cardOf(b, id)!, size), null); if (to) list.push({ node: id, ...to }) }
    this.held.set(key, { ink: items, nodes, list })
  }
  /** After it has changed: all of that goes along with its letters. */
  private follow(key: string, e: Editor, steps: readonly Transaction[]) {
    const { d } = this, h = this.held.get(key), s = d.slides.get(key), now = e.state.doc, first = steps.length ? steps[0].before.content.findDiffStart(now.content) : 0
    if (!h || !s || !h.list.length) return
    // Everything before the paragraph that changed stays where it is.
    const $f = first === null ? null : now.resolve(Math.min(first, now.content.size)), from = $f ? ($f.depth ? $f.before(1) : $f.pos) : Infinity
    const del: Item[] = [], add: Item[] = [], moved = new Map<string, Place>(), gone = new Set<Held>(), items = new Map(d.r.items().map(i => [i.id, i]))
    for (const x of h.list) {
      let end = x.to
      for (const t of steps) { x.pos = t.mapping.map(x.pos, 1); if (end !== undefined) end = t.mapping.map(end, -1) }
      if (x.to !== undefined || this.leaving) {
        if (x.to !== undefined) x.to = end
        if (x.to === undefined ? x.ink?.every(i => this.leaving!.has(i)) : end! <= x.pos) { gone.add(x); for (const i of x.ink ?? []) { const was = items.get(i); if (was) del.push(was) } continue }
      }
      // While it is read as a list, only the letters are followed.
      if (x.pos < from || d.list) continue
      const p = this.whereIs(e, s, x.pos, x.whole)
      if (!p) continue
      const dx = x.to === undefined ? 0 : p.x - x.x, dy = p.y - x.y
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
      x.x = p.x; x.y = p.y
      for (const i of x.ink ?? []) { const was = items.get(i); if (was?.anchor) { del.push(was); add.push(taken(d.r.doc, was, key, dx, dy)) } }
      if (x.node) { const c = cardOf(d.boardOf(key), x.node); if (c) moved.set(c.id, { x: c.x, y: Math.round(c.y + dy) }) }
    }
    h.list = h.list.filter(x => !gone.has(x))
    // The nodes go first, with what is written on them. The other way round, ink that has just been moved to where a node still stands would be taken to be on that.
    if (moved.size) { const b = d.boardOf(key); d.quiet(key, { ...b, cards: b.cards.map(c => { const p = moved.get(c.id); return p ? { ...c, ...p } : c }) }) }
    if (del.length) d.r.w.doc.extend(this.joined ? d.r.w.doc.last : this.latest, del, add)
    if (del.length || moved.size) { h.ink = d.r.items(); h.nodes = this.nodesAt(d.boardOf(key)) }
  }
  /** Seen as a slide again: what was typed meanwhile has moved what lies on it. */
  catchUp(key: string) { const e = this.editorOf(key); if (!e) return; this.d.slides.get(key)?.settle(); this.follow(key, e, []) }
  /** Something made way for what has just been typed: that is part of it, and undone with it. */
  along(key: string, was: Board, now: Board, ink: Item[]): boolean {
    const l = this.latest, { doc } = this.d.r.w
    if (this.turning) return ink.length === 0
    if (!l || l.key !== key || doc.last !== l) return false
    for (const c of now.cards) { const o = cardOf(was, c.id); if (o && c.id !== TEXT && (o.x !== c.x || o.y !== c.y) && !l.nodes.has(c.id)) l.nodes.set(c.id, { x: o.x, y: o.y }) }
    if (was.more !== now.more) l.more ??= { was: was.more }
    doc.extend(l, ink.flatMap(i => doc.get(i.id) ?? []), ink); return true
  }

  /* ---------- typing ---------- */

  /** The text is about to change. */
  before(e: Editor, key: string, t: Transaction) { const { anchor, head } = e.state.selection; this.sel = [anchor, head]; if (t.docChanged && !this.turning) this.grip(key) }
  /** And has. */
  after(e: Editor, key: string, steps: readonly Transaction[]) {
    const { d } = this, deep = undoDepth(e.state), more = deep > (this.deep.get(e) ?? 0), changed = steps.some(t => t.docChanged)
    this.deep.set(e, deep)
    if (changed && !this.turning) {
      const l = this.latest, { doc } = d.r.w, goes = l && (this.open || this.whole) && l.key === key && doc.last === l, was = steps[0].before
      if ((more && !(goes && this.whole)) || (!goes && steps.some(t => t.docChanged && t.getMeta('addToHistory') !== false))) {
        const s: Step = { key, before: was, after: e.state.doc, from: this.sel, to: this.sel, nodes: new Map(), undo: () => this.turn(s, false), redo: () => this.turn(s, true), here: () => d.slides.has(key) }
        this.latest = s; this.open = true
        if (this.joined) doc.along(s); else doc.alongside(s)
      }
      // A picture that has come, or the name of a page that was linked to, is no typing. What was typed last has it from now on.
      // Unless that has been undone: then it has to come back as it was, whatever has happened to the slide without it.
      if (this.latest?.key === key && (goes || this.latest !== l || alike(was, this.latest.after))) { this.latest.after = e.state.doc; this.latest.to = [e.state.selection.anchor, e.state.selection.head] }
      // From its first letter on a slide has a text, so that what lies there can make way.
      if (!textOf(d.boardOf(key)) !== empty(e.state.doc)) this.keep(key); else this.stirred.add(key)
      // What lies under it makes way first, while it can still be told from what lies on it.
      if (!this.roomy) d.slides.get(key)?.settle()
      this.follow(key, e, steps)
      if (this.coming) this.land(key, e, steps)
    }
  }
  /** What has been typed so far, wherever that was. */
  keepAll() { for (const k of [...this.stirred]) this.keep(k) }
  /** What the slide says now goes to the board. */
  keep(key: string, h = 0) {
    const { d } = this, v = d.view({ key, id: TEXT }), e = this.editorOf(key)
    this.stirred.delete(key)
    if (!v || !e) return
    const b = d.boardOf(key), had = textOf(b), none = empty(e.state.doc), doc = none ? null : e.getJSON()
    if (none ? !had : had && JSON.stringify(had.doc) === JSON.stringify(doc)) return
    v.doc = doc
    if (had) this.starts.set(key, had.y)
    if (!none) d.adopt(key)
    d.quiet(key, none ? { ...b, cards: nodesOf(b) } : had ? amend(b, TEXT, { doc }) : { ...b, cards: [{ id: TEXT, x: 0, y: this.begins(key), w: ACROSS, h, doc, at: Date.now() }, ...b.cards] })
  }
  /** Something else has put this text there, such as undo of what was done to the whole slide. */
  refill(e: Editor, doc: JSONContent | null) {
    this.turning = true
    try { become(e, e.schema.nodeFromJSON(doc ?? { type: 'doc', content: [{ type: 'paragraph' }] }), [0, 0]) } finally { this.turning = false }
  }
  private turn(s: Step, forth: boolean) {
    const { d } = this, e = this.editorOf(s.key)
    if (!e) return
    if (d.editing && d.editing.id !== TEXT) d.done()
    this.turning = true
    try {
      become(e, forth ? s.after : s.before, forth ? s.to : s.from)
      const h = d.view({ key: s.key, id: TEXT })!.el.offsetHeight, was: Step['nodes'] = new Map()
      this.keep(s.key, h)
      const b = d.boardOf(s.key)
      const { more, ...rest } = b, room = s.more ? s.more.was : more
      if (s.more) s.more = { was: more }
      d.put(s.key, { ...rest, ...(room && { more: room }), cards: b.cards.map(c => { const p = s.nodes.get(c.id); if (c.id === TEXT) return { ...c, h }; if (!p) return c; was.set(c.id, { x: c.x, y: c.y }); return { ...c, ...p } }) })
      s.nodes = was
      e.view.dispatch(closeHistory(e.state.tr))
    } finally { this.turning = false }
    this.open = false; this.held.delete(s.key)
  }
  /** Take back the last thing done, or do it again, and go on typing. */
  undo(forth = false) {
    const { d } = this, key = d.editing?.id === TEXT ? d.editing.key : null
    if (forth) d.r.w.redo(); else d.r.w.undo()
    if (key) this.editorOf(key)?.view.focus()
  }
  /** The line the cursor is in, in the window. */
  cursor(key: string): DOMRect | null { const e = this.editorOf(key); if (!e) return null; try { const c = e.view.coordsAtPos(e.state.selection.head); return new DOMRect(c.left, c.top, 1, c.bottom - c.top) } catch { return null } }
  /** Nobody is typing in it any more. */
  rest(key: string) {
    const e = this.editorOf(key), { spaced } = this
    this.spaced = null
    // Pressed under some handwriting, and then thought better of.
    if (e && spaced?.key === key && e.state.doc.eq(spaced.after)) { this.turning = true; try { become(e, spaced.before, [0, 0]) } finally { this.turning = false } this.d.r.w.doc.forget(spaced.step); this.latest = null }
    this.open = false; this.keep(key)
    if (!e) return
    e.view.dispatch(closeHistory(e.state.tr))
    if (e.view.dom.contains(document.activeElement)) { (document.activeElement as HTMLElement).blur(); getSelection()?.removeAllRanges() }
  }

  /* ---------- beginning ---------- */

  /**
   * Write on a slide, from a place that was pressed. That is always the end of
   * its text; but handwriting and nodes above the place stay above what is
   * typed now, so if there are any under the text, it goes on below them. With
   * no place given it goes on below everything. `skip` are nodes about to go.
   */
  begin(key: string, p?: Place, skip?: ReadonlySet<string>): Editor | null {
    const { d } = this, e = this.editorOf(key), s = d.slides.get(key)
    if (!e || !s) return null
    const b = d.boardOf(key), t = textOf(b), gone = folded(b), end = t ? t.y + s.size(TEXT).h : 0
    const over = [...nodesOf(b).filter(c => !gone.has(c.id) && !skip?.has(c.id)).map(c => boxOf(c, s.size)), ...d.loose(key)].filter(o => o.y + o.h / 2 > end && (!p || o.y + o.h / 2 < p.y)), foot = Math.max(0, ...over.map(o => o.y + o.h))
    if (!t) { this.starts.set(key, over.length ? Math.ceil(foot + 14) : EDGE); s.draw() }
    d.enter(key)
    if (t && foot > end + 4) {
      const last = e.state.doc.lastChild, size = e.state.doc.content.size, at = last?.type.name === 'paragraph' && !last.content.size ? size - last.nodeSize : size
      const before = e.state.doc
      e.view.dispatch(closeHistory(e.state.tr))
      this.roomy = true
      try { e.chain().insertContentAt({ from: at, to: size }, [{ type: 'hand', attrs: { h: Math.max(24, Math.ceil(foot - end + 10)), paper: 'plain' } }, { type: 'paragraph' }]).run() } finally { this.roomy = false }
      if (this.latest) this.spaced = { key, before, after: e.state.doc, step: this.latest }
      // They lie on that space now, so nothing has to make way for it.
      this.keep(key); d.put(key, amend(d.boardOf(key), TEXT, { h: d.view({ key, id: TEXT })!.el.offsetHeight })); this.held.delete(key)
    }
    cursorAt(e)
    return e
  }
  /** Put what was copied elsewhere into the text of a slide, just as it would go into a note. The cursor wasn't in it, so it begins a line of its own. */
  paste(data: DataTransfer, key: string, p?: Place): boolean {
    const e = this.begin(key, p)
    if (!e) return false
    e.view.dispatch(closeHistory(e.state.tr))
    const added = freshLine(e)
    this.whole = (added || !!this.spaced) && this.latest?.key === key
    try { return pasteInto(e, data) } finally { this.whole = false }
  }

  /* ---------- copying ---------- */

  /** The handwriting on the words that are selected. What marks more than those stays behind. */
  private lift(key: string, e: Editor): string {
    const { from, to, empty } = e.state.selection
    if (empty || this.d.list || !this.d.slides.has(key)) return ''
    const line = lineOf(e.state.doc, from, to), at = new Map(line.at.map((p, k) => [p, k]))
    const marks = this.marksOn(key, TEXT, e, from, to).flatMap(({ ink, pos, to: end, whole, x, y }) => { const k = at.get(pos); return k === undefined || (end ?? 0) > to ? [] : [{ k, whole, x, y, ink }] })
    return marks.length ? JSON.stringify({ text: line.text, marks } satisfies Lifted) : ''
  }
  /** Those words have just been pasted: a copy of the ink goes on the same letters of them. */
  private land(key: string, e: Editor, steps: readonly Transaction[]) {
    const { d } = this, s = d.slides.get(key), in_ = changedIn(steps), now = e.state.doc
    if (!s || !in_ || d.list) return
    try {
      const { text, marks } = JSON.parse(this.coming) as Lifted, line = lineOf(now, in_[0], Math.min(in_[1], now.content.size)), from = line.text.indexOf(text)
      if (from < 0) return
      const add = marks.flatMap(m => { const p = this.whereIs(e, s, line.at[from + m.k], m.whole); return p ? m.ink.map(i => ({ ...taken(d.r.doc, i, key, p.x - m.x, p.y - m.y), id: uid() }) as Item) : [] })
      this.coming = ''
      if (add.length) { d.r.w.doc.extend(this.latest, [], add); this.held.delete(key) }
    } catch { this.coming = '' }
  }

  /* ---------- to a node and back ---------- */

  /** What is written on one text, and at which of its letters, to be taken along to another. */
  private marksOn(key: string, id: string, e: Editor, from = 0, to = Infinity) {
    const { d } = this, s = d.slides.get(key)!, b = d.boardOf(key)
    // Ink that has gone along with some words so far is on those, wherever other lines have come to lie since.
    if (id === TEXT) this.grip(key)
    const h = id === TEXT ? this.held.get(key) : null
    if (h) { const all = new Map(d.r.items().map(i => [i.id, i])); return h.list.flatMap(({ ink, node, ...at }) => (ink && !node && at.pos >= from && at.pos < to ? [{ ink: ink.flatMap(i => all.get(i) ?? []), ...at }] : [])) }
    return patches(d.r.doc, d.r.items(), key, b, sizeIn(b), id).flatMap(p => { const at = this.belongs(e, s, key, p, p.items); return at && at.pos >= from && at.pos < to ? [{ ink: p.items, ...at }] : [] })
  }
  /** Once what was put there can be seen: where a picture or a drawing lies in its line depends on how wide it is. */
  private async there(e: Editor) { const el = e.view.dom; for (let i = 0; i < 60 && (el.querySelector('.coming') || [...el.querySelectorAll('img')].some(p => !p.complete || !p.src)); i++) await new Promise(r => setTimeout(r, 20)) }
  /** Take it along. `where` says at which letter of the other text each of them is now. It is part of what was done last. */
  private bring(key: string, marks: ReturnType<Flow['marksOn']>, e: Editor, where: (pos: number) => number) {
    const { d } = this, s = d.slides.get(key)!, del: Item[] = [], add: Item[] = []
    for (const m of marks) { const p = this.whereIs(e, s, where(m.pos), m.whole); if (p) for (const i of m.ink) { del.push(i); add.push(taken(d.r.doc, i, key, p.x - m.x, p.y - m.y)) } }
    d.r.w.doc.extend(d.r.w.doc.last, del, add)
  }

  /** A ready-made drawing in the text becomes a node, which can be put anywhere. */
  async outOf(key: string, el: HTMLElement) {
    const e = this.editorOf(key), own = el.closest('[data-id]'), at = e && own ? blockAt(e, own)?.pos : undefined
    if (!e || typeof at !== 'number') return
    const { d } = this, s = d.slides.get(key)!, r = (el.querySelector(':scope > .frame') ?? el).getBoundingClientRect(), was = s.at({ clientX: r.left, clientY: r.top })
    d.enter(key); e.commands.setNodeSelection(at)
    const id = await this.out()
    // It stays as near to where it was as the rest of the text lets it.
    if (id) { s.settle(); d.near(key, id, was) }
  }
  /** What is selected in the text becomes a node, to be moved about and joined to others. */
  async out(): Promise<string | undefined> {
    const { d } = this, at = d.editing, e = at?.id === TEXT ? this.editorOf(at.key) : null
    if (!at || !e || e.state.selection.empty) return
    const { key } = at, { from, to } = e.state.selection, deep = e.state.doc.resolve(from).depth, doc: JSONContent = { type: 'doc', content: e.state.doc.slice(from, to, true).content.toJSON() }
    if (blank({ doc } as Card)) return
    const drawn = drawingIn({ doc }), marks = this.marksOn(key, TEXT, e, from, to), [id] = await d.put_([doc], key, drawn ? { room: await roomOf(drawn) } : { size: SAME }), left = this.editorOf(key), node = d.view({ key, id })?.editor
    if (!left) return
    if (node) { await this.there(node); this.bring(key, marks, node, p => p - from + deep) }
    this.joined = true
    try { left.chain().setTextSelection({ from, to }).deleteSelection().run() } finally { this.joined = false }
    this.rest(key); d.pick(key, [id]); d.reveal(key, id)
    return id
  }
  /** Nodes that would rather have been in the text: their words go to its end, in the order they are read, with any handwriting on them. */
  async take(key: string, ids: ReadonlySet<string>) {
    const { d } = this, b = d.boardOf(key), list = treeOf(b).order.filter(o => ids.has(o.id)).map(o => cardOf(b, o.id)!).filter(c => c.doc && !c.min), marks = list.map(c => { const e = d.view({ key, id: c.id })?.editor; return e ? this.marksOn(key, c.id, e) : [] })
    const e = list.length ? this.begin(key, undefined, ids) : null
    if (!e) return
    const last = e.state.doc.lastChild, size = e.state.doc.content.size, at = last?.type.name === 'paragraph' && !last.content.size ? size - last.nodeSize : size, docs = list.map(c => e.schema.nodeFromJSON(c.doc)), left = !!this.spaced
    // A space that was left for what lies under the text is part of this, and goes when it is undone.
    this.spaced = null; d.change(key, remove(d.boardOf(key), list.map(c => c.id)), undefined, undefined, left)
    d.enter(key); this.joined = true
    // Words that were taken out of this text may come back to where a line of theirs was left, which still has their name.
    const names = new Set(blocksOf(e.state.doc).keys()), named = (n: JSONContent): JSONContent => { const id = n.attrs?.id as string | undefined, twin = !!id && names.has(id); if (id) names.add(id); return { ...n, ...(twin && { attrs: { ...n.attrs, id: null } }), ...(n.content && { content: n.content.map(named) }) } }
    try { e.chain().insertContentAt({ from: at, to: size }, list.flatMap(c => c.doc!.content ?? []).map(named)).run(); cursorAt(e) } finally { this.joined = false }
    this.keep(key)
    if (marks.some(m => m.length)) await this.there(e)
    let first = at
    docs.forEach((c, i) => { const by = first; this.bring(key, marks[i], e, p => by + p); first += c.content.size })
    this.held.delete(key)
  }
}
