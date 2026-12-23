/**
 * Chooses between the readings of a line of handwriting.
 *
 * A reader gives its best guess and a few others, and a second reader often
 * errs in other places. Which of them is right shows from the words around it
 * and from the words that are usual here: after "sort" and before "is", a
 * scrawl is sooner "heap" than "Leap". Only what a reader saw is chosen, or a
 * known word that looks almost the same. When in doubt the first reading stays,
 * and the others are offered instead.
 */

/** What the readers make of one line. */
export interface Guess {
  /** The best reading. Null where nothing could be read. */
  text: string | null
  /** Other readings of the same strokes, likeliest first. */
  others?: string[]
  /** What a picture of the line seems to say, when that was read as well. */
  picture?: string | null
}
/** What one line says. */
export interface Read {
  /** Null where nothing could be read. */
  text: string | null
  /** There is mathematics in it, which plain words can't show. */
  formula?: true
  /** Words that may say something else: which word of the line, and what else it could be. */
  doubts?: Doubt[]
}
export interface Doubt { at: number; or: string[]; /** How much likelier the word that was chosen is than the best of these. */ by: number }

/* ---------- words that are usual ---------- */

export interface Known {
  /** How large a share of ordinary English each word is. */
  common: Map<string, number>
  /** How often words, and pairs of them, stand in what this person reads and writes. */
  own: Map<string, number>; pairs: Map<string, number>; all: number
  /** The words that were seen before each word, and after it. */
  before: Map<string, Set<string>>; after: Map<string, Set<string>>
  /** How a word is written that isn't in small letters, like NFA. */
  forms: Map<string, Map<string, number>>
  /** What was put right before: the wrong word, and what it was meant to be. */
  fixed: Map<string, Map<string, number>>
}
export const knowing = (): Known => ({ common: new Map(), own: new Map(), pairs: new Map(), all: 0, before: new Map(), after: new Map(), forms: new Map(), fixed: new Map() })

/** The word without the signs around it. */
export const bare = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''), low = (w: string) => bare(w).toLowerCase()
const plus = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n)
const into = (m: Map<string, Map<string, number>>, k: string, form: string, n: number) => { let f = m.get(k); if (!f) m.set(k, (f = new Map())); plus(f, form, n) }
const among = (m: Map<string, Set<string>>, k: string, w: string) => { const s = m.get(k); if (s) s.add(w); else m.set(k, new Set([w])) }
const CAPITALS = /^\p{Lu}[\p{Lu}\p{N}]+s?$/u

/** Take note of the words in some text, each as if it stood there `times` times. */
export function learn(k: Known, text: string, times = 1): Known {
  let last = ''
  for (const raw of text.split(/\s+/)) {
    const c = bare(raw), w = c.toLowerCase()
    // Numbers, formulas and web addresses say nothing about which words are usual.
    if (!w || w.length > 24 || !/^\p{L}[\p{L}'’-]*$/u.test(w)) { last = ''; continue }
    plus(k.own, w, times); k.all += times
    if (last) { plus(k.pairs, `${last} ${w}`, times); among(k.before, w, last); among(k.after, last, w) }
    if (CAPITALS.test(c)) into(k.forms, w, c, times)
    last = /[.!?:;,]$/.test(raw) ? '' : w
  }
  return k
}
/** Remember that `was` was meant to say `now`. */
export function correct(k: Known, was: string, now: string, times = 1) { const a = low(was), b = bare(now); if (a && b && a !== b.toLowerCase()) into(k.fixed, a, b, times) }

/** How likely a word is that nobody has used here yet. There are always some, such as names. */
const NEW = 2e-6
/** How likely a word is after another. */
function chance(k: Known, last: string, w: string) {
  const seen = k.own.get(last) ?? 0, pair = seen ? (k.pairs.get(`${last} ${w}`) ?? 0) / (seen + 3) : 0
  return 0.45 * pair + 0.3 * ((k.own.get(w) ?? 0) / (k.all + 500)) + 0.25 * (k.common.get(w) ?? 0) + NEW
}
const isKnown = (k: Known, w: string) => k.own.has(w) || k.common.has(w)
/** How a known word is usually written: NFA, but and, though it is also a gate. */
function written(k: Known, w: string): string {
  const [form, often] = [...(k.forms.get(w) ?? [])].reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])
  return often > (k.own.get(w) ?? 0) * 0.6 ? form : w
}

/* ---------- words that look alike ---------- */

const ALIKE = ['hklbftwn', 'aoeuc', 'mnuwrv', 'gqyjp', 'sceo', 'ijlt', 'rvnsz', 'dcloa', 'fptl', 'xkn'].map(s => new Set(s))
/** For each two small letters, how different they look. */
const LOOKS = Float64Array.from({ length: 26 * 26 }, (_, i) => { const a = String.fromCharCode(97 + Math.floor(i / 26)), b = String.fromCharCode(97 + (i % 26)); return a === b ? 0 : ALIKE.some(s => s.has(a) && s.has(b)) ? 0.55 : 1 })
let row = new Float64Array(32), next = new Float64Array(32)
/** How different two words look, counted in letters. Beyond `most` it isn't worked out. */
export function unlike(a: string, b: string, most = Infinity): number {
  if (a === b) return 0
  const n = a.length, m = b.length
  if (Math.abs(n - m) > most) return Infinity
  if (row.length <= m) { row = new Float64Array(m * 2); next = new Float64Array(m * 2) }
  for (let j = 0; j <= m; j++) row[j] = j
  for (let i = 1; i <= n; i++) {
    const p = a.charCodeAt(i - 1) - 97
    let least = (next[0] = i)
    for (let j = 1; j <= m; j++) {
      const q = b.charCodeAt(j - 1) - 97, swap = p === q ? 0 : p >= 0 && p < 26 && q >= 0 && q < 26 ? LOOKS[p * 26 + q] : 1
      const v = (next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + swap))
      if (v < least) least = v
    }
    if (least > most) return Infinity
    const t = row; row = next; next = t
  }
  return row[m]
}

/** Which word of `b` stands where each word of `a` does. */
export function beside(a: readonly string[], b: readonly string[]): (string | null)[] {
  const n = a.length, m = b.length, skip = 0.7, A = a.map(low), B = b.map(low)
  const far = (i: number, j: number) => unlike(A[i], B[j]) / Math.max(1, A[i].length, B[j].length)
  const cost = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i ? i : j) * skip))
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) cost[i][j] = Math.min(cost[i - 1][j - 1] + far(i - 1, j - 1), cost[i - 1][j] + skip, cost[i][j - 1] + skip)
  const out: (string | null)[] = Array(n).fill(null)
  for (let i = n, j = m; i && j; ) {
    if (cost[i][j] === cost[i - 1][j - 1] + far(i - 1, j - 1)) out[--i] = b[--j]
    else if (cost[i][j] === cost[i - 1][j] + skip) i--; else j--
  }
  return out
}

/* ---------- choosing ---------- */

interface Choice { word: string; key: string; /** How much speaks against it, before what it says is looked at. */ far: number }

/** Words of one's own that look almost like this one, or if `any`, all words that do. */
function near(key: string, k: Known, any: boolean): string[] {
  const out: string[] = [], most = Math.max(0.6, key.length * 0.2)
  if (key.length < 3) return out
  const look = (w: string) => { if (w.length > 2 && Math.abs(key.length - w.length) < 2 && w !== key && unlike(key, w, most) <= most) out.push(w) }
  for (const w of k.own.keys()) look(w)
  if (any) for (const [w, share] of k.common) if (share > NEW) look(w)
  return out
}
/** Words that are known to stand beside one of these, and look something like this one. */
function fitting(key: string, k: Known, last: string[], next: string[]): string[] {
  const all = new Set([...next.flatMap(n => [...(k.before.get(n) ?? [])]), ...last.flatMap(l => [...(k.after.get(l) ?? [])])]), most = Math.max(0.6, key.length * 0.3)
  return key.length < 3 ? [] : [...all].filter(w => w.length > 2 && w !== key && Math.abs(key.length - w.length) < 2 && unlike(key, w, most) <= most)
}

/** A reader that takes something for a formula has a guess in TeX, or one with signs that stand nowhere else. */
const TEX = /\\/, FORMULA = /\\|[\^²³ⁿ₀₁₂∑∫√∞≤≥≠]/
const W = {
  /** How much what a line says counts against how its words look. */
  says: 0.42,
  /** What each letter costs that differs from the first reading, and from the picture. */
  first: 1.5, picture: 1,
  /** What another guess of the same reader costs at least, and each place further down its list. */
  other: 0.9, place: 0.35,
  /** Words that no reader saw, more so where the first had no other guess, and a common word for what was read as a name in capitals. */
  unseen: 0.6, firm: 0.5, name: 1.2,
  /** How much better another word has to be before it takes the place of what was read, and how close it has to come to be offered. */
  sure: 0.35, close: 1.5,
}

/** What a line says, going by every reading of it and by the words that are usual here. */
export function choose(g: Guess, k: Known): Read {
  const plain = [g.text ?? '', ...(g.others ?? [])].filter(t => t.trim() && !TEX.test(t)), formula = [g.text ?? '', ...(g.others ?? [])].some(t => FORMULA.test(t)) && { formula: true as const }
  if (!plain.length) return { text: null, ...formula }
  const words = plain[0].trim().split(/\s+/), split = (t: string) => beside(words, t.trim().split(/\s+/)), odd = (w: string) => low(w).length < 2 || /\p{N}/u.test(w)
  const others = [...new Set(plain.slice(1))].filter(o => o !== plain[0]).slice(0, 5).map(split), picture = g.picture ? split(g.picture) : null
  const shouts = words.every(w => bare(w) === bare(w).toUpperCase())
  /** What stands at a place, by every reading. */
  const seen = (i: number) => (words[i] === undefined ? [] : [...new Set([words[i], ...others.map(o => o[i]), picture?.[i]].flatMap(w => (w ? [low(w)] : [])))].filter(Boolean))
  const spots = words.map((w, i): Choice[] => {
    const key = low(w), drawn = picture?.[i] ? low(picture[i]!) : null
    // Signs, numbers and single letters are taken as they were read.
    if (odd(w)) return [{ word: w, key, far: 0 }]
    const all = new Map<string, Choice>([[key, { word: w, key, far: 0 }]])
    const add = (word: string, most = Infinity, more = 0) => { const is = low(word); if (!is || odd(word)) return; const far = Math.min(most, W.first * unlike(key, is)) + more, had = all.get(is); if (!had) all.set(is, { word, key: is, far }); else had.far = Math.min(had.far, far) }
    others.forEach((o, r) => { if (o[i]) add(o[i]!, W.other + r * W.place) })
    if (drawn && drawn !== key && !odd(drawn)) add(picture![i]!, 2.2)
    // What was put right before is likely to be what is meant again.
    for (const [now, n] of k.fixed.get(key) ?? []) add(now, 0.9 / (1 + n))
    // Two readers that see the same are seldom both wrong. Where they don't, or where it is no word, it may be a known one that looks like what was seen.
    const saw = seen(i)
    if (drawn !== key && (saw.length > 1 || !isKnown(k, key))) {
      const more = new Set(saw.flatMap(s => fitting(s, k, seen(i - 1), seen(i + 1))))
      for (const s of saw) for (const n of near(s, k, !isKnown(k, key))) more.add(n)
      const firm = isKnown(k, key) && others.length > 1 && others.every(o => o[i] !== null && low(o[i]!) === key)
      for (const n of more) if (!all.has(n)) add(written(k, n), Infinity, W.unseen + (firm ? W.firm : 0))
    }
    if (!shouts && CAPITALS.test(bare(w))) for (const c of all.values()) if (c.key !== key && !k.forms.has(c.key)) c.far += W.name
    // A picture is seldom read as something that looks nothing like it.
    if (drawn) for (const c of all.values()) c.far += W.picture * Math.min(2, unlike(c.key, drawn))
    return [...all.values()]
  })
  // The likeliest way through the line, each word judged with the one before it.
  const says = (last: string, w: string) => W.says * Math.log(chance(k, last, w)), best: { score: number; from: number }[][] = []
  spots.forEach((s, i) => best.push(s.map(c => {
    let score = i ? -Infinity : says('', c.key), from = -1
    if (i) spots[i - 1].forEach((p, n) => { const v = best[i - 1][n].score + says(p.key, c.key); if (v > score) { score = v; from = n } })
    return { score: score - c.far, from }
  })))
  const way: number[] = []
  for (let i = spots.length - 1, n = best[i].reduce((b, s, j) => (s.score > best[i][b].score ? j : b), 0); i >= 0; i--) { way.unshift(n); n = best[i][n].from }
  const picked = spots.map((s, i) => s[way[i]]), doubts: Doubt[] = []
  const text = words.map((w, i) => {
    const last = picked[i - 1]?.key ?? '', next = picked[i + 1]?.key, worth = (c: Choice) => says(last, c.key) + (next ? says(c.key, next) : 0) - c.far
    if (picked[i] !== spots[i][0] && worth(picked[i]) - worth(spots[i][0]) < W.sure) picked[i] = spots[i][0]
    const mine = worth(picked[i]), or = spots[i].filter(c => c !== picked[i] && isKnown(k, c.key)).map(c => ({ c, v: worth(c) })).filter(x => x.v > mine - W.close).sort((a, b) => b.v - a.v).slice(0, 3)
    if (or.length) doubts.push({ at: i, or: or.map(x => dress(x.c, w, !i, k)), by: mine - or[0].v })
    return dress(picked[i], w, !i, k)
  }).join(' ')
  return { text, ...formula, ...(doubts.length && { doubts }) }
}

/** The word as it is written: with the signs that stood around it, and capitals where they belong. */
function dress(c: Choice, was: string, first: boolean, k: Known): string {
  const inside = bare(was), from = was.indexOf(inside), usual = written(k, c.key)
  let w = c.key === inside.toLowerCase() ? inside : bare(c.word)
  if (usual !== c.key) w = usual
  // Letters like s and c look the same large and small, so a capital in the middle of a line is a small letter written big.
  else if (!first && /^[CKOPSUVWXYZ]\p{Ll}+$/u.test(w) && isKnown(k, c.key)) w = w.toLowerCase()
  else if (first && /^\p{Lu}/u.test(inside) && /^\p{Ll}/u.test(w)) w = w[0].toUpperCase() + w.slice(1)
  return was.slice(0, from) + w + was.slice(from + inside.length)
}
