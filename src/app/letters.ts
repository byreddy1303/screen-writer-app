import type { Editor } from '@tiptap/core'
import type { Node as Doc } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'
import type { Print } from '../core/anchor'
import type { Also } from '../core/doc'
import type { Anchor, Item } from '../core/types'
import type { Writer } from '../core/writer'

/** Every block that has a name, and where it begins. */
type Blocks = Map<string, { node: Doc; pos: number }>
const known = new WeakMap<Doc, Blocks>()
function blocksOf(doc: Doc): Blocks {
  let all = known.get(doc)
  if (!all) { known.set(doc, (all = new Map())); const m = all; doc.descendants((node, pos) => { const { id } = node.attrs; if (id && !m.has(id)) m.set(id, { node, pos }); return !node.isTextblock }) }
  return all
}
const ids = new WeakMap<Anchor, string>()
const idOf = (a: Anchor) => { let id = ids.get(a); if (id === undefined) ids.set(a, (id = a.path.match(/^\[data-id="(.+)"\]$/)?.[1] ?? '')); return id }
/** The ink on each block that is on a letter in it. */
const sorted = new WeakMap<readonly Item[], Map<string, Item[]>>()
function byBlock(items: readonly Item[]) {
  let all = sorted.get(items)
  if (!all) { sorted.set(items, (all = new Map())); for (const i of items) if (i.anchor?.at !== undefined) { const id = idOf(i.anchor), l = all.get(id); if (l) l.push(i); else all.set(id, [i]) } }
  return all
}

/**
 * The letters of a note, for the ink on them. A stroke belongs to the letter it
 * was made on, so an underline stays under its word when words before it are
 * added or taken out, when the line breaks elsewhere, and when the paragraph
 * is parted in two.
 */
export function lettersOf(e: Editor): Print {
  const at = (pos: number) => { try { return e.view.coordsAtPos(pos, 1) } catch { return null } }
  return {
    place(el, n) {
      const b = blocksOf(e.state.doc).get((el as HTMLElement).dataset.id ?? '')
      if (!b?.node.isTextblock) return null
      const c = at(b.pos + 1 + Math.min(n, b.node.content.size))
      return c && { x: c.left, y: c.top }
    },
    letter(el, x, y) {
      const b = blocksOf(e.state.doc).get((el as HTMLElement).dataset.id ?? ''), size = b?.node.content.size ?? 0
      if (!b?.node.isTextblock || !size) return null
      const cs = getComputedStyle(el), half = (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5) / 2, start = b.pos + 1
      /** Whether a letter comes before the point (-1) or after it, as they are read. */
      const side = (n: number) => { const c = at(start + n); if (!c) return 1; const mid = (c.top + c.bottom) / 2; return mid + half <= y ? -1 : mid - half > y ? 1 : c.left <= x ? -1 : 1 }
      let lo = 0, hi = size - 1
      while (lo <= hi) { const m = (lo + hi) >> 1; if (side(m) < 0) lo = m + 1; else hi = m - 1 }
      const level = (n: number) => { const c = at(start + n), mid = c ? (c.top + c.bottom) / 2 : -1e9; return Math.abs(mid - y) <= half }
      let n = Math.max(0, lo - 1)
      // Left of its line, the letter before the point is on the line above.
      if (lo < size && !level(n) && level(lo)) n = lo
      const c = at(start + n), next = n + 1 < size ? at(start + n + 1) : null
      if (!c) return null
      const right = next && Math.abs(next.top - c.top) < half ? Math.max(next.left, c.left + 2) : c.left + (c.bottom - c.top) * 0.5
      return { at: n, x: c.left, y: c.top, on: y >= c.top - 2 && y <= c.bottom + 2 && x >= c.left - 6 && x <= right + 6 }
    },
  }
}

/** Where some strokes were before a stretch of typing moved the words they are on. Undoing it gives them back their places. */
export interface Typed extends Also { moved: Map<string, Anchor> }
/** Give strokes back the places they had, and note down those they have now. */
export function swap(w: Writer, moved: Map<string, Anchor>) {
  const next: Item[] = []
  for (const [id, a] of moved) { const i = w.doc.get(id); if (i?.anchor) { moved.set(id, i.anchor); next.push({ ...i, anchor: a }) } }
  w.doc.amend(next)
}
/** After the text has changed: strokes whose letters are further along now, or in another paragraph, go with them. */
export function follow(w: Writer, now: Doc, steps: readonly Transaction[], moved?: Map<string, Anchor>) {
  const mine = byBlock(w.doc.items)
  if (!mine.size) return
  const before = blocksOf(steps[0].before), after = blocksOf(now), next: Item[] = []
  for (const [id, items] of mine) {
    const was = before.get(id), is = after.get(id)
    if (!was || was.node === is?.node || (is && was.node.eq(is.node))) continue
    for (const i of items) {
      const a = i.anchor!
      let pos = was.pos + 1 + Math.min(a.at!, was.node.content.size), gone = false
      for (const t of steps) { const r = t.mapping.mapResult(pos, 1); pos = r.pos; gone ||= r.deletedAfter }
      // Its paragraph has been taken out, and its letter with it. It comes back with them.
      if (gone && !is) continue
      const $p = now.resolve(Math.min(pos, now.content.size))
      let d = $p.depth
      while (d && !($p.node(d).isTextblock && $p.node(d).attrs.id)) d--
      if (!d) continue
      const to = $p.node(d).attrs.id as string, n = pos - $p.start(d)
      if (to === id && n === a.at) continue
      if (moved && !moved.has(i.id)) moved.set(i.id, a)
      next.push({ ...i, anchor: { ...a, path: `[data-id="${to}"]`, at: n } })
    }
  }
  if (next.length) { w.startAfresh(); w.doc.amend(next) }
}
