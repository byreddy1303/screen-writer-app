export interface Slide { n: number; total: number }

/**
 * Finds a slide or PDF viewer built into a page: a page-number box you can type
 * in, followed by "/ 49" or "of 49". Plain text such as "3 / 49" is ignored on
 * purpose, because photo carousels use it and would make ink blink.
 */
export class Pager {
  private box: HTMLInputElement | null = null
  private last: Slide | null = null
  private typed = { value: '', since: 0 }
  private scanned = -1e9

  read(now = performance.now()): Slide | null {
    if (!this.box || !alive(this.box) || !valid(this.box)) {
      if (now - this.scanned < 400) return this.box && alive(this.box) ? this.last : (this.last = null)
      this.scanned = now
      this.box = search(document)
    }
    const s = this.box && valid(this.box)
    // While a number is being typed, 12 passes through 1. Wait for it to settle.
    if (this.box && this.box.ownerDocument.activeElement === this.box) {
      if (this.typed.value !== this.box.value) this.typed = { value: this.box.value, since: now }
      if (now - this.typed.since < 600) return this.last
    }
    return (this.last = s || null)
  }

  /** Turn to the next or previous slide with the viewer's own button. */
  step(d: number): boolean {
    const box = this.box
    if (!box || !alive(box)) return false
    const want = d > 0 ? /\bnext\b|navigate_next|chevron_right|arrow_forward|^[›»→>]$/i : /\bprev(ious)?\b|navigate_before|chevron_left|arrow_back|^[‹«←<]$/i
    const about = (e: Element) => [e.id, e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('data-tooltip'), e.textContent].map(x => (x ?? '').replace(/\s+/g, ' ').trim())
    let near: Element | null = box.parentElement
    for (let up = 0; near && up < 8; up++, near = near.parentElement) {
      const b = [...near.querySelectorAll<HTMLElement>('button, a, [role=button], input[type=button]')].find(e => e.getClientRects().length && about(e).some(t => t.length < 60 && want.test(t)))
      if (b) { b.click(); return true }
    }
    // No buttons: type the number, as a person would.
    const s = valid(box)
    if (!s) return false
    box.value = String(Math.max(1, Math.min(s.total, s.n + d)))
    for (const t of ['input', 'change']) box.dispatchEvent(new Event(t, { bubbles: true }))
    box.form?.requestSubmit()
    return true
  }

  /** The viewer's own download link, when it offers one. */
  get download(): string | null {
    const doc = this.box?.ownerDocument
    if (!doc) return null
    const a = [...doc.querySelectorAll<HTMLAnchorElement>('a[href]')].find(e => e.getClientRects().length && /^https?:/.test(e.href) &&
      (e.hasAttribute('download') || /download/i.test(e.id) || /\/download\b|\.pdf($|[?#])/i.test(e.href)))
    return a?.href ?? null
  }
}

const alive = (i: HTMLInputElement) => i.isConnected && !!i.ownerDocument.defaultView

function search(doc: Document): HTMLInputElement | null {
  for (const i of doc.querySelectorAll('input')) if (valid(i) && !continuous(doc)) return i
  for (const f of doc.querySelectorAll('iframe')) {
    // Frames from another site keep their contents private; those report for themselves.
    const inner = f.contentDocument, r = f.getBoundingClientRect()
    const found = inner && r.width > 400 && r.height > 250 ? search(inner) : null
    if (found) return found
  }
  return null
}

/** A viewer that lays every page out in one long scroll needs no sorting by slide: its pages are separate things. */
function continuous(doc: Document) {
  let big = 0
  for (const c of doc.querySelectorAll('canvas, .page[data-page-number]')) {
    const r = c.getBoundingClientRect()
    if (r.width >= 240 && r.height >= 135 && !c.querySelector('canvas')) big++
  }
  return big > 1
}

function valid(i: HTMLInputElement): Slide | null {
  if (!/^(text|number|tel|)$/.test(i.type) || !/^\s*\d{1,4}\s*$/.test(i.value) || !i.getClientRects().length) return null
  // The total has to come straight after the box, however deep in the layout either of them is.
  const after = i.ownerDocument.createRange()
  after.setStartAfter(i)
  let up: Element | null = i.parentElement
  for (let n = 0; up && n < 6; n++, up = up.parentElement) {
    after.setEndAfter(up)
    const text = after.toString().replace(/\s+/g, ' ').trim()
    if (!text) continue
    const m = text.match(/^(?:\/|of\b)\s*(\d{1,4})(?!\d)/i), at = +i.value
    if (m) return +m[1] >= 2 && at >= 1 && at <= +m[1] ? { n: at, total: +m[1] } : null
    if (text.length > 6) return null
  }
  return null
}
