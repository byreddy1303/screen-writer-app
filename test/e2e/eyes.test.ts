// Slides that are pictures: their words are read, found, selected and made into notes.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, writeFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { Frame, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause } from './helpers.ts'

let a: App, p: Page, f: Frame
/** Slides drawn as pictures, with no text in them, and what a reader would see on each. */
const LINES: [string, number, number, number, number][][] = [
  [['Digital Logic', 0.38, 0.03, 0.24, 0.07], ['State table of a Mod-6 counter', 0.1, 0.2, 0.62, 0.09], ['Q2 Q1 Q0', 0.1, 0.4, 0.2, 0.07], ['next state', 0.5, 0.4, 0.2, 0.07]],
  [['Digital Logic', 0.38, 0.03, 0.24, 0.07], ['Excitation of a JK flip-flop', 0.1, 0.2, 0.55, 0.09]], []]
const pictures = async () => {
  const d = await PDFDocument.create(), t = await p.context().newPage(); await t.setViewportSize({ width: 960, height: 540 })
  for (const l of LINES) {
    await t.setContent(`<body style="margin:0;background:#000;color:#ffe94a;font-family:sans-serif">${l.map(([s, x, y, w, h]) => `<div style="position:absolute;left:${x * 960}px;top:${y * 540}px;font-size:${h * 540 * 0.8}px;line-height:1.25;white-space:nowrap;transform-origin:0 0" data-w="${w * 960}">${s}</div>`).join('')}<script>for (const e of document.querySelectorAll('div')) e.style.transform = 'scaleX(' + e.dataset.w / e.offsetWidth + ')'</script>`)
    const i = await d.embedPng(await t.screenshot()); d.addPage([960, 540]).drawImage(i, { x: 0, y: 0, width: 960, height: 540 })
  }
  await t.close(); return Buffer.from(await d.save())
}
const asked = () => p.evaluate('window.asked') as Promise<number>
before(async () => {
  await mkdir(OUT, { recursive: true }); a = await app({ print: true }); p = a.page
  await p.context().addInitScript('window.__name = f => f')
  // What the Mac would have read, matched to a page by how it looks: the stand-in only knows the order it is asked in.
  await p.evaluate(`window.asked = 0; window.LINES = ${JSON.stringify(LINES)}; window.kalam.canRead = true; window.kalam.readWords = async l => { const at = window.asked; window.asked += l.length; await new Promise(r => setTimeout(r, 150)); return l.map((b, i) => (window.LINES[at + i] ?? []).map(([t, x, y, w, h]) => ({ t, x, y, w, h }))) }`)
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: 'Pictures.pdf', mimeType: 'application/pdf', buffer: await pictures() }]); await pause(1500)
  f = await inner(p); await f.waitForSelector('#controls:not([hidden])'); await f.evaluate('window.__name = f => f')
})
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('words are read off slides that are pictures, and found', async () => {
  await f.locator('.textLayer .seen span').first().waitFor({ state: 'attached', timeout: 15000 }); assert.equal(await asked(), 3)
  await p.keyboard.press('ControlOrMeta+f'); await p.keyboard.type('mod-6'); await pause(400); assert.equal(await f.locator('#panel output').textContent(), 'On 1 page.')
  await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type('jk flip'); await pause(400); assert.equal(await f.locator('#panel [data-key]:visible').count(), 1); await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.press('Backspace'); await f.getByRole('button', { name: 'Pages', exact: true }).click(); await pause(300)
})

test('they lie over the words they were read from', async () => {
  const at = await f.evaluate(() => { const s = [...document.querySelectorAll('.textLayer .seen span')].find(x => /State table/.test(x.textContent!))!, r = s.getBoundingClientRect(), q = document.querySelector('.sheet')!.getBoundingClientRect(); return [(r.x - q.x) / q.width, (r.y - q.y) / q.height, r.width / q.width, r.height / q.height] })
  for (const [i, v] of [0.1, 0.2, 0.62, 0.09].entries()) assert.ok(Math.abs(at[i] - v) < 0.02, `${at}`)
})

test('picked words can be highlighted, or made into a note that knows its place', async () => {
  await p.keyboard.press('Escape'); await pause(200)
  const s = (await f.locator('.textLayer .seen span', { hasText: 'State table' }).boundingBox())!
  const pick = async () => { await p.mouse.move(s.x + 2, s.y + s.height / 2); await p.mouse.down(); await p.mouse.move(s.x + s.width - 2, s.y + s.height / 2, { steps: 6 }); await p.mouse.up(); await pause(250) }
  await pick(); assert.equal((await f.evaluate(() => getSelection()!.toString())).trim(), 'State table of a Mod-6 counter'); await writeFile(`${OUT}/picked.png`, await p.screenshot())
  await f.locator('#words').getByRole('button', { name: 'Highlight' }).click(); await pause(300)
  const ink = await f.evaluate(() => { const w = (window as any).reader.w, i = w.doc.items[0]; return { n: w.doc.items.length, pen: i.pen, glow: i.glow, size: i.size } }); assert.deepEqual([ink.n, ink.pen, ink.glow], [1, 'marker', true], 'one line, and it knows the slide is black'); assert.ok(ink.size > s.height * 0.6)
  assert.equal(await f.locator('#words').isVisible(), false)
  await pick(); await f.locator('#words').getByRole('button', { name: 'Make a note' }).click(); await pause(1300)
  const b = await f.evaluate(() => { const r = (window as any).reader, k = r.doc.notesOf('1')[0], b = r.doc.boardOf(k); return { title: r.desk.title(b.cards[0]), spot: b.links[0].spot } })
  assert.equal(b.title, 'State table of a Mod-6 counter'); assert.ok(Math.abs(b.spot.x - 0.1) < 0.02 && Math.abs(b.spot.y - 0.2) < 0.03 && Math.abs(b.spot.w - 0.62) < 0.03); assert.equal(await f.locator('.pins .pin').count(), 1)
  await writeFile(`${OUT}/picked-note.png`, await p.screenshot())
})

test('a turned slide takes its words round with it', async () => {
  await f.evaluate(() => (window as any).goto('2')); await pause(500); await f.locator('#rail').getByRole('button', { name: /Turn/ }).click(); await pause(900)
  const at = await f.evaluate(() => { const s = [...document.querySelectorAll('.textLayer .seen span')].find(x => /Excitation/.test(x.textContent!))!, r = s.getBoundingClientRect(), q = s.closest('.sheet')!.getBoundingClientRect(); return [(r.x - q.x) / q.width, (r.y - q.y) / q.height, r.width / q.width, r.height / q.height] })
  // What was along the top now runs down the right side.
  for (const [i, v] of [1 - 0.2 - 0.09, 0.1, 0.09, 0.55].entries()) assert.ok(Math.abs(at[i] - v) < 0.025, `${at}`)
})

test('the library’s search finds the slide, and nothing is read twice', async () => {
  await pause(800); await p.locator('.side, #side').first().getByRole('button', { name: /^Library/ }).click(); await pause(500)
  await p.keyboard.press('ControlOrMeta+f'); await p.keyboard.type('excitation'); await pause(900); assert.match(await p.locator('main, #view').first().innerText(), /Excitation of a JK flip-flop/i)
  const was = await asked(); await p.keyboard.press('Escape')
  await p.locator('.tab', { hasText: 'Pictures' }).first().click(); await p.keyboard.press('ControlOrMeta+w'); await pause(500)
  await p.locator('.card, .tile, article').filter({ hasText: 'Pictures' }).first().getByRole('button', { name: /^Open/ }).first().click(); await pause(3500)
  f = await inner(p); await f.locator('.textLayer .seen span').first().waitFor({ state: 'attached', timeout: 8000 }); await pause(2500); assert.equal(await asked(), was)
})

test('a PDF with words of its own is left as it is', async () => {
  const was = await asked(), [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: 'Words.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Ring', 'Johnson'])) }]); await pause(4500)
  assert.equal(await asked(), was); f = await inner(p); assert.equal(await f.locator('.textLayer .seen').count(), 0); assert.ok(await f.locator('.textLayer span').count() > 0)
})
