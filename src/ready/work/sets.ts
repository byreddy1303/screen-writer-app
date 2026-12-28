// Relations, orders, groups, and ways of counting.
import { Oops } from '../scene'
import { gcd, upTo } from '../read'

export type Rel = boolean[][]
export const props = (r: Rel) => { const n = r.length, I = upTo(n), all = (f: (i: number, j: number) => boolean) => I.every(i => I.every(j => f(i, j))); return { reflexive: I.every(i => r[i][i]), irreflexive: I.every(i => !r[i][i]), symmetric: all((i, j) => !r[i][j] || r[j][i]), antisymmetric: all((i, j) => i === j || !r[i][j] || !r[j][i]), asymmetric: all((i, j) => !r[i][j] || !r[j][i]), transitive: I.every(i => I.every(j => !r[i][j] || I.every(k => !r[j][k] || r[i][k]))) } }
export function closed(r: Rel, how: 'r' | 's' | 't'): Rel { const n = r.length, m = r.map(x => [...x]); if (how === 'r') for (const i of upTo(n)) m[i][i] = true; if (how === 's') for (const i of upTo(n)) for (const j of upTo(n)) if (r[i][j]) m[j][i] = true; if (how === 't') for (const k of upTo(n)) for (const i of upTo(n)) for (const j of upTo(n)) if (m[i][k] && m[k][j]) m[i][j] = true; return m }
/** Only the steps that nothing lies between. */
export function covers(le: Rel): [number, number][] { const n = le.length; return upTo(n).flatMap(i => upTo(n).filter(j => i !== j && le[i][j] && !upTo(n).some(k => k !== i && k !== j && le[i][k] && le[k][j])).map(j => [i, j] as [number, number])) }
export interface Order { min: number[]; max: number[]; least: number | null; greatest: number | null; lattice: boolean; missing: string | null; distributive: boolean; complemented: boolean; meet(a: number, b: number): number | null; join(a: number, b: number): number | null; height: number; width: number; lines: number }
export function orderOf(le: Rel): Order {
  const n = le.length, I = upTo(n), min = I.filter(i => !I.some(j => j !== i && le[j][i])), max = I.filter(i => !I.some(j => j !== i && le[i][j])), least = I.find(i => I.every(j => le[i][j])) ?? null, greatest = I.find(i => I.every(j => le[j][i])) ?? null
  const bound = (a: number, b: number, up: boolean) => { const c = I.filter(x => (up ? le[a][x] && le[b][x] : le[x][a] && le[x][b])); return c.find(x => c.every(y => (up ? le[x][y] : le[y][x]))) ?? null }, meet = (a: number, b: number) => bound(a, b, false), join = (a: number, b: number) => bound(a, b, true); let missing: string | null = null; for (const a of I) for (const b of I) if (a < b && !missing) { if (meet(a, b) === null) missing = `${a},${b},below`; else if (join(a, b) === null) missing = `${a},${b},above` }
  const lattice = !missing, distributive = lattice && I.every(a => I.every(b => I.every(c => meet(a, join(b, c)!) === join(meet(a, b)!, meet(a, c)!)))), complemented = lattice && least !== null && greatest !== null && I.every(a => I.some(b => meet(a, b) === least && join(a, b) === greatest))
  const long = I.map(() => 0), go = (i: number): number => (long[i] ||= 1 + Math.max(0, ...I.filter(j => j !== i && le[j][i]).map(go))); I.forEach(go)
  // Orders one after another, counted by which have been placed.
  let lines = NaN; if (n <= 18) { const memo = new Map<number, number>(), below = I.map(i => I.reduce((m, j) => (j !== i && le[j][i] ? m | 1 << j : m), 0)), f = (m: number): number => { if (m === 2 ** n - 1) return 1; const w = memo.get(m); if (w !== undefined) return w; let s = 0; for (const i of I) if (!(m >> i & 1) && (below[i] & m) === below[i]) s += f(m | 1 << i); memo.set(m, s); return s }; lines = f(0) }
  // The widest row of things that can't be compared, by matching (Dilworth).
  const to = new Array<number>(n).fill(-1), aug = (i: number, seen: boolean[]): boolean => I.some(j => { if (i === j || !le[i][j] || seen[j]) return false; seen[j] = true; if (to[j] < 0 || aug(to[j], seen)) { to[j] = i; return true } return false }), width = n - I.filter(i => aug(i, new Array<boolean>(n).fill(false))).length
  return { min, max, least, greatest, lattice, missing, distributive, complemented, meet, join, height: Math.max(0, ...long), width, lines }
}
export interface Group { names: string[]; op: number[][]; sign: string }
export function groupOf(kind: string, n: number, own: string): Group {
  const by = (names: string[], f: (a: number, b: number) => number, sign: string): Group => ({ names, op: names.map((_, i) => names.map((_, j) => f(i, j))), sign })
  if (kind === 'add') return by(upTo(n).map(String), (a, b) => (a + b) % n, `+ mod ${n}`)
  if (kind === 'mul') { const u = upTo(n).filter(x => x && gcd(x, n) === 1); if (u.length > 14) throw new Oops('That group is too large to draw.'); return by(u.map(String), (a, b) => u.indexOf((u[a] * u[b]) % n), `× mod ${n}`) }
  if (kind === 'klein') return by(['e', 'a', 'b', 'c'], (a, b) => a ^ b, '·')
  if (kind === 's3') { const P = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]], names = ['e', '(123)', '(132)', '(23)', '(13)', '(12)']; return by(names, (a, b) => P.findIndex(p => p.every((x, i) => x === P[a][P[b][i]])), '∘') }
  if (kind === 'd4') { const m = Math.min(6, Math.max(3, n)), names = [...upTo(m).map(i => (i ? `r${i > 1 ? '⁰¹²³⁴⁵'[i] : ''}` : 'e')), ...upTo(m).map(i => `s${i ? `r${i > 1 ? '⁰¹²³⁴⁵'[i] : ''}` : ''}`)]; return by(names, (a, b) => { const [i, s] = [a % m, a >= m], [j, t] = [b % m, b >= m]; return s ? (t ? (j - i + m) % m : ((i + j) % m) + m) : t ? ((j - i + m) % m) + m : (i + j) % m }, '·') }
  if (kind === 'q8') { const N = ['1', '−1', 'i', '−i', 'j', '−j', 'k', '−k'], T = [[0, 1, 2, 3], [1, 4, 3, 6], [2, 7, 4, 1], [3, 2, 5, 4]]; return by(N, (a, b) => { const x = T[a >> 1][b >> 1], s = (a & 1) ^ (b & 1) ^ (x >> 2), u = x & 3; return u * 2 + s }, '·') }
  const rows = own.split(/[\n;]+/).map(x => x.trim()).filter(Boolean).map(x => x.split(/[\s,]+/)), names = rows[0] ?? []; if (rows.length !== names.length || rows.some(r => r.length !== names.length)) throw new Oops('Type the table with the first row being the first element with each of the others.'); const all = [...new Set(rows.flat())]; if (all.length !== names.length) throw new Oops('The table holds something that isn’t one of the elements.'); const head = rows.map(r => r[0]), id = names.findIndex((x, i) => rows[i].join() === names.join()), order = id >= 0 ? names : head; return { names: order, op: rows.map(r => r.map(x => order.indexOf(x))), sign: '·' }
}
export function groupFacts(g: Group) {
  const n = g.names.length, I = upTo(n), op = g.op, closed2 = op.every(r => r.every(x => x >= 0)), assoc = closed2 && I.every(a => I.every(b => I.every(c => op[op[a][b]][c] === op[a][op[b][c]]))), id = I.find(e => I.every(a => op[e][a] === a && op[a][e] === a)) ?? null, inv = I.map(a => (id === null ? null : I.find(b => op[a][b] === id && op[b][a] === id) ?? null)), group = closed2 && assoc && id !== null && inv.every(x => x !== null), abelian = I.every(a => I.every(b => op[a][b] === op[b][a]))
  const order = group ? I.map(a => { let k = 1, x = a; while (x !== id) { x = op[x][a]; k++ } return k }) : [], gens = I.filter(a => order[a] === n), subs = new Map<string, number[]>(); if (group && n <= 14) { const make = (s: number[]) => { const t = new Set([id!, ...s]); for (let more = true; more;) { more = false; for (const a of [...t]) for (const b of [...t]) if (!t.has(op[a][b])) { t.add(op[a][b]); more = true } } return [...t].sort((a, b) => a - b) }; const add = (s: number[]) => { const k = s.join(); if (!subs.has(k)) subs.set(k, s) }; add([id!]); for (const a of I) add(make([a])); for (let more = true; more;) { const was = subs.size, l = [...subs.values()]; for (const s of l) for (const a of I) if (!s.includes(a)) add(make([...s, a])); more = subs.size > was } }
  return { closed: closed2, assoc, id, inv, group, abelian, order, gens, subs: [...subs.values()].sort((a, b) => a.length - b.length || (a.join() < b.join() ? -1 : 1)) }
}

/* ---------- counting ---------- */

export const fact = (n: number): bigint => { let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; return r }
export const choose = (n: number, k: number): bigint => { if (k < 0 || k > n) return 0n; let r = 1n; for (let i = 0n; i < BigInt(k); i++) r = (r * (BigInt(n) - i)) / (i + 1n); return r }
export const perm = (n: number, k: number): bigint => (k > n ? 0n : fact(n) / fact(n - k))
export const stirling = (n: number, k: number): bigint => { let s = 0n; for (let i = 0; i <= k; i++) s += (i % 2 ? -1n : 1n) * choose(k, i) * BigInt(k - i) ** BigInt(n); return s / fact(k) }
export const derange = (n: number): bigint => { let a = 1n, b = 0n; if (!n) return 1n; for (let i = 2n; i <= BigInt(n); i++) [a, b] = [b, (i - 1n) * (a + b)]; return b }
export const bell = (n: number): bigint => upTo(n + 1).reduce((s, k) => s + stirling(n, k), 0n)
export const catalan = (n: number): bigint => choose(2 * n, n) / BigInt(n + 1)
/** Ways to split n into at most k parts, with order left out. */
export const parts = (n: number, k: number): bigint => { const p = upTo(n + 1).map(i => (i ? 0n : 1n)); for (let j = 1; j <= k; j++) for (let i = j; i <= n; i++) p[i] += p[i - j]; return p[n] }
