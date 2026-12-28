// Loops, small tables, joined sets, series, codes, shared work, foreign keys and moving things, held against slower ways.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compose } from '../../src/ready/catalogue.ts'
import { plainly } from '../../src/ready/scene.ts'
import { sorted } from '../../src/ready/work/algos.ts'
import { takeOut, type Points } from '../../src/ready/work/db.ts'
import { at, formula, taylor } from '../../src/ready/work/expr.ts'
import { alike, blocks, family, graphOf, loose, other, planar, spans, strong, type G } from '../../src/ready/work/graphs.ts'
import * as M from '../../src/ready/work/matrix.ts'
import { cipher, finished, turns } from '../../src/ready/work/puzzles.ts'
import { bestTree, fewest, GROW, joining, loopsIn, pace, rising, rod, run, stretch, subsets as made, waysToPay } from '../../src/ready/work/small.ts'
import { chance, near, perms, subsets, sum, upTo } from './workhelp.ts'

/** What a drawing says under a name, as text. */
const said = (id: string, v: Record<string, string | number | boolean> = {}) => { const s = compose(id, { v }); assert.equal(s.wrong, undefined, `${id} ${JSON.stringify(v)}: ${s.wrong}`); const all = new Map(s.says.map(q => [q.k, plainly(q.v)])); return (k: string) => { const x = all.get(k); assert.ok(x !== undefined, `${id} says nothing about “${k}”, only ${[...all.keys()].join(', ')}`); return x } }
/** The number in front of a unit: 7 from “7 1/4 days”, or the last one given. */
const last = (s: string) => { const m = [...s.replace(/−/g, '-').matchAll(/-?\d+(?:\.\d+)?(?:\/\d+)?/g)].map(x => { const [a, b] = x[0].split('/').map(Number); return b ? a / b : a }); return m[m.length - 1] }

test('strong parts are the nodes that reach each other, and come in an order that edges keep to', () => {
  const r = chance(41)
  for (let n = 0; n < 400; n++) {
    const N = 1 + r.int(8), names = upTo(N).map(i => String.fromCharCode(65 + i)), g = graphOf(names, names.flatMap((a, i) => names.flatMap((b, j) => (i !== j && !r.int(4) ? [{ a, b, to: true }] : []))), true), R = upTo(N).map(i => upTo(N).map(j => i === j || g.edges.some(e => e.a === i && e.b === j)))
    for (const k of upTo(N)) for (const i of upTo(N)) for (const j of upTo(N)) if (R[i][k] && R[k][j]) R[i][j] = true
    const S = strong(g), home = upTo(N).map(i => S.findIndex(p => p.includes(i))); assert.equal(sum(S.map(p => p.length)), N)
    for (const i of upTo(N)) for (const j of upTo(N)) assert.equal(home[i] === home[j], R[i][j] && R[j][i]); for (const e of g.edges) assert.ok(home[e.a] <= home[e.b])
  }
})
test('rods, coins, rising runs, stretches and sums, against trying everything', () => {
  const r = chance(42), cuts = (n: number): number[][] => (n ? upTo(n).flatMap(i => cuts(n - i - 1).map(c => [i + 1, ...c])) : [[]])
  for (let k = 0; k < 120; k++) {
    const n = 1 + r.int(9), p = upTo(1 + r.int(10)).map(() => r.int(20)), R = rod(p, n), all = cuts(n).filter(c => c.every(x => x <= p.length)).map(c => sum(c.map(x => p[x - 1]))); assert.equal(R.r[n], Math.max(...all)); assert.equal(sum(R.cuts), n); assert.equal(sum(R.cuts.map(x => p[x - 1])), R.r[n])
    const c = [...new Set(upTo(1 + r.int(4)).map(() => 1 + r.int(7)))], A = r.int(16), pay = (a: number, i: number): number[][] => (i === c.length ? (a ? [] : [[]]) : upTo(Math.floor(a / c[i]) + 1).flatMap(m => pay(a - m * c[i], i + 1).map(q => [m, ...q]))), P = pay(A, 0), F = fewest(c, A)
    assert.equal(F.f[A], P.length ? Math.min(...P.map(sum)) : Infinity); if (P.length) { assert.equal(sum(F.use), A); assert.equal(F.use.length, F.f[A]) } assert.equal(waysToPay(c, A)[c.length - 1][A], P.length)
    const a = upTo(1 + r.int(9)).map(() => r.int(12) - 4), strict = !r.int(2), up = subsets(upTo(a.length)).filter(s => s.length && s.every((x, i) => !i || (strict ? a[s[i - 1]] < a[x] : a[s[i - 1]] <= a[x]))), top = Math.max(...up.map(s => s.length)), L = rising(a, strict); assert.equal(L.one.length, top); assert.equal(L.all, up.filter(s => s.length === top).length); assert.ok(L.one.every((x, i) => !i || (strict ? L.one[i - 1] < x : L.one[i - 1] <= x)))
    const runs = upTo(a.length).flatMap(i => upTo(a.length - i).map(j => sum(a.slice(i, i + j + 1)))), S = stretch(a); assert.equal(S.best[a.length - 1], Math.max(...runs)); assert.equal(sum(a.slice(S.from, S.to + 1)), Math.max(...runs)); a.forEach((_, i) => assert.equal(S.end[i], Math.max(...upTo(i + 1).map(j => sum(a.slice(j, i + 1))))))
    const q = upTo(1 + r.int(7)).map(() => r.int(9)), s = r.int(18); assert.equal(made(q, s)[q.length][s], subsets(upTo(q.length)).filter(z => sum(z.map(i => q[i])) === s).length)
  }
})
test('the best search tree is the best of all of them', () => {
  const r = chance(43), trees = (i: number, j: number, f: number[], deep: number): number[] => (i > j ? [0] : upTo(j - i + 1).flatMap(k => trees(i, i + k - 1, f, deep + 1).flatMap(a => trees(i + k + 1, j, f, deep + 1).map(b => a + b + f[i + k] * deep))))
  for (let n = 0; n < 80; n++) { const f = upTo(1 + r.int(6)).map(() => 1 + r.int(20)), T = bestTree(f), cost = (i: number, j: number, deep: number): number => (i > j ? 0 : f[T.r[i][j]] * deep + cost(i, T.r[i][j] - 1, deep + 1) + cost(T.r[i][j] + 1, j, deep + 1)); assert.equal(T.c[0][f.length - 1], Math.min(...trees(0, f.length - 1, f, 1))); assert.equal(cost(0, f.length - 1, 1), T.c[0][f.length - 1]) }
})
test('joined sets hold what was joined, however the trees are kept', () => {
  const r = chance(44)
  for (let n = 0; n < 300; n++) {
    const N = 2 + r.int(8), names = upTo(N).map(i => String(i + 1)), by = r.of(['rank', 'size', 'first'] as const), flat = !r.int(2), steps = upTo(r.int(14)).map(() => (r.int(3) ? { join: true, a: r.of(names), b: r.of(names) } : { join: false, a: r.of(names) })), J = joining(names, steps, by, flat), label = [...names]
    steps.forEach((s, i) => {
      if (s.join) { const [x, y] = [label[+s.a - 1], label[+s.b! - 1]]; assert.equal(J[i].same, x === y); label.forEach((l, k) => { if (l === y) label[k] = x }) }
      const up = J[i].up, top = (x: number): number => (up[x] === x ? x : top(up[x])), deep = (x: number): number => (up[x] === x ? 0 : 1 + deep(up[x])); for (const a of upTo(N)) for (const b of upTo(N)) assert.equal(top(a) === top(b), label[a] === label[b])
      if (J[i].found !== undefined) assert.equal(J[i].found, top(+s.a - 1)); const set = (x: number) => upTo(N).filter(y => top(y) === x), tall = (x: number) => Math.max(...set(x).map(deep))
      for (const x of upTo(N)) if (up[x] === x) { if (by === 'size') assert.equal(J[i].h[x], set(x).length); else if (!flat) assert.equal(J[i].h[x], tall(x)); else assert.ok(J[i].h[x] >= tall(x)); if (by !== 'first') assert.ok(2 ** tall(x) <= set(x).length, 'never taller than the logarithm') }
    })
  }
})
test('loops are counted as JavaScript itself would run them', () => {
  const r = chance(45), P = ['i', 'j', 'k']
  for (let n = 0; n < 400; n++) {
    const deep = 1 + r.int(3), rows = upTo(deep).map(d => { const v = P[d], hi = r.of(['n', 'n/2', 'n - 1', ...P.slice(0, d), ...P.slice(0, d).map(x => `${x}*${x}`)]), lo = r.of(['1', '0', '2', ...P.slice(0, d)]); return r.int(3) ? { v, from: lo, cond: `${v} ${r.of(['<', '<='])} ${hi}`, step: r.of([`${v}++`, `${v} += 2`, `${v} = ${v} + 3`]) } : r.int(2) ? { v, from: '1', cond: `${v} <= ${hi}`, step: r.of([`${v} *= 2`, `${v} = ${v} * 3`]) } : { v, from: 'n', cond: `${v} > 0`, step: r.of([`${v} /= 2`, `${v}--`, `${v} = ${v} / 3`]) } }), add = r.of(['1', 'n', 'i', 'i + n/2'])
    const src = [...rows.map(l => `for (${l.v} = ${l.from}; ${l.cond}; ${l.step})`), `s = s + ${add}`].join('\n'), cut = (e: string) => e.replace(/(\w+)\s*\/\s*(\d+)/g, 'Math.trunc($1/$2)').replace(/(\w) \/= (\d)/, '$1 = Math.trunc($1/$2)')
    const js = `let s = 0, c = 0, i, j, k; ${rows.map(l => `for (${l.v} = ${cut(l.from)}; ${cut(l.cond)}; ${cut(l.step)})`).join(' ')} { c++; s += ${cut(add)} } return [c, s]`, N = 1 + r.int(20), [c, s] = new Function('n', js)(N) as [number, number], got = run(loopsIn(src), N)!; assert.deepEqual([got.n, got.sum], [c, s], `${src} for n = ${N}`); if (got.by.length < 64) assert.equal(sum(got.by.map(x => x[1])), c)
  }
  assert.equal(run(loopsIn('i = 1 to n\nj = i downto 1 step 2'), 10)!.n, sum(upTo(10).map(i => Math.ceil((i + 1) / 2)))); assert.throws(() => run(loopsIn('for (i = 0; i < n; i *= 2)'), 5), /never ends: i stays at 0/)
})
test('how loops grow is judged rightly where it is known', () => {
  const known: [string, string][] = [
    ['for (i = 1; i <= n; i++)', 'n'], ['for (i = 1; i <= n; i *= 2)', 'log n'], ['for (i = n; i > 0; i /= 3)', 'log n'], ['for (i = 2; i <= n; i = i * i)', 'log log n'], ['for (i = 1; i * i <= n; i++)', '√n'], ['for (i = 1; i <= 100; i++)', '1'],
    ['for (i = 1; i <= n; i++)\nfor (j = 1; j <= n; j++)', 'n²'], ['for (i = 1; i <= n; i++)\nfor (j = i; j <= n; j++)', 'n²'], ['for (i = 1; i <= n; i++)\nfor (j = 1; j <= n; j += i)', 'n log n'], ['for (i = 1; i <= n; i *= 2)\nfor (j = 1; j <= i; j++)', 'n'], ['for (i = 1; i <= n; i *= 2)\nfor (j = 1; j <= n; j++)', 'n log n'],
    ['for (i = n; i > 0; i /= 2)\nfor (j = 0; j < i; j++)', 'n'], ['for (i = n/2; i <= n; i++)\nfor (j = 2; j <= n; j = j * 2)', 'n log n'], ['for (i = 1; i <= n; i++)\nfor (j = 1; j <= i*i; j++)', 'n³'], ['for (i = 1; i <= n; i++)\nfor (j = 1; j * j <= n; j++)', 'n√n'], ['for (i = 1; i <= n; i *= 2)\nfor (j = 1; j <= n; j *= 2)', '(log n)²'],
    ['for (i = 1; i <= n; i++)\nfor (j = 1; j <= n; j *= 2)\nfor (k = 1; k <= n; k *= 2)', 'n (log n)²'], ['for (i = 1; i <= n; i++)\nfor (j = 1; j <= n; j++)\nfor (k = 1; k <= n; k *= 2)', 'n² log n'], ['for (i = 1; i <= n; i++)\nfor (j = 1; j <= i; j++)\nfor (k = 1; k <= j; k++)', 'n³'], ['for (i = 1; i <= n; i++)\nfor (j = 2; j <= n; j = j * j)', 'n log log n'],
    ['for (i = 1; i <= n; i++)\nfor (j = 1; j <= i; j *= 2)', 'n log n'], ['for (i = 1; i * i <= n; i++)\nfor (j = 1; j <= n; j *= 2)', '√n log n'], ['for (i = 1; i <= n; i *= 2)\nfor (j = i; j > 0; j /= 2)', '(log n)²'], ['for (i = 1; i <= n*n; i++)', 'n²'], ['for (i = 1; i <= n; i++)\nfor (j = 1; j <= n*n; j += i)', 'n² log n'], ['for (i = 1; i <= n; i *= 2)\nfor (j = 1; j <= n*n; j *= 3)', '(log n)²'], ['for (i = n; i > 1; i = sqrt(i))', 'log log n'], ['for (i = 1; i <= n; i++)\nfor (j = i; j <= n; j += i)', 'n log n'], ['for (i = 1; i <= n; i++)\nfor (j = 1; j <= n; j++)\nfor (k = 1; k <= n; k += j)', 'n² log n'], ['for (i = 1; i <= n; i++)\nfor (j = n; j > i; j--)', 'n²'], ['for (i = 1; i * i * i <= n*n; i++)', 'n^{2/3}'], ['for (i = 1; i * i * i <= n; i++)', 'n^{1/3}'], ['for (i = 1; i <= n; i++)\nfor (j = 1; j * j * j <= n; j++)', 'n^{4/3}'],
  ]
  for (const [code, is] of known) { const L = loopsIn(code), p = pace((n, most) => run(L, n, most)?.n ?? null); assert.ok(p, code); assert.equal(GROW[p.k][0], is, code) }
  // What grows like none of them isn't given a wrong name.
  for (const code of ['for (i = 1; i * i * i * i <= n; i++)', 'for (i = 1; i * i * i * i <= n*n*n; i++)', 'for (i = 1; i <= n; i = i * 2)\nfor (j = 1; j * j * j * j * j <= i; j++)']) { const L = loopsIn(code); assert.equal(pace((n, most) => run(L, n, most)?.n ?? null), null, code) }
  // From a paper: k = k + n/2 inside loops over i from n/2 and j doubling comes to Θ(n² log n).
  const L = loopsIn('for (i = n/2; i <= n; i++)\nfor (j = 2; j <= n; j = j * 2)\nk = k + n/2;'); assert.equal(GROW[pace((n, most) => run(L, n, most)?.sum ?? null)!.k][0], 'n² log n')
})
test('heap sort and counting sort', () => {
  const r = chance(46); for (let n = 0; n < 200; n++) { const a = r.list(2 + r.int(12), 20), s = sorted(a, 'heap'), heap = s.rows[0].a; heap.forEach((x, i) => assert.ok(!i || heap[(i - 1) >> 1] >= x, 'a parent is never smaller')); assert.deepEqual(s.rows.at(-1)!.a, [...a].sort((x, y) => x - y)); s.rows.slice(1).forEach((p, i) => { const rest = p.a.slice(0, a.length - i - 1); rest.forEach((x, k) => assert.ok(!k || rest[(k - 1) >> 1] >= x)); assert.ok(p.mark.every(k => k >= rest.length)) }) }
})
test('Taylor series, against the known ones and against slopes', () => {
  const T = (s: string, x: number, n: number) => taylor(formula(s), x, n), eq = (a: number[], b: number[], by = 1e-9) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= by * Math.max(1, Math.abs(b[i])), `${a} and ${b}`))
  eq(T('sin x', 0, 5), [0, 1, 0, -1 / 6, 0, 1 / 120]); eq(T('e^x', 0, 4), [1, 1, 1 / 2, 1 / 6, 1 / 24]); eq(T('ln(1 + x)', 0, 4), [0, 1, -1 / 2, 1 / 3, -1 / 4]); eq(T('1/(1 - x)', 0, 5), [1, 1, 1, 1, 1, 1]); eq(T('sqrt(1 + x)', 0, 3), [1, 1 / 2, -1 / 8, 1 / 16]); eq(T('tan x', 0, 5), [0, 1, 0, 1 / 3, 0, 2 / 15]); eq(T('atan x', 0, 5), [0, 1, 0, -1 / 3, 0, 1 / 5]); eq(T('asin x', 0, 5), [0, 1, 0, 1 / 6, 0, 3 / 40]); eq(T('acos x', 0, 1), [Math.PI / 2, -1]); eq(T('x^3 - 2x', 1, 3), [-1, 1, 3, 1]); eq(T('cosh x', 0, 4), [1, 0, 1 / 2, 0, 1 / 24]); eq(T('sigmoid(x)', 0, 3), [1 / 2, 1 / 4, 0, -1 / 48]); eq(T('x^x', 1, 3), [1, 1, 1, 1 / 2])
  for (const s of ['sin(x^2 + 1)', 'e^(-x) cos x', 'ln(x + 2)/(x + 3)', 'sqrt(x^2 + 1)', 'tanh(2x)', 'log2(x + 4)', '(x + 1)^2.5', 'sec x', '2^x', 'cbrt(x + 2)', 'atan(3x)', 'abs(x + 5) x']) for (const x of [0, 0.4, 1.1]) {
    const e = formula(s), f = (y: number) => at(e, { x: y }), c = taylor(e, x, 8), h = 0.05; for (const d of [-h, h, h / 2]) { const p = c.reduceRight((q, k) => q * d + k, 0); assert.ok(Math.abs(p - f(x + d)) < 1e-7 * Math.max(1, Math.abs(p)), `${s} near ${x}: ${p} and ${f(x + d)}`) }
  }
  for (const [s, x] of [['ln x', 0], ['sqrt x', 0], ['1/x', 0], ['abs x', 0]] as [string, number][]) assert.throws(() => T(s, x, 3), /no Taylor series/)
})
test('codes: the rule that turns one word into the other turns others the same way', () => {
  const r = chance(47), L = (n: number) => String.fromCharCode(65 + (((n - 1) % 26) + 26) % 26), P = (c: string) => c.charCodeAt(0) - 64, word = (n: number) => upTo(n).map(() => L(1 + r.int(26))).join('')
  const kinds: ((w: string, a: number, b: number) => string)[] = [(w, a) => [...w].map(c => L(P(c) + a)).join(''), w => [...w].map(c => L(27 - P(c))).join(''), (w, a, b) => [...w].map((c, i) => L(P(c) + (i % 2 ? b : a))).join(''), (w, a, b) => [...w].map((c, i) => L(P(c) + a + i * b)).join(''), (w, a) => [...w].reverse().map(c => L(P(c) + a)).join('')]
  for (let n = 0; n < 1500; n++) { const f = r.of(kinds), a = r.int(9) - 4, b = r.int(7) - 3, w = word(5 + r.int(4)), R = cipher(w, f(w, a, b))!; assert.equal(R.as(w), f(w, a, b), `${w}: ${R.s}`); if (!R.most) { const x = word(3 + r.int(6)); assert.equal(R.as(x), f(x, a, b), `${w} → ${f(w, a, b)}, then ${x}: ${R.s}`) } }
  for (let n = 0; n < 300; n++) { const w = word(4), c = word(4), R = cipher(w, c)!; assert.equal(R.as(w), c) } assert.equal(cipher('ROAD', 'URDG')!.as('SWAN'), 'VZDQ'); assert.equal(cipher('ABC', 'AB'), null)
})
test('work that is shared, against letting the days go by', () => {
  const r = chance(48)
  for (let n = 0; n < 400; n++) {
    const days = upTo(1 + r.int(4)).map(() => (r.int(5) ? 1 : -1) * (2 + r.int(20))), rate = days.map(d => M.q(1, d)), f = days.map(d => 1 / d), all = finished(rate, [{ who: upTo(days.length), days: null }]); if (sum(f) > 1e-12) assert.ok(near(M.num(all!.t), 1 / sum(f))); else assert.equal(all, null)
    const plan = upTo(r.int(3)).map(() => ({ who: upTo(days.length).filter(() => r.int(2)), days: M.q(1 + r.int(4), 1 + r.int(2)) })), F = finished(rate, [...plan, { who: upTo(days.length), days: null }]); let left = 1, t = 0, over = false; for (const p of plan) { const v = sum(p.who.map(i => f[i])), d = M.num(p.days); if (v > 0 && left / v <= d + 1e-9) { t += left / v; over = true; break } left -= v * d; t += d } if (!over) { if (sum(f) <= 1e-12) { assert.equal(F, null); continue } t += left / sum(f) } assert.ok(F && near(M.num(F.t), t, 1e-9), `${days}`); assert.ok(near(sum(F.steps.map(s => M.num(s.done))), 1))
    const T = turns(rate); let rest = 1, day = 0; for (; day < 5000; day++) { const v = f[day % f.length]; if (v > 0 && rest <= v + 1e-9) break; rest -= v } if (day === 5000) assert.equal(T, null); else { assert.ok(T && near(M.num(T.t), day + rest / f[day % f.length], 1e-7), `${days}: ${T && M.num(T.t)} and ${day}`); assert.equal(T.days, day + 1); assert.equal(T.last, day % f.length) }
  }
})
test('what a delete takes along, against repeating it until nothing changes', () => {
  const r = chance(49)
  for (let n = 0; n < 500; n++) {
    const T = upTo(1 + r.int(3)).map(i => ({ name: `T${i}`, cols: ['a', 'b'], rows: perms(upTo(4)).slice(r.int(20), 21)[0].slice(0, 2 + r.int(3)).map(a => [a, r.int(6) ? r.int(4) : null] as (number | null)[]) })), P: Points[] = upTo(1 + r.int(3)).map(() => ({ t: r.int(T.length), c: 1, k: r.int(T.length), kc: 0, rule: r.of(['cascade', 'cascade', 'null', 'refuse'] as const) })), first: [number, number][] = [[0, 0]], X = takeOut(T, P, first), gone = new Set(['0,0'])
    for (let more = true; more;) { more = false; for (const p of P) if (p.rule === 'cascade') T[p.t].rows.forEach((row, j) => { if (!gone.has(`${p.t},${j}`) && row[1] !== null && T[p.k].rows.some((q, i) => gone.has(`${p.k},${i}`) && q[0] === row[1])) { gone.add(`${p.t},${j}`); more = true } }) }
    assert.deepEqual([...X.gone.keys()].sort(), [...gone].sort()); const left = (kind: string) => P.filter(p => p.rule === kind).flatMap(p => T[p.t].rows.flatMap((row, j) => (!gone.has(`${p.t},${j}`) && row[1] !== null && T[p.k].rows.some((q, i) => gone.has(`${p.k},${i}`) && q[0] === row[1]) ? [`${p.t},${j},1`] : []))); assert.deepEqual([...X.empty].sort(), [...new Set(left('null'))].sort()); assert.equal(X.no !== null, left('refuse').length > 0)
  }
  // From a paper: R(A, C) with C pointing to A, on delete cascade. Taking out (2, 4) takes three more.
  const s = said('refs'); assert.equal(s('Rows that go besides'), '3'); assert.equal(s('They are'), '(5, 2), (7, 2), (9, 5)')
})
test('“for all” and “there is” over a table, in every order', () => {
  const r = chance(50); for (let n = 0; n < 200; n++) { const P = upTo(3).map(() => upTo(3).map(() => r.int(3) > 0)), v = { t: P.map(row => row.map(Number).join(' ')).join('\n') }, s = compose('quant', { v }), got = s.parts.flatMap(p => (p.t === 'slot' && /^1\.q\d-2$/.test(p.id) ? [p.answer] : [])), T = [0, 1, 2], w = [T.every(x => T.every(y => P[x][y])), T.every(x => T.some(y => P[x][y])), T.some(y => T.every(x => P[x][y])), T.every(y => T.some(x => P[x][y])), T.some(x => T.every(y => P[x][y])), T.some(x => T.some(y => P[x][y]))]; assert.deepEqual(got, w.map(String), v.t) }
})
test('vectors: lengths, angles, what one casts on the other, and right angles after Gram–Schmidt', () => {
  const r = chance(51), list = (s: string) => [...s.matchAll(/\(([^)]*)\)/g)].map(m => m[1].split(',').map(last))
  for (let n = 0; n < 200; n++) {
    const k = 2 + r.int(3), a = upTo(k).map(() => r.int(9) - 4), b = upTo(k).map(() => r.int(9) - 4); if (!a.some(Boolean) || !b.some(Boolean)) continue
    const s = said('vectors', { v: `${a.join(' ')}\n${b.join(' ')}` }), dot = (x: number[], y: number[]) => sum(x.map((q, i) => q * y[i])), [on] = list(s('Projection of b on a')), [left] = list(s('What is left of b')); assert.equal(last(s('a · b')), dot(a, b)); assert.ok(Math.abs(last(s('Length of a')) - Math.sqrt(dot(a, a))) < 1e-4); on.forEach((x, i) => assert.ok(near(x + left[i], b[i], 1e-9))); assert.ok(Math.abs(dot(left, a)) < 1e-9)
    const c = dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b)); assert.ok(Math.abs(last(s('Cosine of the angle')) - c) < 1e-4); const one = list(s('each of length 1')); one.forEach((x, i) => { assert.ok(Math.abs(dot(x, x) - 1) < 1e-3); one.slice(i + 1).forEach(y => assert.ok(Math.abs(dot(x, y)) < 1e-3)) }); assert.equal(s('Independent') === 'yes', one.length === 2)
  }
})
test('matrices as forms, and their singular values', () => {
  const r = chance(52)
  for (let n = 0; n < 150; n++) {
    const k = 2 + r.int(2), a = upTo(k).map(() => upTo(k).map(() => r.int(7) - 3)), s = said('matrix', { m: a.map(x => x.join(' ')).join('\n'), form: true, sing: true, eig: false, inv: false }), is = s('As a form it is'); let hi = 0, lo = 0
    for (let q = 0; q < 1500; q++) { const x = upTo(k).map(() => r.next() * 2 - 1), l = Math.hypot(...x), y = sum(a.map((row, i) => sum(row.map((c, j) => (c * x[i] * x[j]) / l / l)))); hi = Math.max(hi, y); lo = Math.min(lo, y) } if (hi > 0.02) assert.ok(/^(positive|indefinite)/.test(is), `${a} is ${is}`); if (lo < -0.02) assert.ok(/^(negative|indefinite)/.test(is), `${a} is ${is}`)
    const sv = s('Singular values').split(', ').map(last), det = Math.abs(M.num(M.det(a.map(x => x.map(y => M.q(y)))))); assert.ok(Math.abs(sum(sv.map(x => x * x)) - sum(a.flat().map(x => x * x))) < 0.01 * Math.max(1, sum(a.flat().map(x => x * x)))); assert.ok(Math.abs(sv.reduce((p, q) => p * q, 1) - det) < 0.01 * Math.max(1, det) + 0.02, `${a}: ${sv}, ${det}`)
  }
})
test('two that move: at that time they are at one place, and never before', () => {
  const r = chance(53), h = (s: string) => last(s.split(' h')[0].split(' s')[0])
  for (let n = 0; n < 200; n++) {
    const u = 5 + r.int(60), v = 5 + r.int(60), D = 20 + r.int(300), late = r.int(3), m = said('journey', { kind: 'meet', u: String(u), v: String(v), D: String(D), h: String(late) }), t = h(m('They meet after')), x = last(m('from A').replace(/ km$/, '')), first = Math.min(D, u * t), second = D - v * Math.max(0, t - late); assert.ok(Math.abs(first - second) < 0.2 && Math.abs(first - x) < 0.2, `${u} ${v} ${D} ${late}: ${first} ${second} ${x}`)
    if (u > v) { const c = said('journey', { kind: 'chase', u: String(u), v: String(v), D: String(D), h: String(late) }), T = h(c('Caught after')); assert.ok(Math.abs(u * T - (D + v * (T + late))) < 0.2 * Math.max(1, T)) }
    const same = !r.int(2), a = 2 + r.int(9), b = 2 + r.int(9), R = said('journey', { kind: 'round', unit: 'm', u: String(a), v: String(b), D: '120', way: same ? 'same' : 'opp' }); if (same && a === b) continue; const at0 = (T: number) => { const p = ((a * T) % 120 + 120) % 120, q = (((same ? b : -b) * T) % 120 + 120) % 120, d = Math.abs(p - q); return Math.min(d, 120 - d) }, T1 = h(R('Together again for the first time after')); assert.ok(at0(T1) < 0.05); for (let z = 1; z < 40; z++) assert.ok(at0((T1 * z) / 40) > 0.05, 'not before')
    const T2 = h(R('Together at the start again after')), t1 = 120 / (same ? Math.abs(a - b) : a + b), spots = new Set<number>(); assert.ok(Math.abs(T1 - t1) < 0.01); for (let z = 1; z * t1 <= T2 + 0.01 && z < 500; z++) spots.add(Math.round((((a * t1 * z) % 120) + 120) % 120 * 1000) % 120000); assert.equal(spots.size, +R('Different places where they meet'), `${a} ${b} ${same}`)
  }
  const t = said('journey', { kind: 'train', u: '72', v: '0', D: '150', L: '250' }); assert.equal(t('Past after'), '20 s'); const b = said('journey', { kind: 'boat', u: '10', v: '2', D: '24' }); assert.equal(b('and back up'), '3 h'); assert.match(said('journey', { kind: 'back' })('Average speed there and back'), /48 km\/h$/)
})
test('lines through points: ridge and lines through nought are where the slope of the loss is 0', () => {
  const r = chance(54); for (let n = 0; n < 200; n++) { const P = upTo(3 + r.int(5)).map(i => [i + r.int(2), r.int(12)]), lam = 1 + r.int(9), zero = !r.int(2), s = said('scatter', { p: P.map(p => `(${p.join(', ')})`).join(', '), lam: String(lam), zero }), line = s(`Ridge, with λ = ${lam}`).replace(/−/g, '-').replace(/\s/g, ''), m = line.match(/^y=(?:(-?[\d.]*)x)?([+-]?[\d.]+)?$/)!, k = m[1] === undefined ? 0 : m[1] === '' ? 1 : m[1] === '-' ? -1 : +m[1], c = +(m[2] ?? 0), rest = P.map(([x, y]) => y - k * x - c); assert.ok(Math.abs(sum(P.map(([x], i) => x * rest[i])) - lam * k) < 0.05, line); if (!zero) assert.ok(Math.abs(sum(rest)) < 0.01, line) }
})
test('the direction that parts two groups best, against every angle', () => {
  const r = chance(55), pts = (n: number, x: number, y: number) => upTo(n).map(() => [x + r.int(5), y + r.int(5)]); for (let n = 0; n < 60; n++) { const A = pts(5, 0, 0), B = pts(5, 3 + r.int(4), 2 + r.int(5)), txt = (S: number[][]) => S.map(p => `(${p.join(', ')})`).join(', '), sc = compose('lda', { v: { a: txt(A), b: txt(B) } }); if (sc.wrong) continue; const s = said('lda', { a: txt(A), b: txt(B) }), J = (t: number) => { const on = (p: number[]) => p[0] * Math.cos(t) + p[1] * Math.sin(t), a = A.map(on), b = B.map(on), ma = sum(a) / 5, mb = sum(b) / 5; return (ma - mb) ** 2 / (sum(a.map(x => (x - ma) ** 2)) + sum(b.map(x => (x - mb) ** 2))) }, best = Math.max(...upTo(3600).map(i => J((i * Math.PI) / 3600))); assert.ok(near(last(s('Apart² ÷ spread')), best, 1e-3), `${last(s('Apart² ÷ spread'))} and ${best}`) }
})
test('logistic regression: the slopes are those of the loss', () => {
  const r = chance(56); for (let n = 0; n < 100; n++) { const P = upTo(5).map(i => [i + 1, r.int(2)]), w = (r.int(30) - 15) / 10, b = (r.int(60) - 30) / 10, s = said('logit', { p: P.map(p => `(${p.join(', ')})`).join(', '), w: String(w), b: String(b), rate: '0.5' }), loss = (W: number, B: number) => sum(P.map(([x, y]) => { const z = W * x + B; return Math.log(1 + Math.exp(y ? -z : z)) })) / 5, e = 1e-5; assert.ok(Math.abs(last(s('Loss, on average')) - loss(w, b)) < 1e-4); assert.ok(Math.abs(last(s('Slope of the loss in w')) - (loss(w + e, b) - loss(w - e, b)) / 2 / e) < 2e-4); assert.ok(Math.abs(last(s('in b')) - (loss(w, b + e) - loss(w, b - e)) / 2 / e) < 2e-4) }
})
test('codes for digits: complements, and one bit at a time', () => {
  const s = compose('codes', { v: { rows: '16' } }), cell = (i: number, j: number) => s.parts.flatMap(p => (p.t === 'slot' && p.id === `c${i}-${j}` ? [p.answer] : []))[0]!, turned = (b: string) => [...b].map(c => (c === '1' ? '0' : '1')).join(''), apart = (a: string, b: string) => [...a].filter((c, i) => c !== b[i]).length
  for (const i of upTo(10)) { for (const j of [2, 3, 4]) assert.equal(cell(9 - i, j), turned(cell(i, j))); const w = [[2, 4, 2, 1], [8, 4, -2, -1]]; assert.equal(sum([...cell(i, 3)].map((c, k) => +c * w[0][k])), i); assert.equal(sum([...cell(i, 4)].map((c, k) => +c * w[1][k])), i); assert.equal(parseInt(cell(i, 2), 2), i + 3) } for (const i of upTo(16)) assert.equal(apart(cell(i, 5), cell((i + 1) % 16, 5)), 1)
  for (const n of [0, 1, 29, 255, 1000]) { const g = said('codes', { x: String(n) })('in Gray code'); assert.equal(said('codes', { g })(`Gray ${g} is`).split(' or ')[1], String(n)) }
})
test('time-outs, working sets and what a join costs', () => {
  const t = said('rtt'); assert.equal(t('In the end it waits'), '47.461'); assert.equal(said('rtt', { s: '100', e: '', dev: true })('In the end it waits'), '300')
  const r = chance(57); for (let n = 0; n < 150; n++) { const P = r.list(3 + r.int(12), 5), d = 1 + r.int(5), s = said('working', { s: P.join(' '), d }), W = P.map((_, i) => new Set(P.slice(Math.max(0, i - d + 1), i + 1))); assert.equal(+s('Faults'), P.filter((p, i) => !i || !W[i - 1].has(p)).length); assert.ok(Math.abs(+s('On average') - sum(W.map(w => w.size)) / P.length) < 1e-3); assert.equal(+s('Largest'), Math.max(...W.map(w => w.size))) }
  for (let n = 0; n < 100; n++) { const br = 1 + r.int(900), m = 3 + r.int(20), s = said('joincost', { br: String(br), bs: '50', m })('Passes to sort'); let runs = upTo(Math.ceil(br / m)).length, k = 1; while (runs > 1) { runs = Math.ceil(runs / (m - 1)); k++ } assert.ok(s.startsWith(`R ${k},`), `${br} blocks, ${m} of memory: ${s}`) }
  const j = compose('joincost'), has = (x: string) => j.parts.some(p => p.t === 'slot' && p.answer === x); for (const x of ['800 100', '40 100', '2 100', '2 500', '1 500']) assert.ok(has(x), x)
})

const rand = (r: ReturnType<typeof chance>, n: number, thick: number) => { const names = upTo(n).map(i => String.fromCharCode(65 + i)); return graphOf(names, names.flatMap((a, i) => names.slice(i + 1).flatMap(b => (r.int(100) < thick ? [{ a, b, to: false }] : []))), false) }
const named = (k: string, n: number, m = 0) => { const f = family(k, n, m); return graphOf(f.names, f.edges.map(([a, b]) => ({ a: f.names[a], b: f.names[b], to: false })), false) }
test('independent sets, cliques, diameters and shortest cycles, against trying everything', () => {
  const r = chance(58)
  for (let n = 0; n < 250; n++) {
    const N = 1 + r.int(8), g = rand(r, N, 20 + r.int(60)), on = (a: number, b: number) => g.edges.some(e => (e.a === a && e.b === b) || (e.a === b && e.b === a)), free = subsets(upTo(N)).filter(s => s.every((a, i) => s.slice(i + 1).every(b => !on(a, b)))), all = subsets(upTo(N)).filter(s => s.every((a, i) => s.slice(i + 1).every(b => on(a, b)))), L = loose(g), C = loose(other(g)); assert.equal(L.length, Math.max(...free.map(s => s.length))); assert.ok(L.every((a, i) => L.slice(i + 1).every(b => !on(a, b)))); assert.equal(C.length, Math.max(...all.map(s => s.length)))
    const D = upTo(N).map(i => upTo(N).map(j => (i === j ? 0 : on(i, j) ? 1 : Infinity))); for (const k of upTo(N)) for (const i of upTo(N)) for (const j of upTo(N)) D[i][j] = Math.min(D[i][j], D[i][k] + D[k][j]); const S = spans(g); assert.equal(S.far, Math.max(...D.flat())); assert.equal(S.near, Math.min(...D.map(x => Math.max(...x))))
    const loops = (v: number, path: number[]): number[] => g.next[v].flatMap(e => (e.to === path[0] && path.length > 2 ? [path.length] : path.includes(e.to) ? [] : loops(e.to, [...path, e.to]))); assert.equal(S.loop, N < 8 ? Math.min(Infinity, ...upTo(N).flatMap(v => loops(v, [v]))) : S.loop)
  }
})
/** By Wagner: a graph can't be drawn flat if K5 or K3,3 is left after some edges are drawn together and others taken out. */
const minor = (() => { const memo = new Map<string, boolean>(); const go = (adj: Set<number>[]): boolean => {
  const n = adj.length, m = sum(adj.map(s => s.size)) / 2; if (n < 5 || m < 9) return false; if (m > 3 * n - 6) return true
  const key = adj.map(s => [...s].sort((a, b) => a - b).join('.')).join('|'), was = memo.get(key); if (was !== undefined) return was
  const pick = (k: number, from = 0): number[][] => (k ? upTo(n).slice(from).flatMap(i => pick(k - 1, i + 1).map(p => [i, ...p])) : [[]]); let bad = pick(5).some(p => p.every((a, i) => p.slice(i + 1).every(b => adj[a].has(b)))) || pick(3).some(p => upTo(n).filter(v => !p.includes(v) && p.every(a => adj[a].has(v))).length > 2)
  if (!bad) out: for (const a of upTo(n)) for (const b of adj[a]) { if (b < a) continue; const to = (v: number) => (v === b ? a : v), left = upTo(n).filter(v => v !== b), at = new Map(left.map((v, i) => [v, i])), next = left.map(v => new Set([...(v === a ? [...adj[a], ...adj[b]] : [...adj[v]])].map(to).filter(x => x !== v).map(x => at.get(x)!))); if (go(next)) { bad = true; break out } }
  memo.set(key, bad); return bad }; return go })()
test('whether a graph can be drawn flat, against looking for the two that can’t', () => {
  const r = chance(59), adj = (g: G) => upTo(g.n).map(v => new Set(g.next[v].map(e => e.to))); let flat = 0, not = 0
  for (let n = 0; n < 500; n++) { const N = 5 + r.int(4), g = rand(r, N, 35 + r.int(35)), p = planar(g); assert.equal(p, !minor(adj(g)), g.edges.map(e => `${g.names[e.a]}${g.names[e.b]}`).join(' ')); if (p) flat++; else not++ } assert.ok(flat > 80 && not > 80, `${flat} and ${not}`)
  for (const [k, n, m, is] of [['K', 4, 0, true], ['K', 5, 0, false], ['KK', 3, 3, false], ['KK', 2, 6, true], ['Q', 3, 0, true], ['Q', 4, 0, false], ['X', 0, 0, false], ['W', 9, 0, true], ['G', 4, 4, true], ['C', 9, 0, true]] as [string, number, number, boolean][]) assert.equal(planar(named(k, n, m)), is, `${k} ${n} ${m}`)
  // With one edge less, K5 and K3,3 can be drawn. With each edge parted by a node they still can't.
  for (const g of [named('K', 5), named('KK', 3, 3)]) { assert.ok(planar(graphOf(g.names, g.edges.slice(1).map(e => ({ a: g.names[e.a], b: g.names[e.b], to: false })), false))); const mid = g.edges.map((_, i) => `m${i}`); assert.equal(planar(graphOf([...g.names, ...mid], g.edges.flatMap((e, i) => [{ a: g.names[e.a], b: mid[i], to: false }, { a: mid[i], b: g.names[e.b], to: false }]), false)), false) }
  // Edges of a block lie on a common cycle.
  for (let n = 0; n < 100; n++) { const g = rand(r, 6, 40), B = blocks(g); assert.equal(sum(B.map(b => b.length)), g.edges.length); const both = (i: number, j: number) => { const walk = (v: number, path: number[], es: number[]): boolean => g.next[v].some(e => (e.to === path[0] && es.length > 1 && !es.includes(e.e) ? [...es, e.e].includes(i) && [...es, e.e].includes(j) : !path.includes(e.to) && walk(e.to, [...path, e.to], [...es, e.e]))); return upTo(6).some(v => walk(v, [v], [])) }; for (let q = 0; q < 6 && g.edges.length > 1; q++) { const i = r.int(g.edges.length), j = r.int(g.edges.length); if (i !== j) assert.equal(B.some(b => b.includes(i) && b.includes(j)), both(i, j)) } }
})
test('whether two graphs are the same, against every way of matching their nodes', () => {
  const r = chance(60), key = (g: G, p: number[]) => g.edges.map(e => (g.to ? `${p[e.a]}>${p[e.b]}` : [p[e.a], p[e.b]].sort().join('-'))).sort().join()
  for (let n = 0; n < 400; n++) { const N = 2 + r.int(5), a = rand(r, N, 30 + r.int(50)), p = r.of(perms(upTo(N))), moved = graphOf(a.names, a.edges.map(e => ({ a: a.names[p[e.a]], b: a.names[p[e.b]], to: false })), false), b = r.int(2) ? moved : rand(r, N, 30 + r.int(50)), to = alike(a, b), id = upTo(N); if (to) assert.equal(key(a, to), key(b, id)); else assert.ok(!perms(id).some(q => key(a, q) === key(b, id))); if (b === moved) assert.ok(to) }
  assert.ok(alike(named('C', 5), other(named('C', 5)))); assert.equal(alike(named('C', 6), graphOf(['1', '2', '3', '4', '5', '6'], [['1', '2'], ['2', '3'], ['3', '1'], ['4', '5'], ['5', '6'], ['6', '4']].map(([a, b]) => ({ a, b, to: false })), false)), null); const t = performance.now(); assert.ok(alike(named('X', 0), named('X', 0))); assert.ok(alike(named('Q', 3), named('Q', 3))); assert.ok(alike(named('K', 12), named('K', 12))); assert.ok(performance.now() - t < 500)
})
