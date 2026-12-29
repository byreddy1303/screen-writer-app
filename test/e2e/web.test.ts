import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Page } from 'playwright'
import { OUT, pause, pixels, probe, rig, stroke, toggle, tool, wave, type Rig } from './helpers.ts'

type Box = { x: number; y: number; w: number; h: number }
type Lay = { key: string; drift: { x: number; y: number }; n: number }
let r: Rig, page: Page
const boxes = (p = page) => probe<Box[]>(r, p, 'boxes')
const layers = (p = page) => probe<Lay[]>(r, p, 'layers')
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} vs ${b}`)
const open = async (path: string) => { const p = await r.ctx.newPage(); await p.goto(r.base + path); return p }
const clear = async (p = page) => { await p.getByRole('button', { name: 'More' }).click(); await p.getByRole('button', { name: 'Clear this page' }).click(); await pause(100) }

before(async () => { r = await rig() })
after(() => r.close())

test('ink scrolls away with the page and comes back with it', async () => {
  page = await open('article.html')
  await toggle(r, page)
  assert.equal(await probe(r, page, 'mode'), 'draw')
  const p = (await page.locator('#p2').boundingBox())!
  await stroke(page, wave(p.x, p.y + 25, 300, 2))
  const [was] = await boxes()
  await page.mouse.wheel(0, 3000); await pause(400)
  const top = await page.evaluate(() => scrollY)
  assert.ok(top > 1000)
  near((await boxes())[0].y, was.y - top, 1, 'moved with the page')
  for (const l of await layers()) near(l.drift.y, 0, 0.6, 'canvas is glued')
  await page.mouse.wheel(0, -5000); await pause(400)
  near((await boxes())[0].y, was.y, 1, 'back where it was')
})

test('ink follows its words when text wraps differently', async () => {
  const gap = async () => {
    const at = await page.evaluate(() => {
      const n = document.querySelector('#p2')!.firstChild!, g = document.createRange()
      g.setStart(n, 2); g.setEnd(n, 3); const b = g.getBoundingClientRect(); return { x: b.x, y: b.y }
    })
    const [b] = await boxes(); return { x: b.x - at.x, y: b.y - at.y }
  }
  const was = await gap()
  await page.setViewportSize({ width: 560, height: 820 }); await pause(1300)
  const now = await gap()
  near(now.x, was.x, 1.5, 'x'); near(now.y, was.y, 1.5, 'y')
  await page.setViewportSize({ width: 1440, height: 820 }); await pause(1300)
})

test('ink moves down when something loads above it', async () => {
  const [was] = await boxes(), top = async () => (await page.locator('#p2').boundingBox())!.y, from = await top()
  await page.evaluate(() => { document.getElementById('late')!.style.height = '180px' }); await pause(400)
  const by = (await top()) - from
  assert.ok(by >= 180)
  near((await boxes())[0].y, was.y + by, 1, 'pushed down')
  await page.evaluate(() => { document.getElementById('late')!.style.height = '0' }); await pause(400)
})

test('ink survives a reload, even with the pens put away', async () => {
  const [was] = await boxes()
  await page.keyboard.press('Escape')
  await toggle(r, page)
  await page.reload(); await pause(1200)
  const now = await boxes()
  assert.equal(now?.length, 1)
  near(now[0].y, was.y, 1, 'same place')
  assert.equal(await probe(r, page, 'mode'), 'browse')
  assert.equal(await page.getByRole('toolbar', { name: 'Screen Writer tools' }).isVisible(), false)
})

test('a page is usable with the pen down', async () => {
  await toggle(r, page)
  await page.keyboard.press('Escape'); await pause(100)
  await page.evaluate(() => { const b = document.createElement('button'); b.id = 'hit'; b.textContent = 'Hit'; b.onclick = () => { b.textContent = 'Done' }; b.style.cssText = 'position:absolute;top:80px;left:20px'; document.body.append(b) })
  await page.click('#hit')
  assert.equal(await page.textContent('#hit'), 'Done')
  assert.equal((await boxes()).length, 1)
  await tool(page, 'Fountain pen')
})

test('undo and redo', async () => {
  await stroke(page, wave(200, 300, 120)); assert.equal((await boxes()).length, 2)
  await page.keyboard.press('ControlOrMeta+z'); assert.equal((await boxes()).length, 1)
  await page.keyboard.press('ControlOrMeta+Shift+z'); assert.equal((await boxes()).length, 2)
})

test('pens and mode follow to another tab, and each page keeps its own ink', async () => {
  await tool(page, 'Brush')
  await pause(250)
  const two = await open('article.html?chapter=2')
  await two.bringToFront(); await pause(900)
  assert.equal(await probe(r, two, 'mode'), 'draw')
  assert.equal((await probe<{ tool: string }>(r, two, 'prefs')).tool, 'brush')
  assert.equal((await boxes(two)).length, 0)
  await stroke(two, wave(200, 300, 120))
  await two.close(); await page.bringToFront(); await pause(300)
  assert.equal((await boxes()).length, 2)
})

test('two tabs on the same page stay in step', async () => {
  const twin = await open('article.html'); await pause(900)
  assert.equal((await boxes(twin)).length, 2)
  await stroke(twin, wave(200, 400, 120)); await pause(700)
  assert.equal((await boxes()).length, 3)
  await twin.close(); await page.bringToFront(); await pause(200)
})

test('ink follows a page that changes address without loading', async () => {
  const n = (await boxes()).length
  await page.evaluate(() => history.pushState(null, '', '?view=other')); await pause(700)
  assert.equal((await boxes()).length, 0)
  await page.evaluate(() => history.back()); await pause(900)
  assert.equal((await boxes()).length, n)
})

test('eraser removes a stroke; precise eraser splits it', async () => {
  await clear()
  await tool(page, 'Ballpoint')
  await stroke(page, [[200, 300], [500, 300]], 20)
  await stroke(page, [[200, 400], [500, 400]], 20)
  await tool(page, 'Eraser')
  await stroke(page, [[350, 380], [350, 420]])
  assert.equal((await boxes()).length, 1)
  await tool(page, 'Eraser')
  await page.getByRole('button', { name: 'Precise' }).click()
  await stroke(page, [[350, 280], [350, 320]])
  const left = await boxes()
  assert.equal(left.length, 2)
  await page.keyboard.press('ControlOrMeta+z')
  assert.equal((await boxes()).length, 1, 'one sweep is one undo')
  await tool(page, 'Eraser'); await page.getByRole('button', { name: 'Whole stroke' }).click(); await page.mouse.click(700, 60)
})

test('holding still tidies a rough circle and a rough box', async () => {
  await clear(); await tool(page, 'Fountain pen')
  const ring = Array.from({ length: 31 }, (_, i) => [300 + 70 * Math.cos(i / 30 * 6.28) + (i % 3), 300 + 66 * Math.sin(i / 30 * 6.28)] as [number, number])
  await page.mouse.move(...ring[0]); await page.mouse.down()
  for (const p of ring) await page.mouse.move(...p, { steps: 2 })
  await pause(650); await page.mouse.up()
  const box: [number, number][] = [[500, 240], [502, 360], [640, 358], [642, 243], [504, 241]]
  await page.mouse.move(...box[0]); await page.mouse.down()
  for (const p of box) await page.mouse.move(...p, { steps: 12 })
  await pause(650); await page.mouse.up(); await pause(100)
  assert.deepEqual((await probe<{ kind?: string }[]>(r, page, 'items')).map(i => i.kind), ['ellipse', 'rect'])
})

test('select moves, recolours, copies and deletes', async () => {
  await tool(page, 'Select and move')
  await stroke(page, [[210, 200], [700, 200], [700, 400], [210, 400], [205, 205]], 12)
  const was = await boxes()
  await stroke(page, [[400, 300], [430, 340]])
  const now = await boxes()
  near(now[0].x, was[0].x + 30, 1, 'moved right'); near(now[1].y, was[1].y + 40, 1, 'moved down')
  await page.getByRole('button', { name: /Colour 3/ }).click()
  assert.ok((await probe<{ color: string }[]>(r, page, 'items')).every(i => i.color === '#d3233b'))
  await page.keyboard.press('ControlOrMeta+d'); assert.equal((await boxes()).length, 4)
  await page.keyboard.press('Delete'); assert.equal((await boxes()).length, 2)
})

test('text, notes and covers', async () => {
  await clear()
  await page.keyboard.press('t'); await page.mouse.click(1120, 200); await pause(60)
  await page.keyboard.type('Height ≤ 1.44 log n\nతెలుగు'); await page.keyboard.press('Escape')
  await page.keyboard.press('n'); await page.mouse.click(60, 200); await pause(60)
  await page.keyboard.type('Ask: why does a double rotation fix the zig-zag case?'); await page.keyboard.press('Escape')
  await page.keyboard.press('c')
  const p = (await page.locator('#p1').boundingBox())!
  await stroke(page, [[p.x, p.y + 32], [p.x + 420, p.y + 60]])
  assert.deepEqual((await probe<{ type: string }[]>(r, page, 'items')).map(i => i.type), ['text', 'note', 'cover'])
  await page.screenshot({ path: `${OUT}/items.png` })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Show what is under this cover' }).click()
  assert.equal((await probe<{ open?: boolean }[]>(r, page, 'items'))[2].open, true)
})

test('inside an app whose own box scrolls', async () => {
  const app = await open('app.html'); await app.bringToFront(); await pause(900)
  await tool(app, 'Fountain pen')
  await stroke(app, wave(300, 300, 200, 6))
  const [l] = (await layers(app)).filter(x => x.n)
  assert.match(l.key, /^in:/)
  const [was] = await boxes(app)
  await app.mouse.move(600, 400); await app.mouse.wheel(0, 500); await pause(400)
  assert.equal(await app.evaluate(() => document.getElementById('scroll')!.scrollTop), 500)
  near((await boxes(app))[0].y, was.y - 500, 1, 'moved with the box')
  near((await layers(app)).find(x => x.n)!.drift.y, 0, 0.6, 'canvas is glued')
  await app.mouse.wheel(0, 2500); await pause(400)
  near((await layers(app)).find(x => x.n)!.drift.y, 0, 0.6, 'still glued far away')
  await app.reload(); await pause(1200)
  near((await boxes(app))[0].y, was.y, 1, 'restored after reload')
  await app.close(); await page.bringToFront()
})

test('ink stuck to the screen stays while the page moves', async () => {
  await clear()
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'The screen', exact: true }).click()
  await page.keyboard.press('Escape'); await tool(page, 'Fountain pen')
  await stroke(page, wave(200, 300, 120)); const [was] = await boxes()
  await page.mouse.wheel(0, 700); await pause(400)
  near((await boxes())[0].y, was.y, 0.5, 'did not move')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'The page', exact: true }).click(); await page.keyboard.press('Escape')
})

test('ink is painted under the pen on a page that was zoomed, and on one that enlarges itself', async () => {
  const p = await open('article.html?large'); await pause(700); if ((await probe(r, p, 'mode')) !== 'draw') await toggle(r, p)
  const size = async (z: number) => { await r.sw.evaluate(async ([url, z]) => { const t = (await chrome.tabs.query({})).find(t => t.url === url)!; await chrome.tabs.setZoom(t.id!, z) }, [p.url(), z] as const); await pause(900) }
  /** Everything on the screen that a stroke changed, above the tray, against where the pen went. */
  const lands = async (what: string, y: number) => {
    const was = pixels(await p.screenshot()); await stroke(p, wave(600, y, 120, 6)); await pause(400)
    const { w, ch, out } = pixels(await p.screenshot()), [wide, tall] = await p.evaluate(() => [innerWidth, innerHeight]), k = w / wide
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
    for (let j = 0; j < (tall - 150) * k; j++) for (let i = 0; i < w; i++) { const at = (j * w + i) * ch; if (Math.abs(out[at] - was.out[at]) > 60) { x0 = Math.min(x0, i / k); x1 = Math.max(x1, i / k); y0 = Math.min(y0, j / k); y1 = Math.max(y1, j / k) } }
    near(x0, 600, 5, `${what}, its left`); near(x1, 720, 5, `${what}, its right`); near(y0, y - 6, 6, `${what}, its top`); near(y1, y + 6, 6, `${what}, its foot`)
  }
  await lands('as it is', 120); await size(1.25); await lands('zoomed in', 160); await size(0.8); await lands('zoomed out', 200); await size(1)
  const css = await p.addStyleTag({ content: 'html{zoom:1.2}' }); await pause(1300); await lands('enlarged by itself', 240)
  await css.evaluate(e => { (e as HTMLElement).textContent = 'html{zoom:.85}' }); await pause(1300); await lands('made smaller by itself', 280)
  await clear(p); await p.close()
})

test('pen pressure is used when the pad sends it, and replaced by speed when it does not', async () => {
  await clear()
  const cdp = await r.ctx.newCDPSession(page)
  const pen = async (y: number, force: (t: number) => number) => {
    const at = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, f: number) =>
      cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, force: f, pointerType: 'pen', clickCount: 1 })
    await at('mousePressed', 200, force(0))
    for (let i = 1; i <= 30; i++) await at('mouseMoved', 200 + i * 10, force(i / 30))
    await at('mouseReleased', 500, 0); await pause(100)
  }
  await pen(300, t => 0.1 + 0.8 * t); await pen(400, () => 0.5)
  const [firm, flat] = await probe<{ pts: number[] }[]>(r, page, 'items')
  // The third number of each point is how heavy the line is there. Compare a quarter and three quarters along, clear of the tapered ends.
  const at = (s: { pts: number[] }, x: number) => { let i = 0; while (s.pts[i] < x) i += 3; return s.pts[i + 2] }
  assert.ok(at(firm, 425) > at(firm, 275) * 1.35, `gets heavier: ${at(firm, 275)} to ${at(firm, 425)}`)
  assert.ok(Math.abs(at(flat, 425) / at(flat, 275) - 1) < 0.35, 'stays even without pressure')
})

test('a page full of ink stays quick to scroll', async () => {
  await clear()
  await page.evaluate(() => scrollTo(0, 0))
  for (let i = 0; i < 12; i++) await stroke(page, wave(200, 120 + i * 40, 600, 12), 3)
  await page.keyboard.press('s'); await stroke(page, [[150, 60], [900, 60], [900, 640], [150, 640], [150, 62]], 10)
  for (let i = 0; i < 5; i++) await page.keyboard.press('ControlOrMeta+d')
  await page.keyboard.press('Escape')
  const n = (await boxes()).length
  const worst = await page.evaluate(async () => {
    let last = performance.now(), max = 0
    for (let i = 0; i < 90; i++) { scrollBy(0, 40); await new Promise(requestAnimationFrame); const t = performance.now(); max = Math.max(max, t - last); last = t }
    return max
  })
  console.log(`# ${n} strokes, slowest frame ${Math.round(worst)} ms`)
  assert.ok(worst < 250)
})
