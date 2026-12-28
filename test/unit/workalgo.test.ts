// Graphs, trees, sorting, tables and Boolean functions, held against slower ways that can hardly go wrong.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as A from '../../src/ready/work/algos.ts'
import * as B from '../../src/ready/work/bool.ts'
import * as G from '../../src/ready/work/graphs.ts'
import * as T from '../../src/ready/work/trees.ts'
import { chance, near, perms, subsets, sum, upTo } from './workhelp.ts'

const rand = (r: ReturnType<typeof chance>, to: boolean, n = 2 + r.int(5), low = 0, thin = 2) => { const names = upTo(n).map(i => String.fromCharCode(65 + i)), edges = names.flatMap((a, i) => names.flatMap((b, j) => ((to ? i !== j : i < j) && !r.int(thin) ? [{ a, b, w: low + r.int(9), to }] : []))); return G.graphOf(names, edges, to) }
test('shortest ways: Dijkstra, Bellman–Ford and Floyd all agree with walking every path', () => {
  const r = chance(1)
  for (let n = 0; n < 250; n++) {
    const g = rand(r, !r.int(2)), go = (v: number, seen: number[], c: number, best: number[]) => { best[v] = Math.min(best[v], c); for (const e of g.next[v]) if (!seen.includes(e.to)) go(e.to, [...seen, e.to], c + e.w, best) }, all = upTo(g.n).map(s => { const b = upTo(g.n).map(() => Infinity); go(s, [s], 0, b); return b })
    assert.deepEqual(G.dijkstra(g, 0).rows.at(-1)!.d, all[0]); const b = G.bellman(g, 0); assert.deepEqual(b.rows.at(-1), all[0]); assert.equal(b.loop, false); assert.deepEqual(G.floyd(g).at(-1), all)
    const one = { ...g, next: g.next.map(l => l.map(e => ({ ...e, w: 1 }))) }, near1 = upTo(g.n).map(() => Infinity), walk = (v: number, seen: number[], c: number) => { near1[v] = Math.min(near1[v], c); for (const e of one.next[v]) if (!seen.includes(e.to)) walk(e.to, [...seen, e.to], c + 1) }; walk(0, [0], 0); assert.deepEqual(G.bfs(g, 0).far, near1)
  }
  const h = G.graphOf(['A', 'B', 'C'], [{ a: 'A', b: 'B', w: 1, to: true }, { a: 'B', b: 'C', w: -3, to: true }, { a: 'C', b: 'A', w: 1, to: true }], true); assert.equal(G.bellman(h, 0).loop, true)
})
test('Bellman–Ford with edges below zero, where no cycle is', () => {
  const r = chance(12); for (let n = 0; n < 200; n++) { const g = rand(r, true, 5, -4), dag = G.graphOf(g.names, g.edges.filter(e => e.a < e.b).map(e => ({ a: g.names[e.a], b: g.names[e.b], w: e.w, to: true })), true), best = upTo(5).map(() => Infinity), go = (v: number, c: number) => { best[v] = Math.min(best[v], c); for (const e of dag.next[v]) go(e.to, c + e.w) }; go(0, 0); assert.deepEqual(G.bellman(dag, 0).rows.at(-1), best) }
})
test('spanning trees: the lightest, and how many there are', () => {
  const r = chance(2)
  for (let n = 0; n < 200; n++) {
    const g = rand(r, false, 2 + r.int(4), 1), joined = (es: number[]) => { const home = upTo(g.n), f = (x: number): number => (home[x] === x ? x : f(home[x])); for (const e of es) { const a = f(g.edges[e].a), b = f(g.edges[e].b); if (a === b) return false; home[a] = b } return es.length === g.n - 1 }, all = subsets(upTo(g.edges.length)).filter(joined)
    assert.equal(Number(G.trees(g)), all.length); if (!all.length) continue; const least = Math.min(...all.map(s => sum(s.map(e => g.edges[e].w)))); for (const m of [G.kruskal(g), G.prim(g, r.int(g.n))]) { assert.equal(m.w, least); assert.ok(joined([...m.tree])) }
  }
  const K = G.family('K', 5, 0); assert.equal(Number(G.trees(G.graphOf(K.names, K.edges.map(([a, b]) => ({ a: K.names[a], b: K.names[b], to: false })), false))), 125)
})
test('colours, matchings, cuts, and ways round', () => {
  const r = chance(6)
  for (let n = 0; n < 160; n++) {
    const g = rand(r, false, 2 + r.int(5), 0, 1 + r.int(3) + 1), ok = (c: number[]) => g.edges.every(e => c[e.a] !== c[e.b]), can = (k: number) => { const c = new Array<number>(g.n).fill(0); for (;;) { if (ok(c)) return true; let i = 0; while (i < g.n && ++c[i] === k) c[i++] = 0; if (i === g.n) return false } }; let k = 1; while (!can(k)) k++
    const col = G.colouring(g); assert.equal(col.k, k); assert.ok(ok(col.c) && Math.max(...col.c) === k - 1)
    const free = subsets(upTo(g.edges.length)).filter(s => { const v = s.flatMap(e => [g.edges[e].a, g.edges[e].b]); return new Set(v).size === v.length }); assert.equal(G.matching(g).size, Math.max(...free.map(s => s.length)))
    const link = (a: number, b: number) => g.edges.some(e => (e.a === a && e.b === b) || (e.a === b && e.b === a)), walks = perms(upTo(g.n)).filter(p => p.every((v, i) => !i || link(p[i - 1], v))); assert.equal(G.hamilton(g), g.n > 2 && walks.some(p => link(p[g.n - 1], p[0])) ? 'cycle' : walks.length ? 'path' : 'no')
    const trail = (v: number, used: number, s: number): Set<string> => { const out = new Set<string>(); if (used === 2 ** g.edges.length - 1) out.add(v === s ? 'circuit' : 'path'); g.edges.forEach((e, i) => { if (used >> i & 1 || (e.a !== v && e.b !== v)) return; for (const x of trail(e.a === v ? e.b : e.a, used | 1 << i, s)) out.add(x) }); return out }
    if (g.edges.length < 8) { const t = new Set(upTo(g.n).flatMap(s => [...trail(s, 0, s)])); assert.equal(G.euler(g), t.has('circuit') ? 'circuit' : t.has('path') ? 'path' : 'no') }
    const pieces = (vs: number[], es: typeof g.edges) => { const left = new Set(vs); let c = 0; for (const v of vs) if (left.has(v)) { c++; const q = [v]; left.delete(v); while (q.length) { const x = q.pop()!; for (const e of es) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) if (a === x && left.has(b)) { left.delete(b); q.push(b) } } } return c }, all = pieces(upTo(g.n), g.edges)
    assert.equal(G.parts(g).length, all); const w = G.weak(g); assert.deepEqual(w.nodes, upTo(g.n).filter(v => pieces(upTo(g.n).filter(x => x !== v), g.edges.filter(e => e.a !== v && e.b !== v)) > all)); assert.deepEqual(w.edges, upTo(g.edges.length).filter(i => pieces(upTo(g.n), g.edges.filter((_, j) => j !== i)) > all))
  }
})
test('orders of a graph without cycles, and the kinds of edges of a search in depth', () => {
  const r = chance(9)
  for (let n = 0; n < 200; n++) {
    const g = rand(r, true, 2 + r.int(5), 0, 3), all = perms(upTo(g.n)).filter(p => g.edges.every(e => p.indexOf(e.a) < p.indexOf(e.b))), t = G.topo(g); assert.equal(t.ways, all.length); if (all.length) assert.deepEqual(t.order, all.map(p => p.join()).sort()[0].split(',').map(Number))
    const d = G.dfs(g, 0), above = (a: number, b: number) => { for (let v = b; v >= 0; v = d.up[v]) if (v === a) return true; return false }
    g.edges.forEach((e, i) => assert.equal(d.kind.get(i), d.up[e.b] === e.a ? 'tree' : above(e.b, e.a) ? 'back' : above(e.a, e.b) ? 'forward' : 'cross')); assert.deepEqual([...d.start, ...d.end].sort((a, b) => a - b), upTo(2 * g.n).map(i => i + 1))
    if (all.length) assert.ok(!g.edges.some((e, i) => d.kind.get(i) === 'back'))
  }
})

const high = (t: T.Bin | null): number => (t ? 1 + Math.max(high(t.l), high(t.r)) : 0), mid = (t: T.Bin | null): string[] => (t ? [...mid(t.l), t.k, ...mid(t.r)] : []), shape = (t: T.Bin | null): string => (t ? `(${shape(t.l)}${t.k}${shape(t.r)})` : ''), pick = (r: ReturnType<typeof chance>, n: number, most = 60) => [...new Set(r.list(n, most))]
test('search trees: in order after every change, and balanced as AVL trees are', () => {
  const r = chance(31)
  // Written apart from the other one, by calling itself all the way down.
  type N = { k: number; l: N | null; r: N | null }
  const h = (t: N | null): number => (t ? 1 + Math.max(h(t.l), h(t.r)) : 0), R = (t: N) => { const l = t.l!; t.l = l.r; l.r = t; return l }, L = (t: N) => { const x = t.r!; t.r = x.l; x.l = t; return x }, fix = (t: N) => { const b = h(t.l) - h(t.r); if (b > 1) { if (h(t.l!.l) < h(t.l!.r)) t.l = L(t.l!); return R(t) } if (b < -1) { if (h(t.r!.r) < h(t.r!.l)) t.r = R(t.r!); return L(t) } return t }
  const put = (t: N | null, k: number): N => { if (!t) return { k, l: null, r: null }; if (k < t.k) t.l = put(t.l, k); else if (k > t.k) t.r = put(t.r, k); return fix(t) }, out = (t: N | null, k: number): N | null => { if (!t) return null; if (k < t.k) t.l = out(t.l, k); else if (k > t.k) t.r = out(t.r, k); else { if (!t.l || !t.r) return t.l ?? t.r; let m = t.r; while (m.l) m = m.l; t.k = m.k; t.r = out(t.r, m.k) } return fix(t) }, say = (t: N | null): string => (t ? `(${say(t.l)}${t.k}${say(t.r)})` : '')
  for (let n = 0; n < 300; n++) {
    const keys = pick(r, 3 + r.int(12)), gone = keys.filter(() => !r.int(3)), steps = T.avl(keys.map(String), gone.map(String)), last = steps.at(-1)!.tree; let t: N | null = null; for (const k of keys) t = put(t, k); for (const k of gone) t = out(t, k)
    assert.equal(shape(last), say(t), `${keys} − ${gone}`); assert.deepEqual(mid(last).map(Number), keys.filter(k => !gone.includes(k)).sort((a, b) => a - b))
    let b: T.Bin | null = null; for (const k of keys) b = T.insert(b, String(k)); for (const k of gone) { b = T.remove(b, String(k), !!r.int(2)); } assert.deepEqual(mid(b).map(Number), keys.filter(k => !gone.includes(k)).sort((a, c) => a - c))
  }
  for (let n = 0; n < 40; n++) { const keys = pick(r, 2 + r.int(5), 9).map(String), build = (l: string[]) => l.reduce<T.Bin | null>((t, k) => T.insert(t, k), null), b = build(keys); assert.equal(Number(T.ways(b)), perms(keys).filter(p => shape(build(p)) === shape(b)).length) }
})
test('a tree is found again from two of its orders', () => {
  const r = chance(14), grow = (k: string[]): T.Bin | null => { if (!k.length) return null; const i = r.int(k.length); return { k: k[i], l: grow(k.slice(0, i)), r: grow(k.slice(i + 1)) } }
  for (let n = 0; n < 200; n++) { const l = upTo(1 + r.int(9)).map(i => String.fromCharCode(65 + i)), t = grow(l), o = T.orders(t); for (const k of ['pre', 'post', 'level'] as const) assert.equal(shape(T.fromOrders(o.mid, o[k], k)), shape(t)) }
})
test('heaps: in order at every step, by the usual way down and up', () => {
  const r = chance(41)
  for (let n = 0; n < 200; n++) for (const max of [true, false]) {
    const l = pick(r, 2 + r.int(11), 99), over = (x: number, y: number) => (max ? x > y : x < y), fine = (a: number[]) => a.every((x, i) => !i || !over(x, a[(i - 1) >> 1])), down = (a: number[], i: number) => { const k = [2 * i + 1, 2 * i + 2].filter(j => j < a.length && over(a[j], a[i])).sort((x, y) => (over(a[x], a[y]) ? -1 : 1))[0]; if (k !== undefined) { [a[i], a[k]] = [a[k], a[i]]; down(a, k) } }
    const a = [...l]; for (let i = a.length - 1; i >= 0; i--) down(a, i); const b = T.heap(l, max, 'build'); assert.deepEqual(b.a, a); assert.ok(fine(b.a))
    const c: number[] = []; for (const x of l) { c.push(x); for (let i = c.length - 1; i && over(c[i], c[(i - 1) >> 1]); i = (i - 1) >> 1) [c[i], c[(i - 1) >> 1]] = [c[(i - 1) >> 1], c[i]] } const d = T.heap(l, max, 'insert'); assert.deepEqual(d.a, c); assert.ok(d.steps.every(s => fine(s.a)))
    const tops = T.heap(l, max, 'build', l.length).steps.filter(s => s.what.startsWith('Take')).map(s => +s.what.match(/\d+/)![0]); assert.deepEqual(tops, [...l].sort((x, y) => (max ? y - x : x - y)))
  }
})
test('B and B+ trees keep every rule they have, whatever goes in', () => {
  const r = chance(23)
  for (let n = 0; n < 300; n++) for (const plus of [false, true]) {
    const p = 3 + r.int(4), leaf = plus ? 2 + r.int(3) : p - 1, o: T.BRule = { p, plus, leaf, big: !r.int(2) }, keys = pick(r, 4 + r.int(20), 99); let t: T.Page = { keys: [], kids: [] }, splits = 0; for (const k of keys) { const s = T.bInsert(t, String(k), o); t = s.root; splits += s.splits }
    const deep = new Set<number>(), leaves: string[] = [], walk = (x: T.Page, d: number, lo: number, hi: number, root: boolean) => {
      const k = x.keys.map(Number), is = !x.kids.length, most = is && plus ? leaf : p - 1; assert.ok(k.length <= most, `${k}`); assert.deepEqual(k, [...k].sort((a, b) => a - b)); assert.ok(k.every(v => (plus ? v >= lo : v > lo) && v < hi))
      if (!root) assert.ok(k.length >= (is && plus ? Math.floor((leaf + 1) / 2) : Math.floor((p - 1) / 2)), `${JSON.stringify(o)} ${k}`)
      if (is) { deep.add(d); leaves.push(...x.keys) } else { assert.equal(x.kids.length, k.length + 1); x.kids.forEach((c, i) => walk(c, d + 1, i ? k[i - 1] : lo, i < k.length ? k[i] : hi, false)); if (!plus) leaves.push(...x.keys) }
    }; walk(t, 0, -1, 1000, true); assert.equal(deep.size, 1); assert.deepEqual(leaves.map(Number).sort((a, b) => a - b), [...keys].sort((a, b) => a - b)); assert.equal(T.bNodes(t), 1 + splits + T.bHigh(t) - 1)
  }
})
test('Huffman’s code is as short as any, and no code begins another', () => {
  const r = chance(77)
  for (let n = 0; n < 200; n++) {
    const w = upTo(2 + r.int(6)).map(i => ({ s: String.fromCharCode(97 + i), w: 1 + r.int(30) })), c = [...T.huffman(w).codes], cost = sum(w.map(x => x.w * c.find(y => y[0] === x.s)![1].length)); assert.ok(c.every(([a, x]) => c.every(([b, y]) => a === b || !y.startsWith(x))))
    // The least over every way of joining two at a time.
    const memo = new Map<string, number>(), least = (l: number[]): number => { if (l.length < 2) return 0; const k = l.join(), v = memo.get(k); if (v !== undefined) return v; let b = Infinity; for (const i of upTo(l.length)) for (let j = i + 1; j < l.length; j++) { const s = l[i] + l[j]; b = Math.min(b, s + least([...l.filter((_, q) => q !== i && q !== j), s].sort((x, y) => x - y))) } memo.set(k, b); return b }
    if (w.length < 7) assert.equal(cost, least(w.map(x => x.w).sort((a, b) => a - b)))
  }
})
test('expressions: postfix, prefix and the tree all come to the same', () => {
  const r = chance(51), make = (d: number): string => (d && r.int(4) ? (r.int(2) ? `(${make(d - 1)}${r.of(['+', '-', '*', '/'])}${make(d - 1)})` : `${make(d - 1)}${r.of(['+', '-', '*'])}${make(d - 1)}`) : String(1 + r.int(9)))
  for (let n = 0; n < 400; n++) { const s = make(3), v = Function(`return ${s}`)() as number, p = T.toPostfix(T.toksOf(s)).out, t = T.fromPostfix(p); if (Number.isFinite(v)) assert.ok(near(T.worth(t)!, v), s); const pre: string[] = [], go = (x: T.Bin | null) => { if (x) { pre.push(x.k); go(x.l); go(x.r) } }; go(t); assert.equal(shape(T.fromPrefix(pre)), shape(t)) }
  assert.equal(T.toPostfix(T.toksOf('a+b*c-d')).out.join(''), 'abc*+d-'); assert.equal(T.toPostfix(T.toksOf('2^3^2')).out.join(' '), '2 3 2 ^ ^')
})
test('hash tables: every key where trying one place after another puts it', () => {
  const r = chance(61)
  for (let n = 0; n < 300; n++) {
    const m = r.of([7, 11, 13]), keys = pick(r, 3 + r.int(m - 2), 100), how = r.of(['linear', 'quad', 'double'] as const), h = (k: number) => k % m, h2 = (k: number) => 1 + (k % (m - 2)), t: (string | null)[] = new Array(m).fill(null), fail: string[] = []
    for (const k of keys) { let put = false; for (let i = 0; i < m * 2 && !put; i++) { const at = (h(k) + (how === 'linear' ? i : how === 'quad' ? i * i : i * h2(k))) % m; if (t[at] === null) { t[at] = String(k); put = true } } if (!put) fail.push(String(k)) }
    const a = T.hash(keys, m, how, h, h2); assert.deepEqual(a.slots, t); assert.deepEqual(a.failed, fail); const c = T.hash(keys, m, 'chain', h, h2).chains; assert.deepEqual(c.map(x => [...x].sort()), upTo(m).map(i => keys.filter(k => k % m === i).map(String).sort()))
  }
})
test('sorting: in order at the end, with as many steps as each way takes', () => {
  const r = chance(71)
  for (let n = 0; n < 300; n++) {
    const l = r.list(2 + r.int(10), 40), up = [...l].sort((a, b) => a - b), k = l.length, inv = sum(l.map((x, i) => l.slice(i + 1).filter(y => y < x).length)); assert.equal(A.inversions(l), inv)
    for (const how of ['bubble', 'select', 'insert', 'merge', 'quick-first', 'quick-last', 'radix']) { const s = A.sorted(l, how); if (s.rows.length) assert.deepEqual(s.rows.at(-1)!.a, up, how); assert.ok(s.rows.every(q => [...q.a].sort((a, b) => a - b).join() === up.join())) ; if (how === 'bubble' || how === 'select') assert.equal(s.tests, (k * (k - 1)) / 2); if (how === 'bubble' || how === 'insert') assert.equal(s.swaps, inv); if (how.startsWith('quick')) for (const q of s.rows) { const lo = q.mark[0], hi = q.mark.at(-1)!, p = q.pivot!; for (let i = lo; i <= hi; i++) assert.ok(i < p ? q.a[i] <= q.a[p] : q.a[i] >= q.a[p]) } }
  }
})
test('longest common part, steps between words, a full bag, and brackets for matrices', () => {
  const r = chance(81), inside = (s: string, t: string) => { let i = 0; for (const c of t) if (c === s[i]) i++; return i === s.length }
  for (let n = 0; n < 200; n++) {
    const word = (k: number) => upTo(1 + r.int(k)).map(() => r.of([...'abc'])), x = word(8), y = word(8), all = [...new Set(subsets(x).map(s => s.join('')))].filter(s => inside(s, y.join(''))), most = Math.max(...all.map(s => s.length)), L = A.lcs(x, y); assert.equal(L.t.at(-1)!.at(-1), most); assert.equal(L.all, all.filter(s => s.length === most).length); assert.ok(all.includes(L.one) && L.one.length === most)
    const memo = new Map<string, number>(), far = (i: number, j: number): number => { if (i === x.length) return y.length - j; if (j === y.length) return x.length - i; const q = `${i},${j}`, v = memo.get(q) ?? (x[i] === y[j] ? far(i + 1, j + 1) : 1 + Math.min(far(i + 1, j), far(i, j + 1), far(i + 1, j + 1))); memo.set(q, v); return v }; assert.equal(A.edit(x, y).at(-1)!.at(-1), far(0, 0))
    const k = 2 + r.int(5), w = r.list(k, 6).map(v => v + 1), v = r.list(k, 20).map(q => q + 1), W = 3 + r.int(12), K = A.knapsack(w, v, W), best = Math.max(...subsets(upTo(k)).filter(s => sum(s.map(i => w[i])) <= W).map(s => sum(s.map(i => v[i])))); assert.equal(K.t.at(-1)!.at(-1), best); assert.equal(sum(K.take.map(i => v[i - 1])), best); assert.ok(sum(K.take.map(i => w[i - 1])) <= W)
    const p = r.list(3 + r.int(4), 9).map(q => q + 1), cost = (i: number, j: number): number => (i === j ? 0 : Math.min(...upTo(j - i).map(s => cost(i, i + s) + cost(i + s + 1, j) + p[i] * p[i + s + 1] * p[j + 1]))); assert.equal(A.chain(p).m[0].at(-1), cost(0, p.length - 2))
  }
})
// What it says is rounded to three places, which comes to a little over so long a way.
test('recurrences grow as adding them up shows', () => {
  const r = chance(91), ln = (s: string, m: number, b: number) => { // the logarithm of what it says, at n = b^m
    const L = m * Math.log(b), t = s.replace('√n', 'n^{0.5}').match(/^(?:(1)$|(n)(?:\^\{([\d.]+)\})?)?\s*(?:\(?log n\)?(?:\^\{(-?[\d.]+)\})?)?( ?log log n)?$/); assert.ok(t, s); const k = t[1] ? 0 : t[2] ? +(t[3] ?? 1) : 0, rest = s.replace('log log n', ''), p = /log n/.test(rest) ? +(rest.match(/\(log n\)\^\{(-?[\d.]+)\}/)?.[1] ?? 1) : 0; return k * L + p * Math.log(L) + (t[5] ? Math.log(Math.log(L)) : 0) }
  for (let n = 0; n < 200; n++) {
    const a = 1 + r.int(8), b = 2 + r.int(3), k = r.int(4), p = r.int(3), R = A.recurrence(`T(n) = ${a}T(n/${b}) + ${k || p ? `${k ? `n^${k}` : ''}${p ? ` (log n)^${p}` : ''}` : '1'}`), s = A.solve(R), crit = Math.log(a) / Math.log(b); if (Math.abs(crit - k) > 1e-9 && Math.abs(crit - k) < 0.15) continue
    // T(b^m) in logarithms, unit by unit.
    const at: number[] = [0], add = (x: number, y: number) => Math.max(x, y) + Math.log1p(Math.exp(-Math.abs(x - y))); for (let m = 1; m <= 4000; m++) at.push(add(at[m - 1] + Math.log(a), k * m * Math.log(b) + p * Math.log(m * Math.log(b))))
    const grew = at[4000] - at[2000], says = ln(s.is, 4000, b) - ln(s.is, 2000, b); assert.ok(Math.abs(grew - says) < 0.02 + 1.1 * Math.log(b), `${a} ${b} ${k} ${p}: ${s.is}, ${grew} against ${says}`)
  }
  const is = (q: string) => A.solve(A.recurrence(q)).is; assert.equal(is('T(n) = 2T(n/2) + n'), 'n log n'); assert.equal(is('T(n) = 2T(n/2) + n/log n'), 'n log log n'); assert.equal(is('T(n) = T(n/2) + 1'), 'log n'); assert.equal(is('T(n) = 7T(n/2) + n^2'), 'n^{2.807}'); assert.equal(is('T(n) = T(n/3) + T(2n/3) + n'), 'n log n'); assert.equal(is('T(n) = T(n-1) + n'), 'n^{2}'); assert.equal(is('T(n) = 2T(n-1) + 1'), '2^{n}'); assert.equal(is('T(n) = T(n/5) + T(7n/10) + n'), 'n'); assert.equal(is('T(n) = √2 T(n/2) + √n'), '√n log n')
})
test('recurrences with roots, by adding up the logarithms', () => {
  const r = chance(121), is = (q: string) => A.solve(A.recurrence(q)).is; assert.equal(is('T(n) = T(√n) + 1'), 'log log n'); assert.equal(is('T(n) = 2T(√n) + 1'), 'log n'); assert.equal(is('T(n) = 2T(√n) + log n'), 'log n log log n'); assert.equal(is('T(n) = √n T(√n) + n'), 'n log log n'); assert.equal(is('T(n) = T(√n) + n'), 'n'); assert.equal(is('T(n) = 3T(n^(1/3)) + log n'), 'log n log log n')
  // With n = 2^m, and m itself a power of the root, the sum is short enough to do.
  for (let n = 0; n < 60; n++) {
    const a = 1 + r.int(5), by = 2 + r.int(2), p = r.int(3), crit = Math.log(a) / Math.log(by); if (Math.abs(crit - p) > 1e-9 && Math.abs(crit - p) < 0.3) continue; const says = is(`T(n) = ${a}T(n^(1/${by})) + ${p ? `(log n)^${p}` : '1'}`), S = [1]; for (let i = 1; i <= 60; i++) S.push(a * S[i - 1] + (by ** i) ** p)
    const m = [by ** 30, by ** 60], k = says.match(/^\(log n\)\^\{([\d.]+)\}/) ? +RegExp.$1 : /^log n/.test(says) ? 1 : 0, ll = /log log n$/.test(says), f = (x: number) => k * Math.log(x) + (ll ? Math.log(Math.log(x)) : 0); assert.ok(Math.abs(Math.log(S[60] / S[30]) - (f(m[1]) - f(m[0]))) < 0.08, `${a} ${by} ${p}: ${says}`)
  }
})

test('Boolean expressions are read as they are meant, however they are written', () => {
  const r = chance(101), V = ['A', 'B', 'C'], M = ['&', '|', '^', '!', '>', '='] as const, sign = { '&': ['·', ' and ', '*', '∧', ' && ', ''], '|': [' + ', ' or ', ' ∨ ', ' || '], '^': [' ⊕ ', ' xor ', '^'], '>': [' -> ', ' → ', ' ⇒ '], '=': [' <-> ', ' ↔ ', ' ⊙ '] }, rank = { '=': 1, '>': 2, '|': 3, '^': 4, '&': 5 } as const
  type E = { s: string; f(at: number[]): number; up: number }
  const make = (d: number): E => {
    if (!d || !r.int(4)) { const i = r.int(3); return { s: V[i], f: at => at[i], up: 9 } } const o = r.of(M), a = make(d - 1); if (o === '!') return r.int(2) ? { s: a.up > 8 ? `${a.s}'` : `(${a.s})'`, f: at => 1 - a.f(at), up: 9 } : { s: `¬${a.up > 7 ? a.s : `(${a.s})`}`, f: at => 1 - a.f(at), up: 7 }
    const b = make(d - 1), k = o === '=' && true, sg = r.of(sign[o]), up = k && sg === ' ⊙ ' ? 4 : rank[o], L = a.up >= up && !(o === '>' && a.up === up) ? a.s : `(${a.s})`, R = b.up > up || (o === '>' && b.up === up) ? b.s : `(${b.s})`
    return { s: sg === '' && /^[¬]/.test(R) ? `${L}${R}` : `${L}${sg}${R}`, f: at => { const x = a.f(at), y = b.f(at); return o === '&' ? x & y : o === '|' ? x | y : o === '^' ? x ^ y : o === '>' ? (1 - x) | y : +(x === y) }, up }
  }
  for (let n = 0; n < 1500; n++) { const e = make(3), x = B.parse(e.s), t = B.table(x, V), want = upTo(8).map(i => e.f([i >> 2 & 1, i >> 1 & 1, i & 1])); assert.deepEqual(t, want, e.s); for (const logic of [true, false]) assert.deepEqual(B.table(B.parse(B.say(x, logic)), V), want, `${e.s} said as ${B.say(x, logic)}`) }
  assert.throws(() => B.parse('A +')); assert.throws(() => B.parse('(A + B'))
})
test('the smallest sums of products are found, with every prime implicant', () => {
  const r = chance(111), ones = (n: number) => n.toString(2).replace(/0/g, '').length
  for (let n = 0; n < 220; n++) {
    const vars = 2 + r.int(3), N = 2 ** vars, kind = upTo(N).map(() => r.of([0, 0, 1, 1, 2])), on = upTo(N).filter(i => kind[i] === 1), dc = upTo(N).filter(i => kind[i] === 2); if (!on.length) continue
    const cubes = upTo(N).flatMap(gone => upTo(N).filter(v => !(v & gone)).map(v => ({ v, gone, of: upTo(N).filter(m => (m & ~gone) === v) }))).filter(c => c.of.every(m => kind[m])), prime = cubes.filter(c => !cubes.some(d => d !== c && c.of.every(m => d.of.includes(m)))), use = prime.filter(c => c.of.some(m => kind[m] === 1)), key = (c: { v: number; gone: number }) => `${c.v}/${c.gone}`
    const p = B.primes(on, dc, vars).primes; assert.deepEqual(p.map(key).sort(), use.map(key).sort()); const { best, must } = B.covers(p, on, vars); assert.deepEqual(must.map(key).sort(), use.filter(c => c.of.some(m => kind[m] === 1 && use.filter(d => d.of.includes(m)).length === 1)).map(key).sort())
    if (use.length > 11) continue
    const cost = (s: { gone: number }[]) => s.length * 100 + sum(s.map(c => vars - ones(c.gone))), all = subsets(use).filter(s => on.every(m => s.some(c => c.of.includes(m)))), least = Math.min(...all.map(cost)), set = (s: { v: number; gone: number }[]) => s.map(key).sort().join(' '), want = all.filter(s => cost(s) === least).map(set).sort(); assert.equal(best.length, Math.min(24, want.length)); assert.ok(best.every(b => want.includes(set(b))) && new Set(best.map(set)).size === best.length)
  }
})
