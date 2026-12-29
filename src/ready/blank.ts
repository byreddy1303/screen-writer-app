// Forms with nothing in them, for a question that is worked out by hand. Their cells are large enough to write in with a pen.
import type { Figure } from './catalogue'
import { net, ring, trunk, type Twig } from './plot'
import { letters, neat, num, pick, sum, text, tick, upTo, wordsOf } from './read'
import { Draw, Oops, sub, wide, type Cell, type XY } from './scene'

const parts = (s: string) => s.split(',').map(x => x.trim())
/** Some empty rows. */
const rowsOf = (rows: number, cols: number): Cell[][] => upTo(rows).map(() => new Array<Cell>(cols).fill(null))
const small = { size: 12, c: 'faint' } as const

/** A table with its headings, or a grid with names down its side. */
const headed: Figure['draw'] = (v, d) => {
  const cols = parts(v.s('cols')), n = v.n('rows')
  if (cols.length > 14) throw new Oops('Up to 14 columns fit.')
  d.table({ head: v.b('n') ? ['', ...cols] : cols, w: [...(v.b('n') ? [34] : []), ...cols.map(s => Math.max(50, Math.min(230, wide(s, 14, true) + 46)))], h: 34, cells: rowsOf(n, cols.length).map((r, i) => (v.b('n') ? [String(i + 1), ...r] : r)) })
}
const gantt: Figure['draw'] = (v, d) => {
  const a = v.n('from'), n = v.n('n'), names = parts(v.s('rows')).filter(Boolean), rows = Math.max(1, names.length), w = Math.max(11, Math.min(40, 700 / n)), H = 42, left = Math.max(0, ...names.map(s => wide(s, 14, true) + 14)), every = w < 17 ? 5 : 1
  upTo(rows).forEach(r => { const y = r * (H + 14); if (names[r]) d.word(names[r], left - 12, y + H / 2, { at: 'end', size: 14, bold: true }); d.rect(left, y, n * w, H, { r: 0 }); upTo(n - 1).forEach(i => d.line([left + (i + 1) * w, y + H], [left + (i + 1) * w, y + H + ((a + i + 1) % 5 ? 4 : 7)], { w: 1 })) })
  upTo(n + 1).forEach(i => { if ((a + i) % every === 0) d.word(String(a + i), left + i * w, (rows - 1) * (H + 14) + H + 17, { size: 12, c: (a + i) % 5 ? 'faint' : 'ink' }) })
}
const procs: Figure['draw'] = (v, d) => {
  const n = v.n('n'), k = v.s('kind'), t = d.table({ head: ['Process', 'Arrival', ...(k === 'io' ? ['CPU', 'I/O', 'CPU'] : ['Burst']), ...(k === 'rank' ? ['Priority'] : []), 'Completion', 'Turnaround', 'Waiting', ...(v.b('resp') ? ['Response'] : [])], w: 58, h: 34, cells: upTo(n).map(i => [`P${i + 1}`, ...new Array<Cell>((k === 'io' ? 7 : k === 'rank' ? 6 : 5) + (v.b('resp') ? 1 : 0)).fill(null)]) })
  if (v.b('line')) { const L = new Draw(); L.rect(0, 0, Math.max(t.w, 560), 42, { r: 0 }); d.add(L, 0, t.h + 26) }
}
const frames: Figure['draw'] = (v, d) => { const n = v.n('n'), refs = wordsOf(v.s('v')), c = refs.length || v.n('refs'); if (c > 30) throw new Oops('Up to 30 pages fit.'); d.table({ side: ['Page', ...upTo(n).map(i => `Frame ${i + 1}`), 'Fault'], corner: '', w: c > 22 ? 26 : 32, h: 32, cells: upTo(n + 2).map(r => upTo(c).map((_, i): Cell => (r === 0 && refs[i] ? { given: refs[i], bold: true } : null))) }) }
const pipe: Figure['draw'] = (v, d) => { const names = wordsOf(v.s('names')), n = v.n('n'); d.table({ head: upTo(v.n('c')).map(i => String(i + 1)), side: upTo(n).map(i => names[i] ?? sub('I', i + 1)), corner: '', w: 40, h: 34, cells: rowsOf(n, v.n('c')) }) }
const bitrow: Figure['draw'] = (v, d) => {
  const n = v.n('n'), r = v.n('rows'), g = v.n('by'), w = n > 20 ? 24 : 34, names = parts(v.s('names')).filter(Boolean), left = Math.max(0, ...names.map(s => wide(s, 14, true) + 14)), X = (i: number) => left + i * w + (g ? Math.floor((i + ((g - (n % g)) % g)) / g) * 8 : 0)
  upTo(n).forEach(i => d.word(String(n - 1 - i), X(i) + w / 2, -11, { size: 11.5, c: 'faint' }))
  upTo(r).forEach(k => { const y = k * 46; if (names[k]) d.word(names[k], left - 12, y + 19, { at: 'end', size: 14, bold: true }); upTo(n).forEach(i => d.rect(X(i), y, w, 38, { r: 0, w: 1.2 }).slot(`b${k}-${i}`, X(i), y, w, 38, { cycle: ['0', '1'] })) })
}
const octets: Figure['draw'] = (v, d) => {
  const n = v.n('n'), w = 21, o = 8 * w + 16
  upTo(n).forEach(r => { const y = r * 78; upTo(4).forEach(k => { d.line([k * o + 44, y + 20], [k * o + 8 * w - 44, y + 20], { c: 'faint', dash: true, w: 1 }); if (k < 3) d.word('.', k * o + 8 * w + 8, y + 16, { size: 20, bold: true }); d.grid(k * o, y + 28, upTo(8).map(() => w), [32]); upTo(8).forEach(i => d.slot(`o${r}-${k * 8 + i}`, k * o + i * w, y + 28, w, 32, { cycle: ['0', '1'] })) }) })
  upTo(8).forEach(i => d.word(String(2 ** (7 - i)), i * w + w / 2, n * 78 - 8, { size: 10, c: 'faint' }))
}
const fields: Figure['draw'] = (v, d) => {
  const list = parts(v.s('f')).filter(Boolean).map(s => { const m = s.match(/^(.*?)\s*(\d+)?$/)!; return { s: m[1] || s, n: m[2] ? +m[2] : null } }), all = sum(list.map(f => f.n ?? 0)), W = 620
  if (!list.length) throw new Oops('Type the names, such as Tag, Set, Offset.')
  const w = list.map(f => Math.max(wide(f.s, 15, true) + 22, f.n && all ? (W * f.n) / all : W / list.length)); let x = 0
  if (v.s('name')) d.word(v.s('name'), sum(w) / 2, -14, { size: 14, bold: true })
  list.forEach((f, i) => { d.rect(x, 0, w[i], 42, { r: 0, fill: i % 2 ? undefined : 'tint' }).word(f.s, x + w[i] / 2, 21, { bold: true }).slot(`w${i}`, x + 6, 48, w[i] - 12, 26, { ...(f.n && { given: `${f.n} bits` }), line: true, size: 14 }); x += w[i] })
}
const claims: Figure['draw'] = (v, d) => {
  const n = v.n('n'), m = v.n('m'), P = upTo(n).map(i => `P${i}`), R = letters(m); let x = 0
  for (const s of ['Allocation', 'Max', 'Need']) { const D = new Draw(), t = D.table({ head: R, side: P, corner: '', w: 32, h: 32, cells: rowsOf(n, m) }); d.word(s, x + t.w / 2, -14, { size: 14, bold: true, c: 'key' }); d.add(D, x, 0, false, s[0]); x += t.w + 26 }
  const D = new Draw(), t = D.table({ head: R, w: 32, h: 32, cells: rowsOf(n + 1, m) }); d.word('Available', x + t.w / 2, -14, { size: 14, bold: true, c: 'key' }); d.add(D, x, 0, false, 'V'); d.word('Order', 0, (n + 1) * 32 + 28, { at: 'start', size: 14, bold: true }).line([50, (n + 1) * 32 + 38], [Math.max(420, x), (n + 1) * 32 + 38], { c: 'hair', w: 1 })
}
const beside: Figure['draw'] = (v, d) => { const who = parts(v.s('who')).filter(Boolean); if (who.length > 8) throw new Oops('Up to 8 fit side by side.'); d.table({ head: who, w: 112, h: 32, cells: rowsOf(v.n('n'), who.length) }) }
const costs: Figure['draw'] = (v, d) => {
  const n = v.n('n'), k = v.n('k'), own = wordsOf(v.s('names')), N = upTo(n).map(i => own[i] ?? (v.s('by') === 'num' ? String(i + 1) : letters(n)[i])); let x = 0, y = 0
  upTo(k).forEach(i => { const D = new Draw(), t = D.table({ head: N, side: N, corner: '', w: 38, h: 34, cells: upTo(n).map(r => upTo(n).map((c): Cell => (v.b('zero') && r === c ? '0' : null))) }); if (x && x + t.w > 780) { x = 0; y += t.h + 34 } if (k > 1) d.word(sub('D', i), x + t.w / 2, y - 13, { size: 14, bold: true, c: 'key' }); d.add(D, x, y); x += t.w + 28 })
}
const dp: Figure['draw'] = (v, d) => {
  const a = v.s('a'), b = v.s('b'), r = a ? a.length : v.n('r'), c = b ? b.length : v.n('c'), w = c > 14 ? 30 : 38, h = 34
  if (r > 20 || c > 20) throw new Oops('Up to 20 letters fit each way.')
  const cols = [w, w, ...upTo(c).map(() => w)], rows = [h, h, ...upTo(r).map(() => h)]
  d.rect(0, 0, sum(cols), h, { w: 0, r: 0, fill: 'tint' }).rect(0, h, w, sum(rows) - h, { w: 0, r: 0, fill: 'tint' })
  upTo(c + 1).forEach(i => d.word(String(i), (i + 1.5) * w, -10, { ...small })); upTo(r + 1).forEach(i => d.word(String(i), -11, (i + 1.5) * h, { ...small }))
  upTo(r + 2).forEach(i => upTo(c + 2).forEach(j => d.slot(`${i}-${j}`, j * w, i * h, w, h, { bold: !i || !j, ...(i === 0 && j > 1 && b && { given: b[j - 2] }), ...(j === 0 && i > 1 && a && { given: a[i - 2] }), ...(i === 1 && j > 0 && v.b('zero') && { given: '0' }), ...(j === 1 && i > 0 && v.b('zero') && { given: '0' }) }))); d.grid(0, 0, cols, rows)
}
const talk: Figure['draw'] = (v, d) => { const who = parts(v.s('who')).filter(Boolean), H = v.n('h') * 40, W = who.length > 2 ? 190 : 300; if (who.length > 6) throw new Oops('Up to 6 fit.'); who.forEach((s, i) => { const w = wide(s, 15, true) / 2 + 14; d.rect(i * W - w, 0, 2 * w, 30, { fill: 'tint' }).word(s, i * W, 15, { bold: true }).line([i * W, 30], [i * W, 30 + H], { w: 1.6 }) }); if (v.b('ticks')) upTo(v.n('h')).forEach(i => d.line([-5, 30 + (i + 1) * 40], [5, 30 + (i + 1) * 40], { w: 1 })) }
const numline: Figure['draw'] = (v, d) => { const a = v.n('a'), b = v.n('b'), n = b - a; if (n < 1) throw new Oops('It has to end after it begins.'); const w = Math.max(16, 660 / n), every = w < 24 ? 5 : 1; d.arrow([-26, 0], [n * w + 26, 0], { c: 'ink', w: 1.8, head: 'both' }); upTo(n + 1).forEach(i => { const big = (a + i) % 5 === 0; d.line([i * w, big ? -8 : -5], [i * w, big ? 8 : 5], { c: 'ink', w: 1.4 }); if ((a + i) % every === 0) d.word(String(a + i).replace('-', '−'), i * w, 21, { size: 13 }) }) }
const track: Figure['draw'] = (v, d) => { const last = v.n('last'), at = wordsOf(v.s('at')).map(Number).filter(x => x >= 0 && x <= last), W = 700, X = (t: number) => (t / last) * W, H = v.n('h') * 34; d.line([0, 0], [W, 0], { c: 'ink', w: 1.8 }); [0, last].forEach(t => d.line([X(t), -8], [X(t), 8], { c: 'ink', w: 1.6 }).word(String(t), X(t), -20, { size: 13, bold: true })); [...at].sort((a, b) => a - b).forEach((t, i, l) => { if (t && t !== last) d.line([X(t), -5], [X(t), 5], { c: 'ink', w: 1.4 }).word(String(t), X(t), i && X(t) - X(l[i - 1]) < 24 && i % 2 ? -34 : -20, { size: 13 }); d.line([X(t), 8], [X(t), H], { c: 'hair', w: 1, dash: true }) }); d.line([0, H], [W, H], { c: 'hair', w: 1 }) }
const dial: Figure['draw'] = (_v, d) => { d.oval(0, 0, 104, 104, { c: 'ink', w: 2 }); upTo(60).forEach(i => { const t = (i * Math.PI) / 30, a = i % 5 ? 99 : 94; d.line([Math.sin(t) * a, -Math.cos(t) * a], [Math.sin(t) * 104, -Math.cos(t) * 104], { w: i % 5 ? 0.9 : 1.8, c: 'ink' }) }); upTo(12).forEach(i => { const t = (i * Math.PI) / 6; d.word(String(i || 12), Math.sin(t) * 81, -Math.cos(t) * 81, { size: 16, bold: true }) }); d.dot(0, 0, { r: 3.5, c: 'ink' }) }
const nodes: Figure['draw'] = (v, d) => { const own = wordsOf(v.s('names')), n = own.length || v.n('n'); if (n > 16) throw new Oops('Up to 16 nodes fit.'); const as = v.s('by'), names = upTo(n).map(i => own[i] ?? (as === 'none' ? '' : as === 'num' ? String(i + 1) : letters(n)[i])), R = Math.max(74, n * 17), keys = upTo(n).map(i => `n${i}`); net(d, { at: v.s('how') === 'rows' ? upTo(n).map((i): XY => [(i % Math.ceil(n / 2)) * 112, Math.floor(i / Math.ceil(n / 2)) * 104]) : ring(n, R), names, keys, where: v.at, r: 20 }, []) }
const states: Figure['draw'] = (v, d) => { const n = v.n('n'), rows = v.n('rows'), per = Math.ceil(n / rows), last = v.n('final'), keys = upTo(n).map(i => `q${i}`), at = upTo(n).map((i): XY => [(i % per) * 118, Math.floor(i / per) * 112]); net(d, { at, names: upTo(n).map(i => (v.b('names') ? sub('q', i) : '')), keys, where: v.at, r: 23, start: 0, final: i => i >= n - last }, []) }
const branches: Figure['draw'] = (v, d) => {
  const a = v.n('a'), b = v.n('b'), h = 46, H = a * b * h; d.dot(0, H / 2, { r: 4 })
  upTo(a).forEach(i => { const y = (i + 0.5) * b * h; d.line([4, H / 2], [128, y]).slot(`p${i}`, 46, (H / 2 + y) / 2 - 24, 44, 20, { size: 13, c: 'key', line: true }).slot(`s${i}`, 132, y - 14, 74, 28, { line: true }); upTo(b).forEach(j => { const Y = (i * b + j + 0.5) * h; d.line([210, y], [330, Y]).slot(`p${i}-${j}`, 250, (y + Y) / 2 - 23, 44, 20, { size: 13, c: 'key', line: true }).slot(`s${i}-${j}`, 334, Y - 14, 74, 28, { line: true }).slot(`r${i}-${j}`, 426, Y - 14, 96, 28, { line: true }) }) })
}
const ktree: Figure['draw'] = (v, d) => { const k = v.n('k'), n = v.n('n'); if (k ** (n - 1) > 64) throw new Oops('That is too wide. Take a level or a child away.'); const go = (l: number): Twig => ({ s: '', box: v.b('box'), ...(l < n && { kids: upTo(k).map(() => go(l + 1)) }) }); trunk(d, go(1), { r: 17, tall: 62, gap: k ** (n - 1) > 20 ? 8 : 14 }) }
const wide32: Figure['draw'] = (v, d) => { const w = 20, r = v.n('r'), h = 38; for (const b of [0, 8, 16, 24, 31]) d.word(String(b), (b + 0.5) * w, -11, { ...small }); upTo(33).forEach(i => d.line([i * w, 0], [i * w, i % 8 ? -3 : -6], { w: 1, c: 'faint' })); d.grid(0, 0, [32 * w], upTo(r).map(() => h)); if (v.b('half')) upTo(r).forEach(i => d.line([16 * w, i * h], [16 * w, (i + 1) * h], { w: 1, c: 'faint', dash: true })) }
const triangle: Figure['draw'] = (v, d) => {
  const n = v.n('n'), up = v.s('kind'), s = 48, h = 38
  if (up === 'steps') { upTo(n).forEach(r => { d.word(String(n - r), -14, (r + 0.5) * h, { ...small }); upTo(r + 1).forEach(i => d.rect(i * s, r * h, s, h, { r: 0, w: 1.3 }).slot(`t${r}-${i}`, i * s, r * h, s, h)) }); upTo(n).forEach(i => d.slot(`w${i}`, i * s, n * h + 3, s, 28, { bold: true, line: true })); return }
  upTo(n).forEach(i => { d.word(String(i + 1), (i + 0.5) * s, -11, { size: 13, bold: true }).word(String(i + 1), -14, (i + 0.5) * h, { size: 13, bold: true }); upTo(n).forEach(j => (up === 'upper' ? j >= i : j <= i) && d.rect(j * s, i * h, s, h, { r: 0, w: 1.3 }).slot(`t${i}-${j}`, j * s, i * h, s, h)) })
}
const bnode: Figure['draw'] = (v, d) => {
  const k = v.n('k'), kids = v.n('kids'), leaf = v.b('leaf'), W = k * 44 + (k + 1) * 15, one = (D: Draw, id: string, x: number, y: number) => { upTo(k + 1).forEach(i => { const X = x + i * 59; D.rect(X, y, 15, 36, { w: 0, r: 0, fill: 'tint' }); if (i < k) D.line([X + 15, y], [X + 15, y + 36], { w: 1 }).slot(`${id}-${i}`, X + 15, y, 44, 36); if (i) D.line([X, y], [X, y + 36], { w: 1 }) }); D.rect(x, y, W, 36, { r: 3 }) }
  const gap = 24, all = kids * W + (kids - 1) * gap, x0 = kids ? (all - W) / 2 : 0; one(d, 'r', x0, 0)
  upTo(kids).forEach(i => { const x = i * (W + gap); one(d, `k${i}`, x, 104); d.arrow([x0 + i * 59 + 7.5, 30], [x + W / 2, 102], { w: 1.3 }); if (leaf && i < kids - 1) d.arrow([x + W, 122], [x + W + gap, 122], { w: 1.3 }) })
}
const slots: Figure['draw'] = (v, d) => { const m = v.n('m'), c = v.n('chain'), h = 34; upTo(m).forEach(i => { d.word(String(i), -13, (i + 0.5) * h, { size: 13, c: 'faint' }).slot(`s${i}`, 0, i * h, c ? 34 : 86, h); upTo(c).forEach(j => { const x = 62 + j * 92; d.arrow([j ? x - 28 : 26, (i + 0.5) * h], [x, (i + 0.5) * h], { w: 1.2, c: 'faint' }).rect(x, i * h + 4, 46, h - 8, { r: 2, w: 1.1, c: 'faint' }).rect(x + 46, i * h + 4, 18, h - 8, { r: 2, w: 1.1, c: 'faint' }).slot(`c${i}-${j}`, x, i * h + 4, 46, h - 8) }) }); d.grid(0, 0, [c ? 34 : 86], upTo(m).map(() => h)) }
const ways: Figure['draw'] = (v, d) => { const s = v.n('s'), w = v.n('w'); d.table({ head: upTo(w).map(i => (w === 1 ? 'Line' : `Way ${i}`)), side: upTo(s).map(i => (w === 1 ? String(i) : `Set ${i}`)), corner: '', w: w > 4 ? 66 : 96, h: 36, cells: rowsOf(s, w) }) }
const brackets: Figure['draw'] = (v, d) => {
  const r = v.n('r'), c = v.n('c'), k = v.n('k'), w = 46, h = 38, between = [...v.s('signs')].filter(x => x !== ' '); let x = 0
  upTo(k).forEach(i => { const W = c * w + 12, H = r * h; d.path([[x + 9, 0], [x, 0], [x, H], [x + 9, H]], { c: 'ink', w: 2 }).path([[x + W - 9, 0], [x + W, 0], [x + W, H], [x + W - 9, H]], { c: 'ink', w: 2 }); if (v.b('bar') && c > 1) d.line([x + 6 + (c - 1) * w, 2], [x + 6 + (c - 1) * w, H - 2], { c: 'faint', w: 1.2 }); upTo(r).forEach(a => upTo(c).forEach(b => d.slot(`m${i}-${a}-${b}`, x + 6 + b * w, a * h, w, h))); x += W + 18; if (i < k - 1) { d.word(between[i] ?? (i === k - 2 ? '=' : '×'), x + 6, H / 2, { size: 19 }); x += 30 } })
}
const moves: Figure['draw'] = (v, d) => { const s = wordsOf(v.s('abc')), n = v.n('n'); if (s.length > 10) throw new Oops('Up to 10 symbols fit.'); d.table({ head: [...s, ...(v.b('out') ? ['Output'] : [])], side: upTo(n).map(i => (v.s('names') === 'abc' ? letters(n)[i] : v.s('names') === 'num' ? String(i) : sub('q', i))), corner: 'State', w: 78, h: 34, cells: rowsOf(n, s.length + (v.b('out') ? 1 : 0)) }) }
const compare: Figure['draw'] = (v, d) => { const c = parts(v.s('c')).filter(Boolean), about = parts(v.s('about')), n = Math.max(v.n('n'), about.filter(Boolean).length); if (c.length > 5) throw new Oops('Up to 5 fit beside each other.'); d.table({ head: ['', ...c], w: [130, ...c.map(() => Math.max(150, 560 / c.length))], h: 40, cells: upTo(n).map((i): Cell[] => [{ given: about[i] ?? '', bold: true, at: 'start' }, ...c.map(() => null)]) }) }
const boxes: Figure['draw'] = (v, d) => { const own = parts(v.s('names')).filter(Boolean), n = own.length || v.n('n'), a = +v.s('base'); upTo(n).forEach(i => { const y = i * 44; d.slot(`n${i}`, 0, y, 62, 34, { ...(own[i] && { given: own[i] }), bold: true, at: 'end' }).rect(68, y, 96, 34, { r: 2 }).slot(`v${i}`, 68, y, 96, 34); if (v.s('base') && Number.isFinite(a)) d.word(neat(a + i * v.n('size')), 172, y + 17, { at: 'start', ...small }) }) }
const dots: Figure['draw'] = (v, d) => { const c = v.n('c'), r = v.n('r'), iso = v.s('kind') === 'iso', s = 26, h = iso ? (s * Math.sqrt(3)) / 2 : s; upTo(r).forEach(y => upTo(c - (iso && y % 2 ? 1 : 0)).forEach(x => d.dot((x + (iso && y % 2 ? 0.5 : 0)) * s, y * h, { r: 1.7, c: 'faint' }))) }

const HEADS = (id: string, name: string, words: string, cols: string, rows: number, nums = false): Figure => ({ id, name, in: 'blank', words, asks: [text('cols', 'Headings', cols, 'Parted by commas'), num('rows', 'Rows', rows, 1, 30), tick('n', 'Number the rows', nums)], draw: headed })
export const BLANK: Figure[] = [
  HEADS('heads', 'Table with headings', 'columns rows any custom', 'Name, Value, Remarks', 6),
  { id: 'gantt', name: 'Timeline', in: 'blank', words: 'gantt chart scheduling cpu io round robin srtf time axis', asks: [num('n', 'Units of time', 20, 2, 60), num('from', 'Starts at', 0, 0, 100), text('rows', 'Rows', '', 'Left empty for one. As in CPU, I/O')], draw: gantt },
  { id: 'procs', name: 'Table of processes', in: 'blank', words: 'arrival burst completion turnaround waiting response priority scheduling cpu', asks: [num('n', 'Processes', 4, 1, 12), pick('kind', 'With', 'plain', [['plain', 'one burst'], ['rank', 'a priority'], ['io', 'I/O between']]), tick('resp', 'Response time', true), tick('line', 'A timeline under it', true)], draw: procs },
  { id: 'pageframes', name: 'Page frames', in: 'blank', words: 'page replacement fifo lru optimal reference string faults memory', asks: [num('n', 'Frames', 3, 1, 8), num('refs', 'References', 14, 2, 30, v => !v.s('v')), text('v', 'Reference string', '', 'If you like it typed: 7 0 1 2 0 3')], draw: frames },
  { id: 'claims', name: 'Tables for the banker', in: 'blank', words: 'bankers algorithm allocation max need available deadlock safe', asks: [num('n', 'Processes', 5, 1, 8), num('m', 'Kinds of resource', 3, 1, 5)], draw: claims },
  { id: 'beside', name: 'Side by side, step by step', in: 'blank', words: 'schedule transactions interleaving processes semaphores critical section t1 t2 read write', asks: [text('who', 'Columns', 'T1, T2, T3'), num('n', 'Rows', 10, 2, 30)], draw: beside },
  { id: 'pipe', name: 'Pipeline', in: 'blank', words: 'cycles stages if id ex mem wb stall hazard forwarding', asks: [num('n', 'Instructions', 5, 1, 14), num('c', 'Clock cycles', 12, 3, 18), text('names', 'Their names', '', 'As in ADD SUB LW')], draw: pipe },
  { id: 'fields', name: 'Address or instruction, in fields', in: 'blank', words: 'tag set index offset cache virtual page number opcode rs rt immediate sign exponent mantissa subnet format', asks: [text('f', 'Fields', 'Tag, Set, Offset', 'With their bits if they are known: Tag 18, Set 9, Offset 5'), text('name', 'What it is', '')], draw: fields },
  { id: 'bitrow', name: 'Rows of bits', in: 'blank', words: 'binary number register byte word twos complement 2s adder carry shift', asks: [num('n', 'Bits', 8, 1, 32), num('rows', 'Rows', 1, 1, 8), num('by', 'In groups of', 4, 0, 16), text('names', 'Names', '', 'Of the rows, as in A, B, Sum')], draw: bitrow },
  { id: 'octets', name: 'IP address in bits', in: 'blank', words: 'subnet mask cidr network host ipv4 longest prefix binary', asks: [num('n', 'Addresses', 2, 1, 6)], draw: octets },
  { id: 'ways', name: 'Cache, sets and ways', in: 'blank', words: 'associative direct mapped lines blocks lru', asks: [num('s', 'Sets', 4, 1, 16), num('w', 'Lines in a set', 2, 1, 8)], draw: ways },
  { id: 'wide32', name: 'Header, 32 bits wide', in: 'blank', words: 'packet segment datagram ip tcp fields', asks: [num('r', 'Rows', 5, 1, 12), tick('half', 'Marked in the middle', true)], draw: wide32 },
  { id: 'talk', name: 'Messages between two or more', in: 'blank', words: 'sequence sender receiver client server handshake sliding window stop wait go back n arq timeline', asks: [text('who', 'Who', 'Sender, Receiver'), num('h', 'How long', 9, 2, 24), tick('ticks', 'Marks of time', false)], draw: talk },
  { id: 'costs', name: 'Cost matrix', in: 'blank', words: 'adjacency distance vector floyd warshall routing shortest paths n by n', asks: [num('n', 'Nodes', 5, 2, 10), num('k', 'How many of them', 1, 1, 6), text('names', 'Names', ''), pick('by', 'Named', 'abc', [['abc', 'A B C'], ['num', '1 2 3']], v => !v.s('names')), tick('zero', 'With 0 from each to itself', true)], draw: costs },
  { id: 'dptable', name: 'Table for dynamic programming', in: 'blank', words: 'lcs edit distance knapsack longest common subsequence memo grid', asks: [text('a', 'Letters down the side', ''), text('b', 'Letters on top', ''), num('r', 'Rows', 6, 1, 20, v => !v.s('a')), num('c', 'Columns', 7, 1, 20, v => !v.s('b')), tick('zero', 'Zeros to begin with', false)], draw: dp },
  { id: 'triangle', name: 'Triangle of cells', in: 'blank', words: 'cyk matrix chain optimal bst upper lower table filling dfa minimisation clustering', asks: [num('n', 'Size', 5, 2, 12), pick('kind', 'Shape', 'steps', [['steps', 'steps, as for CYK'], ['upper', 'upper half'], ['lower', 'lower half']])], draw: triangle },
  HEADS('parsing', 'Parsing, step by step', 'stack input action shift reduce ll lr', 'Stack, Input, Action', 10, true),
  HEADS('regsteps', 'Registers, step by step', 'booth multiplication division restoring accumulator', 'A, Q, Q_{-1}, What was done', 8, true),
  HEADS('disttab', 'Distances, step by step', 'dijkstra bellman ford prim shortest path bfs', 'Taken, A, B, C, D, E, F', 6),
  HEADS('hits', 'Cache or pages, address by address', 'tag set hit miss tlb offset frame', 'Address, Tag, Set, Offset, Hit or miss', 8),
  HEADS('closures', 'Closures of attributes', 'functional dependencies candidate key superkey', 'X, X⁺, Superkey?', 6),
  HEADS('quads', 'Quadruples', 'three address code triples intermediate', 'op, arg 1, arg 2, result', 8, true),
  { id: 'moves', name: 'Moves of an automaton', in: 'blank', words: 'transition table dfa nfa state next mealy moore', asks: [num('n', 'States', 4, 1, 14), text('abc', 'Symbols', 'a b'), pick('names', 'States are', 'q', [['q', 'q₀ q₁'], ['abc', 'A B'], ['num', '0 1']]), tick('out', 'With an output', false)], draw: moves },
  { id: 'states', name: 'Circles for states', in: 'blank', words: 'automaton dfa nfa diagram start final empty', asks: [num('n', 'States', 4, 1, 12), num('rows', 'Rows', 1, 1, 3), num('final', 'Final ones, at the end', 1, 0, 4), tick('names', 'With names', true)], draw: states },
  { id: 'nodes', name: 'Nodes of a graph', in: 'blank', words: 'vertices empty ring circle', asks: [num('n', 'Nodes', 6, 2, 16, v => !v.s('names')), pick('by', 'Named', 'abc', [['abc', 'A B C'], ['num', '1 2 3'], ['none', 'not at all']], v => !v.s('names')), text('names', 'Names of your own', ''), pick('how', 'They stand', 'ring', [['ring', 'in a ring'], ['rows', 'in two rows']])], draw: nodes },
  { id: 'ktree', name: 'Tree with many children', in: 'blank', words: 'recursion tree ternary b-tree game minimax k-ary levels', asks: [num('k', 'Children of each', 3, 1, 5), num('n', 'Levels', 3, 1, 6), tick('box', 'Boxes, not circles', false)], draw: ktree },
  { id: 'bnode', name: 'Nodes of a B or B+ tree', in: 'blank', words: 'btree index keys pointers order split leaf', asks: [num('k', 'Keys in a node', 3, 1, 6), num('kids', 'Nodes under it', 3, 0, 5, v => v.n('k') > 0), tick('leaf', 'Leaves joined up', true)], draw: bnode },
  { id: 'slots', name: 'Slots of a hash table', in: 'blank', words: 'chaining probing buckets collision', asks: [num('m', 'Slots', 10, 2, 24), num('chain', 'Boxes in a chain', 0, 0, 4)], draw: slots },
  { id: 'boxes', name: 'Boxes for variables', in: 'blank', words: 'memory pointers address c program trace stack call by reference', asks: [num('n', 'How many', 5, 1, 14, v => !v.s('names')), text('names', 'Names', '', 'As in a, p, q, arr[0]'), text('base', 'First address', '1000'), num('size', 'Bytes in each', 4, 1, 64, v => !!v.s('base'))], draw: boxes },
  { id: 'brackets', name: 'Matrices in brackets', in: 'blank', words: 'row reduction product determinant vector', asks: [num('r', 'Rows', 3, 1, 8), num('c', 'Columns', 3, 1, 8), num('k', 'How many', 1, 1, 4), text('signs', 'Between them', '× =', undefined, v => v.n('k') > 1), tick('bar', 'A line before the last column', false)], draw: brackets },
  { id: 'branches', name: 'Branches for chances', in: 'blank', words: 'probability tree bayes conditional total', asks: [num('a', 'First', 2, 2, 5), num('b', 'Then', 2, 2, 5)], draw: branches },
  { id: 'track', name: 'Way of a disk head', in: 'blank', words: 'fcfs sstf scan cscan look cylinders seek', asks: [num('last', 'Last cylinder', 199, 9, 9999), text('at', 'Requests', '', 'If you like them marked: 98 183 37 122'), num('h', 'Height', 7, 2, 20)], draw: track },
  { id: 'numline', name: 'Number line', in: 'blank', words: 'integers interval inequality', asks: [num('a', 'From', -5, -100, 100), num('b', 'To', 5, -99, 160)], draw: numline },
  { id: 'dial', name: 'Clock without hands', in: 'blank', words: 'face time angle', draw: dial },
  { id: 'dots', name: 'Dots to draw on', in: 'blank', words: 'isometric cubes solids spatial square lattice paper', asks: [pick('kind', 'Dots', 'iso', [['iso', 'for solids'], ['square', 'in squares']]), num('c', 'Across', 16, 3, 30), num('r', 'Down', 12, 3, 40)], draw: dots },
  { id: 'compare', name: 'Compare side by side', in: 'blank', words: 'differences versus vs revision summary', asks: [text('c', 'What', 'TCP, UDP', 'Parted by commas'), num('n', 'Rows', 6, 1, 20), text('about', 'By', '', 'As in Connection, Order, Header')], draw: compare },
]
