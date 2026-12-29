// Whether two formulas say the same, however each is written: 2^(h+1) − 1, 2·2^h − 1 and 2ʰ⁺¹ − 1 all do.

const fact = (n: number) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r }
const choose = (n: number, k: number) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1); return Math.round(r) }
/** Ways to split n things into k groups. */
const groups = (n: number, k: number): number => (n === k ? 1 : !k || k > n ? 0 : k * groups(n - 1, k) + groups(n - 1, k - 1))

type Law = (at: (name: string) => number) => number
const WORDS = ['log', 'lg', 'ln', 'min', 'max', 'sqrt'], RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ', FLAT = '0123456789+-=()abcdefghijklmnoprstuvwxyz'

/** As it would be typed on one line, in small letters. */
function line(s: string): string {
  let t = s.trim().replace(/[\^]\{([^{}]*)\}/g, '^($1)').replace(new RegExp(`[${RAISED}]+`, 'g'), m => `^(${[...m].map(c => FLAT[[...RAISED].indexOf(c)]).join('')})`).replace(/_\{?2\}?|₂/g, '').toLowerCase().replace(/[−–]/g, '-').replace(/[·×⋅]/g, '*').replace(/÷/g, '/').replace(/√/g, 'sqrt').replace(/⌈/g, '[').replace(/⌉/g, ']').replace(/⌊/g, '<').replace(/⌋/g, '>').replace(/\blog2\b/g, 'log').replace(/\s+/g, ' ')
  // How something grows is often written with a letter round it.
  const m = t.match(/^(?:o|θ|ω|theta|omega|big ?o)\s*\((.*)\)$/); if (m) t = m[1]
  return /^(constant|a constant)$/.test(t) ? '1' : t
}
/** Read a formula in single letters. Null when it is anything else, such as words. */
export function lawOf(s: string): Law | null {
  const t = line(s); let i = 0
  const skip = () => { while (t[i] === ' ') i++ }, see = (c: string) => { skip(); return t.startsWith(c, i) }, take = (c: string) => { if (!see(c)) throw 0; i += c.length }
  const two = (f: (a: number, b: number) => number): Law => { take('('); const a = sum(); take(','); const b = sum(); take(')'); return at => f(a(at), b(at)) }, whole = (x: number) => { if (!Number.isInteger(x) || x < 0 || x > 160) throw 0; return x }
  const atom = (): Law => {
    skip()
    const n = t.slice(i).match(/^\d*\.?\d+/); if (n) { i += n[0].length; const x = Number(n[0]); return () => x }
    for (const [a, b, f] of [['(', ')', (x: number) => x], ['[', ']', Math.ceil], ['<', '>', Math.floor]] as const) if (t[i] === a) { i++; const x = sum(); take(b); return at => f(Math.round(x(at) * 1e9) / 1e9) }
    const w = WORDS.find(x => t.startsWith(x, i))
    if (w) { i += w.length; if (w === 'min' || w === 'max') return two(Math[w]); let up: Law | null = null; if (see('^')) { i++; up = atom() } const x = post(), f = w === 'sqrt' ? Math.sqrt : Math.log2; return at => f(x(at)) ** (up ? up(at) : 1) }
    const c = t[i]; if (!c || !/[a-z]/.test(c)) throw 0
    i++
    if ((c === 'c' || c === 's') && see('(')) { const was = i; try { return two(c === 'c' ? (a, b) => choose(whole(a), whole(b)) : (a, b) => groups(Math.min(25, whole(a)), Math.min(25, whole(b)))) } catch { i = was } }
    return at => at(c)
  }
  const post = (): Law => { let x = atom(); while (see('!')) { i++; const y = x; x = at => fact(whole(y(at))) } return x }
  const power = (): Law => { const x = post(); if (!see('^')) return x; i++; const y = see('-') ? (i++, ((z: Law): Law => at => -z(at))(power())) : power(); return at => x(at) ** y(at) }
  const product = (): Law => {
    let x = see('-') ? (i++, ((z: Law): Law => at => -z(at))(power())) : power()
    for (;;) { skip(); const c = t[i]; if (c === '*' || c === '/') { i++; const y = x, z = power(); x = c === '*' ? at => y(at) * z(at) : at => y(at) / z(at) } else if (c && /[a-z\d([<.]/.test(c)) { const y = x, z = power(); x = at => y(at) * z(at) } else return x }
  }
  const sum = (): Law => { let x = product(); for (;;) { skip(); const c = t[i]; if (c !== '+' && c !== '-') return x; i++; const y = x, z = product(); x = c === '+' ? at => y(at) + z(at) : at => y(at) - z(at) } }
  try { const x = sum(); skip(); return i === t.length ? x : null } catch { return null }
}
/** Tried with a few numbers for their letters. Null when either can't be read as a formula. */
export function sameLaw(a: string, b: string): boolean | null {
  const p = lawOf(a), q = lawOf(b); if (!p || !q) return null
  let tried = 0
  for (let r = 0; r < 6; r++) {
    const at = (c: string) => 4 + ((c.charCodeAt(0) * (r + 3) + r * r * 7) % 9)
    try { const x = p(at), y = q(at); if (Number.isNaN(x) && Number.isNaN(y)) continue; tried++; if (!(Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y)) || x === y)) return false } catch { continue }
  }
  return tried > 1 ? true : null
}
