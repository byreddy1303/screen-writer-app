import type { Line } from '../platform/seen'

let ruler: CanvasRenderingContext2D | null = null
/**
 * Words read off a picture of a page, laid over it unseen, so that they can be
 * selected and copied like printed ones. `own` is the page before it was
 * turned by hand, and `turn` how far it was, in degrees.
 */
export function layLines(box: HTMLElement, lines: Line[], own: { w: number; h: number }, turn: number) {
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = '100px sans-serif'
  const page = document.createElement('div'), lying = turn % 180 !== 0
  page.className = 'seen'
  page.style.cssText = `left:${turn === 90 || turn === 180 ? 100 : 0}%;top:${turn === 180 || turn === 270 ? 100 : 0}%;width:${lying ? (100 * own.w) / own.h : 100}%;height:${lying ? (100 * own.h) / own.w : 100}%;transform:rotate(${turn}deg)`
  for (const l of lines) {
    const s = document.createElement('span'), size = l.h * own.h * 0.8, wide = (ruler.measureText(l.t).width * size) / 100
    s.textContent = l.t
    s.style.cssText = `left:${l.x * 100}%;top:${(l.y + l.h * 0.1) * 100}%;font-size:calc(var(--total-scale-factor) * ${size.toFixed(2)}px);transform:scaleX(${((l.w * own.w) / (wide || 1)).toFixed(4)})`
    page.append(s, document.createElement('br'))
  }
  box.append(page)
}
