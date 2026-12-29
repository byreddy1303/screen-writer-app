// The side folds to a strip of icons, and the tray of pens keeps out of the way wherever it stands.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile } from 'node:fs/promises'
import type { Frame, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause } from './helpers.ts'

let a: App, p: Page, f: Frame
type Box = { x: number; y: number; width: number; height: number }
const apart = (m: Box, n: Box) => m.x + m.width <= n.x + 1 || n.x + n.width <= m.x + 1 || m.y + m.height <= n.y + 1 || n.y + n.height <= m.y + 1
const box = async (l: { boundingBox(): Promise<Box | null> }) => (await l.boundingBox())!
const place = async (small: boolean, edge: string, pos: number) => { await f.evaluate(`reader.w.setPrefs({ small: ${small}, dock: { edge: '${edge}', pos: ${pos} } }); reader.w.bar.layout()`); await pause(250) }

before(async () => {
  await mkdir(OUT, { recursive: true }); a = await app({ width: 1280, height: 800 }); p = a.page
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: 'Counters.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Mod-6', 'Ring', 'Johnson'])) }]); await pause(1500)
  f = await inner(p); await f.waitForSelector('#controls:not([hidden])')
})
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('the tray covers neither the buttons at the top, nor those at the side, nor the slide', async () => {
  const tray = f.getByRole('toolbar', { name: 'Screen Writer tools' }), slide = f.locator('.sheet[data-sheet="1"]')
  for (const small of [true, false]) for (const edge of ['top', 'left', 'right', 'bottom']) for (const pos of [0, 0.5, 1]) {
    await place(small, edge, pos); const t = await box(tray), at = `${small ? 'small' : 'full'}, ${edge}, ${pos}`
    for (const id of ['pages', 'add', 'notes', 'view', 'save', 'zoom']) assert.ok(apart(t, await box(f.locator(`#${id}`))), `${at}: ${id} can be pressed`)
    assert.ok(apart(t, await box(f.locator('#rail'))), `${at}: beside the buttons for the page`); assert.ok(apart(t, await box(slide)), `${at}: clear of the slide`)
  }
  // With the list of pages open it stands beside that.
  await place(true, 'top', 0); await f.locator('#pages').click(); await pause(350); assert.ok(apart(await box(tray), await box(f.locator('#panel')))); await f.locator('#pages').click(); await pause(300)
  await f.locator('#notes').click(); await pause(700); assert.equal(await f.locator('#beside').isVisible(), true, 'and Notes answers with the tray at the top left'); await f.locator('#notes').click(); await pause(400)
})

test('a copy can be saved from the bar, whatever the tray shows', async () => {
  await f.locator('#save').click(); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), f.getByRole('menuitem', { name: /^PDF with your ink/ }).click()])
  assert.equal(d.suggestedFilename(), 'Counters.pdf'); assert.ok((await readFile((await d.path())!)).length > 900)
})

test('the side folds to icons and opens again, and the slide takes the room', async () => {
  await place(true, 'bottom', 0.5); const slide = f.locator('.sheet[data-sheet="1"]'), icon = p.locator('#side .go svg').first(), was = await box(slide), at = await box(icon), side = await box(p.locator('#side'))
  await p.getByRole('button', { name: 'Fold the side away' }).click(); await pause(900)
  const now = await box(slide), folded = await box(p.locator('#side')); assert.ok(folded.width < 70 && side.width > 200, `${side.width} to ${folded.width}`); assert.ok(now.width > was.width + 40, `the slide grew from ${was.width} to ${now.width}`)
  const there = await box(icon); assert.deepEqual([there.x, there.y], [at.x, at.y], 'the icons have not moved'); assert.equal(await p.locator('#side .go span').first().isVisible(), false)
  // Each icon says what it is.
  await p.locator('#side').getByRole('button', { name: 'Revise', exact: true }).hover(); await pause(200); assert.match((await p.locator('#sidetip').textContent())!, /^Revise.*⌘2$/); await p.mouse.move(700, 300); await pause(100); assert.equal(await p.locator('#sidetip').count(), 0)
  await p.locator('#side').getByRole('button', { name: 'Calendar', exact: true }).click(); await pause(700); assert.match((await p.locator('#view h1').first().textContent())!, /Calendar/)
  await p.screenshot({ path: `${OUT}/side-folded.png` })
  // It is as it was left the next time.
  await p.reload(); await p.waitForSelector('body.ready'); await pause(300); assert.ok((await box(p.locator('#side'))).width < 70)
  await p.getByRole('button', { name: 'Open the side' }).click(); await pause(900); assert.ok((await box(p.locator('#side'))).width > 200); assert.equal(await p.locator('#side .go span').first().isVisible(), true)
  await p.keyboard.press('Control+Meta+s'); await pause(900); assert.ok((await box(p.locator('#side'))).width < 70); await p.locator('#weave').click(); await pause(900); assert.ok((await box(p.locator('#side'))).width > 200, 'its woven border opens it as well')
  assert.equal(await p.evaluate(() => document.documentElement.className.includes('folding')), false)
})

test('pressed again and again it ends where it should', async () => {
  for (let i = 0; i < 5; i++) { await p.keyboard.press('Control+Meta+s'); await pause(70) }
  await pause(1000); assert.ok((await box(p.locator('#side'))).width < 70); await p.keyboard.press('Control+Meta+s'); await pause(900); assert.ok((await box(p.locator('#side'))).width > 200)
})
