import { bounds, transform } from '../core/geometry'
import type { Item } from '../core/types'
import type { Artist, Doc } from '../pages/document'
import { keyOf, pathOf } from '../pages/keys'
import { ACROSS, amend, cardOf, folded, wideOf, type Board, type Box, type Card, type Size } from './graph'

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
