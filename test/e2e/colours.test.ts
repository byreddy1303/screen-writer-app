// Gold, dyes, chalk and cloth: on converted words, on ink, on words being typed, and in what is saved.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { Frame } from 'playwright'
import { reset, write } from '../unit/scribe.ts'
import { app, inner, type App } from './apprig.ts'
import { END, HOME, colours, OUT, pause, stroke } from './helpers.ts'

type It = { id: string; type: string; text?: string; color: string; finish?: string; onDark?: true; size: number; font?: string; face?: string; at?: { x: number; y: number } }
interface One { id: string; finish?: string; ink?: string; font?: string; size?: number; doc: unknown }
let a: App
const page = () => a.page
const says = (how: string) => page().evaluate(`window.says = ${how}`)
const items = async (n: Frame) => { await pause(350); return (await n.evaluate('structuredClone(reader.w.doc.items)')) as It[] }
const cards = (n: Frame) => n.evaluate(`reader.doc.boardOf('1').cards`) as Promise<One[]>
const hand = async (text: string, x: number, y: number) => { const m = page().mouse; for (const l of write(text, { x, y: y + 3, tall: 15, messy: 0.8 })) { await m.move(...l[0]); await m.down(); for (const p of l.slice(1)) await m.move(...p); await m.up() } await pause(150) }
const lasso = async (x0: number, y0: number, x1: number, y1: number) => { const m = page().mouse; await page().keyboard.press('s'); await m.move(x0, y0); await m.down(); for (const p of [[x1, y0], [x1, y1], [x0, y1], [x0, y0 + 4]]) await m.move(p[0], p[1], { steps: 5 }); await m.up(); await pause(250) }
const acts = (n: Frame, name: string) => n.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name, exact: true }).click()
const panel = (n: Frame) => n.locator('.palette'), pick = async (n: Frame, name: string) => { await panel(n).getByRole('button', { name, exact: true }).click(); await pause(200) }
/** Opens the colour panel from the tray. */
const dye = async (n: Frame) => { await n.getByRole('toolbar', { name: 'Screen Writer tools' }).getByRole('button', { name: 'Colours and textures' }).click(); await pause(200) }
/** A new notebook on some paper, and where its lines are. */
async function book(paper = 'Ruled') {
  const p = page(); await p.keyboard.press('ControlOrMeta+Shift+n'); await pause(600); if (await p.locator('dialog[open]').count()) await p.keyboard.press('Enter')
  await pause(1300); const n = await inner(p); await n.waitForSelector('#controls:not([hidden])')
  if (paper !== 'Ruled') { await n.locator('select').first().selectOption({ label: paper }); await pause(700) }
  const b = (await n.locator('[data-sheet] canvas:visible').first().boundingBox())!, u = b.width / 794, x = b.x + 120, line = (k: number) => b.y + (112 + 32 * k) * u
  await n.getByRole('button', { name: 'Fountain pen' }).first().click(); reset(5); return { n, x, line, u }
}
/** How many clearly different colours there are among the letters in a part of the window. */
async function hues(x: number, y: number, w: number, h: number, paper: [number, number, number] = [253, 253, 251]) {
  const c = colours(await page().screenshot()), seen = new Set<number>()
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = c(Math.round(x + i), Math.round(y + j)); if (Math.abs(v[0] - paper[0]) + Math.abs(v[1] - paper[1]) + Math.abs(v[2] - paper[2]) > 150) seen.add(((v[0] >> 5) << 6) | ((v[1] >> 5) << 3) | (v[2] >> 5)) }
  return seen.size
}

before(async () => { await mkdir(OUT, { recursive: true }); a = await app({ width: 1440, height: 900, reads: true, print: true }) })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('converted words are given a finish from a panel that stands beside them and stays open', async () => {
  const { n, x, line } = await book(), p = page(); await says(`async l => l.map(() => 'Heap sort')`)
  await hand('heap sort', x, line(1)); await p.keyboard.press('w'); await pause(500); const plain = await items(n); assert.deepEqual(plain.map(i => i.text), ['Heap sort'])
  const flat = await hues(x - 6, line(0), 190, 46)
  await lasso(x - 30, line(0) - 20, x + 300, line(1) + 20); await acts(n, 'Colour'); await pause(300)
  assert.equal(await panel(n).locator('.make').count(), 24); assert.equal(await panel(n).getByRole('button', { name: 'Neel' }).getAttribute('aria-pressed'), 'true'); assert.equal(await panel(n).getByRole('button', { name: 'Plain' }).getAttribute('aria-pressed'), 'true')
  await pick(n, 'Zari gold'); let [w] = await items(n); assert.equal(w.finish, 'zari'); assert.equal(w.color, '#9a6a12', 'a plain colour near it, for whatever doesn’t know gold')
  const box = (await panel(n).boundingBox())!; assert.ok(box.x > x + 180, 'the words can be seen to change'); assert.equal(await panel(n).isVisible(), true)
  await p.screenshot({ path: `${OUT}/colours-panel.png` }); const gold = await hues(x - 6, line(0), 190, 46); assert.ok(gold > flat + 4, `gold is more than one colour: ${gold} against ${flat}`)
  // Ink takes the place of what has colours of its own, and only tints the rest.
  await pick(n, 'Rani'); [w] = await items(n); assert.deepEqual([w.finish, w.color], [undefined, '#b0135a']); await pick(n, 'Watercolour'); await pick(n, 'Leaf'); [w] = await items(n); assert.deepEqual([w.finish, w.color], ['wash', '#0f8a5f'])
  for (let i = 0; i < 4; i++) await p.keyboard.press('ControlOrMeta+z'); assert.deepEqual(await items(n), plain, 'each choice can be undone'); await p.keyboard.press('Escape')
})

test('the pen takes over the finish of the words, and Convert keeps it', async () => {
  const { n, x, line } = await book(), p = page(); await says(`async l => l.map(() => 'Heap sort')`)
  await hand('heap sort', x, line(1)); await p.keyboard.press('w'); await pause(500); await lasso(x - 30, line(0) - 20, x + 300, line(1) + 20); await acts(n, 'Colour'); await pick(n, 'Dusk'); await n.getByRole('button', { name: 'Write with this from now on' }).click(); await pause(200)
  assert.equal(await panel(n).count(), 0); assert.equal(await n.evaluate('reader.w.prefs.tool'), 'fountain')
  await hand('merge sort', x, line(4)); const ink = (await items(n)).filter(i => i.type === 'stroke'); assert.ok(ink.length > 6 && ink.every(i => i.finish === 'dusk' && i.color === '#a8327e'))
  assert.ok((await hues(x - 6, line(3), 230, 46)) > 5, 'ink is in it as well'); await says(`async l => l.map(() => 'Merge sort')`); await p.keyboard.press('w'); await pause(500)
  assert.deepEqual((await items(n)).map(i => [i.text, i.finish]), [['Heap sort', 'dusk'], ['Merge sort', 'dusk']])
  // An ink from the row in the tray is an ordinary pen again.
  await n.getByRole('button', { name: 'Colour 2, #1d2f8f' }).click(); await hand('a', x, line(7)); assert.equal((await items(n)).at(-1)!.finish, undefined)
})

test('words can be typed over in their finish, and change it, their size and typeface without being let go of', async () => {
  const { n, x, line } = await book(), p = page(); await says(`async l => l.map(() => 'Binary search')`); await hand('binary search', x, line(1)); await p.keyboard.press('w'); await pause(500)
  await p.keyboard.press('s'); await p.mouse.dblclick(x + 40, line(1) - 8); await pause(300); const box = n.getByRole('textbox', { name: 'Text' }); assert.equal(await box.inputValue(), 'Binary search')
  await p.keyboard.press(END); await p.keyboard.type(' tree'); await dye(n); await pick(n, 'Peacock'); assert.equal(await box.evaluate(e => getComputedStyle(e).webkitTextFillColor), 'rgba(0, 0, 0, 0)', 'seen while it is being typed'); assert.equal(await n.evaluate(`document.activeElement !== document.body`), true)
  await p.keyboard.type('s'); assert.equal(await box.inputValue(), 'Binary search trees', 'the keys still go to the words'); await p.keyboard.press('Enter'); const [w] = await items(n); assert.deepEqual([w.text, w.finish], ['Binary search trees', 'peacock'])
  assert.equal(await n.evaluate('reader.w.prefs.pens.fountain.finish ?? null'), null, 'the pen is as it was')
  // The lettering chosen for some words can be made the one that handwriting turns into.
  await lasso(x - 30, line(0) - 20, x + 420, line(1) + 20); await acts(n, 'Typeface'); await pause(200); await n.getByRole('group', { name: 'Lettering' }).getByRole('button', { name: 'Caveat' }).click(); await pause(500); await n.getByRole('switch', { name: 'Convert my handwriting to this' }).click(); await p.keyboard.press('Escape'); await n.getByRole('button', { name: 'Fountain pen' }).first().click()
  await says(`async l => l.map(() => 'In the same hand')`); await hand('in the same hand', x, line(5)); await p.keyboard.press('w'); await pause(700); assert.equal((await items(n)).at(-1)!.face, 'caveat'); await n.evaluate(`reader.w.setPrefs({ words: { font: 'hand' } })`)
})

test('what is typed straight on a page takes on the text tool’s colours, typeface and size while it is being typed', async () => {
  const { n, x, line } = await book(), p = page(); await p.keyboard.press('t'); await p.mouse.click(x, line(1) - 8); await pause(400); await p.keyboard.type('Database systems')
  await dye(n); assert.equal(await n.locator('.card.editing').count(), 1); await pick(n, 'Marbling'); let [c] = await cards(n); assert.equal(c.finish, 'marbling'); const by = (await panel(n).boundingBox())!, own = (await n.locator('.card.editing').boundingBox())!; assert.ok(by.x > own.x + own.width || by.y > own.y + own.height, 'the panel isn’t over them')
  await p.keyboard.type(' at work'); await n.getByRole('button', { name: 'Text', exact: true }).first().click(); await pause(200); await n.getByRole('group', { name: 'Lettering' }).getByRole('button', { name: 'Handwritten' }).click(); await pause(200); await p.keyboard.type('!')
  ;[c] = await cards(n); assert.match(c.font!, /Kalam/); assert.equal(await n.locator('.card.editing .tiptap').textContent(), 'Database systems at work!'); assert.ok((await hues(own.x + 14, own.y + 6, 280, 36)) > 6, 'and it can be seen')
  // Some of the words, from the bar at the top.
  for (let i = 0; i < 'work!'.length; i++) await p.keyboard.press('Shift+ArrowLeft'); await n.locator('#notebar').getByRole('button', { name: 'Colours and textures' }).click(); await pause(300); await pick(n, 'Silver'); await p.keyboard.press('Escape'); await p.keyboard.press(END)
  await n.locator('#notebar').getByRole('button', { name: 'Done' }).click(); await pause(500); [c] = await cards(n); assert.match(JSON.stringify(c.doc), /"finish":"silver"/); assert.equal(c.finish, 'marbling'); assert.equal(await n.locator('.card span.cloth.c-silver').textContent(), 'work!')
  await p.screenshot({ path: `${OUT}/colours-typed.png` })
  // In a PDF they are still words, each with its picture inside the page, and nothing round its edge.
  await p.evaluate(`{ const was = kalam.printPdf; kalam.printPdf = h => { window.printed = h; return was(h) } }`); await p.keyboard.press('Escape'); await n.locator('#save').click()
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), n.getByRole('menuitem', { name: /^PDF with/ }).click()]); await writeFile(`${OUT}/colours.pdf`, await readFile((await d.path())!))
  const html = (await p.evaluate('window.printed')) as string; assert.match(html, /<span class="cut"><span class="cloth c-marbling"[^>]*>Database<\/span><\/span>/); assert.match(html, /<span class="cut"><span class="cloth c-silver"[^>]*>work!<\/span><\/span>/); assert.match(html, /span\.cloth\.c-marbling,[^{]*\{background:[^}]*url\("data:image\/webp/)
  await n.evaluate(`Object.assign(reader.w.prefs.text, { finish: undefined, color: '#1d2f8f', font: 'sans' })`)
})

test('both highlighters, and shapes in highlighter, have all of them, light enough to read through', async () => {
  const { n, x, line } = await book(), p = page(), clear = () => p.mouse.move(x + 500, line(12))
  /** Lightness and number of colours in a strip with nothing written on it, and the darkest place in one that has. */
  const strip = async (x0: number, y0: number, w: number, h: number) => { await clear(); await pause(250); const c = colours(await p.screenshot()), seen = new Set<number>(); let dark = 255; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const [r, g, b] = c(x0 + i, y0 + j); dark = Math.min(dark, r * 0.2126 + g * 0.7152 + b * 0.0722); seen.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)) } return { dark, many: seen.size } }
  await hand('heap sort', x, line(1)); const words = await strip(x, line(0) + 8, 120, 24); assert.ok(words.dark < 80)
  // From the highlighter's own panel, and from the round button beside its colours.
  await n.getByRole('button', { name: 'Highlighter' }).first().click(); await n.getByRole('button', { name: 'Highlighter' }).first().click(); await n.locator('.pop').getByRole('button', { name: /^Colours and textures/ }).click(); await pause(300)
  assert.equal(await panel(n).locator('.make').count(), 24, 'the same as for the pens'); assert.equal(await panel(n).getByRole('button', { name: 'Plain' }).getAttribute('aria-pressed'), 'true'); await pick(n, 'Pochampally'); await pause(900); await p.screenshot({ path: `${OUT}/colours-highlighter.png` }); await p.keyboard.press('Escape')
  const over = (k: number, from = -14, to = 420) => stroke(p, [[x + from, line(k) - 9], [x + 200, line(k) - 9], [x + to, line(k) - 9]], 8)
  await over(1); let l = (await items(n)).at(-1)!; assert.deepEqual([(l as any).pen, l.finish, l.color, l.onDark], ['marker', 'ikat', '#f0b7c4', undefined])
  const bare = await strip(Math.round(x + 260), Math.round(line(1) - 14), 120, 10); assert.ok(bare.many > 5, `woven, not flat: ${bare.many}`); assert.ok(bare.dark > 150, `light all over: ${bare.dark}`)
  assert.ok((await strip(x, line(0) + 8, 120, 24)).dark < 80, 'and the words are as dark as they were')
  // Another colour in the row makes it an ordinary highlighter; one that takes the ink's colour stays.
  await n.getByRole('button', { name: /^Colour 2, / }).click(); await over(3); l = (await items(n)).at(-1)!; assert.equal(l.finish, undefined); await dye(n); await pick(n, 'Crayon'); await p.keyboard.press('Escape'); await n.getByRole('button', { name: /^Colour 3, / }).click(); await over(4); const crayon = (await items(n)).at(-1)!; assert.equal(crayon.finish, 'crayon'); assert.notEqual(crayon.color, l.color)
  // The free-form one has its own.
  const ring = (cx: number, cy: number, rx: number, ry: number) => Array.from({ length: 41 }, (_, i) => [cx + Math.cos((i / 40) * 6.3) * rx, cy + Math.sin((i / 40) * 6.3) * ry] as [number, number])
  await n.getByRole('button', { name: 'Free-form highlight' }).first().click(); await dye(n); await pick(n, 'Marbling'); await p.keyboard.press('Escape'); await stroke(p, ring(x + 130, line(7), 120, 44), 2); await pause(300)
  l = (await items(n)).at(-1)!; assert.deepEqual([(l as any).area, l.finish, l.color], [true, 'marbling', '#a9d6dd']); const pool = await strip(Math.round(x + 60), Math.round(line(7) - 16), 140, 32); assert.ok(pool.many > 6 && pool.dark > 150, `${pool.many} colours, ${pool.dark}`)
  assert.equal(await n.evaluate('reader.w.prefs.pens.marker.finish'), 'crayon', 'and the other is left alone')
  // What is there already can be given one, and the highlighters can go on with it.
  await lasso(x - 40, line(2) + 2, x + 470, line(3) + 12); await acts(n, 'Colour'); await pause(200); await pick(n, 'Holi'); assert.deepEqual((await items(n)).filter(i => i.finish === 'holi').map(i => i.color), ['#ffb3cf']); await n.getByRole('button', { name: 'Write with this from now on' }).click(); await pause(200)
  assert.deepEqual(await n.evaluate('[reader.w.prefs.tool, reader.w.prefs.pens.marker.finish, reader.w.prefs.area.finish]'), ['marker', 'holi', 'holi']); await clear(); await pause(300); await p.screenshot({ path: `${OUT}/colours-highlighters.png` })
  // In a PDF the edge is still a line, with a picture inside it, and words under it can still be read.
  await p.keyboard.press('Escape'); await n.locator('#save').click(); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), n.getByRole('menuitem', { name: /^PDF with/ }).click()]), bytes = await readFile((await d.path())!); await writeFile(`${OUT}/colours-highlighters.pdf`, bytes)
  const { PDFDocument, PDFRawStream, PDFName } = await import('pdf-lib'), pdf = await PDFDocument.load(bytes), names = pdf.context.enumerateIndirectObjects().flatMap(([, o]) => (o instanceof PDFRawStream ? [String(o.dict.lookup(PDFName.of('Resources')) ?? '')] : [])).join(' ')
  assert.ok(['Cloth0', 'Cloth1', 'Cloth2', 'Cloth3'].every(k => names.includes(`/${k}`)), 'Pochampally, Holi, Crayon and Marbling'); assert.ok(!names.includes('/Cloth4'), 'each of them once')
  await n.evaluate(`{ const w = reader.w, p = w.prefs; Object.assign(p.pens.marker, { color: '#ffe03d', finish: undefined }); Object.assign(p.area, { color: '#ffe03d', finish: undefined }); w.setTool('fountain') }`)
})

test('on a blackboard and at night the same finishes are paler', async () => {
  const { n, x, line } = await book('Board'), p = page(); await dye(n); await pause(300); await pick(n, 'Deepavali'); await p.keyboard.press('Escape'); await says(`async l => l.map(() => 'Night sky')`); await hand('night sky', x, line(1))
  const ink = (await items(n)).filter(i => i.type === 'stroke'); assert.ok(ink.length && ink.every(i => i.onDark && i.finish === 'deepavali')); await p.keyboard.press('w'); await pause(600); const [w] = await items(n); assert.deepEqual([w.type, w.finish, w.onDark], ['text', 'deepavali', true])
  assert.equal(await n.locator('.toast.on').filter({ hasText: 'hardly shows' }).count(), 0, 'nothing to warn about'); const c = colours(await p.screenshot()); let best = 0; for (let j = 0; j < 40; j++) for (let i = 0; i < 180; i++) { const v = c(Math.round(x + i), Math.round(line(0) + 6 + j)); best = Math.max(best, v[0] + v[1] + v[2]) } assert.ok(best > 330, `it can be read: ${best}`)
  await n.getByRole('button', { name: 'Colour 2, #1d2f8f' }).click()
})

test('a note keeps its colours, saves them with it, and shows them at night', async () => {
  const p = page(); await p.keyboard.press('ControlOrMeta+n'); await pause(900); let n = await inner(p); await n.locator('.tiptap').click(); await p.keyboard.type('A state is a promise'); for (let i = 0; i < 'promise'.length; i++) await p.keyboard.press('Shift+ArrowLeft'); await pause(200)
  await n.locator('#float').getByRole('button', { name: 'Colours and textures' }).click(); await pause(300); await pick(n, 'Kalamkari'); await p.keyboard.press('Escape'); assert.equal(await n.locator('.tiptap span.cloth.c-kalamkari').textContent(), 'promise'); await p.keyboard.press(HOME); await p.keyboard.press('Shift+ArrowRight'); await pause(200)
  await n.locator('#float').getByRole('button', { name: 'Colours and textures' }).click(); await pick(n, 'Neel'); await p.keyboard.press('Escape'); await pause(900); const word = n.locator('.tiptap span.cloth'), seen = () => word.evaluate(e => getComputedStyle(e).backgroundImage)
  const day = await seen(); assert.match(day, /blob:/); await p.emulateMedia({ colorScheme: 'dark' }); await pause(500); assert.notEqual(await seen(), day, 'a paler piece'); assert.notEqual(await n.locator('.tiptap span[style*="#1d2f8f"], .tiptap span[style*="29, 47, 143"]').first().evaluate(e => getComputedStyle(e).color), 'rgb(29, 47, 143)', 'and dark ink is not left dark'); await p.screenshot({ path: `${OUT}/colours-night.png` }); await p.emulateMedia({ colorScheme: 'light' })
  // Closed and opened again.
  await p.locator('#tabs .tab.on').getByRole('button', { name: /^Close/ }).click(); await pause(300); await p.locator('#side').getByRole('button', { name: /^Library/ }).click(); await pause(600); await p.getByRole('button', { name: /^Open A state/ }).first().click(); await pause(1200); n = await inner(p); await n.waitForSelector('.tiptap span.cloth'); assert.equal(await n.locator('.tiptap span.cloth.c-kalamkari').textContent(), 'promise', 'still there the next time')
})
