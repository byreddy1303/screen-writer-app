import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib'
import type { Page } from 'playwright'
import { app, inner } from './apprig.ts'
import { OUT, pause, probe, rig, saved, stroke, toggle, tool, wave, type Rig } from './helpers.ts'

let r: Rig, page: Page
const lecture = async () => {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.TimesRoman)
  for (let i = 1; i <= 3; i++) {
    const p = d.addPage([595, 842])
    p.drawText(`Lecture ${i}: Scheduling`, { x: 60, y: 760, size: 26, font: f })
    for (let l = 0; l < 14; l++) p.drawText('Shortest job first minimises the average waiting time when all jobs arrive together.', { x: 60, y: 710 - l * 24, size: 12, font: f })
  }
  d.getPage(1).setRotation(degrees(90))
  return d.save()
}

const size = (png: Buffer) => ({ w: png.readUInt32BE(16), h: png.readUInt32BE(20) })
async function save(p: Page, name: RegExp) {
  await p.getByRole('button', { name: 'Save a copy' }).click()
  await p.getByRole('button', { name }).click()
}

before(async () => {
  r = await rig({ files: { 'lecture.pdf': await lecture() }, dpr: 2 })
  page = await r.ctx.newPage()
  await page.goto(r.base + 'article.html'); await toggle(r, page)
  const b = (await page.locator('#p1').boundingBox())!
  await tool(page, 'Highlighter'); await stroke(page, [[b.x, b.y + 46], [b.x + 400, b.y + 46]], 20)
  await tool(page, 'Pencil'); await stroke(page, wave(b.x + 730, b.y + 40, 150, 20))
  await page.mouse.wheel(0, 2600); await pause(400)
  const c = (await page.locator('#p25').boundingBox())!
  await tool(page, 'Fountain pen'); await stroke(page, wave(c.x, c.y + 24, 300, 2))
})
after(() => r.close())

test('picture of this screen', async () => {
  await save(page, /Picture of this screen/)
  const f = await saved(r, '.png'); await writeFile(`${OUT}/view.png`, f)
  assert.deepEqual(size(f), { w: 2880, h: 1640 })
})

test('picture of the whole page', async () => {
  const y = await page.evaluate(() => scrollY), h = await page.evaluate(() => document.documentElement.scrollHeight)
  await save(page, /Picture of the whole page/)
  const f = await saved(r, '.png'); await writeFile(`${OUT}/page.png`, f)
  assert.deepEqual(size(f), { w: 2880, h: h * 2 })
  await pause(300)
  assert.equal(await page.evaluate(() => scrollY), y, 'left where it was')
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('nav')!).position), 'sticky', 'page put back')
})

test('PDF of the whole page', async () => {
  await save(page, /PDF of the whole page/)
  const f = await saved(r, '.pdf'); await writeFile(`${OUT}/page.pdf`, f)
  const d = await PDFDocument.load(f)
  assert.ok(d.getPageCount() >= 3); assert.equal(d.getTitle(), 'Balanced search trees')
})

test('HTML of the whole page, with ink that switches off', async () => {
  await save(page, /HTML of the whole page/)
  const f = await saved(r, '.html'); await writeFile(`${OUT}/page.html`, f)
  const p = await r.ctx.newPage()
  await p.setContent(f.toString())
  assert.equal(await p.locator('.ink').first().isVisible(), true)
  await p.getByRole('button', { name: 'Hide ink' }).click()
  assert.equal(await p.locator('.ink').first().isVisible(), false)
  await p.close()
})

test('editable copy can be brought back', async () => {
  await page.bringToFront()
  await save(page, /Editable copy/)
  const f = await saved(r, '.json'); await writeFile(`${OUT}/ink.json`, f)
  await page.getByRole('button', { name: 'More' }).click(); await page.getByRole('button', { name: 'Clear this page' }).click(); await pause(700)
  const home = await r.ctx.newPage()
  await home.goto(`chrome-extension://${r.id}/home.html`)
  await home.setInputFiles('#backup', { name: 'x.ink.json', mimeType: 'application/json', buffer: f })
  await home.getByText('Brought in 1 page of ink.').waitFor()
  assert.match((await home.locator('#list').textContent())!, /Balanced search trees/)
  await home.screenshot({ path: `${OUT}/home.png` })
  await home.close(); await page.bringToFront(); await pause(400)
  assert.equal((await probe<unknown[]>(r, page, 'items')).length, 3)
})

test('a PDF opens in the reader; ink scales with zoom and is saved as part of the PDF', async () => {
  const p = await r.ctx.newPage()
  await p.goto(`chrome-extension://${r.id}/sheet.html?src=${encodeURIComponent(r.base + 'lecture.pdf')}`)
  await p.locator('[data-sheet="1"] canvas').first().waitFor(); await p.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor(); await pause(500)
  const at = async (n: number) => (await p.locator(`[data-sheet="${n}"]`).boundingBox())!
  const a = await at(1), k = a.width / 595
  await tool(p, 'Highlighter'); await stroke(p, [[a.x + 60 * k, a.y + (842 - 714) * k], [a.x + 300 * k, a.y + (842 - 714) * k]], 20)
  await tool(p, 'Fountain pen'); await stroke(p, wave(a.x + 60 * k, a.y + 92 * k, 230 * k, 2))
  await tool(p, 'Chalk'); await stroke(p, wave(a.x + 330 * k, a.y + 70 * k, 150, 14))
  await p.screenshot({ path: `${OUT}/reader.png` })
  await p.getByRole('button', { name: 'Smaller', exact: true }).click(); await pause(500)
  await p.screenshot({ path: `${OUT}/reader-small.png` })
  await p.evaluate(() => { const r = document.querySelector('[data-sheet="2"]')!.getBoundingClientRect(); scrollBy(0, r.top - 80) }); await pause(500)
  const b = await at(2)
  await tool(p, 'Fountain pen'); await stroke(p, wave(b.x + 60, b.y + 150, 200, 8))
  await p.screenshot({ path: `${OUT}/reader-turned.png` })
  const wait = p.waitForEvent('download')
  await save(p, /PDF with your ink/)
  const out = await readFile((await (await wait).path())!)
  await writeFile(`${OUT}/lecture-ink.pdf`, out)
  assert.equal((await PDFDocument.load(out)).getPageCount(), 3)
  await pause(600); await p.reload(); await p.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor()
  await p.locator('[data-sheet="1"] canvas').first().waitFor(); await pause(800)
  await p.screenshot({ path: `${OUT}/reader-again.png` })
  await p.close()
})

test('a notebook grows a page when the last one is written on', async () => {
  const p = await r.ctx.newPage()
  await p.goto(`chrome-extension://${r.id}/sheet.html?new=ruled`)
  await p.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor(); await pause(600)
  assert.equal(await p.locator('.sheet').count(), 1)
  const a = (await p.locator('.sheet').boundingBox())!
  await tool(p, 'Calligraphy pen'); await stroke(p, wave(a.x + 150, a.y + 130, 400, 22), 5)
  await tool(p, 'Pencil'); await stroke(p, wave(a.x + 150, a.y + 230, 400, 22), 5)
  assert.equal(await p.locator('.sheet').count(), 2)
  await p.screenshot({ path: `${OUT}/notebook.png` })
  await p.selectOption('#paper', 'black'); await pause(400)
  await tool(p, 'Chalk'); await p.getByRole('button', { name: /Colour 6/ }).click(); await stroke(p, wave(a.x + 150, a.y + 340, 400, 22), 5)
  await tool(p, 'Highlighter'); await stroke(p, [[a.x + 150, a.y + 420], [a.x + 550, a.y + 420]], 20)
  await p.screenshot({ path: `${OUT}/board.png` })
  const wait = p.waitForEvent('download')
  await save(p, /PDF with your ink/)
  const out = await readFile((await (await wait).path())!); await writeFile(`${OUT}/book.pdf`, out)
  assert.equal((await PDFDocument.load(out)).getPageCount(), 1)
  await pause(600); await p.reload(); await p.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor(); await pause(500)
  assert.equal(await p.locator('.sheet').count(), 2, 'remembers its pages')
  await p.close()
})

test('a full copy saved in Chrome opens in the Mac app, PDFs and ink and all', async () => {
  const home = await r.ctx.newPage(); await home.goto(`chrome-extension://${r.id}/home.html`); await home.locator('#list li').first().waitFor()
  const [d] = await Promise.all([home.waitForEvent('download'), home.getByRole('button', { name: 'Save a full copy' }).click()])
  assert.match(d.suggestedFilename(), /\.kalam$/); const copy = await readFile((await d.path())!); await home.close()
  const a = await app(), p = a.page
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: /^Open a PDF/ }).click()])
  await c.setFiles({ name: 'Screen Writer.kalam', mimeType: 'application/zip', buffer: copy }); await p.locator('.card').first().waitFor(); await pause(600)
  // The PDF and the notebook come over. The web page's ink stays with Chrome, where it can be seen.
  assert.deepEqual((await p.locator('.card strong').allTextContents()).map(t => t.replace(/,.*/, '')).sort(), ['Notes', 'lecture'])
  await p.locator('.card', { hasText: 'lecture' }).locator('.open').click(); await pause(1800)
  const f = await inner(p); assert.equal(await f.locator('#total').textContent(), '/ 3')
  assert.ok(await f.evaluate(() => { const c = [...document.querySelectorAll<HTMLElement>('[data-screen-writer=ink]')]; return c.length > 0 }), 'with its ink')
  assert.deepEqual(a.errors, []); await a.close()
})
