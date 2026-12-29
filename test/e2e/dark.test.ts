// Dark paper inside the app: black slides in the reader, and notes at night. Judged by colours, on screen and in what is saved.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { PDFDocument, PDFName, rgb, StandardFonts } from 'pdf-lib'
import type { Frame } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { colours, OUT, pause, stroke, wave } from './helpers.ts'

type RGB = [number, number, number]
const light = ([r, g, b]: RGB) => r * 0.2126 + g * 0.7152 + b * 0.0722
const like = (got: RGB, want: RGB, what: string, by = 10) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= by), `${what}: ${got} instead of ${want}`)
const span = (at: (x: number, y: number) => RGB, x0: number, x1: number, y0: number, y1 = y0) => { let lo: RGB = [255, 255, 255], hi: RGB = [0, 0, 0]; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const c = at(x, y); if (light(c) < light(lo)) lo = c; if (light(c) > light(hi)) hi = c } return { lo, hi } }
const row = (x: number, y: number, w: number): [number, number][] => Array.from({ length: 9 }, (_, i) => [x + (w * i) / 8, y])
const YELLOW: RGB = [255, 224, 61], PALE: RGB = [255, 232, 110]
let a: App

const slides = async () => {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.TimesRoman)
  for (const dark of [true, false]) {
    const p = d.addPage([960, 540]), ink = dark ? rgb(1, 1, 1) : rgb(0, 0, 0)
    p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: dark ? rgb(0, 0, 0) : rgb(1, 1, 1) })
    p.drawText('A process is a program in execution.', { x: 60, y: 420, size: 30, font: f, color: ink })
    if (dark) {
      p.drawRectangle({ x: 620, y: 80, width: 280, height: 180, color: rgb(1, 1, 1) })
      // A table on it, below where the highlighter goes. Its lines cut the paper into pieces, and must still be there afterwards.
      for (let i = 0; i <= 4; i++) { p.drawLine({ start: { x: 640 + i * 60, y: 95 }, end: { x: 640 + i * 60, y: 165 }, color: rgb(0, 0, 0), thickness: 1.5 }); if (i < 4) p.drawLine({ start: { x: 640, y: 95 + i * 23.3 }, end: { x: 880, y: 95 + i * 23.3 }, color: rgb(0, 0, 0), thickness: 1.5 }) }
    }
  }
  return d.save()
}
const drop = (name: string, bytes: Uint8Array) => a.page.evaluate(async ([name, bytes]) => {
  const t = new DataTransfer(); t.items.add(new File([new Uint8Array(bytes as number[])], name as string, { type: 'application/pdf' }))
  document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true }))
}, [name, [...bytes]] as [string, number[]])
const tool = (n: Frame, s: string | RegExp) => n.getByRole('button', { name: s }).first().click()
/** The page that is showing, and how to find a place on it. */
const sheet = async (n: Frame) => { const b = (await n.locator('[data-sheet] canvas:visible').first().boundingBox())!, k = b.width / 960; return { b, k, x: (v: number) => Math.round(b.x + v * k), y: (v: number) => Math.round(b.y + v * k) } }

before(async () => { await mkdir(OUT, { recursive: true }); a = await app({ width: 1500, height: 960 }) })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

/** What a marked black slide should look like, wherever it is shown. */
function checkSlide(at: (x: number, y: number) => RGB, s: Awaited<ReturnType<typeof sheet>>, what: string) {
  like(at(s.x(560), s.y(108)), YELLOW, `${what}: bright on black`)
  like(span(at, s.x(58), s.x(330), s.y(122)).hi, YELLOW, `${what}: where two strokes cross`)
  assert.ok(light(span(at, s.x(70), s.x(300), s.y(112)).lo) < 60, `${what}: words show dark`)
  like(at(s.x(800), s.y(340)), PALE, `${what}: only a tint on the white figure`)
  assert.ok(light(span(at, s.x(140), s.x(144), s.y(290), s.y(310)).lo) < 70, `${what}: white handwriting is dark on it`)
  assert.ok(light(span(at, s.x(300), s.x(304), s.y(280), s.y(320)).hi) > 200, `${what}: and white beside it`)
}

test('a black slide in the reader, and the same in the PDF it saves', async () => {
  const p = a.page
  await drop('Processes.pdf', await slides()); await pause(2300)
  let n = await inner(p), s = await sheet(n)
  await tool(n, 'Fountain pen'); await tool(n, /Colour 6/); await stroke(p, wave(s.x(90), s.y(300), 250 * s.k, 5))
  await tool(n, 'Highlighter')
  for (const [x, y, w] of [[55, 110, 520], [55, 120, 300], [55, 300, 200], [640, 340, 200]]) await stroke(p, row(s.x(x), s.y(y), w * s.k), 2)
  await pause(400)
  checkSlide(colours(await p.screenshot()), s, 'on screen')
  await n.getByRole('button', { name: 'Save a copy' }).click()
  const [d] = await Promise.all([p.waitForEvent('download'), n.locator('.pop button', { hasText: 'PDF with your ink' }).click()])
  const pdf = await readFile((await d.path())!); await writeFile(`${OUT}/dark.pdf`, pdf)
  // The white goes on with one blend and the colours with another, each as a sheet of its own.
  const page = (await PDFDocument.load(pdf)).getPage(0), states = page.node.Resources()!.lookup(PDFName.of('ExtGState')) as unknown as { values(): { toString(): string }[] }
  const blends = states.values().map(v => page.doc.context.lookup(v as never)!.toString()).join(' ')
  assert.match(blends, /Difference/); assert.match(blends, /Multiply/)
  // Read back by the PDF reader, with no ink of ours over it.
  await drop('Marked.pdf', pdf); await pause(2300)
  n = await inner(p); s = await sheet(n)
  await p.mouse.move(s.x(480), s.y(500)); await pause(300)
  checkSlide(colours(await p.screenshot()), s, 'in the PDF')
})

test('a handout turns the slide white and keeps the highlighter on it', async () => {
  const p = a.page
  await p.locator('.tab', { hasText: 'Processes' }).click(); await pause(500)
  const n = await inner(p)
  await n.getByRole('button', { name: 'Save a copy' }).click()
  const [d] = await Promise.all([p.waitForEvent('download'), n.locator('.pop button', { hasText: 'Handout' }).click()])
  const pdf = await readFile((await d.path())!); await writeFile(`${OUT}/handout-dark.pdf`, pdf)
  await drop('Handout.pdf', pdf); await pause(2300)
  const h = await inner(p), c = (await h.locator('[data-sheet] canvas:visible').first().boundingBox())!, at = colours(await p.screenshot({ clip: { x: c.x, y: c.y, width: Math.min(c.width, 1500 - c.x), height: Math.min(c.height, 960 - c.y) } }))
  // The first slide fills the top of the sheet. Somewhere on it there is yellow, and nowhere is there much black.
  let yellow = 0, black = 0, all = 0
  for (let x = 40; x < c.width - 40; x += 3) for (let y = 40; y < c.height * 0.28; y += 3) { const q = at(x, y); all++; if (q[0] > 225 && q[2] < 150 && q[1] > 190) yellow++; if (light(q) < 50) black++ }
  // The white figure on the slide stays white, instead of turning black with everything else changing over.
  assert.ok(yellow > 40, `yellow: ${yellow} of ${all}`); assert.ok(black < all * 0.03, `black: ${black} of ${all}`)
})

test('in a note at night, ink turns pale and highlighter stays bright, but not over a white picture', async () => {
  const p = a.page
  await p.locator('#side').getByRole('button', { name: /^Library/ }).click(); await pause(300)
  await p.keyboard.press('ControlOrMeta+n'); await pause(900)
  const n = await inner(p)
  await n.locator('.tiptap').click(); await p.keyboard.type('Highlighter in a note, by day and by night.\n')
  await n.evaluate(`(async () => { const c = document.createElement('canvas'); c.width = 900; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 300); const b = await new Promise(r => c.toBlob(r)), t = new DataTransfer(); t.items.add(new File([b], 'white.png', { type: 'image/png' })); document.querySelector('.tiptap').dispatchEvent(new ClipboardEvent('paste', { clipboardData: t, bubbles: true, cancelable: true })) })()`)
  await pause(900); await p.keyboard.press('ControlOrMeta+e'); await pause(500)
  const o = (await p.locator('iframe.on').boundingBox())!, b = (await n.locator('.tiptap p').first().boundingBox())!, pic = (await n.locator('figure.picture img').boundingBox())!
  const text = { x: Math.round(b.x), y: Math.round(b.y + b.height / 2) }, white = { x: Math.round(pic.x), y: Math.round(pic.y + pic.height / 2) }, below = Math.round(pic.y + pic.height + 70)
  assert.ok(o.width > 0)
  await tool(n, 'Highlighter'); await stroke(p, row(text.x, text.y, 210), 2); await stroke(p, row(white.x + 30, white.y, 300), 2); await stroke(p, row(text.x, below, 120), 2)
  await tool(n, 'Ballpoint'); await stroke(p, wave(white.x + 40, white.y - 40, 300, 2)); await stroke(p, wave(text.x + 20, below, 260, 2))
  await p.keyboard.press('Escape'); await pause(500)
  const seen = async () => colours(await p.screenshot())
  let at = await seen()
  like(span(at, text.x + 4, text.x + 200, text.y).hi, PALE, 'by day, on text'); assert.ok(light(span(at, text.x + 200, text.x + 260, below - 8, below + 8).lo) < 90, 'dark ink by day')
  await p.emulateMedia({ colorScheme: 'dark' }); await pause(1300)
  at = await seen(); await writeFile(`${OUT}/note-night.png`, await p.screenshot())
  const mark = span(at, text.x + 4, text.x + 200, text.y)
  assert.ok(light(mark.hi) > 160 && mark.hi[2] < 110, `bright at night: ${mark.hi}`); assert.ok(light(mark.lo) < 60, `with dark words: ${mark.lo}`)
  assert.ok(light(span(at, text.x + 200, text.x + 260, below - 8, below + 8).hi) > 150, 'ink is pale on the dark page')
  assert.ok(light(span(at, text.x + 60, text.x + 100, below - 6, below + 6).lo) < 90, 'and dark where the highlighter lies')
  like(at(white.x + 200, white.y), PALE, 'the white picture keeps an ordinary highlight')
  assert.ok(light(span(at, white.x + 60, white.x + 200, white.y - 48, white.y - 32).lo) < 90, 'and dark ink')
  await p.emulateMedia({ colorScheme: 'light' }); await pause(1300)
  at = await seen(); like(span(at, text.x + 4, text.x + 200, text.y).hi, PALE, 'and by day again')
})
