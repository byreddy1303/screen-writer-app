// The same note slides in the Chrome extension, which has no printer of its own and so puts them into PDFs as pictures.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { writeFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { Page } from 'playwright'
import { deck } from './deck.ts'
import { OUT, pause, rig, saved, type Rig } from './helpers.ts'

let r: Rig, p: Page
const errs: string[] = []
before(async () => {
  r = await rig({ files: { 'lecture.pdf': await deck('Digital Logic', ['Mod-6', 'Ring', 'Johnson']) } }); p = await r.ctx.newPage()
  await p.context().addInitScript('window.__name = f => f')
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()) })
  await p.goto(`chrome-extension://${r.id}/sheet.html?src=${encodeURIComponent(r.base + 'lecture.pdf')}`); await p.waitForSelector('#controls:not([hidden])', { timeout: 20000 }); await pause(500)
})
after(async () => { await r.close(); assert.deepEqual(errs, []) })

test('white slides, notes, a pasted table and a typeface work in Chrome as well', async () => {
  await p.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(800)
  await p.keyboard.press('n'); await pause(100); await p.keyboard.type('## Mod-6 counter'); await p.keyboard.press('Tab'); await pause(100); await p.keyboard.type('Needs three flip-flops'); await p.keyboard.press('Escape'); await p.keyboard.press('1'); await pause(200)
  assert.equal(await p.locator('.card').count(), 2); assert.equal(await p.locator('.sheet.noted').evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(255, 255, 255)')
  await p.evaluate(() => { const d = new DataTransfer(); d.setData('text/html', '<table><tr><th>Now</th><th>Next</th></tr><tr><td>000</td><td>001</td></tr></table>'); d.setData('text/plain', 'x'); document.querySelector('.board')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }); await pause(900)
  assert.equal(await p.locator('.card td').count(), 2); await writeFile(`${OUT}/ext-notes.png`, await p.screenshot())
})
test('they are there after a reload, and go into the saved PDF after their slide', async () => {
  await pause(1200); await p.reload(); await p.waitForSelector('.noted .card'); await pause(500); assert.equal(await p.locator('.card').count(), 2); assert.equal(await p.locator('.card td').count(), 2, 'pasted into the note that was picked')
  await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Save a copy' }).click(); await p.getByRole('button', { name: /^PDF with your ink/ }).click()
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }).catch(() => null)]), bytes = d ? await (await import('node:fs/promises')).readFile((await d.path())!) : await saved(r, 'pdf')
  const pdf = await PDFDocument.load(bytes); assert.equal(pdf.getPageCount(), 4); assert.ok(bytes.length > 20000, 'with a picture of the notes in it')
})
test('the pages of a notebook are typed on in Chrome too, and keep it', async () => {
  const n = await r.ctx.newPage(); n.on('pageerror', e => errs.push(e.message)); n.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()) })
  await n.goto(`chrome-extension://${r.id}/sheet.html?new=ruled`); await n.waitForSelector('#controls:not([hidden])', { timeout: 20000 }); await pause(900)
  await n.keyboard.press('t'); await n.mouse.click(600, 330); await pause(350); await n.keyboard.type('## Setup time'); await n.keyboard.press('Enter'); await n.keyboard.type('Before the edge'); await n.mouse.click(1000, 640); await pause(200)
  await n.keyboard.press('Escape'); await pause(150); await n.evaluate(() => { const d = new DataTransfer(); d.setData('text/html', '<table><tr><th>Now</th><th>Next</th></tr><tr><td>000</td><td>001</td></tr></table>'); d.setData('text/plain', 'x'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }); await pause(500)
  assert.equal(await n.locator('.typed .card').count(), 2); assert.equal(await n.locator('.typed .card h2').textContent(), 'Setup time'); await writeFile(`${OUT}/ext-onpage.png`, await n.screenshot())
  await pause(1200); await n.reload(); await n.waitForSelector('.typed .card td'); await pause(400); assert.equal(await n.locator('.typed .card').count(), 2); assert.equal(await n.locator('#stage > .sheet').count(), 2, 'with the fresh page that followed it')
  await n.locator('#save').click(); const [d] = await Promise.all([n.waitForEvent('download', { timeout: 30000 }), n.getByRole('menuitem', { name: /^PDF with your ink/ }).click()]), bytes = await (await import('node:fs/promises')).readFile((await d.path())!)
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1); assert.ok(bytes.length > 15000, 'with what was typed on it as a picture'); await writeFile(`${OUT}/ext-onpage.pdf`, bytes); await n.close()
})
test('a ready-made drawing is laid on a page there too, works out its answer, and is there after a reload', async () => {
  const n = await r.ctx.newPage(); n.on('pageerror', e => errs.push(e.message)); n.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()) })
  await n.goto(`chrome-extension://${r.id}/sheet.html?new=ruled`); await n.waitForSelector('#controls:not([hidden])', { timeout: 20000 }); await pause(900)
  await n.mouse.move(520, 260); await n.keyboard.press('k'); await n.waitForSelector('.ready-shelf input'); await pause(200); await n.keyboard.type('page replacement'); await pause(350); await n.keyboard.press('Enter'); await n.waitForSelector('.readymade .drawn'); await pause(500)
  await n.locator('.rdata').getByRole('button', { name: 'Done' }).click(); await pause(300); const b = (await n.locator('.readymade .frame').boundingBox())!; await n.mouse.move(b.x + b.width / 2, b.y + 20, { steps: 3 }); await pause(400)
  const own = n.locator('#cardbar'), bar = (await own.isVisible()) ? own : n.locator('.rbar'); await bar.getByRole('button', { name: 'Answer' }).click(); await pause(400); assert.match((await n.locator('.ranswer').innerText()).replace(/\s+/g, ' '), /Faults/); await writeFile(`${OUT}/ext-ready.png`, await n.screenshot())
  await n.keyboard.press('Escape'); await pause(1200); await n.reload(); await n.waitForSelector('.readymade .drawn'); assert.equal(await n.locator('.readymade').count(), 1); await n.close()
})
test('the PDF maker works there too', async () => {
  await p.locator('#notebar').getByRole('button', { name: 'More' }).click(); await p.getByRole('menuitem', { name: /Make a PDF/ }).click(); await p.locator('#maker canvas[data-i]').first().waitFor({ timeout: 20000 }); await pause(600)
  await p.locator('#maker').getByRole('radio', { name: 'Beside it' }).click(); await pause(700); assert.equal(await p.locator('#maker canvas[data-i]').count(), 3); await writeFile(`${OUT}/ext-maker.png`, await p.screenshot())
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.locator('#maker').getByRole('button', { name: /^Save the PDF/ }).click()])
  assert.equal((await PDFDocument.load(await (await import('node:fs/promises')).readFile((await d.path())!))).getPageCount(), 3)
})
