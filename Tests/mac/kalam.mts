// The real Kalam, moved by the real joystick. It is copied among Kalam's own tests, because it uses what they use.
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { _electron } from 'playwright'
import { inner } from './apprig.ts'

const HAND = process.env.HAND!, wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const reach = (s: string) => new Promise(r => spawn(HAND, [s], { stdio: 'inherit' }).on('exit', r)), shot = (n: string) => { try { execFileSync('screencapture', ['-x', '-t', 'jpg', `/tmp/out/kalam-${n}.jpg`]) } catch { /* only a picture */ } }
let bad = 0; const check = (ok: boolean, what: string, more = '') => { console.log(ok ? 'ok   ' : 'FAIL ', what, more); if (!ok) bad++ }
const pace = (r: number) => 4 * 1000 ** Math.min((r - 8) / 102, 1)

async function lecture(n: number) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.TimesRomanBold), g = await d.embedFont(StandardFonts.Helvetica)
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < n; i++) {
    const p = d.addPage([960, 540]); p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: rgb(0, 0, 0) }); p.drawText(`Slide ${i + 1}`, { x: 380, y: 490, size: 30, font: f, color: rgb(1, 0.93, 0.25) })
    for (let k = 0; k < 9; k++) p.drawText('A line of text about as long as one on a lecture slide usually is, give or take.', { x: 60, y: 430 - k * 40, size: 18, font: g, color: rgb(0.9, 0.9, 0.95) })
    for (let k = 0; k < 300; k++) p.drawSvgPath(`M0 0 q ${r() * 12} ${r() * 12} ${r() * 20} ${r() * 6}`, { x: 60 + r() * 840, y: 40 + r() * 440, borderColor: rgb(1, 0.9, 0.2), borderWidth: 1.5 })
  }
  return d.save()
}
const home = await mkdtemp(join(tmpdir(), 'kalam-')), pdf = join(home, 'Lecture.pdf'); await writeFile(pdf, await lecture(40))
const app = await _electron.launch({ args: ['.', `--user-data-dir=${home}`] }), page = await app.firstWindow(); await page.waitForSelector('body.ready')
await app.evaluate(({ app: a }, p) => { a.emit('open-file', { preventDefault() {} }, p) }, pdf); await wait(3500)
const b = await app.evaluate(({ BrowserWindow, app: a, screen }) => { const w = BrowserWindow.getAllWindows().find(x => x.isVisible())!, d = screen.getPrimaryDisplay().size; w.setBounds({ x: 0, y: 34, width: Math.min(d.width - 170, 1400), height: Math.min(d.height - 110, 900) }); a.focus({ steal: true }); return w.getContentBounds() }); await wait(1500)
const f = await inner(page), knob = readFileSync('/tmp/joy.log', 'utf8').match(/ready knob ([\d.]+),([\d.]+)/)!.slice(1).map(Number)
const grab = (x: number, y: number) => `move ${knob[0] + x} ${knob[1] + y}; wait 60`, number = async () => Number(await f.locator('#page').inputValue()), top = () => f.evaluate(() => [performance.now(), document.scrollingElement!.scrollTop]), ink = () => f.evaluate(() => (window as unknown as { reader: { w: { doc: { items: unknown[] } } } }).reader.w.doc.items.length)
const swap = async () => { await reach(`${grab(0, 0)}; wait 250; move ${knob[0]} ${knob[1] + 49}; wait 250; down; wait 50; up; wait 100; move 940 640`); await wait(300) }
console.log('window', b, 'knob', knob, 'view', await f.evaluate(() => document.body.className), 'slide', await number(), 'scale', await f.evaluate(() => devicePixelRatio))
shot('slides')

// 1. As a lecture opens: one slide at a time.
await swap(); await reach(`${grab(0, 0)}; down; glide ${knob[0] + 40} ${knob[1]} 80; up`); await wait(700); check(await number() === 2, 'a flick to the right is the next slide', String(await number()))
await reach(`${grab(0, 0)}; down; glide ${knob[0] - 40} ${knob[1]} 80; up`); await wait(700); check(await number() === 1, 'a flick to the left is the one before', String(await number()))
await reach(`${grab(0, 0)}; down; glide ${knob[0] + 104} ${knob[1]} 80; hold 1400; up`); await wait(900); { const n = await number(); check(n >= 4, 'pulled and held it turns slide after slide', `to ${n}`) }; shot('turned')
await swap()

// 2. Its scroll view.
await f.evaluate(() => (document.querySelector('#view') as HTMLElement).click()); await wait(1500); await f.evaluate(() => scrollTo(0, 3000)); await wait(900)
for (const r of [40, 60, 85]) {
  const n = await ink(), from = (await top())[1], job = reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + r} 80; hold 2600 0.6; up`); await wait(1100); if (r === 60) shot('pull'); await job; await wait(60); const s = (await top())[1]; await wait(500); const e = (await top())[1], ms = Number(/after (\d+) ms/.exec(readFileSync('/tmp/joy.log', 'utf8').trim().split('\n').at(-1)!)?.[1]), v = (e - from) / ((ms - 130) / 1000)
  check(Math.abs(v / pace(r) - 1) < 0.12, `a pull of ${r} goes at ${pace(r).toFixed(0)} px/s`, `measured ${v.toFixed(1)}, ${e - from} px in ${ms} ms`); check(e === s, '  and stops dead', `${e - s} more`); check(await ink() === n, '  and leaves no ink')
}

// 3. Writing, and pulling right after.
await page.keyboard.press('p'); await wait(400)
{ const box = (await f.locator('.sheet').nth(await f.evaluate(() => [...document.querySelectorAll('.sheet')].findIndex(s => { const r = s.getBoundingClientRect(); return r.top < 250 && r.bottom > 330 }))).boundingBox())!, x = b.x + box.x + 80, y = b.y + 290, n = await ink()
  await reach(`move ${x} ${y}; wait 40; down; glide ${x + 160} ${y + 14} 260; up; wait 60`); await wait(250); check(await ink() === n + 1, 'the pen writes', `${await ink() - n} more`)
  const s = (await top())[1]; await reach(`move ${x} ${y + 50}; down; glide ${x + 120} ${y + 60} 200; up; wait 30; ${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 60} 60; hold 900; up`); await wait(200); const went = (await top())[1] - s; check(went > 60, 'and a tenth of a second later the page moves', `went ${went}`); check(await ink() === n + 2, '  with every stroke whole and none added', `${await ink() - n}`); shot('written') }

// 4. Kalam's pens over the whole screen.
await f.evaluate(() => scrollTo(0, 3000)); await reach('move 400 400; keydown 13 ctrl+opt; wait 40; keyup 13 ctrl+opt'); await wait(2500); shot('screen')
const pull = async () => { const s = (await top())[1]; await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 60} 80; hold 900; up`); await wait(200); return (await top())[1] - s }
{ const w = await pull(); check(w > 60, 'with the pens over the whole screen the page under them goes', `went ${w}`) }
await reach('move 400 400; keydown 12 ctrl+opt; wait 40; keyup 12 ctrl+opt'); await wait(800); { const w = await pull(); check(w > 60, 'with the pens put down it goes', `went ${w}`) }
await reach('keydown 13 ctrl+opt; wait 40; keyup 13 ctrl+opt'); await wait(800); { const w = await pull(); check(w > 60, 'and once they are away', `went ${w}`) }
console.log(bad ? `${bad} FAILED` : 'KALAM PASSED'); await app.close(); process.exit(bad ? 1 : 0)
