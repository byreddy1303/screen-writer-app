// Boolean expressions: reading them, their truth tables, and the smallest sum of products.
import { Oops } from '../scene'
import { upTo } from '../read'

export type Ex = { o: 'v'; n: string } | { o: 'c'; v: number } | { o: '!'; a: Ex } | { o: '&' | '|' | '^' | '>' | '='; a: Ex; b: Ex; /** Written side by side. */ close?: boolean }

const SIGNS: [RegExp, string][] = [
  [/^(<->|<=>|↔|⇔|≡|\biff\b)/i, '='], [/^(->|=>|→|⇒|⊃|\bimplies\b)/i, '>'], [/^(\bxnor\b|⊙)/i, 'x'], [/^(⊕|\^|\bxor\b)/i, '^'], [/^(\bnand\b|↑)/i, 'd'], [/^(\bnor\b|↓)/i, 'r'],
  [/^(\+|\|\|?|∨|\bor\b)/i, '|'], [/^(&&?|·|\.|\*|∧|\band\b)/i, '&'], [/^(~|!|¬|\bnot\b)/i, '!'], [/^['′’]/, "'"], [/^[([{]/, '('], [/^[)\]}]/, ')'],
]
/** Read an expression, written as in digital logic (A'B + C) or as in logic (p → q ∧ ¬r). */
export function parse(s: string): Ex {
  const toks: string[] = []
  for (let t = s.trim(); t; t = t.trimStart()) {
    const g = SIGNS.find(([r]) => r.test(t)), m = g ? t.match(g[0])! : t.match(/^([A-Za-z](?:_?\d+)?|[01])/)
    if (!m) throw new Oops(`“${t[0]}” doesn’t belong in an expression. Write it as in A'B + C, or p -> q.`)
    toks.push(g ? g[1] : `:${m[0].replace('_', '')}`); t = t.slice(m[0].length)
  }
  let i = 0
  const end = () => { throw new Oops('The expression isn’t finished yet.') }
  const atom = (): Ex => {
    const t = toks[i++]
    let e: Ex
    if (t === undefined) return end()
    if (t === '!') return { o: '!', a: atom() }
    if (t === '(') { e = iff(); if (toks[i++] !== ')') throw new Oops('A bracket is still open.') } else if (t[0] === ':') e = /[01]/.test(t[1]) ? { o: 'c', v: +t[1] } : { o: 'v', n: t.slice(1) }
    else throw new Oops('Something is missing before a sign.')
    while (toks[i] === "'") { i++; e = { o: '!', a: e } }
    return e
  }
  const and = (): Ex => { let a = atom(); for (;;) { const t = toks[i]; if (t === '&' || t === 'd') { i++; const b = atom(); a = { o: '&', a, b }; if (t === 'd') a = { o: '!', a } } else if (t !== undefined && (t[0] === ':' || t === '(' || t === '!')) a = { o: '&', a, b: atom(), close: true }; else return a } }
  const xor = (): Ex => { let a = and(); while (toks[i] === '^' || toks[i] === 'x') { const t = toks[i++]; a = { o: '^', a, b: and() }; if (t === 'x') a = { o: '!', a } } return a }
  const or = (): Ex => { let a = xor(); while (toks[i] === '|' || toks[i] === 'r') { const t = toks[i++]; a = { o: '|', a, b: xor() }; if (t === 'r') a = { o: '!', a } } return a }
  const then = (): Ex => { const a = or(); if (toks[i] === '>') { i++; return { o: '>', a, b: then() } } return a }
  const iff = (): Ex => { let a = then(); while (toks[i] === '=') { i++; a = { o: '=', a, b: then() } } return a }
  const e = iff()
  if (i < toks.length) throw new Oops(toks[i] === ')' ? 'There is a bracket too many.' : 'Something is missing between two parts.')
  return e
}
export const value = (e: Ex, at: Record<string, number>): number =>
  e.o === 'v' ? at[e.n] ?? 0 : e.o === 'c' ? e.v : e.o === '!' ? 1 - value(e.a, at) : e.o === '&' ? value(e.a, at) & value(e.b, at) : e.o === '|' ? value(e.a, at) | value(e.b, at) : e.o === '^' ? value(e.a, at) ^ value(e.b, at) : e.o === '>' ? (1 - value(e.a, at)) | value(e.b, at) : value(e.a, at) === value(e.b, at) ? 1 : 0
export function varsOf(e: Ex, out: string[] = []): string[] { if (e.o === 'v') { if (!out.includes(e.n)) out.push(e.n) } else if (e.o !== 'c') { varsOf(e.a, out); if ('b' in e) varsOf(e.b, out) } return out }
/** Its value for each row, the first variable changing slowest. */
export const table = (e: Ex, vars: string[]) => upTo(2 ** vars.length).map(r => value(e, Object.fromEntries(vars.map((v, i) => [v, (r >> (vars.length - 1 - i)) & 1]))))
/** Written out again with proper signs. */
export function say(e: Ex, logic = false, up = 0): string {
  // ⊙ binds like ⊕, but ↔ binds least of all.
  const rank = { '=': logic ? 1 : 4, '>': 2, '|': 3, '^': 4, '&': 5 }
  if (e.o === 'v') return e.n
  if (e.o === 'c') return String(e.v)
  if (e.o === '!') return logic ? `¬${say(e.a, true, 6)}` : e.a.o === 'v' || e.a.o === 'c' ? `${say(e.a)}′` : `(${say(e.a)})′`
  const r = rank[e.o], sign = logic ? { '=': ' ↔ ', '>': ' → ', '|': ' ∨ ', '^': ' ⊕ ', '&': ' ∧ ' }[e.o] : { '=': ' ⊙ ', '>': ' → ', '|': ' + ', '^': ' ⊕ ', '&': '' }[e.o], right = e.o === '>', t = `${say(e.a, logic, r + (right ? 0.1 : 0))}${sign}${say(e.b, logic, r + (right ? 0 : 0.1))}`
  return r < up ? `(${t})` : t
}

/** A product term: the variables under `gone` don't matter, and the others are as in `v`. */
export interface Term { v: number; gone: number; /** The minterms it covers. */ of: number[] }
export const same = (a: Term, b: Term) => a.v === b.v && a.gone === b.gone
const ones = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c }
/** Quine and McCluskey's method. Every column of the work is kept, for showing it. */
export function primes(on: number[], dc: number[], vars: number): { primes: Term[]; columns: { terms: Term[]; merged: Set<Term> }[] } {
  let now: Term[] = [...new Set([...on, ...dc])].sort((a, b) => ones(a) - ones(b) || a - b).map(m => ({ v: m, gone: 0, of: [m] }))
  const out: Term[] = [], columns: { terms: Term[]; merged: Set<Term> }[] = []
  while (now.length) {
    const merged = new Set<Term>(), next: Term[] = []
    for (let i = 0; i < now.length; i++) for (let j = i + 1; j < now.length; j++) {
      const a = now[i], b = now[j], x = a.v ^ b.v
      if (a.gone !== b.gone || ones(x) !== 1) continue
      merged.add(a); merged.add(b)
      const t = { v: a.v & b.v, gone: a.gone | x, of: [...a.of, ...b.of].sort((p, q) => p - q) }
      if (!next.some(q => same(q, t))) next.push(t)
    }
    columns.push({ terms: now, merged }); out.push(...now.filter(t => !merged.has(t)))
    now = next.sort((a, b) => ones(a.v) - ones(b.v) || a.of[0] - b.of[0])
  }
  // Those that cover only don't-cares are of no use.
  return { primes: out.filter(t => t.of.some(m => on.includes(m))), columns: columns.filter((_, i) => i < vars + 1) }
}
/** Every smallest choice of prime implicants: fewest terms first, then fewest letters. */
export function covers(list: Term[], on: number[], vars: number): { best: Term[][]; must: Term[] } {
  const must = list.filter(p => on.some(m => p.of.includes(m) && list.every(q => q === p || !q.of.includes(m)))), left = on.filter(m => !must.some(p => p.of.includes(m))), rest = list.filter(p => !must.includes(p) && p.of.some(m => left.includes(m)))
  let best: Term[][] = [], size = Infinity
  const cost = (c: Term[]) => c.reduce((a, t) => a + 1000 + vars - ones(t.gone), 0)
  const go = (todo: number[], have: Term[]) => {
    if (have.length * 1000 > size) return
    if (!todo.length) { const c = cost(have), key = (l: Term[]) => l.map(t => rest.indexOf(t)).sort((a, b) => a - b).join(); if (c < size) { size = c; best = [have] } else if (c === size && !best.some(b => key(b) === key(have))) best.push(have); return }
    // Take the one that fewest can cover, so that little has to be tried.
    const m = todo.reduce((a, b) => (rest.filter(p => p.of.includes(b)).length < rest.filter(p => p.of.includes(a)).length ? b : a))
    for (const p of rest) if (p.of.includes(m)) go(todo.filter(x => !p.of.includes(x)), [...have, p])
  }
  go(left, [])
  return { best: best.slice(0, 24).map(b => [...must, ...b]), must }
}
/** A term in letters, as a product, or as a sum for the zeros of a function. */
export function termOf(t: Term, vars: string[], sum = false): string {
  const l = vars.flatMap((v, i) => { const bit = 1 << (vars.length - 1 - i); return t.gone & bit ? [] : [((t.v & bit) !== 0) !== sum ? v : `${v}′`] })
  return l.length ? (sum ? (l.length > 1 ? `(${l.join(' + ')})` : l[0]) : l.join('')) : sum ? '0' : '1'
}
export const formOf = (c: Term[], vars: string[], sum = false) => (c.length ? c.map(t => termOf(t, vars, sum)).join(sum ? '' : ' + ') : sum ? '1' : '0')
/** Minterms as typed, checked against how many there are. */
export function mintermsIn(s: string, vars: number): number[] {
  const l = [...new Set((s.match(/\d+/g) ?? []).map(Number))].sort((a, b) => a - b), most = 2 ** vars - 1
  if (l.some(m => m > most)) throw new Oops(`With ${vars} variables the numbers run from 0 to ${most}.`)
  return l
}
