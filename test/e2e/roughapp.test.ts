// The rough sheet inside Kalam's own window, over PDFs, notes and the library.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause, stroke, wave } from './helpers.ts'

let a: App, p: Page
before(async () => { await mkdir(OUT, { recursive: true }); a = await app({ width: 1340, height: 820 }); p = a.page })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

const board = async () => (await p.locator('.pad .board').boundingBox())!
const tool = (name: string) => p.locator(`.pad [aria-label="${name}"]`).click()
/** Written out as text, because the test runner adds helpers of its own to functions. */
const sheet = <T>(what: string): Promise<T> => p.evaluate(`(() => { const s = window.__rough, b = s?.board, l = b?.doc.items ?? []; return ${what} })()`) as Promise<T>
const out = () => p.locator('.pad').isVisible()

test('⌥R brings it out over everything, wherever the keyboard is, and puts it away', async () => {
  await p.keyboard.press('Alt+r'); await p.locator('.pad').waitFor({ timeout: 5000 }); await pause(200)
  const b = await board()
  await stroke(p, wave(b.x + 40, b.y + 60, 120, 9)); assert.equal(await sheet('l.length'), 1)
  await p.screenshot({ path: `${OUT}/rough-kalam.png` })
  await p.keyboard.press('Alt+r'); await pause(250); assert.equal(await out(), false)
  // A PDF fills the window with a page of its own, which has the keyboard.
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('Control+o')])
  await c.setFiles([{ name: 'Lecture 5 Counters.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Ripple counter', 'Mod 6'])) }]); await pause(1600)
  const f = await inner(p); await f.locator('body').focus().catch(() => {}); assert.equal(await p.evaluate(() => document.activeElement?.localName), 'iframe'); await p.keyboard.press('Alt+r'); await pause(400)
  assert.equal(await out(), true); assert.equal(await sheet('l.length'), 1, 'with what was on it')
})

test('writing on it is not writing on the slide, and keys go to whichever the pointer is on', async () => {
  const f = await inner(p), b = await board(), slide = () => f.evaluate(() => (window as any).reader.w.doc.items.length as number), had = await slide()
  await stroke(p, wave(b.x + 40, b.y + 110, 120, 9)); assert.equal(await sheet('l.length'), 2); assert.equal(await slide(), had)
  await p.keyboard.press('e'); assert.equal(await sheet('s.prefs.tool'), 'eraser')
  await p.keyboard.press('Control+z'); await pause(80); assert.equal(await sheet('l.length'), 1)
  await p.keyboard.press('Control+Shift+z'); await pause(80); assert.equal(await sheet('l.length'), 2); await p.keyboard.press('p')
  await p.screenshot({ path: `${OUT}/rough-kalam-pdf.png` })
  // Beside it, the slide has the pen and the keys again.
  const r = (await f.locator('.sheet').first().boundingBox())!
  await stroke(p, wave(r.x + 60, r.y + 60, 90, 8)); await pause(200)
  assert.equal(await sheet('l.length'), 2); assert.ok((await slide()) > had, 'on the slide')
  // R while the pen is out, and its button at the side. The pens' tray has no room for one here.
  await p.keyboard.press('r'); await pause(300); assert.equal(await out(), false)
  assert.equal(await f.getByRole('button', { name: 'Rough sheet' }).count(), 0); await p.locator('#side').getByRole('button', { name: 'Rough sheet' }).click(); await pause(300); assert.equal(await out(), true)
})

test('it looks as handwriting does on the slide', async () => {
  const f = await inner(p), kinds = await f.evaluate(() => (window as any).reader.w.doc.items.filter((i: any) => i.type === 'stroke').map((i: any) => i.made ?? 0) as number[])
  assert.ok(kinds.length); assert.deepEqual([...new Set(kinds)], [0], 'the pen’s own trail, on the slide'); assert.deepEqual(await sheet('[...new Set(l.map(i => i.made ?? 0))]'), [0], 'and on the sheet')
})

test('beside a note, letters go into the note until the sheet is pressed', async () => {
  await p.keyboard.press('Alt+r'); await pause(250)
  await p.mouse.move(700, 400); await p.keyboard.press('Control+n'); await pause(900)
  const f = await inner(p); await f.locator('#title').fill('Beside sums'); await p.keyboard.press('Enter'); await p.keyboard.type('Before')
  await p.keyboard.press('Alt+r'); await pause(400)
  await p.keyboard.type(' and after'); await pause(200)
  assert.equal(await f.locator('.tiptap > p').first().textContent(), 'Before and after', 'and no ® from the key itself')
  const b = await board()
  await stroke(p, wave(b.x + 40, b.y + 160, 120, 9)); const n = await sheet<number>('l.length')
  await p.keyboard.press('e'); await p.keyboard.press('p'); await p.keyboard.press('n'); await pause(300)
  assert.equal(await f.locator('.tiptap > p').first().textContent(), 'Before and after'); assert.equal(await sheet('s.set.sheets.length'), 2, 'N was for another sheet')
  await p.keyboard.press('ArrowLeft'); await pause(250); assert.equal(await sheet('l.length'), n)
  await tool('Type'); await p.mouse.click(b.x + 60, b.y + 230); await pause(120); await p.keyboard.type('x = 6'); await p.keyboard.press('Escape'); await pause(150)
  assert.equal(await sheet('l.at(-1).text'), 'x = 6'); await tool('Pen')
  await f.locator('.tiptap > p').first().click(); await p.keyboard.press('End'); await p.keyboard.type('!'); assert.equal(await f.locator('.tiptap > p').first().textContent(), 'Before and after!')
})

test('sheets are there again after a reload, and save as one PDF', async () => {
  const n = await sheet<number>('l.length'); await pause(600)
  await p.reload(); await p.waitForSelector('body.ready'); await pause(700); assert.equal(await out(), false, 'it waits until it is asked for')
  await p.locator('#side').getByRole('button', { name: 'Rough sheet' }).click(); await p.locator('.pad').waitFor(); await pause(400)
  assert.equal(await sheet('l.length'), n)
  await tool('More'); assert.equal(await p.locator('.pop').getByText('A sheet for each question').count(), 0, 'there are no questions here to follow')
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.pop').getByText('Save every sheet as a PDF').click()])
  assert.match(d.suggestedFilename(), /^Rough work .*\.pdf$/); assert.ok((await PDFDocument.load(await readFile((await d.path())!))).getPageCount() >= 1)
  await p.locator('.pad .toast.on').waitFor(); assert.match((await p.locator('.pad .toast').textContent())!, /^Saved \d sheet/)
})

test('by night it is dark, like the rest of the app', async () => {
  await p.evaluate(() => document.documentElement.classList.add('night')); await tool('Eraser'); await pause(150)
  assert.equal(await p.locator('.pad').evaluate(e => e.classList.contains('dark')), true)
  await p.evaluate(() => document.documentElement.classList.remove('night')); await tool('Pen'); await pause(150)
  assert.equal(await p.locator('.pad').evaluate(e => e.classList.contains('dark')), false)
})
