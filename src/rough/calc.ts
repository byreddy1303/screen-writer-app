/**
 * A calculator worked one key at a time, the way the on-screen one in GATE is:
 * the number first, then the function. 30 then sin is sin 30. The usual order
 * of operations holds, so 2 + 3 × 4 is 14.
 */
export type Op = '+' | '−' | '×' | '÷' | 'mod' | '^' | 'root' | 'logy'
/** A finished number, and how it is written in the sum. */
interface Part { v: number; t: string }
type Token = Part | Op | '('

const RANK: Record<Op, number> = { '+': 1, '−': 1, '×': 2, '÷': 2, mod: 2, '^': 3, root: 3, logy: 3 }
const SIGN: Record<Op, string> = { '+': ' + ', '−': ' − ', '×': ' × ', '÷': ' ÷ ', mod: ' mod ', '^': ' ^ ', root: ' ^ 1/', logy: ' log base ' }
const isOp = (t: Token | undefined): t is Op => typeof t === 'string' && t !== '('

const stop = (why: string): never => { throw new Error(why) }
/** Take out the dust that binary arithmetic leaves in the last digits. */
const clean = (v: number) => (Number.isNaN(v) ? stop('No real answer') : !Number.isFinite(v) ? stop('Too big') : Number.isInteger(v) ? v : Number(v.toPrecision(14)))

function root(a: number, n: number): number {
  if (!n) stop('There is no 0th root')
  if (a < 0 && Math.abs(n % 2) !== 1) stop('No real answer')
  const r = Math.sign(a) * Math.abs(a) ** (1 / n), whole = Math.round(r)
  return whole ** n === a ? whole : r
}
function work(a: number, op: Op, b: number): number {
  switch (op) {
    case '+': return a + b
    case '−': return a - b
    case '×': return a * b
    case '÷': return b ? a / b : stop('Can’t divide by 0')
    case 'mod': return b ? a - b * Math.floor(a / b) : stop('Can’t divide by 0')
    case '^': return !a && b < 0 ? stop('Can’t divide by 0') : a ** b
    case 'root': return root(a, b)
    case 'logy': return a <= 0 || b <= 0 || b === 1 ? stop('No real answer') : Math.log(a) / Math.log(b)
  }
}
/** Work out a run of numbers and signs. */
function total(list: (Part | Op)[]): number {
  const v: number[] = [], o: Op[] = []
  const step = () => { const b = v.pop()!, a = v.pop()!; v.push(clean(work(a, o.pop()!, b))) }
  for (const t of list) {
    if (typeof t !== 'string') { v.push(t.v); continue }
    // Powers go from the right: 2 ^ 3 ^ 2 is 2 ^ 9.
    while (o.length && (RANK[o[o.length - 1]] > RANK[t] || (RANK[o[o.length - 1]] === RANK[t] && RANK[t] < 3))) step()
    o.push(t)
  }
  while (o.length) step()
  return v[0]
}

const QUARTERS = [0, 1, 0, -1]
const sin = (v: number, deg: boolean) => {
  if (!deg) { const r = Math.sin(v); return Math.abs(r) < 1e-14 ? 0 : r }
  const m = ((v % 360) + 360) % 360
  return m % 90 ? Math.sin((m * Math.PI) / 180) : QUARTERS[m / 90]
}
const cos = (v: number, deg: boolean) => { if (deg) return sin(v + 90, true); const r = Math.cos(v); return Math.abs(r) < 1e-14 ? 0 : r }
const within1 = (v: number) => (Math.abs(v) > 1 ? stop('That needs a number from −1 to 1') : v)
const positive = (v: number) => (v > 0 ? v : stop('That needs a number above 0'))
const back = (r: number, deg: boolean) => (deg ? (r * 180) / Math.PI : r)
function factorial(v: number): number {
  if (v < 0 || !Number.isInteger(v)) stop('n! needs a whole number')
  if (v > 170) stop('Too big')
  let r = 1
  for (let i = 2; i <= v; i++) r *= i
  return r
}

const named = (n: string) => (x: string) => `${n}(${x})`
/** Something raised above the line needs no brackets when it follows a plain number. */
const after = (s: string) => (x: string) => (/^[\d.π e]+$/.test(x) ? `${x}${s}` : `(${x})${s}`)
const FN: Record<string, { f(v: number, deg: boolean): number; t(x: string): string }> = {
  sin: { f: sin, t: named('sin') }, cos: { f: cos, t: named('cos') },
  tan: { f: (v, d) => { const c = cos(v, d); return c ? sin(v, d) / c : stop('tan has no value there') }, t: named('tan') },
  asin: { f: (v, d) => back(Math.asin(within1(v)), d), t: named('sin⁻¹') }, acos: { f: (v, d) => back(Math.acos(within1(v)), d), t: named('cos⁻¹') }, atan: { f: (v, d) => back(Math.atan(v), d), t: named('tan⁻¹') },
  sinh: { f: Math.sinh, t: named('sinh') }, cosh: { f: Math.cosh, t: named('cosh') }, tanh: { f: Math.tanh, t: named('tanh') },
  asinh: { f: Math.asinh, t: named('sinh⁻¹') }, acosh: { f: v => (v < 1 ? stop('That needs 1 or more') : Math.acosh(v)), t: named('cosh⁻¹') }, atanh: { f: v => (Math.abs(v) >= 1 ? stop('That needs a number between −1 and 1') : Math.atanh(v)), t: named('tanh⁻¹') },
  log: { f: v => Math.log10(positive(v)), t: named('log') }, ln: { f: v => Math.log(positive(v)), t: named('ln') }, log2: { f: v => Math.log2(positive(v)), t: named('log₂') },
  exp: { f: v => Math.exp(v), t: x => `e^(${x})` }, ten: { f: v => 10 ** v, t: x => `10^(${x})` },
  sq: { f: v => v * v, t: after('²') }, cube: { f: v => v ** 3, t: after('³') },
  sqrt: { f: v => (v < 0 ? stop('No real answer') : Math.sqrt(v)), t: named('√') }, cbrt: { f: Math.cbrt, t: named('³√') },
  inv: { f: v => (v ? 1 / v : stop('Can’t divide by 0')), t: x => `1/(${x})` }, abs: { f: Math.abs, t: x => `|${x}|` },
  fact: { f: factorial, t: after('!') }, pct: { f: v => v / 100, t: after('%') },
}

/** A number as it is shown: up to 12 figures, and powers of ten only when it would run off the end. */
export function format(v: number): string {
  const a = Math.abs(v)
  const s = !a ? '0' : a >= 1e15 || a < 1e-7 ? Number(v.toPrecision(11)).toExponential().replace('e+', 'e') : Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)))
  return s.replace(/-/g, '−')
}
const typing = (t: string) => t.replace(/-/g, '−')
/** Take off brackets that go round the whole of it, before a function puts its own there. */
function bare(t: string): string {
  if (t[0] !== '(' || t[t.length - 1] !== ')') return t
  let deep = 0
  for (let i = 0; i < t.length; i++) { deep += t[i] === '(' ? 1 : t[i] === ')' ? -1 : 0; if (!deep && i < t.length - 1) return t }
  return t.slice(1, -1)
}
const say = (list: Token[]) => list.map(t => (t === '(' ? '(' : isOp(t) ? SIGN[t] : t.t)).join('')

export class Calc {
  deg = true
  memory: number | null = null
  /** Why the last sum had no answer. */
  error = ''
  private list: Token[] = []
  /** The number being typed, as text, so that "1.50" and "2e" can be seen on the way. */
  private typed: string | null = null
  /** A number that wasn't typed: a constant, the answer of a function, or a bracket just closed. */
  private hand: Part | null = null
  private last = 0
  /** The sum that `last` is the answer to, until something new is begun. */
  private said: string | null = null

  /** The sum so far, and the number under it. */
  get top() { return this.said !== null ? `${this.said} =` : say(this.list) + (this.hand ? this.hand.t : this.typed !== null && this.list.length ? typing(this.typed) : '') }
  get main() { return this.error || (this.typed !== null ? typing(this.typed) : format(this.hand ? this.hand.v : this.last)) }
  get value() { return this.held()?.v ?? this.last }
  /** What to write on the sheet: the whole sum if it is finished, or else just the number. */
  get line() { return this.error ? '' : this.said !== null ? `${this.said} = ${this.main}` : this.top && this.hand ? `${this.top} = ${this.main}` : this.main }

  press(k: string): void {
    if (this.error) this.clear()
    try { this.key(k) } catch (e) { this.clear(); this.error = (e as Error).message }
  }

  private clear() { this.list = []; this.typed = null; this.hand = null; this.last = 0; this.said = null; this.error = '' }
  /** The number in hand, however it got there. */
  private held(): Part | null {
    if (this.hand) return this.hand
    if (this.typed === null) return this.said !== null ? { v: this.last, t: this.last < 0 ? `(${format(this.last)})` : format(this.last) } : null
    const v = Number(this.typed.replace(/e-?$/, '')) || 0, t = typing(this.typed.replace(/\.?e-?$/, '').replace(/\.$/, ''))
    return { v, t: this.typed[0] === '-' ? `(${t})` : t }
  }
  /** Something new follows an answer. */
  private begin() { if (this.said !== null) { this.said = null; this.list = [] } }
  private give(p: Part) { this.begin(); this.hand = p; this.typed = null; this.last = p.v }

  private key(k: string) {
    if (/^[\d.]$/.test(k)) {
      if (this.said !== null) this.clear()
      let t = this.hand ? '' : this.typed ?? ''
      this.hand = null
      if (k === '.') { if (/[.e]/.test(t)) return; t = (t && t !== '-' ? t : t + '0') + '.' }
      else if (t.replace(/e.*|\D/g, '').length >= 16 && !t.includes('e')) return
      else if (/e-?\d{3}$/.test(t)) return
      else t = t === '0' || t === '-0' ? t.slice(0, -1) + k : t + k
      this.typed = t
      return
    }
    if (k in FN) {
      const p = this.held() ?? (this.list.length ? null : { v: 0, t: '0' })
      if (p) this.give({ v: clean(FN[k].f(p.v, this.deg)), t: FN[k].t(bare(p.t)) })
      return
    }
    if (k in RANK) return this.sign(k as Op)
    switch (k) {
      case 'C': return this.clear()
      case 'back':
        if (this.typed === null || this.typed.replace('-', '').length < 2) { if (this.said !== null) this.clear(); this.hand = null; this.typed = null; this.last = 0 } else this.typed = this.typed.slice(0, -1)
        return
      case 'neg': {
        if (this.typed !== null && !this.hand) {
          const t = this.typed, at = t.indexOf('e')
          this.typed = at >= 0 ? (t[at + 1] === '-' ? t.slice(0, at + 1) + t.slice(at + 2) : `${t.slice(0, at + 1)}-${t.slice(at + 1)}`) : t[0] === '-' ? t.slice(1) : `-${t}`
          return
        }
        const p = this.held()
        if (p) this.give({ v: -p.v || 0, t: /^\(−/.test(p.t) ? bare(p.t).slice(1) : `(−${p.t})` })
        return
      }
      case 'Exp':
        if (this.said !== null) this.clear()
        if (this.hand) { this.sign('×'); this.typed = '1e' } else if (!this.typed?.includes('e')) this.typed = `${this.typed === null || this.typed === '-' ? `${this.typed ?? ''}1` : this.typed}e`
        return
      case 'π': case 'e': {
        const p = this.held()
        // 2 then π is 2 × π, and the line above says so.
        if (p && this.said === null && !(this.typed !== null && !p.v)) this.sign('×')
        return this.give({ v: k === 'π' ? Math.PI : Math.E, t: k })
      }
      case '(': {
        const p = this.said === null ? this.held() : null
        this.begin()
        if (p && !(this.typed !== null && !p.v)) this.list.push(p, '×')
        this.list.push('('); this.typed = null; this.hand = null; this.last = 0
        return
      }
      case ')': return this.shut()
      case '=': {
        if (this.said !== null) return
        while (this.list.includes('(')) this.shut()
        const all = this.settled(this.list as (Part | Op)[])
        if (!all.length) return
        const v = total(all)
        this.said = all.length === 1 && this.typed !== null ? this.held()!.t : say(all)
        this.list = []; this.typed = null; this.hand = null; this.last = v
        return
      }
      case 'MC': this.memory = null; return
      case 'MR': if (this.memory !== null) this.give({ v: this.memory, t: this.memory < 0 ? `(${format(this.memory)})` : format(this.memory) }); return
      case 'MS': this.memory = this.value; return
      case 'M+': this.memory = clean((this.memory ?? 0) + this.value); return
      case 'M-': this.memory = clean((this.memory ?? 0) - this.value); return
    }
  }

  /** The list with the number in hand added, and no sign left hanging at the end. */
  private settled(list: (Part | Op)[]): (Part | Op)[] {
    const p = this.held(), all = [...list]
    if (p) all.push(p)
    else while (isOp(all[all.length - 1])) all.pop()
    return all
  }
  private sign(o: Op) {
    const p = this.held()
    this.begin()
    if (p) this.list.push(p)
    else if (isOp(this.list[this.list.length - 1])) this.list.pop()
    else this.list.push({ v: 0, t: '0' })
    // Show how far the sum has got, as far as this sign allows it to be worked out.
    let from = this.list.lastIndexOf('(') + 1
    for (let i = from; i < this.list.length; i++) { const t = this.list[i]; if (isOp(t) && RANK[t] < RANK[o]) from = i + 1 }
    this.last = total(this.list.slice(from) as (Part | Op)[])
    this.list.push(o); this.typed = null; this.hand = null
  }
  private shut() {
    const at = this.list.lastIndexOf('(')
    if (at < 0) return
    const inner = this.settled(this.list.slice(at + 1) as (Part | Op)[])
    this.list.length = at; this.typed = null; this.hand = null
    if (inner.length) this.give({ v: total(inner), t: `(${say(inner)})` })
  }
}
