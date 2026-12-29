// The rough sheet, on a mock test that counts every sign of the person leaving the page.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Page } from 'playwright'
import { lookForQuestion, type Found } from '../../src/rough/question.ts'
import { colours, pause, rig, saved, toggle, type Rig } from './helpers.ts'

let r: Rig
before(async () => { r = await rig({ width: 1340, height: 800 }) })
after(async () => { await r.close() })

type P = [number, number]
/** Press its key, as Chrome would. */
async function press(p: Page) {
  await p.bringToFront()
  await r.sw.evaluate(async url => {
    const [t] = (await chrome.tabs.query({ active: true })).filter(t => t.url === url)
    // @ts-expect-error dispatch exists on events inside the extension's own worker
    chrome.commands.onCommand.dispatch('rough-sheet', t)
  }, p.url())
  await pause(650)
}
const open = async (path: string) => { const p = await r.ctx.newPage(); await p.goto(r.base + path); await pause(250); return p }
const board = async (p: Page) => (await p.locator('.pad .board').boundingBox())!
const line = async (p: Page, pts: P[], hold = 0, steps = 2) => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q, { steps }); if (hold) await pause(hold); await p.mouse.up(); await pause(60) }
const squiggle = (x: number, y: number, w = 90, amp = 7): P[] => Array.from({ length: 15 }, (_, i) => [x + (w * i) / 14, y + Math.sin(i / 1.6) * amp])
const tool = (p: Page, name: string) => p.locator(`.pad [aria-label="${name}"]`).click()
const name = (p: Page) => p.locator('.pad .name b').textContent()
/** What is on the sheet in front, asked of the page's own copy. Written out as text, because the test runner adds helpers of its own to functions. */
const LOOK = `how => {
  const b = window.__rough.board, l = b.doc.items
  return how === 'n' ? l.length : how === 'loose' ? l.filter(i => !i.set).length : how === 'kinds' ? l.map(i => i.kind || i.type) : how === 'view' ? [b.x, b.y, b.k] : how === 'chosen' ? b.selection.size : JSON.parse(JSON.stringify(l))
}`
const ink = <T>(p: Page, how: string): Promise<T> => r.sw.evaluate(`(async () => {
  const [t] = (await chrome.tabs.query({ active: true })).filter(t => t.url === ${JSON.stringify(p.url())})
  const [out] = await chrome.scripting.executeScript({ target: { tabId: t.id }, args: [${JSON.stringify(how)}], func: ${LOOK} })
  return out.result
})()`)
/** Set something in the page's own copy that a hand would need many steps for. */
const put = (p: Page, body: string) => r.sw.evaluate(`(async () => { const [t] = (await chrome.tabs.query({ active: true })).filter(t => t.url === ${JSON.stringify(p.url())}); await chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => { const pad = window.__rough; ${body} } }) })()`)
const log = (p: Page) => p.evaluate(() => (window as unknown as { log: { blur: number; hidden: number; focusout: number; down: number; wheel: number; key: string[]; click: number } }).log)
/** Fresh sheets, with the pen in hand. */
const fresh = async (p: Page, wait = 500) => { await tool(p, 'More'); await p.locator('.pop').getByText('Start fresh sheets').click(); await pause(wait); await tool(p, 'Pen') }
const shut = async (p: Page) => { await p.close(); await pause(60) }

test('it opens over a test, and nothing done in it reaches the page or looks like leaving it', async () => {
  const p = await open('exam.html')
  await p.locator('#nat').click(); await p.keyboard.type('4'); const before = await log(p)
  await press(p)
  assert.equal(await p.locator('.pad').isVisible(), true); assert.equal(await name(p), 'Q 1')
  const b = await board(p)
  await line(p, squiggle(b.x + 40, b.y + 60)); await line(p, squiggle(b.x + 40, b.y + 100))
  await p.mouse.wheel(0, 40); await tool(p, 'More'); await p.locator('.pop').getByText('Ruled').click(); await tool(p, 'More')
  await tool(p, 'Calculator'); for (const k of ['7', '×', '6', '=']) await p.locator(`.calc [data-key="${k}"]`).click()
  assert.equal(await p.locator('.calc .num').textContent(), '42')
  await p.locator('.calc [aria-label="Close calculator"]').click()
  assert.equal(await ink(p, 'n'), 2)
  assert.deepEqual(await log(p), before, 'the page heard nothing')
  // The caret is still where it was, so an answer can be typed straight on.
  await p.mouse.move(300, 500); await p.keyboard.type('2'); assert.equal(await p.locator('#nat').inputValue(), '42')
  await p.locator('label').nth(1).click(); assert.equal(await p.locator('input[type=radio]').nth(1).isChecked(), true, 'the page can be used beside it')
  await shut(p)
})

test('each question has its own sheet, across sections that number from 1 again', async () => {
  const p = await open('exam.html'); await press(p)
  await fresh(p, 700)
  const b = await board(p), at: P = [b.x + 40, b.y + 60]
  await line(p, squiggle(...at)); assert.equal(await ink(p, 'n'), 1)
  await p.locator('#next').click(); await pause(900); assert.equal(await name(p), 'Q 2'); assert.equal(await ink(p, 'n'), 0)
  await line(p, squiggle(...at)); await line(p, squiggle(at[0], at[1] + 50))
  await p.locator('#next').click(); await pause(900); assert.equal(await name(p), 'CS Q 1', 'question 1 of the next section'); assert.equal(await ink(p, 'n'), 0)
  await p.locator('#next').click(); await pause(900); assert.equal(await name(p), 'CS Q 2')
  await line(p, squiggle(...at)); await line(p, squiggle(at[0], at[1] + 40)); await line(p, squiggle(at[0], at[1] + 80))
  await p.locator('.tabs button').first().click(); await pause(900); assert.equal(await name(p), 'GA Q 1'); assert.equal(await ink(p, 'n'), 1)
  await p.locator('#pal button').nth(1).dispatchEvent('click'); await pause(900); assert.equal(await name(p), 'GA Q 2'); assert.equal(await ink(p, 'n'), 2)
  // Undo belongs to each sheet and is still there on coming back.
  await tool(p, 'Undo'); assert.equal(await ink(p, 'n'), 1); await tool(p, 'Redo'); assert.equal(await ink(p, 'n'), 2)
  // Turning to another sheet by hand is respected until the page moves on.
  await tool(p, 'Sheet before'); await pause(1500); assert.equal(await name(p), 'GA Q 1')
  await p.locator('#prev').click(); await pause(900); assert.equal(await name(p), 'GA Q 1'); await p.locator('#next').click(); await pause(900); assert.equal(await name(p), 'GA Q 2')
  await p.locator('.pad .name').click(); await pause(300)
  assert.deepEqual(await p.locator('.tile b').allTextContents(), ['GA Q 1', 'GA Q 2', 'CS Q 1', 'CS Q 2'])
  await shut(p)
})

test('a stroke under way when the question changes stays on its own sheet', async () => {
  const p = await open('exam.html'); await press(p); await fresh(p, 700)
  const b = await board(p)
  await p.mouse.move(b.x + 40, b.y + 80); await p.mouse.down(); await p.mouse.move(b.x + 120, b.y + 90, { steps: 5 })
  await p.evaluate(() => (document.getElementById('next') as HTMLElement).click()); await pause(1400)
  await p.mouse.move(b.x + 200, b.y + 60, { steps: 5 }); await p.mouse.up(); await pause(400)
  assert.equal(await name(p), 'Q 2'); assert.equal(await ink(p, 'n'), 0)
  await p.locator('#prev').click(); await pause(900); assert.equal(await ink(p, 'n'), 1)
  await shut(p)
})

test('ink, place and sheet survive a reload, and the next page of the same tab', async () => {
  const p = await open('exam.html'); await press(p); await fresh(p, 700)
  const b = await board(p); await line(p, squiggle(b.x + 40, b.y + 60))
  await p.reload(); await pause(1500)
  assert.equal(await p.locator('.pad').isVisible(), true, 'it comes back by itself'); assert.equal(await ink(p, 'n'), 1)
  await line(p, squiggle(b.x + 40, b.y + 120)); await p.reload(); await pause(1500); assert.equal(await ink(p, 'n'), 2, 'ink written just before leaving is kept')
  await p.goto(r.base + 'article.html'); await pause(1500); assert.equal(await p.locator('.pad').isVisible(), true)
  await p.goto(r.base + 'exam.html'); await pause(1500); assert.equal(await name(p), 'Q 1'); assert.equal(await ink(p, 'n'), 2)
  await press(p); assert.equal(await p.locator('.pad').isVisible(), false, 'its key puts it away')
  await p.reload(); await pause(1300); assert.equal(await p.locator('.pad').count(), 0, 'and then it stays away')
  await press(p); assert.equal(await ink(p, 'n'), 2, 'with everything still on it')
  await shut(p)
})

test('gold, chalk and cloth, for its pen and its highlighter, kept over a reload and in the PDF', async () => {
  const p = await open('exam.html'); await press(p); await fresh(p, 700); const b = await board(p), was = await p.evaluate(() => (window as unknown as { log: { blur: number; hidden: number; key: string[] } }).log)
  const pick = async (name: string) => { await p.locator('.pad .ink.any').click(); await pause(250); await p.locator('.pop .palette').getByRole('button', { name, exact: true }).click(); await pause(150); await p.keyboard.press('Escape'); await pause(80) }
  await pick('Zari gold'); await line(p, squiggle(b.x + 40, b.y + 60, 200)); await pick('Chalk'); await line(p, squiggle(b.x + 40, b.y + 100, 200)); await tool(p, 'Highlighter'); await pick('Pochampally'); await line(p, [[b.x + 40, b.y + 60], [b.x + 140, b.y + 60], [b.x + 250, b.y + 60]], 0, 6)
  const all = () => ink<{ pen: string; finish?: string }[]>(p, 'all').then(l => l.map(i => i.finish)); assert.deepEqual(await all(), ['zari', 'chalk', 'ikat'])
  assert.deepEqual(was, await log(p), 'the page has noticed none of it')
  await pause(600); await p.reload(); await pause(1500); assert.deepEqual(await all(), ['zari', 'chalk', 'ikat']); const c = await board(p); await tool(p, 'Highlighter'); await line(p, [[c.x + 40, c.y + 160], [c.x + 140, c.y + 160], [c.x + 250, c.y + 160]], 0, 6); assert.equal((await all()).at(-1), 'ikat', 'and still in hand')
  await pause(300); await tool(p, 'More'); await p.locator('.pop').getByText('Save every sheet as a PDF').click(); const pdf = await saved(r, 'rough work'), { PDFDocument, PDFRawStream, PDFName } = await import('pdf-lib'), doc = await PDFDocument.load(pdf)
  assert.match(doc.context.enumerateIndirectObjects().flatMap(([, o]) => (o instanceof PDFRawStream ? [String(o.dict.lookup(PDFName.of('Resources')) ?? '')] : [])).join(' '), /\/Cloth0/)
  await tool(p, 'Highlighter'); await p.locator('.pad .inks [aria-label="Colour 1"]').click(); await tool(p, 'Pen'); await p.locator('.pad .inks [aria-label="Colour 2"]').click(); await shut(p)
})

test('rubbing out, shapes, scribbling, and drawings that an eraser leaves alone', async () => {
  const p = await open('article.html'); await press(p); await fresh(p, 500)
  const b = await board(p), X = b.x, Y = b.y
  // Hold still at the end: a rough box becomes an exact one. The select tool has dots to size it by.
  await line(p, [[X + 60, Y + 60], [X + 160, Y + 63], [X + 158, Y + 130], [X + 62, Y + 127], [X + 61, Y + 63]], 700, 9)
  assert.deepEqual(await ink(p, 'kinds'), ['rect'])
  await tool(p, 'Select and move'); await line(p, [[X + 160, Y + 130], [X + 220, Y + 170]], 0, 5); await tool(p, 'Pen'); const [rect] = await ink<{ pts: number[] }[]>(p, 'all'), far = (k: number) => Math.max(...rect.pts.filter((_, i) => i % 3 === k)); assert.ok(far(0) > 200 && far(1) > 150, `pulled bigger by its corner: ${far(0)}, ${far(1)}`)
  await line(p, squiggle(X + 60, Y + 220)); assert.equal(await ink(p, 'n'), 2)
  // Scribble over it and hold still.
  const zig: P[] = Array.from({ length: 13 }, (_, i) => [X + 52 + (i % 2 ? 105 : 0), Y + 205 + i * 2.5]); await line(p, zig, 750, 6)
  assert.deepEqual(await ink(p, 'kinds'), ['rect']); await tool(p, 'Undo'); assert.equal(await ink(p, 'n'), 2)
  // A K-map is printed on the paper.
  await tool(p, 'K-maps, tables, trees'); await p.getByRole('button', { name: 'K-map, 3 variables' }).click(); await pause(200)
  const n = await ink<number>(p, 'n'); assert.ok(n > 12); assert.ok((await ink<number>(p, 'chosen')) > 10, 'it comes picked up')
  await tool(p, 'Eraser'); await line(p, [[X + 20, Y + 20], [X + b.width - 30, Y + 60], [X + 20, Y + 120], [X + b.width - 30, Y + 180], [X + 20, Y + 240], [X + b.width - 30, Y + 300], [X + 20, Y + 360], [X + b.width - 30, Y + 420]], 0, 12)
  assert.equal(await ink(p, 'loose'), 0, 'all handwriting is gone'); assert.equal(await ink(p, 'n'), n - 2, 'and the K-map is whole')
  await tool(p, 'Undo'); assert.equal(await ink(p, 'n'), n, 'one sweep is one undo')
  await shut(p)
})

test('choose, move, size, copy to another sheet, delete', async () => {
  const p = await open('article.html'); await press(p); await fresh(p, 500)
  const b = await board(p), X = b.x, Y = b.y, xs = async () => { const l = await ink<{ pts: number[] }[]>(p, 'all'); return l.map(i => Math.round(i.pts[0])) }
  await line(p, squiggle(X + 60, Y + 80)); await line(p, squiggle(X + 60, Y + 120)); await line(p, squiggle(X + 60, Y + 300))
  await tool(p, 'Select and move'); await line(p, [[X + 40, Y + 50], [X + 190, Y + 50], [X + 190, Y + 150], [X + 40, Y + 150], [X + 40, Y + 55]], 0, 6)
  assert.equal(await ink(p, 'chosen'), 2)
  await line(p, [[X + 100, Y + 100], [X + 200, Y + 140]], 0, 6); assert.deepEqual(await xs(), [160, 160, 60], 'moved together')
  await p.locator('.acts').getByText('Copy').click(); await tool(p, 'Another sheet'); await pause(300); assert.equal(await name(p), 'Sheet 2')
  await p.mouse.move(X + 200, Y + 200); await p.keyboard.press('Meta+v'); assert.equal(await ink(p, 'n'), 2, 'pasted on the next sheet')
  await p.locator('.acts').getByText('Delete').click(); assert.equal(await ink(p, 'n'), 0)
  await tool(p, 'Undo'); assert.equal(await ink(p, 'n'), 2)
  await shut(p)
})

test('typing on the sheet, and changing it afterwards', async () => {
  const p = await open('article.html'); await press(p); await fresh(p, 500); const b = await board(p), X = b.x, Y = b.y
  await tool(p, 'Type'); await p.mouse.click(X + 60, Y + 90); await pause(120); await p.keyboard.type('T(n) = 2T(n/2) + n'); await p.keyboard.press('Enter'); await p.keyboard.type('per case')
  await p.mouse.click(X + 300, Y + 300); await pause(120)
  const words = async () => (await ink<{ text?: string; at: { x: number; y: number } }[]>(p, 'all')).map(i => i.text)
  assert.deepEqual(await words(), ['T(n) = 2T(n/2) + n\nper case'], 'letters are words here, not keys for tools')
  await p.mouse.click(X + 80, Y + 92); await pause(120); await p.keyboard.type('!'); await p.keyboard.press('Escape'); await pause(80); assert.equal((await words())[0]!.at(-1), '!'); assert.equal((await words()).length, 1)
  await tool(p, 'Undo'); assert.deepEqual(await words(), ['T(n) = 2T(n/2) + n\nper case'])
  await tool(p, 'Pen'); await line(p, squiggle(X + 60, Y + 200)); assert.equal(await ink(p, 'n'), 2)
  // The calculator writes its sum below what was written last.
  await tool(p, 'Calculator'); for (const k of ['6', '×', '7', '=']) await p.locator(`.calc [data-key="${k}"]`).click(); await p.locator('.calc .put').click(); assert.equal((await words()).at(-1), '6 × 7 = 42'); const last = (await ink<{ at: { x: number; y: number } }[]>(p, 'all')).at(-1)!; assert.ok(last.at.y > 200 && last.at.y < 250, `under it: ${last.at.y}`)
  await p.locator('.calc [aria-label="Close calculator"]').click(); await shut(p)
})

test('a test in another site’s frame keeps the keyboard while the sheet beside it is used', async () => {
  const p = await open('player.html?far'); await pause(700); const f = p.frames().find(f => f.url().includes('exam.html'))!
  await press(p); await pause(700); assert.equal(await name(p), 'Q 1'); await tool(p, 'Pen')
  await f.locator('#nat').click(); await p.keyboard.type('3'); const was = await f.evaluate(() => JSON.stringify({ ...(window as unknown as { log: object }).log, key: 0 }))
  const b = await board(p); await line(p, squiggle(b.x + 40, b.y + 60)); await tool(p, 'More'); await tool(p, 'More'); await tool(p, 'Calculator'); await p.locator('.calc [data-key="7"]').click(); await p.locator('.calc [aria-label="Close calculator"]').click()
  await tool(p, 'Type'); await p.mouse.click(b.x + 60, b.y + 160); await pause(200); assert.equal(await p.locator('.typing').count(), 0, 'it won’t type here, and says why'); assert.match((await p.locator('.pad .toast').textContent())!, /keyboard/)
  await p.keyboard.type('5'); assert.equal(await f.locator('#nat').inputValue(), '35', 'keys still go to the answer')
  assert.equal(await f.evaluate(() => JSON.stringify({ ...(window as unknown as { log: object }).log, key: 0 })), was, 'and it saw nothing')
  await tool(p, 'Pen'); await shut(p)
})

test('paper without end: scrolling, zooming, more room, and the way back', async () => {
  const p = await open('article.html'); await press(p); await fresh(p, 500)
  const b = await board(p), X = b.x, Y = b.y, page = await p.evaluate(() => scrollY)
  const more = p.locator('.side .more'), back = p.locator('.side .back'), lit = () => more.evaluate(e => e.classList.contains('on'))
  await line(p, squiggle(X + 60, Y + 60)); assert.equal(await lit(), false); await line(p, squiggle(X + 60, Y + b.height - 40)); assert.equal(await lit(), true, 'near the foot the button for more lights up')
  await more.click(); await pause(350); assert.ok((await ink<number[]>(p, 'view'))[1] > 200); assert.equal(await lit(), false)
  await p.mouse.move(X + 200, Y + 200); await p.mouse.wheel(0, 1500); await pause(150); assert.equal(await back.isVisible(), true)
  await back.click(); await pause(350); assert.equal(await back.isVisible(), false)
  // The bar goes by how far it is pulled. A press beside its handle moves nothing.
  const bar = (await p.locator('.side').boundingBox())!, thumb = (await p.locator('.side .thumb').boundingBox())!, y0 = (await ink<number[]>(p, 'view'))[1]
  await p.mouse.click(bar.x + 9, thumb.y > bar.y + 60 ? bar.y + 40 : thumb.y + thumb.height + 20); assert.equal((await ink<number[]>(p, 'view'))[1], y0)
  await line(p, [[bar.x + 9, thumb.y + 20], [bar.x + 9, thumb.y - 40]], 0, 5); assert.ok((await ink<number[]>(p, 'view'))[1] < y0 - 30, 'pulled up'); await p.mouse.move(X + 200, Y + 200); await p.mouse.wheel(0, 400); await pause(250)
  await p.keyboard.down('Control'); await p.mouse.wheel(0, -60); await p.keyboard.up('Control'); await pause(120)
  const [, , k] = await ink<number[]>(p, 'view'); assert.ok(k > 1.4, `zoomed in: ${k}`)
  // Ink written while enlarged lands where the pen is, and is as thick as the rest.
  await line(p, [[X + 100, Y + 100], [X + 180, Y + 100]], 0, 6); const v = await ink<number[]>(p, 'view'), last = (await ink<{ pts: number[] }[]>(p, 'all')).at(-1)!
  assert.ok(Math.abs(last.pts[0] - (v[0] + 100 / v[2])) < 1.5 && Math.abs(last.pts[1] - (v[1] + 100 / v[2])) < 1.5)
  await p.locator('.head .zoom').click(); assert.equal((await ink<number[]>(p, 'view'))[2], 1)
  assert.equal(await p.evaluate(() => scrollY), page, 'the page under it never moved')
  await shut(p)
})

/** Put a stroke down, and see that it is there, that nothing else has changed, and that the paper lies where it lay. */
async function writes(p: Page, pts: P[], what: string, hold = 0) {
  const [was, at] = [await ink<{ id: string }[]>(p, 'all'), await ink<number[]>(p, 'view')]
  await line(p, pts, hold); const now = await ink<{ id: string }[]>(p, 'all')
  assert.equal(now.length, was.length + 1, `${what}: it writes`); assert.deepEqual(now.slice(0, was.length), was, `${what}: what was there stays as it was`); assert.deepEqual(await ink<number[]>(p, 'view'), at, `${what}: the paper stays`)
}
const straight = (a: P, b: P, n = 12): P[] => Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)])
const ring = (x: number, y: number, r: number): P[] => Array.from({ length: 34 }, (_, i) => [x + r * Math.cos(-1.5 + (i / 33) * 6.28), y + r * Math.sin(-1.5 + (i / 33) * 6.28)])

test('on the paper the pen always writes: at its edges, in its corners, and where the last line ended', async () => {
  const p = await open('article.html'); await press(p); await fresh(p, 500); const b = await board(p), X = b.x, Y = b.y, R = X + b.width, F = Y + b.height
  await writes(p, squiggle(X + 60, Y + 200), 'in the middle')
  for (const y of [40, 130, 260, 390]) await writes(p, squiggle(R - 4, Y + y, -50), `begun at the right edge, ${y} down`)
  await writes(p, squiggle(X + 60, F - 20), 'at the foot'); for (const x of [30, 70, 120]) await writes(p, squiggle(R - x, F - 22, 24, 4), `at the foot, ${x} from the right`); await writes(p, squiggle(X + 3, F - 60, 30), 'at the left edge')
  // A pen starts a hair beside the paper easily: on the header, which carries the whole sheet about, on the bar, on the tools.
  const stands = () => p.locator('.pad').boundingBox(), at = await stands()
  await writes(p, straight([X + 260, Y - 3], [X + 268, Y + 24]), 'begun above the paper'); await writes(p, straight([R + 3, Y + 100], [R - 20, Y + 118]), 'begun on the bar'); await writes(p, straight([X + 180, F + 2], [X + 190, F - 24]), 'begun below it'); assert.deepEqual(await stands(), at, 'the sheet stands where it stood')
  const n = await ink(p, 'n'); await p.mouse.click(X + 260, Y - 3); await p.mouse.dblclick(X + 262, Y - 3); await pause(80); assert.equal(await ink(p, 'n'), n, 'a press there that never comes on to the paper leaves nothing'); assert.deepEqual(await stands(), at)
  await fresh(p, 500)
  // A tree, two states with an arrow between them, a table. Each line begins just where another ended.
  await writes(p, straight([X + 200, Y + 40], [X + 120, Y + 120]), 'a branch', 650); await writes(p, straight([X + 122, Y + 122], [X + 70, Y + 200]), 'the next one from its end', 650); await writes(p, straight([X + 122, Y + 122], [X + 170, Y + 200]), 'and another')
  await writes(p, ring(X + 290, Y + 90, 34), 'a state', 650); await writes(p, straight([X + 325, Y + 90], [X + 420, Y + 92]), 'an arrow from its side')
  await writes(p, [...straight([X + 60, Y + 260], [X + 200, Y + 260]), ...straight([X + 200, Y + 260], [X + 200, Y + 340]), ...straight([X + 200, Y + 340], [X + 60, Y + 340]), ...straight([X + 60, Y + 340], [X + 60, Y + 262])], 'a box', 650); await writes(p, straight([X + 130, Y + 261], [X + 130, Y + 339]), 'a line across it')
  // A flick of the trackpad goes on for a while after the fingers have left it. The first letter ends that.
  await p.mouse.move(X + 300, Y + 300); for (let i = 0; i < 4; i++) await p.mouse.wheel(0, 14); await p.mouse.down(); await p.mouse.wheel(0, 14); await p.mouse.move(X + 316, Y + 306, { steps: 3 }); await p.mouse.up()
  const [, y] = await ink<number[]>(p, 'view'); for (let i = 0; i < 5; i++) await p.mouse.wheel(0, 14); assert.equal((await ink<number[]>(p, 'view'))[1], y); await pause(300); await p.mouse.wheel(0, 14); await pause(60); assert.ok((await ink<number[]>(p, 'view'))[1] > y, 'and then it rolls again')
  await shut(p)
})

test('ink is painted under the pen when the page was zoomed, on a page that enlarges itself, and while a sheet slides in', async () => {
  const p = await open('article.html'); await press(p); await fresh(p, 500); let row = 60
  // Plain dark ink, whatever the pen was dipped in last.
  await put(p, `Object.assign(pad.board.style, { pen: 'ball', color: '#14181f', finish: '', size: 4 })`)
  const size = async (z: number) => { await r.sw.evaluate(async ([url, z]) => { const t = (await chrome.tabs.query({})).find(t => t.url === url)!; await chrome.tabs.setZoom(t.id!, z) }, [p.url(), z] as const); await pause(350) }
  /** A level stroke: dark all along where the pen went, and nowhere else in its row. */
  const under = async (what: string) => {
    const b = await board(p), y = b.y + (row += 24), a = b.x + b.width * 0.55, w = 80; await p.mouse.move(a, y); await p.mouse.down(); await p.mouse.move(a + w, y, { steps: 9 }); await pause(60)
    for (const when of ['while writing', 'once written']) {
      const shot = await p.screenshot(), k = shot.readUInt32BE(16) / (await p.evaluate(() => innerWidth)), c = colours(shot, k), dark = (x: number) => { const [r, g, u] = c(x, y); return r + g + u < 420 }
      assert.ok([10, 30, 50, 70].every(d => dark(a + d)), `${what}, ${when}: it is where the pen went`); assert.ok([-60, -30, w + 30, w + 60].every(d => !dark(a + d)), `${what}, ${when}: and nowhere else`)
      if (when === 'while writing') { await p.mouse.up(); await pause(120) }
    }
  }
  await under('as it opens'); await size(1.25); await under('zoomed in'); await size(0.8); await under('zoomed out'); await size(1.5); await under('zoomed in more'); await size(1); await under('as it was')
  for (const css of ['html{zoom:1.2}', 'html{zoom:.85}', 'html{transform:scale(1.1);transform-origin:0 0}']) { const s = await p.addStyleTag({ content: css }); await p.evaluate(() => dispatchEvent(new Event('resize'))); await pause(150); await under(css); await s.evaluate(e => (e as HTMLElement).remove()); await p.evaluate(() => dispatchEvent(new Event('resize'))); await pause(150) }
  // A new sheet slides in from the side. A letter begun meanwhile is where the pen was once it has arrived.
  const b = await board(p); await tool(p, 'Another sheet'); await line(p, straight([b.x + 100, b.y + 100], [b.x + 160, b.y + 100])); await pause(350)
  const [one] = await ink<{ pts: number[] }[]>(p, 'all'), [x] = await ink<number[]>(p, 'view'); assert.ok(Math.abs(one.pts[0] - x - 100) < 1.5, `it began at ${one.pts[0] - x}`)
  await shut(p)
})

test('where there is no test, the sheet being written on stays in front whatever the page says', async () => {
  const p = await open('article.html'); await press(p); await fresh(p, 500); const b = await board(p), was = await name(p)
  await line(p, squiggle(b.x + 60, b.y + 60)); await p.evaluate(() => { const q = document.createElement('p'); q.textContent = 'Question 3: Consider the following grammar over a and b, and say which of these strings are in its language.'; document.body.prepend(q) })
  await pause(1800); assert.equal(await name(p), was); assert.equal(await ink(p, 'n'), 1)
  // The same words where a clock is running are another matter.
  await p.evaluate(() => { const q = document.createElement('p'); q.textContent = 'Time left: 59:12'; document.body.prepend(q) }); await pause(5600); assert.equal(await name(p), 'Q 3')
  await shut(p)
})

test('moving, sizing, standing at a side, the small button, and looking past it', async () => {
  const p = await open('exam.html'); await press(p)
  const box = async () => (await p.locator('.pad').boundingBox())!, a = await box()
  await line(p, [[a.x + 230, a.y + 18], [a.x - 170, a.y - 82]], 0, 8); const m = await box(); assert.ok(Math.abs(m.x - (a.x - 400)) < 3 && Math.abs(m.y - (a.y - 100)) < 3 && m.width === a.width)
  await line(p, [[m.x + m.width + 1, m.y + m.height + 1], [m.x + m.width - 119, m.y + m.height - 139]], 0, 8); const s = await box(); assert.ok(Math.abs(s.width - (m.width - 120)) < 4 && Math.abs(s.height - (m.height - 140)) < 4, JSON.stringify(s))
  await line(p, [[s.x + 230, s.y + 18], [1339, 300]], 0, 12); let d = await box(); assert.ok(d.height > 780 && d.x + d.width > 1325, 'stands at the right'); assert.ok(d.width > 500)
  await line(p, [[d.x - 1, 400], [d.x + 99, 400]], 0, 6); assert.ok(Math.abs((await box()).width - (d.width - 100)) < 3)
  d = await box(); await line(p, [[d.x + 230, d.y + 18], [600, 300]], 0, 10); assert.ok(Math.abs((await box()).width - s.width) < 3, 'floats again at the size it had')
  await tool(p, 'Fill the window'); assert.ok((await box()).width > 1310); await tool(p, 'Float again')
  await tool(p, 'Make it a small button'); assert.equal(await p.locator('.pad').isVisible(), false); assert.equal(await p.locator('.pill').textContent(), 'Q 1')
  await p.locator('.pill').click(); assert.equal(await p.locator('.pad').isVisible(), true)
  const eye = (await p.locator('.pad [aria-label="See the page beneath"]').boundingBox())!, faint = () => p.locator('.pad').evaluate(e => +getComputedStyle(e).opacity)
  await p.mouse.move(eye.x + 14, eye.y + 14); await p.mouse.down(); await pause(500); assert.ok((await faint()) < 0.1, 'held, it fades'); await p.mouse.up(); await pause(250); assert.equal(await faint(), 1)
  await p.mouse.click(eye.x + 14, eye.y + 14); await pause(150); assert.ok((await p.locator('.paper').evaluate(e => +getComputedStyle(e).opacity)) < 0.3, 'clicked, the paper is glass')
  await p.mouse.click(eye.x + 14, eye.y + 14); await pause(150); assert.equal(await p.locator('.paper').evaluate(e => +getComputedStyle(e).opacity), 1)
  await shut(p)
})

for (const [what, path, far] of [['the page', 'exam.html', false], ['part of the page', 'exam.html?full=main', false], ['a frame of the same site', 'player.html', false], ['another site’s frame', 'player.html?far', true]] as const)
  test(`full screen: ${what}`, async () => {
    const p = await open(path); await pause(500); await press(p); await pause(600)
    const f = path.startsWith('player') ? p.frames().find(f => f.url().includes('exam.html'))! : p.mainFrame()
    assert.equal(await name(p), 'Q 1', 'it finds the question')
    // With the pen, and clear of the buttons of the test, wherever the last one left it.
    await put(p, `pad.setTool('pen'); Object.assign(pad.prefs, { place: 'free', box: { x: 1, y: 1, w: 394, h: 400 } }); pad.layout()`); await pause(150)
    const b = await board(p); await line(p, squiggle(b.x + 40, b.y + 60)); await pause(500)
    const n = await ink<number>(p, 'n'), was = await f.evaluate(() => (window as unknown as { log: { blur: number } }).log.blur)
    await f.locator('#full').click(); await pause(1500)
    assert.ok(await f.evaluate(() => !!document.fullscreenElement))
    const pad = far ? f.locator('.pad') : (await f.locator('.pad').count()) ? f.locator('.pad') : p.locator('.pad')
    assert.equal(await pad.isVisible(), true, 'it is there in full screen')
    const c = (await pad.locator('.board').boundingBox())!; await line(p, squiggle(c.x + 40, c.y + 140)); await pause(600)
    await pad.locator('.tools [aria-label="Calculator"]').click(); assert.equal(await f.locator('.calc').isVisible(), true); await f.locator('.calc [aria-label="Close calculator"]').click()
    await f.locator('#next').click(); await pause(1300); assert.equal(await pad.locator('.name b').textContent(), 'Q 2', 'and follows the question')
    await f.locator('#prev').click(); await pause(1300)
    assert.equal(await f.evaluate(() => (window as unknown as { log: { blur: number } }).log.blur), was, 'the test never lost the keyboard')
    await f.evaluate(() => document.exitFullscreen()); await pause(1500)
    assert.equal(await p.mainFrame().locator('.pad').isVisible(), true); assert.equal(await name(p), 'Q 1'); assert.equal(await ink(p, 'n'), n + 1, 'what was written there is here')
    await shut(p)
  })

test('it works together with the pens on the page', async () => {
  const p = await open('article.html'); await press(p); await tool(p, 'Pen'); if (await p.locator('.pop').count()) await tool(p, 'Pen'); await toggle(r, p); await pause(500)
  const b = await board(p), n = await ink<number>(p, 'n')
  await line(p, squiggle(b.x + 40, b.y + 60)); assert.equal(await ink(p, 'n'), n + 1, 'the pen writes on the sheet, not through it')
  await p.mouse.move(b.x + 80, b.y + 90); await p.keyboard.press('e'); assert.equal(await p.locator('.pad [aria-label="Eraser"]').getAttribute('aria-pressed'), 'true')
  assert.equal(await p.getByRole('toolbar', { name: 'Screen Writer tools' }).getByRole('button', { name: 'Eraser' }).getAttribute('aria-pressed'), 'false', 'keys go to the one the pointer is on')
  await p.mouse.move(300, 300); await p.keyboard.press('h'); assert.equal(await p.getByRole('toolbar', { name: 'Screen Writer tools' }).getByRole('button', { name: 'Highlighter' }).getAttribute('aria-pressed'), 'true')
  await p.keyboard.press('r'); await pause(300); assert.equal(await p.locator('.pad').isVisible(), false); await p.getByRole('button', { name: 'Rough sheet' }).click(); await pause(300); assert.equal(await p.locator('.pad').isVisible(), true)
  await p.keyboard.press('p'); await toggle(r, p); await shut(p)
})

test('a figure from the page goes on the sheet, and the eraser leaves it there', async () => {
  const p = await open('exam.html'); await press(p); await fresh(p, 700)
  await tool(p, 'Copy a figure from the page'); await pause(200)
  await line(p, [[0, 0], [300, 40]], 0, 8); await pause(1500)
  assert.deepEqual(await ink(p, 'kinds'), ['image']); const b = await board(p), shot = await p.screenshot(), at = colours(shot)
  const mid = (await p.locator('.board').evaluate(() => 0), await ink<{ at: { x: number; y: number }; w: number; h: number }[]>(p, 'all'))[0], c = at(b.x + mid.at.x + mid.w - 20, b.y + mid.at.y + 8)
  assert.ok(Math.abs(c[0] - 0x2c) < 8 && Math.abs(c[1] - 0x5d) < 8 && Math.abs(c[2] - 0x8f) < 8, `the blue bar of the page: ${c}`)
  await tool(p, 'Eraser'); await line(p, [[b.x + 20, b.y + 30], [b.x + 400, b.y + 40]], 0, 8); assert.equal(await ink(p, 'n'), 1)
  await p.reload(); await pause(1500); assert.deepEqual(await ink(p, 'kinds'), ['image'], 'it is kept')
  await shut(p)
})

test('all of it saves as one PDF, and earlier sets can be brought back', async () => {
  const p = await open('exam.html'); await press(p); await fresh(p, 700)
  const b = await board(p); await line(p, squiggle(b.x + 40, b.y + 60)); await tool(p, 'K-maps, tables, trees'); await p.getByRole('button', { name: 'Truth table, 2 inputs' }).click()
  await pause(1700); await p.locator('#next').click(); await pause(900); await line(p, squiggle(b.x + 40, b.y + 60)); await pause(1800)
  await tool(p, 'More'); await p.locator('.pop').getByText('Save every sheet as a PDF').click()
  const pdf = await saved(r, 'rough work'); const { PDFDocument } = await import('pdf-lib'); assert.equal((await PDFDocument.load(pdf)).getPageCount(), 3, 'where the time went, then a page for each question')
  await fresh(p, 700); assert.equal(await ink(p, 'n'), 0)
  await tool(p, 'More'); await p.locator('.pop').getByText('Earlier rough work', { exact: true }).click(); await pause(300)
  assert.ok((await p.locator('.set').count()) >= 1); await p.locator('.set .item').first().click(); await pause(900)
  assert.equal(await name(p), 'Q 2'); assert.equal(await ink(p, 'n'), 1, 'back on the question the page is on')
  await shut(p)
})

test('it finds the question however a test writes it, and says nothing when it can’t be sure', async () => {
  const p = await open('article.html'), text = 'Consider a relation schema with five attributes and the following functional dependencies holding over it. How many candidate keys does it have, and which of them is the shortest among all of these?'
  const board = (n: number, on = 0, w = (i: number) => String(i)) => `<div>${Array.from({ length: n }, (_, i) => `<button class="${i + 1 === on ? 'btn current' : 'btn'}">${w(i + 1)}</button>`).join('')}</div>`
  const cases: [string, string, number | null, string?][] = [
    ['label and number together', `<div>Question No. 5</div><p>${text}</p>${board(12)}`, 5],
    ['in boxes of their own', `<div><span>Question No.</span> <span><b>17</b></span></div><p>${text}</p>${board(65)}`, 17],
    ['out of how many', `<h3>Question 9 of 65</h3><p>${text}</p>`, 9], ['short', `<p><b>Q.12</b> ${text}</p>${board(20, 12, i => `Q${i}`)}`, 12], ['with a full stop', `<p>Q. No. 31: ${text}</p>`, 31], ['Ques', `<div>Ques : 4</div><p>${text}</p>`, 4],
    ['Moodle', `<div class=info><h3 class=no>Question <span class=qno>7</span></h3><div>Not yet answered</div></div><p>${text}</p><nav>${Array.from({ length: 10 }, (_, i) => `<a href=#><span>Question </span>${i + 1}<span> Not yet answered</span></a>`).join('')}</nav>`, 7],
    ['the rest are in the page, hidden', `${[1, 2, 3, 4].map(i => `<div style="display:${i === 3 ? 'block' : 'none'}"><h4>Question ${i}</h4><p>${text}</p></div>`).join('')}`, 3],
    ['the rest wait at the side', `<div style="overflow:hidden;width:900px"><div style="display:flex;width:4000px;transform:translateX(-1000px)">${[1, 2, 3].map(i => `<section style="width:1000px;flex:none"><h4>Question ${i}</h4><p>${text}</p></section>`).join('')}</div></div>`, 2],
    ['a count, on a page that is a test', `<div>14 / 65</div><p>${text}</p><button>Submit Test</button>`, 14], ['only a board, with one marked', `<p>${text}</p><button>Mark for review</button>${board(30, 22)}`, 22],
    ['marks are not numbers of questions', `<div>Question 6</div><div>Marks: 2</div><p>Question carries 2 marks. ${text}</p>`, 6],
    ['a list of questions', [1, 2, 3].map(i => `<h4>Question ${i}</h4><p>${text}</p>`).join(''), null], ['a slide', `<div>3 / 40</div><p>${text}</p>`, null], ['an article', `<h1>Quiz 3 results</h1><p>Sales in Q3 2025 rose by 4%. ${text}</p>`, null], ['nothing', `<p>${text}</p>`, null],
    ['its section', `<div class=tabs><a class="tab">General Aptitude</a><a class="tab is-selected">Computer Science</a></div><div>Question No. 5</div><p>${text}</p>`, 5, 'Computer Science'],
  ]
  await p.evaluate('globalThis.__name = f => f')
  for (const [what, html, want, tab] of cases) {
    await p.evaluate(h => { document.body.innerHTML = h }, html)
    const got = await p.evaluate(`(${lookForQuestion.toString()})()`) as Found | null
    assert.equal(got?.n ?? null, want, what); if (tab) assert.equal(got?.tab, tab, what)
    if (got) assert.ok(got.words.includes('relation') && got.words.length > 15, `${what}: ${got.words}`)
  }
  await shut(p)
})
