// Runs the real Electron app. On Linux it needs a display (xvfb-run); on a Mac it just runs.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { _electron, type ElectronApplication, type Page } from 'playwright'
import { inner } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause, stroke, wave } from './helpers.ts'

let app: ElectronApplication, page: Page, over: Page, home: string
const items = () => over.evaluate(() => window.writer.doc.items.length)
const start = async () => {
  app = await _electron.launch({ args: ['.', `--user-data-dir=${home}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] })
  page = await app.firstWindow(); await page.waitForSelector('body.ready')
  await app.evaluate(({ app: a }, dir) => a.setPath('downloads', dir), join(home, 'downloads'))
}
before(async () => { await mkdir(OUT, { recursive: true }); home = await mkdtemp(join(tmpdir(), 'kalam-')); await mkdir(join(home, 'downloads')); await start() })
after(() => app.close())

test('opens its own window, and keeps to its own pages', async () => {
  assert.equal(await page.title(), 'Kalam')
  assert.match(page.url(), /^app:\/\/screen-writer\/app\.html/)
  // The page may run only our scripts, whatever finds its way into a note.
  const ran = await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.sneaked = true'; document.body.append(s); return (window as unknown as { sneaked?: boolean }).sneaked ?? false })
  assert.equal(ran, false)
})
test('a note is there again after quitting', async () => {
  await page.keyboard.press('Control+n'); await pause(900)
  const f = await inner(page)
  await f.locator('#title').fill('Kept'); await page.keyboard.press('Enter'); await page.keyboard.type('Still here tomorrow.'); await pause(900)
  await app.close(); await start()
  await page.locator('.card', { hasText: 'Kept' }).locator('.open').click(); await pause(900)
  assert.match((await (await inner(page)).locator('.tiptap').textContent())!, /Still here tomorrow/)
})
test('a note saves as a PDF with its text and handwriting', async () => {
  const f = await inner(page)
  await f.locator('#pen').click(); await pause(400)
  const b = (await f.locator('.tiptap > p').first().boundingBox())!
  await stroke(page, wave(b.x + 10, b.y + 70, 240, 12)); await pause(700); await page.keyboard.press('Escape')
  await f.getByRole('button', { name: 'More', exact: true }).click(); await f.getByRole('menuitem', { name: 'Save as PDF' }).click()
  let name: string | undefined
  for (let i = 0; i < 60 && !name; i++) { await pause(250); name = (await readdir(join(home, 'downloads'))).find(x => x.endsWith('.pdf')) }
  assert.ok(name, 'a PDF arrived'); await pause(400)
  const pdf = await readFile(join(home, 'downloads', name)); await writeFile(`${OUT}/note.pdf`, pdf)
  assert.equal((await PDFDocument.load(pdf)).getPageCount(), 1)
})
test('a link becomes the title of its page', async () => {
  const s = createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Race conditions &amp; hazards</title>') }); await new Promise<void>(r => s.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}/x`
  assert.equal(await page.evaluate(u => (window as unknown as { kalam: { pageTitle(u: string): Promise<string> } }).kalam.pageTitle(u), url), 'Race conditions & hazards')
  assert.equal(await page.evaluate(() => (window as unknown as { kalam: { pageTitle(u: string): Promise<string | null> } }).kalam.pageTitle('file:///etc/passwd')), null)
  s.close()
})
test('a PDF opened from Finder lands in the library', async () => {
  const path = join(home, 'Lecture 7 Registers.pdf'); await writeFile(path, await deck('Digital Logic', ['Registers', 'Shift registers']))
  await app.evaluate(({ app: a }, p) => { a.emit('open-file', { preventDefault() {} }, p) }, path); await pause(2500)
  const f = await inner(page)
  assert.match(f.url(), /sheet\.html/); assert.equal(await f.locator('#title').inputValue(), 'Lecture 7 Registers')
})

test('the overlay covers the display, floats above everything, and takes ink', async () => {
  const [w] = await Promise.all([app.waitForEvent('window'), page.getByRole('button', { name: 'Write on screen' }).click()]); over = w
  await over.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor(); await pause(900)
  const b = await app.evaluate(({ BrowserWindow, screen }) => { const o = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('overlay'))!; return { b: o.getBounds(), d: screen.getPrimaryDisplay().bounds, top: o.isAlwaysOnTop(), seen: o.isVisible() } })
  assert.ok(b.top && b.seen); assert.equal(b.b.width, b.d.width); assert.ok(b.d.height - b.b.height <= 40)
  await over.getByRole('button', { name: 'Fountain pen' }).click(); await stroke(over, wave(200, 200, 300, 14))
  assert.equal(await items(), 1)
  assert.equal(await over.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgba(0, 0, 0, 0)')
})
test('Escape hands the pointer to the app underneath; the ink stays', async () => {
  await over.keyboard.press('Escape'); await pause(150)
  assert.equal(await over.evaluate(() => window.writer.mode), 'browse'); assert.equal(await items(), 1)
})
