import { bounds, transform } from '../core/geometry'
import type { Item } from '../core/types'
import type { Artist, Doc } from '../pages/document'
import { keyOf, pathOf } from '../pages/keys'
import { ACROSS, amend, APART, around, boxOf, cardOf, folded, meets, TEXT, wideOf, type Board, type Box, type Card, type Size } from './graph'
import { shutIn } from './keep'

/**
 * Handwriting belongs to the card it lies on. It goes wherever that card goes,
 * is put away with it when the card is shrunk or folded away, and comes back to
 * the same place on it. This works out what that means for the ink whenever a
 * note slide changes from one thing to another. It needs no screen, so that a
 * PDF can be made by the same rules.
 */

/** Ink that goes along to a slide or page, so much further on. It is measured against the width of where it is. */
export function taken(doc: Doc, i: Item, to: string, x: number, y: number): Item {
  const part = (k: string | undefined) => { const p = k && doc.page(k); return p && !p.about ? p.own.w / p.w : 1 }, w = (i.anchor!.w! * part(keyOf(i))) / part(to), k = (w * part(to)) / ACROSS
  return { ...transform(i, q => ({ x: q.x + x * k, y: q.y + y * k }), 1), anchor: { ...i.anchor!, path: pathOf(to), w } } as Item
}

/** Handwriting whose middle lies in one of these boxes, which are measured on the board. */
export function lyingOn(doc: Doc, items: readonly Item[], key: string, boxes: Box[]) {
  const p = doc.page(key), u = p.own.w / ACROSS, at = p.shift ?? { x: 0, y: 0 }
  return doc.inkFor(items, key).filter(({ item, tf }) => { const b = bounds(item), x = ((b.x + b.w / 2) * tf.s + tf.dx - at.x) / u, y = ((b.y + b.h / 2) * tf.s + tf.dy - at.y) / u; return boxes.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) })
}

/** Handwriting that lies on no note: what was written close together, as one patch, and where that is on the board. */
export interface Patch extends Box { id: string; items: Item[]; /** The same more closely: a long slanting line is nowhere near most of the box round it. */ parts: Box[] }
/** A stroke in pieces, each with the box round it. */
function piecesOf(i: Item): Box[] {
  if (i.type !== 'stroke') return [bounds(i)]
  const { pts } = i, r = i.size / 2 + 1, out: Box[] = []
  let x0 = pts[0], y0 = pts[1], x1 = x0, y1 = y0
  const end = (x: number, y: number) => { out.push({ x: x0 - r, y: y0 - r, w: x1 - x0 + r * 2, h: y1 - y0 + r * 2 }); x0 = x1 = x; y0 = y1 = y }
  for (let n = 3; n < pts.length; n += 3) {
    const ax = pts[n - 3], ay = pts[n - 2], steps = Math.max(1, Math.ceil(Math.hypot(pts[n] - ax, pts[n + 1] - ay) / 20))
    for (let k = 1; k <= steps; k++) {
      const x = ax + ((pts[n] - ax) * k) / steps, y = ay + ((pts[n + 1] - ay) * k) / steps
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
      // The next begins where this one ends.
      if (x1 - x0 > 30 || y1 - y0 > 30) end(x, y)
    }
  }
  end(0, 0)
  return out
}
/** Where the pen itself went in some strokes, on the board, whatever the breadth of its line. */
export function wentIn(doc: Doc, items: readonly Item[], key: string): Box | null {
  const p = doc.page(key), u = p.own.w / ACROSS, at = p.shift ?? { x: 0, y: 0 }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const { item, tf } of doc.inkFor(items, key)) {
    if (item.type !== 'stroke') return null
    for (let i = 0; i < item.pts.length; i += 3) { const x = (item.pts[i] * tf.s + tf.dx - at.x) / u, y = (item.pts[i + 1] * tf.s + tf.dy - at.y) / u; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  }
  return x1 >= x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
}
/** Where each stroke by itself lies on the board. */
export function boxesOf(doc: Doc, items: readonly Item[], key: string): { item: Item; box: Box }[] {
  const p = doc.page(key), u = p.own.w / ACROSS, at = p.shift ?? { x: 0, y: 0 }
  return doc.inkFor(items, key).map(({ item, tf }) => { const k = bounds(item); return { item, box: { x: (k.x * tf.s + tf.dx - at.x) / u, y: (k.y * tf.s + tf.dy - at.y) / u, w: (k.w * tf.s) / u, h: (k.h * tf.s) / u } } })
}
/** `upon` asks for the other kind: what lies on that card. What lies on a node in the text of a slide belongs to the node, not to that text. */
export function patches(doc: Doc, items: readonly Item[], key: string, b: Board, size: (id: string) => Size, upon?: string): Patch[] {
  const p = doc.page(key), u = p.own.w / ACROSS, at = p.shift ?? { x: 0, y: 0 }, gone = folded(b), it = upon && cardOf(b, upon), inside = it && boxOf(it, size), cards = b.cards.filter(c => !gone.has(c.id) && (!upon || (upon === TEXT && c.id !== TEXT))).map(c => boxOf(c, size))
  let out: Omit<Patch, 'id'>[] = []
  for (const { item, tf } of doc.inkFor(items, key)) {
    const on = (k: Box): Box => ({ x: (k.x * tf.s + tf.dx - at.x) / u, y: (k.y * tf.s + tf.dy - at.y) / u, w: (k.w * tf.s) / u, h: (k.h * tf.s) / u }), one = on(bounds(item)), x = one.x + one.w / 2, y = one.y + one.h / 2
    if (cards.some(o => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) || (inside && !(x > inside.x && x < inside.x + inside.w && y > inside.y && y < inside.y + inside.h))) continue
    const parts = piecesOf(item).map(on), near = out.filter(o => meets(one, o, 12) && o.parts.some(a => parts.some(b => meets(a, b, 12))))
    out = out.filter(o => !near.includes(o))
    out.push({ ...around([one, ...near]), items: [item, ...near.flatMap(o => o.items)], parts: [...parts, ...near.flatMap(o => o.parts)] })
  }
  return out.map((o, i) => ({ ...o, id: `ink:${i}` }))
}
/**
 * A card has grown: whatever it now covers goes down out of its way, and so on from there. Handwriting goes together, all of it by as much, so
 * that its lines keep their distance. The patches given are moved themselves; `land` says where a card may come to rest,
 * and `stay` which are meant to lie where they do.
 */
export function makeRoom(b: Board, id: string, size: (id: string) => Size, ink: Patch[], land: (id: string, y: number) => number = (_, y) => y, stay?: ReadonlySet<string>): Board {
  const gone = folded(b), at = new Map(b.cards.filter(c => !gone.has(c.id)).map(c => [c.id, boxOf(c, size)])), me = at.get(id), queue: Box[] = me ? [me] : [], under = (a: Box, o: Box) => meets(a, o, 4) && o.y + o.h / 2 > a.y + Math.min(a.h / 2, 40)
  let moved = false
  for (let i = 0; queue.length && i < 400; i++) {
    const a = queue.shift()!, all = new Set(ink.filter(p => p !== a && under(a, p)))
    if (all.size) {
      const by = a.y + a.h + APART - Math.min(...[...all].map(p => p.y))
      for (let more = true; more;) { more = false; for (const p of ink) if (p !== a && !all.has(p) && [...all].some(q => meets({ ...q, y: q.y + by }, p, 4))) { all.add(p); more = true } }
      for (const p of all) { p.y += by; queue.push(p) }
    }
    for (const [k, o] of at) if (k !== id && o !== a && !stay?.has(k) && under(a, o)) { o.y = land(k, a.y + a.h + APART); moved = true; queue.push(o) }
  }
  return moved ? { ...b, cards: b.cards.map(c => { const o = at.get(c.id); return o && o.y !== c.y ? { ...c, y: Math.round(o.y) } : c }) } : b
}
/** A board on which that handwriting counts as if it were notes, so that nothing is put down on top of it. */
export const crowded = (b: Board, l: readonly Patch[]): Board => (l.length ? { ...b, cards: [...b.cards, ...l.map(({ id, x, y, w, h }): Card => ({ id, x, y, w, h, at: 0, doc: { type: 'doc' } }))] } : b)
export const uncrowded = (b: Board): Board => (b.cards.some(c => c.id.startsWith('ink:')) ? { ...b, cards: b.cards.filter(c => !c.id.startsWith('ink:')) } : b)

/** Cards that are not to be seen as they are: folded away, or shrunk to a line. */
const away = (b: Board) => new Set([...folded(b), ...b.cards.filter(c => c.min).map(c => c.id)])

export interface Carried { board: Board; del: Item[]; add: Item[] }
export function carried(doc: Doc, items: readonly Item[], key: string, from: Board, to: Board, size: (id: string) => Size): Carried {
  const del: Item[] = [], add: Item[] = [], hid = away(from), hides = away(to), kept = new Map<string, Card['kept']>()
  let known: Set<string> | null = null
  for (const c of from.cards) {
    const z = cardOf(to, c.id)
    if (!z) continue
    if (!hid.has(c.id) && (hides.has(c.id) || z.x !== c.x || z.y !== c.y)) {
      const on = lyingOn(doc, items, key, [{ x: c.x, y: c.y, ...size(c.id) }]).map(q => q.item).filter(i => !del.includes(i))
      if (!on.length) continue
      del.push(...on)
      if (hides.has(c.id)) kept.set(c.id, { x: c.x, y: c.y, ink: on })
      else add.push(...on.map(i => taken(doc, i, key, z.x - c.x, z.y - c.y)))
    } else if (hid.has(c.id) && !hides.has(c.id) && z.kept) {
      const { x, y, ink } = z.kept
      known ??= new Set(items.map(i => i.id))
      // A copy of the card brings a copy of its ink.
      for (const i of ink) add.push({ ...taken(doc, i, key, z.x - x, z.y - y), ...(known.has(i.id) && { id: crypto.randomUUID().slice(0, 13) }) } as Item)
      kept.set(c.id, undefined)
    }
  }
  return { board: kept.size ? { ...to, cards: to.cards.map(c => (kept.has(c.id) ? { ...c, kept: kept.get(c.id) } : c)) } : to, del, add }
}

/** Every note on a slide open, where it was before it was shrunk or folded away. */
export function unfolded(b: Board): Board {
  let next = b
  for (const c of b.cards) if (c.min || c.fold) next = amend(next, c.id, { min: undefined, fold: undefined, was: undefined, ...(c.was && { x: c.was.x, y: c.was.y, h: c.was.h ?? c.h }) })
  return next
}
/** Everything under `y`, measured from the top of its note, moves down by `by`. */
export interface Drop { y: number; by: number }
const openIn = <T extends Card['doc']>(n: T): T => (n && shutIn(n) ? { ...n, ...(n.type === 'details' && { attrs: { ...n.attrs, open: true } }), ...(n.content && { content: n.content.map(openIn) }) } : n)
/** A slide with every answer on it opened, though nothing has been moved to make room for them yet. */
export const answered = (b: Board): Board => (b.cards.some(c => shutIn(c.doc)) ? { ...b, cards: b.cards.map(c => (shutIn(c.doc) ? { ...c, doc: openIn(c.doc) } : c)) } : b)
/** Every answer opened that is folded away under its question. What lies under it goes down by as much: the words, and the handwriting on them and the notes among them. */
async function unshut(doc: Doc, press: Artist, items: readonly Item[], key: string, from: Board): Promise<Carried> {
  const drops = await press.drops(key, from, answered(from)), text = cardOf(from, TEXT), hid = away(from), del: Item[] = [], add: Item[] = []
  const down = (id: string, y: number) => (drops.get(id) ?? []).reduce((n, d) => (y > d.y - 1 ? n + d.by : n), 0), page = (y: number) => (text ? down(TEXT, y - text.y) : 0)
  const over = from.cards.filter(c => c.id !== TEXT && !hid.has(c.id)).map(c => ({ c, b: { x: c.x, y: c.y, w: wideOf(c), h: c.h ?? 44 } }))
  for (const { item, box } of boxesOf(doc, items, key)) {
    const x = box.x + box.w / 2, y = box.y + box.h / 2, on = over.findLast(({ b }) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h), by = on ? page(on.c.y) + down(on.c.id, y - on.c.y) : page(y)
    if (by > 0.1) { del.push(item); add.push(taken(doc, item, key, 0, by)) }
  }
  return { board: { ...from, cards: from.cards.map(c => { const by = c.id === TEXT ? 0 : page(c.y), more = down(c.id, Infinity); return shutIn(c.doc) || by || more ? { ...c, doc: openIn(c.doc), y: c.y + by, ...(c.h && { h: c.h + more }) } : c }) }, del, add }
}
/** A note slide as it goes into something saved. Nothing can be opened there any more, so every note is open, every answer in it, and its handwriting is back on it. */
export async function spread(doc: Doc, press: Artist, items: readonly Item[], key: string): Promise<Carried> {
  const from = doc.boardOf(key), none = { board: from, del: [], add: [] }, a = from.cards.some(c => shutIn(c.doc)) ? await unshut(doc, press, items, key, from) : none
  if (a.board === from && !from.cards.some(c => c.min || c.fold)) return none
  const gone = new Set(a.del), b = carried(doc, [...items.filter(i => !gone.has(i)), ...a.add], key, a.board, await press.settle(key, unfolded(a.board)), id => { const c = cardOf(a.board, id); return { w: wideOf(c), h: c?.h ?? 44 } }), again = new Set(b.del), fresh = new Set(a.add)
  return { board: b.board, del: [...a.del, ...b.del.filter(i => !fresh.has(i))], add: [...a.add.filter(i => !again.has(i)), ...b.add] }
}
