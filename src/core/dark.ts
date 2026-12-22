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

/**
 * Light figures pasted on a dark page, such as a diagram on a black slide, as
 * boxes in the picture's own pixels. Lines of text are light too, but thin, so
 * anything that doesn't survive losing a little from every side is left out.
 */
export function lightFigures(pic: OffscreenCanvas): Rect[] {
  const cell = Math.max(4, Math.round(pic.width / 160)), w = Math.ceil(pic.width / cell), h = Math.ceil(pic.height / cell)
  const small = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!
  small.imageSmoothingQuality = 'high'; small.drawImage(pic, 0, 0, w, h)
  const d = small.getImageData(0, 0, w, h).data, light = Uint8Array.from({ length: w * h }, (_, i) => +(d[i * 4] * 0.2126 + d[i * 4 + 1] * 0.7152 + d[i * 4 + 2] * 0.0722 > 165))
  const core = light.map((v, i) => { const x = i % w, y = (i / w) | 0; if (!v || !x || !y || x === w - 1 || y === h - 1) return 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!light[i + b * w + a]) return 0; return 1 })
  const out: Rect[] = [], seen = new Uint8Array(w * h), ctx = pic.getContext('2d')!
  let bits: { x0: number; y0: number; x1: number; y1: number }[] = []
  for (let i = 0; i < core.length; i++) {
    if (!core[i] || seen[i]) continue
    let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0
    const todo = [i]; seen[i] = 1
    while (todo.length) {
      const j = todo.pop()!, x = j % w, y = (j / w) | 0
      n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      for (const k of [j - 1, j + 1, j - w, j + w]) if (core[k] && !seen[k]) { seen[k] = 1; todo.push(k) }
    }
    if (n > 5) bits.push({ x0, y0, x1, y1 })
  }
  // The lines of a table or a diagram cut its paper into pieces. Pieces that nearly touch are one figure.
  for (let again = true; again;) {
    again = false
    for (let a = 0; a < bits.length && !again; a++) for (let b = a + 1; b < bits.length; b++) {
      const p = bits[a], q = bits[b], gap = 5
      if (p.x0 > q.x1 + gap || q.x0 > p.x1 + gap || p.y0 > q.y1 + gap || q.y0 > p.y1 + gap) continue
      bits = [...bits.filter(z => z !== p && z !== q), { x0: Math.min(p.x0, q.x0), y0: Math.min(p.y0, q.y0), x1: Math.max(p.x1, q.x1), y1: Math.max(p.y1, q.y1) }]
      again = true; break
    }
  }
  for (const { x0, y0, x1, y1 } of bits) {
    // Big enough to be a picture, and mostly paper.
    const area = (x1 - x0 + 1) * (y1 - y0 + 1)
    let n = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) n += light[y * w + x]
    if (area < w * h * 0.008 || n < area * 0.55) continue
    // Then to the very pixel: outwards for as long as it is light, looking past a thin line such as a table's own edge.
    const M = 6, X0 = Math.max(0, (x0 - M) * cell), Y0 = Math.max(0, (y0 - M) * cell), W = Math.min(pic.width, (x1 + M + 1) * cell) - X0, H = Math.min(pic.height, (y1 + M + 1) * cell) - Y0, q = ctx.getImageData(X0, Y0, W, H).data
    let l = x0 * cell - X0, r = Math.min(W, (x1 + 1) * cell - X0) - 1, t = y0 * cell - Y0, b = Math.min(H, (y1 + 1) * cell - Y0) - 1
    const [L, R, T, B] = [l, r, t, b], lit = (x: number, y: number) => +(q[(y * W + x) * 4 + 1] > 128)
    const col = (x: number) => { let m = 0; for (let y = T; y <= B; y++) m += lit(x, y); return m > (B - T) / 2 }, row = (y: number) => { let m = 0; for (let x = L; x <= R; x++) m += lit(x, y); return m > (R - L) / 2 }
    const reach = (from: number, by: number, end: number, is: (v: number) => boolean) => { let best = from; for (let v = from + by, miss = 0; v !== end && miss <= cell; v += by) if (is(v)) { best = v; miss = 0 } else miss++; return best }
    l = reach(L, -1, -1, col); r = reach(R, 1, W, col); t = reach(T, -1, -1, row); b = reach(B, 1, H, row)
    if (r > l && b > t) out.push({ x: X0 + l, y: Y0 + t, w: r - l + 1, h: b - t + 1 })
  }
  return out
}
