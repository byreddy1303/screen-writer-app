// Tables that are filled in from left to right, sets that are joined, and loops that are counted by running them.
import { Oops } from '../scene'
import { sum, upTo } from '../read'

/* ---------- dynamic programming ---------- */

/** The most a rod brings for every length, with the first piece to cut off. */
export function rod(p: number[], n: number): { r: number[]; first: number[]; cuts: number[] } {
  const r = [0], first = [0], cuts: number[] = []
  for (let i = 1; i <= n; i++) { let best = -Infinity, k0 = 0; for (let k = 1; k <= Math.min(i, p.length); k++) if (p[k - 1] + r[i - k] > best) { best = p[k - 1] + r[i - k]; k0 = k } r.push(best); first.push(k0) }
  for (let i = n; i > 0; i -= first[i]) cuts.push(first[i])
  return { r, first, cuts }
}
/** The fewest coins for every sum, with the one put in last. Infinity where it can't be paid. */
export function fewest(coins: number[], all: number): { f: number[]; last: number[]; use: number[] } {
  const f = [0], last = [0], use: number[] = []
  for (let a = 1; a <= all; a++) { let best = Infinity, c0 = 0; for (const c of coins) if (c <= a && f[a - c] + 1 < best) { best = f[a - c] + 1; c0 = c } f.push(best); last.push(c0) }
  if (f[all] < Infinity) for (let a = all; a > 0; a -= last[a]) use.push(last[a])
  return { f, last, use }
}
/** In how many ways every sum can be paid, with one more kind of coin in each row. */
export function waysToPay(coins: number[], all: number): number[][] { let r: number[] = upTo(all + 1).map(a => (a ? 0 : 1)); return coins.map(c => { r = [...r]; for (let a = c; a <= all; a++) r[a] += r[a - c]; return r }) }
/** The longest run that rises, picked out of a list from left to right: its length up to each one, and what comes before it. */
export function rising(a: number[], strict = true): { l: number[]; up: number[]; one: number[]; all: number } {
  const l = a.map(() => 1), up = a.map(() => -1), ways = a.map(() => 1), one: number[] = []
  a.forEach((x, i) => { for (let j = 0; j < i; j++) if (strict ? a[j] < x : a[j] <= x) { if (l[j] + 1 > l[i]) { l[i] = l[j] + 1; up[i] = j; ways[i] = ways[j] } else if (l[j] + 1 === l[i]) ways[i] += ways[j] } })
  const most = Math.max(...l)
  for (let e = l.indexOf(most); e >= 0; e = up[e]) one.unshift(a[e])
  return { l, up, one, all: sum(ways.filter((_, i) => l[i] === most)) }
}
/** The stretch with the largest sum: the best that ends at each place, and the best so far. */
export function stretch(a: number[]): { end: number[]; best: number[]; from: number; to: number } {
  const end: number[] = [], best: number[] = []
  let s = 0, from = 0, to = 0
  a.forEach((x, i) => { if (i && end[i - 1] > 0) end.push(end[i - 1] + x); else { end.push(x); s = i } if (!i || end[i] > best[i - 1]) { best.push(end[i]); from = s; to = i } else best.push(best[i - 1]) })
  return { end, best, from, to }
}
/** In how many ways every sum can be made from the first few numbers, each taken once at most. */
export function subsets(a: number[], all: number): number[][] { const t: number[][] = [upTo(all + 1).map(s => (s ? 0 : 1))]; a.forEach((x, i) => t.push(t[i].map((c, s) => c + (s >= x ? t[i][s - x] : 0)))); return t }
/** The search tree in which the keys that are looked for most are found soonest. `c` is its cost from one key to another, `r` its root. */
export function bestTree(f: number[]): { c: number[][]; r: number[][] } {
  const n = f.length, c = upTo(n).map(() => new Array<number>(n).fill(0)), r = upTo(n).map(() => new Array<number>(n).fill(-1))
  for (let l = 0; l < n; l++) for (let i = 0; i + l < n; i++) {
    const j = i + l, w = sum(f.slice(i, j + 1)); let best = Infinity
    for (let k = i; k <= j; k++) { const x = (k > i ? c[i][k - 1] : 0) + (k < j ? c[k + 1][j] : 0) + w; if (x < best - 1e-9) { best = x; r[i][j] = k } }
    c[i][j] = best
  }
  return { c, r }
}

/* ---------- sets that are joined ---------- */

export interface Joined { what: string; up: number[]; h: number[]; /** What a search came to. */ found?: number; same?: boolean }
/**
 * Sets kept as trees. `by` says whose root stays on top: the taller tree's, the
 * larger one's, or always the first one's. Where both are alike the first stays.
 */
export function joining(names: string[], steps: { join: boolean; a: string; b?: string }[], by: 'rank' | 'size' | 'first', flat: boolean): Joined[] {
  const up = upTo(names.length), h: number[] = names.map(() => (by === 'size' ? 1 : 0)), at = (s: string) => { const i = names.indexOf(s); if (i < 0) throw new Oops(`${s} isn’t one of the elements.`); return i }
  const root = (x: number): number => { let r = x; while (up[r] !== r) r = up[r]; if (flat) while (up[x] !== r) { const n = up[x]; up[x] = r; x = n } return r }
  return steps.map(s => {
    const a = root(at(s.a)), b = s.join ? root(at(s.b!)) : a
    if (!s.join) return { what: `find ${s.a}`, up: [...up], h: [...h], found: a }
    if (a !== b) { const top = by === 'first' || h[a] >= h[b] ? a : b, low = top === a ? b : a; up[low] = top; if (by === 'size') h[top] += h[low]; else if (h[top] === h[low]) h[top]++; else if (by === 'first' && h[low] >= h[top]) h[top] = h[low] + 1 }
    return { what: `join ${s.a} ${s.b}`, up: [...up], h: [...h], same: a === b }
  })
}

/* ---------- loops ---------- */

type Env = Record<string, number>
type Say = (e: Env) => number
/** Arithmetic as C does it: whole numbers, with what is left over cut off. */
export function whole(s: string): Say {
  const t = s.replace(/[−–]/g, '-').replace(/[×·]/g, '*').match(/\d+|[A-Za-z_]\w*|<<|>>|[-+*/%^(),]|\S/g) ?? []; let i = 0
  const FNS: Record<string, (a: number, b: number) => number> = { sqrt: a => Math.floor(Math.sqrt(a)), log: a => Math.floor(Math.log2(a)), log2: a => Math.floor(Math.log2(a)), pow: (a, b) => a ** b, min: Math.min, max: Math.max, abs: a => Math.abs(a) }
  const atom = (): Say => {
    const x = t[i++]
    if (x === undefined) throw new Oops(`“${s}” isn’t finished.`)
    if (x === '(') { const e = shift(); if (t[i++] !== ')') throw new Oops(`A bracket is still open in “${s}”.`); return e }
    if (x === '-') { const e = power(); return v => -e(v) }
    if (/^\d/.test(x)) { const n = Number(x); return () => n }
    if (/^[A-Za-z_]/.test(x)) {
      if (t[i] === '(') { const f = FNS[x]; if (!f) throw new Oops(`“${x}” isn’t known here.`); i++; const a = shift(); let b: Say = () => 0; if (t[i] === ',') { i++; b = shift() } if (t[i++] !== ')') throw new Oops(`A bracket is still open in “${s}”.`); return v => f(a(v), b(v)) }
      return v => { const n = v[x]; if (n === undefined) throw new Oops(`“${x}” has no value yet.`); return n }
    }
    throw new Oops(`“${s}” can’t be read.`)
  }
  const power = (): Say => { const a = atom(); if (t[i] !== '^') return a; i++; const b = power(); return v => a(v) ** b(v) }
  const mul = (): Say => { let a = power(); while (/^[*/%]$/.test(t[i] ?? '')) { const o = t[i++], l = a, r = power(); a = o === '*' ? v => l(v) * r(v) : v => { const d = r(v); if (!d) throw new Oops('That would divide by zero.'); return o === '/' ? Math.trunc(l(v) / d) : l(v) % d } } return a }
  const add = (): Say => { let a = mul(); while (t[i] === '+' || t[i] === '-') { const o = t[i++], l = a, r = mul(); a = o === '+' ? v => l(v) + r(v) : v => l(v) - r(v) } return a }
  const shift = (): Say => { let a = add(); while (t[i] === '<<' || t[i] === '>>') { const o = t[i++], l = a, r = add(); a = o === '<<' ? v => l(v) * 2 ** r(v) : v => Math.floor(l(v) / 2 ** r(v)) } return a }
  const e = shift(); if (i < t.length) throw new Oops(`“${s}” can’t be read.`); return e
}
export interface Loop { s: string; v: string; from: Say; go: Say; next: Say }
export interface Loops { list: Loop[]; /** What happens inside: something is added to this. */ body: { v: string; by: Say; s: string } | null }
/** Loops one inside the other, a line each, as in C or as in “i = 1 to n step 2”. */
export function loopsIn(src: string): Loops {
  const list: Loop[] = []; let body: Loops['body'] = null
  for (const raw of src.split(/\n+/)) {
    const l = raw.trim().replace(/[{}]/g, '').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=').trim(); if (!l) continue
    const c = l.match(/^for\s*\(\s*(?:int\s+)?(\w+)\s*=\s*([^;]+);\s*([^;]+);\s*(.+)\)\s*;?$/i), w = l.match(/^(?:for\s+)?(\w+)\s*(?:=|:=|from)\s*(.+?)\s+(downto|down to|to)\s+(.+?)(?:\s+(?:step|by)\s+(.+?))?(?:\s+do)?:?$/i)
    if (c) {
      const [, v, from, cond, step] = c, k = cond.match(/^(.+?)\s*(<=|>=|!=|==|<|>)\s*(.+)$/); if (!k) throw new Oops(`“${cond.trim()}” isn’t clear. Write when it goes on as in i <= n.`)
      const a = whole(k[1]), b = whole(k[3]), op = k[2], go: Say = e => { const x = a(e), y = b(e); return +(op === '<=' ? x <= y : op === '>=' ? x >= y : op === '<' ? x < y : op === '>' ? x > y : op === '==' ? x === y : x !== y) }
      list.push({ s: l, v, from: whole(from), go, next: stepOf(step, v) }); continue
    }
    if (w) { const [, v, from, way, to, by] = w, down = /down/i.test(way), end = whole(to), d = by ? whole(by) : () => 1; list.push({ s: l, v, from: whole(from), go: e => +(down ? e[v] >= end(e) : e[v] <= end(e)), next: e => (down ? e[v] - d(e) : e[v] + d(e)) }); continue }
    const b = l.replace(/;$/, '').match(/^(\w+)\s*(?:\+=\s*(.+)|(\+\+)|=\s*(\w+)\s*\+\s*(.+))$/) ?? (/^\+\+\w+;?$/.test(l) ? [l, l.replace(/\W/g, ''), undefined, '++'] as unknown as RegExpMatchArray : null)
    if (b && (!b[4] || b[4] === b[1])) { body = { v: b[1], by: whole(b[2] ?? b[5] ?? '1'), s: l }; continue }
    if (/^(printf|print|cout|puts|sum|count|x|\w+\s*\()/i.test(l)) continue
    throw new Oops(`“${l}” isn’t clear. Write a loop to a line, such as for (i = 1; i <= n; i++).`)
  }
  if (!list.length) throw new Oops('Type the loops, one to a line, such as for (i = 1; i <= n; i++).')
  if (list.length > 5) throw new Oops('Up to five loops fit.')
  return { list, body }
}
function stepOf(s: string, v: string): Say {
  const x = s.trim(), one = x.match(/^(?:(\+\+|--)\s*(\w+)|(\w+)\s*(\+\+|--))$/)
  if (one && (one[2] ?? one[3]) === v) { const d = (one[1] ?? one[4]) === '++' ? 1 : -1; return e => e[v] + d }
  const m = x.match(/^(\w+)\s*(\+|-|\*|\/|%|<<|>>)?=\s*(.+)$/)
  if (!m || m[1] !== v) throw new Oops(`“${x}” isn’t clear. Write the step as in ${v}++, ${v} += 2 or ${v} = ${v} * 2.`)
  return whole(m[2] ? `${v} ${m[2]} (${m[3]})` : m[3])
}
export interface Ran { /** How often what is inside is done. */ n: number; /** What the sum comes to. */ sum: number; /** For every turn of the first loop: its value, and how often the inside was done. */ by: [number, number][] }
/** Run them. Null if that takes more steps than allowed. */
export function run(L: Loops, n: number, most = 1.5e6): Ran | null {
  const env: Env = { n, N: n }, by: [number, number][] = []; let steps = 0, count = 0, add = 0
  const go = (k: number): boolean => {
    if (k === L.list.length) { count++; if (L.body) add += L.body.by(env); return ++steps <= most }
    const l = L.list[k]; env[l.v] = l.from(env)
    while (l.go(env)) {
      const was = env[l.v], before = count
      if (++steps > most || !go(k + 1)) return false
      if (!k && by.length < 64) by.push([was, count - before])
      const next = l.next(env); if (next === env[l.v]) throw new Oops(`This never ends: ${l.v} stays at ${next}.`)
      if (!Number.isFinite(next) || Math.abs(next) > 1e300) return false
      env[l.v] = next
    }
    return true
  }
  return go(0) ? { n: count, sum: add, by } : null
}
const lg = Math.log2
/** How things grow, from slow to fast. */
export const GROW: readonly (readonly [string, (n: number) => number])[] = [
  ['1', () => 1], ['log log n', n => lg(lg(n))], ['log n', lg], ['(log n)²', n => lg(n) ** 2], ['(log n)³', n => lg(n) ** 3], ['n^{1/3}', Math.cbrt], ['√n', Math.sqrt], ['√n log n', n => Math.sqrt(n) * lg(n)], ['n^{2/3}', n => Math.cbrt(n) ** 2], ['n', n => n], ['n log log n', n => n * lg(lg(n))], ['n log n', n => n * lg(n)], ['n (log n)²', n => n * lg(n) ** 2], ['n^{4/3}', n => n * Math.cbrt(n)],
  ['n√n', n => n ** 1.5], ['n√n log n', n => n ** 1.5 * lg(n)], ['n²', n => n * n], ['n² log n', n => n * n * lg(n)], ['n² (log n)²', n => n * n * lg(n) ** 2], ['n²√n', n => n ** 2.5], ['n³', n => n ** 3], ['n³ log n', n => n ** 3 * lg(n)], ['n⁴', n => n ** 4], ['n⁴ log n', n => n ** 4 * lg(n)], ['n⁵', n => n ** 5], ['n⁶', n => n ** 6],
]
/**
 * What the count keeps in step with, judged by running the loops for one n after
 * another, each twice the last. The one whose ratio changes least is taken. Where
 * two of them come close, larger n are tried before it is settled. Null if there
 * is too little to go by.
 */
export function pace(count: (n: number, most: number) => number | null, most = 3e5): { k: number; to: number; at: [number, number][] } | null {
  const at: [number, number][] = []
  for (let k = 2; k <= 44; k++) { const c = count(2 ** k, most); if (c === null) break; at.push([2 ** k, c]) }
  const late = at.slice(-Math.max(4, Math.ceil(at.length / 2))), further = () => (most < 3e6 ? pace(count, most * 10) : null); if (late.length < 4) return further()
  if (late.every(p => p[1] === late[0][1])) return { k: 0, to: at[at.length - 1][0], at }
  // How far the ratio drifts from the early ones to the late ones. Middles of three, since whole numbers make it jump.
  const mid = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
  const drift = GROW.map(([, f]) => { const r = late.map(([n, c]) => Math.log(Math.max(c, 1e-9) / f(n))), third = Math.max(1, Math.min(3, Math.floor(r.length / 2))); return Math.abs(mid(r.slice(-third)) - mid(r.slice(0, third))) })
  const [first, second] = [...drift].sort((a, b) => a - b); if ((first > 0.15 || second - first < 0.2) && most < 3e6) return further()
  // None of them settles, so it grows like something else.
  return first > 0.2 ? null : { k: drift.indexOf(first), to: at[at.length - 1][0], at }
}
