import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boxOf, dotsOf, endsOf, isFormed, lookUnder, refit, restyled } from '../../src/core/fit.ts'
import { bounds, piece, rub, samples, touches, transform } from '../../src/core/geometry.ts'
import { strokePath, washOf } from '../../src/core/paint.ts'
import { arrow, isScribble, meant, perfect, region, wavy, type Mark } from '../../src/core/recognise.ts'
import { between, bow, edges, flat3, gap, iconPath, isLine, isShut, long, make, pairs, SHAPES, turnBy, type XY } from '../../src/core/shapes.ts'
import { DEFAULT_PREFS, PENS, type ShapeKind, type Stroke } from '../../src/core/types.ts'
import { open, oval, polygon, reset, ring, rnd } from './shaky.ts'

const usual = DEFAULT_PREFS.shape
const formed = (kind: ShapeKind, a: XY, b: XY, more: Partial<typeof usual> = {}): Stroke => ({ id: 'x', z: 1, layer: 'page', ...make({ ...usual, kind, ...more }, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }) })
const near = (a: number, b: number, what: string, by = 0.6) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)
const spread = (s: Stroke) => edges(pairs(s.pts))

test('all 35 shapes fill the box they are pulled out to, in any direction, and each has a picture', () => {
  assert.equal(SHAPES.length, 35); assert.equal(new Set(SHAPES).size, 35)
  for (const kind of SHAPES) {
    assert.match(iconPath(kind), /^M[\d.\- L]+Z?$/, kind)
    for (const [a, b] of [[[100, 100], [260, 190]], [[260, 190], [100, 100]], [[100, 190], [260, 100]]] as [XY, XY][]) {
      const s = formed(kind, a, b), e = spread(s)
      if (isLine(kind)) continue
      const over = kind === 'axes' ? 8 : 0.6 // the arrowheads stand a little proud of the lines
      near(e.x, 100 - (over > 1 ? 7 : 0), `${kind} left`, over); near(e.x + e.w, 260, `${kind} right`, over); near(e.y, 100, `${kind} top`, over); near(e.y + e.h, 190, `${kind} bottom`, over)
      if (isShut(kind)) assert.deepEqual(s.pts.slice(0, 2), s.pts.slice(-3, -1), `${kind} comes back to where it began`)
    }
  }
  for (const pulled of ['triangle', 'and', 'axes'] as const) assert.notDeepEqual(formed(pulled, [0, 0], [90, 60]).pts, formed(pulled, [90, 60], [0, 0]).pts, `${pulled} turns over when pulled the other way`)
})

test('every shape makes a sound outline in every pen, at any size', () => {
  for (const kind of SHAPES) for (const pen of PENS) for (const [size, to] of [[1, [3, 2]], [5, [160, 90]], [20, [400, 30]], [3, [0, 0]]] as [number, XY][]) for (const fill of [false, true]) {
    const s = formed(kind, [0, 0], to, { pen, size, fill }), d = strokePath(s)
    assert.doesNotMatch(d, /NaN|Infinity|undefined/, `${kind} in ${pen}`); assert.ok(!d || /^M/.test(d))
    const b = bounds(s); for (const [, x, y] of d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) assert.ok(+x > b.x - 1 && +x < b.x + b.w + 1 && +y > b.y - 1 && +y < b.y + b.h + 1, `${kind} in ${pen} stays inside its bounds`)
  }
})

test('waves keep their length and height, however long the line', () => {
  for (const kind of ['wave', 'zigzag', 'loops', 'clock'] as const) for (const L of [120, 460, 900]) {
    const s = formed(kind, [50, 200], [50 + L, 206], { waves: 5, height: 12 }), e = spread(s)
    assert.deepEqual(s.from, [50, 200, 50 + L, 200], 'nearly level is made level'); near(e.h, 12, kind, 0.4); near(e.y, 194, kind, 0.4)
    const ups = pairs(s.pts).filter((q, i, a) => i && i < a.length - 1 && q[1] < a[i - 1][1] - 1e-6 && q[1] <= a[i + 1][1]).length
    if (kind === 'wave') near(ups, L / 28, 'waves', 1)
  }
  const more = formed('wave', [0, 0], [400, 0], { waves: 12, height: 6 }); near(spread(more).h, 6, 'lower', 0.3)
})

test('a curved arrow bows as far as it is told, either way, and swells into a loop', () => {
  const at = (bend: number) => bow([0, 0], [100, 0], bend)
  near(edges(at(0.3)).h, 30, 'bow'); near(edges(at(0.3)).y, -30, 'upwards'); near(edges(at(-0.3)).y, 0, 'downwards'); near(edges(at(0)).h, 0, 'straight')
  const loop = edges(bow([0, 0], [20, 0], 4)); near(loop.h, 80, 'deep', 1); assert.ok(loop.w > 45, `a loop is wider than its feet: ${loop.w}`)
  const s = formed('curve', [0, 0], [100, 0]); assert.deepEqual(s.pts.slice(-3, -1), [100, 0], 'the head ends on the tip')
})

test('resizing: corners follow the hand, the other side stays, proportions hold with Shift', () => {
  for (const kind of SHAPES) {
    const s = formed(kind, [100, 100], [220, 180]); assert.ok(isFormed(s), kind)
    const e = endsOf(s)
    if (e) { const m = refit(s, 'b', 300, 100, false); assert.deepEqual(endsOf(m), [[100, 100], [300, 100]], kind); assert.deepEqual(m.pts, flat3(between(kind, [100, 100], [300, 100], s.size, s)), kind); continue }
    assert.deepEqual(dotsOf(s).length, 8, kind)
    let b = boxOf(refit(s, 'se', 300, 260, false)); assert.deepEqual([b.x, b.y, b.w, b.h], [100, 100, 200, 160], kind)
    b = boxOf(refit(s, 'w', 60, 0, false)); assert.deepEqual([b.x, b.y, b.w, b.h], [60, 100, 160, 80], kind)
    b = boxOf(refit(s, 'nw', 40, 90, true)); near(b.w / b.h, 1.5, `${kind} in proportion`, 0.01); near(b.x + b.w, 220, kind); near(b.y + b.h, 180, kind)
    assert.ok(boxOf(refit(s, 'e', -500, 0, false)).w >= 7.9, 'never inside out')
  }
  const up = formed('triangle', [100, 180], [220, 100]), low = pairs(refit(up, 's', 0, 300, false).pts); assert.ok(low[0][1] > low[1][1], 'an upside-down triangle stays upside down')
  const bent = refit(formed('curve', [0, 0], [100, 0]), 'm', 50, 60, false); near(bent.bend!, -0.6, 'pulled down by its middle', 0.01); near(edges(pairs(bent.pts)).h, 60, 'and it reaches the hand', 1)
  assert.equal(dotsOf(bent).length, 3)
})

test('shapes formed by hand, leaning boxes, ruled highlighter and shapes from before 2.0 can be resized too', () => {
  const lean: Stroke = { ...formed('rect', [0, 0], [9, 9]), kind: undefined, from: undefined, pen: 'marker', area: true, pts: flat3(turnBy([[0, 0], [200, 0], [200, 100], [0, 100]], 0.5, [100, 50])) }
  assert.equal(dotsOf(lean).length, 4, 'corners only'); const q = pairs(refit(lean, 'se', 400, 200, false).pts); near(gap(q[0], q[1]) / gap(q[1], q[2]), 2, 'its corners stay square', 0.02)
  const old = { id: 'o', z: 1, layer: 'page', type: 'shape', kind: 'ellipse', a: { x: 10, y: 10 }, b: { x: 60, y: 40 }, size: 3, alpha: 1, color: '#000000', fill: false } as const, m = refit(old, 'se', 110, 70, false); assert.deepEqual([m.a, m.b], [{ x: 10, y: 10 }, { x: 110, y: 70 }])
  const line: Stroke = { id: 'l', z: 1, layer: 'page', type: 'stroke', pen: 'marker', color: '#ffe03d', alpha: 0.75, size: 22, sim: false, smooth: 0, pts: [10, 10, 0.5, 200, 10, 0.5] }
  assert.ok(isFormed(line)); assert.deepEqual(pairs(refit(line, 'b', 300, 14, true).pts)[1].map(Math.round), [300, 10])
  assert.ok(!isFormed({ ...line, pts: [10, 10, 0.5, 14, 11, 0.5] }), 'a dab is not a line'); assert.ok(!isFormed({ ...line, pen: 'ball', pts: [1, 1, 0.5, 2, 2, 0.5, 3, 3, 0.5] }), 'handwriting is not a shape')
})

test('a picked shape can be changed: colour, pen, thickness, waves, and what it is', () => {
  const w = formed('wave', [0, 0], [280, 0]), more = restyled(w, { waves: 10 }, usual)
  assert.ok(more.pts.length !== w.pts.length); assert.deepEqual(more.wave, [14, 5]); assert.deepEqual(restyled(w, { height: 30 }, usual).wave, [28, 15])
  const box = restyled(w, { kind: 'rect' }, usual); assert.equal(box.kind, 'rect'); assert.equal(box.wave, undefined); assert.ok(boxOf(box).h > 20, 'a line gets some height when it becomes a box')
  assert.deepEqual(restyled(formed('table', [0, 0], [100, 80]), { cols: 2, rows: 7 }, usual).cells, [2, 7])
  const tinted = restyled(formed('ellipse', [0, 0], [100, 80], { pen: 'marker' }), { fill: true }, usual); assert.ok(tinted.area && tinted.kind === 'ellipse'); const back = restyled(tinted, { fill: false }, usual); assert.ok(!back.area && !back.tint && back.size === usual.size)
  assert.ok(restyled(formed('rect', [0, 0], [50, 50], { fill: true }), { pen: 'marker' }, usual).area, 'tinted, then in highlighter: coloured in')
  // Formed by hand: the corners are kept, whatever they are.
  const hand: Stroke = { ...formed('triangle', [0, 0], [9, 9]), from: undefined, pts: flat3([[0, 0], [90, 10], [20, 70], [0, 0]]) }; assert.deepEqual(restyled(hand, { size: 9, pen: 'chalk' }, usual).pts, hand.pts)
})

test('moving, scaling, touching and rubbing out', () => {
  const w = formed('wave', [10, 10], [290, 10]), t = transform(w, p => ({ x: p.x * 2 + 5, y: p.y * 2 }), 2); assert.deepEqual(t.from, [25, 20, 585, 20]); assert.deepEqual(t.wave, [56, 10]); assert.equal(t.size, 8)
  const r = formed('rect', [0, 0], [100, 60]); assert.ok(touches(r, 50, 1, 2)); assert.ok(!touches(r, 50, 30, 2), 'an empty box is only its line'); assert.ok(touches({ ...r, tint: true }, 50, 30, 2)); assert.ok(touches(formed('rect', [0, 0], [100, 60], { pen: 'marker', fill: true }), 50, 30, 2))
  assert.ok(samples(r).length > 25, 'a long side counts for as much as it is long')
  assert.deepEqual(rub({ ...r, area: true }, 50, 30, 5), [], 'a region goes whole')
  const left = rub(r, 50, 0, 8)!; assert.equal(left.length, 2); const p = piece(r, left[0]); assert.equal(p.kind, 'cut'); assert.ok(!p.from && !isFormed(p)); assert.match(strokePath(p), /^M/)
})

test('highlighter painted solid looks the same as before on paper, and is the full colour on black', () => {
  const s = { color: '#ffe03d', alpha: 0.75 } as Stroke, v = parseInt(washOf(s, false).slice(1), 16), was = [255, 224, 61].map(c => 255 * (1 - 0.75) + c * 0.75)
  ;[16, 8, 0].forEach((k, i) => near((v >> k) & 255, was[i], 'channel', 0.6)); assert.equal(washOf(s, true), '#ffe03d')
})

test('shapes drawn by an ordinary, unsteady hand become perfect', () => {
  const size = () => 60 + rnd() * 180, tries: [string, (m: number) => XY[], number][] = [
    ['rect', m => { const s = size(); return polygon([[0, 0], [s, 0], [s, s], [0, s]], m) }, 97],
    ['rect', m => { const w = 90 + rnd() * 260, h = 40 + rnd() * 120; return polygon([[0, 0], [w, 0], [w, h], [0, h]], m) }, 95],
    ['rect', m => { const w = 300 + rnd() * 300; return polygon([[0, 0], [w, 0], [w, 34], [0, 34]], m * 0.5) }, 95],
    ['ellipse', m => { const r = size() / 2; return oval(200, 200, r, r, m) }, 98], ['ellipse', m => oval(300, 200, 150 + rnd() * 150, 20, m * 0.5), 98],
    ['triangle', m => { const s = size(); return polygon([[s / 2, 0], [s, s * 0.9], [0, s * 0.9]], m) }, 95], ['diamond', m => { const s = size(); return polygon([[s / 2, 0], [s, s / 2], [s / 2, s], [0, s / 2]], m) }, 97],
    ['penta', m => polygon(ring(5, 50 + rnd() * 80), m * 0.8), 95], ['hexa', m => polygon(ring(6, 50 + rnd() * 80), m * 0.8), 95], ['star', m => polygon(ring(5, 60 + rnd() * 80, 0.4), m * 0.8), 93],
    ['poly', m => { const w = 260 + rnd() * 200; return polygon([[0, 0], [w, 0], [w, 32], [w * 0.5, 32], [w * 0.5, 66], [0, 66]], m * 0.4) }, 90],
  ]
  for (const [want, f, least] of tries) for (const closed of [true, false]) {
    reset(4242)
    let ok = 0
    for (let i = 0; i < 100; i++) if (perfect(f(1), closed)?.kind === want) ok++
    assert.ok(ok >= least, `${want}: ${ok} of 100 ${closed ? 'with the free-form tool' : 'with a pen'}`)
  }
})
test('a square comes out square, a box level, and a leaning box keeps its lean', () => {
  reset(11)
  for (let i = 0; i < 40; i++) {
    const g = perfect(polygon([[0, 0], [120, 0], [120, 120], [0, 120]], 1), true)!, e = edges(g.pts); assert.equal(g.pts.length, 4); near(e.w, e.h, 'as wide as tall', 0.01)
    const p = perfect(turnBy(polygon([[0, 0], [220, 0], [220, 90], [0, 90]], 0.6), 0.5, [110, 45]), true)!, a = Math.atan2(p.pts[1][1] - p.pts[0][1], p.pts[1][0] - p.pts[0][0]); near(Math.abs(((a + Math.PI) % (Math.PI / 2)) - 0.5), 0, 'half a radian', 0.12)
  }
})
test('arrows and waves drawn in one go are tidied, and handwriting is left alone', () => {
  reset(7)
  let ok = 0
  for (let i = 0; i < 100; i++) {
    const L = 70 + rnd() * 250, a = rnd() * 6.28, d = 14 + L * 0.12, at = (s: number, h: number): XY => [200 + Math.cos(a) * s - Math.sin(a) * h, 200 + Math.sin(a) * s + Math.cos(a) * h], p = open([at(0, 0), at(L, 0), at(L - d, -d * 0.6), at(L, 0), at(L - d, d * 0.6)], 1), g = arrow(p)
    if (g && !wavy(p) && gap([g.from![0], g.from![1]], at(0, 0)) < 12 && gap([g.from![2], g.from![3]], at(L, 0)) < 12) ok++
  }
  assert.ok(ok >= 96, `${ok} arrows of 100, pointing the right way`)
  const wave = wavy(open(Array.from({ length: 41 }, (_, i): XY => [i * 7, 8 * Math.sin((i / 8) * 2 * Math.PI)]), 0.6))!; near(wave.wave![0], 56, 'as many waves', 4); near(wave.wave![1], 8, 'as high', 2.5); assert.equal(wave.from![1], wave.from![3], 'level')
  const letters: XY[][] = [[[0, 0], [8, 24], [16, 4], [24, 24], [32, 0]], [[0, 24], [0, 0], [10, 12], [20, 0], [20, 24]], [[0, 0], [24, 0], [0, 24], [24, 24]], [[0, 24], [2, 0], [18, 0], [20, 24]], [[0, 0], [0, 30], [0, 15], [16, 0], [0, 15], [18, 30]], [[0, 8], [8, 0], [8, 34]], [[0, 0], [22, 0], [8, 34]], [[0, 14], [9, 24], [28, 0]], [[2, 12], [20, 10], [14, 0], [2, 8], [6, 24], [20, 20]], [[14, 0], [0, 22], [26, 22]]]
  for (const l of letters) for (const s of [1, 1.8, 2.6]) { const q = open(l.map(([x, y]): XY => [x * s, y * s]), 0.6); assert.equal((wavy(q) ?? arrow(q) ?? perfect(q, false))?.kind, undefined, JSON.stringify(l)); assert.ok(!isScribble(q)) }
})

test('a scribble rubs out what it covers, not what it only runs across', () => {
  const zig: XY[] = Array.from({ length: 11 }, (_, i) => [100 + i * 6, i % 2 ? 140 : 100]), id = (s: string) => ({ id: s }) as never as Mark['item'], mark = (s: string, at: XY[], more: Partial<Mark> = {}): Mark => ({ item: id(s), at, marker: false, area: false, ...more })
  assert.ok(isScribble(zig)); assert.ok(isScribble(Array.from({ length: 90 }, (_, i): XY => [100 + 20 * Math.cos(i / 4), 100 + 14 * Math.sin(i / 4)])), 'round and round'); assert.ok(!isScribble([[0, 0], [100, 4]]))
  const digit = mark('digit', [[120, 110], [124, 118], [128, 126], [122, 132]]), rule = mark('rule', [[0, 120], [60, 120], [130, 120], [300, 120]]), tint = mark('tint', [[90, 95], [170, 95], [170, 145], [90, 145]], { marker: true, area: true }), ids = (m: Mark[]) => meant(zig, m).map(i => i.id)
  assert.deepEqual(ids([rule, digit, tint]), ['digit'], 'the digit, not the line of the table under it, nor the highlight'); assert.deepEqual(ids([rule]), ['rule'], 'with nothing else there, the line'); assert.deepEqual(ids([tint]), ['tint']); assert.deepEqual(ids([mark('far', [[500, 500], [520, 520]])]), [])
})

test('a loop is a region, a swipe is a line, a click is nothing', () => {
  const s = (p: XY[]): Stroke => ({ id: '', z: 0, layer: 'page', type: 'stroke', pen: 'marker', color: '#ffe03d', alpha: 0.75, size: 2, sim: false, smooth: 0.45, area: true, pts: flat3(p) })
  const loop = region(s(oval(200, 200, 90, 40, 1)), 22)!; assert.ok(loop.area && loop.pts.length / 3 >= 24); assert.match(strokePath(loop), /^M.*Q.*Z$/)
  const swipe = region(s(open([[0, 0], [260, 3]], 0.4)), 22)!; assert.ok(!swipe.area && swipe.size === 22); assert.equal(region(s([[5, 5], [6, 6], [7, 6]]), 22), null)
  const inside = lookUnder(loop); assert.ok(inside.length / 3 > 8); for (let i = 0; i < inside.length; i += 3) assert.ok(touches(loop, inside[i], inside[i + 1], 0)); assert.ok(long(pairs(loop.pts)) > 300)
})
