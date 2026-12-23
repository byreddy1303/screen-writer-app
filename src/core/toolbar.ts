import { ICON, penSvg, SHAPE_ICON } from './art'
import { BORDERS, edgeTile, motifPath, MOTIFS, tileSvg, WAYS, type Border } from './cloth'
import { loadFace, luminance, paint } from './paint'
import { hasInside, isWave, make, nameOf, SHAPES, type Looks } from './shapes'
import { isPen, PENS } from './types'
import { drawnIn, FACES } from './faces'
import { FONTS, type FontKind, type PenKind, type Prefs, type Rect, type Tool } from './types'
import type { Action, Writer } from './writer'

const NAMES: Record<Tool, [string, string?]> = {
  fountain: ['Fountain pen', 'P'], ball: ['Ballpoint'], pencil: ['Pencil'], brush: ['Brush'], nib: ['Calligraphy pen'], chalk: ['Chalk'],
  marker: ['Highlighter', 'H'], area: ['Free-form highlight', 'A'], eraser: ['Eraser', 'E'], select: ['Select and move', 'S'], shape: ['Shapes', 'G'], text: ['Text', 'T'],
  note: ['Sticky note', 'N'], cover: ['Cover, tap to reveal', 'C'], laser: ['Laser pointer', 'L'], fade: ['Fading ink', 'F'], spot: ['Spotlight', 'O'], stamp: ['Block prints and borders', 'B'],
}
const FONT_NAMES: [FontKind, string][] = [['sans', 'Plain'], ['hand', 'Handwritten'], ['serif', 'Book'], ['mono', 'Code']]

type Pop = 'pen' | 'area' | 'stamp' | 'shape' | 'eraser' | 'text' | 'note' | 'faces' | 'color' | 'save' | 'more' | 'keys'

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'html') el.innerHTML = v as string
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener)
    else if (typeof v === 'boolean' && !k.startsWith('aria')) el.toggleAttribute(k, v)
    else el.setAttribute(k, String(v))
  }
  el.append(...kids)
  return el
}

/** A short length of border, drawn as a button's face. */
const strip = (b: Border, way: number, w = 108, tall = 24) => {
  const t = edgeTile(b), c = WAYS[way].c, id = `e${b}${way}`
  return `<svg width="${w}" height="${tall}" viewBox="0 0 ${(w * t.h) / tall} ${t.h}"><defs><pattern id="${id}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse">${tileSvg(t, c)}</pattern></defs><rect width="100%" height="100%" fill="${c[0]}"/><rect width="100%" height="100%" fill="url(#${id})"/></svg>`
}

export class Toolbar {
  readonly el = h('div', { class: 'bar', role: 'toolbar', 'aria-label': 'Screen Writer tools' })
  private tip = h('div', { class: 'tip', 'aria-hidden': 'true' })
  private acts = h('div', { class: 'acts', role: 'toolbar', 'aria-label': 'Selection', hidden: true })
  private toastEl = h('div', { class: 'toast', role: 'status' })
  /** The parts of the window where the pointer is meant for us: the tray, and a message while it shows. */
  get zone(): Rect[] {
    return [this.el, this.toastEl].filter(e => (e === this.el ? this.shown : e.classList.contains('on'))).map(e => e.getBoundingClientRect()).map(r => ({ x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 }))
  }
  private pop: HTMLElement | null = null
  private popKind: Pop | null = null
  private popFrom: HTMLElement | null = null
  private btn = new Map<string, HTMLButtonElement>()
  private inks = h('div', { class: 'inks' })
  private slides = h('div', { class: 'group slides', role: 'group', 'aria-label': 'Slides' })
  private count = h('output', { class: 'count' })
  private toastTimer = 0
  private tipTimer = 0
  shown = false
  /** The window is too short for the whole tray, so it shows the small one. */
  private cramped = false

  constructor(private w: Writer) {
    this.build()
    this.el.hidden = true
    w.ui.root.append(this.el, this.acts, this.tip, this.toastEl)
    w.onChange(() => this.render())
    // Keys pressed on the toolbar are not meant for the page.
    for (const t of ['keyup', 'keypress'] as const) this.el.addEventListener(t, e => e.stopPropagation())
  }

  show(show: boolean) {
    this.shown = show; this.el.hidden = !show
    if (!show) { this.closePopover(); this.hideTip(); this.w.env.placed?.() } else this.layout()
  }

  /* ---------- building ---------- */

  private button(id: string, label: string, key: string | undefined, html: string, run: () => void, cls = 'b') {
    const b = h('button', { class: cls, type: 'button', 'aria-label': label, html, onclick: run })
    b.addEventListener('pointerenter', () => this.showTip(b, label, key))
    b.addEventListener('pointerleave', () => this.hideTip())
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) this.showTip(b, label, key) })
    b.addEventListener('blur', () => this.hideTip())
    b.addEventListener('mousedown', e => e.preventDefault())
    this.btn.set(id, b)
    return b
  }

  private toolButton(t: Tool, html: string, cls?: string, pop?: Pop) {
    const [label, key] = NAMES[t]
    return this.button(t, label, key, html, () => {
      const same = this.w.prefs.tool === t && this.w.mode === 'draw'
      this.w.setTool(t)
      // Pressing the tool already in hand opens its settings.
      if (pop) { if (same) this.toggle(pop, this.btn.get(t)!); else if (this.popKind !== pop || pop === 'pen') this.closePopover() }
    }, cls)
  }

  private build() {
    const w = this.w
    const grip = h('div', { class: 'grip', title: 'Drag to another edge' })
    grip.addEventListener('pointerdown', this.drag)
    const tray = h('div', { class: 'tray' },
      ...PENS.map(p => this.toolButton(p, penSvg(p), 'penb', 'pen')),
      this.toolButton('eraser', penSvg('eraser'), 'penb', 'eraser'))
    grip.addEventListener('dblclick', () => this.resize())
    const group = (...b: HTMLElement[]) => h('div', { class: 'group' }, ...b)
    const keep = (g: HTMLElement) => { g.classList.add('keep'); return g }
    this.slides.append(
      this.button('back', 'Previous slide', '←', ICON.back, () => w.env.step?.(-1)), this.count,
      this.button('forth', 'Next slide', '→', ICON.forth, () => w.env.step?.(1)),
      this.button('skip', 'Leave this slide out of my PDF', 'X', ICON.skip, () => w.env.skip?.()))
    this.el.append(
      grip,
      keep(group(this.button('browse', 'Use the page', 'Esc', ICON.browse, () => w.setMode(w.mode === 'browse' ? 'draw' : 'browse')))),
      tray,
      this.inks,
      keep(this.slides),
      group(
        this.toolButton('select', ICON.select),
        this.toolButton('area', ICON.area, undefined, 'area'),
        this.toolButton('shape', SHAPE_ICON.arrow, undefined, 'shape'),
        this.toolButton('text', ICON.text, undefined, 'text'),
        this.toolButton('note', ICON.note, undefined, 'note'),
        this.toolButton('stamp', ICON.stamp, undefined, 'stamp'),
        ...(w.env.picture ? [this.button('picture', 'Add a picture', undefined, ICON.picture, () => w.env.picture!())] : []),
        this.toolButton('cover', ICON.cover)),
      group(this.toolButton('laser', ICON.laser), this.toolButton('fade', ICON.fade), this.toolButton('spot', ICON.spot)),
      group(
        this.button('undo', 'Undo', '⌘Z', ICON.undo, () => w.undo()),
        this.button('redo', 'Redo', '⇧⌘Z', ICON.redo, () => w.redo())),
      ...(w.env.rough && !w.env.roughNearby ? [keep(group(this.button('rough', 'Rough sheet', 'R', ICON.rough, () => w.env.rough!())))] : []),
      group(
        this.button('save', 'Save a copy', undefined, ICON.save, () => this.toggle('save', this.btn.get('save')!)),
        this.button('more', 'More', undefined, ICON.more, () => this.toggle('more', this.btn.get('more')!))),
      keep(group(
        this.button('size', 'Smaller tray', 'M', ICON.shrink, () => this.resize()),
        this.button('close', 'Put the pens away', undefined, ICON.close, () => w.env.onClose()))),
    )
  }

  /** What can be done with a selection, beside it. */
  actions(at: { x: number; y: number; w: number; h: number } | null) {
    const { w, acts } = this
    acts.hidden = !at
    if (!at) return
    const words = w.selected().some(i => i.type === 'text' || i.type === 'note'), key = `${w.canNeaten} ${words}`
    if (acts.dataset.key !== key) {
      acts.dataset.key = key
      const act = (label: string, run: () => void) => h('button', { type: 'button', onclick: run, onpointerdown: (e: Event) => e.stopPropagation() }, label)
      acts.replaceChildren(...(w.canNeaten ? [act('Neaten', () => w.neatenNow())] : []), ...(words ? [act('Typeface', () => this.toggle('faces', acts))] : []), act('Copy', () => w.duplicateSelection()), act('To front', () => w.restack(true)), act('To back', () => w.restack(false)), act('Delete', () => w.deleteSelection()))
    }
    const r = acts.getBoundingClientRect(), above = at.y - r.height - 18
    acts.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, at.x + at.w / 2 - r.width / 2))}px`
    acts.style.top = `${above > 56 ? above : Math.min(innerHeight - r.height - 8, at.y + at.h + 18)}px`
  }

  private resize() { this.closePopover(); this.hideTip(); this.w.setPrefs({ small: !this.w.prefs.small }); this.layout() }

  /** Fade while a stroke passes beneath, so the tray never hides what is being written. */
  stepAside(x: number | null, y = 0) {
    for (const el of [this.el, this.toastEl]) {
      const r = x === null ? null : el.getBoundingClientRect(), m = 20
      el.classList.toggle('ghost', !!r && x! > r.left - m && x! < r.right + m && y > r.top - m && y < r.bottom + m)
    }
  }

  render() {
    const { w } = this, { prefs: p } = w, drawing = w.mode === 'draw'
    this.el.classList.toggle('small', p.small || this.cramped)
    this.slides.hidden = !w.pager
    if (w.pager) {
      this.count.textContent = `${w.pager.n} / ${w.pager.total}`
      this.count.classList.toggle('skipped', !!w.pager.skipped)
      const x = this.btn.get('skip')!, out = !!w.pager.skipped
      x.hidden = !w.env.skip; x.classList.toggle('on', out); x.setAttribute('aria-pressed', String(out))
      x.setAttribute('aria-label', w.env.kind === 'sheet' ? 'Remove this slide' : out ? 'Put this slide back in my PDF' : 'Leave this slide out of my PDF')
      this.btn.get('back')!.disabled = w.pager.n <= 1; this.btn.get('forth')!.disabled = w.pager.n >= w.pager.total
    }
    const s = this.btn.get('size')!
    s.innerHTML = p.small ? ICON.grow : ICON.shrink; s.setAttribute('aria-label', p.small ? 'Full tray' : 'Smaller tray')
    for (const k of PENS) this.btn.get(k)!.classList.toggle('last', k === p.pen || k === 'marker')
    const dark = w.ui.host.dataset.look ? document.documentElement.classList.contains('night') : p.theme === 'dark' || (p.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
    for (const el of [this.el, this.acts, this.tip, this.toastEl, this.pop]) el?.classList.toggle('dark', dark)
    for (const [id, b] of this.btn) {
      const on = id === 'browse' ? !drawing : drawing && id === p.tool
      b.classList.toggle('on', on)
      if (id in NAMES || id === 'browse') b.setAttribute('aria-pressed', String(on))
      if (isPen(id as Tool)) b.style.setProperty('--c', p.pens[id as PenKind].color)
    }
    this.btn.get('shape')!.innerHTML = SHAPE_ICON[w.shapeStyle.kind] ?? SHAPE_ICON.arrow
    this.btn.get('area')!.style.setProperty('--c', p.area.color)
    this.btn.get('undo')!.disabled = !w.doc.canUndo
    this.btn.get('redo')!.disabled = !w.doc.canRedo
    this.el.classList.toggle('resting', !drawing)
    this.renderInks()
    this.cursor()
    if (this.pop && this.popKind === 'pen' && !isPen(p.tool)) this.closePopover()
    if (this.pop && ['pen', 'area', 'shape', 'eraser', 'text', 'stamp', 'more'].includes(this.popKind!) && !this.pop.contains(w.ui.root.activeElement)) this.fill()
  }

  private renderInks() {
    const w = this.w, list = w.bright ? w.prefs.markerInks : w.prefs.inks
    const now = w.selection.size ? w.selected()[0]?.color : w.color
    const key = list.join() + now
    if (this.inks.dataset.key === key) return
    this.inks.dataset.key = key
    this.inks.replaceChildren(
      ...list.map((c, i) => {
        const b = h('button', { class: 'ink' + (c === now ? ' on' : ''), type: 'button', style: `--c:${c}`, 'aria-label': `Colour ${i + 1}, ${c}`, 'aria-pressed': c === now, onclick: () => w.setColor(c) })
        b.addEventListener('mousedown', e => e.preventDefault())
        return b
      }),
      (() => {
        const other = !!now && !list.includes(now)
        const pick = h('input', { type: 'color', value: now ?? '#1d2f8f', 'aria-label': 'Choose any colour' })
        pick.addEventListener('input', () => { const c = pick.value; w.setColor(c) })
        const l = h('label', { class: 'ink any' + (other ? ' on' : ''), style: other ? `--c:${now}` : '' }, pick)
        l.addEventListener('pointerenter', () => this.showTip(l, 'Any colour'))
        l.addEventListener('pointerleave', () => this.hideTip())
        return l
      })(),
    )
  }

  cursor() {
    const { w } = this, t = w.prefs.tool
    if (t === 'laser' || t === 'spot' || t === 'eraser') return w.setCursor('none')
    if (t === 'text') return w.setCursor('text')
    if (t === 'select') return w.setCursor('default')
    if (isPen(t) || t === 'fade' || t === 'area') {
      const s = w.style!, r = Math.max(2, Math.min(30, (s.size ?? 9) / 2)), d = Math.ceil(r * 2 + 6)
      const ring = luminance(s.color) > 0.6 ? '#17213a' : '#fff'
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d}" height="${d}"><circle cx="${d / 2}" cy="${d / 2}" r="${r}" fill="${s.color}" stroke="${ring}" stroke-width="1.5"/></svg>`
      return w.setCursor(`url("data:image/svg+xml,${encodeURIComponent(svg)}") ${d / 2} ${d / 2}, crosshair`)
    }
    w.setCursor('crosshair')
  }

  /* ---------- place on screen ---------- */

  layout() {
    if (!this.shown) return
    const { edge, pos } = this.w.prefs.dock, el = this.el, side = edge === 'left' || edge === 'right', { margin } = this.w, off = { top: margin.top + 14, bottom: 14, left: margin.left + 14, right: margin.right + 14 }
    el.dataset.edge = edge
    el.style.cssText = ''
    const m = 14
    this.cramped = false
    if (side && margin.top) el.style.maxHeight = `calc(100vh - ${off.top + m}px)`
    el.classList.toggle('small', this.w.prefs.small); el.classList.remove('tight')
    if (side && el.scrollHeight > el.clientHeight + 1) { this.cramped = true; el.classList.add('small') }
    // Where one row can't hold it, everything stands a little closer before a second is begun.
    if (!side && el.offsetHeight > 88) el.classList.add('tight')
    const r = el.getBoundingClientRect()
    // Hold the width it chose, or moving it right would squeeze it into wrapping.
    el.style.width = `${Math.ceil(r.width)}px`
    if (side) {
      const y = Math.max(off.top, Math.min(innerHeight - r.height - m, pos * innerHeight - r.height / 2))
      Object.assign(el.style, { top: `${y}px`, [edge]: `${off[edge]}px` })
    } else {
      const x = Math.max(off.left, Math.min(innerWidth - r.width - m, pos * innerWidth - r.width / 2))
      Object.assign(el.style, { left: `${x}px`, [edge]: `${off[edge]}px` })
    }
    if (this.popFrom) this.placePop()
    this.toastEl.style.bottom = edge === 'bottom' ? `${r.height + m + 14}px` : '24px'
    this.w.env.placed?.()
  }
  /** Where it stands and how much room it takes from that side of the window. Null while it is put away. */
  get place(): { edge: Prefs['dock']['edge']; deep: number } | null {
    if (!this.shown) return null
    const { edge } = this.w.prefs.dock, r = this.el.getBoundingClientRect()
    return { edge, deep: Math.round((edge === 'top' || edge === 'bottom' ? r.height : r.width) + 14) }
  }

  private drag = (e: PointerEvent) => {
    e.preventDefault(); this.closePopover(); this.hideTip()
    const el = this.el, r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top
    const grip = e.currentTarget as HTMLElement
    grip.setPointerCapture(e.pointerId)
    el.classList.add('dragging')
    const nearest = (x: number, y: number): Prefs['dock'] => {
      const d = { top: y, bottom: innerHeight - y, left: x, right: innerWidth - x }
      const edge = (Object.keys(d) as (keyof typeof d)[]).reduce((a, b) => (d[b] < d[a] ? b : a))
      return { edge, pos: edge === 'left' || edge === 'right' ? y / innerHeight : x / innerWidth }
    }
    const mv = (m: PointerEvent) => { el.style.cssText = `left:${m.clientX - dx}px;top:${m.clientY - dy}px;right:auto;bottom:auto` }
    const up = (u: PointerEvent) => {
      grip.removeEventListener('pointermove', mv)
      el.classList.remove('dragging')
      const box = el.getBoundingClientRect()
      const dock = nearest(u.clientX, u.clientY)
      if (dock.edge === 'top' || dock.edge === 'bottom') dock.pos = (box.left + box.width / 2) / innerWidth
      else if (el.dataset.edge === 'left' || el.dataset.edge === 'right') dock.pos = (box.top + box.height / 2) / innerHeight
      this.w.setPrefs({ dock }); this.layout()
    }
    grip.addEventListener('pointermove', mv)
    grip.addEventListener('pointerup', up, { once: true })
  }

  private beside(el: HTMLElement, at: DOMRect, gap: number) {
    const r = el.getBoundingClientRect(), edge = this.w.prefs.dock.edge
    const bar = this.el.getBoundingClientRect()
    let x = at.left + at.width / 2 - r.width / 2, y = at.top + at.height / 2 - r.height / 2
    if (edge === 'bottom') y = bar.top - r.height - gap
    else if (edge === 'top') y = bar.bottom + gap
    else if (edge === 'left') x = bar.right + gap
    else x = bar.left - r.width - gap
    el.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, x))}px`
    el.style.top = `${Math.max(8, Math.min(innerHeight - r.height - 8, y))}px`
  }

  private showTip(b: HTMLElement, label: string, key?: string) {
    if (this.pop) return
    label = b.getAttribute('aria-label') ?? label
    clearTimeout(this.tipTimer)
    this.tipTimer = window.setTimeout(() => {
      this.tip.replaceChildren(label, ...(key ? [h('kbd', {}, key)] : []))
      this.tip.classList.add('on')
      this.beside(this.tip, b.getBoundingClientRect(), 18)
    }, this.tip.classList.contains('on') ? 0 : 350)
  }
  private hideTip() { clearTimeout(this.tipTimer); this.tip.classList.remove('on') }

  toast(msg: string, action?: { label: string; run(): void }, stay = action ? 6000 : 3500) {
    clearTimeout(this.toastTimer)
    this.toastEl.replaceChildren(h('span', {}, msg), ...(action
      ? [h('button', { type: 'button', onclick: () => { action.run(); this.toastEl.classList.remove('on') } }, action.label)] : []))
    this.toastEl.classList.add('on')
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('on'), stay)
  }

  /* ---------- popovers ---------- */

  get open() { return !!this.pop }

  closePopover(): boolean {
    if (!this.pop) return false
    this.pop.remove(); this.pop = null; this.popKind = null; this.popFrom = null; this.w.ui.host.toggleAttribute('data-popped', false)
    this.btn.forEach(b => b.removeAttribute('aria-expanded'))
    return true
  }

  toggle(kind: Pop, from: HTMLElement) {
    const same = this.popKind === kind && this.popFrom === from
    this.closePopover()
    if (same) return
    this.hideTip()
    this.pop = h('div', { class: 'pop', role: 'dialog', 'aria-label': 'Options' })
    this.pop.classList.toggle('dark', this.el.classList.contains('dark'))
    for (const t of ['keyup', 'keypress'] as const) this.pop.addEventListener(t, e => e.stopPropagation())
    this.pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); this.closePopover(); from.focus() } })
    this.popKind = kind; this.popFrom = from
    from.setAttribute('aria-expanded', 'true')
    this.w.holder.append(this.pop); this.w.ui.host.toggleAttribute('data-popped', true)
    this.fill(); this.placePop()
  }
  /** Typefaces, each shown as itself once it scrolls into sight. */
  private faces(face: string | undefined, font: FontKind, set: (font: FontKind, face: string | undefined) => void, note = false) {
    const list = h('div', { class: 'faces', role: 'group', 'aria-label': 'Lettering' }), see = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { see.unobserve(e.target); const id = (e.target as HTMLElement).dataset.face; if (id) void loadFace(id) } }, { root: list, rootMargin: '80px' })
    const one = (label: string, css: string, on: boolean, run: () => void, id = '', size = 16) => { const b = h('button', { type: 'button', 'aria-pressed': on, 'data-face': id, style: `font-family:${css.replaceAll('"', "'")};font-size:${size}px`, onclick: () => { run(); list.querySelectorAll('[aria-pressed=true]').forEach(x => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true') } }, label); see.observe(b); return b }
    for (const [k, name] of note ? FONT_NAMES.slice(0, 1) : FONT_NAMES) list.append(one(name, FONTS[k], !face && font === k, () => set(k, undefined)))
    let group = ''
    for (const f of FACES) { if (f.id === 'kalam' || f.id === 'tiro-te') { if (!note) continue } if (f.group !== group) list.append(h('h2', {}, (group = f.group))); list.append(one(f.te ? `${f.name} ${f.te}` : f.name, drawnIn(f.id), face === f.id, () => set(font, f.id), f.id, f.size)) }
    if (face && !FACES.some(f => f.id === face)) list.prepend(one(face, drawnIn(face), true, () => set(font, face)))
    // Whatever else is on this Mac, in our own windows, where asking is ours to do.
    const ask = (globalThis as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts
    if (ask && this.w.kind !== 'web') { const more = h('button', { type: 'button', class: 'more', onclick: async () => { const all = [...new Set((await ask().catch(() => [])).map(f => f.family))].filter(n => !n.startsWith('.') && !FACES.some(f => f.name === n)).sort((a, b) => a.localeCompare(b)); more.replaceWith(h('h2', {}, all.length ? 'On this Mac' : 'The Mac didn’t say which others it has.'), ...all.map(n => one(n, drawnIn(n), face === n, () => set(font, n)))) } }, 'More, from this Mac…'); list.append(more) }
    setTimeout(() => list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' }))
    return list
  }
  private placePop() { if (this.pop && this.popFrom) this.beside(this.pop, this.popFrom.getBoundingClientRect(), 12) }

  private fill() {
    const w = this.w, p = w.prefs, pop = this.pop!
    const slider = (label: string, min: number, max: number, step: number, value: number, set: (v: number) => void, show: (v: number) => string) => {
      const out = h('output', {}, show(value))
      const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label })
      const paintTrack = () => input.style.setProperty('--at', `${((+input.value - min) / (max - min)) * 100}%`)
      paintTrack()
      input.addEventListener('input', () => { set(+input.value); out.textContent = show(+input.value); paintTrack(); preview?.() })
      return h('label', { class: 'row' }, h('span', {}, label), input, out)
    }
    const choice = <T extends string>(label: string, options: [T, string][], now: T, set: (v: T) => void) =>
      h('div', { class: 'seg', role: 'group', 'aria-label': label }, ...options.map(([v, text]) =>
        h('button', { type: 'button', 'aria-pressed': v === now, onclick: () => { set(v); this.fill() } }, text)))
    const toggle = (label: string, on: boolean, set: (v: boolean) => void, hint?: string) =>
      h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': on, onclick: () => { set(!on); this.fill() } },
        h('span', {}, label, ...(hint ? [h('small', {}, hint)] : [])), h('i'))
    const item = (label: string, why: Action['hint'], run: () => void) => {
      const hint = typeof why === 'function' ? why(w) : why
      return h('button', { type: 'button', class: 'item', onclick: run }, h('span', {}, label, ...(hint ? [h('small', {}, hint)] : [])))
    }
    const pc = (v: number) => `${Math.round(v * 100)}%`
    let preview: (() => void) | undefined
    const kids: Node[] = []

    switch (this.popKind) {
      case 'pen': {
        const kind = p.tool as PenKind, s = p.pens[kind]
        const c = h('canvas', { width: 520, height: 128, class: 'sample' })
        preview = () => sample(c, kind, p)
        preview()
        const inks = p.small || this.cramped ? h('div', { class: 'inks' }, ...(kind === 'marker' ? p.markerInks : p.inks).map(col =>
          h('button', { class: 'ink' + (col === s.color ? ' on' : ''), type: 'button', style: `--c:${col}`, 'aria-label': `Colour ${col}`, 'aria-pressed': col === s.color, onclick: () => { w.setColor(col); this.fill() } }))) : ''
        kids.push(h('h2', {}, NAMES[kind][0]), c, ...(inks ? [inks] : []),
          slider('Thickness', 1, kind === 'marker' ? 60 : 40, 0.5, s.size, v => w.setSize(v), v => `${v}`),
          slider('Strength', 0.1, 1, 0.05, s.alpha, v => { s.alpha = v; w.setPrefs({}) }, pc),
          slider('Smoothing', 0, 1, 0.05, p.smooth, v => w.setPrefs({ smooth: v }), pc),
          ...(kind === 'marker' ? [] : [slider('Neaten', 0, 1, 0.05, p.neat, v => w.setPrefs({ neat: v }), v => (v ? pc(v) : 'Off'))]),
          ...(kind === 'marker' ? [] : [toggle('Pen pressure', p.pressure, v => w.setPrefs({ pressure: v }), 'Press harder for a wider line')]),
          ...(kind !== 'marker' && p.pressure ? [slider('Light touch', 0, 1, 0.05, p.touch, v => w.setPrefs({ touch: v }), pc)] : []))
        break
      }
      case 'area': {
        const inks = p.small || this.cramped ? [h('div', { class: 'inks' }, ...p.markerInks.map(col =>
          h('button', { class: 'ink' + (col === p.area.color ? ' on' : ''), type: 'button', style: `--c:${col}`, 'aria-label': `Colour ${col}`, 'aria-pressed': col === p.area.color, onclick: () => { w.setColor(col); this.fill() } })))] : []
        kids.push(h('h2', {}, NAMES.area[0]), ...inks,
          slider('Strength', 0.1, 1, 0.05, p.area.alpha, v => { p.area.alpha = v; w.setPrefs({}) }, pc),
          h('p', {}, 'Draw around something and lift. It stays as you drew it.'),
          h('p', {}, 'Hold still before you lift, and it becomes the perfect shape.'),
          h('p', {}, 'Pull the dots to resize it. Click a shape to bring its dots back.'))
        break
      }
      case 'shape': {
        const s = w.shapeStyle, set = (v: Partial<Looks>) => { w.setShape(v); this.fill() }, wavy = isWave(s.kind)
        if (wavy) {
          const c = h('canvas', { width: 520, height: 128, class: 'sample' })
          preview = () => {
            const now = w.shapeStyle, x = c.getContext('2d')!
            c.classList.toggle('night', now.pen !== 'marker' && luminance(now.color) > 0.75)
            x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.scale(2, 2)
            paint(x, { id: '', z: 0, layer: 'page', ...make(now, { x: 24, y: 32 }, { x: 236, y: 32 }) })
          }
          preview(); kids.push(c)
        }
        kids.push(
          h('div', { class: 'shapes', role: 'group', 'aria-label': 'Shape' }, ...SHAPES.map(k =>
            h('button', { type: 'button', 'aria-label': nameOf(k), title: nameOf(k), 'aria-pressed': s.kind === k, html: SHAPE_ICON[k], onclick: () => set({ kind: k }) }))),
          h('h2', {}, 'Draw with'),
          h('div', { class: 'shapes pens', role: 'group', 'aria-label': 'Draw with' }, ...PENS.map(k => {
            const [name] = NAMES[k], { color, alpha, size } = p.pens[k]
            return h('button', { type: 'button', 'aria-label': name, title: name, 'aria-pressed': s.pen === k, onclick: () => set({ pen: k, color, alpha, size: Math.min(k === 'marker' ? 40 : 20, size) }) }, penSample(k, s.pen === k ? s.color : color))
          })),
          slider('Thickness', 1, s.pen === 'marker' ? 40 : 20, 0.5, s.size, v => w.setShape({ size: v }), v => `${v}`),
          ...(wavy ? [slider('Frequency', 1, 14, 0.5, s.waves, v => w.setShape({ waves: v }), v => `${v}`), slider('Height', 2, 48, 1, s.height, v => w.setShape({ height: v }), v => `${v}`)] : []),
          ...(s.kind === 'curve' ? [slider('Bend', -1.5, 1.5, 0.05, Math.max(-1.5, Math.min(1.5, s.bend)), v => w.setShape({ bend: v }), v => `${Math.round(v * 100)}`)] : []),
          ...(s.kind === 'table' ? [slider('Columns', 1, 16, 1, s.cols, v => w.setShape({ cols: v }), v => `${v}`), slider('Rows', 1, 16, 1, s.rows, v => w.setShape({ rows: v }), v => `${v}`)] : []),
          ...(hasInside(s.kind) ? [toggle('Tint the inside', s.fill, v => w.setShape({ fill: v }))] : []),
          h('p', {}, wavy ? 'Drag along the words. Or draw waves with any pen and hold still, and they come out even.'
            : s.kind === 'curve' ? 'Pull its middle dot to bend it, right round into a loop.'
              : 'Hold Shift for squares, circles and straight angles. Click a shape to change or resize it.'))
        break
      }
      case 'eraser':
        kids.push(choice('Eraser', [['no', 'Whole stroke'], ['yes', 'Precise']], p.eraser.precise ? 'yes' : 'no', v => { p.eraser.precise = v === 'yes'; w.setPrefs({}) }),
          ...(p.eraser.precise ? [slider('Size', 6, 120, 1, p.eraser.size, v => w.setSize(v), v => `${v}`)] : []),
          item(w.slide === null ? 'Clear this page' : 'Clear this slide', undefined, () => { this.closePopover(); w.clear() }))
        break
      case 'text':
        kids.push(this.faces(p.text.face, p.text.font, (font, face) => { p.text.font = font; p.text.face = face; w.setPrefs({}) }),
          slider('Size', 10, 96, 1, p.text.size, v => w.setSize(v), v => `${v}`),
          toggle('Bold', p.text.bold, v => { p.text.bold = v; w.setPrefs({}) }),
          h('p', {}, 'Start a line with “- ” for a bullet, “[] ” for a box to tick, or “# ” for a heading. Drag to choose how wide lines run.'))
        break
      case 'note':
        kids.push(this.faces(p.note.face, 'sans', (_f, face) => { p.note.face = face; w.setPrefs({}) }, true))
        break
      case 'faces': {
        const one = w.selected().find(i => i.type === 'text' || i.type === 'note')
        if (one) kids.push(this.faces(one.face, one.type === 'text' ? one.font : 'sans', (font, face) => w.setFace(font, face), one.type === 'note'))
        break
      }
      case 'stamp': {
        const s = p.stamp, set = (v: Partial<Prefs['stamp']>) => { Object.assign(s, v); w.setPrefs({}); this.fill() }
        kids.push(h('h2', {}, 'Blocks'), h('div', { class: 'blocks', role: 'group', 'aria-label': 'Blocks' }, ...MOTIFS.map(m =>
          h('button', { type: 'button', title: m.name, 'aria-label': m.name, 'aria-pressed': s.what === 'motif' && s.motif === m.id, onclick: () => set({ what: 'motif', motif: m.id }),
            html: `<svg viewBox="-54 -54 108 108"><path fill="currentColor" fill-rule="evenodd" d="${motifPath(m.id)}"/></svg>`, style: `--c:${s.color}` }))),
          h('h2', {}, 'Borders'), h('div', { class: 'strips', role: 'group', 'aria-label': 'Borders' }, ...BORDERS.map(b =>
            h('button', { type: 'button', title: b.name, 'aria-label': `${b.name} border`, 'aria-pressed': s.what === 'border' && s.border === b.id, html: strip(b.id, s.way), onclick: () => set({ what: 'border', border: b.id }) }))),
          h('div', { class: 'ways', role: 'group', 'aria-label': 'Border colours' }, ...WAYS.map((y, i) =>
            h('button', { type: 'button', title: y.name, 'aria-label': y.name, 'aria-pressed': s.way === i, style: `background:linear-gradient(135deg, ${y.c[0]} 50%, ${y.c[1]} 50%)`, onclick: () => set({ way: i, what: 'border' }) }))),
          slider('Size', 24, 300, 1, s.size, v => w.setSize(v), v => `${v}`),
          h('p', {}, s.what === 'motif' ? 'Tap to print. Drag outward to print it bigger.' : 'Drag to lay a border as long as you like.'),
          h('hr'), h('h2', {}, 'Muggu pen'),
          choice('Muggu pen', [['0', 'Off'], ['2', '2'], ['4', '4'], ['8', '8'], ['12', '12']], String(p.mirror) as '0', v => { w.setPrefs({ mirror: +v as Prefs['mirror'] }); if (+v) { w.setTool(p.pen === 'marker' ? 'fountain' : p.pen); w.toast('Each stroke repeats around the flower. Drag the flower to move the centre.') } }),
          h('p', {}, 'Repeats each pen stroke around a centre, like the patterns drawn at a doorstep.'))
        break
      }
      case 'save':
        kids.push(...w.env.exports.filter(a => a.when?.(w) ?? true).map(a => item(a.label, a.hint, () => this.saveAs(a.id))))
        break
      case 'more': {
        const mac = w.env.kind === 'mac'
        if (w.env.kind === 'web') kids.push(
          h('h2', {}, 'New ink sticks to'),
          choice('New ink sticks to', [['page', 'The page'], ['screen', 'The screen']], p.pinned ? 'screen' : 'page', v => w.setPrefs({ pinned: v === 'screen' })),
          h('p', {}, p.pinned ? 'Ink stays on the glass while the page moves behind it.' : 'Ink stays on the words you wrote it on, and scrolls away with them.'))
        kids.push(
          toggle('Hide ink', w.hidden, v => w.setHidden(v)),
          item('Neaten the handwriting here', 'Levels words, and evens out their size and slant', () => { this.closePopover(); w.neatenNow() }),
          toggle('Tidy shapes', p.snapShapes, v => w.setPrefs({ snapShapes: v }), 'Hold still at the end of a stroke'),
          toggle('Scribble to erase', p.scribble, v => w.setPrefs({ scribble: v }), 'Scribble over ink, then hold still'),
          ...(w.ui.host.dataset.look ? [] : [choice('Tray colour', [['auto', 'Match Mac'], ['light', 'Light'], ['dark', 'Dark']], p.theme, v => w.setPrefs({ theme: v }))]),
          h('hr'),
          ...w.env.menu.filter(a => a.when?.(w) ?? true).map(a => item(a.label, a.hint, () => { this.closePopover(); w.env.run(a.id, w) })),
          item('Keyboard shortcuts', undefined, () => { this.popKind = 'keys'; this.fill(); this.placePop() }),
          item(mac ? 'Clear the screen' : w.slide === null ? 'Clear this page' : 'Clear this slide', undefined, () => { this.closePopover(); w.clear() }))
        break
      }
      case 'keys':
        {
        const keys = (l: readonly (readonly [string, string])[]) => h('dl', {}, ...l.flatMap(([k, v]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, v)]))
        // Beside a slide the notes come first, since those are the keys less likely to be known.
        if (w.kind === 'sheet') kids.push(h('h2', {}, 'Notes and typing, with the pen down'), keys([['B', 'Show or hide notes'], ['N', 'New note, or type on a page'], ['S', 'Cut a part out'], ['⇥', 'Add a branch'], ['⇧↵', 'Add the next one'], ['↵', 'Write in it'], ['Space', 'Open it large'], ['M', 'Shrink it'], ['F', 'Fold its branch'], ['J', 'Join it to…'], ['L', 'Arrange them all'], ['1 – 6', 'Mark it']]))
        kids.push(h('h2', {}, 'While a pen is in hand'), keys([
          ['P', 'Last pen'], ['H', 'Highlighter'], ['A', 'Free-form highlight'], ['E', 'Eraser'], ['S', 'Select'], ['G', 'Shapes'], ['U', 'Wavy underline'], ['T', 'Text'], ['N', 'Sticky note'], ['B', 'Block prints'],
          ['C', 'Cover'], ['L', 'Laser'], ['F', 'Fading ink'], ['O', 'Spotlight'], ['1 – 6', 'Colours'], ['[  ]', 'Thinner, thicker'],
          ['⌘Z', 'Undo'], ['⇧⌘Z', 'Redo'], ['M', 'Smaller tray'], ['Esc', 'Use the page'], ...(w.env.rough ? [['R', 'Rough sheet'] as const] : []), ...(w.pager ? [['←  →', 'Turn slides'] as const, ['X', 'Leave slide out'] as const] : []),
        ]))
        }
    }
    pop.dataset.kind = this.popKind!
    pop.replaceChildren(...kids)
  }

  /** Save a copy in one of the ways there are, and say how it went. */
  async saveAs(id: string) {
    this.closePopover()
    this.toast('Saving…')
    try { this.toast(await this.w.env.export(id, this.w)) } catch (e) { this.toast((e as Error).message || 'That could not be saved.') }
  }
}

/** A small squiggle in one pen, for its button. */
function penSample(pen: PenKind, color: string) {
  const c = h('canvas', { width: 64, height: 44 }), x = c.getContext('2d')!, pts: number[] = []
  for (let k = 0; k <= 24; k++) pts.push(5 + k * 0.92, 11 - Math.sin((k / 12) * Math.PI) * (pen === 'marker' ? 0 : 5), 0.3 + 0.5 * Math.abs(Math.sin(k / 7)))
  c.classList.toggle('night', pen !== 'marker' && luminance(color) > 0.75)
  x.scale(2, 2)
  paint(x, { id: '', z: 0, layer: 'page', type: 'stroke', pen, color, size: { marker: 12, nib: 6, ball: 2.5 }[pen as string] ?? 4.5, alpha: pen === 'marker' ? 0.75 : 1, pts, sim: false, smooth: 0.4 })
  return c
}

/** A looping scribble showing the pen as it is set now. */
function sample(c: HTMLCanvasElement, pen: PenKind, p: Prefs) {
  const ctx = c.getContext('2d')!, s = p.pens[pen], pts: number[] = []
  // Pale ink is meant for dark pages, so show it on one.
  c.classList.toggle('night', pen !== 'marker' && luminance(s.color) > 0.75)
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.scale(2, 2)
  if (pen === 'marker') {
    ctx.font = '500 17px "Avenir Next", system-ui, sans-serif'; ctx.fillStyle = '#17213a'; ctx.textBaseline = 'middle'
    ctx.fillText('the words you want to keep', 26, 33)
    ctx.globalCompositeOperation = 'multiply'
    pts.push(22, 33, 0.5, 222, 33, 0.5)
  } else for (let i = 0; i <= 90; i++) {
    const t = i / 90, x = 22 + t * 204 + Math.sin(t * 20) * 14, y = 33 + Math.cos(t * 20) * 13 * (1 - t * 0.3)
    pts.push(x, y, 0.25 + 0.6 * Math.abs(Math.sin(t * 9)))
  }
  paint(ctx, { id: '', z: 0, layer: 'page', type: 'stroke', pen, ...s, pts, sim: !p.pressure, smooth: p.smooth })
  ctx.globalCompositeOperation = 'source-over'
}
