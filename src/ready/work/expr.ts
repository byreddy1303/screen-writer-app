// Formulas as people write them: x^2 - 2x, n log n, sin 2x, e^(-x).
import { Oops } from '../scene'

export type Fx = { o: 'n'; v: number } | { o: 'x'; s: string } | { o: '+' | '-' | '*' | '/' | '^'; a: Fx; b: Fx } | { o: '~' | '!'; a: Fx } | { o: 'f'; f: string; a: Fx; b?: Fx }
const FN: Record<string, (x: number, y: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, cot: x => 1 / Math.tan(x), sec: x => 1 / Math.cos(x), cosec: x => 1 / Math.sin(x), asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  exp: Math.exp, ln: Math.log, log: Math.log, lg: Math.log2, log2: Math.log2, log10: Math.log10, sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, sgn: Math.sign, max: Math.max, min: Math.min, relu: x => Math.max(0, x), sigmoid: x => 1 / (1 + Math.exp(-x)),
}
const gamma = (x: number): number => (x < 0.5 ? Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x)) : Math.exp(lnGamma(x)))
/** ln Γ(x), by Lanczos. */
export function lnGamma(x: number): number { const c = [676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7]; x -= 1; let a = 0.9999999999998099; c.forEach((v, i) => { a += v / (x + i + 1) }); const t = x + 7.5; return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a) }

export function formula(s: string, vars: string[] = ['x']): Fx {
  const src = s.replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/π/g, ' pi ').replace(/√/g, ' sqrt ').replace(/∞/g, ' Infinity ').replace(/[⁰¹²³⁴-⁹]+/g, m => `^${[...m].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join('')}`).replace(/\*\*/g, '^')
  const toks = src.match(/\d*\.?\d+|[A-Za-z]+\d*|[-+*/^()!,|[\]{}]/g) ?? [], out: string[] = []
  if (toks.join('') !== src.replace(/\s+/g, '')) throw new Oops('Something in the formula can’t be read.')
  // A run of letters that isn't a known name is several variables side by side, as in xy.
  for (const t of toks) { if (!/^[A-Za-z]/.test(t) || vars.includes(t) || t in FN || /^(pi|e|Infinity)$/.test(t)) out.push(t); else { let r = t; while (r) { const k = [...Object.keys(FN), 'pi', 'e', ...vars].filter(n => r.startsWith(n)).sort((a, b) => b.length - a.length)[0] ?? r.match(/^\d+/)?.[0]; if (!k) throw new Oops(`“${r}” isn’t known here. Use ${vars.join(' and ')}.`); out.push(k); r = r.slice(k.length) } } }
  let i = 0
  const shut: Record<string, string> = { '(': ')', '[': ']', '{': '}' }, starts = (t: string | undefined) => t !== undefined && /^([\d.A-Za-z([{])/.test(t)
  const add = (): Fx => { let a = mul(); while (out[i] === '+' || out[i] === '-') { const o = out[i++] as '+'; a = { o, a, b: mul() } } return a }
  const mul = (): Fx => { let a = sign(); for (;;) { if (out[i] === '*' || out[i] === '/') { const o = out[i++] as '*'; a = { o, a, b: sign() } } else if (starts(out[i])) a = { o: '*', a, b: power() }; else return a } }
  const sign = (): Fx => { if (out[i] === '-') { i++; return { o: '~', a: sign() } } if (out[i] === '+') { i++; return sign() } return power() }
  const power = (): Fx => { let a = atom(); while (out[i] === '!') { i++; a = { o: '!', a } } if (out[i] === '^') { i++; return { o: '^', a, b: sign() } } return a }
  const inside = (open: string) => { const e = add(); if (out[i] === ',') { i++; const b = add(); if (out[i++] !== shut[open]) throw new Oops('A bracket is still open.'); return [e, b] } if (out[i++] !== shut[open]) throw new Oops('A bracket is still open.'); return [e] }
  const atom = (): Fx => {
    const t = out[i++]
    if (t === undefined) throw new Oops('The formula isn’t finished yet.')
    if (shut[t]) return inside(t)[0]
    if (t === '|') { const e = add(); if (out[i++] !== '|') throw new Oops('One | is missing.'); return { o: 'f', f: 'abs', a: e } }
    if (/^[\d.]/.test(t)) return { o: 'n', v: Number(t) }
    if (vars.includes(t)) return { o: 'x', s: t }
    if (t === 'pi') return { o: 'n', v: Math.PI }
    if (t === 'e') return { o: 'n', v: Math.E }
    if (t === 'Infinity') return { o: 'n', v: Infinity }
    if (t in FN) {
      // sin^2 x squares the sine. Without brackets, what it is taken of goes on until the next sign or function.
      let up: Fx | null = null
      if (out[i] === '^') { i++; up = atom() }
      let a: Fx, b: Fx | undefined
      if (out[i] && shut[out[i]]) [a, b] = inside(out[i++]); else { if (out[i] === '-') { i++; a = { o: '~', a: power() } } else a = power(); while (starts(out[i]) && !(out[i] in FN)) a = { o: '*', a, b: power() } }
      const f: Fx = { o: 'f', f: t, a, ...(b && { b }) }
      return up ? { o: '^', a: f, b: up } : f
    }
    throw new Oops('Something is missing before a sign.')
  }
  const e = add(); if (i < out.length) throw new Oops('There is something left over at the end.'); return e
}
export function at(e: Fx, env: Record<string, number>): number {
  switch (e.o) {
    case 'n': return e.v
    case 'x': return env[e.s]
    case '~': return -at(e.a, env)
    case '!': { const x = at(e.a, env); return gamma(x + 1) }
    case 'f': return FN[e.f](at(e.a, env), e.b ? at(e.b, env) : NaN)
    default: { const a = at(e.a, env), b = at(e.b, env); return e.o === '+' ? a + b : e.o === '-' ? a - b : e.o === '*' ? a * b : e.o === '/' ? a / b : a < 0 && !Number.isInteger(b) && Math.abs((1 / b) % 2) === 1 ? -((-a) ** b) : a ** b }
  }
}
export const fn = (s: string, v = 'x') => { const e = formula(s, [v]); return (x: number) => at(e, { [v]: x }) }

/** The natural logarithm of its size at n, where that itself would be far too large to hold. */
export function lnAt(e: Fx, n: number): number {
  switch (e.o) {
    case 'n': return Math.log(e.v)
    case 'x': return Math.log(n)
    case '~': return lnAt(e.a, n)
    case '!': { const x = Math.exp(lnAt(e.a, n)); return x < 1e300 ? lnGamma(x + 1) : Infinity }
    case 'f': { const l = lnAt(e.a, n); return e.f === 'sqrt' ? l / 2 : e.f === 'cbrt' ? l / 3 : e.f === 'exp' ? Math.exp(l) : /^(ln|log|lg|log2|log10)$/.test(e.f) ? Math.log(l / (e.f === 'log10' ? Math.LN10 : e.f === 'ln' ? 1 : Math.LN2)) : l }
    default: { const a = lnAt(e.a, n), b = lnAt(e.b, n), hi = Math.max(a, b), lo = Math.min(a, b); return e.o === '+' ? hi + Math.log1p(Math.exp(lo - hi)) : e.o === '-' ? (a > b ? a + Math.log1p(-Math.exp(b - a)) : -Infinity) : e.o === '*' ? a + b : e.o === '/' ? a - b : (e.b.o === '~' ? -1 : 1) * Math.exp(b) * a }
  }
}
/** Which grows faster: 1, -1, or 0 where they differ by no more than a fixed factor. */
export function grows(a: Fx, b: Fx): number {
  const d = [2 ** 40, 2 ** 160, 2 ** 640].map(n => lnAt(a, n) - lnAt(b, n))
  if (d.every(x => Number.isNaN(x))) return 0
  const last = d[2], step = d[2] - d[1]
  if (Math.abs(step) < 0.02) return 0
  return step > 0 || last === Infinity ? 1 : -1
}
