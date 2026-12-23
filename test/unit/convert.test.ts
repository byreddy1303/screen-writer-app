import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hear, latest, maths, plan, toRead, typeset as lay, type Lettering, type Plan } from '../../src/core/convert.ts'
import type { Read } from '../../src/core/guesses.ts'
import { LINE } from '../../src/core/geometry.ts'
import { reset, write, type Hand, type XY } from './scribe.ts'

const ink = (lines: XY[][], color = '#1d2f8f') => lines.map(l => ({ color, pts: l.flatMap(([x, y]) => [x, y, 0.5]) }))
/** How the Kalam lettering measures, in hundredths of its size. */
const WIDE: Record<string, number> = Object.fromEntries('a47 b52 c44 d50 e45 f38 g47 h54 i24 j25 k47 l24 m80 n53 o45 p48 q47 r33 s43 t39 u48 v42 w67 x43 y47 z44 A61 D64 F52 N68 Y57'.split(' ').map(x => [x[0], +x.slice(1)]))
const type: Lettering = { wide: t => [...t].reduce((s, c) => s + (WIDE[c] ?? 40), 0) / 100, top: t => (/[bdfhklt]/.test(t) ? 0.8 : /[A-Z0-9i()]/.test(t) ? 0.72 : /[a-z]/.test(t) ? 0.52 : 0.1), foot: 0.167 }
/** Set these words, one line for each piece. */
const typeset = (of: Plan, said: readonly (string | null)[], how: Lettering, like?: number[]) => lay(of, of.pieces.map((piece, i) => ({ piece, said: { text: said[i] ?? null } })), how, like)
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} instead of ${b}`)
const NOTES = ['heap sort takes the same time', 'in the best and the worst case', 'quick sort is quicker in practice']

test('each line is read by itself, however untidy the hand', () => {
  for (let seed = 1; seed <= 40; seed++) {
    reset(seed * 7)
    const rows = NOTES.map((t, i) => write(t, { x: 40, y: 100 + i * 64, tall: 20, messy: 1 })), { pieces, tall } = plan(ink(rows.flat()))
    assert.equal(pieces.length, 3, `hand ${seed}: ${pieces.length} pieces`)
    let from = 0
    rows.forEach((r, i) => { assert.deepEqual(pieces[i].strokes, r.map((_, n) => from + n), `hand ${seed}, line ${i + 1}, in the order it was written`); from += r.length; near(pieces[i].base, 100 + i * 64, 5, `hand ${seed}: what line ${i + 1} stands on`) })
    near(tall, 20, 4, `hand ${seed}: a small letter`)
  }
})

/** The same words in joined writing: each is one stroke, and its dots and bars come after it. */
const joined = (text: string, h: Hand): XY[][] => {
  let x = h.x
  return text.split(' ').flatMap(w => { const all = write(w, { ...h, x }), low = all.filter(s => s.length > 8), rest = all.filter(s => s.length <= 8); x = Math.max(...all.flat().map(p => p[0])) + h.tall * 1.05; return [low.flat(), ...rest].filter(s => s.length) })
}
test('joined writing is sorted and sized just as well', () => {
  let from = 0, far = 0
  for (let seed = 1; seed <= 40; seed++) {
    reset(seed * 11)
    const lines = NOTES.map((t, i) => joined(t, { x: 40, y: 100 + i * 66, tall: 20, messy: 1 })), of = plan(ink(lines.flat()))
    assert.equal(of.pieces.length, 3, `hand ${seed}: ${of.pieces.length} pieces`); of.pieces.forEach((p, i) => near(p.base, 100 + i * 66, 8, `hand ${seed}: what line ${i + 1} stands on`))
    const [{ size }] = typeset(of, NOTES, { ...type, wide: () => 0.01 }); from += size / 40; far = Math.max(far, Math.abs(size - 41))
  }
  near(from, 41, 3, 'the size, on the whole'); assert.ok(far < 10, `off by ${far} at most`)
  // One word, underlined.
  const word = joined('heap', { x: 40, y: 100, tall: 20 }), rule = (tilt: number): XY[] => Array.from({ length: 12 }, (_, i) => [38 + i * 6.4, 109 + i * tilt])
  for (const tilt of [0, 0.2, 0.7]) assert.deepEqual(plan(ink([...word, rule(tilt)])).pieces.map(p => p.strokes), [word.map((_, i) => i)], 'the line under a single word is left out')
})

test('an underline stays ink, and does not run the words above it together', () => {
  reset(3)
  const words = write('heap sort takes the same time', { x: 40, y: 100, tall: 20, messy: 0.6 }), rule: XY[] = Array.from({ length: 30 }, (_, i) => [40 + i * 16, 108 + Math.sin(i / 5)])
  const { pieces } = plan([...ink(words), ...ink([rule], '#d3233b')])
  assert.equal(pieces.length, 1); assert.ok(!pieces[0].strokes.includes(words.length), 'the underline is not in it')
  // A dash in a line, or the bar of a t, is part of the writing.
  const dash: XY[] = [[178, 90], [190, 90], [204, 91]], { pieces: with_ } = plan(ink([...write('heap', { x: 40, y: 100, tall: 20 }), dash, ...write('sort', { x: 230, y: 100, tall: 20 })]))
  assert.equal(with_.flatMap(p => p.strokes).length, 4 + 1 + 5)
})

test('the tail of a y stays with its word when it is drawn by itself', () => {
  // The cup of the letter, and then its tail, which reaches further below the line than the letters rise above it.
  const y = (x: number, at: number, tail: number): XY[][] => [[[x, at - 19], [x + 3, at - 6], [x + 8, at - 3], [x + 13, at - 8], [x + 15, at - 16]], Array.from({ length: 12 }, (_, i): XY => [x + 16 - i * 0.2, at - 14 + (i * (tail + 14)) / 11])]
  const row = (at: number, tail: number) => { const a = write('ever', { x: 40, y: at, tall: 20 }), end = Math.max(...a.flat().map(p => p[0])), b = write('memor', { x: end + 50, y: at, tall: 20 }), end2 = Math.max(...b.flat().map(p => p[0])); return [...a, ...y(end + 5, at, tail), ...b, ...y(end2 + 5, at, tail), ...write('is full', { x: end2 + 60, y: at, tall: 20 })] }
  for (const tail of [16, 26, 36, 46]) for (const apart of [58, 64, 100]) {
    const rows = [row(100, tail), row(100 + apart, tail)], { pieces } = plan(ink(rows.flat())), n = rows[0].length
    assert.deepEqual(pieces.map(p => p.strokes.length), [n, n], `a tail ${tail} long, on lines ${apart} apart`); assert.ok(pieces[0].strokes.every(i => i < n), 'each with its own row')
  }
  // A short line under a longer one is still a line, even if it is one tall letter.
  for (const t of ['l', 'f', 'yes', 'p']) assert.equal(plan(ink([...write('every page', { x: 40, y: 100, tall: 20 }), ...write(t, { x: 90, y: 146, tall: 20 })])).pieces.length, 2, t)
})

/** A hand that lets its dots fly and draws long bars across its t's, well above them and after the rest of the word, on lines that climb. */
const flying = (text: string, h: Hand): XY[][] => {
  let x = h.x
  return text.split(' ').flatMap(w => {
    const foot = (at: number) => h.y - (h.climb ?? 0) * (at - h.x), all = write(w, { ...h, x, y: foot(x) }), low = all.filter(s => s.length > 1 && !(s[0][1] === s[s.length - 1][1] || Math.abs(s[0][1] - s[s.length - 1][1]) < h.tall * 0.12))
    const high = all.filter(s => !low.includes(s)).map(s => (s.length < 2 ? [[s[0][0] + 4, foot(s[0][0]) - h.tall * 2.7]] as XY[] : Array.from({ length: 9 }, (_, i): XY => [s[0][0] - 8 + i * 5.5, foot(s[0][0]) - h.tall * 2.1 - i * 0.3])))
    x = Math.max(...low.flat().map(p => p[0])) + h.tall * 1.3; return [...low, ...high]
  })
}
test('dots and bars that fly up among the row above go with the word they belong to', () => {
  const words = ['it is not in the list', 'that is still the best', 'this list is in two bits', 'it lets the time tick']
  for (const apart of [90, 64, 54]) for (const climb of [0, 0.05, 0.1, -0.06]) {
    const rows = words.map((t, i) => flying(t, { x: 40, y: 140 + i * apart, tall: 20, climb })), { pieces } = plan(ink(rows.flat()))
    let from = 0
    assert.equal(pieces.length, words.length, `lines ${apart} apart, climbing ${climb}`)
    rows.forEach((r, i) => { assert.deepEqual(pieces[i].strokes, r.map((_, n) => from + n), `line ${i + 1} of those ${apart} apart, climbing ${climb}`); from += r.length })
  }
})
test('a word on a line of its own is not lost between two full ones', () => {
  for (const t of ['heap', 'yes', 'Fence', 'n = 2']) for (const apart of [90, 64, 54]) {
    const rows = ['every page has a place', t, 'half the pages are full'].map((w, i) => write(w, { x: 40, y: 100 + i * apart, tall: 20, messy: 0.5 })), { pieces } = plan(ink(rows.flat())), n = rows.map(r => r.length)
    assert.deepEqual(pieces.map(p => p.strokes.length), n, `${t}, on lines ${apart} apart`)
  }
})

/** The same strokes, with the pen lifted every little while on the way. */
const scraps = (strokes: XY[][], long: number): XY[][] => strokes.flatMap((s, n) => { const out: XY[][] = []; let from = 0, far = 0; for (let i = 1; i < s.length; i++) { far += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); if (far > long * (0.7 + 0.6 * ((n * 7 + i * 3) % 10) / 10) && i < s.length - 2) { out.push(s.slice(from, i + 1)); from = i; far = 0 } } return [...out, s.slice(from)] })
test('letters in pieces are put together before they are read', () => {
  for (let seed = 1; seed <= 20; seed++) {
    reset(seed * 5)
    const rows = NOTES.map((t, i) => joined(t, { x: 40, y: 100 + i * 60, tall: 20, messy: 0.7 })), whole = plan(ink(rows.flat())), cut = rows.map(r => scraps(r, 22)), of = plan(ink(cut.flat()))
    assert.ok(cut.flat().length > rows.flat().length * 3); assert.equal(of.pieces.length, 3, `hand ${seed}: ${of.pieces.length} pieces`); near(of.tall, whole.tall, 2.5, `hand ${seed}: a small letter`)
    let from = 0
    cut.forEach((r, i) => { assert.deepEqual(of.pieces[i].strokes, r.map((_, n) => from + n), `hand ${seed}, line ${i + 1}: every scrap is there, in order`); from += r.length })
    assert.deepEqual(toRead(of, ink(cut.flat())).map(l => l.length), toRead(whole, ink(rows.flat())).map(l => l.length), `hand ${seed}: as many strokes as before they were cut`)
  }
  // Letters that were drawn in more than one stroke stay that way, and so does the next letter after a bar that points at it.
  let made = 0, sent = 0
  for (let seed = 1; seed <= 40; seed++) { reset(seed * 3); const l = write('the text is in the next list', { x: 40, y: 100, tall: 20, messy: 1 }); made += l.length; sent += toRead(plan(ink(l)), ink(l))[0].length }
  assert.ok(sent > made * 0.99, `${made - sent} of ${made} joined that were not broken`)
})
test('writing at a slant is still sorted into its lines', () => {
  for (const climb of [0.2, 0.35, 0.5, -0.3, -0.5]) for (const lines of [1, 3]) {
    reset(9)
    const rows = NOTES.slice(0, lines).map((t, i) => write(t, { x: 40, y: 400 + i * 70, tall: 20, messy: 0.6, climb })), { pieces } = plan(ink(rows.flat()))
    assert.deepEqual(pieces.map(p => p.strokes.length).sort(), rows.map(r => r.length).sort(), `${lines} at a slant of ${climb}`)
  }
})

test('another colour starts another piece, and so does something far along the row', () => {
  const a: Hand = { x: 40, y: 100, tall: 20 }
  const { pieces } = plan([...ink(write('the', a)), ...ink(write('heap', { ...a, x: 130 }), '#d3233b'), ...ink(write('is full', { ...a, x: 230 }))])
  assert.deepEqual(pieces.map(p => p.color), ['#1d2f8f', '#d3233b', '#1d2f8f']); assert.deepEqual(pieces.map(p => p.first), [true, false, false]); assert.equal(new Set(pieces.map(p => p.base)).size, 1, 'all three stand on one line')
  const { pieces: cols } = plan(ink([...write('best case', a), ...write('worst case', { ...a, x: 560 })]))
  assert.equal(cols.length, 2); near(cols[1].x, 560, 3, 'the second column')
})

test('a row that climbs is set level at its middle, and on the printed line where there is one', () => {
  const climbing = ink(write('heap sort takes the same time', { x: 40, y: 200, tall: 20, climb: 0.08 }))
  const { pieces: [p] } = plan(climbing); near(p.base, 200 - 0.08 * (p.right - p.x) / 2, 4, 'its middle')
  const lined = plan(climbing, y => Math.round(y / 32) * 32); near(lined.pieces[0].base, p.base, 17, 'close by'); assert.equal(lined.pieces[0].base % 32, 0)
})

test('writing is handed over at the size of writing on paper, dots and all', () => {
  for (const tall of [9, 20, 55]) {
    const lines = ink(write('hip time', { x: 300, y: 900, tall })), of = plan(lines), [read] = toRead(of, lines)
    assert.equal(read.length, lines.length); assert.ok(read.every(s => s.length >= 4 && s.every(v => v > 0)), 'no stroke is a single point, or off the paper')
    // The h, first of all, is 1.7 small letters high.
    const ys = read[0].filter((_, i) => i % 2); near(Math.max(...ys) - Math.min(...ys), 12 * 1.68, 1.8, `written ${tall} high`)
  }
})

test('words are set as large as they were written, all alike, and standing where they stood', () => {
  reset(11)
  const lines = ink(NOTES.flatMap((t, i) => write(t, { x: 40 + [0, 9, -7][i], y: 100 + i * 64, tall: 20, messy: 0.8 }))), of = plan(lines), set = typeset(of, NOTES, type)
  assert.deepEqual(set.map(s => s.text), NOTES); assert.equal(new Set(set.map(s => s.size)).size, 1, 'one size')
  near(set[0].size, (20 * 1.7) / 0.8, 7, 'about as high as the writing')
  for (const s of set) { near(s.y + (LINE / 2 + type.foot) * s.size, s.piece.base, 0.01, 'on its line'); assert.ok(s.size * type.wide(s.text) < (s.piece.right - s.piece.x) * 1.1, 'no wider than the ink was') }
  assert.equal(new Set(set.map(s => s.x)).size, 1, 'rows that began at almost the same place begin at the same place')
  // Close to a size already on the page, that is the size.
  assert.equal(typeset(of, NOTES, type, [90, set[0].size * 0.9])[0].size, set[0].size * 0.9); assert.equal(typeset(of, NOTES, type, [90])[0].size, set[0].size)
})
test('a word or two are set as large as a page of them would be, capitals or not', () => {
  for (const t of ['DFA', 'NFA and DFA', 'Yes', 'sum', 'tall', 'heap', 'in all']) { const [s] = typeset(plan(ink(write(t, { x: 40, y: 100, tall: 20 }))), [t], type); near(s.size, 42, 7, t) }
  // One letter that shoots up doesn't make the rest larger.
  // Nor does it when two words were read as one.
  for (const as of [(t: string) => t, (t: string) => t.replace(' ', '')]) {
    const sizes = Array.from({ length: 30 }, (_, i) => { reset(i * 7 + 7); const t = NOTES[i % 3]; return typeset(plan(ink(write(t, { x: 40, y: 100, tall: 20, messy: 1 }))), [as(t)], { ...type, wide: () => 0.01 })[0].size })
    near(sizes.reduce((a, b) => a + b) / 30, 40.5, 2.5, 'untidy hands, on the whole'); assert.ok(Math.max(...sizes) - Math.min(...sizes) < 14, `from ${Math.min(...sizes)} to ${Math.max(...sizes)}`)
  }
  for (const said of ['heapsort takes the same', 'he ap sort takes the same', 'heapsorttakes thesame']) near(typeset(plan(ink(write('heap sort takes the same', { x: 40, y: 100, tall: 20 }))), [said], type)[0].size, 42, 6, said)
})
test('lines close together are set small enough not to touch', () => {
  const lines = ink(NOTES.flatMap((t, i) => write(t, { x: 40, y: 100 + i * 32, tall: 20 }))), set = typeset(plan(lines), NOTES, type)
  assert.ok(set[0].size <= 32 && set[0].size > 20, `${set[0].size} high on lines 32 apart`)
})
test('squeezed writing is set smaller, so that its words end where the ink did', () => {
  const lines = ink(write('worst case of quick sort', { x: 0, y: 100, tall: 20 }).map(l => l.map(([x, y]): XY => [x * 0.6, y]))), of = plan(lines), [s] = typeset(of, ['worst case of quick sort'], type)
  assert.ok(s.size < 42 * 0.8, `${s.size}`); near(s.size * type.wide(s.text), of.pieces[0].right - of.pieces[0].x, 0.09 * of.pieces[0].right, 'as wide as the ink')
  // A single letter is no measure of width.
  const one = plan(ink(write('i', { x: 40, y: 100, tall: 20 }))); assert.ok(typeset(one, ['i'], type)[0].size > 15)
})
test('what could not be read is left out, and words are never taken for a heading', () => {
  const lines = ink(NOTES.flatMap((t, i) => write(t, { x: 40, y: 100 + i * 64, tall: 20 }))), of = plan(lines)
  assert.deepEqual(typeset(of, ['heap  sort\ntakes', null, '  '], type).map(s => s.text), ['heap sort takes']); assert.deepEqual(typeset(of, [null, null, null], type), [])
  assert.doesNotMatch(typeset(of, ['# of swaps', null, null], type)[0].text, /^#/)
})

test('a power is noticed, because type sets it level', () => {
  const stepped = (t: XY[][]) => plan(ink(t)).pieces.some(p => p.stepped), row: Hand = { x: 40, y: 100, tall: 20 }
  const at = write('time is n', row), end = Math.max(...at.flat().map(p => p[0]))
  assert.ok(stepped([...at, ...write('2', { x: end + 4, y: 84, tall: 9 })]), 'raised'); assert.ok(stepped([...at, ...write('2', { x: end + 4, y: 108, tall: 8 })]), 'lowered')
  // The short arm of a Y is up in the air too, but the rest of the letter stands under it.
  assert.ok(!stepped(write('Yes the DFA is in F', row)), 'letters made of two strokes or more')
  let wrong = 0
  for (let seed = 1; seed <= 60; seed++) { reset(seed * 13); if (stepped(NOTES.flatMap((t, i) => write(t, { ...row, y: 100 + i * 70, messy: 1 })))) wrong++ }
  assert.ok(wrong <= 3, `seen where there is none in ${wrong} of 60`)
})

/* ---------- formulas, boxes, and what was written last ---------- */

/** A reader that knows what was written, by how many strokes each line has. It sees TeX in formulas, and in lines that hold one. */
const knows = (words: string[], sums: string[]) => {
  const asked: string[] = [], count = (t: string) => write(t, { x: 0, y: 0, tall: 20 }).length
  const read = async (lines: number[][][]): Promise<Read[]> => lines.map(l => {
    for (let a = 0; a < words.length; a++) for (let b = words.length; b > a; b--) { const t = words.slice(a, b), text = t.join(' '); if (count(text) === l.length && !asked.includes(text)) { asked.push(text); return { text, ...(t.some(w => sums.includes(w)) && { formula: true as const }) } } }
    return { text: null }
  })
  return { read, asked }
}

test('a formula in a line stays ink, and the words around it are read on their own', async () => {
  const line = 'heap sort takes O(n) at its best', lines = ink(write(line, { x: 40, y: 100, tall: 20 })), of = plan(lines), { read, asked } = knows(line.split(' '), ['O(n)'])
  assert.equal(of.pieces.length, 1); assert.equal(of.pieces[0].words.length, 7)
  const all = await hear(of, lines, read), got = all.filter(g => g.said.text); assert.deepEqual(got.map(g => g.said.text), ['heap sort takes', 'at its best']); assert.equal(asked[0], line, 'first all of it, then a word at a time, then what stands together')
  const at = of.pieces[0].words, [a, b] = got.map(g => g.piece); assert.equal(a.x, at[0].x); assert.equal(a.right, at[2].right); assert.equal(a.room, at[3].x); assert.equal(b.x, at[4].x); assert.equal(b.room, undefined); assert.ok(a.first && !b.first)
  // Every stroke is in one of them, apart from those of the formula.
  const kept = at[3].whole.flat(); assert.deepEqual(all.filter(g => g.said.formula).map(g => g.piece.strokes), [kept]); assert.deepEqual([...a.strokes, ...kept, ...b.strokes].sort((x, y) => x - y), lines.map((_, i) => i))
  // Wide type doesn't run over the formula.
  const [one] = lay(of, got, { ...type, wide: t => type.wide(t) * 1.4 }); assert.ok(one.x + type.wide(one.text) * 1.4 * one.size <= at[3].x, `ends at ${one.x + type.wide(one.text) * 1.4 * one.size}, and the formula begins at ${at[3].x}`)
})

test('a line that only looked like a formula is taken as it was read', async () => {
  const line = 'worst case of it', lines = ink(write(line, { x: 40, y: 100, tall: 20 })), of = plan(lines)
  const got = await hear(of, lines, async l => (l.length === 1 ? [{ text: line, formula: true }] : line.split(' ').map(text => ({ text })))); assert.deepEqual(got.map(g => [g.piece, g.said.text]), [[of.pieces[0], line]])
  // Nothing but a formula: nothing to set.
  const sum = ink(write('O(n)', { x: 40, y: 100, tall: 20 })); assert.deepEqual((await hear(plan(sum), sum, async l => l.map(() => ({ text: 'On', formula: true as const })))).map(g => g.said), [{ text: null, formula: true }])
  assert.deepEqual((await hear(of, lines, async () => [])).map(g => g.said.text), [null], 'a reader that says nothing')
})

test('which words of a line are mathematics', () => {
  const sums = (line: string) => { const words = line.split(' '), is = maths(words.map(text => ({ text }))); return words.filter((_, i) => is[i]).join(' ') }
  assert.equal(sums('heap sort takes O(n log n) time'), 'O(n log n)'); assert.equal(sums('T(n) = 2T(n/2) + n by master theorem'), 'T(n) = 2T(n/2) + n'); assert.equal(sums('so x = 5 here'), 'x = 5'); assert.equal(sums('a cost of 2n for n items'), '2n')
  assert.equal(sums('so P(A|B) = 0.25 here'), 'P(A|B) = 0.25'); assert.equal(sums('it has n-1 edges and 2^n subsets'), 'n-1 2^n'); assert.equal(sums('there are n! = 120 orders'), 'n! = 120')
  for (const t of ['a B+ tree of order 5', 'use C++ or C', 'a queue (first in, first out) is fair', 'it has 3 states', 'the (LIFO) order']) assert.equal(sums(t), '', t)
  assert.deepEqual(maths([{ text: 'On', formula: true }, { text: 'time' }, { text: null }]), [true, false, true])
})

const ring = (x: number, y: number, w: number, h: number): XY[] => Array.from({ length: 41 }, (_, i): XY => [x + w / 2 - (w / 2) * Math.cos((i / 40) * Math.PI * 2), y + h / 2 - (h / 2) * Math.sin((i / 40) * Math.PI * 2)])
const box = (x: number, y: number, w: number, h: number): XY[] => [[x, y], [x + w / 2, y], [x + w, y], [x + w, y + h / 2], [x + w, y + h], [x + w / 2, y + h], [x, y + h], [x, y + h / 2], [x + 1, y + 2]]
test('a box or a ring round a word stays as it was drawn', () => {
  const words = write('heap sort', { x: 100, y: 100, tall: 20 }), xs = words.flat().map(p => p[0]), wide = Math.max(...xs) - 100
  for (const [what, round] of [['a ring', ring(76, 58, wide + 48, 66)], ['a box', box(84, 62, wide + 32, 56)]] as const) {
    const { pieces } = plan(ink([...words, round])); assert.equal(pieces.length, 1, what); assert.deepEqual(pieces[0].strokes, words.map((_, i) => i), what); assert.equal(pieces[0].words.length, 2, what)
  }
  // An o is round as well, and so is what joined writing goes round.
  const o = write('O of n', { x: 40, y: 100, tall: 20 }); assert.deepEqual(plan(ink(o)).pieces.flatMap(p => p.strokes), o.map((_, i) => i))
  const j = joined('institution of it', { x: 40, y: 100, tall: 20 }); assert.equal(plan(ink(j)).pieces.flatMap(p => p.strokes).length, j.length)
})

test('what was written last ends at a pause, or where it stands somewhere else', () => {
  const [a, b, c] = NOTES.map((t, i) => write(t, { x: 40, y: 100 + i * 64, tall: 20 })), all = ink([...a, ...b, ...c]), n = [a.length, b.length, c.length], from = (w: (number | undefined)[]) => latest(all, w)[0]
  const at = (gap1: number, gap2: number) => all.map((_, i) => i * 400 + (i >= n[0] ? gap1 : 0) + (i >= n[0] + n[1] ? gap2 : 0))
  assert.equal(from(at(5000, 5000)), 0, 'three lines, one after another'); assert.equal(from(at(5000, 200_000)), n[0] + n[1], 'only the last'); assert.equal(from(at(200_000, 5000)), n[0], 'the last two')
  assert.equal(from(all.map(() => undefined)), 0, 'from before this was opened, all that stands together'); assert.equal(from(all.map((_, i) => (i < n[0] ? undefined : i * 400))), n[0], 'and the new apart from the old')
  // Far below, or in another column.
  const far = ink([...a, ...write('see page two', { x: 40, y: 400, tall: 20 })]); assert.equal(latest(far, [])[0], a.length); const beside_ = ink([...write('best', { x: 40, y: 100, tall: 20 }), ...write('worst', { x: 900, y: 100, tall: 20 })]); assert.equal(latest(beside_, [])[0], write('best', { x: 0, y: 0, tall: 20 }).length)
  // A large drawing is passed over, wherever it comes.
  const big = box(300, 60, 240, 300), drawn = ink([...a, big, ...b]); assert.deepEqual(latest(drawn, []), [...a.map((_, i) => i), ...b.map((_, i) => a.length + 1 + i)]); assert.deepEqual(latest([], []), [])
})
