// Typing straight on the pages of a notebook, in among the handwriting, with everything a white note slide has.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { Frame, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { HOME, OUT, pause, stroke } from './helpers.ts'

let a: App, p: Page, f: Frame
interface One { id: string; x: number; y: number; w: number; wide?: number; h: number; fit?: boolean; mark?: string; size?: number; ink?: string; box?: boolean; done?: boolean; min?: boolean; doc: unknown }
const cards = (k = '1') => f.evaluate(`reader.doc.boardOf('${k}').cards`) as Promise<One[]>, says = (c: One) => (JSON.stringify(c.doc).match(/"text":"([^"]*)"/g) ?? []).map(t => t.slice(8, -1)).join('|')
const run = <T,>(js: string) => f.evaluate(js) as Promise<T>, links = (k = '1') => run<{ a: string; b: string }[]>(`reader.doc.boardOf('${k}').links`)
const paste = (html: string, text = 'x') => run(`(() => { const d = new DataTransfer(); d.setData('text/html', ${JSON.stringify(html)}); d.setData('text/plain', ${JSON.stringify(text)}); (document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) })()`)
const card = (text: string) => f.locator('.typed .card').filter({ hasText: text })
async function notebook(title: string) {
  await p.keyboard.press('ControlOrMeta+Shift+N'); await pause(300); await p.locator('dialog.newbook input').fill(title); await p.getByRole('button', { name: 'Make notebook' }).click(); await pause(900)
  f = await inner(p); await f.waitForSelector('#controls:not([hidden])'); await run('new Promise(ok => { const t = setInterval(() => { if (reader.desk) { clearInterval(t); ok(1) } }, 30) })'); await pause(250)
}
/** How far the letters of a card's first line stand over a line of the paper, in page units. Nought is right on it. */
const over = (text: string, gap = 32, from = 112) => card(text).evaluate((el, [g, first]) => {
  const w = document.createTreeWalker(el.querySelector('.text')!, NodeFilter.SHOW_TEXT), n = w.nextNode()!, r = document.createRange(); r.selectNodeContents(n)
  const b = r.getClientRects()[0], s = getComputedStyle(n.parentElement!), c = document.createElement('canvas').getContext('2d')!; c.font = `100px ${s.fontFamily}`
  const m = c.measureText('x'), base = b.top + (b.height * m.fontBoundingBoxAscent) / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent), sheet = el.closest('.sheet')!.getBoundingClientRect(), z = sheet.width / 794
  return ((((first - (base - sheet.top) / z) % g) + g) % g)
}, [gap, from])
const onLine = async (text: string, gap?: number, from?: number) => { const d = await over(text, gap, from); assert.ok(d > 0.5 && d < 8, `“${text}” stands ${d.toFixed(1)} over its line`) }

before(async () => { await mkdir(OUT, { recursive: true }); a = await app({ width: 1440, height: 900, print: true }); p = a.page; await notebook('Digital Logic') })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('the text tool types on the page itself, sits on the lines, and stays in hand', async () => {
  await stroke(p, [[500, 300], [560, 320], [620, 300], [700, 330]]); await pause(200)
  await p.keyboard.press('t'); await p.mouse.click(600, 424); await pause(250)
  await p.keyboard.type('Flip-flops hold '); await p.keyboard.press('ControlOrMeta+b'); await p.keyboard.type('one bit'); await p.keyboard.press('ControlOrMeta+b'); await p.keyboard.press('Enter'); await p.keyboard.type('- edge triggered'); await pause(150)
  assert.equal(await f.locator('#notebar .write').isVisible(), true, 'with everything to do while typing at hand')
  await p.mouse.click(1100, 700); await pause(250)
  const [c, ...rest] = await cards(); assert.equal(rest.length, 0); assert.match(JSON.stringify(c.doc), /"bold"/); assert.match(JSON.stringify(c.doc), /bulletList/); assert.ok(c.fit && c.wide! < 300 && c.w > 400, `only as wide as it is: ${c.wide} of ${c.w}`)
  assert.deepEqual(await run('[reader.w.mode, reader.w.prefs.tool]'), ['draw', 'text']); assert.equal(c.ink, '#1d2f8f', 'in the colour of the text tool'); await onLine('Flip-flops')
  assert.equal(await run('reader.w.doc.items.length'), 1, 'and it is no ink'); assert.deepEqual(await run('reader.doc.meta.typed'), ['1'])
  // Pressed again with the same tool, it is written in where it was pressed. Escape goes back to the tool as well.
  const b = (await card('Flip-flops').boundingBox())!; await p.mouse.click(b.x + 26, b.y + 22); await pause(250); await p.keyboard.press(HOME); await p.keyboard.type('All '); await p.keyboard.press('Escape'); await pause(200)
  assert.match(says((await cards())[0]), /^All Flip-flops/); assert.equal((await cards()).length, 1); assert.deepEqual(await run('[reader.w.mode, reader.w.prefs.tool, document.querySelector("#notebar").hidden]'), ['draw', 'text', true])
  // Nothing written, nothing kept.
  await p.mouse.click(700, 620); await pause(200); await p.keyboard.press('Escape'); await pause(200); assert.equal((await cards()).length, 1)
  await p.screenshot({ path: `${OUT}/onpage-text.png` })
})

test('with the pen down it takes keys, branches, marks and undo, like the notes beside a slide', async () => {
  await p.keyboard.press('Escape'); await pause(150); assert.equal(await f.locator('#notebar').isVisible(), true)
  await p.keyboard.press('n'); await pause(200); await p.keyboard.type('# Latches'); await p.keyboard.press('Shift+Tab'); await pause(200); await p.keyboard.type('SR latch'); await p.keyboard.press('Tab'); await pause(200); await p.keyboard.type('Level triggered'); await p.keyboard.press('Shift+Tab'); await pause(200); await p.keyboard.type('Needs no clock'); await p.keyboard.press('Escape'); await pause(300)
  const all = await cards(), id = (t: string) => all.find(c => says(c).startsWith(t))!.id
  assert.equal(all.length, 5); assert.ok(all.find(c => says(c) === 'Latches')!.y > all[0].y + all[0].h - 20, 'under what was there')
  const l = await links(); assert.ok(l.some(x => x.a === id('SR latch') && x.b === id('Level triggered')) && l.some(x => x.a === id('SR latch') && x.b === id('Needs no clock'))); assert.equal(await f.locator('.typed .lines [data-line]').count(), 2)
  for (const t of ['Latches', 'SR latch', 'Level triggered', 'Needs no clock']) await onLine(t)
  assert.equal(await card('SR latch').evaluate(e => e.classList.contains('boxed')), true, 'with branches it is a card'); assert.equal(await card('Latches').evaluate(e => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)', 'and words by themselves have nothing behind them')
  await p.keyboard.press('5'); await pause(150); assert.equal((await cards()).find(c => says(c) === 'Needs no clock')!.mark, 'doubt')
  await p.screenshot({ path: `${OUT}/onpage-branches.png` })
  const was = JSON.stringify((await cards()).map(says)); for (let i = 0; i < 5; i++) await p.keyboard.press('ControlOrMeta+z'); await pause(250); assert.equal((await cards()).length, 1); for (let i = 0; i < 5; i++) await p.keyboard.press('ControlOrMeta+Shift+z'); await pause(250); assert.equal(JSON.stringify((await cards()).map(says)), was)
})

test('a double press types at that place, and the menu there has the rest', async () => {
  await p.mouse.dblclick(1000, 470); await pause(250); await p.keyboard.type('Beside it'); await p.keyboard.press('Escape'); await pause(200); const c = (await cards()).find(x => says(x) === 'Beside it')!; assert.ok(c.x > 500 && c.x < 560, `${c.x}`); await onLine('Beside it')
  await p.mouse.click(1000, 620, { button: 'right' }); await pause(150); const items = await f.locator('.menu [role^=menuitem]').allTextContents(); assert.ok(items.some(t => /^Type here/.test(t)) && items.some(t => /^Paste here/.test(t)) && items.some(t => /^More space below/.test(t)) && !items.some(t => /right|left|above/.test(t)), items.join(' / ')); await p.keyboard.press('Escape')
  // Bigger, boxed and in another colour.
  await card('Beside it').click(); await pause(150); await f.locator('#cardbar').getByRole('button', { name: 'How large' }).click(); await f.getByRole('menuitemradio', { name: 'Larger', exact: true }).click(); await pause(200)
  assert.equal((await cards()).find(x => says(x) === 'Beside it')!.size, 1.8); await onLine('Beside it')
  await f.locator('#cardbar').getByRole('button', { name: 'Put a box round it' }).click(); await pause(150); assert.equal(await card('Beside it').evaluate(e => e.classList.contains('boxed')), true); await f.locator('#cardbar').getByRole('button', { name: 'Take the box away' }).click(); await pause(150)
  await f.locator('#cardbar').getByRole('button', { name: 'Colour' }).click(); await f.getByRole('button', { name: 'Madder' }).click(); await pause(150); assert.equal((await cards()).find(x => says(x) === 'Beside it')!.ink, '#d3233b'); await p.keyboard.press('Escape')
})

test('dragged, it keeps to the lines and to the page, and takes the handwriting on it along', async () => {
  const b = (await card('Beside it').boundingBox())!, mid = { x: b.x + 40, y: b.y + b.height / 2 }
  await p.keyboard.press('p'); await run('reader.w.setTool("fountain")'); await stroke(p, [[mid.x, mid.y], [mid.x + 20, mid.y + 6], [mid.x + 50, mid.y - 4]]); await pause(200); await p.keyboard.press('Escape'); await pause(150)
  const inkAt = () => run<number[]>('(() => { const i = reader.doc.inkFor(reader.w.doc.items, "1").at(-1); return [i.item.pts[0] * i.tf.s + i.tf.dx, i.item.pts[1] * i.tf.s + i.tf.dy] })()'), was = await inkAt(), c0 = (await cards()).find(x => says(x) === 'Beside it')!
  await p.mouse.move(b.x + 12, b.y + 12); await p.mouse.down(); await p.mouse.move(b.x - 60, b.y + 50, { steps: 6 }); await p.mouse.move(b.x - 88, b.y + 91, { steps: 4 }); await p.mouse.up(); await pause(250)
  const c1 = (await cards()).find(x => says(x) === 'Beside it')!, now = await inkAt(), u = 794 / 800; await onLine('Beside it'); assert.ok(c1.y > c0.y + 40)
  assert.ok(Math.abs(now[0] - was[0] - (c1.x - c0.x) * u) < 1 && Math.abs(now[1] - was[1] - (c1.y - c0.y) * u) < 1, `ink moved ${now[0] - was[0]}, ${now[1] - was[1]}; the words ${c1.x - c0.x}, ${c1.y - c0.y}`)
  // Pulled far past the side, it stops at the side.
  const d = (await card('Beside it').boundingBox())!; await p.mouse.move(d.x + 12, d.y + 12); await p.mouse.down(); await p.mouse.move(1430, d.y + 20, { steps: 8 }); await p.mouse.up(); await pause(250); const c2 = (await cards()).find(x => says(x) === 'Beside it')!; assert.ok(c2.x + c2.wide! <= 801 && c2.x > 600, `${c2.x} and ${c2.wide}`)
  await p.keyboard.press('ControlOrMeta+z'); await p.keyboard.press('ControlOrMeta+z'); await pause(200); assert.deepEqual((await inkAt()).map(Math.round), was.map(Math.round), 'and undo puts both back')
})

test('what is pasted goes under everything on the page, and the page grows to hold it', async () => {
  const html = '<h2>SR latch</h2><p>Set and reset. The state <strong>Q</strong> holds when both are 0.</p><table><tr><th>S</th><th>R</th><th>Next</th></tr><tr><td>0</td><td>0</td><td>Q</td></tr><tr><td>1</td><td>0</td><td>1</td></tr></table>' + Array.from({ length: 14 }, (_, i) => `<h3>Part ${i + 1}</h3><p>${'A sequential circuit keeps what came before, and its output depends on that too. '.repeat(3)}</p>`).join('')
  await p.keyboard.press('p'); await run('reader.w.setTool("fountain")'); await stroke(p, [[520, 740], [560, 752], [600, 738]]); await pause(200); const foot = await run<number>('reader.desk.inkFoot("1")')
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(150); await p.keyboard.press("Escape"); await run("reader.desk.pick(null)"); await paste(html); await pause(700)
  const c = (await cards()).find(x => /^SR latch\|Set/.test(says(x)))!, page = await run<{ h: number; own: { h: number }; dom: number; z: number }>('({ h: reader.doc.page("1").h, own: reader.doc.page("1").own, dom: document.querySelector(".sheet").getBoundingClientRect().height, z: document.querySelector(".sheet").getBoundingClientRect().width / 794 })')
  assert.ok(c.y >= foot - 12, `${c.y} is under ${foot}`); assert.ok(c.h > 900); assert.ok(page.h > page.own.h + 500 && (page.h - page.own.h) % 96 === 0, `${page.h}`); assert.ok(Math.abs(page.dom - page.h * page.z) < 2)
  assert.ok((c.y + c.h) * (794 / 800) <= page.h, 'all of it on the page'); assert.equal(await run('reader.doc.order.length'), 2, 'and a fresh page after it')
  // Handwriting on the longer part is where it was put, on screen and off.
  await run('document.querySelector(\'.sheet[data-sheet="1"]\').scrollIntoView({ block: "end" })'); await pause(300); await p.keyboard.press('p'); await stroke(p, [[620, 560], [660, 572], [700, 558]]); await pause(250)
  const y = await run<number>('(() => { const i = reader.doc.inkFor(reader.w.doc.items, "1").at(-1); return i.item.pts[1] * i.tf.s + i.tf.dy })()'), at = await run<number>('document.querySelector(\'.sheet[data-sheet="1"]\').getBoundingClientRect().top'); assert.ok(Math.abs(at + y * page.z - 560 + 90) < 60 || Math.abs(at + y * page.z - 560) < 110, `${at + y * page.z}`)
  await p.screenshot({ path: `${OUT}/onpage-long.png` }); await p.keyboard.press('Escape')
})

test('saved as a PDF, its words are real words, between the paper and the ink', async () => {
  await run('scrollTo(0, 0)'); await f.locator('#save').click(); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), f.getByRole('menuitem', { name: /^PDF with your ink/ }).click()])
  const bytes = await readFile((await d.path())!); await writeFile(`${OUT}/onpage.pdf`, bytes); const pdf = await PDFDocument.load(bytes); assert.equal(pdf.getPageCount(), 1, 'without the empty page at the end')
  const { width, height } = pdf.getPage(0).getSize(), own = await run<number>('reader.doc.page("1").h'); assert.ok(Math.abs(width - 595.5) < 1 && Math.abs(height - own * 0.75) < 1.5, `${width} by ${height}`)
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), text = await (await (await getDocument({ data: new Uint8Array(bytes) }).promise).getPage(1)).getTextContent(), said = text.items.map(i => ('str' in i ? i.str : '')).join(' ').replace(/\s+/g, ' ')
  for (const w of ['Flip', 'Latches', 'Level triggered', 'Set and reset', 'Part 14']) assert.ok(said.includes(w), `“${w}” can be found in it`)
  await f.locator('#save').click(); const [d2] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), f.getByRole('menuitem', { name: /^Picture of this page/ }).click()]); await writeFile(`${OUT}/onpage-page.png`, await readFile((await d2.path())!))
})

test('it is all there after closing and opening, and can be found, revised and seen with the rest', async () => {
  const was = (await cards()).map(c => [says(c), c.x, c.y]); await run('flush()'); await p.keyboard.press('ControlOrMeta+w'); await pause(500)
  await p.locator('#search').fill('sequential circuit keeps'); await pause(700); const hit = p.locator('.hit').first(); assert.match((await hit.textContent())!, /Digital Logic.*page 1/); assert.doesNotMatch((await hit.textContent())!, /your notes on/); await p.screenshot({ path: `${OUT}/onpage-found.png` })
  await hit.click(); await pause(1200); f = await inner(p); await f.waitForSelector('.typed .card'); await pause(400); assert.deepEqual((await cards()).map(c => [says(c), c.x, c.y]), was)
  assert.equal(await run('reader.doc.page("1").h > 1600'), true, 'as long as it was'); assert.equal(await run('reader.w.mode'), 'draw')
  // Every doubt and formula, whichever page it is on.
  await p.keyboard.press('ControlOrMeta+2'); await pause(900); assert.match((await p.locator('#view .slips').textContent())!, /Needs no clock/); await p.locator('.slip .to').first().click(); await pause(900)
  f = await inner(p); assert.equal(await card('Needs no clock').evaluate(e => e.classList.contains('on')), true, 'and from there straight to it')
  await f.locator('#notebar').getByRole('button', { name: 'All notes in this document' }).click(); await pause(900); assert.equal(await f.locator('#wall .tile').count(), 1); assert.equal(await f.locator('#wall .tile canvas').count(), 1); await p.keyboard.press('Escape'); await pause(200)
})

test('recall covers everything but how each thing begins', async () => {
  await f.locator('#notebar').getByRole('button', { name: /^Recall/ }).click(); await pause(200); await f.locator('dialog.recalls .act').click(); await pause(700)
  assert.equal(await run('document.body.classList.contains("pair")'), false); const blur = (t: string, n: number) => card(t).locator('.tiptap > *').nth(n).evaluate(e => getComputedStyle(e).filter)
  assert.equal(await blur('Set and reset', 0), 'none'); assert.match(await blur('Set and reset', 1), /blur/); assert.match(await blur('Level triggered', 0), /blur/); await p.screenshot({ path: `${OUT}/onpage-recall.png` })
  await p.keyboard.press(' '); await pause(500); assert.equal(await blur('Set and reset', 1), 'none'); await p.keyboard.press('3'); await pause(300); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(200)
  assert.equal(await run('reader.doc.meta.knows["1"].how'), 'known')
})

test('a copy of a page has its own, and a page taken out and put back still has it', async () => {
  const n = (await cards()).length; await run('scrollTo(0, 0)'); await pause(150); await f.locator('#rail').getByRole('button', { name: 'Make a copy' }).click(); await pause(700)
  const key = await run<string>('reader.doc.order[1]'); assert.equal((await cards(key)).length, n); const ids = new Set((await cards()).map(c => c.id)); assert.ok((await cards(key)).every(c => !ids.has(c.id)), 'free to go its own way')
  await run(`reader.desk.pick('${key}', [reader.doc.boardOf('${key}').cards[0].id]); reader.desk.erase()`); await pause(200); assert.equal((await cards()).length, n); assert.equal((await cards(key)).length, n - 1)
  await f.locator('#pages').click(); await pause(300); await f.locator('#panel li').first().locator('button').click(); await f.locator('#panel [data-do=remove]').click(); await pause(400); assert.equal(await run('reader.doc.order.includes("1")'), false); await f.locator('#panel [data-do=restore]').click(); await pause(500); assert.equal(await f.locator('.sheet[data-sheet="1"] .typed .card').count(), n); await f.locator('#pages').click()
  await run('flush()'); const kept = await run<string[]>(`new Promise(ok => { const r = indexedDB.open('screen-writer'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => ok(q.result.filter(k => k.startsWith('board:' + reader.doc.meta.id))) } })`); assert.equal(kept.length, 2)
})

test('the line being written stays in sight, the bar keeps off it, and chalk shows on a blackboard', async () => {
  await notebook('In sight'); await p.keyboard.press('Escape'); await p.keyboard.press('n'); await pause(200)
  for (let i = 1; i < 25; i++) { await p.keyboard.type(`Line ${i}`); await p.keyboard.press('Enter') }
  await p.keyboard.type('The last'); await pause(300); const caret = await run<number>('(() => { const e = reader.desk.typing.e; return e.view.coordsAtPos(e.state.selection.from).bottom })()'), tray = (await f.getByRole('toolbar', { name: 'Screen Writer tools' }).boundingBox())!.y - (await p.locator('iframe.on').boundingBox())!.y; assert.ok(caret < tray, `the caret at ${caret} is over the tray at ${tray}`)
  await p.screenshot({ path: `${OUT}/onpage-insight.png` }); await p.keyboard.press('Escape'); await pause(150); assert.equal((await cards()).length, 1)
  // At the very top of a page the bar would lie over the words, so it goes to the foot of the window.
  await run('scrollTo(0, 0)'); await p.keyboard.press('Escape'); await p.keyboard.press('p'); await p.keyboard.press('t'); await p.mouse.click(700, 134); await pause(300); await p.keyboard.type('A title'); await pause(100)
  const bar = (await f.locator('#notebar').boundingBox())!, c = (await card('A title').boundingBox())!; assert.ok(bar.y > c.y + c.height || bar.y + bar.height < c.y, `${bar.y} and ${c.y}`); await p.screenshot({ path: `${OUT}/onpage-top.png` })
  await p.mouse.click(1100, 420); await pause(200); assert.equal(await run('reader.desk.chosen.length'), 0, 'nothing is left picked with the pen out')
  // The pens' own Select picks typing up too.
  const t = (await card('A title').boundingBox())!; await p.keyboard.press('s'); await p.mouse.click(t.x + t.width / 2, t.y + t.height / 2); await pause(250); assert.equal(await run('reader.w.mode'), 'browse'); assert.equal(await card('A title').evaluate(e => e.classList.contains('on')), true)
  await f.locator('#paper').selectOption('black'); await pause(500); const light = (t: string) => card(t).locator('.tiptap > *').first().evaluate(e => getComputedStyle(e).color.match(/\d+/g)!.slice(0, 3).reduce((a, v) => a + +v, 0) / 3); assert.ok((await light('A title')) > 180 && (await light('Line 1')) > 180, 'dark ink is left out of it'); await p.screenshot({ path: `${OUT}/onpage-chalk.png` })
  await f.locator('#paper').selectOption('grid'); await pause(500); await onLine('A title', 24, 21); await f.locator('#paper').selectOption('ruled'); await pause(500); await onLine('Line 1')
  // With the notes opened beside it, a new one goes there; and back on the page once that is pressed again.
  await p.keyboard.press('b'); await pause(800); await p.keyboard.press('n'); await pause(200); await p.keyboard.type('Beside'); await p.keyboard.press('Escape'); await pause(200); const white = await run<string>('reader.doc.notesOf("1")[0]'); assert.deepEqual((await cards(white)).map(says), ['Beside']); assert.equal((await cards()).length, 2)
  await card('A title').click(); await pause(150); const at = (await f.locator('#cardbar').boundingBox())!, pane = (await f.locator('#beside').boundingBox())!; assert.ok(at.x + at.width <= pane.x + 1, 'the small bar stays over the page'); await p.keyboard.press('n'); await pause(200); await p.keyboard.type('On the page'); await p.keyboard.press('Escape'); await pause(200); assert.equal((await cards()).length, 3); await p.keyboard.press('Escape'); await p.keyboard.press('b'); await pause(500)
})

test('dragged on to the next page it belongs there', async () => {
  await notebook('Two pages'); await p.keyboard.press('Escape'); await p.keyboard.press('n'); await pause(200); await p.keyboard.type('Carry me over'); await p.keyboard.press('Escape'); await pause(300); assert.equal(await run('reader.doc.order.length'), 2)
  await p.keyboard.press('Escape'); await run('scrollTo(0, 900)'); await pause(300); await run('document.querySelector(\'[data-sheet="1"]\')'); await run('scrollTo(0, 0)'); await pause(200)
  await run('reader.w.setPrefs({ dock: { edge: "left", pos: 0.5 } }); reader.w.bar.layout()'); for (let i = 0; i < 5; i++) await f.locator('#out').click(); await pause(500)
  const b = (await card('Carry me').boundingBox())!, to = (await f.locator('.sheet[data-sheet="2"]').boundingBox())!; await p.mouse.move(b.x + 20, b.y + 14); await p.mouse.down(); await p.mouse.move(b.x + 40, b.y + 60, { steps: 5 }); await p.mouse.move(b.x + 60, to.y + 120, { steps: 12 }); await p.mouse.up(); await pause(400)
  assert.equal((await cards()).length, 0); const [c] = await cards('2'); assert.equal(says(c), 'Carry me over'); await onLine('Carry me'); assert.equal(await run('reader.doc.order.length'), 3, 'and there is another fresh page')
  await p.keyboard.press('ControlOrMeta+z'); await pause(300); assert.equal((await cards()).length, 1); assert.equal((await cards('2')).length, 0)
})

test('it works on paper added to a PDF, and with the pen out on a white slide', async () => {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')]); await c.setFiles([{ name: 'Counters.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Mod-6', 'Ring'])) }]); await pause(1600)
  f = await inner(p); await f.waitForSelector('#controls:not([hidden])'); assert.equal(await f.locator('#type').isVisible(), false, 'a slide itself is written on with the pens')
  await f.locator('#add').click(); await pause(200); await f.locator('.papers button').first().click(); await pause(900); assert.equal(await f.locator('#type').isVisible(), true)
  const key = await run<string>('reader.doc.order[1]'); assert.match(key, /^\+ruled-960x540/); await f.locator('#type').click(); await pause(400); await p.keyboard.type('Ring counter: n states'); await p.keyboard.press('Escape'); await pause(300); assert.equal((await cards(key)).length, 1); await p.screenshot({ path: `${OUT}/onpage-slide.png` })
  const d = await run<number>(`(() => { const e = document.querySelector('.sheet.now .card'), n = document.createTreeWalker(e.querySelector('.text'), 4).nextNode(), r = document.createRange(); r.selectNodeContents(n); const b = r.getClientRects()[0], s = e.closest('.sheet').getBoundingClientRect(), z = s.width / 960; return (((64 - (b.bottom - s.top) / z) % 32) + 32) % 32 })()`); assert.ok(d > 24 || d < 6, `its line runs through the foot of the letters: ${d}`)
  await run('flush()'); await f.locator('#save').click(); const [got] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), f.getByRole('menuitem', { name: /^PDF with your ink/ }).click()]); const bytes = await readFile((await got.path())!), pdf = await PDFDocument.load(bytes); assert.equal(pdf.getPageCount(), 3); await writeFile(`${OUT}/onpage-deck.pdf`, bytes)
  // The white slide: the text tool writes a note there, not a plain box in the ink.
  await p.keyboard.press('ArrowLeft'); await pause(400); await f.locator('#notes').click(); await pause(700); await p.keyboard.press('Escape'); await p.keyboard.press('p'); await p.keyboard.press('t'); const n = (await f.locator('.sheet.noted').boundingBox())!; await p.mouse.click(n.x + 90, n.y + 80); await pause(300); await p.keyboard.type('## A note'); await p.mouse.click(n.x + 300, n.y + 300); await pause(300)
  const white = await run<string>('reader.doc.notesOf("1")[0]'), [w] = await cards(white); assert.match(JSON.stringify(w.doc), /"heading"/); assert.deepEqual(await run('[reader.w.mode, reader.w.prefs.tool, reader.w.doc.items.length]'), ['draw', 'text', 0])
})
