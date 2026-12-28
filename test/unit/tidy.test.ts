import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawn, tidy } from '../../src/core/tidy.ts'
import { mergePrefs, type Prefs } from '../../src/core/types.ts'
import { reset, write, type XY } from './scribe.ts'

const flat = (s: XY[]) => s.flatMap(([x, y]) => [x, y, 0.5]), line = (...at: XY[]) => at.slice(1).flatMap(([x, y], i) => Array.from({ length: 24 }, (_, k): XY => [at[i][0] + ((x - at[i][0]) * k) / 23, at[i][1] + ((y - at[i][1]) * k) / 23]))
const ring = (x: number, y: number, rx: number, ry: number) => Array.from({ length: 60 }, (_, i): XY => [x + Math.cos((i / 58) * Math.PI * 2 - 2) * rx, y + Math.sin((i / 58) * Math.PI * 2 - 2) * ry])
const moved = (a: number[], b: number[]) => Math.max(...a.map((v, i) => (i % 3 === 2 ? 0 : Math.abs(v - b[i]))))

test('neatening on request moves words, and leaves arrows, underlines, rings and brackets where they were drawn', () => {
  for (let seed = 1; seed < 40; seed++) {
    reset(seed * 97)
    const words = [...write('every regular language', { x: 60, y: 100, tall: 14, messy: 0.6, climb: 0.06 }), ...write('is decidable', { x: 64, y: 168, tall: 17, messy: 0.6 })].map(flat)
    const marks: Record<string, XY[]> = {
      underline: line([62, 116], [196, 121]), arrow: line([330, 150], [470, 128]), head: line([456, 118], [470, 128], [460, 142]), long: line([500, 60], [508, 260]), ring: ring(118, 164, 74, 30), box: line([40, 210], [420, 212], [418, 262], [42, 260], [40, 210]),
    }
    const strokes = [...words, ...Object.values(marks).map(flat)].map(pts => ({ pts })), out = tidy(strokes, 1), names = Object.keys(marks)
    names.forEach((n, i) => assert.ok(moved(out[words.length + i], strokes[words.length + i].pts) < 0.01, `hand ${seed}: the ${n} moved`))
    assert.ok(words.some((w, i) => moved(out[i], w) > 1), `hand ${seed}: nothing was neatened`)
  }
})

test('no letter is taken for an arrow or an underline', () => {
  let taken = 0, all = 0
  for (let seed = 1; seed < 60; seed++) {
    reset(seed * 31)
    const w = [...write('the quick brown fox runs up', { x: 40, y: 80, tall: 15, messy: 0.5 }), ...write('over the lazy dog titles', { x: 40, y: 140, tall: 15, messy: 0.5 })].map(flat)
    taken += drawn(w).size; all += w.length
  }
  assert.ok(taken < all * 0.01, `${taken} of ${all}`)
})

test('neatening by itself is gone, whatever was once set', () => {
  assert.ok(!('neat' in mergePrefs({ neat: 1 } as unknown as Partial<Prefs>)))
})
