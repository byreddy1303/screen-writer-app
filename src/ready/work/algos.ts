// Sorting pass by pass, tables of dynamic programming, and recurrences.
import { Oops } from '../scene'
import { upTo } from '../read'

export interface Pass { what: string; a: number[]; /** Where it is sorted for good, or what was moved. */ mark: number[]; pivot?: number }
export interface Sorted { rows: Pass[]; tests: number; swaps: number }
export function sorted(list: number[], how: string, early = false): Sorted {
  const a = [...list], n = a.length, rows: Pass[] = []
  let tests = 0, swaps = 0
  const swap = (i: number, j: number) => { if (i !== j) { swaps++; [a[i], a[j]] = [a[j], a[i]] } }, put = (what: string, mark: number[], pivot?: number) => rows.push({ what, a: [...a], mark, pivot })
  if (how === 'bubble') for (let i = 0; i < n - 1; i++) { const was = swaps; for (let j = 0; j < n - 1 - i; j++) { tests++; if (a[j] > a[j + 1]) swap(j, j + 1) } put(`Pass ${i + 1}`, upTo(i + 1).map(k => n - 1 - k)); if (early && was === swaps) break }
  else if (how === 'select') for (let i = 0; i < n - 1; i++) { let m = i; for (let j = i + 1; j < n; j++) { tests++; if (a[j] < a[m]) m = j } swap(i, m); put(`Pass ${i + 1}`, upTo(i + 1)) }
  else if (how === 'insert') for (let i = 1; i < n; i++) { const x = a[i]; let j = i; while (j > 0) { tests++; if (a[j - 1] <= x) break; a[j] = a[j - 1]; swaps++; j-- } a[j] = x; put(`Insert ${x}`, upTo(i + 1), j) }
  else if (how === 'merge') for (let w = 1; w < n; w *= 2) { for (let s = 0; s < n; s += 2 * w) { const L = a.slice(s, s + w), R = a.slice(s + w, s + 2 * w); let k = s; while (L.length && R.length) { tests++; a[k++] = L[0] <= R[0] ? L.shift()! : R.shift()! } for (const x of [...L, ...R]) a[k++] = x } put(`Runs of ${Math.min(n, 2 * w)}`, []) }
  else if (how === 'radix') { const most = Math.max(...a), least = Math.min(...a); if (least < 0 || a.some(x => !Number.isInteger(x))) throw new Oops('Radix sort takes whole numbers from 0 up.'); for (let p = 1; Math.floor(most / p) > 0; p *= 10) { const b = upTo(10).map(() => [] as number[]); for (const x of a) b[Math.floor(x / p) % 10].push(x); a.splice(0, n, ...b.flat()); put(p === 1 ? 'By ones' : p === 10 ? 'By tens' : p === 100 ? 'By hundreds' : `By ${p}s`, []) } }
  else if (how === 'heap') {
    const down = (i: number, m: number) => { for (;;) { let b = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < m) { tests++; if (a[c] > a[b]) b = c } if (b === i) return; swap(i, b); i = b } }
    for (let i = (n >> 1) - 1; i >= 0; i--) down(i, n)
    put('As a heap', [])
    for (let m = n - 1; m > 0; m--) { const x = a[0]; swap(0, m); down(0, m); put(`Take out ${x}`, upTo(n - m).map(k => n - 1 - k)) }
  } else {
    // Quicksort, with the first or the last as the pivot. Everything else is compared with it once. Rows follow the partitions in the order they are made.
    const part = (lo: number, hi: number) => {
      if (lo >= hi) return
      let p: number
      if (how === 'quick-last') { const x = a[hi]; let i = lo; for (let j = lo; j < hi; j++) { tests++; if (a[j] <= x) swap(i++, j) } swap(i, hi); p = i } else { const x = a[lo]; tests += hi - lo; let i = lo + 1, j = hi; for (;;) { while (i <= hi && a[i] <= x) i++; while (a[j] > x) j--; if (i >= j) break; swap(i, j) } swap(lo, j); p = j }
      put(`Pivot ${a[p]}`, upTo(hi - lo + 1).map(k => lo + k), p); part(lo, p - 1); part(p + 1, hi)
    }
    part(0, n - 1)
  }
  return { rows, tests, swaps }
}
export const inversions = (a: number[]) => a.reduce((s, x, i) => s + a.slice(i + 1).filter(y => y < x).length, 0)

export function lcs(x: string[], y: string[]): { t: number[][]; path: [number, number][]; one: string; all: number } {
  const t = upTo(x.length + 1).map(() => new Array<number>(y.length + 1).fill(0))
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) t[i][j] = x[i - 1] === y[j - 1] ? t[i - 1][j - 1] + 1 : Math.max(t[i - 1][j], t[i][j - 1])
  const path: [number, number][] = []; let one = ''
  for (let i = x.length, j = y.length; i && j;) if (x[i - 1] === y[j - 1]) { path.push([i, j]); one = x[i - 1] + one; i--; j-- } else if (t[i - 1][j] >= t[i][j - 1]) i--; else j--
  const memo = new Map<string, Set<string>>(), every = (i: number, j: number): Set<string> => { if (!i || !j) return new Set(['']); const k = `${i},${j}`, had = memo.get(k); if (had) return had; let s = new Set<string>(); if (x[i - 1] === y[j - 1]) for (const q of every(i - 1, j - 1)) s.add(q + x[i - 1]); else { if (t[i - 1][j] >= t[i][j - 1]) s = new Set(every(i - 1, j)); if (t[i][j - 1] >= t[i - 1][j]) for (const q of every(i, j - 1)) s.add(q) } memo.set(k, s); return s }
  return { t, path, one, all: x.length * y.length <= 200 ? every(x.length, y.length).size : 0 }
}
export function edit(x: string[], y: string[]): number[][] { const t = upTo(x.length + 1).map(i => upTo(y.length + 1).map(j => (i && j ? 0 : i + j))); for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) t[i][j] = Math.min(t[i - 1][j] + 1, t[i][j - 1] + 1, t[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); return t }
export function knapsack(w: number[], v: number[], W: number): { t: number[][]; take: number[] } { const t = [new Array<number>(W + 1).fill(0)]; w.forEach((x, i) => t.push(upTo(W + 1).map(c => (x <= c ? Math.max(t[i][c], t[i][c - x] + v[i]) : t[i][c])))); const take: number[] = []; for (let i = w.length, c = W; i; i--) if (t[i][c] !== t[i - 1][c]) { take.unshift(i); c -= w[i - 1] } return { t, take } }
export function chain(p: number[]): { m: number[][]; k: number[][]; best: string } { const n = p.length - 1, m = upTo(n).map(() => new Array<number>(n).fill(0)), k = upTo(n).map(() => new Array<number>(n).fill(-1)); for (let l = 2; l <= n; l++) for (let i = 0; i + l - 1 < n; i++) { const j = i + l - 1; m[i][j] = Infinity; for (let s = i; s < j; s++) { const c = m[i][s] + m[s + 1][j] + p[i] * p[s + 1] * p[j + 1]; if (c < m[i][j]) { m[i][j] = c; k[i][j] = s } } } const say = (i: number, j: number): string => (i === j ? `A${i + 1}` : `(${say(i, k[i][j])}${say(k[i][j] + 1, j)})`); return { m, k, best: say(0, n - 1).replace(/^\((.*)\)$/, '$1') } }

/* ---------- recurrences ---------- */

/** n^k times (log n)^p. */
export interface Size { k: number; p: number }
/** Parts get smaller by dividing, by taking away, or by a root. `root`: √n of them each time. */
export interface Rec { parts: { a: number; by: number; kind: '/' | '-' | '√'; as: string }[]; f: Size; fs: string; root?: boolean }
/** Reads T(n) = 2T(n/2) + n log n. */
export function recurrence(s: string): Rec {
  const r = s.replace(/^[^=]*=/, '').replace(/[−–]/g, '-').replace(/√\s*n|sqrt\(?n\)?/g, 'n^0.5'), parts: Rec['parts'] = []; let root = false
  const times = (a: string) => (a[0] === '√' ? Math.sqrt(+a.slice(1)) : a.includes('/') ? +a.split('/')[0] / +a.split('/')[1] : +(a || 1))
  const rest = r.replace(/((?:√\s*\d+|\d+(?:\.\d+|\/\d+)?)?)\s*\*?\s*(n\^0\.5)?\s*\*?\s*T\s*\(\s*((?:[^()]|\([^()]*\))+?)\s*\)/g, (_, a: string, many: string | undefined, arg: string) => { const x = arg.replace(/\s+/g, ''), k = x.match(/^n\^\(?(?:0\.(5|25)|1\/(\d+))\)?$/); if (k) { const by = k[1] ? (k[1] === '5' ? 2 : 4) : +k[2]; if (many) { if (by !== 2) throw new Oops('With √n of them, each part has to be √n as well.'); root = true } parts.push({ a: times(a.replace(/\s/g, '')), by, kind: '√', as: by === 2 ? '√n' : `n^{1/${by}}` }); return '' } if (many) throw new Oops('√n of them only goes with T(√n).'); const d = x.match(/^(\d*)\*?n\/(\d+(?:\.\d+)?)$/) ?? x.match(/^()n\/(\d+(?:\.\d+)?)$/), m = x.match(/^n-(\d+)$/); if (d) parts.push({ a: times(a.replace(/\s/g, '')), by: +d[2] / +(d[1] || 1), kind: '/', as: x }); else if (m) parts.push({ a: times(a.replace(/\s/g, '')), by: +m[1], kind: '-', as: x }); else throw new Oops(`T(${arg}) can’t be read. Write n/2, 2n/3, n-1 or √n.`); return '' }).replace(/\s+/g, ' ').replace(/^[\s+]+|[\s+]+$/g, '').replace(/^(?:Θ|O|c)\s*\((.*)\)$/, '$1').trim()
  if (!parts.length) throw new Oops('Write it as in T(n) = 2T(n/2) + n.')
  const f = rest.replace(/^c\s*\.?\s*/, '') || '1', m = f.match(/^(\d+)?\s*\*?\s*(n)?\s*(?:\^\s*\(?([\d.]+(?:\/\d+)?)\)?)?\s*(\/)?\s*\*?\s*(?:\(?\s*(?:log|lg|ln)(?:\s*_?2)?\s*(?:\^\s*(-?\d+))?\s*\(?\s*n\s*\)?\s*\)?(?:\s*\^\s*(-?\d+))?)?$/)
  if (!m) throw new Oops('The rest should be like n, n^2, n log n or 1.')
  const pow = m[3]?.includes('/') ? +m[3].split('/')[0] / +m[3].split('/')[1] : +(m[3] ?? 1), log = /log|lg|ln/.test(f) ? +(m[5] ?? m[6] ?? 1) * (m[4] ? -1 : 1) : 0
  return { parts, f: { k: m[2] ? pow : 0, p: log }, fs: f, ...(root ? { root } : {}) }
}
const up = (n: number) => String(Math.round(n * 1000) / 1000)
export const sizeSay = ({ k, p }: Size): string => { const a = k === 0 ? '' : k === 1 ? 'n' : k === 0.5 ? '√n' : `n^{${up(k)}}`, b = p === 0 ? '' : p === 1 ? 'log n' : `(log n)^{${up(p)}}`; return [a, b].filter(Boolean).join(' ') || '1' }
/** How it grows, and which part of the tree decides. */
export function solve(r: Rec): { is: string; who: 'leaves' | 'all' | 'root' | 'last'; crit: number; /** With m = log n, the same thing as an ordinary one. */ as?: string } {
  const { f } = r, near = (a: number, b: number) => Math.abs(a - b) < 1e-9
  if (r.parts.some(p => p.kind === '√')) {
    if (r.parts.length > 1) throw new Oops('Only one kind of part fits with √n.')
    // S(m) = T(2 to the m), or that over 2 to the m where there are √n of them, halves m each time.
    const { a, by } = r.parts[0], k = r.root ? f.k - 1 : f.k; if (k > 1e-9) return { is: sizeSay(f), who: 'root', crit: 0 }
    const flat = k < -1e-9, inner: Rec = { parts: [{ a, by, kind: '/', as: '' }], f: { k: flat ? -1 : f.p, p: 0 }, fs: '' }, s = solve(inner), out = s.is.replace(/log log n/g, 'log log log n').replace(/(?<!log )log n/g, 'log log n').replace(/\(log log n\)/g, '(log log n)').replace(/(?<!log )(√?)n(\^\{[\d.]+\})?/g, (_, q: string, e: string | undefined) => (q ? '√(log n)' : e ? `(log n)${e}` : 'log n'))
    const S = r.root ? 'U' : 'S', g = f.p === 0 ? '1' : f.p === 1 ? 'm' : f.p === -1 ? '1/m' : `m^{${f.p}}`
    return { is: r.root ? (out === '1' ? 'n' : `n ${out}`) : out, who: s.who, crit: s.crit, as: `${S}(m) = ${a === 1 ? '' : a}${S}(m/${by})${flat ? '' : ` + ${g}`}` }
  }
  if (r.parts.some(p => p.kind === '-')) {
    if (r.parts.some(p => p.kind === '/')) throw new Oops('A mix of n/2 and n-1 isn’t worked out here.')
    const all = r.parts.reduce((s, p) => s + p.a, 0)
    if (all === 1) return { is: f.p >= 0 ? sizeSay({ k: f.k + 1, p: f.p }) : near(f.k, 0) && f.p === -1 ? 'n / log n' : sizeSay({ k: f.k + 1, p: f.p }), who: 'all', crit: 0 }
    // The largest root of 1 = sum of a over x to the b.
    let lo = 1, hi = all + 1; for (let i = 0; i < 200; i++) { const x = (lo + hi) / 2; if (r.parts.reduce((s, p) => s + p.a / x ** p.by, 0) > 1) lo = x; else hi = x }
    const x = (lo + hi) / 2; return { is: `${up(x)}^{n}`, who: 'last', crit: x }
  }
  if (r.parts.some(p => p.by <= 1)) throw new Oops('Each part has to be smaller than the whole.')
  // Where the leaves and the root do as much: the sum of a/b^x is 1. With equal parts that is log a to the base b.
  let lo = -20, hi = 60; for (let i = 0; i < 300; i++) { const x = (lo + hi) / 2; if (r.parts.reduce((s, p) => s + p.a / p.by ** x, 0) > 1) lo = x; else hi = x }
  const crit = Math.round(((lo + hi) / 2) * 1e10) / 1e10
  if (Math.abs(f.k - crit) < 1e-7) return { is: f.p > -1 ? sizeSay({ k: f.k, p: f.p + 1 }) : f.p === -1 ? `${sizeSay({ k: f.k, p: 0 }).replace(/^1$/, '')} log log n`.trim() : sizeSay({ k: f.k, p: 0 }), who: 'all', crit }
  return f.k < crit ? { is: sizeSay({ k: crit, p: 0 }), who: 'leaves', crit } : { is: sizeSay(f), who: 'root', crit }
}
