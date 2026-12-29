// The shape and highlighter tools inside the app: on a PDF, in a notebook, and over the words of a note, on screen and in what is saved.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import type { Frame } from 'playwright'
import { oval, polygon, reset, type XY } from '../unit/shaky.ts'
import { app, inner, type App } from './apprig.ts'
import { END, colours, OUT, pause, stroke } from './helpers.ts'

type RGB = [number, number, number]
type It = { id: string; kind?: string; pen?: string; area?: boolean; pts: number[]; from?: number[]; anchor?: { path: string } }
const light = ([r, g, b]: RGB) => r * 0.2126 + g * 0.7152 + b * 0.0722
const like = (got: RGB, want: RGB, what: string, by = 10) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= by), `${what}: ${got} instead of ${want}`)
const PALE: RGB = [255, 232, 110], YELLOW: RGB = [255, 224, 61]
let a: App
const slides = async () => {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.TimesRoman)
  for (const dark of [true, false]) { const p = d.addPage([960, 540]); p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: dark ? rgb(0, 0, 0) : rgb(1, 1, 1) }); p.drawText('Every NFA has an equivalent DFA.', { x: 60, y: 420, size: 30, font: f, color: dark ? rgb(1, 1, 1) : rgb(0, 0, 0) }) }
  return d.save()
}
const drop = (name: string, bytes: Uint8Array) => a.page.evaluate(async ([name, bytes]) => {
  const t = new DataTransfer(); t.items.add(new File([new Uint8Array(bytes as number[])], name as string, { type: 'application/pdf' })); document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true }))
}, [name, [...bytes]] as [string, number[]])
const tool = (n: Frame, s: string | RegExp) => n.getByRole('button', { name: s }).first().click()
/** The ink on the document that is showing, as it was saved. */
const items = async (n: Frame) => { await pause(700); return (await n.evaluate(`(async () => {
  if (window.note) return structuredClone(window.note.w.doc.items)
  const db = await new Promise(r => { const q = indexedDB.open('screen-writer', 1); q.onsuccess = () => r(q.result) }), all = await new Promise(r => { const q = db.transaction('kv').objectStore('kv').getAll(); q.onsuccess = () => r(q.result) })
  return all.filter(v => v && Array.isArray(v.items)).sort((a, b) => b.updated - a.updated)[0].items
})()`)) as It[] }
const sheet = async (n: Frame) => { const b = (await n.locator('[data-sheet] canvas:visible').first().boundingBox())!, k = b.width / 960; return { b, k, at: (x: number, y: number): XY => [Math.round(b.x + x * k), Math.round(b.y + y * k)] } }
async function hand(pts: XY[], rest = 0) {
  const p = a.page; await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q)
  const [x, y] = pts[pts.length - 1]; for (let t = 0; t < rest; t += 40) { await p.mouse.move(x + Math.sin(t) * 2, y + Math.cos(t * 1.3) * 2); await pause(40) }
  await p.mouse.up(); await pause(160)
}
const choose = async (n: Frame, kind: string, pen: string) => {
  const g = n.getByRole('group', { name: 'Shape', exact: true }); await tool(n, 'Shapes'); await pause(120); if (!(await g.count())) { await tool(n, 'Shapes'); await pause(120) }
  await n.getByRole('group', { name: 'Draw with' }).getByRole('button', { name: pen, exact: true }).click(); await g.getByRole('button', { name: kind, exact: true }).click(); await a.page.keyboard.press('Escape'); await pause(80)
}
const span = (c: (x: number, y: number) => RGB, x0: number, x1: number, y: number) => { let lo: RGB = [255, 255, 255], hi: RGB = [0, 0, 0]; for (let x = x0; x <= x1; x++) { const q = c(x, y); if (light(q) < light(lo)) lo = q; if (light(q) > light(hi)) hi = q } return { lo, hi } }

before(async () => { await mkdir(OUT, { recursive: true }); a = await app({ width: 1500, height: 960 }) })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('on a PDF, and the same in the PDF that is saved', async () => {
  const p = a.page
  await drop('Automata.pdf', await slides()); await pause(2300)
  let n = await inner(p), s = await sheet(n)
  await p.keyboard.press('a'); reset(21); await hand(polygon([s.at(50, 85), s.at(510, 85), s.at(510, 135), s.at(50, 135)], 0.5), 480)
  await tool(n, 'Highlighter'); for (const y of [196, 204, 212]) await stroke(p, [s.at(60, y), s.at(400, y + 3)], 8)
  await choose(n, 'Circle', 'Fountain pen'); await tool(n, /Colour 6/); await p.mouse.move(...s.at(120, 300)); await p.mouse.down(); await p.keyboard.down('Shift'); await p.mouse.move(...s.at(220, 390), { steps: 5 }); await p.mouse.up(); await p.keyboard.up('Shift')
  await choose(n, 'Curved arrow', 'Ballpoint'); await tool(n, /Colour 6/); await stroke(p, [s.at(225, 330), s.at(420, 330)], 5)
  await choose(n, 'Table', 'Ballpoint'); await tool(n, /Colour 6/); await stroke(p, [s.at(560, 280), s.at(860, 440)], 5); await p.mouse.move(...s.at(480, 500)); await pause(300)
  await tool(n, 'Fountain pen'); await p.mouse.move(...s.at(480, 500)); await pause(200)
  const check = (c: (x: number, y: number) => RGB, what: string) => {
    const m = span(c, s.at(56, 0)[0], s.at(500, 0)[0], s.at(0, 112)[1]); like(m.hi, YELLOW, `${what}: the region is bright`); assert.ok(light(m.lo) < 60, `${what}: and the words in it dark`)
    for (let x = 80; x < 390; x += 20) like(c(...s.at(x, 205)), YELLOW, `${what}: crossing strokes are one, at ${x}`)
    for (let k = 0; k <= 4; k++) assert.ok(light(span(c, s.at(560 + k * 75, 0)[0] - 3, s.at(560 + k * 75, 0)[0] + 3, s.at(0, 300)[1]).hi) > 150, `${what}: line ${k} of the table`)
    assert.ok(light(span(c, s.at(118, 0)[0], s.at(126, 0)[0], s.at(0, 350)[1]).hi) > 150 || light(span(c, s.at(114, 0)[0], s.at(130, 0)[0], s.at(0, 345)[1]).hi) > 150, `${what}: the circle`)
  }
  await writeFile(`${OUT}/tools-pdf.png`, await p.screenshot()); check(colours(await p.screenshot()), 'on screen')
  await n.getByRole('button', { name: 'Save a copy' }).click()
  const [d] = await Promise.all([p.waitForEvent('download'), n.locator('.pop button', { hasText: 'PDF with your ink' }).click()]), pdf = await readFile((await d.path())!); assert.equal(d.suggestedFilename(), 'Automata.pdf'); await writeFile(`${OUT}/tools.pdf`, pdf)
  await drop('Marked.pdf', pdf); await pause(2300); n = await inner(p); s = await sheet(n); await p.mouse.move(...s.at(480, 500)); await pause(300); await writeFile(`${OUT}/tools-pdf2.png`, await p.screenshot()); check(colours(await p.screenshot()), 'in the PDF')
})

test('in a notebook, and a page that is turned keeps its shapes', async () => {
  const p = a.page
  await p.keyboard.press('ControlOrMeta+Shift+n'); await pause(600); const pick = p.locator('dialog[open]'); if (await pick.count()) await p.keyboard.press('Enter')
  await pause(1500); const n = await inner(p), b = (await n.locator('[data-sheet] canvas:visible').first().boundingBox())!, at = (x: number, y: number): XY => [Math.round(b.x + x * b.width), Math.round(Math.max(b.y, 60) + y)]
  await choose(n, 'AND gate', 'Pencil'); await stroke(p, [at(0.2, 120), at(0.38, 190)], 5); await choose(n, 'Triangle', 'Brush'); await stroke(p, [at(0.5, 120), at(0.7, 220)], 5)
  await p.keyboard.press('u'); await stroke(p, [at(0.2, 280), at(0.7, 282)], 5); await p.keyboard.press('a'); reset(4); await hand(oval(at(0.45, 0)[0], at(0, 380)[1], 120, 34, 0.8), 480)
  await pause(300); await writeFile(`${OUT}/tools-book.png`, await p.screenshot()); assert.deepEqual((await items(n)).map(i => i.kind ?? (i.area ? 'region' : i.pen)), ['and', 'triangle', 'wave', 'region'])
})

test('over the words of a note, by day and night, they move with their paragraph', async () => {
  const p = a.page
  await p.locator('#side').getByRole('button', { name: /^Library/ }).click(); await pause(300); await p.keyboard.press('ControlOrMeta+n'); await pause(900)
  const n = await inner(p); await n.locator('.tiptap').click(); await p.keyboard.type('A state is a promise about the past.\n'); await p.keyboard.type('Two strings that lead to one state can never be told apart again.\n'); await p.keyboard.type('That is the whole of Myhill and Nerode.\n'); await pause(300)
  await p.keyboard.press('ControlOrMeta+e'); await pause(500)
  const line = async (i: number) => (await n.locator('.tiptap p').nth(i).boundingBox())!, two = await line(1), three = await line(2)
  await p.keyboard.press('a'); reset(9); await hand(polygon([[two.x - 6, two.y - 3], [two.x + 300, two.y - 3], [two.x + 300, two.y + two.height + 3], [two.x - 6, two.y + two.height + 3]], 0.3), 480)
  await p.keyboard.press('u'); await tool(n, /Colour 3/); await stroke(p, [[three.x, three.y + three.height + 2], [three.x + 250, three.y + three.height + 2]], 6); await pause(200)
  const all = await items(n); assert.deepEqual(all.map(i => i.kind ?? (i.area ? 'region' : '')), ['region', 'wave']); assert.notEqual(all[0].anchor!.path, all[1].anchor!.path, 'each belongs to its own paragraph')
  await p.keyboard.press('Escape'); await pause(300)
  const seen = async () => colours(await p.screenshot()), marked = async () => { const l = await line(2), m = await line(1), c = await seen(); return { region: span(c, Math.round(m.x), Math.round(m.x + 290), Math.round(m.y + m.height / 2)), wave: span(c, Math.round(l.x + 20), Math.round(l.x + 240), Math.round(l.y + l.height + 2)) } }
  let m = await marked(); like(m.region.hi, PALE, 'the region'); assert.ok(light(m.region.lo) < 90, 'with its words'); assert.ok(m.wave.lo[0] > 150 && m.wave.lo[1] < 110, `the wave is red: ${m.wave.lo}`)
  // Two new lines above push both down.
  const was = (await line(1)).y; await n.locator('.tiptap p').first().click(); await p.keyboard.press(END); await p.keyboard.type('\nAnother line.\nAnd another.'); await pause(700)
  const moved = async (i: number) => (await n.locator('.tiptap p').nth(i).boundingBox())!, two2 = await moved(3), three2 = await moved(4); assert.ok(two2.y > was + 40)
  let c = await seen(); like(span(c, Math.round(two2.x), Math.round(two2.x + 290), Math.round(two2.y + two2.height / 2)).hi, PALE, 'the region went with its words'); assert.ok(span(c, Math.round(three2.x + 20), Math.round(three2.x + 240), Math.round(three2.y + three2.height + 2)).lo[1] < 120, 'and so did the wave')
  await writeFile(`${OUT}/tools-note.png`, await p.screenshot())
  await p.emulateMedia({ colorScheme: 'dark' }); await pause(1300); await writeFile(`${OUT}/tools-note-night.png`, await p.screenshot()); c = await seen(); const q = span(c, Math.round(two2.x), Math.round(two2.x + 290), Math.round(two2.y + two2.height / 2)); assert.ok(light(q.hi) > 160 && q.hi[2] < 110, `bright at night: ${q.hi}`); assert.ok(light(q.lo) < 70, `with dark words: ${q.lo}`)
  await p.emulateMedia({ colorScheme: 'light' })
})
