import { tonesOfPage, type Tones } from '../core/dark'
import { blobOf } from '../export/compose'
import type { Page } from './document'

/** How many points of the screen the pages that are kept drawn may have between them. Four bytes each. */
const ROOM = 4.2e7
/** A small picture of a page has no more points than this: the browser then never shows the page before it. */
const SMALL = 2.3e5
/** A page this far from the window is not worth drawing any more. */
const LOST = 4000

/** What the pages lie on, and where each is. */
export interface Table {
  page(key: string): Page | undefined
  /** How many points of the screen make one of the page's own. */
  sharp(p: Page): number
  /** How far a page is from what is being looked at. 0 while any of it can be seen. */
  far(key: string): number
  /** Whether it is about to be seen, or being seen. */
  near(key: string): boolean
  /** Its picture has just been drawn. */
  put(key: string, c: HTMLCanvasElement): void
  /** Its small picture is ready, or, with nothing given, is no longer true. */
  hint(key: string, url: string): void
  /** Nothing of it is to be kept on the desk. */
  clear(key: string): void
  /** The words on it, laid over it so that they can be picked out. */
  words(p: Page): Promise<void>
  /** Every page there is, in the order in which small pictures of them are wanted. */
  all(): string[]
  /** Nobody is writing, typing or scrolling. */
  quiet(): boolean
}

interface Job { key: string; k: number; stop: AbortController; on: boolean; done: Promise<void>; end(): void }

/**
 * Draws the pages of a document as they are needed: the one being looked at
 * first, then those around it. A page that has been drawn is kept for as long
 * as there is room, so that going back to it costs nothing. And of every page a
 * small picture is made once there is time for it, which stands in for the page
 * until it has been drawn. So however fast the pages go by, none is ever blank.
 */
export class Easel {
  /** The pages that are drawn, and how sharp. */
  readonly drawn = new Map<string, number>()
  /** What each page looks like from far off, dark and light. */
  readonly tones = new Map<string, Tones | null>()
  private jobs = new Map<string, Job>()
  private sizes = new Map<string, number>()
  private small = new Map<string, string>()
  private unworded = new Set<string>()
  private over = false
  private timer = 0

  constructor(private o: Table) { this.later(2500) }
  /** Whether there is a small picture of it to be seen until it is drawn. */
  hinted(key: string) { return !!this.small.get(key) }

  /** Have a page drawn. Settles once it is, or once it is no longer wanted. */
  show(p: Page, again = false): Promise<void> {
    const { key } = p, k = this.o.sharp(p), had = this.jobs.get(key)
    if (!again && (this.drawn.get(key) === k && !had)) return Promise.resolve()
    if (had && had.k === k && !again) return had.done
    had?.stop.abort(); had?.end()
    let end = () => {}
    const done = new Promise<void>(ok => { end = ok }), job: Job = { key, k, stop: new AbortController(), on: false, done, end }
    this.jobs.set(key, job)
    if (again) this.forget(key)
    this.next()
    return done
  }
  /** It is no longer wanted, drawn or not. */
  hide(key: string) {
    const job = this.jobs.get(key)
    if (job) { this.jobs.delete(key); job.stop.abort(); job.end() }
    this.drawn.delete(key); this.sizes.delete(key); this.unworded.delete(key)
  }
  /** What is on the page itself has changed, so what was kept of it is no longer true. */
  forget(key: string) { const url = this.small.get(key); this.small.delete(key); this.tones.delete(key); if (url) { this.o.hint(key, ''); URL.revokeObjectURL(url) } }
  destroy() { this.over = true; clearTimeout(this.timer); for (const j of this.jobs.values()) j.stop.abort(); for (const u of this.small.values()) URL.revokeObjectURL(u) }

  /** Take up the most urgent page. Another may be begun beside it only if it is being looked at. */
  private next() {
    const waiting = [...this.jobs.values()].filter(j => !j.on), busy = this.jobs.size - waiting.length
    if (!waiting.length || busy > 1) { if (!this.jobs.size) this.after(); return }
    const at = waiting.map(j => ({ j, far: this.o.far(j.key) })).sort((a, b) => a.far - b.far)
    // Scrolled past, and a long way off by now.
    for (const { j, far } of at) if (far > LOST && !this.o.near(j.key)) { this.jobs.delete(j.key); j.end(); if (!this.drawn.has(j.key)) this.o.clear(j.key) }
    const [first] = at
    if (!this.jobs.has(first.j.key)) return this.after()
    if (busy && first.far > 0) return
    void this.draw(first.j)
    if (!busy && at[1]?.far === 0) this.next()
  }
  private async draw(j: Job) {
    j.on = true
    const p = this.o.page(j.key), mine = () => this.jobs.get(j.key) === j && !this.over
    try {
      if (!p) return
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(p.w * j.k)); c.height = Math.max(1, Math.round(p.h * j.k))
      await p.paint(c.getContext('2d')!, j.k, true, j.stop.signal)
      if (!mine()) return
      this.drawn.set(j.key, j.k); this.sizes.set(j.key, c.width * c.height)
      if (!this.tones.has(j.key)) this.tones.set(j.key, tonesOfPage(c, c.width / 1000))
      this.unworded.add(j.key)
      this.o.put(j.key, c)
      // Now that it is there anyway, its small picture costs little.
      if (p.bare && !this.small.has(j.key)) void this.shrink(j.key, c)
    } catch (e) {
      // Given up on purpose, or a page that can't be drawn. The others still can.
      if (mine() && !j.stop.signal.aborted) console.warn('A page could not be drawn', j.key, e)
    } finally {
      if (this.jobs.get(j.key) === j) this.jobs.delete(j.key)
      j.end()
      if (!this.over) { this.thin(); this.next() }
    }
  }
  /** Give up the pages furthest away when there are too many. */
  private thin() {
    let total = 0
    for (const s of this.sizes.values()) total += s
    if (total <= ROOM) return
    const away = [...this.sizes].filter(([k]) => !this.o.near(k) && !this.jobs.has(k)).map(([k, s]) => ({ k, s, far: this.o.far(k) })).sort((a, b) => b.far - a.far)
    for (const { k, s, far } of away) { if (total <= ROOM || !far) return; total -= s; this.hide(k); this.o.clear(k) }
  }

  /** With everything drawn that is needed, the words can be laid over the pages that have come into view. */
  private laying = false
  private async after() {
    if (this.laying || this.over) return
    this.laying = true
    try {
      for (const k of [...this.unworded].sort((a, b) => this.o.far(a) - this.o.far(b))) {
        if (this.jobs.size || this.over) break
        const p = this.o.page(k)
        this.unworded.delete(k)
        if (p && this.drawn.has(k)) await this.o.words(p).catch(() => {})
      }
    } finally { this.laying = false }
    // Something was drawn in the meantime.
    if (!this.jobs.size && this.unworded.size && !this.over) void this.after()
  }

  /* ---------- small pictures ---------- */

  private async shrink(key: string, from: CanvasImageSource & { width: number; height: number }) {
    const s = Math.min(1, Math.sqrt(SMALL / (from.width * from.height))), c = new OffscreenCanvas(Math.max(1, Math.round(from.width * s)), Math.max(1, Math.round(from.height * s))), g = c.getContext('2d')!
    this.small.set(key, '')
    g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height)
    if (!this.tones.has(key)) this.tones.set(key, tonesOfPage(c, c.width / 1000))
    const b = await blobOf(c, 'image/webp', 0.82).catch(() => null)
    // It may have been changed since.
    if (!b || this.over || this.small.get(key) !== '') { if (this.small.get(key) === '') this.small.delete(key); return }
    const url = URL.createObjectURL(b)
    this.small.set(key, url); this.o.hint(key, url)
  }
  private later(ms: number) { clearTimeout(this.timer); if (!this.over) this.timer = window.setTimeout(() => void this.fill(), ms) }
  /** One page at a time, while nothing else is going on. */
  private async fill() {
    if (this.over) return
    if (document.hidden || this.jobs.size || !this.o.quiet()) return this.later(700)
    const key = this.o.all().find(k => !this.small.has(k) && this.o.page(k)?.bare), p = key && this.o.page(key)
    if (!p) return this.later(5000)
    this.small.set(p.key, '')
    try {
      const k = Math.sqrt(SMALL / (p.w * p.h)), c = new OffscreenCanvas(Math.max(1, Math.round(p.w * k)), Math.max(1, Math.round(p.h * k))), g = c.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
      await p.paint(g, k, true)
      if (this.small.get(p.key) === '') await this.shrink(p.key, c)
      this.later(30)
    } catch { this.later(4000) }
  }
}
