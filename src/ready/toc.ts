import { A, type Cell, Draw, Oops, lines, wide } from './scene'
import type { Figure } from './catalogue'
import { long, num, pick, text, tick, upTo, wordsOf, type V } from './read'
import { levels, net, trunk, type Twig, type Wire } from './plot'
import { spare, strip } from './data'
import { accepts, alive, counts, EPS, isDfa, language, machineIn, minimise, pdaAccepts, reach, regex, renamed, step, subsets, thompson, toRegex, turing, type FA } from './work/machines'
import { cyk, derivation, grammarIn, parses, sayAll, sayRight, toCnf, wordsIn, type Leaf } from './work/grammar'

/* ---------- machines ---------- */

/** One arrow for all the symbols that take the same way. */
const arrows = (m: FA, join = ', '): Wire[] => { const by = new Map<string, Wire>(); for (const x of m.moves) { const k = `${x.a},${x.b}`, w = by.get(k); if (w) w.s += join + x.s; else by.set(k, { a: x.a, b: x.b, s: x.s, to: true }) } return [...by.values()] }
export function machine(d: Draw, m: FA, v: V | null, o: { ans?: boolean; join?: string; across?: number; fill?(i: number): 'tint' | undefined } = {}) {
  const at = levels(m.names.length, m.moves.map(x => [x.a, x.b] as const), [m.start], o.across ?? 112, 94)
  return net(d, { at, names: m.names, keys: v ? m.names : undefined, where: v?.at, start: m.start, final: i => m.final.has(i), ans: o.ans, fill: o.fill }, arrows(m, o.join))
}
const marked = (m: FA, i: number) => `${i === m.start ? '→ ' : ''}${m.final.has(i) ? '* ' : ''}${m.names[i]}`
const setOf = (l: string[]) => (l.length ? `{${l.join(', ')}}` : '∅')
function moves(d: Draw, m: FA, id: string, hide = true) {
  const eps = m.moves.some(x => x.s === EPS), cols = [...m.abc, ...(eps ? [EPS] : [])], one = isDfa(m), go = (i: number, s: string) => [...new Set(m.moves.filter(x => x.a === i && x.s === s).map(x => m.names[x.b]))]
  return d.table({ id, head: ['', ...cols], w: 40, h: 28, size: 14, cells: m.names.map((_, i): Cell[] => [marked(m, i), ...cols.map((s): Cell => { const t = one ? go(i, s)[0] : setOf(go(i, s)); return hide ? A(t) : t })]) })
}
const tries = (v: V, m: FA) => v.s('w').split(/[,\n]+/).map(x => x.trim()).filter(Boolean).slice(0, 10).map(w => { const l = w === EPS ? [] : [...w]; let now = new Set<number>(); const odd = l.find(c => !m.abc.includes(c)); if (!odd) { now = step({ ...m, moves: [...m.moves, { a: -1, b: m.start, s: '\u0000' }] }, [-1], '\u0000'); for (const c of l) now = step(m, now, c) } return { w, at: odd ? '–' : [...now].sort((a, b) => a - b).map(i => m.names[i]).join(', ') || 'nowhere', yes: !odd && accepts(m, l) } })
const tried = (d: Draw, v: V, m: FA) => { const t = tries(v, m); if (t.length) d.table({ id: 'w', head: ['String', 'It ends in', 'Accepted?'], w: 60, h: 28, size: 14, cells: t.map(x => [x.w, A(x.at), { answer: x.yes ? 'yes' : 'no', cycle: ['yes', 'no'] }]) }) }
/** What a machine is good for, said underneath. */
const about = (d: Draw, m: FA) => { const k = minimise(isDfa(m) ? m : subsets(m).dfa).min, r = toRegex(k); d.say('States in the smallest DFA', k.names.length, true, 'min'); if (r && r.length < 90) d.say('As an expression', r, true, 're') }
const automaton: Figure['draw'] = (v, d) => {
  const m = machineIn(v.s('m'), v.s('start'), v.s('final')), P = new Draw(), T = new Draw(), W = new Draw(); machine(P, m, v); moves(T, m, 'm'); tried(W, v, m)
  strip(d, [{ cap: '', d: P }, { cap: 'Moves', d: T }, { cap: 'Strings', d: W }]); d.say('It is', isDfa(m) ? 'a DFA' : m.moves.some(x => x.s === EPS) ? 'an NFA with ε-moves' : 'an NFA', true, 'is'); about(d, m)
}
const determin: Figure['draw'] = (v, d) => {
  const m = machineIn(v.s('m'), v.s('start'), v.s('final')), { dfa, sets } = subsets(m), n = sets.length, L = (i: number) => (n > 26 ? `D${i}` : String.fromCharCode(65 + i)), named: FA = { ...dfa, names: sets.map((_, i) => L(i)) }, P = new Draw(), T = new Draw(), D = new Draw(), k = minimise(dfa).min.names.length
  machine(P, m, v); if (n > 40) throw new Oops(`The DFA has ${n} states, which is more than fits.`)
  T.table({ id: 't', head: ['State', 'Stands for', ...m.abc, 'Final?'], w: 40, h: 28, size: 14, cells: spare(sets.map((s, i): Cell[] => [L(i), A(setOf(s.map(x => m.names[x]))), ...m.abc.map(c => A(L(dfa.moves.find(x => x.a === i && x.s === c)!.b))), A(dfa.final.has(i) ? 'yes' : 'no', { cycle: ['yes', 'no'] })]), 2, i => L(i)) })
  machine(D, named, null, { ans: true }); strip(d, [{ cap: 'Given', d: P }, { cap: 'Sets of states', d: T }, { cap: 'As a DFA', d: D, ans: true }]); d.say('States of the DFA', n, true, 'n'); d.say('After making it smallest', k, true, 'min')
}
const smallest: Figure['draw'] = (v, d) => {
  const from = machineIn(v.s('m'), v.s('start'), v.s('final')); if (!isDfa({ ...from }) && from.moves.some((x, i) => from.moves.some((y, j) => j < i && x.a === y.a && x.s === y.s) || x.s === EPS)) throw new Oops('This one isn’t a DFA yet. Turn it into one first.')
  const { dfa: m, min, mark, rounds } = minimise(from), n = m.names.length, P = new Draw(), T = new Draw(), D = new Draw(), R = new Draw(); if (n > 14) throw new Oops('Up to 14 states fit.'); machine(P, from, v)
  T.table({ id: 'p', side: m.names.slice(1), w: 34, h: 28, size: 14, cells: upTo(n - 1).map(i => upTo(n - 1).map((j): Cell => (j > i ? { fill: 'tint' } : { answer: mark[i + 1][j] ? String(mark[i + 1][j] - 1) : '≡', ...(mark[i + 1][j] ? {} : { fill: 'good', ans: true, bold: true }) }))) }); { const g = T.parts.find(p => p.t === 'grid')!, x = g.t === 'grid' ? g.cols[0] : 0; upTo(n - 1).forEach(j => T.word(m.names[j], x + (g.t === 'grid' ? g.cols.slice(1, j + 1).reduce((a, b) => a + b, 0) + g.cols[j + 1] / 2 : 0), (n - 1) * 28 + 13, { size: 13, bold: true })) }
  R.table({ id: 'r', head: ['Round', 'Groups'], w: 60, h: 28, size: 14, cells: spare(rounds.map((g, i): Cell[] => [String(i), A(g.map(q => `{${q.map(x => m.names[x]).join(', ')}}`).join('  '))]), 1, String) }); machine(D, min, null, { ans: true })
  const gone = from.names.filter(s => !m.names.includes(s)); strip(d, [{ cap: 'Given', d: P }, { cap: 'Pairs told apart, and in which round', d: T }, { cap: 'Round by round', d: R }, { cap: 'The smallest', d: D, ans: true }]); d.say('States in the smallest', min.names.length, true, 'n'); if (gone.length) d.say('Never reached', gone.join(', '), true, 'gone')
}
const lengths = (d: Draw, m: FA, y = 0) => { const c = counts(m, 7); d.table({ y, id: 'len', side: ['Length', 'Strings'], w: 38, h: 26, size: 14, cells: [c.map((_, i) => String(i)), c.map(x => A(String(x)))] }) }
const shortest = (m: FA) => { const r = reach(m), l = [...m.final].map(i => r[i]).filter(Boolean).sort((a, b) => (a === EPS ? 0 : a.length) - (b === EPS ? 0 : b.length) || (a < b ? -1 : 1)); return l[0] ?? 'there is none' }
const expression: Figure['draw'] = (v, d) => {
  const N = thompson(regex(v.s('r'))), D = subsets(N).dfa, m = renamed(minimise(D).min), how = v.s('how'), P = new Draw(), W = new Draw(), T = new Draw(), L = new Draw(); d.word(v.s('r'), 0, -6, { at: 'start', size: 17, bold: true })
  machine(P, how === 'eps' ? N : m, null, { ans: true, across: how === 'eps' ? 74 : 112 }); moves(T, m, 'm'); tried(W, v, m); lengths(L, m)
  strip(d, [{ cap: how === 'eps' ? 'An NFA with ε-moves' : 'The smallest DFA', d: P, ans: true }, { cap: 'Its moves', d: T, ans: true }, { cap: 'Strings', d: W }, { cap: 'How many strings there are', d: L }], { y: 16 }); const dead = alive(m).names.length < m.names.length
  d.say('States in the smallest DFA', m.names.length, true, 'n'); if (dead) d.say('Without the dead state', m.names.length - 1, true, 'n2'); d.say('Shortest string', shortest(m), true, 'short'); if (how === 'eps') d.say('States of this NFA', N.names.length, true, 'nn')
}
const condition: Figure['draw'] = (v, d) => {
  const abc = [...new Set(v.s('abc').replace(/[\s,{}]/g, ''))]; if (!abc.length || abc.length > 6) throw new Oops('Type the symbols, such as a b.')
  const m = language(v.s('s'), abc), r = reach(m), P = new Draw(), T = new Draw(), W = new Draw(), L = new Draw(), re = toRegex(m); for (const [i, l] of lines(`Strings of ${abc.join(', ')} with: ${v.s('s')}`, 15, 640).entries()) d.word(l, 0, -6 + i * 20, { at: 'start', size: 15, bold: true }); if (m.names.length > 26) throw new Oops(`The smallest DFA has ${m.names.length} states, which is more than fits.`)
  machine(P, m, null, { ans: true }); T.table({ id: 'm', head: ['', ...abc, 'Shortest way in'], w: 40, h: 28, size: 14, cells: m.names.map((s, i): Cell[] => [A(marked(m, i)), ...abc.map(c => A(m.names[m.moves.find(x => x.a === i && x.s === c)!.b])), A(r[i])]) }); tried(W, v, m); lengths(L, m); void 0
  strip(d, [{ cap: 'The smallest DFA', d: P, ans: true }, { cap: 'Its moves', d: T, ans: true }, { cap: 'Strings', d: W }, { cap: 'How many strings there are', d: L }], { y: d.box.h + 4 }); d.say('States in the smallest DFA', m.names.length, true, 'n'); d.say('Shortest string', shortest(m), true, 'short'); if (re && re.length < 80) d.say('As an expression', re, true, 're')
}
const output: Figure['draw'] = (v, d) => {
  const raw = machineIn(v.s('m'), v.s('start'), ''), moore = raw.names.length > 0 && v.s('kind') === 'moore', outs = new Map<number, string>(); let m = raw
  if (moore) { const all = v.s('out').split(/[\n;,]+/).map(x => x.trim()).filter(Boolean); for (const o of all) { const q = o.match(/^(\S+?)\s*[/:= ]\s*(\S+)$/); if (!q) throw new Oops('Write what each state gives, as in A 0, B 1.'); outs.set(raw.names.indexOf(q[1]), q[2]) } raw.names.forEach((s, i) => { if (!outs.has(i)) throw new Oops(`Write what ${s} gives, as in ${s} 0.`) }); m = { ...raw } }
  const cut = m.moves.map(x => { const q = x.s.split('/'); if (!moore && q.length !== 2) throw new Oops(`“${x.s}” isn’t clear. Write what goes in and what comes out, as in 0/1.`); return { ...x, in: q[0], out: moore ? outs.get(x.b)! : q[1] } }), abc = [...new Set(cut.map(x => x.in))].sort(), P = new Draw(), T = new Draw(), shown = moore ? { ...m, names: m.names.map((s, i) => `${s}/${outs.get(i)}`) } : m
  net(P, { at: levels(m.names.length, m.moves.map(x => [x.a, x.b] as const), [m.start], 118, 94), names: shown.names, keys: m.names, where: v.at, start: m.start }, arrows(m)); const go = (i: number, c: string) => cut.find(x => x.a === i && x.in === c)
  T.table({ id: 't', head: ['', ...abc.flatMap(c => (moore ? [`on ${c}`] : [`on ${c}`, 'gives'])), ...(moore ? ['Gives'] : [])], w: 46, h: 28, size: 14, cells: m.names.map((s, i): Cell[] => [`${i === m.start ? '→ ' : ''}${s}`, ...abc.flatMap(c => { const x = go(i, c); return moore ? [A(x ? m.names[x.b] : '–')] : [A(x ? m.names[x.b] : '–'), A(x?.out ?? '–')] }), ...(moore ? [A(outs.get(i)!)] : [])]) })
  const w = [...v.s('w').replace(/[\s,]/g, '')].slice(0, 20), at = [m.start], out: string[] = []; for (const c of w) { const x = go(at[at.length - 1], c); if (!x) throw new Oops(`${m.names[at[at.length - 1]]} has no move on ${c}.`); at.push(x.b); out.push(x.out) }
  const R = new Draw(); if (w.length) R.table({ id: 'r', side: ['Input', 'State', 'Output'], w: 34, h: 28, size: 14, cells: [['', ...w], at.map((i, k): Cell => (k ? A(m.names[i]) : m.names[i])), [moore ? A(outs.get(m.start)!) : '', ...out.map(x => A(x))]] })
  // As a Moore machine a state is needed for every output it is entered with.
  const pairs = new Set(cut.map(x => `${x.b}/${x.out}`)), first = [...pairs].some(p => p.startsWith(`${m.start}/`)) ? 0 : 1; strip(d, [{ cap: '', d: P }, { cap: 'Moves', d: T }, { cap: 'What comes out', d: R }]); if (w.length) d.say('Output', (moore ? outs.get(m.start)! : '') + out.join(''), true, 'o'); if (!moore) d.say('States as a Moore machine', pairs.size + first, true, 'moore')
}
const stack: Figure['draw'] = (v, d) => {
  const m = machineIn(v.s('m').replace(/^(\S+)\s*(?:->|→)\s*(\S+)\s*:?\s*(.+)$/gm, '$1 -> $2 : $3'), v.s('start'), v.s('final'), true), by = v.s('by') as 'final' | 'empty', tidy = { ...m, moves: m.moves.map(x => ({ ...x, s: x.s.replace(/\s*,\s*/, ', ').replace(/\s*(?:->|→|\/)\s*/, ' / ') })) }, P = new Draw(), W = new Draw(); machine(P, tidy, v, { join: '\n', across: 150 })
  const w = v.s('w').split(/[,\n]+/).map(x => x.trim()).filter(Boolean).slice(0, 10); if (w.length) W.table({ id: 'w', head: ['String', 'Accepted?'], w: 70, h: 28, size: 14, cells: w.map((s): Cell[] => { const r = pdaAccepts(m, s === EPS ? '' : s, v.s('z') || 'Z', by); return [s, A(r === null ? 'too many ways' : r ? 'yes' : 'no', { cycle: ['yes', 'no'] })] }) }); strip(d, [{ cap: '', d: P }, { cap: 'Strings', d: W }])
  d.say('On an arrow', 'what is read, what is on top / what is put there instead', false)
}
const cells = (d: Draw, t: string[], at: number, x: number, y: number, o: { id: string; w?: number; hide?: boolean; state?: string }) => { const w = o.w ?? 30; t.forEach((c, i) => d.slot(`${o.id}${i}`, x + i * w, y, w, 28, o.hide ? { answer: c } : c ? { given: c } : {})); d.grid(x, y, t.map(() => w), [28]); d.path([[x + (at + 0.5) * w, y + 30], [x + (at + 0.5) * w - 6, y + 40], [x + (at + 0.5) * w + 6, y + 40]], { shut: true, fill: 'key', w: 0, ans: o.hide }); if (o.state !== undefined) d.word(o.state, x + (at + 0.5) * w + 12, y + 37, { at: 'start', size: 13, bold: true, c: 'key', ans: o.hide }) }
const tape: Figure['draw'] = (v, d) => {
  const w = v.s('w').replace(/\s/g, ''), rules = v.s('m'); if (!rules) { const n = Math.max(v.n('n'), w.length), t = upTo(n).map(i => w[i] ?? ''); cells(d, t, 0, 0, 0, { id: 't', state: v.s('start') || 'q0' }); if (v.b('stack')) { const h = 6; for (const i of upTo(h)) d.slot(`s${i}`, n * 30 + 60, -90 + i * 28, 54, 28); d.path([[n * 30 + 60, -96], [n * 30 + 60, -90 + h * 28], [n * 30 + 114, -90 + h * 28], [n * 30 + 114, -96]]); for (const i of upTo(h - 1)) d.line([n * 30 + 60, -62 + i * 28], [n * 30 + 114, -62 + i * 28], { c: 'hair', w: 1 }); d.word('Stack', n * 30 + 87, -108, { size: 13, c: 'rule' }) } return }
  const halt = wordsOf(v.s('halt')), { shots, end } = turing(rules, w, v.s('start'), halt), most = 16, show = shots.length > most ? [...shots.slice(0, most - 1), shots[shots.length - 1]] : shots, lo = Math.min(...show.map(s => s.from)), hi = Math.max(...show.map(s => s.from + s.tape.length))
  const grid = (s: (typeof shots)[0]) => upTo(hi - lo).map(i => { const c = s.tape[i + lo - s.from]; return c === undefined || c === '_' ? '␣' : c })
  show.forEach((s, k) => { const col = Math.floor(k / 8), x = 34 + col * ((hi - lo) * 30 + 90), y = (k % 8) * 48; d.word(String(k === most - 1 && shots.length > most ? shots.length - 1 : k), x - 10, y + 14, { at: 'end', size: 12.5, c: 'rule', ans: k > 0 }); cells(d, grid(s), s.at + s.from - lo, x, y, { id: `k${k}-`, state: s.state, hide: k > 0 }) })
  if (shots.length <= most - 2) for (const k of [show.length, show.length + 1]) d.grid(34 + Math.floor(k / 8) * ((hi - lo) * 30 + 90), (k % 8) * 48, upTo(hi - lo).map(() => 30), [28])
  const last = shots[shots.length - 1], left = last.tape.join('').replace(/^_+|_+$/g, '').replace(/_/g, '␣'); d.say('Moves', end === 'long' ? `more than ${shots.length - 1}` : shots.length - 1, true, 'n'); d.say('It ends', end === 'halt' ? `in ${last.state}` : end === 'stuck' ? `in ${last.state}, with no move left` : 'not so far', true, 'end'); d.say('Left on the tape', left || 'nothing', true, 'tape')
}

/* ---------- languages ---------- */

const NEST = [['Regular', 'finite automaton', 'a*b*'], ['Deterministic context-free', 'deterministic PDA', 'aⁿbⁿ'], ['Context-free', 'PDA', 'wwᴿ'], ['Context-sensitive', 'linear bounded automaton', 'aⁿbⁿcⁿ'], ['Recursive (decidable)', 'Turing machine that always halts', 'pairs of equal regexes with powers'], ['Recursively enumerable', 'Turing machine', 'the halting problem'], ['Not even that', 'no machine', 'the complement of that']] as const
const chomsky: Figure['draw'] = (v, d) => {
  const n = NEST.length, W = 520, H = 54; NEST.forEach(([name, by, eg], i) => { const k = n - 1 - i, x = k * 14, y = k * H * 0, w = W - k * 28, h = 40 + i * H + 0; void y; const top = (n - 1 - i) * H; if (i < n - 1) d.rect(x, top, w, h + 8, { r: 16, w: 1.5, ...(i === 0 && { fill: 'tint' }) }); else d.word('', 0, 0); d.word(name, x + 16, top + 16, { at: 'start', size: 14, bold: true }); if (v.b('by')) d.word(by, x + 16, top + 34, { at: 'start', size: 12.5, c: 'rule' }); d.slot(`l${i}`, x + w * 0.56, top + 8, w * 0.44 - 14, 28, { answer: eg, line: true, size: 14 }) }); d.tell('Each holds all those inside it. On the right is a language that is in it, but in none of those inside.')
}
const KINDS = ['Regular', 'DCFL', 'CFL', 'CSL', 'Recursive', 'RE']
const CLOSED: [string, string][] = [['Union', 'YNYYYY'], ['Intersection', 'YNNYYY'], ['Complement', 'YYNYYN'], ['Difference', 'YNNYYN'], ['Concatenation', 'YNYYYY'], ['Kleene star', 'YNYYYY'], ['Reversal', 'YNYYYY'], ['With a regular set: union', 'YYYYYY'], ['With a regular set: intersection', 'YYYYYY'], ['Homomorphism', 'YNYNNY'], ['Homomorphism without ε', 'YNYYYY'], ['Inverse homomorphism', 'YYYYYY']]
const DECIDED: [string, string][] = [['Is w in L?', 'YYYYYN'], ['Is L empty?', 'YYYNNN'], ['Is L finite?', 'YYYNNN'], ['Is L everything, Σ*?', 'YYNNNN'], ['Are L₁ and L₂ equal?', 'YYNNNN'], ['Is L₁ within L₂?', 'YNNNNN'], ['Do they share nothing?', 'YNNNNN'], ['Is L regular?', 'YYNNNN'], ['Is the complement of the same kind?', 'YYNYYN']]
const grid = (list: [string, string][], what: string): Figure['draw'] => (_, d) => { d.table({ head: KINDS, side: list.map(x => x[0]), corner: what, w: 62, h: 30, size: 14, cells: list.map(([, s]) => [...s].map(c => A(c === 'Y' ? 'yes' : 'no', { cycle: ['yes', 'no'], c: c === 'Y' ? undefined : 'wrong' }))) }) }
const pumped: Figure['draw'] = (v, d) => {
  const s = [...v.s('s').replace(/\s/g, '')], cf = v.b('cf'), cut = (cf ? [v.n('a'), v.n('b'), v.n('c'), v.n('e')] : [v.n('a'), v.n('b')]), names = cf ? ['u', 'v', 'w', 'x', 'y'] : ['x', 'y', 'z'], parts: string[][] = []; let i = 0; if (!s.length || s.length > 24) throw new Oops('Type a string of up to 24 letters.')
  for (const k of cut) { parts.push(s.slice(i, i + k)); i += k } parts.push(s.slice(i)); if (i > s.length) throw new Oops('The parts are longer than the string.')
  let x = 0; const w = 28, spin = cf ? [1, 3] : [1]; parts.forEach((p, k) => { p.forEach((c, j) => { d.rect(x + j * w, 0, w, 32, { w: 0, r: 0, fill: spin.includes(k) ? 'wash0' : 'tint' }); d.slot(`c${k}-${j}`, x + j * w, 0, w, 32, { given: c }) }); if (p.length) { d.grid(x, 0, p.map(() => w), [32]); d.path([[x + 2, 40], [x + 2, 46], [x + p.length * w - 2, 46], [x + p.length * w - 2, 40]], { c: 'rule', w: 1.2 }) } d.word(names[k], x + (p.length * w) / 2, 58, { size: 15, bold: true, c: spin.includes(k) ? 'key' : 'ink' }); x += p.length * w + 10 })
  d.table({ y: 82, id: 'p', head: ['i', cf ? 'u vⁱ w xⁱ y' : 'x yⁱ z', 'In the language?'], w: 60, h: 28, size: 14, cells: upTo(4).map((n): Cell[] => [String(n), A(parts.map((p, k) => (spin.includes(k) ? p.join('').repeat(n) : p.join(''))).join('') || EPS), { cycle: ['yes', 'no'] }]) }); d.say('Choose the string so that', cf ? 'wherever |vwx| ≤ p falls, some i breaks it' : 'the first p letters are all alike, as |xy| ≤ p', false)
}

/* ---------- grammars ---------- */

const G_EXPR = 'E -> E + E | E * E | ( E ) | id'
const twigOf = (l: Leaf): Twig => ({ s: l.s, box: !l.kids, ...(l.kids ? { kids: l.kids.map(twigOf) } : {}) })
export const treeOf = (l: Leaf, o = {}) => { const d = new Draw(); trunk(d, twigOf(l), { r: 14, tall: 44, gap: 9, size: 14, ...o }); return d }
export function rules(d: Draw, l: string[], y = 0) { l.forEach((s, i) => d.word(s, 0, y + i * 22, { at: 'start', size: 15 })) }
const parse: Figure['draw'] = (v, d) => {
  const g = grammarIn(v.s('g')), w = wordsIn(g, v.s('w')); if (w.length > 14) throw new Oops('Up to 14 symbols fit.')
  const r = parses(g, w), G = new Draw(); rules(G, sayAll(g)); G.word(sayRight(w), 0, g.vars.length * 22 + 14, { at: 'start', size: 16, bold: true }); strip(d, [{ cap: 'Grammar', d: G }, ...r.trees.map((t, i) => ({ cap: i ? `Another, ${i + 1}` : 'Parse tree', d: treeOf(t), ans: true, quiet: i > 0 }))])
  if (!r.count) { d.tell('The grammar doesn’t make this string.'); return } d.say('Parse trees', r.loops ? 'without end' : r.count, true, 'n'); d.say('So for this string it is', r.count > 1 || r.loops ? 'ambiguous' : 'not ambiguous', true, 'amb'); d.say('Leftmost derivation', derivation(r.trees[0]).join(' ⇒ '), true, 'left'); d.say('Rightmost derivation', derivation(r.trees[0], true).join(' ⇒ '), true, 'right')
}
const cykTable: Figure['draw'] = (v, d) => {
  const g = grammarIn(v.s('g')), w = wordsIn(g, v.s('w')), n = w.length; if (!n) throw new Oops('Type a string of at least one symbol.'); const V = cyk(g, w); if (n > 10) throw new Oops('Up to 10 symbols fit.'); const W = Math.max(50, ...V.flat().map(s => wide(s.join(', '), 14) + 14)), h = 32, G = new Draw(); rules(G, sayAll(g)); const T = new Draw()
  V.forEach((r, l) => r.forEach((s, i) => { const y = (n - 1 - l) * h; T.rect(i * W, y, W, h, { r: 0 }); if (l === n - 1) T.rect(i * W, y, W, h, { r: 0, w: 0, fill: s.includes(g.start) ? 'good' : 'bad', ans: true }); T.slot(`k${l}-${i}`, i * W, y, W, h, { answer: s.join(', ') || '–', size: 14 }) })); w.forEach((c, i) => T.word(c, (i + 0.5) * W, n * h + 14, { bold: true })); V.forEach((_, l) => T.word(String(l + 1), -12, (n - 1 - l + 0.5) * h, { size: 12, c: 'faint' }))
  strip(d, [{ cap: 'Grammar', d: G }, { cap: 'By length, from the bottom', d: T }]); d.say('In the language', V[n - 1][0].includes(g.start) ? 'yes' : 'no', true, 'in'); d.say('Steps in a derivation of it', 2 * n - 1, true, 'steps')
}
const normal: Figure['draw'] = (v, d) => {
  const g = grammarIn(v.s('g')), l = toCnf(g), G = new Draw(); rules(G, sayAll(g)); strip(d, [{ cap: 'Given', d: G }, ...l.map((s, i) => { const D = new Draw(); rules(D, sayAll(s.g)); return { cap: `${i + 1}. ${s.what}`, d: D, ans: true, quiet: true } })], { gap: 44 }); d.say('Rules in the end', (l[l.length - 1]?.g ?? g).prods.length, true, 'n'); d.say('Steps for a string of n letters', '2n − 1', true, 'steps')
}
const ENDS_AB = 'q0 a q1\nq0 b q0\nq1 a q1\nq1 b q2\nq2 a q1\nq2 b q0', AUTO = (m: string, f: string, start = 'q0') => [long('m', 'Arrows', m, 'One to a line, as in q0 a q1. Write ε for none.'), text('start', 'Start', start), text('final', 'Final', f)]
export const TOC: Figure[] = [
  { id: 'automaton', name: 'Finite automaton', in: 'toc', also: ['cd'], words: 'dfa nfa state diagram transition table fsm accept string regular expression', answers: true, asks: [...AUTO(ENDS_AB, 'q2'), text('w', 'Strings to try', 'ab, abb, bab')], draw: automaton },
  { id: 'nfadfa', name: 'NFA to DFA', in: 'toc', also: ['cd'], words: 'subset construction epsilon closure powerset determinise', answers: true, asks: AUTO('q0 a q0\nq0 b q0\nq0 a q1\nq1 b q2', 'q2'), draw: determin },
  { id: 'mindfa', name: 'Smallest DFA', in: 'toc', also: ['cd'], words: 'minimise minimal minimisation minimization dfa table filling myhill nerode equivalent states partition', answers: true, asks: AUTO('A 0 B\nA 1 F\nB 0 G\nB 1 C\nC 0 A\nC 1 C\nD 0 C\nD 1 G\nE 0 H\nE 1 F\nF 0 C\nF 1 G\nG 0 G\nG 1 E\nH 0 G\nH 1 C', 'C', 'A'), draw: smallest },
  { id: 'regex', name: 'Expression to automaton', in: 'toc', also: ['cd'], words: 'regular expression regex dfa thompson minimal states strings of length', answers: true, asks: [text('r', 'Expression', '(a + b)*abb', 'As in a*(b + c)a, with ε for the empty string'), pick('how', 'Draw', 'min', [['min', 'the smallest DFA'], ['eps', 'an NFA with ε-moves']]), text('w', 'Strings to try', 'abb, aabb, ab')], draw: expression },
  { id: 'condition', name: 'DFA for a condition', in: 'toc', words: 'minimum number of states divisible by ends with contains substring length mod count language', answers: true, asks: [text('s', 'The strings', '#a mod 2 = 0 and #b mod 3 = 0', 'As in ends with ab, not contains aba, starts with b, length >= 3, value divisible by 3, 3rd from the right is a, matches a*b*; with and, or, not'), text('abc', 'Symbols', 'a b'), text('w', 'Strings to try', '')], draw: condition },
  { id: 'mealy', name: 'Mealy and Moore machine', in: 'toc', also: ['logic'], words: 'finite state machine with output transducer state table', answers: true, asks: [pick('kind', 'Kind', 'mealy', [['mealy', 'Mealy'], ['moore', 'Moore']]), long('m', 'Arrows', 'A 0/0 A\nA 1/1 B\nB 0/1 B\nB 1/0 B', 'Mealy: A 0/1 B. Moore: A 0 B'), text('out', 'States give', 'A 0, B 1', undefined, v => v.s('kind') === 'moore'), text('start', 'Start', 'A'), text('w', 'Input', '01100')], draw: output },
  { id: 'pda', name: 'Pushdown automaton', in: 'toc', words: 'pda stack context free npda dpda push pop', answers: true, asks: [long('m', 'Arrows', 'q0 -> q0 : a, Z / AZ\nq0 -> q0 : a, A / AA\nq0 -> q1 : b, A / ε\nq1 -> q1 : b, A / ε\nq1 -> q2 : ε, Z / Z', 'As in q0 -> q1 : a, Z / AZ'), text('start', 'Start', 'q0'), text('final', 'Final', 'q2'), text('z', 'At the bottom', 'Z'), pick('by', 'Accepts by', 'final', [['final', 'final state'], ['empty', 'empty stack']]), text('w', 'Strings to try', 'aabb, aab, ab')], draw: stack },
  { id: 'turing', name: 'Turing machine', in: 'toc', words: 'tape head moves configuration tm halting', answers: true, asks: [long('m', 'Moves', 'q0 0 -> q0 0 R\nq0 1 -> q0 1 R\nq0 _ -> q1 _ L\nq1 1 -> q1 0 L\nq1 0 -> qf 1 S\nq1 _ -> qf 1 S', 'As in q0 a -> q1 b R, with _ for a blank'), text('w', 'On the tape', '1011'), text('start', 'Start', 'q0'), text('halt', 'Halts in', 'qf')], draw: tape },
  { id: 'tape', name: 'Tape and stack', in: 'toc', also: ['blank'], words: 'blank tape head cells pushdown input', asks: [num('n', 'Cells', 12, 4, 20), text('w', 'On the tape', ''), text('start', 'State', 'q0'), tick('stack', 'With a stack', true)], draw: tape },
  { id: 'chomsky', name: 'Classes of languages', in: 'toc', words: 'chomsky hierarchy regular context free sensitive recursive enumerable decidable', answers: true, asks: [tick('by', 'With their machines', true)], draw: chomsky },
  { id: 'closure', name: 'Closure properties', in: 'toc', words: 'closed under union intersection complement concatenation star reversal homomorphism', answers: true, draw: grid(CLOSED, 'Closed under') },
  { id: 'decidable', name: 'What can be decided', in: 'toc', words: 'decidable undecidable problems membership emptiness equivalence finiteness', answers: true, draw: grid(DECIDED, 'Question') },
  { id: 'pumping', name: 'Pumping lemma', in: 'toc', words: 'not regular not context free proof xyz uvwxy', answers: true, asks: [text('s', 'The string', 'aaaabbbb'), tick('cf', 'For context-free languages', false), num('a', 'Letters in x (or u)', 1, 0, 20), num('b', 'Letters in y (or v)', 2, 0, 20), num('c', 'Letters in w', 1, 0, 20, v => v.b('cf')), num('e', 'Letters in x', 2, 0, 20, v => v.b('cf'))], draw: pumped },
  { id: 'parse', name: 'Parse trees of a string', in: 'toc', also: ['cd'], words: 'grammar derivation leftmost rightmost ambiguous ambiguity context free', answers: true, asks: [long('g', 'Grammar', G_EXPR, 'As in S -> a S b | ε'), text('w', 'String', 'id + id * id')], draw: parse },
  { id: 'cyk', name: 'CYK table', in: 'toc', words: 'membership chomsky normal form dynamic programming', answers: true, asks: [long('g', 'Grammar', 'S -> A B | B C\nA -> B A | a\nB -> C C | b\nC -> A B | a', 'Rules have to be A → BC or A → a'), text('w', 'String', 'baaba')], draw: cykTable },
  { id: 'cnf', name: 'Grammar to Chomsky normal form', in: 'toc', words: 'cnf simplification null unit useless productions', answers: true, asks: [long('g', 'Grammar', 'S -> A S B | ε\nA -> a A S | a\nB -> S b S | A | b b', 'As in S -> a S b | ε')], draw: normal },
]

