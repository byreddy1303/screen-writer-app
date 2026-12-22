import { diamondOf, loops, motifPath, petalPath, ringPath, type Motif } from '../core/cloth'
import { PRINTS } from '../core/woven'

/**
 * Small movements that answer something you did, each taken from a craft:
 * a wooden block printing where you press, a cord of marigold opening, a
 * muggu drawing itself. None of them hold anything up, and all of them stay
 * still if the Mac is set to reduce motion or they are switched off here.
 */
let on = true
const still = matchMedia('(prefers-reduced-motion: reduce)')
export const lively = () => on && !still.matches
export const setLively = (v: boolean) => { on = v; document.documentElement.classList.toggle('calm', !v) }

const NS = 'http://www.w3.org/2000/svg'
const layer = () => { let l = document.getElementById('flourish'); if (!l) { l = document.createElement('div'); l.id = 'flourish'; l.setAttribute('aria-hidden', 'true'); document.body.append(l) } return l }
const svg = (size: number, view: string, body: string) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', view); s.setAttribute('width', String(size)); s.setAttribute('height', String(size)); s.innerHTML = body; return s }
/** Play a movement, then clear it away. */
const play = (el: Element, frames: Keyframe[], ms: number, easing = 'cubic-bezier(.2,.7,.2,1)', delay = 0) => el.animate(frames, { duration: ms, easing, delay, fill: 'both' })

/** A carved block pressed on to a button, printing inside its edges and fading as the dye dries. */
export function print(el: HTMLElement, x: number, y: number, m: Motif) {
  const r = el.getBoundingClientRect(), box = document.createElement('div'), cs = getComputedStyle(el), size = Math.min(96, Math.max(44, r.height * 1.9))
  box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${cs.borderRadius};overflow:hidden;color:${cs.color}`
  const s = svg(size, '-52 -52 104 104', `<path d="${motifPath(m)}" fill="currentColor" fill-rule="evenodd"/>`)
  s.style.cssText = `position:absolute;left:${x - r.left - size / 2}px;top:${y - r.top - size / 2}px`
  box.append(s); layer().append(box)
  void play(s, [{ opacity: 0, scale: 1.35 }, { opacity: 0.42, scale: 1, offset: 0.22 }, { opacity: 0.34, scale: 1, offset: 0.45 }, { opacity: 0, scale: 1 }], 620).finished.then(() => box.remove())
}
/** Eight petals opening round a small button. */
export function open(el: HTMLElement) {
  const r = el.getBoundingClientRect(), size = Math.max(r.width, r.height) + 26, s = svg(size, '-50 -50 100 100', `<path d="${ringPath(0, 0, 8, 30, 15, 5, Math.PI / 8, 0.55, 0.3)}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>`)
  s.style.cssText = `position:fixed;left:${r.left + r.width / 2 - size / 2}px;top:${r.top + r.height / 2 - size / 2}px;color:var(--go)`
  layer().append(s)
  void play(s, [{ opacity: 0, scale: 0.55, rotate: '-22deg' }, { opacity: 0.85, offset: 0.35 }, { opacity: 0, scale: 1.06, rotate: '0deg' }], 460).finished.then(() => s.remove())
}
/** A few petals let go from a point. For something finished. */
export function petals(x: number, y: number, count = 14, colors = ['#f0a020', '#f2c230', '#e0641f', '#e0397f']) {
  if (!lively()) return
  for (let i = 0; i < count; i++) {
    const s = svg(16, '-1 -5 16 10', `<path d="${petalPath(0, 0, 13, 3.8, 0, 0.6, 0.5)}" fill="${colors[i % colors.length]}"/>`), a = -Math.PI / 2 + (i / (count - 1) - 0.5) * 2.7, far = 60 + ((i * 53) % 60), dx = Math.cos(a) * far, dy = Math.sin(a) * far * 0.8
    s.style.cssText = `position:fixed;left:${x - 8}px;top:${y - 8}px`
    layer().append(s)
    void play(s, [{ translate: '0 0', rotate: `${i * 40}deg`, opacity: 0 }, { translate: `${dx * 0.8}px ${dy}px`, rotate: `${i * 40 + 90}deg`, opacity: 1, offset: 0.35 }, { translate: `${dx * 1.25}px ${dy + 120}px`, rotate: `${i * 40 + 260}deg`, opacity: 0 }], 1100 + (i % 5) * 130, 'cubic-bezier(.25,.6,.5,1)').finished.then(() => s.remove())
  }
}
/** A muggu drawing itself round a point, then being brushed away. */
export function muggu(x: number, y: number, size = 150, rows = 3) {
  if (!lively()) return
  const g = 40, dots = diamondOf(rows), half = (rows * g) / 2 + 6
  const s = svg(size, `${-half} ${-half} ${half * 2} ${half * 2}`, loops(dots, g).map(d => `<path d="${d}" pathLength="1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="1" stroke-dashoffset="1"/>`).join('') + dots.map(([a, b]) => `<circle cx="${a * g}" cy="${b * g}" r="3"/>`).join(''))
  s.style.cssText = `position:fixed;left:${x - size / 2}px;top:${y - size / 2}px;color:var(--go)`
  layer().append(s)
  s.querySelectorAll('circle').forEach((c, i) => { c.setAttribute('fill', 'currentColor'); play(c, [{ opacity: 0 }, { opacity: 1 }], 120, 'linear', i * 26) })
  s.querySelectorAll('path').forEach((p, i) => play(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 900, 'cubic-bezier(.45,0,.3,1)', 160 + i * 120))
  void play(s, [{ opacity: 1 }, { opacity: 1, offset: 0.78 }, { opacity: 0 }], 1900, 'linear').finished.then(() => s.remove())
}
/** The front of something in the library lifting off and opening like a book, over whatever is loading behind it. */
export function openBook(front: Element, to: DOMRect) {
  if (!lively()) return
  const r = front.getBoundingClientRect(), box = document.createElement('div'), cover = front.cloneNode(true) as HTMLElement
  box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;perspective:1400px;transform-origin:0 0`
  cover.style.cssText = 'width:100%;height:100%;translate:0;transform-origin:0 50%;backface-visibility:hidden;margin:0'
  const leaf = document.createElement('div'); leaf.style.cssText = 'position:absolute;inset:0;background:var(--paper);border-radius:3px 8px 8px 3px;box-shadow:0 20px 50px -20px var(--shade)'
  box.append(leaf, cover); layer().append(box)
  const k = Math.min((to.height * 0.92) / r.height, (to.width * 0.8) / r.width), x = to.left + to.width / 2 - (r.width * k) / 2, y = to.top + to.height / 2 - (r.height * k) / 2
  play(cover, [{ transform: 'rotateY(0)' }, { transform: 'rotateY(0)', offset: 0.3 }, { transform: 'rotateY(-104deg)' }], 520, 'cubic-bezier(.5,0,.3,1)')
  void play(box, [{ transform: 'none', opacity: 1 }, { transform: `translate(${x - r.left}px, ${y - r.top}px) scale(${k})`, opacity: 1, offset: 0.7 }, { transform: `translate(${x - r.left}px, ${y - r.top}px) scale(${k * 1.04})`, opacity: 0 }], 620, 'cubic-bezier(.4,0,.2,1)').finished.then(() => box.remove())
}
let drew = 0
/** The next slide drawn across like a length of cloth, woven edge first. Turning quickly through many skips it. */
export function drawAcross(el: HTMLElement, way: 1 | -1) {
  const t = performance.now(), quick = t - drew < 420
  drew = t
  if (!lively() || quick) return
  const r = el.getBoundingClientRect(), strip = document.createElement('div'), o = { duration: 250, easing: 'cubic-bezier(.3,.6,.2,1)' }
  strip.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:10px;height:${r.height}px;background:var(--edge-v) 0 0 / var(--edge-v-size) repeat-y;box-shadow:0 0 14px var(--shade)`
  layer().append(strip)
  el.animate([{ clipPath: way > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }], o)
  document.querySelectorAll('[data-screen-writer]').forEach(x => x.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, {}], o))
  const at = (x: number) => ({ transform: `translateX(${x}px)` })
  void strip.animate(way > 0 ? [at(r.width - 10), at(0)] : [at(0), at(r.width - 10)], { ...o, fill: 'both' }).finished.then(() => strip.remove())
}
const FOLD: Keyframe[] = [{ scale: '1 1', opacity: 1 }, { scale: '1 .45', opacity: 0.9, offset: 0.45 }, { scale: '.3 .1', opacity: 0 }]
/** Something being taken away: it folds up like cloth. */
export async function fold(el: Element) { if (lively()) await play(el, FOLD, 260, 'cubic-bezier(.5,0,.8,.4)').finished }
/** The same for a page that has already gone. Only its picture folds, so the next key can follow at once. */
export function foldPicture(sheet: HTMLElement) {
  const c = sheet.querySelector('canvas'), r = sheet.getBoundingClientRect()
  if (!lively() || !c || !r.width) return
  const g = document.createElement('canvas'), k = Math.min(1, 1000 / r.width)
  g.width = r.width * k; g.height = r.height * k
  g.getContext('2d')!.drawImage(c, 0, 0, g.width, g.height)
  g.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;box-shadow:0 18px 40px -20px var(--shade)`
  layer().append(g)
  void play(g, FOLD, 280, 'cubic-bezier(.5,0,.8,.4)').finished.then(() => g.remove())
}
/** Something new: it unrolls from its top edge. */
export const unroll = (el: Element, ms = 260) => { if (lively()) el.animate([{ clipPath: 'inset(-60px -20px 100% -20px)', opacity: 0.4 }, { clipPath: 'inset(-60px -20px -60px -20px)', opacity: 1 }], { duration: ms, easing: 'cubic-bezier(.2,.7,.2,1)' }) }

const WIDE = '.act, .plain, .go, .menu button, .kinds button, .start, .tab, .chip, .hit, .entry, .item, .seg button, .does button, .tools button, #bulk button, #drop', SMALL = '.ic, .day, .ways button, .dots button, .b, .ink'
let room = 'library'
export const inRoom = (r: string) => { room = r }
/** Listen for presses anywhere on this page. */
export function enliven() {
  addEventListener('pointerdown', e => {
    if (!lively() || e.button) return
    // The pen tray keeps its parts to itself, so ask for what was really pressed.
    const t = e.composedPath()[0] as HTMLElement, wide = t.closest?.<HTMLElement>(WIDE), small = t.closest?.<HTMLElement>(SMALL), el = small ?? wide
    if (!el || (el as HTMLButtonElement).disabled || el.closest('.danger')) return
    if (small) open(small); else print(wide!, e.clientX, e.clientY, (el.dataset.print as Motif) ?? PRINTS[room] ?? 'lotus')
  }, { capture: true, passive: true })
}
