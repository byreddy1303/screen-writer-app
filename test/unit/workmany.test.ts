import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adding, avlLeast, avlTallest, functions, graphs, heaps, leftOver, powerMod, readIn, relations, roundOf, rowsFrom, switching, whichBases, writeIn } from '../../src/ready/work/many'
import { sameLaw } from '../../src/ready/work/law'
import { props } from '../../src/ready/work/sets'

// Every formula is held against counting them one by one.
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)
const orders = (n: number): number[][] => (n ? orders(n - 1).flatMap(p => upTo(n).map(i => [...p.slice(0, i), n - 1, ...p.slice(i)])) : [[]])
const named = (l: { what: string; n: bigint | null }[], what: string) => l.find(x => x.what === what)!.n

test('heaps of different keys, and AVL trees by height', () => {
  for (const n of [1, 2, 3, 4, 5, 6, 7]) assert.equal(heaps(n), BigInt(orders(n).filter(p => p.every((x, i) => !i || p[(i - 1) >> 1] > x)).length), `${n} keys`)
  type T = { h: number; ok: boolean }; const shapes: T[][] = [[{ h: -1, ok: true }]]
  for (let n = 1; n <= 12; n++) shapes.push(upTo(n).flatMap(l => shapes[l].flatMap(a => shapes[n - 1 - l].map(b => ({ h: 1 + Math.max(a.h, b.h), ok: a.ok && b.ok && Math.abs(a.h - b.h) < 2 })))).filter(t => t.ok))
  for (let n = 1; n <= 12; n++) assert.equal(avlTallest(n), Math.max(...shapes[n].map(t => t.h)), `${n} nodes`)
  for (let h = 0; h <= 4; h++) assert.equal(avlLeast(h), BigInt(shapes.findIndex((l, n) => n && l.some(t => t.h === h))), `height ${h}`)
})
test('relations, functions, graphs and switching functions', () => {
  for (const n of [1, 2, 3]) {
    const c = new Map<string, bigint>(), up = (k: string, is: boolean) => is && c.set(k, (c.get(k) ?? 0n) + 1n)
    for (let bits = 0; bits < 2 ** (n * n); bits++) { const r = upTo(n).map(i => upTo(n).map(j => !!((bits >> (i * n + j)) & 1))), p = props(r) as Record<string, boolean>, anti = upTo(n).every(i => upTo(n).every(j => i === j || !(r[i][j] && r[j][i]))), all = upTo(n).every(i => upTo(n).every(j => r[i][j] || r[j][i])); up('All', true); up('Reflexive', p.reflexive); up('Symmetric', p.symmetric); up('Reflexive and symmetric', p.reflexive && p.symmetric); up('Antisymmetric', anti); up('Asymmetric', anti && p.irreflexive); up('Equivalences', p.reflexive && p.symmetric && p.transitive); up('Partial orders', p.reflexive && anti && p.transitive); up('Total orders', p.reflexive && anti && p.transitive && all) }
    for (const x of relations(n)) assert.equal(x.n, c.get(x.what) ?? 0n, `${x.what} on ${n}`)
  }
  for (const [n, m] of [[1, 1], [2, 3], [3, 2], [3, 3], [4, 2], [4, 3]]) {
    const all = upTo(m ** n).map(k => upTo(n).map(i => Math.floor(k / m ** i) % m)), one = all.filter(f => new Set(f).size === n), on = all.filter(f => new Set(f).size === m), l = functions(n, m)
    assert.equal(named(l, 'Functions from A to B'), BigInt(all.length)); assert.equal(named(l, 'One to one'), BigInt(one.length)); assert.equal(named(l, 'Onto'), BigInt(on.length)); assert.equal(named(l, 'Both'), BigInt(one.filter(f => on.includes(f)).length)); assert.equal(named(l, 'Partial functions'), BigInt((m + 1) ** n))
  }
  const whole = (n: number, e: number[][]) => { const p = upTo(n), top = (x: number): number => (p[x] === x ? x : top(p[x])); let k = n; for (const [a, b] of e) if (top(a) !== top(b)) { p[top(a)] = top(b); k-- } return k === 1 }
  for (const n of [2, 3, 4, 5]) {
    const E = upTo(n).flatMap(i => upTo(i).map(j => [i, j])), subsets = upTo(2 ** E.length).map(b => E.filter((_, i) => (b >> i) & 1)), l = graphs(n, 2), joined = subsets.filter(s => whole(n, s))
    assert.equal(named(l, 'Graphs'), BigInt(subsets.length)); assert.equal(named(l, 'In one piece'), BigInt(joined.length)); assert.equal(named(l, 'Trees'), BigInt(joined.filter(s => s.length === n - 1).length)); assert.equal(named(l, 'Edges, and still in two pieces'), BigInt(Math.max(...subsets.filter(s => !joined.includes(s)).map(s => s.length))))
    const deg = (s: number[][]) => upTo(n).map(i => s.filter(e => e.includes(i)).length); if (n > 2) assert.equal(named(l, 'Rounds through all nodes of K_{n}'), BigInt(joined.filter(s => deg(s).every(d => d === 2)).length)); assert.equal(named(l, 'Perfect matchings of K_{n}'), BigInt(subsets.filter(s => deg(s).every(d => d === 1)).length))
    const F = upTo(n).flatMap(i => [[i, n], [i, n + 1]]); assert.equal(named(l, 'Trees in the complete K_{n,m}'), BigInt(upTo(2 ** F.length).map(b => F.filter((_, i) => (b >> i) & 1)).filter(s => s.length === n + 1 && whole(n + 2, s)).length))
  }
  for (const n of [1, 2, 3]) { const N = 2 ** n, all = upTo(2 ** N), l = switching(n), at = (f: number, x: number) => (f >> x) & 1; assert.equal(named(l, 'Functions'), BigInt(all.length)); assert.equal(named(l, 'With as many 1s as 0s'), BigInt(all.filter(f => upTo(N).filter(x => at(f, x)).length === N / 2).length)); assert.equal(named(l, 'Their own dual'), BigInt(all.filter(f => upTo(N).every(x => at(f, x) === 1 - at(f, N - 1 - x))).length)) }
})
test('the fewest and most rows that operations on tables give', () => {
  type P = [number, number]; const D = upTo(12).map((k): P => [k % 3, Math.floor(k / 3)]), E = D.map(([a, b]): P => [b, a]), pick = (l: P[], n: number): P[][] => (n ? l.flatMap((x, i) => pick(l.slice(i + 1), n - 1).map(r => [x, ...r])) : [[]])
  for (const [m, n] of [[1, 1], [2, 1], [1, 2], [2, 2], [3, 2], [2, 3], [3, 3]]) {
    const least = new Map<string, number>(), most = new Map<string, number>(), see = (k: string, x: number) => { least.set(k, Math.min(least.get(k) ?? 99, x)); most.set(k, Math.max(most.get(k) ?? 0, x)) }, has = (l: P[], p: P) => l.some(q => q[0] === p[0] && q[1] === p[1])
    for (const R of pick(D, m)) for (const S of pick(E, n)) {
      const both = R.filter(p => has(S, p)).length, fits = R.map(r => S.filter(s => s[0] === r[1]).length), join = fits.reduce((a, b) => a + b, 0), lone = S.filter(s => !R.some(r => r[1] === s[0])).length, key = new Set(S.map(s => s[0])).size === n
      see('π(R), some columns of R', new Set(R.map(r => r[0])).size); see('R ∪ S', m + n - both); see('R ∩ S', both); see('R − S', m - both); see('R ⋈ S', join); if (key) see('R ⋈ S, on the key of S', join); if (key && fits.every(Boolean)) see('R ⋈ S, on a foreign key of R to S', join); see('R ⟕ S, all of R kept', join + fits.filter(x => !x).length); see('R ⟗ S, all of both kept', join + fits.filter(x => !x).length + lone)
      if (S.every(s => s[1] === 0)) see('R ÷ S', upTo(3).filter(a => S.every(s => has(R, [a, s[0]]))).length)
    }
    for (const x of rowsFrom(m, n)) if (least.has(x.what)) assert.deepEqual([x.what, x.least, x.most], [x.what, least.get(x.what), most.get(x.what)], `${m} and ${n} rows`)
  }
})
test('how long adders take', () => {
  // An XOR takes twice as long as an AND or OR, which takes 1.2 µs. Four full adders, each of two half adders and an OR.
  assert.equal(Math.round(adding(4, 1.2, 2.4, false).all * 1000) / 1000, 12)
  // Gates of one unit, an XOR made of two rows of them, and carries looked ahead by two rows of gates.
  assert.equal(adding(4, 1, 2, true).all, 6); assert.deepEqual(adding(3, 1, 2, false).carry, [0, 4, 6, 8]); assert.ok(adding(16, 1, 2, true).all === 6 && adding(16, 1, 2, false).all > 30)
})
test('numbers go from base to base, and the bases of an equation are found', () => {
  for (let i = 0; i < 300; i++) { const n = Math.floor(Math.random() * 1e9), a = 2 + Math.floor(Math.random() * 35), b = 2 + Math.floor(Math.random() * 35); assert.equal(writeIn(readIn(n.toString(a), a), b).s, n.toString(b).toUpperCase()) }
  const to = (s: string, a: number, b: number) => writeIn(readIn(s, a), b).s
  assert.equal(to('2025.625', 10, 2), '11111101001.101'); assert.equal(to('0.1', 10, 2), '0.0(0011)'); assert.equal(to('0.3', 10, 5), '0.(12)'.replace('(12)', '1(2)')); assert.equal(to('1A.8', 16, 10), '26.5'); assert.throws(() => readIn('128', 8), /base 8/); assert.throws(() => readIn('1.2.3', 10))
  // Whatever goes on for ever is as large as what it came from.
  for (const [s, b] of [['0.7', 3], ['0.55', 7], ['12.375', 6], ['0.09', 11]] as const) { const w = to(s, 10, b).replace(/^[^.]*\.?/, ''), m = w.match(/^([^(]*)(?:\((.+)\))?$/)!, dig = (t: string) => [...t].map(c => parseInt(c, 36)), head = dig(m[1]), loop = dig(m[2] ?? '0'); let x = 0, k = 1; for (const d of [...head, ...upTo(40).map(i => loop[i % loop.length])]) x += d / b ** k++; assert.ok(Math.abs(x - (Number(s) % 1)) < 1e-9, `${s} in base ${b}: ${w}`) }
  assert.deepEqual(whichBases('(123)_5 = (x8)_y').found, [[1, 30], [2, 15], [3, 10]]); assert.deepEqual(whichBases('73_x = 54_y').found[0], [8, 11]); assert.deepEqual(whichBases('24_b + 17_b = 40_b').found, [[11]]); assert.deepEqual(whichBases('5_b × 5_b = 41_b').found, [[6]]); assert.deepEqual(whichBases('19_x = 12_x').found, []); assert.throws(() => whichBases('73')); assert.throws(() => whichBases('a_b = c_d')); assert.throws(() => whichBases('7?_x = 5'))
})
test('what powers leave over', () => {
  for (let i = 0; i < 200; i++) { const a = BigInt(Math.floor(Math.random() * 90)), e = BigInt(Math.floor(Math.random() * 60)), m = BigInt(2 + Math.floor(Math.random() * 500)); assert.equal(powerMod(a, e, m), a ** e % m) }
  for (let a = 0; a < 30; a++) for (const m of [2, 5, 10, 12, 97]) { const r = roundOf(a, m), all = upTo(130).map(k => Number(BigInt(a) ** BigInt(k + 1) % BigInt(m))); assert.deepEqual(r.list, all.slice(0, r.list.length)); all.forEach((x, k) => assert.equal(x, r.list[k < r.list.length ? k : r.from + ((k - r.from) % r.len)], `${a}^${k + 1} mod ${m}`)) }
  assert.equal(leftOver('7^2025', 10n).rest, 7n ** 2025n % 10n); assert.equal(leftOver('7^25 + 3·2^10 − 5', 101n).rest, (7n ** 25n + 3n * 2n ** 10n - 5n) % 101n); assert.equal(leftOver('3^2^10', 1000n).rest, 3n ** 1024n % 1000n); assert.equal(leftOver('(2^5 + 1)(3^4 - 2)', 13n).rest, (33n * 79n) % 13n); assert.equal(leftOver('2 - 9^3', 11n).rest, ((2n - 729n) % 11n + 11n) % 11n)
  for (const bad of ['', '7^', 'x^2', '(2', '2^3^4^5^6', '5)']) assert.throws(() => leftOver(bad, 10n), /./, bad)
})
test('a formula is right however it is written, and wrong when it comes to something else', () => {
  for (const [a, b] of [['2^(h+1) - 1', '2^{h+1} − 1'], ['2·2^h - 1', '2ʰ⁺¹ − 1'], ['nlogn', 'n log n'], ['O(n lg n)', 'n log n'], ['n*log(n)', 'n log₂ n'], ['n(n-1)/2', 'n(n − 1)/2'], ['(n^2 - n)/2', 'n(n − 1)/2'], ['2^(n^2)', '2^{n·n}'], ['E+V', 'V + E'], ['Θ(VE)', 'VE'], ['ceil n', 'ceil n'], ['log(n+1)', 'log₂(n + 1)'], ['n!/2', '(n·(n−1)!)/2'], ['(2n)!/(n!(n+1)!)', 'C(2n, n)/(n + 1)'], ['constant', '1'], ['m!S(n,m)', 'm! · S(n, m)'], ['-n + 2n', 'n'], ['1/2 n', 'n/2'], ['min(b, a) log 2', 'min(a, b)']]) assert.equal(sameLaw(a, b) ?? a === b, true, `${a} is ${b}`)
  for (const [a, b] of [['n log n', 'n'], ['2^h - 1', '2^{h+1} − 1'], ['n(n+1)/2', 'n(n − 1)/2'], ['n^3', 'n²'], ['V E', 'V + E'], ['n + 1', 'n'], ['log n', 'n log n']]) assert.equal(sameLaw(a, b), false, `${a} isn’t ${b}`)
  for (const x of ['', 'Bell, by hand', 'n +', '(n', '2^', 'n = m', '½n']) assert.equal(sameLaw(x, x === '' ? 'n' : x), null, x)
})
