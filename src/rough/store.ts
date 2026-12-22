import type { Item } from '../core/types'
import { kv } from '../platform/kv'

/** One sheet. Those made for a question on the page carry its number. */
export interface SheetRec {
  id: string
  /** Its place in the order they were made. */
  no: number
  q?: number
  /** Which section of the test it is in, counting from 1 in the order they were come to. */
  part?: number
  words?: string[]
  /** Time spent with it in front. */
  ms: number
  /** Marks on it. */
  n: number
  /** Where it was scrolled to, and how far zoomed in. */
  view?: [number, number, number]
  touched: number
}
/** All the sheets of one test. */
export interface SetRec {
  id: string
  site: string
  title: string
  made: number
  updated: number
  sheets: SheetRec[]
  /** What the page calls each section. */
  parts?: string[]
  /** Sheets that were thrown away, so another tab doesn't bring them back. */
  gone?: string[]
  /** The one that was in front. */
  last?: string
  stamp?: string
}

export const setKey = (id: string) => `rough:set:${id}`
export const sheetKey = (id: string) => `rough:ink:${id}`
export const pictureKey = (id: string) => `rough:pic:${id}`

export const loadSet = (id: string) => kv.get<SetRec>(setKey(id))
export const loadSheet = async (id: string) => (await kv.get<{ items: Item[] }>(sheetKey(id)))?.items ?? []
export const saveSheet = (id: string, items: Item[]) => (items.length ? kv.set({ [sheetKey(id)]: { items, stamp: crypto.randomUUID() } }) : kv.del([sheetKey(id)]))

/** Questions in order, section by section, then the sheets that belong to none. */
export const inOrder = (l: readonly SheetRec[]) => [...l].sort((a, b) => (a.q ? a.part ?? 1 : 1e6) - (b.q ? b.part ?? 1 : 1e6) || (a.q ?? a.no) - (b.q ?? b.no) || a.no - b.no)
/** General Aptitude is GA, Computer Science and Information Technology is CSIT, and Aptitude is Apt. */
const short = (t: string) => { const w = t.replace(/\(.*?\)/g, ' ').match(/\p{L}+/gu)?.filter(x => !/^(and|of|the|in|for|section|part)$/i.test(x)) ?? []; return w.length > 1 ? w.slice(0, 4).map(x => x[0].toUpperCase()).join('') : (w[0] ?? '').slice(0, 3) }
/** What a sheet is called. Where a test has sections, each question says which it is from. */
export function nameOf(s: SheetRec, set: Pick<SetRec, 'sheets' | 'parts'>): string {
  if (!s.q) return `Sheet ${s.no}`
  if (!set.sheets.some(x => x.q && (x.part ?? 1) > 1)) return `Q ${s.q}`
  const names = (set.parts ?? []).map(short), i = (s.part ?? 1) - 1, own = names[i]
  return `${own && names.filter(n => n === own).length === 1 ? own : `Section ${i + 1}`} Q ${s.q}`
}

/**
 * Save the list of sheets, taking in any that another tab has added meanwhile.
 * Nothing is kept of a set that was never written in. `now` is for a page that
 * is closing, when there is no time to look first.
 */
export async function saveSet(s: SetRec, now = false): Promise<void> {
  const had = now ? undefined : await loadSet(s.id)
  for (const o of had?.sheets ?? []) {
    const mine = s.sheets.find(x => x.id === o.id)
    if (!mine) { if (!s.gone?.includes(o.id)) s.sheets.push(o) }
    else if (o.touched > mine.touched) Object.assign(mine, o, { ms: Math.max(mine.ms, o.ms) })
  }
  if (!had && !s.sheets.some(x => x.n)) return
  s.updated = Date.now()
  await kv.set({ [setKey(s.id)]: { ...s, sheets: s.sheets.filter(x => x.n || x.ms > 3000), stamp: crypto.randomUUID() } })
}

/** Every set, the latest first. */
export async function allSets(): Promise<SetRec[]> {
  const got = await kv.getMany<SetRec>(await kv.keys('rough:set:'))
  return Object.values(got).sort((a, b) => b.updated - a.updated)
}
export async function dropSet(s: SetRec): Promise<void> {
  const pictures = Object.values(await kv.getMany<{ items: Item[] }>(s.sheets.map(x => sheetKey(x.id)))).flatMap(v => v.items.flatMap(i => (i.type === 'image' ? [pictureKey(i.src)] : [])))
  await kv.del([setKey(s.id), ...s.sheets.map(x => sheetKey(x.id)), ...pictures])
}

/** Pictures are kept as text, because that is all this kind of storage takes. */
export function blobOf(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(','), raw = atob(body), bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return new Blob([bytes], { type: head.slice(5, head.indexOf(';')) })
}
export const picture = async (id: string) => { const s = await kv.get<string>(pictureKey(id)); return s ? blobOf(s) : undefined }

/** Time as people say it on a clock. */
export const clock = (ms: number) => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), two = (n: number) => String(n).padStart(2, '0'); return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}` }
