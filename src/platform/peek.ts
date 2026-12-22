/** What a web address leads to, in a few words and a picture. */
export interface Peek { title?: string; site?: string; about?: string; picture?: Blob }
type Fetch = (url: string, o?: { signal?: AbortSignal }) => Promise<Response>

const plain = (s: string | undefined) => s?.replace(/&(#x?[\da-f]+|\w+);/gi, (all, c: string) => { const n = c[0] === '#' ? parseInt(c[1] === 'x' ? c.slice(2) : c.slice(1), c[1] === 'x' ? 16 : 10) : ({ amp: 38, lt: 60, gt: 62, quot: 34, apos: 39, nbsp: 32, ndash: 8211, mdash: 8212, rsquo: 8217, lsquo: 8216, hellip: 8230 } as Record<string, number>)[c]; return n ? String.fromCodePoint(n) : all }).replace(/\s+/g, ' ').trim() || undefined
/** Pages say what they are about in tags at the top, for others to show. */
export function peekIn(html: string, url: string): Omit<Peek, 'picture'> & { src?: string } {
  const head = html.slice(0, 400_000), tag = (name: string) => {
    for (const m of head.matchAll(/<meta\b[^>]*>/gi)) if (new RegExp(`(?:property|name|itemprop)\\s*=\\s*["']${name}["']`, 'i').test(m[0])) return plain(m[0].match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? m[0].match(/\bcontent\s*=\s*'([^']*)'/i)?.[1])
  }
  const src = tag('og:image') ?? tag('twitter:image'), about = tag('og:description') ?? tag('description')
  return { title: (tag('og:title') ?? plain(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]))?.slice(0, 200), site: tag('og:site_name') ?? new URL(url).hostname.replace(/^www\./, ''), about: about?.slice(0, 280), src: src ? new URL(src, url).href : undefined }
}
export const videoOf = (url: string) => url.match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/)?.[1]
/** "1:23:45", from the time in a link to a moment of a video. */
export function momentOf(url: string): string | undefined {
  const t = url.match(/[?&#]t=(?:(\d+)h)?(?:(\d+)m)?(\d+)?s?/), s = t ? +(t[1] ?? 0) * 3600 + +(t[2] ?? 0) * 60 + +(t[3] ?? 0) : 0
  return s ? [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].filter((v, i) => i || v).map((v, i) => (i ? String(v).padStart(2, '0') : String(v))).join(':') : undefined
}
const picture = async (get: Fetch, src: string | undefined, signal: AbortSignal) => {
  if (!src) return undefined
  const b = await get(src, { signal }).then(r => (r.ok ? r.blob() : null)).catch(() => null)
  return b && /^image\//.test(b.type) && b.size < 6e6 ? b : undefined
}
export async function peek(url: string, get: Fetch): Promise<Peek | null> {
  const signal = AbortSignal.timeout(9000), id = videoOf(url)
  try {
    if (id) {
      const v = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal }).then(r => (r.ok ? (r.json() as Promise<{ title?: string; author_name?: string }>) : null)).catch(() => null)
      return { title: v?.title ?? 'Video', site: 'YouTube', about: v?.author_name, picture: await picture(get, `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, signal) }
    }
    const r = await get(url, { signal })
    if (!r.ok) return null
    if (!/html/.test(r.headers.get('content-type') ?? '')) return { title: decodeURIComponent(new URL(url).pathname.split('/').pop() || url), site: new URL(url).hostname.replace(/^www\./, '') }
    const { src, ...p } = peekIn(await r.text(), r.url || url)
    return { ...p, picture: await picture(get, src, signal) }
  } catch { return null }
}
/** A picture from the web, to be kept here. */
export const grab = (url: string, get: Fetch) => picture(get, url, AbortSignal.timeout(12000)).then(b => b ?? null)
