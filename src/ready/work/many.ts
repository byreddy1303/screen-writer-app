// How many there are, how long it takes and what it leaves over: numbers that questions ask for by themselves.
import { Oops } from '../scene'
import { bell, choose, fact, perm, stirling } from './sets'

const two = (k: number | bigint) => 2n ** BigInt(k), half = (n: number) => (n * (n - 1)) / 2

/* ---------- trees ---------- */

/** Heaps that n different keys can be in: the largest is on top, and the rest is shared out between the two sides. */
export function heaps(n: number): bigint {
  if (n < 2) return 1n
  const h = Math.floor(Math.log2(n)), row = 2 ** (h - 1), left = row - 1 + Math.min(n - (2 ** h - 1), row)
  return choose(n - 1, left) * heaps(left) * heaps(n - 1 - left)
}
/** Fewest nodes of an AVL tree with this many edges down its longest way. */
export function avlLeast(h: number): bigint { let a = 1n, b = 2n; if (h < 0) return 0n; for (let i = 0; i < h; i++) [a, b] = [b, a + b + 1n]; return a }
/** Edges down the longest way of an AVL tree with n nodes, at the most. */
export function avlTallest(n: number): number { let h = 0; while (avlLeast(h + 1) <= BigInt(n)) h++; return h }

/* ---------- relations, functions, graphs ---------- */

/** With what it is called and the formula for it. There is no formula for some, only a number. */
export interface Count { what: string; by: string; n: bigint | null }
/** Partial orders on sets of 0, 1, 2, … elements. */
const ORDERS = [1n, 1n, 3n, 19n, 219n, 4231n, 130023n, 6129859n, 431723379n, 44511042511n, 6611065248783n, 1396281677105899n, 414864951055853499n]
/** Graphs on n named nodes that are in one piece. */
export function inOnePiece(n: number): bigint { const c = [0n]; for (let k = 1; k <= n; k++) { let x = two(half(k)); for (let i = 1; i < k; i++) x -= choose(k - 1, i - 1) * two(half(k - i)) * c[i]; c.push(x) } return n ? c[n] : 1n }
export const relations = (n: number): Count[] => [
  { what: 'All', by: '2^{n·n}', n: two(n * n) }, { what: 'Reflexive', by: '2^{n(n−1)}', n: two(n * n - n) }, { what: 'Symmetric', by: '2^{n(n+1)/2}', n: two(half(n) + n) }, { what: 'Reflexive and symmetric', by: '2^{n(n−1)/2}', n: two(half(n)) },
  { what: 'Antisymmetric', by: '2^{n} · 3^{n(n−1)/2}', n: two(n) * 3n ** BigInt(half(n)) }, { what: 'Asymmetric', by: '3^{n(n−1)/2}', n: 3n ** BigInt(half(n)) }, { what: 'Equivalences', by: 'Bell number', n: bell(n) }, { what: 'Partial orders', by: 'no formula', n: ORDERS[n] ?? null }, { what: 'Total orders', by: 'n!', n: fact(n) },
]
export const functions = (n: number, m: number): Count[] => [
  { what: 'Functions from A to B', by: 'm^{n}', n: BigInt(m) ** BigInt(n) }, { what: 'One to one', by: 'm! / (m − n)!', n: n > m ? 0n : perm(m, n) }, { what: 'Onto', by: 'm! · S(n, m)', n: m > n ? 0n : fact(m) * stirling(n, m) }, { what: 'Both', by: 'n!, if n = m', n: n === m ? fact(n) : 0n },
  { what: 'Partial functions', by: '(m + 1)^{n}', n: BigInt(m + 1) ** BigInt(n) }, { what: 'Relations from A to B', by: '2^{n·m}', n: two(n * m) }, { what: 'Subsets of A', by: '2^{n}', n: two(n) },
]
export const graphs = (n: number, m: number): Count[] => [
  { what: 'Edges, at the most', by: 'n(n − 1)/2', n: BigInt(half(n)) }, { what: 'Edges, and still in two pieces', by: '(n − 1)(n − 2)/2', n: BigInt(half(n - 1)) }, { what: 'Graphs', by: '2^{n(n−1)/2}', n: two(half(n)) }, { what: 'In one piece', by: 'no formula', n: inOnePiece(n) }, { what: 'Directed graphs', by: '2^{n(n−1)}', n: two(n * (n - 1)) },
  { what: 'Trees', by: 'n^{n−2}', n: n < 3 ? 1n : BigInt(n) ** BigInt(n - 2) }, { what: 'Trees in the complete K_{n,m}', by: 'n^{m−1} · m^{n−1}', n: BigInt(n) ** BigInt(m - 1) * BigInt(m) ** BigInt(n - 1) }, { what: 'Rounds through all nodes of K_{n}', by: '(n − 1)!/2', n: n < 3 ? 0n : fact(n - 1) / 2n }, { what: 'Perfect matchings of K_{n}', by: 'n! / (2^{n/2} · (n/2)!)', n: n % 2 ? 0n : fact(n) / (two(n / 2) * fact(n / 2)) },
]
/** Of n variables. */
export const switching = (n: number): Count[] => [{ what: 'Functions', by: '2^{2ⁿ}', n: two(2 ** n) }, { what: 'With as many 1s as 0s', by: 'C(2^{n}, 2^{n−1})', n: choose(2 ** n, 2 ** (n - 1)) }, { what: 'Their own dual', by: '2^{2ⁿ⁻¹}', n: two(2 ** (n - 1)) }, { what: 'Minterms', by: '2^{n}', n: two(n) }]

/* ---------- rows ---------- */

/** Fewest and most rows that come of tables with m and n rows. */
export const rowsFrom = (m: number, n: number): { what: string; least: number; most: number }[] => [
  { what: 'σ(R), some rows of R', least: 0, most: m }, { what: 'π(R), some columns of R', least: Math.min(1, m), most: m }, { what: 'R ∪ S', least: Math.max(m, n), most: m + n }, { what: 'R ∩ S', least: 0, most: Math.min(m, n) }, { what: 'R − S', least: Math.max(0, m - n), most: m }, { what: 'R × S', least: m * n, most: m * n },
  { what: 'R ⋈ S', least: 0, most: m * n }, { what: 'R ⋈ S, on the key of S', least: 0, most: m }, { what: 'R ⋈ S, on a foreign key of R to S', least: m, most: m }, { what: 'R ⟕ S, all of R kept', least: m, most: Math.max(m, m * n) }, { what: 'R ⟗ S, all of both kept', least: Math.max(m, n), most: Math.max(m * n, m + n) }, { what: 'R ÷ S', least: 0, most: n ? Math.floor(m / n) : m },
]

/* ---------- adders ---------- */

/** When each carry and each sum of an n-bit adder is there, from how long an AND or OR takes, and an XOR. */
export function adding(n: number, gate: number, xor: number, ahead: boolean): { carry: number[]; sum: number[]; all: number } {
  const carry = [0], ready = Math.max(xor, gate)
  // Rippling, a carry is made by A·B or by the carry before it. Ahead, by two rows of gates from what each place makes and passes on.
  for (let i = 0; i < n; i++) carry.push(ahead ? ready + 2 * gate : Math.max(gate, Math.max(xor, carry[i]) + gate) + gate)
  const sum = carry.slice(0, n).map(c => Math.max(xor, c) + xor)
  return { carry, sum, all: Math.max(carry[n], ...sum) }
}

/* ---------- numbers in other bases ---------- */

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
/** A number as it is written in a base, with what comes after its point as a fraction. */
export function readIn(s: string, b: number): { whole: bigint; top: bigint; under: bigint } {
  const [a, f = '', more] = s.toUpperCase().replace(/[\s,]/g, '').split('.')
  if (more !== undefined || !(a + f) || [...a + f].some(c => { const k = DIGITS.indexOf(c); return k < 0 || k >= b })) throw new Oops(`That can’t be written in base ${b}.`)
  if ((a + f).length > 60) throw new Oops('Up to 60 digits fit.')
  const go = (t: string) => [...t].reduce((n, c) => n * BigInt(b) + BigInt(DIGITS.indexOf(c)), 0n)
  return { whole: go(a), top: go(f), under: BigInt(b) ** BigInt(f.length) }
}
export interface Written { s: string; /** Divided again and again, for what is before the point. */ down: { n: bigint; q: bigint; r: string }[]; /** Taken times the base again and again, for what is after it. */ up: { n: string; d: string }[] }
/** The same number in another base. What goes on for ever is put in brackets, where it is found within `most` digits. */
export function writeIn({ whole, top, under }: ReturnType<typeof readIn>, b: number, most = 24): Written {
  const B = BigInt(b), down: Written['down'] = [], up: Written['up'] = [], seen = new Map<bigint, number>(), tell = (t: bigint) => String(Math.round((Number(t) / Number(under)) * 1e6) / 1e6)
  for (let n = whole; n > 0n || !down.length; n /= B) down.push({ n, q: n / B, r: DIGITS[Number(n % B)] })
  let f = '', t = top, tail = ''
  while (t > 0n && f.length < most) { const at = seen.get(t); if (at !== undefined) { f = `${f.slice(0, at)}(${f.slice(at)})`; break } seen.set(t, f.length); const x = t * B, d = DIGITS[Number(x / under)]; up.push({ n: tell(t), d }); f += d; t = x % under; if (f.length === most && t > 0n) tail = '…' }
  return { s: down.map(x => x.r).reverse().join('') + (f ? `.${f}${tail}` : ''), down, up }
}
/** Bases, and digits, that make an equation such as 73_x = 54_y true. Small letters stand for what isn't known. */
export function whichBases(eq: string): { names: string[]; found: number[][]; most: number } {
  const sides = eq.replace(/\s+/g, '').replace(/[()]/g, '').split('='), names: string[] = [], see = (c: string) => { let k = names.indexOf(c); if (k < 0) { k = names.length; names.push(c) } return k }
  if (sides.length !== 2) throw new Oops('Write it as in 73_x = 54_y.')
  type Num = (v: number[]) => number; const base = new Set<number>()
  const numeral = (t: string): Num => {
    const m = t.match(/^([0-9A-Za-z]+)(?:_(\d+|[a-z]))?$/); if (!m) throw new Oops(`“${t}” isn’t a number with its base, such as 73_x.`)
    const d = [...m[1]].map((c, i): { at: number | null; n: number; first: boolean } => (/[a-z]/.test(c) ? { at: see(c), n: 0, first: i === 0 && m[1].length > 1 } : { at: null, n: DIGITS.indexOf(c), first: false }))
    const k = m[2] && /[a-z]/.test(m[2]) ? see(m[2]) : null, own = k === null ? Number(m[2] ?? 10) : 0; if (k !== null) base.add(k)
    if (k === null && (own < 2 || own > 1000)) throw new Oops('A base is 2 or more.')
    return v => { const b = k === null ? own : v[k]; let n = 0; for (const x of d) { const y = x.at === null ? x.n : v[x.at]; if (y >= b || (x.first && !y)) return NaN; n = n * b + y } return n }
  }
  const side = (s: string): Num => { const parts = s.split(/(?=[+\-−])/).filter(Boolean).map(p => { const minus = /^[-−]/.test(p), f = p.replace(/^[+\-−]/, '').split(/[*×·]/).map(numeral); return (v: number[]) => (minus ? -1 : 1) * f.reduce((n, g) => n * g(v), 1) }); if (!parts.length) throw new Oops('Write it as in 73_x = 54_y.'); return v => parts.reduce((n, g) => n + g(v), 0) }
  const [l, r] = sides.map(side), n = names.length, most = n < 2 ? 100000 : n === 2 ? 1000 : 60, found: number[][] = []
  if (n > 3) throw new Oops('Up to three can be unknown.')
  const go = (v: number[]) => { if (v.length === n) { if (l(v) === r(v)) found.push([...v]); return } for (let x = base.has(v.length) ? 2 : 0; x <= (base.has(v.length) ? most : Math.min(most, 35)) && found.length < 2000; x++) go([...v, x]) }
  go([]); return { names, found, most }
}

/* ---------- powers and what they leave over ---------- */

export function powerMod(a: bigint, e: bigint, m: bigint): bigint { let out = 1n % m, x = ((a % m) + m) % m; for (let k = e; k > 0n; k >>= 1n) { if (k & 1n) out = (out * x) % m; x = (x * x) % m } return out }
/** What a, a², a³, … leave over, until that comes round again. `from` is where the round begins. */
export function roundOf(a: number, m: number): { list: number[]; from: number; len: number } {
  const seen = new Map<number, number>(), list: number[] = []; let x = ((a % m) + m) % m
  while (!seen.has(x)) { seen.set(x, list.length); list.push(x); x = Number((BigInt(x) * BigInt(a)) % BigInt(m)) }
  return { list, from: seen.get(x)!, len: list.length - seen.get(x)! }
}
/** Sums and products of powers, such as 7^2025 + 3·2^100, taken mod m. Also the powers in it. */
export function leftOver(s: string, m: bigint): { rest: bigint; powers: [bigint, bigint][] } {
  const t = s.replace(/[\s,]+/g, '').replace(/\*\*/g, '^').replace(/[×·]/g, '*').replace(/−/g, '-'), powers: [bigint, bigint][] = []; let i = 0
  const whole = (): bigint => { const q = t.slice(i).match(/^\d+/); if (!q) throw new Oops('Write it as in 7^2025 or 2^100 + 3^50.'); i += q[0].length; return BigInt(q[0]) }
  const tower = (): bigint => { const a = whole(); if (t[i] !== '^') return a; i++; const e = tower(); if (a > 1n && e * BigInt(a.toString(2).length) > 20000n) throw new Oops('That power is too large to go through.'); return a ** e }
  const factor = (): bigint => { if (t[i] === '(') { i++; const x = sum(); if (t[i] !== ')') throw new Oops('A bracket isn’t closed.'); i++; return x } const a = whole(); if (t[i] !== '^') return a % m; i++; const e = tower(); powers.push([a, e]); return powerMod(a, e, m) }
  const term = (): bigint => { let x = factor(); while (t[i] === '*' || t[i] === '(') { if (t[i] === '*') i++; x = (x * factor()) % m } return x }
  const sum = (): bigint => { let x = t[i] === '-' ? (i++, -term()) : term(); while (t[i] === '+' || t[i] === '-') { const minus = t[i++] === '-', y = term(); x += minus ? -y : y } return ((x % m) + m) % m }
  const rest = sum(); if (i < t.length) throw new Oops(`I can’t read “${t.slice(i)}”.`)
  return { rest, powers }
}
