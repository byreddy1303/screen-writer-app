// What the drawings about processes, memory and disks work out, held against plainer ways of doing the same.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as O from '../../src/ready/work/os.ts'
import { forks, sides, together } from '../../src/ready/work/together.ts'
import { chance, perms, sum, upTo } from './workhelp.ts'

/** One unit of time after another, as it would be done on paper. */
function byClock(jobs: O.Job[], how: O.Policy, q: number, high: boolean) {
  const left = jobs.map(j => [...j.burst]), since = jobs.map(j => j.at), end = jobs.map(() => -1), first = jobs.map(() => -1), out: { i: number; at: number }[] = jobs.map((j, i) => ({ i, at: j.at })); let ready: number[] = [], run = -1, used = 0
  const worth = (i: number, t: number) => { const b = left[i][0]; return how === 'fcfs' ? since[i] : how === 'sjf' || how === 'srtf' ? b : how === 'ljf' || how === 'lrtf' ? -b : how === 'hrrn' ? -(t - since[i] + b) / b : high ? -jobs[i].rank : jobs[i].rank }
  for (let t = 0; t < 500; t++) {
    let ended = false
    if (run >= 0 && !left[run][0]) { left[run].shift(); if (left[run].length) out.push({ i: run, at: t + left[run].shift()! }); else end[run] = t; ended = true }
    for (const w of out.filter(w => w.at === t).sort((a, b) => a.i - b.i)) { ready.push(w.i); since[w.i] = t }
    if (ended) run = -1
    if (how === 'rr' && run >= 0 && used === q) { ready.push(run); run = -1 }
    if (how === 'lrtf' && run >= 0) { ready.push(run); run = -1 }
    const best = () => [...ready].sort((a, b) => worth(a, t) - worth(b, t) || since[a] - since[b] || a - b)[0]
    if (run >= 0 && (how === 'srtf' || how === 'priop') && ready.length && worth(best(), t) < worth(run, t)) { ready.push(run); run = -1 }
    if (run < 0 && ready.length) { run = how === 'rr' ? ready[0] : best(); ready = ready.filter(i => i !== run); used = 0; if (first[run] < 0) first[run] = t }
    if (run >= 0) { left[run][0]--; used++ }
  }
  return { end, first }
}
test('every way of sharing the processor ends as it does unit by unit', () => {
  const r = chance(3)
  for (let n = 0; n < 900; n++) {
    const jobs: O.Job[] = upTo(1 + r.int(5)).map(i => ({ s: `P${i + 1}`, at: r.int(9), burst: r.int(4) ? [1 + r.int(8)] : [1 + r.int(4), 1 + r.int(5), 1 + r.int(4)], rank: 1 + r.int(4) })), q = 1 + r.int(4), high = !r.int(2)
    for (const how of ['fcfs', 'sjf', 'srtf', 'ljf', 'lrtf', 'rr', 'prio', 'priop', 'hrrn'] as const) {
      const a = O.schedule(jobs, how, { q, high }), b = byClock(jobs, how, q, high); assert.deepEqual(a.done.end, b.end, `${how} ${q} ${high} ${JSON.stringify(jobs)}`); assert.deepEqual(a.done.first, b.first, how)
      // The line has no gaps, and everyone gets as much as asked for.
      a.line.forEach((s, i) => { assert.ok(s.to > s.from); if (i) assert.equal(s.from, a.line[i - 1].to) }); jobs.forEach((j, i) => assert.equal(sum(a.line.filter(s => s.who === i).map(s => s.to - s.from)), a.done.run[i]))
    }
  }
})
const J = (l: [string, number, number, number?][]): O.Job[] => l.map(([s, at, b, r]) => ({ s, at, burst: [b], rank: r ?? 0 })), wait = (j: O.Job[], how: O.Policy, o = {}) => { const r = O.schedule(j, how, o).done; return sum(j.map((x, i) => r.end[i] - x.at - r.run[i])) / j.length }
test('averages that books give', () => {
  const a = J([['P1', 0, 24], ['P2', 0, 3], ['P3', 0, 3]]); assert.equal(wait(a, 'fcfs'), 17); assert.ok(Math.abs(wait(a, 'rr', { q: 4 }) - 17 / 3) < 1e-9)
  assert.equal(wait(J([['P1', 0, 6], ['P2', 0, 8], ['P3', 0, 7], ['P4', 0, 3]]), 'sjf'), 7); assert.equal(wait(J([['P1', 0, 8], ['P2', 1, 4], ['P3', 2, 9], ['P4', 3, 5]]), 'srtf'), 6.5)
  assert.equal(wait(J([['P1', 0, 10, 3], ['P2', 0, 1, 1], ['P3', 0, 2, 4], ['P4', 0, 1, 5], ['P5', 0, 5, 2]]), 'prio'), 8.2)
  const l = J([['P0', 0, 2], ['P1', 0, 4], ['P2', 0, 8]]), r = O.schedule(l, 'lrtf').done; assert.equal(sum(r.end) / 3, 13)
})
test('changing over takes time only between two different ones', () => {
  const r = O.schedule(J([['A', 0, 3], ['B', 0, 2]]), 'rr', { q: 2, swap: 1 }); assert.deepEqual(r.line.map(s => [s.who, s.from, s.to, !!s.swap]), [[0, 0, 2, false], [null, 2, 3, true], [1, 3, 5, false], [null, 5, 6, true], [0, 6, 7, false]]); assert.equal(r.changes, 2)
})
test('the banker finds every safe order', () => {
  const r = chance(8); let some = 0
  for (let n = 0; n < 400; n++) {
    const P = 2 + r.int(4), R = 1 + r.int(3), alloc = upTo(P).map(() => r.list(R, 4)), need = upTo(P).map(() => r.list(R, 6)), free = r.list(R, 4), a = O.safe(alloc, need, free)
    const ok = (o: number[]) => { const w = [...free]; return o.every(i => { if (!need[i].every((x, k) => x <= w[k])) return false; alloc[i].forEach((x, k) => { w[k] += x }); return true }) }, all = perms(upTo(P)).filter(ok)
    assert.equal(a.ways, all.length); assert.equal(a.order.length === P, all.length > 0); if (all.length) { some++; assert.ok(ok(a.order)) }
  }
  assert.ok(some > 50)
  const al = [[0, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]], most = [[7, 5, 3], [3, 2, 2], [9, 0, 2], [2, 2, 2], [4, 3, 3]], s = O.safe(al, most.map((m, i) => m.map((x, k) => x - al[i][k])), [3, 3, 2]); assert.deepEqual(s.order, [1, 3, 4, 0, 2]); assert.equal(s.ways, 16)
})
test('pages: each way of choosing who goes, against its own meaning', () => {
  const r = chance(21), faults = (l: string[], n: number, who: (f: string[], t: number) => string) => { const f: string[] = []; let c = 0; l.forEach((p, t) => { if (f.includes(p)) return; c++; if (f.length === n) f.splice(f.indexOf(who(f, t)), 1); f.push(p) }); return c }
  for (let n = 0; n < 500; n++) {
    const l = r.list(4 + r.int(12), 3 + r.int(4)).map(String), k = 1 + r.int(4), last = (p: string, t: number) => l.lastIndexOf(p, t - 1), next = (p: string, t: number) => { const i = l.indexOf(p, t); return i < 0 ? 99 : i }
    assert.equal(O.replace(l, k, 'fifo').faults, faults(l, k, f => f[0])); assert.equal(O.replace(l, k, 'lru').faults, faults(l, k, (f, t) => f.reduce((a, b) => (last(b, t) < last(a, t) ? b : a)))); assert.equal(O.replace(l, k, 'mru').faults, faults(l, k, (f, t) => f.reduce((a, b) => (last(b, t) > last(a, t) ? b : a))))
    // No choice at all does better than the best one.
    const memo = new Map<string, number>(), least = (f: string[], t: number): number => { if (t === l.length) return 0; if (f.includes(l[t])) return least(f, t + 1); const key = `${t} ${[...f].sort()}`, w = memo.get(key); if (w !== undefined) return w; const v = 1 + (f.length < k ? least([...f, l[t]], t + 1) : Math.min(...f.map(x => least([...f.filter(y => y !== x), l[t]], t + 1)))); memo.set(key, v); return v }
    assert.equal(O.replace(l, k, 'opt').faults, least([], 0)); void next
    // The clock: a hand that gives everyone used since it last came by one more chance.
    const fr: { p: string; u: boolean }[] = []; let hand = 0, c = 0; for (const p of l) { const h = fr.find(x => x.p === p); if (h) { h.u = true; continue } c++; if (fr.length < k) { fr.push({ p, u: true }); continue } while (fr[hand].u) { fr[hand].u = false; hand = (hand + 1) % k } fr[hand] = { p, u: true }; hand = (hand + 1) % k } assert.equal(O.replace(l, k, 'clock').faults, c)
  }
  const s = '7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1'.split(' '), b = '1 2 3 4 1 2 5 1 2 3 4 5'.split(' '); assert.deepEqual((['fifo', 'lru', 'opt'] as const).map(h => O.replace(s, 3, h).faults), [15, 12, 9]); assert.deepEqual([3, 4].map(n => O.replace(b, n, 'fifo').faults), [9, 10])
})
test('the head of a disk travels as far as it should', () => {
  const far = (p: number[]) => sum(p.slice(1).map((x, i) => Math.abs(x - p[i]))), q = [98, 183, 37, 122, 14, 124, 65, 67], go = (h: O.Arm, up: boolean) => far(O.arm(q, 53, h, up, 199).path)
  assert.equal(go('fcfs', true), 640); assert.equal(go('sstf', true), 236); assert.equal(go('scan', false), 53 + 183); assert.equal(go('scan', true), 146 + 185); assert.equal(go('look', true), 130 + 169); assert.equal(go('look', false), 39 + 169); assert.equal(go('cscan', true), 146 + 199 + 37); assert.equal(go('clook', true), 130 + 169 + 23)
  const r = chance(4); for (let n = 0; n < 300; n++) { const l = r.list(1 + r.int(8), 200), from = r.int(200); for (const h of ['fcfs', 'sstf', 'scan', 'cscan', 'look', 'clook'] as const) for (const up of [true, false]) assert.deepEqual([...O.arm(l, from, h, up, 199).order].sort((a, b) => a - b), [...l].sort((a, b) => a - b), `${h} ${up} ${from} ${l}`) }
})
test('room in memory: first, best and worst fit, and halves', () => {
  const h = [100, 500, 200, 300, 600], a = [212, 417, 112, 426]; assert.deepEqual(O.fit(h, a, 'first', false).at, [1, 4, 1, null]); assert.deepEqual(O.fit(h, a, 'best', false).at, [3, 1, 2, 4]); assert.deepEqual(O.fit(h, a, 'worst', false).at, [4, 1, 4, null])
  const r = chance(17)
  for (let n = 0; n < 200; n++) {
    const steps: { who: string; size: number | null }[] = [], held: string[] = []; for (const i of upTo(3 + r.int(10))) if (held.length && !r.int(3)) steps.push({ who: held.splice(r.int(held.length), 1)[0], size: null }); else { const w = `J${i}`; held.push(w); steps.push({ who: w, size: 1 + r.int(300) }) }
    // Blocks of the right size at places they may stand at, the free piece that is smallest first.
    const at = new Map<string, [number, number]>(), out: string[] = []
    const freeOf = (s: number, x: number) => ![...at.values()].some(([y, z]) => x < y + z && y < x + s)
    for (const s of steps) { if (s.size === null) { at.delete(s.who); continue } let need = 32; while (need < s.size) need *= 2; let got: [number, number] | null = null; for (let z = need; z <= 1024 && !got; z *= 2) for (let x = 0; x < 1024 && !got; x += z) if (freeOf(z, x) && (z === 1024 || !freeOf(z * 2, Math.floor(x / (2 * z)) * 2 * z))) got = [x, need]; if (got) at.set(s.who, got); else out.push(s.who) }
    const b = O.buddy(1024, 32, steps), there: Record<string, [number, number]> = {}, walk = (x: O.Bud) => { if (x.who) there[x.who] = [x.from, x.size]; x.kids?.forEach(walk) }; walk(b.root); assert.deepEqual(there, Object.fromEntries(at), JSON.stringify(steps)); assert.deepEqual(b.fail, out)
  }
})
test('how many processes a program makes, and what they print', () => {
  const n = (s: string) => forks(s).length, said = (s: string) => forks(s).flatMap(p => p.said).length
  assert.equal(n('fork(); fork(); fork();'), 8); assert.equal(said('fork(); fork(); printf("hi\\n"); fork(); printf("yo\\n");'), 12); assert.equal(n('if (fork() && fork()) fork();'), 4); assert.equal(n('fork() && fork() || fork();'), 5); assert.equal(n('int i; for (i = 0; i < 4; i++) if (i % 2 == 0) fork();'), 4); assert.equal(n('for (int i = 0; i < 3; i++) if (fork() == 0) break;'), 4); assert.equal(n('fork() || fork();'), 3)
  // Against following each process by hand.
  const r = chance(2), rand = (d: number): string => (d && r.int(3) ? `(${rand(d - 1)} ${r.of(['&&', '||'])} ${rand(d - 1)})` : 'fork()'), kids = (e: string): { t: number; f: number } => { if (e === 'fork()') return { t: 1, f: 1 }; let d = 0, i = 1; for (; i < e.length; i++) { if (e[i] === '(') d++; if (e[i] === ')') d--; if (!d && /^ (&&|\|\|) /.test(e.slice(i))) break } const a = kids(e.slice(1, i)), b = kids(e.slice(i + 4, -1)); return e[i + 1] === '&' ? { t: a.t * b.t, f: a.f + a.t * b.f } : { t: a.t + a.f * b.t, f: a.f * b.f } }
  for (let k = 0; k < 60; k++) { const e = rand(3), c = kids(e); if (c.t + c.f <= 60) assert.equal(n(`${e};`), c.t + c.f, e) }
})
test('processes that share variables: every way they can go', () => {
  const W = (s: string, i: string, o = {}) => together(sides(s), i, o), of = (w: ReturnType<typeof W>, v: string) => [...new Set(w.finals.map(f => f.match(new RegExp(`\\b${v} = (-?\\d+)`))![1]))].map(Number).sort((a, b) => a - b)
  assert.deepEqual(of(W('P1: x = x + 1\nP2: x = x + 2', 'x = 0'), 'x'), [1, 2, 3])
  assert.equal(of(W('P1: C = B - 1; B = 2 * C\nP2: D = 2 * B; B = D - 1', 'B = 2, C = 0, D = 0'), 'B').length, 3)
  const lots = 'W: wait(S); x = x + 1; signal(S)\nX: wait(S); x = x + 1; signal(S)\nY: wait(S); x = x - 2; signal(S)\nZ: wait(S); x = x - 2; signal(S)'; assert.equal(Math.max(...of(W(lots, 'x = 0, S = 2'), 'x')), 2); assert.deepEqual(of(W(lots, 'x = 0, S = 1'), 'x'), [-2])
  const two = (a: string, b: string, i: string) => W(`P0: ${a}\nP1: ${b}`, i, { again: true })
  const pet = two('flag[0] = 1; turn = 1; while (flag[1] && turn == 1); CS; flag[0] = 0', 'flag[1] = 1; turn = 0; while (flag[0] && turn == 0); CS; flag[1] = 0', 'flag[0] = 0, flag[1] = 0, turn = 0'); assert.equal(pet.both, null); assert.deepEqual([pet.blocks, pet.stuck, pet.starve], [[], [], []])
  const turn = two('while (turn != 0); CS; turn = 1', 'while (turn != 1); CS; turn = 0', 'turn = 0'); assert.equal(turn.both, null); assert.ok(turn.blocks.length)
  assert.ok(two('while (lock); lock = 1; CS; lock = 0', 'while (lock); lock = 1; CS; lock = 0', 'lock = 0').both); assert.equal(two('while (TestAndSet(&lock)); CS; lock = 0', 'while (TestAndSet(&lock)); CS; lock = 0', 'lock = 0').both, null)
  assert.ok(W('P1: wait(S); wait(Q); x = 1; signal(Q); signal(S)\nP2: wait(Q); wait(S); x = 2; signal(S); signal(Q)', 'S = 1, Q = 1, x = 0').stuck.length)
})
