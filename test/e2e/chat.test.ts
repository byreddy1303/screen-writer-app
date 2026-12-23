import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Page } from 'playwright'
import { writeFile } from 'node:fs/promises'
import { film, follow, mark as square, red, spot, type Step } from './camera.ts'
import { OUT, pause, pixels, probe, rig, saved, stroke, toggle, type Rig } from './helpers.ts'

// Ink on a chat, while the chat changes. Judged by what the browser shows in
// each frame: the ink has to be exactly as far from its words as when it was
// written, and never be seen without them.
let r: Rig, page: Page
/** At double sharpness (DPR=2) this films far fewer frames a second, so everything is given more time. */
const DPR = +(process.env.DPR ?? 1), SLOW = DPR ** 2, TOP = 53, FOOT = 690
before(async () => { r = await rig({ width: 1200, height: 760, dpr: DPR, sharp: true, routes: p => (/^\/(?:new$|c\/)/.test(p) ? { file: 'chat.html' } : undefined) }) })
after(() => r.close())

const ring = (x: number, y: number, a = 24, b = 14): [number, number][] => Array.from({ length: 27 }, (_, i) => [x + Math.cos(i / 4) * a, y + Math.sin(i / 4) * b])
const box = () => page.locator('#scroll')
const scroll = async (to: number) => { await box().evaluate((e, y) => { e.scrollTop = y }, to); await pause(350) }
const by = async (d: number) => { await box().evaluate((e, y) => { e.scrollTop += y }, d); await pause(200) }
/** Bring message `n` to a height in the window, scrolling the way a person would, so that it is loaded on the way. */
async function bring(n: number, y = 300) {
  for (let i = 0; i < 60; i++) {
    const at = await page.evaluate(n => { const e = document.querySelector(`[data-mark="${n}"]`), all = [...document.querySelectorAll('[data-mark]')].map(m => +m.getAttribute('data-mark')!); return { y: e?.getBoundingClientRect().y ?? null, near: all.length ? Math.sign(n - all[0]) : -1 } }, n)
    if (at.y !== null && Math.abs(at.y - y) < 4) return
    await box().evaluate((e, d) => { e.scrollTop += d }, at.y === null ? at.near * 300 : at.y - y); await pause(60)
  }
  assert.fail(`message ${n} could not be brought into view`)
}
let chats = 0
/** A new chat each time, at an address of its own: ink is kept by address. */
async function open(query: string, at = 'chat.html') {
  if (page) await page.close()
  page = await r.ctx.newPage(); page.on('pageerror', e => assert.fail(e.message))
  await page.goto(`${r.base}${at}?${query}&chat=${++chats}`); await pause(500)
}
/** The page gives itself another address, as sites do that never load a new page. */
const move = (to: string, how: 'pushState' | 'replaceState' = 'pushState') => page.evaluate(([to, how]) => history[how as 'pushState'](null, '', to + location.search), [to, how])
/** Under which addresses this chat's ink is filed, and how much of it. */
const filed = () => r.sw.evaluate(async n => Object.entries(await chrome.storage.local.get(null) as Record<string, { count: number }>).filter(([k]) => k.startsWith('meta:') && k.endsWith(`chat=${n}`)).map(([k, m]) => `${new URL(k.slice(5)).pathname} ${m.count}`).sort(), chats)
const pens = async (on: boolean) => {
  const red = page.getByRole('button', { name: /^Colour 3/ }).first()
  if ((await red.isVisible()) !== on) await toggle(r, page)
  if (on) await red.click()
}
/** The pens' own colours, so that ink on different messages can be told apart. */
const INKS = { 3: red, 2: (r: number, g: number, b: number) => r < 80 && g < 95 && b > 110 && b < 190, 5: (r: number, g: number, b: number) => r > 200 && g > 90 && g < 160 && b < 90 }
/** Draw a ring round the green square of message `n`, or round the words to the right of it. */
async function mark(n: number, ink: keyof typeof INKS = 3, right = 0) {
  await page.getByRole('button', { name: new RegExp(`^Colour ${ink}`) }).first().click()
  const m = (await page.locator(`[data-mark="${n}"]`).boundingBox())!
  assert.ok(m, `message ${n} is on show`)
  await stroke(page, ring(m.x + 6 + right, m.y + 6), 2); await pause(200)
}
const send = (o: object = {}) => page.evaluate(o => (window as unknown as { send(q?: string, o?: object): Promise<boolean> }).send(undefined, o), o)

/** What a film shows of the ink on message `n`. Only frames in which all of both is in view can be measured. */
function judge(steps: Step[], n: number, least: number) {
  const all = steps.filter(s => s.text && s.ink), whole = Math.max(...all.map(s => s.ink!.h))
  const clear = all.filter(s => s.ink!.h >= whole - 1 && s.ink!.y > (TOP + 1) * DPR && s.ink!.y + s.ink!.h < FOOT * DPR)
  assert.ok(clear.length >= least, `message ${n} could be measured in ${clear.length} frames of ${steps.length}`)
  // The square is 24 points wide; where the ring crosses it, its corner can't be seen.
  const mid = clear.map(s => s.dy).sort((a, b) => a - b)[clear.length >> 1], off = clear.filter(s => Math.abs(s.dy - mid) > 0 || Math.abs(s.dx - clear[0].dx) > 0)
  assert.equal(off.length, 0, `ink left its words in ${off.length} of ${clear.length} frames: ${off.slice(0, 6).map(s => `at ${Math.round(s.at)} ms by ${s.dy - mid}`).join(', ')}`)
  const stray = steps.filter(s => s.ink && !s.text && s.ink.y > (TOP + 1) * DPR && s.ink.y + s.ink.h < FOOT * DPR)
  assert.equal(stray.length, 0, `ink was seen without its words in ${stray.length} frames`)
  return { clear: clear.length, went: Math.max(...clear.map(s => s.text!.y)) - Math.min(...clear.map(s => s.text!.y)) }
}

const HOW = { timer: ['as it arrives', {}], burst: ['faster than the screen can show, several times to a frame', { by: 'timer', pace: 2, pieces: 1 }], frame: ['frame by frame', { by: 'frame' }], late: ['after layout', { by: 'late' }] } as const
for (const [how, o] of Object.values(HOW)) test(`hung from the bottom, an answer written ${how}: ink on the message before climbs with it`, async () => {
  await open('layout=reverse'); await pens(true); await mark(14); await pens(false)
  const { went } = judge(follow(await film(page, () => send({ ...o, pace: ('pace' in o ? o.pace : 24) * SLOW })), 14), 14, 5)
  assert.ok(went > 60, `the words did move, by ${went}`)
})

test('scrolled up to read, while the answer is still being written below', async () => {
  await open('layout=reverse'); await pens(true); await bring(12, 560); await mark(12); await pens(false)
  const { went } = judge(follow(await film(page, () => send({ pace: 30 })), 12), 12, 12)
  assert.ok(went > 300, `the words went ${went}`)
})

test('messages far from view are taken out of the page, and come back with their ink', async () => {
  await open('layout=reverse'); await pens(true)
  const with_ = [[14, 3], [12, 2], [9, 5]] as const
  for (const [n, ink] of with_) { await bring(n); await mark(n, ink) }
  await pens(false)
  await scroll(0); await send({ pace: 4, pieces: 12 })
  assert.equal(await page.locator('[data-mark="9"]').count(), 0, 'message 9 is not in the page now')
  for (const [n, ink] of [with_[2], with_[1], with_[0], with_[2]]) {
    // Filmed on the way, so that ink which came a moment after its message, or over another one, would show.
    const frames = await film(page, () => bring(n, 320), 150 * SLOW)
    judge(follow(frames, n, INKS[ink]), n, 1)
    const [s] = follow([{ png: await page.screenshot(), at: 0 }], n, INKS[ink])
    assert.ok(s.text && s.ink, `ink on message ${n} is there with it`)
    assert.ok(Math.abs(s.dy + 10 * DPR) <= DPR && Math.abs(s.dx + 20 * DPR) <= 2 * DPR, `and round its word: ${s.dx}, ${s.dy}`)
  }
})

test('ink on a message that isn’t loaded never shows on another with the same words', async () => {
  // Messages 14, 9 and 4 say just the same, apart from their headings.
  await open('layout=reverse'); await pens(true); await bring(14); await mark(14); await pens(false)
  const steps = follow(await film(page, async () => { for (const n of [9, 4, 9]) await bring(n, 300) }, 200), 14)
  const stray = steps.filter(s => s.ink && !s.text && s.ink.y > (TOP + 1) * DPR && s.ink.y + s.ink.h < FOOT * DPR)
  assert.equal(stray.length, 0, `seen without its own message in ${stray.length} of ${steps.length} frames`)
  await bring(14); assert.ok(follow([{ png: await page.screenshot(), at: 0 }], 14)[0].ink, 'and it is back with its own')
})

test('written while an answer arrives: the page holds still under the pen, and what is written stays', async () => {
  await open('layout=reverse'); await pens(true)
  const going = send({ pace: 40, pieces: 2 })
  await pause(500)
  await box().evaluate(e => { e.scrollTop = -500 }); await pause(150)
  await mark(14)
  // The pen has the page in its hold now, so the word is still where it is found.
  const p = (await page.locator('[data-mark="14"]').boundingBox())!, t0 = await page.locator('#scroll').evaluate(e => e.scrollHeight)
  await stroke(page, ring(p.x + 6, p.y + 6, 34, 20), 3)
  const where = async () => { const all = await probe<{ x: number; y: number; w: number; h: number }[]>(r, page, 'boxes'), t = (await page.locator('[data-mark="14"]').boundingBox())!; return all.map(i => [Math.round((i.x + i.w / 2 - t.x - 6) * 10) / 10, Math.round((i.y + i.h / 2 - t.y - 6) * 10) / 10]) }
  const was = await where()
  assert.ok(await page.locator('#scroll').evaluate(e => e.scrollHeight) > t0 + 20, 'lines did arrive while the pen was down')
  assert.equal(was.length, 2)
  assert.ok(Math.abs(was[1][0]) < 2.5 && Math.abs(was[1][1]) < 2.5, `the ring drawn while lines arrived is whole and round its word: ${was[1]}`)
  assert.equal(Math.round((await probe<{ h: number }[]>(r, page, 'boxes'))[1].h), 50, 'not pulled out of shape')
  await going; await pause(300)
  const now = await where()
  assert.ok(now.every((q, i) => Math.abs(q[0] - was[i][0]) < 0.5 && Math.abs(q[1] - was[i][1]) < 0.5), `both are where they were when the answer is finished: ${now} and ${was}`)
})

test('ink on the answer itself, from when it was still being written until it is set for good', async () => {
  for (const layout of ['reverse', 'shells']) {
    await open(`layout=${layout}`); await pens(true)
    const going = send({ pace: 34, pieces: 2 })
    await pause(900)
    // The answer is set anew with every few letters, so it is measured from within the page.
    const last = () => page.evaluate(() => { const b = [...document.querySelectorAll('.turn')].at(-1)!.querySelector('.answer p')!.getBoundingClientRect(); return { x: b.x, y: b.y } }), b = await last()
    await stroke(page, [[b.x + 4, b.y + 26], [b.x + 60, b.y + 26], [b.x + 120, b.y + 26]], 3); await pens(false)
    assert.equal((await probe<unknown[]>(r, page, 'items')).length, 1)
    await going; await pause(200)
    const where = async () => { const [i] = await probe<{ x: number; y: number; h: number }[]>(r, page, 'boxes'), t = await last(); return [Math.round(i.x - t.x), Math.round(i.y + i.h / 2 - t.y)] }, now = await where()
    assert.ok(Math.abs(now[0]) < 12 && Math.abs(now[1] - 26) < 3, `${layout}: the answer was built again under another name, and the ink is still under the same words: ${now}`)
    await pause(1300)
    const [i] = await probe<{ anchor: { names: string[] } }[]>(r, page, 'items')
    assert.ok(i.anchor.names.some(n => n.includes('7f3a0015') || n.includes('\\37 f3a0015')), `it has learnt the lasting name: ${i.anchor.names[0]}`)
  }
})

for (const layout of ['shells', 'plain']) test(`${layout === 'shells' ? 'with empty shells for old messages' : 'with every message in the page'}: ink holds while an answer is written and the page scrolls itself`, async () => {
  await open(`layout=${layout}`); await pens(true); await bring(13, 420); await mark(13); await pens(false)
  judge(follow(await film(page, async () => { const going = send({ pin: false }); await pause(300); await bring(13, 380); for (let i = 0; i < 30; i++) { await by(i % 2 ? 9 : -9); await pause(10) } await going }), 13), 13, 40)
})

test('the box for the next question grows line by line, and the ink above it holds still on its words', async () => {
  await open('layout=reverse'); await pens(true); await mark(14); await pens(false)
  judge(follow(await film(page, async () => { for (const n of [1, 2, 3, 4, 5, 6, 3, 1]) { await page.evaluate(n => (window as unknown as { typed(n: number): void }).typed(n), n); await pause(90) } }), 14), 14, 8)
})

test('moved twice between two frames, and nothing has changed its size', async () => {
  await open('layout=plain'); await pens(true); await bring(11, 380); await mark(11); await pens(false)
  const { went } = judge(follow(await film(page, () => page.evaluate(async () => {
    const list = document.getElementById('list')!
    list.style.position = 'relative'
    for (let i = 1; i < 34; i++) for (const part of [2, 0]) { if (part) await new Promise(r => requestAnimationFrame(r)); await new Promise(r => setTimeout(r, 0)); list.style.top = `${i * 5 - part}px` }
  })), 11), 11, 15)
  assert.ok(went > 90, `the words went ${went}`)
})

test('a new chat is given its own address while its answer is being written, and the ink goes along', async () => {
  await open('layout=reverse&turns=2', 'new'); await pens(true); await bring(2, 520); await mark(2); await pens(false)
  assert.deepEqual(await filed(), ['/new 1'])
  const steps = follow(await film(page, async () => {
    const done = send({ pace: 60, pieces: 1, parts: 1 })
    await pause(300); await move('/c/WEB:41'); await pause(700); await move('/c/9d1e', 'replaceState')
    await done; await pause(2500)
  }), 2)
  judge(steps, 2, 12)
  assert.equal(steps.filter(s => s.text && !s.ink).length, 0, 'the ink was never out of sight')
  await box().evaluate(e => { e.scrollTop = -1e6 }); await pause(300)
  assert.ok((await probe<{ y: number }[]>(r, page, 'boxes')).length === 1, 'the ink is still there')
  assert.deepEqual(await filed(), ['/c/9d1e 1'], 'it is filed under the chat’s own address, and only there')
  // Undo still knows it, and so does the page when it is opened again.
  await page.reload(); await pause(1500); await box().evaluate(e => { e.scrollTop = -1e6 }); await pause(500)
  const m = (await page.locator('[data-mark="2"]').boundingBox())!, [b] = await probe<{ x: number; y: number; w: number; h: number }[]>(r, page, 'boxes')
  assert.ok(b && Math.abs(b.x + b.w / 2 - m.x - 6) < 3 && Math.abs(b.y + b.h / 2 - m.y - 6) < 3, 'on its words again')
})

test('another chat is opened from there: the ink stays behind', async () => {
  await open('layout=reverse&turns=3', 'new'); await pens(true); await mark(3); await pens(false)
  await move('/c/5a77'); await pause(200); await page.evaluate(() => (window as unknown as { another(): void }).another()); await pause(1200)
  assert.equal((await probe<unknown[]>(r, page, 'boxes')).length, 0, 'none of it on the other chat')
  assert.deepEqual(await filed(), ['/new 1'])
})

test('everything on show is built again from scratch', async () => {
  for (const layout of ['reverse', 'shells', 'plain']) {
    await open(`layout=${layout}`); await pens(true); await bring(13, 330); await mark(13); await pens(false)
    judge(follow(await film(page, async () => { for (let i = 0; i < 6; i++) { await page.evaluate(() => (window as unknown as { again(): void }).again()); await pause(70) } }), 13), 13, 1)
    const [s] = follow([{ png: await page.screenshot(), at: 0 }], 13)
    assert.ok(s.ink && s.text, `${layout}: the ink is still there`)
  }
})

test('after a reload, ink is on its message again as soon as that is loaded', async () => {
  for (const layout of ['reverse', 'shells']) {
    await open(`layout=${layout}`); await pens(true)
    for (const [n, ink] of [[14, 3], [10, 5]] as const) { await bring(n); await mark(n, ink) }
    await pens(false); await pause(600)
    await page.reload(); await pause(900)
    // What is written on message 10 must not hang over whatever is on show now.
    const here = follow([{ png: await page.screenshot(), at: 0 }], 10, INKS[5])[0]
    if (here.ink) assert.ok(here.text, `${layout}: only the ink of the message on show`)
    for (const [n, ink] of [[10, 5], [14, 3]] as const) { judge(follow(await film(page, () => bring(n, 320), 200), n, INKS[ink]), n, 1); assert.ok(follow([{ png: await page.screenshot(), at: 0 }], n, INKS[ink])[0].ink, `${layout}: ink on ${n}`) }
  }
})

test('ink written while scrolled up shows, in a chat hung from the bottom', async () => {
  await open('layout=reverse&turns=30'); await pens(true); await bring(6); await mark(6); await pens(false)
  const s = follow([{ png: await page.screenshot(), at: 0 }], 6)[0]
  assert.ok(s.ink && s.text, 'it shows')
  judge(follow(await film(page, async () => { for (let i = 0; i < 24; i++) { await page.mouse.move(700, 400); await page.mouse.wheel(0, i < 12 ? -9 : 9); await pause(16) } }), 6), 6, 15)
})

test('a page kept busy: the wheel still moves ink and words as one', async () => {
  for (const layout of ['reverse', 'plain']) {
    await open(`layout=${layout}`); await pens(true); await bring(11, 380); await mark(11); await pens(false); await page.mouse.move(700, 400)
    judge(follow(await film(page, async () => {
      const busy = page.evaluate(async () => { const t = performance.now(); while (performance.now() - t < 1200) { const s = performance.now(); while (performance.now() - s < 70); await new Promise(r => setTimeout(r, 5)) } })
      for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, i < 20 ? -8 : 8); await pause(18) }
      await busy
    }), 11), 11, 15)
  }
})

test('ink from before 2.4.1, which knows only how its paragraph began, finds its message', async () => {
  for (const layout of ['reverse', 'shells']) {
    await open(`layout=${layout}`); await pens(true)
    for (const [n, ink] of [[13, 3], [11, 5]] as const) { await bring(n); await mark(n, ink, 70) }
    await pens(false); await pause(700)
    // As versions up to 2.4.0 saved it: where it was in the page, and how its element began. Kept by address, in the extension's own store.
    const left = await r.sw.evaluate(async () => {
      const all = await chrome.storage.local.get(null); let n = 0
      for (const [k, v] of Object.entries(all)) { const items = (v as { items?: { anchor?: Record<string, unknown> }[] })?.items; if (!Array.isArray(items)) continue; for (const i of items) if (i.anchor?.names) { delete i.anchor.names; delete i.anchor.near; n++ } await chrome.storage.local.set({ [k]: v }) }
      return n
    })
    assert.ok(left >= 2, `two strokes had their names taken away: ${left}`)
    await page.reload(); await pause(900)
    for (const [n, ink] of [[13, 3], [11, 5]] as const) {
      await bring(n, 320); await pause(300)
      const [s] = follow([{ png: await page.screenshot(), at: 0 }], n, INKS[ink])
      assert.ok(s.text && s.ink && Math.abs(s.dy + 10 * DPR) <= DPR && Math.abs(s.dx - 50 * DPR) <= 2 * DPR, `${layout}: ink on ${n} is round its word: ${JSON.stringify(s)}`)
    }
  }
})

test('a picture of the whole chat: every message once, in order, with its ink', async () => {
  for (const layout of ['reverse', 'shells']) {
    await open(`layout=${layout}&turns=7`); await pens(true)
    for (const [n, ink] of [[7, 3], [2, 5]] as const) { await bring(n); await mark(n, ink) }
    await page.getByRole('button', { name: 'Save a copy' }).click(); await page.getByRole('button', { name: /Picture of the whole page/ }).click()
    const png = await saved(r, '.png'), p = pixels(png); await writeFile(`${OUT}/chat-${layout}.png`, png)
    const at = Array.from({ length: 7 }, (_, i) => spot(p, square(i + 1)))
    assert.ok(at.every(s => s && s.h >= 9 * DPR && s.h <= 13 * DPR), `${layout}: each message is there once: ${at.map(s => s && `${s.y}+${s.h}`)}`)
    assert.ok(at.every((s, i) => !i || s!.y > at[i - 1]!.y + 200 * DPR), `${layout}: one below the other`)
    for (const [n, ink] of [[7, 3], [2, 5]] as const) { const i = spot(p, INKS[ink])!, t = at[n - 1]!; assert.ok(i && Math.abs(i.y + i.h / 2 - t.y - t.h / 2) < 9 * DPR && Math.abs(i.x + i.w / 2 - t.x - t.w / 2) < 9 * DPR, `${layout}: ink on ${n} is on its word: ${JSON.stringify([i, t])}`) }
    await pens(false)
  }
})

test('the report for a page where ink won’t stay says how it is built, and none of its words', async () => {
  await open('layout=reverse'); await pens(true); await mark(14)
  await r.ctx.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: 'More' }).click(); await page.getByRole('button', { name: /Ink not staying put/ }).click(); await pause(400)
  const text = await page.evaluate(() => navigator.clipboard.readText()), said = JSON.parse(text) as { layers: { how: string; held: string[]; found: number; box: { flexDirection: string } }[] }
  assert.equal(said.layers[0].how, 'in'); assert.equal(said.layers[0].box.flexDirection, 'column-reverse'); assert.equal(said.layers[0].found, 1); assert.deepEqual(said.layers[0].held, ['ink flows'])
  assert.doesNotMatch(text, /latch|Question|clock|Part 14|127\.0\.0\.1|7f3a/, 'no words, no address, no names of messages')
})
