// Handwriting turned into words, inside the app. The reading is made up here; test/e2e/mac.test.ts has the Mac do it.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, writeFile } from 'node:fs/promises'
import type { Frame } from 'playwright'
import { reset, write, type Hand, type XY } from '../unit/scribe.ts'
import { app, inner, type App } from './apprig.ts'
import { END, HOME, colours, OUT, pause } from './helpers.ts'

type It = { id: string; type: string; text?: string; size: number; font?: string; color: string; at?: { x: number; y: number }; anchor?: { path: string }; pts?: number[] }
let a: App
/** What the page will be told that each line says. */
const says = (how: string) => a.page.evaluate(`window.says = ${how}`)
const asked = () => a.page.evaluate('window.asked') as Promise<number[][][]>
const said = (n: Frame) => n.locator('.toast.on span').textContent()
const items = async (n: Frame) => { await pause(700); return (await n.evaluate(`(async () => {
  if (window.note) return structuredClone(window.note.w.doc.items)
  const db = await new Promise(r => { const q = indexedDB.open('screen-writer', 1); q.onsuccess = () => r(q.result) }), all = await new Promise(r => { const q = db.transaction('kv').objectStore('kv').getAll(); q.onsuccess = () => r(q.result) })
  return all.filter(v => v && Array.isArray(v.items)).sort((a, b) => b.updated - a.updated)[0].items
})()`)) as It[] }
const draw = async (lines: XY[][]) => { const m = a.page.mouse; for (const l of lines) { await m.move(...l[0]); await m.down(); for (const p of l.slice(1)) await m.move(...p); await m.up() } await pause(150) }
const hand = (text: string, h: Hand) => draw(write(text, h))
const strokes = (text: string) => write(text, { x: 0, y: 0, tall: 1 }).length
const lasso = async (x0: number, y0: number, x1: number, y1: number) => {
  const m = a.page.mouse; await a.page.keyboard.press('s'); await m.move(x0, y0); await m.down(); for (const p of [[x1, y0], [x1, y1], [x0, y1], [x0, y0 + 4]]) await m.move(p[0], p[1], { steps: 6 }); await m.up(); await pause(250)
}
const press = (n: Frame, name: string) => n.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name, exact: true }).click()
/** A new ruled notebook, with a pen in hand. `u` is how many pixels one of its units takes. */
async function book() {
  const p = a.page
  await p.keyboard.press('ControlOrMeta+Shift+n'); await pause(600); if (await p.locator('dialog[open]').count()) await p.keyboard.press('Enter')
  await pause(1500); const n = await inner(p), b = (await n.locator('[data-sheet] canvas:visible').first().boundingBox())!
  await n.getByRole('button', { name: 'Fountain pen' }).first().click(); return { n, x: b.x + 90, y: b.y, u: b.width / 794 }
}

before(async () => { await mkdir(OUT, { recursive: true }); a = await app({ width: 1280, height: 900, reads: true }) })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('words take the place of what was selected, and a formula beside them stays ink', async () => {
  const { n, x, y, u } = await book(), line = (k: number) => y + (112 + 32 * k) * u
  reset(5); await hand('heap sort takes', { x, y: line(0) + 3, tall: 15, messy: 0.8 }); await hand('the same time', { x: x + 7, y: line(2) - 4, tall: 15, messy: 0.8 }); await hand('n = 2', { x: x + 560, y: line(0), tall: 15 })
  const drawn = await items(n)
  await says(`async l => ['Heap sort takes', 'the same time'].slice(0, l.length)`); await lasso(x - 30, line(0) - 45, x + 480, line(2) + 25); await press(n, 'Convert'); await pause(400)
  assert.match((await said(n))!, /^Converted\. Double-click/)
  const now = await items(n), words = now.filter(i => i.type === 'text'), ink = now.filter(i => i.type === 'stroke')
  assert.deepEqual(words.map(w => w.text), ['Heap sort takes', 'the same time']); assert.ok(words.every(w => w.font === 'hand' && w.color === drawn[0].color && w.anchor?.path === drawn[0].anchor?.path), 'in handwritten lettering, the same ink, on the same page')
  assert.equal(new Set(words.map(w => w.size)).size, 1); assert.equal(words[0].at!.x, words[1].at!.x); assert.ok(Math.abs(words[1].at!.y - words[0].at!.y - 64 * u) < 1.5 || Math.abs(words[1].at!.y - words[0].at!.y - 64) < 1.5, 'two printed lines apart')
  assert.deepEqual(ink, drawn.slice(-strokes('n = 2')), 'nothing has touched the formula')
  // What was read is each line's own strokes, in the order they were made.
  assert.deepEqual((await asked()).map(l => l.length), [strokes('heap sort takes'), strokes('the same time')])
  await a.page.screenshot({ path: `${OUT}/converted.png` })
  await a.page.keyboard.press('ControlOrMeta+z'); assert.deepEqual((await items(n)).map(i => i.id).sort(), drawn.map(i => i.id).sort(), 'one undo brings all of it back')
  // Still selected and ready to be used: the words, not the page.
  await a.page.keyboard.press('ControlOrMeta+Shift+z'); await pause(300)
  await a.page.mouse.dblclick(x + 40, line(0) - 8); await pause(300); const box = n.getByRole('textbox', { name: 'Text' }); assert.equal(await box.inputValue(), 'Heap sort takes')
  await box.fill('Heap sort always takes'); await box.press('Escape'); assert.ok((await items(n)).some(i => i.text === 'Heap sort always takes'), 'a mistake can be typed over')
})

test('a line that can’t be read stays as it is, and so does everything when reading fails', async () => {
  const { n, x, y, u } = await book(), line = (k: number) => y + (112 + 32 * k) * u
  await hand('best case', { x, y: line(0), tall: 15 }); await hand('worst case', { x, y: line(2), tall: 15 }); const drawn = await items(n)
  const all = () => lasso(x - 30, line(0) - 45, x + 480, line(2) + 25)
  await says(`async () => { throw new Error('This copy was built without its reader.') }`); await all(); await press(n, 'Convert'); await pause(300)
  assert.equal(await said(n), 'This copy was built without its reader.'); assert.deepEqual(await items(n), drawn)
  await says(`async l => l.map(() => null)`); await press(n, 'Convert'); await pause(300); assert.match((await said(n))!, /couldn’t be read, so it is still ink/); assert.deepEqual(await items(n), drawn)
  await says(`async () => [null, 'worst case']`); await press(n, 'Convert'); await pause(300)
  assert.match((await said(n))!, /One part couldn’t be read and is still ink/); const now = await items(n); assert.deepEqual(now.filter(i => i.type === 'text').map(i => i.text), ['worst case']); assert.equal(now.filter(i => i.type === 'stroke').length, strokes('best case'))
})

test('ink rubbed out while it was being read does not come back as words', async () => {
  const { n, x, y, u } = await book(), at = y + 112 * u
  await hand('best', { x, y: at, tall: 15 }); await hand('case', { x: x, y: at + 64 * u, tall: 15 })
  await says(`l => new Promise(r => { window.go = () => r(['best', 'case']) })`); await lasso(x - 30, at - 45, x + 300, at + 64 * u + 25); await press(n, 'Convert'); await pause(600)
  assert.equal(await said(n), 'Reading your handwriting…'); await a.page.keyboard.press('ControlOrMeta+z'); await pause(100); await a.page.evaluate('window.go()'); await pause(300)
  const now = await items(n); assert.deepEqual(now.filter(i => i.type === 'text').map(i => i.text), ['best'], 'the line that lost a letter is left alone'); assert.equal(now.filter(i => i.type === 'stroke').length, 3)
})

test('over a typed note the words keep to their paragraph, and are pale at night', async () => {
  const p = a.page
  await p.locator('#side').getByRole('button', { name: /^Library/ }).click(); await pause(300); await p.keyboard.press('ControlOrMeta+n'); await pause(900)
  const n = await inner(p); await n.locator('.tiptap').click(); await p.keyboard.type('A state is a promise about the past.\n\n\n\nThe end.'); await pause(300); await p.keyboard.press('ControlOrMeta+e'); await pause(500)
  await n.getByRole('button', { name: 'Fountain pen' }).first().click(); const row = (await n.locator('.tiptap p').nth(2).boundingBox())!
  await hand('two states', { x: row.x + 20, y: row.y + 26, tall: 14 }); await says(`async () => ['Two states']`); await lasso(row.x - 10, row.y - 14, row.x + 340, row.y + 48); await press(n, 'Convert'); await pause(400)
  const [word] = await items(n); assert.equal(word.text, 'Two states'); assert.ok(word.anchor, 'glued to the note')
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(300)
  const ink = async (from: { x: number; y: number }) => { const c = colours(await p.screenshot()); let lo = 255, hi = 0, row_ = 0; for (let y = from.y - 6; y < from.y + 40; y++) for (let x = from.x + 20; x < from.x + 130; x++) { const [r, g, b] = c(x, y), l = 0.2 * r + 0.7 * g + 0.1 * b; if (l < lo) { lo = l; row_ = y } hi = Math.max(hi, l) } return { lo, hi, row: row_ } }
  const was = await ink(row); assert.ok(was.lo < 90, `dark words on pale paper: ${was.lo}`)
  await n.locator('.tiptap p').first().click(); await p.keyboard.press(END); await p.keyboard.type('\nAnother line.\nAnd another.'); await pause(700)
  const moved = (await n.locator('.tiptap p').nth(4).boundingBox())!; assert.ok(moved.y > row.y + 40); assert.ok((await ink(moved)).lo < 90, 'the words went with their paragraph')
  await p.emulateMedia({ colorScheme: 'dark' }); await pause(1300); await writeFile(`${OUT}/converted-night.png`, await p.screenshot()); assert.ok((await ink(moved)).hi > 150, 'pale at night'); await p.emulateMedia({ colorScheme: 'light' })
})

test('on the white slide beside a page, and the words can be given another typeface', async () => {
  const { n } = await book(), p = a.page
  await n.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(700)
  const b = (await n.locator('.sheet.noted').boundingBox())!, x = b.x + 60, at = b.y + 120
  await p.keyboard.press('Escape'); await p.keyboard.press('p'); await pause(200)
  await hand('heap sort', { x, y: at, tall: 15, messy: 0.8 }); await hand('worst case', { x, y: at + 60, tall: 15, messy: 0.8 }); const drawn = await items(n)
  assert.equal(drawn.length, strokes('heap sort') + strokes('worst case')); const home = drawn[0].anchor?.path
  await says(`async () => ['heap sort', 'worst case']`); await lasso(x - 30, at - 50, x + 330, at + 90); await press(n, 'Convert'); await pause(400)
  const words = await items(n); assert.deepEqual(words.map(w => [w.type, w.text]), [['text', 'heap sort'], ['text', 'worst case']]); assert.ok(words.every(w => w.anchor?.path === home), 'they stay on the slide they were written on')
  await a.page.screenshot({ path: `${OUT}/converted-beside.png` })
  // They are still selected, so the next thing to press is what they should look like.
  await press(n, 'Typeface'); await pause(300); await n.getByRole('group', { name: 'Lettering' }).getByRole('button', { name: 'Caveat' }).click(); await pause(900)
  const now = (await items(n)) as (It & { face?: string })[]; assert.ok(now.every(w => w.face === 'caveat' && w.text), JSON.stringify(now.map(w => w.face)))
})

/** The toast's choices. */
const picks = (n: Frame) => n.locator('.toast.on .pick').allTextContents()
const texts = async (n: Frame) => (await items(n)).filter(i => i.type === 'text').map(i => i.text)

test('W turns what was just written into words, and pressed again, what was written before that', async () => {
  const { n, x, y, u } = await book(), line = (k: number) => y + (112 + 32 * k) * u, p = a.page
  await hand('best case', { x, y: line(0), tall: 15 }); await hand('of heap sort', { x, y: line(2), tall: 15 })
  await says(`async l => ['best case', 'of heap sort'].slice(0, l.length)`); await p.keyboard.press('w'); await pause(500)
  assert.deepEqual((await asked()).map(l => l.length), [strokes('best case'), strokes('of heap sort')]); assert.deepEqual(await texts(n), ['best case', 'of heap sort']); assert.match((await said(n))!, /^Converted\.$/)
  // The pen is still in hand, and only what is new is read the next time.
  await hand('is not in place', { x, y: line(4), tall: 15 }); await says(`async l => l.map(() => 'is not in place')`); await p.keyboard.press('w'); await pause(500)
  assert.deepEqual((await asked()).map(l => l.length), [strokes('is not in place')]); assert.equal((await items(n)).filter(i => i.type === 'stroke').length, 0); assert.equal((await texts(n)).length, 3)
  await p.keyboard.press('w'); await pause(300); assert.equal(await said(n), 'There is no handwriting left here to convert.')
  // The button does the same.
  await hand('the end', { x, y: line(6), tall: 15 }); await says(`async l => l.map(() => 'the end')`); await n.getByRole('button', { name: 'Turn what I wrote into neat words' }).click(); await pause(500); assert.equal((await texts(n)).at(-1), 'the end')
  // Ink from an earlier day is one stretch of its own, and what couldn't be read isn't tried again and again.
  await p.keyboard.press('ControlOrMeta+z'); await pause(200); await says(`async l => l.map(() => null)`); await p.keyboard.press('w'); await pause(400); assert.match((await said(n))!, /couldn’t be read/); await p.keyboard.press('w'); await pause(300); assert.match((await said(n))!, /Select it to try again/)
})

test('a doubtful word is changed with one tap, and is read rightly the next time', async () => {
  const { n, x, y, u } = await book(), at = (k: number) => y + (112 + 32 * k) * u, p = a.page
  const read = `async l => l.map(() => ({ text: 'go to the next black', others: ['go to the next block'], picture: 'go to the nent black' }))`
  await hand('go to the next black', { x, y: at(0), tall: 15 }); await says(read); await p.keyboard.press('w'); await pause(900)
  assert.deepEqual(await texts(n), ['go to the next black']); assert.deepEqual(await picks(n), ['black → block']); assert.match((await said(n))!, /Tap to change:/)
  await a.page.screenshot({ path: `${OUT}/picks.png` })
  await n.locator('.toast .pick').click(); await pause(300); assert.deepEqual(await texts(n), ['go to the next block']); assert.deepEqual(await picks(n), [], 'it has been chosen')
  await p.keyboard.press('ControlOrMeta+z'); assert.deepEqual(await texts(n), ['go to the next black'], 'and can be undone'); await p.keyboard.press('ControlOrMeta+Shift+z')
  await hand('go to the next black', { x, y: at(2), tall: 15 }); await p.keyboard.press('w'); await pause(700); assert.deepEqual(await texts(n), ['go to the next block', 'go to the next block'])
  // Typing over a word teaches it as well.
  await hand('see the trie', { x, y: at(4), tall: 15 }); await says(`async l => l.map(() => ({ text: 'see the Bathukamna', others: [], picture: 'see the Bathukamna' }))`); await p.keyboard.press('w'); await pause(500); assert.equal((await texts(n)).at(-1), 'see the Bathukamna')
  await p.keyboard.press('s'); await p.mouse.dblclick(x + 40, at(4) - 6); await pause(300); const box = n.getByRole('textbox', { name: 'Text' }); await box.fill('see the Bathukamma'); await box.press('Escape'); await pause(400); await p.keyboard.press('p')
  await hand('see the trie', { x, y: at(6), tall: 15 }); await p.keyboard.press('w'); await pause(500); assert.equal((await texts(n)).at(-1), 'see the Bathukamma')
})

test('a formula in the middle of a line stays ink', async () => {
  const { n, x, y, u } = await book(), at = y + 112 * u, p = a.page, line = 'heap sort takes (n) at its best'
  await hand(line, { x, y: at, tall: 15 }); const drawn = await items(n)
  await says(`async l => l.length === 1 && l[0].length === ${strokes(line)} ? [{ text: 'heap sort takes On at its best', others: ['h e a p \\\\ s o r t \\\\ O \\\\left( n \\\\right)'] }]
    : l.length === 7 ? ['heap', 'sort', 'takes', { text: 'On', others: ['O \\\\left( n \\\\right)'] }, 'at', 'its', 'best'] : ['heap sort takes', 'at its best']`)
  await p.keyboard.press('w'); await pause(700)
  const now = await items(n), words = now.filter(i => i.type === 'text'); assert.deepEqual(words.map(w => w.text), ['heap sort takes', 'at its best']); assert.match((await said(n))!, /The formula is as you wrote it/)
  const from = strokes('heap sort takes'); assert.deepEqual(now.filter(i => i.type === 'stroke').map(i => i.id), drawn.slice(from, from + strokes('(n)')).map(i => i.id)); assert.equal(words[0].size, words[1].size); assert.ok(Math.abs(words[0].at!.y - words[1].at!.y) < 0.5)
  await a.page.screenshot({ path: `${OUT}/formula.png` })
  // One that is nothing else says so.
  await hand('(n)', { x, y: at + 64 * u, tall: 15 }); await says(`async l => l.map(() => ({ text: 'On', others: ['O \\\\left( n \\\\right)'] }))`); await p.keyboard.press('w'); await pause(500); assert.equal(await said(n), 'That is a formula, so it is still ink.')
})

test('nothing is learnt from a private note', async () => {
  const p = a.page, taught = () => p.evaluate(`(async () => { const db = await new Promise(r => { const q = indexedDB.open('screen-writer', 1); q.onsuccess = () => r(q.result) }); return new Promise(r => { const q = db.transaction('kv').objectStore('kv').get('hand:taught'); q.onsuccess = () => r(JSON.stringify(q.result)) }) })()`) as Promise<string>
  const was = await taught(); assert.match(was, /block/); assert.match(was, /Bathukamma/)
  await p.locator('#side').getByRole('button', { name: /^Tijori/ }).click(); await pause(500); await p.getByLabel('Choose a password').fill('ink under lock'); await p.getByLabel('Type it again').fill('ink under lock'); await p.getByRole('button', { name: 'Make my Tijori' }).click(); await p.locator('.none').waitFor()
  await p.getByRole('button', { name: /New private note|Write a private note|New note/ }).first().click(); await pause(1200)
  const n = await inner(p); assert.match(n.url(), /safe-/); await n.locator('.tiptap').click(); await p.keyboard.press('ControlOrMeta+e'); await pause(500); await n.getByRole('button', { name: 'Fountain pen' }).first().click()
  const b = (await n.locator('.tiptap').boundingBox())!, x = b.x + 40, y = b.y + 90
  await hand('see the trie', { x, y, tall: 15 }); await says(`async l => l.map(() => ({ text: 'my secret plon', others: ['my secret plan'], picture: 'my secret plon' }))`); await p.keyboard.press('w'); await pause(600)
  const got = await n.evaluate('window.note.w.doc.items.map(i => i.text)') as string[]; assert.equal(got.length, 1)
  if ((await picks(n)).length) await n.locator('.toast .pick').first().click(); else { await p.keyboard.press('s'); await p.mouse.dblclick(x + 40, y - 6); await pause(300); const box = n.getByRole('textbox', { name: 'Text' }); await box.fill('my secret plan'); await box.press('Escape') }
  await pause(600); assert.deepEqual(await n.evaluate('window.note.w.doc.items.map(i => i.text)'), ['my secret plan']); assert.equal(await taught(), was)
})

/** How much ink there is in part of the window, and where it lies. */
const inkIn = async (clip: { x: number; y: number; width: number; height: number }) => {
  const shot = (await a.page.screenshot({ clip })).toString('base64')
  return await a.page.evaluate(`(async () => { const i = new Image(); i.src = 'data:image/png;base64,${shot}'; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); const d = c.getImageData(0, 0, i.width, i.height).data; let n = 0, x = 0, y = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 90 && d[k + 2] > 90 && d[k + 2] < 190) { n++; x += (k / 4) % i.width; y += Math.floor(k / 4 / i.width) } return { n, x: x / n, y: y / n } })()`) as { n: number; x: number; y: number }
}

test('a word is corrected where it stands', async () => {
  const { n, x, y, u } = await book(), at = y + 112 * u, p = a.page, clip = { x: x - 8, y: at - 32 * u, width: 420 * u, height: 56 * u }
  await hand('heap sort is not in place', { x, y: at, tall: 15 }); await says(`async l => l.map(() => 'heap sart is not in place')`); await p.keyboard.press('w'); await pause(600)
  // Once with the lettering it comes in, and once with one that sits elsewhere in its box.
  for (const face of ['', 'pacifico']) {
    if (face) { await p.keyboard.press('s'); await p.mouse.click(x + 60, at - 6); await pause(200); await n.getByRole('button', { name: 'Typeface' }).last().click(); await pause(500); await n.getByRole('button', { name: /^Pacifico/ }).first().click(); await pause(600); await p.keyboard.press('Escape'); await p.keyboard.press('p') }
    await p.mouse.move(5, 5); await pause(250); const drawn = await inkIn(clip)
    // The pen is put away, and a double click still does it.
    await n.evaluate('window.reader.w.setMode("browse")'); await pause(150)
    await p.mouse.dblclick(x + 80 * u, at - 6 * u); await pause(300); const box = n.getByRole('textbox', { name: 'Text' }); assert.equal(await box.count(), 1, 'a box has opened')
    const picked = await box.evaluate((e: HTMLTextAreaElement) => e.value.slice(e.selectionStart, e.selectionEnd)); assert.match(picked, /^(sart|sort)$/)
    await box.evaluate((e: HTMLTextAreaElement) => { e.setSelectionRange(0, 0); e.style.caretColor = 'transparent'; e.style.outline = 'none' }); await p.mouse.move(5, 5); await pause(150)
    const typing = await inkIn(clip); assert.ok(Math.abs(typing.n - drawn.n) < drawn.n * 0.12, `the words stand there once: ${typing.n} of ${drawn.n}`); assert.ok(Math.abs(typing.x - drawn.x) < 1.2 && Math.abs(typing.y - drawn.y) < 1.2, `and in the same place: ${JSON.stringify([drawn, typing])}`)
    await box.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(5, 9)); await p.keyboard.type('sort'); await p.keyboard.press('Enter'); await pause(300); assert.equal(await box.count(), 0, 'Return is enough'); assert.deepEqual(await texts(n), ['heap sort is not in place'])
    await pause(200); assert.ok((await inkIn(clip)).n > drawn.n * 0.8, 'and they are drawn again'); await n.evaluate('window.reader.w.setMode("draw")')
  }
})

test('the list of typefaces leaves the writing under it whole when it closes', async () => {
  const { n, x, y, u } = await book(), p = a.page, at = (k: number) => y + (112 + 32 * k) * u, clip = { x: x - 8, y: at(0) - 32 * u, width: 560 * u, height: 130 * u }
  await hand('heap sort is not in place', { x: x + 90 * u, y: at(0), tall: 15 }); await hand('it is not stable either', { x: x + 90 * u, y: at(2), tall: 15 }); await p.mouse.move(5, 5); await pause(300); const all = await inkIn(clip)
  // Type on the page further down, and choose another typeface from the bar above.
  await p.keyboard.press('t'); await p.mouse.click(x, at(8)); await pause(900); await p.keyboard.type('topic'); await p.keyboard.press(`Shift+${HOME}`); await pause(200)
  await n.locator('#notebar').getByRole('button', { name: 'Typeface' }).click(); await pause(1600); assert.ok((await inkIn(clip)).n < all.n * 0.9, 'the list lies over the writing')
  const one = n.locator('.menu .faces').getByRole('menuitemradio', { name: /^Kalam/ }); await one.scrollIntoViewIfNeeded(); await pause(200); await one.click()
  const now = await inkIn(clip); assert.equal(await n.locator('.menu').count(), 0); assert.ok(now.n > all.n * 0.97, `${now.n} of ${all.n} is there at once`)
})

test('where nothing can read, it isn’t offered', async () => {
  const b = await app({ width: 1280, height: 900 }), was = a
  a = b
  try { const { n, x, y, u } = await book(), at = y + 112 * u; await hand('best', { x, y: at, tall: 15 }); await lasso(x - 30, at - 45, x + 300, at + 25); const acts = n.getByRole('toolbar', { name: 'Selection' }).getByRole('button'); assert.deepEqual(await acts.allTextContents(), ['Neaten', 'Colour', 'Copy', 'To front', 'To back', 'Delete']) } finally { a = was; await b.close() }
})
