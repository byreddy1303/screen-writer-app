import type { Known, Knows, Meta } from '../platform/library'

/**
 * When to go over a slide again. Something known waits longer each time: three
 * days, a week, two weeks and more. A slip brings it back the next day, so what
 * keeps being forgotten keeps coming up and what has settled stays away.
 */
const GAPS = [3, 7, 16, 35, 75, 150]
const morning = (t: number, days = 0) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return d.getTime() }

/** The day it is due, from its first minute. */
export const dueAt = (k: Known) => morning(k.at, k.how === 'missed' ? 1 : k.how === 'shaky' ? 2 : GAPS[Math.min(k.n ?? 1, GAPS.length) - 1])
export const isDue = (k: Known, now = Date.now()) => dueAt(k) <= now
/** What is kept after a round. Going over something twice in a day counts once. */
export function after(was: Known | undefined, how: Knows, now = Date.now()): Known {
  if (how !== 'known') return { how, at: now, n: 0 }
  const n = was?.how === 'known' ? was.n ?? 1 : 0
  return { how, at: now, n: was && n && morning(was.at) === morning(now) ? n : n + 1 }
}

export interface Load { /** Slides due today or before. */ due: string[]; /** Slides with notes that were never tried. */ fresh: string[]; /** How many come due on each of the next seven days, tomorrow first. */ soon: number[] }
/** What there is to go over in a document. `has` is whether a slide's notes have anything in them. */
export function loadOf(meta: Meta, slides: string[], has: (slide: string) => boolean, now = Date.now()): Load {
  const out: Load = { due: [], fresh: [], soon: Array(7).fill(0) }
  for (const s of slides) {
    const k = meta.knows?.[s]
    if (!k) { if (has(s)) out.fresh.push(s); continue }
    const at = dueAt(k)
    if (at <= now) out.due.push(s)
    else { const d = Math.round((morning(at) - morning(now)) / 864e5); if (d >= 1 && d <= 7) out.soon[d - 1]++ }
  }
  return out
}
