// Kept apart from the other slide tests: forcing a 2x screen gives frames from other sites the wrong size in headless Chrome.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Page } from 'playwright'
import { pause, probe, rig, stroke, toggle, tool, wave, type Rig } from './helpers.ts'

let r: Rig
const boxes = (p: Page) => probe<{ x: number; y: number; w: number; h: number }[]>(r, p, 'boxes')
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} vs ${b}`)

before(async () => { r = await rig({ height: 860 }); const p = await r.ctx.newPage(); await p.goto(r.base + 'slides.html'); await toggle(r, p) })
after(() => r.close())

for (const [kind, query] of [['the same site’s', '?same'], ['another site’s', '']]) test(`a viewer embedded from ${kind} page: separate slides, and ink that stays put`, async () => {
  const p = await r.ctx.newPage(); await p.goto(r.base + 'framed.html' + query); await p.bringToFront(); await pause(2600)
  const f = p.frameLocator('iframe'), turn = async (id: string) => { await f.locator(id).evaluate(b => (b as HTMLElement).click()); await pause(900) }
  const place = async () => { const c = (await f.locator('#c').boundingBox())!, [b] = await boxes(p); return { x: b.x - c.x, y: b.y - c.y, w: b.w / c.width } }
  await tool(p, 'Fountain pen'); await stroke(p, wave(700, 420, 200, 12)); assert.equal((await boxes(p)).length, 1)
  const was = await place()
  // Scrolling with the pen in hand has to reach the page inside.
  await p.mouse.move(700, 500); await p.mouse.wheel(0, 90); await pause(500)
  assert.ok((await f.locator('body').evaluate(() => scrollY)) > 60, 'the wheel reached the frame')
  let now = await place(); near(now.x, was.x, 2, 'x after scrolling'); near(now.y, was.y, 2, 'y after scrolling')
  await turn('#zin'); now = await place(); near(now.w, was.w, 0.005, 'grows with the slide'); await turn('#zout')
  await turn('#next'); assert.equal((await boxes(p)).length, 0)
  await turn('#prev'); assert.equal((await boxes(p)).length, 1)
  now = await place(); near(now.y, was.y, 2, 'y when back')
  await pause(500); await p.reload(); await pause(3200)
  assert.equal((await boxes(p)).length, 1, 'after a reload'); now = await place(); near(now.y, was.y, 2, 'y after a reload')
  await p.close()
})
