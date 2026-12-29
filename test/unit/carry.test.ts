import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Item } from '../../src/core/types'
import { carried, makeRoom, patches, spread, unfolded } from '../../src/notes/carry'
import { ACROSS, addCard, amend, branch, cardOf, EMPTY, opened, redone, remove, shrunk, SLIDE, treeOf, wideOf, type Board } from '../../src/notes/graph'
import { bounds } from '../../src/core/geometry'
import type { Artist, Doc } from '../../src/pages/document'
import { pathOf } from '../../src/pages/keys'

/** One white slide, 800 across like the board on it, so that what is on it can be written down in plain numbers. */
const KEY = '+notes-800x450-aaaa', page = { key: KEY, about: '1', own: { w: ACROSS, h: 450 }, w: ACROSS, h: 450, shift: { x: 0, y: 0 } }
const docOf = (b: Board) => ({ page: () => page, boardOf: () => b, inkFor: (items: readonly Item[]) => items.map(item => ({ item, tf: { s: 1, dx: 0, dy: 0 } })) }) as unknown as Doc
const line = (id: string, x: number, y: number): Item => ({ id, z: 0, layer: 'in:#beside', type: 'stroke', pen: 'fountain', color: '#1d2f8f', alpha: 1, size: 3, pts: [x, y, 0.5, x + 40, y + 2, 0.5, x + 80, y, 0.5], anchor: { path: pathOf(KEY), x: 0, y: 0, w: ACROSS } }) as unknown as Item
const mid = (i: Item) => { const b = bounds(i); return [Math.round(b.x + b.w / 2), Math.round(b.y + b.h / 2)] }
const size = (b: Board, h: Record<string, number>) => (id: string) => ({ w: wideOf(cardOf(b, id)), h: h[id] ?? 100 })
/** A note with another hanging from it, and one by itself, each with a line drawn low down on it. */
function three() {
  let b: Board = EMPTY
  const a = addCard(b, { x: 26, y: 26 }, { id: SLIDE }); b = a.board; const c = addCard(b, { x: 330, y: 40 }, { id: a.card.id }); b = c.board; const d = addCard(b, { x: 26, y: 260 }, { id: SLIDE }); b = d.board
  const ids = [a.card.id, c.card.id, d.card.id], tall = Object.fromEntries(ids.map(i => [i, 160])), ink = b.cards.map((x, i) => line(`l${i}`, x.x + 30, x.y + 140))
  return { b, ids, tall, ink, size: size(b, tall) }
}

test('handwriting is put away with the note it lies on, and comes back to the same place on it', () => {
  const { b, ids, ink, size } = three(), small = shrunk(b, { w: 800, h: 450 }), shut = carried(docOf(b), ink, KEY, b, small, size)
  assert.equal(shut.del.length, 3); assert.equal(shut.add.length, 0, 'nothing is left floating beside a shrunk note'); for (const id of ids) assert.equal(cardOf(shut.board, id)!.kept?.ink.length, 1)
  // Opened again, all of it is exactly where it was.
  const back = carried(docOf(shut.board), [], KEY, shut.board, opened(shut.board).board, () => ({ w: 236, h: 36 }))
  assert.deepEqual(back.add.map(mid).sort(), ink.map(mid).sort()); assert.deepEqual(back.add.map(i => i.id).sort(), ink.map(i => i.id).sort()); assert.ok(back.board.cards.every(c => !c.kept))
})

test('a note opened somewhere else has its handwriting there', () => {
  const { b, ids, ink, size } = three(), shut = carried(docOf(b), ink, KEY, b, amend(b, ids[0], { min: true }), size), moved = amend(shut.board, ids[0], { x: 226, y: 126 })
  const back = carried(docOf(moved), ink.slice(1), KEY, moved, amend(moved, ids[0], { min: undefined }), size); assert.equal(back.add.length, 1); assert.deepEqual(mid(back.add[0]), [mid(ink[0])[0] + 200, mid(ink[0])[1] + 100])
})

test('folding takes away what is on the branch, and only that', () => {
  const { b, ids, ink, size } = three(), shut = carried(docOf(b), ink, KEY, b, amend(b, ids[0], { fold: true }), size)
  assert.deepEqual(shut.del.map(i => i.id), ['l1']); assert.equal(cardOf(shut.board, ids[1])!.kept?.ink.length, 1)
  const back = carried(docOf(shut.board), [ink[0], ink[2]], KEY, shut.board, amend(shut.board, ids[0], { fold: undefined }), size); assert.deepEqual(back.add.map(mid), [mid(ink[1])])
})

test('a copy of a shrunk note brings a copy of its handwriting, under a name of its own', () => {
  const { b, ids, ink, size } = three(), shut = carried(docOf(b), ink, KEY, b, amend(b, ids[0], { min: true }), size), back = carried(docOf(shut.board), ink, KEY, shut.board, amend(shut.board, ids[0], { min: undefined }), size)
  assert.equal(back.add.length, 1); assert.notEqual(back.add[0].id, 'l0')
})

test('what goes into a PDF has every note open with its handwriting on it', async () => {
  const { b, ids, ink, size } = three(), folded = amend(b, ids[0], { fold: true }), shut = carried(docOf(b), ink, KEY, b, amend(folded, ids[2], { min: true }), size), left = ink.filter(i => !shut.del.includes(i))
  assert.equal(left.length, 1)
  // Laying it out moves the one by itself a little further down.
  const press = { settle: async (_k: string, x: Board) => amend(x, ids[2], { y: 300 }) } as unknown as Artist, out = await spread(docOf(shut.board), press, left, KEY)
  assert.ok(out.board.cards.every(c => !c.min && !c.fold && !c.kept)); const all = [...left.filter(i => !out.del.includes(i)), ...out.add]; assert.equal(all.length, 3)
  assert.deepEqual(all.map(mid).sort(), [mid(ink[0]), mid(ink[1]), [mid(ink[2])[0], mid(ink[2])[1] + 40]].sort())
  // One with nothing shut is left exactly as it is.
  const same = await spread(docOf(b), press, ink, KEY); assert.equal(same.board, b); assert.deepEqual([same.del, same.add], [[], []]); assert.equal(unfolded(b), b)
})

test('undo changes only what that step had changed, whatever has been done there since', () => {
  const { b, ids } = three(), before = b, after = remove(b, branch(treeOf(b), ids[0]), true)
  assert.equal(redone(after, after, before), before, 'with nothing done since, it is simply how it was')
  // Notes were sent here, then something else was written. Taking the first back leaves the second.
  const sent = addCard(EMPTY, { x: 26, y: 26 }, { id: SLIDE }), later = addCard(sent.board, { x: 26, y: 200, doc: { type: 'doc' } }, { id: SLIDE }), undone = redone(later.board, sent.board, EMPTY)
  assert.deepEqual(undone.cards.map(c => c.id), [later.card.id]); assert.equal(undone.links.length, 1)
  // A note deleted and brought back, while another was changed meanwhile.
  const mean = amend(after, ids[2], { x: 500 }), again = redone(mean, after, before); assert.equal(again.cards.length, 3); assert.equal(cardOf(again, ids[2])!.x, 500); assert.equal(again.links.length, before.links.length)
  // Only the part of a note that the step had touched goes back.
  const coloured = amend(b, ids[2], { hue: 3 }), written = amend(coloured, ids[2], { doc: { type: 'doc', content: [] } }), plain = redone(written, coloured, b); assert.equal(cardOf(plain, ids[2])!.hue, undefined); assert.ok(cardOf(plain, ids[2])!.doc)
})

test('under a note that grows, handwriting goes down as one piece, and pushes what is typed below it', () => {
  let b: Board = EMPTY; const a = addCard(b, { x: 26, y: 26 }, { id: SLIDE }); b = a.board; const c = addCard(b, { x: 26, y: 330 }, { id: SLIDE }); b = c.board
  // Three lines of writing under the first note, a note under them, and a line far off to the side.
  const ink = [line('one', 60, 160), line('two', 60, 200), line('three', 60, 240), line('beside', 500, 200)], all = patches(docOf(b), ink, KEY, b, size(b, { [a.card.id]: 100, [c.card.id]: 60 })), at = () => all.map(p => Math.round(p.y)), was = at(); assert.equal(all.length, 4)
  const next = makeRoom(b, a.card.id, size(b, { [a.card.id]: 190, [c.card.id]: 60 }), all), by = at().map((y, i) => y - was[i]); assert.ok(by[0] > 0); assert.deepEqual(by, [by[0], by[0], by[0], 0], 'the lines keep their distance, and the one beside stays')
  assert.ok(Math.min(...all.slice(0, 3).map(p => p.y)) >= 26 + 190, 'clear of the note'); assert.ok(cardOf(next, c.card.id)!.y >= Math.max(...all.slice(0, 3).map(p => p.y + p.h)), 'and the note below is clear of them'); assert.equal(cardOf(next, a.card.id)!.y, 26)
  // Growing by less than there is room for moves nothing.
  const same = patches(docOf(b), ink, KEY, b, size(b, { [a.card.id]: 100, [c.card.id]: 60 })), old = same.map(p => p.y); assert.equal(makeRoom(b, a.card.id, size(b, { [a.card.id]: 110, [c.card.id]: 60 }), same), b); assert.deepEqual(same.map(p => p.y), old)
})
