import { OURS } from './frames'

/** How deep our boxes lie. No page has anything this far down. */
const DEPTH = 120
/** How often we may look again within one frame. */
const LOOKS = 4
/** How long to go on looking, frame by frame, after something last moved. */
const CALM = 220

/**
 * Says when to put ink where its words are.
 *
 * Pages change by themselves: an answer is written out word by word, a picture
 * arrives, a list takes in more rows. Ink must move in the very frame in which
 * its words do. Asked any earlier, the page hasn't settled yet; any later, and
 * the ink is seen to trail behind. The right moment is after the page has laid
 * itself out and before it is painted, and the browser calls on a script then
 * for one reason only: the size of something has changed. So we keep a few
 * boxes that can't be seen, and change the size of one whenever the page does
 * anything.
 *
 * The page may correct itself in that same moment, to keep its last line in
 * view for one. The browser then goes round again, but reports only what lies
 * deeper than what it has reported already. So our boxes lie inside one
 * another, deeper than anything in the page, and the next one gives us another
 * look after the page has had its turn.
 */
export class Steady {
  private boxes: HTMLElement[] = []
  private top = document.createElement('div')
  private sizes = new ResizeObserver(l => this.laidOut(l))
  private changes = new MutationObserver(l => this.changed(l))
  private fresh = new Set<Element>()
  /** Something was put into the page or taken out of it, or its text changed. */
  private other = false
  private on = false
  private until = 0
  private frame = 0
  private asked = 0
  /** The things ink is glued to, and everything around them. */
  private around = new Set<Element>()
  /** Those whose size the browser is watching for us. */
  private sized = new Set<Element>()
  private roots = new Set<Node>()
  private later = 0
  private stops: (() => void)[] = []

  /**
   * `look` puts the ink in its place and says whether anything had moved. It is
   * given what has come into the page since last time, or null if nothing came
   * or went, and whether it has been called before in this frame. `stale` is
   * told at once that the page is no longer what it was.
   */
  constructor(private home: ShadowRoot, private look: (fresh: Element[] | null, once: boolean) => boolean, private stale: () => void) {
    this.top.style.cssText = 'position:fixed;left:0;top:0;width:9px;height:1px;contain:strict;visibility:hidden;pointer-events:none;'
    let at: HTMLElement = this.top
    for (let i = 0; i < DEPTH + LOOKS; i++) {
      const d = document.createElement('div')
      if (i >= DEPTH) { d.style.cssText = 'width:1px;height:1px;'; this.boxes.push(d) }
      at.append(d); at = d
    }
  }

  /** Begin, or leave the page alone while there is no ink on it. */
  run(on: boolean) {
    if (on === this.on) return
    this.on = on
    if (!on) return this.rest()
    this.home.append(this.top)
    for (const b of this.boxes) this.sizes.observe(b)
    this.observe(document.documentElement)
    const hear = (t: EventTarget, types: string, f: (e: Event) => void) => { for (const type of types.split(' ')) { t.addEventListener(type, f, { capture: true, passive: true }); this.stops.push(() => t.removeEventListener(type, f, { capture: true })) } }
    // A picture or a typeface has arrived.
    hear(document, 'load error toggle', this.wake); hear(document.fonts, 'loadingdone', this.wake)
    hear(window, 'resize', this.wake)
    // What is pressed or ticked can open and close things by style alone.
    hear(document, 'change click focusin focusout', () => this.stir(120))
    hear(document, 'transitionrun transitionstart animationstart', e => { if (this.around.has(e.target as Element)) this.stir(400) })
  }
  private rest() {
    for (const f of this.stops) f()
    this.stops = []
    this.sizes.disconnect(); this.changes.disconnect(); this.top.remove()
    this.around.clear(); this.sized.clear(); this.roots.clear(); this.fresh.clear()
    cancelAnimationFrame(this.frame); this.frame = 0
    clearTimeout(this.later); this.later = 0
  }

  private observe(root: Node) {
    if (this.roots.has(root)) return
    this.roots.add(root)
    this.changes.observe(root, { childList: true, subtree: true, characterData: true, attributes: true })
  }

  /** Watch these things and all that is around them, whose sizes tell of changes that nothing else does. */
  watch(things: Iterable<Element>) {
    if (!this.on) return
    const next = new Set<Element>()
    for (const t of things) for (let e: Element | null = t; e && !next.has(e); ) {
      next.add(e)
      if (e.parentElement) { e = e.parentElement; continue }
      // Changes inside a web component aren't announced to the page around it.
      const root = e.getRootNode()
      if (root instanceof ShadowRoot) { this.observe(root); e = root.host } else e = null
    }
    this.around = next
    // Never in the middle of a round: the browser complains to the page when something new turns up then.
    this.later ||= window.setTimeout(() => {
      this.later = 0
      if (!this.on) return
      for (const e of this.sized) if (!this.around.has(e)) { this.sizes.unobserve(e); this.sized.delete(e) }
      for (const e of this.around) if (!this.sized.has(e)) { this.sizes.observe(e); this.sized.add(e) }
    }, 0)
  }

  /** Look once the page has been laid out next, which may still be in this frame. */
  wake = () => { if (this.on) this.poke(0) }
  /** Look in every frame for a while, because something is moving. */
  stir(ms = CALM) {
    if (!this.on) return
    this.until = Math.max(this.until, performance.now() + ms)
    this.frame ||= requestAnimationFrame(this.tick)
  }
  private tick = () => {
    this.frame = 0
    const now = performance.now()
    // Scripts can move things along without announcing it.
    if (now - this.asked > 120) { this.asked = now; if (this.moving()) this.until = Math.max(this.until, now + CALM) }
    if (now > this.until || document.hidden) return
    this.poke(0)
    this.frame = requestAnimationFrame(this.tick)
  }
  private moving() {
    return document.getAnimations().some(a => a.playState === 'running' && a.timeline === document.timeline && this.around.has((a.effect as KeyframeEffect | null)?.target as Element))
  }

  /** Give a box a size it hasn't just had. Back and forth between two wouldn't do: twice before the page is laid out would look like never. */
  private poke(i: number) { const { style } = this.boxes[i]; style.width = `${(parseInt(style.width) % 997) + 1}px` }

  private news = false
  /** Whether anything in the page has changed since this was last asked. */
  changedSince(): boolean { const { news } = this; this.news = false; return news }

  private changed(list: MutationRecord[]) {
    let any = false
    for (const { type, target, addedNodes, removedNodes } of list) {
      const el = (target.nodeType === 1 ? target : target.parentElement) as Element | null
      if (el?.hasAttribute(OURS)) continue
      if (type === 'childList') {
        for (const n of addedNodes) if (n.nodeType === 1) { if (!(n as Element).hasAttribute(OURS)) { this.fresh.add(n as Element); any = this.other = true } } else if (el) { this.fresh.add(el); any = this.other = true }
        for (const n of removedNodes) if (n.nodeType !== 1 || !(n as Element).hasAttribute(OURS)) { any = this.other = true; break }
      } else {
        if (type === 'characterData' && el) { this.fresh.add(el); this.other = true }
        any = true
      }
    }
    if (!any) return
    this.news = true
    this.stale()
    this.wake()
  }

  private laidOut(list: ResizeObserverEntry[]) {
    if (!this.on || document.hidden) return
    const level = Math.max(0, ...list.map(e => this.boxes.indexOf(e.target as HTMLElement)))
    const fresh = this.other ? [...this.fresh] : null
    this.fresh.clear(); this.other = false
    const moved = this.look(fresh, level > 0)
    if (moved) this.stir()
    // Once more after the page has had its own turn, and again for as long as that moves something.
    if ((moved || level === 0) && level + 1 < LOOKS) this.poke(level + 1)
  }

  destroy() { this.run(false) }
}
