// Runs inside large frames from other sites. Our script in the main page can't look in there,
// so this one tells it which slide is showing, where it is, and how far the frame is scrolled.
import type { Rect } from '../core/types'
import type { ToPage } from './messages'
import { Pager } from './pager'

export interface FromFrame { screenWriter: 'frame'; art: Rect | null; dark: boolean; scroll: { x: number; y: number } }
export type ToFrame = { screenWriter: 'wheel'; x: number; y: number; dx: number; dy: number } | { screenWriter: 'step'; d: number }

const reachable = () => { try { return !!window.frameElement } catch { return false } }

/** The slide: the biggest canvas or picture on show. */
function biggest(): Element | null {
  let best: Element | null = null, most = 240 * 135
  for (const el of document.querySelectorAll('canvas, img, video')) {
    const r = el.getBoundingClientRect(), area = r.width * r.height
    if (area > most && r.bottom > 0 && r.top < innerHeight) { most = area; best = el }
  }
  return best
}
/** What scrolls in here: the page itself, or if that stands still, the box in the middle of it. */
function scroller(): Element | null {
  const root = document.scrollingElement
  if (root && root.scrollHeight > root.clientHeight + 1) return root
  for (let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); e; e = e.parentElement)
    if (e !== root && e.scrollHeight > e.clientHeight + 1 && e.clientHeight > innerHeight / 3 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e
  return root
}
function isDark(el: Element | null): boolean {
  if (!el || el.localName === 'video') return false
  try {
    const c = new OffscreenCanvas(16, 9).getContext('2d')!
    c.drawImage(el as HTMLCanvasElement, 0, 0, 16, 9)
    const d = c.getImageData(0, 0, 16, 9).data, light: number[] = []
    for (let i = 0; i < d.length; i += 4) light.push(d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722)
    return light.sort((a, b) => a - b)[light.length >> 1] < 102
  } catch { return false }
}

function start() {
  const pager = new Pager()
  let saidSlide = '', saidPlace = '', el: Element | null = null, box: Element | null = null, looked = 0, dark = false
  const step = () => {
    if (!chrome.runtime?.id) return
    requestAnimationFrame(step)
    const now = performance.now()
    if (now - looked > 250) {
      looked = now; el = biggest(); dark = isDark(el); box = scroller()
      const slide = pager.read(now), s = JSON.stringify(slide)
      if (s !== saidSlide) { saidSlide = s; void chrome.runtime.sendMessage({ type: 'slide', slide, where: location.origin + location.pathname, download: pager.download }).catch(() => {}) }
    }
    const r = el?.getBoundingClientRect()
    const m: FromFrame = { screenWriter: 'frame', art: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null, dark, scroll: { x: box?.scrollLeft ?? 0, y: box?.scrollTop ?? 0 } }
    const s = JSON.stringify(m)
    if (s !== saidPlace) { saidPlace = s; window.top!.postMessage(m, '*') }
  }
  step()
  addEventListener('message', e => {
    const m = e.data as ToFrame
    if (e.source !== window.top || !m) return
    if (m.screenWriter === 'step') return void pager.step(m.d)
    if (m.screenWriter !== 'wheel') return
    for (let t: Element | null = document.elementFromPoint(m.x, m.y); t; t = t.parentElement) {
      const x = t.scrollLeft, y = t.scrollTop
      if (t !== document.scrollingElement && !/auto|scroll/.test(getComputedStyle(t).overflow)) continue
      t.scrollBy({ left: m.dx, top: m.dy, behavior: 'instant' })
      if (t.scrollLeft !== x || t.scrollTop !== y) return
    }
  })
  return () => { saidSlide = saidPlace = '' }
}

if (window !== top && innerWidth > 300 && innerHeight > 200 && !reachable()) {
  // Costs nothing until the pens come out on the page around it.
  let again: (() => void) | null = null
  chrome.runtime.onMessage.addListener((m: ToPage) => { if (m.type === 'whichSlide') { if (again) again(); else again = start() } })
}
