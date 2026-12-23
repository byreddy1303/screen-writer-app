/**
 * Hearing a Telugu verse as long and short beats. A syllable is heavy if its
 * vowel is long, if a dot or a stopped consonant follows, or if the next one
 * begins with two consonants together in the same word. The marks are then
 * laid against the patterns that poets used.
 */
export interface Syl { s: string; heavy: boolean }
const LONG = 'ాీూేోైౌౄ', LONG_I = 'ఆఈఊఏఓఐఔ', CONS = /[క-హౘ-ౚ]/, INDEP = /[అ-ఔ]/
/** The syllables of one line, each heavy or light. */
export function scan(line: string): Syl[] {
  const out: (Syl & { word: number; pair: boolean })[] = []; let word = 0
  const cs = [...line.replace(/[’'“”"।॥.,!?;:()\-–—]/g, ' ')]
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i]; if (/\s/.test(c)) { if (cs[i - 1] && !/\s/.test(cs[i - 1])) word++; continue }
    if (INDEP.test(c)) { out.push({ s: c, heavy: LONG_I.includes(c), word, pair: false }); continue }
    if (CONS.test(c)) {
      let s = c, pair = false; while (cs[i + 1] === '్' && cs[i + 2] && CONS.test(cs[i + 2])) { s += cs[i + 1] + cs[i + 2]; i += 2; pair = true }
      if (cs[i + 1] === '్') { i++; const last = out[out.length - 1]; if (last) { last.s += s + '్'; last.heavy = true } if (cs[i + 1] === '\u200c') i++; continue }
      out.push({ s, heavy: false, word, pair }); continue
    }
    const last = out[out.length - 1]; if (!last) continue
    if (c === 'ం' || c === 'ః') { last.s += c; last.heavy = true } else if (/[ా-ౌౕౖ]/.test(c)) { last.s += c; if (LONG.includes(c)) last.heavy = true } else if (c === 'ఁ') last.s += c
  }
  out.forEach((a, i) => { const n = out[i + 1]; if (n?.pair && n.word === a.word) a.heavy = true })
  return out.map(({ s, heavy }) => ({ s, heavy }))
}
type Feet = [string, string][]
const SUN: Feet = [['న', 'III'], ['హ', 'UI']], INDRA: Feet = [['నగ', 'IIIU'], ['సల', 'IIUI'], ['నల', 'IIII'], ['భ', 'UII'], ['ర', 'UIU'], ['త', 'UUI']], FOUR: Feet = [['గగ', 'UU'], ['భ', 'UII'], ['జ', 'IUI'], ['స', 'IIU'], ['నల', 'IIII']]
const G: Record<string, string> = { మ: 'UUU', య: 'IUU', ర: 'UIU', స: 'IIU', త: 'UUI', జ: 'IUI', భ: 'UII', న: 'III', వ: 'IU', గ: 'U' }
const FIXED: [string, string, string[]][] = [['ఉత్పలమాల', 'Utpalamala', ['భ', 'ర', 'న', 'భ', 'భ', 'ర', 'వ']], ['చంపకమాల', 'Champakamala', ['న', 'జ', 'భ', 'జ', 'జ', 'జ', 'ర']], ['శార్దూలము', 'Sardulam', ['మ', 'స', 'జ', 'స', 'త', 'త', 'గ']], ['మత్తేభము', 'Mattebham', ['స', 'భ', 'ర', 'న', 'మ', 'య', 'వ']]]
/** Lay a row of feet along the marks. Each place may take any foot of its kind. */
function lay(marks: string, kinds: Feet[]): [string, number][] | null {
  if (!kinds.length) return marks ? null : []
  for (const [n, p] of kinds[0]) if (marks.startsWith(p)) { const rest = lay(marks.slice(p.length), kinds.slice(1)); if (rest) return [[n, p.length], ...rest] }
  return null
}
export interface Fit { te: string; en: string; feet: [string, number][][] }
export function fit(lines: Syl[][]): Fit | null {
  const m = lines.map(l => l.map(s => (s.heavy ? 'U' : 'I')).join('')); if (!m.length || m.some(x => !x)) return null
  // The last syllable of a line may be counted as long.
  const end = (s: string) => s.slice(0, -1) + 'U'
  for (const [te, en, g] of FIXED) { const want = g.map(k => G[k]).join(''); if (m.every(x => x === want || end(x) === want)) return { te, en, feet: m.map(() => g.map(k => [k, G[k].length] as [string, number])) } }
  const each = (f: (i: number) => Feet[]) => { const r = m.map((x, i) => lay(x, f(i))); return r.every(Boolean) ? (r as [string, number][][]) : null }
  const av = each(i => (i % 2 ? [SUN, SUN, SUN, SUN, SUN] : [SUN, SUN, SUN, INDRA, INDRA])); if (av) return { te: 'ఆటవెలది', en: 'Ataveladi', feet: av }
  const tg = each(() => [SUN, INDRA, INDRA, SUN, SUN]); if (tg) return { te: 'తేటగీతి', en: 'Tetagiti', feet: tg }
  if (m.length % 2 === 0) { const kd = m.map((x, i) => lay(i % 2 ? end(x) : x, Array(i % 2 ? 5 : 3).fill(FOUR)) ?? lay(x, Array(i % 2 ? 5 : 3).fill(FOUR))); if (kd.every(Boolean)) return { te: 'కందము', en: 'Kandam', feet: kd as [string, number][][] } }
  return null
}
