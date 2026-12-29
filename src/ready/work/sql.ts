// SQL and relational algebra on small tables, as they are written in question papers.
import { Oops } from '../scene'

export type Val = number | string | null
export interface Table { name: string; cols: string[]; rows: Val[][] }
type Col = { ts: string[]; c: string }
export interface Rel { cols: Col[]; rows: Val[][] }
type Truth = boolean | null
type E = { o: 'v'; v: Val } | { o: 'c'; t?: string; c: string } | { o: 'b'; s: string; a: E; b: E } | { o: 'u'; s: 'not' | '-'; a: E } | { o: 'agg'; f: string; d: boolean; a: E | null } | { o: 'in'; a: E[]; l?: E[]; q?: Q } | { o: 'ex'; q: Q } | { o: 'any'; s: string; a: E; q: Q; all: boolean } | { o: 'q'; q: Q } | { o: 'null'; a: E } | { o: 'case'; w: [E, E][]; e: E | null } | { o: 'f'; s: string; a: E[] }
type From = { t: 'table'; name: string; as: string } | { t: 'q'; q: Q; as: string; cols?: string[] } | { t: 'join'; kind: string; nat: boolean; on: E | null; using: string[] | null; a: From; b: From }
type Item = { star: true; of?: string } | { star?: false; e: E; as?: string }
type Q = { o: 'select'; d: boolean; items: Item[]; from: From | null; where: E | null; by: E[]; having: E | null; order: { e: E; down: boolean }[]; limit: number | null } | { o: 'set'; s: string; all: boolean; a: Q; b: Q; order: { e: E; down: boolean }[] }

const lit = (s: string): Val => { const t = s.trim(); if (/^null$/i.test(t) || t === '–' || t === '-') return null; const u = t.replace(/^['"‘“](.*)['"’”]$/, '$1'); return u === t && t !== '' && !Number.isNaN(Number(t)) ? Number(t) : u }
/** Tables as Emp(id, name) and rows under it, one after another. */
export function tablesIn(s: string): Table[] {
  const out: Table[] = []
  for (const l0 of s.split('\n')) { const l = l0.trim(); if (!l) continue; const m = l.match(/^([A-Za-z]\w*)\s*[:(]\s*([A-Za-z_][\w#]*(?:\s*[,\s]\s*[A-Za-z_][\w#]*)*)\s*\)?\s*$/); if (m) { out.push({ name: m[1], cols: m[2].split(/[\s,]+/).filter(Boolean), rows: [] }); continue } const t = out[out.length - 1]; if (!t) throw new Oops('Begin each table with its name and columns, as in Emp(id, name).'); const r = (l.includes(',') ? l.split(',') : l.split(/\s+/)).map(lit); if (r.length !== t.cols.length) throw new Oops(`In ${t.name}, “${l}” has ${r.length} values for ${t.cols.length} columns.`); t.rows.push(r) }
  if (!out.length) throw new Oops('Type the tables, as in Emp(id, name) with the rows under it.'); return out
}

/* ---------- reading ---------- */

const RESERVED = new Set('select distinct from where group by having order union intersect except minus on using join inner left right full outer natural cross and or not in exists between like is null as asc desc all any some case when then else end limit'.split(' ')), AGG = new Set(['count', 'sum', 'avg', 'min', 'max'])
class Reader {
  t: string[]; i = 0
  constructor(s: string) { this.t = s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/≠/g, '<>').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/[−–]/g, '-').replace(/--.*$/gm, '').match(/'(?:[^']|'')*'|"[^"]*"|\d+\.?\d*|[A-Za-z_][\w#]*|<>|!=|<=|>=|\|\||\S/g) ?? [] }
  get now() { return (this.t[this.i] ?? '').toLowerCase() }
  is(...w: string[]) { return w.every((x, k) => (this.t[this.i + k] ?? '').toLowerCase() === x) }
  try(...w: string[]) { if (!this.is(...w)) return false; this.i += w.length; return true }
  need(w: string) { if (!this.try(w)) throw new Oops(this.t[this.i] ? `${w.toUpperCase()} is missing before “${this.t[this.i]}”.` : `${w.toUpperCase()} is missing at the end.`) }
  name(): string { const x = this.t[this.i]; if (!x || !/^[A-Za-z_"]/.test(x) || RESERVED.has(x.toLowerCase())) throw new Oops(x ? `“${x}” is in the wrong place.` : 'The query isn’t finished yet.'); this.i++; return x.replace(/"/g, '') }
  query(): Q {
    let a = this.part(); for (;;) { const s = ['union', 'intersect', 'except', 'minus'].find(x => this.is(x)); if (!s) break; this.i++; const all = this.try('all'); this.try('distinct'); let b = this.part(); if (s !== 'intersect') while (this.is('intersect')) { this.i++; const all2 = this.try('all'); b = { o: 'set', s: 'intersect', all: all2, a: b, b: this.part(), order: [] } } a = { o: 'set', s: s === 'minus' ? 'except' : s, all, a, b, order: [] } }
    const order = this.order(); if (order.length) a = { ...a, order }; if (this.try('limit')) { const n = Number(this.t[this.i++]); if (a.o === 'select') a = { ...a, limit: n } } return a
  }
  order() { const out: { e: E; down: boolean }[] = []; if (this.try('order')) { this.need('by'); do { const e = this.expr(); const down = this.try('desc'); if (!down) this.try('asc'); out.push({ e, down }) } while (this.try(',')) } return out }
  part(): Q { if (this.is('(') && /^(select|\()$/.test((this.t[this.i + 1] ?? '').toLowerCase())) { this.i++; const q = this.query(); this.need(')'); return q } return this.select() }
  select(): Q {
    this.need('select'); const d = this.try('distinct'); this.try('all'); const items: Item[] = []
    do { if (this.try('*')) { items.push({ star: true }); continue } if (this.t[this.i + 1] === '.' && this.t[this.i + 2] === '*') { items.push({ star: true, of: this.name() }); this.i += 2; continue } const e = this.expr(); let as: string | undefined; if (this.try('as')) as = this.name(); else if (/^[A-Za-z_"]/.test(this.t[this.i] ?? '') && !RESERVED.has(this.now)) as = this.name(); items.push({ e, as }) } while (this.try(','))
    let from: From | null = null; if (this.try('from')) { from = this.join(); while (this.try(',')) from = { t: 'join', kind: 'cross', nat: false, on: null, using: null, a: from, b: this.join() } }
    const where = this.try('where') ? this.expr() : null, by: E[] = []; if (this.try('group')) { this.need('by'); do by.push(this.expr()); while (this.try(',')) } const having = this.try('having') ? this.expr() : null; return { o: 'select', d, items, from, where, by, having, order: [], limit: null }
  }
  join(): From { let a = this.source(); for (;;) { const k = this.i, nat = this.try('natural'); let kind = 'inner'; if (this.try('cross')) kind = 'cross'; else if (this.try('inner')) kind = 'inner'; else for (const s of ['left', 'right', 'full']) if (this.try(s)) { kind = s; this.try('outer') } if (!this.try('join')) { this.i = k; return a } const b = this.source(); let on: E | null = null, using: string[] | null = null; if (this.try('on')) on = this.expr(); else if (this.try('using')) { this.need('('); using = []; do using.push(this.name()); while (this.try(',')); this.need(')') } a = { t: 'join', kind, nat, on, using, a, b } } }
  source(): From {
    if (this.try('(')) { if (this.is('select') || this.is('(')) { const q = this.query(); this.need(')'); this.try('as'); const as = /^[A-Za-z_"]/.test(this.t[this.i] ?? '') && !RESERVED.has(this.now) ? this.name() : ''; let cols: string[] | undefined; if (as && this.try('(')) { cols = []; do cols.push(this.name()); while (this.try(',')); this.need(')') } return { t: 'q', q, as, cols } } const f = this.join(); this.need(')'); return f }
    const name = this.name(); this.try('as'); const as = /^[A-Za-z_"]/.test(this.t[this.i] ?? '') && !RESERVED.has(this.now) ? this.name() : name; return { t: 'table', name, as }
  }
  expr(): E { let a = this.and(); while (this.try('or')) a = { o: 'b', s: 'or', a, b: this.and() }; return a }
  and(): E { let a = this.not(); while (this.try('and')) a = { o: 'b', s: 'and', a, b: this.not() }; return a }
  not(): E { if (this.try('not')) return { o: 'u', s: 'not', a: this.not() }; return this.test() }
  test(): E {
    if (this.try('exists')) { this.need('('); const q = this.query(); this.need(')'); return { o: 'ex', q } }
    let left: E[] | null = null; if (this.is('(')) { const k = this.i; this.i++; if (!this.is('select')) { const l: E[] = []; try { do l.push(this.sum()); while (this.try(',')); if (l.length > 1 && this.try(')') && (this.is('in') || this.is('not', 'in'))) left = l } catch { /* it was something else */ } } if (!left) this.i = k }
    const a = left ? left[0] : this.sum(), no = this.is('not', 'in') || this.is('not', 'between') || this.is('not', 'like') ? this.try('not') : false, neg = (e: E): E => (no ? { o: 'u', s: 'not', a: e } : e)
    if (this.try('is')) { const n = this.try('not'); this.need('null'); const e: E = { o: 'null', a }; return n ? { o: 'u', s: 'not', a: e } : e }
    if (this.try('in')) { this.need('('); if (this.is('select') || this.is('(')) { const q = this.query(); this.need(')'); return neg({ o: 'in', a: left ?? [a], q }) } const l: E[] = []; do l.push(this.sum()); while (this.try(',')); this.need(')'); return neg({ o: 'in', a: [a], l }) }
    if (this.try('between')) { const x = this.sum(); this.need('and'); return neg({ o: 'b', s: 'and', a: { o: 'b', s: '>=', a, b: x }, b: { o: 'b', s: '<=', a, b: this.sum() } }) } if (this.try('like')) return neg({ o: 'b', s: 'like', a, b: this.sum() })
    const s = ['=', '<>', '!=', '<=', '>=', '<', '>'].find(x => this.is(x)); if (!s) return a; this.i++; const op = s === '!=' ? '<>' : s; if (this.is('all') || this.is('any') || this.is('some')) { const all = this.now === 'all'; this.i++; this.need('('); const q = this.query(); this.need(')'); return { o: 'any', s: op, a, q, all } } return { o: 'b', s: op, a, b: this.sum() }
  }
  sum(): E { let a = this.product(); for (;;) { const s = ['+', '-', '||'].find(x => this.is(x)); if (!s) return a; this.i++; a = { o: 'b', s, a, b: this.product() } } }
  product(): E { let a = this.atom(); for (;;) { const s = ['*', '/', '%'].find(x => this.is(x)); if (!s) return a; this.i++; a = { o: 'b', s, a, b: this.atom() } } }
  atom(): E {
    if (this.try('-')) return { o: 'u', s: '-', a: this.atom() }; if (this.try('(')) { if (this.is('select')) { const q = this.query(); this.need(')'); return { o: 'q', q } } const e = this.expr(); this.need(')'); return e } const x = this.t[this.i]; if (x === undefined) throw new Oops('The query isn’t finished yet.'); if (x[0] === "'") { this.i++; return { o: 'v', v: x.slice(1, -1).replace(/''/g, "'") } } if (/^\d/.test(x)) { this.i++; return { o: 'v', v: Number(x) } } if (this.try('null')) return { o: 'v', v: null }
    if (this.try('case')) { const w: [E, E][] = []; while (this.try('when')) { const c = this.expr(); this.need('then'); w.push([c, this.expr()]) } const e = this.try('else') ? this.expr() : null; this.need('end'); return { o: 'case', w, e } }
    if (x[0] === '"' && this.t[this.i + 1] !== '.') { this.i++; return { o: 'v', v: x.slice(1, -1) } }
    const n = this.name(); if (this.try('(')) { const f = n.toLowerCase(); if (AGG.has(f)) { if (this.try('*')) { this.need(')'); return { o: 'agg', f, d: false, a: null } } const d = this.try('distinct'); this.try('all'); const a = this.expr(); this.need(')'); return { o: 'agg', f, d, a } } const a: E[] = []; if (!this.is(')')) do a.push(this.expr()); while (this.try(',')); this.need(')'); return { o: 'f', s: f, a } } if (this.try('.')) return { o: 'c', t: n, c: this.name() }; return { o: 'c', c: n }
  }
}

/* ---------- working it out ---------- */

interface Env { cols: Col[]; row: Val[] | null; group?: Val[][]; up?: Env }
const low = (s: string) => s.toLowerCase(), key = (r: Val[]) => JSON.stringify(r), truth = (v: Val): Truth => (v === null ? null : !!v), mark = (t: Truth): Val => (t === null ? null : t ? 1 : 0), once = (r: Val[][]) => { const s = new Set<string>(); return r.filter(x => { const k = key(x); if (s.has(k)) return false; s.add(k); return true }) }
const cmp = (s: string, a: Val, b: Val): Truth => { if (a === null || b === null) return null; const [x, y] = typeof a === typeof b ? [a, b] : [String(a), String(b)]; return s === '=' ? x === y : s === '<>' ? x !== y : s === '<' ? x < y : s === '>' ? x > y : s === '<=' ? x <= y : x >= y }
const and = (a: Truth, b: Truth): Truth => (a === false || b === false ? false : a === null || b === null ? null : true), or = (a: Truth, b: Truth): Truth => (a === true || b === true ? true : a === null || b === null ? null : false), not = (a: Truth): Truth => (a === null ? null : !a)
const has = (e: E | null): boolean => !!e && (e.o === 'agg' || (e.o === 'b' && (has(e.a) || has(e.b))) || (e.o === 'u' && has(e.a)) || (e.o === 'case' && (e.w.some(([a, b]) => has(a) || has(b)) || has(e.e))) || (e.o === 'f' && e.a.some(has)) || (e.o === 'null' && has(e.a)) || (e.o === 'any' && has(e.a)) || (e.o === 'in' && e.a.some(has)))
class Engine {
  constructor(private tables: Table[]) {}
  find(name: string): Table { const t = this.tables.find(x => low(x.name) === low(name)); if (!t) throw new Oops(`There is no table ${name}.`); return t }
  col(env: Env, e: { t?: string; c: string }): Val { for (let s: Env | undefined = env; s; s = s.up) { const hit = s.cols.flatMap((c, i) => (low(c.c) === low(e.c) && (!e.t || c.ts.some(t => low(t) === low(e.t!))) ? [i] : [])); if (hit.length > 1 && !e.t) throw new Oops(`${e.c} is in more than one table, so say which.`); if (hit.length) { const r = s.row ?? s.group?.[0]; return r ? r[hit[0]] : null } } throw new Oops(`There is no column ${e.t ? `${e.t}.` : ''}${e.c}.`) }
  val(e: E, env: Env): Val {
    switch (e.o) {
      case 'v': return e.v; case 'c': return this.col(env, e); case 'null': return this.val(e.a, env) === null ? 1 : 0; case 'q': { const r = this.run(e.q, env); if (r.cols.length !== 1) throw new Oops('A query in place of a value has to give one column.'); if (r.rows.length > 1) throw new Oops('A query in place of a value gave more than one row.'); return r.rows[0]?.[0] ?? null }
      case 'u': { const v = this.val(e.a, env); return e.s === 'not' ? mark(not(truth(v))) : v === null ? null : -Number(v) } case 'ex': return this.run(e.q, env).rows.length ? 1 : 0
      case 'in': { const a = e.a.map(x => this.val(x, env)), l = e.q ? this.run(e.q, env).rows : e.l!.map(x => [this.val(x, env)]); let t: Truth = false; for (const r of l) t = or(t, a.map((x, i) => cmp('=', x, r[i])).reduce(and, true)); return mark(t) }
      case 'any': { const a = this.val(e.a, env); let t: Truth = e.all; for (const r of this.run(e.q, env).rows) { const c = cmp(e.s, a, r[0]); t = e.all ? and(t, c) : or(t, c) } return mark(t) }
      case 'case': { for (const [c, v] of e.w) if (truth(this.val(c, env))) return this.val(v, env); return e.e ? this.val(e.e, env) : null }
      case 'agg': { let s: Env | undefined = env; while (s && !s.group) s = s.up; if (!s) throw new Oops(`${e.f.toUpperCase()} can’t stand in WHERE.`); const g = s; let l = e.a ? g.group!.map(r => this.val(e.a!, { cols: g.cols, row: r, up: g.up })).filter(v => v !== null) : g.group!.map((): Val => 1); if (e.d) l = [...new Set(l)]; if (e.f === 'count') return l.length; if (!l.length) return null; if (e.f === 'min' || e.f === 'max') return l.reduce((a, b) => (cmp(e.f === 'min' ? '<' : '>', b, a) ? b : a)); const t = l.reduce<number>((a, b) => a + Number(b), 0); return e.f === 'sum' ? t : t / l.length }
      case 'f': { const a = e.a.map(x => this.val(x, env)); if (e.s === 'coalesce' || e.s === 'ifnull' || e.s === 'nvl') return a.find(x => x !== null) ?? null; if (a[0] === null || a[0] === undefined) return null; const F: Record<string, () => Val> = { abs: () => Math.abs(Number(a[0])), round: () => Math.round(Number(a[0]) * 10 ** Number(a[1] ?? 0)) / 10 ** Number(a[1] ?? 0), length: () => String(a[0]).length, upper: () => String(a[0]).toUpperCase(), lower: () => String(a[0]).toLowerCase(), mod: () => Number(a[0]) % Number(a[1]) }; if (!F[e.s]) throw new Oops(`${e.s} isn’t known here.`); return F[e.s]() }
      default: { if (e.s === 'and') { const a = truth(this.val(e.a, env)); return a === false ? 0 : mark(and(a, truth(this.val(e.b, env)))) } if (e.s === 'or') { const a = truth(this.val(e.a, env)); return a === true ? 1 : mark(or(a, truth(this.val(e.b, env)))) } const a = this.val(e.a, env), b = this.val(e.b, env); if (/^[=<>]/.test(e.s)) return mark(cmp(e.s, a, b)); if (a === null || b === null) return null; if (e.s === 'like') return new RegExp(`^${String(b).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')}$`, 's').test(String(a)) ? 1 : 0; if (e.s === '||') return `${a}${b}`; const x = Number(a), y = Number(b); return e.s === '+' ? x + y : e.s === '-' ? x - y : e.s === '*' ? x * y : e.s === '/' ? (y ? x / y : null) : y ? x % y : null }
    }
  }
  from(f: From, up?: Env): Rel {
    if (f.t === 'table') { const t = this.find(f.name); return { cols: t.cols.map(c => ({ ts: [f.as], c })), rows: t.rows } } if (f.t === 'q') { const r = this.run(f.q, up); return { cols: r.cols.map((c, i) => ({ ts: f.as ? [f.as] : c.ts, c: f.cols?.[i] ?? c.c })), rows: r.rows } }
    const a = this.from(f.a, up), b = this.from(f.b, up), both = f.using ?? (f.nat ? a.cols.map(c => c.c).filter(c => b.cols.some(d => low(d.c) === low(c))) : null); const j = joined(a, b, f.kind, both, f.on ? (cols, row) => truth(this.val(f.on!, { cols, row, up })) === true : null); if (!both?.length) return j
    // SQL puts the columns that were joined on first.
    const front = both.map(x => j.cols.findIndex(c => low(c.c) === low(x))), order = [...front, ...j.cols.map((_, i) => i).filter(i => !front.includes(i))]; return { cols: order.map(i => j.cols[i]), rows: j.rows.map(r => order.map(i => r[i])) }
  }
  run(q: Q, up?: Env): Rel {
    if (q.o === 'set') { const a = this.run(q.a, up), b = this.run(q.b, up); if (a.cols.length !== b.cols.length) throw new Oops(`Both sides of ${q.s.toUpperCase()} need the same number of columns.`); const r: Rel = { cols: a.cols, rows: sets(q.s, a.rows, b.rows, q.all) }; return this.sorted(r, r.rows.map(row => ({ cols: r.cols, row, up })), q.order) }
    const src: Rel = q.from ? this.from(q.from, up) : { cols: [], rows: [[]] }, kept = q.where ? src.rows.filter(row => truth(this.val(q.where!, { cols: src.cols, row, up })) === true) : src.rows, cols: Col[] = [], grouped = q.by.length > 0 || q.having !== null || q.items.some(i => !i.star && has(i.e)); let envs: Env[]
    if (grouped) { const g = new Map<string, Val[][]>(); if (!q.by.length) g.set('', kept); else for (const row of kept) { const k = key(q.by.map(e => this.val(e, { cols: src.cols, row, up }))); g.set(k, [...(g.get(k) ?? []), row]) } envs = [...g.values()].map(group => ({ cols: src.cols, row: null, group, up })); if (q.having) envs = envs.filter(e => truth(this.val(q.having!, e)) === true) } else envs = kept.map(row => ({ cols: src.cols, row, up }))
    const pick = q.items.flatMap((it): ((e: Env) => Val)[] => { if (it.star) return src.cols.flatMap((c, i) => { if (it.of && !c.ts.some(t => low(t) === low(it.of!))) return []; cols.push(c); return [(e: Env) => (e.row ?? e.group?.[0])?.[i] ?? null] }); const x = it.e; cols.push({ ts: x.o === 'c' && x.t && !it.as ? [x.t] : x.o === 'c' && !it.as ? src.cols.find(c => low(c.c) === low(x.c))?.ts ?? [] : [], c: it.as ?? (x.o === 'c' ? x.c : say(x)) }); return [(e: Env) => this.val(x, e)] })
    let rows = envs.map(e => pick.map(f => f(e))), ins = envs; if (q.d) { const s = new Set<string>(), keep = rows.map(r => { const k = key(r); if (s.has(k)) return false; s.add(k); return true }); rows = rows.filter((_, i) => keep[i]); ins = envs.filter((_, i) => keep[i]) }
    const out = this.sorted({ cols, rows }, ins.map((e, i) => ({ cols, row: rows[i], up: e })), q.order); return q.limit === null ? out : { cols, rows: out.rows.slice(0, q.limit) }
  }
  sorted(r: Rel, envs: Env[], order: { e: E; down: boolean }[]): Rel { if (!order.length) return r; const k = envs.map(e => order.map(o => (o.e.o === 'v' && typeof o.e.v === 'number' ? e.row![o.e.v - 1] : this.val(o.e, e)))), idx = r.rows.map((_, i) => i).sort((a, b) => { for (let j = 0; j < order.length; j++) { const x = k[a][j], y = k[b][j]; if (x === y) continue; const c = x === null ? -1 : y === null ? 1 : cmp('<', x, y) ? -1 : 1; return order[j].down ? -c : c } return a - b }); return { cols: r.cols, rows: idx.map(i => r.rows[i]) } }
}
function sets(s: string, a: Val[][], b: Val[][], all: boolean): Val[][] { if (s === 'union') return all ? [...a, ...b] : once([...a, ...b]); const n = new Map<string, number>(); for (const r of b) n.set(key(r), (n.get(key(r)) ?? 0) + 1); const out = (all ? a : once(a)).filter(r => { const k = key(r), c = n.get(k) ?? 0; if (all) { if (c) n.set(k, c - 1); return s === 'intersect' ? c > 0 : c === 0 } return s === 'intersect' ? c > 0 : c === 0 }); return out }
/** Puts two tables together. `both` are columns that have to be equal and are kept once. */
function joined(a: Rel, b: Rel, kind: string, both: string[] | null, on: ((c: Col[], r: Val[]) => boolean) | null): Rel {
  const ia = (both ?? []).map(c => a.cols.findIndex(x => low(x.c) === low(c))), ib = (both ?? []).map(c => b.cols.findIndex(x => low(x.c) === low(c))), rest = b.cols.map((_, i) => i).filter(i => !ib.includes(i)), cols = [...a.cols.map((c, i) => (ia.includes(i) ? { ts: [...c.ts, ...b.cols[ib[ia.indexOf(i)]].ts], c: c.c } : c)), ...rest.map(i => b.cols[i])], all = [...a.cols, ...b.cols], rows: Val[][] = [], used = new Set<number>()
  for (const x of a.rows) { let any = false; b.rows.forEach((y, j) => { if (!ia.every((p, k) => cmp('=', x[p], y[ib[k]]) === true) || (on && !on(all, [...x, ...y]))) return; any = true; used.add(j); rows.push([...x, ...rest.map(i => y[i])]) }); if (!any && (kind === 'left' || kind === 'full')) rows.push([...x, ...rest.map(() => null)]) }
  if (kind === 'right' || kind === 'full') b.rows.forEach((y, j) => { if (!used.has(j)) rows.push([...a.cols.map((_, i) => (ia.includes(i) ? y[ib[ia.indexOf(i)]] : null)), ...rest.map(i => y[i])]) }); return { cols, rows }
}
const say = (e: E): string => (e.o === 'v' ? String(e.v ?? 'NULL') : e.o === 'c' ? (e.t ? `${e.t}.${e.c}` : e.c) : e.o === 'agg' ? `${e.f}(${e.d ? 'distinct ' : ''}${e.a ? say(e.a) : '*'})` : e.o === 'b' ? `${say(e.a)} ${e.s} ${say(e.b)}` : e.o === 'u' ? `${e.s} ${say(e.a)}` : e.o === 'f' ? `${e.s}(${e.a.map(say).join(', ')})` : 'value')

/* ---------- algebra ---------- */

const WORDS: [RegExp, string][] = [[/\bproject\b|\bpi\b|Π|∏/gi, 'π'], [/\bselect\b|\bsigma\b/gi, 'σ'], [/\brename\b|\brho\b/gi, 'ρ'], [/\bgroup\b|\bgamma\b|𝒢|ℱ/gi, 'γ'], [/\b(?:left\s+(?:outer\s+)?join)\b/gi, '⟕'], [/\b(?:right\s+(?:outer\s+)?join)\b/gi, '⟖'], [/\b(?:full\s+(?:outer\s+)?join)\b/gi, '⟗'], [/\bsemi\s*join\b/gi, '⋉'], [/\banti\s*join\b/gi, '▷'], [/\b(?:natural\s+)?join\b|∞|⨝/gi, '⋈'], [/\btimes\b|\bcross\b/gi, '×'], [/\bunion\b/gi, '∪'], [/\bintersect(?:ion)?\b/gi, '∩'], [/\bminus\b|\bexcept\b/gi, '−'], [/\bdivide(?:d by)?\b|\bdivision\b/gi, '÷']]
class Algebra {
  s: string; i = 0; e: Engine
  constructor(src: string, tables: Table[]) { let s = src; for (const [r, to] of WORDS) s = s.replace(r, to); this.s = s.replace(/₍/g, '(').replace(/₎/g, ')'); this.e = new Engine(tables) }
  skip() { while (/\s/.test(this.s[this.i] ?? '')) this.i++ }
  /** Up to the bracket that belongs to the one here. */
  shut(at: number): number { const open = this.s[at], close = open === '(' ? ')' : open === '{' ? '}' : ']'; let n = 0; for (let k = at; k < this.s.length; k++) { if (this.s[k] === "'") { k = this.s.indexOf("'", k + 1); if (k < 0) break; continue } if (this.s[k] === open) n++; if (this.s[k] === close && !--n) return k } throw new Oops('A bracket is still open.') }
  sub(): string | null { this.skip(); if (this.s[this.i] === '_') this.i++; if (/[{[]/.test(this.s[this.i] ?? '')) { const k = this.shut(this.i), t = this.s.slice(this.i + 1, k); this.i = k + 1; return t } return null }
  full(): Rel {
    let a = this.one(); for (;;) {
      this.skip(); const o = this.s[this.i]; if (!o || o === ')') return a; if (!'⋈⟕⟖⟗⋉⋊▷×∪∩−-÷/'.includes(o)) throw new Oops(`“${o}” is in the wrong place.`); this.i++; const c = '⋈⟕⟖⟗⋉▷'.includes(o) ? this.sub() : null, b = this.one(), on = c ? new Reader(c).expr() : null, test = on ? (cols: Col[], row: Val[]) => truth(this.e.val(on, { cols, row })) === true : null, same = a.cols.map(x => x.c).filter(x => b.cols.some(d => low(d.c) === low(x)))
      if (o === '×') a = joined(a, b, 'cross', null, null); else if ('⋈⟕⟖⟗'.includes(o)) a = joined(a, b, { '⋈': 'inner', '⟕': 'left', '⟖': 'right', '⟗': 'full' }[o]!, on ? null : same, test); else if (o === '⋉' || o === '▷') { const m = a; a = { cols: m.cols, rows: m.rows.filter(r => !!joined({ cols: m.cols, rows: [r] }, b, 'inner', on ? null : same, test).rows.length === (o === '⋉')) } }
      else if (o === '÷' || o === '/') { const keep = a.cols.map((_, i) => i).filter(i => !same.some(s => low(s) === low(a.cols[i].c))), m = a, at = b.cols.map(d => m.cols.findIndex(x => low(x.c) === low(d.c))); if (at.includes(-1)) throw new Oops('To divide, all columns of the second have to be in the first.'); const rows = once(m.rows.map(r => keep.map(i => r[i]))).filter(r => b.rows.every(y => m.rows.some(x => keep.every((i, k) => x[i] === r[k]) && at.every((i, k) => x[i] === y[k])))); a = { cols: keep.map(i => m.cols[i]), rows } }
      else { if (a.cols.length !== b.cols.length) throw new Oops('Both sides need the same number of columns.'); a = { cols: a.cols, rows: sets(o === '∪' ? 'union' : o === '∩' ? 'intersect' : 'except', a.rows, b.rows, false) } } a = { cols: a.cols, rows: once(a.rows) }
    }
  }
  one(): Rel {
    this.skip(); const o = this.s[this.i]; if (o === undefined) throw new Oops('The expression isn’t finished yet.'); if (o === '(') { const k = this.shut(this.i); this.i++; const r = this.full(); this.skip(); if (this.i !== k) throw new Oops('A bracket is in the wrong place.'); this.i++; return r }
    if ('πσργ'.includes(o)) {
      this.i++; let p = this.sub(); if (p === null) { let k = this.i; for (;; k++) { if (k >= this.s.length) throw new Oops(`Put what ${o} works on in brackets, as in ${o} … (R).`); if (this.s[k] !== '(') continue; const e = this.shut(k), next = this.s.slice(e + 1).trim()[0]; if (!next || ')⋈⟕⟖⟗⋉▷×∪∩−÷'.includes(next)) break; k = e } p = this.s.slice(this.i, k); this.i = k } const r = this.one()
      if (o === 'σ') { const c = new Reader(p.replace(/∧/g, ' and ').replace(/∨/g, ' or ').replace(/¬/g, ' not ')).expr(); return { cols: r.cols, rows: r.rows.filter(row => truth(this.e.val(c, { cols: r.cols, row })) === true) } }
      if (o === 'ρ') { const m = p.trim().match(/^([A-Za-z]\w*)?\s*(?:\(([^)]*)\))?$/), pairs = p.split(',').map(x => x.split(/→|->|\/|←|<-/).map(y => y.trim())); if (m && (m[1] || m[2])) { const names = m[2]?.split(',').map(x => x.trim()); return { cols: r.cols.map((c, i) => ({ ts: m[1] ? [m[1]] : c.ts, c: names?.[i] ?? c.c })), rows: r.rows } } return { cols: r.cols.map(c => { const hit = pairs.find(q => q.length === 2 && q.some(z => low(z) === low(c.c))); return hit ? { ts: c.ts, c: low(hit[0]) === low(c.c) ? hit[1] : hit[0] } : c }), rows: r.rows } }
      const rd = new Reader(p.replace(/;|→/g, x => (x === ';' ? ',' : ' as '))), items: { e: E; as?: string }[] = []; do { const e = rd.expr(); items.push({ e, as: rd.try('as') ? rd.name() : undefined }) } while (rd.try(',')); const name = (x: { e: E; as?: string }): Col => ({ ts: x.e.o === 'c' ? r.cols.find(c => low(c.c) === low((x.e as { c: string }).c))?.ts ?? [] : [], c: x.as ?? (x.e.o === 'c' ? x.e.c : say(x.e)) })
      if (o === 'π') return { cols: items.map(name), rows: once(r.rows.map(row => items.map(x => this.e.val(x.e, { cols: r.cols, row })))) }
      const by = items.filter(x => !has(x.e)), g = new Map<string, Val[][]>(); for (const row of r.rows) { const k = key(by.map(x => this.e.val(x.e, { cols: r.cols, row }))); g.set(k, [...(g.get(k) ?? []), row]) } if (!by.length && !g.size) g.set('', []); return { cols: items.map(name), rows: [...g.values()].map(group => items.map(x => this.e.val(x.e, { cols: r.cols, row: null, group }))) }
    }
    const m = this.s.slice(this.i).match(/^[A-Za-z]\w*/); if (!m) throw new Oops(`“${o}” is in the wrong place.`); this.i += m[0].length; const t = this.e.find(m[0]); return { cols: t.cols.map(c => ({ ts: [t.name], c })), rows: once(t.rows) }
  }
}
/** Answers a query in SQL, or in relational algebra if it doesn’t begin with SELECT … FROM. */
export function ask(q: string, tables: Table[]): Rel { const s = q.trim().replace(/;\s*$/, ''); if (!s) throw new Oops('Type a query.'); if (/^\(*\s*select\b/i.test(s) && /\bfrom\b/i.test(s)) { const r = new Reader(s), x = r.query(); if (r.i < r.t.length) throw new Oops(`“${r.t[r.i]}” is in the wrong place.`); return new Engine(tables).run(x) } const a = new Algebra(s, tables), r = a.full(); a.skip(); if (a.i < a.s.length) throw new Oops('There is a bracket too many.'); return r }
/** Names of the columns, with the table where two have the same. */
export const heads = (r: Rel) => r.cols.map((c, i) => (r.cols.some((d, j) => j !== i && low(d.c) === low(c.c)) && c.ts.length ? `${c.ts[0]}.${c.c}` : c.c))
export const cell = (v: Val) => (v === null ? 'NULL' : typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : v)
