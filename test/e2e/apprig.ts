// The app's own pages, served to an ordinary browser. Everything works there except what only the Mac can do.
import { chromium, type Browser, type Page } from 'playwright'
import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'

const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', woff2: 'font/woff2', png: 'image/png', wasm: 'application/wasm', pdf: 'application/pdf' }
export interface App { browser: Browser; page: Page; base: string; errors: string[]; close(): Promise<void> }

export async function app(o: { width?: number; height?: number; dpr?: number; dark?: boolean } = {}): Promise<App> {
  const server: Server = createServer(async (q, s) => {
    const name = decodeURIComponent(new URL(q.url!, 'http://x').pathname.slice(1))
    try { const b = await readFile(`dist/mac/app/${name}`); s.setHeader('content-type', TYPES[name.split('.').pop()!] ?? 'application/octet-stream'); s.end(b) } catch { s.statusCode = 404; s.end() }
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  const base = `http://localhost:${(server.address() as AddressInfo).port}/`, browser = await chromium.launch({ channel: 'chromium', headless: true })
  const ctx = await browser.newContext({ viewport: { width: o.width ?? 1440, height: o.height ?? 860 }, deviceScaleFactor: o.dpr ?? 1, colorScheme: o.dark ? 'dark' : 'light', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await ctx.newPage(), errors: string[] = []
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()) })
  await page.goto(`${base}app.html`); await page.waitForSelector('body.ready', { timeout: 8000 })
  await new Promise(r => setTimeout(r, 500)) // Chrome ignores keys until a page has been painted
  return { browser, page, base, errors, async close() { await browser.close(); server.close() } }
}
/** The page inside the tab that is showing. */
export const inner = async (p: Page) => { const f = await (await p.waitForSelector('iframe.on')).contentFrame(); await f!.waitForLoadState('load'); return f! }
