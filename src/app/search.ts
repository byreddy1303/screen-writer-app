import { files, kv } from '../platform/kv'
import { wordsKey, type Meta } from '../platform/library'

/** Words on every page of everything, read once and kept in memory while the app is open. */
const read = new Map<string, { at: number; pages: string[] }>()
export interface Found { meta: Meta; page: number; before: string; hit: string; after: string; more: number }

/** Work out what a PDF says, page by page, the first time it is needed. */
export async function index(meta: Meta) {
  if (meta.kind !== 'pdf' || (await kv.get(wordsKey(meta.id)))) return
  const blob = await files.get(meta.id)
  if (!blob) return
  const { pagesText } = await import('../pages/document')
  await kv.set({ [wordsKey(meta.id)]: await pagesText(new Uint8Array(await blob.arrayBuffer())).catch(() => []) })
}

async function wordsOf(metas: Meta[]) {
  const need = metas.filter(m => (read.get(m.id)?.at ?? -1) < m.updated)
  const got = await kv.getMany<string[]>(need.map(m => wordsKey(m.id)))
  for (const m of need) read.set(m.id, { at: m.updated, pages: got[wordsKey(m.id)] ?? [] })
  return read
}

/** Pages holding every one of these words, best documents first. */
export async function search(metas: Meta[], query: string): Promise<Found[]> {
  const want = query.toLowerCase().trim().split(/\s+/).filter(Boolean), out: Found[] = []
  if (!want.length || query.trim().length < 2) return out
  const all = await wordsOf(metas)
  for (const meta of metas) {
    let first: Found | null = null, hits = 0
    all.get(meta.id)?.pages.forEach((text, i) => {
      const low = text.toLowerCase()
      if (!want.every(w => low.includes(w))) return
      hits++
      if (first) return
      const exact = low.indexOf(query.toLowerCase().trim()), at = exact >= 0 ? exact : low.indexOf(want[0]), len = exact >= 0 ? query.trim().length : want[0].length
      const from = Math.max(0, at - 46)
      first = { meta, page: i + 1, before: (from ? '…' : '') + text.slice(from, at), hit: text.slice(at, at + len), after: text.slice(at + len, at + len + 90), more: 0 }
    })
    if (first) out.push({ ...(first as Found), more: hits - 1 })
  }
  return out.sort((a, b) => b.more - a.more).slice(0, 40)
}
