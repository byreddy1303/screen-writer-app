import { A, type Cell, Draw, Oops, sub, wide, type XY } from './scene'
import type { Figure } from './catalogue'
import { at1st, long, neat, need, num, numsOf, pick, rowsOf, sum, text, tick, upTo, V, wordsOf } from './read'
import { axes, levels, net, trunk, type Twig, type Wire } from './plot'
import { GRAPH, graphIn, spare, strip, wiresOf } from './data'
import { bellman, dijkstra, dfs, floyd, kruskal, prim, strong, topo, trees, weak, matching, colouring, euler, hamilton, type G } from './work/graphs'
import { chain, edit, inversions, knapsack, lcs, recurrence, solve, sorted } from './work/algos'
import { formula, grows } from './work/expr'
import { bestTree, fewest, GROW, joining, type Joined, loopsIn, pace, rising, rod, run, stretch, subsets, waysToPay } from './work/small'
import { huffman, type Huff } from './work/trees'

/* ---------- recurrences and growth ---------- */

const recTree: Figure['draw'] = (v, d) => {
  const r = recurrence(v.s('r')), s = solve(r), kids = r.parts.flatMap(p => upTo(r.root ? 9 : Math.max(1, Math.min(Math.floor(p.a), 9))).map(() => p)), part = r.parts.some(p => !Number.isInteger(p.a)), equal = r.parts.length === 1 && r.parts[0].kind === '/' && !part, a = r.parts[0].a, b = r.parts[0].by
  const round = (n: string) => (/[-/]/.test(n.replace(/\{.*?\}/g, '')) ? `(${n})` : n), cost = (n: string) => (r.fs === '1' ? '1' : r.fs.replace(/n\s*\^\s*0\.5/g, 'R').replace(/(log|lg|ln)(_?2)?\s*n/g, (_, l: string) => `${l} L`).replace(/n(?!\s*\^)/g, 'N').replace(/n/g, n.length > 1 ? `(${n})` : n).replace('R', `√${round(n)}`).replace('L', round(n)).replace('N', /log|lg|ln|√/.test(r.fs) ? round(n) : n).replace(/\^\s*2\b/g, '²').replace(/\^\s*3\b/g, '³').replace(/^\((\d*n(?:\/\d+)?|n-\d+)\)$/, '$1'))
  const at = (f: number, k: number) => { if (r.parts[0].kind === '√') { const q = Math.round(1 / f); return q === 1 ? 'n' : q === 2 ? '√n' : `n^{1/${q}}` } const x = Math.round(f * 1e9) / 1e9; if (k) return `n-${k}`; const q = 1 / x; for (let p = 1; p < 100; p++) if (Math.abs(p * q - Math.round(p * q)) < 1e-6) return `${p === 1 ? '' : p}n${Math.round(p * q) === 1 ? '' : `/${Math.round(p * q)}`}`; return `n/${neat(q)}` }
  // The first levels in full, or only their ends where there are too many.
  const grow = (f: number, k: number, deep: number): Twig => { const many = kids.length > (deep ? 3 : 4), list = many ? [kids[0], null, kids[kids.length - 1]] : kids; return { s: cost(at(f, k)), box: true, hide: deep > 0 || undefined, kids: deep < 2 && !(many && deep) ? list.map((p): Twig => (p ? grow(p.kind === '-' ? f : f / p.by, p.kind === '-' ? k + p.by : k, deep + 1) : { s: '…' })) : [{ s: '⋮', id: `z${f}${k}${Math.random()}` }] } }
  let n = 0; const root = grow(1, 0, 0), fix = (t: Twig) => { if (t.s === '⋮') t.id = `more${n++}`; t.kids?.forEach(q => q && fix(q)) }; fix(root)
  const t = trunk(d, root, { r: 15, tall: 58, gap: 7, size: 13.5 }), dots = [...t.at].filter(([q]) => q.s === '⋮' || q.s === '…')
  for (const [q, [x, y]] of dots) { const near2 = (p: XY) => Math.hypot(p[0] - x, p[1] - y) < 1; d.parts = d.parts.filter(p => !((p.t === 'oval' || p.t === 'slot') && near2(p.t === 'oval' ? [p.x, p.y] : [p.x + p.w / 2, p.y + p.h / 2]))); d.word(q.s === '⋮' ? '⋮' : '…', x, y - 4, { c: 'faint', size: 16 }) }
  if (equal) {
    const { k, p } = r.f, pw = (x: string, e: number) => (e === 0 ? '1' : e === 1 ? x : e === 0.5 ? `√${x.length > 1 ? `(${x})` : x}` : `${x.length > 1 ? `(${x})` : x}^{${neat(e, 3)}}`), log = (x: string) => (p === -1 ? `${k ? '' : '1'}/log ${x}` : p ? ` log${p === 1 ? '' : `^{${p}}`} ${x}` : ''), ratio = a / b ** k, sa = (i: number) => String(a ** i), L = [0, 1, 2]
    const work = (i: string, x: string) => (k === 0 && !p ? '1' : `${k ? pw(i === '0' ? 'n' : x, k) : ''}${log(i === '0' ? 'n' : `(${x})`)}`.trim()), bk = b ** k, whole = Number.isInteger(bk), nk = k === 0 ? '' : k === 1 ? 'n' : k === 0.5 ? '√n' : `n^{${neat(k, 2)}}`, level = (i: number | 'i') => { const same = Math.abs(ratio - 1) < 1e-9, of = i === 0 ? 'n' : `(n/${i === 'i' ? `${b}^{i}` : b ** i})`, tail = p === -1 ? `${nk || '1'}/log ${of}` : `${nk}${p ? `${nk ? ' ' : ''}log${p === 1 ? '' : `^{${p}}`} ${of}` : ''}`; if (!i || same) return tail || '1'; const q = Number.isInteger(ratio) ? (i === 'i' ? `${ratio}^{i}` : String(ratio ** i)) : whole ? (i === 'i' || i > 1 ? `(${a}/${neat(bk)})^{${i}}` : `(${a}/${neat(bk)})`) : i === 'i' ? `${neat(ratio, 3)}^{i}` : neat(ratio ** i, 3); return `${q} ${tail}`.trim() }
    const last = `n^{${a === 1 ? 0 : `log_${b} ${a}`}}`.replace('log_', 'log'), exact = Math.log(a) / Math.log(b), crit = Math.abs(exact * 12 - Math.round(exact * 12)) < 1e-9 ? neat(exact, 3) : null
    d.table({ x: t.w + 36, y: 0, id: 'l', head: ['Level', 'Nodes', 'Size of each', 'Work in each', 'Work of the level'], w: 56, h: 30, size: 14, cells: [...L.map((i): Cell[] => [String(i), A(sa(i)), A(i ? `n/${b ** i}` : 'n'), A(work(String(i), `n/${b ** i}`)), A(level(i))]), ['i', A(a === 1 ? '1' : `${a}^{i}`), A(`n/${b}^{i}`), A(k === 0 && !p ? '1' : p ? '' : k === 0.5 ? `√(n/${b}^{i})` : k === 1 ? `n/${b}^{i}` : `(n/${b}^{i})${k === 2 ? '²' : k === 3 ? '³' : ` to the ${neat(k, 2)}`}`), A(level('i'))], [{ answer: `log_{${b}} n` }, A(a === 1 ? '1' : crit === '1' ? 'n' : crit ? `n^{${crit}}` : last), A('1'), A('a constant'), A(a === 1 ? 'a constant' : crit === '1' ? 'n' : crit ? `n^{${crit}}` : last)]] })
    d.say(`n^{log${[...String(b)].map(c => '₀₁₂₃₄₅₆₇₈₉'[+c] ?? c).join('')} ${a}} =`, a === 1 ? 'n^{0} = 1' : crit ? `n^{${crit}}` : `n^{${neat(s.crit, 3)}}`, true, 'crit')
  }
  if (s.as) d.say(r.root ? 'With m = log n and U = T(n)/n' : 'With m = log n', s.as, true, 'as'); if (part) d.tell(`There can’t be ${neat(a, 3)} parts, so the tree is only an idea of it. The sum is right all the same.`)
  d.say('What decides', { leaves: 'the leaves: their work outgrows the rest', all: 'every level does about the same', root: 'the root: the work shrinks on the way down', last: 'the last levels, by far' }[s.who], true, 'who'); d.say('T(n) =', `Θ(${s.is})`, true, 'is')
  if (r.parts.length > 1 && r.parts.every(p => p.kind === '/')) d.say('Levels', `from log_{${neat(Math.max(...r.parts.map(p => p.by)), 3)}} n to log_{${neat(Math.min(...r.parts.map(p => p.by)), 3)}} n`, true, 'lv')
}
const CURVES: [string, (n: number) => number, number][] = [['1', () => 1, 0], ['log n', n => Math.log2(n), 5], ['√n', n => Math.sqrt(n), 1], ['n', n => n, 2], ['n log n', n => n * Math.log2(n), 3], ['n²', n => n * n, 4], ['2ⁿ', n => 2 ** n, 6]]
const growth: Figure['draw'] = (v, d) => {
  const list = v.s('f').split(/,(?![^(]*\))/).map(x => x.trim()).filter(Boolean)
  if (!list.length) { const s = axes(d, { w: 380, h: 270, x0: 0, x1: 10, y0: 0, y1: 40, xs: 'n', numbers: true, step: 1 }); for (const [name, f, h] of CURVES) { s.curve(f, { from: 1, c: `hue${h}` }); const end = Math.min(10, upTo(1000).map(i => 1 + i / 100).find(x => f(x) > 39) ?? 10); d.word(name, name === '1' ? s.X(9) : s.X(end) + (end < 10 ? -4 : 8), name === '1' ? s.Y(1) - 8 : end < 10 ? -9 : s.Y(f(10)) + ({ 'log n': -7, '√n': 6, n: 0 }[name] ?? 0), { at: end < 10 ? 'middle' : 'start', size: 13, c: `hue${h}`, bold: true }) } d.say('From slow to fast', '1 < log log n < log n < √n < n < n log n < n² < n³ < 2ⁿ < n! < nⁿ', true, 'order'); return }
  const f = list.map(s => ({ s, e: formula(s, ['n']) })), groups: (typeof f)[] = []
  for (const x of f) { const g = groups.find(q => grows(q[0].e, x.e) === 0); if (g) g.push(x); else { const i = groups.findIndex(q => grows(q[0].e, x.e) > 0); groups.splice(i < 0 ? groups.length : i, 0, [x]) } }
  let x = 0; for (const [i, q] of list.entries()) { const w = wide(q, 15) + 26; d.rect(x, 0, w, 34, { r: 17 }); d.word(q, x + w / 2, 17); x += w + 10; void i }
  d.arrow([0, 70], [Math.max(300, x), 70], { c: 'faint' }); d.word('grows faster', Math.max(300, x) + 8, 70, { at: 'start', size: 13, c: 'rule' })
  d.table({ y: 88, id: 'g', cells: [upTo(groups.length).map(i => A(groups[i].map(q => q.s).join('  ≍  ')))], w: 72, h: 36 }); d.word('≍ stands between functions that grow alike, so each is Θ of the other.', 0, 140, { at: 'start', size: 12.5, c: 'rule', ans: true })
}

/* ---------- sorting and searching ---------- */

const row = (d: Draw, id: string, x: number, y: number, a: (string | number)[], o: { w: number; h?: number; hide?: boolean; fill?(i: number): 'tint' | 'good' | 'wash0' | undefined }) => { a.forEach((q, i) => { const f = o.fill?.(i); if (f) d.rect(x + i * o.w, y, o.w, o.h ?? 30, { w: 0, r: 0, fill: f, ans: o.hide }); d.slot(`${id}${i}`, x + i * o.w, y, o.w, o.h ?? 30, o.hide ? { answer: String(q) } : { given: String(q) }) }); d.grid(x, y, a.map(() => o.w), [o.h ?? 30]) }
/** Counting sort: how often every value comes, how many come up to it, and where each one goes. */
const counting = (a: number[], d: Draw) => {
  const top = Math.max(...a), w = Math.max(34, wide(String(top), 15) + 14); if (a.some(x => !Number.isInteger(x) || x < 0) || top > 20) throw new Oops('Counting sort takes whole numbers, here from 0 to 20.')
  const c = upTo(top + 1).map(x => a.filter(y => y === x).length), up = c.map((_, i) => sum(c.slice(0, i + 1))), out = [...a].sort((x, y) => x - y)
  d.word('Given', -14, 15, { at: 'end', size: 13.5 }); row(d, 'g', 0, 0, a, { w }); d.table({ y: 56, id: 'c', side: ['How often', 'Up to here'], corner: 'Value', head: c.map((_, i) => String(i)), w, h: 30, cells: [c.map(x => A(x)), up.map(x => A(x))] }); d.word('Sorted', -14, 193, { at: 'end', size: 13.5 }); row(d, 'o', 0, 178, out, { w, hide: true })
  d.say('Comparisons', 'none, only counting', true, 'tests'); d.say('Steps', `Θ(n + k), here with n = ${a.length} and k = ${top + 1}`, true, 'st')
}
const sorting: Figure['draw'] = (v, d) => {
  if (v.s('how') === 'count') return counting(need(v.s('v'), 'the values', 2, 16), d)
  const a = need(v.s('v'), 'the values', 2, 16), how = v.s('how'), r = sorted(a, how, v.b('early')), w = Math.max(38, ...a.map(x => wide(String(x), 15) + 14)), side = Math.max(...r.rows.map(p => wide(p.what, 13.5)), wide('Given', 13.5)) + 14, quick = how.startsWith('quick'), /** Its name gives a value away. */ told = /^(Insert|Take)/
  d.word('Given', side - 14, 15, { at: 'end', size: 13.5 }); row(d, 'g', side, 0, a, { w })
  r.rows.forEach((p, i) => { const y = 40 + i * 36; d.word(quick || told.test(p.what) ? `Step ${i + 1}` : p.what, side - 14, y + 15, { at: 'end', size: 13.5 }); if (quick || told.test(p.what)) d.word(p.what.toLowerCase(), side + a.length * w + 12, y + 15, { at: 'start', size: 13, ans: true, c: 'answer' }); row(d, `p${i}-`, side, y, p.a, { w, hide: true, fill: k => (k === p.pivot ? 'wash0' : p.mark.includes(k) ? (quick ? 'tint' : 'good') : undefined) }) })
  d.say('Comparisons', r.tests, true, 'tests'); if (how !== 'merge' && how !== 'radix') d.say(how === 'insert' ? 'Moves by one place' : 'Swaps', r.swaps, true, 'swaps'); d.say('Inversions at the start', inversions(a), true, 'inv')
}
const mergeTree: Figure['draw'] = (v, d) => {
  const a = need(v.s('v'), 'the values', 2, 16), w = Math.max(30, ...a.map(x => wide(String(x), 14) + 12)), gap = 14, h = 27, tall = 54
  let depth = 0, tests = 0
  // Where each value stands on a level: every cut above it has pushed the parts a little further apart.
  const cuts: number[] = new Array<number>(a.length).fill(99), mark = (l: number, r: number, k: number) => { depth = Math.max(depth, k); if (r - l < 2) return; const m = Math.ceil((l + r) / 2); cuts[m] = k; mark(l, m, k + 1); mark(m, r, k + 1) }; mark(0, a.length, 0)
  const X = (i: number) => { let x = i * w; for (let j = 1; j <= i; j++) x += gap * Math.max(0, depth - cuts[j]) * 0.75; return x }
  const go = (l: number, r: number, k: number): number[] => {
    const m = Math.ceil((l + r) / 2), one = r - l < 2, y = k * tall, x0 = X(l), x1 = X(r - 1) + w, mid = (x0 + x1) / 2, x = mid - ((r - l) * w) / 2
    row(d, `s${k}-${l}-`, x, y, a.slice(l, r), { w, h }); if (one) return [a[l]]
    const L = go(l, m, k + 1), R = go(m, r, k + 1), kid = (p: number, q: number) => (X(p) + X(q - 1) + w) / 2, out: number[] = [], P = [...L], Q = [...R]
    for (const [p, q] of [[l, m], [m, r]]) d.line([mid, y + h], [kid(p, q), y + tall], { c: 'faint', w: 1.2 })
    while (P.length && Q.length) { tests++; out.push(P[0] <= Q[0] ? P.shift()! : Q.shift()!) } out.push(...P, ...Q)
    const Y = (2 * depth - k) * tall; for (const [p, q] of [[l, m], [m, r]]) d.line([kid(p, q), q - p < 2 ? (k + 1) * tall + h : Y - tall + h], [mid, Y], { c: 'faint', w: 1.2, ans: true })
    row(d, `m${k}-${l}-`, x, Y, out, { w, h, hide: true, fill: () => 'good' }); return out
  }
  go(0, a.length, 0); d.say('Comparisons while merging', tests, true, 'tests'); d.say('Levels of cutting', depth, true, 'lv')
}
const search: Figure['draw'] = (v, d) => {
  const a = need(v.s('v'), 'the values', 1, 24).sort((x, y) => x - y), k = numsOf(v.s('k'))[0], from = v.n('from'), up = v.s('mid') === 'up', w = Math.max(34, ...a.map(x => wide(String(x), 15) + 12)); if (k === undefined) throw new Oops('Type the value to look for.')
  row(d, 'a', 0, 0, a, { w }); a.forEach((_, i) => d.word(String(i + from), (i + 0.5) * w, 42, { size: 12, c: 'faint' }))
  const rows: Cell[][] = []; let lo = 0, hi = a.length - 1, found = -1
  while (lo <= hi) { const m = up ? Math.ceil((lo + hi) / 2) : Math.floor((lo + hi) / 2); rows.push([String(rows.length + 1), A(lo + from), A(hi + from), A(m + from), A(a[m]), A(a[m] === k ? 'found' : a[m] < k ? 'go right' : 'go left')]); if (a[m] === k) { found = m; break } if (a[m] < k) lo = m + 1; else hi = m - 1 }
  d.table({ y: 66, id: 'b', head: ['Step', 'low', 'high', 'mid', 'A[mid]', `Looking for ${k}`], w: 50, h: 28, cells: spare(rows, 2, i => String(i + 1)) }); d.say('Values looked at', rows.length, true, 'n'); d.say('It is', found < 0 ? 'not there' : `at ${found + from}`, true, 'at'); d.say(`Most for ${a.length} values`, Math.floor(Math.log2(a.length)) + 1, true, 'most')
}

/* ---------- dynamic programming ---------- */

const strings: Figure['draw'] = (v, d) => {
  const X = [...v.s('x').replace(/\s/g, '')], Y = [...v.s('y').replace(/\s/g, '')], ed = v.s('what') === 'edit'; if (!X.length || !Y.length) throw new Oops('Type both strings.'); if (X.length > 16 || Y.length > 16) throw new Oops('Up to 16 letters each fit.')
  const L = lcs(X, Y), t = ed ? edit(X, Y) : L.t, on = new Set<string>()
  if (ed) { for (let i = X.length, j = Y.length; ;) { on.add(`${i},${j}`); if (!i && !j) break; if (i && j && t[i][j] === t[i - 1][j - 1] + (X[i - 1] === Y[j - 1] ? 0 : 1)) { i--; j-- } else if (i && t[i][j] === t[i - 1][j] + 1) i--; else j-- } } else for (const [i, j] of L.path) on.add(`${i},${j}`)
  d.table({ head: ['', ...Y], side: ['', ...X], corner: '', w: 34, h: 32, cells: t.map((r, i) => r.map((c, j): Cell => ((ed ? i && j : i && j) ? { answer: String(c), ...(on.has(`${i},${j}`) && { fill: 'good', ans: true, bold: true }) } : String(c)))) })
  if (ed) d.say('Fewest changes', t[X.length][Y.length], true, 'n'); else { d.say('Length', t[X.length][Y.length], true, 'n'); d.say('One of them', L.one || 'none', true, 'one'); if (L.all) d.say('Different ones of this length', L.one ? L.all : 0, true, 'all') }
}
const knap: Figure['draw'] = (v, d) => {
  const w = need(v.s('w'), 'the weights', 1, 10), val = need(v.s('v'), 'the values', 1, 10), W = v.n('W'); if (w.length !== val.length) throw new Oops(`There are ${w.length} weights and ${val.length} values.`); if (w.some(x => !Number.isInteger(x) || x < 0)) throw new Oops('Here the weights have to be whole numbers.')
  const { t, take } = knapsack(w, val, W), on = new Set<string>(); { let c = W; for (let i = w.length; i; i--) { on.add(`${i},${c}`); if (take.includes(i)) c -= w[i - 1] } }
  d.table({ head: upTo(W + 1).map(String), side: ['0 items', ...w.map((x, i) => `${i + 1}: weight ${x}, value ${val[i]}`)], corner: 'Room', w: W > 14 ? 29 : 34, h: 30, size: 14, cells: t.map((r, i) => r.map((c, j): Cell => (i ? { answer: String(c), ...(on.has(`${i},${j}`) && { fill: 'good', ans: true }) } : '0'))) })
  d.say('Best value', t[w.length][W], true, 'best'); d.say('Items to take', take.join(', ') || 'none', true, 'take'); d.say('Their weight', sum(take.map(i => w[i - 1])), true, 'wt')
}
const mcm: Figure['draw'] = (v, d) => {
  const p = need(v.s('p'), 'the dimensions', 3, 9), { m, k, best } = chain(p), n = p.length - 1
  d.word(upTo(n).map(i => `${sub('A', i + 1)} is ${p[i]} × ${p[i + 1]}`).join(', '), 0, -20, { at: 'start', size: 14 })
  const a = d.table({ head: upTo(n).map(i => String(i + 1)), side: upTo(n).map(i => String(i + 1)), corner: 'Cost', w: 54, h: 32, size: 14, cells: m.map((r, i) => r.map((c, j): Cell => (j < i ? { fill: 'tint' } : j === i ? '0' : A(c)))) })
  d.table({ x: a.w + 30, id: 'k', head: upTo(n).map(i => String(i + 1)), side: upTo(n).map(i => String(i + 1)), corner: 'Cut after', w: 36, h: 32, size: 14, cells: k.map((r, i) => r.map((c, j): Cell => (j <= i ? { fill: 'tint' } : A(c + 1)))) })
  d.say('Fewest multiplications', m[0][n - 1], true, 'cost'); d.say('In this order', best, true, 'how')
}
/** Rod, coins, a rising run, the best stretch, and sums that can be made. */
const small: Figure['draw'] = (v, d) => {
  const how = v.s('how'), n = v.n('n'), w = n > 14 ? 29 : 36, line = (rows: [string, (number | string)[]][], heads: string, from = 0, of = rows[0][1].length) => d.table({ corner: heads, head: upTo(of).map(i => String(i + from)), side: rows.map(r => r[0]), w, h: 30, size: 14, cells: rows.map(r => r[1].map((x, i): Cell => (i || from ? A(x) : String(x)))) }), many = (l: number[], of: string) => l.map(x => neat(x)).join(' + ') || `no ${of}`
  if (how === 'rod') {
    const p = need(v.s('p'), 'the prices', 1, 24), { r, first, cuts } = rod(p, n)
    d.word(`A piece of length ${p.map((x, i) => `${i + 1} brings ${neat(x)}`).join(', ')}`, 0, -20, { at: 'start', size: 14 }); line([['Most it brings', r.map(x => neat(x))], ['First piece', first]], 'Length'); d.say('Most for all of it', neat(r[n]), true, 'best'); d.say('Cut into', many(cuts, 'cuts'), true, 'cuts'); d.say('Ways to cut it', `2^{${n - 1}} = ${2 ** (n - 1)}`, true, 'ways'); return
  }
  if (how === 'coins' || how === 'ways') {
    const c = [...new Set(need(v.s('c'), 'the coins', 1, 8))].sort((a, b) => a - b); if (c.some(x => !Number.isInteger(x) || x < 1)) throw new Oops('Coins are whole numbers from 1 up.')
    if (how === 'coins') { const { f, last, use } = fewest(c, n), greedy: number[] = []; let left = n; for (const x of [...c].reverse()) while (x <= left) { greedy.push(x); left -= x } line([['Fewest coins', f.map(x => (x === Infinity ? '∞' : x))], ['Last one', last.map((x, i) => (i && !x ? '–' : x))]], 'Sum'); d.say('Fewest', f[n] === Infinity ? 'it can’t be paid' : f[n], true, 'n'); if (use.length) d.say('Such as', many(use, 'coins'), true, 'use'); d.say('Largest first would give', left ? `${many(greedy, 'coins')}, and ${left} is left over` : `${greedy.length}: ${many(greedy, 'coins')}`, true, 'greedy') }
    else { const t = waysToPay(c, n); d.table({ corner: 'Coins', head: upTo(n + 1).map(String), side: c.map((_, i) => c.slice(0, i + 1).join(', ')), w, h: 30, size: 14, cells: t.map(r => r.map((x, i): Cell => (i ? A(x) : '1'))) }); d.say('Ways to pay it', t[c.length - 1][n], true, 'n') }
    return
  }
  const a = need(v.s('v'), 'the numbers', 1, 20), W = Math.max(36, ...a.map(x => wide(neat(x), 14) + 14))
  if (how === 'lis') { const eq = v.b('same'), r = rising(a, !eq); d.table({ side: ['Number', 'Longest that ends here', 'Comes after'], head: a.map((_, i) => String(i + 1)), corner: '', w: W, h: 30, size: 14, cells: [a.map(x => neat(x)), r.l.map(x => A(x)), r.up.map(x => A(x < 0 ? '–' : neat(a[x])))] }); d.say('Longest', r.one.length, true, 'n'); d.say('Such as', r.one.map(x => neat(x)).join(', '), true, 'one'); d.say('Different picks as long', r.all, true, 'all'); return }
  if (how === 'best') { const r = stretch(a); d.table({ side: ['Number', 'Best that ends here', 'Best so far'], head: a.map((_, i) => String(i + 1)), corner: '', w: W, h: 30, size: 14, cells: [a.map(x => neat(x)), r.end.map((x, i) => A(neat(x), i >= r.from && i <= r.to ? { fill: 'good', ans: true } : {})), r.best.map(x => A(neat(x)))] }); d.say('Largest sum', neat(r.best[a.length - 1]), true, 'n'); d.say('It goes from place', `${r.from + 1} to ${r.to + 1}`, true, 'at'); return }
  if (a.some(x => !Number.isInteger(x) || x < 0)) throw new Oops('These should be whole numbers from 0 up.')
  const t = subsets(a, n), pickOne = (): number[] => { const out: number[] = []; for (let i = a.length, s = n; i; i--) if (!t[i - 1][s]) { out.unshift(a[i - 1]); s -= a[i - 1] } return out }
  d.table({ corner: 'Can it be made?', head: upTo(n + 1).map(String), side: ['nothing', ...a.map((x, i) => `${i ? 'and ' : ''}${x}`)], w: n > 14 ? 29 : 34, h: 28, size: 14, cells: t.map((r, i) => r.map((c, s): Cell => (i ? { answer: c ? 'T' : 'F', cycle: ['T', 'F'], ...(c && s === n && { fill: 'good', ans: true }) } : c ? 'T' : 'F'))) })
  d.say(`Can ${n} be made?`, t[a.length][n] ? 'yes' : 'no', true, 'n'); if (t[a.length][n]) d.say('Such as', many(pickOne(), 'numbers'), true, 'one'); d.say('In how many ways', t[a.length][n], true, 'all')
}
const searchTree: Figure['draw'] = (v, d) => {
  const f = need(v.s('f'), 'how often each is looked for', 1, 8), k0 = wordsOf(v.s('k')), k = f.map((_, i) => k0[i] ?? String.fromCharCode(65 + i)), { c, r } = bestTree(f), n = f.length, twig = (i: number, j: number): Twig | null => (i > j ? null : { s: k[r[i][j]], fill: 'good', kids: i === j ? undefined : [twig(i, r[i][j] - 1), twig(r[i][j] + 1, j)] }), C = new Draw(), R = new Draw(), T = new Draw()
  d.table({ side: ['Key', 'Looked for'], cells: [k, f.map(x => neat(x, 4))], w: 46, h: 28 }); C.table({ head: k, side: k, corner: 'Cost', w: 48, h: 30, size: 14, cells: c.map((q, i) => q.map((x, j): Cell => (j < i ? { fill: 'tint' } : i === j ? neat(x, 4) : A(neat(x, 4))))) }); R.table({ id: 'r', head: k, side: k, corner: 'Root', w: 36, h: 30, size: 14, cells: r.map((q, i) => q.map((x, j): Cell => (j < i ? { fill: 'tint' } : i === j ? k[x] : A(k[x])))) }); trunk(T, twig(0, n - 1), { r: 16, tall: 54, gap: 12 })
  strip(d, [{ cap: 'From the key on the left to the one on top', d: C }, { cap: 'Which key is on top there', d: R }, { cap: 'The tree', d: T, ans: true }], { y: 78, gap: 30 }); d.say('Least cost', neat(c[0][n - 1], 4), true, 'c'); d.say('Root', k[r[0][n - 1]], true, 'r'); d.say('Comparisons for one search, on average', neat(c[0][n - 1] / sum(f), 4), true, 'avg')
}
const allPairs: Figure['draw'] = (v, d) => {
  const { g, at } = graphIn(v, { to: true }); if (g.n > 6) throw new Oops('Up to six nodes fit here.')
  const D = floyd(g), s = (x: number) => (x === Infinity ? '∞' : neat(x, 2)), G = new Draw(); net(G, { at, names: g.names, keys: g.names, where: v.at }, wiresOf(g, true)); const b = G.box; d.add(G, -b.x, -b.y)
  const P = new Draw(); strip(P, D.map((m, k) => { const x = new Draw(); x.table({ id: `d${k}-`, head: g.names, side: g.names, corner: '', w: 32, h: 26, size: 13.5, cells: m.map((r, i) => r.map((c, j): Cell => (k ? { answer: s(c), ...(c !== D[k - 1][i][j] && { fill: 'good', ans: true }) } : s(c)))) }); return { cap: k ? `through ${g.names[k - 1]}` : 'direct', d: x } }), { most: 760 }); d.add(P, 0, b.h + 30)
  if (D[g.n].some((r, i) => r[i] < 0)) d.tell('A cycle here weighs less than nothing, so there are no shortest paths.')
}

/* ---------- greedy ---------- */

const share: Figure['draw'] = (v, d) => {
  const w = need(v.s('w'), 'the weights', 1, 12), val = need(v.s('v'), 'the values', 1, 12), W = numsOf(v.s('W'))[0] ?? 0; if (w.length !== val.length) throw new Oops(`There are ${w.length} weights and ${val.length} values.`)
  const by = upTo(w.length).sort((a, b) => val[b] / w[b] - val[a] / w[a] || a - b), part = new Map<number, number>(); let left = W; for (const i of by) { const t = Math.min(1, Math.max(0, left / w[i])); part.set(i, t); left -= t * w[i] }
  d.table({ head: ['Item', 'Value', 'Weight', 'Value per unit', 'Turn', 'Part taken', 'Gain'], w: 58, h: 30, cells: upTo(w.length).map(i => [String(i + 1), neat(val[i]), neat(w[i]), A(neat(val[i] / w[i], 3)), A(by.indexOf(i) + 1), A(neat(part.get(i)!, 3)), A(neat(part.get(i)! * val[i], 3))]) }); d.say('Best value', neat(sum([...part].map(([i, t]) => t * val[i])), 3), true, 'best')
}
const jobs: Figure['draw'] = (v, d) => {
  const p = need(v.s('p'), 'the profits', 1, 14), t = need(v.s('t'), 'the deadlines', 1, 14); if (p.length !== t.length) throw new Oops(`There are ${p.length} profits and ${t.length} deadlines.`)
  const n = Math.max(...t), slot: (number | null)[] = upTo(n).map(() => null), by = upTo(p.length).sort((a, b) => p[b] - p[a] || a - b), name = (i: number) => `J${i + 1}`; for (const i of by) for (let s = Math.min(n, t[i]) - 1; s >= 0; s--) if (slot[s] === null) { slot[s] = i; break }
  const a = d.table({ head: ['Job', ...p.map((_, i) => name(i))], cells: [['Profit', ...p.map(x => neat(x))], ['Deadline', ...t.map(String)], ['Done in', ...upTo(p.length).map((i): Cell => A(slot.includes(i) ? slot.indexOf(i) + 1 : '–'))]], w: [70, ...p.map(() => 44)], h: 30 }), y = a.h + 26
  slot.forEach((j, s) => { d.rect(s * 62, y, 62, 36, { r: 0 }); d.slot(`s${s}`, s * 62, y, 62, 36, { answer: j === null ? '' : name(j) }) }); for (const s of upTo(n + 1)) d.word(String(s), s * 62, y + 48, { size: 12.5, c: 'rule' }); d.say('Most profit', neat(sum(slot.filter((x): x is number => x !== null).map(i => p[i]))), true, 'best'); d.say('Jobs left out', p.length - slot.filter(x => x !== null).length, true, 'out')
}
const intervals: Figure['draw'] = (v, d) => {
  const l = rowsOf(v.s('v').replace(/,(?=\s*(?:[A-Za-z(\[]|\d+\s*-))/g, '\n')).map((s, i) => { const n = numsOf(s.replace(/^[A-Za-z]\w*/, '').replace(/(\d)\s*[-–to,]+\s*(\d)/g, '$1 $2')), name = s.match(/^[A-Za-z]\w*/)?.[0]; if (n.length < 2 || n[1] <= n[0]) throw new Oops(`“${s}” isn’t clear. Write each as in A 1-4.`); return { s: name ?? `a${i + 1}`, a: n[0], b: n[1] } }).slice(0, 16)
  if (!l.length) throw new Oops('Type the activities, such as A 1-4, B 3-5.')
  const by = [...l].sort((x, y) => x.b - y.b || x.a - y.a), x0 = Math.min(...l.map(q => q.a)), x1 = Math.max(...l.map(q => q.b)), k = Math.min(46, 560 / (x1 - x0)), X = (t: number) => 46 + (t - x0) * k, took: string[] = []; let end = -Infinity; for (const q of by) if (q.a >= end) { took.push(q.s); end = q.b }
  by.forEach((q, i) => { const y = i * 26, on = took.includes(q.s); d.word(q.s, 34, y + 10, { at: 'end', size: 14, bold: true }); d.rect(X(q.a), y + 2, (q.b - q.a) * k, 17, { r: 3, fill: 'tint' }); if (on) d.rect(X(q.a), y + 2, (q.b - q.a) * k, 17, { r: 3, fill: 'good', c: 'answer', w: 2, ans: true }) }); const Y = by.length * 26 + 4; d.line([X(x0), Y], [X(x1), Y], { c: 'ink' }); const st = Math.max(1, Math.ceil((x1 - x0) / 20)); for (let t = Math.ceil(x0); t <= x1; t += st) { d.line([X(t), Y], [X(t), Y + 5], { c: 'ink' }); d.word(String(t), X(t), Y + 15, { size: 12, c: 'rule' }) }
  const ev = l.flatMap(q => [[q.a, 1], [q.b, -1]]).sort((p, q) => p[0] - q[0] || p[1] - q[1]); let c = 0, most = 0; for (const e of ev) most = Math.max(most, (c += e[1])); d.say('Most that fit one after another', took.length, true, 'n'); d.say('Such as', took.join(', '), true, 'which'); d.say('Rooms to hold them all', most, true, 'rooms')
}
const huff: Figure['draw'] = (v, d) => {
  const l = v.s('v').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean).map((s, i) => { const m = s.match(/^([^\s:=]+)\s*[:=\s]\s*([\d.]+(?:\/\d+)?)%?$/), n = m ? numsOf(m[2])[0] : numsOf(s)[0]; if (n === undefined) throw new Oops('Write each symbol and how often it comes, such as a 45, b 13.'); return { s: m ? m[1] : String.fromCharCode(97 + i), w: n } }); if (l.length < 2 || l.length > 14) throw new Oops('Between two and fourteen symbols fit.')
  const { root, codes } = huffman(l), all = sum(l.map(x => x.w)), conv = (h: Huff, e?: string): Twig => ({ s: neat(h.w, 4), edge: e, ...(h.kids ? { kids: [conv(h.kids[0], '0'), conv(h.kids[1], '1')] } : { s: `${h.s}: ${neat(h.w, 4)}`, box: true, fill: 'tint' }) }), T = new Draw(), t = trunk(T, conv(root), { r: 16, tall: 60, gap: 12, size: 14 }), len = (s: string) => codes.get(s)!.length, avg = sum(l.map(x => x.w * len(x.s))) / all
  const a = d.table({ head: ['Symbol', 'Often', 'Code', 'Bits'], w: 52, h: 28, cells: l.map(x => [x.s, neat(x.w, 4), A(codes.get(x.s)!), A(len(x.s))]) }); d.add(T, a.w + 34, 0, true); void t
  d.say('Bits for a symbol, on average', neat(avg, 4), true, 'avg'); d.say('Bits for all of it', neat(avg * all, 3), true, 'all'); d.say('Entropy', neat(-sum(l.map(x => (x.w / all) * Math.log2(x.w / all))), 4), true, 'h')
}

/* ---------- shortest paths and spanning trees ---------- */

/** The graph with some edges picked out as part of the answer. */
export function lit(d: Draw, v: V, g: G, at: XY[], on: Set<number>, o: { start?: number; under?(i: number): string | undefined } = {}) {
  net(d, { at, names: g.names, keys: g.names, where: v.at, c: i => (i === o.start ? 'key' : undefined), under: o.under }, wiresOf(g, true)); const P = new Draw(); net(P, { at: at.map((p, i) => v.at[g.names[i]] ?? p), names: g.names, ans: true }, wiresOf(g, false).filter((_, i) => on.has(i)).map((w): Wire => ({ ...w, c: 'answer', w: 3.6 }))); d.parts.unshift(...P.parts.filter(p => p.t === 'path')); return d.box
}
const start = (v: V, g: G) => { const s = v.s('from'), i = g.names.findIndex(x => x.toUpperCase() === s.toUpperCase()); if (i < 0) throw new Oops(`There is no node ${s || 'to start from'}.`); return i }
const shortest: Figure['draw'] = (v, d) => {
  const { g, at } = graphIn(v, { to: v.b('to') }), s = start(v, g), bf = v.s('how') === 'bf', D = dijkstra(g, s), B = bellman(g, s), say = (x: number, u: number) => (x === Infinity ? '∞' : `${neat(x, 2)}${u >= 0 ? `, ${g.names[u]}` : ''}`)
  if (!bf && g.edges.some(e => e.w < 0)) throw new Oops('Dijkstra’s method needs weights that aren’t below zero. Choose Bellman–Ford.')
  const up = bf ? B.up : D.rows[D.rows.length - 1].up, on = new Set(g.edges.flatMap((e, i) => (up[e.b] === e.a || (!g.to && up[e.a] === e.b) ? [i] : []))), last = bf ? B.rows[B.rows.length - 1] : D.rows[D.rows.length - 1].d, b = lit(d, v, g, at, B.loop && bf ? new Set() : on, { start: s, under: i => (last[i] === Infinity ? '∞' : neat(last[i], 2)) })
  const T = new Draw(); T.table({ id: 't', head: [bf ? 'Round' : 'Taken', ...g.names], w: 46, h: 28, size: 14, cells: bf ? B.rows.map((r, i): Cell[] => [String(i), ...r.map((x, j): Cell => (i ? { answer: say(x, -1), ...(x !== B.rows[i - 1][j] && { fill: 'good', ans: true }) } : say(x, -1)))]) : D.rows.map((r, i): Cell[] => [i ? A(g.names[r.take!]) : 'start', ...r.d.map((x, j): Cell => (i ? { answer: r.done.includes(j) && r.take !== j ? '' : say(x, r.up[j]), ...(r.take === j && { fill: 'good', ans: true, bold: true }) } : say(x, -1)))]) }); d.add(T, b.x + b.w + 36, b.y)
  const path = (i: number): string => (i === s ? g.names[i] : up[i] < 0 ? '' : `${path(up[i])}${g.names[i]}`)
  if (bf && B.loop) d.tell('Even after the last round something gets shorter, so a cycle weighs less than nothing.'); else d.say('Shortest paths', upTo(g.n).filter(i => i !== s && last[i] < Infinity).map(i => path(i)).join(', '), true, 'paths')
}
const spanning: Figure['draw'] = (v, d) => {
  const { g, at } = graphIn(v), K = kruskal(g), pr = v.s('how') === 'prim', s = pr ? start(v, g) : 0, P = prim(g, s), on = pr ? P.tree : K.tree, name = (e: number) => `${g.names[g.edges[e].a]}${g.names[g.edges[e].b]}`, b = lit(d, v, g, at, on, pr ? { start: s } : {}), T = new Draw()
  if (pr) T.table({ id: 't', head: ['Step', 'Edge', 'Weight', 'New node'], w: 50, h: 27, cells: P.took.map((t, i) => [String(i + 1), A(name(t.e)), A(neat(g.edges[t.e].w)), A(g.names[t.v])]) }); else T.table({ id: 't', head: ['Edge', 'Weight', 'Taken?'], w: 54, h: 27, cells: K.list.map(q => [A(name(q.e)), A(neat(g.edges[q.e].w)), { answer: q.in ? 'yes' : 'no', cycle: ['yes', 'no'], ...(q.in && { fill: 'good', ans: true }) }]) }); d.add(T, b.x + b.w + 36, b.y)
  if (on.size < g.n - 1) d.tell('The graph is in pieces, so no single tree reaches every node.'); else { d.say('Weight of the tree', neat(K.w), true, 'w'); d.say('Is it the only one?', upTo(g.edges.length).every(e => K.tree.has(e) || !sameTree(g, K.w, e)) ? 'yes' : 'no, others weigh as little', true, 'only') }
  d.say('Spanning trees in all, whatever their weight', String(trees(g)), true, 'all')
}
/** Whether some lightest tree contains this edge as well. */
function sameTree(g: G, w: number, e: number): boolean { const order = [e, ...upTo(g.edges.length).filter(i => i !== e).sort((a, b) => g.edges[a].w - g.edges[b].w)], home = upTo(g.n), find = (x: number): number => (home[x] === x ? x : find(home[x])); let all = 0; for (const i of order) { const a = find(g.edges[i].a), b = find(g.edges[i].b); if (a !== b) { home[a] = b; all += g.edges[i].w } } return Math.abs(all - w) < 1e-9 }
const topological: Figure['draw'] = (v, d) => {
  const { g } = graphIn(v, { to: true }), t = topo(g), at = levels(g.n, g.edges.map(e => [e.a, e.b] as const), upTo(g.n).filter(i => !g.edges.some(e => e.b === i)), 104, 78); net(d, { at, names: g.names, keys: g.names, where: v.at, under: i => (t.order.includes(i) ? String(t.order.indexOf(i) + 1) : undefined) }, wiresOf(g, false)); const b = d.box, T = new Draw()
  T.table({ id: 't', head: ['Node', 'Arrows coming in'], w: 54, h: 27, cells: g.names.map((s, i) => [s, A(g.edges.filter(e => e.b === i).length)]) }); d.add(T, b.x + b.w + 36, b.y)
  if (t.order.length < g.n) d.tell('There is a cycle, so there is no such order.'); else { d.say('One order', t.order.map(i => g.names[i]).join(' '), true, 'one'); d.say('Orders there are', t.ways, true, 'ways') }
}
const parted: Figure['draw'] = (v, d) => {
  const { g, at } = graphIn(v, { to: true }), S = strong(g), home = upTo(g.n).map(i => S.findIndex(p => p.includes(i))), name = (p: number[]) => p.map(i => g.names[i]).join(', '), G = new Draw(), C = new Draw(), pairs = [...new Set(g.edges.filter(e => home[e.a] !== home[e.b]).map(e => `${home[e.a]},${home[e.b]}`))].map(s => s.split(',').map(Number) as [number, number])
  at.forEach((p, i) => { const q = v.at[g.names[i]] ?? p; G.oval(q[0], q[1], 25, 25, { w: 0, fill: `wash${home[i] % 8}`, ans: true }) }); net(G, { at, names: g.names, keys: g.names, where: v.at }, wiresOf(g, false))
  const from = upTo(S.length).filter(i => !pairs.some(p => p[1] === i)), L = levels(S.length, pairs, from, 118, 74); net(C, { at: L, names: S.map(name), r: 18, size: 14 }, pairs.map(([a, b]): Wire => ({ a, b, to: true })))
  strip(d, [{ cap: '', d: G }, { cap: 'Each part as one node', d: C, ans: true }], { gap: 46 }); const to = upTo(S.length).filter(i => !pairs.some(p => p[0] === i))
  d.say('Strong parts', S.length, true, 'n'); d.say('They are', S.map(p => `{${name(p)}}`).join(' '), true, 'are'); d.say('Strongly connected', S.length === 1 ? 'yes' : 'no', true, 'yes'); if (S.length > 1) d.say('Edges to add for that, at least', Math.max(from.length, to.length), true, 'add'); d.say('Finished by a depth first search, in this order', dfs(g, 0).post.map(i => g.names[i]).join(' '), true, 'post')
}
const setsOf: Figure['draw'] = (v, d) => {
  const names = wordsOf(v.s('e')), by = v.s('by') as 'rank' | 'size' | 'first', steps = v.s('s').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean).map(x => { const j = x.match(/^(?:union|join|unite)?\s*\(?\s*(\w+)[\s-]+(\w+)\s*\)?$/i), f = x.match(/^find\s*\(?\s*(\w+)\s*\)?$/i); if (f) return { join: false, a: f[1] }; if (!j) throw new Oops(`“${x}” isn’t a step. Write join 1 2, or find 4.`); return { join: true, a: j[1], b: j[2] } })
  if (!names.length || names.length > 14) throw new Oops('Type up to fourteen elements, such as 1 2 3 4 5 6 7 8.'); if (steps.length > 24) throw new Oops('Up to 24 steps fit.')
  const all = joining(names, steps, by, v.b('flat')), draw = (j: Joined) => { const D = new Draw(); let x = 0; for (const r of upTo(names.length).filter(i => j.up[i] === i)) { const twig = (i: number): Twig => ({ s: names[i], id: `e${i}`, kids: upTo(names.length).filter(k => k !== i && j.up[k] === i).map(twig) }), T = new Draw(), t = twig(r); if (by !== 'first') t.by = String(j.h[r]); trunk(T, t, { r: 14, tall: 44, gap: 8, size: 14 }); const b = T.box; D.add(T, x - b.x, -b.y); x += b.w + 14 } return D }
  const none: Joined = { what: 'to begin with', up: upTo(names.length), h: names.map(() => (by === 'size' ? 1 : 0)) }, shots = v.b('steps') ? all : all.slice(-1), end = all[all.length - 1] ?? none, y = strip(d, [{ cap: 'To begin with', d: draw(none) }, ...shots.map((j, i) => ({ cap: v.b('steps') ? `${i + 1}. ${j.what}` : 'In the end', d: draw(j), ans: true }))], { gap: 40, most: 700 })
  d.table({ y: y + 22, id: 'p', side: ['Element', 'Its parent', ...(by === 'first' ? [] : [by === 'size' ? 'Size' : 'Rank'])], cells: [names, end.up.map(i => A(names[i])), ...(by === 'first' ? [] : [end.h.map((h, i) => A(end.up[i] === i ? h : '–'))])], w: 36, h: 28 }); d.say('Sets', end.up.filter((x, i) => x === i).length, true, 'n'); const deep = (i: number): number => (end.up[i] === i ? 0 : 1 + deep(end.up[i])); d.say('Tallest tree, in edges', Math.max(...upTo(names.length).map(deep)), true, 'h'); const f = all.filter(j => j.found !== undefined); if (f.length) d.say('Searches give', f.map(j => `${j.what.slice(5)}: ${names[j.found!]}`).join(', '), true, 'f'); if (by !== 'first') d.say('Where both are alike', 'the first one’s root stays on top', false)
}
const PACE = new Map<string, ReturnType<typeof pace>[]>()
const loopsOf: Figure['draw'] = (v, d) => {
  const code = v.s('code'), L = loopsIn(code), n = v.n('n'), r = run(L, n), T = new Draw(), G = new Draw(); if (!r) throw new Oops('That goes round too often. Try a smaller n.')
  let P = PACE.get(code); if (!P) { if (PACE.size > 40) PACE.clear(); const safe = (f: (m: number) => number | null) => { try { return pace(f) } catch { return null } }; P = [safe(m => run(L, m)?.n ?? null), L.body ? safe(m => run(L, m)?.sum ?? null) : null]; PACE.set(code, P) }
  L.list.forEach((l, i) => d.word(l.s, i * 24, i * 25, { at: 'start', size: 15.5 })); d.word(L.body?.s ?? 'inside', L.list.length * 24, L.list.length * 25, { at: 'start', size: 15.5, ...(!L.body && { c: 'key' }) })
  const by = r.by.length > 9 ? r.by.slice(0, 8) : r.by; if (L.list.length > 1) T.table({ id: 'b', head: [L.list[0].v, 'Inside is done'], w: 56, h: 26, size: 14, cells: spare([...by.map(([x, c]): Cell[] => [A(x), A(c)]), ...(r.by.length > 9 ? [[A('…'), A('…')]] : [])], 2) })
  const p = P[0]; if (p) { const near = [p.k - 1, p.k, p.k + 1].filter(k => k > 0 && k < GROW.length), last = p.at.length - 1, take = [...new Set(upTo(6).map(i => Math.round((i * last) / 5)))].map(i => p.at[i]); G.table({ id: 'g', head: ['n', 'Times', ...near.map((k): Cell => ({ answer: `÷ ${GROW[k][0]}` }))], w: 62, h: 26, size: 14, cells: take.map(([m, c]): Cell[] => [m < 1e5 ? String(m) : `2^{${Math.round(Math.log2(m))}}`, A(c), ...near.map(k => A(neat(c / GROW[k][1](m), 3)))]) }) }
  strip(d, [{ cap: `n = ${n}, by turns of the first loop`, d: T }, { cap: 'As n grows', d: G }], { y: (L.list.length + 1) * 25 + 6, gap: 44 }); d.say(`Done for n = ${n}`, `${r.n} ${r.n === 1 ? 'time' : 'times'}`, true, 'n'); if (L.body) d.say(`${L.body.v} grows by`, neat(r.sum), true, 's')
  if (p) { d.say('It grows like', `Θ(${GROW[p.k][0]})`, true, 'is'); if (P[1]) d.say(`and ${L.body!.v} like`, `Θ(${GROW[P[1].k][0]})`, true, 'ss'); d.tell(`Judged by running it up to n = 2^{${Math.round(Math.log2(p.to))}}: of these, only ${p.k ? `the count ÷ ${GROW[p.k][0]} settles` : 'the count itself stays the same'}. A proof still needs the sum.`) } else d.tell('It grows too fast, or too oddly, to judge by running it.')
}
const facts: Figure['draw'] = (v, d) => {
  const { g, at } = graphIn(v), c = colouring(g), m = matching(g), w = weak(g), e = euler(g), h = hamilton(g), what = v.s('show'), hue = (k: number) => `wash${[0, 1, 2, 3, 4, 5, 6, 7][k % 8]}` as const
  if (what === 'colour') { net(d, { at, names: g.names, keys: g.names, where: v.at }, wiresOf(g, false)); const P = new Draw(); at.forEach((p, i) => { const q = v.at[g.names[i]] ?? p; P.oval(q[0], q[1], 18, 18, { w: 0, fill: hue(c.c[i]), ans: true }) }); d.parts.push(...P.parts) } else { net(d, { at, names: g.names, keys: g.names, where: v.at }, wiresOf(g, false)); const P = new Draw(); net(P, { at: at.map((p, i) => v.at[g.names[i]] ?? p), names: g.names, ans: true }, wiresOf(g, false).filter((_, i) => m.has(i)).map((x): Wire => ({ ...x, c: 'answer', w: 3.6 }))); d.parts.unshift(...P.parts.filter(p => p.t === 'path')) }
  d.say('Fewest colours', c.k, true, 'chi'); d.say('Largest matching', m.size, true, 'm'); d.say('Fits every node', m.size * 2 === g.n ? 'yes' : 'no', true, 'perfect'); d.say('Bipartite', c.k <= 2 ? 'yes' : 'no', true, 'bi'); d.say('Euler', { circuit: 'a circuit', path: 'a path only', no: 'neither' }[e], true, 'eu'); d.say('Hamilton', { cycle: 'a cycle', path: 'a path only', no: 'neither' }[h], true, 'ha'); d.say('Nodes that hold it together', w.nodes.map(i => g.names[i]).join(', ') || 'none', true, 'cut'); d.say('Bridges', w.edges.map(i => `${g.names[g.edges[i].a]}${g.names[g.edges[i].b]}`).join(', ') || 'none', true, 'br')
}

const W_GRAPH = 'A-B 4, A-C 2, B-C 1, B-D 5, C-D 8, C-E 10, D-E 2'
export const ALGO: Figure[] = [
  { id: 'rectree', name: 'Recursion tree and Master theorem', in: 'algo', words: 'recurrence relation divide and conquer time complexity levels work per level leaves T(n)', answers: true, asks: [text('r', 'Recurrence', 'T(n) = 2T(n/2) + n', 'As in T(n) = 3T(n/4) + n^2, T(n/3) + T(2n/3) + n, T(n-1) + n, or 2T(√n) + log n')], draw: recTree },
  { id: 'growth', name: 'Growth of functions', in: 'algo', words: 'asymptotic big o theta omega order compare log n n log n 2^n', answers: true, asks: [text('f', 'Functions to put in order', '', 'As in n^2, 2^n, n log n, sqrt(n), (log n)^3, n!')], draw: growth },
  { id: 'sorting', name: 'Sorting, pass by pass', in: 'algo', words: 'bubble selection insertion merge quick heap radix counting sort comparisons swaps inversions partition pivot', answers: true, asks: [pick('how', 'Method', 'insert', [['bubble', 'Bubble'], ['select', 'Selection'], ['insert', 'Insertion'], ['merge', 'Merge, from the bottom'], ['quick-last', 'Quick, last as pivot'], ['quick-first', 'Quick, first as pivot'], ['heap', 'Heap'], ['radix', 'Radix'], ['count', 'Counting']]), text('v', 'Values', '5, 2, 4, 6, 1, 3'), tick('early', 'Stop once nothing was swapped', true, v => v.s('how') === 'bubble')], draw: sorting },
  { id: 'mergetree', name: 'Merge sort as a tree', in: 'algo', words: 'divide and conquer split merge comparisons', answers: true, asks: [text('v', 'Values', '38, 27, 43, 3, 9, 82, 10')], draw: mergeTree },
  { id: 'binsearch', name: 'Binary search', in: 'algo', words: 'low high mid sorted array comparisons', answers: true, asks: [text('v', 'Values', '3, 8, 12, 17, 23, 31, 42, 56, 64, 71'), text('k', 'Look for', '42'), num('from', 'First index', 0, 0, 1), pick('mid', 'The middle is rounded', 'down', [['down', 'down'], ['up', 'up']])], draw: search },
  { id: 'lcs', name: 'LCS and edit distance', in: 'algo', words: 'longest common subsequence dynamic programming table strings', answers: true, asks: [pick('what', 'Find', 'lcs', [['lcs', 'the longest common subsequence'], ['edit', 'the edit distance']]), text('x', 'First string', 'ABCBDAB'), text('y', 'Second string', 'BDCABA')], draw: strings },
  { id: 'knapsack', name: '0/1 knapsack', in: 'algo', words: 'dynamic programming table weights values capacity', answers: true, asks: [text('w', 'Weights', '2, 3, 4, 5'), text('v', 'Values', '3, 4, 5, 6'), num('W', 'Room', 8, 1, 22)], draw: knap },
  { id: 'onerow', name: 'Rod, coins, rising run, best stretch', in: 'algo', words: 'dynamic programming rod cutting coin change longest increasing subsequence lis maximum subarray kadane subset sum partition ways to pay', answers: true, asks: [pick('how', 'Find', 'rod', [['rod', 'how to cut a rod'], ['coins', 'the fewest coins'], ['ways', 'the ways to pay'], ['lis', 'the longest rising run'], ['best', 'the stretch with the largest sum'], ['subset', 'whether a sum can be made']]), text('p', 'Prices of length 1, 2, 3 …', '1, 5, 8, 9, 10, 17, 17, 20', undefined, v => v.s('how') === 'rod'), text('c', 'Coins', '1, 5, 6, 9', undefined, v => /coins|ways/.test(v.s('how'))), at1st(text('v', 'Numbers', '3, 34, 4, 12, 5, 2', undefined, v => /lis|best|subset/.test(v.s('how'))), v => ({ lis: '10, 22, 9, 33, 21, 50, 41, 60', best: '-2, 1, -3, 4, -1, 2, 1, -5, 4' })[v.s('how')]), at1st(num('n', 'Length or sum', 8, 1, 24, v => !/lis|best/.test(v.s('how'))), v => ({ rod: 8, coins: 11, ways: 11, subset: 9 })[v.s('how')]), tick('same', 'Equal ones may follow each other', false, v => v.s('how') === 'lis')], draw: small },
  { id: 'obst', name: 'Best search tree', in: 'algo', words: 'optimal binary search tree obst dynamic programming frequency probability cost', answers: true, asks: [text('k', 'Keys, in order', '10, 20, 30, 40'), text('f', 'How often each is looked for', '4, 2, 6, 3')], draw: searchTree },
  { id: 'sets', name: 'Sets that are joined', in: 'algo', also: ['ds'], words: 'disjoint set union find rank size path compression kruskal forest', answers: true, asks: [text('e', 'Elements', '1 2 3 4 5 6 7 8'), long('s', 'Steps', 'join 1 2, join 3 4, join 2 4, join 5 6, join 6 7, join 4 7, find 7', 'As in join 1 2, find 4'), pick('by', 'On top stays', 'rank', [['rank', 'the taller tree’s root'], ['size', 'the larger one’s'], ['first', 'the first one’s']]), tick('flat', 'Searches shorten the way', false), tick('steps', 'Every step', false)], draw: setsOf },
  { id: 'loops', name: 'How often a loop runs', in: 'algo', words: 'time complexity nested loops for while count iterations asymptotic big o theta log n analysis', answers: true, asks: [long('code', 'Loops, a line each', 'for (i = n/2; i <= n; i++)\nfor (j = 2; j <= n; j = j * 2)\nk = k + n/2', 'Each one is inside the one before it. i = 1 to n step 2 will do as well'), num('n', 'n', 16, 1, 4096)], draw: loopsOf },
  { id: 'mcm', name: 'Matrix chain', in: 'algo', words: 'matrix chain multiplication dynamic programming parenthesis scalar', answers: true, asks: [text('p', 'Dimensions', '10, 30, 5, 60, 8', 'The matrices are 10 × 30, 30 × 5 and so on.')], draw: mcm },
  { id: 'floyd', name: 'All shortest paths, Floyd–Warshall', in: 'algo', words: 'all pairs dynamic programming matrix intermediate', answers: true, asks: GRAPH('1->2 3, 1->3 8, 2->4 1, 3->2 4, 4->1 2, 4->3 -5'), draw: allPairs },
  { id: 'fknap', name: 'Fractional knapsack', in: 'algo', words: 'greedy ratio', answers: true, asks: [text('w', 'Weights', '10, 20, 30'), text('v', 'Values', '60, 100, 120'), text('W', 'Room', '50')], draw: share },
  { id: 'jobs', name: 'Jobs with deadlines', in: 'algo', words: 'job sequencing greedy profit schedule', answers: true, asks: [text('p', 'Profits', '100, 19, 27, 25, 15'), text('t', 'Deadlines', '2, 1, 2, 1, 3')], draw: jobs },
  { id: 'activity', name: 'Activity selection', in: 'algo', words: 'greedy interval scheduling meeting rooms', answers: true, asks: [text('v', 'Activities', 'A 1-4, B 3-5, C 0-6, D 5-7, E 3-9, F 5-9, G 6-10, H 8-11')], draw: intervals },
  { id: 'huffman', name: 'Huffman coding', in: 'algo', words: 'greedy prefix code tree entropy compression', answers: true, asks: [text('v', 'Symbols', 'a 45, b 13, c 12, d 16, e 9, f 5')], draw: huff },
  { id: 'shortest', name: 'Shortest paths from one node', in: 'algo', also: ['cn'], words: 'dijkstra bellman ford relaxation link state routing negative weight', answers: true, asks: [pick('how', 'Method', 'dij', [['dij', 'Dijkstra'], ['bf', 'Bellman–Ford']]), ...GRAPH(W_GRAPH), tick('to', 'One-way edges', false), text('from', 'From', 'A')], draw: shortest },
  { id: 'mst', name: 'Minimum spanning tree', in: 'algo', words: 'kruskal prim greedy mst weight', answers: true, asks: [pick('how', 'Method', 'kruskal', [['kruskal', 'Kruskal'], ['prim', 'Prim']]), ...GRAPH(W_GRAPH), text('from', 'From', 'A', undefined, v => v.s('how') === 'prim')], draw: spanning },
  { id: 'strong', name: 'Strongly connected parts', in: 'algo', also: ['maths'], words: 'scc strongly connected components kosaraju tarjan condensation directed graph reachable', answers: true, asks: GRAPH('A->B, B->C, C->A, C->D, D->E, E->F, F->D, G->F, G->H'), draw: parted },
  { id: 'topo', name: 'Topological order', in: 'algo', words: 'dag kahn indegree directed acyclic ordering count', answers: true, asks: GRAPH('A->C, B->C, B->D, C->E, D->F, E->H, E->F, F->G'), draw: topological },
  { id: 'facts', name: 'Colouring, matching, Euler, Hamilton', in: 'maths', also: ['algo'], words: 'graph theory chromatic number bipartite perfect matching articulation point bridge cut vertex circuit', answers: true, asks: [pick('kind', 'Graph', 'own', [['own', 'From its edges'], ['K', 'Complete'], ['C', 'Cycle'], ['W', 'Wheel'], ['KK', 'Complete bipartite'], ['Q', 'Cube'], ['X', 'Petersen']]), long('e', 'Edges', 'A-B, B-C, C-D, D-E, E-A, B-E, C-F', 'As in A-B, B-C', v => v.s('kind') === 'own'), num('n', 'Nodes', 5, 2, 10, v => !/own|X|Q/.test(v.s('kind'))), num('q', 'Directions', 3, 1, 4, v => v.s('kind') === 'Q'), num('m', 'On the other side', 3, 1, 6, v => v.s('kind') === 'KK'), pick('show', 'Show', 'colour', [['colour', 'the colours'], ['match', 'the matching']])], draw: facts },
]
export { wordsOf }
