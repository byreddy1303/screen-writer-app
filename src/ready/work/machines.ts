// Automata: finite ones, with a stack, with a tape, and those that belong to a regular expression or to a condition.
import { Oops } from '../scene'
import { upTo } from '../read'

export interface FA { names: string[]; start: number; final: Set<number>; moves: { a: number; b: number; s: string }[]; abc: string[] }
export const EPS = 'ε'
const eps = (s: string) => (/^(ε|λ|eps|epsilon|e|\^)$/i.test(s) ? EPS : s)
/** Lines such as q0 a q1, q0 a,b q1 or q0 -> q1 : a, X / AX. With `whole`, what is written on an arrow isn't taken apart. */
export function machineIn(text: string, start: string, final: string, whole = false): FA {
  const names: string[] = [], see = (s: string) => { let i = names.indexOf(s); if (i < 0) i = names.push(s) - 1; return i }, moves: FA['moves'] = []
  for (const l of text.split(/[\n;]+/).map(x => x.trim()).filter(Boolean)) {
    const m = l.match(/^([\w'{}⟨⟩]+)\s*(?:->|→)\s*([\w'{}⟨⟩]+)\s*[: ]\s*(.+)$/), k = m ? null : l.match(/^([\w'{}⟨⟩]+)[\s,]+(\S(?:.*\S)?)\s*(?:->|→|\s)\s*([\w'{}⟨⟩]+)$/)
    if (!m && !k) { if (/^[\w']+$/.test(l)) { see(l); continue } throw new Oops(`“${l}” isn’t clear. Write q0 a q1, or q0 -> q1 : a.`) }
    const [a, s, b] = m ? [m[1], m[3], m[2]] : [k![1], k![2], k![3]], i = see(a), j = see(b)
    for (const x of whole ? [s.trim()] : s.split(/[\s,]+/).filter(Boolean)) moves.push({ a: i, b: j, s: whole ? x : eps(x) })
  }
  if (!names.length) throw new Oops('Type the arrows, one to a line, such as q0 a q1.')
  const st = start.trim() ? names.indexOf(start.trim()) : 0; if (st < 0) throw new Oops(`There is no state ${start}.`)
  const fin = new Set(final.split(/[\s,]+/).filter(Boolean).map(f => { const i = names.indexOf(f); if (i < 0) throw new Oops(`There is no state ${f}.`); return i }))
  return { names, start: st, final: fin, moves, abc: [...new Set(moves.map(m => m.s))].filter(s => s !== EPS).sort() }
}
export const isDfa = (m: FA) => !m.moves.some(x => x.s === EPS) && upTo(m.names.length).every(i => m.abc.every(s => m.moves.filter(x => x.a === i && x.s === s).length === 1))
export function closure(m: FA, set: Iterable<number>): Set<number> { const q = [...set], out = new Set(q); for (let i = 0; i < q.length; i++) for (const x of m.moves) if (x.a === q[i] && x.s === EPS && !out.has(x.b)) { out.add(x.b); q.push(x.b) } return out }
export const step = (m: FA, set: Iterable<number>, s: string) => { const on = new Set(set); return closure(m, m.moves.filter(x => x.s === s && on.has(x.a)).map(x => x.b)) }
export function accepts(m: FA, w: string[]): boolean { let now = closure(m, [m.start]); for (const c of w) now = step(m, now, c); return [...now].some(i => m.final.has(i)) }
/** Every set of states the machine can be in at once, as one state of a DFA. */
export function subsets(m: FA): { dfa: FA; sets: number[][] } {
  const key = (s: Set<number>) => [...s].sort((a, b) => a - b), sets = [key(closure(m, [m.start]))], moves: FA['moves'] = []
  for (let i = 0; i < sets.length; i++) { if (sets.length > 200) throw new Oops('The DFA would have more than 200 states.'); for (const s of m.abc) { const t = key(step(m, sets[i], s)); let j = sets.findIndex(x => x.join() === t.join()); if (j < 0) j = sets.push(t) - 1; moves.push({ a: i, b: j, s }) } }
  return { dfa: { names: sets.map(s => (s.length ? `{${s.map(i => m.names[i]).join(', ')}}` : '∅')), start: 0, final: new Set(upTo(sets.length).filter(i => sets[i].some(x => m.final.has(x)))), moves, abc: m.abc }, sets }
}
/** With a dead state, if some move is missing, and without states that can't be reached. */
export function whole(m: FA): FA {
  const dead = m.names.length, moves = [...m.moves]; let need = false
  for (const i of upTo(dead)) for (const s of m.abc) if (!m.moves.some(x => x.a === i && x.s === s)) { moves.push({ a: i, b: dead, s }); need = true }
  if (need) for (const s of m.abc) moves.push({ a: dead, b: dead, s })
  const all = { ...m, names: need ? [...m.names, 'dead'] : m.names, moves }, seen = [m.start]; for (let i = 0; i < seen.length; i++) for (const x of moves) if (x.a === seen[i] && !seen.includes(x.b)) seen.push(x.b)
  const keep = seen.sort((a, b) => a - b); return { ...all, names: keep.map(i => all.names[i]), start: keep.indexOf(m.start), final: new Set([...m.final].filter(i => keep.includes(i)).map(i => keep.indexOf(i))), moves: moves.filter(x => keep.includes(x.a)).map(x => ({ a: keep.indexOf(x.a), b: keep.indexOf(x.b), s: x.s })) }
}
/** Telling states apart, round by round. `mark[i][j]` is the round in which a pair was told apart, or 0. */
export function minimise(from: FA): { dfa: FA; min: FA; mark: number[][]; groups: number[][]; rounds: number[][][] } {
  const m = whole(from), n = m.names.length, to = (i: number, s: string) => m.moves.find(x => x.a === i && x.s === s)!.b, mark = upTo(n).map(() => new Array<number>(n).fill(0))
  let part: number[] = upTo(n).map(i => (m.final.has(i) ? 1 : 0)); const rounds: number[][][] = [], blocks = (p: number[]) => [...new Set(p)].map(k => upTo(n).filter(i => p[i] === k)).sort((a, b) => a[0] - b[0])
  for (let r = 1; ; r++) { for (const i of upTo(n)) for (const j of upTo(n)) if (part[i] !== part[j] && !mark[i][j]) mark[i][j] = r; rounds.push(blocks(part)); const sig = upTo(n).map(i => `${part[i]}|${m.abc.map(s => part[to(i, s)]).join()}`), ids = [...new Set(sig)], next = sig.map(s => ids.indexOf(s)); if (ids.length === new Set(part).size) break; part = next }
  const groups = blocks(part), at = (i: number) => groups.findIndex(g => g.includes(i)), order = [at(m.start)]; for (let i = 0; i < order.length; i++) for (const s of m.abc) { const t = at(to(groups[order[i]][0], s)); if (!order.includes(t)) order.push(t) }
  const min: FA = { names: order.map(g => (groups[g].length > 1 ? `{${groups[g].map(i => m.names[i]).join(', ')}}` : m.names[groups[g][0]])), start: 0, final: new Set(upTo(order.length).filter(k => m.final.has(groups[order[k]][0]))), moves: order.flatMap((g, k) => m.abc.map(s => ({ a: k, b: order.indexOf(at(to(groups[g][0], s))), s }))), abc: m.abc }
  return { dfa: m, min, mark, groups, rounds }
}
export const renamed = (m: FA, p = 'q'): FA => ({ ...m, names: m.names.map((_, i) => `${p}${i}`) })
/** The shortest string that leads to each state. */
export function reach(m: FA): string[] { const out: (string | null)[] = m.names.map(() => null), q = [m.start]; out[m.start] = ''; for (let i = 0; i < q.length; i++) for (const s of m.abc) for (const x of m.moves) if (x.a === q[i] && x.s === s && out[x.b] === null) { out[x.b] = out[q[i]] + s; q.push(x.b) } return out.map(s => (s === '' ? EPS : s ?? '')) }

/* ---------- regular expressions ---------- */

type Re = { o: 's'; s: string } | { o: 'e' } | { o: '0' } | { o: '.' | '|'; a: Re; b: Re } | { o: '*' | '+' | '?'; a: Re }
/** As in (a + b)*abb. A + stands for “or”, unless nothing comes after it. */
export function regex(s: string): Re {
  const t = s.replace(/\s+/g, '').replace(/∪/g, '|').replace(/⁺|\^\+/g, '‡').replace(/\^\*/g, '*').replace(/\^\{?(\d+)\}?/g, '#$1#').match(/#\d+#|\\?./g) ?? []; let i = 0
  if (!t.length) throw new Oops('Type an expression, such as (a + b)*abb.')
  const open = (x: string | undefined) => x !== undefined && !/^[)|+*?‡#]/.test(x)
  const or = (): Re => { let a = cat(); while (t[i] === '|' || t[i] === '+') { i++; a = { o: '|', a, b: cat() } } return a }
  const cat = (): Re => { let a = post(); while (open(t[i])) a = { o: '.', a, b: post() }; return a }
  const post = (): Re => { let a = atom(); for (;;) { const x = t[i]; if (x === '*' || x === '?') { i++; a = { o: x, a } } else if (x === '‡' || (x === '+' && !open(t[i + 1]))) { i++; a = { o: '+', a } } else if (x?.[0] === '#') { i++; const n = +x.slice(1, -1); let r: Re = { o: 'e' }; for (const _ of upTo(n)) { void _; r = r.o === 'e' ? a : { o: '.', a: r, b: a } } a = r } else return a } }
  const atom = (): Re => { const x = t[i++]; if (x === undefined) throw new Oops('The expression isn’t finished yet.'); if (x === '(') { if (t[i] === ')') { i++; return { o: 'e' } } const r = or(); if (t[i++] !== ')') throw new Oops('A bracket is still open.'); return r } if (/[)|+*?‡#]/.test(x)) throw new Oops('Something is missing before a sign.'); if (x === EPS || x === 'λ') return { o: 'e' }; if (x === '∅' || x === 'φ') return { o: '0' }; return { o: 's', s: x.replace('\\', '') } }
  const r = or(); if (i < t.length) throw new Oops('There is a bracket too many.'); return r
}
/** Thompson's construction, with an ε-move wherever parts are put together. */
export function thompson(r: Re): FA {
  const moves: FA['moves'] = []; let n = 0; const node = () => n++, link = (a: number, b: number, s = EPS) => moves.push({ a, b, s })
  const go = (x: Re): [number, number] => {
    if (x.o === '.') { const [a, b] = go(x.a), [c, d] = go(x.b); link(b, c); return [a, d] }
    if (x.o === '|') { const s = node(), [a, b] = go(x.a), [c, d] = go(x.b), e = node(); link(s, a); link(s, c); link(b, e); link(d, e); return [s, e] }
    if (x.o === '*' || x.o === '+' || x.o === '?') { const s = node(), [a, b] = go(x.a), e = node(); link(s, a); link(b, e); if (x.o !== '?') link(b, a); if (x.o !== '+') link(s, e); return [s, e] }
    const s = node(), e = node(); if (x.o === 's') link(s, e, x.s); else if (x.o === 'e') link(s, e); return [s, e]
  }
  const [s, e] = go(r); return { names: upTo(n).map(i => String(i)), start: s, final: new Set([e]), moves, abc: [...new Set(moves.map(m => m.s))].filter(x => x !== EPS).sort() }
}

/* ---------- languages by what their strings are like ---------- */

/** A complete DFA from what it keeps in mind: how that changes with each symbol, and when it is content. */
function minding<T>(abc: string[], first: T, next: (t: T, s: string) => T, ok: (t: T) => boolean): FA {
  const all: T[] = [first], keys = [JSON.stringify(first)], moves: FA['moves'] = []
  for (let i = 0; i < all.length; i++) { if (all.length > 600) throw new Oops('That needs too many states.'); for (const s of abc) { const t = next(all[i], s), k = JSON.stringify(t); let j = keys.indexOf(k); if (j < 0) { j = all.push(t) - 1; keys.push(k) } moves.push({ a: i, b: j, s }) } }
  return { names: all.map((_, i) => `q${i}`), start: 0, final: new Set(upTo(all.length).filter(i => ok(all[i]))), moves, abc }
}
const both = (x: FA, y: FA, f: (a: boolean, b: boolean) => boolean): FA => { const go = (m: FA, i: number, s: string) => m.moves.find(q => q.a === i && q.s === s)!.b; return minding<[number, number]>(x.abc, [x.start, y.start], ([a, b], s) => [go(x, a, s), go(y, b, s)], ([a, b]) => f(x.final.has(a), y.final.has(b))) }
/** Reads “#a mod 2 = 0 and ends with ab”. */
export function language(s: string, abc: string[]): FA {
  const cmp = (o: string, a: number, b: number) => (o === '=' || o === '==' ? a === b : o === '!=' || o === '≠' ? a !== b : o === '<' ? a < b : o === '>' ? a > b : o === '<=' || o === '≤' ? a <= b : a >= b)
  const counting = (what: (c: string) => boolean, rest: string): FA => {
    let m = rest.match(/^mod\s*(\d+)\s*(=|!=|≠|<=|≤|>=|≥|<|>)\s*(\d+)$/); if (m) { const [, k, o, r] = m; if (!+k) throw new Oops('mod needs a number above 0.'); return minding(abc, 0, (n, c) => (what(c) ? (n + 1) % +k : n), n => cmp(o, n, +r)) }
    if (/^(is\s+)?even$/.test(rest)) return counting(what, 'mod 2 = 0'); if (/^(is\s+)?odd$/.test(rest)) return counting(what, 'mod 2 = 1')
    m = rest.match(/^(?:is\s+)?(divisible by|a multiple of)\s*(\d+)$/); if (m) return counting(what, `mod ${m[2]} = 0`)
    m = rest.match(/^(=|!=|≠|<=|≤|>=|≥|<|>)\s*(\d+)$/); if (!m) throw new Oops(`“${rest}” isn’t clear. Write mod 2 = 0, or >= 3.`); const [, o, r] = m, top = +r + 1; return minding(abc, 0, (n, c) => (what(c) ? Math.min(top, n + 1) : n), n => cmp(o, n, +r))
  }
  const plain = (w: string) => { const x = [...w.replace(/["'“”]/g, '')]; const odd = x.find(c => !abc.includes(c)); if (odd) throw new Oops(`${odd} isn’t one of the symbols.`); return x }
  const atom = (t0: string): FA => {
    const t = t0.trim(); let m = t.match(/^(?:#|number of |n_?)\s*([^\s(]+?)(?:'?s)?\s+(.+)$/i) ?? t.match(/^#\s*([^\s(])\s*(.+)$/) ?? t.match(/^n_?(\S)\(w\)\s*(.+)$/)
    if (m && abc.includes(m[1])) { const c = m[1]; return counting(x => x === c, m[2].trim()) }
    m = t.match(/^(?:length|\|w\||len)\s*(.+)$/i); if (m) return counting(() => true, m[1].trim())
    m = t.match(/^(?:value|as a number)\s*(?:mod|%)\s*(\d+)\s*=\s*(\d+)$/i) ?? t.match(/^(?:value|as a number)\s*(?:is\s+)?(?:divisible by|a multiple of)\s*(\d+)()$/i); if (m) { const k = +m[1], r = +(m[2] || 0), b = abc.length; return minding(abc, 0, (n, c) => (n * b + abc.indexOf(c)) % k, n => n === r) }
    m = t.match(/^(?:matches|matching|in|like|is)\s+(.+)$/i); if (m) { const r = subsets(thompson(regex(m[1]))).dfa, odd = r.abc.find(c => !abc.includes(c)); if (odd) throw new Oops(`${odd} isn’t one of the symbols.`); return whole({ ...r, abc }) }
    m = t.match(/^(starts?|begins?)\s+with\s+(\S+)$/i); if (m) { const w = plain(m[2]); return minding(abc, 0, (n, c) => (n < 0 || n === w.length ? n : w[n] === c ? n + 1 : -1), n => n === w.length) }
    m = t.match(/^(ends?|contains?|has|have|containing)\s*(?:with|in)?\s+(\S+)(?:\s+as a (?:substring|part))?$/i); if (m) { const w = plain(m[2]), end = /^end/i.test(m[1]), go = (n: number, c: string) => { let p = [...w.slice(0, n), c]; while (p.length && p.join('\u0000') !== w.slice(0, p.length).join('\u0000')) p = p.slice(1); return p.length }; return minding(abc, 0, (n, c) => (n === w.length && !end ? n : go(n, c)), n => n === w.length) }
    m = t.match(/^(?:the\s+)?(?:symbol\s+)?(\d+)(?:st|nd|rd|th)?\s*(?:symbol\s*)?(?:from the (right|left|end|start))?\s*(?:is|=)\s*(\S)$/i); if (m) { const k = +m[1], c = plain(m[3])[0]; if (!k || k > 8) throw new Oops('Up to the 8th symbol fits.'); return /right|end/i.test(m[2] ?? '') ? minding(abc, '0'.repeat(k), (p, x) => p.slice(1) + (x === c ? 1 : 0), p => p[0] === '1') : minding(abc, 0, (n, x) => (n < 0 || n >= k ? n : n === k - 1 ? (x === c ? k : -1) : n + 1), n => n === k) }
    throw new Oops(`“${t}” isn’t clear. Try #a mod 2 = 0, ends with ab, contains aba, length >= 3 or 3rd from the right is a.`)
  }
  const cut = (t: string, word: string): string[] => { const out: string[] = []; let deep = 0, now = ''; for (const p of t.split(new RegExp(`(\\(|\\)|\\b${word}\\b)`, 'i'))) { if (p === '(') deep++; if (p === ')') deep--; if (!deep && new RegExp(`^${word}$`, 'i').test(p)) { out.push(now); now = '' } else now += p } out.push(now); return out }
  const read = (t0: string): FA => {
    const t = t0.trim(), o = cut(t, 'or'); if (o.length > 1) return o.map(read).reduce((a, b) => both(a, b, (p, q) => p || q))
    const a = cut(t, 'and'); if (a.length > 1) return a.map(read).reduce((x, y) => both(x, y, (p, q) => p && q))
    if (/^(not|does not|doesn['’]t)\b/i.test(t)) { const m = read(t.replace(/^(not|does not|doesn['’]t)\s*/i, '')); return { ...m, final: new Set(upTo(m.names.length).filter(i => !m.final.has(i))) } }
    return /^\(.*\)$/.test(t) && cut(t, 'and').length === 1 ? read(t.slice(1, -1)) : atom(t)
  }
  if (!s.trim()) throw new Oops('Say what the strings are like, such as #a mod 2 = 0 and ends with b.')
  return minimise(read(s)).min
}

/* ---------- with a stack, and with a tape ---------- */

/** Arrows of the form a, X / YZ. Takes every way at once, and gives up after a good many steps. */
export function pdaAccepts(m: FA, w: string, bottom: string, by: 'final' | 'empty'): boolean | null {
  const rules = m.moves.map(x => { const q = x.s.match(/^(\S+?)\s*,\s*(\S+?)\s*(?:\/|->|→|;|,)\s*(\S+)$/); if (!q) throw new Oops(`“${x.s}” isn’t clear. Write a, X / YX on the arrow.`); return { ...x, r: eps(q[1]) === EPS ? '' : q[1], pop: eps(q[2]) === EPS ? '' : q[2], push: eps(q[3]) === EPS ? '' : q[3] } }), seen = new Set<string>(), q: [number, number, string][] = [[m.start, 0, bottom]]
  for (let i = 0; i < q.length; i++) { if (i > 20000) return null; const [s, p, st] = q[i]; if (p === w.length && (by === 'empty' ? !st : m.final.has(s))) return true; for (const r of rules) if (r.a === s && w.startsWith(r.r, p) && st.startsWith(r.pop)) { const n: [number, number, string] = [r.b, p + r.r.length, r.push + st.slice(r.pop.length)], k = n.join('|'); if (n[2].length <= w.length + 12 && !seen.has(k)) { seen.add(k); q.push(n) } } }
  return false
}
export interface Shot { state: string; tape: string[]; at: number; from: number }
/** Lines such as q0 a -> q1 b R. `_` is a blank. */
export function turing(text: string, w: string, start: string, halt: string[], most = 200): { shots: Shot[]; end: 'halt' | 'stuck' | 'long' } {
  const rules = text.split(/[\n;]+/).map(x => x.trim()).filter(Boolean).map(l => { const m = l.replace(/[(),]/g, ' ').match(/^(\S+)\s+(\S)\s*(?:->|→|=|:)?\s*(\S+)\s+(\S)\s+([LRNS])\s*$/i); if (!m) throw new Oops(`“${l}” isn’t clear. Write q0 a -> q1 b R.`); const b = (c: string) => (/[B□#⊔]/.test(c) ? '_' : c); return { q: m[1], r: b(m[2]), to: m[3], w: b(m[4]), go: m[5].toUpperCase() } })
  if (!rules.length) throw new Oops('Type the moves, such as q0 a -> q1 b R.')
  const tape = new Map([...w].map((c, i) => [i, c] as const)); let q = start || rules[0].q, at = 0; const shots: Shot[] = []
  for (let k = 0; ; k++) {
    const keys = [...tape].filter(([, c]) => c !== '_').map(([i]) => i), lo = Math.min(at, 0, ...keys), hi = Math.max(at, w.length - 1, ...keys); shots.push({ state: q, tape: upTo(hi - lo + 1).map(i => tape.get(i + lo) ?? '_'), at: at - lo, from: lo })
    if (halt.includes(q)) return { shots, end: 'halt' }
    const c = tape.get(at) ?? '_', r = rules.find(x => x.q === q && x.r === c); if (!r) return { shots, end: 'stuck' }
    if (k >= most) return { shots, end: 'long' }
    tape.set(at, r.w); at += r.go === 'R' ? 1 : r.go === 'L' ? -1 : 0; q = r.to
  }
}

/** How many strings of each length it takes. */
export function counts(m: FA, most: number): bigint[] {
  let now: bigint[] = m.names.map((_, i) => (i === m.start ? 1n : 0n)); const out: bigint[] = [], n = () => now.reduce((a, x, i) => (m.final.has(i) ? a + x : a), 0n)
  for (let l = 0; l <= most; l++) { out.push(n()); const next: bigint[] = m.names.map(() => 0n); for (const x of m.moves) next[x.b] += now[x.a]; now = next } return out
}
/** Without the state nothing comes back from. */
export function alive(m: FA): FA {
  const ok = new Set(m.final); for (let more = true; more;) { more = false; for (const x of m.moves) if (ok.has(x.b) && !ok.has(x.a)) { ok.add(x.a); more = true } } ok.add(m.start)
  const keep = upTo(m.names.length).filter(i => ok.has(i)), at = (i: number) => keep.indexOf(i); return { ...m, names: keep.map(i => m.names[i]), start: at(m.start), final: new Set([...m.final].map(at)), moves: m.moves.filter(x => ok.has(x.a) && ok.has(x.b)).map(x => ({ a: at(x.a), b: at(x.b), s: x.s })) }
}
/** A regular expression for it, by taking out one state after another. Every order is tried where there are few, and the shortest kept. */
export function toRegex(m0: FA): string {
  const m = alive(m0), n = m.names.length; if (n > 7) return ''
  type R = { s: string; p: number } | null
  const or = (a: R, b: R): R => { if (!a) return b; if (!b || a.s === b.s) return a; for (const [x, y] of [[a, b], [b, a]] as const) if (x.s === EPS) { if (y.s.endsWith('*') && y.p === 2) return y; const w = y.s.match(/^(.+?)\(\1\)\*$/) ?? y.s.match(/^(.|\([^()]*\))\1\*$/); if (w && y.p === 1) return { s: (w[1].length === 1 || /^\([^()]*\)$/.test(w[1]) ? w[1] : `(${w[1]})`) + '*', p: 2 }; return { s: `${EPS} + ${y.s}`, p: 0 } } return { s: `${a.s} + ${b.s}`, p: 0 } }
  const wrap = (a: { s: string; p: number }, p: number) => (a.p < p ? `(${a.s})` : a.s), cat = (a: R, b: R): R => { if (!a || !b) return null; if (a.s === EPS) return b; if (b.s === EPS) return a; return { s: wrap(a, 1) + wrap(b, 1), p: 1 } }, star = (a: R): R => (!a || a.s === EPS ? { s: EPS, p: 2 } : a.p === 2 && a.s.endsWith('*') ? a : { s: `${a.s.length === 1 ? a.s : `(${a.s.replace(new RegExp(`^${EPS} \\+ `), '')})`}*`, p: 2 })
  const orders = (l: number[]): number[][] => (l.length < 2 ? [l] : l.flatMap((x, i) => orders([...l.slice(0, i), ...l.slice(i + 1)]).map(r => [x, ...r])))
  let best = ''; const list = n <= 5 ? orders(upTo(n)) : [upTo(n), upTo(n).reverse()]
  for (const o of list) {
    const E = new Map<string, R>(), get = (a: number, b: number) => E.get(`${a},${b}`) ?? null, set = (a: number, b: number, r: R) => E.set(`${a},${b}`, or(get(a, b), r)); for (const x of m.moves) set(x.a, x.b, { s: x.s, p: 2 }); set(-1, m.start, { s: EPS, p: 2 }); for (const f of m.final) set(f, -2, { s: EPS, p: 2 })
    let left = [...o]; for (const k of o) { left = left.filter(x => x !== k); const loop = star(get(k, k)); for (const a of [...left, -1]) for (const b of [...left, -2]) set(a, b, cat(cat(get(a, k), loop), get(k, b))) }
    const r = get(-1, -2)?.s ?? '∅'; if (!best || r.length < best.length) best = r
  }
  return best
}
