import { I, type Icon } from '../app/icons'
import { colours, dyes, faceMenu } from '../app/typing'
import { h, iconButton, menu, type Choice } from '../app/ui'
import { blobOf } from '../export/compose'
import type { Desk } from './desk'
import { addCard, cardOf, EMPTY, folded, HUES, MARKS, nodesOf, SLIDE, TEXT, treeOf, type Board, type Look, type Spot, type Way } from './graph'
import { drawingIn, titleOf } from './keep'
import { boxed, framed, seat, shows } from './onpage'
import { sections } from './paste'
import { hueOf } from './slide'
import { TEMPLATES, type Seed } from './starts'

const HUE_NAMES = ['Indigo', 'Rani', 'Leaf', 'Kesari', 'Teal', 'Jamun', 'Madder', 'Turmeric']
const LOOKS: [Look, string, Icon][] = [['line', 'Plain line', 'minus'], ['arrow', 'Arrow', 'arrow'], ['both', 'Arrow both ways', 'both'], ['dash', 'Dashed', 'dash']]
const WAYS: [Way, string, string][] = [['auto', 'However suits it', 'Looks at how the notes are joined'], ['columns', 'In columns', 'Reads from top to bottom'], ['right', 'Branching to the right', 'Like a tree on its side'], ['down', 'Branching down', 'Like a family tree'], ['middle', 'From the middle', 'A mind map']]

/** How large a whole note's writing can be, beside the usual. */
const SIZES: [number, string][] = [[0.8, 'Small'], [1, 'Usual'], [1.35, 'Large'], [1.8, 'Larger'], [2.6, 'Largest']]

/** What the reader can open from the bar, once it has it. */
export interface Rooms { ready(): void; recall(): void; wall(): void; make(): void; alone(on: boolean): void; isAlone(): boolean; zoom(k: number | 'fit' | 'all'): void; zoomed(): string; pager(): string; close(): void }

/**
 * The bar over the notes, the small one over whatever is picked, the numbers
 * on the slide, and the thread between a note and its place there.
 */
export class DeskBar {
  readonly el = h('div', { id: 'notebar', role: 'toolbar', 'aria-label': 'Notes', hidden: true })
  readonly card = h('div', { id: 'cardbar', class: 'float', role: 'toolbar', 'aria-label': 'This note', hidden: true })
  private thread = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  private usual = h('div', { class: 'row' })
  private writing = h('div', { class: 'row write' })
  private note!: HTMLButtonElement; private snipper!: HTMLButtonElement; private recaller!: HTMLButtonElement; private tidier!: HTMLButtonElement; private small!: HTMLButtonElement; private listed!: HTMLButtonElement; private percent = h('button', { type: 'button', class: 'percent', title: 'Fit the width' })
  /** Whether numbers are shown on the slide. */
  numbers = true
  private lit: string | null = null

  constructor(private d: Desk, private rooms: Rooms) {
    this.thread.id = 'thread'
    document.body.append(this.el, this.card, this.thread)
    this.d.ontidy = key => { const p = this.d.r.doc.page(key), pane = document.getElementById('beside')!; if (this.d.r.paired() && p.w * this.d.r.zoomOf(key) > pane.clientWidth) this.rooms.zoom('all') }
    this.build(); this.d.onlook = () => this.look(); this.d.onnotes = () => this.pins()
    this.d.menuFor = (key, id, line, at) => (id ? this.cardMenu(key, id) : line ? this.lineMenu() : this.boardMenu(key, at))
    this.d.onkey = e => { if (e.key === ' ' && this.d.chosen.length === 1) { this.large(this.d.at!, this.d.chosen[0].id); return true } if (e.key.toLowerCase() === 'l' && (!this.d.at || !this.d.setting(this.d.at) || this.d.chosen.length > 0) && !e.metaKey && !e.ctrlKey && !e.altKey) { this.d.tidy(); return true } return false }
    addEventListener('scroll', () => this.place(), { capture: true, passive: true }); addEventListener('resize', () => this.place())
    // While the keys are doing the work, the bar would only cover the note above. The mouse brings it back.
    addEventListener('keydown', e => { if (!/^(Shift|Meta|Control|Alt)$/.test(e.key)) this.card.classList.add('hushed') }, true)
    addEventListener('pointermove', e => { if (e.movementX || e.movementY || e.pointerType !== 'mouse') this.card.classList.remove('hushed') }, { capture: true, passive: true })
    // Pointing at a note shows which part of the slide it is about, and the other way round.
    document.addEventListener('pointerover', e => { const t = e.target as Element, id = t.closest?.<HTMLElement>('.card')?.dataset.card ?? t.closest?.<HTMLElement>('[data-pin]')?.dataset.pin?.split(' ')[0] ?? null; if (id !== this.lit) { this.lit = id; this.threads() } })
  }
  private get w() { return this.d.r.w }

  /* ---------- the bar over the notes ---------- */

  private build() {
    const b = (i: Icon, label: string, run: (at: HTMLElement) => void, key?: string) => { const x = iconButton(i, label, () => { run(x) }, key); return x }
    const note = (this.note = h('button', { type: 'button', class: 'act', title: 'New note, to move about and join to others  N', html: I.plus, onclick: () => this.d.add('free', this.d.target(), null) })); note.append('Note')
    this.small = b('small', 'Shrink every note to its title', () => this.shrinkAll())
    this.listed = b('list', 'Read them as a list', () => this.d.setList(!this.d.list))
    this.percent.onclick = () => this.rooms.zoom('fit')
    this.snipper = b('snip', 'Cut out part of the slide as a note', () => this.snip(), 'S'); this.tidier = b('tidy', 'Arrange the notes', at => this.arrangeMenu(at), 'L'); this.recaller = b('recall', 'Recall: see the slide, say what you know, then check', () => this.rooms.recall())
    this.usual.append(note, b('frames', 'Ready-made drawings: K-maps, tables, trees', () => this.rooms.ready(), 'K'), this.snipper, this.tidier, this.small, this.listed, this.recaller, b('wall', 'All notes in this document', () => this.rooms.wall()),
      h('span', { class: 'gap' }), h('span', { class: 'well' }, b('minus', 'Smaller', () => this.rooms.zoom(1 / 1.2)), this.percent, b('plus', 'Bigger', () => this.rooms.zoom(1.2))), b('fit', 'See the whole note slide', () => this.rooms.zoom('all')), b('more', 'More', at => this.more(at)), b('close', 'Close the notes', () => this.rooms.close(), 'B'))
    const fin = h('button', { type: 'button', class: 'act', onclick: () => { const { at } = this.d; if (this.d.editing) this.d.editing.pen = false; this.d.done(); if (at) this.d.pick(at, this.d.chosen.map(c => c.id)) } }, 'Done')
    this.writing.append(...this.d.typing.row(), h('span', { class: 'gap' }), fin); this.writing.hidden = true
    this.el.append(this.usual, this.writing)
  }
  private shrinkAll() { const key = this.d.target(), l = nodesOf(this.d.boardOf(key)), all = l.length > 0 && l.every(c => c.min); this.d.shrink(!all, undefined, key) }
  private arrangeMenu(at: HTMLElement | { x: number; y: number }) { const key = this.d.target(); menu(at, [{ title: 'Arrange the notes' }, ...WAYS.map(([w, label, hint]): Choice => ({ label, hint, run: () => this.d.tidy(w, key) })), '-', { label: 'Trim the empty space', hint: 'Back to the size the notes need', run: () => this.d.widenSlide(undefined, key) }]) }
  private more(at: HTMLElement) {
    const { d, rooms } = this, key = d.target(), many = d.notesOf(d.r.slide()).length > 1
    if (d.setting(key)) return menu(at, [
      { label: 'Start from a layout…', hint: 'Comparison, steps, question and answer', icon: 'graph', run: () => this.startMenu(at, key) }, { label: 'More space below', hint: 'Makes the page longer', icon: 'plus', run: () => d.widenSlide({ b: (d.boardOf(key).more?.b ?? 0) + 240 }, key) }, '-',
      { label: 'Copy what is typed as text', hint: 'To paste into ChatGPT, tables and formulas too', icon: 'copy', run: () => void this.copyText() }, { label: 'Copy the page as a picture', hint: 'With your handwriting on it', icon: 'picture', run: () => void this.copySlide() }, { label: 'Make a PDF', hint: 'Choose the pages', icon: 'make', run: () => rooms.make() }, '-',
      { label: 'Notes on a white slide beside it', hint: 'They stay with this page  B', icon: 'beside', run: () => d.r.pair(true) },
    ])
    menu(at, [
      { label: 'Start from a layout…', hint: 'Comparison, steps, question and answer', icon: 'graph', run: () => this.startMenu(at, key) }, { label: 'Another note slide', hint: 'A second white slide for this one', icon: 'plus', run: () => void d.another() }, '-',
      { label: 'Copy the notes as text', hint: 'To paste into ChatGPT, tables and formulas too', icon: 'copy', run: () => void this.copyText() }, { label: 'Copy the slide as a picture', hint: 'With your ink on it', icon: 'picture', run: () => void this.copySlide() }, { label: 'Make a PDF', hint: 'Choose the slides, and how the notes go with them', icon: 'make', run: () => rooms.make() }, '-',
      { label: rooms.isAlone() ? 'Show the slide beside them' : 'Only the notes', icon: 'beside', run: () => rooms.alone(!rooms.isAlone()) }, { label: 'Numbers on the slide', hint: 'Where each note belongs', icon: 'pin', checked: this.numbers, run: () => { this.numbers = !this.numbers; this.pins() } },
      ...(d.r.doc.hasNotes(key) ? ['-' as const, { label: many ? 'Take this note slide away' : 'Take the note slide away', hint: 'Undo brings it back', icon: 'trash', danger: true, run: () => d.dropSlide(key) } as Choice] : []),
    ])
  }
  /** Bring the bars in line with what is picked and written in. */
  look() {
    const { d } = this, key = d.target(), b = d.boardOf(key), nodes = nodesOf(b), all = nodes.length > 0 && nodes.every(c => c.min), typing = !!d.editing, page = !!d.setting(key), word = page ? 'Text' : 'Note'
    this.usual.hidden = typing; this.writing.hidden = !typing
    // On a page of paper there is no slide to cut from, and it is read as it lies.
    if (this.note.lastChild!.textContent !== word) { this.note.lastChild!.textContent = word; this.note.title = page ? 'Type on this page  N' : 'New note, to move about and join to others  N'; this.tidier.title = page ? 'Arrange what is typed' : 'Arrange the notes  L'; this.tidier.setAttribute('aria-label', page ? 'Arrange what is typed' : 'Arrange the notes'); this.snipper.hidden = this.listed.hidden = page }
    this.tidier.disabled = page && !b.cards.length; this.recaller.hidden = page && !d.r.doc.slides().some(k => d.r.doc.boardsOf(k).length)
    const say = (x: HTMLButtonElement, i: Icon, label: string) => { if (x.title !== label) { x.innerHTML = I[i]; x.title = label; x.setAttribute('aria-label', label) } }
    say(this.small, all ? 'big' : 'small', all ? 'Open every note' : 'Shrink every note to its title'); this.small.disabled = !nodes.length
    say(this.listed, d.list ? 'graph' : 'list', d.list ? 'See them as a map' : 'Read them as a list')
    this.percent.textContent = this.rooms.zoomed()
    this.cardbar(); this.place(); this.threads()
  }

  /* ---------- the bar over what is picked ---------- */

  private shown = ''
  private cardbar() {
    const { d } = this, picked = d.chosen, line = d.chosenLine, white = !!d.at && !d.setting(d.at), tree = d.at ? treeOf(d.boardOf(d.at)) : null, plain = !!tree && picked.every(c => !boxed(tree, c, white)), free = !!tree && picked.every(c => !framed(tree, c)), what = d.editing ? '' : line ? `line ${line.look ?? ''}` : picked.length ? `${picked.length === 1 ? 'one' : 'many'} ${picked.every(c => c.min)} ${picked.map(c => c.mark ?? '').join()} ${picked[0].done ?? ''} ${white} ${plain} ${free} ${picked.length === 1 && drawingIn(picked[0]) ? JSON.stringify(drawingIn(picked[0])!.attrs) : ''}` : ''
    this.card.hidden = !what
    if (what === this.shown) return
    this.shown = what
    if (!what) return
    const b = (i: Icon, label: string, run: (at: HTMLElement) => void, key?: string, on?: boolean) => { const x = iconButton(i, label, () => run(x), key); if (on !== undefined) x.setAttribute('aria-pressed', String(on)); return x }
    if (line) {
      this.card.replaceChildren(b('pen', 'Write on the line', () => d.wordsOn(d.at!, line.id), '↵'), ...LOOKS.map(([l, label, i]) => b(i, label, () => d.look(l), undefined, (line.look ?? 'line') === l)), b('redo', 'Turn it round', () => d.setLine({ a: line.b, b: line.a })), b('trash', 'Take the line away', () => d.cut(), '⌫'))
      return
    }
    if (picked.length === 1 && !picked[0].min && drawingIn(picked[0])) return this.drawn(picked[0].id, b)
    const id = picked.at(-1)!.id, mark = picked.every(c => c.mark === picked[0].mark) ? picked[0].mark : undefined, doubt = mark === 'doubt'
    this.card.replaceChildren(
      ...(picked.length === 1 ? [b('pen', 'Write in it', () => d.edit(d.at!, id, 'end'), '↵')] : []),
      b('tag', 'Mark as…', at => this.markMenu(at), '1 to 6', !!mark), ...(plain ? [] : [b('mark', 'Colour of the note', at => this.hueMenu(at))]), b('dye', 'Colours and textures', at => this.inkMenu(at)), b('size', 'How large', at => this.sizeMenu(at)), b('font', 'Typeface', at => this.faceMenu(at)),
      ...(free ? [b('box', plain ? 'Put a box round it' : white ? 'Only the words, with no card' : 'Take the box away', () => this.boxUp(), undefined, !plain)] : []),
      ...(doubt ? [b('check', picked[0].done ? 'Not cleared up after all' : 'This doubt is cleared up', () => d.set({ done: picked[0].done ? undefined : true }), undefined, !!picked[0].done)] : []),
      ...(picked.length === 1 ? [b('child', 'Add a branch', () => d.add('under', d.at!, id), '⇥'), b('join', 'Join to something', () => d.startJoining(id), 'J')] : []),
      b(picked.every(c => c.min) ? 'big' : 'small', picked.every(c => c.min) ? 'Open' : 'Shrink to its title', () => d.shrink(!picked.every(c => c.min), picked.map(c => c.id), d.at!), 'M'),
      ...(picked.length === 1 ? [b('widen', 'Open it large', () => this.large(d.at!, id), 'Space')] : []),
      ...(white ? [b('text', picked.length > 1 ? 'Put them on the page, as text' : 'Put it on the page, as text', () => void d.flow.take(d.at!, new Set(d.chosen.map(c => c.id))))] : []),
      b('trash', 'Delete', () => d.erase(), '⌫'), b('more', 'More', at => menu(at, this.cardMenu(d.at!, id))))
  }
  /** What there is to do with a ready-made drawing that has a card to itself. */
  private drawn(id: string, b: (i: Icon, label: string, run: (at: HTMLElement) => void, key?: string, on?: boolean) => HTMLButtonElement) {
    const { d } = this, key = d.at!, was = this.shown
    void import('../ready/tools').then(t => {
      const v = t.viewIn(d.view({ key, id })?.el)
      if (this.shown !== was || !v?.made) return
      const say = (i: Icon, label: string, title: string, run: () => void) => { const x = h('button', { type: 'button', class: 'wordy', title, html: I[i], onclick: run }); x.append(label); return x }
      this.card.replaceChildren(
        ...(v.figure?.asks?.length ? [say('tune', 'Change', 'Put in what the question gives  ↵', () => t.change(v))] : []), ...(v.figure?.answers ? [say(v.made.open ? 'hide' : 'eye', v.made.open ? 'Hide the answer' : 'Answer', v.made.open ? 'Take the answer out again' : 'See what it comes to', () => t.answer(v))] : []),
        b('minus', 'Smaller', () => v.grow(1 / 1.15)), b('plus', 'Larger', () => v.grow(1.15)), b('tag', 'Mark as…', at => this.markMenu(at), '1 to 6', !!d.chosen[0]?.mark), b('join', 'Join to something', () => d.startJoining(id), 'J'), b('copy', 'Another like it', () => v.place.twin()), ...(d.setting(key) ? [] : [b('text', 'Put it into the text of the slide', () => void d.flow.take(key, new Set([id])))]),
        b('trash', 'Delete', () => d.erase(), '⌫'), b('more', 'More', at => menu(at, [...t.more(v).filter(m => m === '-' || !/^(Larger|Smaller|Another like it|Take it away)$/.test(m.label)), '-', ...this.cardMenu(key, id)])))
      this.place()
    })
  }
  private markMenu(at: HTMLElement | { x: number; y: number }) { const now = this.d.chosen[0]?.mark; menu(at, [...MARKS.map((m, i): Choice => ({ label: m.name, hint: `${m.te}. ${m.hint}`, key: String(i + 1), checked: now === m.id, run: () => this.d.mark(m.id) })), ...(now ? ['-' as const, { label: 'No mark', key: '0', run: () => this.d.set({ mark: undefined, done: undefined }) } as Choice] : [])]) }
  private hueMenu(at: HTMLElement) { colours(at, HUES.map((c, i) => [HUE_NAMES[i], c] as const), this.d.chosen[0]?.hue === undefined ? undefined : HUES[this.d.chosen[0].hue], c => this.d.set({ hue: c ? HUES.indexOf(c) : undefined }), 'The colour of its branch', false) }
  /** The colour of the writing, and what it is made of. */
  private inkMenu(at: HTMLElement | { x: number; y: number }) { const one = () => this.d.chosen[0]; dyes(at, { text: one() ? titleOf(one()) : '', dark: !!this.d.setting(this.d.at!)?.dark, on: one() && this.d.view({ key: this.d.at!, id: one().id })?.el, now: () => ({ ink: one()?.ink, finish: one()?.finish, font: one()?.font }), set: l => this.d.set({ ink: l.ink, finish: l.finish }) }) }
  private sizeMenu(at: HTMLElement | { x: number; y: number }) { const now = this.d.chosen[0]?.size ?? 1; menu(at, SIZES.map(([v, label]): Choice => ({ label, checked: Math.abs(now - v) < 0.05, run: () => this.d.resize(v) }))) }
  /** On paper, words are given a box; on a white slide, a note's card is taken away, or put back. */
  private boxUp() { const { d } = this, white = !!d.at && !d.setting(d.at), t = treeOf(d.boardOf(d.at!)), all = d.chosen.every(c => boxed(t, c, white)); d.set({ box: white ? (all ? false : undefined) : all ? undefined : true }) }
  private faceMenu(at: HTMLElement | { x: number; y: number }) { faceMenu(at, this.d.chosen[0]?.font, css => this.d.set({ font: css ?? undefined })) }

  /** The card that the large bar went out of the way of. */
  private shy = ''
  /**
   * Over pages the large bar floats, near the top of the window. Where it would
   * cover what is being written or what is picked, it goes to the foot instead,
   * and stays there until that is done with.
   */
  private dodge() {
    const { d, el } = this, at = d.editing ?? (d.at && d.chosen.length === 1 ? { key: d.at, id: d.chosen[0].id } : null), r = at && !el.hidden && !d.r.paired() ? (at.id === TEXT ? d.flow.cursor(at.key) : d.view(at)?.el.getBoundingClientRect()) : null, b = el.getBoundingClientRect(), tray = this.w.bar.place, foot = (tray?.edge === 'bottom' ? tray.deep : 0) + 12
    // Something that reaches down there as well is better covered where it begins.
    const fits = !!r && r.bottom < innerHeight - foot - b.height - 6, over = fits && r.top < 60 + b.height && r.bottom > 54 && r.left < b.right && r.right > b.left
    this.shy = at && fits && (over || this.shy === at.id) ? at.id : ''
    el.style.top = this.shy ? 'auto' : ''; el.style.bottom = this.shy ? `${foot}px` : ''
  }
  /** Put the small bar over what is picked, and out of the way of the edges. */
  place() {
    const { d, card } = this, s = d.at ? d.slides.get(d.at) : undefined
    this.drawThread(); this.dodge()
    if (card.hidden || !s) return
    let r: DOMRect | null = null
    if (d.chosenLine) r = s.board.querySelector(`[data-line="${d.chosenLine.id}"] .ink`)?.getBoundingClientRect() ?? null
    else for (const c of d.chosen) { const x = s.cards.get(c.id)?.el.getBoundingClientRect(); if (x?.width) r = r ? new DOMRect(Math.min(r.x, x.x), Math.min(r.y, x.y), Math.max(r.right, x.right) - Math.min(r.x, x.x), Math.max(r.bottom, x.bottom) - Math.min(r.y, x.y)) : x }
    if (!r) return void (card.style.visibility = 'hidden')
    const b = card.getBoundingClientRect(), side = d.r.paired() ? document.getElementById('beside')!.getBoundingClientRect() : null, pane = side && !s.on ? side : new DOMRect(0, 46, side ? side.left : innerWidth, innerHeight - 46), above = r.top - b.height - 12
    card.style.visibility = r.bottom < pane.top || r.top > pane.bottom ? 'hidden' : ''
    // A narrow side can't hold all of it. Then it reaches over the other, rather than out of the window.
    card.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, Math.max(pane.left + 8, Math.min(pane.right - b.width - 8, r.left + r.width / 2 - b.width / 2))))}px`
    // Over it, or under it, or, when it fills the window, over the top of it where it can be seen.
    const under = r.bottom + 12, tray = this.w.bar.place, foot = innerHeight - b.height - 8 - (tray?.edge === 'bottom' ? tray.deep : 0), bar = this.el.getBoundingClientRect(), top = !this.el.hidden && bar.bottom > pane.top && bar.left < pane.right ? bar.bottom : pane.top
    // Of the two, where it hides less of what else is written here.
    const x0 = parseFloat(card.style.left), picked = new Set(d.chosen.map(c => c.id)), hides = (y: number) => [...s.cards].reduce((t, [id, v]) => { if (picked.has(id) || v.el.hidden) return t; const o = v.el.getBoundingClientRect(), w = Math.min(o.right, x0 + b.width) - Math.max(o.left, x0), h2 = Math.min(o.bottom, y + b.height) - Math.max(o.top, y); return w > 0 && h2 > 0 ? t + w * h2 : t }, 0)
    card.style.top = `${above > top + 4 && !(under <= foot && hides(above) > hides(under)) ? above : under <= foot ? under : above > top + 4 ? above : top + 8}px`
  }

  /* ---------- menus ---------- */

  cardMenu(key: string, id: string): (Choice | '-' | { title: string } | Node)[] {
    const { d } = this, b = d.boardOf(key), c = cardOf(b, id), t = treeOf(b), kids = t.kids.get(id)?.length ?? 0, spot = b.links.find(l => l.a === SLIDE && l.b === id)?.spot, n = d.chosen.length, cut = c?.doc ? sections(c.doc) : null, page = !!d.setting(key)
    if (!c) return []
    return [
      ...(n === 1 ? [{ label: 'Write in it', icon: 'pen', key: '↵', run: () => d.edit(key, id, 'end') } as Choice, { label: 'Open it large', icon: 'widen', key: 'Space', run: () => this.large(key, id) } as Choice, '-' as const] : []),
      { label: 'Mark as…', icon: 'tag', run: () => this.markMenu(this.spot(key, id)) }, { label: 'Typeface…', icon: 'font', run: () => this.faceMenu(this.spot(key, id)) },
      { label: 'How large…', icon: 'size', run: () => this.sizeMenu(this.spot(key, id)) }, { label: 'Colours and textures…', icon: 'dye', run: () => this.inkMenu(this.spot(key, id)) },
      ...(framed(t, c) ? [] : [{ label: !boxed(t, c, !page) ? 'Put a box round it' : page ? 'Take the box away' : 'Only the words, with no card', icon: 'box', run: () => this.boxUp() } as Choice]), '-',
      ...(n === 1 ? [{ label: 'Add a branch', icon: 'child', key: '⇥', run: () => d.add('under', key, id) } as Choice, { label: 'Add one after it', icon: 'plus', key: '⇧↵', run: () => d.add('after', key, id) } as Choice, { label: 'Join to something…', icon: 'join', key: 'J', run: () => d.startJoining(id) } as Choice,
        ...(page ? [] : [{ label: spot ? 'Move it to another place on the slide…' : 'Attach to a place on the slide…', icon: 'pin', run: () => this.aim(s => { d.pin(key, id, s); d.pick(key, [id]) }) } as Choice]), ...(spot ? [{ label: 'Take it off that place', icon: 'close', run: () => d.pin(key, id, undefined) } as Choice] : []), '-' as const] : []),
      { label: c.min ? 'Open' : 'Shrink to its title', icon: c.min ? 'big' : 'small', key: 'M', run: () => d.shrink(!c.min, d.chosen.map(x => x.id), key) }, ...(kids ? [{ label: c.fold ? 'Open what is folded away' : 'Fold away what hangs from it', icon: 'fold', key: 'F', run: () => d.foldUp(id, key) } as Choice] : []),
      ...(page ? [] : [{ label: n > 1 ? 'Put them on the page, as text' : 'Put it on the page, as text', hint: 'With nothing round it, as in any note', icon: 'text', run: () => d.flow.take(key, new Set(d.chosen.map(x => x.id))) } as Choice]),
      ...(cut && n === 1 ? [{ label: 'Split it by its headings', hint: 'A note for each part', icon: 'graph', run: () => d.split(key, id) } as Choice] : []), '-',
      { label: 'Duplicate', icon: 'copy', key: '⌘D', run: () => d.duplicate() }, { label: 'Copy as text', hint: 'For ChatGPT', icon: 'copy', run: () => void this.copyText(d.chosen.map(x => x.id)) }, { label: `Move to another ${page ? 'page' : 'slide'}…`, icon: 'arrow', run: () => this.sendMenu() }, '-',
      { label: n > 1 ? `Delete ${n} notes` : 'Delete', icon: 'trash', key: '⌫', danger: true, run: () => d.erase() }, ...(kids ? [{ label: 'Delete with everything hanging from it', icon: 'trash', key: '⇧⌫', danger: true, run: () => d.erase(true) } as Choice] : []),
    ]
  }
  /** Beside a card, for a menu opened from a menu. */
  private spot(key: string, id: string) { const r = this.d.view({ key, id })?.el.getBoundingClientRect(); return { x: r ? Math.min(innerWidth - 340, r.left + 12) : innerWidth / 2, y: r ? Math.max(60, r.top + 12) : 120 } }
  private lineMenu(): (Choice | '-')[] { const { d } = this, l = d.chosenLine; if (!l) return []; return [{ label: l.text ? 'Change the words on it' : 'Write on the line', icon: 'pen', key: '↵', run: () => d.wordsOn(d.at!, l.id) }, '-', ...LOOKS.map(([k, label, icon]): Choice => ({ label, icon, checked: (l.look ?? 'line') === k, run: () => d.look(k) })), { label: 'Turn it round', icon: 'redo', run: () => d.setLine({ a: l.b, b: l.a }) }, '-', { label: 'Take the line away', icon: 'trash', key: '⌫', danger: true, run: () => d.cut() }] }
  private boardMenu(key: string, at: { x: number; y: number }): (Choice | '-')[] {
    const { d } = this, b = d.boardOf(key), nodes = nodesOf(b), any = nodes.length > 0, p = { x: Math.round(at.x), y: Math.round(at.y) }, page = !!d.setting(key)
    const paste = (apart: boolean) => () => void fromClipboard().then(x => d.paste(x, key, p, undefined, apart)).then(ok => { if (!ok) this.w.toast('There is nothing on the clipboard to paste.') }, () => this.w.toast('Press ⌘V to paste.'))
    return [
      { label: page ? 'Type here' : 'New note here', icon: page ? 'text' : 'plus', run: () => d.add('free', key, null, page ? d.startAt(key, at) : p) }, { label: 'Paste here', icon: 'import', key: '⌘V', run: paste(false) }, ...(page ? [] : [{ label: 'Paste as a new note', hint: 'To move about and join to others', icon: 'graph', run: paste(true) } as Choice]),
      { label: 'Start from a layout…', icon: 'graph', run: () => this.startMenu({ x: innerWidth / 2, y: 120 }, key) }, '-',
      ...(any ? [{ label: 'Pick everything', icon: 'check', key: '⌘A', run: () => d.pick(key, nodes.map(c => c.id)) } as Choice, { label: nodes.every(c => c.min) ? 'Open every note' : 'Shrink every note to its title', icon: nodes.every(c => c.min) ? 'big' : 'small', run: () => d.shrink(!nodes.every(c => c.min), undefined, key) } as Choice, { label: page ? 'Arrange what is typed…' : 'Arrange the notes…', icon: 'tidy', run: () => this.arrangeMenu({ x: innerWidth / 2, y: 120 }) } as Choice, '-' as const] : []),
      ...(([['More space on the right', 'r'], ['More space on the left', 'l'], ['More space below', 'b'], ['More space above', 't']] as const).filter(([, side]) => !page || side === 'b').map(([label, side]): Choice => ({ label, run: () => d.widenSlide({ [side]: (b.more?.[side] ?? 0) + 240 }, key) }))),
    ]
  }
  private startMenu(at: HTMLElement | { x: number; y: number }, key: string) { menu(at, [{ title: 'Start from a layout' }, ...TEMPLATES.map((t): Choice => ({ label: t.name, hint: t.hint, icon: t.icon, run: () => this.plant(key, t.seeds, t.way) }))]) }
  /** Put a ready-made set of notes on the slide, and open the first to be written in. */
  plant(key: string, seeds: Seed[], way?: Way) {
    const { d } = this, had = nodesOf(d.boardOf(key)).length > 0
    let b: Board = d.boardOf(key), first = ''
    const grow = (l: Seed[], on: string) => { let was = ''; for (const s of l) { const m = addCard(b, { x: 40, y: 40, w: s.w ?? 220, h: 60, doc: d.parse(s.html), mark: s.mark }, { id: s.next && was ? was : on }); b = m.board; if (s.next && was) b = { ...b, links: b.links.map(x => (x.b === m.card.id ? { ...x, look: 'arrow' as const } : x)) }; first ||= m.card.id; was = m.card.id; if (s.kids) grow(s.kids, m.card.id) } }
    grow(seeds, SLIDE)
    const old = d.boardOf(key); d.change(key, b)
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!had) d.tidy(way ?? 'auto', key, true); else this.settleBeside(key, old); d.edit(key, first, 'all'); d.reveal(key, first) }))
  }
  /** New notes on a slide that has some already go below those. */
  private settleBeside(key: string, old: Board) {
    const { d } = this, b = d.boardOf(key), s = d.slides.get(key)!, was = new Set(old.cards.map(c => c.id)), foot = Math.max(0, ...old.cards.map(c => c.y + s.size(c.id).h)), fresh = b.cards.filter(c => !was.has(c.id))
    const { on } = s
    let y = Math.max(foot, on ? d.inkFoot(key) : 0) + 40
    d.quiet(key, { ...b, cards: b.cards.map(c => { if (!fresh.includes(c)) return c; const at = { ...c, x: on ? Math.round(on.left) : 26, y: on ? seat(on, c, y, true) : y }; y = at.y + s.size(c.id).h + 20; return at }) })
  }

  /** Choose which slide the picked notes should go to. */
  private sendMenu() {
    const { d } = this, { doc } = d.r, here = d.r.slide(), all = doc.slides(), find = h('input', { type: 'search', placeholder: `Number of the ${d.word.toLowerCase()}`, 'aria-label': 'Find a slide', inputmode: 'numeric' }), list = h('div', { class: 'sends' })
    const m = menu({ x: innerWidth / 2 - 130, y: 110 }, [{ title: 'Move to which one?' }, find, list])
    const show = () => { const q = find.value.trim(), i = all.indexOf(here), near = q ? all.filter((_, n) => String(n + 1).startsWith(q)) : all.slice(Math.max(0, i - 4), i + 9); list.replaceChildren(...near.filter(k => k !== here).slice(0, 12).map(k => { const c = h('canvas', { width: 120, height: Math.round((120 * doc.page(k).h) / doc.page(k).w) }), b = h('button', { type: 'button', onclick: () => { m.close(); void d.send(k) } }, c, h('span', {}, `${d.word} ${doc.numberOf(k)}`)); void doc.picture(d.r.items(), k, 120 / doc.page(k).w, true).then(p => c.getContext('2d')!.drawImage(p, 0, 0)); return b })) }
    find.addEventListener('input', show); find.addEventListener('keydown', e => { if (e.key === 'Enter') list.querySelector('button')?.click() }); show(); find.focus()
  }

  /* ---------- opening one large ---------- */

  /** One note with the whole window to itself. */
  large(key: string, id: string) {
    const { d } = this, c = cardOf(d.boardOf(key), id)
    if (!c || document.getElementById('large')) return
    d.done()
    const t = treeOf(d.boardOf(key)), page = h('div', { class: 'text' }), shut = () => { if (!box.isConnected) return; d.closeLarge(); d.typing.forget(box); box.remove(); removeEventListener('keydown', esc, true); d.pick(key, cardOf(d.boardOf(key), id) ? [id] : []) }
    const box = h('div', { id: 'large', class: 'noted', role: 'dialog', 'aria-label': 'One note', style: `--c:${hueOf(t, id)};${c.font ? `font-family:${c.font.replaceAll('"', "'")};` : ''}${c.size ? `--type:${16 * c.size}px;` : ''}${c.ink && shows(null, c.ink) ? `color:${c.ink}` : ''}`, onpointerdown: (x: Event) => { if (x.target === box) shut() } }, h('div', { class: `sheetlike${c.ink ? ' inked' : ''}` }, h('div', { class: 'row write' }, ...d.typing.row(), h('span', { class: 'gap' }), h('button', { type: 'button', class: 'act', onclick: () => shut() }, 'Done')), page))
    document.body.append(box)
    d.openLarge(page, key, c)
    const esc = (k: KeyboardEvent) => { if (k.key === 'Escape' && !document.querySelector('.menu, dialog[open]')) { k.preventDefault(); k.stopPropagation(); shut() } }
    addEventListener('keydown', esc, true)
  }

  /* ---------- copying out ---------- */

  /** The notes as Markdown, in reading order, with what hangs from what shown by its depth. */
  textOf(key: string, only?: Set<string>): string {
    const { d } = this, b = d.boardOf(key), t = treeOf(b), out: string[] = []
    for (const { id, deep } of t.order) {
      const c = cardOf(b, id)
      if (!c?.doc || (only && !only.has(id))) continue
      const md = d.markdown(c.doc).trim(), mark = MARKS.find(m => m.id === c.mark)
      if (md) out.push((mark ? `**${mark.name}:** ` : '') + (deep && !only ? md.split('\n').map((l, i) => (i ? '  ' : '- ') + l).map(l => '  '.repeat(deep - 1) + l).join('\n') : md))
    }
    return out.join('\n\n')
  }
  async copyText(ids?: string[]) {
    const { d } = this, { doc } = d.r, slide = d.r.slide(), keys = ids ? [d.at!] : doc.boardsOf(slide), says = ids || doc.typedOn(slide) ? '' : (await doc.page(slide).text?.())?.trim() ?? ''
    const text = [ids ? '' : `# ${d.r.meta.title}, ${d.word.toLowerCase()} ${doc.numberOf(slide)}`, says && `## On the ${d.word.toLowerCase()}\n\n${says}`, ids ? '' : '## My notes', ...keys.map(k => this.textOf(k, ids && new Set(ids)))].filter(Boolean).join('\n\n')
    await navigator.clipboard.writeText(text); this.w.toast('Copied as text.')
  }
  async copySlide(spot?: Spot) {
    const { d } = this, slide = d.r.slide(), png = await blobOf(await this.piece(slide, spot))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); this.w.toast('Copied as a picture.')
  }
  /** A page, or part of it, as a picture with the ink on it. */
  async piece(slide: string, spot?: Spot): Promise<OffscreenCanvas> {
    const { doc } = this.d.r, p = doc.page(slide), k = Math.min(4, 2400 / p.w)
    if (!spot?.w || !spot.h) { const round = doc.whole(this.d.r.items(), slide); return doc.picture(this.d.r.items(), slide, Math.min(4, 2400 / round.w), true, round) }
    const all = await doc.picture(this.d.r.items(), slide, Math.min(6, Math.max(k, 700 / (spot.w * p.own.w))), true)
    const z = all.width / p.w, r = { x: spot.x * p.own.w * z, y: spot.y * p.own.h * z, w: Math.max(1, Math.round(spot.w * p.own.w * z)), h: Math.max(1, Math.round(spot.h * p.own.h * z)) }, c = new OffscreenCanvas(r.w, r.h)
    c.getContext('2d')!.drawImage(all, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); return c
  }

  /* ---------- pointing at the slide ---------- */

  /** Point at a place on the slide, or drag over a part of it. */
  aim(done: (s: Spot, key: string) => void, o: { area?: boolean; say?: string } = {}) {
    if (document.getElementById('aim')) return
    this.d.done()
    const box = h('i'), cover = h('div', { id: 'aim' }, box, h('p', {}, o.say ?? 'Press a place on the slide, or drag over a part of it.'))
    const stop = () => { cover.remove(); removeEventListener('keydown', esc, true) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop() } }
    const at = (e: PointerEvent) => { cover.style.pointerEvents = 'none'; const s = this.d.spotAt(e); cover.style.pointerEvents = ''; return s }
    cover.addEventListener('pointerdown', e => {
      const a = at(e)
      if (!a) return stop()
      e.preventDefault(); cover.setPointerCapture(e.pointerId)
      const x = e.clientX, y = e.clientY, page = this.d.r.el(a.key).getBoundingClientRect(), own = this.d.r.doc.page(a.key).own, z = this.d.r.zoomOf(a.key), hold = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v)), edge = { r: page.left + own.w * z, b: page.top + own.h * z }
      let r = { x, y, w: 0, h: 0 }
      const move = (m: PointerEvent) => { const p = { x: hold(m.clientX, page.left, edge.r), y: hold(m.clientY, page.top, edge.b) }; r = { x: Math.min(x, p.x), y: Math.min(y, p.y), w: Math.abs(p.x - x), h: Math.abs(p.y - y) }; box.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px` }
      cover.addEventListener('pointermove', move)
      cover.addEventListener('pointerup', () => {
        stop()
        const s: Spot = r.w > 8 && r.h > 8 ? { x: (r.x - page.left) / (own.w * z), y: (r.y - page.top) / (own.h * z), w: r.w / (own.w * z), h: r.h / (own.h * z) } : a.spot
        done({ x: +s.x.toFixed(4), y: +s.y.toFixed(4), ...(s.w && { w: +s.w.toFixed(4), h: +s.h!.toFixed(4) }) }, a.key)
      }, { once: true })
    })
    addEventListener('keydown', esc, true); document.body.append(cover)
  }
  /** Cut a part of the slide out as a note, joined to where it came from. */
  /** Have a slide's notes open beside it, ready for one more. */
  private async ready(slide: string): Promise<string> {
    const { d } = this
    if (!d.r.paired()) d.r.pair(true)
    if (d.r.slide() !== slide) await d.r.go(slide)
    for (let i = 0; i < 60 && !d.slides.has(d.notesOf(slide)[0]); i++) await new Promise(r => setTimeout(r, 25))
    return d.notesOf(slide)[0]
  }
  /** Words picked on a slide, as a note joined to the place they came from. */
  async quote(text: string, slide: string, spot: Spot) { const key = await this.ready(slide), t = new DataTransfer(); t.setData('text/plain', text); await this.d.paste(t, key, undefined, spot) }
  snip() {
    this.aim(async (spot, slide) => {
      const { d } = this, key = await this.ready(slide)
      if (!spot.w) return void d.add('free', key, null, undefined, {}, spot)
      const src = await d.addFile(await blobOf(await this.piece(slide, spot))), wide = Math.max(200, Math.min(440, Math.round((spot.w * 800 * 0.86) / 4) * 4))
      const [id] = await d.put_([{ type: 'doc', content: [{ type: 'picture', attrs: { src } }] }], key, { spot })
      d.quiet(key, { ...d.boardOf(key), cards: d.boardOf(key).cards.map(c => (c.id === id ? { ...c, w: wide } : c)) })
      this.w.toast('That part is a note now. Press ⇥ to write beside it.')
    }, { say: 'Drag over the part of the slide you want. Or press one place to write a note about it.' })
  }

  /** Numbers on the slide where notes belong, on every page that is on show. */
  pins() {
    const { d } = this, { doc } = d.r
    for (const el of document.querySelectorAll<HTMLElement>('.sheet[data-sheet]')) {
      const key = el.dataset.sheet!, page = doc.page(key), list = this.numbers && page && doc.notesOf(key).length ? d.pins(doc.notesOf(key)[0]) : []
      let box = el.querySelector<HTMLElement>(':scope > .pins')
      if (!list.length || !el.querySelector('canvas')) { box?.remove(); continue }
      if (!box) el.append((box = h('div', { class: 'pins' })))
      box.style.width = `${(page.own.w / page.w) * 100}%`; box.style.height = `${(page.own.h / page.h) * 100}%`
      box.replaceChildren(...list.flatMap(p => {
        const { x, y, w = 0, h: t = 0 } = p.spot, hue = this.hueFor(key, p.cards[0]), ids = p.cards.join(' ')
        return [...(w ? [h('i', { class: 'zone', 'data-pin': ids, style: `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${t * 100}%;--c:${hue}` })] : []), h('button', { type: 'button', class: 'pin', 'data-pin': ids, title: 'Show the note about this', 'aria-label': `Note ${p.n}`, style: `left:${x * 100}%;top:${y * 100}%;--c:${hue}`, onclick: () => { const k = doc.notesOf(key).find(n => cardOf(doc.boardOf(n), p.cards[0])); if (k) void d.show(k, p.cards[0]) } }, String(p.n))]
      }))
    }
  }
  private hueFor(slide: string, id: string) { for (const k of this.d.r.doc.notesOf(slide)) { const b = this.d.boardOf(k); if (cardOf(b, id)) return hueOf(treeOf(b), id) } return HUES[0] }

  /** The notes whose place on the slide should be pointed out: the one under the pointer, and those picked. */
  private threads() {
    const ids = new Set([...(this.lit ? [this.lit] : []), ...this.d.chosen.map(c => c.id)])
    for (const z of document.querySelectorAll<HTMLElement>('.pins [data-pin]')) z.classList.toggle('lit', z.dataset.pin!.split(' ').some(i => ids.has(i)))
    this.drawThread()
  }
  private drawThread() {
    const { d } = this, id = this.lit ?? (d.chosen.length === 1 ? d.chosen[0].id : null), pin = id && document.querySelector<HTMLElement>(`.pins .pin[data-pin~="${id}"]`), s = id ? [...d.slides.values()].find(x => x.cards.has(id)) : undefined, card = id ? s?.cards.get(id)?.el : null
    if (!pin || !card || !d.r.paired() || document.body.classList.contains('hauling') || d.list) { if (this.thread.firstChild) this.thread.replaceChildren(); return }
    const zone = document.querySelector<HTMLElement>(`.pins .zone[data-pin~="${id}"]`), a = (zone ?? pin).getBoundingClientRect(), z = card.getBoundingClientRect(), pane = document.getElementById('beside')!.getBoundingClientRect(), y2 = Math.max(pane.top + 6, Math.min(pane.bottom - 6, z.top + Math.min(20, z.height / 2)))
    if (!a.width || z.bottom < pane.top || z.top > pane.bottom || a.right < 0) return this.thread.replaceChildren()
    const x1 = zone ? a.right : a.left + a.width / 2, y1 = zone ? Math.max(a.top + 6, Math.min(a.bottom - 6, y2)) : a.top + a.height / 2, x2 = Math.max(pane.left, z.left), k = Math.max(30, (x2 - x1) * 0.45)
    this.thread.innerHTML = `<path d="M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}" style="stroke:${getComputedStyle(card).getPropertyValue('--c')}"/>`
  }
  /** How many notes there are for a page, folded ones too. */
  count(slide: string) { return this.d.r.doc.notesOf(slide).reduce((n, k) => n + this.d.boardOf(k).cards.length, 0) }
  /** Whether anything is folded or shrunk on a note slide. */
  tucked(key: string) { const b = this.d.boardOf(key); return folded(b).size + b.cards.filter(c => c.min).length }
}

/** What is on the clipboard, for a menu item that pastes. */
export async function fromClipboard(): Promise<DataTransfer> {
  const d = new DataTransfer()
  for (const i of await navigator.clipboard.read()) for (const t of i.types) { const b = await i.getType(t); if (t.startsWith('image/')) d.items.add(new File([b], `picture.${t.split('/')[1]}`, { type: t })); else if (t.startsWith('text/')) d.setData(t, await b.text()) }
  return d
}
export { EMPTY }
