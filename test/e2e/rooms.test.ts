// What can be done with all the notes of a document: gathered on one wall, recalled, and made into a new PDF.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { Frame, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause, pixels as PNG, stroke, wave } from './helpers.ts'

let a: App, p: Page, f: Frame
interface R { doc: { order: string[]; meta: Record<string, any>; slides(): string[]; notesOf(s: string): string[]; boardOf(k: string): { cards: any[]; links: any[] }; page(k: string): any; numberOf(k: string): string }; desk: any; w: { doc: { items: any[] } } }
declare global { interface Window { reader: R; goto(n: string): void } }
const put = async (slide: string, list: { html: string; mark?: string; under?: number; spot?: object }[]) => {
  await f.evaluate(k => window.goto(k), slide); await pause(400)
  await f.evaluate(async list => { const d = window.reader.desk, k = d.target(), ids: string[] = []; for (const x of list) { const [id] = await d.put_([d.parse(x.html)], k, { mark: x.mark, from: x.under === undefined ? null : ids[x.under], spot: x.spot }); ids.push(id) } d.done(); d.pick(null) }, list); await pause(350)
}
const got = async (act: () => Promise<unknown>) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), act()]); return readFile((await d.path())!) }
const bar = (name: string | RegExp) => f.locator('#notebar').getByRole('button', { name })
/** A saved PDF: the size of each page and the words on it. */
async function opened(bytes: Uint8Array) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise, out: { w: number; h: number; words: string }[] = []
  for (let n = 1; n <= doc.numPages; n++) { const g = await doc.getPage(n), [x, y, r, b] = g.view; out.push({ w: Math.round(r - x), h: Math.round(b - y), words: (await g.getTextContent()).items.map(i => ('str' in i ? i.str : '')).join(' ').replace(/\s+/g, ' ') }) }
  return out
}

before(async () => {
  await mkdir(OUT, { recursive: true }); a = await app({ print: true }); p = a.page
  await p.context().addInitScript('window.__name = f => f')
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('Control+o')])
  await c.setFiles([{ name: 'Counters.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Mod-6', 'Ring', 'Johnson', 'Unused states', 'Revision'])) }]); await pause(1500)
  f = await inner(p); await f.evaluate('window.__name = f => f'); await f.waitForSelector('#controls:not([hidden])')
  await f.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(600)
  await put('1', [{ html: '<h2>Mod-6 counter</h2>' }, { html: '<p>Needs three flip-flops</p>', mark: 'key', under: 0 }, { html: '<p>Why not two flip-flops?</p>', mark: 'doubt', under: 0 }])
  await put('2', [{ html: '<p>A ring of n flip-flops has n states</p>', mark: 'formula', spot: { x: 0.2, y: 0.4, w: 0.3, h: 0.2 } }])
  await put('4', [{ html: '<h2>Unused states</h2>' }, { html: '<p>All zeros stays all zeros</p>', mark: 'trap', under: 0 }])
  // Handwriting on slide 1 and on its white slide.
  await f.evaluate(() => window.goto('1')); await pause(400); await p.keyboard.press('p'); await pause(250)
  const s = (await f.locator('.sheet[data-sheet="1"]').boundingBox())!, n = (await f.locator('.sheet.noted').first().boundingBox())!
  await stroke(p, wave(s.x + 60, s.y + s.height * 0.7, 160, 12)); await stroke(p, wave(n.x + 60, n.y + n.height * 0.8, 160, 12)); await p.keyboard.press('Escape'); await pause(400)
})
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('every note in the document on one wall, by what it was marked', async () => {
  await bar(/All notes/).click(); const wall = f.locator('#wall'); await wall.locator('.tile').first().waitFor()
  assert.equal(await wall.locator('.tile').count(), 3); assert.deepEqual(await wall.getByRole('tab').allInnerTexts().then(l => l.map(t => t.replace(/\s+/g, ' '))), ['White slides 3', 'Key points 1', 'Formulas 1', 'Traps 1', 'Doubts 1'])
  await wall.getByRole('tab', { name: /Doubts/ }).click(); await pause(700); assert.equal(await wall.locator('.one').count(), 1); assert.match(await wall.locator('.one').innerText(), /Why not two flip-flops\?[\s\S]*Slide 1/i)
  await wall.getByRole('checkbox').check(); await pause(400); assert.equal(await f.evaluate(() => window.reader.doc.boardOf(window.reader.doc.notesOf('1')[0]).cards.find(c => c.mark === 'doubt').done), true, 'cleared up')
  await wall.getByRole('checkbox').uncheck(); await pause(300)
  await wall.getByRole('tab', { name: /White slides/ }).click(); await wall.getByRole('searchbox').fill('zeros'); await pause(900); assert.equal(await wall.locator('.one').count(), 1)
  const sheet = await got(async () => { await wall.getByRole('searchbox').fill(''); await pause(500); await wall.getByRole('tab', { name: /Formulas/ }).click(); await pause(700); await wall.getByRole('button', { name: /PDF|Print|Save/ }).first().click() })
  assert.match((await opened(sheet)).map(x => x.words).join(' '), /n flip-flops has n states/)
  await wall.locator('.one .cap button').first().click(); await pause(700); assert.equal(await f.locator('#wall').count(), 0); assert.equal(await f.evaluate(() => window.reader.desk.r.slide()), '2', 'pressing one goes to it')
})

test('recall hides the notes until the cloth is lifted, and keeps how it went', async () => {
  await bar(/^Recall/).click(); await f.getByRole('radio', { name: /Everything with notes/ }).click(); await f.getByRole('button', { name: 'Begin' }).click(); await pause(700)
  assert.equal(await f.locator('#recall .count').textContent(), '1 of 3'); assert.equal(await f.evaluate(() => window.reader.desk.r.slide()), '1')
  assert.equal(await f.evaluate(() => { const c = document.querySelector('.noted .card')!, r = c.getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.card') }), false, 'nothing of the note can be seen')
  // Nor of what was written there by hand. The only blue on that side would be the pen's.
  const blue = async () => { const png = PNG(await p.screenshot({ clip: await f.locator('.sheet.noted').first().boundingBox() as never })); let n = 0; for (let i = 0; i < png.out.length; i += png.ch) if (png.out[i] < 70 && png.out[i + 1] < 90 && png.out[i + 2] > 120) n++; return n }
  assert.equal(await blue(), 0, 'handwriting is under the cloth too'); await writeFile(`${OUT}/recall.png`, await p.screenshot())
  await p.keyboard.press('Space'); await pause(900); assert.equal(await f.evaluate(() => document.body.classList.contains('lifted')), true); assert.ok(await blue() > 100, 'and there once it is lifted')
  await p.keyboard.press('3'); await pause(600); assert.equal(await f.locator('#recall .count').textContent(), '2 of 3'); assert.equal(await f.evaluate(() => document.body.classList.contains('lifted')), false, 'the next is covered again')
  await p.keyboard.press('Space'); await pause(200); await p.keyboard.press('1'); await pause(500); await p.keyboard.press('Space'); await pause(200); await p.keyboard.press('2'); await pause(600)
  assert.match(await f.locator('dialog.recalls').innerText(), /1\s*Missed it[\s\S]*1\s*Shaky[\s\S]*1\s*Knew it/); await f.getByRole('button', { name: 'Done' }).click(); await pause(200)
  assert.deepEqual(await f.evaluate(() => Object.fromEntries(Object.entries(window.reader.doc.meta.knows).map(([k, v]) => [k, (v as { how: string }).how]))), { 1: 'known', 2: 'missed', 4: 'shaky' })
  // Next time it begins with what didn't stick.
  await bar(/^Recall/).click(); assert.equal(await f.getByRole('radio', { name: /didn’t stick/ }).getAttribute('aria-checked'), 'true'); await f.getByRole('button', { name: 'Begin' }).click(); await pause(500); assert.equal(await f.locator('#recall .count').textContent(), '1 of 2')
  await p.keyboard.press('Escape'); await pause(300); assert.equal(await f.locator('#recall').count(), 0); assert.ok(await f.locator('.noted .card').first().isVisible())
})

const make = async () => { await bar('More').click(); await f.getByRole('menuitem', { name: /Make a PDF/ }).click(); await f.locator('#maker canvas[data-i]').first().waitFor({ timeout: 30000 }); await pause(500); return f.locator('#maker') }
const choose = async (name: string | RegExp, role: 'radio' | 'button' = 'radio') => { await f.locator('#maker').getByRole(role, { name, ...(typeof name === 'string' && { exact: true }) }).click(); await pause(600) }
const saveIt = () => got(() => f.locator('#maker').getByRole('button', { name: /^Save the PDF/ }).click())

test('a new PDF of chosen slides, with each white slide where it is wanted', async () => {
  const m = await make(); await choose('With notes', 'button')
  assert.equal(await m.getByRole('textbox', { name: /by number/ }).inputValue(), '1, 2, 4'); assert.equal(await m.locator('canvas[data-i]').count(), 6, 'three slides and their three white slides')
  let made = await opened(await saveIt()); assert.equal(made.length, 6); assert.match(made[1].words, /Needs three flip-flops/); assert.match(made[3].words, /n flip-flops has n states/); assert.ok(made.every(x => x.w === made[0].w))
  for (const [where, pages, look] of [['Beside it', 3, (x: { w: number; h: number }) => x.w > x.h * 2.5], ['Below it', 3, (x: { w: number; h: number }) => x.h > x.w * 0.9], ['All at the end', 6, () => true], ['Only the notes', 3, () => true], ['No notes', 3, () => true]] as const) {
    await choose(where); assert.equal(await m.locator('canvas[data-i]').count(), pages, where); made = await opened(await saveIt()); assert.equal(made.length, pages, where); assert.ok(made.every(look), where)
    if (where === 'Beside it') { assert.match(made[0].words, /Mod-6[\s\S]*Needs three flip-flops/, 'slide and notes on one page'); await writeFile(`${OUT}/made-beside.png`, await p.screenshot()) }
    if (where === 'All at the end') { assert.match(made[2].words, /Unused/); assert.match(made[3].words, /Needs three/) }
    if (where === 'No notes') assert.ok(!made.some(x => /Needs three/.test(x.words)))
  }
})

test('slides can be chosen one by one, by number, and by what was done to them', async () => {
  const m = f.locator('#maker'), which = m.getByRole('textbox', { name: /by number/ })
  await which.fill('2-3,5'); await which.press('Enter'); await pause(500); assert.equal(await m.locator('.cell[aria-pressed=true]').count(), 3)
  await m.getByRole('button', { name: /^slide 3/i }).click(); await pause(500); assert.equal(await which.inputValue(), '2, 5')
  await choose('Didn’t stick', 'button'); assert.equal(await which.inputValue(), '2, 4'); await choose('With a doubt', 'button'); assert.equal(await which.inputValue(), '1')
  await m.getByRole('button', { name: 'With a formula' }).click({ modifiers: ['Shift'] }); await pause(500); assert.equal(await which.inputValue(), '1, 2', 'with ⇧ they are added')
})

test('on A4, several to a page, with a title, numbers and a front page', async () => {
  const m = f.locator('#maker'); await choose('With notes', 'button'); await choose('Below it'); await choose('A4, to print'); await choose('2')
  for (const t of [/^Page numbers/, /front page/i]) await m.getByLabel(t).check(); await pause(900)
  const made = await opened(await saveIt()); assert.deepEqual(made.map(x => [x.w, x.h].sort().join()), Array(3).fill('595,842'), 'A4, lying down when that fits better'); assert.match(made[0].words, /Counters[\s\S]*Mod-6 counter/, 'the front page says what is where'); assert.match(made[1].words, /\b2\b/)
  await writeFile(`${OUT}/made-a4.png`, await p.screenshot())
  for (const t of [/^Page numbers/, /front page/i]) await m.getByLabel(t).uncheck(); await choose('Slide size'); await choose('After each slide')
})

test('only notes with some marks, no ink, and dark slides turned light', async () => {
  const m = f.locator('#maker'); await m.getByRole('button', { name: /^Traps?/ }).click(); await pause(900)
  let made = await opened(await saveIt()); assert.equal(made.length, 4, 'three slides, and one white slide with a trap on it'); assert.match(made[3].words, /All zeros/); assert.ok(!/Unused states Unused/.test(made[3].words)); await m.getByRole('button', { name: 'Every note' }).click(); await pause(600)
  const heavy = (await saveIt()).length; await m.getByLabel(/^Your ink on the/).uncheck(); await m.getByLabel(/^Your handwriting/).uncheck(); await pause(700); const bare = (await saveIt()).length; assert.ok(bare < heavy, 'the ink stayed out')
  await m.getByLabel(/^Dark slides turned light/).check(); await pause(1500)
  const dark = await m.locator('canvas[data-i="0"]').evaluate(c => { const x = (c as HTMLCanvasElement).getContext('2d')!.getImageData(20, (c as HTMLCanvasElement).height - 30, 1, 1).data; return x[0] + x[1] + x[2] }); assert.ok(dark > 600, `a black slide is shown light: ${dark}`)
  await PDFDocument.load(await saveIt()); await m.getByLabel(/^Dark slides turned light/).uncheck(); await m.getByLabel(/^Your ink on the/).check(); await m.getByLabel(/^Your handwriting/).check(); await pause(500)
})

test('kept in the library, all of it can still be changed', async () => {
  const m = f.locator('#maker'); await m.getByRole('textbox', { name: /by number/ }).fill('1,4'); await m.getByRole('textbox', { name: /by number/ }).press('Enter'); await m.getByRole('textbox', { name: 'Name' }).fill('Counters, short'); await pause(600)
  await m.getByRole('button', { name: 'Add to the library' }).click(); await f.getByRole('button', { name: 'Open it' }).click({ timeout: 30000 }); await pause(1800)
  f = await inner(p); await f.waitForSelector('#controls:not([hidden])'); await f.evaluate('window.__name = f => f'); await f.waitForSelector('.noted .card'); await pause(400)
  const has = await f.evaluate(() => { const r = window.reader, d = r.doc; return { slides: d.slides(), title: d.meta.title, notes: d.slides().map(s => d.notesOf(s).flatMap(k => d.boardOf(k).cards.map(c => [r.desk.title(c), c.mark]))), ink: r.w.doc.items.map(i => i.anchor.path.includes('+notes') ? 'white' : 'slide').sort() } })
  assert.deepEqual(has, { slides: ['1', '2'], title: 'Counters, short', notes: [[['Mod-6 counter', undefined], ['Needs three flip-flops', 'key'], ['Why not two flip-flops?', 'doubt']], [['Unused states', undefined], ['All zeros stays all zeros', 'trap']]], ink: ['slide', 'white'] })
  await f.locator('.card').first().click({ position: { x: 60, y: 12 } }); await p.keyboard.press('Tab'); await p.keyboard.type('Added in the new one'); await p.keyboard.press('Escape'); await pause(900)
  // The first document is as it was.
  await p.locator('.tab', { hasText: 'Counters' }).first().click(); await pause(700); const first = await inner(p); assert.equal(await first.evaluate(() => window.reader.doc.boardOf(window.reader.doc.notesOf('1')[0]).cards.length), 3)
})

test('one file takes the notes to another Mac, and adds to what is there', async () => {
  await p.locator('#side').getByRole('button', { name: /^Settings/ }).click(); await pause(500)
  const copy = await got(() => p.getByRole('button', { name: 'Save a copy', exact: true }).click()), b = await app(), q = b.page
  const bring = async () => { const [c] = await Promise.all([q.waitForEvent('filechooser'), q.keyboard.press('Control+o')]); await c.setFiles([{ name: 'Kalam.kalam', mimeType: 'application/zip', buffer: copy }]); await pause(2500) }
  await q.context().addInitScript('window.__name = f => f'); await bring()
  const open = async () => { await q.locator('.card').filter({ has: q.getByRole('button', { name: /^Open Counters(?!,)/ }) }).locator('.open').click(); await pause(1500); const g = await inner(q); await g.evaluate('window.__name = f => f'); await g.waitForSelector('.noted .card'); return g }
  const says = (g: Frame) => g.evaluate(() => { const d = window.reader.doc; return d.slides().map(s => d.notesOf(s).reduce((n, k) => n + d.boardOf(k).cards.length, 0)) })
  let g = await open(); assert.deepEqual(await says(g), [3, 1, 0, 2, 0])
  // A note slide taken away here comes back with the copy; what was added here stays.
  await g.evaluate(() => window.goto('3')); await pause(500); await q.keyboard.press('n'); await pause(80); await q.keyboard.type('Only on this Mac'); await q.keyboard.press('Escape'); await pause(1200)
  await q.keyboard.press('Control+w'); await pause(600); await q.locator('#side').getByRole('button', { name: /^Library/ }).click(); await bring(); g = await open(); assert.deepEqual(await says(g), [3, 1, 1, 2, 0]); assert.deepEqual(b.errors, []); await b.close()
})
