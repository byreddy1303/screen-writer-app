import type { Item } from '../core/types'
import type { Doc } from './document'
import type { Cut, Share } from './plan'

/**
 * Where a tall page can be parted. A note made of a long pasted answer is many
 * times as tall as a sheet of paper, so in print it goes on from page to page,
 * and no line of it, nothing drawn on it and no stroke is cut through on the way.
 */
export interface Gap { y: number; h: number; /** Nothing is there from one side to the other. Otherwise only what runs straight down, such as the sides of a table. */ clear: boolean }

/** The gaps in a picture of a page, from its rows of pixels. All are measured from 0 at the top of the page to 1 at its foot. */
export function gapsIn(rows: Uint32Array, wide: number): Gap[] {
  const tall = Math.floor(rows.length / wide), out: Gap[] = []
  let run: Gap | null = null
  for (let y = 0; y < tall; y++) {
    // The columns at either side are left out: the page may end part of the way across the last.
    const at = y * wide, first = rows[at + 1]
    let clear = true, same = y > 0
    for (let x = 1; x < wide - 1 && (clear || same); x++) { const v = rows[at + x]; if (v !== first) clear = false; if (same && v !== rows[at + x - wide]) same = false }
    if (!clear && !same) { run = null; continue }
    if (!run || run.clear !== clear) out.push((run = { y, h: 0, clear }))
    run.h++
  }
  return out.map(g => ({ y: g.y / tall, h: g.h / tall, clear: g.clear }))
}

/**
 * The best place to part it at or before `to`, on a page begun at `from`.
 * `page` is how much of it one page takes, in the size of its own letters: a
 * wide gap, as over a heading, is worth leaving a little of the page empty for.
 */
export function cutIn(gaps: Gap[], tall: number, from: number, to: number): number {
  const least = from + (to - from) * 0.55
  let best = to, mark = -Infinity
  for (const g of gaps) {
    if (g.y >= to || g.y + g.h < least || g.h * tall < 2) continue
    const at = Math.min(to, g.y + Math.min(g.h / 2, 9 / tall)); if (at < least) continue
    const m = (g.clear ? 30 : 0) + Math.min(g.h * tall, 40) - (90 * (to - at)) / (to - from)
    if (m > mark) { mark = m; best = at }
  }
  return best
}

/** How each of these pages is parted, seen from the pages themselves with their ink. */
export async function cutter(doc: Doc, items: readonly Item[], keys: Iterable<string>, known = new Map<string, Promise<{ gaps: Gap[]; tall: number }>>(), id = (k: string) => k): Promise<Cut> {
  const all = new Map<string, { gaps: Gap[]; tall: number }>()
  for (const k of keys) {
    let g = known.get(id(k))
    if (!g) known.set(id(k), (g = (async () => {
      const size = doc.whole(items, k), scale = Math.min(0.75, 24000 / size.h, 1200 / size.w), c = await doc.picture(items, k, scale, true, size)
      return { gaps: gapsIn(new Uint32Array(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.buffer), c.width), tall: size.h }
    })().catch(() => ({ gaps: [], tall: 1 }))))
    all.set(k, await g)
  }
  const cut: Cut = (k, from, to) => { const g = all.get(k); return g ? cutIn(g.gaps, g.tall, from, to) : to }
  cut.foot = k => { const g = all.get(k), end = g?.gaps[g.gaps.length - 1]; return end?.clear && (1 - end.y - end.h) * g!.tall < 6 ? end.y : 1 }
  return cut
}
/** So much of a picture of a page as goes in one place. */
export function portion(c: OffscreenCanvas, part?: Share): OffscreenCanvas {
  if (!part) return c
  const top = Math.round(part.from * c.height), cut = new OffscreenCanvas(c.width, Math.max(1, Math.round(part.to * c.height) - top))
  cut.getContext('2d')!.drawImage(c, 0, -top)
  return cut
}
