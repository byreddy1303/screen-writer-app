import { A, bowed, type Cell, Draw, Oops, sub, wide, type XY } from './scene'
import type { Figure } from './catalogue'
import { letters, neat, need, num, numsOf, pick, rowsOf, sum, text, long, tick, upTo, V, wordsOf } from './read'
import { levels, net, ring, type Wire } from './plot'
import { covers, formOf, mintermsIn, parse, primes, say, table, termOf, value, varsOf, type Ex, type Term } from './work/bool'
import { adding } from './work/many'

const GRAY = ['00', '01', '11', '10'], ordered = (n: number) => (n === 1 ? ['0', '1'] : GRAY)
/** Names for so many variables, as typed or A, B, C and so on. */
const named = (s: string, n: number, from = 'A') => { const w = /[\s,]/.test(s) ? wordsOf(s) : s.match(/[A-Za-z]\d*/g) ?? []; return upTo(n).map(i => w[i] ?? letters(n, from)[i]) }
const bin = (n: number, w: number) => n.toString(2).padStart(w, '0')
const CYCLE = ['1', '0', 'X']

/** What a function is on: from an expression, or from a list of minterms and don't-cares. */
function given(v: V, vars: string[]): { on: Set<number>; dc: Set<number>; any: boolean } {
  const f = v.s('f'), n = vars.length
  if (v.s('by') === 'f') {
    if (!f) return { on: new Set(), dc: new Set(), any: false }
    const e = parse(f), odd = varsOf(e).find(x => !vars.includes(x))
    if (odd) throw new Oops(`${odd} isn’t one of ${vars.join(', ')}.`)
    return { on: new Set(table(e, vars).flatMap((x, i) => (x ? [i] : []))), dc: new Set(), any: true }
  }
  const m = v.s('m'), on = mintermsIn(m, n), dc = mintermsIn(v.s('d'), n), both = on.find(x => dc.includes(x))
  if (both !== undefined) throw new Oops(`${both} can’t be a 1 and a don’t-care.`)
  if (v.s('by') === 'M') return { on: new Set(!m ? [] : upTo(2 ** n).filter(i => !on.includes(i) && !dc.includes(i))), dc: new Set(dc), any: !!m }
  return { on: new Set(on), dc: new Set(dc), any: !!m }
}
const BY = [['m', 'Minterms Σ'], ['M', 'Maxterms Π'], ['f', 'Expression']] as const
const FROM = (m = '', d = '', f = '') => [pick('by', 'Given as', 'm', BY), text('m', 'Numbers', m, 'As in 0, 2, 5, 7. Or press the cells.', v => v.s('by') !== 'f'), text('d', 'Don’t cares', d, undefined, v => v.s('by') !== 'f'), text('f', 'Expression', f, "As in A'B + CD, A xor B", v => v.s('by') === 'f')]

/** Runs of neighbours round a row of four, where the last is next to the first. */
function runs(l: number[], n: number): { from: number; to: number; open?: 'start' | 'end' }[] {
  const s = [...l].sort((a, b) => a - b)
  if (s.length === 2 && n === 4 && s[0] === 0 && s[1] === 3) return [{ from: 0, to: 0, open: 'start' }, { from: 3, to: 3, open: 'end' }]
  return [{ from: s[0], to: s[s.length - 1] }]
}
function ringRound(d: Draw, x: number, y: number, w: number, h: number, open: string, hue: number) {
  const r = 13, L = open.includes('l'), R = open.includes('r'), T = open.includes('t'), B = open.includes('b'), q = (cx: number, cy: number, a: number): XY[] => upTo(7).map(i => { const t = ((a + i * 15) * Math.PI) / 180; return [cx + r * Math.cos(t), cy + r * Math.sin(t)] })
  const tl = L || T ? null : q(x + r, y + r, 180), tr = R || T ? null : q(x + w - r, y + r, 270), br = R || B ? null : q(x + w - r, y + h - r, 0), bl = L || B ? null : q(x + r, y + h - r, 90), c: XY[][] = [tl ?? [[x, y]], tr ?? [[x + w, y]], br ?? [[x + w, y + h]], bl ?? [[x, y + h]]]
  d.path(c.flat(), { w: 0, fill: `wash${hue}`, shut: true, ans: true })
  if (!open) return void d.path(c.flat(), { w: 2, c: `hue${hue}`, shut: true, ans: true })
  const side = (on: boolean, a: XY[], b: XY[]) => { if (on) d.path([...a, ...b], { w: 2, c: `hue${hue}`, ans: true }) }
  const half = (a: XY[], last: boolean) => (a.length > 1 ? (last ? a.slice(3) : a.slice(0, 4)) : a)
  side(!T, half(c[0], true), half(c[1], false)); side(!R, half(c[1], true), half(c[2], false)); side(!B, half(c[2], true), half(c[3], false)); side(!L, half(c[3], true), half(c[0], false))
}

const kmap: Figure['draw'] = (v, d) => {
  const n = v.n('n'), names = named(v.s('names'), n), { on, dc, any } = given(v, names), zeros = v.s('form') === 'pos', w = 50, h = 46
  // Five variables are two maps of four, side by side, for the first variable at 0 and at 1.
  const maps = n === 5 ? 2 : 1, left = n === 2 ? 1 : n === 3 ? 1 : 2, top = n === 2 ? 1 : 2, rows = ordered(left), cols = ordered(top), off = n === 5 ? 1 : 0, cell = (m: number, r: number, c: number) => parseInt((n === 5 ? String(m) : '') + rows[r] + cols[c], 2)
  const pressed = (i: number) => (v.t[`k${i}`] ?? '').toUpperCase(), what = (i: number) => pressed(i) || (on.has(i) ? '1' : dc.has(i) ? 'X' : any ? '0' : ''), all = upTo(2 ** n), ones = all.filter(i => what(i) === (zeros ? '0' : '1')), xs = all.filter(i => what(i) === 'X')
  const known = all.some(i => what(i)), p = known && ones.length ? primes(ones, xs, n) : null, c = p ? covers(p.primes, ones, n) : null, best = c?.best[0] ?? []
  for (const m of upTo(maps)) {
    const x = 44 + m * (cols.length * w + 84), y = 40 + (maps > 1 ? 26 : 0), W = cols.length * w, side = names.slice(off, off + left).join(''), over = names.slice(off + left).join('')
    if (maps > 1) d.word(`${names[0]} = ${m}`, x + W / 2, 4, { bold: true, size: 15 })
    d.line([x - 34, y - 32], [x, y], { w: 1.2 }); d.word(over, x - 8, y - 26, { size: 14 }); d.word(side, x - 31, y - 9, { size: 14 })
    cols.forEach((t, i) => d.word(t, x + (i + 0.5) * w, y - 12)); rows.forEach((t, j) => d.word(t, x - 16, y + (j + 0.5) * h))
    d.grid(x, y, cols.map(() => w), rows.map(() => h))
    best.forEach((t, k) => {
      const mine = t.of.filter(i => n < 5 || i >> 4 === m), R = new Set<number>(), C = new Set<number>()
      rows.forEach((_, r) => cols.forEach((_c, q) => { if (mine.includes(cell(m, r, q))) { R.add(r); C.add(q) } }))
      if (!R.size) return
      const pad = 4 + (k % 3) * 3.2
      for (const a of runs([...R], rows.length)) for (const b of runs([...C], cols.length)) {
        const X = x + b.from * w + (b.open === 'start' ? -9 : pad), Y = y + a.from * h + (a.open === 'start' ? -9 : pad), X2 = x + (b.to + 1) * w + (b.open === 'end' ? 9 : -pad), Y2 = y + (a.to + 1) * h + (a.open === 'end' ? 9 : -pad)
        ringRound(d, X, Y, X2 - X, Y2 - Y, `${b.open === 'start' ? 'l' : b.open === 'end' ? 'r' : ''}${a.open === 'start' ? 't' : a.open === 'end' ? 'b' : ''}`, k)
      }
    })
    rows.forEach((_, r) => cols.forEach((_c, q) => { const i = cell(m, r, q); if (v.b('nums')) d.word(String(i), x + (q + 1) * w - 9, y + (r + 1) * h - 8, { size: 10, c: 'faint' }); const g = on.has(i) ? '1' : dc.has(i) ? 'X' : any ? '0' : undefined; d.slot(`k${i}`, x + q * w, y + r * h, w, h, { size: 18, cycle: CYCLE, ...(g !== undefined && { given: g, ...(g === '0' && { c: 'faint' as const }) }) }) }))
  }
  if (!known) return
  d.say(zeros ? 'Smallest product of sums' : 'Smallest sum of products', !ones.length ? (zeros ? '1' : '0') : ones.length + xs.length === all.length ? (zeros ? '0' : '1') : formOf(best, names, zeros), true, 'form')
  if (p && c) { d.say('Prime implicants', p.primes.length, true, 'pi'); d.say('Essential', c.must.length, true, 'epi'); if (c.best.length > 1) d.tell(`${c.best.length} answers are equally small. This is one of them.`) }
}

const KMAP = (n: number, m = '', d = '') => [num('n', 'Variables', n, 2, 5), text('names', 'Names', 'ABCDE'), ...FROM(m, d), pick('form', 'Group the', 'sop', [['sop', '1s, sum of products'], ['pos', '0s, product of sums']]), tick('nums', 'Cell numbers', true)]

/** Columns of a truth table: names to be filled in by hand, or expressions that can be worked out. */
export const truth = (logic: boolean): Figure['draw'] => (v, d) => {
  const n = v.n('n'), names = named(v.s('names'), n, logic ? 'p' : 'A'), cols = v.s('cols').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean), size = 2 ** n
  const read = cols.map((c): { name: string; e: Ex | null } => { if (/^[A-Za-z]\w*$/.test(c) && !names.includes(c)) return { name: c, e: null }; const m = c.match(/^([A-Za-z]\w*)\s*=\s*(?!=)(.+)$/), e = parse(m && !names.includes(m[1]) ? m[2] : c), odd = varsOf(e).find(x => !names.includes(x)); if (odd) throw new Oops(`${odd} isn’t one of ${names.join(', ')}.`); return { name: m && !names.includes(m[1]) ? m[1] : say(e, logic), e } })
  const list = read.length ? read : [{ name: '', e: null }], vals = list.map(c => c.e && table(c.e, names)), TF = logic && v.s('as') === 'tf', show = (b: number) => (TF ? (b ? 'T' : 'F') : String(b))
  // In logic the rows are usually listed from all true down.
  const order = upTo(size).map(r => (TF ? size - 1 - r : r)), press = list.map((c, i) => (c.e ? null : order.map(r => v.t[`f${i}-${r}`] ?? '')))
  const t = d.table({ x: 0, y: 0, head: [...names, ...list.map(c => c.name || null)], w: 42, h: n > 4 ? 23 : 28, size: 14.5, cells: order.map(r => [...names.map((_, i): Cell => show((r >> (n - 1 - i)) & 1)), ...list.map((c, i): Cell => ({ id: `f${i}-${r}`, cycle: TF ? ['T', 'F'] : ['1', '0'], ...(c.e && { answer: show(vals[i]![r]) }) }))]) })
  d.line([t.cx[n], 0], [t.cx[n], t.h], { w: 2.4 }); d.line([0, t.cy[0]], [t.w, t.cy[0]], { w: 2.4 })
  list.forEach((c, i) => {
    const on = vals[i] ? upTo(size).filter(r => vals[i]![r]) : press[i]!.every(x => x) ? order.filter((_, k) => /1|T/i.test(press[i]![k])) : null
    if (!on) return
    if (logic) d.say(`${c.name || 'The last column'} is`, on.length === size ? 'a tautology, always true' : !on.length ? 'a contradiction, never true' : 'a contingency, true in some rows', true, `kind${i}`)
    else { d.say(`${c.name || 'F'} =`, `Σm(${on.join(', ')})`, true, `min${i}`); const p = primes(on, [], n); d.say('Smallest form', on.length === size ? '1' : on.length ? formOf(covers(p.primes, on, n).best[0], names) : '0', true, `sop${i}`) }
  })
  const [a, b] = vals.slice(-2); if (logic && a && b) d.say('The last two are', a.every((x, i) => x === b[i]) ? 'equivalent' : a.every((x, i) => !x || b[i]) ? 'not equivalent, but the first implies the second' : 'not equivalent', true, 'eq')
}

/** The tabular method, column by column, and then the chart of prime implicants. */
const tabular: Figure['draw'] = (v, d) => {
  const n = v.n('n'), names = named(v.s('names'), n), on = mintermsIn(v.s('m'), n), dc = mintermsIn(v.s('d'), n)
  if (!on.length) throw new Oops('Type the minterms, such as 0, 1, 2, 5, 6, 7.')
  if (on.some(m => dc.includes(m))) throw new Oops('A minterm can’t also be a don’t-care.')
  const { primes: pi, columns } = primes(on, dc, n), ones = (x: number) => bin(x, n).split('1').length - 1, show = (t: Term) => bin(t.v, n).split('').map((b, i) => (t.gone & (1 << (n - 1 - i)) ? '–' : b)).join('')
  let x = 0, low = 0
  columns.forEach((c, k) => {
    const head = k ? `${2 ** k} together` : 'Minterms', rows: Cell[][] = [], cuts: number[] = []
    let was = -1
    c.terms.forEach(t => { const g = ones(t.v); if (g !== was && was >= 0) cuts.push(rows.length); was = g; const m = t.of.join(', '), tick = c.merged.has(t) ? '✓' : `P${pi.findIndex(q => q.v === t.v && q.gone === t.gone) + 1}`.replace('P0', '×'); rows.push(k ? [A(m), A(show(t)), A(tick)] : [m, bin(t.v, n), A(tick)]) })
    const t = d.table({ x, y: 22, id: `q${k}`, cells: rows, w: [40, 52, 34], h: 27, size: 14 }); d.word(head, x + t.w / 2, 8, { size: 13.5, bold: true })
    for (const q of cuts) d.line([x, t.cy[q]], [x + t.w, t.cy[q]], { w: 2.4, ans: k > 0 })
    x += t.w + 26; low = Math.max(low, 22 + t.h)
  })
  const c = covers(pi, on, n), chart = d.table({ x: 0, y: low + 46, id: 'p', head: [...on.map(String)], side: pi.map((_, i) => `P${i + 1}`), corner: '', cells: pi.map(p => on.map((m): Cell => ({ answer: p.of.includes(m) ? (pi.filter(q => q.of.includes(m)).length === 1 ? '⊗' : '×') : '', cycle: ['×', '⊗'] }))), w: 34, h: 28 })
  d.word('Which prime implicant covers which minterm', 0, low + 30, { at: 'start', size: 13.5, bold: true })
  pi.forEach((p, i) => d.word(termOf(p, names), chart.x + chart.w + 12, chart.cy[i] + 14, { at: 'start', ans: true, c: 'answer', bold: c.best[0].includes(p) }))
  d.say('Prime implicants', pi.length, true, 'pi'); d.say('Essential', c.must.length ? c.must.map(p => termOf(p, names)).join(', ') : 'none', true, 'epi'); d.say('Smallest form', formOf(c.best[0], names), true, 'form')
  if (c.best.length > 1) d.tell(`${c.best.length} answers are equally small.`)
}

/* ---------- gates ---------- */

type Gate = 'AND' | 'OR' | 'NOT' | 'NAND' | 'NOR' | 'XOR' | 'XNOR'
/** A gate with its left edge at x and its middle at y. Gives back where its output comes out and how far in the back of it is. */
export function gate(d: Draw, g: Gate, x: number, y: number, w = 46, h = 36): { out: number; back: number } {
  const t = y - h / 2, b = y + h / 2, not = /^N|XNOR/.test(g) && g !== 'NOT' || g === 'NOT' || g === 'XNOR', look = { c: 'ink' as const, w: 1.7, fill: 'paper' as const, shut: true }
  let tip = x + w
  if (g === 'AND' || g === 'NAND') { const c = x + w - h / 2; d.path([[x, t], [c, t], ...upTo(17).map((i): XY => { const a = (-90 + i * 11.25) * (Math.PI / 180); return [c + (h / 2) * Math.cos(a), y + (h / 2) * Math.sin(a)] }), [c, b], [x, b]], look) }
  else if (g === 'NOT') { tip = x + w * 0.72; d.path([[x, t + 3], [tip, y], [x, b - 3]], look) }
  else {
    const back = bowed([x, b], [x, t], -0.13, 14), top = bowed([x, t], [tip, y], 0.17, 14), low = bowed([tip, y], [x, b], 0.17, 14)
    d.path([...top, ...low, ...back], look)
    if (g === 'XOR' || g === 'XNOR') d.path(back.map(([p, q]): XY => [p - 6, q]), { c: 'ink', w: 1.7 })
  }
  if (not) { d.oval(tip + 4, y, 4, 4, { c: 'ink', w: 1.7, fill: 'paper' }); tip += 8 }
  return { out: tip, back: /OR/.test(g) ? 6 : 0 }
}
const DOES: [Gate, string][] = [['AND', 'AB'], ['OR', 'A + B'], ['NOT', 'A′'], ['NAND', '(AB)′'], ['NOR', '(A + B)′'], ['XOR', 'A ⊕ B'], ['XNOR', 'A ⊙ B']]
const gates: Figure['draw'] = (v, d) => {
  DOES.forEach(([g, f], i) => {
    const x = (i % 4) * 176, y = Math.floor(i / 4) * 178, one = g === 'NOT', q = gate(d, g, x + 32, y + 24)
    if (one) d.line([x + 16, y + 24], [x + 32, y + 24], { c: 'ink' }).word('A', x + 7, y + 24, { size: 14 })
    else for (const k of [0, 1]) d.line([x + 16, y + 14 + k * 20], [x + 32 + q.back - (g[0] === 'X' ? 6 : 0), y + 14 + k * 20], { c: 'ink' }).word('AB'[k], x + 7, y + 14 + k * 20, { size: 14 })
    d.line([q.out, y + 24], [q.out + 16, y + 24], { c: 'ink' })
    d.word(g, x + 62, y + 58, { bold: true, size: 14 })
    const e = parse(['A.B', 'A+B', "A'", "(AB)'", "(A+B)'", 'A^B', "(A^B)'"][i]), vars = one ? ['A'] : ['A', 'B'], col = table(e, vars)
    d.table({ x: x + (one ? 34 : 18), y: y + 72, id: `g${i}`, head: [...vars, { given: f }], w: [28, 28, 34], h: 19, size: 12.5, cells: col.map((o, r) => [...vars.map((_, k) => String((r >> (vars.length - 1 - k)) & 1)), { answer: String(o), cycle: ['1', '0'] }]) })
  })
  void v
}

/** A circuit for an expression, drawn from its inputs on the left to its output on the right. */
const circuit: Figure['draw'] = (v, d) => {
  const e = parse(v.s('f') || 'A'), nand = v.s('of')
  interface Node { g: Gate | 'in'; s: string; in: Node[] }
  const flat = (x: Ex, o: '&' | '|'): Ex[] => (x.o === o ? [...flat(x.a, o), ...flat(x.b, o)] : [x]), inv = (n: Node): Node => ({ g: 'NOT', s: '', in: [n] })
  const make = (x: Ex): Node => {
    if (x.o === 'v' || x.o === 'c') return { g: 'in', s: say(x), in: [] }
    if (x.o === '!') { const a = x.a; if (a.o === '&') return { g: 'NAND', s: '', in: flat(a, '&').map(make) }; if (a.o === '|') return { g: 'NOR', s: '', in: flat(a, '|').map(make) }; if (a.o === '^') return { g: 'XNOR', s: '', in: [make(a.a), make(a.b)] }; if (a.o === 'v' && v.b('bar')) return { g: 'in', s: `${a.n}′`, in: [] }; return inv(make(a)) }
    if (x.o === '&' || x.o === '|') return { g: x.o === '&' ? 'AND' : 'OR', s: '', in: flat(x, x.o).map(make) }
    if (x.o === '>') return make({ o: '|', a: { o: '!', a: x.a }, b: x.b })
    if (x.o === '=') return { g: 'XNOR', s: '', in: [make(x.a), make(x.b)] }
    return { g: 'XOR', s: '', in: [make(x.a), make(x.b)] }
  }
  /** The same with one kind of gate only. */
  const only = (n: Node, k: 'NAND' | 'NOR'): Node => {
    if (n.g === 'in') return n
    const l = n.in.map(q => only(q, k)), un = (q: Node): Node => (q.g === k && q.in.length === 1 ? q.in[0] : { g: k, s: '', in: [q] }), me = (q: Node[]): Node => ({ g: k, s: '', in: q }), A2 = k === 'NAND' ? 'AND' : 'OR', O2 = k === 'NAND' ? 'OR' : 'AND', NO = k === 'NAND' ? 'NOR' : 'NAND'
    if (n.g === 'NOT') return un(l[0])
    if (n.g === k) return me(l)
    if (n.g === A2) return un(me(l))
    if (n.g === O2) return me(l.map(un))
    if (n.g === NO) return un(me(l.map(un)))
    const [a, b] = l, m = me([a, b]), x = me([me([a, m]), me([b, m])])
    return (n.g === 'XOR') === (k === 'NAND') ? x : un(x)
  }
  const root = nand === 'any' ? make(e) : only(make(e), nand as 'NAND' | 'NOR'), deep = (n: Node): number => (n.in.length ? 1 + Math.max(...n.in.map(deep)) : 0), D = deep(root)
  let y = 0, count = 0, used = 0
  const go = (n: Node, level: number): { x: number; y: number } => {
    if (n.g === 'in') { const at = { x: 26 + wide(n.s, 15), y: (y += nand === 'any' ? 27 : 32) }; d.word(n.s, 22 + wide(n.s, 15), at.y, { at: 'end' }); return at }
    const from = n.in.map(q => go(q, level - 1)), mid = (from[0].y + from[from.length - 1].y) / 2, h = Math.max(32, n.in.length * 12 + 10), x = 66 + (level - 1) * 92, q = n.g === 'NAND' && n.in.length === 1 ? gate(d, 'NAND', x, mid, 40, 26) : n.g === 'NOR' && n.in.length === 1 ? gate(d, 'NOR', x, mid, 40, 26) : gate(d, n.g as Gate, x, mid, 46, h)
    count++; used += n.in.length
    const pins = n.in.length === 1 && n.g !== 'NOT' ? [-6, 6] : n.in.map((_, i) => (i - (n.in.length - 1) / 2) * 12)
    pins.forEach((p, i) => { const f = from[Math.min(i, from.length - 1)], to = mid + p, bx = x - 12 - (f.y < to ? i : pins.length - 1 - i) * 5; d.path([[f.x, f.y], [bx, f.y], [bx, to], [x + q.back - (n.g[0] === 'X' ? 6 : 0), to]], { c: 'ink' }) })
    return { x: q.out, y: mid }
  }
  if (D > 7) throw new Oops('That is too deep to draw.')
  const o = go(root, D); d.line([o.x, o.y], [o.x + 24, o.y], { c: 'ink' }); d.word(v.s('out') || 'F', o.x + 34, o.y, { bold: true, at: 'start' })
  d.say('Gates', count, true, 'gates'); d.say('Levels', D, true, 'levels'); d.say('Gate inputs', used, true, 'pins')
}

/* ---------- blocks ---------- */

const mux: Figure['draw'] = (v, d) => {
  const s = v.n('s'), n = 2 ** s, f = v.s('f'), h = Math.max(96, n * 25 + 14), names = named(v.s('names'), s + 1), sel = v.s('last') === 'last' ? names.slice(0, s) : names.slice(1), rest = v.s('last') === 'last' ? names[s] : names[0]
  let data: string[] | null = null
  if (f) {
    const col = /^[\d,\s]+$/.test(f) ? upTo(2 * n).map(i => (mintermsIn(f, s + 1).includes(i) ? 1 : 0)) : (() => { const e = parse(f), odd = varsOf(e).find(x => !names.includes(x)); if (odd) throw new Oops(`Use only ${names.join(', ')} with ${s} select line${s > 1 ? 's' : ''}.`); return table(e, names) })()
    data = upTo(n).map(i => { const a = v.s('last') === 'last' ? col[2 * i] : col[i], b = v.s('last') === 'last' ? col[2 * i + 1] : col[n + i]; return a && b ? '1' : !a && !b ? '0' : b ? rest : `${rest}′` })
  }
  d.path([[70, 0], [70 + 78, 22], [70 + 78, h - 22], [70, h]], { shut: true, c: 'ink', w: 1.8, fill: 'tint' }); d.word(`${n} : 1`, 106, h / 2 - 8, { bold: true }); d.word('MUX', 106, h / 2 + 10, { size: 13 })
  for (const i of upTo(n)) { const y = 14 + ((h - 28) * i) / Math.max(1, n - 1); d.line([44, y], [70, y], { c: 'ink' }); d.word(sub('I', i), 76, y, { at: 'start', size: 12 }); d.slot(`i${i}`, 0, y - 12, 42, 24, { at: 'end', ...(data && { answer: data[i] }) }) }
  d.line([148, h / 2], [178, h / 2], { c: 'ink' }); d.word('F', 188, h / 2, { bold: true, at: 'start' })
  for (const i of upTo(s)) { const x = 86 + ((i + 0.5) * 46) / s; d.line([x, h - 22 + ((148 - x) / 78) * 22 - (i ? 0 : 0)], [x, h + 24], { c: 'ink' }); d.word(sub('S', s - 1 - i), x + 4, h + 14, { size: 11, at: 'start', c: 'faint' }); d.slot(`s${i}`, x - 18, h + 24, 36, 22, f ? { given: sel[i] } : {}) }
  if (data) d.say('Built with', `${n} : 1 multiplexer${data.some(x => x.endsWith('′')) ? ' and one NOT gate' : ''}`, true, 'with')
}
const decoder: Figure['draw'] = (v, d) => {
  const n = v.n('n'), kind = v.s('kind'), N = 2 ** n, out = kind === 'enc' ? n : N, inn = kind === 'enc' ? N : kind === 'demux' ? 1 : n, h = Math.max(out, inn) * 26 + 20, low = v.b('low'), en = v.b('en') && kind !== 'demux', f = v.s('f'), use = f && kind === 'dec' ? mintermsIn(f, n) : []
  d.rect(78, 0, 96, h, { c: 'ink', w: 1.8, fill: 'tint' }); d.word(kind === 'enc' ? `${N} to ${n}` : kind === 'demux' ? `1 to ${N}` : `${n} to ${N}`, 126, h / 2 - 8, { bold: true }); d.word(kind === 'enc' ? 'encoder' : kind === 'demux' ? 'DEMUX' : 'decoder', 126, h / 2 + 10, { size: 13 })
  const pin = (k: number, of: number) => (h * (k + 0.5)) / of
  for (const i of upTo(inn)) { d.line([50, pin(i, inn)], [78, pin(i, inn)], { c: 'ink' }); d.slot(`i${i}`, 4, pin(i, inn) - 12, 44, 24, { at: 'end', given: kind === 'demux' ? 'D' : kind === 'enc' ? sub('D', i) : named(v.s('names'), n)[i] }) }
  for (const i of upTo(out)) { const y = pin(i, out), X = low ? 182 : 174; if (low) d.oval(178, y, 4, 4, { c: 'ink' }); d.line([X, y], [208, y], { c: 'ink' }); d.slot(`o${i}`, 212, y - 12, 64, 24, { at: 'start', given: kind === 'enc' ? named(v.s('names'), n)[i] : sub('Y', i) }) }
  if (en) d.line([126, h], [126, h + 22], { c: 'ink' }).word('E', 126, h + 32)
  if (kind === 'demux') for (const i of upTo(n)) d.line([104 + (i * 44) / Math.max(1, n - 1 || 1), h], [104 + (i * 44) / Math.max(1, n - 1 || 1), h + 22], { c: 'ink' }).word(sub('S', n - 1 - i), 104 + (i * 44) / Math.max(1, n - 1 || 1), h + 32, { size: 13 })
  if (use.length) {
    // The outputs for the minterms, joined by one gate.
    const ys = use.map(m => pin(m, N)), mid = (ys[0] + ys[ys.length - 1]) / 2, H = Math.max(34, use.length * 12 + 8), g: Gate = low ? 'NAND' : 'OR', q = gate(d, g, 340, mid, 48, H)
    use.forEach((_, i) => { const to = mid + (i - (use.length - 1) / 2) * 12, bx = 326 - (ys[i] < to ? i : use.length - 1 - i) * 5; d.path([[252, ys[i]], [bx, ys[i]], [bx, to], [340 + q.back, to]], { c: 'ink' }) })
    d.line([q.out, mid], [q.out + 22, mid], { c: 'ink' }).word('F', q.out + 30, mid, { bold: true, at: 'start' })
  }
  d.say(kind === 'enc' ? 'Outputs' : 'Outputs', out, true, 'outs')
}
/** Carries worked out from what each place makes and passes on, all at once. */
const lookahead: Figure['draw'] = (v, d) => {
  const n = v.n('n'), W = 92, gap = 16, at = (i: number) => 60 + (n - 1 - i) * (W + gap), all = n * (W + gap) - gap, mid = (i: number) => at(i) + W / 2, t = v.s('t') ? need(v.s('t'), 'how long an AND or OR takes, then an XOR', 2, 2) : null
  for (const i of upTo(n)) {
    d.word(`${sub('A', i)}  ${sub('B', i)}`, mid(i), 2, { size: 14 }); d.arrow([mid(i), 14], [mid(i), 32], { c: 'ink' }); d.rect(at(i), 32, W, 34, { c: 'ink', fill: 'tint' }); d.word(`${sub('P', i)}  ${sub('G', i)}`, mid(i), 49, { bold: true, size: 14 }); d.arrow([mid(i) - 22, 66], [mid(i) - 22, 92], { c: 'ink' }); d.arrow([mid(i) + 4, 66], [mid(i) + 4, 92], { c: 'ink' })
    d.arrow([mid(i) + 28, 132], [mid(i) + 28, 158], { c: 'ink' }); d.word(sub('C', i), mid(i) + 42, 146, { size: 13 }); d.rect(at(i), 158, W, 34, { c: 'ink', fill: 'tint' }); d.word(`${sub('P', i)} ⊕ ${sub('C', i)}`, mid(i), 175, { size: 14 }); d.arrow([mid(i), 192], [mid(i), 212], { c: 'ink' }); d.word(sub('S', i), mid(i), 224, { size: 14 })
  }
  d.rect(60, 92, all, 40, { c: 'ink', w: 1.8 }); d.word('carries, looked ahead', 60 + all / 2, 112, { bold: true, size: 14 }); d.arrow([60, 112], [34, 112], { c: 'ink' }); d.word(sub('C', n), 28, 112, { at: 'end', size: 14 }); d.arrow([60 + all + 26, 112], [60 + all, 112], { c: 'ink' }); d.word(sub('C', 0), 60 + all + 32, 112, { at: 'start', size: 14 })
  d.say('What a place makes and passes on', 'G = AB, P = A ⊕ B', true, 'pg')
  for (const i of upTo(n)) d.says.push({ k: `C${i + 1} =`, v: [...upTo(i + 1).map(j => `${upTo(j).map(k => `P${i - k}`).join('')}G${i - j}`), `${upTo(i + 1).map(k => `P${i - k}`).join('')}C0`].join(' + '), ans: true, id: `c${i + 1}` })
  d.say('ANDs in the carries', (n * (n + 1)) / 2, true, 'and'); d.say('ORs', n, true, 'or'); if (t) { const w = adding(n, t[0], t[1], true); d.say('Carries are there after', neat(w.carry[1], 3), true, 'carries'); d.say('All of it after', neat(w.all, 3), true, 'delay'); d.say('Rippling, it would be', neat(adding(n, t[0], t[1], false).all, 3), true, 'ripple') }
}
const adder: Figure['draw'] = (v, d) => {
  const kind = v.s('kind'), box = (x: number, s: string, w = 74, h = 58) => { d.rect(x, 40, w, h, { c: 'ink', w: 1.8, fill: 'tint' }); d.word(s, x + w / 2, 40 + h / 2, { bold: true }) }
  if (kind === 'half' || kind === 'full') {
    const full = kind === 'full', pins = full ? ['A', 'B', sub('C', 'in')] : ['A', 'B'], x = 60
    d.rect(x, 0, 104, 92, { c: 'ink', w: 1.8, fill: 'tint' }); d.word(full ? 'Full' : 'Half', x + 52, 38, { bold: true }); d.word('adder', x + 52, 56, { size: 13 })
    pins.forEach((p, i) => { const y = (92 * (i + 0.5)) / pins.length; d.line([x - 28, y], [x, y], { c: 'ink' }); d.word(p, x - 34, y, { at: 'end' }) })
    ;[['Sum', 26], ['Carry', 66]].forEach(([p, y]) => { d.line([x + 104, +y], [x + 132, +y], { c: 'ink' }); d.word(String(p), x + 138, +y, { at: 'start' }) })
    const n = pins.length, t = d.table({ x: 300, y: -14, id: 't', head: [...(full ? ['A', 'B', sub('C', 'in')] : ['A', 'B']), 'Sum', 'Carry'], w: 40, h: 25, size: 14, cells: upTo(2 ** n).map(r => { const c = bin(r, n).split('1').length - 1; return [...bin(r, n).split(''), { answer: String(c & 1), cycle: ['1', '0'] }, { answer: String(c >> 1), cycle: ['1', '0'] }] as Cell[] }) }); void t
    d.says.push({ k: 'Sum =', v: full ? 'A ⊕ B ⊕ Cin' : 'A ⊕ B', ans: true, id: 'sum' }, { k: 'Carry =', v: full ? 'AB + Cin(A ⊕ B)' : 'AB', ans: true, id: 'carry' }); return
  }
  if (kind === 'ahead') return lookahead(v, d)
  const n = v.n('n'), a = numsOf(v.s('a'))[0], b = numsOf(v.s('b'))[0], m = 2 ** n, known = v.s('a') !== '' && v.s('b') !== '', minus = kind === 'sub', X = ((a % m) + m) % m, Yb = ((b % m) + m) % m, Y = minus ? m - 1 - Yb : Yb
  const bit = (x: number, i: number) => (x >> i) & 1, c = [minus ? 1 : 0]
  for (const i of upTo(n)) c.push((bit(X, i) + bit(Y, i) + c[i]) >> 1)
  const W = 74, gap = 34, at = (i: number) => 40 + (n - 1 - i) * (W + gap)
  for (const i of upTo(n)) {
    const x = at(i); box(x, 'FA')
    for (const [k, p] of [['a', 20], ['b', 54]] as const) { d.arrow([x + p, 18], [x + p, 40], { c: 'ink' }); d.word(sub(k === 'a' ? 'A' : minus ? 'B′' : 'B', i), x + p, -12, { size: 13 }); d.slot(`${k}${i}`, x + p - 14, -4, 28, 20, known ? { answer: String(bit(k === 'a' ? X : Y, i)), size: 13 } : { size: 13 }) }
    d.arrow([x + W / 2, 98], [x + W / 2, 120], { c: 'ink' }); d.word(sub('S', i), x + W / 2, 146, { size: 13 }); d.slot(`s${i}`, x + W / 2 - 14, 120, 28, 20, known ? { answer: String((bit(X, i) + bit(Y, i) + c[i]) & 1), size: 13 } : { size: 13 })
    d.arrow([x + W + gap, 69], [x + W, 69], { c: 'ink' }); d.slot(`c${i}`, x + W + 4, 49, 26, 18, known ? { answer: String(c[i]), size: 12 } : { size: 12 })
  }
  d.arrow([40, 69], [10, 69], { c: 'ink' }); d.slot('cn', 8, 49, 26, 18, known ? { answer: String(c[n]), size: 12 } : { size: 12 }); d.word(minus ? '1' : '0', at(0) + W + gap + 8, 69, { at: 'start', size: 13 })
  if (known) { const s = (X + Y + c[0]) % m, V2 = c[n] ^ c[n - 1], si = (x: number) => (x >= m / 2 ? x - m : x); d.say('Unsigned', `${s}${minus ? (c[n] ? '' : ', with a borrow') : c[n] ? ', with a carry out' : ''}`, true, 'u'); d.say('As two’s complement', `${si(s)}${V2 ? ', which is an overflow' : ''}`, true, 's'); d.say('Overflow', V2 ? 'yes' : 'no', true, 'v') }
  const t = v.s('t') ? need(v.s('t'), 'how long an AND or OR takes, then an XOR', 2, 2) : null
  if (t) { const w = adding(n, t[0], t[1], false); d.say('Carries are there after', w.carry.slice(1).map((x, i) => `C${i + 1} ${neat(x, 3)}`).join(', '), true, 'carries'); d.say('Sums after', w.sum.map((x, i) => `S${i} ${neat(x, 3)}`).join(', '), true, 'sums'); d.say('All of it after', neat(w.all, 3), true, 'delay') } else d.say('Delay, if each full adder takes one unit', `${n} units`, true, 'delay')
}

/* ---------- flip-flops, counters, state ---------- */

type FF = 'SR' | 'JK' | 'D' | 'T'
const NEXT: Record<FF, (q: number, a: number, b: number) => number | null> = { SR: (q, s, r) => (s && r ? null : s ? 1 : r ? 0 : q), JK: (q, j, k) => (q ? 1 - k : j), D: (_q, x) => x, T: (q, t) => q ^ t }
const flipflop: Figure['draw'] = (v, d) => {
  const k = v.s('kind') as FF, two = k.length === 2, pins = [...k]
  d.rect(46, 0, 84, 100, { c: 'ink', w: 1.8, fill: 'tint' }); d.word(`${k}`, 88, 50, { bold: true })
  pins.forEach((p, i) => { const y = two ? (i ? 78 : 22) : 26; d.line([20, y], [46, y], { c: 'ink' }); d.word(p, 12, y) })
  const cy = two ? 50 : 74; d.line([20, cy], [46, cy], { c: 'ink' }); d.path([[46, cy - 7], [56, cy], [46, cy + 7]], { c: 'ink' }); d.word('CLK', 14, cy, { at: 'end', size: 13 })
  for (const [s, y] of [['Q', 26], ['Q′', 74]] as const) { d.line([130, y], [156, y], { c: 'ink' }); d.word(s, 162, y, { at: 'start' }) }
  const qn = sub('Q', 'next'), rows = two ? [[0, 0], [0, 1], [1, 0], [1, 1]] : [[0], [1]], a = d.table({ x: 214, y: 14, id: 'c', head: [...pins, qn], w: [32, two ? 32 : 60, 60], h: 26, size: 14, cells: rows.map(r => { const x = NEXT[k](0, r[0], r[1] ?? 0), y = NEXT[k](1, r[0], r[1] ?? 0); return [...r.map(String), A(x === null ? 'not allowed' : x === y ? x : x === 0 ? 'Q' : 'Q′')] }) })
  d.word('What it does', 214, 0, { at: 'start', size: 13.5, bold: true })
  const b = a.x + a.w + 34; d.word('What it needs', b, 0, { at: 'start', size: 13.5, bold: true })
  d.table({ x: b, y: 14, id: 'e', head: ['Q', qn, ...pins], w: 34, h: 26, size: 14, cells: [[0, 0], [0, 1], [1, 0], [1, 1]].map(([q, t]) => { const ok = upTo(two ? 4 : 2).map(i => (two ? [i >> 1, i & 1] : [i])).filter(r => NEXT[k](q, r[0], r[1] ?? 0) === t); return [String(q), String(t), ...pins.map((_, i): Cell => ({ answer: ok.every(r => r[i] === ok[0][i]) ? String(ok[0][i]) : 'X', cycle: CYCLE }))] }) })
  d.says.push({ k: `${plainQ} =`, v: { SR: 'S + R′Q', JK: 'JQ′ + K′Q', D: 'D', T: 'T ⊕ Q' }[k], ans: true, id: 'eq' })
}
const plainQ = 'Q next'

/** A sequential circuit from what is wired to each flip-flop: its state table, state diagram and the way it counts. */
const machine: Figure['draw'] = (v, d) => {
  const lines = rowsOf(v.s('eq')), at: Record<string, Partial<Record<string, Ex>>> = {}, order: string[] = []
  const names = [...new Set(lines.map(l => l.match(/^([JKDTSR])_?([A-Za-z]?\d*)\s*=/i)?.[2]).filter((x): x is string => !!x).map(x => (/^\d+$/.test(x) ? `Q${x}` : x)))]
  for (const l of lines) {
    const m = l.match(/^([JKDTSR])_?([A-Za-z]?\d*)\s*=\s*(.+)$/i), out = l.match(/^([a-z]\w*)\s*=\s*(.+)$/i)
    if (m && m[2]) { const q = /^\d+$/.test(m[2]) ? `Q${m[2]}` : m[2]; (at[q] ??= {})[m[1].toUpperCase()] = parse(m[3]); if (!order.includes(q)) order.push(q) } else if (out) (at['>'] ??= {})[out[1]] = parse(out[2]); else throw new Oops(`“${l}” isn’t an input. Write J1 = Q0', K1 = 1, or DA = x.`)
  }
  if (!order.length) throw new Oops("Write what goes into each flip-flop, such as D1 = Q0 and D0 = Q1'.")
  const outs = Object.entries(at['>'] ?? {}); delete at['>']
  // The highest number comes first, as the most significant bit. Letters keep their order.
  const q = names.every(n => /\d/.test(n)) ? [...order].sort((a, b) => +b.replace(/\D/g, '') - +a.replace(/\D/g, '')) : [...order].sort(), ins = [...new Set([...Object.values(at).flatMap(o => Object.values(o)), ...outs.map(o => o[1])].flatMap(e => (e ? varsOf(e) : [])))].filter(x => !q.includes(x)).sort(), n = q.length, k = ins.length
  if (n > 4 || n + k > 5) throw new Oops('Up to four flip-flops, and five with the inputs, fit.')
  const need2 = q.map(f => { const o = at[f], keys = Object.keys(o).sort().join(''), kind = ({ D: 'D', T: 'T', JK: 'JK', RS: 'SR' } as Record<string, FF>)[keys]; if (!kind) throw new Oops(`${f} needs both of its inputs, J and K or S and R.`); return { f, kind, e: [...kind].map(p => o[p]!) } })
  const rows = upTo(2 ** (n + k)).map(r => { const env: Record<string, number> = {}; q.forEach((f, i) => { env[f] = (r >> (n + k - 1 - i)) & 1 }); ins.forEach((f, i) => { env[f] = (r >> (k - 1 - i)) & 1 }); const pins = need2.map(m => m.e.map(e => value(e, env))), next = need2.map((m, i) => NEXT[m.kind](env[m.f], pins[i][0], pins[i][1] ?? 0)); return { env, pins, next, out: outs.map(o => value(o[1]!, env)) } })
  const nm = (f: string) => f.replace(/^([A-Za-z])(\d+)$/, (_, a, b) => sub(a, b)), t = d.table({ x: 0, y: 0, head: [...q.map(nm), ...ins, ...need2.flatMap(m => [...m.kind].map(p => sub(p, m.f.replace(/^Q/, '')))), ...q.map(f => sup1(nm(f))), ...outs.map(o => o[0])], w: 32, h: rows.length > 8 ? 25 : 28, size: 14, cells: rows.map(r => [...q.map(f => String(r.env[f])), ...ins.map(f => String(r.env[f])), ...r.pins.flat().map((x): Cell => ({ answer: String(x), cycle: ['1', '0'] })), ...r.next.map((x): Cell => ({ answer: x === null ? '?' : String(x), cycle: ['1', '0'] })), ...r.out.map((x): Cell => ({ answer: String(x), cycle: ['1', '0'] }))]) })
  d.line([t.cx[n + k], 0], [t.cx[n + k], t.h], { w: 2.4 }); d.line([t.cx[n + k + need2.flatMap(m => m.e).length], 0], [t.cx[n + k + need2.flatMap(m => m.e).length], t.h], { w: 2.4 })
  const states = upTo(2 ** n), code = (r: (typeof rows)[number]) => (r.next.some(x => x === null) ? null : parseInt(r.next.join(''), 2)), wires: Wire[] = []
  for (const s of states) for (const i of upTo(2 ** k)) { const r = rows[s * 2 ** k + i], to = code(r); if (to === null) continue; const lab = k ? bin(i, k) + (outs.length ? `/${r.out.join('')}` : '') : '', had = wires.find(w => w.a === s && w.b === to); if (had) had.s = [had.s, lab].filter(Boolean).join(', '); else wires.push({ a: s, b: to, s: lab, to: true }) }
  const p = new Draw(), R = Math.max(k ? 84 : 66, states.length * 17); net(p, { at: ring(states.length, R), names: states.map(s => bin(s, n)), r: 19, id: 'st', size: 14 }, wires); const b = p.box; d.add(p, t.w + 44 - b.x, t.h / 2 - b.y - b.h / 2, true)
  if (!k) {
    let s = parseInt((v.s('from').match(/[01]+/)?.[0] ?? '0').slice(-n), 2) || 0
    const path = [s]
    for (;;) { const to = code(rows[s]); if (to === null) break; const i = path.indexOf(to); path.push(to); if (i >= 0) { d.say(`From ${bin(path[0], n)}`, path.map(x => bin(x, n)).join(' → '), true, 'seq'); d.say('Different states in the loop', path.length - 1 - i, true, 'mod'); break } s = to }
  }
}
const sup1 = (s: string) => `${s}⁺`

/** Flip-flops in a row that hand their bit on. */
const shift: Figure['draw'] = (v, d) => {
  const n = v.n('n'), kind = v.s('kind'), W = 58, gap = 40, start = (v.s('start').match(/[01]/g) ?? []).map(Number), init = upTo(n).map(i => start[i] ?? (kind === 'ring' && !start.length ? (i ? 0 : 1) : 0)), feed = (v.s('in').match(/[01]/g) ?? []).map(Number)
  const at = (i: number) => 60 + i * (W + gap), H = 62, names = upTo(n).map(i => sub('Q', n - 1 - i))
  for (const i of upTo(n)) { const x = at(i); d.rect(x, 0, W, H, { c: 'ink', w: 1.8, fill: 'tint' }); d.word('D', x + 12, 18, { size: 13 }); d.word('Q', x + W - 12, 18, { size: 13 }); if (kind === 'john') d.word('Q′', x + W - 13, H - 16, { size: 13 }); d.path([[x, H - 24], [x + 9, H - 17], [x, H - 10]], { c: 'ink' }); d.line([x - gap, 18], [x, 18], { c: 'ink' }); d.word(names[i], x + W / 2, -14, { size: 13, bold: true }); d.path([[x - 14, H + 24], [x - 14, H - 17], [x, H - 17]], { c: 'ink' }) }
  d.line([at(0) - 40, H + 24], [at(n - 1) - 14, H + 24], { c: 'ink' }); d.word('CLK', at(0) - 46, H + 24, { at: 'end', size: 13 })
  const end = at(n - 1) + W, tap = kind === 'john' ? H - 16 : 18
  if (kind === 'shift') { d.line([end, 18], [end + 28, 18], { c: 'ink' }).word('out', end + 34, 18, { at: 'start', size: 13 }); d.word('in', at(0) - gap - 6, 18, { at: 'end', size: 13 }) }
  else d.path([[end, tap], [end + 20, tap], [end + 20, -36], [at(0) - gap, -36], [at(0) - gap, 18]], { c: 'ink' })
  const rows = [init], steps = kind === 'shift' ? Math.max(1, feed.length || n) : kind === 'ring' ? n : 2 * n
  for (let i = 0; i < steps; i++) { const p = rows[i]; rows.push([kind === 'shift' ? feed[i] ?? 0 : kind === 'ring' ? p[n - 1] : 1 - p[n - 1], ...p.slice(0, -1)]) }
  d.table({ x: at(0) - 54, y: H + 56, id: 'h', head: ['Clock', ...names, ...(kind === 'shift' ? ['next in'] : [])], w: 46, h: 25, size: 14, cells: rows.map((r, i) => [String(i), ...r.map((b): Cell => (i ? { answer: String(b), cycle: ['1', '0'] } : String(b))), ...(kind === 'shift' ? [feed[i] === undefined ? '' : String(feed[i])] : [])]) })
  let k = rows.findIndex((r, i) => i && r.join() === rows[0].join())
  if (kind !== 'shift') { if (k < 0) k = steps; d.say('States in the loop', k, true, 'mod'); d.say('States never used', 2 ** n - k, true, 'un') }
}

/** Signals over time. A flip-flop's output can be worked out from its inputs. */
const timing: Figure['draw'] = (v, d) => {
  const n = v.n('n'), step = 44, x = 64, lines = rowsOf(v.s('sig')), high = 24, gap = 46, sig: Record<string, (number | null)[]> = {}, edge = v.s('edge') === 'rise' ? 0 : 1
  const read = (s: string): (number | null)[] => { const b = (s.match(/[01]/g) ?? []).map(Number); return upTo(2 * n).map(i => (b.length > n ? b[i] : b[i >> 1]) ?? null) }
  sig.CLK = upTo(2 * n).map(i => 1 - (i & 1))
  const list = lines.map(l => { const m = l.match(/^([\w']+)\s*(?:[:=]\s*(.*))?$/); if (!m) throw new Oops(`“${l}” isn’t a signal. Write D: 0 1 1 0, or Q = D flip-flop(D).`); return { name: m[1], def: (m[2] ?? '').trim() } })
  const out: { name: string; vals: (number | null)[]; ans: boolean }[] = list.map(({ name, def }) => {
    if (/^clk|^clock/i.test(name)) return { name, vals: (sig[name] = sig.CLK), ans: false }
    const f = def.match(/^(d|t|jk|sr|latch)[\w\s-]*\(([^)]*)\)$/i)
    if (!f) { const vals = def ? read(def) : upTo(2 * n).map(i => { const t = v.t[`${name}${i >> 1}`]; return t ? +t : null }); sig[name] = vals; return { name, vals, ans: false } }
    const kind = f[1].toLowerCase(), ins = wordsOf(f[2]).map(a => { const s = sig[a]; if (!s) throw new Oops(`${a} has to come before ${name}.`); return s }), vals: (number | null)[] = []
    let q: number | null = 0
    for (const i of upTo(2 * n)) {
      if (kind === 'latch') { if (sig.CLK[i]) q = ins[0][i] } else if ((i & 1) === edge && (edge || i >= 0)) {
        // What counts is the input just before the edge.
        const w = ins.map(s => s[Math.max(0, i - (i ? 1 : 0))]), had: number = q ?? 0
        q = w.some(z => z === null) ? null : kind === 'd' ? w[0] : NEXT[kind === 't' ? 'T' : kind === 'jk' ? 'JK' : 'SR'](had, w[0]!, w[1] ?? 0)
      }
      vals.push(q)
    }
    sig[name] = vals
    return { name, vals, ans: true }
  })
  const H = out.length * gap
  for (const i of upTo(n + 1)) d.line([x + i * step, 0], [x + i * step, H], { c: 'hair', dash: true, w: 1 })
  if (edge) for (const i of upTo(n)) d.line([x + (i + 0.5) * step, 0], [x + (i + 0.5) * step, H], { c: 'hair', dash: true, w: 1 })
  out.forEach((s, r) => {
    const y1 = r * gap + 8, y0 = y1 + high, clk = /^clk|^clock/i.test(s.name)
    d.word(s.name, x - 12, (y0 + y1) / 2, { at: 'end', bold: true, size: 14 }); d.line([x, y0], [x + n * step, y0], { c: 'hair', w: 0.8 })
    let run: XY[] = []
    const flush = () => { if (run.length > 1) d.path(run, { c: clk ? 'ink' : `hue${1 + ((r - 1 + 8) % 8)}`, w: 2.2, ans: s.ans }); run = [] }
    s.vals.forEach((b, i) => { if (b === null) return flush(); const y = b ? y1 : y0, X = x + (i * step) / 2; run.push([X, y], [X + step / 2, y]) }); flush()
    if (!clk && !s.ans && !list[r].def) for (const i of upTo(n)) d.slot(`${s.name}${i}`, x + i * step, y1 - 8, step, high + 16, { cycle: ['1', '0'], size: 1 })
    if (s.ans) for (const i of upTo(n)) d.slot(`${s.name}~${i}`, x + i * step, y1 - 8, step, high + 16, { size: 13 })
  })
}

/** A logic block with memory in it, drawn as states and arrows, is the same drawing as an automaton. */
export { levels }

export const LOGIC: Figure[] = [
  { id: 'kmap', name: 'K-map', in: 'logic', also: ['blank'], words: 'karnaugh map minimise sop pos grouping prime essential implicants boolean algebra kmap', answers: true, asks: KMAP(4), draw: kmap },
  { id: 'truth', name: 'Truth table', in: 'logic', also: ['blank'], words: 'inputs outputs boolean algebra function', answers: true, asks: [num('n', 'Inputs', 3, 1, 5), text('names', 'Names', 'ABCDE'), text('cols', 'Columns', 'F', "Names to fill in, or expressions to work out: F, A'B + C")], draw: truth(false) },
  { id: 'qm', name: 'Tabular method', in: 'logic', words: 'quine mccluskey prime implicants chart minimise tabulation', answers: true, asks: [num('n', 'Variables', 4, 2, 5), text('names', 'Names', 'ABCDE'), text('m', 'Minterms', '0, 1, 2, 5, 6, 7, 8, 9, 10, 14'), text('d', 'Don’t cares', '')], draw: tabular },
  { id: 'gates', name: 'Logic gates', in: 'logic', words: 'and or not nand nor xor xnor symbols', answers: true, draw: gates },
  { id: 'circuit', name: 'Circuit of an expression', in: 'logic', words: 'gates nand only nor only realisation implementation levels boolean algebra logic diagram', answers: true, asks: [text('f', 'Expression', "AB + C'D", "As in (A + B')C, A xor B"), pick('of', 'Built from', 'any', [['any', 'Any gates'], ['NAND', 'NAND only'], ['NOR', 'NOR only']]), tick('bar', 'A′ is there already', false), text('out', 'Output', 'F')], draw: circuit },
  { id: 'mux', name: 'Multiplexer', in: 'logic', words: 'mux selector data select implement function', answers: true, asks: [num('s', 'Select lines', 2, 1, 3), text('names', 'Variables', 'ABCD'), text('f', 'Function to build', '', "One variable more than select lines. As in 1, 2, 6, 7 or A'B + C"), pick('last', 'On the data inputs', 'last', [['last', 'The last variable'], ['first', 'The first variable']], v => !!v.s('f'))], draw: mux },
  { id: 'decoder', name: 'Decoder, encoder, DEMUX', in: 'logic', words: 'binary to octal demultiplexer enable minterms', answers: true, asks: [pick('kind', 'Kind', 'dec', [['dec', 'Decoder'], ['enc', 'Encoder'], ['demux', 'DEMUX']]), num('n', 'Bits', 3, 1, 4), text('names', 'Names', 'ABCD', undefined, v => v.s('kind') !== 'demux'), tick('en', 'Enable', true, v => v.s('kind') !== 'demux'), tick('low', 'Outputs active low', false, v => v.s('kind') !== 'enc'), text('f', 'Minterms to join', '', 'Builds a function, as in 1, 2, 4, 7', v => v.s('kind') === 'dec')], draw: decoder },
  { id: 'adder', name: 'Adder and subtractor', in: 'logic', words: 'half adder full adder ripple carry lookahead look ahead propagation delay generate propagate overflow subtract', answers: true, asks: [pick('kind', 'Kind', 'ripple', [['half', 'Half'], ['full', 'Full'], ['ripple', 'Ripple carry'], ['ahead', 'Carry lookahead'], ['sub', 'Subtractor']]), num('n', 'Bits', 4, 2, 6, v => /ripple|sub|ahead/.test(v.s('kind'))), text('a', 'A', '', undefined, v => /ripple|sub/.test(v.s('kind'))), text('b', 'B', '', 'Decimal. Negative numbers are taken as two’s complement.', v => /ripple|sub/.test(v.s('kind'))), text('t', 'An AND or OR takes, and an XOR', '', 'As in 1.2, 2.4. Each full adder is two half adders and an OR', v => /ripple|ahead/.test(v.s('kind')))], draw: adder },
  { id: 'flipflop', name: 'Flip-flop', in: 'logic', words: 'sr jk d t latch characteristic excitation table', answers: true, asks: [pick('kind', 'Kind', 'JK', [['SR', 'SR'], ['JK', 'JK'], ['D', 'D'], ['T', 'T']])], draw: flipflop },
  { id: 'counter', name: 'Counter or state machine', in: 'logic', words: 'sequential circuit synchronous state table state diagram mod sequence flip-flops', answers: true, asks: [long('eq', 'What goes into each flip-flop', "J1 = Q0\nK1 = 1\nJ0 = Q1'\nK0 = 1", 'J, K, D, T, S or R, then its flip-flop. Other letters are inputs. An output is written z = Q1 Q0.'), text('from', 'Start from', '00')], draw: machine },
  { id: 'shift', name: 'Shift register, ring and Johnson counter', in: 'logic', words: 'twisted ring serial parallel', answers: true, asks: [pick('kind', 'Kind', 'john', [['shift', 'Shift register'], ['ring', 'Ring'], ['john', 'Johnson']]), num('n', 'Flip-flops', 4, 2, 6), text('start', 'Start with', ''), text('in', 'Bits coming in', '1 0 1 1', undefined, v => v.s('kind') === 'shift')], draw: shift },
  { id: 'timing', name: 'Timing diagram', in: 'logic', also: ['blank'], words: 'clock waveform signal setup edge triggered', answers: true, asks: [num('n', 'Clock pulses', 8, 3, 12), long('sig', 'Signals', 'CLK\nD\nQ', 'A name alone is drawn by pressing. D: 0 1 1 0 gives its values. Q = D flip-flop(D), Q = JK(J, K), Q = T(T) or Q = latch(D) is worked out.'), pick('edge', 'It changes on the', 'rise', [['rise', 'rising edge'], ['fall', 'falling edge']])], draw: timing },
]
export { need, sum }
