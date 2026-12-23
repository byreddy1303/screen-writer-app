import type { Placed } from '../export/compose'
import type { Writer } from '../core/writer'
import type { Rect } from '../core/types'
import { inPieces, lookAgain, viewOf } from '../core/anchor'
import { back } from '../core/layers'
import { fileName } from '../platform/library'
import { ask, type CaptureSpec } from './messages'

const MAX_SHOTS = 60
const settle = (ms: number) => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, ms))))

/** The box that holds the page's content when the page itself doesn't scroll, as in most web apps. */
function mainScroller(): HTMLElement | null {
  const root = document.scrollingElement!
  if (root.scrollHeight > innerHeight + 40) return null
  let best: HTMLElement | null = null, most = innerWidth * innerHeight * 0.25
  for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
    if (el.scrollHeight < el.clientHeight + 40 || el.clientWidth * el.clientHeight <= most) continue
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) { best = el; most = el.clientWidth * el.clientHeight }
  }
  return best
}

/** Bars that hang on while the page scrolls would be repeated in every strip. */
function calmBars() {
  const undo: (() => void)[] = [], fixed: HTMLElement[] = []
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    const pos = getComputedStyle(el).position
    if (pos !== 'fixed' && pos !== 'sticky') continue
    const was = el.getAttribute('style')
    undo.push(() => { if (was === null) el.removeAttribute('style'); else el.setAttribute('style', was) })
    if (pos === 'fixed') fixed.push(el)
    else { el.style.setProperty('position', 'relative', 'important'); el.style.setProperty('inset', 'auto', 'important') }
  }
  return { hideFixed: () => fixed.forEach(e => e.style.setProperty('visibility', 'hidden', 'important')), restore: () => undo.forEach(f => f()) }
}

export async function savePage(w: Writer, format: CaptureSpec['format']): Promise<string> {
  const box = mainScroller(), root = document.scrollingElement as HTMLElement
  const el = box ?? root, was = { x: el.scrollLeft, y: el.scrollTop }
  const job = crypto.randomUUID()
  const smooth = document.createElement('style')
  smooth.textContent = '*{scroll-behavior:auto!important}'
  let cut = false
  await w.clean(true, async () => {
    document.head.append(smooth)
    const bars = calmBars()
    try {
      // A chat may hang from the bottom: its newest end is at zero, and everything older lies below that.
      const zero = () => (box && back(box).up ? box.clientHeight - box.scrollHeight : 0)
      const go = (y: number) => el.scrollTo({ left: 0, top: y + zero(), behavior: 'instant' })
      const viewH = box ? box.clientHeight : innerHeight
      const width = box ? box.clientWidth : root.clientWidth
      // Where messages are loaded as they come near, they have their real height only once they have been seen. So look over all of it first.
      const loads = inPieces(box)
      if (loads) for (let y = el.scrollHeight, i = 0; y > 0 && i < MAX_SHOTS * 1.4; y -= viewH * 0.8, i++) { go(y); await settle(20) }
      const found = new Map<string, Placed>()
      /** Note where the ink is. What is on messages that aren't loaded just now is found when they are. */
      const gather = () => {
        if (loads) lookAgain(true)
        w.relayout()
        for (const l of w.layers.values()) {
          const main = box ? l.how === 'in' && l.el === box : l.key === 'page'
          if (box && !main) continue
          const o = l.origin(), shift = main ? { x: 0, y: -zero() } : { x: o.x + scrollX, y: o.y + scrollY }
          let clip: Rect | undefined
          if (!main && l.how === 'in') { const r = viewOf(l.el!); clip = { ...r, x: r.x + scrollX, y: r.y + scrollY } }
          for (const item of l.items) {
            if (!l.shows(item)) continue
            const t = l.tf(item)
            found.set(item.id, { item, clip: t.clip ? { ...t.clip, x: t.clip.x + shift.x, y: t.clip.y + shift.y } : clip, tf: { s: t.s, dx: t.dx + shift.x, dy: t.dy + shift.y } })
          }
        }
      }
      go(0); await settle(120)
      for (let i = 0, y = 0; ; i++) {
        go(y); await settle(i ? 90 : 0)
        if (loads) gather()
        const at = el.scrollTop - zero(), total = el.scrollHeight
        const r = box?.getBoundingClientRect()
        const inset = { x: r ? r.left + box!.clientLeft : 0, y: r ? r.top + box!.clientTop : 0 }
        // The last strip can't scroll as far as asked, so take only its new part.
        const skip = Math.max(0, y - at)
        const from: Rect = { x: inset.x, y: inset.y + skip, w: width, h: Math.min(viewH, innerHeight - inset.y) - skip }
        await ask({ type: 'shot', job, from, at: { x: 0, y }, viewWidth: innerWidth, progress: `${Math.min(99, Math.round((y / total) * 100))}%` })
        if (!i) bars.hideFixed()
        y += from.h
        if (y >= el.scrollHeight - 1) break
        if (i + 1 >= MAX_SHOTS) { cut = true; break }
      }
      go(0); await settle(0)
      const height = cut ? MAX_SHOTS * viewH : el.scrollHeight
      if (!loads) gather()
      const placed = [...found.values()]
      placed.sort((a, b) => a.item.z - b.item.z)
      const title = document.title || location.hostname
      await ask({ type: 'finish', job, spec: { format, title, url: location.href, file: fileName(title, format), width, height, dpr: devicePixelRatio, placed } })
    } catch (e) { void ask({ type: 'cancel', job }).catch(() => {}); throw e }
    finally { bars.restore(); smooth.remove(); el.scrollTo({ left: was.x, top: was.y, behavior: 'instant' }) }
  })
  w.relayout()
  const kind = { png: 'picture', pdf: 'PDF', html: 'HTML file' }[format]
  return cut ? `Saved the first ${MAX_SHOTS} screens as a ${kind} in Downloads. The page is longer than that.` : `Saved the whole page as a ${kind} in Downloads.`
}

export async function copyView(w: Writer): Promise<string> {
  if (!navigator.clipboard?.write) throw new Error('This page isn’t secure, so Chrome won’t let it copy pictures. Save a picture instead.')
  const image = w.clean(false, () => ask<string>({ type: 'view' })).then(url => {
    const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0))
    return new Blob([bytes], { type: 'image/png' })
  })
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
  return 'Copied. Paste it anywhere.'
}
