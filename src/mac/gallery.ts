import { app, net, session } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * What the Culture pages bring in from outside: photographs from Wikimedia
 * Commons, a still from each film, and newer versions of the stories. Each
 * thing is fetched once and kept, and only from the few places named here.
 */
const SOURCE = 'https://github.com/byreddy1303/screen-writer-app', RAW = 'https://raw.githubusercontent.com/byreddy1303/screen-writer-app/main/culture/'
/** YouTube asks every app that shows its player to say who it is, by the name it is installed under. */
export const HOMEPAGE = 'https://com.kalyan.kalam', PLAYER = 'https://www.youtube-nocookie.com'
const dir = () => join(app.getPath('userData'), 'pictures'), nameOf = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 24)
const get = (url: string, ms = 30000) => net.fetch(url, { signal: AbortSignal.timeout(ms), credentials: 'omit', headers: { 'user-agent': `Kalam/${app.getVersion()} (${SOURCE})` } })
const keep = async (path: string, b: Uint8Array | string) => { const part = `${path}.${process.pid}.${Date.now()}.part`; await writeFile(part, b); await rename(part, path) }

/** Three at a time, and a rest for everybody when Commons says that it is too much. */
let busy = 0, rest = 0
const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
const line: (() => void)[] = []
async function turn<T>(run: () => Promise<T>): Promise<T> { if (busy >= 3) await new Promise<void>(r => line.push(r)); busy++; try { return await run() } finally { busy--; line.shift()?.() } }

const kind = (b: Uint8Array) => (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[0] === 0x47 && b[1] === 0x49 ? 'image/gif' : b[8] === 0x57 && b[9] === 0x45 ? 'image/webp' : null)
const coming = new Map<string, Promise<Uint8Array | null>>()
async function picture(key: string, urls: string[], hosts: RegExp): Promise<Uint8Array | null> {
  const path = join(dir(), nameOf(key)), had = await readFile(path).catch(() => null); if (had) return had
  let job = coming.get(key)
  if (!job) coming.set(key, (job = turn(async () => {
    for (const url of urls) {
      let res: Response | null = null
      for (let go = 0; go < 4; go++) {
        if (rest > Date.now()) await pause(rest - Date.now())
        res = await get(url).catch(() => null); if (res?.status !== 429 && res?.status !== 503) break
        rest = Date.now() + Math.min(60, Math.max(+(res.headers.get('retry-after') ?? 0) || 0, 5 * 2 ** go)) * 1000
      }
      if (!res?.ok || !hosts.test(new URL(res.url || url).hostname)) continue
      const b = new Uint8Array(await res.arrayBuffer()); if (!kind(b)) continue
      await mkdir(dir(), { recursive: true }); await keep(path, b); return b
    }
    return null
  }).catch(() => null).finally(() => coming.delete(key))))
  return job
}
/** The sizes that Commons keeps, and 0 for the picture as it was sent in. */
const WIDTHS = [250, 330, 500, 960, 1280, 1920, 3840, 0], WIKI = /(^|\.)wikimedia\.org$/
const here = (width: number, file: string) => readFile(join(dir(), nameOf(`${width}/${file}`))).catch(() => null)
const fetched = (width: number, file: string) => picture(`${width}/${file}`, [`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}${width ? `?width=${width}` : ''}`], WIKI)
/** A larger one that is here already does as well. Away from the internet a smaller one does for now, but isn't to be remembered. */
async function fromCommons(width: number, file: string): Promise<{ b: Uint8Array | null; brief?: boolean }> {
  const at = WIDTHS.indexOf(width)
  for (const w of WIDTHS.slice(at)) { const b = await here(w, file); if (b) return { b } }
  const b = await fetched(width, file); if (b) return { b }
  for (const w of WIDTHS.slice(0, at).reverse()) { const b = await here(w, file); if (b) return { b, brief: true } }
  return { b: null }
}
/** A film's own picture, or one of the three stills that YouTube takes along its length. */
const fromFilm = (id: string, n = '') => picture(`film/${id}${n && `/${n}`}`, (n ? [`maxres${n}`, `hq${n}`] : ['maxresdefault', 'hqdefault']).map(x => `https://i.ytimg.com/vi/${id}/${x}.jpg`), /(^|\.)ytimg\.com$/)
/** Answers the pages' requests for /__pic/<width>/<file> and /__poster/<film>/<still>. Null if it is something else. */
export async function hang(path: string): Promise<Response | null> {
  const pic = path.match(/^\/__pic\/(\d+)\/([^/]+)$/), still = path.match(/^\/__poster\/([\w-]{11})(?:\/([123]))?$/)
  if (!pic && !still) return null
  let b: Uint8Array | null = null, brief: boolean | undefined
  if (pic) { const file = decodeURIComponent(pic[2]); if (WIDTHS.includes(+pic[1]) && file.length < 300 && !/[/\\<>|#]/.test(file)) ({ b, brief } = await fromCommons(+pic[1], file)) } else b = await fromFilm(still![1], still![2])
  return b ? new Response(b as BodyInit, { headers: { 'content-type': kind(b)!, 'cache-control': brief ? 'no-store' : 'max-age=31536000' } }) : new Response('Not here', { status: 404 })
}

interface Credit { by: string; lic: string; url?: string; when?: string }
const book = () => join(dir(), 'credits.json')
let known: Record<string, Credit> | null = null
const bare = (s?: string) => (s ?? '').replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&(amp|lt|gt|quot|nbsp);/g, (_, n: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' })[n]!).replace(/\s+/g, ' ').trim()
export async function credits(files: string[]): Promise<Record<string, Credit>> {
  known ??= JSON.parse(await readFile(book(), 'utf8').catch(() => '{}')) as Record<string, Credit>
  const want = [...new Set(files.map(String))].filter(f => !known![f]).slice(0, 400)
  for (let i = 0; i < want.length; i += 40) {
    const part = want.slice(i, i + 40), q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|DateTimeOriginal', titles: part.map(f => `File:${f}`).join('|') })
    const r = await get(`https://commons.wikimedia.org/w/api.php?${q}`, 15000).then(x => x.json()).catch(() => null) as { query?: { normalized?: { from: string; to: string }[]; pages?: { title: string; imageinfo?: { extmetadata?: Record<string, { value: string }> }[] }[] } } | null
    if (!r?.query?.pages) break
    const as = Object.fromEntries((r.query.normalized ?? []).map(n => [n.to, n.from]))
    for (const p of r.query.pages) { const m = p.imageinfo?.[0]?.extmetadata; if (m) known[(as[p.title] ?? p.title).slice(5)] = { by: bare(m.Artist?.value).replace(/^(Unknown author)+$/i, '').slice(0, 80), lic: bare(m.LicenseShortName?.value), url: m.LicenseUrl?.value, when: bare(m.DateTimeOriginal?.value).slice(0, 40) } }
  }
  if (want.length) { await mkdir(dir(), { recursive: true }); await keep(book(), JSON.stringify(known)) }
  return Object.fromEntries(files.filter(f => known![f]).map(f => [f, known![f]]))
}
/** Bring in every picture that isn't here yet. Answers with how many could not be fetched. */
export async function allPictures(files: [string, number][], tell: (left: number) => void): Promise<number> {
  const film = (f: string) => (f.startsWith('film:') ? f.slice(5) : null)
  const want = files.filter(([f, w]) => !existsSync(join(dir(), nameOf(film(f) ? `film/${film(f)}` : `${w}/${f}`)))); let left = want.length, lost = 0; tell(left)
  await Promise.all(want.map(async ([f, w]) => { if (!(await (film(f) ? fromFilm(...(film(f)!.split('/') as [string, string?])) : fetched(w, f)))) lost++; tell(--left) })); return lost
}

/* ---------- stories written since the app was built ---------- */

interface Index { format: number; rev: number; stories: Record<string, { h: string }> }
const shelf = () => join(app.getPath('userData'), 'culture'), hashOf = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12)
const read = (path: string): Index | null => { try { const x = JSON.parse(readFileSync(path, 'utf8')) as Index; return x.format === 1 && x.rev > 0 ? x : null } catch { return null } }
let ours: Index | null = null, theirs: Index | null | undefined
export function settle(root: string) { ours = read(join(root, 'culture/index.json')) }
const newer = () => { theirs ??= read(join(shelf(), 'index.json')); return theirs && theirs.rev > (ours?.rev ?? 0) ? theirs : null }
export async function tale(name: string): Promise<string | null> {
  const x = newer(); if (!x) return null
  if (name === 'index.json') return JSON.stringify(x)
  const id = name.match(/^stories\/([\w-]+)\.md$/)?.[1]; if (!id || !x.stories[id]) return null
  const s = await readFile(join(shelf(), `${id}.md`), 'utf8').catch(() => null); return s && hashOf(s) === x.stories[id].h ? s : null
}
let looked = 0
/** See whether stories have been added or corrected on GitHub. Only text is taken, and only if it arrives whole. */
export async function refresh(): Promise<boolean> {
  if (Date.now() - looked < 3 * 36e5) return false
  looked = Date.now()
  try {
    const res = await get(`${RAW}index.json`, 10000); if (!res.ok) return false
    const text = await res.text(), x = JSON.parse(text) as Index; if (x.format !== 1 || x.rev <= Math.max(ours?.rev ?? 0, newer()?.rev ?? 0)) return false
    await mkdir(shelf(), { recursive: true })
    for (const [id, { h }] of Object.entries(x.stories)) {
      if (!/^[\w-]+$/.test(id) || ours?.stories[id]?.h === h) continue
      if (theirs?.stories[id]?.h === h && existsSync(join(shelf(), `${id}.md`))) continue
      const r = await get(`${RAW}stories/${id}.md`, 15000); if (!r.ok) return false
      const s = await r.text(); if (hashOf(s) !== h) return false
      await keep(join(shelf(), `${id}.md`), s)
    }
    await keep(join(shelf(), 'index.json'), text); theirs = x; return true
  } catch { return false }
}

/** YouTube's player is told who is asking. Nothing else about the request changes. */
export function introduce() {
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [`${PLAYER}/embed/*`] }, (d, go) => go({ requestHeaders: { ...d.requestHeaders, Referer: HOMEPAGE } }))
}
