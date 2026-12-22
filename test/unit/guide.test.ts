import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CLOTHS, WAYS } from '../../src/core/cloth.ts'
import { blockOf, diamondOf, loops } from '../../src/core/muggu.ts'
import { art, drawn } from '../../src/guide/art.ts'
import { ENTRIES, WALKS } from '../../src/guide/entries.ts'
import { spot, VIEW } from '../../src/guide/map.ts'

test('every art has a drawing, a place that is on the map, and a cloth that exists', () => {
  const [, , w, h] = VIEW.split(' ').map(Number), ids = new Set<string>()
  for (const e of ENTRIES) {
    assert.ok(!ids.has(e.id), `${e.id} is there twice`); ids.add(e.id)
    assert.ok(drawn(e.id), `${e.id} has no drawing`); assert.match(art(e.id), /^<svg[^]*<\/svg>$/, e.id); assert.ok(!/NaN|undefined/.test(art(e.id)), e.id)
    assert.ok(WALKS.some(x => x.id === e.walk)); assert.match(e.te, /[\u0c00-\u0c7f]/); assert.ok(!/[\u0c00-\u0c7f]/.test(e.en))
    if (e.at) { assert.ok(e.place, e.id); const [x, y] = spot(...e.at); assert.ok(x > 0 && y > 0 && x < w && y < h, `${e.id} is off the map`) }
    if (e.cloth) { assert.ok(CLOTHS.some(c => c.id === e.cloth!.cloth), e.id); assert.ok(WAYS[e.cloth.way], e.id) }
  }
  for (const w of WALKS) assert.ok(ENTRIES.some(e => e.walk === w.id), w.id)
  assert.ok(ENTRIES.filter(e => e.state === 'TG').length > 12 && ENTRIES.filter(e => e.state === 'AP').length > 12, 'both states are well covered')
})

test('towns in Telangana are drawn north of the towns of Rayalaseema', () => {
  const y = (id: string) => spot(...ENTRIES.find(e => e.id === id)!.at!)[1]
  assert.ok(y('nirmal') < y('gadwal')); assert.ok(y('gadwal') < y('lepakshi')); assert.ok(y('lepakshi') > y('kondapalli'))
})

test('a muggu’s lines all close, go round every dot, and touch none', () => {
  for (const dots of [diamondOf(3), diamondOf(5), diamondOf(7), diamondOf(9), blockOf(3, 3), blockOf(4, 6), blockOf(5, 5)]) {
    const lines = loops(dots, 40); assert.ok(lines.length > 0)
    for (const l of lines) assert.match(l.trim(), /Z$/i)
    const pts = lines.flatMap(l => [...l.matchAll(/-?\d+(?:\.\d+)?[ ,]-?\d+(?:\.\d+)?/g)].map(m => m[0].split(/[ ,]/).map(Number)))
    for (const [x, y] of dots) assert.ok(Math.min(...pts.map(([a, b]) => Math.hypot(a - x * 40, b - y * 40))) > 6, 'no line runs into a dot')
  }
  // A grid of p by q dots takes as many lines as the greatest number that divides both.
  const lines = (w: number, h: number) => loops(blockOf(w, h), 40).length
  assert.equal(lines(3, 4), 1); assert.equal(lines(4, 6), 2); assert.equal(lines(5, 5), 5)
})
