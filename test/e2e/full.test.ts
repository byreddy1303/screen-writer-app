// A video, or a viewer in another site's frame, filling the screen. The browser then lets nothing outside it be
// clicked or typed into. Everything here is done with the real mouse and keyboard, as a person would.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Page } from 'playwright'
import { colours, OUT, pause, probe, rig, toggle, type Rig } from './helpers.ts'

type Box = { x: number; y: number; w: number; h: number }
type It = { type: string; slide?: number; text?: string; anchor?: { path: string } }
let r: Rig
before(async () => { r = await rig({ height: 860 }) })
after(() => r.close())

const items = (p: Page) => probe<It[]>(r, p, 'items'), boxes = (p: Page) => probe<Box[]>(r, p, 'boxes'), mode = (p: Page) => probe<string>(r, p, 'mode')
/** Move to something on the tray in small steps, as a hand does, and press it. Playwright's own click would refuse when something is in the way. */
async function press(p: Page, name: string | RegExp) {
  const b = (await p.getByRole('button', { name }).filter({ visible: true }).first().boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2
  await p.mouse.move(x, y - 160); await p.mouse.move(x, y, { steps: 8 }); await pause(150); await p.mouse.down(); await p.mouse.up(); await pause(350)
}
const line = async (p: Page, x: number, y: number, w = 240) => { await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 14; i++) await p.mouse.move(x + (w * i) / 14, y + (i % 3) * 4); await p.mouse.up(); await pause(250) }
const dialogs = (p: Page) => p.evaluate(() => [...document.querySelectorAll('[data-screen-writer]')].reduce((n, h) => n + (h.shadowRoot?.querySelectorAll('dialog').length ?? 0), 0))
const whole = (p: Page) => p.evaluate(() => document.fullscreenElement?.localName ?? '')

for (const kind of ['a viewer in another site’s frame', 'a video on the page'] as const) {
  const framed = kind.startsWith('a viewer')
  test(`${kind}: the tray, the pens, the keyboard and the page all work`, async () => {
    const p = await r.ctx.newPage(); await p.goto(r.base + (framed ? 'elsewhere.html' : 'video.html')); await pause(500)
    if (!(await p.getByRole('toolbar', { name: 'Screen Writer tools' }).isVisible())) await toggle(r, p)
    await pause(framed ? 2600 : 600); if ((await mode(p)) === 'draw') await p.keyboard.press('Escape'); await pause(200)
    const inside = framed ? p.frameLocator('iframe') : p, art = inside.locator(framed ? '#c' : 'video')
    await inside.locator('#full').click(); await pause(900)
    assert.equal(await whole(p), framed ? 'iframe' : 'video')
    await p.screenshot({ path: `${OUT}/full-${framed ? 'frame' : 'video'}-1.png` })

    // Pick a pen from the tray and write.
    await press(p, 'Fountain pen'); assert.equal(await mode(p), 'draw', 'the tray can be pressed')
    const a = (await art.boundingBox())!, at = { x: a.x + a.width * 0.2, y: a.y + a.height * 0.45 }
    await line(p, at.x, at.y); assert.equal((await items(p)).length, 1, 'the pen writes')
    if (framed) assert.match((await items(p))[0].anchor!.path, />>> @art$/, 'ink is on the slide, not on the window')
    // Another colour.
    await press(p, /^Colour 3/); await line(p, at.x, at.y + 60); assert.equal((await items(p)).length, 2)
    const seen = colours(await p.screenshot())
    let red = 0; for (let x = 0; x < 240; x++) for (let y = -8; y < 16; y++) { const [q, g, b] = seen(at.x + x, at.y + 60 + y); if (q > 150 && g < 90 && b < 110) red++ }
    assert.ok(red > 150, `and it can be seen: ${red}`)
    // The keyboard.
    if (framed) {
      await p.keyboard.press('ArrowRight'); await pause(600); assert.equal(await inside.locator('#n').inputValue(), '2', 'arrow keys turn the slide, once')
      assert.equal((await boxes(p)).length, 0); await p.keyboard.press('ArrowLeft'); await pause(600); assert.equal((await boxes(p)).length, 2)
    }
    await p.keyboard.press('t'); await pause(200); await p.mouse.click(at.x + 20, at.y + 140); await pause(300); await p.keyboard.type('Key idea'); await p.keyboard.press('Escape'); await pause(300)
    assert.equal((await items(p)).at(-1)?.text, 'Key idea', 'words can be typed')
    // A menu from the tray opens where it can be used.
    await press(p, 'Fountain pen'); await press(p, 'Fountain pen'); await p.getByRole('slider').first().waitFor({ state: 'visible', timeout: 2000 }); await p.keyboard.press('Escape'); await pause(200)
    await p.screenshot({ path: `${OUT}/full-${framed ? 'frame' : 'video'}-2.png` })

    // Back to the page, which is usable again.
    await p.keyboard.press('Escape'); await pause(300); assert.equal(await mode(p), 'browse')
    await p.mouse.move(at.x, at.y + 200, { steps: 6 }); await pause(300)
    assert.equal(await dialogs(p), 0, 'nothing of ours is in the way')
    if (framed) { const x = (await inside.locator('#x').boundingBox())!; await p.mouse.click(x.x + x.width / 2, x.y + x.height / 2); await pause(500); assert.equal(await inside.locator('#n').inputValue(), '2', 'the viewer’s own button'); await inside.locator('#p').click(); await pause(700) }
    else { await p.mouse.click(at.x + 300, at.y - 100); assert.notEqual(await p.evaluate(() => document.getElementById('pressed')!.textContent), '', 'the video gets the click') }
    // And the tray again.
    await press(p, 'Highlighter'); assert.equal(await mode(p), 'draw')

    // Out of full screen, the ink is where it was on the slide.
    // A video that fills the screen has black bars above and below, which are no part of the picture.
    const bars = framed ? 0 : (a.height - (a.width * 9) / 16) / 2, tall = a.height - 2 * bars; assert.ok(framed || bars > 10, `there are bars: ${bars}`)
    const was = (await boxes(p))[0], before = { x: (was.x - a.x) / a.width, y: (was.y - a.y - bars) / tall }
    await p.evaluate(() => document.exitFullscreen()); await pause(1000)
    const b = (await art.boundingBox())!, now = (await boxes(p))[0]
    assert.ok(Math.abs((now.x - b.x) / b.width - before.x) < 0.01 && Math.abs((now.y - b.y) / b.height - before.y) < 0.01, 'ink kept its place on the slide')
    assert.equal(await dialogs(p), 0)
    await press(p, 'Ballpoint'); await line(p, b.x + 80, b.y + 300, 120); assert.equal((await items(p)).filter(i => i.type === 'stroke').length, 3, 'and everything still works')
    await p.close()
  })
}
