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
  await pause(1200); await p.reload(); await p.waitForSelector('.noted .card'); await pause(500); assert.equal(await p.locator('.card').count(), 3)
  await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Save a copy' }).click(); await p.getByRole('button', { name: /^PDF with your ink/ }).click()
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }).catch(() => null)]), bytes = d ? await (await import('node:fs/promises')).readFile((await d.path())!) : await saved(r, 'pdf')
  const pdf = await PDFDocument.load(bytes); assert.equal(pdf.getPageCount(), 4); assert.ok(bytes.length > 20000, 'with a picture of the notes in it')
})
test('the PDF maker works there too', async () => {
  await p.locator('#notebar').getByRole('button', { name: 'More' }).click(); await p.getByRole('menuitem', { name: /Make a PDF/ }).click(); await p.locator('#maker canvas[data-i]').first().waitFor({ timeout: 20000 }); await pause(600)
  await p.locator('#maker').getByRole('radio', { name: 'Beside it' }).click(); await pause(700); assert.equal(await p.locator('#maker canvas[data-i]').count(), 3); await writeFile(`${OUT}/ext-maker.png`, await p.screenshot())
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.locator('#maker').getByRole('button', { name: /^Save the PDF/ }).click()])
  assert.equal((await PDFDocument.load(await (await import('node:fs/promises')).readFile((await d.path())!))).getPageCount(), 3)
})
