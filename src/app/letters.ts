import type { Editor } from '@tiptap/core'
import type { Node as Doc } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'
import type { Print } from '../core/anchor'
import type { Also } from '../core/doc'
import type { Anchor, Item } from '../core/types'
import { uid, type Writer } from '../core/writer'

/** Every block that has a name, and where it begins. */
type Blocks = Map<string, { node: Doc; pos: number }>
const known = new WeakMap<Doc, Blocks>(), twins = new WeakMap<Doc, Set<string>>()
export function blocksOf(doc: Doc): Blocks {
  let all = known.get(doc)
  if (!all) { known.set(doc, (all = new Map())); const m = all, two = new Set<string>(); twins.set(doc, two); doc.descendants((node, pos) => { const { id } = node.attrs; if (id) { if (m.has(id)) two.add(id); else m.set(id, { node, pos }) } return !node.isTextblock }) }
  return all
}
/** The block that something on the page shows. Two may have come to have one name, when words were taken out of a text and put back into it; then it is told by its place. */
export function blockAt(e: Editor, el: Element): { node: Doc; pos: number } | undefined {
  const { doc } = e.state, id = (el as HTMLElement).dataset.id ?? '', first = blocksOf(doc).get(id)
  if (!first || !twins.get(doc)!.has(id) || e.view.nodeDOM(first.pos) === el) return first
  let is = first
  doc.descendants((node, pos) => { if (node.attrs.id === id && e.view.nodeDOM(pos) === el) is = { node, pos }; return !node.isTextblock })
  return is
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

/** How far apart the lines of a paragraph are, in the window. On a slide the words may be shown smaller or larger than they are. */
export function lineIn(el: HTMLElement): number {
  const s = getComputedStyle(el), k = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1
  return (parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.5) * (Math.abs(k - 1) < 0.01 ? 1 : k)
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
      const b = blockAt(e, el)
      if (!b?.node.isTextblock) return null
      const c = at(b.pos + 1 + Math.min(n, b.node.content.size))
      return c && { x: c.left, y: c.top }
    },
    letter(el, x, y) {
      const b = blockAt(e, el), size = b?.node.content.size ?? 0
      if (!b?.node.isTextblock || !size) return null
      const half = lineIn(el as HTMLElement) / 2, start = b.pos + 1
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
    words(el, r, line) {
      const b = blockAt(e, el), inset = Math.min(8, r.w * 0.12), mid = r.y + r.h / 2
      const first = this.letter(el, r.x + inset, line ?? Math.min(mid, r.y + 14)), last = this.letter(el, r.x + r.w - inset, line ?? Math.max(mid, r.y + r.h - 14))
      if (!b || !first || !last || last.at < first.at) return null
      const all = b.node.textBetween(0, b.node.content.size, '', '\ufffc'), word = (n: number) => { let a = n, z = n; while (a > 0 && /\S/.test(all[a - 1])) a--; while (z < all.length && /\S/.test(all[z])) z++; return [a, z] }
      let from = first.at, to = last.at + 1
      while (from < to - 1 && !/\S/.test(all[from])) from++
      while (to > from + 1 && !/\S/.test(all[to - 1])) to--
      // A ring mostly takes in the end of the word before, and the beginning of the one after. Those aren't meant.
      const [a, z] = word(from), [y, x] = word(to - 1)
      if (z < to && (z - from) * 2 < z - a) for (from = z; from < to - 1 && !/\S/.test(all[from]);) from++
      if (y > from && (to - y) * 2 < x - y) for (to = y; to > from + 1 && !/\S/.test(all[to - 1]);) to--
      const c = at(b.pos + 1 + from)
      return c && { at: from, to, x: c.left, y: c.top }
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
  const before = blocksOf(steps[0].before), later = blocksOf(now), next: Item[] = [], cuts: [number, number][] = []
  steps[0].mapping.maps[0]?.forEach((from, to) => cuts.push([from, to]))
  for (const [id, items] of mine) {
    const was = before.get(id), is = later.get(id)
    if (!was || was.node === is?.node || (is && was.node.eq(is.node))) continue
    for (const i of items) {
      const a = i.anchor!, start = was.pos + 1, size = was.node.content.size
      if (a.lost) continue
      const from = start + Math.min(a.at!, size), until = a.to === undefined ? 0 : start + Math.min(a.to, size)
      let pos = from, gone = false, end = until, on = end
      for (const t of steps) { const r = t.mapping.mapResult(pos, 1); pos = r.pos; gone ||= r.deletedAfter; if (end) { on = t.mapping.map(end, 1); end = t.mapping.map(end, -1) } }
      // Its paragraph has been taken out, and its letter with it. It comes back with them.
      if (gone && !is) continue
      let lost = false
      if (a.to !== undefined) {
        // More letters right after the last word are still that word.
        if (end > pos && on > end && !/\s/.test(now.textBetween(end - 1, on, ' ', ' '))) end = on
        // All its words are gone. If just these were exchanged for others it stays with those.
        if (end <= pos) { if (end < pos && cuts.some(([x, y]) => x <= from && y >= until && x >= from - 2 && y <= until + 2)) [pos, end] = [end, pos]; else lost = true }
      }
      const $p = now.resolve(Math.min(pos, now.content.size))
      let d = $p.depth
      while (d && !($p.node(d).isTextblock && $p.node(d).attrs.id)) d--
      if (!d) continue
      const to = $p.node(d).attrs.id as string, n = pos - $p.start(d), after = Math.max(n + 1, Math.min(end, $p.end(d)) - $p.start(d))
      if (!lost && to === id && n === a.at && (a.to === undefined || after === a.to)) continue
      if (moved && !moved.has(i.id)) moved.set(i.id, a)
      next.push({ ...i, anchor: { ...a, path: `[data-id="${to}"]`, at: n, ...(a.to !== undefined && { to: after }), ...(lost && { lost }) } })
    }
  }
  if (next.length) { w.startAfresh(); w.doc.amend(next) }
}

/* ---------- copying ---------- */

/** What handwriting is called among the things a copy brings along. */
export const INK = 'application/x-kalam-ink'
interface Lifted { text: string; items: { k: number; i: Item }[] }
/** The letters from one place to another as one line, and where each of them is. Where a paragraph begins counts as one too, and so does a picture. */
export function lineOf(doc: Doc, from: number, to: number) {
  let text = ''; const at: number[] = []
  doc.nodesBetween(from, to, (n, pos) => {
    if (n.isText) for (let i = Math.max(from, pos) - pos, end = Math.min(to, pos + n.nodeSize) - pos; i < end; i++) { text += n.text![i]; at.push(pos + i) }
    else if (n.isLeaf) { text += '\ufffc'; at.push(pos) }
    else if (n.isTextblock && text) { text += '\n'; at.push(pos) }
  })
  return { text, at }
}
/** The ink on the words, pictures and spaces that are selected, to go along with a copy of them. */
export function lift(e: Editor, w: Writer): string {
  const { from, to, empty } = e.state.selection
  if (empty) return ''
  const line = lineOf(e.state.doc, from, to), where = new Map(line.at.map((p, k) => [p, k])), all = blocksOf(e.state.doc), items: Lifted['items'] = []
  for (const i of w.doc.items) {
    const b = i.anchor && !i.anchor.lost ? all.get(idOf(i.anchor)) : undefined
    const k = b && where.get(b.node.isTextblock ? b.pos + 1 + Math.min(i.anchor!.at ?? 0, Math.max(0, b.node.content.size - 1)) : b.pos)
    if (k !== undefined) items.push({ k, i })
  }
  return items.length ? JSON.stringify({ text: line.text, items } satisfies Lifted) : ''
}
/** Between which places a text has just changed, as it is now. */
export function changedIn(steps: readonly Transaction[]): [number, number] | null {
  let a = Infinity, b = -Infinity
  steps.forEach((t, n) => t.mapping.maps.forEach((m, k) => m.forEach((_from, _to, start, end) => {
    const on = (p: number, side: -1 | 1) => steps.slice(n + 1).reduce((q, u) => u.mapping.map(q, side), t.mapping.slice(k + 1).map(p, side))
    a = Math.min(a, on(start, -1)); b = Math.max(b, on(end, 1))
  })))
  return a > b ? null : [a, b]
}
/** Copies of that ink for the words that have just been pasted, on the same letters of them. */
export function land(data: string, w: Writer, now: Doc, steps: readonly Transaction[]): Item[] {
  const [a, b] = changedIn(steps) ?? [0, 0]
  if (!b) return []
  try {
    const { text, items } = JSON.parse(data) as Lifted, line = lineOf(now, a, Math.min(b, now.content.size)), from = line.text.indexOf(text)
    if (from < 0) return []
    return items.flatMap(({ k, i }, n) => {
      const pos = line.at[from + k], $p = now.resolve(pos), own = $p.parent.isTextblock ? $p.parent : now.nodeAt(pos), id = own?.attrs.id as string | undefined
      // A whole paragraph that was dragged elsewhere kept its name, so its ink is there already.
      if (!id || !i.anchor || id === idOf(i.anchor)) return []
      const { at, to, ...anchor } = i.anchor, path = `[data-id="${id}"]`, here = $p.parentOffset
      return [{ ...i, id: uid(), z: w.doc.topZ + 1 + n, anchor: { ...anchor, path, ...(at !== undefined && { at: here, ...(to !== undefined && { to: Math.min(here + to - at, own!.content.size) }) }) } }]
    })
  } catch { return [] }
}
