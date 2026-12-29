// The course player this was made for: lessons at one address, each in a frame, a page box inside a form,
// a layer over the slide, a frame that scrolls a little, and a full-screen button of its own.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { Page } from 'playwright'
import { OUT, pause, probe, rig, saved, stroke, toggle, tool, wave, type Rig } from './helpers.ts'

type Box = { x: number; y: number; w: number; h: number }
type It = { slide?: number; anchor?: { path: string; h?: number } }
let r: Rig, page: Page
const boxes = () => probe<Box[]>(r, page, 'boxes'), items = () => probe<It[]>(r, page, 'items')
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} vs ${b}`)
const viewer = () => page.frameLocator('iframe')
const canvas = async () => (await viewer().locator('#pdfCanvas').boundingBox())!
const place = async () => { const c = await canvas(), [b] = await boxes(); return { x: b.x - c.x, y: b.y - c.y, w: b.w / c.width } }
const lesson = async (name: string) => { await page.locator('.courseSubItem', { hasText: name }).evaluate(e => (e as HTMLElement).click()); await pause(1900) }
const button = (name: string) => page.getByRole('button', { name, exact: true })

const deck = async (name: string) => {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.TimesRoman)
  for (let i = 1; i <= 6; i++) {
    const p = d.addPage([960, 540]), ink = i === 4 ? rgb(0, 0, 0) : rgb(1, 1, 1)
    p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: i === 4 ? rgb(1, 1, 1) : rgb(0, 0, 0) })
    p.drawRectangle({ x: 0, y: 490, width: 960, height: 50, color: rgb(0.54, 0.16, 0.23) })
    p.drawText(`Deck ${name}, slide ${i}`, { x: 60, y: 400, size: 28, font: f, color: ink })
    p.drawText(i === 5 ? 'Excitation table of the JK flip-flop.' : 'A NAND gate alone can build every other gate.', { x: 60, y: 340, size: 20, font: f, color: ink })
  }
  return d.save()
}

before(async () => {
  r = await rig({
    height: 860, files: { 'aaa111.pdf': await deck('aaa111'), 'bbb222.pdf': await deck('bbb222') },
    routes: p => p === '/s/courses/62d3/take' ? { file: 'course.html' }
      : /\/pdfs\/\w+\/get$/.test(p) ? { file: 'viewer.html' } : /\/videos\//.test(p) ? { file: 'lecture.html' }
      // The real link hands over to a file server elsewhere, which an ordinary page can't follow.
      : /\/pdfs\/(\w+)\/download$/.test(p) ? { go: `http://localhost:PORT/${p.split('/').at(-2)}.pdf` } : undefined,
  })
  page = await r.ctx.newPage()
  await page.goto(r.base + 's/courses/62d3/take'); await toggle(r, page); await pause(1600)
})
after(() => r.close())

test('slides are found through the form, and ink sticks to the slide under its layer', async () => {
  await page.getByText('Found 6 slides').waitFor()
  assert.equal(await page.locator('.count').textContent(), '1 / 6')
  await tool(page, 'Fountain pen'); await page.getByRole('button', { name: /Colour 6/ }).click()
  await stroke(page, wave(760, 330, 260, 16))
  const [i] = await items()
  assert.equal(i.slide, 1); assert.match(i.anchor!.path, / >>> #pdfCanvas$/); assert.ok(i.anchor!.h)
})

test('ink moves with the slide when the inner page scrolls, and never spills over the page’s own header', async () => {
  const was = await place()
  await page.setViewportSize({ width: 1440, height: 560 }); await pause(500)
  await page.mouse.move(800, 400); await page.mouse.wheel(0, 120); await pause(400)
  assert.ok(await viewer().locator('body').evaluate(() => scrollY) > 50)
  let now = await place(); near(now.x, was.x, 1, 'x'); near(now.y, was.y, 1, 'y')
  await page.setViewportSize({ width: 1440, height: 860 }); await pause(500)
  now = await place(); near(now.y, was.y, 1, 'y after')
})

test('the tray and the arrow keys turn slides without putting the pen down', async () => {
  await button('Next slide').click(); await pause(500)
  assert.equal(await page.locator('.count').textContent(), '2 / 6'); assert.equal((await boxes()).length, 0)
  assert.equal(await probe(r, page, 'mode'), 'draw')
  await page.keyboard.press('ArrowRight'); await pause(500)
  assert.equal(await page.locator('.count').textContent(), '3 / 6')
  await stroke(page, wave(760, 420, 200, 12))
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await pause(600)
  assert.equal(await page.locator('.count').textContent(), '1 / 6'); assert.equal((await boxes()).length, 1)
})

test('keys still work after clicking inside the frame', async () => {
  await page.keyboard.press('Escape')
  await viewer().locator('body').click({ position: { x: 300, y: 560 } })
  await button('Fountain pen').click()
  await stroke(page, wave(760, 460, 200, 10)); assert.equal((await boxes()).length, 2)
  await page.keyboard.press('ControlOrMeta+z'); assert.equal((await boxes()).length, 1)
})

test('another lecture at the same address has its own ink', async () => {
  await lesson('Lecture 5')
  assert.equal((await boxes()).length, 0); assert.equal(await page.locator('.count').textContent(), '1 / 6')
  await stroke(page, wave(760, 330, 120, 10))
  await lesson('Lecture 6A')
  assert.equal((await boxes()).length, 0); assert.equal(await page.locator('.count').isVisible(), false)
  await stroke(page, wave(760, 330, 120, 10)); await stroke(page, wave(760, 360, 120, 10))
  // Straight to another lecture, before the ink has had time to be saved.
  await lesson('Lecture 4'); assert.equal((await boxes()).length, 1); near((await boxes())[0].w, 260, 25, 'the first lecture’s stroke')
  const names = await r.sw.evaluate(async () => Object.entries(await chrome.storage.local.get(null)).filter(([k]) => k.startsWith('meta:')).map(([k, m]) => k.split('/').at(-2) + ' ' + (m as { title: string }).title).sort())
  assert.deepEqual(names, ['aaa111 Annotated Notes - Lecture 4 - Flipflop Conversion', 'bbb222 Annotated Notes - Lecture 5 - Special Inputs', 'ccc333 Lecture 6A - Counters'])
  await lesson('Lecture 5'); assert.equal((await boxes()).length, 1); near((await boxes())[0].w, 120, 25, 'the second lecture’s stroke')
  await lesson('Lecture 6A'); assert.equal((await boxes()).length, 2)
  await lesson('Lecture 4')
})

test('pens stay in reach in the viewer’s own full screen', async () => {
  const was = await place()
  await page.keyboard.press('Escape')
  await viewer().locator('#fullScreen').click(); await pause(900)
  assert.equal(await page.evaluate(() => document.fullscreenElement?.localName), 'iframe')
  // The pens have moved inside the frame, the only place that can be clicked now.
  const inside = page.frameLocator('iframe')
  assert.equal(await inside.getByRole('toolbar', { name: 'Screen Writer tools' }).isVisible(), true)
  let now = await place(); near(now.x, was.x, 1, 'x'); near(now.y, was.y, 1, 'y')
  await inside.getByRole('button', { name: 'Highlighter', exact: true }).click()
  const c = await canvas()
  await stroke(page, [[c.x + 58, c.y + 188], [c.x + 330, c.y + 188]], 20)
  await page.screenshot({ path: `${OUT}/c_full.png` })
  assert.equal((await boxes()).length, 2)
  await page.keyboard.press('ArrowRight'); await pause(500); assert.equal((await boxes()).length, 0, 'keys work here too')
  await page.keyboard.press('ArrowLeft'); await pause(500)
  await page.keyboard.press('ControlOrMeta+z'); assert.equal((await boxes()).length, 1)
  await page.keyboard.press('Escape'); await page.evaluate(() => document.exitFullscreen()); await pause(700)
  now = await place(); near(now.x, was.x, 1, 'x after'); near(now.y, was.y, 1, 'y after')
  await button('Fountain pen').click()
})

test('dark ink on a dark slide offers white', async () => {
  await page.getByRole('button', { name: /Colour 1/ }).click()
  await stroke(page, wave(760, 460, 200, 10))
  await page.locator('.toast button', { hasText: 'Use white' }).click()
  assert.equal((await probe<{ color: string }[]>(r, page, 'items')).at(-1)!.color, '#ffffff')
  await page.keyboard.press('ControlOrMeta+z'); await page.keyboard.press('ControlOrMeta+z')
})

test('the small tray keeps the essentials', async () => {
  await page.keyboard.press('m'); await pause(150)
  const b = (await page.getByRole('toolbar', { name: 'Screen Writer tools' }).boundingBox())!
  assert.ok(b.width < 470, `narrow: ${b.width}`)
  for (const n of ['Fountain pen', 'Highlighter', 'Eraser', 'Next slide']) assert.equal(await button(n).isVisible(), true, n)
  await button('Fountain pen').click(); await pause(100)
  await page.screenshot({ path: `${OUT}/c_small.png` })
  await page.keyboard.press('Escape'); await button('Full tray').click(); await pause(150)
  assert.ok((await page.getByRole('toolbar', { name: 'Screen Writer tools' }).boundingBox())!.width > 900)
})

test('the tray fades while writing beneath it, and shrinks where it would not fit', async () => {
  const bar = page.getByRole('toolbar', { name: 'Screen Writer tools' }), b = (await bar.boundingBox())!
  await page.mouse.move(b.x + 300, b.y - 120); await page.mouse.down(); await page.mouse.move(b.x + 320, b.y + 20, { steps: 8 }); await pause(250)
  assert.ok(+(await bar.evaluate(e => getComputedStyle(e).opacity)) < 0.2, 'faded')
  await page.mouse.up(); await pause(250); assert.equal(await bar.evaluate(e => getComputedStyle(e).opacity), '1')
  await page.keyboard.press('ControlOrMeta+z')
  const g = (await page.locator('.grip').boundingBox())!
  await page.mouse.move(g.x + 5, g.y + 6); await page.mouse.down(); await page.mouse.move(1436, 400, { steps: 5 }); await page.mouse.up()
  await page.setViewportSize({ width: 1440, height: 600 }); await pause(300)
  const tall = (await bar.boundingBox())!; assert.ok(tall.y >= 0 && tall.y + tall.height <= 600 && tall.height < 420, `fits: ${tall.height}`)
  await page.setViewportSize({ width: 1440, height: 860 }); await pause(300)
  assert.ok((await bar.boundingBox())!.height > 600, 'whole again')
  const h = (await page.locator('.grip').boundingBox())!
  await page.mouse.move(h.x + 10, h.y + 5); await page.mouse.down(); await page.mouse.move(720, 856, { steps: 5 }); await page.mouse.up(); await pause(200)
})

test('everything is where it was after a reload', async () => {
  await pause(500); await page.reload(); await pause(2600)
  assert.equal((await boxes()).length, 1)
  await page.screenshot({ path: `${OUT}/c_site.png` })
})

test('ink from the first version is given to the slide on show', async () => {
  const url = r.base + 's/courses/62d3/take'
  await r.sw.evaluate(async u => {
    const pts = Array.from({ length: 20 }, (_, i) => [700 + i * 8, 500, 0.5]).flat()
    const items = [{ id: 'old-1', z: 1, layer: 'page', color: '#ffffff', type: 'stroke', pen: 'fountain', size: 5, alpha: 1, pts, sim: true, smooth: 0.45, anchor: { path: 'body>section:nth-of-type(1)>iframe:nth-of-type(1)', sig: '', x: 360, y: 80 } }]
    await chrome.storage.local.set({ [`ink:${u}`]: { v: 1, title: 'Course', updated: 1, items, stamp: 'old' }, [`meta:${u}`]: { id: u, kind: 'web', title: 'Course', count: 1, updated: 1 } })
  }, url)
  await page.reload(); await pause(2600)
  const old = (await items() as (It & { id: string })[]).find(i => i.id === 'old-1')!
  assert.equal(old.slide, 1); assert.match(old.anchor!.path, /#pdfCanvas$/)
  const b = (await boxes()).at(-1)!; near(b.x, 695, 2, 'x'); near(b.y, 495, 2, 'y')
  await pause(500)
  assert.equal(await r.sw.evaluate(async u => Object.keys(await chrome.storage.local.get([`ink:${u}`])).length, url), 0, 'no longer filed under the whole course')
  await page.keyboard.press('e'); await page.mouse.move(760, 480); await page.mouse.down(); await page.mouse.move(760, 520, { steps: 4 }); await page.mouse.up(); await page.keyboard.press('p')
  assert.equal((await boxes()).length, 1)
})

let reader: Page
test('one click opens the lecture as a PDF, named and with its ink', async () => {
  const opening = r.ctx.waitForEvent('page')
  await button('Save a copy').click(); await page.getByRole('button', { name: /^Open as a PDF to edit/ }).click()
  reader = await opening; await reader.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor()
  await reader.getByText('Added your ink from 2 slides on the website.').waitFor()
  assert.equal(await reader.inputValue('#title'), 'Annotated Notes - Lecture 4 - Flipflop Conversion')
  // Erase it here, open again: it must not come back.
  await reader.keyboard.press('e'); const s = (await reader.locator('.sheet.now').boundingBox())!
  await stroke(reader, [[s.x + s.width * 0.3, s.y + 40], [s.x + s.width * 0.6, s.y + s.height - 60], [s.x + s.width * 0.75, s.y + 60], [s.x + s.width * 0.45, s.y + s.height - 90]], 40)
  await reader.keyboard.press('p')
})

test('find shows only the slides with those words', async () => {
  await reader.keyboard.press('ControlOrMeta+f'); await reader.keyboard.type('jk flip'); await pause(700)
  assert.equal(await reader.locator('#panel li:visible').count(), 1)
  await reader.keyboard.press('Enter'); await pause(500)
  assert.equal(await reader.inputValue('#page'), '5')
  await reader.screenshot({ path: `${OUT}/c_find.png` })
  await reader.keyboard.press('Escape'); assert.equal(await reader.locator('#panel li:visible').count(), 6)
  const s = (await reader.locator('.sheet.now').boundingBox())!
  await reader.getByRole('button', { name: 'Fountain pen' }).click()
  await stroke(reader, wave(s.x + 400, s.y + 300, 200, 14)); await pause(700)
})

test('written slides from several lectures combine into one PDF', async () => {
  await page.bringToFront(); await lesson('Lecture 5')
  const opening = r.ctx.waitForEvent('page')
  await button('Save a copy').click(); await page.getByRole('button', { name: /^Open as a PDF to edit/ }).click()
  const two = await opening; await two.getByText('Added your ink from 1 slide on the website.').waitFor(); await pause(700)
  const home = await r.ctx.newPage(); await home.setViewportSize({ width: 1280, height: 860 }); await home.goto(`chrome-extension://${r.id}/home.html`)
  await home.locator('#list li').first().waitFor()
  const text = (await home.locator('#list').textContent())!
  for (const t of ['Lecture 4 - Flipflop Conversion', 'Lecture 5 - Special Inputs', 'Lecture 6A - Counters']) assert.ok(text.includes(t), t)
  await home.locator('#kinds [data-kind=pdf]').click()
  await home.getByRole('checkbox', { name: /Lecture 4/ }).check(); await home.getByRole('checkbox', { name: /Lecture 5/ }).check()
  await home.screenshot({ path: `${OUT}/c_home.png` })
  const wait = home.waitForEvent('download')
  await home.getByRole('button', { name: 'Combine written pages into one PDF' }).click()
  const out = await readFile((await (await wait).path())!); await writeFile(`${OUT}/c_notes.pdf`, out)
  const n = (await PDFDocument.load(out)).getPageCount()
  // A title page for each lecture, and only the slides with ink.
  assert.ok(n >= 5 && n <= 6, `${n} pages`)
  await home.close(); await two.close()
})

const menu = async (name: RegExp | string) => { await button('Save a copy').click(); await page.getByRole('button', { name }).click() }
const count = async (f: Buffer) => (await PDFDocument.load(f)).getPageCount()

test('slides left out on the website are missing from the download', async () => {
  await page.bringToFront(); await pause(300)
  await page.keyboard.press('ArrowRight'); await pause(450); await page.keyboard.press('x')
  await page.getByText('Slide 2 will be left out of your PDF.').waitFor()
  assert.match((await page.locator('.count').getAttribute('class'))!, /skipped/)
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowRight'); await pause(400) }
  assert.equal(await page.locator('.count').textContent(), '6 / 6')
  await button('Leave this slide out of my PDF').click()
  await stroke(page, wave(760, 330, 120, 10)) // ink on a slide that is left out must not bring it back
  await pause(400); await page.reload(); await pause(2700); await lesson('Lecture 5')
  await button('Save a copy').click(); await page.getByText('Without the 2 slides you left out, of 6').waitFor(); await page.screenshot({ path: `${OUT}/c_menu.png` }); await page.keyboard.press('Escape')

  await menu(/^Download PDF with my ink/)
  const kept = await saved(r, 'PDF'); await writeFile(`${OUT}/c_kept.pdf`, kept); assert.equal(await count(kept), 4)
  await page.getByText('Saved 4 slides in Downloads.').waitFor()
  await menu(/^Download only slides I wrote on/)
  assert.equal(await count(await saved(r, 'PDF')), 1)
})

test('changing your mind on the website puts a slide back', async () => {
  for (let i = 0; i < 5; i++) { await page.keyboard.press('ArrowRight'); await pause(400) }
  await button('Put this slide back in my PDF').click(); await pause(300)
  await menu(/^Download PDF with my ink/)
  assert.equal(await count(await saved(r, 'PDF')), 5)
})

test('after downloading, slides can still be removed, put back, and saved again', async () => {
  const opening = r.ctx.waitForEvent('page')
  await menu(/^Open as a PDF to edit/)
  const p = await opening; await p.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor(); await pause(600)
  assert.equal(await p.textContent('#total'), '/ 5')
  await p.keyboard.press('ArrowRight'); await pause(400); await p.keyboard.press('x'); await pause(150); await p.keyboard.press('x'); await pause(300)
  assert.equal(await p.textContent('#total'), '/ 4')
  const get = async (name: RegExp) => {
    const wait = p.waitForEvent('download')
    await p.getByRole('button', { name: 'Save a copy' }).click(); await p.getByRole('button', { name }).click()
    return readFile((await (await wait).path())!)
  }
  assert.equal(await count(await get(/^PDF with your ink/)), 4)
  const paper = await get(/^Handout to print/); await writeFile(`${OUT}/c_handout.pdf`, paper)
  assert.equal(await count(paper), 2, 'three to a sheet')
  await p.getByRole('button', { name: 'Pages', exact: true }).click(); await p.getByRole('button', { name: 'Put back 2 removed' }).click(); await pause(400)
  assert.equal(await p.textContent('#total'), '/ 6')
  await pause(500); await p.reload(); await p.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor(); await pause(400)
  assert.equal(await p.textContent('#total'), '/ 6', 'a slide put back here stays back')
  await p.close()
})
