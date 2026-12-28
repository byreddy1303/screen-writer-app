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
}

export interface Word { strokes: number[]; box: Rect; base: number; /** Heights of the letter tops above the line, and the usual one. */ ups: number[]; tall: number; slant: number; sure: boolean }
/** `base` heights are what they would be at `x0`, with the climb of the row taken out. */
export interface Row { words: Word[]; slope: number; x0: number }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const median = (v: number[]) => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

export function boxOf(p: number[]): Rect {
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

/** How far the pen went between one change of direction, up or down, and the next. In most of them it wrote a small letter. */
function swings(p: number[], least: number): number[] {
  const ends = [p[1]]
  let dir = 0, best = p[1]
  for (let i = 4; i < p.length; i += 3) {
    const y = p[i]
    if (dir >= 0 && y > best) { best = y; dir ||= 1 } else if (dir <= 0 && y < best) { best = y; dir ||= -1 }
    else if (Math.abs(y - best) > least) { ends.push(best); dir = y > best ? 1 : -1; best = y }
  }
  ends.push(best)
  return ends.slice(1).map((y, i) => Math.abs(y - ends[i])).filter(d => d > least)
}

/** How high a small letter stands, as near as the movement of the pen can tell. Lifting it makes no difference, so letters in pieces measure the same as whole ones. */
export function letter(paths: readonly number[][]): number {
  const usual = median(paths.map(boxOf).map(b => b.h).filter(h => h > 3)) || 12, all = swings(paths.flat(), Math.max(1, usual * 0.12)).sort((a, b) => a - b)
  return all.length > 3 ? all[Math.floor(all.length * 0.6)] : usual * 0.7
}

/**
 * Sort strokes into rows. Rows are the bands where most of the ink lies, and
 * the pen is followed through them in the order it wrote. That order says as
 * much as the place does: a dot goes with the word just written, however high
 * it flew, and so does the tail of a y.
 */
function sort(paths: number[][], boxes: Rect[]): { small: number; rows: { ids: number[]; /** Strokes drawn under its letters. */ under: number[]; /** What its letters stand on. */ foot(x: number): number }[] } {
  const small = letter(paths)
  // Ink at even steps, so that how fast it was written makes no difference.
  const ink = paths.map(p => {
    const out: Pt[] = [{ x: p[0], y: p[1] }]
    let left = small * 0.2
    for (let i = 3; i < p.length; i += 3) for (let d = Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]), at = left; ; at += small * 0.2) {
      if (at > d) { left = at - d; break }
      out.push({ x: p[i - 3] + ((p[i] - p[i - 3]) * at) / d, y: p[i - 2] + ((p[i + 1] - p[i - 2]) * at) / d })
    }
    return out
  })
  // Dots and bars don't say where a row is: enough bars across t's, all as high, would look like one.
  const slight = boxes.map(b => b.h < small * 0.6), some = ink.filter((_, i) => !slight[i]), all = (some.length ? some : ink).flat(), x0 = Math.min(...boxes.map(b => b.x)), wide = Math.max(...boxes.map(b => b.x + b.w)) - x0, cell = small * 0.15
  const profile = (slope: number) => {
    const at = all.map(p => p.y - slope * (p.x - x0)), low = Math.min(...at) - small * 2, bins = new Float64Array(Math.ceil((Math.max(...at) + small * 2 - low) / cell) + 1)
    for (const y of at) bins[Math.floor((y - low) / cell)]++
    return { bins, low }
  }
  // Rows climb or sink together. When they are straight, the bands of ink are at their sharpest.
  let slope = 0
  if (wide > small * 8) {
    let best = -1
    const look = (t: number) => { const sharp = profile(t).bins.reduce((t, n) => t + n * n, 0) * (1 - Math.abs(t) * 0.2); if (sharp > best) { best = sharp; slope = t } }
    for (let t = -0.6; t < 0.61; t += 0.04) look(t)
    const near = slope; look(near - 0.02); look(near + 0.02)
  }
  const { bins, low } = profile(slope), reach = Math.ceil((small * 0.9) / cell), soft = Array.from(bins, (_, i) => { let t = 0; for (let d = -reach; d <= reach; d++) t += (bins[i + d] ?? 0) * Math.exp(-(((d * cell) / (small * 0.42)) ** 2)); return t })
  const peaks: number[] = [], tops = soft.flatMap((v, i) => (v > 0 && v >= (soft[i - 1] ?? 0) && v > (soft[i + 1] ?? 0) ? [i] : [])).sort((a, b) => soft[b] - soft[a])
  for (const i of tops) if (peaks.every(j => { let dip = Infinity; for (let k = Math.min(i, j); k <= Math.max(i, j); k++) dip = Math.min(dip, soft[k]); return Math.abs(i - j) * cell > small * 1.2 && dip < soft[i] * 0.72 })) peaks.push(i)
  let rows = peaks.sort((a, b) => a - b).map(i => ({ y: low + (i + 0.5) * cell, tilt: slope, x: x0 }))
  /** Between which heights the small letters of this ink could be. In a word they are where most of the ink is, and in an l or the tail of a y it could be anywhere. */
  const letters = (l: Pt[], b: Rect): [number, number] => {
    if (b.h <= small) return [b.y + b.h / 2, b.y + b.h / 2]
    const at = Array.from({ length: Math.floor((b.h - small) / (small * 0.15)) + 1 }, (_, k) => b.y + b.h - small * (0.5 + k * 0.15)), n = at.map(c => l.reduce((t, p) => t + Number(Math.abs(p.y - c) < small * 0.5), 0)), most = Math.max(...n), good = at.filter((_, k) => n[k] >= most * 0.8)
    return [good[good.length - 1], good[0]]
  }
  // Whether a stroke belongs to the same word as the few before it: it is over them, on them or right next to them, and its letters are at about the same height.
  const band = ink.map((l, i) => letters(l, boxes[i]))
  const joined = boxes.map((b, i) => {
    for (let k = Math.max(0, i - 6); k < i; k++) { const a = boxes[k]; if (b.x < a.x + a.w + small * 0.5 && b.x + b.w > a.x - small * 0.5 && (slight[i] ? b.y < a.y + a.h - small * 0.3 : Math.max(band[i][0] - band[k][1], band[k][0] - band[i][1]) < small * 0.9)) return true }
    return false
  })
  let home: number[] = []
  for (let round = 0; round < 3; round++) {
    // How far each stroke's ink lies outside each row's band of small letters.
    const off = ink.map(l => rows.map(r => l.reduce((t, p) => t + Math.min(4, Math.max(0, Math.abs(p.y - r.y - r.tilt * (p.x - r.x)) / small - 0.5)), 0) / l.length))
    const cost: number[][] = [], from: number[][] = []
    for (let i = 0; i < ink.length; i++) {
      // Going to another row in the middle of a word is unlikely. Going back to the left, and down, is what comes at the end of a row.
      const down = i > 0 && (boxes[i].x + boxes[i].w < boxes[i - 1].x || boxes[i].y > boxes[i - 1].y + boxes[i - 1].h)
      cost.push([]); from.push([])
      rows.forEach((_, r) => {
        let best = i ? Infinity : 0, was = r
        if (i) rows.forEach((_, q) => { const c = cost[i - 1][q] + (q === r ? 0 : joined[i] ? 2.4 : down && r > q ? 0.4 : 1.2); if (c < best) { best = c; was = q } })
        cost[i].push(best + off[i][r]); from[i].push(was)
      })
    }
    home = Array(ink.length).fill(0)
    for (let i = ink.length - 1, r = cost[i].indexOf(Math.min(...cost[i])); i >= 0; i--) { home[i] = r; r = from[i][r] }
    // Each row then finds its own height and slope, from the ink in its band.
    rows = rows.map((r, n) => {
      const own = ink.flatMap((l, i) => (home[i] === n ? l : [])).filter(p => Math.abs(p.y - r.y - r.tilt * (p.x - r.x)) < small * 0.8)
      if (own.length < 12) return r
      const mx = own.reduce((t, p) => t + p.x, 0) / own.length, my = own.reduce((t, p) => t + p.y, 0) / own.length, xx = own.reduce((t, p) => t + (p.x - mx) ** 2, 0), xy = own.reduce((t, p) => t + (p.x - mx) * (p.y - my), 0)
      return { x: mx, y: my, tilt: Math.sqrt(xx / own.length) > small * 2.5 ? clamp(xy / xx, slope - 0.12, slope + 0.12) : r.tilt }
    })
    // A line of a word or less may have too little ink to show between two full ones. It is seen by standing clear of every row.
    if (!round) {
      for (let i = 0, j = 1; i < ink.length; i = j++) {
        while (j < ink.length && joined[j]) j++
        const l = ink.slice(i, j).flat(), b = boxes.slice(i, j).reduce(join), stray = ink.slice(i, j).reduce((t, p, k) => t + off[i + k][home[i + k]] * p.length, 0) / l.length, x = b.x + b.w / 2, y = letters(l, b)[1]
        if (b.h > small * 0.6 && stray > 0.9 && rows.every(r => Math.abs(y - r.y - r.tilt * (x - r.x)) > small * 1.3)) rows.push({ x, y, tilt: slope })
      }
      rows.sort((a, b) => a.y - slope * a.x - b.y + slope * b.x)
    }
  }
  return { small, rows: rows.map((r, n) => {
    const ids = home.flatMap((h, i) => (h === n ? [i] : []))
    // An underline is long and flat, as the bar of a t can be, but it lies below the letters of its row and not above them.
    const under = ids.filter(i => { const b = boxes[i]; return b.w > small * 1.7 && b.h < small * 0.6 && b.h < b.w * 0.15 && b.y + b.h / 2 - r.y - r.tilt * (b.x + b.w / 2 - r.x) > small * 0.4 })
    return { ids, under, foot: (x: number) => r.y + r.tilt * (x - r.x) + small * 0.5 }
  }).filter(r => r.ids.length) }
}

/** Sort strokes into rows and words, the way they would be read. `bare` leaves underlines out. */
function read(paths: number[][], bare = false): { rows: Row[]; small: number } {
  const boxes = paths.map(boxOf), usual = median(boxes.filter(b => b.h > 3).map(b => b.h)) || 12
  // Taken for writing, an underline makes one long word of everything above it.
  const { small, rows: sorted } = sort(paths, boxes), rows = sorted.map(r => ({ ids: bare ? r.ids.filter(i => !r.under.includes(i)) : r.ids, foot: r.foot })).filter(r => r.ids.length)
  return { small, rows: rows.map(({ ids, foot }) => {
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
    const slope = slopes.length > 4 ? clamp(median(slopes), -0.7, 0.7) : 0, x0 = seen[0].box.x
    const flat = (p: Pt) => p.y - slope * (p.x - x0)
    const rowBase = median(feet.map(flat))
    return {
      slope, x0,
      words: seen.map(w => {
        // Joined letters turn back up half way as well, and tails turn far below. The feet that count are those near where the row stands.
        const on = w.feet.filter(p => Math.abs(p.y - foot(p.x)) < small * 0.55).map(flat), base = on.length ? median(on) : rowBase
        const up = w.tops.map(p => base - flat(p)).filter(v => v > usual * 0.2), long = usual * 0.7
        return { strokes: w.strokes, box: w.box, base, ups: up, tall: NaN, slant: lean(w.strokes.map(i => paths[i]), long) ?? NaN, sure: on.length >= 2 }
      }),
    }
  }) }
}

/** Handwriting as rows of words, and how high its small letters stand (NaN if that can't be told). `bare` leaves underlines out. */
export function lines(paths: number[][], bare = false): { rows: Row[]; tall: number } {
  const { rows, small } = read(paths, bare), all = rows.flatMap(r => r.words.filter(w => w.sure))
  // Each word is judged only by its own small letters.
  for (const w of all) w.tall = median(w.ups.filter(v => v > small * 0.68 && v < small * 1.36))
  return { rows, tall: median(all.map(w => w.tall).filter(v => v > 0)) }
}

/**
 * New points for each stroke, in the order given. `amount` runs from 0, no
 * change, to 1, as neat as this gets.
 */
export function tidy(strokes: readonly Pick<Stroke, 'pts' | 'made'>[], amount: number, rules?: Rules): number[][] {
  const every = strokes.map(s => (s.made ? trace(s.pts, 2.5) : s.pts)), kept = strokes.map(s => s.pts.slice()), marks = drawn(every), at = every.flatMap((_, i) => (marks.has(i) ? [] : [i]))
  if (!at.length || amount <= 0) return kept
  const paths = at.map(i => every[i]), out = at.map(i => kept[i]), { rows, tall } = lines(paths), slant = median(rows.flatMap(r => r.words.filter(w => w.sure)).map(w => w.slant).filter(v => !Number.isNaN(v)))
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
      if (n) left += row.words[n - 1].box.w * sizes[n - 1] + even[n - 1] - trim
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
  return kept
}

/**
 * Strokes that aren't writing: arrows, underlines, rings, brackets, boxes and
 * whatever else is much larger than a letter. They point at things and go
 * round them, so they are right only where they were drawn.
 */
export function drawn(paths: readonly number[][]): Set<number> {
  const boxes = paths.map(boxOf), out = new Set<number>(), small = letter(paths)
  const flat = (b: Rect) => b.h < small * 0.6 && b.h < b.w * 0.22, over = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  boxes.forEach((b, i) => {
    const p = paths[i], n = p.length, others = boxes.filter((_, j) => j !== i)
    // The bar of a t is long and flat too, but it crosses a letter.
    if (b.w > small * 2.2 && flat(b)) { if (!others.some(o => !flat(o) && over(o, b) > Math.min(o.w, b.w) * 0.4 && o.y < b.y + b.h && o.y + o.h > b.y + b.h + small * 0.25)) out.add(i); return }
    // A straight stroke longer than any letter, whichever way it runs.
    let far = 0; for (let k = 3; k < n; k += 3) far += Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2])
    if (far > small * 3.4 && Math.hypot(p[0] - p[n - 3], p[1] - p[n - 2]) > far * 0.93) { out.add(i); return }
    if (b.h > small * 5.5 || b.w > small * 24 || (b.h > small * 3.4 && b.w > small * 9)) { out.add(i); return }
    // A ring ends about where it began, and has something in it, or is larger than any letter.
    const shut = Math.hypot(p[0] - p[n - 3], p[1] - p[n - 2]) < 0.35 * Math.max(b.w, b.h)
    if (shut && (b.w > small * 4 || b.h > small * 3.4)) out.add(i)
    else if (shut && b.h > small * 1.9 && others.some(o => o.x > b.x && o.x + o.w < b.x + b.w && o.y > b.y && o.y + o.h < b.y + b.h)) out.add(i)
  })
  // The head of an arrow goes with its shaft, unless it is in the middle of a word.
  const shafts = [...out]
  boxes.forEach((b, i) => {
    if (out.has(i) || b.w > small * 3 || b.h > small * 3) return
    const tip = shafts.some(k => { const p = paths[k], n = p.length; return [[p[0], p[1]], [p[n - 3], p[n - 2]]].some(([x, y]) => x > b.x - small * 0.7 && x < b.x + b.w + small * 0.7 && y > b.y - small * 0.7 && y < b.y + b.h + small * 0.7) })
    if (tip && !boxes.some((o, j) => j !== i && !out.has(j) && over(o, { ...b, x: b.x - small * 0.8, w: b.w + small * 1.6 }) > 0 && Math.min(o.y + o.h, b.y + b.h) - Math.max(o.y, b.y) > Math.min(o.h, b.h) * 0.4)) out.add(i)
  })
  return out
}
