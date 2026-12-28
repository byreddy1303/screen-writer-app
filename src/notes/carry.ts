import { bounds, transform } from '../core/geometry'
import type { Item } from '../core/types'
import type { Artist, Doc } from '../pages/document'
import { keyOf, pathOf } from '../pages/keys'
import { ACROSS, amend, APART, around, boxOf, cardOf, folded, meets, TEXT, wideOf, type Board, type Box, type Card, type Size } from './graph'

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
/** A note slide as it goes into something saved. Nothing can be opened there any more, so every note is open and its handwriting is back on it. */
export async function spread(doc: Doc, press: Artist, items: readonly Item[], key: string): Promise<Carried> {
  const from = doc.boardOf(key)
  if (!from.cards.some(c => c.min || c.fold)) return { board: from, del: [], add: [] }
  return carried(doc, items, key, from, await press.settle(key, unfolded(from)), id => { const c = cardOf(from, id); return { w: wideOf(c), h: c?.h ?? 44 } })
}
