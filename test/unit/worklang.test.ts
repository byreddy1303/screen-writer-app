// Machines, regular expressions, grammars and small programs, tried on every short string and with many inputs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as C from '../../src/ready/work/code.ts'
import * as G from '../../src/ready/work/grammar.ts'
import * as M from '../../src/ready/work/machines.ts'
import { chance, upTo, words } from './workhelp.ts'

const takes = (m: M.FA, w: string) => M.accepts(m, [...w]), short = words(['a', 'b'], 6), ends = words(['a', 'b'], 10)
const machine = (r: ReturnType<typeof chance>, eps = true): M.FA => { const n = 1 + r.int(5), moves = upTo(2 + r.int(9)).map(() => ({ a: r.int(n), b: r.int(n), s: r.of(eps ? ['a', 'a', 'b', 'b', M.EPS] : ['a', 'b']) })); return { names: upTo(n).map(i => `q${i}`), start: 0, final: new Set(upTo(n).filter(() => !r.int(3))), moves, abc: ['a', 'b'] } }
/** By following every way at once, on its own. */
const walk = (m: M.FA, w: string) => { const go = (s: Set<number>) => { let n = 0; while (n !== s.size) { n = s.size; for (const x of m.moves) if (x.s === M.EPS && s.has(x.a)) s.add(x.b) } return s }; let s = go(new Set([m.start])); for (const c of w) s = go(new Set(m.moves.filter(x => x.s === c && s.has(x.a)).map(x => x.b))); return [...s].some(i => m.final.has(i)) }
test('machines: the DFA, the smallest DFA and the expression all take the same strings', () => {
  const r = chance(7)
  for (let n = 0; n < 350; n++) {
    const m = machine(r), want = short.map(w => walk(m, w)), d = M.subsets(m).dfa, k = M.minimise(d).min; assert.deepEqual(short.map(w => takes(m, w)), want); assert.ok(M.isDfa(d) && M.isDfa(k)); assert.deepEqual(short.map(w => walk(d, w)), want); assert.deepEqual(short.map(w => walk(k, w)), want)
    // As few states as there are ways for the rest of a string to go.
const go = d.names.map((_, i) => ['a', 'b'].map(s => d.moves.find(x => x.a === i && x.s === s)!.b)), tail = (i: number, w: string) => { for (const c of w) i = go[i][c === 'a' ? 0 : 1]; return d.final.has(i) ? 1 : 0 }, long = d.names.length > 9 ? ends : short; assert.equal(k.names.length, new Set(d.names.map((_, i) => long.map(w => tail(i, w)).join(''))).size)
    const e = M.toRegex(k); if (e && e !== '∅') { const t = M.thompson(M.regex(e)); assert.deepEqual(short.map(w => walk(t, w)), want, e) } else if (e) assert.ok(!want.includes(true))
    const c = M.counts(k, 6); assert.deepEqual(c.map(Number), upTo(7).map(l => short.filter((w, i) => w.length === l && want[i]).length))
    M.reach(k).forEach((w, i) => { const s = w === M.EPS ? '' : w; let q = k.start; for (const x of s) q = k.moves.find(z => z.a === q && z.s === x)!.b; assert.equal(q, i) })
  }
})
test('an expression is made shorter only where it says the same', () => {
  const e = (t: string, f: string) => M.toRegex(M.machineIn(t, '0', f)); assert.equal(e('0 a 1\n1 b 2\n2 a 3\n3 b 3', '0 3'), 'ε + abab*'); assert.equal(e('0 a 0', '0'), 'a*'); assert.equal(e('0 a 1\n1 b 0', '0'), '(ab)*'); assert.equal(e('0 a 1\n0 b 1\n1 c 0', '0'), '((a + b)c)*'); assert.equal(e('0 a 0\n0 b 0', '0'), '(a + b)*')
})
test('regular expressions mean what they mean elsewhere', () => {
  const r = chance(13), make = (d: number): [string, string] => { if (!d || !r.int(4)) { const s = r.of(['a', 'b', 'a', 'b', 'ε']); return [s, s === 'ε' ? '(?:)' : s] } const k = r.int(5), [a, x] = make(d - 1), [b, y] = make(d - 1); return k < 2 ? [`(${a})(${b})`, `(?:${x})(?:${y})`] : k < 4 ? [`(${a} ${r.of(['+', '|', '∪'])} ${b})`, `(?:${x}|${y})`] : [`(${a})${r.of(['*', '^*'])}`, `(?:${x})*`] }
  for (let n = 0; n < 400; n++) { const [s, js] = make(4), m = M.thompson(M.regex(s)), e = new RegExp(`^(?:${js})$`); assert.deepEqual(short.map(w => walk(m, w)), short.map(w => e.test(w)), s) }
  const is = (s: string, w: string) => walk(M.thompson(M.regex(s)), w); assert.ok(is('(a+b)*abb', 'babb')); assert.ok(is('a+', 'aaa') && !is('a+', '')); assert.ok(is('a^3b', 'aaab') && !is('a^3b', 'aab')); assert.throws(() => M.regex('(a+b'))
})
test('languages said in words', () => {
  const of = (s: string, f: (w: string) => boolean) => { const m = M.language(s, ['a', 'b']); assert.deepEqual(short.map(w => takes(m, w)), short.map(f), s); return m.names.length }, n = (w: string, c: string) => w.split(c).length - 1
  assert.equal(of('#a mod 2 = 0 and #b mod 3 = 1', w => n(w, 'a') % 2 === 0 && n(w, 'b') % 3 === 1), 6); assert.equal(of('ends with ab', w => w.endsWith('ab')), 3); assert.equal(of('contains aba', w => w.includes('aba')), 4); assert.equal(of('does not contain aa', w => !w.includes('aa')), 3)
  assert.equal(of('3rd from the right is a', w => w.at(-3) === 'a'), 8); assert.equal(of('starts with ab or length >= 4', w => w.startsWith('ab') || w.length >= 4), M.language('length >= 4 or starts with ab', ['a', 'b']).names.length); of('length mod 3 != 0', w => w.length % 3 !== 0); of('matches (a+b)*bb', w => w.endsWith('bb')); of('2nd symbol is b', w => w[1] === 'b')
  const m = M.language('value divisible by 5', ['0', '1']); assert.equal(m.names.length, 5); for (const w of words(['0', '1'], 8)) assert.equal(takes(m, w), (w ? parseInt(w, 2) : 0) % 5 === 0)
})
test('with a stack, and with a tape', () => {
  const p = M.machineIn('q0 -> q0 : a, Z / AZ\nq0 -> q0 : a, A / AA\nq0 -> q1 : b, A / ε\nq1 -> q1 : b, A / ε\nq1 -> q2 : ε, Z / Z', 'q0', 'q2', true); for (const w of words(['a', 'b'], 8)) assert.equal(M.pdaAccepts(p, w, 'Z', 'final'), /^a+b+$/.test(w) && w.split('a').length === w.split('b').length, w)
  const t = M.turing('q0 1 -> q0 0 R\nq0 0 -> q0 1 R\nq0 _ -> h _ N', '1011', 'q0', ['h']); assert.equal(t.end, 'halt'); assert.equal(t.shots.at(-1)!.tape.join('').replace(/_/g, ''), '0100')
})

const word = words(['a', 'b'], 5), inL = (g: G.Gram, w: string) => { const r = G.parses(g, [...w]); return r.count > 0 || r.loops }
/** Rules made up by chance, always with something to say. */
const made = (r: ReturnType<typeof chance>, none: number) => { const V = ['S', 'A', 'B'].slice(0, 1 + r.int(3)), prods = V.flatMap(a => upTo(1 + r.int(3)).map(() => ({ a, b: r.int(none) ? upTo(1 + r.int(3)).map(() => r.of([...V, 'a', 'b', 'a', 'b'])) : [] as string[] }))); return G.gram(prods.filter((p, i) => prods.findIndex(q => q.a === p.a && q.b.join() === p.b.join()) === i), 'S') }
/** What it derives, by rewriting: sets of short strings that grow until nothing new comes. */
const grows = (g: G.Gram, most: number) => { const L = new Map(g.vars.map(v => [v, new Set<string>()])); for (let more = true; more;) { more = false; for (const p of g.prods) { let now = new Set(['']); for (const x of p.b) { const next = new Set<string>(); for (const u of now) for (const v of L.get(x) ?? [x]) if (u.length + v.length <= most) next.add(u + v); now = next } for (const w of now) if (!L.get(p.a)!.has(w)) { L.get(p.a)!.add(w); more = true } } } return L }
test('grammars: what they derive, and that every way of tidying them keeps it', () => {
  const r = chance(19); let cnf = 0
  for (let n = 0; n < 260; n++) {
    const g = made(r, 5), L = grows(g, 5).get('S')!; for (const w of word) assert.equal(inL(g, w), L.has(w), `${G.sayAll(g)} on “${w}”`)
    const same = (h: G.Gram, what: string) => { const K = grows(h, 5).get(h.start) ?? new Set(); assert.deepEqual([...K].sort(), [...L].sort(), `${what}: ${G.sayAll(g)} became ${G.sayAll(h)}`) }
    if (!g.prods.some(p => p.b.length === 1 && p.b[0] === p.a) && L.size) same(G.noLeft(g), 'left recursion'); same(G.factored(g), 'factoring'); if (L.size) same(G.useful(g), 'useful')
    if (!L.size) continue; const steps = G.toCnf(g); for (const s of steps) same(s.g, s.what); const last = steps.at(-1)?.g ?? g; if (last.prods.some(p => p.b.length)) { cnf++; for (const w of word) if (w) assert.equal(G.cyk(last, [...w]).at(-1)![0].includes(last.start), L.has(w), `${G.sayAll(last)} on ${w}`) }
    for (const a of g.vars) assert.equal(G.nullables(g).has(a), grows(g, 0).get(a)!.has(''))
  }
  assert.ok(cnf > 100)
})
test('FIRST and FOLLOW, by which symbol leads to which', () => {
  const r = chance(29)
  for (let n = 0; n < 500; n++) {
    const g = G.useful(made(r, 4)); if (!g.prods.length) continue; const S = G.setsOf(g), none = grows(g, 0), empty = (x: string) => !!none.get(x)?.has(''), all = (b: string[]) => b.every(empty)
    // From a head to everything a string of it may begin with, step by step.
    const lead = (from: string) => { const seen = new Set([from]); for (const v of seen) for (const p of g.prods) if (p.a === v) p.b.forEach((x, i) => { if (all(p.b.slice(0, i))) seen.add(x) }); return seen }, first = (a: string) => [...[...lead(a)].filter(x => !g.vars.includes(x)), ...(empty(a) ? ['ε'] : [])].sort()
    for (const a of g.vars) assert.deepEqual([...S.first.get(a)!].sort(), first(a), `FIRST(${a}) of ${G.sayAll(g)}`)
    const follow = (a: string) => { const heads = new Set([a]), out = new Set<string>(); for (const v of heads) { if (v === g.start) out.add('$'); for (const p of g.prods) p.b.forEach((x, i) => { if (x !== v) return; const rest = p.b.slice(i + 1); rest.forEach((y, k) => { if (all(rest.slice(0, k))) for (const t of g.vars.includes(y) ? first(y) : [y]) if (t !== 'ε') out.add(t) }); if (all(rest)) heads.add(p.a) }) } return [...out].sort() }
    for (const a of g.vars) assert.deepEqual([...S.follow.get(a)!].sort(), follow(a), `FOLLOW(${a}) of ${G.sayAll(g)}`)
  }
})
test('how many trees a string has, and when there is no end to them', () => {
  const r = chance(67)
  for (let n = 0; n < 200; n++) {
    const g = made(r, 6), none = grows(g, 0), deep = (x: string) => !!none.get(x)?.has(''), over = new Set<string>(); for (const a of g.vars) { const seen = new Set<string>(), q = [a]; for (const v of q) for (const p of g.prods) if (p.a === v) p.b.forEach((x, i) => { if (g.vars.includes(x) && p.b.every((y, k) => k === i || deep(y)) && !seen.has(x)) { seen.add(x); q.push(x) } }); if (seen.has(a)) over.add(a) }
    if (over.size) continue; for (const w of word.filter(x => x.length < 5)) { // as nothing goes round, every tree is found by trying all of them
      const memo = new Map<string, number>(), trees = (a: string, i: number, j: number): number => { const k = `${a}${i}${j}`, v = memo.get(k); if (v !== undefined) return v; const c = g.prods.filter(p => p.a === a).reduce((s, p) => s + seq(p.b, i, j), 0); memo.set(k, c); return c }, L = grows(g, 4), seq = (b: string[], i: number, j: number): number => { if (!b.length) return +(i === j); let s = 0; for (let m = i; m <= j; m++) { const part = w.slice(i, m); if (g.vars.includes(b[0]) ? !L.get(b[0])!.has(part) : part !== b[0]) continue; const rest = b.slice(1), can = (x: string[], p: number): boolean => (x.length ? upTo(j - p + 1).some(d => (g.vars.includes(x[0]) ? L.get(x[0])!.has(w.slice(p, p + d)) : w.slice(p, p + d) === x[0]) && can(x.slice(1), p + d)) : p === j); if (!can(rest, m)) continue; s += (g.vars.includes(b[0]) ? trees(b[0], i, m) : 1) * seq(rest, m, j) } return s }
      const p = G.parses(g, [...w]); assert.equal(p.count, trees('S', 0, w.length), `${G.sayAll(g)} on “${w}”`); assert.equal(p.loops, false, `${G.sayAll(g)} on “${w}”`)
    }
  }
  assert.ok(G.parses(G.grammarIn('S->SS|a|ε'), ['a']).loops); assert.equal(G.parses(G.grammarIn('S->AS|b\nA->a'), ['a', 'a', 'b']).loops, false); assert.equal(G.parses(G.grammarIn('S->SA|b\nA->a'), ['b', 'a', 'a']).loops, false)
})
test('a table without clashes takes just what the grammar derives', () => {
  const r = chance(37), n = { ll1: 0, lr0: 0, slr: 0, lalr: 0, clr: 0 }; let order = 0
  for (let k = 0; k < 700; k++) {
    const g = G.useful(made(r, 4)); if (!g.prods.length || g.prods.some(p => p.b.length === 1 && p.b[0] === p.a)) continue; let s: ReturnType<typeof G.suits>; try { s = G.suits(g) } catch { continue } const L = grows(g, 5).get('S')!; if (L.size < 2) continue; order++
    // Each kind can do at least what the one before can, and none does what an ambiguous grammar asks.
    if (s.lr0) assert.ok(s.slr); if (s.slr) assert.ok(s.lalr); if (s.lalr) assert.ok(s.clr); if (s.ll1) assert.ok(s.clr, G.sayAll(g).join('; ')); if (word.some(w => { const p = G.parses(g, [...w]); return p.count > 1 || p.loops })) assert.ok(!s.clr && !s.ll1, G.sayAll(g).join('; '))
    for (const kind of ['lr0', 'slr', 'lalr', 'clr'] as const) if (s[kind]) { n[kind]++; const t = G.lr(g, kind); for (const w of word) assert.equal(G.lrRun(t, [...w]).ok, L.has(w), `${kind} ${G.sayAll(g)} on “${w}”`) }
    if (s.ll1) { n.ll1++; for (const w of word) assert.equal(G.llRun(g, [...w]).ok, L.has(w), `LL(1) ${G.sayAll(g)} on “${w}”`) }
  }
  assert.ok(order > 200 && Object.values(n).every(x => x > 10), JSON.stringify(n))
})
test('grammars that books work through', () => {
  const E = G.grammarIn('E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id'); assert.equal(G.lr(E, 'lr0').states.length, 12); assert.equal(G.lr(E, 'clr').states.length, 22); assert.equal(G.lr(E, 'lalr').states.length, 12); assert.deepEqual(G.suits(E), { ll1: false, lr0: false, slr: true, lalr: true, clr: true }); assert.ok(G.suits(G.noLeft(E)).ll1)
  const c = G.grammarIn('S->CC, C->cC|d'); assert.deepEqual((['lr0', 'slr', 'lalr', 'clr'] as const).map(k => G.lr(c, k).states.length), [7, 7, 7, 10]); assert.deepEqual(G.suits(G.grammarIn('S -> L = R | R\nL -> * R | id\nR -> L')), { ll1: false, lr0: false, slr: false, lalr: true, clr: true }); assert.deepEqual(G.suits(G.grammarIn('S -> a A d | b B d | a B e | b A e\nA -> c\nB -> c')), { ll1: false, lr0: false, slr: false, lalr: false, clr: true })
  assert.deepEqual(G.cyk(G.grammarIn('S->AB|BC\nA->BA|a\nB->CC|b\nC->AB|a'), [...'baaba']).at(-1)![0], ['S', 'A', 'C']); assert.equal(G.parses(G.grammarIn('E->E+E|E*E|id'), ['id', '+', 'id', '+', 'id', '+', 'id']).count, 5); assert.equal(G.parses(G.grammarIn('S->SS|a'), [...'aaaaa']).count, 14)
})

const run = (code: string[], at: Record<string, number>) => { const v = { ...at }; for (const l of code) { const [x, e] = l.split(/=(.*)/s); v[x.trim()] = Function(...Object.keys(v), `return ${e.replace(/[A-Za-z_]\w*/g, n => n)}`)(...Object.values(v)) as number } return v }
test('small programs mean the same after every step', () => {
  const r = chance(43), names = [...'abcdef'], one = () => (r.int(5) ? r.of(names) : String(r.int(3))), line = () => { const k = r.int(6); return `${r.of(names)} = ${one()}${k ? ` ${r.of(['+', '-', '*', '+'])} ${one()}` : ''}` }
  for (let n = 0; n < 500; n++) {
    const code = upTo(2 + r.int(7)).map(line), inp = () => Object.fromEntries(names.map(x => [x, r.int(19) - 9])), keep = names.filter(() => !r.int(2)); if (!keep.length) keep.push('a')
    const steps = C.better(code.join('\n'), keep), D = C.dagOf(code.join('\n')), D2 = C.dagOf(code.join('\n'), true), S = C.ssa(code.join('\n')), Q = C.quads(code.join('\n')), Q2 = C.quads(code.join('\n'), { once: true }); assert.ok(Q2.length <= Q.length && D2.length <= D.length + 1)
    for (let t = 0; t < 4; t++) {
      const at = inp(), end = run(code, at); for (const s of steps) { const e = run(s.code, at); for (const x of keep) assert.equal(e[x] + 0, end[x] + 0, `${code.join('; ')} → ${s.what}: ${s.code.join('; ')} for ${x}`) }
      for (const K of [D, D2]) { const v: number[] = []; K.forEach((k, i) => { v[i] = k.leaf ? (/^\d/.test(k.s) ? +k.s : at[k.s.replace(/_\{0\}/, '')]) : k.s === '+' ? v[k.kids[0]] + v[k.kids[1]] : k.s === '-' ? v[k.kids[0]] - v[k.kids[1]] : v[k.kids[0]] * v[k.kids[1]]; for (const x of k.names) assert.equal(v[i] + 0, end[x] + 0, `${code.join('; ')} for ${x}`) }) }
      for (const q of [Q, Q2]) { const e = run(q.map(C.sayQuad), at); for (const x of names) assert.equal(e[x] + 0, end[x] + 0, `${code.join('; ')} → ${q.map(C.sayQuad).join('; ')}`) }
      const u = (s: string) => s.replace(/_\{(\d+)\}/g, '_$1'), e = run(S.code.map(u), Object.fromEntries(names.map(x => [`${x}_0`, at[x]]))); for (const x of names) { const last = Math.max(0, ...S.names.filter(y => y.startsWith(`${x}_`)).map(y => +y.match(/\d+/)![0])); assert.equal(e[`${x}_${last}`] + 0, end[x] + 0) } assert.equal(new Set(S.code.map(l => l.split(' ')[0])).size, S.code.length)
    }
  }
})
test('what flows between blocks, against following every way through them', () => {
  const r = chance(53), X = [...'xyz'], val = () => r.of([...X, '1', '2'])
  for (let n = 0; n < 900; n++) {
    const k = 5 + r.int(8), src = upTo(k).map(i => { const q = r.int(9); return q === 0 && i < k - 1 ? `goto ${1 + r.int(k)}` : q < 3 ? `if ${val()} < ${val()} goto ${1 + r.int(k)}` : `${r.of(X)} = ${val()} ${r.of(['+', '*'])} ${val()}` }), p = C.program(src.join('\n')), last = X.filter(() => !r.int(3))
    const to = (i: number): number[] => { const s = p.steps[i], j = s.jump ? [+s.jump - 1] : []; return [...new Set([...j, ...((!s.jump || s.maybe) && i + 1 < k ? [i + 1] : [])])] }, start = p.blocks.map(b => b.from), reach = new Set([0]); for (const q = [0]; q.length;) for (const j of to(q.pop()!)) if (!reach.has(j)) { reach.add(j); q.push(j) }
    // The blocks themselves: a jump leads only to where one begins, and nothing jumps from the middle of one.
    p.blocks.forEach((b, i) => { for (let s = b.from; s < b.to; s++) assert.deepEqual(to(s), [s + 1]); assert.deepEqual([...b.next].sort(), to(b.to).map(s => start.indexOf(s)).sort()); void i })
    const live = C.flow(p, 'live', last), wants = (i: number, x: string, seen: Set<number>): boolean => { if (i < 0) return last.includes(x); if (seen.has(i)) return false; seen.add(i); const s = p.steps[i]; if (s.use.includes(x)) return true; if (s.def === x) return false; const t = to(i); return t.length ? t.some(j => wants(j, x, seen)) : last.includes(x) }
    p.blocks.forEach((b, i) => assert.deepEqual(live.in[i], X.filter(x => wants(b.from, x, new Set())), `${src.join('; ')} at block ${i + 1}`))
    const def = C.flow(p, 'reach'), defs = p.steps.map((s, i) => (s.def ? i : -1)).filter(i => i >= 0), got = p.blocks.map(() => new Set<string>()); defs.forEach((d, m) => { const seen = new Set<number>(), q = to(d); for (const j of q) if (!seen.has(j)) { seen.add(j); if (start.includes(j)) got[start.indexOf(j)].add(`d${m + 1}`); if (p.steps[j].def !== p.steps[d].def) q.push(...to(j)) } }); p.blocks.forEach((_, i) => assert.deepEqual(def.in[i], [...got[i]].sort((a, b) => +a.slice(1) - +b.slice(1)), src.join('; ')))
    if (p.blocks.some(b => !reach.has(b.from))) continue; const av = C.flow(p, 'avail'), exs = [...new Set(p.steps.flatMap(s => (s.ex ? [s.ex] : [])))]; for (const e of exs) { const bad = new Set<number>(), seen = new Set<string>(), q: [number, boolean][] = [[0, false]]; for (const [i, has] of q) { if (seen.has(`${i}${has}`)) continue; seen.add(`${i}${has}`); if (!has && start.includes(i)) bad.add(start.indexOf(i)); const s = p.steps[i]; let h = has || s.ex === e; if (s.def && (e.match(/[a-z]/g) ?? [] as string[]).includes(s.def)) h = false; for (const j of to(i)) q.push([j, h]) } p.blocks.forEach((b, i) => { if (reach.has(b.from)) assert.equal(av.in[i].includes(e), !bad.has(i), `${e} in ${src.join('; ')} at block ${i + 1}`) }) }
    const D = C.loopsOf(p), out = (gone: number) => { const s = new Set<number>(); if (gone !== 0) { s.add(0); for (const q = [0]; q.length;) for (const j of p.blocks[q.pop()!].next) if (j !== gone && !s.has(j)) { s.add(j); q.push(j) } } return s }, all = out(-1); p.blocks.forEach((_, i) => { if (all.has(i)) assert.deepEqual(D.dom[i], upTo(p.blocks.length).filter(d => d === i || (all.has(d) && !out(d).has(i))), src.join('; ')) })
  }
})
test('words of C, registers, and the worked examples of books', () => {
  assert.equal(C.tokens('printf("i = %d, &i = %x", i, &i);').length, 10); assert.equal(C.tokens('int main() { /* find max */ int max = i > j ? i : j; return(max); }').length, 22); assert.deepEqual(C.tokens('a+++b').map(t => t.s), ['a', '++', '+', 'b']); assert.ok(C.tokens('int 2x = 09;').some(t => t.kind === 'wrong'))
  assert.equal(C.registers(C.expr('(a + b) * (c - d) + (e / f)')), 3); assert.equal(C.registers(C.expr('a*b+c')), 2); assert.equal(C.registers(C.expr('a*b+c'), true), 1)
  const f = C.flow(C.program('i = m - 1\nj = n\na = u1\nL2: i = i + 1\nj = j - 1\nif e1 goto L4\na = u2\nL4: i = u3\nif e2 goto L2'), 'reach'); assert.deepEqual(f.out, [['d1', 'd2', 'd3'], ['d3', 'd4', 'd5', 'd6'], ['d4', 'd5', 'd6'], ['d3', 'd5', 'd6', 'd7']])
})
