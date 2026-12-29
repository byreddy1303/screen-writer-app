// The rough sheet inside Kalam's own window, over PDFs, notes and the library.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { END, colours, OUT, pause, stroke, wave } from './helpers.ts'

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
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: 'Lecture 5 Counters.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Ripple counter', 'Mod 6'])) }]); await pause(1600)
  const f = await inner(p); await f.locator('body').focus().catch(() => {}); assert.equal(await p.evaluate(() => document.activeElement?.localName), 'iframe'); await p.keyboard.press('Alt+r'); await pause(400)
  assert.equal(await out(), true); assert.equal(await sheet('l.length'), 1, 'with what was on it')
})

test('writing on it is not writing on the slide, and keys go to whichever the pointer is on', async () => {
  const f = await inner(p), b = await board(), slide = () => f.evaluate(() => (window as any).reader.w.doc.items.length as number), had = await slide()
  await stroke(p, wave(b.x + 40, b.y + 110, 120, 9)); assert.equal(await sheet('l.length'), 2); assert.equal(await slide(), had)
  await p.keyboard.press('e'); assert.equal(await sheet('s.prefs.tool'), 'eraser')
  await p.keyboard.press('ControlOrMeta+z'); await pause(80); assert.equal(await sheet('l.length'), 1)
  await p.keyboard.press('ControlOrMeta+Shift+z'); await pause(80); assert.equal(await sheet('l.length'), 2); await p.keyboard.press('p')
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
  await p.mouse.move(700, 400); await p.keyboard.press('ControlOrMeta+n'); await pause(900)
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
  await f.locator('.tiptap > p').first().click(); await p.keyboard.press(END); await p.keyboard.type('!'); assert.equal(await f.locator('.tiptap > p').first().textContent(), 'Before and after!')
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

test('its pen, its highlighter, words and what is chosen can be gold, chalk or cloth as well', async () => {
  await tool('Another sheet'); await tool('Pen'); await pause(300)
  const b = await board(), dye = p.locator('.pad .ink.any'), panel = p.locator('.pop .palette'), pick = async (name: string) => { await panel.getByRole('button', { name, exact: true }).click(); await pause(150) }, at = (y: number, w = 200, x = 40): [number, number][] => [[b.x + x, b.y + y], [b.x + x + w / 2, b.y + y], [b.x + x + w, b.y + y]]
  const ink = () => sheet<{ pen?: string; type: string; finish?: string; color: string }[]>('l.map(i => ({ pen: i.pen, type: i.type, finish: i.finish, color: i.color }))'), last = async () => { const i = (await ink()).at(-1)!; return [i.pen ?? i.type, i.finish, i.color] }
  /** The darkest place and the number of colours in a strip. */
  const strip = async (x0: number, y0: number, w: number, h: number) => { const c = colours(await p.screenshot()), seen = new Set<number>(); let dark = 255; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const [r, g, u] = c(b.x + x0 + i, b.y + y0 + j); dark = Math.min(dark, r * 0.2126 + g * 0.7152 + u * 0.0722); seen.add(((r >> 4) << 8) | ((g >> 4) << 4) | (u >> 4)) } return { dark, many: seen.size } }
  const was = await sheet<string>('s.prefs.color')
  await dye.click(); await pause(300); assert.equal(await panel.locator('.make').count(), 24, 'the same as in the tray'); await pick('Zari gold'); await pause(700); await p.screenshot({ path: `${OUT}/rough-textures.png` }); await p.keyboard.press('Escape')
  await stroke(p, wave(b.x + 40, b.y + 50, 200, 9)); assert.deepEqual(await last(), [await sheet('s.prefs.pen'), 'zari', '#9a6a12'])
  await tool('Highlighter'); await dye.click(); await pause(200); assert.equal(await panel.getByRole('button', { name: 'Plain' }).getAttribute('aria-pressed'), 'true', 'it has its own'); await pick('Bandhani'); await p.keyboard.press('Escape')
  await stroke(p, at(110)); assert.deepEqual(await last(), ['marker', 'bandhani', '#fba1a9']); await p.mouse.move(b.x + 300, b.y + 300); await pause(200)
  const band = await strip(60, 104, 150, 12); assert.ok(band.many > 4 && band.dark > 140, `${band.many} colours, darkest ${band.dark}`)
  // The highlighter's own panel leads there too. An ink from the row makes it plain again.
  await tool('Highlighter'); await p.locator('.pop').getByRole('button', { name: /^Colours and textures/ }).click(); await pause(200); assert.equal(await panel.getByRole('button', { name: 'Bandhani' }).getAttribute('aria-pressed'), 'true'); await p.keyboard.press('Escape')
  await p.locator('.pad .inks [aria-label="Colour 2"]').click(); await stroke(p, at(150)); assert.equal((await last())[1], undefined)
  // Words take what the pen has, and what is chosen can be changed, highlighter among it.
  await tool('Type'); await p.mouse.click(b.x + 50, b.y + 200); await pause(120); await p.keyboard.type('n log n'); await p.keyboard.press('Escape'); await pause(150); assert.deepEqual(await last(), ['text', 'zari', '#9a6a12'])
  await tool('Select and move'); await stroke(p, [[b.x + 10, b.y + 80], [b.x + 300, b.y + 80], [b.x + 300, b.y + 250], [b.x + 10, b.y + 250], [b.x + 10, b.y + 84]], 6); await pause(150); assert.equal(await sheet('b.selection.size'), 3)
  await p.locator('.pad .acts').getByText('Colour').click(); await pause(200); await pick('Peacock'); assert.deepEqual((await ink()).slice(1).map(i => [i.pen ?? i.type, i.finish, i.color]), [['marker', 'peacock', '#98dbf0'], ['marker', 'peacock', '#98dbf0'], ['text', 'peacock', '#0a6c7f']], 'each in the version that suits it'); assert.equal((await ink())[0].finish, 'zari')
  await p.keyboard.press('ControlOrMeta+z'); await pause(100); assert.deepEqual((await ink()).slice(1).map(i => i.finish), ['bandhani', undefined, 'zari'], 'in one step, with the pointer still on the panel'); await p.keyboard.press('Escape'); assert.equal(await panel.count(), 0)
  // All of it is there again after a reload, on the sheet and in the pens.
  await pause(700); await p.reload(); await p.waitForSelector('body.ready'); await pause(700); await p.locator('#side').getByRole('button', { name: 'Rough sheet' }).click(); await p.locator('.pad').waitFor(); await pause(500); assert.deepEqual((await ink()).map(i => i.finish), ['zari', 'bandhani', undefined, 'zari']); assert.equal(await sheet('s.prefs.finish'), 'zari')
  await tool('Pen'); await p.locator('.pad .inks [aria-label="Colour 2"]').click(); assert.deepEqual(await sheet('[s.prefs.finish, s.prefs.color]'), ['', was], 'and the pen is an ordinary one again')
})

test('there are empty drawings for every subject, as large as they are wanted', async () => {
  const was = await sheet<number>('l.length'); await tool('K-maps, tables, trees'); await pause(200); const forms = p.locator('.forms'); for (const h of ['Processes and memory', 'Networks and numbers']) await forms.getByRole('heading', { name: h }).scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/rough-forms.png` })
  await forms.getByRole('button', { name: 'Page frames', exact: true }).click(); await pause(300); const few = (await sheet<number>('l.length')) - was; assert.ok(few > 1, 'it lies on the sheet')
  // With more frames there is more of it.
  await tool('K-maps, tables, trees'); await pause(200); await p.getByRole('button', { name: 'Size: Page frames' }).click(); await pause(200); await p.screenshot({ path: `${OUT}/rough-size.png` }); for (let i = 0; i < 2; i++) { await p.getByRole('button', { name: 'More frames' }).click(); await pause(80) } await p.getByRole('button', { name: 'Draw it' }).click(); await pause(300)
  assert.ok((await sheet<number>('l.length')) > was + few, 'and so does the larger one'); await tool('Undo'); await tool('Undo'); assert.equal(await sheet('l.length'), was)
})

test('by night it is dark, like the rest of the app', async () => {
  await p.evaluate(() => document.documentElement.classList.add('night')); await tool('Eraser'); await pause(150)
  assert.equal(await p.locator('.pad').evaluate(e => e.classList.contains('dark')), true)
  await p.evaluate(() => document.documentElement.classList.remove('night')); await tool('Pen'); await pause(150)
  assert.equal(await p.locator('.pad').evaluate(e => e.classList.contains('dark')), false)
})
