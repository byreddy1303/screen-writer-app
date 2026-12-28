import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cutIn, gapsIn } from '../../src/pages/parting.ts'
import { A4, brief, LONGEST, partsOf, plan, range, type Leaf, type Options, type Part } from '../../src/pages/plan.ts'

const slide = (n: number, notes: [number, number][] = []): Part => ({ slide: String(n), w: 960, h: 540, notes: notes.map(([w, h], i) => ({ key: `+notes-${n}-${i}`, w, h })) })
const usual: Options = { where: 'after', paper: 'same', per: 'fit', lines: false, numbers: false, title: false, front: false }
const parts = [slide(1, [[960, 540]]), slide(2), slide(3, [[1300, 900], [960, 540]])]
const keys = (l: Leaf[]) => l.map(p => p.boxes.map(b => b.key).join('+'))
/** Nothing runs off its page or over another box, and nothing is squashed. */
const sound = (l: Leaf[], shapes = new Map(parts.flatMap(p => [[p.slide, p.w / p.h] as const, ...p.notes.map(n => [n.key, n.w / n.h] as const)]))) => {
  for (const p of l) for (const [i, b] of p.boxes.entries()) {
    assert.ok(b.x >= -0.01 && b.y >= -0.01 && b.x + b.w <= p.w + 0.01 && b.y + b.h <= p.h + 0.01, `on the page: ${JSON.stringify([b, p.w, p.h])}`)
    if (b.key) assert.ok(Math.abs((b.w / b.h) * (b.part ? b.part.to - b.part.from : 1) - shapes.get(b.key)!) < 0.001, 'in its own shape')
    for (const o of p.boxes.slice(i + 1)) assert.ok(b.x + b.w <= o.x + 0.01 || o.x + o.w <= b.x + 0.01 || b.y + b.h <= o.y + 0.01 || o.y + o.h <= b.y + 0.01, 'apart')
  }
}

test('notes go after each slide, beside it, below it, at the end, alone, or not at all', () => {
  assert.deepEqual(keys(plan(parts, usual)), ['1', '+notes-1-0', '2', '3', '+notes-3-0', '+notes-3-1'])
  const at = (where: Options['where']) => keys(plan(parts, { ...usual, where }))
  assert.deepEqual(at('beside'), ['1++notes-1-0', '2', '3++notes-3-0++notes-3-1']); assert.deepEqual(at('below'), at('beside'))
  assert.deepEqual(at('end'), ['1', '2', '3', '+notes-1-0', '+notes-3-0', '+notes-3-1']); assert.deepEqual(at('only'), ['+notes-1-0', '+notes-3-0', '+notes-3-1']); assert.deepEqual(at('none'), ['1', '2', '3'])
  const l = plan(parts, usual); assert.deepEqual([l[0].w, l[0].h], [960, 540], 'nothing is added round a slide by itself'); assert.deepEqual([l[4].w, l[4].h], [1300, 900])
})

test('every way of laying them out keeps each thing whole, in shape, and off the others', () => {
  for (const where of ['after', 'beside', 'below', 'end', 'only', 'none'] as const) for (const paper of ['same', 'a4'] as const) for (const per of ['fit', 1, 2, 4, 6] as const) for (const extra of [false, true]) {
    const l = plan(parts, { ...usual, where, paper, per, numbers: extra, title: extra, lines: extra }); sound(l)
    const want = where === 'none' ? 3 : where === 'only' ? 3 : 6, blanks = extra && /after|beside|below/.test(where) ? 1 : 0
    assert.equal(l.reduce((n, p) => n + p.boxes.length, 0), want + blanks, `${where} ${paper} ${per}`)
    if (paper === 'a4') assert.ok(l.every(p => Math.abs(Math.min(p.w, p.h) - A4.w) < 0.01))
  }
})

test('wide slides stand under each other on an upright page; many to a page fill it', () => {
  const many = Array.from({ length: 9 }, (_, i) => slide(i + 1)), fit = plan(many, { ...usual, where: 'none', paper: 'a4' }); assert.equal(fit.length, 5); assert.ok(fit[0].h > fit[0].w)
  assert.equal(plan(many, { ...usual, where: 'none', paper: 'a4', per: 4 }).length, 3); assert.equal(plan(many, { ...usual, where: 'none', paper: 'a4', per: 6 }).length, 2); assert.equal(plan(many, { ...usual, where: 'none', paper: 'a4', per: 1 })[0].w > 800, true, 'one wide slide lies on its side')
})

test('a long note goes on from page to page, every part of it once, no smaller than the slides', () => {
  const long = [slide(1, [[960, 2700]]), slide(2), slide(3), slide(4, [[960, 540], [1200, 9000]]), slide(5)], shapes = new Map(long.flatMap(p => [[p.slide, p.w / p.h] as const, ...p.notes.map(n => [n.key, n.w / n.h] as const)]))
  // Parted only at every hundredth, as if there were a line of words between.
  const cut = (_k: string, _from: number, to: number) => Math.floor(to * 100) / 100
  for (const where of ['after', 'beside', 'below', 'end', 'only'] as const) for (const per of ['fit', 1, 2, 4, 6] as const) {
    const l = plan(long, { ...usual, where, paper: 'a4', per }, cut), what = `${where} ${per}`; sound(l, shapes)
    const all = l.flatMap(p => p.boxes), small = Math.min(...all.filter(b => b.key === '2' || (where === 'only' && b.key === '+notes-4-0')).map(b => b.w / 960))
    for (const [k, h, w] of [['+notes-1-0', 2700, 960], ['+notes-4-1', 9000, 1200]] as const) {
      const its = all.filter(b => b.key === k); assert.ok(its.length > 1, `${what}: ${k} goes on`)
      let at = 0; for (const b of its) { assert.ok(Math.abs(b.part!.from - at) < 1e-9, `${what}: goes on where it left off`); at = b.part!.to; assert.ok(at === 1 || Math.abs(at * 100 - Math.round(at * 100)) < 1e-6, `${what}: parted where it may be: ${at}`) }
      assert.equal(at, 1, `${what}: to its very end`)
      const k0 = its[0].w / w; assert.ok(its.every(b => Math.abs(b.w / w - k0) < 1e-9), `${what}: all of it as large`); if (where !== 'beside') assert.ok(k0 > small * 0.7, `${what}: ${k} is ${k0} beside ${small}`); assert.ok(its.every(b => b.h / (b.part!.to - b.part!.from) / h - k0 < 1e-6))
    }
    assert.deepEqual([...new Set(l.flatMap(p => p.slides))], where === 'only' ? ['1', '4'] : ['1', '2', '3', '4', '5'], what)
  }
  // On paper of its own size it is one long page, unless it is longer than readers can show.
  assert.equal(plan(long, usual).length, 8); const vast = plan([slide(1, [[960, 40000]])], usual); assert.ok(vast.length === 4 && vast.every(p => p.h <= LONGEST)); for (const tall of [15000, 20000]) assert.equal(partsOf('a', 960, tall, 1, LONGEST, cut, 1).length, 2)
})

test('a page is parted between lines, over a heading rather than under it, and never through what is drawn', () => {
  // Rows of pixels: 1 for writing, 0 for nothing, 2 for a line down the side of a table.
  const wide = 12, rows: number[][] = [], add = (n: number, f: (y: number) => number[]) => { for (let y = 0; y < n; y++) rows.push(f(y)) }
  const blank = () => Array(wide).fill(0), words = (y: number) => Array.from({ length: wide }, (_, x) => ((x * 7 + y * 5) % 3 ? 1 : 0)), sides = () => blank().map((v, x) => (x === 1 || x === 9 ? 2 : v))
  for (let i = 0; i < 20; i++) { add(16, words); add(10, blank) } // twenty lines of text: 520
  add(18, blank); add(22, words); add(12, blank) // a heading, with more over it than under it: 572
  for (let i = 0; i < 4; i++) { add(16, words); add(10, blank) } // 676
  for (let i = 0; i < 6; i++) { add(16, words); add(12, sides) } // a table: 844
  add(120, words) // a picture: 964
  add(36, blank)
  const tall = rows.length, gaps = gapsIn(Uint32Array.from(rows.flat()), wide), at = (from: number, to: number) => Math.round(cutIn(gaps, tall, from / tall, to / tall) * tall)
  const free = (y: number) => rows[y].every(v => v === rows[y][0])
  assert.equal(tall, 1000); assert.ok(gaps.some(g => g.clear) && gaps.some(g => !g.clear))
  for (const to of [300, 401, 455, 512]) { const y = at(0, to); assert.ok(y <= to && y > to - 30 && free(y), `between lines: ${y} for ${to}`) }
  for (const to of [566, 572, 580, 590]) { const y = at(100, to); assert.ok(y >= 516 && y <= 540, `over the heading: ${y} for ${to}`) }
  { const y = at(450, 800); assert.ok(y < 690 && y > 640 || rows[y].every((v, x) => v === rows[y - 1][x]), `before the table, or between its rows: ${y}`) }
  assert.ok(at(560, 940) <= 846, 'before the picture'); assert.equal(at(850, 900), 900, 'and with nowhere to part it, at the foot of the page')
})

test('page numbers are read and written the short way', () => {
  assert.deepEqual(range('1-3, 7 9-', 10), [1, 2, 3, 7, 9, 10]); assert.deepEqual(range('-2', 10), [1, 2]); assert.deepEqual(range('8-6', 10), [6, 7, 8]); assert.equal(range('two', 10), null); assert.deepEqual(range('40', 10), []); assert.deepEqual(range('', 10), [])
  assert.equal(brief([1, 2, 3, 5, 7, 8]), '1-3, 5, 7, 8'); assert.equal(brief([]), '')
})
