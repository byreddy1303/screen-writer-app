export interface Slide { n: number; total: number }

/**
 * Finds a slide or PDF viewer built into a page: a page-number box you can type
 * in, with "/ 49" or "of 49" beside it. Plain text such as "3 / 49" is ignored
 * on purpose, because photo carousels use it and would make ink blink.
 */
export class Pager {
  private box: HTMLInputElement | null = null
  private last: Slide | null = null
  private typed = { value: '', since: 0 }
  private scanned = 0

  read(now = performance.now()): Slide | null {
    if (!this.box?.isConnected || !valid(this.box)) {
      if (now - this.scanned < 900) return this.last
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
}

function search(doc: Document): HTMLInputElement | null {
  for (const i of doc.querySelectorAll('input')) if (valid(i)) return i
  for (const f of doc.querySelectorAll('iframe')) {
    // Frames from another site keep their contents private; those report for themselves.
    const inner = f.contentDocument, r = f.getBoundingClientRect()
    const found = inner && r.width > 400 && r.height > 250 ? search(inner) : null
    if (found) return found
  }
  return null
}

function valid(i: HTMLInputElement): Slide | null {
  if (!/^(text|number|tel|)$/.test(i.type) || !/^\s*\d{1,4}\s*$/.test(i.value) || !i.getClientRects().length) return null
  const n = +i.value
  let near: Element | null = i.parentElement
  for (let up = 0; near && up < 3; up++, near = near.parentElement) {
    const text = (near.textContent ?? '').trim()
    if (text.length > 160) return null
    const m = text.match(/(?:\/|\bof\b)\s*(\d{1,4})(?!\d)/i)
    if (m) return +m[1] >= 2 && n >= 1 && n <= +m[1] ? { n, total: +m[1] } : null
  }
  return null
}
