// Updating the extension while tabs are open. Chrome cuts off the copy in every open tab; ink written
// there afterwards used to be lost. This presses the real reload button on chrome://extensions.
//
// FROM and TO choose the build that is loaded first and the one it is replaced with, so an update from
// an older version can be tested too.
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { cp, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium, type BrowserContext, type Page } from 'playwright'
import { pause } from './helpers.ts'

const FROM = process.env.FROM ?? resolve('dist/chrome'), TO = process.env.TO ?? resolve('dist/chrome')
/** Versions before 1.2.1 can't clear themselves away; what they leave is hidden instead. */
const LEGACY = !!process.env.LEGACY

const viewer = `<body style="margin:0;background:#fff"><div><button id=p aria-label="Previous page">Prev</button><input id=n type=text value=1 style="width:40px"><span>/ 9</span><button id=x aria-label="Next page">Next</button></div><canvas id=c width=1000 height=560></canvas>
<script>const n=document.getElementById('n'),g=document.getElementById('c').getContext('2d');function d(){g.fillStyle='#fff';g.fillRect(0,0,1000,560);g.fillStyle='#223';g.font='60px sans-serif';g.fillText('Slide '+n.value,80,120)}d()
document.getElementById('x').onclick=()=>{n.value=Math.min(9,+n.value+1);d()};document.getElementById('p').onclick=()=>{n.value=Math.max(1,+n.value-1);d()}</script>`
const serve = (f: Parameters<typeof createServer>[1]) => new Promise<Server>(r => { const s = createServer(f as never); s.listen(0, '127.0.0.1', () => r(s)) })
const port = (s: Server) => (s.address() as AddressInfo).port

let s1: Server, s2: Server, base = '', dir = '', profile = '', ctx: BrowserContext, admin: Page, id = '', video: Page, course: Page

const launch = async () => {
  ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, viewport: { width: 1400, height: 800 }, args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`] })
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'))
  id = new URL(sw.url()).host
  await pause(700); admin = await ctx.newPage(); await admin.goto('chrome://extensions')
  await admin.evaluate('chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })')
}
const worker = async () => {
  for (let i = 0; i < 40; i++) {
    const w = ctx.serviceWorkers().filter(w => w.url().includes(id)).at(-1)
    if (w) try { await w.evaluate(() => chrome.runtime.id); return w } catch { /* that one has been replaced */ }
    await pause(100)
  }
  throw new Error('the extension is not running')
}
const info = <T>(what: string) => admin.evaluate(`chrome.developerPrivate.getExtensionInfo('${id}').then(i => ${what})`) as Promise<T>
const errors = () => info<string[]>('i.runtimeErrors.map(e => e.message)')
const clearErrors = () => admin.evaluate(`chrome.developerPrivate.deleteExtensionErrors({ extensionId: '${id}' })`)
/** What a person does: go to chrome://extensions and press the reload button. */
const press = async () => { await admin.bringToFront(); await pause(250); await admin.evaluate(`chrome.developerPrivate.reload('${id}', { failQuietly: true })`); await pause(1200) }
const icon = async (p: Page) => {
  await p.bringToFront()
  await (await worker()).evaluate(async u => {
    const [t] = (await chrome.tabs.query({})).filter(t => t.url === u)
    // @ts-expect-error dispatch exists on events inside the extension's own worker
    chrome.action.onClicked.dispatch(t)
  }, p.url())
  await pause(800)
}
const stored = async () => (await worker()).evaluate(async () => {
  const all = (await chrome.storage.local.get(null)) as Record<string, { items: unknown[] }>
  return Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith('ink:')).map(([k, v]) => [k.slice(4), v.items.length]))
})
const count = async (p: Page) => Object.entries(await stored()).filter(([k]) => k.startsWith(p.url())).reduce((n, [, v]) => n + v, 0)
const inCourse = async () => Object.entries(await stored()).filter(([k]) => k.includes('course')).reduce((n, [, v]) => n + v, 0)
const bars = (p: Page) => p.getByRole('toolbar', { name: 'Screen Writer tools' }).filter({ visible: true }).count()
const hosts = (p: Page) => p.evaluate(() => [...document.querySelectorAll('[data-screen-writer]')].filter(h => getComputedStyle(h).display !== 'none').length)
const drawing = (p: Page) => p.evaluate(() => [...document.querySelectorAll('[data-screen-writer]')].filter(h => getComputedStyle(h).display !== 'none').some(h => h.shadowRoot!.querySelector('.surface.on')))
const pen = (p: Page) => p.getByRole('button', { name: 'Fountain pen' }).filter({ visible: true }).first().click()
const line = async (p: Page, y: number, x = 250) => { await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(x + i * 20, y + (i % 3) * 5); await p.mouse.up(); await pause(650) }
const open = async (path: string) => { const p = await ctx.newPage(); await p.goto(base + path); await pause(300); return p }
const slideNow = () => course.frames()[1].locator('#n').inputValue()

before(async () => {
  s2 = await serve((_q, a) => { a.setHeader('content-type', 'text/html'); a.end(viewer) })
  s1 = await serve(async (q, a) => {
    const name = new URL(q.url!, 'http://x').pathname.slice(1); a.setHeader('content-type', 'text/html')
    if (name === 'course.html') return void a.end(`<title>Course</title><body style="margin:0"><h1>Lecture</h1><iframe id=v src="http://localhost:${port(s2)}/viewer" style="width:1100px;height:640px;border:0"></iframe>`)
    if (name === 'watch') return void a.end('<title>Video</title><body><h1>Watch</h1><div style="height:2400px;background:linear-gradient(#fff,#dde)">video page</div>')
    try { a.end(await readFile(join('test/fixtures', name))) } catch { a.statusCode = 404; a.end('no') }
  })
  base = `http://127.0.0.1:${port(s1)}/`
  dir = join(await mkdtemp(join(tmpdir(), 'ext-')), 'Screen Writer for Chrome'); await cp(FROM, dir, { recursive: true })
  profile = await mkdtemp(join(tmpdir(), 'prof-'))
  await launch()
})
after(async () => { await ctx.close(); s1.close(); s2.close() })

test('before the update everything works', async () => {
  video = await open('watch?v=one'); await icon(video); await line(video, 300)
  assert.equal(await count(video), 1); assert.equal(await bars(video), 1)
  course = await open('course.html'); await pause(2600)
  await line(course, 300)
  await course.keyboard.press('ArrowRight'); await pause(500)
  assert.equal(await slideNow(), '2'); await line(course, 360)
  assert.equal(await inCourse(), 2)
  await clearErrors(); assert.deepEqual(await errors(), [])
})

// Hours can pass between new files landing in the folder and someone pressing reload.
test('with the new files in place but not reloaded yet, open tabs and new ones still write and save', async () => {
  await cp(TO, dir, { recursive: true, force: true })
  await video.bringToFront(); await pause(400); await line(video, 340); assert.equal(await count(video), 2, 'the tab that was open')
  const late = await open('watch?v=late'); await pause(1200)
  assert.equal(await bars(late), 1, 'a new tab gets the pens'); await line(late, 300); await line(late, 360); assert.equal(await count(late), 2, 'and keeps its ink')
  await late.reload(); await pause(1200); assert.equal(await count(late), 2); assert.equal(await bars(late), 1)
  assert.deepEqual(await errors(), []); await late.close()
})

test('pages that were open keep working without a refresh, and what is written there is saved', async () => {
  await press()
  assert.equal(await info('i.version'), JSON.parse(await readFile(join(TO, 'manifest.json'), 'utf8')).version)
  await video.bringToFront(); await pause(1500)
  // Pens that were out are out again. Versions before 1.2.1 didn't leave a note of it.
  if (LEGACY && !(await drawing(video))) await icon(video)
  assert.equal(await drawing(video), true, 'the pens are still out')
  assert.equal(await bars(video), 1, 'exactly one tray')
  assert.equal(await hosts(video), 5, 'exactly one copy on the page')
  await line(video, 380); await line(video, 440)
  assert.equal(await count(video), 4, 'new ink is saved')
})

test('keys, moving to another address, and closing work in that tab', async () => {
  await video.keyboard.press('Escape'); await pause(300); assert.equal(await drawing(video), false)
  await video.evaluate(() => history.pushState(null, '', '/watch?v=two')); await pause(900)
  await pen(video); await line(video, 320)
  assert.equal(await count(video), 1, 'the next video has its own ink')
  await video.evaluate(() => history.back()); await pause(900); assert.equal(await count(video), 4)
})

test('slides in another site’s frame turn one at a time and keep their own ink', async () => {
  await course.bringToFront(); await pause(2600)
  assert.equal(await bars(course), 1); assert.equal(await hosts(course), 5)
  if (!(await drawing(course))) await pen(course)
  assert.equal(await slideNow(), '2'); await course.keyboard.press('ArrowRight'); await pause(600); assert.equal(await slideNow(), '3', 'one slide, not two')
  await line(course, 420)
  assert.equal(await inCourse(), 3)
  const slides = await (await worker()).evaluate(async () => Object.entries((await chrome.storage.local.get(null)) as Record<string, { items: { slide?: number }[] }>).filter(([k]) => k.startsWith('ink:') && k.includes('course')).flatMap(([, v]) => v.items.map(i => i.slide)))
  assert.deepEqual(slides.sort(), [1, 2, 3])
})

test('nothing is listed on the Errors page', async () => assert.deepEqual(await errors(), []))

test('three updates in a row: the pens stay out and nothing doubles', async () => {
  await clearErrors(); await video.bringToFront(); await pause(400)
  if (!(await drawing(video))) await pen(video)
  await pause(300)
  for (let i = 0; i < 3; i++) await press()
  await video.bringToFront(); await pause(1500)
  assert.equal(await bars(video), 1); assert.equal(await drawing(video), true, 'still in writing mode')
  assert.equal(await video.evaluate(() => document.querySelectorAll('[data-screen-writer]').length), LEGACY ? 10 : 5)
  const was = await count(video); await line(video, 500); assert.equal(await count(video), was + 1)
  await course.bringToFront(); await pause(2600)
  const at = +(await slideNow())
  if (!(await drawing(course))) await pen(course)
  await course.keyboard.press('ArrowRight'); await pause(600); assert.equal(+(await slideNow()), at + 1)
  assert.deepEqual(await errors(), [])
})

test('pens that were put away stay away, and ink is still shown', async () => {
  await icon(video); assert.equal(await bars(video), 0); await press(); await video.bringToFront(); await pause(1500)
  assert.equal(await bars(video), 0); assert.equal(await hosts(video), 5)
})

test('switching the extension off clears the page, and switching it on brings it back', async () => {
  await icon(video); assert.equal(await bars(video), 1); const was = await count(video)
  const set = (on: boolean) => admin.evaluate(`new Promise(r => chrome.management.setEnabled('${id}', ${on}, r))`)
  await admin.bringToFront(); await set(false); await pause(1200); await video.bringToFront(); await pause(1300)
  assert.equal(await bars(video), 0, 'no dead tray')
  await admin.bringToFront(); await set(true); await pause(1200); await video.bringToFront(); await pause(1500)
  await icon(video); assert.equal(await bars(video), 1); await line(video, 560); assert.equal(await count(video), was + 1)
  assert.deepEqual(await errors(), [])
})

test('restarting Chrome keeps the ink and does not bring the pens out', async () => {
  const url = video.url(), was = await count(video); await ctx.close(); await launch()
  const p = await ctx.newPage(); await p.goto(url); await pause(1800)
  assert.equal(await bars(p), 0); assert.equal(await count(p), was); assert.equal(await hosts(p), 5, 'ink is shown')
  assert.deepEqual(await errors(), [])
})
