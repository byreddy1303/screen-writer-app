import { I } from '../app/icons'
import { h } from '../app/ui'

/** The boxes of some selected words, joined up so that each line has one. */
export function linesOf(rects: Iterable<DOMRect>): DOMRect[] {
  const out: DOMRect[] = []
  for (const r of [...rects].filter(r => r.width > 1 && r.height > 3).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const i = out.findIndex(o => Math.min(o.bottom, r.bottom) - Math.max(o.y, r.y) > Math.min(o.height, r.height) * 0.55 && r.x - o.right < r.height * 3 && o.x - r.right < r.height * 3)
    if (i < 0) { out.push(r); continue }
    const o = out[i], x = Math.min(o.x, r.x), y = Math.min(o.y, r.y)
    out[i] = new DOMRect(x, y, Math.max(o.right, r.right) - x, Math.max(o.bottom, r.bottom) - y)
  }
  return out
}

/**
 * Words selected on a page, and what can be done with them. The bar comes up
 * once the mouse is let go, and leaves with the selection.
 */
export function pickedWords(o: { on(): boolean; highlight(lines: DOMRect[]): void; note(text: string, page: HTMLElement, at: DOMRect): void }) {
  const text = () => (getSelection()?.toString() ?? '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim()
  const boxes = () => { const s = getSelection(); return s?.rangeCount ? linesOf(s.getRangeAt(0).getClientRects()) : [] }
  const page = () => { const s = getSelection(), n = s && !s.isCollapsed ? s.anchorNode : null; return ((n instanceof Element ? n : n?.parentElement)?.closest('.textLayer')?.closest('.sheet') as HTMLElement | undefined) ?? null }
  const done = (f: (p: HTMLElement) => void) => { const p = page(); if (p) f(p); getSelection()?.removeAllRanges(); bar.hidden = true }
  const button = (i: keyof typeof I, label: string, f: () => void) => { const b = h('button', { type: 'button', class: 'wordy', html: I[i], onclick: f, onpointerdown: (e: Event) => e.preventDefault() }); b.append(label); return b }
  const bar = h('div', { id: 'words', class: 'float', role: 'toolbar', 'aria-label': 'Selected words', hidden: true },
    button('plus', 'Make a note', () => done(p => { const l = boxes(); if (l.length) { const x = Math.min(...l.map(r => r.x)), y = Math.min(...l.map(r => r.y)); o.note(text(), p, new DOMRect(x, y, Math.max(...l.map(r => r.right)) - x, Math.max(...l.map(r => r.bottom)) - y)) } })),
    button('mark', 'Highlight', () => done(() => o.highlight(boxes()))),
    button('copy', 'Copy', () => { void navigator.clipboard.writeText(text()); bar.hidden = true }))
  document.body.append(bar)
  let held = false
  const look = () => {
    const l = o.on() && page() && text() ? boxes() : []
    bar.hidden = !l.length || held
    if (bar.hidden) return
    const b = bar.getBoundingClientRect(), top = Math.min(...l.map(r => r.y)), foot = Math.max(...l.map(r => r.bottom)), x = Math.min(...l.map(r => r.x)), right = Math.max(...l.map(r => r.right)), over = top - b.height - 10
    bar.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, (x + right) / 2 - b.width / 2))}px`
    bar.style.top = `${over > 54 ? over : Math.min(innerHeight - b.height - 8, foot + 10)}px`
  }
  addEventListener('pointerdown', e => { if (!bar.contains(e.target as Node)) { held = true; bar.hidden = true } }, true)
  addEventListener('pointerup', () => { held = false; setTimeout(look) }, true)
  document.addEventListener('selectionchange', () => { if (!held) look() })
  addEventListener('scroll', () => { if (!bar.hidden) look() }, { capture: true, passive: true })
}
