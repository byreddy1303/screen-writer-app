import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { Frame, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { LAST, OUT, pause, stroke } from './helpers.ts'

let a: App, p: Page, f: Frame
interface Card { id: string; x: number; y: number; w: number; h: number; mark?: string; min?: true; fold?: true; title: string }
interface Line { id: string; a: string; b: string; text?: string; look?: string; spot?: { x: number; y: number; w?: number; h?: number } }
before(async () => {
  await mkdir(OUT, { recursive: true }); a = await app({ print: true }); p = a.page
  await p.context().addInitScript('window.__name = f => f')
})
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

const bring = async (name: string, titles: string[]) => {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: `${name}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', titles)) }]); await pause(1500)
  f = await inner(p); await f.evaluate('window.__name = f => f'); await f.waitForSelector('#controls:not([hidden])')
}
/** The note slide in hand: its cards, lines and size. */
const board = () => f.evaluate(() => {
  const r = (window as any).reader, d = r.desk, k = d.target(), b = d.boardOf(k), p2 = r.doc.page(k)
  return { key: k, cards: b.cards.map((c: any) => ({ ...c, doc: undefined, title: d.title(c) })), links: b.links, more: b.more, w: p2.w, h: p2.h, shift: p2.shift, own: p2.own } as { key: string; cards: Card[]; links: Line[]; w: number; h: number; shift: { x: number; y: number }; own: { w: number; h: number } }
})
const by = async (title: string | RegExp) => { const b = await board(), c = b.cards.find(x => (typeof title === 'string' ? x.title.startsWith(title) : title.test(x.title))); assert.ok(c, `a note called ${title}, among ${b.cards.map(x => x.title).join(' / ')}`); return c }
const el = (c: Card) => f.locator(`.card[data-card="${c.id}"]`)
const box = async (c: Card) => (await el(c).boundingBox())!
const typed = async (text: string) => { await p.keyboard.press('n'); await pause(80); await p.keyboard.type(text); await p.keyboard.press('Escape'); await pause(120) }
const drag = async (from: { x: number; y: number }, to: { x: number; y: number }, key?: string) => { await p.mouse.move(from.x, from.y); if (key) await p.keyboard.down(key); await p.mouse.down(); await p.mouse.move(from.x + 8, from.y + 6, { steps: 2 }); await p.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await p.mouse.move(to.x, to.y, { steps: 4 }); await p.mouse.up(); if (key) await p.keyboard.up(key); await pause(350) }
const copy = (html: string, text: string) => f.evaluate(async ([h, t]) => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([h], { type: 'text/html' }), 'text/plain': new Blob([t], { type: 'text/plain' }) })]), [html, text])
const near = (x: number, y: number, by2: number, what: string) => assert.ok(Math.abs(x - y) <= by2, `${what}: ${x} vs ${y}`)
const bar = (name: string | RegExp) => f.locator('#notebar').getByRole('button', { name })
const got = async (act: () => Promise<unknown>) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), act()]); return readFile((await d.path())!) }

test('every slide has a plain white slide of its own beside it, and page numbers stay as they were', async () => {
  await bring('Counters', ['Mod-6', 'Ring', 'Johnson', 'Unused states'])
  await f.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(600)
  const s = (await f.locator('.sheet[data-sheet="1"]').boundingBox())!, n = (await f.locator('.sheet.noted').boundingBox())!
  assert.ok(n.x > s.x + s.width, 'to the right of the slide'); near(n.width / n.height, s.width / s.height, 0.02, 'the same shape'); near(n.y, s.y, 3, 'starting on the same line')
  assert.equal(await f.locator('.sheet.noted').evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(255, 255, 255)')
  assert.equal(await f.locator('#total').textContent(), '/ 4')
  assert.deepEqual(await f.evaluate(() => (window as any).reader.doc.slides()), ['1', '2', '3', '4']); assert.equal(await f.evaluate(() => (window as any).reader.doc.meta.notes), undefined, 'a blank one is not part of the document yet')
})

test('notes are typed one after another, with Tab for a branch and ⇧↵ for the next', async () => {
  await p.keyboard.press('n'); await pause(100); await p.keyboard.type('## Mod-6 counter'); await p.keyboard.press('Tab'); await pause(100)
  await p.keyboard.type('Needs three flip-flops'); await p.keyboard.press('Escape'); await p.keyboard.press('1'); await p.keyboard.press('Shift+Enter'); await pause(100)
  await p.keyboard.type('Two states are left over'); await p.keyboard.press('Escape'); await p.keyboard.press('4'); await pause(200)
  const b = await board(), top = await by('Mod-6'), first = await by('Needs'), second = await by('Two states')
  assert.equal(b.cards.length, 3); assert.equal(first.mark, 'key'); assert.equal(second.mark, 'trap')
  assert.deepEqual(b.links.map(l => [l.a, l.b]), [['slide', top.id], [top.id, first.id], [top.id, second.id]])
  assert.ok(first.x > top.x + top.w && second.y > first.y + first.h, 'beside it, one under the other')
  assert.equal(await el(top).locator('h2').textContent(), 'Mod-6 counter'); assert.equal(await f.locator('.lines g[data-line]').count(), 2)
  // An empty one leaves nothing behind.
  await p.keyboard.press('n'); await pause(80); await p.keyboard.press('Escape'); await pause(80); assert.equal((await board()).cards.length, 3)
  await p.keyboard.press('Escape')
})

test('undo and redo take notes and ink back in the order they were made', async () => {
  await typed('Fourth'); assert.equal((await board()).cards.length, 4)
  await p.keyboard.press('ControlOrMeta+z'); await pause(100); assert.equal((await board()).cards.length, 3)
  await p.keyboard.press('ControlOrMeta+Shift+z'); await pause(100); assert.equal((await board()).cards.length, 4)
  await p.keyboard.press('ControlOrMeta+z'); await p.keyboard.press('ControlOrMeta+z'); await pause(100); assert.equal((await by('Two states')).mark, undefined, 'the mark was the thing before')
  await p.keyboard.press('ControlOrMeta+Shift+z'); await pause(100); assert.equal((await by('Two states')).mark, 'trap')
})

test('handwriting stays where it was put when the slide grows to the left and upwards', async () => {
  const n = (await f.locator('.sheet.noted').boundingBox())!
  await p.keyboard.press('Escape'); await p.keyboard.press('p'); await pause(150)
  await stroke(p, [[n.x + 60, n.y + n.height - 60], [n.x + 120, n.y + n.height - 80], [n.x + 180, n.y + n.height - 50]]); await pause(300)
  /** Where the stroke is from the corner of a card, and how wide it is, in the slide's own units: the slide may be shown smaller by then. */
  const ink = (id: string) => f.evaluate(id => { const w = (window as any).reader.w, i = w.doc.items.at(-1), key = w.homeOf(i), l = w.layers.get(key); l.measure(); const b = l.box(i), o = l.origin(), c = document.querySelector(`.card[data-card="${id}"]`)!.getBoundingClientRect(), k = 800 / document.querySelector('.noted .origin')!.getBoundingClientRect().width; return { layer: key, x: (o.x + b.x - c.x) * k, y: (o.y + b.y - c.y) * k, w: b.w * k } }, id)
  const top = await by('Mod-6'), was = await ink(top.id); assert.equal(was.layer, 'in:#beside')
  await p.keyboard.press('Escape'); await pause(100)
  await el(top).click({ button: 'right', position: { x: 40, y: 12 } }); await p.keyboard.press('Escape')
  const before = await board()
  // Carried out past the left and top edges.
  await el(await by('Needs')).click({ position: { x: 90, y: 14 } }); const c = await box(await by('Needs')); await drag({ x: c.x + 90, y: c.y + 14 }, { x: n.x + 20, y: n.y - 30 })
  const now = await board(); assert.ok(now.shift.x > before.shift.x && now.shift.y > before.shift.y, `it grew to the left and upwards ${JSON.stringify(now.shift)}`)
  const then = await ink(top.id); near(then.x, was.x, 1.5, 'sideways'); near(then.y, was.y, 1.5, 'up and down'); near(then.w, was.w, 1, 'size')
  await p.keyboard.press('ControlOrMeta+z'); await pause(200); assert.equal((await board()).shift.x, before.shift.x)
})

test('writing near the foot of a white slide makes it grow ahead of the pen', async () => {
  const was = await board(), n = (await f.locator('.sheet.noted').boundingBox())!
  await p.keyboard.press('Escape'); await p.keyboard.press('p'); await pause(100)
  await stroke(p, [[n.x + 220, n.y + n.height - 14], [n.x + 280, n.y + n.height - 8], [n.x + 340, n.y + n.height - 16]]); await pause(300)
  assert.ok((await board()).h > was.h + 60); await p.keyboard.press('Escape'); await pause(100)
})

test('a note dropped on another hangs from it, and what hung from it goes along', async () => {
  await f.locator('.board').first().focus(); await typed('Loose end'); const loose = await by('Loose'), to = await by('Two states')
  const x = await box(loose), z = await box(to); await drag({ x: x.x + 50, y: x.y + 14 }, { x: z.x + 60, y: z.y + 20 })
  const b = await board(); assert.ok(b.links.some(l => l.a === to.id && l.b === loose.id)); assert.ok(!b.links.some(l => l.a === 'slide' && l.b === loose.id))
  const after2 = await by('Loose'), on = await by('Two states'); assert.ok(after2.x >= on.x + on.w || after2.y >= on.y + on.h, 'beside or below it, not on top')
})

test('a line is drawn from one note to another, given words and an arrow, and taken away', async () => {
  await f.locator('.board').first().focus(); await typed('Another'); const from = await by('Another'), to = await by('Mod-6')
  await el(from).click({ position: { x: 60, y: 12 } }); await pause(100)
  const x = await box(from), z = await box(to); await drag({ x: x.x + x.width, y: x.y + x.height / 2 }, { x: z.x + 40, y: z.y + 16 })
  let l = (await board()).links.find(k => (k.a === from.id && k.b === to.id) || (k.a === to.id && k.b === from.id)); assert.ok(l, 'joined')
  await f.evaluate(id => { const d = (window as any).reader.desk; d.pick(d.target(), [], id) }, l!.id); await p.keyboard.press('Enter'); await pause(100); await p.keyboard.type('leads to'); await p.keyboard.press('Enter'); await pause(100)
  await f.locator('#cardbar').getByRole('button', { name: 'Arrow', exact: true }).click(); await pause(100)
  l = (await board()).links.find(k => k.id === l!.id); assert.equal(l!.text, 'leads to'); assert.equal(l!.look, 'arrow'); assert.equal(await f.locator('.linewords span').textContent(), 'leads to'); assert.equal(await f.locator('.lines .head').count(), 1)
  await f.locator('.board').first().focus(); await p.keyboard.press('Backspace'); await pause(100); assert.ok(!(await board()).links.some(k => k.id === l!.id))
})

test('a branch folds away, one note shrinks to its title, and so does the whole graph', async () => {
  await p.keyboard.press('Escape'); const top = await by('Mod-6'); await el(top).click({ position: { x: 60, y: 12 } }); await p.keyboard.press('f'); await pause(150)
  assert.equal(await el(await by('Needs')).isVisible(), false); assert.equal(await el(top).locator('.fold').textContent(), '3')
  await p.keyboard.press('f'); await pause(150); assert.equal(await el(await by('Needs')).isVisible(), true)
  const tall = (await by('Two states')).h; await el(await by('Two states')).click({ position: { x: 60, y: 14 } }); await p.keyboard.press('m'); await pause(250); assert.ok((await by('Two states')).h <= tall); assert.equal(await el(await by('Two states')).locator('.short').isVisible(), true); await p.keyboard.press('m'); await pause(200)
  const was = await board(); await bar('Shrink every note to its title').click(); await pause(500)
  const small = await board(); assert.ok(small.cards.every(c => c.min && c.h < 46)); assert.ok(small.h <= was.h)
  await bar('Open every note').click(); await pause(500)
  const back = await board(); assert.deepEqual(back.cards.map(c => [c.x, c.y]), was.cards.map(c => [c.x, c.y]), 'each is back where it was')
})

test('an answer from ChatGPT keeps its table, formula and diagram, and splits into joined notes', async () => {
  await f.evaluate(() => (window as any).goto('2')); await pause(500)
  const html = '<h2>Ring counter</h2><p>A single 1 goes round.</p><h3>States</h3><table><thead><tr><th>Clock</th><th>Q</th></tr></thead><tbody><tr><td>0</td><td>1000</td></tr><tr><td>1</td><td>0100</td></tr></tbody></table><h3>Count</h3><p>With n flip-flops: <span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>n</mi></mrow><annotation encoding="application/x-tex">n</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">n</span></span> states.</p><h3>Picture</h3><pre><code class="language-mermaid">graph LR\nA[1000] --> B[0100]\nB --> C[0010]\nC --> D[0001]\nD --> A</code></pre>'
  await copy(html, 'Ring counter')
  // On its own it would go on the page, as in any note. Asked for, it is a node.
  await f.locator('#beside .sheet').first().click({ button: 'right', position: { x: 200, y: 120 } }); await f.getByRole('menuitem', { name: /Paste as a new note/ }).click(); await pause(3500)
  const one = await by('Ring counter'), c = el(one); assert.equal(await c.locator('td').count(), 4); assert.equal(await c.locator('.katex').count(), 1); assert.equal(await c.locator('.diagram svg').count(), 1)
  await f.getByRole('button', { name: /Split it into 4 notes/ }).click(); await pause(2500)
  const b = await board(), root = await by('Ring counter'), kids = b.links.filter(l => l.a === root.id).length; assert.equal(b.cards.length, 4); assert.equal(kids, 3)
  for (const [i, x] of b.cards.entries()) for (const z of b.cards.slice(i + 1)) assert.ok(x.x + x.w <= z.x || z.x + z.w <= x.x || x.y + x.h <= z.y || z.y + z.h <= x.y, `${x.title} and ${z.title} are apart`)
  await writeFile(`${OUT}/notes-split.png`, await p.screenshot())
})

test('part of the slide becomes a note that knows where it came from', async () => {
  await f.evaluate(() => (window as any).goto('3')); await pause(500)
  await bar(/Cut out part/).click(); const s = (await f.locator('.sheet[data-sheet="3"]').boundingBox())!
  await drag({ x: s.x + s.width * 0.1, y: s.y + s.height * 0.2 }, { x: s.x + s.width * 0.5, y: s.y + s.height * 0.6 }); await pause(900)
  const b = await board(), l = b.links[0]; assert.equal(b.cards.length, 1); near(l.spot!.x, 0.1, 0.01, 'left'); near(l.spot!.w!, 0.4, 0.01, 'width'); assert.equal(await f.locator('.card img').count(), 1)
  assert.equal(await f.locator('.pins .pin').textContent(), '1'); assert.equal(await f.locator('.card > .pin').textContent(), '1')
  // The number on the slide leads to the note.
  await p.keyboard.press('Escape'); await f.locator('.pins .pin').click(); await pause(300); assert.equal(await f.locator('.card.on').count(), 1)
})

test('it is all there when the PDF is opened again, and search finds it', async () => {
  await f.evaluate(() => (window as any).flush()); await pause(300)
  const was = await f.evaluate(() => { const d = (window as any).reader.doc; return [...d.boards].map(([k, b]: any) => [k, b.cards.length]).filter(([, n]: any) => n) })
  await p.reload(); await p.waitForSelector('body.ready'); await pause(500)
  await p.locator('.card').filter({ has: p.getByRole('button', { name: /^Open Counters/ }) }).locator('.open').first().click(); await pause(2500); f = await inner(p); await f.evaluate('window.__name = f => f')
  const now = await f.evaluate(() => { const d = (window as any).reader.doc; return [...d.boards].map(([k, b]: any) => [k, b.cards.length]).filter(([, n]: any) => n) })
  assert.deepEqual(now, was); assert.equal(await f.locator('body').evaluate(e => e.classList.contains('pair')), true, 'the notes are open, as they were left')
  await f.evaluate(() => (window as any).goto('1')); await pause(600); assert.equal((await by('Two states')).mark, 'trap')
})

test('the PDF has each white slide right after its slide, with words that can be selected', async () => {
  const bytes = await got(async () => { await f.evaluate(() => { const r = (window as any).reader; void r.doc.toPdf(r.w.doc.items, r.doc.order.filter((k: string) => !k.startsWith('+notes') || r.doc.boardOf(k).cards.length)).then((b: Uint8Array) => { const x = document.createElement('a'); x.href = URL.createObjectURL(new Blob([b as BlobPart], { type: 'application/pdf' })); x.download = 'notes.pdf'; x.click() }) }) })
  await writeFile(`${OUT}/notes.pdf`, bytes)
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise
  assert.equal(doc.numPages, 7)
  const words = async (n: number) => (await (await doc.getPage(n)).getTextContent()).items.map(i => ('str' in i ? i.str : '')).join(' ').replace(/\s+/g, ' ')
  assert.match(await words(2), /Two states are left over/); assert.match(await words(2), /Trap/); assert.match(await words(4), /Clock/)
  const one = (await doc.getPage(1)).getViewport({ scale: 1 }), white = (await doc.getPage(2)).getViewport({ scale: 1 }), size = await f.evaluate(() => { const r = (window as any).reader, k = r.doc.order[1], q = r.doc.page(k); return { w: q.w, h: q.h } }); assert.equal(one.width, 960); near(white.width, size.w, 1.5, 'as wide as on screen'); near(white.height, size.h, 1.5, 'and as tall')
})

test('a removed slide takes its notes along, and brings them back', async () => {
  await f.evaluate(() => (window as any).goto('2')); await pause(500); await f.locator('.board').first().focus(); await p.keyboard.press('Escape'); await f.locator('#rail').getByRole('button', { name: /Remove/ }).click(); await pause(600)
  assert.equal(await f.locator('#total').textContent(), '/ 3'); assert.equal(await f.evaluate(() => (window as any).reader.doc.order.length), 5)
  await f.locator('.toast').getByRole('button', { name: 'Undo' }).click(); await pause(700); assert.equal(await f.locator('#total').textContent(), '/ 4'); assert.equal((await board()).cards.length, 4)
})

test('without the slide beside them, white slides follow their slides', async () => {
  await f.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(600)
  await f.evaluate(() => (window as any).goto('1')); await pause(500); await f.getByRole('button', { name: 'Next page' }).click(); await pause(600)
  assert.equal(await f.locator('.sheet.now').evaluate(e => e.classList.contains('noted')), true); assert.equal(await f.locator('#page').inputValue(), '1'); assert.match((await f.locator('#total').textContent())!, /notes/)
  assert.equal(await f.locator('.sheet.now .card').count() > 3, true)
  const layer = await f.evaluate(() => { const w = (window as any).reader.w; return [...w.layers.values()].filter((l: any) => l.items.length).map((l: any) => [l.key, l.items.length]) }); assert.deepEqual(layer, [['page', 2]], 'its ink is with it')
  await f.getByRole('button', { name: 'Next page' }).click(); await pause(500); assert.equal(await f.locator('#page').inputValue(), '2')
})

test('with a note picked the keys are for the notes, and the slide stays', async () => {
  await f.evaluate(() => (window as any).goto('1')); await pause(400); if (!(await f.locator('body.pair').count())) { await f.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(600) }
  const at = () => f.evaluate(() => { const d = (window as any).reader.desk; return d.title(d.boardOf(d.at).cards.find((c: any) => c.id === [...d.sel][0])) as string })
  await el(await by('Mod-6')).click({ position: { x: 60, y: 12 } }); await p.keyboard.press('ArrowRight'); await pause(100); assert.ok(!/^Mod-6/.test(await at()), 'to the note on its right')
  await p.keyboard.press('ArrowLeft'); await pause(100); assert.match(await at(), /^Mod-6/); assert.equal(await f.evaluate(() => (window as any).reader.desk.r.slide()), '1')
  // Space opens it large, to read or go on writing in.
  await p.keyboard.press('Space'); await pause(400); assert.equal(await f.locator('#large .tiptap h2').textContent(), 'Mod-6 counter'); assert.equal(await f.locator('#cardbar').isVisible(), false)
  await p.keyboard.press(LAST); await p.keyboard.press('Enter'); await p.keyboard.type('Six states'); await p.keyboard.press('Escape'); await pause(300)
  assert.equal(await f.locator('#large').count(), 0); assert.match(await el(await by('Mod-6')).innerText(), /Six states/)
  // The bar over the note steps aside for the keys and comes back with the mouse.
  const seen = () => f.locator('#cardbar').evaluate(e => getComputedStyle(e).opacity); assert.equal(await seen(), '0'); await p.mouse.move(900, 500); await p.mouse.move(910, 506); await pause(80); assert.equal(await seen(), '1')
})

test('the same notes read as a list, each inside its margin', async () => {
  await bar('Read them as a list').click(); await pause(300)
  const all = await f.locator('.sheet.noted .card').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(), s = e.closest('.sheet')!.getBoundingClientRect(); return [r.x - s.x, r.y, s.right - r.right, r.bottom] }))
  assert.ok(all.every(([l, , r]) => l > 8 && r > 8), 'inside the white slide'); all.sort((x, y) => x[1] - y[1]); assert.ok(all.every(([, y], i) => !i || y >= all[i - 1][3]), 'one under the other')
  await f.evaluate(() => (window as any).goto('2')); await pause(400); assert.ok(await f.locator('.sheet.noted').first().evaluate(e => e.classList.contains('listed') && parseFloat(getComputedStyle(e).paddingLeft) > 10), 'so do the next slide’s')
  await bar('See them as a map').click(); await pause(200)
})

test('notes move to another slide, are copied to one, and come from a layout', async () => {
  await f.evaluate(() => (window as any).goto('1')); await pause(400); const n = (await board()).cards.length
  await el(await by('Two states')).click({ button: 'right', position: { x: 60, y: 12 } }); await f.getByRole('menuitem', { name: /Move to another slide/ }).click(); await pause(200); await f.getByRole('button', { name: 'Slide 4' }).click(); await pause(500)
  const left = (await board()).cards.length; assert.ok(left < n); await f.getByRole('button', { name: 'Go there' }).click(); await pause(600)
  const there = await board(); assert.equal(there.cards.length, n - left, 'with whatever hangs from it'); assert.deepEqual([there.cards[0].title, there.cards[0].mark], ['Two states are left over', 'trap']); assert.equal(there.links.filter(l => l.a === 'slide').length, 1)
  await p.keyboard.press('ControlOrMeta+z'); await pause(400); assert.equal((await board()).cards.length, 0, 'one undo puts it back'); await p.keyboard.press('ControlOrMeta+Shift+z'); await pause(400)
  await el(await by('Two states')).click({ position: { x: 60, y: 12 } }); await p.keyboard.press('ControlOrMeta+c'); await pause(150); await p.keyboard.press('Escape'); await p.keyboard.press('ControlOrMeta+v'); await pause(400); assert.equal((await board()).cards.length, (n - left) * 2, 'copied beside itself')
  await bar('More').click(); await f.getByRole('menuitem', { name: /Start from a layout/ }).click(); await pause(150); await f.getByRole('menuitem', { name: /^Comparison/ }).click(); await pause(500); await p.keyboard.press('Escape'); await pause(150)
  const b = await board(); assert.ok(b.cards.length >= 5, 'the layout joins what is there')
  for (const [i, x] of b.cards.entries()) for (const z of b.cards.slice(i + 1)) assert.ok(x.x + x.w <= z.x || z.x + z.w <= x.x || x.y + x.h <= z.y || z.y + z.h <= x.y, `${x.title} and ${z.title} are apart`)
})

test('a note slide can be dragged to another slide among the pages', async () => {
  await f.getByRole('button', { name: 'Pages', exact: true }).click(); await pause(600)
  const order = () => f.evaluate(() => { const d = (window as any).reader.doc; return d.order.map((k: string) => (k.startsWith('+notes') ? `n${d.numberOf(k)}` : k)) as string[] }), was = await order(), k = await f.evaluate(() => (window as any).reader.doc.order.find((x: string) => x.startsWith('+notes')) as string)
  const n = (await f.locator(`#panel [data-key="${k}"]`).boundingBox())!, to = (await f.locator('#panel [data-key="3"]').boundingBox())!
  await p.mouse.move(n.x + n.width / 2, n.y + n.height / 2); await p.mouse.down(); await p.mouse.move(n.x + n.width / 2 + 6, n.y + 40, { steps: 4 }); await p.mouse.move(to.x + to.width / 2, to.y + to.height - 4, { steps: 8 }); await pause(150); await p.mouse.up(); await pause(400)
  const now = await order(), count = (l: string[], x: string) => l.filter(y => y === x).length; assert.equal(count(now, 'n3'), count(was, 'n3') + 1); assert.equal(count(now, 'n1'), count(was, 'n1') - 1); assert.equal(now[now.indexOf('3') + 1], 'n3', 'it follows its new slide')
  await p.keyboard.press('ControlOrMeta+z'); await pause(400); assert.deepEqual(await order(), was); await f.getByRole('button', { name: 'Pages', exact: true }).click(); await pause(300)
})

test('ink that would not show on the other slide changes over by itself', async () => {
  await f.evaluate(() => (window as any).goto('1')); await pause(400); await p.keyboard.press('Escape'); await p.keyboard.press('p'); await pause(200)
  const last = () => f.evaluate(() => (window as any).reader.w.doc.items.at(-1).color as string), s = (await f.locator('.sheet[data-sheet="1"]').boundingBox())!, n = (await f.locator('.sheet.noted').first().boundingBox())!
  const onSlide = () => stroke(p, [[s.x + 80, s.y + s.height * 0.6], [s.x + 150, s.y + s.height * 0.63], [s.x + 220, s.y + s.height * 0.6]]), onWhite = () => stroke(p, [[n.x + 40, n.y + n.height - 40], [n.x + 90, n.y + n.height - 48], [n.x + 140, n.y + n.height - 40]])
  await f.getByRole('button', { name: /^Colour \d+, #ffffff/ }).click(); await onSlide(); const pale = await last(); assert.equal(pale.toLowerCase(), '#ffffff')
  await onWhite(); assert.notEqual((await last()).toLowerCase(), '#ffffff', 'white on white would be lost'); assert.ok(await f.getByText(/the pen changed/).isVisible())
  await onSlide(); assert.equal((await last()).toLowerCase(), '#ffffff', 'and it changes back'); await p.keyboard.press('Escape')
})
