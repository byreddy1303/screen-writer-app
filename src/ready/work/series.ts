// Recurrences for sequences, and the coefficients of generating functions.
import { Oops } from '../scene'
import { upTo } from '../read'
import { at, formula, type Fx } from './expr'
import * as M from './matrix'

/** a(n) = 5a(n-1) - 6a(n-2) + 2^n, written in any of the usual ways. */
export function sequence(s: string, first: number[], from: number, count: number) {
  const m = s.replace(/[−–]/g, '-').match(/=\s*(.+)$/), right = m ? m[1] : s; let deep = 0
  const body = right.replace(/([A-Za-z])\s*(?:_\s*\{?|\[|\()\s*n\s*-\s*(\d+)\s*(?:\}|\]|\))?/g, (_, _a: string, k: string) => { deep = Math.max(deep, +k); return ` Z${k} ` }).replace(/\b([a-z])n-(\d)\b/g, (_, _a: string, k: string) => { deep = Math.max(deep, +k); return ` Z${k} ` }); if (!deep) throw new Oops('Write it as a(n) = 5a(n-1) - 6a(n-2).'); if (first.length < deep) throw new Oops(`Type the first ${deep} ${deep === 1 ? 'term' : 'terms'}.`)
  const names = upTo(deep).map(i => `Z${i + 1}`), e = formula(body, ['n', ...names]), get = (n: number, z: number[]) => at(e, { n, ...Object.fromEntries(names.map((k, i) => [k, z[i]])) }), a = first.slice(0, Math.max(deep, first.length)); while (a.length < count) a.push(get(from + a.length, upTo(deep).map(i => a[a.length - 1 - i])))
  // A sum of earlier terms with fixed factors, and something in n alone, has a closed form.
  const zero = upTo(deep).map(() => 0), f = (n: number) => get(n, zero), one = (i: number, n: number, k = 1) => get(n, zero.map((_, j) => (j === i ? k : 0))) - f(n), coef = names.map((_, i) => one(i, 5)), linear = names.every((_, i) => [7, 11].every(n => Math.abs(one(i, n) - coef[i]) < 1e-9) && Math.abs(one(i, 5, 3) - 3 * coef[i]) < 1e-9)
  if (!linear || coef.some(c => Math.abs(c - Math.round(c * 1e6) / 1e6) > 1e-9)) return { a, char: null, roots: null, closed: null }
  const Qn = (x: number) => { const r = Math.round(x * 1e6); return M.q(r, 1000000) }, char = [M.q(1), ...coef.map(c => Qn(-c))], roots = M.roots(char), fs = upTo(9).map(i => f(from + deep + i)); let extra: { r: M.Q; k: number } | null = null
  if (fs.some(x => Math.abs(x) > 1e-9)) { let d = fs, k = 0; while (k < 4 && d.some(x => Math.abs(x) > 1e-6)) { d = d.slice(1).map((x, i) => x - d[i]); k++ } if (d.every(x => Math.abs(x) <= 1e-6)) extra = { r: M.q(1), k }; else { const b = fs[1] / fs[0]; if (Number.isFinite(b) && fs.slice(1).every((x, i) => Math.abs(x - b * fs[i]) < 1e-6 * Math.abs(x))) extra = { r: Qn(b), k: 1 }; else return { a, char, roots, closed: null } } }
  if (roots.some(r => !r.exact)) return { a, char, roots, closed: null }
  const terms: { r: M.Q; j: number }[] = []; for (const r of roots) for (const j of upTo(r.times + (extra && M.say(extra.r) === M.say(r.exact!) ? extra.k : 0))) terms.push({ r: r.exact!, j }); if (extra && !roots.some(r => M.say(r.exact!) === M.say(extra!.r))) for (const j of upTo(extra.k)) terms.push({ r: extra.r, j }); if (terms.some(t => t.r.n === 0n)) return { a, char, roots, closed: null }
  const pow = (x: M.Q, n: number): M.Q => upTo(n).reduce(s => M.mul(s, x), M.q(1)), need = terms.length; if (a.slice(0, need).some(x => !Number.isInteger(Math.round(x * 1e6) / 1e6 * 1e6))) return { a, char, roots, closed: null }; const sys = upTo(need).map(i => { const n = from + i; return [...terms.map(t => M.mul(pow(t.r, n), pow(M.q(n), t.j))), Qn(a[i])] }), ec = M.echelon(sys, need, true); if (ec.pivots.length < need) return { a, char, roots, closed: null }; const c = ec.m.map(r => r[need])
  const parts = terms.map((t, i) => ({ c: c[i], t })).filter(x => x.c.n !== 0n).map(({ c: k, t }) => { const b = M.say(t.r), pw = b === '1' ? '' : `${/[-/]/.test(b) ? `(${b})` : b}ⁿ`, nn = t.j ? (t.j === 1 ? 'n' : `n${'⁰¹²³⁴⁵'[t.j]}`) : '', neg = k.n < 0n, v = M.say(neg ? M.neg(k) : k), tail = [nn, pw].filter(Boolean).join(' · '); return { neg, s: tail ? (v === '1' ? tail : `${v.includes('/') ? `(${v})` : v}${nn && !pw ? '' : ' · '}${tail}`) : v } })
  return { a, char, roots, closed: parts.length ? parts.map((p, i) => (i ? (p.neg ? ` − ${p.s}` : ` + ${p.s}`) : `${p.neg ? '−' : ''}${p.s}`)).join('') : '0' }
}
/** The first coefficients of what is written with x, such as (1 + x + x^2)^3 or 1/(1 - x)^2. */
export function coefficients(s: string, n: number): M.Q[] {
  const Z = () => upTo(n + 1).map(() => M.q(0)), mul = (a: M.Q[], b: M.Q[]) => { const r = Z(); a.forEach((x, i) => { if (x.n) b.forEach((y, j) => { if (i + j <= n && y.n) r[i + j] = M.add(r[i + j], M.mul(x, y)) }) }); return r }, inv = (a: M.Q[]) => { if (!a[0].n) throw new Oops('That can’t be written as a sum of powers of x, as it divides by x.'); const r = Z(); r[0] = M.div(M.q(1), a[0]); for (let i = 1; i <= n; i++) { let t = M.q(0); for (let j = 1; j <= i; j++) t = M.add(t, M.mul(a[j], r[i - j])); r[i] = M.neg(M.div(t, a[0])) } return r }, num = (v: number) => { const r = Z(); r[0] = M.q(Math.round(v * 1e6), 1000000); return r }
  const go = (e: Fx): M.Q[] => {
    switch (e.o) {
      case 'n': if (!Number.isFinite(v(e))) throw new Oops('That can’t be used here.'); return num(e.v); case 'x': { const r = Z(); if (n) r[1] = M.q(1); return r } case '~': return go(e.a).map(M.neg); case '!': case 'f': throw new Oops('Only sums, products, quotients and powers can be used here.')
      default: { if (e.o === '^') { if (e.a.o === 'n' && Math.abs(e.a.v - Math.E) < 1e-12) { const x = go(e.b); if (x[0].n) throw new Oops('What stands over e can’t have a number by itself.'); let r = num(1), p = num(1); for (let k = 1; k <= n; k++) { p = mul(p, x).map(q => M.div(q, M.q(k))); r = r.map((q, i) => M.add(q, p[i])) } return r } const k = at(e.b, { x: NaN }); if (!Number.isInteger(k) || Math.abs(k) > 400) throw new Oops('Powers have to be whole numbers.'); let b = go(e.a); if (k < 0) b = inv(b); let r = num(1); for (let i = Math.abs(k); i; i >>= 1) { if (i & 1) r = mul(r, b); b = mul(b, b) } return r } const a = go(e.a), b = go(e.b); return e.o === '+' ? a.map((x, i) => M.add(x, b[i])) : e.o === '-' ? a.map((x, i) => M.sub(x, b[i])) : e.o === '*' ? mul(a, b) : mul(a, inv(b)) }
    }
  }, v = (e: Fx) => (e.o === 'n' ? e.v : NaN); return go(formula(s, ['x']))
}
