// Runs the real Electron app. On Linux it needs a display (xvfb-run); on a Mac it just runs.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, type ElectronApplication, type Page } from 'playwright'
import { OUT, pause, stroke, wave } from './helpers.ts'

let app: ElectronApplication, page: Page
const items = () => page.evaluate(() => window.writer.doc.items.length)
const mode = () => page.evaluate(() => window.writer.mode)

before(async () => {
  await mkdir(OUT, { recursive: true })
  app = await _electron.launch({ args: ['.', `--user-data-dir=${await mkdtemp(join(tmpdir(), 'sw-mac-'))}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] })
  page = await app.firstWindow()
  await page.getByRole('toolbar').waitFor(); await pause(800)
})
after(() => app.close())

test('the overlay covers the display, floats above everything, and takes ink', async () => {
  const w = await app.evaluate(({ BrowserWindow, screen }) => {
    const [o] = BrowserWindow.getAllWindows()
    return { b: o.getBounds(), d: screen.getPrimaryDisplay().bounds, top: o.isAlwaysOnTop(), seen: o.isVisible() }
  })
  assert.ok(w.top && w.seen)
  assert.equal(w.b.width, w.d.width)
  assert.ok(w.d.height - w.b.height <= 40, `covers the height: ${w.b.height} of ${w.d.height}`)
  await page.getByRole('button', { name: 'Fountain pen' }).click()
  await stroke(page, wave(200, 200, 300, 14))
  assert.equal(await items(), 1)
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgba(0, 0, 0, 0)')
})

test('Escape hands the pointer to the app underneath; the ink stays', async () => {
  await page.keyboard.press('Escape'); await pause(150)
  assert.equal(await mode(), 'browse'); assert.equal(await items(), 1)
  await page.getByRole('button', { name: 'Ballpoint' }).click(); assert.equal(await mode(), 'draw')
})

test('boards', async () => {
  await page.getByRole('button', { name: 'More' }).click(); await page.getByRole('button', { name: 'Blackboard' }).click()
  assert.equal(await page.evaluate(() => document.body.className), 'black')
  await stroke(page, wave(200, 300, 300, 14)); await page.screenshot({ path: `${OUT}/mac-board.png` })
  await page.getByRole('button', { name: 'More' }).click(); await page.getByRole('button', { name: 'Write on the screen' }).click()
  assert.equal(await page.evaluate(() => document.body.className), '')
})

test('notebooks open in their own window and keep their ink', async () => {
  await page.getByRole('button', { name: 'More' }).click()
  const opening = app.waitForEvent('window')
  await page.getByRole('button', { name: 'Notebooks and PDFs' }).click()
  const home = await opening
  await home.getByRole('button', { name: 'Ruled' }).click()
  await home.getByRole('toolbar').waitFor(); await pause(700)
  const b = (await home.locator('.sheet').boundingBox())!
  await stroke(home, wave(b.x + 150, b.y + 130, 300, 14)); await pause(700)
  await home.reload(); await home.getByRole('toolbar').waitFor(); await pause(800)
  assert.equal(await home.locator('.sheet').count(), 2)
  await home.screenshot({ path: `${OUT}/mac-notebook.png` })
  await home.getByRole('link', { name: 'Library' }).click()
  await home.locator('#list li').waitFor()
  await home.screenshot({ path: `${OUT}/mac-home.png` })
})
