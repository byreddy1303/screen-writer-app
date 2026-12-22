import assert from 'node:assert/strict'
import { test } from 'node:test'
import { A4, brief, plan, range, type Leaf, type Options, type Part } from '../../src/pages/plan.ts'

const slide = (n: number, notes: [number, number][] = []): Part => ({ slide: String(n), w: 960, h: 540, notes: notes.map(([w, h], i) => ({ key: `+notes-${n}-${i}`, w, h })) })
const usual: Options = { where: 'after', paper: 'same', per: 'fit', lines: false, numbers: false, title: false, front: false }
const parts = [slide(1, [[960, 540]]), slide(2), slide(3, [[1300, 900], [960, 540]])]
const keys = (l: Leaf[]) => l.map(p => p.boxes.map(b => b.key).join('+'))
/** Nothing runs off its page or over another box, and nothing is squashed. */
const sound = (l: Leaf[], shapes = new Map(parts.flatMap(p => [[p.slide, p.w / p.h] as const, ...p.notes.map(n => [n.key, n.w / n.h] as const)]))) => {
  for (const p of l) for (const [i, b] of p.boxes.entries()) {
    assert.ok(b.x >= -0.01 && b.y >= -0.01 && b.x + b.w <= p.w + 0.01 && b.y + b.h <= p.h + 0.01, `on the page: ${JSON.stringify([b, p.w, p.h])}`)
    if (b.key) assert.ok(Math.abs(b.w / b.h - shapes.get(b.key)!) < 0.001, 'in its own shape')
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

test('page numbers are read and written the short way', () => {
  assert.deepEqual(range('1-3, 7 9-', 10), [1, 2, 3, 7, 9, 10]); assert.deepEqual(range('-2', 10), [1, 2]); assert.deepEqual(range('8-6', 10), [6, 7, 8]); assert.equal(range('two', 10), null); assert.deepEqual(range('40', 10), []); assert.deepEqual(range('', 10), [])
  assert.equal(brief([1, 2, 3, 5, 7, 8]), '1-3, 5, 7, 8'); assert.equal(brief([]), '')
})
