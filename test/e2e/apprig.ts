// The app's own pages, served to an ordinary browser. Everything works there except what only the Mac can do.
import { chromium, type Browser, type Page } from 'playwright'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'

const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', woff2: 'font/woff2', png: 'image/png', wasm: 'application/wasm', pdf: 'application/pdf' }
/** Stands in for the photographs, which the Mac app fetches from Commons. A folder of real ones can be named in KALAM_PICS. */
async function hung(path: string): Promise<[string, Buffer | string]> {
  const name = path.split('/').slice(2).join('/')
  if (process.env.KALAM_PICS) try { return ['image/jpeg', await readFile(`${process.env.KALAM_PICS}/${createHash('sha1').update(name).digest('hex').slice(0, 16)}.jpg`)] } catch { /* drawn instead */ }
  const c = parseInt(createHash('sha1').update(name).digest('hex').slice(0, 6), 16) % 360
  return ['image/svg+xml', `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="hsl(${c} 35% 46%)"/><text x="40" y="760" font-size="38" fill="#fff" font-family="sans-serif">${name.replace(/[<&]/g, '').slice(0, 60)}</text></svg>`]
}
export interface App { browser: Browser; page: Page; base: string; errors: string[]; close(): Promise<void> }

export async function app(o: { width?: number; height?: number; dpr?: number; dark?: boolean; /** Print as the Mac app does, with the same engine. */ print?: boolean; /** What day it is. */ now?: string; /** Read handwriting, as the Mac does: the page's `says` is asked what each line says. */ reads?: boolean } = {}): Promise<App> {
  const server: Server = createServer(async (q, s) => {
    const name = decodeURIComponent(new URL(q.url!, 'http://x').pathname.slice(1))
    if (/^__(pic|poster)\//.test(name)) { const [type, b] = await hung(name.replace(/^__poster\//, '__poster/0/')); s.setHeader('content-type', type); return void s.end(b) }
    try { const b = await readFile(`dist/mac/app/${name}`); s.setHeader('content-type', TYPES[name.split('.').pop()!] ?? 'application/octet-stream'); s.end(b) } catch { s.statusCode = 404; s.end() }
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  const base = `http://localhost:${(server.address() as AddressInfo).port}/`, browser = await chromium.launch({ channel: 'chromium', headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] })
  const ctx = await browser.newContext({ viewport: { width: o.width ?? 1440, height: o.height ?? 860 }, deviceScaleFactor: o.dpr ?? 1, colorScheme: o.dark ? 'dark' : 'light', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] })
  // A real file panel holds on to the field that asked for it. An answer from a test doesn't, so a field made only for asking (choosePdf in app.ts)
  // could be cleared from memory first, and the test waited in vain. Here the page holds on to it instead.
  await ctx.addInitScript(`{ const asked = new Set(), click = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type === 'file') asked.add(this); click.call(this) } }`)
  if (o.print) await ctx.exposeFunction('printIt', async (html: string) => {
    const p = await browser.newPage()
    try { await p.route('**/__print', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html.replaceAll('app://screen-writer/', base) })); await p.goto(`${base}__print`); await new Promise(r => setTimeout(r, 350)); return (await p.pdf({ printBackground: true, preferCSSPageSize: true })).toString('base64') } finally { await p.close() }
  })
  // Written as text, because the test runner renames functions passed any other way.
  if (o.print || o.reads) await ctx.addInitScript(`{ const no = () => {}, never = async () => false
    if (parent === window) window.kalam = { touchReady: never, keepKey: never, takeKey: async () => null, dropKey: async () => {}, shield: no, pageTitle: async () => null, peek: async () => null, grab: async () => null, credits: async () => ({}), tale: async () => null, allPictures: async () => 0, refreshTales: no, readWords: async () => [], overlay: no, keepCopy: async () => {}, showCopies: no, pick: async () => null, unsaved: no, settled: no, on: no,
      ${o.print ? 'canPrint: true, printPdf: async html => Uint8Array.from(atob(await window.printIt(html)), c => c.charCodeAt(0)),' : 'canPrint: false,'}
      ${o.reads ? 'read: async lines => (await window.says(window.asked = lines)).map(x => (x && typeof x === "object" ? x : { text: x })),' : ''} } }`)
  const page = await ctx.newPage(), errors: string[] = []
  if (o.now) await page.clock.setFixedTime(new Date(o.now))
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()) })
  await page.goto(`${base}app.html`); await page.waitForSelector('body.ready', { timeout: 8000 })
  // Chrome ignores keys until a page has been painted, which takes longer on a busy machine. Wait until one is heard.
  await page.evaluate(`window.heard = false; addEventListener('keydown', () => { window.heard = true }, { once: true, capture: true })`)
  for (let i = 0; i < 60 && !(await page.evaluate('window.heard')); i++) { await page.keyboard.press('Shift'); await new Promise(r => setTimeout(r, 100)) }
  return { browser, page, base, errors, async close() { await browser.close(); server.close() } }
}
/** The page inside the tab that is showing. */
export const inner = async (p: Page) => { const f = await (await p.waitForSelector('iframe.on')).contentFrame(); await f!.waitForLoadState('load'); return f! }
/** What the reader leaves out for tests to look into. */
export interface R { doc: { order: string[]; meta: Record<string, any>; slides(): string[]; notesOf(s: string): string[]; boardOf(k: string): { cards: any[]; links: any[] }; page(k: string): any; numberOf(k: string): string }; desk: any; w: { doc: { items: any[] } } }
declare global { interface Window { reader: R; goto(n: string): void } }
