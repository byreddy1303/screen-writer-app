// Functional dependencies and schedules, taken apart.
import { Oops } from '../scene'
import type { Table } from './sql'
import { upTo } from '../read'

/* ---------- dependencies ---------- */

export interface Fd { l: string[]; r: string[] }
export interface Rel { all: string[]; fds: Fd[] }
/** Attributes, one letter each or longer names parted by commas. */
export const attrs = (s: string, known?: string[]): string[] => { const t = s.replace(/[{}()]/g, ' ').trim(); if (/[\s,]/.test(t) || (known && known.includes(t))) return [...new Set(t.split(/[\s,]+/).filter(Boolean))]; return [...new Set(t.match(/[A-Za-z]\d*'*/g) ?? [])] }
export function relIn(all: string, deps: string): Rel {
  const a = attrs(all.replace(/^\s*[A-Za-z]\w*\s*\(/, '')), long = a.some(x => x.length > 2), read = (s: string) => (long ? attrs(s.includes(',') || /\s/.test(s.trim()) ? s : `${s},`) : attrs(s, a)), fds = deps.split(/[;\n]+|,(?=[^,;\n]*(?:->|→))/).map(x => x.trim()).filter(Boolean).map((f): Fd => { const m = f.split(/->|→/); if (m.length !== 2) throw new Oops(`“${f}” isn’t clear. Write AB -> C.`); return { l: read(m[0]), r: read(m[1]) } })
  for (const f of fds) for (const x of [...f.l, ...f.r]) if (!a.includes(x)) a.push(x); if (!a.length) throw new Oops('Type the attributes, such as ABCDE.'); if (a.length > 14) throw new Oops('Up to 14 attributes fit.'); return { all: a, fds }
}
export const say = (R: Rel, s: Iterable<string>) => { const l = R.all.filter(x => new Set(s).has(x)); return l.join(R.all.every(x => x.length === 1) ? '' : ', ') || '∅' }
export function closure(fds: Fd[], from: Iterable<string>): Set<string> { const c = new Set(from); for (let more = true; more;) { more = false; for (const f of fds) if (f.l.every(x => c.has(x))) for (const y of f.r) if (!c.has(y)) { c.add(y); more = true } } return c }
/** Every candidate key, the shortest first. */
export function keysOf(R: Rel): string[][] {
  const must = R.all.filter(x => !R.fds.some(f => f.r.includes(x) && !f.l.includes(x))), rest = R.all.filter(x => !must.includes(x)), out: string[][] = []
  for (let k = 0; k <= rest.length; k++) for (const s of picks(rest, k)) { const c = [...must, ...s]; if (out.some(q => q.every(x => c.includes(x)))) continue; if (closure(R.fds, c).size === R.all.length) out.push(R.all.filter(x => c.includes(x))) } return out
}
export function* picks<T>(a: T[], k: number, from = 0): Generator<T[]> { if (!k) { yield []; return } for (let i = from; i <= a.length - k; i++) for (const r of picks(a, k - 1, i + 1)) yield [a[i], ...r] }
/** How many superkeys there are. */
export function superkeys(R: Rel, keys: string[][]): number { const bit = (k: string[]) => k.reduce((m, x) => m | 1 << R.all.indexOf(x), 0), K = keys.map(bit); let n = 0; for (let m = 0; m < 2 ** R.all.length; m++) if (K.some(k => (k & m) === k)) n++; return n }
/** As few and as small dependencies as say the same. */
export function minimal(R: Rel): Fd[] {
  let F = R.fds.flatMap(f => f.r.filter(y => !f.l.includes(y)).map(y => ({ l: [...f.l], r: [y] })))
  F = F.map((f): Fd => { let l = f.l; for (const x of [...l]) { const less = l.filter(y => y !== x); if (less.length && closure(F, less).has(f.r[0])) l = less } return { l, r: f.r } }); F = F.filter((f, i) => F.findIndex(g => g.l.join() === f.l.join() && g.r[0] === f.r[0]) === i)
  for (let i = 0; i < F.length;) { const rest = F.filter((_, j) => j !== i); if (closure(rest, F[i].l).has(F[i].r[0])) F = rest; else i++ } return F
}
export const merged = (F: Fd[]): Fd[] => { const by = new Map<string, Fd>(); for (const f of F) { const k = f.l.join('\u0000'), w = by.get(k); if (w) w.r.push(...f.r); else by.set(k, { l: f.l, r: [...f.r] }) } return [...by.values()] }
export interface Form { nf: '1NF' | '2NF' | '3NF' | 'BCNF'; why: string }
export function normalForm(R: Rel, keys = keysOf(R)): Form {
  const prime = new Set(keys.flat()), F = R.fds.flatMap(f => f.r.filter(y => !f.l.includes(y)).map(y => ({ l: f.l, y }))), sup = (l: string[]) => closure(R.fds, l).size === R.all.length, s = (l: string[]) => say(R, l)
  // A part of a key that settles something that is in no key breaks the second normal form.
  for (const k of keys) for (let n = 1; n < k.length; n++) for (const p of picks(k, n)) for (const y of closure(R.fds, p)) if (!p.includes(y) && !prime.has(y)) return { nf: '1NF', why: `${s(p)} → ${y}, where ${s(p)} is only part of the key ${s(k)}` }
  const third = F.find(f => !sup(f.l) && !prime.has(f.y)); if (third) return { nf: '2NF', why: `${s(third.l)} → ${third.y}, where ${s(third.l)} is no superkey and ${third.y} is in no key` }
  const bc = F.find(f => !sup(f.l)); if (bc) return { nf: '3NF', why: `${s(bc.l)} → ${bc.y}, where ${s(bc.l)} is no superkey` }; return { nf: 'BCNF', why: 'every left side is a superkey' }
}
/** What holds within some of the attributes. */
export function project(R: Rel, part: string[]): Fd[] { const out: Fd[] = []; if (part.length > 12) return out; for (let k = 1; k < part.length; k++) for (const s of picks(part, k)) { const r = [...closure(R.fds, s)].filter(y => part.includes(y) && !s.includes(y) && !out.some(f => f.r.includes(y) && f.l.every(x => s.includes(x)))); if (r.length) out.push({ l: s, r }) } return out }
export function third(R: Rel, keys = keysOf(R)): string[][] { const M = merged(minimal(R)); let parts = M.map(f => R.all.filter(x => f.l.includes(x) || f.r.includes(x))); if (!parts.some(p => keys.some(k => k.every(x => p.includes(x))))) parts.push(keys[0]); parts = parts.filter((p, i) => !parts.some((q, j) => j !== i && p.every(x => q.includes(x)) && (q.length > p.length || j < i))); return parts }
export function bcnf(R: Rel): string[][] { const go = (part: string[]): string[][] => { const F = project(R, part), bad = F.find(f => !part.every(x => closure(R.fds, f.l).has(x))); if (!bad) return [part]; const c = part.filter(x => closure(R.fds, bad.l).has(x)); return [...go(c), ...go(part.filter(x => bad.l.includes(x) || !c.includes(x)))] }; return go(R.all).filter((p, i, a) => !a.some((q, j) => j !== i && p.every(x => q.includes(x)) && (q.length > p.length || j < i))) }
/** Whether joining the parts gives back what was there, by the chase, and which dependencies get lost. */
export function decomposed(R: Rel, parts: string[][]): { lossless: boolean; lost: Fd[]; rows: string[][] } {
  const T = parts.map((p, i) => R.all.map((x, j) => (p.includes(x) ? `a${j + 1}` : `b${i + 1}${j + 1}`))), col = (x: string) => R.all.indexOf(x); for (let more = true; more;) { more = false; for (const f of R.fds) for (const a of T) for (const b of T) if (a !== b && f.l.every(x => a[col(x)] === b[col(x)])) for (const y of f.r) { const k = col(y); if (a[k] === b[k]) continue; const keep = a[k][0] === 'a' ? a[k] : b[k][0] === 'a' ? b[k] : a[k] < b[k] ? a[k] : b[k], go = a[k] === keep ? b[k] : a[k]; for (const r of T) if (r[k] === go) r[k] = keep; more = true } }
  const lost = R.fds.filter(f => { const z = new Set(f.l); for (let more = true; more;) { more = false; for (const p of parts) for (const y of closure(R.fds, p.filter(x => z.has(x)))) if (p.includes(y) && !z.has(y)) { z.add(y); more = true } } return !f.r.every(y => z.has(y)) }); return { lossless: T.some(r => r.every(x => x[0] === 'a')), lost, rows: T }
}
/** Dependencies with as little as possible on the left that a table of rows doesn't contradict. */
export function holding(head: string[], rows: string[][], most = 2): Fd[] { const out: Fd[] = []; for (let k = 1; k <= most; k++) for (const l of picks(upTo(head.length), k)) for (const y of upTo(head.length)) { if (l.includes(y) || out.some(f => f.r[0] === head[y] && f.l.every(x => l.map(i => head[i]).includes(x)))) continue; const m = new Map<string, string>(); if (rows.every(r => { const key = l.map(i => r[i]).join('\u0000'), w = m.get(key); if (w === undefined) { m.set(key, r[y]); return true } return w === r[y] })) out.push({ l: l.map(i => head[i]), r: [head[y]] }) } return out }

/* ---------- schedules ---------- */

export interface Act { t: number; k: 'r' | 'w' | 'c' | 'a'; x: string }
export function actions(s: string): Act[] {
  const out = [...s.matchAll(/\b([rwca])(?:ead|rite|ommit|bort)?\s*_?(\d+)\s*(?:[([]\s*([A-Za-z]\w*)\s*[)\]])?/gi)].map(m => ({ t: +m[2], k: m[1].toLowerCase() as Act['k'], x: m[3] ?? '' })); if (!out.length) throw new Oops('Type the schedule, such as r1(x) w2(x) r1(y).'); const odd = out.find(a => (a.k === 'r' || a.k === 'w') && !a.x); if (odd) throw new Oops(`${odd.k}${odd.t} needs what it is about, as in ${odd.k}${odd.t}(x).`); if (out.length > 40) throw new Oops('Up to 40 steps fit.'); return out
}
const clash = (a: Act, b: Act) => a.t !== b.t && a.x === b.x && !!a.x && (a.k === 'w' || b.k === 'w') && 'rw'.includes(a.k) && 'rw'.includes(b.k)
export interface Judged { ts: number[]; edges: { a: number; b: number; x: string }[]; orders: number[][]; conflict: boolean; view: number[] | null; cascade: { recoverable: boolean; cascadeless: boolean; strict: boolean }; two: boolean; strictTwo: boolean; rigorous: boolean; stamp: string; thomas: string; reads: { by: number; from: number; x: string }[]; alike: number }
export function judge(A: Act[]): Judged {
  const ts = [...new Set(A.map(a => a.t))].sort((a, b) => a - b), gone = new Set(A.filter(a => a.k === 'a').map(a => a.t)), live = A.filter(a => !gone.has(a.t)), done = ts.filter(t => !gone.has(t)), edges: Judged['edges'] = [], at = (t: number, k: string) => A.findIndex(a => a.t === t && a.k === k), end = (t: number) => { const c = at(t, 'c'), b = at(t, 'a'); return c >= 0 ? c : b >= 0 ? b : A.reduce((m, a, i) => (a.t === t ? i : m), -1) + 0.5 }
  live.forEach((a, i) => live.slice(i + 1).forEach(b => { if (clash(a, b) && !edges.some(e => e.a === a.t && e.b === b.t && e.x === a.x)) edges.push({ a: a.t, b: b.t, x: a.x }) }))
  const orders: number[][] = [], grow = (o: number[]) => { if (orders.length > 500) return; if (o.length === done.length) { orders.push(o); return } for (const t of done) if (!o.includes(t) && !edges.some(e => e.b === t && !o.includes(e.a))) grow([...o, t]) }; grow([])
  // Who reads from whom, and who writes last, have to be as in some order one after another.
  const views = (S: Act[]) => { const last = new Map<string, number>(), r: string[] = [], n = new Map<string, number>(); for (const a of S) { if (a.k === 'r') { const k = `${a.t}${a.x}`, c = (n.get(k) ?? 0) + 1; n.set(k, c); r.push(`${a.t} ${a.x} ${c} ${last.get(a.x) ?? 0}`) } if (a.k === 'w') last.set(a.x, a.t) } return `${r.sort().join()}|${[...last].sort().join()}` }, mine = views(live), perms = (l: number[]): number[][] => (l.length < 2 ? [l] : l.flatMap((x, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map(p => [x, ...p]))), view = orders[0] ?? (done.length <= 7 ? perms(done).find(p => views(p.flatMap(t => live.filter(a => a.t === t))) === mine) ?? null : null)
  const reads: Judged['reads'] = []; A.forEach((a, i) => { if (a.k !== 'r') return; for (let j = i - 1; j >= 0; j--) if (A[j].k === 'w' && A[j].x === a.x && !(at(A[j].t, 'a') >= 0 && at(A[j].t, 'a') < i)) { if (A[j].t !== a.t) reads.push({ by: a.t, from: A[j].t, x: a.x }); break } })
  const recoverable = reads.every(r => (gone.has(r.by) ? true : !gone.has(r.from) && end(r.from) < end(r.by))), dirty = (kinds: string) => A.some((a, i) => kinds.includes(a.k) && a.x && A.slice(0, i).some(b => b.k === 'w' && b.x === a.x && b.t !== a.t && end(b.t) > i)), cascadeless = !dirty('r'), strict = !dirty('rw')
  // Under 2PL each has a moment when it holds all its locks. These have to fit between the steps. Some kinds of lock may be kept until the end.
  const pairs = live.flatMap((a, i) => live.slice(i + 1).filter(b => clash(a, b)).map(b => ({ a, b }))), pos = (f: (a: Act) => boolean) => A.map((a, i) => (f(a) ? i : -1)).filter(i => i >= 0)
  const locks = (kept: string) => {
    if (!orders.length) return false; const low = new Map(done.map(t => [t, -1])), high = new Map(done.map(t => [t, Infinity]))
    for (const { a, b } of pairs) { const freed = kept.includes(a.k) ? end(a.t) : Math.max(...pos(q => q.t === a.t && q.x === a.x)), wanted = Math.min(...pos(q => q.t === b.t && q.x === a.x && (a.k === 'w' || q.k === 'w'))); if (freed >= wanted) return false; low.set(b.t, Math.max(low.get(b.t)!, freed)); high.set(a.t, Math.min(high.get(a.t)!, wanted)) }
    const o = orders[0]; for (const t of o) for (const e of edges) if (e.a === t) low.set(e.b, Math.max(low.get(e.b)!, low.get(t)!)); for (const t of [...o].reverse()) for (const e of edges) if (e.b === t) high.set(e.a, Math.min(high.get(e.a)!, high.get(t)!)); return done.every(t => low.get(t)! < high.get(t)!)
  }
  const stampOf = (thomas: boolean) => { const R = new Map<string, number>(), W = new Map<string, number>(), skip: string[] = []; for (const a of A) { if (a.k === 'r') { if (a.t < (W.get(a.x) ?? 0)) return `no, r${a.t}(${a.x}) comes too late`; R.set(a.x, Math.max(R.get(a.x) ?? 0, a.t)) } if (a.k === 'w') { if (a.t < (R.get(a.x) ?? 0)) return `no, w${a.t}(${a.x}) comes too late`; if (a.t < (W.get(a.x) ?? 0)) { if (!thomas) return `no, w${a.t}(${a.x}) comes too late`; skip.push(`w${a.t}(${a.x})`); continue } W.set(a.x, a.t) } } return skip.length ? `yes, leaving out ${skip.join(', ')}` : 'yes' }
  return { ts, edges, orders, conflict: orders.length > 0, view: view ?? null, cascade: { recoverable, cascadeless: cascadeless && recoverable, strict: strict && cascadeless && recoverable }, two: locks(''), strictTwo: locks('w'), rigorous: locks('rw'), stamp: stampOf(false), thomas: stampOf(true), reads, alike: alike(live) }
}
/** How many schedules of the same steps are conflict equivalent to this one, itself included. */
export function alike(A: Act[]): number { const S = A.filter(a => 'rw'.includes(a.k)), n = S.length; if (n > 20) return NaN; const pre = S.map((b, j) => S.reduce((m, a, i) => (i < j && (a.t === b.t || clash(a, b)) ? m | 1 << i : m), 0)), memo = new Map<number, number>(), go = (m: number): number => { if (m === 2 ** n - 1) return 1; const w = memo.get(m); if (w !== undefined) return w; let c = 0; for (let j = 0; j < n; j++) if (!(m >> j & 1) && (pre[j] & m) === pre[j]) c += go(m | 1 << j); memo.set(m, c); return c }; return go(0) }

/* ---------- keys that point elsewhere ---------- */

export type Rule = 'cascade' | 'null' | 'refuse'
/** Column `c` of table `t` points to column `kc` of table `k`. */
export interface Points { t: number; c: number; k: number; kc: number; rule: Rule }
export interface Taken { /** For every row that goes: in which wave, 0 being the one that was asked for. */ gone: Map<string, number>; /** Places that become NULL. */ empty: Set<string>; /** A row that stands in the way. */ no: [number, number] | null }
/** What taking rows out of a table takes along. Rows are named “table,row”. */
export function takeOut(T: Table[], P: Points[], first: [number, number][]): Taken {
  const gone = new Map(first.map(([t, r]) => [`${t},${r}`, 0])), empty = new Set<string>(), line = [...first]
  for (let i = 0; i < line.length; i++) {
    const [t, r] = line[i], wave = gone.get(`${t},${r}`)!
    for (const p of P) if (p.k === t && p.rule !== 'refuse') T[p.t].rows.forEach((row, j) => {
      if (row[p.c] === null || row[p.c] !== T[t].rows[r][p.kc] || gone.has(`${p.t},${j}`)) return
      if (p.rule === 'cascade') { gone.set(`${p.t},${j}`, wave + 1); line.push([p.t, j]) } else empty.add(`${p.t},${j},${p.c}`)
    })
  }
  for (const s of [...empty]) if (gone.has(s.split(',').slice(0, 2).join())) empty.delete(s)
  let no: Taken['no'] = null
  for (const [t, r] of line) for (const p of P) if (p.k === t && p.rule === 'refuse') T[p.t].rows.forEach((row, j) => { if (!no && row[p.c] !== null && row[p.c] === T[t].rows[r][p.kc] && !gone.has(`${p.t},${j}`)) no = [p.t, j] })
  return { gone, empty, no }
}
