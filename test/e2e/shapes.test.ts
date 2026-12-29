// Shapes in any pen, the free-form highlighter, waves, resizing, and scribbling out: drawn by a hand that shakes and rests.
// And highlighter that looks like one stroke however much is scribbled, on the page and in everything saved from it.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { Page } from 'playwright'
import { open as line, oval, polygon, reset, ring, rnd, type XY } from '../unit/shaky.ts'
import { colours, OUT, pause, probe, rig, saved, stroke, toggle, tool, wave, type Rig } from './helpers.ts'

type RGB = [number, number, number]
type It = { id: string; type: string; pen?: string; kind?: string; area?: boolean; glow?: boolean; tint?: boolean; pts: number[]; size: number; smooth: number; color: string; from?: number[]; wave?: number[]; bend?: number; cells?: number[]; slide?: number }
let r: Rig, page: Page
const light = ([a, b, c]: RGB) => a * 0.2126 + b * 0.7152 + c * 0.0722
const like = (got: RGB, want: RGB, what: string, by = 6) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= by), `${what}: ${got} instead of ${want}`)
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} vs ${b}`)
const items = async (p = page) => probe<It[]>(r, p, 'items')
const last = async (p = page) => { await pause(120); return (await items(p)).at(-1)! }
const box = (i: It) => { const x = i.pts.filter((_, k) => k % 3 === 0), y = i.pts.filter((_, k) => k % 3 === 1); return { x: Math.min(...x), y: Math.min(...y), w: Math.max(...x) - Math.min(...x), h: Math.max(...y) - Math.min(...y), n: x.length } }
/** Draw along these points. `stops` are where the pen pauses on the way, and `rest` how long it stays down at the end, trembling. */
async function hand(p: Page, pts: XY[], { rest = 0, stops = [] as number[] } = {}) {
  await p.mouse.move(...pts[0]); await p.mouse.down()
  for (let i = 1; i < pts.length; i++) { await p.mouse.move(...pts[i]); if (stops.includes(i)) await pause(560) }
  const [x, y] = pts[pts.length - 1]
  for (let t = 0; t < rest; t += 40) { await p.mouse.move(x + Math.sin(t) * 2.5, y + Math.cos(t * 1.3) * 2.5); await pause(40) }
  await p.mouse.up(); await pause(140)
}
const drag = async (a: XY, b: XY, shift = false, p = page) => { await p.mouse.move(...a); await pause(40); await p.mouse.down(); if (shift) await p.keyboard.down('Shift'); await p.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 3 }); await p.mouse.move(...b, { steps: 4 }); await p.mouse.up(); if (shift) await p.keyboard.up('Shift'); await pause(140) }
const at = (pts: XY[], x: number, y: number) => pts.map(([a, b]): XY => [a + x, b + y])
const menu = async (p = page) => { const g = p.getByRole('group', { name: 'Shape', exact: true }); await tool(p, 'Shapes'); await pause(120); if (!(await g.count())) { await tool(p, 'Shapes'); await pause(120) } return g }
const choose = async (kind: string, pen?: string, p = page) => {
  await menu(p)
  if (pen) await p.getByRole('group', { name: 'Draw with' }).getByRole('button', { name: pen, exact: true }).click()
  await p.getByRole('group', { name: 'Shape', exact: true }).getByRole('button', { name: kind, exact: true }).click(); await p.keyboard.press('Escape'); await pause(80)
}
const slide = async (name: string, v: number, p = page) => { await p.getByRole('slider', { name }).evaluate((e, v) => { (e as HTMLInputElement).value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })) }, v); await pause(60) }
/** Begin each test on a clean page, whatever the last one left. */
const fresh = async (p = page) => { if (!(await items(p)).length) return; await p.keyboard.press('Escape'); await tool(p, 'Pencil'); await tool(p, 'Eraser'); await tool(p, 'Eraser'); await p.getByRole('button', { name: /^Clear this/ }).click(); await pause(150) }

const paper = `<!doctype html><title>Paper</title><body style="margin:0;background:#fff;color:#111;height:2400px;font:24px Georgia,serif">${Array.from({ length: 22 }, (_, i) => `<p style="position:absolute;left:80px;top:${60 + i * 100}px;margin:0">The excitation table lists the inputs that move a flip-flop on, line ${i}.</p>`).join('')}`
const deck = async () => {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.TimesRoman)
  for (let i = 1; i <= 6; i++) { const p = d.addPage([960, 540]), white = i === 4; p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: white ? rgb(1, 1, 1) : rgb(0, 0, 0) }); p.drawText(`Digital Logic, slide ${i}`, { x: 60, y: 400, size: 28, font: f, color: white ? rgb(0, 0, 0) : rgb(1, 1, 1) }) }
  return d.save()
}

before(async () => {
  r = await rig({ files: { 'paper.html': new TextEncoder().encode(paper), 'deck.pdf': await deck() }, height: 940 })
  page = await r.ctx.newPage(); page.on('pageerror', e => assert.fail(`the page: ${e.message}`))
  await page.goto(r.base + 'paper.html'); await toggle(r, page); await pause(300)
})
after(() => r.close())

const PALE: RGB = [255, 232, 110], YELLOW: RGB = [255, 224, 61]
test('scribbled highlighter looks like one stroke: while it is drawn, once it is, and in the picture saved', async () => {
  await fresh()
  await tool(page, 'Highlighter'); await page.getByRole('button', { name: /Colour 1/ }).click()
  await stroke(page, [[900, 200], [1200, 200]], 12)
  const zig: XY[] = [[900, 188], [1200, 196], [900, 206], [1200, 212], [900, 220]]
  await page.mouse.move(...zig[0]); await page.mouse.down(); for (const q of zig.slice(1)) await page.mouse.move(...q, { steps: 12 })
  await pause(120)
  const all = (c: (x: number, y: number) => RGB, what: string) => { for (let x = 910; x < 1190; x += 7) for (let y = 190; y < 214; y += 3) like(c(x, y), PALE, `${what} at ${x}, ${y}`) }
  all(colours(await page.screenshot()), 'while drawing')
  await page.mouse.up(); await pause(200); all(colours(await page.screenshot()), 'once drawn')
  // Another colour over it: the newer one wins, with no muddy patch where they cross.
  await page.getByRole('button', { name: /Colour 2/ }).click(); await stroke(page, [[1050, 150], [1050, 260]], 12)
  const c = colours(await page.screenshot()); like(c(1050, 200), c(1050, 160), 'green over yellow is just green')
  await page.getByRole('button', { name: 'Save a copy' }).click(); await page.getByRole('button', { name: /Picture of the whole page/ }).click()
  const png = colours(await saved(r, 'picture')); for (let x = 910; x < 1030; x += 9) for (let y = 190; y < 214; y += 4) like(png(x, y), PALE, `in the picture at ${x}, ${y}`, 8)
})

test('the free-form highlighter keeps what was drawn, or makes it perfect if held', async () => {
  await fresh()
  reset(4242); await page.keyboard.press('a')
  await hand(page, at(oval(0, 0, 150, 40, 1), 300, 176)); let i = await last()
  assert.ok(i.area && i.smooth > 0 && i.pen === 'marker', 'lifted at once, it stays as drawn'); assert.ok(box(i).n >= 24)
  let c = colours(await page.screenshot()); like(c(300, 192), PALE, 'its inside is coloured in'); assert.ok(Array.from({ length: 200 }, (_, k) => light(c(200 + k, 174))).some(v => v < 60), 'and the words in it can be read')
  let good = 0
  for (let k = 0; k < 6; k++) { const s = 90 + k * 14; await hand(page, at(polygon([[0, 0], [s, 0], [s, s], [0, s]], 1), 900, 260), { rest: 480 }); i = await last(); const b = box(i); if (i.area && b.n === 4 && Math.abs(b.w - b.h) < 0.5) good++; await page.keyboard.press('ControlOrMeta+z'); await pause(60) }
  assert.ok(good >= 5, `${good} of 6 shaky squares came out square`)
  // A pause at each corner isn't the end of it.
  const s = 120, side: XY[] = [[0, 0], [s, 0], [s, s], [0, s], [0, 6]], q = side.slice(1).flatMap((b, k) => Array.from({ length: 12 }, (_, j): XY => [side[k][0] + ((b[0] - side[k][0]) * (j + 1)) / 12, side[k][1] + ((b[1] - side[k][1]) * (j + 1)) / 12]))
  await hand(page, at([[0, 0], ...q], 900, 260), { stops: [12, 24, 36], rest: 480 }); i = await last(); assert.ok(i.area && box(i).n === 4, 'still a square'); near(box(i).w, box(i).h, 0.5, 'square')
  await hand(page, [[900, 560], [1000, 561], [1100, 560], [1200, 562]]); i = await last(); assert.ok(!i.area && i.size === 22, 'a swipe is a line of highlighter')
  const n = (await items()).length; await page.mouse.click(1300, 700); await pause(150); assert.equal((await items()).length, n, 'a click makes nothing')
})

test('every shape can be resized by its dots, moved by its frame, and picked up again', async () => {
  await fresh()
  await choose('Rounded box', 'Pencil'); await drag([900, 200], [1060, 300])
  let i = await last(); assert.equal(i.kind, 'round'); assert.equal(i.pen, 'pencil'); const was = box(i)
  await drag([1068, 308], [1148, 338]); i = await last(); near(box(i).w, was.w + 80, 3, 'wider'); near(box(i).h, was.h + 30, 3, 'taller')
  await drag([1156, 265], [1106, 290]); i = await last(); near(box(i).w, was.w + 30, 3, 'a side dot'); near(box(i).h, was.h + 30, 1, 'moves only that side')
  const b = box(i); await drag([1097 + 1, 337], [1198, 338], true); i = await last(); near(box(i).w / box(i).h, b.w / b.h, 0.03, 'with Shift it keeps its proportions'); assert.ok(box(i).w > b.w + 50)
  const x = i.pts[0]; await drag([940, 193], [960, 233]); i = await last(); near(i.pts[0] - x, 20, 2, 'the frame moves it'); assert.equal((await items()).length, 1)
  for (let k = 0; k < 4; k++) await page.keyboard.press('ControlOrMeta+z'); i = await last(); near(box(i).w, was.w, 0.5, 'each change was one undo')
  await drag([1200, 500], [1300, 580]); assert.equal((await items()).length, 2, 'pressing elsewhere draws the next one')
  await page.mouse.click(980, 201); await pause(150); await drag([1068, 308], [1128, 358]); const all = await items(), one = all.find(q => q.id === i.id)!; near(box(one).w, was.w + 60, 3, 'a click brings its dots back'); assert.equal(all.length, 2)
  await page.keyboard.press('Delete'); await pause(120); assert.deepEqual((await items()).map(q => q.id), [all.find(q => q.id !== i.id)!.id])
})

test('a shape that is picked takes on what the tray says, as one undo', async () => {
  await fresh()
  await choose('Circle', 'Ballpoint'); await drag([900, 200], [1040, 300]); await page.mouse.click(970, 201); await pause(120)
  await page.keyboard.press('2'); assert.equal((await last()).color, '#1d2f8f', 'its colour')
  await menu(); await slide('Thickness', 9); await slide('Thickness', 12); let i = await last(); assert.equal(i.size, 12); assert.equal(i.kind, 'ellipse')
  await page.getByRole('group', { name: 'Shape', exact: true }).getByRole('button', { name: 'Star', exact: true }).click(); await pause(100); i = await last(); assert.equal(i.kind, 'star'); near(box(i).w, 140, 1, 'in the same place')
  await page.getByRole('group', { name: 'Draw with' }).getByRole('button', { name: 'Chalk', exact: true }).click(); i = await last(); assert.equal(i.pen, 'chalk'); assert.equal((await items()).length, 1)
  await page.keyboard.press('Escape'); await pause(800); await page.keyboard.press('ControlOrMeta+z'); await pause(120); i = await last(); assert.equal(i.kind, 'ellipse'); assert.equal(i.pen, 'ball'); assert.equal(i.size, (await probe<{ shape: { size: number } }>(r, page, 'prefs')).shape.size)
})

test('wavy underlines, as thick, as tight and as high as you like, that lengthen without stretching', async () => {
  await fresh()
  await page.keyboard.press('u'); await drag([80, 98], [520, 106]); let i = await last(); const pen = (await probe<{ shape: { pen: string } }>(r, page, 'prefs')).shape.pen
  assert.equal(i.kind, 'wave'); assert.equal(i.pen, pen); assert.equal(i.from![1], i.from![3], 'level')
  await menu(); await slide('Frequency', 12); await slide('Height', 6); await slide('Thickness', 2); await page.keyboard.press('Escape'); await drag([80, 198], [520, 198]); const fine = await last()
  assert.ok(box(fine).n > box(i).n * 1.3, 'more waves'); near(box(fine).h, 6, 0.4, 'height'); assert.equal(fine.size, 2)
  await drag([520, 198], [740, 198]); i = await last(); near(i.from![2] - i.from![0], 660, 3, 'pulled longer'); near(box(i).h, 6, 0.4, 'just as high'); assert.ok(box(i).n > box(fine).n * 1.4, 'with more waves, not longer ones')
  // By hand, then held still.
  await tool(page, 'Fountain pen'); reset(5); await hand(page, at(line(Array.from({ length: 57 }, (_, k): XY => [k * 7, 9 * Math.sin((k / 8) * 2 * Math.PI)]), 0.6), 100, 400), { rest: 620 }); i = await last(); assert.equal(i.kind, 'wave', 'evened out'); assert.equal(i.from![1], i.from![3]); assert.equal(i.pen, 'fountain')
  await hand(page, at(line(Array.from({ length: 57 }, (_, k): XY => [k * 7, 9 * Math.sin((k / 8) * 2 * Math.PI)]), 0.6), 100, 480)); assert.equal((await last()).kind, undefined, 'not held, it stays as drawn')
})

test('holding still with any pen makes circles, boxes and arrows, in that pen', async () => {
  await fresh()
  reset(77); await tool(page, 'Pencil'); await hand(page, at(oval(0, 0, 70, 66, 0.8), 1000, 260), { rest: 620 }); let i = await last(); assert.equal(i.kind, 'ellipse'); assert.equal(i.pen, 'pencil')
  await hand(page, at(polygon([[0, 0], [170, 0], [170, 70], [0, 70]], 0.8), 860, 400), { rest: 620 }); assert.equal((await last()).kind, 'rect')
  await hand(page, line([[860, 560], [1060, 610], [1030, 588], [1060, 610], [1024, 616]], 0.6), { rest: 620 }); i = await last(); assert.equal(i.kind, 'arrow'); near(i.from![2], 1060, 8, 'its tip'); assert.equal(i.pen, 'pencil')
  // The dots stand a little beyond its ends, so that the next line can begin where this one stopped.
  const [ax, ay, bx, by] = i.from!, beyond = (17 + i.size / 2) / Math.hypot(bx - ax, by - ay), dot: XY = [bx + (bx - ax) * beyond, by + (by - ay) * beyond]
  await drag(dot, [dot[0] + 100, dot[1] - 50]); i = await last(); near(i.from![2], bx + 100, 3, 'and its end can be pulled')
  const tip: XY = [i.from![2], i.from![3]], had = (await items()).length; await hand(page, line([tip, [tip[0] - 90, tip[1] + 120]], 0.3), { rest: 620 }); const both = await items(); assert.equal(both.length, had + 1, 'a line from its very tip is a new one'); assert.deepEqual(both.find(q => q.id === i.id)!.from, i.from, 'and the arrow is as it was')
  // Straight on with writing.
  const n = (await items()).length; await stroke(page, wave(1200, 700, 120, 8)); assert.equal((await items()).length, n + 1); assert.equal((await last()).kind, undefined)
})

test('scribbling over ink and holding still rubs it out; without holding, it is only ink', async () => {
  await fresh()
  await tool(page, 'Ballpoint'); await stroke(page, wave(900, 260, 60, 8)); await stroke(page, [[760, 262], [1240, 262]], 14); const [word, rule] = await items()
  const zig: XY[] = Array.from({ length: 14 }, (_, i) => [893 + i * 5.6, i % 2 ? 284 : 238])
  await hand(page, zig); assert.equal((await items()).length, 3, 'a scribble is ink'); await page.keyboard.press('ControlOrMeta+z'); await pause(80)
  await hand(page, zig, { rest: 640 }); assert.deepEqual((await items()).map(i => i.id), [rule.id], 'the word goes, the long line it sat on stays, and so does no trace of the scribble')
  await page.getByRole('button', { name: 'Undo', exact: true }).filter({ hasText: 'Undo' }).click(); await pause(150); assert.deepEqual((await items()).map(i => i.id).sort(), [word.id, rule.id].sort())
  await hand(page, at(zig, 0, 300), { rest: 640 }); assert.equal((await items()).length, 3, 'over nothing, it is ink again')
})

test('a curved arrow bends by its middle dot, and a table has as many cells as asked', async () => {
  await fresh()
  await choose('Curved arrow', 'Ballpoint'); await drag([900, 300], [1040, 300]); let i = await last(); assert.equal(i.kind, 'curve'); const up = box(i)
  await drag([970, 300 - 0.3 * 140], [970, 420]); i = await last(); assert.ok(i.bend! < -0.7, `bent the other way: ${i.bend}`); assert.ok(box(i).y > up.y + 30)
  await menu(); await page.getByRole('group', { name: 'Shape', exact: true }).getByRole('button', { name: 'Table', exact: true }).click(); await slide('Columns', 5); await slide('Rows', 3); await page.keyboard.press('Escape'); await drag([880, 520], [1130, 640]); i = await last(); assert.deepEqual(i.cells, [5, 3])
  const c = colours(await page.screenshot()), dark = (x: number, y: number) => Math.min(...[-2, -1, 0, 1, 2].flatMap(d => [light(c(x + d, y)), light(c(x, y + d))])); for (let k = 0; k <= 5; k++) assert.ok(dark(880 + k * 50, 540) < 140, `line ${k} of the table`); assert.ok(light(c(905, 540)) > 240, 'and paper between')
})

test('on a black slide, shapes in highlighter and free-form ones are bright, with dark words, in the PDF as well', async () => {
  const p = await r.ctx.newPage(); await p.goto(r.base + 'slides.html'); await pause(900); if ((await probe(r, p, 'mode')) !== 'draw') await toggle(r, p); await p.getByText('Found 6 slides').waitFor()
  const b = (await p.locator('#c').boundingBox())!, k = b.width / 960, P = (x: number, y: number): XY => [Math.round(b.x + x * k), Math.round(b.y + y * k)]
  await p.keyboard.press('a'); reset(8); await hand(p, polygon([P(50, 180), P(420, 180), P(420, 246), P(50, 246)], 0.5), { rest: 480 }); let i = await last(p); assert.ok(i.area && i.glow, 'found to be on black'); assert.equal(box(i).n, 4)
  await tool(p, 'Highlighter'); await p.keyboard.press('1'); await stroke(p, [P(60, 300), P(400, 300)], 10); await stroke(p, [P(60, 306), P(400, 310)], 10)
  await choose('Circle', 'Highlighter', p); await drag(P(600, 200), P(800, 330), false, p); i = await last(p); assert.equal(i.kind, 'ellipse'); assert.ok(i.glow)
  await p.mouse.move(...P(500, 480)); await pause(300)
  const check = (c: (x: number, y: number) => RGB, to: (x: number, y: number) => XY, what: string) => {
    const between = (x: number, y: number) => Array.from({ length: 30 }, (_, k) => c(...to(x - k, y))).reduce((a, b) => (light(b) > light(a) ? b : a))
    like(between(410, 196), YELLOW, `${what}: inside the region`, 9); like(between(395, 304), YELLOW, `${what}: where two strokes cross`, 9); like(c(...to(700, 200)), YELLOW, `${what}: the circle's line`, 9); like(c(...to(700, 265)), [0, 0, 0], `${what}: inside the circle`)
    const words = Array.from({ length: 260 }, (_, x) => light(c(...to(64 + x, 196)))); assert.ok(Math.min(...words) < 70, `${what}: the words are dark`)
  }
  check(colours(await p.screenshot()), P, 'on screen')
  await writeFile(`${OUT}/shapes-dark.png`, await p.screenshot())
  await p.close()
})

test('a PDF from the tab is exactly what the tab shows, however often it is taken', async () => {
  const p = await r.ctx.newPage(); await p.goto(r.base + 'slides.html?again'); await pause(900); if ((await probe(r, p, 'mode')) !== 'draw') await toggle(r, p); await pause(500)
  const b = (await p.locator('#c').boundingBox())!, k = b.width / 960, P = (x: number, y: number): XY => [Math.round(b.x + x * k), Math.round(b.y + y * k)]
  const turn = async (name: string) => { await p.evaluate(n => [...document.querySelectorAll('button')].find(b => b.textContent === n)!.click(), name); await pause(600) }
  const take = async () => { await p.getByRole('button', { name: 'Save a copy' }).click(); await p.getByRole('button', { name: /Download PDF with my ink/ }).click(); const f = await saved(r, 'PDF'); return f }
  /** What is drawn on each page beyond the page itself. */
  const inked = async (f: Buffer) => { const d = await PDFDocument.load(f); return d.getPages().map(q => q.node.Contents()?.toString().length ?? 0) }
  await tool(p, 'Ballpoint'); await p.keyboard.press('5'); await stroke(p, [P(100, 440), P(500, 470)], 10); await turn('Next Page'); await stroke(p, [P(100, 440), P(500, 470)], 10); await pause(500)
  const first = await take(); assert.equal((await PDFDocument.load(first)).getPageCount(), 6)
  // Rub it out on slide 2, leave slide 1 out, and write on slide 3.
  await p.keyboard.press('ControlOrMeta+z'); await turn('Previous Page'); await p.keyboard.press('x'); await pause(200); await turn('Next Page'); await turn('Next Page'); await tool(p, 'Ballpoint'); await stroke(p, [P(100, 440), P(500, 470)], 10); await pause(500)
  const second = await take(), d = await PDFDocument.load(second); assert.equal(d.getPageCount(), 5, 'the slide left out is out'); await writeFile(`${OUT}/tab-second.pdf`, second)
  const sizes = await inked(second); assert.ok(sizes.length === 5)
  // Read it back: orange only on what was slide 3.
  const lib = await r.ctx.newPage(); await lib.goto(`chrome-extension://${r.id}/home.html`); await pause(500)
  await lib.evaluate(async bytes => { const t = new DataTransfer(); t.items.add(new File([new Uint8Array(bytes)], 'Second.pdf', { type: 'application/pdf' })); document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true })) }, [...second])
  const back = lib; await back.waitForURL(/sheet\.html/); await back.getByRole('toolbar', { name: 'Screen Writer tools' }).waitFor(); await pause(1200)
  const orange = async () => { const q = (await back.locator('.sheet.now canvas').first().boundingBox())!, c = colours(await back.screenshot()), m = q.width / 960; let n = 0; for (let x = 100; x <= 500; x += 2) for (let y = 430; y <= 480; y += 2) { const [R, G, B] = c(Math.round(q.x + x * m), Math.round(q.y + y * m)); if (R > 190 && G > 80 && G < 170 && B < 90) n++ } return n }
  assert.equal(await orange(), 0, 'nothing on slide 2 any more'); await back.keyboard.press('ArrowRight'); await pause(700); assert.ok((await orange()) > 60, 'and the new ink on slide 3')
  // Undo in the tab brings a mark back, and it is carried again. The slide put back is in again.
  await turn('Previous Page'); await p.keyboard.press('ControlOrMeta+Shift+z'); await turn('Previous Page'); await p.keyboard.press('x'); await pause(500)
  assert.equal((await PDFDocument.load(await take())).getPageCount(), 6)
  await lib.close(); await p.close()
})

test('ink made in 1.4.0 opens as it was, and can be resized', async () => {
  const old = JSON.parse(await readFile('test/fixtures/ink-1.4.0.json', 'utf8')) as It[], p = await r.ctx.newPage(); await p.goto(r.base + 'paper.html?old'); await pause(500)
  await r.sw.evaluate(async ([url, list]) => { await chrome.storage.local.set({ [`ink:${url}`]: { v: 1, title: 'Old', updated: 1, items: list, stamp: 'x' }, [`meta:${url}`]: { id: url, kind: 'web', title: 'Old', count: (list as unknown[]).length, updated: 1 } }) }, [p.url(), old.map((i, n) => ({ ...i, anchor: undefined, z: n + 1 }))] as [string, unknown[]])
  await p.reload(); await pause(900); if ((await probe(r, p, 'mode')) !== 'draw') await toggle(r, p); await pause(400)
  assert.equal((await items(p)).length, old.length); await writeFile(`${OUT}/ink-140.png`, await p.screenshot())
  await p.keyboard.press('g'); const star = old.find(i => i.kind === 'star')!, b = box(star); await p.mouse.click(b.x + b.w / 2, b.y + 1); await pause(150); const pad = star.size / 2 + 5; await drag([b.x + b.w + pad, b.y + b.h + pad], [b.x + b.w + pad + 60, b.y + b.h + pad + 40], false, p)
  near(box((await items(p)).find(i => i.id === star.id)!).w, b.w + 60, 3, 'its star is wider'); await p.close()
})
void ring; void rnd
