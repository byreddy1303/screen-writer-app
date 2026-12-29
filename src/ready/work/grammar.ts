// Grammars: FIRST and FOLLOW, LL and LR tables, parse trees, CYK and the normal form.
import { Oops } from '../scene'
import { upTo } from '../read'
import { EPS } from './machines'

export interface Prod { a: string; b: string[] }
export interface Gram { prods: Prod[]; start: string; vars: string[]; terms: string[] }
export const END = '$'
const NONE = /^(ε|λ|eps|epsilon)$/i
/** Rules such as S -> a S b | ε. Without spaces every letter stands for itself, except id and num. */
export function grammarIn(text: string): Gram {
  const src = text.replace(/\r/g, ''), marks = [...src.matchAll(/([^\s|,;→]+?)\s*(?:->|→|::=)/g)], heads: string[] = [], rows: [string, string][] = []
  if (!marks.length) throw new Oops('Type the rules, such as S -> a S b | ε.')
  marks.forEach((m, i) => { const to = marks[i + 1]?.index ?? src.length; if (!heads.includes(m[1])) heads.push(m[1]); rows.push([m[1], src.slice(m.index! + m[0].length, to).replace(/\s*$/, '').replace(i + 1 < marks.length && !/\n\s*$/.test(src.slice(m.index!, to)) ? /[,;]$/ : /$^/, '')]) })
  const alts = rows.flatMap(([a, r]) => r.replace(/\n\s*(?=\|)/g, ' ').replace(/\n/g, ' ').split('|').map(b => [a, b.trim()] as const)), spaced = alts.some(([, b]) => /\S\s+\S/.test(b)), long = [...heads].sort((x, y) => y.length - x.length), whole = !alts.some(([, b]) => /i(?!d)|(?<!i)d/.test(b.replace(/num/g, '')))
  const cut = (s: string): string[] => {
    const out: string[] = []
    for (let i = 0; i < s.length;) {
      if (/\s/.test(s[i])) { i++; continue }
      const rest = s.slice(i), h = long.find(x => rest.startsWith(x) && rest[x.length] !== "'"), w = h ?? rest.match(spaced ? /^(?:§\d+|[a-z][\w]*|\d+|:=|==|<=|>=|!=|&&|\+\+|--|\*\*|[A-Z][\w]*'*)/ : /^(?:num|[A-Z]'+)/)?.[0] ?? (!spaced && whole && rest.startsWith('id') ? 'id' : rest[0])
      out.push(w); i += w.length
    }
    return out.filter(x => !NONE.test(x))
  }
  const prods = alts.map(([a, b]) => ({ a, b: NONE.test(b) ? [] : cut(b) })), odd = prods.flatMap(p => p.b).find(x => /^[A-Z]'*$/.test(x) && !heads.includes(x))
  if (odd) throw new Oops(`${odd} has no rule of its own.`)
  if (prods.length > 40) throw new Oops('Up to 40 rules fit.')
  return gram(prods, heads[0])
}
export function gram(prods: Prod[], start: string): Gram { const vars = [...new Set([start, ...prods.map(p => p.a)])]; return { prods, start, vars, terms: [...new Set(prods.flatMap(p => p.b))].filter(x => !vars.includes(x)) } }
export const sayRight = (b: string[]) => (b.length ? (b.every(x => x.length === 1 || /^[A-Z]'+$/.test(x)) ? b.join(b.some(x => x.length > 1) ? ' ' : '') : b.join(' ')) : EPS)
export const sayProd = (p: Prod) => `${p.a} → ${sayRight(p.b)}`
/** The rules again, one line for each head. */
export const sayAll = (g: Gram) => g.vars.map(a => ({ a, s: `${a} → ${g.prods.filter(p => p.a === a).map(p => sayRight(p.b)).join(' | ')}` })).filter(x => g.prods.some(p => p.a === x.a)).map(x => x.s)

/* ---------- FIRST and FOLLOW ---------- */

export interface Sets { first: Map<string, Set<string>>; follow: Map<string, Set<string>>; of(b: string[]): Set<string> }
export function setsOf(g: Gram): Sets {
  const first = new Map(g.vars.map(a => [a, new Set<string>()])), follow = new Map(g.vars.map(a => [a, new Set<string>()]))
  const of = (b: string[]) => { const out = new Set<string>(); for (const x of b) { const f = first.get(x); if (!f) { out.add(x); return out } for (const t of f) if (t !== EPS) out.add(t); if (!f.has(EPS)) return out } out.add(EPS); return out }
  for (let more = true; more;) { more = false; for (const p of g.prods) { const f = first.get(p.a)!; for (const t of of(p.b)) if (!f.has(t)) { f.add(t); more = true } } }
  follow.get(g.start)!.add(END)
  for (let more = true; more;) { more = false; for (const p of g.prods) p.b.forEach((x, i) => { const f = follow.get(x); if (!f) return; const r = of(p.b.slice(i + 1)); for (const t of r.has(EPS) ? [...[...r].filter(y => y !== EPS), ...follow.get(p.a)!] : r) if (!f.has(t)) { f.add(t); more = true } }) }
  return { first, follow, of }
}
/** The terminals in the order they turn up, with ε or $ last. */
export const listed = (g: Gram, s: Set<string>) => [...g.terms.filter(t => s.has(t)), ...[EPS, END].filter(t => s.has(t))]
/** Which rules stand in each place of the LL(1) table. */
export function ll1(g: Gram): { at(a: string, t: string): number[]; ok: boolean } {
  const S = setsOf(g), m = new Map<string, number[]>()
  g.prods.forEach((p, i) => { const f = S.of(p.b), put = (t: string) => { const k = `${p.a} ${t}`; m.set(k, [...(m.get(k) ?? []), i]) }; for (const t of f) if (t !== EPS) put(t); if (f.has(EPS)) for (const t of S.follow.get(p.a)!) put(t) })
  return { at: (a, t) => m.get(`${a} ${t}`) ?? [], ok: [...m.values()].every(l => l.length < 2) }
}
export interface Move { stack: string; rest: string; act: string }
export function llRun(g: Gram, w: string[]): { rows: Move[]; ok: boolean } {
  const T = ll1(g), st = [END, g.start], rows: Move[] = [], q = [...w, END]
  for (let i = 0, k = 0; k < 200; k++) {
    const top = st[st.length - 1], now = { stack: st.join(' '), rest: q.slice(i).join(' ') }
    if (top === END && q[i] === END) { rows.push({ ...now, act: 'accept' }); return { rows, ok: true } }
    if (top === q[i]) { rows.push({ ...now, act: `match ${top}` }); st.pop(); i++; continue }
    const r = g.vars.includes(top) ? T.at(top, q[i]) : []; if (r.length !== 1) { rows.push({ ...now, act: r.length ? 'two rules fit' : 'error' }); return { rows, ok: false } }
    rows.push({ ...now, act: sayProd(g.prods[r[0]]) }); st.pop(); st.push(...[...g.prods[r[0]].b].reverse())
  }
  return { rows, ok: false }
}

/* ---------- LR ---------- */

export type Kind = 'lr0' | 'slr' | 'lalr' | 'clr'
export interface Item { p: number; d: number; la: string[] }
export interface LR { g: Gram; kind: Kind; states: Item[][]; go: Map<string, number>[]; act: Map<string, string[]>[]; clash: { state: number; on: string; what: string }[]; syms: string[] }
export function lr(from: Gram, kind: Kind, most = 90): LR {
  const top = `${from.start}'`, g = gram([{ a: from.vars.includes(top) ? `${top}'` : top, b: [from.start] }, ...from.prods], from.vars.includes(top) ? `${top}'` : top), S = setsOf(g), one = kind === 'clr' || kind === 'lalr', key = (s: Item[]) => s.map(i => `${i.p}.${i.d}.${[...i.la].sort().join(' ')}`).sort().join('|'), core = (s: Item[]) => s.map(i => `${i.p}.${i.d}`).sort().join('|')
  const full = (seed: Item[]): Item[] => {
    const at = new Map<string, Item>(), q: Item[] = [], put = (i: Item) => { const k = `${i.p}.${i.d}`, was = at.get(k); if (!was) { const n = { ...i, la: [...i.la] }; at.set(k, n); q.push(n) } else { const more = i.la.filter(t => !was.la.includes(t)); if (more.length) { was.la.push(...more); q.push(was) } } }
    seed.forEach(put)
    for (let k = 0; k < q.length; k++) { const i = q[k], b = g.prods[i.p].b, x = b[i.d]; if (!x || !g.vars.includes(x)) continue; const la = one ? [...new Set(i.la.flatMap(t => [...S.of([...b.slice(i.d + 1), t])]))] : []; g.prods.forEach((p, n) => { if (p.a === x) put({ p: n, d: 0, la }) }) }
    return [...at.values()]
  }
  let states = [full([{ p: 0, d: 0, la: one ? [END] : [] }])], go: Map<string, number>[] = [new Map()]
  for (let s = 0; s < states.length; s++) {
    if (states.length > most * 4) throw new Oops(`This grammar needs more than ${most * 4} states.`)
    for (const x of [...new Set(states[s].map(i => g.prods[i.p].b[i.d]).filter(Boolean))]) { const n = full(states[s].filter(i => g.prods[i.p].b[i.d] === x).map(i => ({ ...i, d: i.d + 1 }))), k = key(n); let j = states.findIndex(t => key(t) === k); if (j < 0) { j = states.push(n) - 1; go.push(new Map()) } go[s].set(x, j) }
  }
  if (kind === 'lalr') {
    const cores = states.map(core), ids = [...new Set(cores)], to = cores.map(c => ids.indexOf(c)), merged = ids.map(c => { const same = states.filter((_, i) => cores[i] === c); return same[0].map(i => ({ ...i, la: [...new Set(same.flatMap(s => s.find(j => j.p === i.p && j.d === i.d)!.la))] })) })
    go = ids.map((_, k) => new Map([...go[to.indexOf(k)]].map(([x, j]) => [x, to[j]]))); states = merged
  }
  if (states.length > most) throw new Oops(`This grammar needs ${states.length} states, which is more than fits.`)
  const terms = [...g.terms, END], act = states.map(() => new Map<string, string[]>())
  states.forEach((s, n) => {
    const put = (t: string, a: string) => { const l = act[n].get(t) ?? []; if (!l.includes(a)) act[n].set(t, [...l, a]) }
    for (const [x, j] of go[n]) if (!g.vars.includes(x)) put(x, `s${j}`)
    for (const i of s) if (i.d === g.prods[i.p].b.length) { if (!i.p) { put(END, 'acc'); continue } for (const t of kind === 'lr0' ? terms : kind === 'slr' ? S.follow.get(g.prods[i.p].a)! : i.la) put(t, `r${i.p}`) }
  })
  const clash = act.flatMap((m, state) => [...m].filter(([, l]) => l.length > 1).map(([on, l]) => ({ state, on, what: l.some(a => a[0] === 's') ? 'shift–reduce' : 'reduce–reduce' })))
  return { g, kind, states, go, act, clash, syms: [...g.terms, END] }
}
export const sayItem = (g: Gram, i: Item, la = false) => { const b = g.prods[i.p].b, tight = b.every(x => x.length === 1), j = (x: string[]) => x.join(tight ? '' : ' '); return `${g.prods[i.p].a} → ${j(b.slice(0, i.d))}${tight || !i.d ? '' : ' '}•${j(b.slice(i.d))}${la && i.la.length ? `,  ${i.la.join('/')}` : ''}` }
export function lrRun(l: LR, w: string[]): { rows: Move[]; ok: boolean } {
  const q = [...w, END], st = [0], sy: string[] = [], rows: Move[] = []
  for (let i = 0, k = 0; k < 200; k++) {
    const s = st[st.length - 1], a = l.act[s].get(q[i])?.[0], now = { stack: `0${sy.map((x, n) => ` ${x} ${st[n + 1]}`).join('')}`, rest: q.slice(i).join(' ') }
    if (!a) { rows.push({ ...now, act: 'error' }); return { rows, ok: false } }
    if (a === 'acc') { rows.push({ ...now, act: 'accept' }); return { rows, ok: true } }
    if (a[0] === 's') { rows.push({ ...now, act: `shift ${q[i]}, to ${a.slice(1)}` }); st.push(+a.slice(1)); sy.push(q[i++]); continue }
    const p = l.g.prods[+a.slice(1)]; for (const _ of p.b) { void _; st.pop(); sy.pop() }
    const to = l.go[st[st.length - 1]].get(p.a)!; rows.push({ ...now, act: `reduce by ${sayProd(p)}` }); st.push(to); sy.push(p.a)
  }
  return { rows, ok: false }
}
/** Which kinds of parser a grammar suits. */
export const suits = (g: Gram) => ({ ll1: ll1(g).ok, lr0: !lr(g, 'lr0').clash.length, slr: !lr(g, 'slr').clash.length, lalr: !lr(g, 'lalr').clash.length, clr: !lr(g, 'clr').clash.length })

/* ---------- parse trees ---------- */

export interface Leaf { s: string; kids?: Leaf[] }
/** The words of a string, by the terminals of the grammar. */
export function wordsIn(g: Gram, s: string): string[] {
  const t = [...g.terms].sort((a, b) => b.length - a.length), out: string[] = []; if (NONE.test(s.trim())) return []
  for (let i = 0; i < s.length;) { if (/\s/.test(s[i])) { i++; continue } const x = t.find(y => s.startsWith(y, i)); if (!x) throw new Oops(`${s[i]} isn’t one of the symbols of the grammar.`); out.push(x); i += x.length } return out
}
/** All ways to derive it, and the first few of them. `loops`: there is no end to them. */
export function parses(g: Gram, w: string[], most = 3): { count: number; trees: Leaf[]; loops: boolean } {
  let loops = false
  // Which heads derive which part, the short parts first. Only what can be derived is followed further down, so that a loop met there is a real one.
  const L = w.length + 1, id = new Map(g.vars.map((a, i) => [a, i])), ok = new Uint8Array(g.vars.length * L * L), at = (a: string, i: number, j: number) => (id.get(a)! * L + i) * L + j
  const fits = (b: string[], k: number, i: number, j: number): boolean => { if (k === b.length) return i === j; if (!id.has(b[k])) return i < j && w[i] === b[k] && fits(b, k + 1, i + 1, j); for (let m = k === b.length - 1 ? j : i; m <= j; m++) if (ok[at(b[k], i, m)] && fits(b, k + 1, m, j)) return true; return false }
  for (let more = true; more;) { more = false; for (let len = 0; len < L; len++) for (let i = 0; i + len < L; i++) for (const p of g.prods) if (!ok[at(p.a, i, i + len)] && fits(p.b, 0, i, i + len)) { ok[at(p.a, i, i + len)] = 1; more = true } }
  const memo = new Map<string, { n: number; t: Leaf[] }>(), busy = new Set<string>(), by = new Map(g.vars.map(a => [a, g.prods.filter(p => p.a === a)]))
  const many = (b: string[], k: number, i: number, j: number): { n: number; t: Leaf[][] } => {
    if (k === b.length) return i === j ? { n: 1, t: [[]] } : { n: 0, t: [] }
    if (!by.has(b[k])) { if (i < j && w[i] === b[k]) { const r = many(b, k + 1, i + 1, j); return { n: r.n, t: r.t.map(x => [{ s: b[k] }, ...x]) } } return { n: 0, t: [] } }
    let n = 0; const t: Leaf[][] = []; for (let m = i; m <= j; m++) { if ((k === b.length - 1 && m < j) || !ok[at(b[k], i, m)] || !fits(b, k + 1, m, j)) continue; const rest = many(b, k + 1, m, j); if (!rest.n) continue; const a = one(b[k], i, m); n += a.n * rest.n; for (const x of a.t) for (const y of rest.t) if (t.length < most) t.push([x, ...y]) } return { n, t }
  }
  const one = (a: string, i: number, j: number): { n: number; t: Leaf[] } => {
    const key = `${a} ${i} ${j}`, was = memo.get(key); if (was) return was; if (busy.has(key)) { cut.add(key); return { n: 0, t: [] } } busy.add(key)
    let n = 0; const t: Leaf[] = []; for (const p of by.get(a)!) { const r = many(p.b, 0, i, j); n += r.n; for (const x of r.t) if (t.length < most) t.push({ s: a, kids: x.length ? x : [{ s: EPS }] }) }
    busy.delete(key); if (cut.has(key) && n) loops = true; const out = { n, t }; if (!busy.size || !cut.size) memo.set(key, out); return out
  }
  const cut = new Set<string>(), r = one(g.start, 0, w.length); return { count: r.n, trees: r.t, loops }
}
/** The derivation that a tree stands for, always taking the leftmost or the rightmost. */
export function derivation(t: Leaf, right = false): string[] {
  const say = (l: Leaf[]) => sayRight(l.filter(x => x.s !== EPS).map(x => x.s)); let now: Leaf[] = [t]; const out = [say(now)]
  for (let k = 0; k < 200; k++) { const open = now.map((x, i) => (x.kids ? i : -1)).filter(i => i >= 0); if (!open.length) return out; const i = right ? open[open.length - 1] : open[0]; now = [...now.slice(0, i), ...now[i].kids!.filter(x => x.s !== EPS), ...now.slice(i + 1)]; out.push(say(now)) }
  return out
}
/** Which heads derive each part of the string. Row by length, then by where it begins. */
export function cyk(g: Gram, w: string[]): string[][][] {
  const odd = g.prods.find(p => !(p.b.length === 1 && !g.vars.includes(p.b[0])) && !(p.b.length === 2 && p.b.every(x => g.vars.includes(x))) && !(p.a === g.start && !p.b.length)); if (odd) throw new Oops(`${sayProd(odd)} isn’t in Chomsky normal form. Rules have to be A → BC or A → a.`)
  const V = [w.map(c => g.vars.filter(a => g.prods.some(p => p.a === a && p.b.length === 1 && p.b[0] === c)))]
  for (let l = 1; l < w.length; l++) V.push(upTo(w.length - l).map(i => g.vars.filter(a => upTo(l).some(k => g.prods.some(p => p.a === a && p.b.length === 2 && V[k][i].includes(p.b[0]) && V[l - k - 1][i + k + 1].includes(p.b[1])))))); return V
}

/* ---------- cleaning up ---------- */

/** A head that is left without a rule derives nothing, and neither does any rule that has it. */
const kept = (l: Prod[], vars: string[]): Prod[] => { for (;;) { const has = new Set(l.map(p => p.a)), n = l.filter(p => p.b.every(x => !vars.includes(x) || has.has(x))); if (n.length === l.length) return l; l = n } }
const once = (l: Prod[]) => l.filter((p, i) => l.findIndex(q => q.a === p.a && q.b.join('\u0000') === p.b.join('\u0000')) === i)
export function nullables(g: Gram): Set<string> { const s = new Set<string>(); for (let more = true; more;) { more = false; for (const p of g.prods) if (!s.has(p.a) && p.b.every(x => s.has(x))) { s.add(p.a); more = true } } return s }
/** Each step on the way to Chomsky normal form, with the grammar as it then is. */
export function toCnf(g0: Gram): { what: string; g: Gram }[] {
  const out: { what: string; g: Gram }[] = []; let g = g0
  if (g.prods.some(p => p.b.includes(g.start))) { let s = `${g.start}0`; while (g.vars.includes(s)) s += '0'; g = gram([{ a: s, b: [g.start] }, ...g.prods], s); out.push({ what: 'A new start, as the old one is used on the right', g }) }
  const N = nullables(g)
  if ([...g.prods].some(p => !p.b.length && p.a !== g.start) || N.size > (N.has(g.start) ? 1 : 0)) {
    const all = g.prods.flatMap(p => { let l: string[][] = [[]]; for (const x of p.b) l = N.has(x) ? l.flatMap(b => [[...b, x], b]) : l.map(b => [...b, x]); return l.map(b => ({ a: p.a, b })) }); g = gram(kept(once([...all.filter(p => p.b.length && !(p.b.length === 1 && p.b[0] === p.a)), ...(N.has(g.start) ? [{ a: g.start, b: [] }] : [])]), g.vars), g.start); out.push({ what: 'Without rules that give ε', g })
  }
  const unit = (p: Prod) => p.b.length === 1 && g.vars.includes(p.b[0])
  if (g.prods.some(unit)) { const reach = (a: string) => { const q = [a]; for (let i = 0; i < q.length; i++) for (const p of g.prods) if (p.a === q[i] && unit(p) && !q.includes(p.b[0])) q.push(p.b[0]); return q }; g = gram(kept(once(g.vars.flatMap(a => reach(a).flatMap(b => g.prods.filter(p => p.a === b && !unit(p) && (p.b.length || a === g.start)).map(p => ({ a, b: p.b }))))), g.vars), g.start); out.push({ what: 'Without rules that only rename', g }) }
  const u = useful(g); if (u.prods.length < g.prods.length) { g = u; out.push({ what: 'Without what is never used', g }) }
  const names = new Set(g.vars), fresh = (s: string) => { let n = s; while (names.has(n)) n += "'"; names.add(n); return n }, extra: Prod[] = []
  if (g.prods.some(p => p.b.length > 1 && p.b.some(x => !g.vars.includes(x)))) { const by = new Map<string, string>(), v = (t: string) => { if (!by.has(t)) { const n = fresh(/^[a-z]$/.test(t) && !names.has(t.toUpperCase()) ? t.toUpperCase() : `T${by.size + 1}`); by.set(t, n); extra.push({ a: n, b: [t] }) } return by.get(t)! }; g = gram([...g.prods.map(p => (p.b.length > 1 ? { a: p.a, b: p.b.map(x => (g.vars.includes(x) ? x : v(x))) } : p)), ...extra], g.start); out.push({ what: 'Letters in longer rules get a name', g }) }
  if (g.prods.some(p => p.b.length > 2)) { const pairs = new Map<string, string>(), more: Prod[] = [], cut = (b: string[]): string[] => { if (b.length < 3) return b; const rest = cut(b.slice(1)), k = rest.join('\u0000'); if (rest.length === 1) return [b[0], rest[0]]; if (!pairs.has(k)) { const n = fresh(`X${pairs.size + 1}`); pairs.set(k, n); more.push({ a: n, b: rest }) } return [b[0], pairs.get(k)!] }; g = gram([...g.prods.map(p => ({ a: p.a, b: cut(p.b) })), ...more], g.start); out.push({ what: 'Long rules cut into pairs', g }) }
  return out
}
export function useful(g: Gram): Gram {
  const ends = new Set<string>(); for (let more = true; more;) { more = false; for (const p of g.prods) if (!ends.has(p.a) && p.b.every(x => !g.vars.includes(x) || ends.has(x))) { ends.add(p.a); more = true } }
  const l = g.prods.filter(p => ends.has(p.a) && p.b.every(x => !g.vars.includes(x) || ends.has(x))), q = [g.start]; for (let i = 0; i < q.length; i++) for (const p of l) if (p.a === q[i]) for (const x of p.b) if (g.vars.includes(x) && !q.includes(x)) q.push(x)
  return gram(l.filter(p => q.includes(p.a)), g.start)
}
/** Without left recursion that shows at once, as a top-down parser needs. */
export function noLeft(g: Gram): Gram {
  const out: Prod[] = [], names = new Set(g.vars); for (const a of g.vars) { const mine = g.prods.filter(p => p.a === a), rec = mine.filter(p => p.b[0] === a), rest = mine.filter(p => p.b[0] !== a); if (!rec.length) { out.push(...mine); continue } if (!rest.length) { if (a === g.start) throw new Oops(`${a} never comes to an end, as every rule of it begins with ${a} again.`); continue } let n = `${a}'`; while (names.has(n)) n += "'"; names.add(n); out.push(...rest.map(p => ({ a, b: [...p.b, n] })), ...rec.map(p => ({ a: n, b: [...p.b.slice(1), n] })), { a: n, b: [] }) } return gram(kept(out, g.vars), g.start)
}
/** With common beginnings taken out. */
export function factored(g: Gram): Gram {
  let l = [...g.prods]; const names = new Set(g.vars)
  for (let k = 0; k < 40; k++) {
    const hit = [...new Set(l.map(p => p.a))].flatMap(a => { const m = l.filter(p => p.a === a && p.b.length); return m.flatMap(p => { const same = m.filter(q => q.b[0] === p.b[0]); return same.length > 1 ? [{ a, same }] : [] }) })[0]; if (!hit) break
    let n = 1; while (hit.same.every(p => p.b.length > n && p.b[n] === hit.same[0].b[n])) n++
    let v = `${hit.a}'`; while (names.has(v)) v += "'"; names.add(v); const at = l.indexOf(hit.same[0]), pre = hit.same[0].b.slice(0, n); l = l.flatMap((p, i) => (i === at ? [{ a: hit.a, b: [...pre, v] }] : hit.same.includes(p) ? [] : [p])); l.push(...hit.same.map(p => ({ a: v, b: p.b.slice(n) })))
  }
  return gram(once(l), g.start)
}
