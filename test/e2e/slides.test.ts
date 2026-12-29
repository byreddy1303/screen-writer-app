import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { Page } from 'playwright'
import { OUT, pause, probe, rig, stroke, toggle, tool, wave, type Rig } from './helpers.ts'

type Box = { x: number; y: number; w: number; h: number }
type It = { slide?: number; glow?: boolean; anchor?: { path: string; w?: number } }
let r: Rig, page: Page
const boxes = (p = page) => probe<Box[]>(r, p, 'boxes')
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} vs ${b}`)
const press = async (name: string, p = page) => {
  await p.evaluate(n => [...document.querySelectorAll('button')].find(b => b.textContent === n)!.click(), name); await pause(550)
}
/** Where ink sits on the slide, as a share of the slide's size. */
const onSlide = async () => {
  const c = (await page.locator('#c').boundingBox())!, [b] = await boxes()
  return { x: (b.x - c.x) / c.width, y: (b.y - c.y) / c.height, w: b.w / c.width }
}
const deck = async () => {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.TimesRoman)
  for (let i = 1; i <= 6; i++) {
    const p = d.addPage([960, 540]), white = i === 4
    p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: white ? rgb(1, 1, 1) : rgb(0, 0, 0) })
    p.drawRectangle({ x: 0, y: 490, width: 960, height: 50, color: rgb(0.54, 0.16, 0.23) })
    p.drawText(`Digital Logic, slide ${i}`, { x: 60, y: 400, size: 28, font: f, color: white ? rgb(0, 0, 0) : rgb(1, 1, 1) })
    for (let l = 0; l < 8; l++) p.drawText('A NAND gate alone can build every other gate.', { x: 60, y: 340 - l * 36, size: 20, font: f, color: white ? rgb(0, 0, 0) : rgb(1, 1, 1) })
  }
  return d.save()
}

before(async () => {
  r = await rig({ files: { 'deck.pdf': await deck() }, dpr: 2, height: 860 })
  page = await r.ctx.newPage(); await page.goto(r.base + 'slides.html'); await toggle(r, page); await pause(500)
})
after(() => r.close())

test('each slide keeps its own ink though the address never changes', async () => {
  await page.getByText('Found 6 slides').waitFor()
  await tool(page, 'Brush'); await page.getByRole('button', { name: /Colour 6/ }).click()
  await stroke(page, wave(750, 330, 300, 20)); assert.equal((await boxes()).length, 1)
  await press('Next Page'); assert.equal((await boxes()).length, 0, 'slide 2 starts empty')
  await press('Next Page')
  await tool(page, 'Fountain pen'); await page.getByRole('button', { name: /Colour 3/ }).click()
  await stroke(page, wave(700, 450, 200, 12)); await stroke(page, wave(700, 500, 200, 12))
  assert.equal((await boxes()).length, 2)
  await press('Previous Page'); await press('Previous Page'); assert.equal((await boxes()).length, 1)
  assert.deepEqual((await probe<It[]>(r, page, 'items')).map(i => i.slide), [1, 3, 3])
})

test('undo on one slide leaves the others alone', async () => {
  await page.keyboard.press('ControlOrMeta+z'); assert.equal((await boxes()).length, 0)
  assert.equal((await probe<It[]>(r, page, 'items')).length, 2)
  await page.keyboard.press('ControlOrMeta+Shift+z'); assert.equal((await boxes()).length, 1)
})

test('ink grows with the slide when the site zooms', async () => {
  const was = await onSlide()
  await press('Zoom in'); await pause(600)
  const now = await onSlide()
  near(now.x, was.x, 0.004, 'x'); near(now.y, was.y, 0.004, 'y'); near(now.w, was.w, 0.004, 'width')
  await press('Zoom out'); await pause(600)
})

test('ink follows the slide however the viewer moves it', async () => {
  const was = await onSlide()
  const same = async (how: string) => { const now = await onSlide(); near(now.x, was.x, 0.003, `${how} x`); near(now.y, was.y, 0.003, `${how} y`) }
  // Scrolling in a short box, which is too small to count as the page's own scroller.
  await page.evaluate(() => { document.getElementById('view')!.style.height = '300px'; document.getElementById('view')!.scrollTop = 140 }); await pause(80); await same('scrolled')
  await page.evaluate(() => { document.getElementById('view')!.scrollTop = 0; document.getElementById('view')!.style.height = ''; document.getElementById('c')!.style.transform = 'translate(-60px, 90px)' }); await pause(80); await same('dragged')
  await page.evaluate(() => { document.getElementById('c')!.style.transform = ''; document.getElementById('c')!.style.marginTop = '26px' }); await pause(80); await same('re-centred')
  await page.evaluate(() => { document.getElementById('c')!.style.marginTop = '' }); await pause(80)
})

test('typing a page number does not flash through other slides', async () => {
  await page.keyboard.press('Escape')
  await page.fill('#n', '3'); await page.locator('#n').press('Enter'); await pause(1300)
  assert.equal((await boxes()).length, 2)
  await tool(page, 'Highlighter')
})

test('highlighter lightens a black slide and darkens a white one', async () => {
  const c = (await page.locator('#c').boundingBox())!, at = (x: number, y: number): [number, number] => [c.x + (x / 960) * c.width, c.y + (y / 540) * c.height]
  await stroke(page, [at(58, 193), at(330, 193)], 20)
  await page.screenshot({ path: `${OUT}/s_dark.png` })
  await press('Next Page')
  await stroke(page, [at(58, 193), at(330, 193)], 20)
  await page.screenshot({ path: `${OUT}/s_light.png` })
  const glow = (await probe<It[]>(r, page, 'items')).slice(-2).map(i => !!i.glow)
  assert.deepEqual(glow, [true, false])
})

test('everything is still on its slide after a reload', async () => {
  await pause(500); await page.reload(); await pause(1800)
  assert.equal((await boxes()).length, 1)
  await press('Next Page'); assert.equal((await boxes()).length, 0)
  await press('Next Page'); assert.equal((await boxes()).length, 3)
})

let reader: Page
test('the downloaded PDF opens with the website’s ink on it', async () => {
  await page.keyboard.press('Escape'); await page.click('#get')
  const opening = r.ctx.waitForEvent('page')
  await page.getByRole('button', { name: 'Write on it' }).click()
  reader = await opening
  await reader.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor()
  await reader.getByText('Added your ink from 3 slides on the website.').waitFor()
  assert.equal(await reader.textContent('#total'), '/ 6')
  assert.equal(await reader.locator('.sheet:visible').count(), 1, 'one slide at a time')
  await pause(500); await reader.screenshot({ path: `${OUT}/s_reader1.png` })
  await reader.keyboard.press('ArrowRight'); await reader.keyboard.press('ArrowRight'); await pause(600)
  assert.equal(await reader.inputValue('#page'), '3')
  await reader.screenshot({ path: `${OUT}/s_reader3.png` })
})

const save = async (name: RegExp, file: string) => {
  const wait = reader.waitForEvent('download')
  await reader.getByRole('button', { name: 'Save a copy' }).click(); await reader.getByRole('button', { name }).click()
  const out = await readFile((await (await wait).path())!); await writeFile(`${OUT}/${file}`, out)
  return PDFDocument.load(out)
}
const order = () => reader.locator('#panel li').evaluateAll(l => l.map(x => (x as HTMLElement).dataset.key))

test('slides can be removed, put back, moved and added', async () => {
  await reader.getByRole('button', { name: 'Pages', exact: true }).click(); await pause(700)
  assert.deepEqual(await order(), ['1', '2', '3', '4', '5', '6'])
  await reader.screenshot({ path: `${OUT}/s_panel.png` })
  await reader.locator('#panel li').nth(1).getByRole('button').click()
  await reader.locator('#panel [data-do=remove]').click(); await pause(300)
  assert.deepEqual(await order(), ['1', '3', '4', '5', '6'])
  assert.equal(await reader.inputValue('#page'), '2', 'moves on to the next slide')
  await reader.locator('.toast button', { hasText: 'Undo' }).click(); await pause(300)
  assert.deepEqual(await order(), ['1', '2', '3', '4', '5', '6'])

  await reader.getByRole('button', { name: 'Pick pages without ink' }).click()
  await reader.getByRole('button', { name: 'Remove 3' }).click(); await pause(300)
  assert.deepEqual(await order(), ['1', '3', '4'])
  assert.equal((await save(/^PDF with your ink/, 's_kept.pdf')).getPageCount(), 3)
  await reader.getByRole('button', { name: 'Put back 3 removed' }).click(); await pause(300)
  assert.deepEqual(await order(), ['1', '2', '3', '4', '5', '6'])

  await reader.locator('#panel li').nth(5).getByRole('button').dragTo(reader.locator('#panel li').first(), { targetPosition: { x: 60, y: 4 } }); await pause(300)
  assert.deepEqual(await order(), ['6', '1', '2', '3', '4', '5'])
  await reader.locator('#panel li').nth(1).getByRole('button').click()
  await reader.locator('#panel').getByRole('button', { name: 'Add page' }).click(); await reader.locator('.papers').getByRole('button', { name: 'Plain' }).click(); await pause(500)
  const now = await order(); assert.equal(now.length, 7); assert.match(now[2]!, /^\+plain-960x540-/)
  const s = (await reader.locator('.sheet.now').boundingBox())!
  await tool(reader, 'Ballpoint'); await stroke(reader, wave(s.x + 100, s.y + 100, 300, 20)); await pause(700)
  const d = await save(/^PDF with your ink/, 's_moved.pdf')
  assert.equal(d.getPageCount(), 7); assert.deepEqual(d.getPage(2).getSize(), { width: 960, height: 540 })
  assert.equal((await save(/written pages only/, 's_notes.pdf')).getPageCount(), 4)
})

test('the arrangement is remembered', async () => {
  const was = await order()
  await pause(600); await reader.reload(); await reader.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor()
  await reader.getByRole('button', { name: 'Pages', exact: true }).click(); await pause(500)
  assert.deepEqual(await order(), was)
})

test('presenting fills the screen and arrow keys turn slides', async () => {
  await reader.getByRole('button', { name: 'Present' }).click(); await pause(900)
  assert.equal(await reader.locator('header').isVisible(), false)
  await reader.keyboard.press('Home'); await reader.keyboard.press('ArrowRight'); await pause(500)
  const b = (await reader.locator('.sheet.now').boundingBox())!, wide = await reader.evaluate(() => innerWidth)
  near(b.x, wide - b.x - b.width, 2, 'centred')
  await reader.screenshot({ path: `${OUT}/s_present.png` })
  await reader.evaluate(() => document.exitFullscreen()); await pause(500)
  assert.equal(await reader.locator('header').isVisible(), true)
})
