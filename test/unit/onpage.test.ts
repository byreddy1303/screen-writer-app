import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addCard, amend, boxOf, cardOf, EMPTY, footOf, makeWay, meets, placeOn, sizeIn, SLIDE, treeOf, type Board } from '../../src/notes/graph.ts'
import { boxed, longer, roomAt, settingOf, typeOf, within } from '../../src/notes/onpage.ts'
import { marks, PAGE } from '../../src/pages/paper.ts'

const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] }
const put = (b: Board, x: number, y: number, w: number, h: number, on = SLIDE) => addCard(b, { x, y, w, h, doc }, { id: on })

test('typing is set by the lines of the paper', () => {
  const r = settingOf('ruled', PAGE), u = 794 / 800
  assert.ok(Math.abs(r.lead * u - 32) < 0.01 && Math.abs(r.first! * u - 112) < 0.01, 'the lines that are drawn'); assert.ok(r.type > 16 && r.type < 20); assert.ok((r.left + 17) * u > 92, 'inside the margin')
  const small = settingOf('ruled', { w: 960, h: 540 }); assert.ok(Math.abs(small.first! * 1.2 - 64) < 0.01, 'which begin higher on a page like a slide'); assert.equal(settingOf('plain', PAGE).first, null); assert.equal(settingOf('slate', PAGE).dark, true)
  assert.ok(settingOf('ruled', PAGE, 794 + 300).w > 1090, 'and room made beside the page is part of it')
  // Large writing takes as many lines as it needs.
  assert.equal(typeOf(r, {}).lead, r.lead); assert.ok(Math.abs(typeOf(r, { size: 2.6 }).lead - 2 * r.lead) < 0.01)
})

test('a page grows by steps that keep every ruling, and goes on as it began', () => {
  assert.equal(longer(undefined, PAGE), 0); assert.equal(longer(put(EMPTY, 90, 900, 300, 120).board, PAGE), 0)
  const more = longer(put(EMPTY, 90, 900, 300, 1100).board, PAGE); assert.ok(more >= 890 && more < 1010); assert.equal(more % 96, 0); assert.equal(longer({ ...EMPTY, more: { b: 240 } }, PAGE) % 96, 0)
  for (const p of ['ruled', 'grid', 'dots', 'khadi', 'graph', 'muggu'] as const) {
    const was = marks(p), now = marks(p, { w: PAGE.w, h: PAGE.h + more }, PAGE.h), across = (l: typeof was) => l.filter(m => m.y1 === m.y2).map(m => `${m.x1} ${m.y1}`), have = new Set(across(now))
    assert.ok(across(was).every(k => have.has(k)), `${p}: nothing that was there has moved`); assert.ok(now.some(m => m.y1 > PAGE.h + 40))
  }
  // A small page that grows past the height of a large one keeps its first line.
  const s = { w: 960, h: 540 }; assert.equal(Math.min(...marks('ruled', { w: 960, h: 1020 }, 540).filter(m => m.y1 === m.y2).map(m => m.y1)), Math.min(...marks('ruled', s).filter(m => m.y1 === m.y2).map(m => m.y1)))
  // What belongs at the foot of a page stays there.
  const c = marks('cornell'), d = marks('cornell', { w: PAGE.w, h: PAGE.h + 192 }, PAGE.h); assert.deepEqual(d.slice(0, c.length), c); assert.ok(d.slice(c.length).every(m => m.y1 > PAGE.h))
})

test('something new goes under everything, and a branch beside what it hangs from only if there is room', () => {
  const on = { w: 800, left: 86 }, box = { w: 236, h: 46 }
  let { board: b, card: a } = put(EMPTY, 86, 100, 300, 60)
  assert.deepEqual(placeOn(b, sizeIn(b), on, SLIDE, box, 0), { x: 86, y: 170 }); assert.equal(placeOn(b, sizeIn(b), on, SLIDE, box, 700).y, 710, 'under the handwriting too')
  const p = placeOn(b, sizeIn(b), on, a.id, box, 0); assert.ok(p.x > 386 && p.x + box.w <= 800, 'beside it'); b = put(b, p.x, p.y, box.w, 60, a.id).board
  const q = placeOn(b, sizeIn(b), on, a.id, box, 0); assert.ok(q.y >= p.y + 60, 'the next under that'); const wide = put(EMPTY, 86, 100, 690, 60), r = placeOn(wide.board, sizeIn(wide.board), on, wide.card.id, box, 0); assert.ok(r.y >= 160 && r.x > 86, 'under one that fills the page, set in a little')
})

test('nothing leaves the page at the sides, and words by themselves have no frame', () => {
  const on = settingOf('plain', PAGE), far = put(EMPTY, 900, -40, 236, 60), b = within(on, far.board), c = b.cards[0]; assert.ok(c.x + c.w <= 800 && c.y === 0); assert.equal(within(on, b), b, 'left alone when it is all right')
  const t = (x: Board) => treeOf(x); assert.equal(boxed(t(b), c), false); assert.equal(boxed(t(b), { ...c, mark: 'formula' }), true); assert.equal(boxed(t(b), { ...c, box: true }), true); const two = put(b, 100, 200, 100, 40, c.id); assert.equal(boxed(t(two.board), cardOf(two.board, c.id)!), true); assert.equal(boxed(t(two.board), two.card), true)
  assert.ok(roomAt(on, 86) > 690 && roomAt(on, 790) >= 110)
})

test('text counts as wide as it is, and what it grows over lands on a line', () => {
  const { board, card } = addCard(EMPTY, { x: 86, y: 100, w: 700, h: 60, fit: true, wide: 140, doc }), beside = put(board, 400, 100, 200, 60); assert.equal(sizeIn(beside.board)(card.id).w, 140); assert.equal(makeWay(beside.board, sizeIn(beside.board), card.id), beside.board, 'nothing beside a short word has to move')
  const under = put(board, 86, 150, 200, 40), grown = amend(under.board, card.id, { h: 160 }), out = makeWay(grown, sizeIn(grown), card.id, (_, y) => Math.ceil(y / 32) * 32), z = cardOf(out, under.card.id)!; assert.equal(z.y % 32, 0); assert.ok(!meets(boxOf(cardOf(out, card.id)!, sizeIn(out)), boxOf(z, sizeIn(out)))); assert.equal(footOf(out), z.y + 40)
})
