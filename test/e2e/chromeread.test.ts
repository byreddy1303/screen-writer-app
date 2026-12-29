// Convert in the extension. macreader.mjs stands in for the program on the Mac that does the reading; how it is started,
// asked and listened to is all Chrome's own.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { copyFile, chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Page } from 'playwright'
// @ts-expect-error plain JavaScript, used by the build
import { idOf } from '../../scripts/chrome.mjs'
import { reset, write, type Hand } from '../unit/scribe.ts'
import { OUT, pause, probe, rig, toggle, type Rig } from './helpers.ts'

interface It { id: string; type: string; text?: string; font?: string; face?: string; color: string; size: number }
interface Asked { from: string; pid: number; quiet: boolean; lines: number[] }
let r: Rig, desk: string, hosts: string
const HOST = 'com.kalyan.kalam.reader.json'
/** What the Mac will answer, one thing for each question. */
const says = (...all: unknown[]) => writeFile(join(desk, 'says.json'), JSON.stringify(all))
/** What it has been asked since the last time. */
let seen = 0
const asked = async () => { const f = join(desk, 'asked.jsonl'), all = existsSync(f) ? (await readFile(f, 'utf8')).trim().split('\n').map(l => JSON.parse(l) as Asked) : [], now = all.slice(seen); seen = all.length; return now }
/** A page on a Mac, as far as it can tell. */
async function open(path: string, platform = 'MacIntel') {
  const p = await r.ctx.newPage(), c = await r.ctx.newCDPSession(p)
  await c.send('Emulation.setUserAgentOverride', { userAgent: await p.evaluate(() => navigator.userAgent), platform })
  await p.goto(path.startsWith('chrome') ? path : r.base + path); return p
}
/** The pens stay out from one page to the next. */
const pens = async (p: Page) => { await p.bringToFront(); await pause(900); if (!(await p.getByRole('button', { name: 'Fountain pen' }).count())) await toggle(r, p) }
const hand = async (p: Page, text: string, h: Hand) => { for (const l of write(text, h)) { await p.mouse.move(...l[0]); await p.mouse.down(); for (const q of l.slice(1)) await p.mouse.move(...q); await p.mouse.up() } await pause(150) }
const strokes = (text: string) => write(text, { x: 0, y: 0, tall: 1 }).length
const items = async (p: Page) => { await pause(400); return probe<It[]>(r, p, 'items') }
const words = async (p: Page) => (await items(p)).filter(i => i.type === 'text').map(i => i.text)
const said = (p: Page) => p.locator('.toast.on span').textContent()
/** Press W and wait for what it says when it is done. */
const convert = async (p: Page) => {
  await p.locator('.toast.on').waitFor({ state: 'hidden', timeout: 100 }).catch(() => {}); await p.keyboard.press('w')
  for (let i = 0; i < 80; i++) { await pause(100); const t = (await p.locator('.toast.on span').count()) ? await said(p) : null; if (t && i > 2 && !/^Reading|^Found/.test(t)) return t }
  throw new Error('nothing was said')
}

before(async () => {
  await mkdir(OUT, { recursive: true }); r = await rig()
  desk = join(r.dir, 'reader'); hosts = join(r.dir, 'NativeMessagingHosts'); await mkdir(desk); await mkdir(hosts, { recursive: true })
  await copyFile('test/e2e/macreader.mjs', join(desk, 'reader.mjs')); await chmod(join(desk, 'reader.mjs'), 0o755)
  await writeFile(join(hosts, HOST), JSON.stringify({ name: 'com.kalyan.kalam.reader', description: 'Reads handwriting', path: join(desk, 'reader.mjs'), type: 'stdio', allowed_origins: [`chrome-extension://${idOf(resolve('dist/chrome'))}/`] }))
})
after(() => r.close())

test('W turns writing on a website into words, in Kalam’s own lettering', async () => {
  const p = await open('article.html?n=1'); await pens(p); reset(4)
  const b = (await p.locator('#p2').boundingBox())!
  await hand(p, 'heap sort takes', { x: b.x + 10, y: b.y + 60, tall: 16, messy: 0.7 }); await hand(p, 'the same time', { x: b.x + 14, y: b.y + 120, tall: 16, messy: 0.7 })
  const drawn = await items(p); await says(['Heap sort takes', 'the same time']); assert.match(await convert(p), /^Converted\./)
  const now = await items(p); assert.deepEqual(now.map(i => i.text), ['Heap sort takes', 'the same time']); assert.ok(now.every(i => i.font === 'hand' && i.color === drawn[0].color))
  const [q] = await asked(); assert.deepEqual([q.quiet, q.lines, q.from], [false, [strokes('heap sort takes'), strokes('the same time')], `chrome-extension://${r.id}/`])
  assert.ok(await p.evaluate(() => [...document.fonts].some(f => f.family.includes('sw-kalam') && f.status === 'loaded')), 'the typeface came along')
  await p.screenshot({ path: `${OUT}/converted-on-a-website.png` })
  await p.keyboard.press('ControlOrMeta+z'); assert.equal((await items(p)).length, drawn.length, 'one undo brings the ink back')
  await p.close()
})

test('guesses are weighed as they are in Kalam, and a word put right is known the next time', async () => {
  const p = await open('article.html?n=2'); await pens(p); const b = (await p.locator('#p2').boundingBox())!, line = async (n: number) => { await hand(p, 'a kind of trap', { x: b.x + 10, y: b.y + 60 + n * 90, tall: 16 }) }
  await line(0); await says([{ text: 'a kind of trop', others: ['a kind of trop', 'a kind of trap'], picture: 'a kind of trap' }]); assert.match(await convert(p), /^Converted\./)
  assert.deepEqual(await words(p), ['a kind of trap'])
  // Typed over by hand, it is learnt.
  await line(1); await says(['a kind of zorb']); await convert(p); assert.deepEqual(await words(p), ['a kind of trap', 'a kind of zorb'])
  await p.keyboard.press('s'); await p.mouse.dblclick(b.x + 40, b.y + 145); await pause(300); const box = p.getByRole('textbox', { name: 'Text' }); await box.fill('a kind of zarb'); await box.press('Escape'); await pause(500); await p.keyboard.press('p')
  assert.deepEqual((await r.sw.evaluate(async () => (await chrome.storage.local.get('hand:taught'))['hand:taught'] as { words: unknown })).words, [['zorb', 'zarb', 1]])
  await line(2); await says([{ text: 'a kind of zorb', others: ['a kind of zorb'] }]); await convert(p)
  assert.deepEqual((await words(p)).slice(-1), ['a kind of zarb']); await asked(); await p.close()
})

test('a formula stays ink, and is asked about again without starting anything new', async () => {
  const p = await open('article.html?n=3'); await pens(p); const b = (await p.locator('#p2').boundingBox())!
  await hand(p, 'takes n = 2', { x: b.x + 10, y: b.y + 60, tall: 16, gap: 1.3 }); const drawn = await items(p)
  await says([{ text: 'takes n=2', others: ['t a k e s \\ n \\ = \\ 2'] }], ['takes', 'n', '=', '2'], ['takes'])
  assert.match(await convert(p), /The formula is as you wrote it/); const now = await items(p)
  assert.deepEqual(now.filter(i => i.type === 'text').map(i => i.text), ['takes']); assert.equal(now.filter(i => i.type === 'stroke').length, drawn.length - strokes('takes'))
  const all = await asked(); assert.ok(all.length > 1); assert.equal(new Set(all.map(a => a.pid)).size, 1); await p.close()
})

test('on a test nothing comes to the front, and the page notices nothing', async () => {
  const p = await open('exam.html'); await pens(p); await p.evaluate(() => { const l = (window as unknown as { log: Record<string, unknown> }).log; for (const k of ['blur', 'hidden', 'focusout']) l[k] = 0 })
  await hand(p, 'seven to three', { x: 300, y: 420, tall: 16 }); await says(['seven to three']); assert.match(await convert(p), /looks like a test, so one of the two readers was left out/)
  assert.deepEqual(await words(p), ['seven to three'])
  const [q] = await asked(); assert.equal(q.quiet, true)
  assert.deepEqual(await p.evaluate(() => { const l = (window as unknown as { log: { blur: number; hidden: number } }).log; return [l.blur, l.hidden] }), [0, 0]); await p.close()
})

test('it works in the extension’s own notebooks as well', async () => {
  const p = await open(`chrome-extension://${r.id}/sheet.html?new=ruled`); await pause(2500); const b = (await p.locator('[data-sheet] canvas:visible').first().boundingBox())!
  await p.getByRole('button', { name: 'Fountain pen' }).first().click(); await hand(p, 'page table', { x: b.x + 90, y: b.y + 180, tall: 15 }); await says(['page table']); assert.match(await convert(p), /^Converted\./)
  const [q] = await asked(); assert.equal(q.quiet, false); await p.screenshot({ path: `${OUT}/converted-in-chrome.png` }); await p.close()
})

test('when it can’t be read, the ink stays and it says why', async () => {
  const p = await open('article.html?n=4'); await pens(p); const b = (await p.locator('#p2').boundingBox())!
  await hand(p, 'best case', { x: b.x + 10, y: b.y + 60, tall: 16 }); const drawn = await items(p)
  await says('stop'); assert.match(await convert(p), /stopped before it had an answer/); assert.deepEqual(await items(p), drawn)
  await says({ lines: ['best case'], refused: true }); assert.match(await convert(p), /The better of the two readers didn’t answer, so check the words/); await p.keyboard.press('ControlOrMeta+z'); await pause(200)
  await rename(join(hosts, HOST), join(desk, HOST)); await pause(3300)
  assert.match(await convert(p), /needs Kalam’s reader on this Mac/); assert.deepEqual((await items(p)).map(i => i.id), drawn.map(i => i.id)); await rename(join(desk, HOST), join(hosts, HOST)); await p.close()
})

test('on another computer it isn’t offered', async () => {
  const p = await open('article.html?n=5', 'Win32'); await pens(p); assert.equal(await p.getByRole('button', { name: /neat words/ }).count(), 0); await p.close()
  const q = await open('article.html?n=6'); await pens(q); assert.equal(await q.getByRole('button', { name: /neat words/ }).count(), 1); await q.close()
})
