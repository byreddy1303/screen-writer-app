import { files, kv } from '../platform/kv'
import { wordsKey, type Meta } from '../platform/library'
import { said, seenKey, type Seen } from '../platform/seen'

/** Words on every page of everything, read once and kept in memory while the app is open. */
const read = new Map<string, { at: number; pages: Said[] }>()
/** What one page says, or the notes about it. */
interface Said { page: string; text: string; notes?: boolean }
export interface Found { meta: Meta; /** The page's key, which for a page the PDF came with is its number. */ page: string; notes?: boolean; before: string; hit: string; after: string; more: number }

/** Work out what a PDF says, page by page, the first time it is needed. */
export async function index(meta: Meta) {
  if (meta.kind !== 'pdf' || (await kv.get(wordsKey(meta.id)))) return
  const blob = await files.get(meta.id)
  if (!blob) return
  const { pagesText } = await import('../pages/document')
  await kv.set({ [wordsKey(meta.id)]: await pagesText(new Uint8Array(await blob.arrayBuffer())).catch(() => []) })
}

/** More has been read off this one's pages since. */
export const reread = (id: string) => { read.delete(id) }
async function wordsOf(metas: Meta[]) {
  const need = metas.filter(m => (read.get(m.id)?.at ?? -1) < m.updated)
  const got = await kv.getMany<string[]>(need.map(m => wordsKey(m.id))), own = await kv.getMany<Record<string, string>>(need.map(m => `${wordsKey(m.id)}|notes`)), eyes = await kv.getMany<Seen>(need.map(m => seenKey(m.id)))
  for (const m of need) {
    const seen = { ...eyes[seenKey(m.id)] }
    const printed = (got[wordsKey(m.id)] ?? []).map((text, i): Said => { const page = String(i + 1), l = seen[page]; delete seen[page]; return { page, text: l?.length && said(l).length > text.length ? said(l).replace(/\n/g, ' ') : text } })
    read.set(m.id, { at: m.updated, pages: [...Object.entries(own[`${wordsKey(m.id)}|notes`] ?? {}).map(([page, text]): Said => ({ page, text, notes: !m.typed?.includes(page) || !!m.notes?.[page] || undefined })), ...printed, ...Object.entries(seen).map(([page, l]): Said => ({ page, text: said(l).replace(/\n/g, ' ') }))] })
  }
  return read
}

/** Pages holding every one of these words, best documents first. */
export async function search(metas: Meta[], query: string): Promise<Found[]> {
  const want = query.toLowerCase().trim().split(/\s+/).filter(Boolean), out: Found[] = []
  if (!want.length || query.trim().length < 2) return out
  const all = await wordsOf(metas)
  for (const meta of metas) {
    let first: Found | null = null, hits = 0
    all.get(meta.id)?.pages.forEach(({ text, page, notes }) => {
      const low = text.toLowerCase()
      if (!want.every(w => low.includes(w))) return
      hits++
      if (first) return
      const exact = low.indexOf(query.toLowerCase().trim()), at = exact >= 0 ? exact : low.indexOf(want[0]), len = exact >= 0 ? query.trim().length : want[0].length
      const from = Math.max(0, at - 46)
      first = { meta, page, notes, before: (from ? '…' : '') + text.slice(from, at), hit: text.slice(at, at + len), after: text.slice(at + len, at + len + 90), more: 0 }
    })
    if (first) out.push({ ...(first as Found), more: hits - 1 })
  }
  return out.sort((a, b) => b.more - a.more).slice(0, 40)
}
