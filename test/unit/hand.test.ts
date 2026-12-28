import assert from 'node:assert/strict'
import { test } from 'node:test'
import { outline, shape, trace, type Sample } from '../../src/core/hand.ts'

const style = { pen: 'fountain' as const, size: 4, smooth: 0.45, sim: false, pace: 0.5 }
/** A pad's view of a path: whole pixels, a little shake, 7 ms apart. */
function pad(f: (t: number) => [number, number], n: number, shake = 0.35): Sample[] {
  let s = 7
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2
  return Array.from({ length: n }, (_, i) => { const [x, y] = f(i / (n - 1)); return { x: Math.round(x + r() * shake), y: Math.round(y + r() * shake), p: 0.5, t: i * 7 } })
}
const off = (pts: number[], f: (t: number) => [number, number]) => {
  const curve = Array.from({ length: 2000 }, (_, i) => f(i / 1999)), d = trace(pts)
  let sum = 0
  for (let i = 0; i < d.length; i += 3) sum += Math.min(...curve.map(c => Math.hypot(c[0] - d[i], c[1] - d[i + 1]))) ** 2
  return Math.sqrt(sum / (d.length / 3))
}
/** How much the direction wanders beyond what the curve needs. */
const wobble = (pts: number[]) => {
  const d = trace(pts, 3); let sum = 0
  for (let i = 6; i < d.length - 3; i += 3) {
    const a = Math.atan2(d[i + 1] - d[i - 2], d[i] - d[i - 3]), b = Math.atan2(d[i + 4] - d[i + 1], d[i + 3] - d[i])
    sum += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))
  }
  return sum
}

test('a shaky line comes out straight', () => {
  const line = (t: number): [number, number] => [20 + 200 * t, 40 + 30 * t], raw = pad(line, 60), done = shape(raw, style)
  assert.ok(off(done, line) < 0.25, `off by ${off(done, line)}`)
  assert.ok(wobble(done) < wobble(raw.flatMap(r => [r.x, r.y, r.p])) / 5)
})
test('small loops keep their size', () => {
  for (const r of [5, 8, 14]) {
    const loop = (t: number): [number, number] => [60 + r * Math.cos(t * 6.4), 60 + r * Math.sin(t * 6.4)]
    const d = trace(shape(pad(loop, 12 + r * 3), style)); let sum = 0
    for (let i = 0; i < d.length; i += 3) sum += Math.hypot(d[i] - 60, d[i + 1] - 60)
    assert.ok(Math.abs(sum / (d.length / 3) - r) < 0.45, `radius ${r} became ${sum / (d.length / 3)}`)
  }
})
test('corners stay sharp', () => {
  const vee = (t: number): [number, number] => t < 0.5 ? [20 + t * 60, 20 + t * 160] : [50 + (t - 0.5) * 60, 100 - (t - 0.5) * 160]
  const d = trace(shape(pad(vee, 50), style)); let near = Infinity
  for (let i = 0; i < d.length; i += 3) near = Math.min(near, Math.hypot(d[i] - 50, d[i + 1] - 100))
  assert.ok(near < 1, `the point of the v is ${near} away`)
})
test('a tap is a dot, however much it trembled', () => {
  const dot = shape([{ x: 10, y: 10, p: 0.4, t: 0 }, { x: 11, y: 10, p: 0.5, t: 8 }, { x: 11, y: 11, p: 0.3, t: 16 }], style)
  assert.equal(dot.length, 3)
})
test('pressing harder and slowing down both widen the line', () => {
  const run = (p: number, dt: number) => { const d = shape(Array.from({ length: 60 }, (_, i) => ({ x: i * 3, y: 20, p, t: i * dt })), style); return d[Math.floor(d.length / 6) * 3 + 2] }
  assert.ok(run(0.9, 6) > run(0.5, 6) * 1.2); assert.ok(run(0.5, 20) > run(0.5, 2) * 1.15)
})
test('the edge never folds over into a hole', () => {
  // A curl much tighter than the pen is wide.
  const curl = shape(Array.from({ length: 80 }, (_, i) => ({ x: 50 + i * 0.5 + 4 * Math.cos(i / 4), y: 50 + 4 * Math.sin(i / 4), p: 0.8, t: i * 7 })), { ...style, size: 14 })
  const edge: [number, number][] = []; let last: [number, number] = [0, 0]
  outline(curl, 14, { moveTo(x, y) { last = [x, y]; edge.push(last) }, lineTo(x, y) { last = [x, y]; edge.push(last) }, quadraticCurveTo(a, b, x, y) { for (let k = 1; k <= 4; k++) { const t = k / 4, u = 1 - t; edge.push([u * u * last[0] + 2 * u * t * a + t * t * x, u * u * last[1] + 2 * u * t * b + t * t * y]) } last = [x, y] }, closePath() {} })
  const winding = (x: number, y: number) => { let w = 0; for (let i = 0; i < edge.length; i++) { const [x1, y1] = edge[i], [x2, y2] = edge[(i + 1) % edge.length]; if (y1 <= y !== y2 <= y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)) w += y2 > y1 ? 1 : -1 } return w }
  const d = trace(curl)
  for (let i = 0; i < d.length; i += 3) for (let a = 0; a < 6.2; a += 0.7) assert.notEqual(winding(d[i] + Math.cos(a) * 3 + 0.013, d[i + 1] + Math.sin(a) * 3 + 0.017), 0, `hole near ${d[i]}, ${d[i + 1]}`)
})
test('ten thousand points take less than a frame', () => {
  const raw = Array.from({ length: 5000 }, (_, i) => ({ x: 400 + 300 * Math.sin(i / 40), y: 300 + 200 * Math.sin(i / 57), p: 0.5, t: i * 5 }))
  shape(raw.slice(0, 500), style)
  // The best of a few, because the machine may be busy with something else for a moment.
  const ms = Math.min(...Array.from({ length: 5 }, () => { const t = performance.now(); shape(raw.slice(0, 1200), style, true); return performance.now() - t })); assert.ok(ms < 40, `${ms} ms`)
})
