// What the drawings about databases work out, held against slower ways that can't be wrong in the same manner.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as D from '../../src/ready/work/db.ts'
import { ask, cell, heads, tablesIn } from '../../src/ready/work/sql.ts'
import { chance, perms, subsets } from './workhelp.ts'

test('closures, keys and superkeys are what trying every set of attributes gives', () => {
  const r = chance(11)
  for (let n = 0; n < 150; n++) {
    const all = [...'ABCDE'].slice(0, 3 + r.int(3)), some = (k: number) => { const s = all.filter(() => r.int(3) === 0); return s.length ? s.slice(0, k) : [r.of(all)] }
    const fds = Array.from({ length: 1 + r.int(5) }, () => ({ l: some(3), r: some(2) })), R = { all, fds }
    // A set holds everything it settles when no dependency leads out of it.
    const shut = (s: Set<string>) => fds.every(f => !f.l.every(x => s.has(x)) || f.r.every(x => s.has(x))), closed = subsets(all).map(s => new Set(s)).filter(shut)
    const least = (from: string[]) => closed.filter(c => from.every(x => c.has(x))).reduce((a, b) => (b.size < a.size ? b : a))
    for (const s of subsets(all)) assert.deepEqual([...D.closure(fds, s)].sort(), [...least(s)].sort())
    const sup = subsets(all).filter(s => least(s).size === all.length), keys = sup.filter(s => !sup.some(q => q.length < s.length && q.every(x => s.includes(x))))
    assert.deepEqual(D.keysOf(R).map(k => k.join('')).sort(), keys.map(k => k.join('')).sort()); assert.equal(D.superkeys(R, D.keysOf(R)), sup.length)
    // The normal form, by what each of them means for every dependency that follows.
    const prime = new Set(keys.flat()), every = subsets(all).flatMap(l => all.filter(y => !l.includes(y) && least(l).has(y)).map(y => ({ l, y }))), superkey = (l: string[]) => least(l).size === all.length
    const form = every.every(f => superkey(f.l)) ? 'BCNF' : every.every(f => superkey(f.l) || prime.has(f.y)) ? '3NF' : every.every(f => prime.has(f.y) || !keys.some(k => f.l.length < k.length && f.l.every(x => k.includes(x)))) ? '2NF' : '1NF'
    assert.equal(D.normalForm(R).nf, form, JSON.stringify(R))
    // The least cover says the same, with nothing in it that could go.
    const m = D.minimal(R); for (const s of subsets(all)) assert.deepEqual([...D.closure(m, s)].sort(), [...least(s)].sort())
    m.forEach((f, i) => { assert.ok(!D.closure(m.filter((_, j) => j !== i), f.l).has(f.r[0])); for (const x of f.l) if (f.l.length > 1) assert.ok(!D.closure(m, f.l.filter(y => y !== x)).has(f.r[0])) })
    for (const parts of [D.third(R), D.bcnf(R)]) { assert.ok(D.decomposed(R, parts).lossless, JSON.stringify([R, parts])); assert.deepEqual([...new Set(parts.flat())].sort(), [...all].sort()) }
    assert.deepEqual(D.decomposed(R, D.third(R)).lost, [])
    for (const [parts, nf] of [[D.third(R), ['3NF', 'BCNF']], [D.bcnf(R), ['BCNF']]] as const) for (const p of parts) assert.ok(nf.includes(D.normalForm({ all: p, fds: D.project(R, p) }).nf as never), JSON.stringify([R, p]))
  }
})
test('GATE 2013: four keys, and the first normal form', () => {
  const R = D.relIn('ABCDEFGH', 'CH -> G, A -> BC, B -> CFH, E -> A, F -> EG')
  assert.deepEqual(D.keysOf(R).map(k => D.say(R, k)).sort(), ['AD', 'BD', 'DE', 'DF']); assert.equal(D.normalForm(R).nf, '1NF')
  assert.deepEqual(D.keysOf(D.relIn('EFGHIJKLMN', 'EF -> G; F -> IJ; EH -> KL; K -> M; L -> N')), [['E', 'F', 'H']])
})

/** Every way to lock and unlock between the steps is tried. */
function locked(A: D.Act[], how: 'two' | 'strict' | 'rigorous'): boolean {
  const ts = [...new Set(A.map(a => a.t))], xs = [...new Set(A.map(a => a.x).filter(Boolean))], end = (t: number) => { const c = A.findIndex(a => a.t === t && a.k === 'c'); return c >= 0 ? c : Math.max(...A.map((a, i) => (a.t === t ? i : -1))) }
  type S = { l: number[]; shrink: boolean[] }
  const key = (s: S) => s.l.join('') + s.shrink.map(Number).join(''), id = (t: number, x: string) => ts.indexOf(t) * xs.length + xs.indexOf(x)
  const spread = (from: Map<string, S>, i: number) => { // before step i
    const q = [...from.values()], seen = new Map(from)
    for (let k = 0; k < q.length; k++) for (const [ti, t] of ts.entries()) for (const x of xs) {
      const s = q[k], j = id(t, x), had = s.l[j], put = (v: number, shrink: boolean) => { const n: S = { l: [...s.l], shrink: [...s.shrink] }; n.l[j] = v; n.shrink[ti] = shrink; const w = key(n); if (!seen.has(w)) { seen.set(w, n); q.push(n) } }
      const others = ts.filter(u => u !== t).map(u => s.l[id(u, x)])
      if (!s.shrink[ti]) { if (had < 1 && others.every(o => o < 2)) put(1, false); if (had < 2 && others.every(o => o === 0)) put(2, false) }
      const over = i > end(t); if (had && (how === 'two' || over || (how === 'strict' && had === 1))) put(0, true)
    }
    return seen
  }
  let now = new Map<string, S>(), s0: S = { l: ts.flatMap(() => xs.map(() => 0)), shrink: ts.map(() => false) }; now.set(key(s0), s0)
  A.forEach((a, i) => { now = spread(now, i); if (a.k === 'r' || a.k === 'w') now = new Map([...now].filter(([, s]) => s.l[id(a.t, a.x)] >= (a.k === 'w' ? 2 : 1))) })
  return now.size > 0
}
test('schedules are judged as trying every order and every way to lock would judge them', () => {
  const r = chance(5); let yes = 0
  for (let n = 0; n < 300; n++) {
    const T = 2 + r.int(2), lists = Array.from({ length: T }, (_, t) => [...Array.from({ length: 1 + r.int(3) }, () => ({ t: t + 1, k: r.of(['r', 'w'] as const), x: r.of(['x', 'y']) })), ...(r.int(4) ? [{ t: t + 1, k: 'c' as const, x: '' }] : [])] as D.Act[]), A: D.Act[] = []
    while (lists.some(l => l.length)) { const l = r.of(lists.filter(q => q.length)); A.push(l.shift()!) }
    const say = A.map(a => `${a.k}${a.t}${a.x && `(${a.x})`}`).join(' '), j = D.judge(A), ts = [...new Set(A.map(a => a.t))].sort(), rw = A.filter(a => a.k !== 'c')
    const clash = (a: D.Act, b: D.Act) => a.t !== b.t && a.x === b.x && (a.k === 'w' || b.k === 'w'), one = (p: number[]) => p.flatMap(t => rw.filter(a => a.t === t))
    const agrees = (p: number[]) => rw.every((a, i) => rw.slice(i + 1).every(b => !clash(a, b) || p.indexOf(a.t) < p.indexOf(b.t))), orders = perms(ts).filter(agrees)
    assert.deepEqual(j.orders.map(o => o.join('')).sort(), orders.map(o => o.join('')).sort(), say); assert.equal(j.conflict, orders.length > 0)
    const sees = (S: D.Act[]) => { const last: Record<string, number> = {}, out: string[] = []; for (const a of S) if (a.k === 'r') out.push(`${rw.indexOf(a)}<${last[a.x] ?? 0}`); else last[a.x] = a.t; return `${out.sort()}|${last.x ?? 0}${last.y ?? 0}` }
    assert.equal(!!j.view, perms(ts).some(p => sees(one(p)) === sees(rw)), say)
    assert.equal(j.two, locked(A, 'two'), `2PL ${say}`); assert.equal(j.strictTwo, locked(A, 'strict'), `strict 2PL ${say}`); assert.equal(j.rigorous, locked(A, 'rigorous'), `rigorous 2PL ${say}`)
    yes += +j.two
    // How many orders of all the steps keep every clash the way round it is.
    if (rw.length <= 7) assert.equal(j.alike, perms(rw.map((_, i) => i)).filter(p => p.every((i, at) => p.slice(at + 1).every(k => i < k || !(rw[i].t === rw[k].t || clash(rw[i], rw[k]))))).length, say)
  }
  assert.ok(yes > 60)
})
test('recoverable, cascadeless and strict, by hand', () => {
  const c = (s: string) => { const q = D.judge(D.actions(s)).cascade; return [q.recoverable, q.cascadeless, q.strict] }
  assert.deepEqual(c('w1(x) r2(x) w2(y) c2 c1'), [false, false, false]); assert.deepEqual(c('w1(x) r2(x) w2(y) c1 c2'), [true, false, false]); assert.deepEqual(c('w1(x) c1 r2(x) w2(y) c2'), [true, true, true]); assert.deepEqual(c('w1(x) w2(x) c1 c2'), [true, true, false]); assert.deepEqual(c('r1(x) w2(x) c2 r1(y) c1'), [true, true, true])
})
test('two transactions that share one item: 1 schedule equivalent to the first before the second, 53 the other way round', () => {
  const n = (s: string) => D.judge(D.actions(s)).alike
  assert.equal(n('r1(X) w1(X) r1(Y) w1(Y) r2(Y) w2(Y) r2(Z) w2(Z)'), 1); assert.equal(n('r2(Y) w2(Y) r2(Z) w2(Z) r1(X) w1(X) r1(Y) w1(Y)'), 53)
})
test('kept until the end, a lock can make two phases impossible', () => {
  const j = D.judge(D.actions('w1(x) r2(y) w3(y) c1 r2(x) c2 c3')); assert.deepEqual([j.two, j.strictTwo, j.rigorous], [true, false, false])
})
test('timestamps: what comes too late, and what Thomas’ rule lets pass', () => {
  const s = (x: string) => { const j = D.judge(D.actions(x)); return [j.stamp, j.thomas] }
  assert.deepEqual(s('r1(x) w2(x) w1(x)'), ['no, w1(x) comes too late', 'yes, leaving out w1(x)']); assert.deepEqual(s('r2(x) w1(x)'), ['no, w1(x) comes too late', 'no, w1(x) comes too late']); assert.deepEqual(s('w1(x) r2(x) w2(x)'), ['yes', 'yes'])
})

const T = tablesIn('Emp(id, name, dept, sal)\n1, Asha, CS, 50\n2, Ravi, CS, 40\n3, Meena, EE, 60\n4, Kiran, EE, 45\n5, John, ME, NULL\n\nDept(dept, head)\nCS, Asha\nEE, Meena\nCE, Tara')
const q = (s: string, t = T) => { const r = ask(s, t); return r.rows.map(x => x.map(cell).join(' ')).join(' / ') }
test('queries in SQL give what they should, NULL and all', () => {
  assert.equal(q('select name from Emp where sal > 45'), 'Asha / Meena'); assert.equal(q('select name from Emp where not (sal > 45)'), 'Ravi / Kiran')
  assert.equal(q('select dept, count(*), avg(sal) as a from Emp group by dept having count(*) > 1 order by a desc'), 'EE 2 52.5 / CS 2 45'); assert.equal(q('select count(sal), count(*), sum(sal) from Emp'), '4 5 195')
  assert.equal(q('select e.name from Emp e where e.sal > (select avg(sal) from Emp f where f.dept = e.dept)'), 'Asha / Meena')
  assert.equal(q('select name from Emp where sal >= all (select sal from Emp)'), ''); assert.equal(q('select name from Emp where sal >= all (select sal from Emp where sal is not null)'), 'Meena')
  assert.equal(q('select name from Emp where sal not in (40, NULL)'), ''); assert.equal(q('select name from Emp where sal > any (select sal from Emp)'), 'Asha / Meena / Kiran')
  assert.equal(q('select dept from Dept except select dept from Emp'), 'CE'); assert.equal(q('select dept from Emp union all select dept from Dept').split(' / ').length, 8); assert.equal(q('select dept from Emp union select dept from Dept').split(' / ').length, 4)
  assert.equal(q('select d.dept from Dept d where not exists (select * from Emp e where e.dept = d.dept)'), 'CE'); assert.equal(q('select x.name, y.name from Emp x, Emp y where x.dept = y.dept and x.id < y.id'), 'Asha Ravi / Meena Kiran')
  assert.equal(q('select * from Emp left outer join Dept on Emp.dept = Dept.dept where head is null'), '5 John ME NULL NULL NULL'); assert.deepEqual(heads(ask('select * from Emp natural join Dept', T)), ['dept', 'id', 'name', 'sal', 'head'])
  assert.throws(() => ask('select nme from Emp', T)); assert.throws(() => ask('select name from Emp where', T))
})
test('relational algebra: selection, projection, the joins and division', () => {
  assert.equal(q('π name (σ sal > 45 (Emp))'), 'Asha / Meena'); assert.equal(q('π_{name, head}(Emp ⋈ Dept)'), 'Asha Asha / Ravi Asha / Meena Meena / Kiran Meena'); assert.equal(ask('Emp ⟗ Dept', T).rows.length, 6); assert.equal(ask('Emp ⟕ Dept', T).rows.length, 5); assert.equal(ask('Emp × Dept', T).rows.length, 15)
  const S = tablesIn('R(s, c)\ns1, c1\ns1, c2\ns2, c1\ns3, c1\ns3, c2\nS(c)\nc1\nc2'); assert.equal(q('R ÷ S', S), 's1 / s3'); assert.equal(q('select s from R group by s having count(distinct c) = (select count(*) from S)', S), 's1 / s3')
})
