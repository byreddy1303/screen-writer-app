// Telling dark paper from light, so that highlighter can be seen on both.
import type { Rect } from './types'

/** What a picture looks like from far off: one cell for each patch of it, 1 where it is dark. */
export interface Tones { w: number; h: number; dark: Uint8Array }

/** Cells across and down a slide. */
export const COLS = 48, ROWS = 27
/** Dimmer than this, out of 255, is dark. */
const DIM = 102
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Null when there is nothing to see: the picture is mostly see-through, or its pixels are private to another site. */
export function tonesOf(pic: CanvasImageSource, w = COLS, h = ROWS): Tones | null {
  try {
    const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!
    c.imageSmoothingQuality = 'high'; c.drawImage(pic, 0, 0, w, h)
    const d = c.getImageData(0, 0, w, h).data, dark = new Uint8Array(w * h)
    let clear = 0
    for (let i = 0; i < dark.length; i++) {
      const p = i * 4
      if (d[p + 3] < 128) clear++
      else if (d[p] * 0.2126 + d[p + 1] * 0.7152 + d[p + 2] * 0.0722 < DIM) dark[i] = 1
    }
    return clear * 2 > dark.length ? null : { w, h, dark }
  } catch { return null }
}
/** The same for a finished picture of a page, however long. `scale` is how many of its pixels make one on screen. */
export const tonesOfPage = (pic: OffscreenCanvas | HTMLCanvasElement, scale: number) =>
  tonesOf(pic, clamp(Math.round(pic.width / scale / 16), 8, 400), clamp(Math.round(pic.height / scale / 16), 8, 6000))

const recent = new WeakMap<Element, { t: number; is: Tones | null }>()
/** A slide, picture or video on the page. Looked at again after a moment, since what it shows can change. */
export function tonesHere(el: Element): Tones | null {
  const now = performance.now(), was = recent.get(el)
  if (was && now - was.t < 240) return was.is
  const is = tonesOf(el as unknown as CanvasImageSource)
  recent.set(el, { t: now, is })
  return is
}

/** Whether a spot is dark, going by the cells around it. Beside the picture counts as light. */
export function darkSpot(t: Tones, at: Rect, x: number, y: number): boolean {
  const cx = Math.floor(((x - at.x) / at.w) * t.w), cy = Math.floor(((y - at.y) / at.h) * t.h)
  let dark = 0, all = 0
  for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) if (i >= 0 && j >= 0 && i < t.w && j < t.h) { all++; dark += t.dark[j * t.w + i] }
  return dark * 2 > all
}

/** For sending out of a frame: four cells to a letter. */
export function pack(t: Tones | null): string {
  if (!t) return ''
  let s = ''
  for (let i = 0; i < t.dark.length; i += 4) s += ((t.dark[i] << 3) | (t.dark[i + 1] << 2) | (t.dark[i + 2] << 1) | t.dark[i + 3]).toString(16)
  return s
}
export function unpack(s: unknown): Tones | null {
  if (typeof s !== 'string' || s.length !== (COLS * ROWS) / 4 || /[^0-9a-f]/.test(s)) return null
  const dark = new Uint8Array(COLS * ROWS)
  for (let i = 0; i < s.length; i++) { const v = parseInt(s[i], 16); for (let b = 0; b < 4; b++) dark[i * 4 + b] = (v >> (3 - b)) & 1 }
  return { w: COLS, h: ROWS, dark }
}

/**
 * Whether most of a stroke lies on something dark, asked at nine places along
 * it. One place isn't enough: slides often have white figures pasted on black.
 * Null if none of it can be seen.
 */
export function mostly(pts: readonly number[], dark: (x: number, y: number) => boolean | null): boolean | null {
  const last = pts.length / 3 - 1
  if (!last) return dark(pts[0], pts[1])
  let seen = 0, yes = 0
  for (let k = 0; k < 9; k++) {
    const at = (k / 8) * last, i = Math.floor(at), j = Math.min(last, i + 1), u = at - i
    const is = dark(pts[i * 3] + (pts[j * 3] - pts[i * 3]) * u, pts[i * 3 + 1] + (pts[j * 3 + 1] - pts[i * 3 + 1]) * u)
    if (is !== null) { seen++; if (is) yes++ }
  }
  return seen ? yes * 2 > seen : null
}

const tones = new Map<string, { light: number; solid: number }>()
/** How light a colour written in any CSS form is, and how solid. Painted and read back, because `oklch(0.98 0 0)` can't be read as numbers. */
export function toneOf(css: string): { light: number; solid: number } {
  let t = tones.get(css)
  if (!t) {
    const c = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
    c.fillStyle = css; c.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data
    if (tones.size > 400) tones.clear()
    tones.set(css, (t = { light: (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255, solid: a / 255 }))
  }
  return t
}

const turns = new Map<string, string>()
/** Light for dark and dark for light, keeping the hue: white turns black, pale yellow turns brown. */
export function turned(hex: string): string {
  let t = turns.get(hex)
  if (!t) {
    const v = parseInt(hex.slice(1, 7), 16), r = 255 - (v >> 16), g = 255 - ((v >> 8) & 255), b = 255 - (v & 255)
    const to = (x: number) => Math.round(clamp(x, 0, 255)).toString(16).padStart(2, '0')
    turns.set(hex, (t = `#${to(-0.574 * r + 1.43 * g + 0.144 * b)}${to(0.426 * r + 0.43 * g + 0.144 * b)}${to(0.426 * r + 1.43 * g - 0.856 * b)}`))
  }
  return t
}
