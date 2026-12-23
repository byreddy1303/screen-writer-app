import { strFromU8, strToU8, unzip, zip, type AsyncZippable, type Unzipped } from 'fflate'
import type { SavedInk } from '../core/types'
import { files, kv } from '../platform/kv'
import { joinNotes, joinTyped, type Meta } from '../platform/library'

/**
 * One file with everything in it: `kalam.json` holds what was written, and
 * `files/` the PDFs and pictures. Works the same in Chrome and in the app, so
 * it is also how things move from one to the other. Private notes stay
 * encrypted inside it.
 */
interface Copy { app: 'kalam'; v: 1; made: number; kv: Record<string, unknown>; types: Record<string, string> }
const KEEP = /^(ink|meta|note|board|past|lessons|words|seen|eyes|maker|rough|safe|vault|shelves|look|away|calendar|learn|hand)(:|$)/

// JSON has no way to say "bytes", and the safe is made of them.
const pack = (v: unknown): unknown => v instanceof ArrayBuffer ? { $bytes: b64(new Uint8Array(v)), of: 'buffer' } : v instanceof Uint8Array ? { $bytes: b64(v) } : Array.isArray(v) ? v.map(pack) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)])) : v
const unpack = (v: unknown): unknown => { if (Array.isArray(v)) return v.map(unpack); if (!v || typeof v !== 'object') return v; const o = v as Record<string, unknown>; if (typeof o.$bytes === 'string') { const b = Uint8Array.from(atob(o.$bytes), c => c.charCodeAt(0)); return o.of ? b.buffer : b } return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, unpack(x)])) }
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }

export async function fullCopy(): Promise<Uint8Array> {
  const keys = (await kv.keys('')).filter(k => KEEP.test(k)), all = await kv.getMany<unknown>(keys), parts: AsyncZippable = {}, types: Record<string, string> = {}
  for (const name of await files.keys()) {
    if (name.startsWith('face:')) continue
    const b = await files.get(name)
    if (!b) continue
    types[name] = b.type
    // PDFs and photos are already squeezed as small as they go.
    parts[`files/${encodeURIComponent(name)}`] = [new Uint8Array(await b.arrayBuffer()), { level: 0 }]
  }
  parts['kalam.json'] = strToU8(JSON.stringify({ app: 'kalam', v: 1, made: Date.now(), kv: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, pack(v)])), types } satisfies Copy))
  return new Promise((ok, no) => zip(parts, { level: 6 }, (e, b) => (e ? no(e) : ok(b))))
}

/** Add a copy to what is here. Anything already here is kept, and ink on the same page is put together. */
export async function takeIn(bytes: Uint8Array): Promise<{ docs: number; locked: boolean }> {
  const box = await new Promise<Unzipped>((ok, no) => unzip(bytes, (e, u) => (e ? no(new Error('That file isn’t a saved copy, or it’s damaged.')) : ok(u))))
  const head = box['kalam.json']
  if (!head) throw new Error('That file isn’t a saved copy of Kalam or Screen Writer.')
  const c = JSON.parse(strFromU8(head)) as Copy
  if (c.app !== 'kalam') throw new Error('That file isn’t a saved copy of Kalam or Screen Writer.')
  const have = new Set(await kv.keys('')), next: Record<string, unknown> = {}, hasSafe = have.has('vault')
  let docs = 0, locked = false
  for (const [k, raw] of Object.entries(c.kv)) {
    if (!KEEP.test(k)) continue
    const v = unpack(raw), safe = k === 'vault' || k.startsWith('safe:')
    if (safe) { if (!hasSafe) { next[k] = k === 'vault' ? { ...(v as object), touch: false } : v; locked = true } continue }
    if (k === 'shelves') { next[k] = [...new Set([...((await kv.get<string[]>(k)) ?? []), ...(v as string[])])]; continue }
    if (k === 'look' || k === 'away' || k === 'calendar' || k.startsWith('learn:')) { if (!have.has(k)) next[k] = v; continue }
    if (k.startsWith('meta:') && !have.has(k)) docs++
    if (!have.has(k)) next[k] = v
    else if (k.startsWith('meta:') && ((v as Meta).notes || (v as Meta).typed)) { const mine = (await kv.get<Meta>(k))!, theirs = v as Meta; next[k] = { ...mine, notes: joinNotes(mine.notes, theirs.notes), typed: joinTyped(mine.typed, theirs.typed) } }
    else if (k.startsWith('ink:')) {
      const mine = (await kv.get<SavedInk>(k))!, ids = new Set(mine.items.map(i => i.id)), extra = (v as SavedInk).items.filter(i => i?.id && !ids.has(i.id))
      if (extra.length) next[k] = { ...mine, items: [...mine.items, ...extra], updated: Date.now(), stamp: crypto.randomUUID() }
    }
  }
  const here = new Set(await files.keys())
  for (const [path, data] of Object.entries(box)) {
    if (!path.startsWith('files/')) continue
    const name = decodeURIComponent(path.slice(6))
    if (here.has(name) || (name.startsWith('safe:') && hasSafe)) continue
    await files.put(name, new Blob([data as BlobPart], { type: c.types[name] ?? '' }))
  }
  // Written last, so a document is never listed before its file has arrived.
  await kv.set(next)
  for (const k of Object.keys(next)) if (k.startsWith('meta:')) { const m = next[k] as Meta; if (typeof m?.id !== 'string') await kv.del([k]) }
  return { docs, locked }
}
