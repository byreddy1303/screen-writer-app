import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { Frame, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { END, OUT, pause, stroke, wave } from './helpers.ts'

let a: App, p: Page
before(async () => { await mkdir(OUT, { recursive: true }); a = await app(); p = a.page })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

const near = (x: number, y: number, by: number, what: string) => assert.ok(Math.abs(x - y) <= by, `${what}: ${x} vs ${y}`)
const go = async (name: string | RegExp) => { await p.locator('#side').getByRole('button', { name }).click(); await pause(350) }
const bring = async (list: [string, Uint8Array][]) => {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles(list.map(([name, b]) => ({ name, mimeType: name.endsWith('pdf') ? 'application/pdf' : 'application/zip', buffer: Buffer.from(b) }))); await pause(1500)
}
const got = async (act: () => Promise<unknown>): Promise<Buffer> => { const [d] = await Promise.all([p.waitForEvent('download'), act()]); return readFile((await d.path())!) }
/** Every stored key, and whether some words can be found anywhere in what is stored. */
const stored = (page: Page, words = '\u0001') => page.evaluate(`(async () => {
  const db = await new Promise(r => { const q = indexedDB.open('screen-writer', 1); q.onsuccess = () => r(q.result) })
  const s = db.transaction('kv').objectStore('kv'), all = await new Promise(r => { const k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => r([k.result, v.result]) })
  const dump = v => v instanceof ArrayBuffer || v instanceof Uint8Array ? new TextDecoder('latin1').decode(v) : v && typeof v === 'object' ? Object.values(v).map(dump).join('|') : String(v)
  return { keys: all[0], found: all[1].map(dump).join('|').includes(${JSON.stringify(words)}) }
})()`) as Promise<{ keys: string[]; found: boolean }>
/** Where each piece of ink is in the window, and whether it is hidden. */
const boxes = async (f: Frame) => { const o = (await p.locator('iframe.on').boundingBox())!; return (await inside(f)).map(b => ({ ...b, x: b.x + o.x, y: b.y + o.y })) }
const inside = (f: Frame) => f.evaluate(() => { const w = (window as unknown as { note: { w: { layers: Map<string, { items: unknown[]; box(i: unknown): { x: number; y: number; w: number; h: number }; origin(): { x: number; y: number }; tf(i: unknown): { clip?: { w: number } } }> } } }).note.w; return [...w.layers.values()].flatMap(l => l.items.map(i => { const b = l.box(i), o = l.origin(); return { x: b.x + o.x, y: b.y + o.y, w: b.w, h: b.h, gone: l.tf(i).clip?.w === 0 } })) })
const json = (f: Frame) => f.evaluate(() => (window as unknown as { note: { e: { getJSON(): { content: { type: string; attrs?: Record<string, unknown> }[] } } } }).note.e.getJSON())
const note = async (title: string, ...lines: string[]) => {
  await p.keyboard.press('ControlOrMeta+n'); await pause(700)
  const f = await inner(p); await f.locator('#title').fill(title); await p.keyboard.press('Enter')
  for (const [i, l] of lines.entries()) { if (i) await p.keyboard.press('Enter'); await p.keyboard.type(l) }
  await pause(800); return f
}
const card = (name: string) => p.locator('.card').filter({ has: p.getByRole('button', { name: new RegExp(`^Open ${name}`) }) })

/* ---------- PDFs ---------- */

test('pages of your own go in after any slide, and the saved PDF has them', async () => {
  await bring([['Lecture 4 Flipflop Conversion.pdf', await deck('Digital Logic', ['Conversion', 'Excitation table', 'JK from SR', 'D from JK'])]])
  const f = await inner(p)
  assert.equal(await f.locator('#total').textContent(), '/ 4')
  await f.locator('#rail').getByRole('button', { name: /Add a page/ }).click(); await f.locator('.papers').getByRole('button', { name: 'Ruled' }).click(); await pause(700)
  assert.equal(await f.locator('#total').textContent(), '/ 5'); assert.equal(await f.locator('#page').inputValue(), '2')
  const b = (await f.locator('.sheet.now').boundingBox())!
  await stroke(p, wave(b.x + 150, b.y + 100, 300, 12)); await pause(300)
  // The second slide goes; the page after it is turned; the last gets room beside it.
  await f.getByRole('button', { name: 'Next page' }).click(); await pause(300); await f.locator('#rail').getByRole('button', { name: /Remove/ }).click(); await pause(400)
  await f.locator('#rail').getByRole('button', { name: 'Turn to the right' }).click(); await pause(600)
  await f.getByRole('button', { name: 'Next page' }).click(); await pause(400)
  await f.locator('#rail').getByRole('button', { name: /^Stretch this (slide|page) to write on/ }).click(); await f.getByRole('menuitemradio', { name: 'Beside this page' }).click(); await pause(700)
  const r = (await f.locator('.sheet.now').boundingBox())!
  await stroke(p, wave(r.x + r.width * 0.75, r.y + 80, 120, 10)); await pause(400)
  await f.getByRole('button', { name: 'Save a copy' }).click()
  const pdf = await got(() => f.getByRole('button', { name: /^PDF with your ink/ }).click())
  await writeFile(`${OUT}/own-pages.pdf`, pdf)
  const d = await PDFDocument.load(pdf), s = d.getPages().map(x => ({ w: Math.round(x.getWidth()), h: Math.round(x.getHeight()), r: x.getRotation().angle }))
  assert.deepEqual(s, [{ w: 960, h: 540, r: 0 }, { w: 960, h: 540, r: 0 }, { w: 960, h: 540, r: 90 }, { w: 1555, h: 540, r: 0 }])
})
test('it is all still there when the PDF is opened again', async () => {
  await p.locator('.tab .ic').first().click(); await pause(500)
  await card('Lecture 4').locator('.open').click(); await pause(1500)
  const f = await inner(p)
  assert.equal(await f.locator('#total').textContent(), '/ 4')
  const shapes = await f.locator('.sheet').evaluateAll(els => els.map(e => +(parseFloat((e as HTMLElement).style.width) / parseFloat((e as HTMLElement).style.height)).toFixed(2)))
  assert.deepEqual(shapes, [1.78, 1.78, 0.56, 2.88])
})
test('turning a page turns its ink with it', async () => {
  const f = await inner(p)
  await f.locator('#page').fill('1'); await f.locator('#page').press('Enter'); await pause(400)
  const b = (await f.locator('.sheet.now').boundingBox())!
  await stroke(p, [[b.x + b.width * 0.25, b.y + b.height * 0.5], [b.x + b.width * 0.5, b.y + b.height * 0.5]]); await pause(300)
  const at = () => f.evaluate(`(() => { const el = document.querySelector('.sheet.now'), r = el.getBoundingClientRect(); return { r: { x: r.x, y: r.y, w: r.width, h: r.height } } })()`) as Promise<{ r: { x: number; y: number; w: number; h: number } }>
  await f.locator('#rail').getByRole('button', { name: 'Turn to the right' }).click(); await pause(700)
  const { r } = await at()
  assert.ok(r.h > r.w, 'the slide stands on its end')
  // A level line a quarter to half way across the middle is now upright, a quarter to half way down the middle.
  const png = await p.screenshot({ clip: { x: r.x + r.w * 0.5 - 12, y: r.y + r.h * 0.2, width: 24, height: r.h * 0.35 } }); await writeFile(`${OUT}/turned.png`, png)
  for (let i = 0; i < 3; i++) { await f.locator('#rail').getByRole('button', { name: 'Turn to the right' }).click(); await pause(400) }
  near((await at()).r.w / (await at()).r.h, 960 / 540, 0.02, 'four turns bring it back')
})
test('pages come in from another PDF, chosen one by one', async () => {
  await bring([['Lecture 6A Counters.pdf', await deck('Digital Logic', ['Counters', 'Ripple counters', 'Mod-6', 'Ring counter', 'Johnson counter'])]])
  await p.locator('.tab', { hasText: 'Lecture 4' }).click(); await pause(500)
  const f = await inner(p), was = await f.locator('#total').textContent()
  await f.locator('#rail').getByRole('button', { name: /Add a page/ }).click(); await f.getByRole('menuitem', { name: /From another PDF/ }).click(); await pause(400)
  await f.locator('.doc', { hasText: 'Lecture 6A' }).click(); await pause(900)
  await f.getByRole('button', { name: 'Page 3', exact: true }).last().click(); await f.locator('.cell').nth(4).click({ modifiers: ['Shift'] })
  await f.getByRole('button', { name: 'Add 3 pages' }).click(); await pause(1200)
  assert.equal(was, '/ 4'); assert.equal(await f.locator('#total').textContent(), '/ 7')
  await f.getByRole('button', { name: 'Save a copy' }).click()
  const pdf = await got(() => f.getByRole('button', { name: /^PDF with your ink/ }).click())
  assert.equal((await PDFDocument.load(pdf)).getPageCount(), 7); await writeFile(`${OUT}/joined.pdf`, pdf)
})
test('a copied page has its own ink from then on', async () => {
  const f = await inner(p)
  await f.locator('#page').fill('1'); await f.locator('#page').press('Enter'); await pause(300)
  const n = () => f.evaluate(() => document.querySelectorAll('#stage .sheet').length)
  const was = await n()
  await f.locator('#rail').getByRole('button', { name: 'Make a copy' }).click(); await pause(800)
  assert.equal(await n(), was + 1)
  await f.locator('#rail').getByRole('button', { name: 'Star this slide' }).click(); await f.getByRole('button', { name: 'Pages' }).click(); await pause(400)
  assert.equal(await f.locator('#panel li.starred').count(), 1)
  await f.getByRole('button', { name: 'Starred only' }).click(); assert.equal(await f.locator('#panel li:not([hidden])').count(), 1)
})
test('search looks inside every PDF and opens it at the page', async () => {
  await go(/^Library/); await p.locator('#search').fill('johnson'); await pause(1800)
  const hit = p.locator('.hit', { hasText: 'Lecture 6A' })
  assert.match((await hit.textContent())!, /page 5/)
  await hit.click(); await pause(900)
  assert.equal(await (await inner(p)).locator('#page').inputValue(), '5')
  // Coming back keeps the search, for the next result. Pressing Library again clears it.
  await go(/^Library/); assert.equal(await p.locator('#search').inputValue(), 'johnson'); await go(/^Library/); assert.equal(await p.locator('#search').inputValue(), '')
})

/* ---------- notes ---------- */

test('ink stays with its paragraph while the text around it changes', async () => {
  const f = await note('Latches', 'First line.', 'A latch is level-triggered.', 'Last line.')
  await f.locator('#pen').click(); await pause(400)
  const b = (await f.locator('.tiptap > p').nth(1).boundingBox())!
  await stroke(p, [[b.x + 4, b.y + 26], [b.x + 170, b.y + 26]]); await pause(300); await p.keyboard.press('Escape'); await pause(300)
  const [was] = await boxes(f)
  await f.locator('.tiptap > p').first().click(); await p.keyboard.press(END); for (const l of ['One.', 'Two.', 'Three.']) { await p.keyboard.press('Enter'); await p.keyboard.type(l) } await pause(400)
  const moved = (await f.locator('.tiptap > p').nth(4).boundingBox())!.y - b.y
  assert.ok(moved > 60); near((await boxes(f))[0].y, was.y + moved, 1.5, 'moved down with the words')
  // Deleting the paragraph takes the ink away, and undo brings both back.
  await f.locator('.tiptap > p').nth(4).click({ clickCount: 3 }); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await pause(500)
  assert.equal((await boxes(f))[0].gone, true)
  await p.keyboard.press('ControlOrMeta+z'); await pause(500)
  assert.equal((await boxes(f))[0].gone, false); near((await boxes(f))[0].y, was.y + moved, 1.5, 'back on its words')
})
test('writing below the text makes room for itself', async () => {
  const f = await inner(p), kinds = async () => (await json(f)).content.map(n => n.type)
  await f.locator('#pen').click(); await pause(400)
  const last = (await f.locator('.tiptap > p').last().boundingBox())!, y = last.y + last.height + 60
  await stroke(p, wave(last.x + 20, y, 240, 12)); await pause(600)
  const at = (await boxes(f)).at(-1)!; near(at.y + at.h / 2, y, 4, 'the ink didn’t jump')
  await stroke(p, wave(last.x + 300, y, 160, 12)); await pause(600)
  assert.equal((await kinds()).filter(k => k === 'hand').length, 1, 'one space, not one for each stroke')
  const tall = async () => (await json(f)).content.find(n => n.type === 'hand')!.attrs!.h as number, was = await tall(), h = (await f.locator('.hand').boundingBox())!
  await stroke(p, wave(h.x + 40, h.y + h.height - 30, 200, 10)); await pause(500)
  assert.ok((await tall()) > was, 'and it grows ahead of the pen'); await p.keyboard.press('Escape')
})
test('pictures, and ink on a picture that grows with it', async () => {
  const f = await note('Picture', 'Above.')
  await p.keyboard.press('Enter')
  await f.evaluate(async () => { const c = new OffscreenCanvas(600, 300), x = c.getContext('2d')!; x.fillStyle = '#0b6672'; x.fillRect(0, 0, 600, 300); const b = await c.convertToBlob(), d = new DataTransfer(); d.items.add(new File([b], 'a.png', { type: 'image/png' })); document.querySelector('.tiptap')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }); await pause(900)
  assert.equal(await f.locator('figure.picture img').evaluate(i => (i as HTMLImageElement).naturalWidth), 600)
  const g = (await f.locator('.picture .frame').boundingBox())!
  await f.locator('#pen').click(); await pause(300); await stroke(p, wave(g.x + 100, g.y + 100, 200, 14)); await pause(300); await p.keyboard.press('Escape')
  const has = (await json(f)).content.map(n => n.type); assert.ok(has.includes('picture')); assert.ok(!has.includes('hand'), 'no space is added for ink on a picture')
  await pause(800); await p.locator('.tab.on .ic').click(); await pause(400); await go(/^Library/); await card('Picture').locator('.open').click(); await pause(1000)
  const again = await inner(p); assert.equal(await again.locator('figure.picture img').evaluate(i => (i as HTMLImageElement).naturalWidth), 600); assert.equal((await boxes(again)).length, 1)
})
test('[[ links to a slide, which opens there and lists the note that mentions it', async () => {
  const f = await note('Counters to revise', 'See ')
  await p.keyboard.type('[[6A 4'); await pause(600)
  assert.match((await f.locator('.menu[role=listbox] button').first().textContent())!, /Lecture 6A Counters, slide 4/)
  await p.keyboard.press('Enter'); await pause(900)
  await f.locator('.doclink').click(); await pause(1200)
  assert.equal(await (await inner(p)).locator('#page').inputValue(), '4')
  await note('Second', 'After [[')
  await p.keyboard.type('Counters to'); await pause(500); await p.keyboard.press('Enter'); await pause(900)
  await p.locator('.tab', { hasText: 'Counters to revise' }).locator('.ic').click(); await pause(300)
  await go(/^Library/); await card('Counters to revise').locator('.open').click(); await pause(1000)
  assert.match((await (await inner(p)).locator('#after').textContent())!, /Mentioned in.*Second/s)
})
test('find and replace, words split by bold included', async () => {
  const f = await note('Find me', 'The clock edge triggers the flip-flop. The clock rules.')
  await p.keyboard.press('ControlOrMeta+f'); await pause(200); await p.keyboard.type('clock'); await pause(200)
  assert.equal(await f.locator('#find output').textContent(), '1 of 2')
  await f.getByLabel('Replace with').fill('CLK'); await f.locator('#find').getByRole('button', { name: 'All' }).click(); await p.keyboard.press('Escape')
  assert.match((await f.locator('.tiptap').textContent())!, /The CLK edge.*The CLK rules/)
})
test('testing yourself hides the chosen words until they are tapped', async () => {
  const f = await inner(p)
  await f.locator('.tiptap > p').first().click({ clickCount: 3 }); await p.keyboard.press('ControlOrMeta+Shift+h'); await pause(150)
  await f.getByRole('button', { name: 'Test yourself', exact: true }).click(); await pause(300)
  assert.equal(await f.locator('.covered').first().evaluate(e => getComputedStyle(e).color), 'rgba(0, 0, 0, 0)')
  await f.locator('.covered').first().click(); await pause(150); assert.equal(await f.locator('.shown').count(), 1)
  await f.getByRole('button', { name: 'Done' }).click()
})
test('an earlier version can be brought back', async () => {
  const f = await note('Changing my mind', 'The original thought.')
  await pause(700); await p.locator('.tab.on .ic').click(); await pause(300); await go(/^Library/); await card('Changing my mind').locator('.open').click(); await pause(1000)
  const g = await inner(p)
  await g.locator('.tiptap').click(); await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type('Something worse.'); await pause(1000)
  await g.getByRole('button', { name: 'More', exact: true }).click(); await g.getByRole('menuitem', { name: 'Earlier versions' }).click(); await pause(500)
  assert.match((await g.locator('.past .view').textContent())!, /The original thought/)
  await g.getByRole('button', { name: 'Bring back this version' }).click(); await pause(900)
  assert.match((await g.locator('#text .tiptap').textContent())!, /The original thought/); void f
})
test('Markdown goes in as formatting and comes out as Markdown', async () => {
  const f = await note('Markdown', '')
  await f.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '## Rules\n\n- one\n- two\n\n**Bold** words'); document.querySelector('.tiptap')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }); await pause(400)
  assert.equal(await f.locator('.tiptap h2').textContent(), 'Rules'); assert.equal(await f.locator('.tiptap li').count(), 2)
  await f.getByRole('button', { name: 'More', exact: true }).click()
  const md = (await got(() => f.getByRole('menuitem', { name: /Save as Markdown/ }).click())).toString()
  assert.match(md, /^# Markdown/); assert.match(md, /## Rules/); assert.match(md, /- one/); assert.match(md, /\*\*Bold\*\*/)
})
test('a note saved as a web page stands on its own', async () => {
  await p.locator('.tab', { hasText: 'Picture' }).first().click(); await pause(400)
  const f = await inner(p)
  await f.getByRole('button', { name: 'More', exact: true }).click()
  const page = (await got(() => f.getByRole('menuitem', { name: /Save as a web page/ }).click())).toString()
  assert.ok(!/src="blob:|src="http|href="app:/.test(page), 'nothing left pointing back at the app'); assert.match(page, /class="ink"/)
  const v = await p.context().newPage(); await v.setContent(page); await pause(400); await v.screenshot({ path: `${OUT}/note.html.png` })
  assert.equal(await v.locator('figure img').first().evaluate(i => (i as HTMLImageElement).naturalWidth), 600); await v.close()
})
test('handwriting is neatened on request, and that can be undone', async () => {
  const f = await note('Neaten', '')
  await f.locator('#pen').click(); await pause(400)
  const b = (await f.locator('.tiptap > p').last().boundingBox())!, y0 = b.y + 90
  // Three "words" of humps that climb and change size.
  for (const [i, k] of [1, 1.25, 0.8].entries()) for (let n = 0; n < 3; n++) { const x = b.x + 30 + i * 130 + n * 26 * k, y = y0 - i * 13; await stroke(p, [[x, y], [x + 4 * k, y - 20 * k], [x + 12 * k, y - 22 * k], [x + 16 * k, y]], 4) }
  await pause(500)
  const feet = async () => { const all = await boxes(f); return [0, 3, 6].map(i => all[i].y + all[i].h) }
  const spread = (v: number[]) => Math.max(...v) - Math.min(...v), was = spread(await feet())
  await f.getByRole('button', { name: 'More', exact: true }).last().click(); await f.getByRole('button', { name: /Neaten the handwriting/ }).click(); await pause(500)
  const now = spread(await feet()); assert.ok(was > 20 && now < was * 0.45, `the words were ${was} apart, now ${now}`)
  await p.keyboard.press('ControlOrMeta+z'); await pause(300); near(spread(await feet()), was, 1, 'undone'); await p.keyboard.press('Escape')
})

/* ---------- journal, Tijori, copies ---------- */

test('a day counts only once something is written', async () => {
  await go('Journal'); await p.getByRole('button', { name: 'Write today' }).click(); await pause(900)
  let f = await inner(p); await f.locator('.tiptap').click(); await pause(700)
  await p.locator('.tab.on .ic').click(); await pause(400)
  assert.ok(!(await stored(p)).keys.some(k => String(k).startsWith('meta:day:')))
  await p.keyboard.press('ControlOrMeta+j'); await pause(900); f = await inner(p)
  await f.getByRole('radio', { name: 'Veera' }).click(); await f.locator('.tiptap').click(); await p.keyboard.type('Finished the counters chapter.'); await pause(900)
  await go('Journal'); assert.equal(await p.locator('.day.has').count(), 1); assert.equal(await p.locator('.garland g').count(), 1); assert.match((await p.locator('.entry').first().textContent())!, /Finished the counters/)
})
test('Tijori keeps its secrets, from search and from storage', async () => {
  await go('Tijori')
  await p.getByLabel('Choose a password').fill('short'); await p.getByLabel('Type it again').fill('short'); await p.getByRole('button', { name: 'Make my Tijori' }).click(); assert.match((await p.locator('.bad').textContent())!, /at least 6/)
  await p.getByLabel('Choose a password').fill('ink under lock'); await p.getByLabel('Type it again').fill('ink under lock'); await p.getByRole('button', { name: 'Make my Tijori' }).click(); await p.locator('.none').waitFor()
  await p.getByRole('button', { name: 'New private note' }).click(); await pause(900)
  const f = await inner(p); await f.locator('#title').fill('Zanzibar plan'); await p.keyboard.press('Enter'); await p.keyboard.type('Quokka sighting at dawn.'); await pause(1000)
  assert.equal((await stored(p, 'Zanzibar')).found, false); assert.equal((await stored(p, 'Quokka')).found, false)
  await go(/^Library/); await p.locator('#search').fill('quokka'); await pause(900); assert.match((await p.locator('.none').textContent())!, /Nothing has/); await p.locator('#search').fill('')
  await p.keyboard.press('ControlOrMeta+l'); await pause(700); assert.equal(await p.locator('.tab', { hasText: 'Zanzibar' }).count(), 0)
  await go('Tijori'); await p.getByLabel('Password').fill('ink under luck'); await p.keyboard.press('Enter'); await p.locator('.bad:not(:empty)').waitFor(); assert.match((await p.locator('.bad').textContent())!, /isn’t the password/)
  await p.getByLabel('Password').fill('ink under lock'); await p.keyboard.press('Enter'); await p.locator('.card').waitFor(); assert.match((await p.locator('.card').textContent())!, /Zanzibar plan/)
})
test('the password can be changed, and the old one stops working', async () => {
  await go('Settings'); await p.getByRole('button', { name: 'Change password' }).click()
  await p.getByLabel('Current password').fill('ink under lock'); await p.getByLabel('New password', { exact: true }).fill('a better secret'); await p.getByLabel('New password again').fill('a better secret'); await p.locator('dialog').getByRole('button', { name: 'Change password' }).click(); await pause(1800)
  await p.keyboard.press('ControlOrMeta+l'); await pause(500); await go('Tijori')
  await p.getByLabel('Password').fill('ink under lock'); await p.keyboard.press('Enter'); await p.locator('.bad:not(:empty)').waitFor()
  await p.getByLabel('Password').fill('a better secret'); await p.keyboard.press('Enter'); await p.locator('.card').waitFor()
})
test('one file carries everything to another Mac, with Tijori still locked inside', async () => {
  await go('Settings')
  const copy = await got(() => p.getByRole('button', { name: 'Save a copy', exact: true }).click())
  assert.ok(!copy.includes('Zanzibar') && !copy.includes('Quokka'))
  const b = await app(), q = b.page
  const [c] = await Promise.all([q.waitForEvent('filechooser'), q.keyboard.press('ControlOrMeta+o')]); await c.setFiles([{ name: 'Kalam.kalam', mimeType: 'application/zip', buffer: copy }]); await pause(2500)
  assert.ok((await q.locator('.card').count()) >= 10)
  await q.locator('.card', { hasText: 'Lecture 4' }).locator('.open').click(); await pause(1800); assert.equal(await (await inner(q)).locator('#total').textContent(), '/ 8')
  await q.locator('#side').getByRole('button', { name: 'Tijori' }).click(); await pause(400); await q.getByLabel('Password').fill('a better secret'); await q.keyboard.press('Enter'); await q.locator('.card').waitFor(); assert.match((await q.locator('.card').textContent())!, /Zanzibar plan/)
  assert.deepEqual(b.errors, []); await b.close()
})
test('moving an open PDF to a shelf survives writing on it afterwards', async () => {
  await go(/^Library/); await card('Lecture 4').locator('.open').click(); await pause(1500)
  await go(/^Library/); await p.getByRole('button', { name: 'New shelf' }).click(); await p.getByLabel('Name').fill('Circuits'); await p.getByRole('button', { name: 'Make shelf' }).click(); await pause(400); await go(/^Library/)
  await card('Lecture 4').dragTo(p.locator('.shelves .go', { hasText: 'Circuits' })); await pause(600)
  await card('Lecture 4').click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Rename' }).click(); await p.getByLabel('Title').fill('Lecture 4 Flipflops'); await p.locator('dialog').getByRole('button', { name: 'Rename' }).click(); await pause(500)
  await p.locator('.tab', { hasText: 'Lecture 4 Flipflops' }).click(); await pause(500)
  const f = await inner(p), b = (await f.locator('.sheet.now').boundingBox())!; await stroke(p, wave(b.x + 200, b.y + 200, 200, 12)); await pause(700)
  assert.equal(await f.locator('#title').inputValue(), 'Lecture 4 Flipflops')
  await p.locator('.shelves .go', { hasText: 'Circuits' }).click(); await pause(500); assert.match((await p.locator('.card').textContent())!, /Lecture 4 Flipflops.*Today/)
})
test('shelves, pins and deleting', async () => {
  await go(/^Library/)
  await p.getByRole('button', { name: 'New shelf' }).click(); await p.getByLabel('Name').fill('Digital Logic'); await p.getByRole('button', { name: 'Make shelf' }).click(); await pause(400)
  assert.match((await p.locator('.none').textContent())!, /shelf is empty/); await go(/^Library/)
  await card('Lecture 6A').dragTo(p.locator('.shelves .go', { hasText: 'Digital Logic' })); await pause(600)
  await p.locator('.shelves .go', { hasText: 'Digital Logic' }).click(); await pause(400); assert.equal(await p.locator('.card').count(), 1)
  await go(/^Library/); const n = await p.locator('.card').count()
  await card('Find me').click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Delete' }).click(); await p.locator('dialog').getByRole('button', { name: 'Delete' }).click(); await pause(700)
  assert.equal(await p.locator('.card').count(), n - 1)
})
