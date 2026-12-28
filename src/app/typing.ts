import type { Editor, Range } from '@tiptap/core'
import { Palette, sampleText } from '../core/colours'
import { finishOf } from '../core/finish'
import { hexOf } from './cloths'
import { native } from './native'
import type { Meta } from '../platform/library'
import { editDiagram } from '../notes/drawing'
import { freshId } from './blocks'
import { askLink, editMath } from './asks'
import { FACES, faceName, faceOf, usual } from '../core/faces'
import { I, type Icon } from './icons'
import { lookAt } from './web'
import { everything, safeNotes } from './store'
import type { Pick } from './suggest'
import { h, iconButton, menu, tell, toast, type Choice } from './ui'

export const PIGMENTS = [['Haldi', '#ffd84d'], ['Leaf', '#9fdc8a'], ['Rani', '#ff9cc8'], ['Neel', '#8fcbf5'], ['Kesari', '#ffb86b'], ['Jamun', '#cdb4f5']] as const
/** Sizes for writing, in points of the page it is on. */
const SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80]

export const choose = (accept: string, many = true): Promise<File[]> => new Promise(ok => { const i = h('input', { type: 'file', accept, multiple: many }); i.onchange = () => ok([...(i.files ?? [])]); i.click() })
/** Colours to pick from, with a way to have none, and one to choose any other. */
export const colours = (at: HTMLElement | { x: number; y: number }, list: readonly (readonly [string, string])[], now: string | undefined, set: (c: string | null) => void, none: string, any = true) => {
  const other = h('input', { type: 'color', value: /^#[\da-f]{6}$/i.test(now ?? '') ? now : '#2b3fa0', 'aria-label': 'Any colour' }), mine = !!now && !list.some(([, c]) => c === now)
  // Taken once it has been chosen, not with every move over the picker, so that one undo takes it back.
  other.addEventListener('change', () => { set(other.value); m.close() })
  const n = list.length + (any ? 2 : 1), row = h('div', { class: 'dots', style: `--n:${n > 9 ? Math.ceil(n / 2) : n}` }, h('button', { type: 'button', class: 'none', title: none, 'aria-label': none, onclick: () => { set(null); m.close() } }), ...list.map(([n, c]) => h('button', { type: 'button', title: n, 'aria-label': n, 'aria-pressed': now === c, style: `--c:${c}`, onclick: () => { set(c); m.close() } })),
    any ? h('label', { class: 'any', title: 'Any colour', 'aria-pressed': mine, style: mine ? `--c:${now}` : undefined }, other) : null)
  const m = menu(at, [row])
}
/** How some typed words look: no ink is the usual one. */
export interface Dyed { ink?: string; finish?: string; font?: string }
/** Whether what is typed here lies on dark paper: a blackboard, or a note at night. White slides stay white. */
export const isDarkUnder = (el: Element) => !!el.closest('.chalk') || (document.documentElement.classList.contains('night') && !el.closest('.noted'))
/** The colour panel, for words that are typed. It stays open, so that one after another can be tried, beside the words where there is room. */
export function dyes(at: HTMLElement | { x: number; y: number }, o: { text: string; dark: boolean; on?: Element | null; now(): Dyed; set(l: Dyed): void }) {
  const own = o.dark ? '#f2f1e8' : '#1b2142', show = () => {
    const n = o.now(), face = faceName(n.font)?.id, t = sampleText(o.text, { font: 'sans', face })
    p.set({ color: n.ink ?? own, finish: n.finish, sample: [t], about: `${t.text} ${face}`, dark: o.dark, turns: true, made: true, usual: { name: 'Ordinary ink', is: !n.ink } })
  }
  const p = new Palette({
    ink: c => { const n = o.now(), f = finishOf(n.finish); o.set(c ? { ink: c, finish: f?.tinted ? f.id : undefined } : {}); show() },
    make: id => { const n = o.now(), f = finishOf(id); o.set({ ink: f && !f.tinted ? f.base : n.ink ?? (f ? own : undefined), finish: id }); show() },
  })
  const m = menu(at, [p.el]), b = m.box.getBoundingClientRect(), w = o.on?.getBoundingClientRect()
  if (w && b.left < w.right + 8 && b.right > w.left - 8 && b.top < w.bottom + 8 && b.bottom > w.top - 8) {
    const x = w.right + 16 + b.width <= innerWidth - 10 ? w.right + 16 : w.left - 16 - b.width >= 10 ? w.left - 16 - b.width : null
    if (x !== null) m.box.style.left = `${x}px`
  }
  show(); return m
}
/** Open the panel of a drawing that was put in a moment ago, once it is there. */
export async function openFor(id: string) {
  const { viewIn, change } = await import('../ready/tools')
  for (let i = 0; i < 60; i++) { const v = viewIn(document.querySelector(`.readymade[data-id="${id}"]`)); if (v?.made) { v.el.scrollIntoView({ block: 'nearest' }); change(v); return } await new Promise(r => setTimeout(r, 30)) }
}
const LANGUAGES = [['', 'Guess the language'], ['c', 'C'], ['cpp', 'C++'], ['java', 'Java'], ['python', 'Python'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['sql', 'SQL'], ['bash', 'Shell'], ['xml', 'HTML'], ['css', 'CSS'], ['json', 'JSON'], ['go', 'Go'], ['rust', 'Rust'], ['plaintext', 'Plain']]

interface Around {
  /** The document this is part of, which needn't be offered as something to link to. */
  own: string
  /** Private notes ask no website anything. */
  safe?: boolean
  addFile(b: Blob): Promise<string>
  /** The colour pair new borders start with. */
  way(): number
  /** Whether there can be spaces for the pen between paragraphs just now. */
  hand?(): boolean
  /** Pages of the document itself that can be linked to. */
  pages?(): { page: string; label: string }[]
  /** Nothing is being typed just now, such as while the pen is out. */
  busy?(): boolean
  /** Take back the last thing done, or do it again, where there is more than typing to undo. */
  undo?(forth: boolean): void
  /** One more thing that can be done with the words that are selected. */
  more?: { icon: Icon; label: string; when(): boolean; run(): void }
}

/**
 * Everything there is to do while typing: styles, things to insert, links, and
 * the small bars that come up beside the selection and in tables. A note has
 * one of these for its one editor; a note slide has one for whichever card is
 * being written in.
 */
export class Typing {
  e: Editor | null = null
  readonly float = h('div', { id: 'float', class: 'float', role: 'toolbar', 'aria-label': 'Format the selection', hidden: true })
  readonly context = h('div', { id: 'context', class: 'float', role: 'toolbar', 'aria-label': 'Table', hidden: true })
  private buttons: { el: HTMLButtonElement; on(e: Editor): boolean }[] = []
  /** Where the size is shown, one for each row of buttons. */
  private figures: HTMLButtonElement[] = []
  private counting = 0
  private dragging = false

  constructor(private o: Around) {
    this.insert = this.inserts()
    const b = (i: keyof typeof I, label: string, run: (at: HTMLElement) => void) => { const x = iconButton(i, label, () => run(x)); x.addEventListener('pointerdown', y => y.preventDefault()); return x }
    this.float.append(b('bold', 'Bold', () => this.do(c => c.toggleBold())), b('italic', 'Italic', () => this.do(c => c.toggleItalic())), b('strike', 'Strike through', () => this.do(c => c.toggleStrike())), b('code', 'Code', () => this.do(c => c.toggleCode())), b('mark', 'Highlight', this.mark), b('dye', 'Colours and textures', this.tint), b('size', 'Size', this.sizes), b('font', 'Typeface', this.faces), b('link', 'Link', () => void this.editLink()), b('hide', 'Cover, to test yourself', () => this.do(c => c.toggleHide())))
    if (o.more) { this.also = b(o.more.icon as keyof typeof I, o.more.label, () => o.more!.run()); this.float.append(this.also) }
    document.body.append(this.float, this.context)
    addEventListener('pointerdown', x => { if ((x.target as HTMLElement).closest?.('.tiptap')) this.dragging = true }, true)
    addEventListener('pointerup', () => { if (this.dragging) { this.dragging = false; setTimeout(() => this.around()) } }, true)
  }

  private also: HTMLButtonElement | null = null
  /** Change what is selected, and go on typing. The keyboard is given back at once: the editor by itself waits for the next frame, and a key pressed before that would go to the page behind. */
  do(f: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) { if (!this.e) return; this.e.view.focus(); f(this.e.chain().focus()).run() }

  /* ---------- pictures, links and formulas ---------- */

  async putPictures(list: Iterable<File | Blob>, at?: number) {
    for (const f of list) {
      if (f.type === 'application/pdf') { await this.putPdf(f as File); continue }
      if (!f.type.startsWith('image/')) { toast('Pictures and PDFs can be added here.'); continue }
      const src = await this.o.addFile(f)
      this.do(c => { if (at !== undefined) c.setTextSelection(at); return c.addPicture({ src }) })
    }
  }
  async putPdf(f: File) {
    const { keepPdf } = await import('../pages/document')
    const m = await keepPdf(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.pdf$/i, ''))
    this.do(c => c.addDocLink({ id: m.id, label: m.title, kind: 'pdf' })); tell('changed')
  }
  pickPicture = async () => { const e = this.e, l = await choose('image/*'); if (e === this.e) await this.putPictures(l) }

  /** A pasted address becomes the page's own title, once the page has been asked for it. Private notes never ask. */
  async putLink(url: string) {
    const e = this.e
    if (!e) return
    const { from } = e.state.selection
    e.chain().focus().insertContent([{ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }, { type: 'text', text: ' ' }]).run()
    // On a line of its own, it can be a card with the page's picture instead.
    const alone = e.state.selection.$from, line = alone.parent.textContent.trim() === url && alone.depth === 1 ? alone.before() : null
    if (line !== null && !this.o.safe) toast('Pasted as a link.', { label: 'Show it as a card', run: () => { const n = !e.isDestroyed && e.state.doc.nodeAt(line); if (n && n.firstChild?.marks.some(m => m.attrs.href === url)) { e.chain().focus().deleteRange({ from: line, to: line + n.nodeSize }).run(); void this.putCard(url, e) } } })
    const called = this.o.safe ? null : await native.pageTitle(url)
    if (called && !e.isDestroyed && e.state.doc.textBetween(from, Math.min(e.state.doc.content.size, from + url.length)) === url) e.view.dispatch(e.state.tr.insertText(called, from, from + url.length))
  }
  /** A web address as a card: what the page is called, what it is about, and its picture. */
  async putCard(url: string, e = this.e) {
    if (!e) return
    e.chain().focus().addWebCard({ url }).run()
    const p = this.o.safe ? null : await lookAt(url).catch(() => null), src = p?.picture ? await this.o.addFile(p.picture) : null
    if (!p || e.isDestroyed) return
    e.state.doc.descendants((n, pos) => {
      if (n.type.name !== 'webCard' || n.attrs.url !== url || n.attrs.title) return true
      e.view.dispatch(e.state.tr.setNodeMarkup(pos, undefined, { ...n.attrs, title: p.title ?? '', site: p.site ?? '', about: p.about ?? '', src }).setMeta('addToHistory', false)); return false
    })
  }
  private async askCard() { const url = await askLink(undefined); if (url) await this.putCard(url) }
  async editLink() {
    const e = this.e
    if (!e) return
    const had = e.getAttributes('link').href as string | undefined, href = await askLink(had)
    if (href === null || e.isDestroyed) return
    const c = e.chain().focus().extendMarkRange('link')
    if (!href) return void c.unsetLink().run()
    if (e.state.selection.empty && !had) return void this.putLink(href)
    c.setLink({ href }).run()
  }
  addMath(block: boolean) { const e = this.e; if (e) editMath('', block, next => { if (next && !e.isDestroyed) { if (block) e.chain().focus().insertBlockMath({ latex: next }).run(); else e.chain().focus().insertInlineMath({ latex: next }).run() } }) }
  /** A ready-made drawing where the cursor is, with its panel open for what the question gives. */
  putReady(f: { id: string; name: string }, e = this.e) {
    if (!e || e.isDestroyed) return
    const id = freshId()
    e.chain().focus().insertContent([{ type: 'ready', attrs: { id, fig: f.id, name: f.name } }]).run(); void openFor(id)
  }
  async addReady() { const e = this.e; if (!e) return; const { choose } = await import('../ready/shelf'), f = await choose(); if (f) this.putReady(f, e) }
  async addDiagram() { const e = this.e, d = e && (await editDiagram(null, document.documentElement.classList.contains('night'))); if (d && e && !e.isDestroyed) e.chain().focus().addDiagram(d).run() }

  /* ---------- things to insert ---------- */

  private readonly insert: Pick[]
  private space: Pick = { label: 'Space to write by hand', hint: 'For your pen. Grows as you fill it', icon: 'hand', words: 'handwriting draw sketch pen ink', run: (ed, r) => { ed.view.focus(); ed.chain().focus().deleteRange(r).addHand().run() } }
  /** What there is to insert where the cursor stands now. */
  private get offers() { return this.o.hand?.() ? this.insert : this.insert.filter(p => p !== this.space) }
  private inserts(): Pick[] {
    const put = (f: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => (ed: Editor, r: Range) => { ed.view.focus(); f(ed.chain().focus().deleteRange(r)).run() }
    const ask = (f: () => void) => (ed: Editor, r: Range) => { ed.view.focus(); ed.chain().focus().deleteRange(r).run(); f() }
    return [
      { label: 'Heading', hint: 'Large. Shows in Contents', icon: 'head', words: 'h1 title', run: put(c => c.setHeading({ level: 1 })) },
      { label: 'Smaller heading', icon: 'head', words: 'h2 subheading', run: put(c => c.setHeading({ level: 2 })) },
      { label: 'Checklist', hint: 'Boxes to tick', icon: 'check', words: 'todo task', run: put(c => c.toggleTaskList()) },
      { label: 'Bullets', icon: 'bullet', words: 'list unordered', run: put(c => c.toggleBulletList()) },
      { label: 'Numbered list', icon: 'number', words: 'ordered steps', run: put(c => c.toggleOrderedList()) },
      this.space,
      { label: 'Picture', hint: 'You can write on top of it', icon: 'picture', words: 'image photo', run: ask(() => void this.pickPicture()) },
      { label: 'Ready-made drawing', hint: 'K-maps, schedules, trees. Or type its name after /', icon: 'frames', words: 'kmap table figure template gate syllabus frame', run: ask(() => void this.addReady()) },
      { label: 'Diagram', hint: 'From code, such as ChatGPT’s', icon: 'graph', words: 'flowchart mermaid graph automaton tree mindmap chart draw', run: ask(() => void this.addDiagram()) },
      { label: 'Formula', hint: 'Maths on its own line', icon: 'sum', words: 'math equation latex', run: ask(() => this.addMath(true)) },
      { label: 'Formula in the sentence', icon: 'sum', words: 'math inline equation latex', run: ask(() => this.addMath(false)) },
      { label: 'Table', icon: 'table', words: 'grid rows columns', run: put(c => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true })) },
      { label: 'Code', icon: 'code', words: 'program snippet', run: put(c => c.toggleCodeBlock()) },
      { label: 'Fold-away section', hint: 'Hides an answer or a long proof', icon: 'fold', words: 'toggle details collapse', run: put(c => c.setDetails()) },
      { label: 'Quote', icon: 'quote', words: 'blockquote', run: put(c => c.toggleBlockquote()) },
      { label: 'Woven border', hint: 'Divides one part from the next', icon: 'border', words: 'divider line rule hr', run: put(c => c.addBorder({ border: 'temple', way: this.o.way() })) },
      { label: 'Link card', hint: 'A web page or video, with its picture', icon: 'link', words: 'website url youtube bookmark preview embed', run: ask(() => void this.askCard()) },
      { label: 'Link to a note or slide', hint: 'Or type [[', icon: 'notes', words: 'reference page pdf', run: put(c => c.insertContent('[[')) },
      { label: 'Web link', icon: 'link', words: 'url address', run: ask(() => void this.editLink()) },
      { label: 'Today’s date', icon: 'date', words: 'time now', run: put(c => c.insertContent(new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' ')) },
    ]
  }
  findInsert = async (q: string): Promise<Pick[]> => {
    const s = q.toLowerCase()
    // After a space it has to answer to every word, or a sentence with a slash in it would open the list.
    if (/^\s|\s$/.test(s)) return []
    const long = /\s/.test(s), own = this.offers.filter(p => (long ? p.label.toLowerCase().startsWith(s) : !s || `${p.label} ${p.words ?? ''}`.toLowerCase().split(/\s+/).some(x => x.startsWith(s)) || p.label.toLowerCase().includes(s)))
    if (s.length < 2) return own
    // Every ready-made drawing answers to its name here as well.
    const { named, find } = await import('../ready/shelf')
    return [...own, ...(long ? named(s) : find(s, 9)).map((f): Pick => ({ label: f.name, hint: 'Ready-made drawing', icon: 'frames', run: (ed, r) => { ed.chain().focus().deleteRange(r).run(); this.putReady(f, ed) } }))]
  }

  /** "[[flip 16" finds "Flipflop Conversion" and links to its slide 16. Within a PDF, "[[16" is its own slide 16. */
  findDocs = async (q: string): Promise<Pick[]> => {
    const { own, safe } = this.o, page = q.match(/(?:^|\s)(\d{1,4})$/)?.[1], want = (page ? q.slice(0, -page.length) : q).trim().toLowerCase()
    const here = (this.o.pages?.() ?? []).filter(p => (page && !want ? p.label.match(/\d+/)?.[0].startsWith(page) : !q.trim())).slice(0, 6).map((p): Pick => ({ label: p.label, hint: 'In this PDF', icon: 'page', run: (ed, r) => void ed.chain().focus().deleteRange(r).addDocLink({ id: own, page: p.page, label: p.label, kind: 'pdf' }).run() }))
    if (page && !want && here.length) return here
    const all = [...(safe ? await safeNotes() : []), ...(await everything())].filter(m => m.id !== own && m.kind !== 'web' && (m.title || m.peek))
    const hit = (list: Meta[], s: string) => list.filter(m => (m.title || m.peek || '').toLowerCase().includes(s))
    const found = hit(all, want).slice(0, 8), exact = page ? hit(all, q.trim().toLowerCase()).slice(0, 4) : []
    const one = (m: Meta, p?: string): Pick => {
      const label = (m.title || m.peek!.split('\n')[0].slice(0, 50)) + (p ? `, ${m.view === 'slides' ? 'slide' : 'page'} ${p}` : '')
      return { label, hint: m.kind === 'pdf' ? (p ? undefined : 'PDF. Add a number for one page') : m.kind === 'book' ? 'Notebook' : 'Note', icon: m.kind === 'pdf' ? 'page' : m.kind === 'book' ? 'library' : 'notes', run: (ed, r) => void ed.chain().focus().deleteRange(r).addDocLink({ id: m.id, page: p, label, kind: m.kind }).run() }
    }
    return [...here, ...exact.map(m => one(m)), ...found.map(m => one(m, page && m.kind !== 'note' && +page <= (m.pages ?? 0) ? page : undefined))]
  }

  /* ---------- buttons ---------- */

  tool(i: keyof typeof I, label: string, on: (e: Editor) => boolean, run: (at: HTMLElement) => void, key?: string) {
    const b = iconButton(i, label, () => run(b), key)
    b.addEventListener('pointerdown', x => x.preventDefault())
    this.buttons.push({ el: b, on }); return b
  }
  mark = (at: HTMLElement) => colours(at, PIGMENTS, this.e?.getAttributes('highlight').color, c => this.do(x => (c ? x.setHighlight({ color: c }) : x.unsetHighlight())), 'No highlight')
  /** Colours and textures for the selected words, or for what is typed next. */
  tint = (at: HTMLElement) => {
    const { e } = this
    if (!e) return
    const now = () => e.getAttributes('textStyle') as { color?: string; finish?: string; fontFamily?: string }, { from, to, empty, $from } = e.state.selection, set = (a: Record<string, unknown>) => this.do(c => c.setMark('textStyle', a).removeEmptyTextStyle())
    dyes(at, {
      text: (empty ? $from.parent.textContent : e.state.doc.textBetween(from, to, ' ')).slice(0, 200), dark: isDarkUnder(e.view.dom), on: e.view.dom.closest('.card'),
      now: () => { const n = now(); return { ink: hexOf(n.color) ?? undefined, finish: n.finish ?? undefined, font: n.fontFamily ?? e.view.dom.closest<HTMLElement>('.card')?.style.fontFamily } },
      set: l => set({ color: l.ink ?? null, finish: l.finish ?? null }),
    })
  }
  styles = (at: HTMLElement) => {
    const { e } = this
    if (!e) return
    menu(at, [...([['Text', 0], ['Heading', 1], ['Smaller heading', 2], ['Smallest heading', 3]] as const).map(([label, l]): Choice => ({ label, checked: l ? e.isActive('heading', { level: l }) : e.isActive('paragraph'), run: () => this.do(c => (l ? c.toggleHeading({ level: l }) : c.setParagraph())) })), '-',
      { label: 'Quote', icon: 'quote', run: () => this.do(c => c.toggleBlockquote()) }, { label: 'Code', icon: 'code', run: () => this.do(c => c.toggleCodeBlock()) },
      { label: 'Raised, as in x²', icon: 'plus', run: () => this.do(c => c.toggleSuperscript()) }, { label: 'Lowered, as in Q₀', icon: 'minus', run: () => this.do(c => c.toggleSubscript()) }, '-',
      { label: 'Plain again', hint: 'Takes off sizes, colours and the rest', icon: 'clear', run: () => this.do(c => c.unsetAllMarks()) }])
  }

  /** How large the writing is where the cursor stands, whoever has decided that. */
  private sizeNow(): number {
    const { e } = this, set = e?.getAttributes('textStyle').fontSize as string | undefined
    if (!e) return 16
    if (set && /px$/.test(set)) return Math.round(parseFloat(set))
    const { node } = e.view.domAtPos(e.state.selection.from), el = node instanceof HTMLElement ? node : node.parentElement
    return Math.round(parseFloat(getComputedStyle(el ?? e.view.dom).fontSize)) || 16
  }
  resize = (v: number) => this.do(c => c.setFontSize(`${Math.max(6, Math.min(200, v))}px`))
  /** The next size up or down. */
  private step(d: 1 | -1) { const now = this.sizeNow(), v = d > 0 ? SIZES.find(x => x > now) ?? now + 16 : SIZES.findLast(x => x < now) ?? now - 1; this.resize(v) }
  sizes = (at: HTMLElement) => { const now = this.sizeNow(), usual: Choice = { label: 'The usual size', checked: !this.e?.getAttributes('textStyle').fontSize, run: () => this.do(c => c.unsetFontSize()) }; menu(at, [usual, '-', ...SIZES.map((v): Choice => ({ label: String(v), checked: v === now, run: () => this.resize(v) }))]) }
  private sizer(): HTMLElement {
    const hold = <T extends HTMLElement>(x: T) => { x.addEventListener('pointerdown', y => y.preventDefault()); return x }, figure = hold(h('button', { type: 'button', class: 'figure', title: 'Size of the writing', 'aria-label': 'Size of the writing', 'aria-haspopup': 'menu', onclick: () => this.sizes(figure) }, '16'))
    this.figures.push(figure)
    return h('div', { class: 'group sizer' }, hold(iconButton('minus', 'Smaller', () => this.step(-1))), figure, hold(iconButton('plus', 'Larger', () => this.step(1))))
  }

  private place = (at: HTMLElement) => {
    const { e } = this
    if (!e) return
    const item = e.isActive('taskItem') ? 'taskItem' : e.isActive('listItem') ? 'listItem' : null, side = (v: 'left' | 'center' | 'right', label: string, icon: Icon, key: string): Choice => ({ label, icon, key, checked: v === 'left' ? !e.isActive({ textAlign: 'center' }) && !e.isActive({ textAlign: 'right' }) : e.isActive({ textAlign: v }), run: () => this.do(c => (v === 'left' ? c.unsetTextAlign() : c.setTextAlign(v))) })
    menu(at, [side('left', 'To the left', 'left', '⇧⌘L'), side('center', 'In the middle', 'centre', '⇧⌘E'), side('right', 'To the right', 'right', '⇧⌘R'),
      ...(item ? ['-' as const, { label: 'Further in', icon: 'inward', key: '⇥', run: () => this.do(c => c.sinkListItem(item)) } as Choice, { label: 'Further out', icon: 'outward', key: '⇧⇥', run: () => this.do(c => c.liftListItem(item)) } as Choice] : [])])
  }
  /** Typefaces for the selected words, or for what is typed next. */
  faces = (at: HTMLElement) => {
    faceMenu(at, this.e?.getAttributes('textStyle').fontFamily ?? undefined, css => this.do(c => (css ? c.setFontFamily(css) : c.unsetFontFamily())))
  }
  insertMenu = (at: HTMLElement) => { const { e } = this, s = e?.state.selection; if (e && s) menu(at, this.offers.map(p => ({ label: p.label, hint: p.hint, icon: p.icon, run: () => p.run(e, { from: s.from, to: s.from }, '') }))) }

  /** The usual row of buttons, in groups. It is the same wherever there is typing, and takes a second line where there isn't room for one. */
  row(): HTMLElement[] {
    const g = (...k: Node[]) => h('div', { class: 'group' }, ...k)
    return [
      g(this.tool('head', 'Text style', e => e.isActive('heading'), this.styles), this.tool('font', 'Typeface', e => !!e.getAttributes('textStyle').fontFamily, this.faces)), this.sizer(),
      g(this.tool('bold', 'Bold', e => e.isActive('bold'), () => this.do(c => c.toggleBold()), '⌘B'), this.tool('italic', 'Italic', e => e.isActive('italic'), () => this.do(c => c.toggleItalic()), '⌘I'), this.tool('under', 'Underline', e => e.isActive('underline'), () => this.do(c => c.toggleUnderline()), '⌘U'), this.tool('strike', 'Strike through', e => e.isActive('strike'), () => this.do(c => c.toggleStrike()), '⇧⌘S'),
        this.tool('dye', 'Colours and textures', e => !!e.getAttributes('textStyle').color || !!e.getAttributes('textStyle').finish, this.tint), this.tool('mark', 'Highlight', e => e.isActive('highlight'), this.mark)),
      g(this.tool('bullet', 'Bullets', e => e.isActive('bulletList'), () => this.do(c => c.toggleBulletList())), this.tool('number', 'Numbered list', e => e.isActive('orderedList'), () => this.do(c => c.toggleOrderedList())), this.tool('check', 'Checklist', e => e.isActive('taskList'), () => this.do(c => c.toggleTaskList())), this.tool('left', 'To which side, and how far in', e => e.isActive({ textAlign: 'center' }) || e.isActive({ textAlign: 'right' }), this.place)),
      g(this.tool('link', 'Link', e => e.isActive('link'), () => void this.editLink(), '⌘K'), this.tool('picture', 'Picture', () => false, () => void this.pickPicture()), this.tool('sum', 'Formula', () => false, () => this.addMath(true)), this.tool('table', 'Table', e => e.isActive('table'), () => this.do(c => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))), this.tool('hide', 'Cover these words, to test yourself', e => e.isActive('hide'), () => { if (this.e?.state.selection.empty) toast('Select the words to cover first.'); else this.do(c => c.toggleHide()) }, '⇧⌘H'), this.tool('plus', 'Insert anything', () => false, this.insertMenu, '/')),
      g(this.tool('undo', 'Undo', () => false, () => (this.o.undo ? this.o.undo(false) : this.do(c => c.undo())), '⌘Z'), this.tool('redo', 'Redo', () => false, () => (this.o.undo ? this.o.undo(true) : this.do(c => c.redo())), '⇧⌘Z')),
    ]
  }
  /** A row that is gone for good, so nothing need be kept up in it. */
  forget(row: HTMLElement) { this.buttons = this.buttons.filter(b => !row.contains(b.el)); this.figures = this.figures.filter(f => !row.contains(f)) }
  bar() {
    for (const b of this.buttons) b.el.setAttribute('aria-pressed', String(!!this.e && b.on(this.e)))
    // Asking how large the writing is makes the page lay itself out, so once a frame is enough.
    if (this.figures.length && !this.counting) this.counting = requestAnimationFrame(() => { this.counting = 0; if (!this.e || this.e.isDestroyed) return; const v = String(this.sizeNow()); for (const f of this.figures) if (f.textContent !== v) f.textContent = v })
  }

  /* ---------- beside the selection, and in tables ---------- */

  rest() { this.float.hidden = this.context.hidden = true; delete this.context.dataset.kind }
  around() {
    const { e, float: f, context: c } = this
    if (!e || e.isDestroyed) return this.rest()
    const s = e.state.selection, free = e.isEditable && !this.o.busy?.(), words = free && !s.empty && s.$from.parent.isTextblock && !e.isActive('codeBlock') && document.hasFocus() && e.isFocused
    f.hidden = !words || this.dragging
    if (this.also) this.also.hidden = !this.o.more!.when()
    if (!f.hidden) {
      const a = e.view.coordsAtPos(s.from), b = e.view.coordsAtPos(s.to), r = f.getBoundingClientRect(), y = Math.min(a.top, b.top) - r.height - 10
      f.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, (a.left + (b.top > a.bottom ? e.view.dom.getBoundingClientRect().right : b.right)) / 2 - r.width / 2))}px`
      // Never over the bars at the top, which may reach further down here than there.
      const bars = [...document.querySelectorAll<HTMLElement>('body > header, #notebar:not([hidden])')].map(x => x.getBoundingClientRect().bottom)
      f.style.top = `${y > Math.max(54, ...bars) + 6 ? y : Math.max(a.bottom, b.bottom) + 10}px`
    }
    const kind = free ? (e.isActive('table') ? 'table' : e.isActive('codeBlock') ? 'code' : '') : ''
    if (c.dataset.kind !== kind) {
      c.dataset.kind = kind; c.hidden = !kind
      const b = (label: string, run: () => void) => h('button', { type: 'button', onpointerdown: (x: Event) => x.preventDefault(), onclick: run }, label), go = (f2: Parameters<Typing['do']>[0]) => () => this.do(f2)
      if (kind === 'table') c.replaceChildren(b('Add row', go(x => x.addRowAfter())), b('Add column', go(x => x.addColumnAfter())), b('Heading row', go(x => x.toggleHeaderRow())), b('Merge or split', go(x => x.mergeOrSplit())), b('Delete row', go(x => x.deleteRow())), b('Delete column', go(x => x.deleteColumn())), b('Delete table', go(x => x.deleteTable())))
      if (kind === 'code') {
        const pick = h('select', { 'aria-label': 'Language' }, ...LANGUAGES.map(([v, t]) => new Option(t, v)))
        pick.onchange = () => this.do(x => x.updateAttributes('codeBlock', { language: pick.value || null }))
        c.replaceChildren(pick, b('Copy', () => { void navigator.clipboard.writeText(this.e!.state.selection.$from.parent.textContent); toast('Copied.') }), b('Leave the box', go(x => x.exitCode())))
      }
    }
    if (kind === 'code') (c.firstElementChild as HTMLSelectElement).value = e.getAttributes('codeBlock').language ?? ''
  }
}

/** Every typeface, shown as itself, under what it is good for. The Mac's own come after, if they are asked for. */
export function faceMenu(at: HTMLElement | { x: number; y: number }, now: string | undefined, set: (css: string | null) => void) {
  const box = h('div', { class: 'faces' }), had = faceName(now), m = menu(at, [box])
  const one = (css: string | null, label: string, on: boolean, about = '', size = 17, te?: string) => h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': on, class: on ? 'on' : undefined, style: css ? `font-family:${css.replaceAll('"', "'")};font-size:${size}px` : undefined, onclick: () => { m.close(); set(css) } }, label, te ? ` ${te}` : null, about ? h('small', {}, about) : null)
  let group = ''
  box.append(one(null, usual, !now))
  for (const f of FACES) { if (f.group !== group) box.append(h('h4', {}, (group = f.group))); box.append(one(f.css, f.name, f === had, f.about, f.size, f.te)) }
  // Every other typeface on this Mac, once it is allowed to look.
  const ask = (globalThis as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts
  if (!ask) return
  const more = h('button', { type: 'button', onclick: async () => {
    const all = [...new Set((await ask().catch(() => [])).map(f => f.family))].filter(n => !/^[.]/.test(n) && !FACES.some(f => f.name === n)).sort((a, b) => a.localeCompare(b))
    if (!all.length) return more.replaceWith(h('p', { class: 'none' }, 'The Mac didn’t say which others it has.'))
    more.replaceWith(h('h4', {}, 'On this Mac'), ...all.map(n => one(faceOf(n), n, !had && faceName(now) === undefined && now?.startsWith(`"${n}"`) === true)))
  } }, 'More, from this Mac…')
  box.append(h('hr'), more)
  box.querySelector('.on')?.scrollIntoView({ block: 'center' })
}
