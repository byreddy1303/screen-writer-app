// What words can be made of besides one flat colour: gold, dyes, chalk, cloth. How they look is seen in test/e2e/colours.test.ts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { opening, SHADES, wordOf } from '../../src/core/colours.ts'
import { edgeOf, FINISHES, finishOf, ownColours, spread, standIn, styleOf } from '../../src/core/finish.ts'
import { restyled } from '../../src/core/fit.ts'
import { make } from '../../src/core/shapes.ts'
import { DEFAULT_PREFS, mergePrefs, type Stroke } from '../../src/core/types.ts'

const lum = (hex: string) => { const v = parseInt(hex.slice(1), 16); return (0.2126 * (v >> 16) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255 }

test('every finish has a name of its own, and a plain colour that can stand in for it on white paper', () => {
  assert.equal(new Set(FINISHES.map(f => f.id)).size, FINISHES.length); assert.equal(new Set([...FINISHES.map(f => f.name), ...SHADES.map(s => s[0])]).size, FINISHES.length + SHADES.length, 'and no two buttons in the panel share a name')
  for (const f of FINISHES) {
    assert.match(f.id, /^[a-z]+$/, 'it goes into the name of a style'); assert.equal(finishOf(f.id), f)
    if (f.tinted) assert.equal(f.base, '', `${f.name} takes the ink’s colour`); else { assert.match(f.base, /^#[0-9a-f]{6}$/); assert.ok(lum(f.base) < 0.45, `${f.name} can be read on white`) }
    assert.equal(ownColours(f.id), !f.tinted)
  }
  assert.equal(FINISHES.filter(f => f.tinted).length, 7, 'with Plain, two full rows'); assert.equal(FINISHES.filter(f => !f.tinted).length, 16, 'and four more')
  assert.equal(finishOf('unheard-of'), undefined); assert.equal(ownColours(undefined), false)
})

test('the line round the letters is left off on dark paper, unless it is all there is', () => {
  const gold = finishOf('zari')!, sketch = finishOf('sketch')!
  assert.match(edgeOf(gold, '#000000')!, /^rgb\(/); assert.equal(edgeOf(gold, '#000000', true), null); assert.ok(edgeOf(sketch, '#ffffff', true)); assert.equal(edgeOf(finishOf('chalk')!, '#ffffff'), null)
})

test('the browser’s own words get the same picture, over the plain colour in case it is missing', () => {
  const css = styleOf(finishOf('neel')!, '#111111', 'blob:x')
  assert.match(css.background, /url\("blob:x"\) 0 0 \/ 8em 4em #23419a$/); assert.equal(css['background-clip'], 'text'); assert.equal(css['-webkit-text-fill-color'], 'transparent')
  assert.match(styleOf(finishOf('chalk')!, '#d3233b', '').background, /^#d3233b$/)
  // Its grain grows with the letters, but more slowly once they are large.
  assert.deepEqual(spread(20), [160, 80]); assert.ok(spread(120)[0] < 120 * 8 && spread(120)[0] > spread(64)[0])
})

test('for a highlighter another colour stands in, light enough for words to be read through it', () => {
  const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4), bright = (hex: string) => { const v = parseInt(hex.slice(1), 16); return 0.2126 * lin(v >> 16) + 0.7152 * lin((v >> 8) & 255) + 0.0722 * lin(v & 255) }
  for (const f of FINISHES) {
    if (f.tinted) { assert.equal(f.bright, undefined, `${f.name} takes the highlighter’s own colour`); continue }
    assert.match(f.bright!, /^#[0-9a-f]{6}$/); assert.ok((bright(f.bright!) + 0.05) / 0.05 > 10, `black on ${f.name}`)
    assert.equal(standIn(f, true), f.bright); assert.equal(standIn(f, false), f.base)
  }
})

test('a shape is drawn in the finish of its pen, and in highlighter as well', () => {
  const p = { ...DEFAULT_PREFS.shape, kind: 'rect' as const, finish: 'copper', color: '#a04a24' }
  const box = make(p, { x: 0, y: 0 }, { x: 80, y: 50 }); assert.equal(box.finish, 'copper'); assert.equal(make({ ...p, pen: 'marker' }, { x: 0, y: 0 }, { x: 80, y: 50 }).finish, 'copper'); assert.equal('finish' in make({ ...p, finish: undefined }, { x: 0, y: 0 }, { x: 80, y: 50 }), false)
  const made = { id: 'a', z: 1, layer: 'page', ...box } as Stroke
  assert.equal(restyled(made, { size: 9 }, p).finish, 'copper', 'and keeps it when something else about it is changed'); assert.equal(restyled(made, { pen: 'marker' }, p).finish, 'copper'); assert.equal('finish' in restyled(made, { pen: 'ball', color: '#000000', finish: undefined }, p), false)
})

test('what is shown in the panel is the first word that can be read', () => {
  assert.equal(wordOf('# Heap sort takes'), 'Heap'); assert.equal(wordOf('- [ ] of Turing machines.'), 'Turing'); assert.equal(wordOf('a b'), 'a'); assert.equal(wordOf('   '), 'Kalam'); assert.equal(wordOf('Normalisation'), 'Normalis'); assert.equal(wordOf('worst-case, always'), 'worst-ca')
  assert.equal(wordOf('సంస్కృతి'), 'సంస్కృతి', 'letters are not taken apart')
  const at = (x: number, y = 0) => ({ id: String(x), z: 1, layer: 'page', type: 'stroke', pen: 'ball', color: '#000000', size: 2, alpha: 1, sim: false, smooth: 0, pts: [x, y, 0.5, x + 10, y + 20, 0.5] }) as Stroke
  assert.deepEqual(opening([at(200), at(12), at(0), at(24), at(0, 90)]).map(i => i.id), ['0', '12', '24'], 'and of handwriting, the first letters that stand together')
})

test('settings from before there were finishes are read as they were', () => {
  const old = mergePrefs({ pens: { ...DEFAULT_PREFS.pens, ball: { color: '#0f8a5f', size: 4, alpha: 1 } } }); assert.equal(old.pens.ball.finish, undefined); assert.deepEqual(old.words, { font: 'hand' })
  const kept = mergePrefs({ pens: { ...DEFAULT_PREFS.pens, marker: { color: '#e8cc57', size: 22, alpha: 0.75, finish: 'zari' } }, area: { color: '#a9d6dd', alpha: 0.75, finish: 'marbling' } }); assert.equal(kept.pens.marker.finish, 'zari'); assert.equal(kept.area.finish, 'marbling', 'and what the highlighters were given is kept')
})
