import type { Item, Prefs, SavedInk } from '../core/types'
import type { Cover } from '../core/cloth'
import { kv } from './kv'

export type Paper = 'ruled' | 'grid' | 'dots' | 'plain' | 'black' | 'cornell' | 'graph' | 'iso' | 'muggu' | 'planner' | 'todo' | 'khadi' | 'slate'
/** Room added beside or below a page for notes, in the page's own units. */
export interface Room { right?: number; below?: number; paper: Paper }
/** A page that didn't come with the document. */
export type Added = { file: string; page: number } | { src: string; w: number; h: number }
export interface Meta {
  /** Web address, or `pdf:<id>` / `book:<id>` for the app's own documents. */
  id: string
  kind: 'web' | 'pdf' | 'book' | 'note'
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
  /** What it is part of, such as the course a lecture belongs to. */
  within?: string
  /** Slides marked on the website to be left out of the PDF. */
  skip?: number[]
  /** Those of them already taken out here, so putting one back is respected. */
  skipped?: number[]
  /** Its cloth. Chosen by the title until someone picks another. */
  cover?: Cover
  shelf?: string
  pinned?: boolean
  opened?: number
  tags?: string[]
  /** Pages brought in from other PDFs, copies, and pictures used as pages. */
  added?: Record<string, Added>
  room?: Record<string, Room>
  /** Extra quarter turns, clockwise. */
  turned?: Record<string, number>
  stars?: string[]
  /** A journal entry: its day, and the feeling of it. */
  day?: string
  rasa?: string
  /** Notes and pages this note links to. */
  links?: string[]
  /** The first words of a note, for its card. */
  peek?: string
  /** Ids of ink already brought over from a website, so it is brought only once. */
  brought?: string[]
  /** The same, by the page each came from. */
  sources?: Record<string, string[]>
  /** The white note slides belonging to each page, by the page's key. */
  notes?: Record<string, string[]>
  /** Pages with something typed on them, in among the handwriting. */
  typed?: string[]
  /** Whether the notes were open beside the pages. */
  beside?: boolean
  /** Pages shown only as a strip with their name. */
  small?: string[]
  /** How well each page was known when last revised. */
  knows?: Record<string, Known>
}
export type Knows = 'known' | 'shaky' | 'missed'
/** How it went, when, and how many times in a row it was known. */
export interface Known { how: Knows; at: number; n?: number }
interface Stored extends SavedInk { stamp: string }

const JUNK = /^(utm_|fbclid|gclid|mc_|igshid|ref_src|si$)/

/**
 * Course players show every lesson at one address, in a frame. Each lesson's
 * ink is filed under the address plus this mark and the frame's own address.
 */
const LESSON = '#~'
export const lessonId = (page: string, frame: string) => page + LESSON + frame
export const pageOf = (id: string) => id.split(LESSON)[0]
/** Left on a page's address when any of its lessons have ink, so a visit knows to look. */
export const lessonsKey = (page: string) => `lessons:${page}`

/** The same page should find its ink again whatever tracking junk or section link is on its address. */
export function pageId(href: string): string {
  const u = new URL(href)
  for (const k of [...u.searchParams.keys()]) if (JUNK.test(k)) u.searchParams.delete(k)
  // "#/inbox" is a different page in some apps; "#section-2" is not.
  if (!/^#!?\//.test(u.hash)) u.hash = ''
  return u.href.replace(/\?$/, '')
}

/** Where a chat is before it has an address of its own: a page for new ones, or an address made up for the moment. */
const START = /\/(?:new|project)\/?$|\/WEB(?::|%3A)/i
/** Sites whose front page is one of those. */
const CHATS = /(?:^|\.)(?:chatgpt\.com|claude\.ai|gemini\.google\.com|perplexity\.ai|grok\.com|chat\.deepseek\.com|copilot\.microsoft\.com|meta\.ai|chat\.mistral\.ai|poe\.com)$/
/** Whether a chat that began at one address may be going on at the other. */
export function goesOn(from: string, to: string): boolean {
  if (from.includes(LESSON) || to.includes(LESSON)) return false
  const a = new URL(from), b = new URL(to), base = a.pathname.replace(/\/?$/, '/')
  if (a.origin !== b.origin || a.pathname === b.pathname) return false
  return START.test(a.pathname) || (CHATS.test(a.hostname) && (base.split('/').length < 4 || b.pathname.startsWith(base)))
}

export const inkKey = (id: string) => `ink:${id}`
export const metaKey = (id: string) => `meta:${id}`

export const loadInk = (id: string) => kv.get<SavedInk>(inkKey(id))

export async function saveInk(meta: Omit<Meta, 'count' | 'updated'>, items: Item[]) {
  // An empty web page needs no record; a notebook or PDF is worth keeping even when blank.
  if (!items.length && meta.kind === 'web' && !meta.skip?.length) return kv.del([inkKey(meta.id), metaKey(meta.id)])
  const updated = Date.now()
  await kv.set({
    [inkKey(meta.id)]: { v: 1, title: meta.title, updated, items, stamp: crypto.randomUUID() } satisfies Stored,
    [metaKey(meta.id)]: { ...meta, count: items.length, updated } satisfies Meta,
    ...(meta.id.includes(LESSON) && { [lessonsKey(pageOf(meta.id))]: 1 }),
  })
}

export async function list(): Promise<Meta[]> {
  const all = await kv.getMany<Meta>(await kv.keys('meta:'))
  return Object.values(all).sort((a, b) => b.updated - a.updated)
}
export const getMeta = (id: string) => kv.get<Meta>(metaKey(id))
export const putMeta = (m: Meta) => kv.set({ [metaKey(m.id)]: m })
export const wordsKey = (id: string) => `words:${id}`
export async function remove(id: string) {
  await kv.del([inkKey(id), metaKey(id), wordsKey(id), `${wordsKey(id)}|notes`, `seen:${id}`, `note:${id}`, `past:${id}`, `snap:${id}`, ...(await kv.keys(`board:${id}|`))])
}

export const loadPrefs = () => kv.get<Partial<Prefs>>('prefs')
let prefTimer: ReturnType<typeof setTimeout> | undefined
/** The mark tells our own change apart from another window's. Preferences have a `stamp` already, which is the block print. */
export function savePrefs(p: Prefs) {
  clearTimeout(prefTimer)
  prefTimer = setTimeout(() => { kv.set({ prefs: { ...structuredClone(p), mark: crypto.randomUUID() } }).catch(() => {}) }, 120)
}
export const watchPrefs = (cb: (p: Partial<Prefs>) => void) => kv.watch<Partial<Prefs>>('prefs', p => p && cb(p))

/* ---------- backups ---------- */

export interface Backup { app: 'screen-writer'; v: 1; pages: { meta: Meta; items: Item[]; /** What is on its note slides. */ boards?: Record<string, unknown> }[] }

export async function backup(ids?: string[]): Promise<Backup> {
  const metas = (await list()).filter(m => !ids || ids.includes(m.id))
  const inks = await kv.getMany<SavedInk>(metas.map(m => inkKey(m.id)))
  const pages: Backup['pages'] = []
  for (const meta of metas) {
    const boards = meta.notes || meta.typed ? await kv.getMany<unknown>(await kv.keys(`board:${meta.id}|`)) : {}
    pages.push({ meta, items: inks[inkKey(meta.id)]?.items ?? [], ...(Object.keys(boards).length && { boards }) })
  }
  return { app: 'screen-writer', v: 1, pages }
}

/** Bring a backup in beside what is already here. Returns how many pages it held. */
/** The pages that are typed on in two copies of a document together. */
export const joinTyped = (a: Meta['typed'], b: Meta['typed']): Meta['typed'] => (a && b ? [...new Set([...a, ...b])] : a ?? b)
/** The note slides of two copies of a document together. */
export function joinNotes(a: Meta['notes'], b: Meta['notes']): Meta['notes'] {
  if (!a || !b) return a ?? b
  const all: NonNullable<Meta['notes']> = { ...a }
  for (const [slide, keys] of Object.entries(b)) all[slide] = [...new Set([...(all[slide] ?? []), ...keys])]
  return all
}
export async function restore(text: string): Promise<number> {
  let b: Backup
  try { b = JSON.parse(text) } catch { throw new Error('That file isn’t a Screen Writer backup.') }
  if (b?.app !== 'screen-writer' || !Array.isArray(b.pages)) throw new Error('That file isn’t a Screen Writer backup.')
  for (const { meta, items, boards } of b.pages) {
    if (!meta?.id || !Array.isArray(items)) continue
    // Note slides that are here already stay as they are.
    const here = new Set(await kv.keys(`board:${meta.id}|`)), fresh = Object.entries(boards ?? {}).filter(([k, v]) => k.startsWith(`board:${meta.id}|`) && !here.has(k) && v && typeof v === 'object')
    if (fresh.length) await kv.set(Object.fromEntries(fresh))
    const have = (await loadInk(meta.id))?.items ?? [], ids = new Set(have.map(i => i.id))
    const mine = await getMeta(meta.id), notes = joinNotes(mine?.notes, meta.notes), typed = joinTyped(mine?.typed, meta.typed)
    await saveInk({ ...meta, ...(notes && { notes }), ...(typed && { typed }) }, [...have, ...items.filter(i => i?.id && !ids.has(i.id))])
  }
  return b.pages.length
}

/**
 * A file is named after its title, with no dot in it anywhere. Where there is
 * one, a Mac's save window shows the ending as part of the name to be edited,
 * and clearing the rest takes ".pdf" with it, leaving a file nothing will open.
 */
export const fileName = (title: string, ext: string) => {
  const base = title.replace(/(\d)\.(?=\d)/g, '$1-').replace(/[^\p{L}\p{M}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim() || 'Page'
  return `${base}.${ext}`
}
/** For copies made again and again, such as backups: the title and when it was. */
export const dated = (title: string, d = new Date()) => {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${title} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}`
}
