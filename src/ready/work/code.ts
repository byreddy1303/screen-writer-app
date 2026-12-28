// Small programs: the words of C, expressions, three-address code, basic blocks and what flows between them.
import { Oops } from '../scene'
import { upTo } from '../read'

/* ---------- the words of C ---------- */

export interface Token { s: string; kind: 'keyword' | 'name' | 'constant' | 'string' | 'operator' | 'mark' | 'wrong' }
const KEYS = new Set('auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while'.split(' '))
export function tokens(src: string): Token[] {
  const out: Token[] = [], s = src.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/^\s*#.*$/gm, ''), forms: [RegExp, Token['kind']][] = [
    [/^"(?:[^"\\\n]|\\.)*"/, 'string'], [/^'(?:[^'\\\n]|\\.)+'/, 'constant'], [/^(?:0[xX][\da-fA-F]+[uUlL]*|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[uUlLfF]*)(?![\w.])/, 'constant'], [/^[A-Za-z_]\w*/, 'name'],
    [/^(?:<<=|>>=|\.\.\.|->|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||\+=|-=|\*=|\/=|%=|&=|\|=|\^=|[-+*/%=<>!~&|^?:.])/, 'operator'], [/^[()[\]{},;]/, 'mark'], [/^(?:\.?\d[\w.]*|["'].*|.)/, 'wrong']]
  for (let i = 0; i < s.length;) { const r = s.slice(i), gap = r.match(/^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/); if (gap) { i += gap[0].length; continue } for (const [f, kind] of forms) { const m = r.match(f); if (m) { out.push({ s: m[0], kind: kind === 'name' && KEYS.has(m[0]) ? 'keyword' : kind }); i += m[0].length; break } } }
  return out
}

/* ---------- expressions ---------- */

export type Ex = { o: 'v'; s: string } | { o: 'n'; s: string } | { o: 'u'; s: string; a: Ex } | { o: 'b'; s: string; a: Ex; b: Ex } | { o: '[]'; s: string; a: Ex }
const LEVEL: Record<string, number> = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10, '**': 12, '↑': 12 }
export function expr(src: string): Ex {
  const t = src.replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').match(/\d+(?:\.\d+)?|[A-Za-z_]\w*'*|\*\*|<<|>>|<=|>=|==|!=|&&|\|\||\S/g) ?? []; let i = 0
  const go = (least: number): Ex => { let a = atom(); for (;;) { const o = t[i], l = LEVEL[o]; if (!l || l < least) return a; i++; a = { o: 'b', s: o, a, b: go(l === 12 ? l : l + 1) } } }
  const atom = (): Ex => { const x = t[i++]; if (x === undefined) throw new Oops('The expression isn’t finished yet.'); if (x === '(') { const e = go(1); if (t[i++] !== ')') throw new Oops('A bracket is still open.'); return e } if (/^[-!~&*]$/.test(x)) return { o: 'u', s: x === '-' ? 'minus' : x, a: go(11) }; if (/^\d/.test(x)) return { o: 'n', s: x }; if (/^[A-Za-z_]/.test(x)) { if (t[i] === '[') { i++; const e = go(1); if (t[i++] !== ']') throw new Oops('A bracket is still open.'); return { o: '[]', s: x, a: e } } return { o: 'v', s: x } } throw new Oops(`${x} is in the wrong place.`) }
  const e = go(1); if (i < t.length) throw new Oops(`${t[i]} is in the wrong place.`); return e
}
export interface Quad { op: string; a: string; b: string; r: string }
/** Statements such as x = a + b * c as three-address code. With `once`, the same thing isn't worked out twice. */
export function quads(src: string, o: { once?: boolean } = {}): Quad[] {
  const out: Quad[] = [], had = new Map<string, string>(); let n = 0
  const put = (op: string, a: string, b: string): string => { const k = `${op} ${a} ${b}`; if (o.once && had.has(k)) return had.get(k)!; const r = `t${++n}`; out.push({ op, a, b, r }); had.set(k, r); return r }
  const go = (e: Ex): string => { if (e.o === 'v' || e.o === 'n') return e.s; if (e.o === 'u') return put(e.s, go(e.a), ''); if (e.o === '[]') return put('=[]', e.s, go(e.a)); const a = go(e.a), b = go(e.b); return put(e.s, a, b) }
  for (const l of src.split(/[\n;]+/).map(x => x.trim()).filter(Boolean)) { const m = l.match(/^([A-Za-z_]\w*'*)\s*(?:\[(.+?)\])?\s*=(?!=)\s*(.+)$/); if (!m) { go(expr(l)); continue } if (m[2]) { const i = go(expr(m[2])), v = go(expr(m[3])); out.push({ op: '[]=', a: i, b: v, r: m[1] }) } else { out.push({ op: '=', a: go(expr(m[3])), b: '', r: m[1] }); for (const k of [...had.keys()]) if (k.split(' ').slice(1).includes(m[1])) had.delete(k) } }
  if (!out.length) throw new Oops('Type a statement, such as x = a + b * c.'); return out
}
export const sayQuad = (q: Quad) => (q.op === '=' ? `${q.r} = ${q.a}` : q.op === '[]=' ? `${q.r}[${q.a}] = ${q.b}` : q.op === '=[]' ? `${q.r} = ${q.a}[${q.b}]` : q.b ? `${q.r} = ${q.a} ${q.op} ${q.b}` : `${q.r} = ${q.op} ${q.a}`)
/** Registers needed when everything has to be loaded first, and when the second operand may stay in memory. */
export function registers(e: Ex, memory = false): number { const go = (x: Ex, right: boolean): number => { if (x.o === 'v' || x.o === 'n') return right && memory ? 0 : 1; if (x.o !== 'b') return Math.max(1, go(x.a, false)); const a = go(x.a, false), b = go(x.b, true); return a === b ? a + 1 : Math.max(a, b) }; return go(e, false) }
export interface Knot { s: string; kids: number[]; names: string[]; leaf: boolean }
type Poly = Map<string, number>
/** Every value once, with the names that stand for it in the end. With `algebra`, d - b counts as c where d is b + c. */
export function dagOf(src: string, algebra = false): Knot[] {
  const P: Poly[] = [], mono = (s: string): Poly => new Map([[s, 1]]), add = (a: Poly, b: Poly, k: number) => { const r = new Map(a); for (const [m, c] of b) { const v = (r.get(m) ?? 0) + k * c; if (v) r.set(m, v); else r.delete(m) } return r }, times = (a: Poly, b: Poly) => { let r: Poly = new Map(); for (const [m, c] of a) for (const [q, e] of b) r = add(r, new Map([[[...m.split('·'), ...q.split('·')].filter(Boolean).sort().join('·'), c * e]]), 1); return r }, key = (p: Poly) => [...p].map(([m, c]) => `${c}${m}`).sort().join('+')
  const worth = (s: string, kids: number[]): Poly => (s === '+' ? add(P[kids[0]], P[kids[1]], 1) : s === '-' ? add(P[kids[0]], P[kids[1]], -1) : s === '*' ? times(P[kids[0]], P[kids[1]]) : s === '−' ? add(new Map(), P[kids[0]], -1) : mono(`(${s} ${kids.join(' ')})`))
  const N: Knot[] = [], cur = new Map<string, number>(), leaf = (s: string) => { let k = cur.get(s); if (k === undefined) { k = N.push({ s: /^\d/.test(s) ? s : `${s}_{0}`, kids: [], names: [], leaf: true }) - 1; P[k] = /^\d/.test(s) ? (+s ? new Map([['', +s]]) : new Map<string, number>()) : mono(s); cur.set(s, k) } return k }
  const both = new Set(['+', '*', '&', '|', '^', '==', '!=', '&&', '||']), dead = new Set<number>(), node = (s: string, kids: number[]) => { let k = N.findIndex((n, i) => !n.leaf && !dead.has(i) && n.s === s && (n.kids.join() === kids.join() || (both.has(s) && [...n.kids].reverse().join() === kids.join()))); const p = worth(s, kids); if (k < 0 && algebra) k = P.findIndex((q, i) => !dead.has(i) && key(q) === key(p)); if (k < 0) { k = N.push({ s, kids, names: [], leaf: false }) - 1; P[k] = p } return k }
  const go = (e: Ex): number => { if (e.o === 'v' || e.o === 'n') return leaf(e.s); if (e.o === 'u') return node(e.s === 'minus' ? '−' : e.s, [go(e.a)]); if (e.o === '[]') return node('=[]', [leaf(e.s), go(e.a)]); const a = go(e.a), b = go(e.b); return node(e.s, [a, b]) }
  for (const l of src.split(/[\n;]+/).map(x => x.trim()).filter(Boolean)) { const m = l.match(/^([A-Za-z_]\w*'*)\s*(?:\[(.+?)\])?\s*=(?!=)\s*(.+)$/); if (!m) { go(expr(l)); continue } if (m[2]) { const k = N.push({ s: '[]=', kids: [leaf(m[1]), go(expr(m[2])), go(expr(m[3]))], names: [], leaf: false }) - 1; P[k] = mono(`(set ${k})`); N.forEach((n, i) => { if (n.s === '=[]' && n.kids[0] === leaf(m[1])) dead.add(i) }); continue } const k = go(expr(m[3])); for (const n of N) n.names = n.names.filter(x => x !== m[1]); N[k].names.push(m[1]); cur.set(m[1], k) }
  if (!N.length) throw new Oops('Type a statement, such as x = a + b * c.'); return N
}
/** Every value gets a name of its own: x1, x2 and so on. */
export function ssa(src: string): { code: string[]; names: string[] } {
  const at = new Map<string, number>(), names = new Set<string>(), use = (s: string) => s.replace(/[A-Za-z_]\w*'*/g, x => { const n = `${x}_{${at.get(x) ?? 0}}`; names.add(n); return n }), code = src.split(/[\n;]+/).map(x => x.trim()).filter(Boolean).map(l => { const m = l.match(/^([A-Za-z_]\w*'*)\s*=(?!=)\s*(.+)$/); if (!m) return use(l); const r = use(m[2]); at.set(m[1], (at.get(m[1]) ?? 0) + 1); const n = `${m[1]}_{${at.get(m[1])}}`; names.add(n); return `${n} = ${r}` }); return { code, names: [...names] }
}

/* ---------- basic blocks ---------- */

export interface Step { s: string; def?: string; use: string[]; /** What is worked out, for telling whether it is at hand. */ ex?: string; jump?: string; maybe?: boolean; ends?: boolean; label?: string }
export interface Block { from: number; to: number; next: number[]; back: number[] }
const NAMES = /[A-Za-z_]\w*/g
export function program(src: string): { steps: Step[]; blocks: Block[]; leaders: number[] } {
  const steps = src.split(/[\n;]+/).map(x => x.trim()).filter(Boolean).map((l): Step => {
    const p = l.match(/^\(?\s*(\d+|[A-Za-z_]\w*)\s*(?:\)|[:.)])\s*(?!=)(.*)$/), label = p && !/^\(?\w+\s*\)?\s*=/.test(l) ? p[1] : undefined, s = (label ? p![2] : l).trim(), names = (x: string) => [...new Set(x.match(NAMES) ?? [])]
    let m = s.match(/^(if|iffalse|ifz)\s*(?:not\s+)?\(?(.+?)\)?\s*(?:then\s+)?goto\s+\(?\s*(\w+)\s*\)?$/i); if (m) return { s, label, use: names(m[2]), jump: m[3], maybe: true }
    m = s.match(/^goto\s+\(?\s*(\w+)\s*\)?$/i); if (m) return { s, label, use: [], jump: m[1] }
    m = s.match(/^(return|halt|stop|exit)\b\s*(.*)$/i); if (m) return { s, label, use: names(m[2]), ends: true }
    m = s.match(/^([A-Za-z_]\w*)\s*\[(.+)\]\s*=\s*(.+)$/); if (m) return { s, label, use: names(`${m[2]} ${m[3]} ${m[1]}`) }
    m = s.match(/^\*\s*([A-Za-z_]\w*)\s*=\s*(.+)$/); if (m) return { s, label, use: names(`${m[1]} ${m[2]}`) }
    m = s.match(/^([A-Za-z_]\w*)\s*=(?!=)\s*(.+)$/); if (m) { const r = m[2].replace(/^call\s+\w+/i, ''); return { s, label, def: m[1], use: names(r), ...(/[-+*/%<>&|^[]/.test(r.replace(/^[-!~]\s*/, '')) && !/^call/i.test(m[2]) && { ex: r.replace(/\s+/g, ' ') }) } }
    return { s, label, use: names(s.replace(/^(param|print|call|read)\b\s*/i, '')) }
  })
  if (!steps.length) throw new Oops('Type the code, one step to a line.'); if (steps.length > 60) throw new Oops('Up to 60 lines fit.')
  const find = (l: string) => { let i = steps.findIndex(s => s.label === l); if (i < 0 && /^\d+$/.test(l) && steps.every(s => !s.label || !/^\d+$/.test(s.label))) i = +l - 1; if (!steps[i]) throw new Oops(`There is no line ${l} to go to.`); return i }
  const first = new Set([0]); steps.forEach((s, i) => { if (s.jump) { first.add(find(s.jump)); if (i + 1 < steps.length) first.add(i + 1) } if (s.ends && i + 1 < steps.length) first.add(i + 1) })
  const leaders = [...first].sort((a, b) => a - b), of = (i: number) => leaders.filter(l => l <= i).length - 1, blocks = leaders.map((l, k): Block => ({ from: l, to: (leaders[k + 1] ?? steps.length) - 1, next: [], back: [] }))
  blocks.forEach((b, k) => { const e = steps[b.to]; if (e.jump) b.next.push(of(find(e.jump))); if (!e.ends && (!e.jump || e.maybe) && k + 1 < blocks.length && !b.next.includes(k + 1)) b.next.push(k + 1); for (const n of b.next) blocks[n].back.push(k) }); return { steps, blocks, leaders }
}
export interface Flow { gen: string[][]; kill: string[][]; in: string[][]; out: string[][] }
type Prog = ReturnType<typeof program>
/** What is live, which definitions reach, or which expressions are at hand, before and after each block. */
export function flow(p: Prog, what: 'live' | 'reach' | 'avail', last: string[] = []): Flow {
  const n = p.blocks.length, idx = upTo(n), body = (b: Block) => p.steps.slice(b.from, b.to + 1).map((s, i) => ({ ...s, i: b.from + i })), defs = p.steps.flatMap((s, i) => (s.def ? [{ d: '', x: s.def, i }] : [])).map((q, k) => ({ ...q, d: `d${k + 1}` })), named = (i: number) => defs.find(q => q.i === i)!.d, exs = [...new Set(p.steps.flatMap(s => (s.ex ? [s.ex] : [])))], within = (e: string, x: string) => [...(e.match(NAMES) ?? [])].some(y => y === x)
  const gen: string[][] = [], kill: string[][] = []
  for (const b of p.blocks) {
    if (what === 'live') { const u: string[] = [], d: string[] = []; for (const s of body(b)) { for (const x of s.use) if (!d.includes(x) && !u.includes(x)) u.push(x); if (s.def && !d.includes(s.def)) d.push(s.def) } gen.push(u); kill.push(d) }
    else if (what === 'reach') { const mine = body(b).filter(s => s.def), g = mine.filter((s, k) => !mine.slice(k + 1).some(t => t.def === s.def)).map(s => named(s.i)); gen.push(g); kill.push(defs.filter(q => mine.some(s => s.def === q.x) && !g.includes(q.d) && !(q.i >= b.from && q.i <= b.to)).map(q => q.d)) }
    else { let g: string[] = []; const k = new Set<string>(); for (const s of body(b)) { if (s.ex) { if (!g.includes(s.ex)) g.push(s.ex); k.delete(s.ex) } if (s.def) { for (const e of exs) if (within(e, s.def)) k.add(e); g = g.filter(e => !within(e, s.def!)) } } gen.push(g); kill.push(exs.filter(e => k.has(e))) }
  }
  const order = (l: Iterable<string>) => { const s = [...new Set(l)]; return what === 'live' ? s.sort() : what === 'reach' ? s.sort((a, b) => +a.slice(1) - +b.slice(1)) : exs.filter(e => s.includes(e)) }
  let In = idx.map(() => [] as string[]), Out = idx.map(() => [] as string[])
  if (what === 'avail') { Out = idx.map(() => [...exs]); In = idx.map(i => (i ? [...exs] : [])) }
  for (let more = true, k = 0; more && k < 200; k++) {
    const was = JSON.stringify([In, Out])
    if (what === 'live') for (const i of [...idx].reverse()) { Out[i] = order([...p.blocks[i].next.flatMap(j => In[j]), ...(p.blocks[i].next.length ? [] : last)]); In[i] = order([...gen[i], ...Out[i].filter(x => !kill[i].includes(x))]) }
    else for (const i of idx) { const from = p.blocks[i].back; In[i] = what === 'reach' ? order(from.flatMap(j => Out[j])) : !i ? [] : from.length ? exs.filter(e => from.every(j => Out[j].includes(e))) : [...exs]; Out[i] = order([...gen[i], ...In[i].filter(x => !kill[i].includes(x))]) }
    more = JSON.stringify([In, Out]) !== was
  }
  return { gen: gen.map(order), kill: kill.map(order), in: In, out: Out }
}
/** Blocks that every way to a block goes through, and the loops this shows. */
export function loopsOf(p: Prog): { dom: number[][]; loops: { from: number; to: number; body: number[] }[] } {
  const n = p.blocks.length, all = upTo(n), dom = all.map(i => (i ? [...all] : [0])); for (let more = true; more;) { more = false; for (const i of all.slice(1)) { const b = p.blocks[i].back.filter(j => j !== i || true), next = b.length ? all.filter(k => k === i || b.every(j => dom[j].includes(k))) : [i]; if (next.join() !== dom[i].join()) { dom[i] = next; more = true } } }
  const loops = all.flatMap(a => p.blocks[a].next.filter(b => dom[a].includes(b)).map(b => { const body = new Set([b, a]), q = a === b ? [] : [a]; while (q.length) for (const j of p.blocks[q.pop()!].back) if (!body.has(j)) { body.add(j); q.push(j) } return { from: a, to: b, body: [...body].sort((x, y) => x - y) } })); return { dom, loops }
}
/** What is live before each step of a straight piece of code, and after the last. */
export function liveSteps(p: Prog, last: string[]): string[][] { const out: string[][] = [[...last].sort()]; for (const s of [...p.steps].reverse()) out.unshift([...new Set([...out[0].filter(x => x !== s.def), ...s.use])].sort()); return out }

/* ---------- making it better ---------- */

/** Copies and constants carried on, sums done, the same work not done twice, and what nobody needs left out. */
export function better(src: string, keep: string[]): { what: string; code: string[] }[] {
  type L = { r: string; op: string; a: string; b: string }; const no = /^-?\d+(\.\d+)?$/, say = (l: L) => (l.op === '=' ? `${l.r} = ${l.a}` : l.b ? `${l.r} = ${l.a} ${l.op} ${l.b}` : `${l.r} = ${l.op}${l.a}`)
  let code = src.split(/[\n;]+/).map(x => x.trim()).filter(Boolean).map((s): L => { const m = s.match(/^([A-Za-z_]\w*)\s*=\s*(-?[\w.]+)(?:\s*(<<|>>|[-+*/%&|^])\s*(-?[\w.]+))?$/); if (!m) throw new Oops(`“${s}” isn’t clear. Write x = y, or x = y + z.`); return { r: m[1], op: m[3] ?? '=', a: m[2], b: m[4] ?? '' } })
  const out: { what: string; code: string[] }[] = [], done = (what: string, next: L[]) => { if (next.map(say).join('\n') !== code.map(say).join('\n')) { code = next; out.push({ what, code: code.map(say) }); return true } return false }
  const fold = (l: L): L => { if (l.op === '=') return l; if (no.test(l.a) && no.test(l.b)) { const x = +l.a, y = +l.b, v = { '+': x + y, '-': x - y, '*': x * y, '/': y ? Math.trunc(x / y) : NaN, '%': x % y, '<<': x << y, '>>': x >> y, '&': x & y, '|': x | y, '^': x ^ y }[l.op]; return v === undefined || Number.isNaN(v) ? l : { r: l.r, op: '=', a: String(v), b: '' } } const is = (o: string, a: string | null, b: string | null) => l.op === o && (a === null || l.a === a) && (b === null || l.b === b); if (is('+', null, '0') || is('-', null, '0') || is('*', null, '1') || is('/', null, '1')) return { ...l, op: '=', b: '' }; if (is('+', '0', null) || is('*', '1', null)) return { r: l.r, op: '=', a: l.b, b: '' }; if (is('*', '0', null) || is('*', null, '0')) return { r: l.r, op: '=', a: '0', b: '' }; return l }
  for (let k = 0; k < 12; k++) {
    let any = false; { const c = new Map<string, string>(); any = done('Constants and copies carried on', code.map(l => { const sub = (x: string) => c.get(x) ?? x, n = { ...l, a: sub(l.a), b: l.b && sub(l.b) }; c.delete(l.r); for (const [x, y] of [...c]) if (y === l.r) c.delete(x); if (n.op === '=' && n.a !== l.r) c.set(l.r, n.a); return n })) || any }
    any = done('Sums with constants done', code.map(fold)) || any
    { const had: { k: string; r: string }[] = []; any = done('The same work not done twice', code.map(l => { const key = [l.op, ...(/[+*&|^]/.test(l.op) ? [l.a, l.b].sort() : [l.a, l.b])].join(' '), was = l.op === '=' ? undefined : had.find(h => h.k === key), n = was ? { r: l.r, op: '=', a: was.r, b: '' } : l; for (let i = had.length - 1; i >= 0; i--) if (had[i].r === l.r || had[i].k.split(' ').slice(1).includes(l.r)) had.splice(i, 1); if (!was && l.op !== '=' && l.a !== l.r && l.b !== l.r) had.push({ k: key, r: l.r }); return n })) || any }
    { const live = new Set(keep), next: L[] = []; for (const l of [...code].reverse()) { if (!live.has(l.r) || (l.op === '=' && l.a === l.r)) continue; live.delete(l.r); for (const x of [l.a, l.b]) if (x && !no.test(x)) live.add(x); next.unshift(l) } any = done('What nobody needs left out', next) || any }
    if (!any) break
  }
  return out
}
