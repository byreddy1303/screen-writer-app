import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACROSS, addCard, APART, arrange, boxOf, branch, CARD, cardOf, clearOf, copyIn, copyOut, EDGE, EMPTY, folded, freshSize, hang, join, lineOf, makeWay, meets, opened, pinsOf, placeFor, remove, roomFor, settled, sheetFor, shift, shrunk, SLIDE, treeOf, turned, amend, type Board, type Size, type Way, sizeIn, stretch, tie, untie } from '../../src/notes/graph.ts'

const base: Size = freshSize({ w: 960, h: 540 })
/** Cards of many heights, some with others hanging from them. */
function some(n: number, seed = 7, linked = 0.55): { b: Board; size: (id: string) => Size } {
  let r = seed; const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647
  let b = EMPTY; const ids: string[] = [], h = new Map<string, number>()
  for (let i = 0; i < n; i++) {
    const from = ids.length && rnd() < linked ? ids[Math.floor(rnd() * ids.length)] : SLIDE
    const made = addCard(b, { x: 0, y: 0, w: rnd() < 0.15 && linked ? 520 : CARD }, { id: from }); b = made.board; ids.push(made.card.id); h.set(made.card.id, 40 + Math.round(rnd() * 260))
  }
  return { b, size: id => ({ w: cardOf(b, id)?.w ?? CARD, h: h.get(id) ?? 100 }) }
}

test('a note slide starts the shape of its slide and grows to hold what is on it', () => {
  assert.deepEqual(base, { w: 800, h: 450 }); assert.deepEqual(freshSize({ w: 595, h: 842 }), { w: 800, h: 1132 })
  const size = () => ({ w: 250, h: 100 })
  const whole = { x: 0, y: 0, ...base }; assert.deepEqual(sheetFor(EMPTY, size, base), whole)
  assert.deepEqual(sheetFor(addCard(EMPTY, { x: 26, y: 26 }).board, size, base), whole)
  const low = sheetFor(addCard(EMPTY, { x: 26, y: 700 }).board, size, base); assert.equal(low.w, 800); assert.ok(low.h >= 826 && low.h < 860)
  assert.ok(sheetFor(addCard(EMPTY, { x: 900, y: 26 }).board, size, base).w >= 1176)
  // Left and up as well, without losing any of what it had.
  const up = sheetFor(addCard(EMPTY, { x: -300, y: -120 }).board, size, base); assert.ok(up.x <= -326 && up.y <= -146); assert.equal(up.x + up.w, 800); assert.equal(up.y + up.h, 450)
})

test('arranging never lays one card on another, or off the slide', () => {
  for (const way of ['auto', 'columns', 'right', 'down', 'middle'] as Way[]) for (let n = 1; n < 34; n += 4) for (const seed of [3, 11, 29]) {
    const { b, size } = some(n, seed), out = arrange(b, size, base, way), boxes = out.cards.map(c => boxOf(c, size)), sheet = sheetFor(out, size, base)
    boxes.forEach((a, i) => { assert.ok(a.x >= sheet.x + EDGE - 1 && a.y >= sheet.y + EDGE - 1 && a.x + a.w <= sheet.x + sheet.w - EDGE + 1 && a.y + a.h <= sheet.y + sheet.h - EDGE + 1, `${way} ${n}: off the slide`); for (const z of boxes.slice(i + 1)) assert.ok(!meets(a, z, 8), `${way} ${n} ${seed}: two cards touch`) })
    assert.equal(out.cards.length, n); assert.deepEqual(out.links, b.links)
  }
})

test('separate notes fill the slide across before going down, and stay as wide as it is', () => {
  const { b, size } = some(9, 5, 0), out = arrange(b, size, base)
  assert.equal(sheetFor(out, size, base).w, ACROSS); assert.ok(out.cards[1].x > out.cards[0].x); assert.equal(out.cards[1].y, out.cards[0].y)
})

test('one topic with several branches can be a map around it', () => {
  let b = EMPTY; const top = addCard(b, { x: 0, y: 0 }, { id: SLIDE }); b = top.board
  for (let i = 0; i < 6; i++) b = addCard(b, { x: 0, y: 0 }, { id: top.card.id }).board
  const out = arrange(b, () => ({ w: 200, h: 60 }), base, 'middle'), c = out.cards[0]
  assert.equal(out.cards.filter(k => k.x > c.x + 200).length, 3); assert.equal(out.cards.filter(k => k.x + 200 < c.x).length, 3)
  const s = sheetFor(out, () => ({ w: 200, h: 60 }), base); assert.ok(Math.abs(c.x + 100 - (s.x + s.w / 2)) < 21, 'and the slide grows evenly round it')
})

test('every new card finds a free place, near what it hangs from', () => {
  let b = EMPTY; const size = () => ({ w: CARD, h: 90 })
  for (let i = 0; i < 24; i++) { const from = i % 3 && b.cards.length ? b.cards[i % b.cards.length].id : SLIDE; b = addCard(b, placeFor(b, size, base, from, size()), { id: from }).board }
  const boxes = b.cards.map(c => boxOf(c, size))
  boxes.forEach((a, i) => { assert.ok(a.x >= EDGE - 1 && a.y >= EDGE - 1, JSON.stringify(a)); for (const z of boxes.slice(i + 1)) assert.ok(!meets(a, z), `${JSON.stringify(a)} ${JSON.stringify(z)}`) })
  // The first few simply go across the top.
  let c = EMPTY; for (let i = 0; i < 3; i++) c = addCard(c, placeFor(c, size, base, SLIDE, size()), { id: SLIDE }).board
  assert.deepEqual(c.cards.map(k => k.y), [EDGE, EDGE, EDGE])
})

test('a graph, not only a tree: rings and cross lines are fine, and each card hangs from the nearest to the page', () => {
  let b = EMPTY; const ids: string[] = []
  for (let i = 0; i < 4; i++) { const m = addCard(b, { x: 0, y: 0 }, { id: i ? ids[i - 1] : SLIDE }); b = m.board; ids.push(m.card.id) }
  const [a, c, d, e] = ids
  assert.deepEqual(treeOf(b).order.map(o => o.deep), [0, 1, 2, 3])
  b = join(b, a, e); b = join(b, e, a); assert.equal(b.links.length, 5, 'joining twice makes one line')
  const t = treeOf(b); assert.equal(t.parent.get(e), a); assert.equal(t.parent.get(d), c)
  assert.equal(join(b, a, a), b)
  b = join(b, d, SLIDE, { text: 'see' }); assert.equal(b.links.at(-1)!.a, SLIDE, 'the page is always the first end')
  assert.equal(treeOf(b).parent.get(d), SLIDE)
})

test('removing a card keeps what hung from it, joined where the card was', () => {
  let b = EMPTY
  const one = addCard(b, { x: 0, y: 0 }, { id: SLIDE, spot: { x: 0.2, y: 0.3, w: 0.1, h: 0.1 } }); b = one.board
  const two = addCard(b, { x: 0, y: 0 }, { id: one.card.id }); b = two.board
  const three = addCard(b, { x: 0, y: 0 }, { id: two.card.id }); b = three.board
  const less = remove(b, [one.card.id]), t = treeOf(less)
  assert.equal(less.cards.length, 2); assert.equal(t.parent.get(two.card.id), SLIDE); assert.equal(t.parent.get(three.card.id), two.card.id)
  assert.deepEqual(less.links.find(l => l.b === two.card.id)!.spot, { x: 0.2, y: 0.3, w: 0.1, h: 0.1 }, 'and its spot on the page')
  assert.equal(remove(b, [one.card.id], true).cards.length, 0, 'or the whole branch goes')
  assert.equal(remove(b, [one.card.id, two.card.id]).links[0].b, three.card.id)
})

test('hanging a card elsewhere: order is kept, and it can’t hang from its own branch', () => {
  let b = EMPTY; const ids: string[] = []
  for (let i = 0; i < 3; i++) { const m = addCard(b, { x: 0, y: 0 }, { id: SLIDE }); b = m.board; ids.push(m.card.id) }
  const kids = (x: Board, of = SLIDE) => treeOf(x).kids.get(of)
  assert.deepEqual(kids(hang(b, ids[2], SLIDE, ids[0])), [ids[2], ids[0], ids[1]])
  const under = hang(b, ids[1], ids[0]); assert.deepEqual(kids(under, ids[0]), [ids[1]]); assert.deepEqual(kids(under), [ids[0], ids[2]])
  assert.equal(hang(under, ids[0], ids[1]), under)
  assert.deepEqual(branch(treeOf(under), ids[0]), [ids[0], ids[1]])
})

test('folding hides a branch and arranging closes the gap', () => {
  const { b, size } = some(14, 5), t = treeOf(b), top = t.order.find(o => t.kids.get(o.id)?.length)!.id
  const shut = amend(b, top, { fold: true }), gone = folded(shut)
  assert.equal(gone.size, branch(t, top).length - 1); assert.ok(!gone.has(top))
  const area = (x: Board) => { const s = sheetFor(arrange(x, size, base, 'right'), size, base); return s.w * s.h }
  assert.ok(area(shut) <= area(b))
})

test('copies get new names and keep their own lines', () => {
  let b = EMPTY
  const a = addCard(b, { x: 10, y: 10 }, { id: SLIDE }); b = a.board
  const c = addCard(b, { x: 20, y: 200 }, { id: a.card.id }); b = c.board
  const out = copyOut(b, [a.card.id, c.card.id]), back = copyIn(b, out, { x: 30, y: 30 }, SLIDE)
  assert.equal(back.cards.length, 4); assert.equal(new Set(back.cards.map(x => x.id)).size, 4)
  const t = treeOf(back), [na, nc] = back.cards.slice(2); assert.equal(t.parent.get(nc.id), na.id); assert.equal(t.parent.get(na.id), SLIDE); assert.equal(na.x, 40)
  // Copying only the lower one joins it to wherever it is put.
  const low = copyIn(b, copyOut(b, [c.card.id]), { x: 0, y: 0 }, a.card.id); assert.equal(treeOf(low).kids.get(a.card.id)!.length, 2)
})

test('a card that grows pushes the ones below it down, and nothing else', () => {
  let b = EMPTY; const h = new Map<string, number>(), size = (id: string) => ({ w: 300, h: h.get(id)! })
  for (const [x, y] of [[700, 0], [700, 130], [700, 260], [-400, 0]]) { const m = addCard(b, { x, y }); b = m.board; h.set(m.card.id, 100) }
  h.set(b.cards[0].id, 300)
  const out = makeWay(b, size, b.cards[0].id)
  assert.equal(out.cards[0].y, 0); assert.equal(out.cards[1].y, 300 + APART); assert.equal(out.cards[2].y, 400 + 2 * APART); assert.equal(out.cards[3].y, 0)
  assert.equal(makeWay(out, size, b.cards[0].id), out)
})

test('lines leave and arrive at the edges that face each other', () => {
  const a = { x: 300, y: 100, w: 200, h: 80 }, card = (x: number, y: number) => ({ x, y, w: 200, h: 80 })
  const right = lineOf(a, card(600, 100)); assert.equal(right.from.x, 500); assert.equal(right.to.x, 600); assert.equal(right.from.y, right.to.y)
  const left = lineOf(a, card(20, 300)); assert.equal(left.from.x, 300); assert.equal(left.to.x, 220)
  const down = lineOf(a, card(310, 300)); assert.equal(down.from.y, 180); assert.equal(down.to.y, 300)
  // Every branch leaves from the same point, and one that is nearly level is drawn level.
  assert.deepEqual(lineOf(a, card(600, 20)).from, lineOf(a, card(600, 400)).from); const near = lineOf(a, card(600, 103)); assert.equal(near.from.y, near.to.y)
})

test('spots on the slide are numbered once each, across all its note slides', () => {
  const spot = { x: 0.2, y: 0.3, w: 0.1, h: 0.1 }; let b = EMPTY
  b = addCard(b, { x: 0, y: 0 }, { id: SLIDE, spot }).board; b = addCard(b, { x: 0, y: 0 }, { id: SLIDE }).board; b = addCard(b, { x: 0, y: 0 }, { id: SLIDE, spot: { x: 0.7, y: 0.5 } }).board
  const two = addCard(EMPTY, { x: 0, y: 0 }, { id: SLIDE, spot: { ...spot } }).board, pins = pinsOf([b, two])
  assert.deepEqual(pins.map(p => [p.n, p.cards.length]), [[1, 2], [2, 1]]); assert.equal(pins[0].cards[1], two.cards[0].id)
})

test('turning the page four times brings every spot back', () => {
  const b = addCard(EMPTY, { x: 0, y: 0 }, { id: SLIDE, spot: { x: 0.1, y: 0.2, w: 0.3, h: 0.05 } }).board
  const once = turned(b).links[0].spot!; assert.ok(Math.abs(once.x - 0.75) < 1e-9); assert.equal(once.y, 0.1); assert.equal(once.w, 0.05); assert.equal(once.h, 0.3)
  const all = turned(turned(turned(turned(b)))).links[0].spot!
  for (const k of ['x', 'y', 'w', 'h'] as const) assert.ok(Math.abs(all[k]! - b.links[0].spot![k]!) < 1e-9)
})

test('white space can be pulled out on any side, and trimmed again', () => {
  const base = { w: 800, h: 450 }, wide = stretch(EMPTY, { l: 200, b: 300 })
  assert.deepEqual(sheetFor(wide, sizeIn(wide), base), { x: -200, y: 0, w: 1000, h: 750 })
  const more = stretch(wide, { l: 100, r: 60 }); assert.deepEqual(more.more, { l: 200, t: 0, r: 60, b: 300 }, 'it never takes space back by itself')
  const { board } = addCard(more, { x: 900, y: 40, h: 50 }, { id: SLIDE })
  assert.equal(sheetFor(board, sizeIn(board), base).w, 200 + 800 + 380, 'a card further out counts too')
  assert.equal(stretch(board).more, undefined); assert.equal(sheetFor(stretch(board), sizeIn(board), base).x, 0)
})

test('a line drawn to a loose card brings it into the branch; to a settled one it is only a line', () => {
  let b: Board = EMPTY, c
  ;({ board: b, card: c } = addCard(b, { x: 0, y: 0 }, { id: SLIDE })); const a = c.id
  ;({ board: b, card: c } = addCard(b, { x: 300, y: 0 }, { id: SLIDE })); const z = c.id
  ;({ board: b, card: c } = addCard(b, { x: 300, y: 200 }, { id: SLIDE, spot: { x: .5, y: .5 } })); const pinned = c.id
  const t = tie(b, a, z); assert.equal(treeOf(t).parent.get(z), a); assert.equal(t.links.length, 3)
  const p = tie(t, a, pinned); assert.equal(treeOf(p).parent.get(pinned), SLIDE, 'it keeps its place on the slide'); assert.equal(p.links.length, 4)
  const back = tie(t, z, a); assert.equal(back.links.length, 3, 'joining them the other way round adds nothing')
  const line = t.links.find(l => l.a === a && l.b === z)!, cut = untie(t, line.id)
  assert.equal(treeOf(cut).parent.get(z), SLIDE, 'cut loose, it hangs from the slide again')
})

test('a shrunken graph opens as it was, with what was moved or added meanwhile', () => {
  const { b, size } = some(9), full = { ...b, cards: b.cards.map(c => ({ ...c, h: size(c.id).h })) }, open = arrange(full, sizeIn(full), base), small = shrunk(open, base)
  assert.ok(small.cards.every(c => c.min && c.h === 40)); assert.ok(sheetFor(small, sizeIn(small), base).h <= sheetFor(open, sizeIn(open), base).h)
  const places = (x: Board) => x.cards.map(c => [c.id, c.x, c.y, c.h])
  assert.deepEqual(places(opened(small).board), places(open)); assert.deepEqual(opened(small).lost, []); assert.ok(opened(small).board.cards.every(c => !('was' in c) && !('min' in c)))
  // One dragged while small is as far from where it was when it is large.
  const id = open.cards[3].id, moved = opened(shift(small, new Set([id]), 40, -25)).board, was = cardOf(open, id)!, now = cardOf(moved, id)!
  assert.deepEqual([now.x - was.x, now.y - was.y], [40, -25])
  // Shrinking twice doesn't forget.
  assert.deepEqual(places(opened(shrunk(small, base)).board), places(open))
  // A new one has no place to go back to, so it finds room beside what it hangs from.
  const made = addCard(small, { x: small.cards[2].x, y: small.cards[2].y, h: 120 }, { id: open.cards[2].id }), back = opened(made.board)
  assert.deepEqual(back.lost, [made.card.id])
  const roomy = roomFor(back.board, back.lost, sizeIn(back.board), base), me = boxOf(cardOf(roomy, made.card.id)!, sizeIn(roomy))
  for (const c of roomy.cards) if (c.id !== made.card.id) assert.ok(!meets(me, boxOf(c, sizeIn(roomy))), 'clear of the others')
  assert.deepEqual(places(roomy).filter(x => x[0] !== made.card.id), places(open), 'which stay where they are')
  assert.equal(opened(settled(small)).lost.length, 9, 'arranged while small, none has a place to go back to')
})

test('nothing is put down on top of a note', () => {
  const { b, size } = some(12), open = arrange(b, size, base), boxes = open.cards.map(c => boxOf(c, size)), s = { w: CARD, h: 90 }
  for (const o of boxes) { const p = clearOf(open, size, { x: o.x + 10, y: o.y + 10 }, s); for (const z of boxes) assert.ok(!meets({ ...p, ...s }, z)) }
  assert.deepEqual(clearOf(open, size, { x: 5000, y: 40 }, s), { x: 5000, y: 40 }, 'where there is room, it stays')
})

test('left to itself, a map is laid out the way it can be shown largest', () => {
  // One idea with three things under it, one of which leads further: side by side it would be half as wide again.
  let b: Board = EMPTY, c; const put = (from: string, h: number, w = CARD) => { ({ board: b, card: c } = addCard(b, { x: 0, y: 0, h, w }, { id: from })); return c.id }
  const root = put(SLIDE, 90), f = put(root, 60), t = put(root, 180), trap = put(root, 66), d = put(trap, 76, 380), e = put(trap, 66); void [f, t, d, e]
  const wide = (x: Board) => { const a = sheetFor(x, sizeIn(x), base); return a.w }
  const auto = arrange(b, sizeIn(b), base), middle = arrange(b, sizeIn(b), base, 'middle'); assert.ok(wide(auto) <= wide(middle)); assert.ok(wide(auto) < 1100, `${wide(auto)}`)
  // A chain of many steps goes down the page rather than off its side.
  b = EMPTY; let last: string = SLIDE; for (let i = 0; i < 8; i++) last = put(last, 50)
  assert.ok(wide(arrange(b, sizeIn(b), base)) <= 800)
})
