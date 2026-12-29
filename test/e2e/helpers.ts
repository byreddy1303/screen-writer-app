import { chromium, type BrowserContext, type Page, type Worker } from 'playwright'
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { AddressInfo } from 'node:net'
import { inflateSync } from 'node:zlib'

export const OUT = resolve('test/output')

const mac = process.platform === 'darwin'
/** What takes the caret to the start or the end of a line, and to the end of the text. On a Mac the Home and End keys scroll, and leave the caret where it is. */
export const HOME = mac ? 'Meta+ArrowLeft' : 'Home', END = mac ? 'Meta+ArrowRight' : 'End', LAST = mac ? 'Meta+ArrowDown' : 'Control+End'

export interface Rig { ctx: BrowserContext; sw: Worker; id: string; base: string; server: Server; /** Where this Chrome keeps everything. */ dir: string; close(): Promise<void> }

export async function rig(opts: { files?: Record<string, Uint8Array>; routes?: (path: string) => { file?: string; go?: string } | undefined; dpr?: number; /** Tell the page how sharp the screen is as well, as a Mac does. */ sharp?: boolean; width?: number; height?: number; /** Another build of the extension, or a copy of it. */ ext?: string } = {}): Promise<Rig> {
  await mkdir(OUT, { recursive: true })
  const server = createServer(async (req, res) => {
    let name = new URL(req.url!, 'http://x').pathname.slice(1)
    const to = opts.routes?.('/' + name)
    if (to?.go) { res.statusCode = 302; res.setHeader('location', to.go.replace('PORT', String((server.address() as AddressInfo).port))); return void res.end() }
    if (to?.file) name = to.file
    const made = opts.files?.[name]
    try {
      const body = made ?? (await readFile(join('test/fixtures', name)))
      res.setHeader('content-type', name.endsWith('.pdf') ? 'application/pdf' : 'text/html'); res.end(body)
    } catch { res.statusCode = 404; res.end('no') }
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  const ext = opts.ext ?? process.env.EXT ?? resolve('dist/chrome')
  const dir = await mkdtemp(join(tmpdir(), 'sw-')), ctx = await chromium.launchPersistentContext(dir, {
    channel: 'chromium', headless: true, viewport: { width: opts.width ?? 1440, height: opts.height ?? 820 }, ...(opts.sharp && { deviceScaleFactor: opts.dpr ?? 1 }),
    // Letters in shades of grey only. Where a machine gives them coloured edges, the tests that look for ink by its colour would take those for ink.
    acceptDownloads: true, args: ['--disable-lcd-text', `--force-device-scale-factor=${opts.dpr ?? 1}`, `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  })
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'))
  const id = new URL(sw.url()).host
  await new Promise(r => setTimeout(r, 600)) // let the welcome page open
  return {
    ctx, sw, id, server, dir, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    async close() { await ctx.close(); server.close() },
  }
}

export const pause = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Run a function inside the page's extension world, where the Writer lives. */
export async function inside<T>(r: Rig, page: Page, func: () => T): Promise<T> {
  return r.sw.evaluate(async ([url, src]) => {
    const [tab] = (await chrome.tabs.query({})).filter(t => t.url === url)
    const g = globalThis as unknown as { __src?: string }
    g.__src = src
    const [out] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, args: [src], func: PROBE as unknown as (s: string) => unknown })
    return out.result as T
    function PROBE(s: string) {
      const w = (window as unknown as { __screenWriter: { doc: { items: unknown[]; canUndo: boolean }; mode: string; prefs: unknown; layers: Map<string, { drift(): unknown; items: { type: string }[]; tf(i: unknown): unknown; box(i: unknown): unknown; origin(): { x: number; y: number } }> } }).__screenWriter
      if (!w) return null
      if (s === 'items') return w.doc.items
      if (s === 'mode') return w.mode
      if (s === 'prefs') return w.prefs
      if (s === 'layers') return [...w.layers].map(([key, l]) => ({ key, drift: l.drift(), n: l.items.length }))
      // Where each item really is in the window right now.
      return [...w.layers.values()].flatMap(l => l.items.map(i => {
        const b = l.box(i) as { x: number; y: number; w: number; h: number }, o = l.origin()
        return { x: b.x + o.x, y: b.y + o.y, w: b.w, h: b.h }
      }))
    }
  }, [page.url(), func as unknown as string] as [string, string]) as Promise<T>
}
export const probe = <T>(r: Rig, page: Page, what: 'items' | 'mode' | 'prefs' | 'layers' | 'boxes') => inside<T>(r, page, what as unknown as () => T)

/** Press the toolbar button in Chrome. */
export async function toggle(r: Rig, page: Page) {
  await page.bringToFront()
  await r.sw.evaluate(async url => {
    const [tab] = (await chrome.tabs.query({})).filter(t => t.url === url)
    // @ts-expect-error dispatch exists on events inside the extension's own worker
    chrome.action.onClicked.dispatch(tab)
  }, page.url())
  await pause(700)
}

export async function stroke(page: Page, pts: [number, number][], steps = 6) {
  await page.mouse.move(...pts[0]); await page.mouse.down()
  for (const p of pts.slice(1)) await page.mouse.move(...p, { steps })
  await page.mouse.up(); await pause(80)
}
export const wave = (x: number, y: number, w: number, amp = 10, n = 24): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => [x + (w * i) / n, y + Math.sin((i / n) * Math.PI * 6) * amp])
export const tool = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first().click()

/** The newest file the extension has saved. Its downloads go through Chrome, so ask Chrome where they went. */
export async function saved(r: Rig, what: string): Promise<Buffer> {
  for (let i = 0; i < 100; i++) {
    const path = await r.sw.evaluate(async () => {
      const seen = globalThis as unknown as { seen?: number }, [d] = await (await chrome.downloads.search({ orderBy: ['-startTime'], limit: 9 })).filter(x => x.byExtensionId === chrome.runtime.id)
      if (d?.state !== 'complete' || seen.seen === d.id) return null
      seen.seen = d.id
      return d.filename
    })
    if (path) return readFile(path)
    await pause(300)
  }
  throw new Error(`no ${what} was saved`)
}

/** A screenshot as plain pixels, so nothing more needs installing to look at one. */
export function pixels(png: Buffer) {
  let at = 8, w = 0, h = 0, ch = 4; const parts: Buffer[] = []
  while (at < png.length) {
    const n = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8), d = png.subarray(at + 8, at + 8 + n)
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 6 ? 4 : 3 }
    if (type === 'IDAT') parts.push(d)
    at += n + 12
  }
  const raw = inflateSync(Buffer.concat(parts)), line = w * ch, out = Buffer.alloc(line * h)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (line + 1)]
    for (let i = 0; i < line; i++) {
      const a = i >= ch ? out[y * line + i - ch] : 0, b = y ? out[(y - 1) * line + i] : 0, c = y && i >= ch ? out[(y - 1) * line + i - ch] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      out[y * line + i] = raw[y * (line + 1) + 1 + i] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]
    }
  }
  return { w, h, ch, out }
}
/** Colours at places in a picture, as [red, green, blue]. */
export function colours(png: Buffer, k = 1) {
  const { w, ch, out } = pixels(png)
  return (x: number, y: number) => { const i = (Math.round(y * k) * w + Math.round(x * k)) * ch; return [out[i], out[i + 1], out[i + 2]] as [number, number, number] }
}
