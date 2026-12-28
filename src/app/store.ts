import type { JSONContent } from '@tiptap/core'
import { coverFor, type Cover } from '../core/cloth'
import type { Item } from '../core/types'
import { wordsOf } from '../notes/keep'
import { files, kv } from '../platform/kv'
import { getMeta, list, metaKey, putMeta, remove, wordsKey, type Meta } from '../platform/library'
import type { Vault } from './vault'

export interface Body { doc: JSONContent | null; items: Item[] }
export interface Past extends Body { t: number; words: number }
/** The safe lives in the outer window, so pages opened in tabs share one lock. */
export const vault = () => (parent as unknown as { vault: Vault }).vault
export const isSafe = (id: string) => id.startsWith('safe-')
const KEEP = 40

/** Where a note is kept. Ordinary notes and private ones look the same from here. */
export interface Box {
  meta(): Promise<Meta | undefined>
  body(): Promise<Body | undefined>
  save(meta: Meta, body: Body, words: string): Promise<void>
  addFile(b: Blob): Promise<string>
  getFile(id: string): Promise<Blob | undefined>
  past(): Promise<Past[]>
  remember(p: Past): Promise<void>
}

export function boxFor(id: string): Box {
  const fresh = () => `pic-${crypto.randomUUID().slice(0, 13)}`
  if (isSafe(id)) {
    const v = vault()
    return {
      meta: () => v.get<Meta>(`meta:${id}`), body: () => v.get<Body>(`body:${id}`), past: async () => (await v.get<Past[]>(`past:${id}`)) ?? [],
      async save(meta, body) { await v.put(`body:${id}`, body); await v.put(`meta:${id}`, meta) },
      async addFile(b) { const n = `${id}:${fresh()}`; await v.putFile(n, b); return n }, getFile: n => v.getFile(n),
      async remember(p) { await v.put(`past:${id}`, [p, ...(await this.past())].slice(0, KEEP)) },
    }
  }
  return {
    meta: () => getMeta(id), body: () => kv.get<Body>(`note:${id}`), past: async () => (await kv.get<Past[]>(`past:${id}`)) ?? [],
    async save(meta, body, words) { await kv.set({ [`note:${id}`]: { ...body, stamp: crypto.randomUUID() }, [metaKey(id)]: meta, [wordsKey(id)]: [words] }) },
    async addFile(b) { const n = `${id}:${fresh()}`; await files.put(n, b); return n }, getFile: n => files.get(n),
    async remember(p) { await kv.set({ [`past:${id}`]: [p, ...(await this.past())].slice(0, KEEP) }) },
  }
}

/** Delete anything in the library, with its pictures. */
export async function removeAll(id: string) {
  if (isSafe(id)) {
    const v = vault()
    for (const k of ['meta', 'body', 'past']) await v.del(`${k}:${id}`)
    for (const f of await files.keys(`safe:${id}:`)) await files.del(f)
    return
  }
  for (const f of await files.keys(`${id}:`)) await files.del(f)
  await files.del(id); await remove(id)
}

export async function newNote(o: Partial<Meta> = {}, safe = false): Promise<Meta> {
  const id = `${safe ? 'safe-' : ''}note:${crypto.randomUUID().slice(0, 13)}`
  const meta: Meta = { id, kind: 'note', title: '', count: 0, updated: Date.now(), cover: coverFor(id), ...o }
  if (safe) await vault().put(`meta:${id}`, meta); else await putMeta(meta)
  return meta
}
export async function safeNotes(): Promise<Meta[]> {
  const v = vault(), all = await Promise.all((await v.names('meta:')).map(n => v.get<Meta>(n)))
  return all.filter(m => !!m).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updated - a.updated)
}

/* ---------- journal ---------- */

export const dayId = (day: string) => `day:${day}`
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const dateOf = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d) }
export async function entry(day: string): Promise<Meta> {
  const id = dayId(day), have = await getMeta(id)
  if (have) return have
  // Nothing is stored until something is written, so opening a day doesn't mark it.
  return { id, kind: 'note', day, title: dateOf(day).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }), count: 0, updated: Date.now() }
}
export async function entries(): Promise<Meta[]> { return Object.values(await kv.getMany<Meta>(await kv.keys('meta:day:'))) }

/**
 * The nine rasas, the flavours of feeling in the Natya Shastra, with the
 * colours that text gives them. Shanta was added by later writers.
 */
export const RASAS = [
  { id: 'shringara', name: 'Shringara', means: 'Love, beauty', c: '#3f8f5a' }, { id: 'hasya', name: 'Hasya', means: 'Laughter', c: '#f7f4ea' },
  { id: 'karuna', name: 'Karuna', means: 'Sorrow, tenderness', c: '#9a9ea8' }, { id: 'raudra', name: 'Raudra', means: 'Anger', c: '#c0282d' },
  { id: 'veera', name: 'Veera', means: 'Courage', c: '#f0a04b' }, { id: 'bhayanaka', name: 'Bhayanaka', means: 'Fear', c: '#23242c' },
  { id: 'bibhatsa', name: 'Bibhatsa', means: 'Disgust', c: '#2f5fa8' }, { id: 'adbhuta', name: 'Adbhuta', means: 'Wonder', c: '#f2c230' },
  { id: 'shanta', name: 'Shanta', means: 'Peace', c: '#cfe0f2' },
]
export const rasa = (id?: string) => RASAS.find(r => r.id === id)

/* ---------- the library ---------- */

export const everything = async () => (await list()).filter(m => !m.day)
/** Each month of the journal has a cloth of its own. */
export const coverOf = (m: Meta): Cover => m.cover ?? coverFor(m.day?.slice(0, 7) ?? m.within ?? m.id)

const text = (n: JSONContent): string => n.type === 'text' ? n.text ?? '' : n.type === 'docLink' ? n.attrs?.label ?? '' : n.type === 'inlineMath' || n.type === 'blockMath' ? n.attrs?.latex ?? '' : n.type === 'ready' ? wordsOf(n)
  : (n.content ?? []).map(text).join(n.type === 'doc' || /List|table|details|blockquote/i.test(n.type ?? '') ? '\n' : n.type === 'tableRow' ? ' ' : '')
export const plain = (d: JSONContent | null) => (d ? text(d).replace(/\n{2,}/g, '\n').trim() : '')
