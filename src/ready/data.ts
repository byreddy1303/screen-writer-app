import { A, type Cell, Draw, Oops, sub, wide, type XY } from './scene'
import type { Figure } from './catalogue'
import { at1st, edgesOf, long, neat, need, num, numsOf, pick, rowsOf, sum, text, tick, upTo, V, wordsOf } from './read'
import { net, ring, spring, trunk, type Trunk, type Twig, type Wire } from './plot'
import * as T from './work/trees'
import { bfs, dfs, degrees, family, graphOf, parts, type G } from './work/graphs'

/** Drawings one after another, wrapped into rows like pictures on a page, each with words over it. */
export function strip(d: Draw, list: { cap: string; d: Draw; /** All of it is the answer. */ ans?: boolean; /** Its name as well, as that alone would tell something. */ quiet?: boolean }[], o: { most?: number; y?: number; gap?: number } = {}) {
  let x = 0, y = o.y ?? 0, tall = 0
  for (const [i, s] of list.entries()) {
    if (!s.d.parts.length) continue
    const b = s.d.box, w = Math.max(b.w, wide(s.cap, 13.5, true))
    if (x && x + w > (o.most ?? 780)) { x = 0; y += tall + 26; tall = 0 }
    d.word(s.cap, x + w / 2, y + 8, { size: 13.5, bold: true, c: 'key', ans: s.quiet }); d.add(s.d, x + (w - b.w) / 2 - b.x, y + 26 - b.y, s.ans, i ? `${i}.` : ''); x += w + (o.gap ?? 34); tall = Math.max(tall, b.h + 26)
  }
  return y + tall
}
/** Some rows more than are needed, so that their number gives nothing away. */
export const spare = (rows: Cell[][], n = 2, first?: (i: number) => Cell): Cell[][] => [...rows, ...upTo(n).map(i => rows[0].map((_, k): Cell => (k || !first ? null : first(rows.length + i))))]
export const treeIn = (t: Twig | null, o: Trunk = {}) => { const d = new Draw(); trunk(d, t, { r: 16, tall: 54, gap: 12, ...o }); return d }
const keysOf = (s: string, what: string) => { const k = wordsOf(s); if (!k.length) throw new Oops(`Type ${what}.`); if (k.length > 40) throw new Oops('Up to 40 fit.'); return k }
const said = (d: Draw, t: T.Bin | null) => { const o = T.orders(t); d.say('Inorder', o.mid.join(' '), true, 'in'); d.say('Preorder', o.pre.join(' '), true, 'pre'); d.say('Postorder', o.post.join(' '), true, 'post') }

/* ---------- trees ---------- */

const tree: Figure['draw'] = (v, d) => {
  const list = wordsOf(v.s('v')), n = v.n('n')
  if (!list.length) { const make = (l: number): Twig => ({ s: '', ...(l > 1 && { kids: [make(l - 1), make(l - 1)] }) }), t = trunk(d, make(n), { blank: true, gap: n > 4 ? 6 : 14, r: n > 4 ? 14 : 17 }); if (v.b('nums')) [...t.at.values()].map((p, _i, a) => ({ p, k: a.filter(q => q[1] < p[1] || (q[1] === p[1] && q[0] < p[0])).length + 1 })).forEach(({ p, k }) => d.word(String(k), p[0] + (n > 4 ? 12 : 20), p[1] - 14, { size: 11, c: 'faint' })); return }
  const t = T.byLevels(list); if (!t) throw new Oops('Type the root first. An underscore stands for a missing node.')
  trunk(d, T.twig(t)); const all: T.Bin[] = [], go = (x: T.Bin | null) => { if (x) { all.push(x); go(x.l); go(x.r) } }; go(t)
  const leaves = all.filter(x => !x.l && !x.r).length, two = all.filter(x => x.l && x.r).length, perfect = all.length === 2 ** T.high(t) - 1, full = !all.some(x => !!x.l !== !!x.r), lv: (T.Bin | null)[] = [t]; for (let i = 0; i < lv.length; i++) { const x = lv[i]; if (x) lv.push(x.l, x.r) } const gapAt = lv.indexOf(null), complete = gapAt < 0 || lv.slice(gapAt).every(x => !x)
  d.say('Height, in edges', T.high(t) - 1, true, 'h'); d.say('Leaves', leaves, true, 'leaves'); d.say('With two children', two, true, 'two'); d.say('It is', [perfect ? 'perfect' : complete ? 'complete' : '', full ? 'full' : ''].filter(Boolean).join(' and ') || 'neither full nor complete', true, 'is'); said(d, t)
}
/** A(B(D, E), C) as a tree with any number of children. */
export function nested(s: string): Twig {
  const toks = s.match(/[()\[\],]|[^()\[\],\s]+(?:\s+[^()\[\],\s]+)*/g) ?? []
  let i = 0
  const one = (): Twig => { const t = toks[i++]; if (!t || /^[()\[\],]$/.test(t)) throw new Oops('Write it as in A(B(D, E), C).'); const n: Twig = { s: t }; if (toks[i] === '(' || toks[i] === '[') { i++; n.kids = []; while (i < toks.length && !/^[)\]]$/.test(toks[i])) { if (toks[i] === ',') { i++; continue } n.kids.push(one()) } if (i++ >= toks.length) throw new Oops('A bracket is still open.') } return n }
  const t = one(); if (i < toks.length) throw new Oops('There is more after the tree has ended.'); return t
}
const anyTree: Figure['draw'] = (v, d) => {
  const t = nested(v.s('v')), a = trunk(d, t), nodes = [...a.at.keys()]
  if (v.b('bin')) { const conv = (n: Twig, sib: Twig[]): Twig => { const l = n.kids?.filter((k): k is Twig => !!k) ?? [], L = l.length ? conv(l[0], l.slice(1)) : null, R = sib.length ? conv(sib[0], sib.slice(1)) : null; return { s: n.s, ...((L || R) && { kids: [L, R] }) } }, b = new Draw(); trunk(b, conv(t, []), { id: 'b' }); d.word('As a binary tree: first child on the left, next brother or sister on the right', 0, a.h + 34, { at: 'start', size: 13.5, bold: true, ans: true }); d.add(b, 0, a.h + 54, true) }
  d.say('Nodes', nodes.length, true, 'n'); d.say('Leaves', nodes.filter(x => !x.kids?.length).length, true, 'l')
}
const bst: Figure['draw'] = (v, d) => {
  const keys = keysOf(v.s('v'), 'the keys, in the order they go in'), out = wordsOf(v.s('del')), next = v.s('by') === 'next'
  let t: T.Bin | null = null
  const shots: { cap: string; d: Draw }[] = [], shot = (cap: string, mark?: string) => { if (v.b('steps')) shots.push({ cap, d: treeIn(T.twig(t, b => (b.k === mark ? { c: 'key' } : {}))) }) }
  for (const k of keys) { t = T.insert(t, k); shot(k, k) } for (const k of out) { t = T.remove(t, k, next); shot(`without ${k}`) }
  if (v.b('steps')) strip(d, shots); else trunk(d, T.twig(t, v.b('hide') ? () => ({ hide: true }) : undefined))
  if (!t) return
  const deep: number[] = [], go = (x: T.Bin | null, l: number) => { if (x) { deep.push(l); go(x.l, l + 1); go(x.r, l + 1) } }; go(t, 1)
  d.say('Height, in edges', T.high(t) - 1, true, 'h'); d.say('Average comparisons to find a key', neat(sum(deep) / deep.length, 3), true, 'avg'); if (!out.length) d.say('Orders that give this same tree', String(T.ways(t)), true, 'ways'); said(d, t)
}
const avlTree: Figure['draw'] = (v, d) => {
  const keys = keysOf(v.s('v'), 'the keys, in the order they go in'), steps = T.avl([...new Set(keys)], wordsOf(v.s('del')), v.s('by') === 'next'), show = v.s('show'), last = steps[steps.length - 1]
  const look = (s: T.Step) => (b: T.Bin): Partial<Twig> => { const x = T.tilt(b); return { by: x > 0 ? `+${x}` : String(x), ...(s.turn && s.mark.includes(b.k) && { c: b.k === s.mark[0] ? 'wrong' : 'key', fill: b.k === s.mark[0] ? 'bad' : undefined }) } }
  const list = show === 'end' ? [] : steps.filter((s, i) => show === 'all' || s.turn || steps[i - 1]?.turn)
  if (v.b('hide')) { d.word('Put in, in this order', 0, 0, { at: 'start', size: 13.5, bold: true }); keys.forEach((k, i) => d.rect(i * 40, 14, 40, 32, { r: 0, w: 1.2 }).word(k, i * 40 + 20, 30)) }
  const top = v.b('hide') ? 66 : 0, D = new Draw()
  if (list.length) strip(D, list.map(s => ({ cap: s.turn ? `${s.what}, about to turn` : s.what, d: treeIn(T.twig(s.tree, look(s)), { gap: 18 }) }))); else trunk(D, T.twig(last.tree, look(last)), { gap: 20 })
  d.add(D, 0, top, v.b('hide'))
  const turns = steps.filter(s => s.turn); d.say('Turns', turns.length ? turns.map(s => s.what).join(', ') : 'none', true, 'turns'); d.say('Height, in edges', T.high(last.tree) - 1, true, 'h'); d.say('Preorder', T.orders(last.tree).pre.join(' '), true, 'pre')
}
/** The four cases, with the parts below as triangles that are only hung elsewhere. */
const turning: Figure['draw'] = (v, d) => {
  const k = v.s('kind'), tri = (s: string): Twig => ({ s, tri: true }), n = (s: string, l: Twig, r: Twig, more: Partial<Twig> = {}): Twig => ({ s, kids: [l, r], ...more }), z = { c: 'wrong' as const, fill: 'bad' as const }
  const before = { LL: n('z', n('y', n('x', tri('T1'), tri('T2')), tri('T3')), tri('T4'), z), RR: n('z', tri('T1'), n('y', tri('T2'), n('x', tri('T3'), tri('T4'))), z), LR: n('z', n('y', tri('T1'), n('x', tri('T2'), tri('T3'))), tri('T4'), z), RL: n('z', tri('T1'), n('y', n('x', tri('T2'), tri('T3')), tri('T4')), z) }[k]!
  const after = { LL: n('y', n('x', tri('T1'), tri('T2')), n('z', tri('T3'), tri('T4'))), RR: n('y', n('z', tri('T1'), tri('T2')), n('x', tri('T3'), tri('T4'))), LR: n('x', n('y', tri('T1'), tri('T2')), n('z', tri('T3'), tri('T4'))), RL: n('x', n('z', tri('T1'), tri('T2')), n('y', tri('T3'), tri('T4'))) }[k]!
  const a = trunk(d, before, { gap: 22, id: 'a' }), b = new Draw(); trunk(b, after, { gap: 22, id: 'b' }); d.arrow([a.w + 26, 80], [a.w + 84, 80], { w: 2, c: 'key' }); d.add(b, a.w + 112, 20, true)
  d.say('How', { LL: 'turn z to the right', RR: 'turn z to the left', LR: 'turn y to the left, then z to the right', RL: 'turn y to the right, then z to the left' }[k]!, true, 'how'); d.says.push({ k: 'What tells the case', v: { LL: 'the new key went left of z, then left of y', RR: 'right of z, then right of y', LR: 'left of z, then right of y', RL: 'right of z, then left of y' }[k]!, ans: true, id: 'why' })
}
const heapFig: Figure['draw'] = (v, d) => {
  const list = need(v.s('v'), 'the values', 1, 31), max = v.s('kind') === 'max', h = T.heap(list, max, v.s('how') as 'build', v.n('out')), as = (a: number[]): T.Bin | null => T.byLevels(a.map(String)), row = (D: Draw, a: number[], y: number, hide: boolean, id: string) => { a.forEach((x, i) => D.word(String(i + (v.s('from') === '0' ? 0 : 1)), i * 36 + 18, y + 44, { size: 11.5, c: 'faint' }).slot(`${id}${i}`, i * 36, y, 36, 34, hide ? { answer: String(x) } : { given: String(x) })); D.grid(0, y, a.map(() => 36), [34]) }
  if (v.b('steps')) { strip(d, h.steps.map((s, i) => { const x = new Draw(), t = trunk(x, T.twig(as(s.a)), { r: 15, tall: 48, gap: 9, id: `h${i}-` }); if (s.a.length) row(x, s.a, t.h + 14, false, `a${i}-`); return { cap: s.what, d: x } })) } else {
    d.word('Given', 0, 0, { at: 'start', size: 13.5, bold: true }); row(d, list, 14, false, 'g'); const D = new Draw(), t = trunk(D, T.twig(as(h.a), () => ({ hide: true })), { id: 'h' }); row(D, h.a, t.h + 18, true, 'a'); d.word(v.n('out') ? `After ${v.n('out')} taken out` : 'As a heap', 0, 88, { at: 'start', size: 13.5, bold: true }); d.add(D, 0, 106)
  }
  d.say('Swaps', h.swaps, true, 'swaps'); d.say('Comparisons', h.tests, true, 'tests')
}
const twoOrders: Figure['draw'] = (v, d) => {
  const mid = keysOf(v.s('mid'), 'the inorder'), kind = v.s('kind') as 'pre' | 'post' | 'level', other = keysOf(v.s('o'), 'the other order'), t = T.fromOrders(mid, other, kind), D = new Draw(); for (const [i, [s, l]] of ([['Inorder', mid], [{ pre: 'Preorder', post: 'Postorder', level: 'Level order' }[kind], other]] as [string, string[]][]).entries()) d.word(s, 0, i * 24, { at: 'start', size: 14, c: 'key', bold: true }).word(l.join(' '), 92, i * 24, { at: 'start' }); trunk(D, T.twig(t)); d.add(D, 0, 50, true)
  const o = T.orders(t), k = kind === 'post' ? 'pre' : 'post'; d.say(k === 'post' ? 'Postorder' : 'Preorder', o[k].join(' '), true, 'o'); d.say('Height, in edges', T.high(t) - 1, true, 'h')
}
const exprTree: Figure['draw'] = (v, d) => {
  const toks = T.toksOf(v.s('e')), as = v.s('as'), post = as === 'in' ? T.toPostfix(toks).out : toks, t = as === 'pre' ? T.fromPrefix(toks) : T.fromPostfix(post), o = T.orders(t), show = (x: T.Bin): string => (x.l && x.r ? `(${show(x.l)} ${x.k} ${show(x.r)})` : x.k)
  trunk(d, T.twig(t, b => (T.isOp(b.k) ? { fill: 'tint' } : {}))); if (as !== 'in') d.say('Infix', show(t).replace(/^\((.*)\)$/, '$1'), true, 'in'); if (as !== 'pre') d.say('Prefix', o.pre.join(' '), true, 'pre'); if (as !== 'post') d.say('Postfix', o.post.join(' '), true, 'post')
  const w = T.worth(t); if (w !== null) d.say('It comes to', neat(w, 4), true, 'val')
  const regs = (x: T.Bin): number => { if (!x.l || !x.r) return 1; const a = regs(x.l), b = regs(x.r); return a === b ? a + 1 : Math.max(a, b) }; d.say('Registers needed, with nothing stored in between', regs(t), true, 'regs')
}
const byStack: Figure['draw'] = (v, d) => {
  const toks = T.toksOf(v.s('e'))
  if (v.s('do') === 'to') { const r = T.toPostfix(toks); d.table({ head: ['Symbol', 'Stack', 'Postfix so far'], w: [60, 96, 180], h: 27, cells: r.rows.map(x => [x.sym, A(x.stack, { at: 'start' }), A(x.out, { at: 'start' })]) }); d.say('Postfix', r.out.join(' '), true, 'post'); d.say('Most on the stack', Math.max(...r.rows.map(x => x.stack.split(' ').filter(Boolean).length)), true, 'most'); return }
  const st: number[] = [], rows = toks.map((t): Cell[] => { let did = `push ${t}`; if (T.isOp(t)) { const b = st.pop(), a = st.pop(); if (a === undefined || b === undefined) throw new Oops('That isn’t in postfix order.'); st.push(T.work(t, a, b)); did = `${neat(a, 3)} ${t} ${neat(b, 3)} = ${neat(st[st.length - 1], 3)}` } else { if (Number.isNaN(Number(t))) throw new Oops('Type numbers, such as 8 2 3 ^ / 2 3 * +'); st.push(+t) } return [t, A(did, { at: 'start' }), A(st.map(x => neat(x, 3)).join(' '), { at: 'start' })] })
  d.table({ head: ['Symbol', 'What is done', 'Stack, top on the right'], w: [60, 120, 160], h: 27, cells: rows }); d.say('It comes to', neat(st[0], 4), true, 'val')
}

/* ---------- arrays, stacks, queues, lists ---------- */

const array: Figure['draw'] = (v, d) => {
  const list = v.s('v').split(',').map(x => x.trim()), vals = v.s('v') ? (list.length > 1 ? list : wordsOf(v.s('v'))) : [], n = vals.length || v.n('n'), w = Math.max(40, ...vals.map(x => wide(x, 15) + 16)), from = v.n('from'), base = numsOf(v.s('base'))[0], size = v.n('size')
  for (const i of upTo(n)) { d.slot(`a${i}`, i * w, 0, w, 38, vals[i] ? { given: vals[i] } : {}); d.word(String(i + from), (i + 0.5) * w, 50, { size: 12, c: 'faint' }); if (base !== undefined) d.slot(`d${i}`, i * w, 60, w, 22, { size: 12.5, answer: String(base + i * size) }) }
  d.grid(0, 0, upTo(n).map(() => w), [38]); if (base !== undefined) d.word('address', n * w + 10, 71, { at: 'start', size: 12.5, c: 'rule' })
}
const array2: Figure['draw'] = (v, d) => {
  const R = v.n('r'), C = v.n('c'), rows = rowsOf(v.s('v')).map(wordsOf), base = numsOf(v.s('base'))[0], size = v.n('size'), from = v.n('from'), [i, j] = numsOf(v.s('at')), row = v.s('order') === 'row', place = (r: number, c: number) => base + size * (row ? r * C + c : c * R + r)
  d.table({ head: upTo(C).map(c => String(c + from)), side: upTo(R).map(r => String(r + from)), corner: '', w: base !== undefined ? 58 : 44, h: 36, cells: upTo(R).map(r => upTo(C).map((c): Cell => (rows[r]?.[c] ? rows[r][c] : base !== undefined ? { answer: String(place(r, c)), ...(i === r + from && j === c + from && { fill: 'good', ans: true }) } : null))) })
  if (base !== undefined && i !== undefined && j !== undefined) { d.say(`Address of A[${i}][${j}]`, place(i - from, j - from), true, 'at'); d.says.push({ k: 'How', v: `${base} + ${size} × (${row ? `${i - from} × ${C} + ${j - from}` : `${j - from} × ${R} + ${i - from}`})`, ans: true, id: 'how' }) }
}
/** The same for a stack and a queue: what they hold after every step. */
const holds: Figure['draw'] = (v, d) => {
  const kind = v.s('kind'), cap = v.n('n'), ops = v.s('ops').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean), st = kind === 'stack', h = 28, w = 44
  if (ops.length > 16) throw new Oops('Up to 16 steps fit.')
  if (!ops.length) {
    if (st) { for (const i of upTo(cap)) d.slot(`s${i}`, 0, (cap - 1 - i) * h, 66, h); d.path([[0, 0], [0, cap * h], [66, cap * h], [66, 0]], { c: 'ink', w: 2 }); for (const i of upTo(cap - 1)) d.line([0, (i + 1) * h], [66, (i + 1) * h], { c: 'faint', w: 1 }); d.arrow([112, cap * h - h / 2], [72, cap * h - h / 2]); d.word('top', 118, cap * h - h / 2, { at: 'start', size: 13.5 }) }
    else if (kind === 'round') { const R = 84, r = 46; d.oval(0, 0, R, R, { c: 'ink', w: 2 }).oval(0, 0, r, r, { c: 'ink', w: 2 }); for (const i of upTo(cap)) { const t = (-90 + (360 * i) / cap) * (Math.PI / 180), m = t + Math.PI / cap; d.line([r * Math.cos(t), r * Math.sin(t)], [R * Math.cos(t), R * Math.sin(t)]); d.slot(`q${i}`, 65 * Math.cos(m) - 17, 65 * Math.sin(m) - 13, 34, 26); d.word(String(i), 98 * Math.cos(m), 98 * Math.sin(m), { size: 12, c: 'faint' }) } d.word('front', -8, -116, { at: 'end', size: 13.5 }).word('rear', 8, -116, { at: 'start', size: 13.5 }) }
    else { for (const i of upTo(cap)) { d.slot(`q${i}`, i * w, 0, w, 36); d.word(String(i), (i + 0.5) * w, 48, { size: 12, c: 'faint' }) } d.grid(0, 0, upTo(cap).map(() => w), [36]); d.arrow([w / 2, 86], [w / 2, 58]).word('front', w / 2, 96, { size: 13.5 }); d.arrow([(cap - 0.5) * w, 86], [(cap - 0.5) * w, 58]).word('rear', (cap - 0.5) * w, 96, { size: 13.5 }) }
    return
  }
  let list: string[] = [], front = 0
  const got: string[] = [], shots = ops.map(o => {
    const m = o.match(/^(push|enqueue|insert|add|enq|pop|dequeue|delete|remove|deq)\b[\s(]*([^\s()]*)\)?$/i); if (!m) throw new Oops(`“${o}” isn’t a step. Write push 5, pop, enqueue 7 or dequeue.`)
    const put = /^(push|enq|ins|add)/i.test(m[1]); let cap2 = o
    if (put) { if (!m[2]) throw new Oops(`What should “${o}” put in?`); if (list.length >= cap) cap2 = `${o}: full`; else list = [...list, m[2]] } else if (!list.length) cap2 = `${o}: empty`; else if (st) { got.push(list[list.length - 1]); list = list.slice(0, -1) } else { got.push(list[0]); list = list.slice(1); front++ }
    const p = new Draw(), now = list
    if (st) { for (const i of upTo(cap)) p.slot(`${o}`, 0, (cap - 1 - i) * 24, 48, 24, now[i] ? { answer: now[i], size: 14 } : { size: 14 }); p.path([[0, 0], [0, cap * 24], [48, cap * 24], [48, 0]], { c: 'ink', w: 1.8 }) } else for (const i of upTo(cap)) { const k = kind === 'round' ? (i - front + cap * 99) % cap : i; p.rect(i * 32, 0, 32, 28, { r: 0, w: 1.2 }); p.slot('', i * 32, 0, 32, 28, now[k] ? { answer: now[k], size: 14 } : { size: 14 }) }
    return { cap: cap2, d: p }
  })
  shots.forEach((s, k) => s.d.parts.forEach((p, i) => { if (p.t === 'slot') p.id = `o${k}-${i}` })); strip(d, shots, { gap: 22 }); if (got.length) d.say(st ? 'Popped, in this order' : 'Taken out, in this order', got.join(' '), true, 'got')
}
const list: Figure['draw'] = (v, d) => {
  const vals = wordsOf(v.s('v')), n = vals.length || v.n('n'), two = /double/.test(v.s('kind')), round = /round/.test(v.s('kind')), addr = wordsOf(v.s('a')), w = two ? 96 : 76, gap = 40, h = 34
  d.word('head', 0, h / 2, { at: 'start', size: 14, bold: true }); d.arrow([34, h / 2], [62, h / 2]); const x = (i: number) => 62 + i * (w + gap)
  for (const i of upTo(n)) {
    const X = x(i), a = two ? 24 : 0; d.rect(X, 0, w, h, { r: 2 }); if (two) d.line([X + 24, 0], [X + 24, h]); d.line([X + w - 24, 0], [X + w - 24, h]); d.slot(`v${i}`, X + a, 0, w - 24 - a, h, vals[i] ? { given: vals[i] } : {})
    if (addr[i]) d.word(addr[i], X + w / 2, -11, { size: 12, c: 'rule' })
    if (i < n - 1) { d.path([[X + w - 12, two ? 11 : h / 2], [x(i + 1), two ? 11 : h / 2]], { head: 'end' }); if (two) d.path([[x(i + 1) + 12, 24], [X + w, 24]], { head: 'end' }) } else if (!round) d.line([X + w - 22, h - 3], [X + w - 3, 3])
    if (two && !i && !round) d.line([X + 3, h - 3], [X + 22, 3])
  }
  if (round) { d.path([[x(n - 1) + w - 12, two ? 11 : h / 2], [x(n - 1) + w + 16, two ? 11 : h / 2], [x(n - 1) + w + 16, h + 22], [x(0) + (two ? 40 : 14), h + 22], [x(0) + (two ? 40 : 14), h]], { head: 'end' }); if (two) d.path([[x(0) + 12, 24], [x(0) - 14, 24], [x(0) - 14, h + 34], [x(n - 1) + 50, h + 34], [x(n - 1) + 50, h]], { head: 'end' }) }
}

/* ---------- hashing ---------- */

const hashing: Figure['draw'] = (v, d) => {
  const keys = wordsOf(v.s('v')).length ? need(v.s('v'), 'the keys', 1, 40) : [], m = v.n('m'), how = v.s('how') as 'linear' | 'quad' | 'double' | 'chain', f = v.s('h'), g = v.s('h2'), read = (s: string, k: number) => { const e = s.replace(/\bmod\b/gi, '%').replace(/(\d)\s*(k)/gi, '$1*$2').replace(/k/gi, `(${k})`).replace(/m\b/gi, String(m)); if (!/^[\d\s+\-*/%()]+$/.test(e)) throw new Oops('Write the function with k, as in k mod 7 or (3k + 1) mod 7.'); return calc(e) }
  const r = T.hash(keys, m, how, k => read(f, k), k => read(g, k)), tall = 27
  if (how === 'chain') for (const i of upTo(m)) { const y = i * tall; d.word(String(i), -8, y + tall / 2, { at: 'end', size: 12.5, c: 'rule' }); d.rect(0, y, 34, tall, { r: 0 }); let x = 34; const c = r.chains[i]; d.dot(17, y + tall / 2, { ans: !!c.length }); (c.length ? c : ['']).forEach((k, j) => { if (!k) return void d.slot(`h${i}-0`, 48, y + 2, 60, tall - 4); d.arrow([j ? x - 8 : 17, y + tall / 2], [x + 18, y + tall / 2], { ans: true }); const w = Math.max(40, wide(k, 14) + 26); d.rect(x + 18, y + 3, w, tall - 6, { r: 2, ans: true }); d.slot(`h${i}-${j}`, x + 18, y + 3, w - 12, tall - 6, { answer: k, size: 14 }); x += 18 + w }) }
  else { for (const i of upTo(m)) { d.word(String(i), -8, (i + 0.5) * tall, { at: 'end', size: 12.5, c: 'rule' }); d.slot(`h${i}`, 0, i * tall, 84, tall, keys.length ? { answer: r.slots[i] ?? '' } : {}) } d.grid(0, 0, [84], upTo(m).map(() => tall)) }
  if (!keys.length) return
  const x = how === 'chain' ? d.box.w + 24 : 134; d.table({ x, y: 0, id: 't', head: ['Key', 'h(k)', ...(how === 'double' ? [sub('h', 2)] : []), how === 'chain' ? 'Place in chain' : 'Slots tried'], w: 48, h: tall, size: 14, cells: keys.map((k): Cell[] => { const a = r.tries.get(String(k))!; return [String(k), A(((read(f, k) % m) + m) % m), ...(how === 'double' ? [A(read(g, k))] : []), A(how === 'chain' ? r.chains[a[0]].indexOf(String(k)) + 1 : a.length ? a.join(', ') : 'no place found')] }) })
  const tries = keys.map(k => (how === 'chain' ? r.chains[r.tries.get(String(k))![0]].indexOf(String(k)) + 1 : r.tries.get(String(k))!.length)); d.say('Load factor', neat((keys.length - r.failed.length) / m, 3), true, 'load'); d.say('Average tries to find a key', neat(sum(tries) / keys.length, 3), true, 'avg'); if (how !== 'chain') d.say('Collisions', sum(tries) - keys.length, true, 'coll')
}
/** Arithmetic only: numbers, + - * / % and brackets, with / as in C. */
export function calc(e: string): number { const t = e.match(/\d+|[-+*/%()]/g) ?? []; let i = 0; const atom = (): number => { const x = t[i++]; if (x === '(') { const r = add(); i++; return r } if (x === '-') return -atom(); return Number(x) }, mul = (): number => { let a = atom(); while (/^[*/%]$/.test(t[i] ?? '')) { const o = t[i++], b = atom(); a = o === '*' ? a * b : o === '/' ? Math.trunc(a / b) : a % b } return a }, add = (): number => { let a = mul(); while (/^[-+]$/.test(t[i] ?? '')) { const o = t[i++], b = mul(); a = o === '+' ? a + b : a - b } return a }; const r = add(); if (!Number.isFinite(r)) throw new Oops('That can’t be worked out.'); return r }

/* ---------- memory ---------- */

const memory: Figure['draw'] = (v, d) => {
  const vars = rowsOf(v.s('v').replace(/,(?![^{]*\})/g, '\n')).map(l => { const m = l.match(/^(\*?\w+(?:\[\d*\])?)\s*(?:(?:=\s*)?&\s*(\w+)|(?:->|→)\s*(\w+)|=\s*\{([^}]*)\}|=\s*(.+))?$/); if (!m) throw new Oops(`“${l}” isn’t clear. Write a = 5, or p = &a.`); return { name: m[1].replace('*', '').replace(/\[\d*\]/, ''), to: m[2] ?? m[3], vals: m[4] !== undefined ? wordsOf(m[4]) : [m[5] ?? ''] } })
  const at = new Map<string, number>(), base = numsOf(v.s('base'))[0] ?? 1000, size = v.n('size'), h = 44, W = 86
  let n = 0; const addr = vars.map(x => { at.set(x.name, n); const a = base + n * size; n += x.vals.length; return a })
  let k = 0
  vars.forEach((x, i) => { x.vals.forEach((s, j) => { const y = k * h; d.rect(60, y, W, 32, { r: 2 }); const to = x.to !== undefined ? at.get(x.to) : undefined; if (x.to && to === undefined) throw new Oops(`${x.name} points to ${x.to}, which isn’t there.`); d.slot(`m${k}`, 60, y, W, 32, to !== undefined ? { answer: String(base + to * size) } : s ? { given: s } : {}); d.word(x.vals.length > 1 ? `${x.name}[${j}]` : x.name, 50, y + 16, { at: 'end', bold: true, size: 14.5 }); d.word(String(addr[i] + j * size), 60 + W + 8, y + 16, { at: 'start', size: 12, c: 'faint' }); if (to !== undefined) { const X = 60 + W + 50 + (i % 4) * 16; d.path([[60 + W + 40, y + 16], [X, y + 16], [X, to * h + 16 + (to * h > y ? -7 : 7)], [60 + W + 40, to * h + 16 + (to * h > y ? -7 : 7)]], { head: 'end', c: 'key' }) } k++ }) })
}
const stackFrames: Figure['draw'] = (v, d) => {
  const calls = v.s('v').split(/\n|;|,(?![^(]*\))/).map(x => x.trim()).filter(Boolean), W = 190, rows = v.n('n'), h = 24 + rows * 26
  ;[...calls].reverse().forEach((c, i) => { const y = i * (h + 8); d.rect(0, y, W, h, { fill: i ? undefined : 'tint' }); d.word(c, 10, y + 13, { at: 'start', bold: true, size: 14 }); for (const r of upTo(rows)) d.slot(`f${calls.length - 1 - i}-${r}`, 8, y + 24 + r * 26, W - 16, 22, { at: 'start', line: true }) })
  d.arrow([W + 54, 12], [W + 8, 12]); d.word('running now', W + 60, 12, { at: 'start', size: 13.5 }); const H = calls.length * (h + 8) - 8; d.arrow([-22, H], [-22, 4], { c: 'faint' }); d.word('calls', -34, H / 2, { size: 12.5, turn: -90, c: 'rule' })
}
const layout: Figure['draw'] = (v, d) => {
  const list: [string, string, number][] = [['Stack', 'local variables, return addresses', 56], ['', '', 62], ['Heap', 'malloc and friends', 50], ['Uninitialised data', 'globals and statics that begin at 0', 38], ['Initialised data', 'globals and statics given a value', 38], ['Text', 'the program itself', 42]], hide = v.b('hide')
  let y = 0
  list.forEach(([s, what, h], i) => { d.rect(0, y, 190, h, { r: 0, fill: i === 1 ? undefined : i % 2 ? 'wash1' : 'tint' }); if (s) { d.slot(`l${i}`, 0, y, 190, h, hide ? { answer: s, bold: true } : { given: s, bold: true }); d.word(what, 204, y + h / 2, { at: 'start', size: 13, c: hide ? 'answer' : 'rule', ans: hide }) } y += h })
  d.arrow([95, 58], [95, 80], { c: 'key', w: 2 }).arrow([95, 116], [95, 94], { c: 'key', w: 2 }); d.word('high address', -10, 8, { at: 'end', size: 12.5, c: 'rule' }).word('low address', -10, y - 8, { at: 'end', size: 12.5, c: 'rule' })
}
const SIZES: Record<string, number> = { char: 1, bool: 1, short: 2, int: 4, float: 4, unsigned: 4, long: 8, double: 8, 'long long': 8, '*': 8 }
const struct: Figure['draw'] = (v, d) => {
  const list = v.s('v').split(/[;,\n]+/).map(x => x.trim()).filter(Boolean).map(s => { const m = s.match(/^(?:unsigned\s+)?(long long|\w+)\s*(\*?)\s*(\w+)\s*(?:\[(\d+)\])?$/), size = m && SIZES[m[2] || m[1]]; if (!m || !size) throw new Oops(`“${s}” isn’t clear. Write char c; int i; double d.`); return { name: m[3], size: m[2] ? v.n('ptr') : size, n: +(m[4] ?? 1) } }), pack = v.b('pack')
  let at = 0; const row: { s: string; pad: boolean }[] = [], offs: string[] = [], worst = pack ? 1 : Math.max(...list.map(x => x.size))
  for (const m of list) { while (!pack && at % m.size) { row.push({ s: '', pad: true }); at++ } offs.push(`${m.name} at ${at}`); for (const _ of upTo(m.size * m.n)) { void _; row.push({ s: m.name, pad: false }); at++ } }
  while (at % worst) { row.push({ s: '', pad: true }); at++ }
  if (at > 96) throw new Oops('Up to 96 bytes fit.')
  const per = 8, w = 46, h = 30; row.forEach((b, i) => { const x = (i % per) * w, y = Math.floor(i / per) * (h + 16); d.rect(x, y, w, h, { r: 0, w: 1.2 }); if (b.pad) d.rect(x, y, w, h, { r: 0, w: 0, fill: 'tint', ans: true }).line([x + 8, y + h - 7], [x + w - 8, y + 7], { c: 'faint', w: 1, ans: true }); else d.rect(x, y, w, h, { r: 0, w: 0, fill: `wash${list.findIndex(m => m.name === b.s)}`, ans: true }); d.slot(`b${i}`, x, y, w, h, { answer: b.pad ? '' : b.s, size: 14 }); d.word(String(i), x + 3, y + h + 7, { at: 'start', size: 10.5, c: 'faint' }) })
  d.say('Size', `${at} bytes`, true, 'size'); d.say('Of these, padding', row.filter(b => b.pad).length, true, 'pad'); d.says.push({ k: 'Offsets', v: offs.join(', '), ans: true, id: 'off' })
}
/** Every call of a function that calls itself, with what each gives back. */
const calls: Figure['draw'] = (v, d) => {
  const next = v.s('next').split(',').map(x => x.trim()).filter(Boolean), stop = v.s('stop'), n0 = numsOf(v.s('n'))[0] ?? 5, how = v.s('how'), run = (e: string, n: number) => calc(e.replace(/(\d)\s*n/g, '$1*n').replace(/n/g, `(${n})`)), end = stop.match(/^n\s*(<=|<|==|=|≤)\s*(-?\d+)$/)
  if (!end) throw new Oops('Write when it stops as in n <= 1.')
  for (const e of next) if (!/^[\dn\s+\-*/%()]+$/.test(e)) throw new Oops(`“${e}” isn’t clear. Write the calls as in n-1, n-2.`)
  const done = (n: number) => (/^<=|≤/.test(end[1]) ? n <= +end[2] : end[1] === '<' ? n < +end[2] : n === +end[2]); let made = 0, seen = new Set<number>()
  const go = (n: number, deep: number): { t: Twig; val: number } => { if (++made > 120 || deep > 40) throw new Oops('That makes more calls than fit. Begin with a smaller n.'); seen.add(n); if (done(n)) { const b = v.s('base'), val = /n/.test(b) ? run(b, n) : numsOf(b)[0] ?? 1; return { t: { s: String(n), under: v.b('vals') ? `= ${val}` : undefined, fill: 'tint' }, val } } const k = next.map(e => go(run(e, n), deep + 1)), all = k.map(x => x.val), val = how === '+' ? sum(all) : how === '+1' ? sum(all) + 1 : how === '+n' ? sum(all) + n : how === '*n' ? sum(all) * n : how === 'max' ? Math.max(...all) + 1 : all.reduce((a, b) => a * b, 1); return { t: { s: String(n), kids: k.map(x => x.t), under: v.b('vals') ? `= ${val}` : undefined }, val } }
  const r = go(n0, 0), t = trunk(d, r.t, { r: 15, tall: v.b('vals') ? 62 : 50, gap: made > 40 ? 5 : 12 }), deep = Math.round((t.h - 30) / (v.b('vals') ? 62 : 50))
  d.say('Calls in all', made, true, 'calls'); d.say('Deepest at once on the stack', deep + 1, true, 'deep'); d.say(`f(${n0}) =`, r.val, true, 'val'); if (seen.size < made) d.say('Different calls, if answers are kept', seen.size, true, 'diff'); seen = new Set()
}

/* ---------- graphs ---------- */

const FAMILIES = [['own', 'From its edges'], ['K', 'Complete'], ['C', 'Cycle'], ['P', 'Path'], ['S', 'Star'], ['W', 'Wheel'], ['KK', 'Complete bipartite'], ['Q', 'Cube'], ['G', 'Grid'], ['X', 'Petersen']] as const
/** A graph as typed or by its name, with places for its nodes. */
export function graphIn(v: V, o: { to?: boolean } = {}): { g: G; at: XY[]; weights: boolean } {
  const kind = v.get('kind') === undefined ? 'own' : v.s('kind')
  if (kind === 'own') { const e = edgesOf(v.s('e'), o.to), to = o.to || e.edges.some(x => x.to), g = graphOf(e.nodes, e.edges, to), at = v.s('lay') === 'ring' ? ring(g.n, Math.max(70, g.n * 17)) : spring(g.n, g.edges.map(x => [x.a, x.b])); return { g, at, weights: e.edges.some(x => x.w !== undefined) } }
  const n = v.n(kind === 'Q' ? 'q' : 'n'), m = v.n('m'), f = family(kind, n, m); if (f.names.length > 16) throw new Oops('Up to 16 nodes fit.')
  const g = graphOf(f.names, f.edges.map(([a, b]) => ({ a: f.names[a], b: f.names[b], to: false })), false), N = g.n, R = Math.max(70, N * 15)
  const at: XY[] = kind === 'P' ? upTo(N).map(i => [i * 74, 0]) : kind === 'S' || kind === 'W' ? [[0, 0], ...ring(N - 1, R)] : kind === 'KK' ? upTo(N).map(i => (i < n ? [i * 74 - ((n - 1) * 74) / 2, 0] : [(i - n) * 74 - ((m - 1) * 74) / 2, 130])) : kind === 'G' ? upTo(N).map(i => [(i % m) * 74, Math.floor(i / m) * 66]) : kind === 'X' ? [...ring(5, 110), ...ring(5, 56)] : kind === 'Q' ? upTo(N).map(i => { const b = (k: number) => (i >> k) & 1; return [b(0) * 96 + b(2) * 48 + b(3) * 220, -b(1) * 96 - b(2) * 44 + b(3) * 10] }) : ring(N, R)
  return { g, at, weights: false }
}
export const wiresOf = (g: G, weights: boolean, look: (e: number) => Partial<Wire> = () => ({})): Wire[] => g.edges.map((e, i) => ({ a: e.a, b: e.b, to: g.to, ...(weights && { s: neat(e.w, 3) }), ...look(i) }))
export const GRAPH = (e: string) => [long('e', 'Edges', e, 'As in A-B, or A-B 4 with weights, or A->B with a direction')]
const graph: Figure['draw'] = (v, d) => {
  const { g, at, weights } = graphIn(v), keys = g.names, w = 34; net(d, { at, names: g.names, keys, where: v.at }, wiresOf(g, weights)); const b = d.box, x = b.x + b.w + 34, m = new Map(g.edges.flatMap(e => [[`${e.a},${e.b}`, neat(e.w, 3)], ...(g.to ? [] : [[`${e.b},${e.a}`, neat(e.w, 3)]])] as [string, string][]))
  if (v.b('mat')) d.table({ x, y: b.y, id: 'm', head: g.names, side: g.names, corner: '', w, h: 27, size: 14, cells: upTo(g.n).map(i => upTo(g.n).map((j): Cell => ({ answer: m.get(`${i},${j}`) ?? (weights && i !== j ? '∞' : '0'), cycle: weights ? undefined : ['1', '0'] }))) })
  if (v.b('list')) { const y = Math.max(b.y + b.h, d.box.y + d.box.h) + 24; g.names.forEach((s, i) => { d.rect(b.x, y + i * 28, 36, 26, { r: 2, fill: 'tint' }); d.word(s, b.x + 18, y + i * 28 + 13, { size: 14, bold: true }); d.arrow([b.x + 36, y + i * 28 + 13], [b.x + 58, y + i * 28 + 13]); d.slot(`l${i}`, b.x + 62, y + i * 28 + 2, 220, 22, { at: 'start', answer: g.next[i].map(e => g.names[e.to] + (weights ? ` (${neat(e.w, 3)})` : '')).join(' → ') || '–', line: true }) }) }
  const deg = degrees(g); d.say('Nodes', g.n, false); d.say('Edges', g.edges.length, true, 'e'); d.say('Degrees, largest first', [...deg].sort((a, c) => c - a).join(', '), true, 'deg'); d.say('Pieces', parts(g).length, true, 'parts')
}
const walk: Figure['draw'] = (v, d) => {
  const { g, at, weights } = graphIn(v), s = Math.max(0, g.names.findIndex(x => x.toUpperCase() === v.s('from').toUpperCase())), deep = v.s('how') === 'dfs', D = deep ? dfs(g, s) : null, B = deep ? null : bfs(g, s), used = (e: number) => (D ? D.kind.get(e) === 'tree' : B!.tree.has(e)), order = D ? D.order : B!.order
  net(d, { at, names: g.names, keys: g.names, where: v.at, start: undefined, c: i => (i === s ? 'key' : undefined), under: i => (D ? `${D.start[i]}/${D.end[i]}` : B!.far[i] === Infinity ? undefined : String(B!.far[i])) }, wiresOf(g, weights)); const P = new Draw(); net(P, { at: at.map((p, i) => v.at[g.names[i]] ?? p), names: g.names, ans: true }, wiresOf(g, false, e => (used(e) ? { c: 'answer', w: 3.4 } : { c: 'hair' })).filter((_, i) => used(i))); d.parts.unshift(...P.parts.filter(p => p.t === 'path'))
  d.say('Order of visiting', order.map(i => g.names[i]).join(' '), true, 'order'); d.say(deep ? 'Under each node' : 'Under each node', deep ? 'when it was found / when it was finished' : 'its distance from the start', false)
  if (D) { const by = (k: string) => [...D.kind].filter(([, x]) => x === k).map(([e]) => `${g.names[g.edges[e].a]}${g.names[g.edges[e].b]}`).join(', '); d.say('Back edges', by('back') || 'none', true, 'back'); if (g.to) { d.say('Forward edges', by('forward') || 'none', true, 'fwd'); d.say('Cross edges', by('cross') || 'none', true, 'cross') } d.say('A cycle', by('back') ? 'yes' : 'no', true, 'cyc') } else d.say('Tree edges', [...B!.tree].map(e => `${g.names[g.edges[e].a]}${g.names[g.edges[e].b]}`).join(', '), true, 'tree')
}

const DEL = [text('del', 'Then take out', ''), pick('by', 'In its place comes', 'next', [['next', 'the next key'], ['last', 'the one before']], v => !!v.s('del'))]
export const DATA: Figure[] = [
  { id: 'tree', name: 'Binary tree', in: 'ds', also: ['blank'], words: 'nodes levels complete full perfect height leaves traversal inorder preorder postorder', answers: true, asks: [num('n', 'Levels', 4, 1, 6, v => !v.s('v')), text('v', 'Values', '', 'By levels, with _ for none: 1 2 3 _ 5'), tick('nums', 'Number the nodes', false, v => !v.s('v'))], draw: tree },
  { id: 'bst', name: 'Binary search tree', in: 'ds', words: 'bst insertion deletion successor predecessor search comparisons', answers: true, asks: [text('v', 'Keys, in order', '50, 30, 70, 20, 40, 60, 80'), ...DEL, tick('steps', 'Every step', false), tick('hide', 'Hide the keys until asked', false, v => !v.b('steps'))], draw: bst },
  { id: 'avl', name: 'AVL tree', in: 'ds', words: 'balance factor rotation ll rr lr rl balanced', answers: true, asks: [text('v', 'Keys, in order', '30, 10, 20, 40, 50, 45'), ...DEL, pick('show', 'Show', 'turns', [['turns', 'Where it turns'], ['all', 'Every step'], ['end', 'Only the end']]), tick('hide', 'Hide it until I ask', true)], draw: avlTree },
  { id: 'turns', name: 'AVL rotations', in: 'ds', words: 'll rr lr rl case single double rotation subtrees', answers: true, asks: [pick('kind', 'Case', 'LR', [['LL', 'LL'], ['RR', 'RR'], ['LR', 'LR'], ['RL', 'RL']])], draw: turning },
  { id: 'heap', name: 'Heap, tree and array', in: 'ds', words: 'max heap min heap build heapify insert delete priority queue', answers: true, asks: [text('v', 'Values', '4, 1, 3, 2, 16, 9, 10, 14, 8, 7'), pick('kind', 'Kind', 'max', [['max', 'Max-heap'], ['min', 'Min-heap']]), pick('how', 'Made by', 'build', [['build', 'building it at once'], ['insert', 'one value after another']]), num('out', 'Then take out', 0, 0, 10), tick('steps', 'Every step', false), pick('from', 'First index', '1', [['1', '1'], ['0', '0']])], draw: heapFig },
  { id: 'orders', name: 'Tree from two traversals', in: 'ds', words: 'inorder preorder postorder level order construct reconstruct', answers: true, asks: [text('mid', 'Inorder', 'D B E A F C'), pick('kind', 'And its', 'pre', [['pre', 'preorder'], ['post', 'postorder'], ['level', 'level order']]), at1st(text('o', 'Which is', 'A B D E C F'), v => ({ post: 'D E B F C A', level: 'A B C D E F' })[v.s('kind')])], draw: twoOrders },
  { id: 'exptree', name: 'Expression tree', in: 'ds', also: ['cd'], words: 'infix prefix postfix polish syntax tree operators registers', answers: true, asks: [at1st(text('e', 'Expression', '(a + b) * c - d / e'), v => ({ pre: '- * + a b c / d e', post: 'a b + c * d e / -' })[v.s('as')]), pick('as', 'Written in', 'in', [['in', 'infix'], ['pre', 'prefix'], ['post', 'postfix']])], draw: exprTree },
  { id: 'postfix', name: 'Postfix with a stack', in: 'ds', words: 'infix to postfix conversion evaluation operator precedence', answers: true, asks: [pick('do', 'Do', 'to', [['to', 'Turn infix into postfix'], ['run', 'Work out postfix']]), at1st(text('e', 'Expression', 'a + b * (c - d) ^ e', 'To work one out: 8 2 3 ^ / 2 3 * + 5 1 * -'), v => (v.s('do') === 'run' ? '8 2 3 ^ / 2 3 * + 5 1 * -' : undefined))], draw: byStack },
  { id: 'gentree', name: 'Any tree, from brackets', in: 'ds', also: ['algo'], words: 'general tree n-ary left child right sibling', answers: true, asks: [text('v', 'Tree', 'A(B(E, F), C, D(G(H), I))'), tick('bin', 'And as a binary tree', false)], draw: anyTree },
  { id: 'array', name: 'Array', in: 'ds', also: ['blank'], words: 'index address one dimensional', answers: true, asks: [text('v', 'Values', ''), num('n', 'Cells', 10, 1, 24, v => !v.s('v')), num('from', 'First index', 0, 0, 1), text('base', 'First address', ''), num('size', 'Bytes in each', 4, 1, 64, v => !!v.s('base'))], draw: array },
  { id: 'array2', name: 'Two-dimensional array', in: 'ds', also: ['blank'], words: 'matrix row major column major address calculation', answers: true, asks: [num('r', 'Rows', 4, 1, 12), num('c', 'Columns', 5, 1, 12), long('v', 'Values', '', 'A row to a line'), text('base', 'First address', '1000'), num('size', 'Bytes in each', 4, 1, 64), pick('order', 'Kept by', 'row', [['row', 'rows'], ['col', 'columns']]), num('from', 'First index', 0, 0, 1), text('at', 'Where is', '2, 3')], draw: array2 },
  { id: 'stack', name: 'Stack and queue', in: 'ds', also: ['blank'], words: 'push pop enqueue dequeue circular queue lifo fifo top front rear', answers: true, asks: [pick('kind', 'Kind', 'stack', [['stack', 'Stack'], ['queue', 'Queue'], ['round', 'Circular queue']]), num('n', 'Places', 5, 2, 12), long('ops', 'Steps', '', 'As in push 5, push 7, pop')], draw: holds },
  { id: 'list', name: 'Linked list', in: 'ds', also: ['blank'], words: 'singly doubly circular node pointer null', asks: [pick('kind', 'Kind', 'single', [['single', 'Single'], ['double', 'Double'], ['round', 'Circular'], ['double round', 'Double and circular']]), text('v', 'Values', ''), num('n', 'Nodes', 4, 1, 9, v => !v.s('v')), text('a', 'Addresses', '')], draw: list },
  { id: 'hash', name: 'Hash table', in: 'ds', also: ['algo'], words: 'chaining open addressing linear probing quadratic probing double hashing collision load factor', answers: true, asks: [text('v', 'Keys, in order', '43, 36, 92, 87, 11, 4, 71, 13, 14'), num('m', 'Slots', 10, 2, 23), text('h', 'h(k)', 'k mod 10'), pick('how', 'Collisions', 'linear', [['linear', 'Linear probing'], ['quad', 'Quadratic probing'], ['double', 'Double hashing'], ['chain', 'Chaining']]), text('h2', 'Second function', '1 + (k mod 7)', undefined, v => v.s('how') === 'double')], draw: hashing },
  { id: 'graph', name: 'Graph', in: 'ds', also: ['algo', 'maths'], words: 'adjacency matrix adjacency list vertices directed weighted degree topology network', answers: true, asks: [pick('kind', 'Kind', 'own', FAMILIES), long('e', 'Edges', 'A-B 4, A-C 2, B-C 1, B-D 5, C-D 8, C-E 10, D-E 2', 'As in A-B, or A-B 4 with weights, or A->B with a direction', v => v.s('kind') === 'own'), num('n', 'Nodes', 5, 2, 12, v => !/own|X|Q/.test(v.s('kind'))), num('q', 'Directions', 3, 1, 4, v => v.s('kind') === 'Q'), num('m', 'On the other side', 3, 1, 8, v => /KK|G/.test(v.s('kind'))), pick('lay', 'Stand', 'auto', [['auto', 'as they fall'], ['ring', 'in a ring']], v => v.s('kind') === 'own'), tick('mat', 'Adjacency matrix', true), tick('list', 'Adjacency list', false)], draw: graph },
  { id: 'walk', name: 'BFS and DFS', in: 'algo', also: ['ds'], words: 'breadth first depth first search traversal discovery finish time tree edge back edge cross edge', answers: true, asks: [pick('how', 'Go', 'dfs', [['bfs', 'Breadth first'], ['dfs', 'Depth first']]), ...GRAPH('A-B, A-C, B-D, B-E, C-F, E-F, D-G, E-G'), text('from', 'From', 'A')], draw: walk },
  { id: 'calls', name: 'Tree of recursive calls', in: 'ds', also: ['algo'], words: 'recursion fibonacci tower of hanoi activation number of calls trace stack depth', answers: true, asks: [text('n', 'Begin with n =', '5'), text('next', 'It calls itself with', 'n-1, n-2', 'As in n-1, n-2 or n/2'), text('stop', 'It stops when', 'n <= 1'), text('base', 'And gives back', 'n'), pick('how', 'Otherwise it gives', '+', [['+', 'the sum'], ['+1', 'the sum + 1'], ['+n', 'the sum + n'], ['*n', 'the sum × n'], ['*', 'the product'], ['max', 'the largest + 1']]), tick('vals', 'Show what each gives', true)], draw: calls },
  { id: 'memory', name: 'Variables and pointers in memory', in: 'ds', words: 'c pointer address dereference int char array memory trace', answers: true, asks: [long('v', 'Variables', 'a = 5\nb = 7\np = &a\nq = &p\nr = {1, 2, 3}'), text('base', 'First address', '1000'), num('size', 'Bytes in each', 4, 1, 16)], draw: memory },
  { id: 'frames', name: 'Call stack', in: 'ds', also: ['cd'], words: 'activation record stack frame function call by value reference parameter passing recursion local variables', asks: [long('v', 'Calls', 'main()\nfact(3)\nfact(2)\nfact(1)'), num('n', 'Lines in each', 2, 1, 6)], draw: stackFrames },
  { id: 'layout', name: 'Memory of a running program', in: 'ds', also: ['os'], words: 'text data bss heap stack segment process address space', answers: true, asks: [tick('hide', 'Hide the names until asked', false)], draw: layout },
  { id: 'struct', name: 'Structure and its padding', in: 'ds', words: 'c struct alignment sizeof offset bytes', answers: true, asks: [text('v', 'Members', 'char c; int i; char d; double x; short s'), num('ptr', 'Bytes in a pointer', 8, 2, 8), tick('pack', 'Packed, with no padding', false)], draw: struct },
]
