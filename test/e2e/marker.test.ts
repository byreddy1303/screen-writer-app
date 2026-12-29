// Highlighter has to look right on anything: black slides, white figures pasted on them, dark code blocks,
// recorded lectures, and pages that change from day to night. Judged by the colours in pictures of the window.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { writeFile } from 'node:fs/promises'
import type { Page } from 'playwright'
import { colours, OUT, pause, probe, rig, saved, stroke, toggle, tool, wave, type Rig } from './helpers.ts'

type RGB = [number, number, number]
type It = { pen?: string; glow?: boolean; anchor?: { path: string } }
let r: Rig, page: Page, yellow: RGB, pale: RGB
const hex = (s: string): RGB => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) as RGB
const light = ([a, b, c]: RGB) => a * 0.2126 + b * 0.7152 + c * 0.0722
const like = (got: RGB, want: RGB, what: string, by = 9) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= by), `${what}: ${got} instead of ${want}`)
/** A picture of the window with the tray put away. */
const seen = async (p = page) => { await p.keyboard.press('Escape'); await toggle(r, p); const png = await p.screenshot(); await toggle(r, p); return colours(png) }
/** Lightest and darkest along a row. */
const along = (at: (x: number, y: number) => RGB, x0: number, x1: number, y: number) => { let lo = 255, hi = 0; for (let x = x0; x <= x1; x++) { const l = light(at(x, y)); lo = Math.min(lo, l); hi = Math.max(hi, l) } return { lo, hi } }
const row = (x: number, y: number, w: number): [number, number][] => Array.from({ length: 9 }, (_, i) => [x + (w * i) / 8, y])
const box = async (sel: string, p = page) => { const b = (await p.locator(sel).boundingBox())!; return { x: Math.round(b.x), y: Math.round(b.y), w: b.width, h: b.height } }
/** The colour of the paper along a row: its lightest place, which is between the letters. */
const paper = (at: (x: number, y: number) => RGB, x0: number, x1: number, y: number) => { let best: RGB = [0, 0, 0]; for (let x = x0; x <= x1; x++) if (light(at(x, y)) > light(best)) best = at(x, y); return best }
const open = async (path: string) => { const p = await r.ctx.newPage(); await p.goto(r.base + path); await pause(700); if ((await probe(r, p, 'mode')) !== 'draw') await toggle(r, p); return p }

before(async () => {
  r = await rig({ height: 1000 })
  page = await open('dark.html')
  await tool(page, 'Highlighter')
  yellow = hex((await probe<{ pens: { marker: { color: string } } }>(r, page, 'prefs')).pens.marker.color)
  pale = yellow.map(v => Math.round(255 - (255 - v) * 0.75)) as RGB
})
after(() => r.close())

test('on a black slide it is as bright as on paper, and words show dark through it', async () => {
  const s = await box('#slide')
  await stroke(page, row(s.x + 60, s.y + 92, 500), 2); await stroke(page, row(s.x + 60, s.y + 100, 300), 2)
  const at = await seen()
  like(at(s.x + 540, s.y + 92), yellow, 'past the end of the line')
  like(paper(at, s.x + 64, s.x + 300, s.y + 102), yellow, 'where two strokes cross')
  const { lo, hi } = along(at, s.x + 70, s.x + 300, s.y + 92)
  assert.ok(lo < 60, `the letters are dark: ${lo}`); assert.ok(hi > 190, `the paper between them is bright: ${hi}`)
  like(at(s.x + 700, s.y + 92), [0, 0, 0], 'beside it the slide is untouched')
})

test('on a white figure, on light paper and on a nearly white colour it only tints', async () => {
  const s = await box('#slide'), a = await box('#words'), b = await box('#pale')
  await tool(page, 'Highlighter')
  await stroke(page, row(s.x + 640, s.y + 285, 230), 2); await stroke(page, row(a.x + 4, a.y + 18, 420), 2); await stroke(page, row(b.x + 440, b.y + 30, 190), 2)
  const at = await seen()
  like(at(s.x + 800, s.y + 285), pale, 'white figure on the black slide'); like(paper(at, a.x + 8, a.x + 400, a.y + 18), pale, 'light paper')
  assert.ok(light(at(b.x + 625, b.y + 30)) > 190, 'nearly white')
  assert.deepEqual((await probe<It[]>(r, page, 'items')).map(i => !!i.glow), [true, true, false, false, false])
})

test('on a dark block in a light page it is bright', async () => {
  const c = await box('#code')
  await tool(page, 'Highlighter'); await stroke(page, row(c.x + 24, c.y + 38, 560), 2)
  const at = await seen(), end = at(c.x + 575, c.y + 38)
  assert.ok(light(end) > 170 && end[2] < 110, `bright yellow: ${end}`)
})

test('gold and woven highlighter are as bright, on a black slide and on paper, and words show through them', async () => {
  const p = await open('dark.html?woven'), s = await box('#slide', p), a = await box('#words', p), pick = async (name: string) => { await tool(p, 'Highlighter'); await p.getByRole('button', { name: 'Colours and textures' }).last().click(); await pause(250); await p.locator('.palette').getByRole('button', { name, exact: true }).click(); await pause(200); await p.keyboard.press('Escape'); await pause(100) }
  await pick('Leheriya'); await stroke(p, row(s.x + 60, s.y + 92, 500), 2); await stroke(p, row(s.x + 60, s.y + 100, 300), 2); await stroke(p, row(a.x + 4, a.y + 18, 420), 2)
  const at = await seen(p), bare = Array.from({ length: 60 }, (_, i) => at(s.x + 480 + i, s.y + 92)), many = new Set(bare.map(c => c.map(v => v >> 4).join())).size
  assert.ok(many > 4, `more than one colour: ${many}`); assert.ok(bare.every(c => light(c) > 140), 'bright all along'); const { lo, hi } = along(at, s.x + 70, s.x + 300, s.y + 92); assert.ok(lo < 60 && hi > 180, `dark letters on something bright: ${lo} to ${hi}`)
  like(at(s.x + 700, s.y + 92), [0, 0, 0], 'beside it the slide is untouched'); const day = along(at, a.x + 8, a.x + 400, a.y + 18); assert.ok(day.lo < 110 && day.hi > 200, `the same on paper: ${day.lo} to ${day.hi}`)
  const its = await probe<(It & { finish?: string; color: string })[]>(r, p, 'items'); assert.deepEqual(its.slice(-3).map(i => [i.finish, i.color, !!i.glow]), [['leheriya', '#f2c1d0', true], ['leheriya', '#f2c1d0', true], ['leheriya', '#f2c1d0', false]])
  // It is still what the highlighter writes in on the next page, until a plain colour is chosen.
  await p.reload(); await pause(900); if ((await probe(r, p, 'mode')) !== 'draw') await toggle(r, p); await tool(p, 'Highlighter'); assert.equal((await probe<{ pens: { marker: { finish?: string } } }>(r, p, 'prefs')).pens.marker.finish, 'leheriya')
  await p.getByRole('button', { name: /^Colour 1, / }).first().click(); await pause(150); const now = (await probe<{ pens: { marker: { finish?: string; color: string } } }>(r, p, 'prefs')).pens.marker; assert.equal(now.finish, undefined); assert.deepEqual(hex(now.color), yellow); await p.close(); await page.bringToFront()
})

test('white handwriting is written dark where the highlighter lies over it', async () => {
  const s = await box('#slide')
  await tool(page, 'Ballpoint'); await page.getByRole('button', { name: /Colour 6/ }).click()
  await stroke(page, wave(s.x + 90, s.y + 330, 260, 1)); await tool(page, 'Highlighter'); await stroke(page, row(s.x + 70, s.y + 330, 150), 2)
  let at = await seen()
  const over = along(at, s.x + 130, s.x + 131, s.y + 330), beside = along(at, s.x + 300, s.x + 301, s.y + 330)
  assert.ok(over.lo < 90, `dark on the highlighter: ${over.lo}`); assert.ok(beside.hi > 200, `white beside it: ${beside.hi}`)
  // And written afterwards, on top of it.
  await tool(page, 'Ballpoint'); await stroke(page, wave(s.x + 90, s.y + 322, 100, 1))
  at = await seen()
  let lo = 255; for (let y = -4; y <= 4; y++) lo = Math.min(lo, light(at(s.x + 140, s.y + 322 + y))); assert.ok(lo < 90, `written over it: ${lo}`)
})

test('a slide that turns light is never left with a black bar', async () => {
  const s = await box('#slide')
  await page.evaluate('draw(true)'); await pause(1300)
  let at = await seen()
  like(at(s.x + 540, s.y + 92), pale, 'an ordinary highlight now')
  await page.evaluate('draw(false)'); await pause(1300)
  at = await seen(); like(at(s.x + 540, s.y + 92), yellow, 'and bright again on black')
})

test('when the page goes dark for the night, highlights made by day can still be seen', async () => {
  const a = await box('#words')
  await page.evaluate(`document.documentElement.classList.add('night')`); await pause(2400)
  let at = await seen()
  const c = paper(at, a.x + 8, a.x + 400, a.y + 18); assert.ok(light(c) > 150 && c[2] < 120, `bright on the dark page: ${c}`)
  await page.evaluate(`document.documentElement.classList.remove('night')`); await pause(2400)
  at = await seen(); like(paper(at, a.x + 8, a.x + 400, a.y + 18), pale, 'and an ordinary tint by day')
})

test('moved from the black slide to light paper it becomes an ordinary highlight', async () => {
  const s = await box('#slide'), a = await box('#words')
  await tool(page, 'Highlighter'); await stroke(page, row(s.x + 640, s.y + 180, 120), 2)
  await tool(page, 'Select and move'); await stroke(page, [[s.x + 700, s.y + 180], [s.x + 700, s.y + 300], [a.x + 700, a.y + 18]], 8)
  const last = (await probe<It[]>(r, page, 'items')).at(-1)!
  assert.equal(!!last.glow, false)
  const at = await seen(); assert.ok(light(at(a.x + 750, a.y + 6)) > 190)
  await page.keyboard.press('ControlOrMeta+z')
})

test('a picture of the whole page and an HTML copy look the same', async () => {
  const s = await box('#slide'), a = await box('#words'), save = async (n: RegExp) => { await page.getByRole('button', { name: 'Save a copy' }).click(); await page.getByRole('button', { name: n }).click() }
  const check = (at: (x: number, y: number) => RGB, what: string) => {
    like(at(s.x + 540, s.y + 92), yellow, `${what}, on black`, 12); like(paper(at, s.x + 64, s.x + 300, s.y + 102), yellow, `${what}, where strokes cross`, 12)
    like(at(s.x + 800, s.y + 285), pale, `${what}, on the white figure`, 12); like(paper(at, a.x + 8, a.x + 400, a.y + 18), pale, `${what}, on light paper`, 12)
    assert.ok(along(at, s.x + 70, s.x + 300, s.y + 92).lo < 70, `${what}, words`); assert.ok(along(at, s.x + 130, s.x + 131, s.y + 330).lo < 90, `${what}, white handwriting`)
  }
  await save(/Picture of the whole page/)
  const png = await saved(r, '.png'); await writeFile(`${OUT}/marker.png`, png); check(colours(png), 'picture')
  await save(/HTML of the whole page/)
  const html = await saved(r, '.html'), p = await r.ctx.newPage()
  await p.setContent(html.toString()); await pause(500)
  const f = (await p.locator('figure').boundingBox())!, shot = colours(await p.screenshot({ fullPage: true })), k = f.width / (await page.evaluate(() => document.documentElement.clientWidth))
  check((x, y) => shot(f.x + x * k, f.y + y * k), 'HTML'); await p.close()
})

test('slides in another site’s frame', async () => {
  const p = await open('elsewhere.html'); await p.getByText('1 / 9').waitFor()
  await tool(p, 'Highlighter')
  const f = (await p.locator('iframe').boundingBox())!, c = (await p.frameLocator('iframe').locator('#c').boundingBox())!
  await stroke(p, row(c.x + 60, c.y + 112, 640), 2)
  let at = await seen(p); like(at(c.x + 690, c.y + 112), yellow, 'black slide')
  assert.ok(along(at, c.x + 80, c.x + 300, c.y + 112).lo < 60, 'words show dark')
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await pause(900)
  await tool(p, 'Highlighter'); await stroke(p, row(c.x + 60, c.y + 112, 640), 2)
  at = await seen(p); like(at(c.x + 690, c.y + 112), pale, 'white slide'); assert.ok(f.width > 0)
  assert.deepEqual((await probe<It[]>(r, p, 'items')).map(i => !!i.glow), [true, false])
  await p.close()
})

test('recorded lectures, as the board changes', async () => {
  const p = await open('video.html'); await pause(600)
  const v = await box('#v', p)
  await tool(p, 'Highlighter'); await stroke(p, row(v.x + 80, v.y + 136, 560), 2)
  let at = await seen(p); like(at(v.x + 630, v.y + 136), yellow, 'black board', 14)
  await p.evaluate('light = true'); await pause(1800)
  at = await seen(p); like(at(v.x + 630, v.y + 136), pale, 'white board', 14)
  await p.close()
})

test('ink written underneath the tray belongs to the page, not to the tray', async () => {
  const p = await open('article.html')
  const bar = (await p.getByRole('toolbar', { name: 'Screen Writer tools' }).boundingBox())!
  await tool(p, 'Fountain pen'); const n = (await probe<It[]>(r, p, 'items')).length
  await stroke(p, wave(bar.x + bar.width / 2 - 60, bar.y - 40, 60, 4)); await stroke(p, [[bar.x + bar.width / 2, bar.y - 30], [bar.x + bar.width / 2 + 6, bar.y + bar.height + 14]], 12)
  const items = (await probe<It[]>(r, p, 'items')).slice(n)
  assert.equal(items.length, 2)
  for (const i of items) assert.doesNotMatch(i.anchor?.path ?? '', / >> /, 'not inside a component of ours')
  await p.close()
})

test('a player that opens its frame small, or before it has any size, is still found', async () => {
  const p = await r.ctx.newPage(); await p.goto(r.base + 'elsewhere.html')
  await p.evaluate(() => { const f = document.querySelector('iframe')!; f.style.width = '0'; f.style.height = '0'; const src = f.src; f.src = 'about:blank'; f.src = src }); await pause(900)
  if (!(await p.getByRole('toolbar', { name: 'Screen Writer tools' }).isVisible())) await toggle(r, p)
  await pause(5600); assert.equal(await p.getByText('1 / 9').isVisible(), false)
  await p.evaluate(() => { const f = document.querySelector('iframe')!; f.style.width = '1100px'; f.style.height = '660px' })
  await p.getByText('1 / 9').waitFor({ timeout: 4000 }); await p.close()
})
