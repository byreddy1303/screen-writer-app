import { ICON } from '../core/art'
import { loops, opening, PALE, Palette, sampleText, SHADES, swatch, swipe, type Colours } from '../core/colours'
import shade from '../core/colours.css'
import { InkDoc } from '../core/doc'
import { finishOf, ownColours, standIn } from '../core/finish'
import { innerDoc, OURS } from '../core/frames'
import { bounds, union } from '../core/geometry'
import { makeHost, TOP } from '../core/layers'
import { alsoPictures, atNight, isMarker, loadPictures, luminance, paint } from '../core/paint'
import css from '../core/style.css'
import type { Item, Rect, Stroke } from '../core/types'
import { mergePrefs } from '../core/types'
import { dressIn } from '../core/woven'
import { kv } from '../platform/kv'
import { loadPrefs } from '../platform/library'
import { V, type Vals } from '../ready/read'
import type { Around } from './around'
import { Board, inky, uid, type Paper, type Style, type Tool } from './board'
import { CalcView, type CalcPlace } from './calcview'
import { drag, h, ICONS } from './dom'
import { FRAMES, GROUPS, type Frame } from './frames'
import { alike, inTest, lookForQuestion, type Found } from './question'
import look from './rough.css'
import { allSets, clock, dropSet, inOrder, loadSet, loadSheet, nameOf, picture, pictureKey, saveSet, saveSheet, sheetKey, type SetRec, type SheetRec } from './store'

/** Floating, standing at a side, along the bottom, or over everything. */
type Place = 'free' | 'left' | 'right' | 'bottom' | 'full'
interface Prefs extends Style {
  inks: string[]
  /** Where it floats, as shares of the room there is, and its size. */
  box: { x: number; y: number; w: number; h: number }
  place: Place
  /** How much of the window it takes at a side, and along the bottom. */
  side: number; foot: number
  pill: { x: number; y: number }
  /** How see-through the paper gets when the eye is pressed. */
  glass: number
  follow: boolean
  times: boolean
  calc: CalcPlace
  cols: number; rows: number
  /** The first words about how it works have been read. */
  seen: boolean
  /** The pen was taken from the tray, so that writing here looks like writing there. */
  own: boolean
}
const USUAL: Prefs = {
  tool: 'pen', pen: 'fountain', color: '#1d2f8f', finish: '', size: 5, marker: { color: '#ffe03d', size: 20, finish: '' }, eraser: { precise: false, size: 26 }, paper: 'squares', dark: false, clear: 0, shapes: true, scribble: true,
  inks: ['#14181f', '#1d2f8f', '#d3233b', '#0f8a5f', '#c25a06'],
  box: { x: 1, y: 0.45, w: 514, h: 540 }, place: 'free', side: 0.42, foot: 0.46, pill: { x: 1, y: 1 }, glass: 0.85, follow: true, times: true, calc: { open: false, x: 0.4, y: 0.95, deg: true }, cols: 6, rows: 4, seen: false, own: false,
}
const PALETTE = ['#14181f', '#59617d', '#1d2f8f', '#2f6fd6', '#0f8a5f', '#5a7d10', '#d3233b', '#b0135a', '#c25a06', '#7a4ad0', '#0d7f8c', '#7a4a1e']
const BRIGHT = ['#ffe03d', '#8ff07c', '#ff9ccb', '#86d8ff', '#ffc265', '#c9b2ff']
const LEAST = { w: 250, h: 220 }, EDGE = 8

type Pop = 'color' | 'pen' | 'marker' | 'eraser' | 'sheets' | 'frames' | 'more' | 'sets' | 'keys'
type Undo = { label: string; run(): void }
/** A sheet that has been opened, with its undo, for as long as the page lasts. */
interface Sheet { rec: SheetRec; doc: InkDoc; timer: number; stop(): void }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v))
const big = (f: Element) => { const r = f.getBoundingClientRect(); return r.width > 300 && r.height > 200 && r.width * r.height > innerWidth * innerHeight * 0.2 }
const TEXTY = /^(?:text|search|url|tel|email|password|number|date|month|week|time|datetime-local)$/

/**
 * A rough sheet that floats over the page. Nothing in it ever takes the
 * keyboard away from the page, because some tests count that as leaving.
 */
export class Pad {
  alive = true
  state: 'open' | 'small' | 'shut' = 'shut'
  private ui = makeHost('rough', TOP)
  private prefs: Prefs = structuredClone(USUAL)
  private board!: Board
  private calc!: CalcView
  private set!: SetRec
  private sheets = new Map<string, Sheet>()
  private now: Sheet | null = null
  private turn = 0
  private born = 0
  private dark = false

  private pad = h('section', { class: 'pad', role: 'dialog', 'aria-label': 'Rough sheet' })
  private head = h('header', { class: 'head' })
  private mid = h('div', { class: 'mid' })
  private tools = h('div', { class: 'tools', role: 'toolbar', 'aria-label': 'Rough sheet tools' })
  private pill = h('button', { class: 'pill', type: 'button', 'aria-label': 'Open the rough sheet', hidden: true })
  private name = h('button', { class: 'name', type: 'button', 'aria-label': 'All sheets' })
  private time = h('output', { class: 'time', title: 'Time on this question' })
  private inks = h('div', { class: 'inks', role: 'group', 'aria-label': 'Colours' })
  private zoom = h('button', { class: 'zoom', type: 'button', title: 'Back to full size', 'aria-label': 'Back to full size', hidden: true })
  private acts = h('div', { class: 'acts', role: 'toolbar', 'aria-label': 'Selection', hidden: true })
  private toast = h('div', { class: 'toast', role: 'status' })
  private hint = h('p', { class: 'hint', hidden: true })
  private tip = h('div', { class: 'tip', 'aria-hidden': 'true' })
  private ghost = h('div', { class: 'dock', hidden: true })
  private btn = new Map<string, HTMLButtonElement>()
  private pop: HTMLElement | null = null
  private popKind: Pop | null = null
  private popFrom: HTMLElement | null = null
  private clip: Item[] = []
  private palette?: Palette
  /** Among the actions for what is chosen. */
  private colour!: HTMLElement
  private dye = h('button', { class: 'ink any', type: 'button', 'aria-label': 'Colours and textures', onclick: () => this.toggle('color', this.dye) })

  /** The pointer is on the sheet, and the last press was there too. */
  private over = false
  /** Where the pointer is on an open panel, which can reach past the sheet. */
  private spot: { x: number; y: number } | null = null
  private mine = false
  /** Another site's frame fills the screen, so a copy of this works inside it instead. */
  private away = false
  private stops: (() => void)[] = []
  private rendering = 0
  private toastTimer = 0
  private tipTimer = 0
  private prefTimer = 0
  private trouble = false

  constructor(private around: Around) {}

  /** The window it is in now: another page's when that fills the screen. */
  private get win(): Window { return this.ui.host.ownerDocument.defaultView ?? window }

  async start(): Promise<void> {
    const [mine, theirs, was] = await Promise.all([kv.get<Partial<Prefs>>('rough:prefs'), loadPrefs(), this.around.was()])
    for (const [k, v] of Object.entries(mine ?? {})) {
      const base = USUAL[k as keyof Prefs]
      if (typeof base !== typeof v || Array.isArray(base) !== Array.isArray(v)) continue
      Object.assign(this.prefs, { [k]: typeof base === 'object' && !Array.isArray(base) ? { ...base, ...(v as object) } : v })
    }
    const feel = mergePrefs(theirs)
    if (!this.prefs.own) {
      // The first time, start with the pen this person writes with, so it is the same hand on the sheet as on the page.
      const pen = feel.pen === 'ball' || feel.pen === 'pencil' ? feel.pen : 'fountain', { color, size, finish = '' } = feel.pens[pen]
      Object.assign(this.prefs, { pen, size: clamp(size, 1, 12), color: luminance(color) > 0.6 ? '#14181f' : color, finish, own: true })
      if (!ownColours(finish) && !this.prefs.inks.includes(this.prefs.color)) this.prefs.inks = [...this.prefs.inks.slice(0, 4), this.prefs.color]
    }
    this.dark = this.around.dark?.() ?? (feel.theme === 'dark' || (feel.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches))
    alsoPictures(picture)
    this.board = new Board(this.prefs, { pressure: feel.pressure, touch: feel.touch, smooth: feel.smooth }, {
      change: () => this.renderSoon(),
      press: () => { this.mine = this.over = true; this.shutPop(); this.hideTip(); if (!this.prefs.seen) this.keep({ seen: true }); this.hint.hidden = true },
      say: (m, undo) => this.say(m, undo ? { label: 'Undo', run: () => this.board.doc.undo() } : undefined),
      mayType: () => {
        if (!this.around.test || this.win.document.activeElement?.localName !== 'iframe') return true
        this.say('Typing here would take the keyboard from the test, and some tests count that as leaving. Write with the pen, or click the page outside the test first.', undefined, 7000)
        return false
      },
    })
    this.build()
    // A copy that an update cut off may still be standing here. Take over from it.
    const old = [...document.querySelectorAll<HTMLElement>(`[${OURS}=rough]`)], left = old.find(o => o.dataset.set)?.dataset.set
    old.forEach(o => o.remove())
    await this.choose(left ?? was?.set)
    this.listen()
    this.attach(); this.show()
  }

  /* ---------- which sheets ---------- */

  /** Take up the sheets this tab was using, or those just used on this site, or start new ones. */
  private async choose(id?: string) {
    const { site, title } = this.around.place(), now = Date.now()
    const set = id ? await loadSet(id) : (await allSets()).find(s => s.site === site && now - s.updated < 30 * 60e3)
    this.take(set ?? { id: id ?? uid(), site, title, made: now, updated: now, sheets: [] })
    this.born = performance.now()
    const found = this.prefs.follow ? await Promise.race([this.find(), new Promise<null>(r => setTimeout(() => r(null), 400))]) : null
    const front = this.set.sheets.find(s => s.id === this.set.last)
    if (found && (!front?.n || front.q || this.tested())) { this.last = found; await this.openFor(found) } else await this.open(front ?? inOrder(this.set.sheets).at(-1) ?? this.fresh())
  }
  private take(set: SetRec) {
    for (const s of this.sheets.values()) { void this.save(s); s.stop() }
    this.sheets.clear(); this.now = null; this.last = null; this.lastPart = 1
    this.set = set; this.ui.host.dataset.set = set.id
    this.remember()
  }
  private remember() { this.ui.host.dataset.open = this.state === 'shut' ? '' : '1'; if (window === top) this.around.now(this.state !== 'shut', this.set.id) }
  /** The section that the last question was in. */
  private get part() { const r = this.now?.rec; return r?.q ? r.part ?? 1 : this.lastPart }
  private lastPart = 1
  private fresh(): SheetRec {
    const rec: SheetRec = { id: uid(), no: Math.max(0, ...this.set.sheets.map(s => (s.q ? 0 : s.no))) + 1, ms: 0, n: 0, touched: Date.now() }
    this.set.sheets.push(rec)
    return rec
  }
  /** Bring a sheet to the front. A stroke that is under way is finished first, on the sheet it was begun on. */
  private async open(rec: SheetRec): Promise<void> {
    const turn = ++this.turn
    if (!this.sheets.has(rec.id)) {
      const items = await loadSheet(rec.id).catch(() => [] as Item[])
      if (!this.sheets.has(rec.id)) {
        const doc = new InkDoc(), s: Sheet = { rec, doc, timer: 0, stop: kv.watch<{ items: Item[] }>(sheetKey(rec.id), v => { doc.merge(v?.items ?? []); rec.n = doc.size }) }
        doc.load(items)
        doc.onsaveable = () => { clearTimeout(s.timer); s.timer = window.setTimeout(() => void this.save(s), 350) }
        this.sheets.set(rec.id, s)
      }
    }
    await this.board.idle()
    if (turn !== this.turn || !this.alive) return
    const s = this.sheets.get(rec.id)!, was = this.now
    if (was === s) return
    if (was) {
      was.rec.view = this.board.view; void this.save(was)
      // One that was never written on leaves nothing behind.
      if (!was.rec.q && !was.doc.size && !was.doc.canUndo) { was.stop(); this.sheets.delete(was.rec.id); this.set.sheets = this.set.sheets.filter(x => x !== was.rec) }
    }
    this.now = s; this.set.last = rec.id
    if (rec.q) this.lastPart = rec.part ?? 1
    this.board.use(s.doc, rec.view)
    this.mid.classList.remove('turned'); void this.mid.offsetWidth; if (was) this.mid.classList.add('turned')
    this.hint.hidden = this.prefs.seen || !!s.doc.size
    this.render()
    if (this.popKind === 'sheets') this.fill()
  }
  private async save(s: Sheet, closing = false): Promise<void> {
    clearTimeout(s.timer)
    if (!s.doc.unsaved) return
    const ids = s.doc.dirtyIds, items = s.doc.takeForSave(), set = this.set
    s.rec.n = items.length; s.rec.touched = Date.now()
    try {
      const ink = saveSheet(s.rec.id, items), list = saveSet(set, closing)
      await Promise.all([ink, list]); s.doc.saved(ids); this.trouble = false
    } catch (e) {
      s.doc.retry(ids)
      if (!this.around.alive() || this.trouble) return
      this.trouble = true; console.warn('Screen Writer:', e)
      this.say('This sheet isn’t being saved. Your ink is still here, so keep this page open.')
    }
  }
  /** Everything on the disk, before the window goes. */
  leave() { return this.flush(true) }
  /** Everything, times included. */
  private async flush(closing = false) {
    this.board.settle()
    if (closing) this.keepNow()
    if (this.now) this.now.rec.view = this.board.view
    const ink = [...this.sheets.values()].map(s => this.save(s, closing)), list = saveSet(this.set, closing)
    await Promise.all([...ink, list]).catch(() => {})
  }
  private step(d: number) {
    const l = inOrder(this.set.sheets), i = l.findIndex(s => s.id === this.now?.rec.id), to = l[i + d]
    if (to) void this.open(to)
  }
  private another() {
    if (this.now && !this.now.rec.q && !this.now.doc.size) return this.say('This sheet is still blank.')
    void this.open(this.fresh())
  }
  private async discard(rec: SheetRec) {
    const s = this.sheets.get(rec.id), items = s ? [...s.doc.items] : await loadSheet(rec.id)
    if (this.now?.rec === rec) { const l = inOrder(this.set.sheets), i = l.indexOf(rec); await this.open(l[i + 1] ?? l[i - 1] ?? this.fresh()) }
    if (s) { clearTimeout(s.timer); s.stop() }
    this.sheets.delete(rec.id)
    this.set.sheets = this.set.sheets.filter(x => x !== rec); (this.set.gone ??= []).push(rec.id)
    await kv.del([sheetKey(rec.id)]); await saveSet(this.set)
    if (this.popKind === 'sheets') this.fill()
    this.render()
    this.say(`Deleted ${nameOf(rec, this.set)}.`, { label: 'Undo', run: () => void (async () => {
      this.set.gone = this.set.gone?.filter(g => g !== rec.id); rec.touched = Date.now(); this.set.sheets.push(rec)
      await saveSheet(rec.id, items); await saveSet(this.set); await this.open(rec)
    })() })
  }

  /* ---------- keeping up with the question ---------- */

  /** The question the page showed when last looked at, and one that is new but may only be passing. */
  private last: Found | null = null
  private passing: Found | null = null
  private looking = false
  /** The question was found in a frame, where the page itself can't tell whether that is a test. */
  private elsewhere = false
  private asked = { at: -1e9, yes: false }
  /** Whether a test seems to be going on. Reading a whole page takes a moment, so it isn't asked every time. */
  private tested() {
    if (this.elsewhere) return true
    const t = performance.now()
    if (t - this.asked.at > 4000) this.asked = { at: t, yes: inTest() }
    return this.asked.yes
  }
  private skip = 0
  private async find(): Promise<Found | null> {
    if (!this.around.test) return null
    const t = performance.now(), here = lookForQuestion()
    if (performance.now() - t > 14) this.skip = 3 // a very long page: look less often
    this.elsewhere = !here
    if (here || window !== top) return here
    let far = false
    for (const f of document.querySelectorAll('iframe')) if (big(f)) { const d = innerDoc(f); if (!d) far = true; else { const q = lookForQuestion(d); if (q) return q } }
    return far ? this.around.far() : null
  }
  private watch = async () => {
    if (this.looking || this.state === 'shut' || this.away || !this.prefs.follow || !this.now || this.win.document.hidden || this.skip-- > 0) return
    this.looking = true
    try { this.heed(await this.find()) } finally { this.looking = false; this.skip = Math.max(0, this.skip) }
  }
  private heed(f: Found | null) {
    const l = this.last
    if (!f) { this.passing = null; return }
    if (l && l.n === f.n && alike(l.words, f.words)) {
      this.passing = null
      // More of the question may have loaded since.
      const r = this.now?.rec
      if (f.words.length > l.words.length) { l.words = f.words; if (r?.q === f.n && alike(r.words, f.words)) r.words = f.words }
      return
    }
    // Seen twice, so that a page still changing over doesn't open a sheet of its own.
    if (!this.passing || this.passing.n !== f.n || !alike(this.passing.words, f.words)) { this.passing = f; return }
    // "Question 3" can turn up in any answer or article. Where there is no test, the sheet being written on stays in front, at least until something on the page is pressed.
    if (this.now?.doc.size && (!this.now.rec.q || this.mine) && !this.tested()) return
    this.last = f; this.passing = null
    void this.openFor(f)
  }
  private openFor(f: Found): Promise<void> | void {
    const same = this.set.sheets.filter(s => s.q === f.n), is = same.find(s => alike(s.words, f.words)), now = this.now
    if (is) return this.open(is)
    if (now?.rec.q === f.n && !now.doc.size) { now.rec.words = f.words; return }
    // A number that this section has already means that another section has begun.
    const l = this.set.sheets, here = this.part, parts = Math.max(1, ...l.map(s => s.part ?? 1)), taken = (p: number) => same.some(s => (s.part ?? 1) === p)
    let part = here
    if (taken(part)) { part = 1; while (taken(part) || (part <= parts && part !== here && this.set.parts?.[part - 1] !== f.tab)) part++ }
    // The sheet in front was taken out for this very question, before the page had said which it was.
    const mine = now && !now.rec.q && (!now.doc.size || performance.now() - this.born < 4000) ? now.rec : null, rec = mine ?? this.fresh()
    rec.q = f.n; rec.words = f.words; rec.part = part
    ;(this.set.parts ??= [])[part - 1] ||= f.tab
    if (!mine) return this.open(rec)
    void saveSet(this.set).catch(() => {}); this.render()
  }

  private ticked = performance.now()
  private ticks = 0
  private tick = () => {
    const t = performance.now(), dt = Math.min(2500, t - this.ticked)
    this.ticked = t
    if (this.state === 'shut' || this.away || !this.now || this.win.document.hidden) return
    this.now.rec.ms += dt; this.now.rec.touched = Date.now()
    this.showTime()
    if (++this.ticks % 20 === 0) void saveSet(this.set).catch(() => {})
  }
  private showTime() { this.time.textContent = this.prefs.times && this.now ? clock(this.now.rec.ms) : '' }

  /* ---------- building ---------- */

  private button(id: string, label: string, key: string | undefined, html: string, run: (b: HTMLButtonElement) => void) {
    const b = h('button', { class: 'b', type: 'button', 'aria-label': label, html, onclick: () => run(b) })
    b.addEventListener('pointerenter', () => this.showTip(b, key)); b.addEventListener('pointerleave', () => this.hideTip())
    this.btn.set(id, b)
    return b
  }
  private build() {
    const { root, host } = this.ui
    root.innerHTML = `<style>${css}</style><style>${shade}</style><style>${look}</style>`
    dressIn({}, host); host.dataset.woven = ''
    const tool = (t: Tool, label: string, key: string, html: string, pop?: Pop) => this.button(t, label, key, html, b => {
      const again = this.prefs.tool === t
      this.setTool(t)
      if (again && pop) this.toggle(pop, b); else this.shutPop()
    })
    const eye = this.button('eye', 'See the page beneath', 'click or hold', ICONS.eye, () => {})
    // Held, it is a look past the sheet. Clicked, the paper turns to glass and stays so.
    drag(eye, () => {
      const t = performance.now(), wait = setTimeout(() => this.pad.classList.add('peek'), 220)
      this.hideTip()
      return (_, done) => { if (!done) return; clearTimeout(wait); this.pad.classList.remove('peek'); if (performance.now() - t < 220) this.glass() }
    })
    this.name.append(h('b'), h('span', { html: ICONS.down }))
    this.name.addEventListener('click', () => this.toggle('sheets', this.name))
    this.head.append(
      h('div', { class: 'grip', title: 'Drag to move. Pull it to a side of the window to stand it there' }),
      this.button('prev', 'Sheet before', '←', ICON.back, () => this.step(-1)), this.name, this.button('next', 'Next sheet', '→', ICON.forth, () => this.step(1)),
      this.button('add', 'Another sheet', 'N', ICONS.plus, () => this.another()), this.time, h('span', { class: 'gap' }), this.zoom,
      eye, this.button('small', 'Make it a small button', undefined, ICONS.small, () => this.shrink()),
      this.button('full', 'Fill the window', undefined, ICONS.full, () => this.stand(this.prefs.place === 'full' ? 'free' : 'full')),
      this.button('close', 'Put it away', 'R', ICON.close, () => this.hide()))
    const group = (...b: HTMLElement[]) => h('div', { class: 'group' }, ...b)
    this.tools.append(
      group(tool('pen', 'Pen', 'P', ICONS.pen, 'pen'), tool('marker', 'Highlighter', 'H', ICONS.marker, 'marker'), tool('eraser', 'Eraser', 'E', ICONS.eraser, 'eraser'), tool('text', 'Type', 'T', ICON.text), tool('select', 'Select and move', 'S', ICON.select), tool('hand', 'Move the paper', 'Space', ICONS.hand)),
      this.inks,
      group(this.button('undo', 'Undo', '⌘Z', ICON.undo, () => this.board.doc.undo()), this.button('redo', 'Redo', '⇧⌘Z', ICON.redo, () => this.board.doc.redo())),
      group(this.button('frames', 'K-maps, tables, trees', 'K', ICONS.frames, b => this.toggle('frames', b)), this.button('calc', 'Calculator', 'C', ICONS.calc, () => this.calc.toggle()), this.button('snip', 'Copy a figure from the page', 'F', ICONS.snip, () => void this.snip())),
      group(this.button('more', 'More', undefined, ICON.more, b => this.toggle('more', b))))
    this.zoom.addEventListener('click', () => this.board.zoom(1))
    const act = (label: string, run: () => void) => h('button', { type: 'button', onclick: run }, label)
    this.acts.append(this.colour = act('Colour', () => this.toggle('color', this.acts)), act('Copy', () => { this.clip = this.board.chosen; this.say('Copied. Open any sheet and press Paste.', { label: 'Paste here', run: () => this.board.paste(this.clip, true) }) }), act('Delete', () => this.board.removeChosen()))
    this.hint.innerHTML = '<b>Work your sums here.</b> Hold still at the end of a line or a shape to make it exact. Scribble over ink and hold still to rub it out.'
    // Whatever moves the paper stands beside it or above it. A button on the paper gets pressed by whoever is writing there.
    this.mid.append(this.board.el, this.board.side, this.hint, this.acts, this.toast)
    this.mid.addEventListener('animationend', () => this.mid.classList.remove('turned'))
    this.pad.append(this.head, this.mid, this.tools)
    for (const e of ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw']) this.pad.append(this.puller(e))
    this.pill.innerHTML = `${ICON.rough}<span></span>`
    this.calc = new CalcView(this.prefs.calc, { put: l => { if (this.state === 'small') this.show(); this.board.type(l) }, close: () => this.calc.toggle(false), moved: () => { this.keep({}); this.renderSoon() }, size: () => ({ w: this.win.innerWidth, h: this.win.innerHeight }) })
    root.append(this.ghost, this.pad, this.pill, this.calc.el, this.tip)

    drag(this.head, e => ((e.target as Element).closest('button') ? undefined : this.carry(e)))
    this.head.addEventListener('dblclick', e => { if (!(e.target as Element).closest('button') && !this.board.beside(e)) this.stand(this.prefs.place === 'free' ? 'full' : 'free') })
    drag(this.pill, e => {
      const r = this.pill.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, x0 = e.clientX, y0 = e.clientY
      let moved = false
      return (m, done) => {
        moved ||= Math.hypot(m.clientX - x0, m.clientY - y0) > 5
        if (moved) { this.prefs.pill = { x: clamp((m.clientX - dx) / Math.max(1, this.win.innerWidth - r.width), 0, 1), y: clamp((m.clientY - dy) / Math.max(1, this.win.innerHeight - r.height), 0, 1) }; this.layout() }
        if (done) { if (moved) this.keep({}); else this.show() }
      }
    })

    // A stroke often begins a hair beside the paper: on the header, which would carry the whole sheet along, on the bar, or on the tools below.
    this.pad.addEventListener('pointerdown', e => {
      if (e.button || !/^(pen|marker|eraser)$/.test(this.prefs.tool) || (e.target as Element).closest('button, .pull, .board') || !this.board.beside(e)) return
      e.stopPropagation(); this.board.begin(e)
    }, true)

    // The page hears nothing of what is done here, and nothing here takes its keyboard.
    for (const t of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'wheel', 'keydown', 'keyup', 'keypress']) root.addEventListener(t, e => e.stopPropagation())
    root.addEventListener('mousedown', e => { if ((e.target as Element).localName !== 'textarea') e.preventDefault() }); root.addEventListener('contextmenu', e => e.preventDefault())
    root.addEventListener('wheel', e => { if (!(e.target as Element).closest?.('.pop')) e.preventDefault() }, { passive: false })
    for (const el of [this.pad, this.pill]) { el.addEventListener('pointerenter', () => { this.over = true }); el.addEventListener('pointerleave', () => { this.over = false }) }
    root.addEventListener('pointerdown', e => {
      this.mine = true
      if (this.pop && !(e.target as Element).closest('.pop, [aria-expanded]')) this.shutPop()
      // With no test underneath, the keyboard comes along with the pen, so letters pressed next aren't typed into a note.
      if (!this.around.test) { const a = this.win.document.activeElement; if (a && a !== host && a !== this.win.document.body) { this.around.taking?.(); (a as HTMLElement).blur(); this.took = true } }
    }, true)
  }

  private listen() {
    const on = (t: EventTarget, type: string, f: (e: never) => void, o?: AddEventListenerOptions | boolean) => { t.addEventListener(type, f as EventListener, o); this.stops.push(() => t.removeEventListener(type, f as EventListener, o)) }
    on(window, 'keydown', this.key, true); on(window, 'keyup', this.keyUp, true)
    on(window, 'pointerdown', (e: PointerEvent) => {
      if (e.composedPath().includes(this.ui.host)) return
      this.mine = false; this.shutPop()
      // Something on the page was pressed. If it was "Next question", be quick about it.
      for (const ms of [90, 220, 380]) setTimeout(() => void this.watch(), ms)
    }, true)
    on(window, 'resize', () => { this.layout(); this.board.paintSoon() })
    // The key may be let go in another window, and then nobody says so here.
    on(window, 'blur', () => { if (this.board.space) { this.board.space = false; this.board.cursor() } })
    on(window, 'pagehide', () => void this.flush(true))
    on(document, 'visibilitychange', () => { this.ticked = performance.now(); if (document.hidden) void this.flush(true) })
    on(document, 'fullscreenchange', () => { this.attach(); setTimeout(() => this.attach(), 250) })
    const every = (ms: number, f: () => void) => { const t = setInterval(f, ms); this.stops.push(() => clearInterval(t)) }
    every(1000, this.tick); every(450, () => void this.watch())
    every(700, () => { if (!this.around.alive()) return this.orphaned(); if (this.state !== 'shut' && !this.board.busy) this.onTop() })
    this.stops.push(this.around.onCall(() => { if (window === top || !this.away) this.flip() }))
  }
  /** Chrome cut this copy off, because of an update. The new one takes its place; if none comes, it goes. */
  private orphaned() {
    if (!this.alive) return
    this.alive = false
    this.stops.forEach(f => f()); this.stops = []
    setTimeout(() => this.ui.host.remove(), 6000)
  }
  destroy() {
    void this.flush(true)
    this.alive = false
    this.stops.forEach(f => f()); this.stops = []
    this.sheets.forEach(s => { try { s.stop() } catch { /* gone already */ } })
    this.board.destroy(); this.ui.host.remove()
    if (window.__rough === this) window.__rough = undefined
  }

  /* ---------- where it stands ---------- */

  /** In full screen only what is inside the element that fills it can be seen, so go in there. */
  private attach() {
    let home: Element = document.documentElement, other: Element | null = null
    for (let f = document.fullscreenElement; f; ) {
      const inner = innerDoc(f)
      if (inner) { home = inner.documentElement; f = inner.fullscreenElement; continue }
      if (f.localName === 'iframe') other = f
      else if (!/^(video|img|canvas)$/.test(f.localName)) home = f
      break
    }
    // A copy made for a frame has done its work when the frame no longer fills the screen.
    if (window !== top && !document.fullscreenElement) return this.destroy()
    const { host } = this.ui, from = this.win
    if (host.parentNode !== home) home.append(host)
    if (this.win !== from) {
      // The keyboard goes to whichever page fills the screen.
      if (from !== window) { from.removeEventListener('keydown', this.key, true); from.removeEventListener('keyup', this.keyUp, true) }
      if (this.win !== window) { this.win.addEventListener('keydown', this.key, true); this.win.addEventListener('keyup', this.keyUp, true) }
    }
    if (!!other !== this.away) {
      this.away = !!other
      if (other && this.state !== 'shut') void this.flush().then(() => this.around.filled())
      if (!other) void loadSet(this.set.id).then(s => { if (s && this.alive) { this.set.sheets = s.sheets.map(o => Object.assign(this.set.sheets.find(x => x.id === o.id) ?? {}, o) as SheetRec); const l = s.sheets.find(x => x.id === s.last); if (l && l.id !== this.now?.rec.id) void this.open(this.set.sheets.find(x => x.id === l.id)!) } })
    }
    this.onTop(); this.layout()
  }
  /** The last of our hosts is the one on top. The pens put theirs down whenever they come out. */
  private onTop() {
    const { host } = this.ui, all = [...host.ownerDocument.querySelectorAll(`[${OURS}]`)].filter(e => e.parentNode === host.parentNode)
    if (all.length && all[all.length - 1] !== host) host.parentNode!.append(host)
    if (!host.isConnected) host.ownerDocument.documentElement.append(host)
  }

  private rect(): Rect {
    const p = this.prefs, W = this.win.innerWidth, H = this.win.innerHeight, m = EDGE, w = clamp(p.box.w, LEAST.w, W - 2 * m), t = clamp(p.box.h, LEAST.h, H - 2 * m)
    const side = clamp(p.side * W, LEAST.w, W - 2 * m), foot = clamp(p.foot * H, LEAST.h, H - 2 * m)
    switch (p.place) {
      case 'left': return { x: m, y: m, w: side, h: H - 2 * m }
      case 'right': return { x: W - side - m, y: m, w: side, h: H - 2 * m }
      case 'bottom': return { x: m, y: H - foot - m, w: W - 2 * m, h: foot }
      case 'full': return { x: m, y: m, w: W - 2 * m, h: H - 2 * m }
      default: return { x: m + clamp(p.box.x, 0, 1) * (W - w - 2 * m), y: m + clamp(p.box.y, 0, 1) * (H - t - 2 * m), w, h: t }
    }
  }
  /** Some pages enlarge or shrink everything in them. The sheet doesn't go along. */
  private even() {
    const { host } = this.ui, by = (host.parentElement as { currentCSSZoom?: number } | null)?.currentCSSZoom ?? 1, z = Math.abs(by - 1) < 0.001 ? '' : String(1 / by)
    if (host.style.zoom !== z) host.style.zoom = z
  }
  private layout() {
    this.even()
    const r = this.rect(), s = this.pad.style, open = this.state === 'open' && !this.away
    this.pad.hidden = !open; this.pill.hidden = this.state !== 'small' || this.away
    this.calc.el.hidden = !this.prefs.calc.open || this.state === 'shut' || this.away
    s.left = `${Math.round(r.x)}px`; s.top = `${Math.round(r.y)}px`; s.width = `${Math.round(r.w)}px`; s.height = `${Math.round(r.h)}px`
    this.pad.dataset.place = this.prefs.place
    const { pill } = this
    if (!pill.hidden) { const b = pill.getBoundingClientRect(); pill.style.left = `${Math.round(EDGE + this.prefs.pill.x * (this.win.innerWidth - b.width - 2 * EDGE))}px`; pill.style.top = `${Math.round(EDGE + this.prefs.pill.y * (this.win.innerHeight - b.height - 2 * EDGE))}px` }
    this.calc.place(); this.placePop()
  }
  private stand(place: Place) { this.keep({ place }); this.shutPop(); this.layout(); this.render() }
  /** Keep where it floats as shares of the room left over, so that it stays in its corner in a window of another size. */
  private float(x: number, y: number, w: number, t: number) {
    const W = this.win.innerWidth - w - 2 * EDGE, H = this.win.innerHeight - t - 2 * EDGE
    this.prefs.box = { x: W > 1 ? clamp((x - EDGE) / W, 0, 1) : 0, y: H > 1 ? clamp((y - EDGE) / H, 0, 1) : 0, w: Math.round(w), h: Math.round(t) }
  }
  private carry(e: PointerEvent) {
    const r0 = this.pad.getBoundingClientRect(), W = () => this.win.innerWidth, H = () => this.win.innerHeight, x0 = e.clientX, y0 = e.clientY
    let r = { x: r0.left, y: r0.top, w: r0.width, h: r0.height }, moved = false, to: Place | null = null
    this.shutPop(); this.hideTip()
    return (m: PointerEvent, done: boolean) => {
      if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) > 4) {
        moved = true; this.pad.classList.add('carried')
        // Pulled away from its side, it floats again at its own size, still under the pointer.
        if (this.prefs.place !== 'free') { const { w, h: t } = this.prefs.box, w1 = clamp(w, LEAST.w, W() - 16), h1 = clamp(t, LEAST.h, H() - 16); r = { x: x0 - ((x0 - r0.left) / r0.width) * w1, y: r0.top, w: w1, h: h1 }; this.prefs.place = 'free' }
      }
      if (moved) {
        this.float(r.x + m.clientX - x0, r.y + m.clientY - y0, r.w, r.h); this.layout()
        to = m.clientX < 3 ? 'left' : m.clientX > W() - 4 ? 'right' : m.clientY > H() - 4 ? 'bottom' : m.clientY < 3 ? 'full' : null
        this.ghost.hidden = !to || done
        if (to && !done) { const was = this.prefs.place; this.prefs.place = to; const g = this.rect(); this.prefs.place = was; Object.assign(this.ghost.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` }) }
      }
      if (!done) return
      this.pad.classList.remove('carried'); this.ghost.hidden = true
      if (moved && to) this.stand(to); else if (moved) { this.keep({}); this.render() }
    }
  }
  private puller(e: string) {
    const el = h('i', { class: `pull ${e}` })
    drag(el, d => {
      const r = this.pad.getBoundingClientRect(), x0 = d.clientX, y0 = d.clientY, { place } = this.prefs
      return (m, done) => {
        const W = this.win.innerWidth, H = this.win.innerHeight, dx = m.clientX - x0, dy = m.clientY - y0
        if (place === 'left' || place === 'right') this.prefs.side = clamp(r.width + (place === 'left' ? dx : -dx), LEAST.w, W - 16) / W
        else if (place === 'bottom') this.prefs.foot = clamp(r.height - dy, LEAST.h, H - 16) / H
        else {
          let { left: l, top: t, right: a, bottom: b } = r
          if (e.includes('w')) l = clamp(l + dx, EDGE, a - LEAST.w); if (e.includes('e')) a = clamp(a + dx, l + LEAST.w, W - EDGE)
          if (e.includes('n')) t = clamp(t + dy, EDGE, b - LEAST.h); if (e.includes('s')) b = clamp(b + dy, t + LEAST.h, H - EDGE)
          this.float(l, t, a - l, b - t)
        }
        this.layout(); if (done) this.keep({})
      }
    })
    return el
  }

  show() { this.state = 'open'; this.ticked = performance.now(); this.onTop(); this.layout(); this.render(); this.remember() }
  private shrink() { this.board.settle(); this.state = 'small'; this.over = false; this.shutPop(); this.hideTip(); this.layout(); this.render(); this.layout(); this.remember() }
  hide() {
    this.board.settle()
    this.state = 'shut'; this.over = this.mine = false; this.shutPop(); this.hideTip(); this.layout(); void this.flush(); this.remember()
    if (this.took) { this.took = false; this.around.shut?.() }
    if (window !== top) this.destroy()
  }
  /** The key that brings it out puts it away again. */
  flip() { if (this.state === 'open') this.hide(); else this.show() }
  /** A key pressed in another of our windows, such as a document in a tab. It is meant for the sheet if the pointer is there. */
  hear(e: KeyboardEvent) { if (e.type === 'keyup') this.keyUp(e); else this.key(e) }
  /** Something underneath was pressed, in a window whose presses can't be heard here. */
  left() { this.mine = false; this.shutPop() }
  private took = false
  /** The pointer is back on what is underneath. Whether the keyboard was taken from there and may go back. */
  release(): boolean {
    if (!this.took || this.ui.root.activeElement) return false
    this.took = false
    return true
  }
  private glass() {
    this.toast.classList.remove('on')
    if (this.prefs.clear > 0.04) this.keep({ clear: 0 })
    else { this.keep({ clear: this.prefs.glass }); this.say('The page shows through. Click the eye again for paper.') }
    this.board.restyle(); this.render()
  }

  /* ---------- settings ---------- */

  private keep(p: Partial<Prefs>) {
    Object.assign(this.prefs, p)
    clearTimeout(this.prefTimer)
    this.prefTimer = window.setTimeout(() => this.keepNow(), 250)
  }
  private keepNow() {
    if (!this.prefTimer) return
    clearTimeout(this.prefTimer); this.prefTimer = 0
    try { void kv.set({ 'rough:prefs': structuredClone(this.prefs) }).catch(() => {}) } catch { /* cut off by an update */ }
  }
  private setTool(tool: Tool) { this.board.settle(); this.keep({ tool }); if (tool !== 'select') this.board.pick([]); this.board.restyle(); this.render() }
  private setColour(c: string) {
    // With the select tool in hand a colour is for what is chosen. Otherwise it is for the pen.
    if (this.prefs.tool === 'select' && this.board.selection.size) return this.board.recolour(c)
    if (this.prefs.tool === 'marker') this.keep({ marker: { ...this.prefs.marker, color: c, finish: tinting(this.prefs.marker.finish) } })
    else { this.keep({ color: c, finish: tinting(this.prefs.finish) }); if (this.prefs.tool !== 'pen' && this.prefs.tool !== 'text') this.setTool('pen') }
    this.render()
  }

  /** Have the pen or highlighter in hand write in gold, chalk or cloth, or make what is chosen of it. */
  private make(id: string | undefined) {
    const p = this.prefs, f = finishOf(id), finish = f?.id ?? ''
    if (this.picked.length) return this.board.dress(id)
    if (p.tool === 'marker') this.keep({ marker: { ...p.marker, finish, ...(f && !f.tinted && { color: standIn(f, true) }) } })
    else { this.keep({ finish, ...(f && !f.tinted && { color: f.base }) }); if (p.tool !== 'pen' && p.tool !== 'text') this.setTool('pen') }
    this.render()
  }
  /** What is chosen, as far as it has a colour. */
  private get picked() { return this.prefs.tool === 'select' ? this.board.chosen.filter(inky) : [] }
  /** What the panel of colours and textures is about just now. */
  private get colours(): Colours {
    const p = this.prefs, picked = this.picked, one = picked[0], bright = one ? picked.every(isMarker) : p.tool === 'marker'
    const base = { color: one?.color ?? (bright ? p.marker.color : p.color), finish: (one ? one.finish : bright ? p.marker.finish : p.finish) || undefined, made: true, picked: !!one }
    if (bright) return { ...base, ...swipe(one?.type === 'stroke' ? one.size : p.marker.size), dark: false, shades: PALE }
    const words = picked.find(i => i.type === 'text'), ink = picked.filter((i): i is Stroke => i.type === 'stroke' && !isMarker(i)), some = opening(ink)
    const sample = words?.type === 'text' ? [sampleText(words.text, words)] : p.tool === 'text' ? [sampleText('Rough', { font: 'sans' })] : some.length ? some : [loops(p.pen, p.size)]
    return { ...base, sample, about: words?.id ?? (some.length ? some.map(i => i.id).join() : `${p.tool} ${p.pen} ${p.size}`), dark: p.dark, turns: p.dark, shades: SHADES.slice(0, -1) }
  }

  /* ---------- what the buttons show ---------- */

  private renderSoon() { this.rendering ||= requestAnimationFrame(() => this.render()) }
  private render() {
    cancelAnimationFrame(this.rendering); this.rendering = 0
    if (!this.set) return // still starting
    const p = this.prefs, rec = this.now?.rec, l = inOrder(this.set.sheets), i = l.findIndex(s => s === rec), { doc } = this.board
    this.dark = this.around.dark?.() ?? this.dark
    for (const el of [this.pad, this.pill, this.calc.el, this.tip, this.toast, this.acts, this.pop]) el?.classList.toggle('dark', this.dark)
    this.pad.classList.toggle('night', p.dark); this.pad.classList.toggle('glass', p.clear > 0.04)
    for (const t of ['pen', 'marker', 'eraser', 'text', 'select', 'hand']) { const b = this.btn.get(t)!, on = p.tool === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)) }
    this.btn.get('pen')!.style.setProperty('--c', p.color)
    this.btn.get('undo')!.disabled = !doc.canUndo; this.btn.get('redo')!.disabled = !doc.canRedo
    this.btn.get('prev')!.disabled = i <= 0; this.btn.get('next')!.disabled = i < 0 || i >= l.length - 1
    this.btn.get('calc')!.classList.toggle('on', p.calc.open); this.btn.get('eye')!.classList.toggle('on', p.clear > 0.04)
    const full = this.btn.get('full')!; full.innerHTML = p.place === 'full' ? ICONS.free : ICONS.full; full.setAttribute('aria-label', p.place === 'full' ? 'Float again' : 'Fill the window')
    this.name.firstElementChild!.textContent = rec ? nameOf(rec, this.set) : ''
    this.pill.lastElementChild!.textContent = rec?.q ? nameOf(rec, this.set) : 'Rough'
    this.showTime()
    this.zoom.hidden = Math.abs(this.board.k - 1) < 0.005; this.zoom.textContent = `${Math.round(this.board.k * 100)}%`
    this.renderInks(); this.board.cursor()
    if (this.popKind === 'color') this.palette?.set(this.colours)
    const box = this.board.handleBox
    this.acts.hidden = !box; this.colour.hidden = !this.picked.length
    if (box) {
      const a = this.acts.getBoundingClientRect(), above = box.y - a.height - 12
      this.acts.style.left = `${clamp(box.x + box.w / 2 - a.width / 2, 6, this.board.w - a.width - 6)}px`
      this.acts.style.top = `${above > 6 ? above : clamp(box.y + box.h + 14, 6, this.board.h - a.height - 6)}px`
    }
  }
  private renderInks() {
    const p = this.prefs, bright = p.tool === 'marker', list = bright ? BRIGHT.slice(0, 5) : p.inks, now = p.tool === 'select' && this.board.selection.size ? (this.picked[0] ?? { color: '' }).color : bright ? p.marker.color : p.color, f = finishOf(this.colours.finish), own = !!f && !f.tinted, key = `${list}${now}${p.dark}${f?.id}${bright}`
    if (this.inks.dataset.key === key) return
    this.inks.dataset.key = key
    const other = !!now && (own || !list.includes(now)), seen = f && now ? h('canvas', { width: 36, height: 36 }) : null
    if (seen) swatch(seen, f!.id, now, this.picked[0] ? isMarker(this.picked[0]) : bright)
    this.dye.classList.toggle('on', other); this.dye.style.cssText = other && !own ? `--c:${now}` : ''; this.dye.replaceChildren(...(seen ? [seen] : []))
    this.inks.replaceChildren(...list.map((c, i) => h('button', { class: `ink${c === now && !own ? ' on' : ''}`, type: 'button', style: `--c:${p.dark && !bright && luminance(c) < 0.45 ? pale(c) : c}`, 'aria-label': `Colour ${i + 1}`, 'aria-pressed': c === now && !own, onclick: () => this.setColour(c) })), this.dye)
  }

  say(msg: string, undo?: Undo, stay = undo ? 6000 : 3200) {
    clearTimeout(this.toastTimer)
    this.toast.replaceChildren(h('span', {}, msg), ...(undo ? [h('button', { type: 'button', onclick: () => { this.toast.classList.remove('on'); undo.run() } }, undo.label)] : []))
    this.toast.classList.toggle('high', this.board.low); this.toast.classList.add('on')
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('on'), stay)
  }
  private showTip(b: HTMLElement, key?: string) {
    if (this.pop) return
    clearTimeout(this.tipTimer)
    this.tipTimer = window.setTimeout(() => {
      this.tip.replaceChildren(b.getAttribute('aria-label')!, ...(key ? [h('kbd', {}, key)] : []))
      this.tip.classList.add('on')
      const r = b.getBoundingClientRect(), t = this.tip.getBoundingClientRect(), up = r.top - t.height - 9
      this.tip.style.left = `${clamp(r.left + r.width / 2 - t.width / 2, 6, this.win.innerWidth - t.width - 6)}px`; this.tip.style.top = `${up > 4 ? up : r.bottom + 9}px`
    }, this.tip.classList.contains('on') ? 0 : 400)
  }
  private hideTip() { clearTimeout(this.tipTimer); this.tip.classList.remove('on') }

  /* ---------- menus ---------- */

  private shutPop(): boolean {
    if (!this.pop) return false
    this.pop.remove(); this.pop = null; this.popKind = null
    if (this.spot) { const r = this.pad.getBoundingClientRect(), { x, y } = this.spot; this.spot = null; this.over = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom }
    this.popFrom?.removeAttribute('aria-expanded'); this.popFrom = null
    return true
  }
  private toggle(kind: Pop, from: HTMLElement) {
    const same = this.popKind === kind
    this.shutPop(); this.hideTip()
    if (same) return
    this.pop = h('div', { class: 'pop rough', role: 'dialog', 'aria-label': 'Options' })
    this.pop.classList.toggle('dark', this.dark)
    this.popKind = kind; this.popFrom = from
    from.setAttribute('aria-expanded', 'true')
    this.ui.root.append(this.pop)
    // The keys are for the sheet while the pointer is on its panel, wherever that stands.
    const here = (e: PointerEvent) => { this.over = true; this.spot = { x: e.clientX, y: e.clientY } }
    this.pop.addEventListener('pointerenter', here); this.pop.addEventListener('pointermove', here); this.pop.addEventListener('pointerleave', () => { this.over = false; this.spot = null })
    this.fill()
  }
  private placePop() {
    if (!this.pop || !this.popFrom) return
    const r = this.pop.getBoundingClientRect(), b = this.popFrom.getBoundingClientRect(), up = b.top - r.height - 10, down = b.bottom + 10, H = this.win.innerHeight, W = this.win.innerWidth, s = this.pop.style
    const place = (x: number, y: number) => { s.left = `${clamp(x, 8, W - r.width - 8)}px`; s.top = `${clamp(y, 8, H - r.height - 8)}px` }, mid = b.left + b.width / 2 - r.width / 2
    if (down + r.height < H - 8) return place(mid, down)
    if (up > 8) return place(mid, up)
    // Too tall for either, so it stands beside the sheet, clear of the button that opened it.
    const a = this.pad.getBoundingClientRect()
    place(a.left - r.width - 10 > 8 ? a.left - r.width - 10 : a.right + r.width + 10 < W ? a.right + 10 : b.left - r.width - 10 > 8 ? b.left - r.width - 10 : mid, b.bottom - r.height)
  }
  private fill() {
    const p = this.prefs, pop = this.pop!, kids: Node[] = [], again = () => { this.fill(); this.board.restyle(); this.render() }
    const choice = <T extends string>(label: string, options: [T, string][], now: T | null, set: (v: T) => void) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, ...options.map(([v, text]) => h('button', { type: 'button', 'aria-pressed': v === now, onclick: () => { set(v); if (this.pop) again() } }, text)))
    const flip = (label: string, on: boolean, set: (v: boolean) => void, why?: string) => h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': on, onclick: () => { set(!on); again() } }, h('span', {}, label, ...(why ? [h('small', {}, why)] : [])), h('i'))
    const item = (label: string, why: string | undefined, run: () => void) => h('button', { type: 'button', class: 'item', onclick: run }, h('span', {}, label, ...(why ? [h('small', {}, why)] : [])))
    /** Our own slider, because the browser's would take the keyboard from the page. */
    const slide = (label: string, lo: number, hi: number, by: number, v: number, set: (v: number) => void, show: (v: number) => string) => {
      const out = h('output', {}, show(v)), bar = h('div', { class: 'slide', role: 'slider', 'aria-label': label, 'aria-valuemin': lo, 'aria-valuemax': hi }, h('i'))
      const put = (n: number) => { bar.style.setProperty('--at', `${((n - lo) / (hi - lo)) * 100}%`); bar.style.setProperty('--n', String((n - lo) / (hi - lo))); bar.setAttribute('aria-valuenow', String(n)); out.textContent = show(n) }
      drag(bar, e => { const r = bar.getBoundingClientRect(), go = (m: PointerEvent) => { const n = clamp(Math.round((lo + clamp((m.clientX - r.left - 9) / (r.width - 18), 0, 1) * (hi - lo)) / by) * by, lo, hi); put(n); set(n); this.board.restyle(); this.render() }; go(e); return go })
      put(v)
      return h('div', { class: 'row' }, h('span', {}, label), bar, out)
    }
    const colours = (list: string[], now: string, set: (c: string) => void) => h('div', { class: 'many' }, ...list.map(c => h('button', { class: `ink${c === now ? ' on' : ''}`, type: 'button', style: `--c:${p.dark && luminance(c) < 0.45 ? pale(c) : c}`, 'aria-label': c, 'aria-pressed': c === now, onclick: () => { set(c); again() } })))
    /** The way to the panel of colours and textures, with what is in hand to be seen on it. */
    const dyes = () => {
      const now = this.colours, f = finishOf(now.finish), b = item('Colours and textures', f?.name, () => { this.popKind = 'color'; this.fill() }), dot = h('i', { class: 'dyed', style: `--c:${now.color}` })
      if (f) { const c = h('canvas', { width: 48, height: 48 }); swatch(c, f.id, now.color, !!now.under); dot.append(c) }
      b.append(dot); return b
    }
    const count = (label: string, v: number, lo: number, hi: number, set: (v: number) => void) => h('div', { class: 'count' }, h('span', {}, label), h('button', { type: 'button', 'aria-label': `Fewer ${label}`, onclick: () => { set(clamp(v - 1, lo, hi)); again() } }, '−'), h('b', {}, String(v)), h('button', { type: 'button', 'aria-label': `More ${label}`, onclick: () => { set(clamp(v + 1, lo, hi)); again() } }, '+'))

    switch (this.popKind) {
      case 'pen':
        kids.push(choice('Pen', [['ball', 'Ballpoint'], ['fountain', 'Fountain'], ['pencil', 'Pencil']], p.pen, pen => this.keep({ pen })),
          slide('Thickness', 1, 12, 0.2, p.size, size => this.keep({ size: Math.round(size * 10) / 10 }), v => v.toFixed(1)),
          dyes(), colours(PALETTE, p.color, c => { this.keep({ color: c, finish: tinting(p.finish), inks: p.inks.includes(c) ? p.inks : [...p.inks.slice(0, 4), c] }) }))
        break
      case 'marker':
        kids.push(slide('Thickness', 6, 48, 1, p.marker.size, size => this.keep({ marker: { ...p.marker, size } }), String), dyes(), colours(BRIGHT, p.marker.color, color => this.keep({ marker: { ...p.marker, color, finish: tinting(p.marker.finish) } })))
        break
      case 'color':
        this.palette ??= new Palette({ ink: c => { if (c) this.setColour(c); this.again() }, make: id => { this.make(id); this.again() }, few: true })
        this.palette.set(this.colours); kids.push(this.palette.el)
        break
      case 'eraser':
        kids.push(choice('Eraser', [['no', 'Whole strokes'], ['yes', 'Only where I rub']], p.eraser.precise ? 'yes' : 'no', v => this.keep({ eraser: { ...p.eraser, precise: v === 'yes' } })),
          ...(p.eraser.precise ? [slide('Size', 8, 90, 1, p.eraser.size, size => this.keep({ eraser: { ...p.eraser, size } }), String)] : []),
          item('Clear this sheet', undefined, () => { this.shutPop(); this.board.clear() }))
        break
      case 'frames': {
        const one = this.sizing
        if (one) {
          // How many rows it has, and whatever else there is to choose, before it is drawn.
          const v = (this.sizes[one.id] ??= {}), set = (k: string, x: string | number | boolean) => { v[k] = x }, now = new V(one.asks!, { v })
          kids.push(h('h2', {}, one.name), h('div', { class: 'view' }, small(one.make(p, v) as Item[], 372, 190, this.dark)),
            ...one.asks!.filter(a => !a.when || a.when(now)).map(a => a.t === 'num' ? h('div', { class: 'grid' }, count(a.label.toLowerCase(), now.n(a.k), a.min, Math.min(a.max, 40), n => set(a.k, n))) : a.t === 'pick' ? choice(a.label, a.of.map(o => [o[0], o[1]] as [string, string]), now.s(a.k), x => set(a.k, x)) : flip(a.label, now.b(a.k), x => set(a.k, x))),
            h('div', { class: 'under' }, h('button', { type: 'button', class: 'go', onclick: () => this.lay(one) }, 'Draw it'), h('button', { type: 'button', class: 'go', onclick: () => { this.sizing = null; again() } }, 'All of them')))
          break
        }
        const tile = (f: Frame) => h('div', { class: 'form' }, h('button', { type: 'button', 'aria-label': f.name, onclick: () => this.lay(f) }, small(f.make(p, this.sizes[f.id]) as Item[], 74, 46, this.dark), h('span', {}, f.name)), ...(f.asks?.length ? [h('button', { type: 'button', class: 'size', title: 'How many rows and so on', 'aria-label': `Size: ${f.name}`, html: ICONS.sizes, onclick: () => { this.sizing = f; again() } })] : []))
        kids.push(h('div', { class: 'forms' }, h('div', { class: 'frames' }, ...FRAMES.filter(f => f.id !== 'table').map(tile)), ...GROUPS.flatMap(g => [h('h3', {}, g.name), h('div', { class: 'frames' }, ...g.of.map(tile))])),
          h('hr'), h('div', { class: 'grid' }, count('columns', p.cols, 1, 20, cols => this.keep({ cols })), count('rows', p.rows, 1, 20, rows => this.keep({ rows })), h('button', { type: 'button', class: 'go', onclick: () => this.lay(FRAMES.find(f => f.id === 'table')!) }, 'Draw table')))
        break
      }
      case 'more': {
        const keep = this.around.keep?.()
        kids.push(
          choice('Paper', [['squares', 'Squared'], ['ruled', 'Ruled'], ['dots', 'Dotted'], ['plain', 'Plain']] as [Paper, string][], p.paper, paper => this.keep({ paper })),
          choice('Paper colour', [['light', 'White paper'], ['dark', 'Dark paper']], p.dark ? 'dark' : 'light', v => this.keep({ dark: v === 'dark' })),
          slide('See-through', 0, 100, 5, Math.round(p.clear * 100), v => this.keep({ clear: v / 100, ...(v > 4 && { glass: v / 100 }) }), v => `${v}%`),
          choice('Where it stands', [['free', 'Float'], ['left', 'Left'], ['right', 'Right'], ['bottom', 'Bottom'], ['full', 'Full']] as [Place, string][], p.place, place => this.stand(place)),
          h('hr'),
          ...(this.around.test ? [flip('A sheet for each question', p.follow, follow => { this.keep({ follow }); this.last = null }, this.last ? `The page is on question ${this.last.n}` : 'Turns to the right sheet when the question changes')] : []),
          flip(this.around.test ? 'Time on each question' : 'Time on each sheet', p.times, times => this.keep({ times })),
          flip('Tidy shapes, scribble to erase', p.shapes && p.scribble, v => this.keep({ shapes: v, scribble: v }), 'Hold still at the end of a stroke'),
          h('hr'),
          ...(keep ? [item(keep.label, keep.why, () => void this.keepPhoto(keep))] : []),
          item('Save every sheet as a PDF', this.around.test ? 'With the time you spent on each question' : 'In Downloads', () => void this.savePdf()),
          item('Copy this sheet as a picture', undefined, () => void this.copyPhoto()),
          item('Earlier rough work', undefined, () => { this.popKind = 'sets'; this.fill() }),
          item('Start fresh sheets', 'These are kept under earlier rough work', () => void this.startFresh()),
          item('Keyboard shortcuts', undefined, () => { this.popKind = 'keys'; this.fill() }))
        break
      }
      case 'sheets': void this.fillSheets(pop); break
      case 'sets': void this.fillSets(pop); break
      case 'keys':
        kids.push(h('h2', {}, 'While the pointer is on the sheet'), h('dl', {}, ...([['P', 'Pen'], ['H', 'Highlighter'], ['E', 'Eraser'], ['T', 'Type'], ['S', 'Select'], ['Space', 'Move the paper'], ['1 – 5', 'Colours'], ['D', 'Colours and textures'], ['[  ]', 'Thinner, thicker'], ['⌘Z', 'Undo'], ['⇧⌘Z', 'Redo'], ['N', 'Another sheet'], ['←  →', 'Turn sheets'], ['C', 'Calculator'], ['K', 'K-maps, tables'], ['F', 'Copy a figure'], ['⌘C  ⌘V', 'Copy, paste'], ['R', 'Put it away']] as const).flatMap(([k, v]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, v)])),
          h('p', {}, this.around.how))
    }
    pop.dataset.kind = this.popKind!
    if (kids.length) pop.replaceChildren(...kids)
    this.placePop()
  }
  /** Something was chosen in the panel of colours and textures. */
  private again() { this.board.restyle(); this.render() }
  /** The form whose size is being chosen, and the sizes chosen so far. */
  private sizing: Frame | null = null
  private sizes: Record<string, Vals> = {}
  private lay(f: Frame) { this.shutPop(); this.sizing = null; this.hint.hidden = true; this.board.lay(f.make(this.prefs, this.sizes[f.id])); if (this.prefs.tool === 'eraser' || this.prefs.tool === 'hand') this.setTool('pen') }

  private async fillSheets(pop: HTMLElement) {
    const list = inOrder(this.set.sheets), far = list.filter(r => !this.sheets.has(r.id)), inks = far.length ? await kv.getMany<{ items: Item[] }>(far.map(r => sheetKey(r.id))) : {}
    const itemsOf = (r: SheetRec) => this.sheets.get(r.id)?.doc.items ?? inks[sheetKey(r.id)]?.items ?? []
    if (await loadPictures(list.flatMap(r => [...itemsOf(r)]).filter(i => i.type === 'image'))) { /* they are ready now */ }
    if (this.pop !== pop || this.popKind !== 'sheets') return
    pop.replaceChildren(
      h('div', { class: 'tiles' }, ...list.map(r => {
        const items = itemsOf(r), on = r === this.now?.rec
        return h('div', { class: `tile${on ? ' on' : ''}` },
          h('button', { type: 'button', class: 'open', 'aria-label': nameOf(r, this.set), 'aria-current': on, onclick: () => { this.shutPop(); void this.open(r) } }, small(items, 92, 68, this.dark && this.prefs.dark, this.prefs.dark), h('span', {}, h('b', {}, nameOf(r, this.set)), ...(this.prefs.times && r.ms > 999 ? [h('small', {}, clock(r.ms))] : []))),
          h('button', { type: 'button', class: 'bin', 'aria-label': `Delete ${nameOf(r, this.set)}`, html: ICONS.bin, onclick: () => void this.discard(r) }))
      })),
      h('div', { class: 'under' }, h('button', { type: 'button', class: 'go', onclick: () => { this.shutPop(); this.another() } }, 'Another sheet'), h('button', { type: 'button', class: 'go', onclick: () => void this.savePdf() }, 'Save all as PDF')))
    this.placePop()
    pop.querySelector('.tile.on')?.scrollIntoView({ block: 'nearest' })
  }
  private async fillSets(pop: HTMLElement) {
    const list = (await allSets()).filter(s => s.id !== this.set.id && s.sheets.some(x => x.n))
    if (this.pop !== pop || this.popKind !== 'sets') return
    const day = (t: number) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    pop.replaceChildren(h('h2', {}, 'Earlier rough work'), ...(list.length ? [h('div', { class: 'sets' }, ...list.map(s => {
      const n = s.sheets.filter(x => x.n).length
      const bin = h('button', { type: 'button', class: 'bin', 'aria-label': `Delete ${s.title}`, html: ICONS.bin, onclick: () => {
        if (!bin.classList.contains('sure')) { bin.classList.add('sure'); bin.textContent = 'Delete?'; return }
        void dropSet(s).then(() => this.fill())
      } })
      return h('div', { class: 'set' }, h('button', { type: 'button', class: 'item', onclick: () => void this.bring(s) }, h('span', {}, s.title, h('small', {}, `${day(s.updated)}, ${n} sheet${n === 1 ? '' : 's'}`))), bin)
    }))] : [h('p', {}, 'Nothing yet. Sheets from other tests are kept here.')]))
    this.placePop()
  }
  private async bring(s: SetRec) {
    this.shutPop(); await this.flush()
    this.take(s)
    this.last = this.prefs.follow ? await this.find() : null
    const q = this.last && s.sheets.find(x => x.q === this.last!.n && alike(x.words, this.last!.words))
    await this.open(q ?? s.sheets.find(x => x.id === s.last) ?? inOrder(s.sheets)[0] ?? this.fresh())
    this.say(`Opened ${s.title.length > 40 ? `${s.title.slice(0, 38)}…` : s.title}.`)
  }
  private async startFresh() {
    this.shutPop(); await this.flush()
    const now = Date.now()
    this.take({ id: uid(), ...this.around.place(), made: now, updated: now, sheets: [] })
    const f = this.prefs.follow ? await this.find() : null
    if (f) { this.last = f; await this.openFor(f) } else await this.open(this.fresh())
    this.say('Fresh sheets. The others are under earlier rough work.')
  }

  /* ---------- taking things out and in ---------- */

  private async savePdf() {
    this.shutPop()
    await this.flush()
    if (![...this.sheets.values()].some(s => s.doc.size) && !this.set.sheets.some(s => s.n)) return this.say('Nothing is written yet.')
    this.say('Saving…', undefined, 60000)
    try { const n = await this.around.pdf(this.set.id, this.prefs.times); this.say(`Saved ${n} sheet${n === 1 ? '' : 's'} in Downloads.`) } catch (e) { this.say((e as Error).message || 'That could not be saved.') }
  }
  private async copyPhoto() {
    this.shutPop(); this.board.settle()
    if (!this.board.doc.size) return this.say('Nothing is written yet.')
    try { if (!navigator.clipboard?.write) throw 0; await navigator.clipboard.write([new ClipboardItem({ 'image/png': this.board.photo() })]); this.say('Copied. Paste it anywhere.') } catch { this.say('It can’t be copied here. Save it as a PDF instead.') }
  }
  /** Out of the rough work and into the notes, where it stays. */
  private async keepPhoto(to: { run(picture: Blob): Promise<string> }) {
    this.shutPop(); this.board.settle()
    if (!this.board.doc.size) return this.say('Nothing is written yet.')
    try { this.say(await to.run(await this.board.photo())) } catch (e) { this.say((e as Error).message || 'That didn’t work.') }
  }
  /** Drag round a figure on the page, and it is on the sheet to be written on. */
  private async snip() {
    if (this.away || this.win.document.querySelector('.rough-veil')) return
    this.shutPop(); this.hideTip()
    const { root, host } = this.ui, veil = h('div', { class: 'veil' }), box = h('div', { class: 'cut' })
    veil.append(h('p', {}, 'Drag round what you want on your sheet. Esc to stop.'), box)
    this.pad.classList.add('aside'); this.calc.el.classList.add('aside')
    root.append(veil)
    const r = await new Promise<Rect | null>(done => {
      const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end(null) } }, win = this.win
      const end = (x: Rect | null) => { win.removeEventListener('keydown', esc, true); done(x) }
      win.addEventListener('keydown', esc, true)
      drag(veil, e => (m, up) => {
        const x = Math.min(e.clientX, m.clientX), y = Math.min(e.clientY, m.clientY), w = Math.abs(e.clientX - m.clientX), t = Math.abs(e.clientY - m.clientY)
        Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${t}px` }); veil.classList.add('cutting')
        if (up) end(w > 8 && t > 8 ? { x, y, w, h: t } : null)
      })
    })
    veil.remove()
    const back = () => { this.pad.classList.remove('aside'); this.calc.el.classList.remove('aside'); hidden.forEach(e => e.style.removeProperty('visibility')) }
    // Our own trays are no part of the page.
    const hidden = [host, ...document.querySelectorAll<HTMLElement>(`[${OURS}=ui], [${OURS}=live]`)]
    if (!r) return back()
    hidden.forEach(e => e.style.setProperty('visibility', 'hidden', 'important'))
    try {
      await new Promise<void>(f => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(f, 60))))
      const seen = await this.around.view()
      back()
      const img = await createImageBitmap(seen), k = img.width / this.win.innerWidth
      const c = new OffscreenCanvas(Math.max(1, Math.round(r.w * k)), Math.max(1, Math.round(r.h * k)))
      c.getContext('2d')!.drawImage(img, -Math.round(r.x * k), -Math.round(r.y * k)); img.close()
      const blob = await c.convertToBlob({ type: 'image/webp', quality: 0.95 }), id = uid()
      const text = await new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result as string); f.onerror = () => no(f.error); f.readAsDataURL(blob) })
      await kv.set({ [pictureKey(id)]: text })
      this.board.lay([{ type: 'image', at: { x: 0, y: 0 }, w: r.w, h: r.h, src: id, color: '#000000' }])
      if (this.prefs.tool === 'hand') this.setTool('pen')
    } catch (e) { back(); this.say((e as Error).message || 'The picture couldn’t be taken. Try again.') }
  }

  /* ---------- keys ---------- */

  /** Something on the page is being typed into, so letters are its own. */
  private get typing(): boolean {
    let a: Element | null = this.win.document.activeElement
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
    if (!this.around.test && a?.localName === 'iframe') a = innerDoc(a)?.activeElement ?? a
    if (!a || a === this.ui.host) return false
    return (a as HTMLElement).isContentEditable || a.localName === 'textarea' || a.localName === 'select' || (a.localName === 'input' && TEXTY.test((a as HTMLInputElement).type))
  }
  /** Keys are meant for the sheet. The pens on the page ask this before taking one for themselves. */
  get listening() { return this.alive && this.state === 'open' && !this.away && (this.over || this.calc.over) && !this.typing }

  private key = (e: KeyboardEvent) => {
    if (!this.alive || this.state === 'shut' || this.away || !(this.over || this.calc.over)) return
    const k = e.key, l = k.toLowerCase(), mod = e.metaKey || e.ctrlKey, done = () => { e.preventDefault(); e.stopImmediatePropagation() }
    // Undo right after a stroke is meant for the stroke, wherever the caret was left blinking.
    if (mod && l === 'z' && this.mine && this.state === 'open' && !this.ui.root.activeElement) { if (e.shiftKey) this.board.doc.redo(); else this.board.doc.undo(); return done() }
    if (this.typing) return
    if (this.calc.over && !mod && !e.altKey && this.calc.type(k)) return done()
    if (this.state !== 'open') return
    if (mod && l === 'c' && this.board.selection.size) { this.clip = this.board.chosen; this.say('Copied.'); return done() }
    if (mod && l === 'v' && this.clip.length) { this.board.paste(this.clip); return done() }
    if (mod || e.altKey) return
    if (k === ' ') { if (!this.board.space) { this.board.space = true; this.board.cursor() } return done() }
    if (k === 'Escape') { if (this.shutPop()) return done(); if (this.board.selection.size) { this.board.pick([]); done() } return }
    if (k === 'Delete' || k === 'Backspace') { if (this.board.selection.size) this.board.removeChosen(); return done() }
    if (k === '[' || k === ']') { this.thicker(k === ']' ? 1 : -1); return done() }
    if (/^[1-5]$/.test(k)) { this.setColour((this.prefs.tool === 'marker' ? BRIGHT : this.prefs.inks)[+k - 1]); return done() }
    const run: Record<string, () => void> = {
      p: () => this.setTool('pen'), h: () => this.setTool('marker'), e: () => this.setTool('eraser'), s: () => this.setTool('select'), t: () => this.setTool('text'), n: () => this.another(), r: () => this.hide(), c: () => this.calc.toggle(), f: () => void this.snip(),
      k: () => this.toggle('frames', this.btn.get('frames')!), d: () => this.toggle('color', this.dye), arrowleft: () => this.step(-1), arrowright: () => this.step(1),
    }
    if (l in run && !e.repeat) { run[l](); done() } else if (l in run) done()
  }
  private keyUp = (e: KeyboardEvent) => { if (e.key === ' ' && this.board.space) { this.board.space = false; this.board.cursor(); e.preventDefault(); e.stopImmediatePropagation() } }
  private thicker(d: number) {
    const p = this.prefs
    if (p.tool === 'marker') this.keep({ marker: { ...p.marker, size: clamp(p.marker.size + d * 2, 6, 48) } })
    else if (p.tool === 'eraser') this.keep({ eraser: { ...p.eraser, size: clamp(p.eraser.size + d * 4, 8, 90) } })
    else this.keep({ size: clamp(Math.round((p.size + d * 0.4) * 10) / 10, 1, 12) })
    this.render(); this.board.restyle()
  }
}

/** What a texture leaves when a colour is chosen: one that takes the ink's colour stays, and one that brings its own goes. */
const tinting = (finish: string) => (ownColours(finish) ? '' : finish)
const pale = (c: string) => atNight({ id: '', z: 0, layer: 'page', type: 'stroke', pen: 'ball', color: c, size: 1, alpha: 1, pts: [], sim: false, smooth: 0 }).color
/** Ink drawn small, for a button or a card. */
function small(items: readonly Item[], w: number, t: number, onDark: boolean, paper = false): HTMLCanvasElement {
  const c = h('canvas', { width: w * 2, height: t * 2, style: `width:${w}px;height:${t}px` }), x = c.getContext('2d')!, b = items.reduce<Rect | null>((r, i) => union(r, bounds(i)), null)
  c.classList.toggle('night', paper)
  if (!b) return c
  const k = Math.min((w - 8) / b.w, (t - 8) / b.h, 0.6) * 2
  x.setTransform(k, 0, 0, k, w - (b.x + b.w / 2) * k, t - (b.y + b.h / 2) * k)
  const bright = (i: Item): boolean => isMarker(i)
  for (const i of items) if (bright(i)) paint(x, i)
  // Fine lines would vanish at this size.
  for (const i of items) if (!bright(i)) { const s = onDark ? atNight(i) : i; paint(x, s.type === 'stroke' ? { ...s, size: Math.max(s.size, 1.6 / k) } : s) }
  return c
}
