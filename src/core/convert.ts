import { LINE } from './geometry'
import { trace } from './hand'
import { boxOf, letter, lines, median } from './tidy'
import type { Pt, Stroke } from './types'
import type { Doubt, Read } from './guesses'

/**
 * Turns handwriting into typed words that stand where it was written.
 *
 * The reading itself is done elsewhere (`read` in the surroundings). What is
 * decided here is what to have read, which is a line at a time, and how the
 * words are then set, so that a page of them looks as if one careful hand
 * wrote it.
 */

/** A stretch of handwriting that is read on its own and becomes one piece of type. */
export interface Piece {
  /** Which strokes it is made of, in the order they were written, and the same with those that broke off put together. */
  strokes: number[]; whole: number[][]
  /** Where the ink begins and ends. */
  x: number; right: number
  /** Where ink that stays begins to its right, if there is any in the same line. */
  room?: number
  /** What its letters stand on. */
  base: number
  words: { whole: number[][]; x: number; right: number; /** How high it reaches. */ top: number }[]
  color: string
  row: number
  /** Nothing stands before it in its row. */
  first: boolean
  /** Something in it is small and raised, or small and lowered, as a power or an index is. Type sets everything level. */
  stepped: boolean
}
export interface Plan { pieces: Piece[]; /** How high a small letter stands. */ tall: number }

type Ink = Pick<Stroke, 'pts' | 'made' | 'color'>
const pathOf = (s: Ink) => (s.made ? trace(s.pts, 2.5) : s.pts)
/** The least distance between two lines. */
const apart = (a: number[], b: number[]) => { let d = Infinity; for (let i = 0; i < a.length; i += 3) for (let j = 0; j < b.length; j += 3) d = Math.min(d, Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1])); return d }
const commonest = (v: string[]) => { const n = new Map<string, number>(); for (const c of v) n.set(c, (n.get(c) ?? 0) + 1); return [...n].reduce((a, b) => (b[1] > a[1] ? b : a))[0] }

/**
 * Join strokes that broke off half way. A pen that skips, or is lifted inside a
 * letter, leaves scraps that a reader takes for letters of their own. Where one
 * stroke begins at the end of the one before, or a little further on in the
 * same direction, they were meant as one. Gives the strokes that make up each.
 */
function mend(paths: readonly number[][], ink: readonly Ink[]): number[][] {
  const tall = letter(paths)
  /** Which way the pen was going where a stroke ends, or where it begins. */
  const way = (p: number[], end: boolean) => {
    const n = p.length / 3, at = (k: number) => (end ? n - 1 - k : k) * 3, x = p[at(0)], y = p[at(0) + 1]
    let k = 1
    while (k < n - 1 && Math.hypot(p[at(k)] - x, p[at(k) + 1] - y) < tall * 0.15) k++
    if (n < 2) return null
    const dx = p[at(k)] - x, dy = p[at(k) + 1] - y, d = Math.hypot(dx, dy) * (end ? -1 : 1)
    return Math.abs(d) > tall * 0.03 ? { x: dx / d, y: dy / d } : null
  }
  const along = (a: Pt | null, b: Pt | null) => (a && b ? a.x * b.x + a.y * b.y : 1), boxes = paths.map(boxOf), out: number[][] = []
  const jump = (i: number) => { const a = paths[i - 1], b = paths[i]; return Math.hypot(b[0] - a[a.length - 3], b[1] - a[a.length - 2]) }
  /** The bar of a t, which the pen went back for. The next letter often begins where it points, and is no part of it. */
  const bar = (i: number) => i > 0 && boxes[i].h < tall * 0.45 && jump(i) > tall * 0.5
  paths.forEach((p, i) => {
    const last = paths[i - 1]
    if (i && ink[i].color === ink[i - 1].color && (last.length > 3 || p.length > 3)) {
      const dx = p[0] - last[last.length - 3], dy = p[1] - last[last.length - 2], gap = Math.hypot(dx, dy), over = { x: dx / gap, y: dy / gap }, from = way(last, true), to = way(p, false)
      if (gap < tall * 0.06 || (gap < tall * 0.16 && along(from, to) > -0.2) || (gap < tall * 0.34 && !bar(i - 1) && along(from, over) > 0.3 && along(over, to) > 0.3 && along(from, to) > 0)) return void out[out.length - 1].push(i)
    }
    out.push([i])
  })
  return out
}

/** Which strokes were drawn round others, as a box or a ring round a word. */
function rings(paths: readonly number[][]): Set<number> {
  const small = letter(paths), boxes = paths.map(boxOf), out = new Set<number>()
  paths.forEach((p, i) => {
    const b = boxes[i], x = b.x + b.w / 2, y = b.y + b.h / 2, n = p.length
    if (b.h < small * 2.2 || Math.hypot(p[0] - p[n - 3], p[1] - p[n - 2]) > Math.max(b.w, b.h) * 0.35) return
    // Its own ink keeps to the outside, and something else is in the middle.
    let mid = 0
    for (let j = 0; j < n; j += 3) if (Math.abs(p[j] - x) < b.w * 0.3 && Math.abs(p[j + 1] - y) < b.h * 0.22) mid++
    if (mid * 3 < n * 0.04 && boxes.some((c, j) => j !== i && Math.abs(c.x + c.w / 2 - x) < b.w * 0.45 && Math.abs(c.y + c.h / 2 - y) < b.h * 0.3)) out.add(i)
  })
  return out
}

/** Longer than this without writing, and what comes after it is something new. */
const PAUSE = 90_000
/**
 * Which strokes were written last, going back from the end: to a long pause, or
 * to writing that stands somewhere else. Large drawings are passed over. `when`
 * is when each stroke was made, where that is known.
 */
export function latest(ink: readonly Ink[], when: readonly (number | undefined)[]): number[] {
  const paths = ink.map(pathOf), tall = letter(paths.slice(-60)), out: number[] = []
  let at: { x: number; y: number; r: number; b: number } | null = null, last = 0
  for (let i = ink.length - 1; i >= 0; i--) {
    const b = boxOf(paths[i])
    if (b.h > tall * 5) continue
    if (at) {
      const now = when[i], then = when[last]
      if ((now === undefined) !== (then === undefined) || (now !== undefined && then! - now > PAUSE)) break
      if (Math.max(at.x - b.x - b.w, b.x - at.r) > tall * 12 || Math.max(at.y - b.y - b.h, b.y - at.b) > tall * 6) break
      at = { x: Math.min(at.x, b.x), y: Math.min(at.y, b.y), r: Math.max(at.r, b.x + b.w), b: Math.max(at.b, b.y + b.h) }
    } else at = { x: b.x, y: b.y, r: b.x + b.w, b: b.y + b.h }
    out.push(i); last = i
  }
  return out.reverse()
}

/** Sort handwriting into pieces. `line` finds the printed line nearest a height, if the page has lines. */
export function plan(ink: readonly Ink[], line?: (y: number) => number | null): Plan {
  const drawn = ink.map(pathOf), sets = mend(drawn, ink), round = rings(sets.map(set => set.flatMap(i => drawn[i]))), whole = sets.filter((_, i) => !round.has(i)), paths = whole.map(set => set.flatMap(i => drawn[i])), boxes = paths.map(boxOf), usual = median(boxes.filter(b => b.h > 3 && b.h > b.w * 0.15).map(b => b.h)) || 12
  // An underline stays as it was drawn.
  const { rows, tall: known } = lines(paths, true)
  const tall = known > 0 ? known : usual * 0.62, pieces: Piece[] = []
  const gaps = rows.flatMap(r => r.words.slice(1).map((w, i) => w.box.x - r.words[i].box.x - r.words[i].box.w))
  // Far more room than between ordinary words means that what follows stands on its own, as in a column or after a formula.
  const far = gaps.length > 2 ? Math.max(tall * 5, median(gaps) * 2.5) : tall * 5
  rows.sort((a, b) => a.words[0].base - b.words[0].base).forEach((r, row) => {
    const sure = r.words.filter(w => w.sure), own = median((sure.length ? sure : r.words).map(w => w.base)), end = r.words[r.words.length - 1].box
    // Type is set level, so a row that climbed settles at the height of its middle.
    const level = own + r.slope * ((end.x + end.w - r.x0) / 2), printed = line?.(level) ?? null, base = printed !== null && Math.abs(printed - level) < tall * 1.3 ? printed : level
    let last: Piece | null = null
    for (const w of r.words) {
      const strokes = w.strokes, color = commonest(strokes.map(i => ink[whole[i][0]].color)), right = w.box.x + w.box.w
      const top = (w.sure ? w.base : own) + r.slope * (w.box.x + w.box.w / 2 - r.x0) - w.box.y
      if (!last || last.color !== color || w.box.x - last.right >= far) pieces.push((last = { strokes: [], whole: [], x: w.box.x, right, base, words: [], color, row, first: !last, stepped: false }))
      last.strokes.push(...strokes); last.right = right; last.words.push({ whole: strokes.sort((a, b) => a - b).map(i => whole[i]), x: w.box.x, right, top })
    }
    for (const p of pieces) if (p.row === row) {
      p.strokes.sort((a, b) => a - b)
      const all = p.strokes.map(i => { const b = boxes[i], floor = own + r.slope * (b.x + b.w / 2 - r.x0); return { b, path: paths[i], foot: floor - b.y - b.h, top: floor - b.y } })
      const stands = all.filter(s => Math.abs(s.foot) < tall * 0.35)
      p.stepped = all.some(({ b, path, foot, top }) => b.w > tall * 0.12 && ((foot > tall * 0.5 && b.h > tall * 0.35 && b.h < tall * 1.15) || (foot < -tall * 0.25 && top < tall * 0.5 && b.h > tall * 0.5 && b.h < tall))
        // The arm of a Y is up there too, but it touches the rest of its letter.
        && !stands.some(s => apart(path, s.path) < tall * 0.14))
      p.whole = p.strokes.map(i => whole[i]); p.strokes = p.whole.flat()
    }
  })
  return { pieces, tall }
}

/** How high small letters are made for reading: what they would be on an A4 page, in points. */
const READ_AT = 12
/** The strokes of each piece as x, y, x, y and so on, at the size a reader expects. */
export function toRead({ pieces, tall }: Plan, ink: readonly Ink[]): number[][][] {
  const k = READ_AT / tall, to = (v: number) => Math.round(v * 100) / 100
  return pieces.map(p => p.whole.map(set => {
    const path = set.flatMap(i => pathOf(ink[i])), out: number[] = []
    for (let j = 0; j < path.length; j += 3) out.push(to((path[j] - p.x) * k + 24), to((path[j + 1] - p.base) * k + 60))
    // A dot is one point, and a reader may take no notice of a stroke that goes nowhere.
    return out.length > 2 ? out : [...out, to(out[0] + 0.7), to(out[1] + 0.3), to(out[0] + 0.3), to(out[1] + 0.8)]
  }))
}

/** Some of a piece's words, as a piece of its own. */
function cut(p: Piece, from: number, to: number): Piece {
  const words = p.words.slice(from, to), whole = words.flatMap(w => w.whole).sort((a, b) => a[0] - b[0]), next = p.words[to]
  return { ...p, words, whole, strokes: whole.flat(), x: words[0].x, right: words[words.length - 1].right, first: p.first && !from, ...(next && { room: next.x }) }
}

/** A word that stands only in formulas: T(n), 2n, n/2, a sign. B+ and C++ are names. */
const MATHS = /^[a-z]{1,4}\(|[=*<>^~|→←∈∉⊆∪∩∀∃≤≥≠±×÷∑∫√²³ⁿ₀₁₂]|\d\/|\/\d|^\d+[a-z]{1,2}$|^[a-z]\d$|^[-–+]|^[a-z0-9]{1,2}[-–+][a-z0-9]{1,2}[,.)]*$|\\/i, SMALL = /^(\(?[b-hj-z]\)?|\d+([.,]\d+)*%?|log|lg|ln|sin|cos|tan|mod|max|min|lim)[,.)!]*$/i
/** Which words of a line are a formula, going by what each says when it is read alone. */
export function maths(said: readonly Read[]): boolean[] {
  let deep = 0
  const is = said.map(({ text, formula }) => {
    if (!text) return true
    const sum = !!formula || MATHS.test(text), open = (text.match(/\(/g) ?? []).length - (text.match(/\)/g) ?? []).length, inside = deep > 0
    // What stands between the brackets of a formula is part of it.
    if (sum || inside) deep = Math.max(0, deep + open)
    return sum || inside
  })
  // A letter, a number or a log next to a formula belongs to it too.
  for (let more = true; more; ) { more = false; said.forEach(({ text }, i) => { if (!is[i] && (is[i - 1] || is[i + 1]) && SMALL.test(text!)) is[i] = more = true }) }
  return is
}

/** What stays ink because it is a formula. */
const SUM: Read = { text: null, formula: true }
/**
 * Have the pieces of a plan read. A line with a formula in it is looked at word
 * by word, so that the formula stays ink and the words around it don't.
 */
export async function hear(p: Plan, ink: readonly Ink[], read: (lines: number[][][]) => Promise<Read[]>): Promise<{ piece: Piece; said: Read }[]> {
  const ask = async (pieces: Piece[]) => (pieces.length ? read(toRead({ ...p, pieces }, ink)) : []), first = await ask(p.pieces), out: { piece: Piece; said: Read }[] = []
  const mixed = p.pieces.filter((q, i) => first[i]?.formula && q.words.length > 1), each = await ask(mixed.flatMap(q => q.words.map((_, i) => cut(q, i, i + 1)))), again: Piece[] = []
  p.pieces.forEach((piece, i) => {
    const said = first[i] ?? { text: null }
    if (!said.formula) return void out.push({ piece, said })
    if (!mixed.includes(piece)) return void out.push({ piece, said: SUM })
    const alone = each.splice(0, piece.words.length), sums = maths(alone)
    // It only looked like one.
    if (!sums.includes(true)) return void out.push({ piece, said })
    for (let a = 0, b = 0; a < sums.length; a = b) {
      for (b = a + 1; b < sums.length && sums[b] === sums[a]; b++);
      const part = cut(piece, a, b)
      if (sums[a]) out.push({ piece: part, said: SUM }); else if (b === a + 1) out.push({ piece: part, said: alone[a] }); else again.push(part)
    }
  })
  const more = await ask(again)
  again.forEach((piece, i) => { if (more[i]) out.push({ piece, said: more[i] }) })
  return out
}

/** What setting words needs to know about the lettering, all of it at size 1. */
export interface Lettering { wide(text: string): number; /** How high these words reach above what they stand on. */ top(text: string): number; /** How far below the middle of its line that is. */ foot: number }
export interface Words { piece: Piece; text: string; doubts: Doubt[]; /** Top left of the words. */ x: number; y: number; size: number }

/** One line, and nothing at its start that typed words would take for a heading. */
const clean = (said: string | null | undefined) => (said ?? '').replace(/\s+/g, ' ').trim().replace(/^(?=#{1,3} )/, '\u2060')

/**
 * Lay the words out where they were written. `like` is the sizes of words
 * already set on this page.
 */
export function typeset({ pieces: all, tall }: Plan, heard: readonly { piece: Piece; said: Read }[], type: Lettering, like: readonly number[] = []): Words[] {
  const got = heard.flatMap(({ piece, said }) => { const text = clean(said.text); return text ? [{ piece, text, doubts: said.doubts ?? [] }] : [] })
  if (!got.length) return []
  // As tall as they were written. Each word is compared with itself in type, since one of capitals is all tall letters and another has none.
  const high = median(got.flatMap(({ piece, text }) => {
    const words = text.split(' ').map(type.top), tops = piece.words.map(w => w.top)
    // Read as more words than there seemed to be, or fewer, they can only be compared on the whole.
    const pairs = words.length === tops.length ? words.map((t, i) => [tops[i], t]) : [[median(tops), median(words)]]
    return pairs.flatMap(([ink, set]) => (set > 0.4 && ink > 0 ? [ink / set] : []))
  })) || tall * 2
  // Unless they would then run on past where the ink ended, or into what stays ink, or into the row below.
  const fits = got.filter(g => g.text.length > 3 || g.piece.room !== undefined).map(({ piece: p, text }) => (p.room !== undefined ? Math.max(p.right, p.room - tall * 0.5) - p.x : 1.08 * (p.right - p.x)) / type.wide(text))
  const bases = [...new Set(all.map(p => p.base))].sort((a, b) => a - b), rows = bases.slice(1).map((b, i) => b - bases[i]).filter(d => d > tall)
  let size = Math.max(high * 0.6, Math.min(high, ...fits, ...rows.map(d => d * 0.92)))
  // Words set at different times should look as if they were written together.
  const kin = like.reduce((a, b) => (Math.abs(b - size) < Math.abs(a - size) ? b : a), Infinity)
  size = kin > size * 0.8 && kin < size * 1.12 ? kin : Math.max(9, Math.round(size * 2) / 2)
  // Rows that began at almost the same place begin at the same place.
  const left = new Map<Piece, number>(), starts = got.map(g => g.piece).filter(p => p.first).sort((a, b) => a.x - b.x)
  for (let i = 0; i < starts.length; ) {
    let j = i; while (j < starts.length && starts[j].x - starts[i].x < tall * 1.2) j++
    const edge = median(starts.slice(i, j).map(p => p.x)); for (; i < j; i++) left.set(starts[i], edge)
  }
  return got.map(g => ({ ...g, size, x: left.get(g.piece) ?? g.piece.x, y: g.piece.base - (LINE / 2 + type.foot) * size }))
}
