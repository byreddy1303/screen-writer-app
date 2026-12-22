import assert from 'node:assert/strict'
import { test } from 'node:test'
import { InkDoc } from '../../src/core/doc.ts'
import { inPolygon, rub, touches } from '../../src/core/geometry.ts'
import { recognise } from '../../src/core/recognise.ts'
import { shapePath, strokePath } from '../../src/core/paint.ts'
import { mergePrefs, PENS, type Stroke } from '../../src/core/types.ts'
import { fileName, pageId } from '../../src/platform/library.ts'
import { invert } from '../../src/export/inkpdf.ts'

const line = (id: string, pts: number[], z = 1): Stroke =>
  ({ id, z, layer: 'page', color: '#000000', type: 'stroke', pen: 'ball', size: 4, alpha: 1, pts, sim: false, smooth: 0.4 })
const trace = (f: (t: number) => [number, number], n = 60) => Array.from({ length: n + 1 }, (_, i) => [...f(i / n), 0.5]).flat()

test('undo, redo and grouped changes', () => {
  const d = new InkDoc(), a = line('a', [0, 0, 1]), b = line('b', [5, 5, 1], 2)
  d.change([], [a]); d.change([], [b])
  d.begin(); d.change([a], []); d.change([b], []); d.end()
  assert.equal(d.size, 0)
  d.undo(); assert.deepEqual(d.items.map(i => i.id), ['a', 'b'])
  d.undo(); d.undo(); assert.equal(d.size, 0); assert.equal(d.canUndo, false)
  d.redo(); assert.deepEqual(d.items.map(i => i.id), ['a'])
})

test('dragging is one undo however many steps it took', () => {
  const d = new InkDoc(), a = line('a', [0, 0, 1])
  d.change([], [a]); d.begin()
  let now = a
  for (let i = 1; i < 9; i++) { const next = { ...a, pts: [i, i, 1] }; d.change([now], [next]); now = next }
  d.end(); d.undo()
  assert.deepEqual((d.get('a') as Stroke).pts, [0, 0, 1])
})

test('a change from another tab keeps what is not saved here yet', () => {
  const d = new InkDoc(), a = line('a', [0, 0, 1]), mine = line('mine', [1, 1, 1]), theirs = line('theirs', [2, 2, 1])
  d.load([a]); d.change([], [mine]); d.change([a], [])
  d.merge([a, theirs])
  assert.deepEqual(d.items.map(i => i.id).sort(), ['mine', 'theirs'])
})

test('precise eraser cuts between points that are far apart', () => {
  const s = line('a', [0, 0, 0.2, 300, 0, 0.8]), left = rub(s, 150, 0, 10)!
  assert.equal(left.length, 2)
  assert.ok(left[0].at(-3)! < 141 && left[1][0] > 159)
  assert.equal(rub(s, 150, 60, 10), null)
})

test('hit testing', () => {
  assert.ok(touches(line('a', [0, 0, 1, 100, 0, 1]), 50, 5, 4)); assert.ok(!touches(line('a', [0, 0, 1, 100, 0, 1]), 50, 12, 4))
  assert.ok(inPolygon(5, 5, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]))
})

test('recognises shapes, and leaves handwriting alone', () => {
  const tau = Math.PI * 2, corners = (c: [number, number][]) => trace(t => { const k = Math.min(c.length - 2, Math.floor(t * (c.length - 1))), u = t * (c.length - 1) - k; return [c[k][0] + (c[k + 1][0] - c[k][0]) * u, c[k][1] + (c[k + 1][1] - c[k][1]) * u] })
  assert.equal(recognise(trace(t => [t * 200, t * 3]))?.kind, 'line')
  assert.equal(recognise(trace(t => [100 * Math.cos(t * tau), 60 * Math.sin(t * tau)]))?.kind, 'ellipse')
  assert.equal(recognise(corners([[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]]))?.kind, 'rect')
  assert.equal(recognise(corners([[60, 0], [120, 100], [0, 100], [60, 0]]))?.kind, 'triangle')
  assert.equal(recognise(trace(t => [t * 150, 30 * Math.sin(t * 20)])), null)
})

test('every pen makes a valid outline, even from a single dot', () => {
  for (const pen of PENS) for (const pts of [[5, 5, 0.5], [0, 0, 0.1, 30, 10, 0.9, 60, -5, 0.4]]) {
    const d = strokePath({ pen, pts, size: 8, sim: false, smooth: 0.5 })
    assert.match(d, /^M/); assert.doesNotMatch(d, /NaN|Infinity/)
  }
  for (const kind of ['line', 'arrow', 'rect', 'ellipse', 'triangle'] as const) assert.doesNotMatch(shapePath({ kind, a: { x: 5, y: 5 }, b: { x: 5, y: 5 }, size: 3 }), /NaN|Infinity/)
})

test('the same page is recognised whatever is tacked on to its address', () => {
  assert.equal(pageId('https://x.com/a?utm_source=q&id=3#part-2'), 'https://x.com/a?id=3')
  assert.equal(pageId('https://x.com/a?fbclid=1'), 'https://x.com/a')
  assert.notEqual(pageId('https://m.com/#/inbox'), pageId('https://m.com/#/sent'))
})

test('file names are safe', () => assert.match(fileName('../A/B: "C" తెలుగు', 'pdf'), /^A B C తెలుగు \d{4}-\d\d-\d\d \d\d\.\d\d\.pdf$/))

test('settings from an older version gain what is new', () => {
  const p = mergePrefs({ tool: 'ball', pens: { ball: { color: '#ff0000', size: 9, alpha: 1 } } as never })
  assert.equal(p.pens.ball.size, 9); assert.equal(p.pens.chalk.size, 9); assert.equal(p.dock.edge, 'bottom')
})

test('matrix inversion', () => {
  const m = [0, 1.5, 1.5, 0, 10, 20] as const, [a, b, c, d, e, f] = invert([...m])
  const x = 7, y = 9, X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5]
  assert.ok(Math.abs(a * X + c * Y + e - x) < 1e-9 && Math.abs(b * X + d * Y + f - y) < 1e-9)
})
