import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Page } from 'playwright'
import { inflateSync } from 'node:zlib'
import { OUT, pause, probe, rig, stroke, toggle, type Rig } from './helpers.ts'

// Judged by what can be seen: the red pixels in a picture of the window, not the app's own idea of where its ink is.
let r: Rig, page: Page
before(async () => { r = await rig() })
after(() => r.close())

interface Seen { x: number; y: number; w: number; h: number; n: number }
function pixels(png: Buffer) {
  let at = 8, w = 0, h = 0, ch = 4; const parts: Buffer[] = []
  while (at < png.length) {
    const n = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8), d = png.subarray(at + 8, at + 8 + n)
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 6 ? 4 : 3 }
    if (type === 'IDAT') parts.push(d)
    at += n + 12
  }
  const raw = inflateSync(Buffer.concat(parts)), line = w * ch, out = Buffer.alloc(line * h)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (line + 1)]
    for (let i = 0; i < line; i++) {
      const a = i >= ch ? out[y * line + i - ch] : 0, b = y ? out[(y - 1) * line + i] : 0, c = y && i >= ch ? out[(y - 1) * line + i - ch] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      out[y * line + i] = raw[y * (line + 1) + 1 + i] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]
    }
  }
  return { w, h, ch, out }
}
/** Where red ink shows in the window. */
async function red(): Promise<Seen | null> {
  // The tray has red pens on it, so look at the page without the tray.
  const { w, h, ch, out } = pixels(await page.screenshot())
  // A message still showing has a woven edge with red in it, which isn't ink either.
  const said = await page.locator('.toast.on').first().boundingBox({ timeout: 300 }).catch(() => null)
  let x1 = w, y1 = h, x2 = -1, y2 = -1, n = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * ch
    if (said && x >= said.x - 2 && x <= said.x + said.width + 2 && y >= said.y - 2 && y <= said.y + said.height + 2) continue
    if (out[i] > 170 && out[i + 1] < 90 && out[i + 2] < 90) { n++; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y }
  }
  return n > 3 ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1, n } : null
}
const place = (sel: string) => page.locator(sel).first().evaluate(e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })
const ring = (x: number, y: number, a = 24, b = 14): [number, number][] => Array.from({ length: 25 }, (_, i) => [x + Math.cos(i / 4) * a, y + Math.sin(i / 4) * b])
const scroll = async (sel: string, y: number, x = 0) => { await page.locator(sel).first().evaluate((e, [x, y]) => e.scrollBy(x, y), [x, y]); await pause(160) }
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} vs ${b}`)

async function open(file: string) {
  page = await r.ctx.newPage(); await page.goto(r.base + file); await pause(700); if ((await probe(r, page, 'mode')) !== 'draw') await toggle(r, page)
  await page.getByRole('button', { name: /^Colour 3/ }).first().click()
}
/** The tray would be counted as ink, so hide it whenever we look. */
const bare = async <T>(f: () => Promise<T>) => { await toggle(r, page); try { return await f() } finally { await toggle(r, page) } }
const wipe = async () => { if (!(await probe<unknown[]>(r, page, 'items')).length) return; await page.getByRole('button', { name: 'More' }).click(); await page.getByRole('button', { name: 'Clear this page' }).click(); await pause(100) }

/** Write on `on`, scroll `box`, and check the ink went exactly where the words went. */
async function sticks(on: string, box: string, dy: number, dx = 0, at = { x: 60, y: 24 }) {
  const p = await place(on)
  await stroke(page, ring(p.x + at.x, p.y + at.y), 2)
  await bare(async () => {
    const was = (await red())!, el = await place(on)
    assert.ok(was, `ink on ${on} shows`)
    await scroll(box, dy, dx)
    const now = await red(), el2 = await place(on)
    assert.ok(now, `ink on ${on} still shows after a small scroll`)
    near(now.x - was.x, el2.x - el.x, 1, 'sideways'); near(now.y - was.y, el2.y - el.y, 1, 'down'); near(now.w, was.w, 1, 'width'); near(now.h, was.h, 1, 'height')
    assert.ok(Math.abs(el2.y - el.y) + Math.abs(el2.x - el.x) > 10, 'it did scroll')
    await scroll(box, -dy, -dx)
    const back = (await red())!
    near(back.y, was.y, 1, 'comes back'); near(back.x, was.x, 1, 'comes back')
  })
}
/** Scroll so far that the words are gone: the ink must be gone too, not left over something else. */
async function goes(box: string, dy: number, dx = 0) {
  await bare(async () => { await scroll(box, dy, dx); assert.equal(await red(), null, `ink scrolled out of ${box} is out of sight`); await scroll(box, -dy, -dx); assert.ok(await red(), 'and returns') })
}

test('a narrow side panel, as on GO Classes', async () => { await open('panes.html'); await sticks('#s5', '#side', 90); await goes('#side', 900) })
test('scrolling the panel leaves ink in the main column alone', async () => {
  await wipe()
  const p = await place('#m1'); await stroke(page, ring(p.x + 200, p.y + 20), 2)
  await bare(async () => { const was = (await red())!; await scroll('#side', 400); assert.deepEqual(await red(), was); await scroll('#main', 60); near((await red())!.y, was.y - 60, 1, 'main column'); await scroll('#main', -60); await scroll('#side', -400) })
})
test('the panel heading that stays put keeps its ink', async () => {
  await wipe()
  const p = await place('#stuck'); await stroke(page, ring(p.x + 120, p.y + 22), 2)
  await bare(async () => { const was = (await red())!; await scroll('#side', 500); assert.deepEqual(await red(), was); await scroll('#side', -500) })
})
test('ink on a list slides under the heading that stays put', async () => {
  await wipe()
  const p = await place('#s0'); await stroke(page, ring(p.x + 100, p.y + 24), 2)
  await bare(async () => { await scroll('#side', 44); await pause(200); const now = await red(), h = await place('#stuck'); assert.ok(!now || now.y >= h.y + h.h - 2, `ink at ${now?.y} is over the heading`); await scroll('#side', -44) })
})
test('a small code box inside the scrolling column, both ways', async () => {
  await wipe(); await sticks('#c2', '#code', 40, 30, { x: 200, y: 10 })
  await goes('#code', 0, 700)
})
test('the same ink when the column around the box scrolls', async () => {
  await bare(async () => { const was = (await red())!; await scroll('#main', 120); near((await red())!.y, was.y - 120, 1, 'carried by the outer box'); await scroll('#code', 24); near((await red())!.y, was.y - 144, 1, 'and by both'); await scroll('#code', -24); await scroll('#main', -120) })
})
test('a row that only scrolls sideways', async () => { await wipe(); await sticks('#r1', '#row', 0, 150, { x: 80, y: 40 }); await goes('#row', 0, 900) })
test('tabs that slide', async () => {
  await wipe()
  const p = await place('#t0'); await stroke(page, ring(p.x + 80, p.y + 40), 2)
  await bare(async () => {
    const was = await red(); assert.ok(was)
    await page.evaluate(() => { document.getElementById('strip')!.style.transform = 'translateX(-520px)' }); await pause(1400)
    assert.equal(await red(), null, 'ink on the first tab is hidden with it')
    await page.evaluate(() => { document.getElementById('strip')!.style.transform = '' }); await pause(1400)
    near((await red())!.x, was.x, 1, 'back')
  })
})
test('a chat that scrolls up from the bottom', async () => { await wipe(); await sticks('#h4', '#chat', -120) })
test('a list inside a web component', async () => {
  await wipe(); await page.evaluate(() => document.getElementById('main')!.scrollTo(0, 500)); await pause(300)
  await sticks('#x1', '#box', 30); await goes('#box', 700)
  await page.evaluate(() => document.getElementById('main')!.scrollTo(0, 0)); await pause(200)
})
test('a ring drawn right across a small box stays whole and stays put', async () => {
  await wipe()
  const p = await place('#code'); await stroke(page, ring(p.x + 300, p.y + 80, 330, 110), 2)
  await bare(async () => { const was = (await red())!; assert.ok(was.w > 560, `not cut off at the box: ${was.w}`); await scroll('#code', 200); near((await red())!.y, was.y, 1, 'ignores the box scrolling'); await scroll('#main', 100); near((await red())!.y, was.y - 100, 1, 'follows the box'); await scroll('#main', -100); await scroll('#code', -200) })
})
test('a word written across several strokes stays together', async () => {
  await wipe()
  const p = await place('#s7')
  for (let i = 0; i < 5; i++) await stroke(page, ring(p.x + 40 + i * 34, p.y + 30 + (i % 2) * 14, 12, 12), 2)
  const homes = new Set((await probe<{ layer: string }[]>(r, page, 'items')).map(i => i.layer))
  assert.equal(homes.size, 1)
  await bare(async () => { const was = (await red())!; await scroll('#side', 70); const now = (await red())!; near(now.y, was.y - 70, 1, 'moved'); near(now.h, was.h, 1, 'same shape'); await scroll('#side', -70) })
})
test('it is all still in place after a reload, wherever the panels were left', async () => {
  await wipe()
  const p = await place('#s9'); await stroke(page, ring(p.x + 90, p.y + 24), 2)
  await toggle(r, page); await pause(500)
  const was = (await red())!
  await page.reload(); await pause(1500)
  near((await red())!.y, was.y, 1, 'after reload')
  await scroll('#side', 100); near((await red())!.y, was.y - 100, 1, 'and still attached')
  await scroll('#side', -100); await toggle(r, page)
})
test('dragging ink from the panel to the main column gives it to the column', async () => {
  const p = await place('#s9'), to = await place('#m0')
  await page.getByRole('button', { name: 'Select and move' }).click()
  await page.mouse.move(p.x + 90 + 24, p.y + 24); await page.mouse.down(); await page.mouse.move(to.x + 300, to.y + 30, { steps: 8 }); await page.mouse.up(); await pause(200)
  const [i] = await probe<{ layer: string }[]>(r, page, 'items')
  assert.match(i.layer, /main/)
  await page.screenshot({ path: `${OUT}/panes.png` })
  await bare(async () => { const was = (await red())!; await scroll('#side', 200); near((await red())!.y, was.y, 1, 'free of the panel'); await scroll('#main', 20); near((await red())!.y, was.y - 20, 1, 'on the column') })
})

test('fixed bars and panels over a scrolling page', async () => {
  await open('sticky.html')
  const p = await place('#logo'); await stroke(page, ring(p.x + 200, p.y + 10), 2)
  await bare(async () => { const was = (await red())!; await page.evaluate(() => scrollTo(0, 700)); await pause(250); assert.deepEqual(await red(), was, 'ink on the bar holds still'); await page.evaluate(() => scrollTo(0, 0)); await pause(200) })
  await wipe(); await sticks('#f4', '#panel', 60)
  await bare(async () => { const was = (await red())!; await page.evaluate(() => scrollTo(0, 500)); await pause(200); assert.deepEqual(await red(), was, 'the panel does not scroll with the page'); await page.evaluate(() => scrollTo(0, 0)); await pause(200) })
})
test('ink on the page slides under a fixed bar', async () => {
  await wipe()
  const p = await place('#a0_2'); await stroke(page, ring(p.x + 200, p.y + 30), 2)
  await bare(async () => {
    const was = (await red())!; await page.evaluate(y => scrollTo(0, y), was.y - 20); await pause(700)
    assert.equal(await red(), null, 'hidden behind the bar and heading'); await page.evaluate(() => scrollTo(0, 0)); await pause(200)
    near((await red())!.y, was.y, 1, 'whole again')
  })
})
