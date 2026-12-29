// Processes, memory and disks, worked out step by step.
import { Oops } from '../scene'
import { sum, upTo } from '../read'

/* ---------- the processor ---------- */

export interface Job { s: string; at: number; /** Bursts in turn: processor, waiting for a device, processor and so on. */ burst: number[]; rank: number }
export interface Slice { who: number | null; from: number; to: number; /** Only changing over. */ swap?: boolean }
export type Policy = 'fcfs' | 'sjf' | 'srtf' | 'ljf' | 'lrtf' | 'rr' | 'prio' | 'priop' | 'hrrn'
export interface Done { end: number[]; first: number[]; run: number[]; io: number[] }
/** Lets the jobs run. Ties go to the one that came first, then to the one named first. */
export function schedule(jobs: Job[], how: Policy, o: { q?: number; swap?: number; high?: boolean } = {}): { line: Slice[]; done: Done; changes: number } {
  const { q = 2, swap = 0, high = false } = o, n = jobs.length, line: Slice[] = [], left = jobs.map(j => [...j.burst]), since = jobs.map(j => j.at), end = new Array<number>(n).fill(-1), first = new Array<number>(n).fill(-1), waiting: { i: number; at: number }[] = jobs.map((j, i) => ({ i, at: j.at })), ready: number[] = []; let t = 0, last = -1, changes = 0
  const arrive = (upto: number, late: number | null = null) => { const now = waiting.filter(w => w.at <= upto).sort((a, b) => a.at - b.at || a.i - b.i); for (const w of now) { if (late !== null && w.at === upto && w.i === late) continue; waiting.splice(waiting.indexOf(w), 1); ready.push(w.i); since[w.i] = w.at } }
  const key = (i: number): number => { const b = left[i][0], rest = b; return { fcfs: since[i], sjf: b, srtf: rest, ljf: -b, lrtf: -rest, rr: 0, prio: high ? -jobs[i].rank : jobs[i].rank, priop: high ? -jobs[i].rank : jobs[i].rank, hrrn: -((t - since[i] + b) / b) }[how] }
  const best = () => { if (how === 'rr') return ready[0]; let b = ready[0]; for (const i of ready) if (key(i) < key(b) - 1e-12 || (Math.abs(key(i) - key(b)) < 1e-12 && (since[i] < since[b] || (since[i] === since[b] && i < b)))) b = i; return b }
  const put = (who: number | null, from: number, to: number, sw = false) => { if (to <= from) return; const z = line[line.length - 1]; if (z && z.who === who && z.to === from && !z.swap === !sw && how !== 'rr') z.to = to; else line.push({ who, from, to, ...(sw && { swap: true }) }) }
  const eager = how === 'srtf' || how === 'lrtf' || how === 'priop'
  for (let guard = 0; guard < 4000; guard++) {
    arrive(t); if (!ready.length) { if (!waiting.length) break; const next = Math.min(...waiting.map(w => w.at)); put(null, t, next); t = next; continue }
    const i = best(); ready.splice(ready.indexOf(i), 1); if (last !== i && last >= 0) { changes++; if (swap) { put(null, t, t + swap, true); t += swap; arrive(t) } } last = i; if (first[i] < 0) first[i] = t
    let to = t + left[i][0]; if (how === 'rr') to = Math.min(to, t + q)
    if (eager) { // Someone better may turn up on the way.
      const was = { t, b: left[i][0] }; for (const w of [...waiting].sort((a, b) => a.at - b.at)) { if (w.at >= to || w.at <= t) continue; const ran = w.at - was.t, mine = how === 'srtf' ? was.b - ran : how === 'lrtf' ? -(was.b - ran) : key(i), its = how === 'srtf' ? left[w.i][0] : how === 'lrtf' ? -left[w.i][0] : key(w.i); if (its < mine) { to = w.at; break } } if (how === 'lrtf') { const rival = ready.map(j => left[j][0]); for (const w of waiting) if (w.at < to) rival.push(left[w.i][0]); void rival; to = Math.min(to, t + 1) } }
    put(i, t, to); left[i][0] -= to - t; t = to; if (left[i][0] <= 1e-9) { left[i].shift(); arrive(t); if (left[i].length > 1) { const io = left[i].shift()!; waiting.push({ i, at: t + io }) } else end[i] = t } else { arrive(t); ready.push(i); if (how !== 'rr') void 0 }
  }
  // Where round robin gave the same one two turns running, they stay two turns.
  return { line, changes, done: { end, first, run: jobs.map(j => sum(j.burst.filter((_, k) => k % 2 === 0))), io: jobs.map(j => sum(j.burst.filter((_, k) => k % 2 === 1))) } }
}

/* ---------- banker ---------- */

/** All orders in which everyone can finish, counted, and the first of them. */
export function safe(alloc: number[][], need: number[][], free: number[], most = 12): { ways: number; order: number[]; work: number[][] } {
  const n = alloc.length, memo = new Map<number, number>(); if (n > most) throw new Oops(`Up to ${most} processes fit.`)
  const work = (m: number) => free.map((f, r) => f + sum(upTo(n).filter(i => m >> i & 1).map(i => alloc[i][r]))), can = (m: number) => { const w = work(m); return upTo(n).filter(i => !(m >> i & 1) && need[i].every((x, r) => x <= w[r])) }
  const go = (m: number): number => { if (m === 2 ** n - 1) return 1; const was = memo.get(m); if (was !== undefined) return was; const v = sum(can(m).map(i => go(m | 1 << i))); memo.set(m, v); return v }
  // The one that a sweep from the first to the last finds, over and over.
  const order: number[] = []; let m = 0; for (let more = true; more;) { more = false; for (const i of upTo(n)) if (can(m).includes(i)) { order.push(i); m |= 1 << i; more = true } } return { ways: go(0), order, work: order.map((_, k) => work(order.slice(0, k + 1).reduce((a, i) => a | 1 << i, 0))) }
}

/* ---------- pages ---------- */

export type Swap = 'fifo' | 'lru' | 'opt' | 'clock' | 'mru' | 'lfu'
export interface Look { page: string; frames: (string | null)[]; hit: boolean; slot: number; out: string | null; bits?: boolean[]; hand?: number }
export function replace(refs: string[], n: number, how: Swap): { rows: Look[]; faults: number } {
  const f: (string | null)[] = new Array<string | null>(n).fill(null), came = new Array<number>(n).fill(-1), used = new Array<number>(n).fill(-1), bit = new Array<boolean>(n).fill(false), often = new Map<string, number>(), rows: Look[] = []; let hand = 0, faults = 0
  refs.forEach((p, t) => {
    let k = f.indexOf(p), out: string | null = null; const hit = k >= 0; often.set(p, (often.get(p) ?? 0) + 1)
    if (!hit) {
      faults++; k = f.indexOf(null)
      if (how === 'clock') { if (k < 0) { while (bit[hand]) { bit[hand] = false; hand = (hand + 1) % n } k = hand } hand = (k + 1) % n } else if (k < 0) { const next = (i: number) => { const x = refs.indexOf(f[i]!, t + 1); return x < 0 ? Infinity : x }, pick = (score: (i: number) => number) => upTo(n).reduce((a, i) => (score(i) < score(a) || (score(i) === score(a) && came[i] < came[a]) ? i : a), 0); k = pick(how === 'fifo' ? i => came[i] : how === 'lru' ? i => used[i] : how === 'mru' ? i => -used[i] : how === 'lfu' ? i => often.get(f[i]!)! : i => -next(i)) }
      out = f[k]; if (out !== null && how === 'lfu') often.delete(out); f[k] = p; came[k] = t
    }
    used[k] = t; bit[k] = true; rows.push({ page: p, frames: [...f], hit, slot: k, out, ...(how === 'clock' && { bits: [...bit], hand }) })
  })
  return { rows, faults }
}

/* ---------- room in memory ---------- */

export interface Hole { from: number; size: number; /** Who is in it. */ who?: number }
/** Gives each request a place. With `fixed`, a hole is used up by whoever gets it. */
export function fit(holes: number[], asks: number[], how: 'first' | 'best' | 'worst' | 'next', fixed: boolean): { at: (number | null)[]; left: number[]; in: number[][] } {
  const left = [...holes], full = holes.map(() => false), inside = holes.map(() => [] as number[]); let from = 0
  const at = asks.map((a, j) => { const can = upTo(holes.length).filter(i => left[i] >= a && !(fixed && full[i])); if (!can.length) return null; const k = how === 'first' ? can[0] : how === 'next' ? can.find(i => i >= from) ?? can[0] : can.reduce((x, i) => ((how === 'best' ? left[i] < left[x] : left[i] > left[x]) ? i : x), can[0]); left[k] -= a; full[k] = true; inside[k].push(j); from = k; return k }); return { at, left, in: inside }
}
export interface Bud { size: number; from: number; kids?: [Bud, Bud]; who?: string; want?: number }
/** Splitting in halves until one is just big enough, and joining halves again when both are free. */
export function buddy(total: number, least: number, steps: { who: string; size: number | null }[]): { root: Bud; fail: string[] } {
  const root: Bud = { size: total, from: 0 }, fail: string[] = []
  const take = (b: Bud, need: number, who: string, want: number): boolean => { if (b.who || b.size < need) return false; if (b.size === need) { if (b.kids) return false; b.who = who; b.want = want; return true } if (!b.kids) b.kids = [{ size: b.size / 2, from: b.from }, { size: b.size / 2, from: b.from + b.size / 2 }]; if (take(b.kids[0], need, who, want) || take(b.kids[1], need, who, want)) return true; if (!b.kids[0].who && !b.kids[1].who && !b.kids[0].kids && !b.kids[1].kids) delete b.kids; return false }
  // The smallest free piece that is big enough is split first.
  const free = (b: Bud): Bud[] => (b.who ? [] : b.kids ? b.kids.flatMap(free) : [b]), give = (b: Bud, who: string): boolean => { if (b.who === who) { delete b.who; delete b.want; return true } if (!b.kids) return false; const ok = give(b.kids[0], who) || give(b.kids[1], who); if (ok && b.kids.every(k => !k.who && !k.kids)) delete b.kids; return ok }
  for (const s of steps) { if (s.size === null) { give(root, s.who); continue } let need = least; while (need < s.size) need *= 2; const spot = free(root).filter(b => b.size >= need).sort((a, b) => a.size - b.size || a.from - b.from)[0]; if (!spot || !take(spot, need, s.who, s.size)) fail.push(s.who) } return { root, fail }
}

/* ---------- disks ---------- */

export type Arm = 'fcfs' | 'sstf' | 'scan' | 'cscan' | 'look' | 'clook'
/** Where the head goes. `idle` marks the ways back on which nothing is read. */
export function arm(asks: number[], from: number, how: Arm, up: boolean, last: number): { path: number[]; idle: number[]; order: number[] } {
  const path = [from], idle: number[] = []; let left = [...asks], now = from; const go = (x: number) => { path.push(x); now = x }, above = () => left.filter(x => x >= from).sort((a, b) => a - b), below = () => left.filter(x => x < from).sort((a, b) => b - a)
  if (how === 'fcfs') left.forEach(go)
  else if (how === 'sstf') while (left.length) { const x = left.reduce((a, b) => (Math.abs(b - now) < Math.abs(a - now) || (Math.abs(b - now) === Math.abs(a - now) && (up ? b > a : b < a)) ? b : a)); left = left.filter((_, i) => i !== left.indexOf(x)); go(x) }
  else {
    const hi = above(), lo = left.filter(x => x <= from && !(x === from)).sort((a, b) => b - a), one = up ? hi : [...left.filter(x => x <= from)].sort((a, b) => b - a), two = up ? lo : left.filter(x => x > from).sort((a, b) => a - b); void below; one.forEach(go)
    if (two.length) { if (how === 'scan') { if (now !== (up ? last : 0)) go(up ? last : 0); two.forEach(go) } else if (how === 'look') two.forEach(go); else if (how === 'cscan') { if (now !== (up ? last : 0)) go(up ? last : 0); idle.push(path.length); go(up ? 0 : last); [...two].reverse().forEach((x, i) => { if (i || x !== now) go(x) }) } else { idle.push(path.length); [...two].reverse().forEach(go) } }
  }
  const want = new Map<number, number>(); for (const x of asks) want.set(x, (want.get(x) ?? 0) + 1); return { path, idle, order: path.slice(1).filter(x => { const c = want.get(x) ?? 0; if (c) want.set(x, c - 1); return c > 0 }) }
}
