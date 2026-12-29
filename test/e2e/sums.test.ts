// What becomes of the rough sheet in Kalam: kept with a slide's notes or in a note, carried in a full copy, and out while a slide fills the screen.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile } from 'node:fs/promises'
import type { Page } from 'playwright'
import { strFromU8, unzipSync } from 'fflate'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause } from './helpers.ts'

let a: App, p: Page
const pad = () => p.locator('.pad'), tool = (name: string) => p.locator(`.pad [aria-label="${name}"]`).click()
const board = async () => (await p.locator('.pad .board').boundingBox())!
const line = async (pts: [number, number][]) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 2 }); await p.mouse.up(); await pause(90) }
const squiggle = (x: number, y: number): [number, number][] => Array.from({ length: 15 }, (_, i) => [x + 6 * i, y + Math.sin(i / 1.6) * 7])
/** How much is on the sheet in front. */
const marks = () => p.evaluate('window.__rough.board.doc.items.length') as Promise<number>
const more = async (what: string | RegExp) => { await tool('More'); await p.locator('.pop').getByText(what).click(); await pause(300) }

before(async () => {
  await mkdir(OUT, { recursive: true }); a = await app(); p = a.page
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: 'Counters.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Mod-6', 'Ring', 'Johnson'])) }]); await pause(1500)
})
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('a sheet can stay with the notes of the slide it was for', async () => {
  const f = await inner(p); await f.waitForSelector('#controls:not([hidden])'); await f.evaluate(() => window.goto('2')); await pause(400)
  await p.keyboard.press('Alt+r'); await pad().waitFor(); await pause(300); const b = await board(); await line(squiggle(b.x + 40, b.y + 60))
  await more(/Put this sheet with the notes for (page|slide) 2/); await pause(900)
  const cards = await f.evaluate(() => { const { doc } = window.reader, k = doc.notesOf('2')[0]; return doc.boardOf(k).cards.map(c => c.doc.content[0].type) })
  assert.deepEqual(cards, ['picture']); await p.screenshot({ path: `${OUT}/sums-kept.png` })
  await tool('Put it away'); await pause(250); assert.equal(await pad().isVisible(), false); assert.equal(await p.evaluate('document.activeElement.localName'), 'iframe', 'and the page has the keyboard again')
})

test('in a typed note the caret comes back to where it was, and a sheet can be put there', async () => {
  await p.mouse.move(420, 500); await p.keyboard.press('ControlOrMeta+n'); await pause(1000); const f = await inner(p)
  await f.locator('#title').fill('Sums'); await p.keyboard.press('Enter'); await p.keyboard.type('Before '); await p.keyboard.press('Alt+r'); await pause(400)
  const b = await board(); await line(squiggle(b.x + 40, b.y + 130)); await p.keyboard.press('e'); await p.keyboard.press('p'); await tool('Put it away'); await pause(250)
  await p.keyboard.type('after'); assert.equal((await f.locator('.tiptap > p').first().innerText()).trim(), 'Before after', 'typing goes on, and no letter meant for the sheet ended up here')
  await p.keyboard.press('Alt+r'); await pause(300); await more('Put this sheet in the note'); await pause(700)
  assert.equal(await f.locator('.tiptap img').count(), 1); await p.keyboard.press('Alt+r'); await pause(250)
})

test('from the library a sheet becomes a note of its own', async () => {
  await p.locator('#side').getByRole('button', { name: /^Library/ }).click(); await pause(500); await p.keyboard.press('Alt+r'); await pause(400); await more('Keep this sheet in a new note'); await pause(1400)
  const f = await inner(p); assert.match(await f.locator('#title').inputValue(), /^Rough work, /); assert.equal(await f.locator('.tiptap img').count(), 1); await p.keyboard.press('Alt+r'); await pause(250); assert.equal(await pad().isVisible(), false)
})

test('a full copy carries the rough sheets too', async () => {
  await p.locator('#side').getByRole('button', { name: /^Settings/ }).click(); await pause(500)
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.getByRole('button', { name: /^Save a copy/ }).first().click()])
  const kept = Object.keys(JSON.parse(strFromU8(unzipSync(await readFile((await d.path())!))['kalam.json'])).kv)
  assert.ok(kept.some(k => k.startsWith('rough:ink:')) && kept.some(k => k.startsWith('rough:set:')), kept.filter(k => k.startsWith('rough')).join())
})

test('while a slide fills the screen the sheet is there too', async () => {
  await p.locator('#side').getByRole('button', { name: /^Library/ }).click(); await pause(500); await p.locator('.card', { hasText: 'Counters' }).locator('.open').click(); await pause(1200)
  const f = await inner(p); await f.waitForSelector('#controls:not([hidden])'); await f.getByRole('button', { name: 'Present' }).click(); await pause(900)
  assert.equal(await p.evaluate('!!document.fullscreenElement'), true)
  await p.keyboard.press('Alt+r'); await pause(600)
  const box = await f.locator('.pad .board').boundingBox(); assert.ok(box, 'inside the page that fills the screen'); const n = await marks(); await line(squiggle(box!.x + 60, box!.y + 190)); assert.equal(await marks(), n + 1)
  await p.keyboard.press('Alt+r'); await pause(300); assert.equal(await f.locator('.pad').isVisible(), false)
  await f.evaluate('document.exitFullscreen()'); await pause(500); await p.keyboard.press('Alt+r'); await pause(400); assert.equal(await p.locator('.pad').isVisible(), true, 'and back in the window')
})
