import type { Item, Prefs, SavedInk } from '../core/types'
import { kv } from './kv'

export type Paper = 'ruled' | 'grid' | 'dots' | 'plain' | 'black'
export interface Meta {
  /** Web address, or `pdf:<id>` / `book:<id>` for the app's own documents. */
  id: string
  kind: 'web' | 'pdf' | 'book'
  title: string
  count: number
  updated: number
  /** For a PDF opened from the web. */
  src?: string
  paper?: Paper
  pages?: number
  /** Pages kept, in order. Absent until something is removed, moved or added. */
  order?: string[]
  view?: 'scroll' | 'slides'
}
interface Stored extends SavedInk { stamp: string }

const JUNK = /^(utm_|fbclid|gclid|mc_|igshid|ref_src|si$)/

/** The same page should find its ink again whatever tracking junk or section link is on its address. */
export function pageId(href: string): string {
  const u = new URL(href)
  for (const k of [...u.searchParams.keys()]) if (JUNK.test(k)) u.searchParams.delete(k)
  // "#/inbox" is a different page in some apps; "#section-2" is not.
  if (!/^#!?\//.test(u.hash)) u.hash = ''
  return u.href.replace(/\?$/, '')
}

export const inkKey = (id: string) => `ink:${id}`
export const metaKey = (id: string) => `meta:${id}`

export const loadInk = (id: string) => kv.get<SavedInk>(inkKey(id))

export async function saveInk(meta: Omit<Meta, 'count' | 'updated'>, items: Item[]) {
  // An empty web page needs no record; a notebook or PDF is worth keeping even when blank.
  if (!items.length && meta.kind === 'web') return kv.del([inkKey(meta.id), metaKey(meta.id)])
  const updated = Date.now()
  await kv.set({
    [inkKey(meta.id)]: { v: 1, title: meta.title, updated, items, stamp: crypto.randomUUID() } satisfies Stored,
    [metaKey(meta.id)]: { ...meta, count: items.length, updated } satisfies Meta,
  })
}

export async function list(): Promise<Meta[]> {
  const all = await kv.getMany<Meta>(await kv.keys('meta:'))
  return Object.values(all).sort((a, b) => b.updated - a.updated)
}
export const getMeta = (id: string) => kv.get<Meta>(metaKey(id))
export const putMeta = (m: Meta) => kv.set({ [metaKey(m.id)]: m })
export const remove = (id: string) => kv.del([inkKey(id), metaKey(id)])

export const loadPrefs = () => kv.get<Partial<Prefs>>('prefs')
let prefTimer: ReturnType<typeof setTimeout> | undefined
export function savePrefs(p: Prefs) {
  clearTimeout(prefTimer)
  prefTimer = setTimeout(() => { kv.set({ prefs: { ...structuredClone(p), stamp: crypto.randomUUID() } }).catch(() => {}) }, 120)
}
export const watchPrefs = (cb: (p: Partial<Prefs>) => void) => kv.watch<Partial<Prefs>>('prefs', p => p && cb(p))

/* ---------- backups ---------- */

export interface Backup { app: 'screen-writer'; v: 1; pages: { meta: Meta; items: Item[] }[] }

export async function backup(ids?: string[]): Promise<Backup> {
  const metas = (await list()).filter(m => !ids || ids.includes(m.id))
  const inks = await kv.getMany<SavedInk>(metas.map(m => inkKey(m.id)))
  return { app: 'screen-writer', v: 1, pages: metas.map(meta => ({ meta, items: inks[inkKey(meta.id)]?.items ?? [] })) }
}

/** Bring a backup in beside what is already here. Returns how many pages it held. */
export async function restore(text: string): Promise<number> {
  let b: Backup
  try { b = JSON.parse(text) } catch { throw new Error('That file isn’t a Screen Writer backup.') }
  if (b?.app !== 'screen-writer' || !Array.isArray(b.pages)) throw new Error('That file isn’t a Screen Writer backup.')
  for (const { meta, items } of b.pages) {
    if (!meta?.id || !Array.isArray(items)) continue
    const have = (await loadInk(meta.id))?.items ?? [], ids = new Set(have.map(i => i.id))
    await saveInk({ ...meta }, [...have, ...items.filter(i => i?.id && !ids.has(i.id))])
  }
  return b.pages.length
}

export const fileName = (title: string, ext: string) => {
  const base = title.replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '').trim().slice(0, 70) || 'Page'
  const d = new Date(), two = (n: number) => String(n).padStart(2, '0')
  return `${base} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${ext}`
}
