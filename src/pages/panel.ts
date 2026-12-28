import { drawInk, judge, type Placed } from '../export/compose'
import type { Page } from './document'

interface Pages {
  order(): string[]; now(): number; page(key: string): Page; go(i: number): void | Promise<void>
  inkFor(key: string): Placed[]; gone(): string[]
  remove(keys: string[]): void; restore(): void; move(keys: string[], before: number): void; insert(after: string, at?: HTMLElement): void
  /** "12", or "12 notes" for a white slide belonging to page 12. */
  name(key: string): string; notes(key: string): boolean; knows(key: string): string | undefined
  /** Whether there is anything of yours on a page or in its notes. */
  written(key: string): boolean
  /** Changes whenever what is on a page does, apart from ink. */
  stamp(key: string): unknown
  starred(key: string): boolean; menu(key: string, at: { x: number; y: number }, picked: string[]): void
  /** Whether this page, or the one it holds notes for, is the one being looked at. */
  at(key: string): boolean
  /** Go to where these words are on a page: the first of them, or the last when coming from behind. */
  place(key: string, want: string, d: number): Promise<void>
  /** On to the next of them on the same page. False when there is none. */
  more(want: string, d: number): boolean
  /** Mark them on what is in the window, or nothing at all. */
  light(want: string): void
}
const WIDE = 300
/** A note of many pages is shown by how it begins. */
const tallOf = (p: Page) => Math.round(Math.min((WIDE * p.h) / p.w, WIDE * 1.5))

/** The strip of small pages at the side: jump, pick several, drag into order, remove. */
export class Panel {
  open = false
  private list: HTMLElement
  private bar: HTMLElement
  private rows = new Map<string, HTMLLIElement>()
  private bases = new Map<string, OffscreenCanvas>()
  private inks = new Map<string, unknown[]>()
  private stamps = new Map<string, unknown>()
  private picked = new Set<string>()
  private from: string | null = null
  private timer = 0
  private seen: IntersectionObserver
  private box: HTMLInputElement
  private note: HTMLElement
  private asked = 0
  private stars = false

  constructor(private p: Pages, private el: HTMLElement) {
    this.list = el.querySelector('ol')!; this.bar = el.querySelector('.does')!
    this.seen = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) void this.draw((e.target as HTMLElement).dataset.key!) }, { root: this.list, rootMargin: '300px 0px' })
    const on = (what: string, f: () => void) => { this.bar.querySelector<HTMLButtonElement>(`[data-do=${what}]`)!.onclick = f }
    on('remove', () => this.remove())
    on('insert', () => { const k = this.chosen(); p.insert(k[k.length - 1], this.bar.querySelector<HTMLElement>('[data-do=insert]')!) })
    on('stars', () => { this.stars = !this.stars; this.render() })
    on('empty', () => { this.picked = new Set(p.order().filter(k => !p.notes(k) && !p.written(k))); this.paintPicked() })
    on('restore', () => p.restore())
    this.box = el.querySelector('input')!; this.note = el.querySelector('output')!
    this.box.addEventListener('input', () => void this.search())
    this.box.addEventListener('keydown', e => {
      e.stopPropagation()
      // Looking again while in it: what is there is written over.
      if ((e.metaKey || e.ctrlKey) && /^[fg]$/i.test(e.key)) { e.preventDefault(); if (e.key.toLowerCase() === 'f') this.find(); else void this.step(e.shiftKey ? -1 : 1) }
      if (e.key === 'Escape') { this.box.value = ''; void this.search(); this.box.blur() }
      if (e.key === 'Enter') {
        void this.step(e.shiftKey ? -1 : 1)
      }
    })
    this.list.addEventListener('keydown', this.key)
    this.list.addEventListener('dragover', this.over)
    this.list.addEventListener('dragleave', () => this.line(null))
    this.list.addEventListener('drop', this.drop)
  }

  has(t: EventTarget | undefined) { return t instanceof Node && this.el.contains(t) }
  toggle() { this.open = !this.open; this.el.hidden = !this.open; if (this.open) { this.render(); this.mark() } else this.p.light('') }
  find() { this.box.focus(); this.box.select() }
  /** How many pages the Mac is still reading. Whatever is being looked for may be on the ones just read. */
  private reading = 0
  read(left: number) { this.reading = left; if (this.open && this.box.value.trim()) void this.search() }

  /** Pages looked on so far, and those with the words on them. It begins at the page on show, so that what comes next is known first. */
  private done = new Set<string>()
  private yes = new Set<string>()
  private looking = false
  private waiting: (() => void)[] = []
  private hit: string | null = null
  private sought = ''
  private steps = 0

  /** Show only the pages with these words on them. */
  private async search() {
    const want = this.box.value.trim().toLowerCase().replace(/\s+/g, ' '), mine = ++this.asked, order = this.p.order(), from = this.p.now(), t0 = performance.now()
    if (want !== this.sought) { this.sought = want; this.hit = null; this.p.light(want.length > 1 ? want : '') }
    const on = () => this.waiting.splice(0).forEach(f => f())
    let any = false
    this.done.clear(); this.yes.clear(); this.looking = true
    for (const k of [...order.slice(from), ...order.slice(0, from)]) {
      const text = want ? ((await this.p.page(k).text?.()) ?? '').toLowerCase() : ''
      if (mine !== this.asked) return
      any ||= !!text.trim()
      const yes = (!want || text.includes(want)) && (!this.stars || this.p.starred(k)), li = this.rows.get(k)
      // The first time, a long PDF takes a while to read. What hasn't been looked on yet isn't shown as if it had them.
      if (!this.done.size) for (const [x, r] of this.rows) if (x !== k) r.hidden = !!want
      this.done.add(k); if (yes) this.yes.add(k)
      if (li) li.hidden = !yes
      if (want && performance.now() - t0 > 400) this.note.textContent = `Looking… ${this.yes.size ? `On ${this.yes.size} so far.` : ''}`
      on()
    }
    const hits = this.yes.size, more = this.reading ? ` ${this.reading} still to be read.` : ''
    this.looking = false; on()
    this.note.textContent = !want ? '' : (!any && !hits && !more ? 'These pages are pictures, so there is no text to find.' : hits ? `On ${hits} page${hits === 1 ? '' : 's'}.` : 'Not on any page.') + more
  }

  /** On to the next place with these words: the next on this page, and after the last of them the next page that has any. */
  private async step(d: number) {
    const want = this.box.value.trim(), order = this.p.order(), n = order.length, mine = ++this.steps
    if (!want) return
    const here = this.hit !== null && this.p.at(this.hit) && order.includes(this.hit)
    if (here && this.p.more(want, d)) return
    // Not been to any yet: the page being looked at is the first to look on.
    const first = here ? order.indexOf(this.hit!) + d : this.p.now(), way = order.map((_, i) => order[(((first + d * i) % n) + n) % n])
    for (;;) {
      const next = way.find(k => this.yes.has(k) || (this.looking && !this.done.has(k)))
      if (!next) return
      if (this.yes.has(next)) { this.hit = next; await this.p.go(order.indexOf(next)); return this.p.place(next, want, d) }
      await new Promise<void>(ok => this.waiting.push(ok))
      if (mine !== this.steps || want !== this.box.value.trim()) return
    }
  }

  /** What a button acts on: the picked pages, or the current one. */
  chosen() { const k = this.p.order().filter(x => this.picked.has(x)); return k.length ? k : [this.p.order()[this.p.now()]] }
  private remove() { const k = this.chosen(); this.picked.clear(); this.p.remove(k) }

  render(fresh = false) {
    if (!this.open) return
    if (fresh) this.bases.clear()
    const order = this.p.order(), keep = new Set(order)
    for (const [k, li] of this.rows) if (!keep.has(k)) { this.seen.unobserve(li); li.remove(); this.rows.delete(k); this.picked.delete(k) }
    order.forEach((k, i) => {
      let li = this.rows.get(k)
      if (!li) this.rows.set(k, (li = this.row(k)))
      const mine = this.p.notes(k), name = this.p.name(k)
      li.classList.toggle('mine', mine); li.dataset.knows = this.p.knows(k) ?? ''
      li.querySelector('span')!.textContent = mine ? '' : name
      li.querySelector('button')!.setAttribute('aria-label', mine ? `Notes for page ${name.split(' ')[0]}` : `Page ${name}`)
      if (this.list.children[i] !== li) this.list.insertBefore(li, this.list.children[i] ?? null)
      if (fresh) { this.inks.delete(k); this.seen.unobserve(li); li.querySelector('canvas')!.height = tallOf(this.p.page(k)) }
      this.seen.observe(li)
    })
    const gone = this.p.gone().length, back = this.bar.querySelector<HTMLButtonElement>('[data-do=restore]')!
    back.hidden = !gone; back.textContent = `Put back ${gone} removed`
    this.paintPicked(); this.mark()
    const any = order.some(k => this.p.starred(k)), only = this.bar.querySelector<HTMLButtonElement>('[data-do=stars]')!
    if (!any) this.stars = false
    only.hidden = !any; only.setAttribute('aria-pressed', String(this.stars))
    for (const [k, li] of this.rows) { li.classList.toggle('starred', this.p.starred(k)); li.hidden = this.stars && !this.p.starred(k) }
    if (this.box.value) void this.search()
  }

  private row(key: string) {
    const li = document.createElement('li'), b = document.createElement('button'), c = document.createElement('canvas'), n = document.createElement('span'), s = this.p.page(key)
    li.dataset.key = key; b.type = 'button'; b.draggable = true
    c.width = WIDE; c.height = tallOf(s)
    b.append(c); li.append(b, n)
    b.addEventListener('click', e => {
      const order = this.p.order(), i = order.indexOf(key)
      if (e.shiftKey && this.from) {
        const a = order.indexOf(this.from)
        this.picked = new Set(order.slice(Math.min(a, i), Math.max(a, i) + 1))
      } else if (e.metaKey || e.ctrlKey) { if (!this.picked.delete(key)) this.picked.add(key); this.from = key }
      else { this.picked = new Set([key]); this.from = key; void this.p.go(i) }
      this.paintPicked()
    })
    li.addEventListener('contextmenu', e => { e.preventDefault(); this.p.menu(key, { x: e.clientX, y: e.clientY }, [...this.picked]) })
    b.addEventListener('dragstart', e => {
      if (!this.picked.has(key)) { this.picked = new Set([key]); this.from = key; this.paintPicked() }
      e.dataTransfer!.setData('application/x-pages', key); e.dataTransfer!.effectAllowed = 'move'
    })
    b.addEventListener('dragend', () => this.line(null))
    return li
  }

  private paintPicked() {
    for (const [k, li] of this.rows) { li.classList.toggle('picked', this.picked.has(k)); li.firstElementChild!.setAttribute('aria-pressed', String(this.picked.has(k))) }
    const n = this.chosen().length
    this.bar.querySelector('[data-do=remove]')!.textContent = n > 1 ? `Remove ${n}` : 'Remove'
  }

  mark() {
    if (!this.open) return
    const now = this.p.order()[this.p.now()]
    for (const [k, li] of this.rows) li.classList.toggle('now', k === now)
    this.rows.get(now)?.scrollIntoView({ block: 'nearest' })
    this.paintPicked()
  }

  /** Something was written; refresh the small pages it touched, once writing pauses. */
  inked() {
    if (!this.open) return
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => { for (const k of this.rows.keys()) if (this.inks.has(k)) void this.draw(k) }, 500)
  }

  private async draw(key: string) {
    const li = this.rows.get(key)
    if (!li) return
    const ink = this.p.inkFor(key), items = ink.map(i => i.item), stamp = this.p.stamp(key)
    if (this.stamps.get(key) !== stamp) { this.stamps.set(key, stamp); this.bases.delete(key); this.inks.delete(key) }
    const was = this.inks.get(key)
    if (was && was.length === items.length && was.every((x, i) => x === items[i])) return
    this.inks.set(key, items)
    const s = this.p.page(key), c = li.querySelector('canvas')!, k = WIDE / s.w
    let base = this.bases.get(key)
    if (!base) {
      c.height = tallOf(s); li.classList.toggle('long', c.height < (WIDE * s.h) / s.w - 1)
      base = new OffscreenCanvas(c.width, c.height)
      await s.paint(base.getContext('2d')!, k)
      this.bases.set(key, base)
    }
    const flat = new OffscreenCanvas(c.width, c.height), x = flat.getContext('2d')!
    x.drawImage(base, 0, 0); drawInk(x, judge(ink, base, k), k)
    c.getContext('2d')!.drawImage(flat, 0, 0)
    li.classList.toggle('inked', items.length > 0)
  }

  /* ---------- keyboard and dragging ---------- */

  private key = (e: KeyboardEvent) => {
    const order = this.p.order(), key = (e.target as HTMLElement).closest('li')?.dataset.key, i = key ? order.indexOf(key) : -1
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.remove(); return }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step || i < 0) return
    e.preventDefault()
    if (e.altKey) { const keys = this.chosen(), a = order.indexOf(keys[0]), b = order.indexOf(keys[keys.length - 1]); this.p.move(keys, step > 0 ? Math.min(order.length, b + 2) : Math.max(0, a - 1)) }
    else if (order[i + step]) { this.picked = new Set([order[i + step]]); this.from = order[i + step]; void this.p.go(i + step) }
    this.rows.get(e.altKey ? key! : order[i + step] ?? key!)?.querySelector('button')!.focus()
  }

  private gap(y: number) {
    const rows = [...this.list.children]
    const i = rows.findIndex(r => { const b = r.getBoundingClientRect(); return y < b.top + b.height / 2 })
    return i < 0 ? rows.length : i
  }
  private line(i: number | null) {
    ;[...this.list.children].forEach((r, n, all) => { r.classList.toggle('above', n === i); r.classList.toggle('below', i === all.length && n === all.length - 1) })
  }
  private over = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes('application/x-pages')) return
    e.preventDefault(); this.line(this.gap(e.clientY))
  }
  private drop = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes('application/x-pages')) return
    e.preventDefault(); e.stopPropagation(); this.line(null)
    this.p.move(this.chosen(), this.gap(e.clientY))
  }
}
