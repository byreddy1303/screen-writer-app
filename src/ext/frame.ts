// Runs inside large frames from other sites. Our script in the main page can't look in there,
// so this one tells it which slide is showing, where it is, and how far the frame is scrolled.
import { pack, tonesOf } from '../core/dark'
import type { Rect } from '../core/types'
import type { ToPage } from './messages'
import { Pager } from './pager'

/** `tones` says which parts of the slide are dark. */
export interface FromFrame { screenWriter: 'frame'; art: Rect | null; tones: string; scroll: { x: number; y: number } }
/** Named afresh in 1.2.1, so a script left over from before an update doesn't answer as well. */
export type ToFrame = { screenWriter: 'roll'; x: number; y: number; dx: number; dy: number } | { screenWriter: 'turn'; d: number }
declare global { interface Window { __screenWriterFrame?: true } }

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

function start() {
  const pager = new Pager()
  let saidSlide = '', saidPlace = '', el: Element | null = null, box: Element | null = null, looked = 0, tones = ''
  const step = () => {
    if (!chrome.runtime?.id) return
    requestAnimationFrame(step)
    const now = performance.now()
    if (now - looked > 250) {
      looked = now; el = biggest(); tones = el ? pack(tonesOf(el as unknown as CanvasImageSource)) : ''; box = scroller()
      const slide = pager.read(now), s = JSON.stringify(slide)
      if (s !== saidSlide) { saidSlide = s; void chrome.runtime.sendMessage({ type: 'slide', slide, where: location.origin + location.pathname, download: pager.download }).catch(() => {}) }
    }
    const r = el?.getBoundingClientRect()
    const m: FromFrame = { screenWriter: 'frame', art: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null, tones, scroll: { x: box?.scrollLeft ?? 0, y: box?.scrollTop ?? 0 } }
    const s = JSON.stringify(m)
    if (s !== saidPlace) { saidPlace = s; window.top!.postMessage(m, '*') }
  }
  step()
  addEventListener('message', e => {
    const m = e.data as ToFrame
    if (e.source !== window.top || !m || !chrome.runtime?.id) return
    if (m.screenWriter === 'turn') return void pager.step(m.d)
    if (m.screenWriter !== 'roll') return
    for (let t: Element | null = document.elementFromPoint(m.x, m.y); t; t = t.parentElement) {
      const x = t.scrollLeft, y = t.scrollTop
      if (t !== document.scrollingElement && !/auto|scroll/.test(getComputedStyle(t).overflow)) continue
      t.scrollBy({ left: m.dx, top: m.dy, behavior: 'instant' })
      if (t.scrollLeft !== x || t.scrollTop !== y) return
    }
  })
  return () => { saidSlide = saidPlace = '' }
}

if (window !== top && innerWidth > 300 && innerHeight > 200 && !reachable() && !window.__screenWriterFrame) {
  window.__screenWriterFrame = true
  // Costs nothing until the pens come out on the page around it.
  let again: (() => void) | null = null
  chrome.runtime.onMessage.addListener((m: ToPage) => { if (m.type === 'whichSlide') { if (again) again(); else again = start() } })
}
