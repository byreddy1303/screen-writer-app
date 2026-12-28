// Ready-made drawings, used as they are meant to be: found by name, filled in from the question, written on, judged, moved, kept and printed.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { Frame, Locator, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause } from './helpers.ts'

let a: App, p: Page, f: Frame
before(async () => { await mkdir(OUT, { recursive: true }); a = await app({ width: 1440, height: 900, print: true }); p = a.page; await p.context().addInitScript('window.__name = f => f') })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

const book = async (title: string) => { await p.keyboard.press('Control+Shift+N'); await pause(300); await p.locator('dialog.newbook input').fill(title); await p.getByRole('button', { name: 'Make notebook' }).click(); await pause(1100); f = await inner(p); await f.evaluate('window.__name = f => f'); await f.waitForSelector('#controls:not([hidden])'); await pause(700) }
const put = async (name: string, x: number, y: number) => { await p.mouse.move(x, y); await pause(120); await p.keyboard.press('k'); await f.waitForSelector('.ready-shelf input'); await pause(200); await p.keyboard.type(name); await pause(350); await p.keyboard.press('Enter'); await f.waitForSelector('.rdata, .readymade .drawn'); await pause(500) }
interface Card { id: string; x: number; y: number; w: number; h: number; doc: { content: { type: string; attrs: { fig: string; kept: { v?: Record<string, unknown>; t?: Record<string, string>; at?: Record<string, number[]> }; open: boolean } }[] } }
const cards = (k = '1') => f.evaluate(key => (window as any).reader.doc.boardOf(key).cards, k) as Promise<Card[]>, ink = () => f.evaluate(() => (window as any).reader.w.doc.items.map((i: any) => [i.pts[0], i.pts[1]])) as Promise<number[][]>
const drawing = (n = 0) => f.locator('.readymade .frame').nth(n), box = async (l: Locator) => (await l.boundingBox())!, slot = (id: string, n = 0) => f.locator('.readymade').nth(n).locator(`[data-slot="${id}"]`)
const hover = async (n = 0) => { const b = await box(drawing(n)); await p.mouse.move(b.x + b.width / 2, b.y + 24, { steps: 3 }); await pause(450) }
/** By the small bar over it, or, when it is picked, by its own. */
const press = async (name: string | RegExp, n = 0) => { await hover(n); const own = f.locator('#cardbar'), at = (await own.isVisible()) ? own : f.locator('.rbar'); await at.getByRole('button', { name }).click(); await pause(400) }
const got = async (act: () => Promise<unknown>) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), act()]); return readFile((await d.path())!) }, wordsOf = async (pdf: Buffer) => { const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs'), d = await getDocument({ data: new Uint8Array(pdf), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise; let s = ''; for (let i = 1; i <= d.numPages; i++) s += (await (await d.getPage(i)).getTextContent()).items.map(x => ('str' in x ? x.str : '')).join(' ') + '\n'; return s.replace(/[ \u200b]+/g, ' ') }

test('with K one is found by its name and laid where the pointer is', async () => {
  await book('Scheduling'); await p.mouse.move(560, 200); await p.keyboard.press('k'); await pause(500); const shelf = f.locator('.ready-shelf'); assert.equal(await shelf.isVisible(), true)
  const names = async () => (await shelf.locator('[role=option], .tile, li, button').allInnerTexts()).join(' | '); await p.keyboard.type('karnaugh'); await pause(400); assert.match(await names(), /K-map/); await f.locator('.ready-shelf input').fill('processor sched'); await pause(400); await writeFile(`${OUT}/ready-shelf.png`, await p.screenshot())
  await p.keyboard.press('Enter'); await f.waitForSelector('.rdata'); await pause(500); const c = await cards(); assert.equal(c.length, 1); assert.equal(c[0].doc.content[0].type, 'ready'); assert.equal(c[0].doc.content[0].attrs.fig, 'schedule')
  const b = await box(drawing()); assert.ok(Math.abs(b.y - 200) < 40, `under the pointer: ${b.y}`); assert.equal(await f.evaluate(() => (window as any).reader.w.mode) !== 'off', true, 'the pen stays in hand')
})
test('the question’s own numbers go in, and the answer waits until it is asked for', async () => {
  const area = f.locator('.rdata textarea').first(); await area.fill('P1 0 5, P2 1 3, P3 2 8, P4 3 6'); await pause(300); assert.match((await drawing().innerText()).replace(/\s+/g, ' '), /P4 3 6/); const shown = await drawing().innerText(); assert.ok(!shown.includes('10.5') && !shown.includes('4.25'), 'not in the drawing')
  // What can’t be read is said, while the last that could be drawn stays.
  await area.fill('P1 0 5, P2 one'); await pause(250); assert.ok((await f.locator('.rdata .said').innerText()).length > 8); assert.match(await drawing().innerText(), /P1/); await area.fill('P1 0 5, P2 1 3, P3 2 8, P4 3 6'); await f.locator('.rdata').getByRole('button', { name: 'Done' }).click(); await pause(300)
  await press('Answer'); const ans = f.locator('.ranswer'), says = async () => (await ans.innerText()).replace(/[\s\u200b]+/g, ' '); for (const x of ['10.5', '4.25']) assert.ok((await says()).includes(x), `${x} in ${await says()}`); assert.ok(!(await drawing().innerText()).includes('10.5'), 'beside it, not in it')
  // One place at a time, for a hint.
  await ans.getByRole('button', { name: 'One by one' }).click(); await pause(150); const lit = () => ans.locator('[data-ans]').evaluateAll(l => l.filter(x => getComputedStyle(x.querySelector('text')!).visibility === 'visible').length); assert.equal(await lit(), 0); await ans.locator('[data-ans]').nth(2).click(); await pause(100); assert.equal(await lit(), 1); await ans.getByRole('button', { name: 'All at once' }).click(); await pause(100); assert.ok((await lit()) > 10)
  await ans.getByRole('button', { name: 'Keep it in the drawing' }).click(); await pause(300); assert.ok((await drawing().innerText()).includes('10.5')); assert.equal((await cards())[0].doc.content[0].attrs.open, true); await writeFile(`${OUT}/ready-answer.png`, await p.screenshot())
  await press(/Hide/); assert.ok(!(await drawing().innerText()).includes('10.5'))
})
test('its places are typed into, gone through with the keys, judged, and undone', async () => {
  await p.keyboard.press('Escape'); await pause(200); const s = f.locator('.readymade [data-slot]'), empty = await s.evaluateAll(l => l.filter(x => !x.querySelector('text')).map(x => (x as SVGElement).dataset.slot!)); await slot(empty[0]).click(); await pause(150)
  // Completion, turnaround, waiting and response of P1, the second of them wrong.
  for (const x of ['8', '7', '3', '0']) { await p.keyboard.type(x); await p.keyboard.press('Tab') } await p.keyboard.press('Escape'); await pause(250); const t = (await cards())[0].doc.content[0].attrs.kept.t!; assert.deepEqual(Object.values(t), ['8', '7', '3', '0'])
  await press('Answer'); assert.match(await f.locator('.ranswer .score').innerText(), /3 of your 4 are right/); await p.keyboard.press('Escape'); await pause(200)
  await p.mouse.click(1330, 840); await pause(150); await p.keyboard.press('Control+z'); await pause(300); assert.equal(Object.keys((await cards())[0].doc.content[0].attrs.kept.t ?? {}).length, 3, 'one place at a time'); await p.keyboard.press('Control+Shift+z'); await pause(300); assert.equal(Object.keys((await cards())[0].doc.content[0].attrs.kept.t!).length, 4)
})
test('cells of a K-map change by pressing, and the smallest form follows', async () => {
  await f.locator('#nextp, #next').first().click().catch(() => {}); await pause(200); await f.evaluate(() => (window as any).goto('2')); await pause(600); await put('k-map', 520, 330); await p.keyboard.press('Escape'); await pause(250); await p.keyboard.press('Escape'); await pause(200); const at = (await f.locator('.readymade').count()) - 1
  for (const i of [5, 7, 13, 15]) { const b = await box(slot(`k${i}`, at)); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await pause(60) } await p.keyboard.press('Escape'); await pause(200); await press('Answer', at); assert.match((await f.locator('.ranswer').innerText()).replace(/[\s\u200b]+/g, ' '), /Smallest sum of products BD/); await p.keyboard.press('Escape'); await pause(200)
})
test('ink written on it goes along when it is moved, and a node can be moved by itself', async () => {
  await book('Graphs'); await put('shortest paths from', 520, 260); await p.keyboard.press('Escape'); await pause(300); const r = await box(drawing()); await p.mouse.move(r.x + 40, r.y + 40); await p.mouse.down(); for (let i = 0; i < 12; i++) await p.mouse.move(r.x + 40 + i * 8, r.y + 40 + (i % 2) * 10); await p.mouse.up(); await pause(300)
  const was = (await cards())[0], one = (await ink())[0], k = (await box(f.locator('.sheet').first())).width / 800; await hover(); const g = await box(f.locator('.rbar .hold')); await p.mouse.move(g.x + 8, g.y + 12); await p.mouse.down(); for (let i = 1; i <= 10; i++) { await p.mouse.move(g.x + 8 - i * 5, g.y + 12 + i * 20); await pause(20) } await p.mouse.up(); await pause(400)
  const now = (await cards())[0], two = (await ink())[0], dx = now.x - was.x, dy = now.y - was.y; assert.ok(dy > 100, `moved by ${dy}`); assert.ok(Math.abs(two[0] - one[0] - dx * k) < 4 && Math.abs(two[1] - one[1] - dy * k) < 4, `the ink with it: ${two[0] - one[0]}, ${two[1] - one[1]} and ${dx * k}, ${dy * k}`)
  await p.keyboard.press('Escape'); await pause(250); const node = f.locator('.readymade [data-move]').nth(1), name = (await node.getAttribute('data-move'))!, n = await box(node); await p.mouse.move(n.x + n.width / 2, n.y + n.height / 2); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(n.x + n.width / 2 + i * 9, n.y + n.height / 2 - i * 5); await pause(20) } await p.mouse.up(); await pause(400)
  assert.ok((await cards())[0].doc.content[0].attrs.kept.at![name], 'its place is kept'); assert.equal((await cards())[0].x, now.x, 'and the drawing stayed'); const m = await box(node); assert.ok(m.x > n.x + 40)
})
test('a copy is a drawing of its own', async () => {
  await f.locator('.card .readymade .frame').first().click({ position: { x: 5, y: 5 } }); await pause(250); await p.keyboard.press('Control+c'); await pause(300); await p.mouse.move(700, 760); await p.keyboard.press('Control+v'); await pause(900); const c = await cards(); assert.equal(c.length, 2); assert.notEqual(c[0].id, c[1].id); assert.deepEqual(c[0].doc.content[0].attrs.kept, c[1].doc.content[0].attrs.kept)
  await p.keyboard.press('Delete'); await pause(300); assert.equal((await cards()).length, 1)
})
test('it is all there when the notebook is opened again, and in what is saved', async () => {
  await f.evaluate(() => (window as any).flush()); await pause(400); const was = await cards(); await p.reload(); await p.waitForSelector('body.ready'); await pause(600); await p.locator('.card').filter({ has: p.getByRole('button', { name: /^Open Graphs/ }) }).locator('.open').first().click(); await pause(2300); f = await inner(p); await f.waitForSelector('.readymade .drawn'); assert.deepEqual((await cards()).map(c => c.doc), was.map(c => c.doc))
  await f.locator('#save').click(); await pause(200); const words = await wordsOf(await got(() => f.getByRole('menuitem', { name: /PDF with your ink/ }).click())); for (const w of ['A', 'B', 'C']) assert.ok(words.includes(w), words.slice(0, 300))
})
test('in a note it is typed for after a slash, stands among the words, and goes out with them', async () => {
  await p.keyboard.press('Control+n'); await pause(1000); f = await inner(p); await f.evaluate('window.__name = f => f'); await f.locator('#title').fill('Page replacement'); await p.keyboard.press('Enter'); await pause(200); await p.keyboard.type('From the paper of 2014.'); await p.keyboard.press('Enter'); await p.keyboard.type('/page rep'); await pause(800); assert.match(await f.locator('.menu[role=listbox]').innerText(), /Page replacement/); await p.keyboard.press('Enter'); await f.waitForSelector('.readymade .drawn'); await pause(500)
  const kinds = () => f.evaluate(() => (window as any).note.e.getJSON().content.map((n: any) => n.type + (n.attrs?.fig ? ` ${n.attrs.fig}` : ''))) as Promise<string[]>; assert.deepEqual((await kinds()).slice(0, 2), ['paragraph', 'ready pagereplace']); await p.keyboard.press('Escape'); await pause(250)
  const md = await f.evaluate(() => (window as any).note.e.getMarkdown()) as string; assert.match(md, /\*\*Page replacement\*\*/); assert.ok(!/undefined|\[object/.test(md), md)
  // A slash in the middle of a sentence is only a slash.
  await f.locator('.tiptap p').first().click(); await p.keyboard.press('End'); await p.keyboard.type(' Either/or is fine'); await pause(500); assert.equal(await f.locator('.menu[role=listbox]').filter({ visible: true }).count(), 0); assert.match(await f.locator('.tiptap p').first().innerText(), /Either\/or is fine$/)
  await writeFile(`${OUT}/ready-note.png`, await p.screenshot()); const more = async (what: RegExp) => { await f.getByRole('button', { name: 'More', exact: true }).first().click(); return got(() => f.getByRole('menuitem', { name: what }).click()) }, html = (await more(/Save as a web page/)).toString(); assert.match(html, /<svg[^>]*class="drawn"/); const pdf = await wordsOf(await more(/Save as PDF/)); assert.match(pdf, /7 0 1 2 0 3/)
})
test('on a PDF the notes open beside the slide, and it is laid on the white one', async () => {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('Control+o')]); await c.setFiles([{ name: 'Counters.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Ring', 'Johnson'])) }]); await pause(1700); f = await inner(p); await f.waitForSelector('#controls:not([hidden])'); await pause(500); await put('shift reg', 700, 400); await pause(700); await p.keyboard.press('Escape'); await pause(250)
  assert.equal(await f.locator('.sheet.noted .readymade .drawn').count(), 1); assert.equal(await f.locator('.sheet[data-sheet="1"] .readymade').count(), 0, 'the slide itself stays as it was')
  await f.locator('.card .readymade .frame').click({ position: { x: 5, y: 5 } }); await pause(250); await p.keyboard.press('1'); await pause(1200); await p.keyboard.press('Control+2'); await pause(1500); assert.equal(await p.locator('.slip .drawn').count(), 1, 'among the key points of every PDF')
})
/** By hand, from one place to another. */
const draw = async (x: number, y: number, long = 120) => { await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 10; i++) await p.mouse.move(x + (long * i) / 10, y + (i % 2 ? 5 : -5)); await p.mouse.up(); await pause(80) }
const oneMore = async () => { await press('Change'); await f.locator('.rdata').getByRole('button', { name: /^More/ }).first().click(); await pause(900); await f.locator('.rdata').getByRole('button', { name: 'Done' }).click(); await pause(300) }
test('handwriting is never covered, goes down as one piece when a drawing gets more rows, and comes back with undo', async () => {
  await book('Room'); await p.keyboard.press('p'); await pause(200); await draw(520, 420); await draw(520, 470); await pause(200); const foot = await f.evaluate(() => (window as any).reader.desk.inkFoot('1') as number)
  await put('truth table', 430, 140); await p.keyboard.press('Escape'); await pause(300); let [c] = await cards(); assert.ok(c.y >= foot - 4, `under what is written, as it doesn’t fit above it: ${c.y} and ${foot}`)
  // One line on it and two under it.
  await f.evaluate(() => scrollTo(0, 320)); await pause(400); const b = await box(drawing()); await draw(b.x + 60, b.y + b.height * 0.6); await draw(b.x + 60, b.y + b.height + 60); await draw(b.x + 60, b.y + b.height + 110); await pause(1000); const was = await ink(), tall = c.h; assert.equal(was.length, 5)
  await oneMore(); [c] = await cards(); assert.ok(c.h > tall + 150); const now = await ink(), by = now.map((q, i) => Math.round(q[1] - was[i][1])); assert.deepEqual(by.slice(0, 3), [0, 0, 0], 'what is above it and on it stays'); assert.ok(by[3] > 100 && by[3] === by[4], `both lines under it by as much: ${by}`)
  await p.keyboard.press('Control+z'); await pause(700); assert.deepEqual((await ink()).map(q => Math.round(q[1])), was.map(q => Math.round(q[1])), 'undone, everything is where it was'); await p.keyboard.press('Control+Shift+z'); await pause(700); assert.deepEqual((await ink()).map(q => Math.round(q[1])), now.map(q => Math.round(q[1])))
})
test('what is written on a drawing on a white slide is still on it when the slide is opened again', async () => {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('Control+o')]); await c.setFiles([{ name: 'Lecture 9.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Ring counter', 'Mod 6'])) }]); await pause(1800); f = await inner(p); await f.evaluate('window.__name = f => f'); await f.waitForSelector('#controls:not([hidden])')
  await f.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(800); const s = await box(f.locator('.sheet.noted').first()); await put('processor sched', s.x + 60, s.y + 40); await p.keyboard.press('Escape'); await pause(300)
  const b = await box(drawing()); await p.keyboard.press('p'); await pause(200); await draw(b.x + 160, b.y + b.height * 0.8, 50); await draw(b.x + 40, b.y + b.height + 40, 50); await pause(1200); const was = (await ink()).map(q => q.map(Math.round)); await f.evaluate(() => (window as any).flush()); await pause(400)
  await p.reload(); await p.waitForSelector('body.ready'); await pause(600); await p.locator('.card').filter({ has: p.getByRole('button', { name: /^Open Lecture 9/ }) }).locator('.open').first().click(); await pause(2300); f = await inner(p); await f.waitForSelector('.readymade .drawn'); await pause(1200); assert.deepEqual((await ink()).map(q => q.map(Math.round)), was)
})
