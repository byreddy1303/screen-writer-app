// Runs inside large frames from other sites. Our script in the main page can't look in there,
// so this one tells it which slide is showing, where it is, and how far the frame is scrolled.
import { pack, tonesOf } from '../core/dark'
import { within } from '../core/frames'
import type { Rect } from '../core/types'
import type { ToPage } from './messages'
import { Pager } from './pager'

/** `tones` says which parts of the slide are dark. */
export interface FromFrame { screenWriter: 'frame'; art: Rect | null; tones: string; scroll: { x: number; y: number } }
/** Named afresh in 1.2.1, so a script left over from before an update doesn't answer as well. */
export type ToFrame = { screenWriter: 'roll'; x: number; y: number; dx: number; dy: number } | { screenWriter: 'turn'; d: number }
  /** Where the tray is while this frame fills the screen, so we can say when the pointer comes to it. */
  | { screenWriter: 'tray'; parts: Rect[] }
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
    const b = el?.getBoundingClientRect(), r = el && b ? within(el, { x: b.x, y: b.y, w: b.width, h: b.height }) : null
    const m: FromFrame = { screenWriter: 'frame', art: r, tones, scroll: { x: box?.scrollLeft ?? 0, y: box?.scrollTop ?? 0 } }
    const s = JSON.stringify(m)
    if (s !== saidPlace) { saidPlace = s; window.top!.postMessage(m, '*') }
  }
  step()
  let tray: Rect[] = []
  // The tray can't hear the pointer while this frame fills the screen, so tell it.
  const near = (e: PointerEvent) => {
    if (chrome.runtime?.id && tray.some(r => e.clientX > r.x && e.clientX < r.x + r.w && e.clientY > r.y && e.clientY < r.y + r.h)) window.top!.postMessage({ screenWriter: 'near' }, '*')
  }
  addEventListener('pointermove', near, { capture: true, passive: true }); addEventListener('pointerdown', near, { capture: true, passive: true })
  addEventListener('message', e => {
    const m = e.data as ToFrame
    if ((e.source !== window.top && e.source !== window.parent) || !m || !chrome.runtime?.id) return
    if (m.screenWriter === 'tray') {
      tray = Array.isArray(m.parts) ? m.parts : []
      // A frame inside this one may be what fills the screen.
      const f = document.fullscreenElement
      if (f?.localName === 'iframe') (f as HTMLIFrameElement).contentWindow?.postMessage(m, '*')
      return
    }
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

if (window !== top && !reachable() && !window.__screenWriterFrame) {
  window.__screenWriterFrame = true
  // Costs nothing until the pens come out on the page around it.
  let again: (() => void) | null = null, wanted = false
  // A frame may not have been given its size yet when it is asked, and players often open theirs small or hidden.
  const begin = () => { if (wanted && !again && innerWidth > 300 && innerHeight > 200) again = start() }
  chrome.runtime.onMessage.addListener((m: ToPage) => { if (m.type === 'whichSlide') { wanted = true; if (again) again(); else begin() } })
  addEventListener('resize', begin)
}
