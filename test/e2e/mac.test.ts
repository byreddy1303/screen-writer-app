// Runs the real Electron app. On Linux it needs a display (xvfb-run); on a Mac it just runs.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib'
import { _electron, type ElectronApplication, type Page } from 'playwright'
import { plan, toRead } from '../../src/core/convert.ts'
import { write } from '../unit/scribe.ts'
import { inner } from './apprig.ts'
import { deck } from './deck.ts'
import { HOME, OUT, pause, stroke, wave } from './helpers.ts'

let app: ElectronApplication, page: Page, over: Page, home: string
/** Anything the pages complained about, such as a picture the app's own rules turned away. */
const said: string[] = []
const items = () => over.evaluate(() => window.writer.doc.items.length)
const start = async () => {
  // KALAM_APP runs the same tests on a packaged copy instead of the working one.
  const packed = process.env.KALAM_APP
  app = await _electron.launch({ ...(packed && { executablePath: packed }), args: [...(packed ? [] : ['.']), `--user-data-dir=${home}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] })
  page = await app.firstWindow(); page.on('console', m => { if (m.type() === 'error') said.push(`${m.text()} ${m.location().url}`) }); page.on('pageerror', e => said.push(e.message)); await page.waitForSelector('body.ready')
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
  await page.keyboard.press('ControlOrMeta+n'); await pause(900)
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
// The first time an older macOS reads a picture, it takes a minute or so to get ready.
test('the Mac reads handwriting, and it becomes words', { timeout: 240000 }, async t => {
  const lines = write('hello world', { x: 0, y: 0, tall: 20 })
  if (process.platform === 'darwin') {
    // Asked directly first, to say which way it read.
    const ink = lines.map(l => ({ color: '#000000', pts: l.flatMap(([x, y]) => [x, y, 0.5]) }))
    const got = await app.evaluate(async ({ app: a }, ask) => JSON.parse(await process.mainModule!.require(`${a.getAppPath()}/dist/mac/reader.node`).read(ask)) as { lines: { text: string | null; others: string[]; picture: string | null }[]; by: string }, JSON.stringify({ lines: toRead(plan(ink), ink) }))
    t.diagnostic(`read from the ${got.by}: ${JSON.stringify(got.lines)}`); assert.match(got.lines[0].text ?? '', /hello world/i); assert.ok(Array.isArray(got.lines[0].others))
  // Elsewhere there is nothing to read with, so what is checked is that the question arrives and the answer comes back.
  } else await app.evaluate(({ ipcMain }, n) => { ipcMain.removeHandler('read'); ipcMain.handle('read', (_e, asked: number[][][]) => (asked.length === 1 && asked[0].length === n ? [{ text: 'hello world', others: [], picture: null }] : 'It was asked the wrong thing.')) }, lines.length)
  await page.keyboard.press('ControlOrMeta+n'); await pause(900)
  const f = await inner(page); await f.locator('#pen').click(); await pause(400)
  const b = (await f.locator('.tiptap > p').first().boundingBox())!, x = b.x + 20, y = b.y + 80
  for (const l of write('hello world', { x, y, tall: 20 })) await stroke(page, l, 1)
  await page.keyboard.press('s'); await stroke(page, [[x - 20, y - 60], [x + 330, y - 60], [x + 330, y + 40], [x - 20, y + 40], [x - 20, y - 56]]); await pause(300)
  await f.getByRole('button', { name: 'Convert', exact: true }).click(); await f.locator('.toast.on', { hasNotText: 'Reading' }).waitFor({ timeout: 180000 })
  const items = await f.evaluate('window.note.w.doc.items') as { type: string; text?: string }[]
  assert.equal(items.length, 1, (await f.locator('.toast.on').textContent())!); assert.match(items[0].text ?? '', /hello world/i); await page.screenshot({ path: `${OUT}/read.png` }); await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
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

test('the Go menu has every place, under the keys the side shows', async () => {
  const menu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(i => i.label === 'Go')!.submenu!.items.filter(i => i.type !== 'separator').map(i => [i.label, i.accelerator?.replace('CommandOrControl+', '')]))
  assert.deepEqual(menu.slice(0, 6), [['Library', '1'], ['Revise', '2'], ['Calendar', '3'], ['Journal', '4'], ['Tijori', '5'], ['Culture', '6']])
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(i => i.label === 'Go')!.submenu!.items.find(i => i.label === 'Culture')!.click()); await pause(900)
  assert.equal(await page.locator('.head h1').textContent(), 'Cultureసంస్కృతి')
})
test('the Telugu calendar prints in its own letters, twelve pages of it', async () => {
  await page.keyboard.press('ControlOrMeta+3'); await pause(900)
  await page.locator('#view').getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('menuitem', { name: /Make a 2027/ }).click()
  await page.locator('.tab.on', { hasText: 'Telugu calendar 2027' }).waitFor({ timeout: 40000 }); await pause(1200)
  const f = await inner(page); assert.equal(await f.locator('#total').textContent(), '/ 12')
  await f.getByRole('button', { name: 'Save a copy' }).click(); await f.getByRole('button', { name: /^PDF with your ink/ }).click()
  let name: string | undefined
  for (let i = 0; i < 60 && !name; i++) { await pause(250); name = (await readdir(join(home, 'downloads'))).find(x => x.startsWith('Telugu') && x.endsWith('.pdf')) }
  assert.ok(name, 'a PDF arrived'); await pause(500); const pdf = await readFile(join(home, 'downloads', name)); await writeFile(`${OUT}/calendar.pdf`, pdf)
  const fonts = (await PDFDocument.load(pdf)).context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFDict ? String(o.get(PDFName.of('FontName')) ?? '') : '')).filter(Boolean)
  assert.ok(fonts.some(x => /AnekTelugu/.test(x)), 'with the Telugu letters inside it'); assert.deepEqual(fonts.filter(x => !/Anek|Eczar/.test(x)), [], 'and nothing borrowed from the system')
})
test('typefaces that are on this computer can be used as well', async () => {
  await page.keyboard.press('ControlOrMeta+n'); await pause(900); const f = await inner(page)
  await f.locator('#title').fill('Typefaces'); await page.keyboard.press('Enter'); await page.keyboard.type('In another hand'); await page.keyboard.press(`Shift+${HOME}`)
  await f.getByRole('button', { name: 'Typeface', exact: true }).first().click(); await pause(200); await f.getByRole('button', { name: /More, from this Mac/ }).click(); await pause(1200)
  const all = f.locator('.faces [role=menuitemradio]'); assert.ok(await all.count() > 36, `${await all.count()} typefaces`)
  const name = (await all.last().innerText()).trim(); await all.last().click(); await pause(300)
  assert.ok((await f.evaluate(() => getComputedStyle([...document.querySelectorAll('.tiptap span')].find(s => s.textContent === 'In another hand')!).fontFamily)).includes(name)); await pause(900)
})
// A photograph that can't be fetched, because there is no line out, isn't one that was turned away.
test('nothing was turned away by the app’s own rules', () => { assert.deepEqual(said.filter(x => !/sneaked|script-src|404 \(Not Found\) \S*\/__(pic|poster)\//.test(x)), []) })

test('the overlay covers the display, floats above everything, and takes ink', async () => {
  const [w] = await Promise.all([app.waitForEvent('window'), page.getByRole('button', { name: 'Write on screen' }).click()]); over = w
  await over.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor(); await pause(900)
  const b = await app.evaluate(({ BrowserWindow, screen }) => { const o = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('overlay'))!; return { b: o.getBounds(), d: screen.getPrimaryDisplay().bounds, top: o.isAlwaysOnTop(), seen: o.isVisible() } })
  assert.ok(b.top && b.seen); assert.equal(b.b.width, b.d.width); assert.ok(b.d.height - b.b.height <= 40)
  await over.getByRole('button', { name: 'Fountain pen' }).click(); await stroke(over, wave(200, 200, 300, 14))
  assert.equal(await items(), 1)
  assert.equal(await over.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgba(0, 0, 0, 0)')
  // The tray wears the same cloth here as in the app.
  assert.match(await over.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--edge-s')), /^url\("data:image\/svg/)
  await over.screenshot({ path: `${OUT}/overlay.png` })
})
test('Escape hands the pointer to the app underneath; the ink stays', async () => {
  await over.keyboard.press('Escape'); await pause(150)
  assert.equal(await over.evaluate(() => window.writer.mode), 'browse'); assert.equal(await items(), 1)
})

/* ---------- the rough sheet ---------- */

const overlayNow = () => app.evaluate(({ BrowserWindow }) => { const o = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('overlay')); return { seen: !!o?.isVisible(), focused: !!o?.isFocused() } })
/** Choose something from the menu bar, or a shortcut's own line in it. */
const pickView = (label: string) => app.evaluate(({ Menu }, l) => Menu.getApplicationMenu()!.items.find(i => i.label === 'View')!.submenu!.items.find(i => i.label === l)!.click(), label)
const sheetIn = <T>(p: Page, what: string): Promise<T> => p.evaluate(`(() => { const s = window.__rough, l = s?.board?.doc.items ?? []; return ${what} })()`) as Promise<T>

test('the rough sheet stays when the pens are put away, and takes the screen away with it when it goes', async () => {
  await over.getByRole('button', { name: 'Fountain pen' }).click(); await pause(150); assert.equal(await over.evaluate(() => window.writer.mode), 'draw')
  await over.keyboard.press('r'); await over.locator('.pad').waitFor({ timeout: 6000 }); await pause(300)
  const b = (await over.locator('.pad .board').boundingBox())!, n = await items()
  await stroke(over, wave(b.x + 40, b.y + 60, 140, 9)); assert.equal(await sheetIn(over, 'l.length'), 1); assert.equal(await items(), n, 'nothing on the screen itself')
  await over.screenshot({ path: `${OUT}/rough-overlay.png` })
  // Put the pens away, as their own cross does.
  await over.evaluate(() => (window as unknown as { mac: { close(): void } }).mac.close()); await pause(400)
  assert.equal((await overlayNow()).seen, true); assert.equal(await over.locator('.pad').isVisible(), true)
  assert.equal(await over.getByRole('toolbar', { name: 'Screen Writer tools' }).isVisible(), false); assert.equal(await over.evaluate(() => window.writer.mode), 'browse')
  await stroke(over, wave(b.x + 40, b.y + 110, 140, 9)); assert.equal(await sheetIn(over, 'l.length'), 2)
  await over.locator('.pad [aria-label="Put it away"]').click(); await pause(400); assert.equal((await overlayNow()).seen, false, 'and nothing is left over the other apps')
})
test('over other apps by itself, it lets everything else through', async () => {
  const solid: boolean[] = []
  await app.evaluate(({ ipcMain }) => { const g = globalThis as unknown as { solid: boolean[] }; g.solid = []; ipcMain.on('solid', (_e, s: boolean) => g.solid.push(s)) })
  await pickView('Rough Sheet over Other Apps'); await over.locator('.pad').waitFor(); await pause(300); assert.equal((await overlayNow()).seen, true)
  assert.equal(await over.getByRole('toolbar', { name: 'Screen Writer tools' }).isVisible(), false); assert.equal(await sheetIn(over, 'l.length'), 2, 'with what was on it')
  const b = (await over.locator('.pad .board').boundingBox())!
  await over.mouse.move(60, 200); await pause(60); await over.mouse.move(b.x + 50, b.y + 50); await pause(60); await over.mouse.move(60, 210); await pause(120)
  solid.push(...(await app.evaluate(() => (globalThis as unknown as { solid: boolean[] }).solid)))
  assert.deepEqual(solid.slice(-2), [true, false], 'presses are ours on the sheet, and the app’s beside it')
  // The pens can join it, and leave it again. The same line in the menu puts it away.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('app.html'))!.webContents.executeJavaScript('kalam.overlay()')); await over.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor(); await pause(300)
  assert.equal(await over.locator('.pad').isVisible(), true); await over.evaluate(() => (window as unknown as { mac: { close(): void } }).mac.close()); await pause(300)
  await pickView('Rough Sheet over Other Apps'); await pause(300); assert.equal((await overlayNow()).seen, false)
})
test('in the window it comes from the menu too, and takes in a figure from what is open', async () => {
  await pickView('Rough Sheet'); await page.locator('.pad').waitFor({ timeout: 6000 }); await pause(500)
  assert.equal(await sheetIn(page, 'l.length'), 2, 'the same sheets as over the other apps')
  await page.locator('.pad [aria-label="Copy a figure from the page"]').click(); await pause(200)
  await page.mouse.move(300, 200); await page.mouse.down(); await page.mouse.move(420, 300, { steps: 4 }); await page.mouse.up(); await pause(900)
  assert.deepEqual(await sheetIn(page, 'l.slice(-1).map(i => [i.type, Math.round(i.w), Math.round(i.h)])'), [['image', 120, 100]])
  await page.screenshot({ path: `${OUT}/rough-window.png` })
  await pickView('Rough Sheet'); await pause(300); assert.equal(await page.locator('.pad').isVisible(), false)
})
