import { trace } from './hand'
import type { Pt, Rect, Stroke } from './types'

/**
 * Neatens handwriting without replacing it. Every letter keeps its own shape;
 * what changes is what a careful writer would have done anyway: words sit on
 * the line, lean the same way, and are about the same size and evenly spaced.
 */
export interface Rules {
  /** Where a printed line lies nearest this height, if the page has lines. */
  line?(y: number): number | null
  /** Leave words where they are along the line. Used while writing, when the next word is about to land. */
  still?: boolean
}

interface Word { strokes: number[]; box: Rect; base: number; /** Heights of the letter tops above the line, and the usual one. */ ups: number[]; tall: number; slant: number; sure: boolean }
interface Row { words: Word[]; slope: number; x0: number }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const median = (v: number[]) => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
/** The value most of these gather round. */
const mode = (v: number[]) => { let best = NaN, most = -1; for (const c of v) { const n = v.reduce((t, x) => t + Math.exp(-(((x - c) / (c * 0.16)) ** 2)), 0); if (n > most) { most = n; best = c } } return best }

function boxOf(p: number[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]) }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
const join = (a: Rect, b: Rect): Rect => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y } }

/** Where the pen turned back up (the feet of letters) and back down (their tops). */
function turns(p: number[]): { feet: Pt[]; tops: Pt[] } {
  const feet: Pt[] = [], tops: Pt[] = [], n = p.length / 3, y = (i: number) => p[i * 3 + 1], at = (i: number) => ({ x: p[i * 3], y: y(i) })
  if (n < 2) return { feet, tops }
  // Ignore ripples smaller than this; only real changes of direction count.
  const least = 2.5
  let dir = 0, best = 0
  for (let i = 1; i < n; i++) {
    if (dir >= 0) { if (y(i) >= y(best)) best = i; else if (y(best) - y(i) > least) { feet.push(at(best)); dir = -1; best = i } }
    if (dir < 0) { if (y(i) <= y(best)) best = i; else if (y(i) - y(best) > least) { tops.push(at(best)); dir = 1; best = i } }
    else if (dir === 0 && y(i) < y(0) - least) { feet.push(at(0)); dir = -1; best = i }
  }
  if (dir > 0 || (dir === 0 && y(n - 1) >= y(0))) feet.push(at(best)); else tops.push(at(best))
  if (y(Math.min(n - 1, 3)) > y(0)) tops.push(at(0))
  return { feet, tops }
}

/** How far a word leans, from its long downstrokes. Positive leans right. */
function lean(paths: number[][], tall: number): number | null {
  let sum = 0, weight = 0
  for (const p of paths) for (let i = 3; i < p.length; i += 3) {
    // Whole runs that travel mostly downwards, measured end to end.
    let j = i
    while (j < p.length && p[j + 1] > p[j - 2] && Math.abs(p[j] - p[j - 3]) < 1.4 * (p[j + 1] - p[j - 2])) j += 3
    const dx = p[j - 3] - p[i - 3], dy = p[j - 2] - p[i - 2]
    if (dy > tall * 0.55) { sum += (-dx / dy) * dy * dy; weight += dy * dy }
    i = Math.max(i, j - 3)
  }
  return weight ? sum / weight : null
}

/** Sort strokes into rows and words, the way they would be read. */
function read(paths: number[][]): Row[] {
  const boxes = paths.map(boxOf), usual = median(boxes.filter(b => b.h > 3).map(b => b.h)) || 12
  // Tall strokes decide the rows. Dots, dashes and crossbars join whichever row they are nearest.
  const order = boxes.map((_, i) => i).sort((a, b) => Number(boxes[a].h < usual * 0.4) - Number(boxes[b].h < usual * 0.4) || boxes[a].x - boxes[b].x)
  const rows: { ids: number[]; box: Rect; mids: { x: number; y: number }[] }[] = []
  for (const i of order) {
    const b = boxes[i], mid = b.y + b.h / 2, small = b.h < usual * 0.4
    let best: (typeof rows)[number] | null = null, gap = Infinity
    for (const r of rows) {
      // Rows can climb or sink, so compare with the writing nearest this stroke, not the whole row.
      const near = [...r.mids].sort((p, q) => Math.abs(p.x - (b.x + b.w / 2)) - Math.abs(q.x - (b.x + b.w / 2))).slice(0, 3), y = near.reduce((s, p) => s + p.y, 0) / near.length
      const d = Math.abs(mid - y)
      if (d < gap) { gap = d; best = r }
    }
    if (best && gap < usual * (small ? 1.5 : 0.95)) { best.ids.push(i); best.box = join(best.box, b); if (!small) best.mids.push({ x: b.x + b.w / 2, y: mid }) }
    else rows.push({ ids: [i], box: b, mids: [{ x: b.x + b.w / 2, y: mid }] })
  }
  return rows.map(({ ids }) => {
    ids.sort((a, b) => boxes[a].x - boxes[b].x)
    // Letters stand close and words apart. Where the row has two clear kinds of gap, split between them.
    const holes: number[] = []
    let edge = -Infinity
    for (const i of ids) { if (edge > -Infinity) holes.push(boxes[i].x - edge); edge = Math.max(edge, boxes[i].x + boxes[i].w) }
    const open = holes.filter(g => g > usual * 0.12).sort((a, b) => a - b)
    let split = usual * 0.45, jump = 1.7
    for (let i = 1; i < open.length; i++) { const mid = Math.sqrt(open[i] * open[i - 1]); if (mid > usual * 0.24 && mid < usual * 0.8 && open[i] / open[i - 1] > jump) { jump = open[i] / open[i - 1]; split = mid } }
    const words: { strokes: number[]; box: Rect }[] = []
    for (const i of ids) {
      const last = words[words.length - 1]
      if (last && boxes[i].x - (last.box.x + last.box.w) < split) { last.strokes.push(i); last.box = join(last.box, boxes[i]) } else words.push({ strokes: [i], box: boxes[i] })
    }
    const seen = words.map(w => {
      const t = w.strokes.map(i => turns(paths[i])), feet = t.flatMap(x => x.feet), tops = t.flatMap(x => x.tops)
      return { ...w, feet, tops }
    })
    // The slope of the whole row: the middle one of all the slopes between feet, which descenders can't upset.
    const feet = seen.flatMap(w => w.feet), slopes: number[] = []
    for (let a = 0; a < feet.length; a++) for (let b = a + 1; b < feet.length; b++) if (Math.abs(feet[b].x - feet[a].x) > usual * 1.5) slopes.push((feet[b].y - feet[a].y) / (feet[b].x - feet[a].x))
    const slope = slopes.length > 4 ? clamp(median(slopes), -0.35, 0.35) : 0, x0 = seen[0].box.x
    const flat = (p: Pt) => p.y - slope * (p.x - x0)
    const rowBase = median(feet.map(flat))
    return {
      slope, x0,
      words: seen.map(w => {
        const ys = w.feet.map(flat)
        // Feet far below the rest are tails of letters like g and p.
        const own = median(ys), on = ys.filter(y => Math.abs(y - own) < usual * 0.3), base = on.length ? median(on) : rowBase
        const up = w.tops.map(p => base - flat(p)).filter(v => v > usual * 0.2), long = usual * 0.7
        return { strokes: w.strokes, box: w.box, base, ups: up, tall: NaN, slant: lean(w.strokes.map(i => paths[i]), long) ?? NaN, sure: on.length >= 2 }
      }),
    }
  })
}

/**
 * New points for each stroke, in the order given. `amount` runs from 0, no
 * change, to 1, as neat as this gets.
 */
export function tidy(strokes: readonly Pick<Stroke, 'pts' | 'made'>[], amount: number, rules?: Rules): number[][] {
  const paths = strokes.map(s => (s.made ? trace(s.pts, 2.5) : s.pts)), out = strokes.map(s => s.pts.slice())
  if (!strokes.length || amount <= 0) return out
  const rows = read(paths), all = rows.flatMap(r => r.words.filter(w => w.sure))
  // Small letters outnumber tall ones, so the commonest height is theirs. Each word is judged only by its own small letters.
  const small = mode(all.flatMap(w => w.ups))
  for (const w of all) w.tall = median(w.ups.filter(v => v > small * 0.68 && v < small * 1.36))
  const tall = median(all.map(w => w.tall).filter(v => v > 0)), slant = median(all.map(w => w.slant).filter(v => !Number.isNaN(v)))
  const k = clamp(amount, 0, 1)
  for (const row of rows) {
    const sure = row.words.filter(w => w.sure), base = median((sure.length ? sure : row.words).map(w => w.base))
    if (Number.isNaN(base)) continue
    // Settle on the printed line when it is close; otherwise on the row's own level.
    const printed = rules?.line?.(base) ?? null, reach = (Number.isNaN(tall) ? 14 : tall) * 1.3
    const level = printed !== null && Math.abs(printed - base) < reach ? printed : base
    const gaps = row.words.slice(1).map((w, i) => w.box.x - (row.words[i].box.x + row.words[i].box.w)), usual = median(gaps)
    const sizes = row.words.map(w => (w.sure && tall > 0 && w.tall > 0 ? clamp(1 + (tall / w.tall - 1) * k * 0.8, 0.8, 1.25) : 1))
    // Words are laid out again from the left. Any growth is taken back from the gaps, so the row ends about where it did.
    const even = gaps.map(g => g + (clamp(g, usual * 0.8, usual * 1.35) - g) * k * 0.7)
    const grown = row.words.reduce((t, w, i) => t + w.box.w * (sizes[i] - 1), 0) + even.reduce((t, g, i) => t + g - gaps[i], 0)
    const trim = even.length ? clamp(grown / even.length, -usual * 0.3, usual * 0.3) : 0
    let left = row.words[0].box.x
    row.words.forEach((w, n) => {
      if (rules?.still) left = w.box.x
      else if (n) left += row.words[n - 1].box.w * sizes[n - 1] + even[n - 1] - trim
      const own = w.sure ? w.base : base, size = sizes[n], start = left
      const push = !Number.isNaN(slant) && !Number.isNaN(w.slant) ? clamp((slant - w.slant) * k * 0.8, -0.3, 0.3) : 0
      const foot = own + (level - own) * k
      for (const i of w.strokes) {
        const p = out[i]
        for (let j = 0; j < p.length; j += 3) {
          // Height above the word's own line, once the climb of the row is taken out.
          const x = p[j], up = own - (p[j + 1] - row.slope * (x - row.x0)), to = start + (x - w.box.x) * size + up * push
          p[j] = Math.round(to * 100) / 100
          p[j + 1] = Math.round((foot - up * size + row.slope * (1 - k) * (to - row.x0)) * 100) / 100
        }
      }
    })
  }
  return out
}
