// What went wrong while real notes were being made, each kept from coming back.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFile } from 'node:fs/promises'
import type { Frame, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { END, pause, stroke, wave } from './helpers.ts'

let a: App, p: Page, f: Frame
const TOPICS = Array.from({ length: 14 }, (_, i) => `Topic ${i + 1}`), INK = '#e0149a'
const got = async (act: () => Promise<unknown>) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), act()]); return readFile((await d.path())!) }
const box = async (s: string) => (await f.locator(s).first().boundingBox())!
/** To a slide, with its notes beside it or without. */
const go = async (k: string, notes = true) => {
  if ((await f.locator('#beside .sheet.noted').count() > 0) !== notes) { await f.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(700) }
  await f.evaluate(k => window.goto(k), k); await pause(450)
}
const cards = () => f.evaluate(() => { const r = window.reader, k = r.desk.target(); return r.doc.boardOf(k).cards.map((c: any) => ({ id: c.id, x: c.x, y: c.y, w: c.w, h: c.h, words: JSON.stringify(c.doc).match(/"text":"[^"]*"/g)?.join(' ') ?? '' })) }) as Promise<{ id: string; x: number; y: number; w: number; h: number; words: string }[]>
const pen = async (on: boolean) => { await f.evaluate(([on, c]) => { const w = window.reader.w as any; if ((w.mode === 'draw') !== on) w.setMode(on ? 'draw' : 'browse'); if (on) { w.setTool('fountain'); w.setColor(c) } }, [on, INK] as const); await pause(200) }
const bring = async (name: string, topics: string[]) => {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: `${name}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await deck(name, topics)) }]); await pause(1500)
  f = await inner(p); await f.evaluate('window.__name = f => f'); await f.waitForSelector('#controls:not([hidden])')
}
/** Every page of a saved PDF, opened again: its size, its words, and where on it (from 0 to 1) there is ink in the colour that was written with. */
async function seen(bytes: Uint8Array) {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: 'Saved.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes) }]); await pause(1500)
  const g = await inner(p); await g.waitForSelector('#controls:not([hidden])')
  const out = await g.evaluate(async ink => {
    const { doc } = window.reader, [r, gr, b] = [1, 3, 5].map(i => parseInt(ink.slice(i, i + 2), 16)), all: { w: number; h: number; n: number; x0: number; y0: number; x1: number; y1: number; words: string }[] = []
    for (const k of doc.order) {
      const q = doc.page(k), c = document.createElement('canvas'), t = c.getContext('2d')!
      c.width = Math.round(q.w); c.height = Math.round(q.h); t.fillStyle = '#fff'; t.fillRect(0, 0, c.width, c.height); await q.paint(t, 1, true)
      const d = t.getImageData(0, 0, c.width, c.height).data, o = { w: q.w, h: q.h, n: 0, x0: 1, y0: 1, x1: 0, y1: 0, words: ((await q.text?.()) ?? '') as string }
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - gr) + Math.abs(d[i + 2] - b) < 90) { const x = (i / 4) % c.width / c.width, y = Math.floor(i / 4 / c.width) / c.height; o.n++; o.x0 = Math.min(o.x0, x); o.x1 = Math.max(o.x1, x); o.y0 = Math.min(o.y0, y); o.y1 = Math.max(o.y1, y) }
      all.push(o)
    }
    return all
  }, INK)
  await p.locator('[role=tab][aria-selected=true] ~ button, .tab.on button').first().click().catch(() => {}); await pause(400)
  return out
}

before(async () => { a = await app({ print: true }); p = a.page; await p.context().addInitScript('window.__name = f => f'); await bring('Counters', TOPICS) })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('every slide carries its own ink, and none is ever blank, however fast they go by', async () => {
  await f.getByRole('button', { name: 'Scroll view' }).click(); await pause(700)
  // One stroke written by hand, and the same on every other slide.
  await go('1', false); await pen(true); const b = await box('.sheet[data-sheet="1"]')
  await stroke(p, wave(b.x + 80, b.y + b.height * 0.7, 200, 14)); await pen(false)
  await f.evaluate(() => { const { doc } = window.reader.w as any, [i] = doc.items as any[]; doc.change([], window.reader.doc.slides().slice(1).map(k => ({ ...i, id: crypto.randomUUID(), anchor: { ...i.anchor, path: `[data-sheet="${k}"]` } }))) })
  // A small picture of each page is made while nothing else is going on.
  await f.waitForFunction(() => window.reader.doc.slides().every(k => (document.querySelector(`[data-sheet="${k}"]`) as HTMLElement).style.getPropertyValue('--far')), undefined, { timeout: 60000 })
  const bad = await f.evaluate(async () => {
    const out: string[] = [], high = document.documentElement.scrollHeight - innerHeight, frame = () => new Promise(r => requestAnimationFrame(r))
    const inked = (s: Element) => [...s.children].some(c => c.getAttribute('data-screen-writer') === 'ink' && [...c.shadowRoot!.querySelectorAll('canvas')].some(k => k.width > 0 && k.getContext('2d')!.getImageData(0, 0, k.width, k.height).data.some((v, i) => i % 4 === 3 && v > 100)))
    for (const y of [0.3, 0.6, 0.9, 0.5, 0.1, 1, 0]) {
      scrollTo(0, high * y); await frame(); await frame()
      for (const s of document.querySelectorAll<HTMLElement>('#stage .sheet[data-sheet]')) {
        const r = s.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) continue
        if (!s.style.getPropertyValue('--far') && !s.querySelector(':scope > canvas')) out.push(`${s.dataset.sheet} is blank at ${y}`)
        if (!inked(s)) out.push(`${s.dataset.sheet} has lost its ink at ${y}`)
      }
      await new Promise(r => setTimeout(r, 120))
    }
    return out
  })
  assert.deepEqual(bad, [])
  assert.equal(await f.evaluate(() => [...document.querySelectorAll('#stage .sheet[data-sheet] > canvas')].length < 14), true, 'pages far away are not all kept in memory')
  await f.getByRole('button', { name: 'Slide view' }).click(); await pause(600)
})

test('X takes a slide out only when it is pressed twice', async () => {
  await go('3', false); const n = () => f.evaluate(() => window.reader.doc.slides().length), was = await n()
  await p.keyboard.press('x'); await pause(400); assert.equal(await n(), was, 'one X does nothing yet'); await p.keyboard.press('x'); await pause(500); assert.equal(await n(), was - 1)
  await p.keyboard.press('ControlOrMeta+z'); await pause(500); assert.equal(await n(), was)
})

test('a press on a white slide and typing goes on, every letter is a letter, and every tool for text is there', async () => {
  await go('3')
  const b = await box('#beside .sheet.noted'); await p.mouse.click(b.x + b.width * 0.55, b.y + b.height * 0.5); await pause(200)
  await p.keyboard.type('Next exam', { delay: 15 }); await pause(900)
  let l = await cards(); assert.deepEqual(l.map(c => c.id), ['text'], 'it is the text of the slide, and no note was made for it'); assert.match(l[0].words, /Next exam/)
  assert.equal(await f.evaluate(() => window.reader.doc.slides().length), 14, 'the x took no slide out')
  // Every tool for text that a note has is there as well.
  for (const t of ['Text style', 'Typeface', 'Smaller', 'Larger', /^Bold/, /^Italic/, /^Underline/, /^Strike/, 'Colours and textures', 'Highlight', 'Bullets', 'Numbered list', 'Checklist', /^To which side/, /^Link/, 'Picture', 'Formula', 'Table', /^Cover/, /^Insert/]) assert.ok(await f.locator('#notebar .write').getByRole('button', { name: t }).count(), `there is ${t}`)
  // Larger, then bold, and the keyboard is back in the text each time.
  await p.keyboard.press('ControlOrMeta+a'); await f.locator('#notebar .write').getByRole('button', { name: 'Larger' }).click(); await p.keyboard.press('ControlOrMeta+b'); await pause(150); await p.keyboard.press(END); await p.keyboard.type(' soon'); await pause(900)
  assert.match(await f.locator('#beside .flow .tiptap').first().innerHTML(), /<strong>[^<]*Next exam|<strong><span[^>]*font-size[^>]*>Next exam|<span[^>]*font-size[^>]*><strong>Next exam/)
  l = await cards(); assert.match(l[0].words, /soon/); await p.keyboard.press('Escape'); await p.keyboard.press('Escape')
})

test('another note slide is there every time, on every slide', async () => {
  for (const k of ['4', '5', '6']) {
    await go(k)
    for (const n of [2, 3]) {
      await f.getByRole('button', { name: 'Another note slide' }).last().click(); await pause(450)
      assert.equal(await f.locator('#beside .sheet.noted').count(), n, `slide ${k} has ${n}`)
      await p.keyboard.press('n'); await p.keyboard.type(`Note ${n} of slide ${k}`); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(150)
    }
  }
  await go('4'); assert.equal(await f.evaluate(() => (window.reader.doc as any).boardsOf('4').flatMap((b: string) => window.reader.doc.boardOf(b).cards).length), 2)
  // The arrows go on to the next slide even if this one has notes.
  await p.keyboard.press('Escape'); await p.keyboard.press('ArrowRight'); await pause(600); assert.equal(await f.evaluate(() => (document.querySelector('#stage .sheet.now') as HTMLElement).dataset.sheet), '5')
})

test('undo on one slide leaves alone what was written since on another', async () => {
  await go('7'); await p.keyboard.press('n'); await p.keyboard.type('Stays here'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(200)
  await p.keyboard.press('n'); await p.keyboard.type('Goes away'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(200)
  await go('8'); await p.keyboard.press('n'); await p.keyboard.type('On the next slide'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(200)
  await go('7'); const list = async () => (await cards()).map(c => c.words).join('|')
  await f.evaluate(() => { const { desk, doc } = window.reader, k = desk.target(), b = doc.boardOf(k); desk.pick(k, [b.cards[1].id]) }); await p.keyboard.press('Backspace'); await pause(300); assert.doesNotMatch(await list(), /Goes away/)
  await p.keyboard.press('ControlOrMeta+z'); await pause(300); assert.match(await list(), /Stays here.*Goes away/)
  await go('8'); assert.match(await list(), /On the next slide/)
})

test('notes keep off the handwriting, and make room for each other', async () => {
  await go('9'); const b = await box('#beside .sheet.noted'); await pen(true)
  for (const y of [0.08, 0.16, 0.24]) await stroke(p, wave(b.x + b.width * 0.06, b.y + b.height * y, b.width * 0.3, 6))
  await pen(false); const over = () => f.evaluate(() => { const { desk, doc, w } = window.reader, k = desk.target(), u = doc.page(k).own.w / 800; return doc.boardOf(k).cards.filter((c: any) => (doc as any).inkFor(w.doc.items, k).some(({ item, tf }: any) => { for (let i = 0; i < item.pts.length; i += 3) { const x = (item.pts[i] * tf.s + tf.dx) / u, y = (item.pts[i + 1] * tf.s + tf.dy) / u; if (x > c.x && x < c.x + c.w && y > c.y && y < c.y + (c.h ?? 40)) return true } return false })).length })
  await p.keyboard.press('n'); await p.keyboard.type('New'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(300); assert.equal(await over(), 0, 'a new note')
  await f.evaluate(async () => { const { desk } = window.reader; await desk.put_([desk.parse('<h2>Pasted</h2>' + '<p>A long answer that takes many lines of its own.</p>'.repeat(9))], desk.target(), { at: { x: 60, y: 60 } }) }); await pause(500); assert.equal(await over(), 0, 'one pasted where there is handwriting')
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape')
  // One that grows pushes what is written under it down.
  await go('10'); const c = await box('#beside .sheet.noted'); await p.keyboard.press('n'); await p.keyboard.type('Grows'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(300)
  await pen(true); await stroke(p, wave(c.x + c.width * 0.06, c.y + c.height * 0.36, c.width * 0.2, 5)); await pen(false)
  const low = () => f.evaluate(() => { const { desk, doc, w } = window.reader, [{ item, tf }] = (doc as any).inkFor(w.doc.items, desk.target()); return item.pts[1] * tf.s + tf.dy }), was = await low()
  await f.locator('#beside .card').first().dblclick(); await p.keyboard.press(END); for (let i = 0; i < 8; i++) { await p.keyboard.press('Enter'); await p.keyboard.type(`line ${i}`); await pause(60) }
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(400); assert.ok(await low() > was + 60, `${was} → ${await low()}`); assert.equal(await over(), 0)
})

test('no stroke is lost while the side folds away and opens again', async () => {
  await go('11', false); await pen(true); const b = await box('.sheet[data-sheet="11"]'), n = () => f.evaluate(() => window.reader.w.doc.items.length), was = await n()
  let made = 0
  for (let i = 0; i < 4; i++) {
    await p.locator('#weave, button[title^="Fold the side"], [title*="side away"]').first().click({ force: true, position: { x: 5, y: 300 } }).catch(() => {})
    for (let k = 0; k < 3; k++) { const s = await box('.sheet[data-sheet="11"]'); await stroke(p, [[s.x + 60 + k * 60, s.y + 60 + i * 40], [s.x + 100 + k * 60, s.y + 80 + i * 40]], 3); made++ }
    await pause(500)
  }
  assert.equal(await n() - was, made); assert.ok(b.width > 0); await pen(false)
})

test('what is written past the edge of a slide, and on a note that is shrunk, is in the PDF whole', async () => {
  await go('12'); await pen(true); const s = await box('.sheet[data-sheet="12"]'), b = await box('#beside .sheet.noted')
  // From the slide to well below it, and along the white slide beside it.
  await stroke(p, [[s.x + s.width * 0.3, s.y + s.height * 0.9], [s.x + s.width * 0.35, s.y + s.height * 1.15], [s.x + s.width * 0.6, s.y + s.height * 1.3]], 14)
  await stroke(p, wave(b.x + b.width * 0.55, b.y + b.height * 0.7, b.width * 0.35, 6)); await pen(false)
  await p.keyboard.press('n'); await p.keyboard.type('First line'); for (const t of ['the second line of it', 'the last line of it']) { await p.keyboard.press('Enter'); await p.keyboard.type(t) }
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(300); await f.evaluate(() => window.reader.desk.shrink(true, undefined, window.reader.desk.target())); await pause(500)
  const tab = await inner(p), all = await seen(await got(() => tab.evaluate(() => (window.reader.w as any).bar.saveAs('inked'))))
  const n = all.findIndex(q => /Topic 12/.test(q.words)), page = all[n], notes = all[n + 1]
  assert.ok(page.h > 540 * 1.25, `the page is as tall as what was written: ${page.h}`); assert.ok(page.y1 > 0.93 && page.n > 200, `${page.y1} ${page.n}`)
  assert.match(notes.words, /First line.*the second line of it.*the last line of it/, 'the shrunk note is there in full'); assert.ok(notes.n > 60 && notes.x0 > 0.5 && notes.x1 < 0.95, `its handwriting is where it was written: ${notes.x0} to ${notes.x1}`)
  f = tab
})

test('in a note the ink is painted from end to end, and opening the side takes none of it away', async () => {
  await p.keyboard.press('ControlOrMeta+n'); await pause(1300); const g = await inner(p); await g.waitForSelector('.tiptap')
  await g.evaluate(() => { const { e } = (window as any).note; e.commands.setContent({ type: 'doc', content: Array.from({ length: 70 }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: `Paragraph ${i + 1}. ${'A flip-flop stores one bit. '.repeat(6)}` }] })) }) }); await pause(500)
  await g.locator('#pen').click(); await pause(600)
  const o = (await p.locator('iframe.on').boundingBox())!
  for (const n of [1, 20, 40, 60]) {
    await g.evaluate(n => { const r = document.querySelectorAll('.tiptap > p')[n].getBoundingClientRect(); scrollBy(0, r.top - innerHeight / 2) }, n); await pause(200)
    const r = await g.evaluate(n => { const r = document.querySelectorAll('.tiptap > p')[n].getBoundingClientRect(); return { x: r.x, y: r.y } }, n)
    await stroke(p, wave(o.x + r.x - 20, o.y + r.y + 20, 180, 6))
  }
  // How much of each stroke is painted, whether it is in view or not.
  const painted = () => g.evaluate(() => { const [l] = [...(window as any).note.w.layers.values()].filter((l: any) => l.items.length) as any[]; return l.items.map((i: any) => { let n = 0; for (const [, s] of l.sheets.ink) { const b = l.box(i), k = s.canvas.width / s.at.w, x = (b.x - l.shift.x - s.at.x) * k, y = (b.y - l.shift.y - s.at.y) * k; if (y + b.h * k < 0 || y > s.canvas.height) continue; const d = s.ctx.getImageData(Math.floor(x) - 2, Math.floor(y) - 2, Math.ceil(b.w * k) + 4, Math.ceil(b.h * k) + 4).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 120) n++ } return n }) }) as Promise<number[]>
  await g.evaluate('scrollTo(0, 0)'); await pause(900); const whole = await painted(); assert.equal(whole.length, 4); assert.ok(whole.every(n => n > 250), `all four, though only one is in view: ${whole}`)
  // The side is folded away now or it isn't: either way it changes, and the ink doesn't.
  for (let i = 0; i < 2; i++) { await p.locator('#weave').click({ force: true, position: { x: 5, y: 300 } }); await pause(900); const now = await painted(); assert.ok(now.every((n, k) => Math.abs(n - whole[k]) < whole[k] * 0.12), `${whole} → ${now}`) }
})

test('long handwriting under a note goes from page to page in its PDF', async () => {
  const g = await inner(p); await g.evaluate(() => { const { e } = (window as any).note; e.commands.setContent('<p>Only this is typed.</p>') }); await pause(500)
  const o = (await p.locator('iframe.on').boundingBox())!, at = await g.evaluate(() => { const r = document.querySelector('.tiptap > p')!.getBoundingClientRect(); return { x: r.x, y: r.bottom } })
  for (let i = 0; i < 9; i++) await stroke(p, wave(o.x + at.x + 10, o.y + at.y + 40 + i * 48, 420, 9))
  await pause(700); const pdf = await got(() => g.evaluate(() => (window as any).note.w.bar.saveAs('inked'))), all = await seen(pdf)
  assert.ok(all.length <= 2, `${all.length} pages`); assert.ok(all.reduce((n, q) => n + q.n, 0) > 900)
})

test('a pen just picked up stays in hand, and saving never touches what is written', async () => {
  const tab = p.locator('[role=tab]', { hasText: 'Counters' }).first(); if (await tab.getAttribute('aria-selected') !== 'true') { await tab.click(); await pause(700) } f = await inner(p)
  await go('4', false); await pen(true)
  // Two tools, one soon after the other: the first is still being saved when the second is taken.
  const held = await f.evaluate(async () => {
    const w = window.reader.w as any, out = new Set<string>(), until = (ms: number) => new Promise(r => setTimeout(r, ms))
    for (const ms of [90, 125, 140, 180]) { w.setTool('text'); await until(ms); w.setTool('fountain'); for (const t0 = performance.now(); performance.now() - t0 < 420;) { out.add(w.prefs.tool); await until(4) } }
    return [...out]
  })
  assert.deepEqual(held, ['fountain'], 'no other tool comes back')
  const b = await box('.sheet[data-sheet="4"]'); await stroke(p, wave(b.x + 60, b.y + 120, 120)); await pause(120)
  const same = await f.evaluate(async () => { const { doc } = window.reader.w as any, was = [...doc.items]; let news = 0; const f = doc.onchange; doc.onchange = (s: unknown) => { news++; f(s) }; await new Promise(r => setTimeout(r, 1200)); doc.onchange = f; return { unsaved: doc.unsaved, news, same: doc.items.every((i: unknown, n: number) => i === was[n]) } })
  assert.deepEqual(same, { unsaved: false, news: 0, same: true }, 'it is saved, and nothing on the page was as much as painted again for that')
})

test('ink at the left edge of a slide, and past it, is seen whole wherever the tray stands', async () => {
  const inked = async (x: number, y: number, w: number, h: number) => p.evaluate(async ([shot, x, y, w, h, ink]) => {
    const i = new Image(); i.src = shot as string; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0)
    const d = c.getImageData(x as number, y as number, w as number, h as number).data, [r, g, b] = [1, 3, 5].map(n => parseInt((ink as string).slice(n, n + 2), 16)); let n = 0
    for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - r) + Math.abs(d[k + 1] - g) + Math.abs(d[k + 2] - b) < 120) n++
    return n
  }, [`data:image/png;base64,${(await p.screenshot({ scale: 'css' })).toString('base64')}`, x, y, w, h, INK] as const)
  let row = 0
  for (const view of ['Scroll view', 'Slide view']) for (const notes of [false, true]) for (const edge of ['bottom', 'left', 'right']) {
    const what = `${view}, ${notes ? 'notes' : 'no notes'}, tray at the ${edge}`, k = String(5 + (row % 2)), v = 0.16 + (row >> 1) * 0.12; row++
    const other = f.getByRole('button', { name: view, exact: true }); if (await other.count()) { await other.click(); await pause(500) }
    await go(k, notes); await pen(true); await f.evaluate(e => { const w = window.reader.w as any; w.setPrefs({ dock: { edge: e, pos: 0.5 } }); w.bar.layout() }, edge); await pause(500)
    const at = await f.evaluate(k => { const r = document.querySelector(`#stage .sheet[data-sheet="${k}"]`)!.getBoundingClientRect(), t = (window.reader.w as any).bar.el.getBoundingClientRect(), s = document.scrollingElement!; return { l: r.x, r: r.right, tl: t.x, tr: t.right, over: s.scrollWidth - s.clientWidth } }, k)
    if (edge !== 'bottom') assert.ok(at.tr <= at.l || at.tl >= at.r, `${what}: it covers none of the slide: ${JSON.stringify(at)}`)
    assert.ok(at.over <= 0, `${what}: nothing to scroll sideways while the slide fits`)
    // One stroke well inside, and straight after it another from outside the slide to inside.
    const b = await box(`#stage .sheet[data-sheet="${k}"]`), y = b.y + b.height * v
    await stroke(p, wave(b.x + 40, y, 60)); await stroke(p, wave(b.x - 14, y + 12, 50)); await pause(300)
    const out = () => inked(b.x - 15, y - 2, 14, 30), inside = () => inked(b.x + 1, y - 10, 30, 40)
    assert.ok(await out() > 12, `${what}: seen outside the slide: ${await out()}`); assert.ok(await inside() > 25, `${what}: and on its edge: ${await inside()}`)
    await pause(700); assert.ok(await out() > 12, `${what}: and still there once it is saved`)
  }
})

test('a stroke over any edge of a note slide stays where the pen was, and the slide grows once for it', async () => {
  const has = await f.evaluate(() => window.reader.doc.slides().filter((k: string) => !window.reader.doc.notesOf(k).some((n: string) => window.reader.doc.boardOf(n).cards.length || (window.reader.doc as any).inkFor(window.reader.w.doc.items, n).length))) as string[]; assert.ok(has.length >= 4, `slides with nothing beside them yet: ${has}`)
  const other = f.getByRole('button', { name: 'Slide view', exact: true }); if (await other.count()) { await other.click(); await pause(500) }
  for (const [i, edge] of (['top', 'left', 'right', 'bottom'] as const).entries()) {
    await go(has[i]); await pen(true); const key = await f.evaluate(() => (window.reader as any).desk.target() as string), size = () => f.evaluate(k => { const p = window.reader.doc.page(k); return [p.w, p.h] }, key), b = await box('#beside .sheet.noted'), [w, h] = await size(), side = edge === 'left' || edge === 'right', sign = edge === 'top' || edge === 'left' ? -1 : 1
    const at = edge === 'top' ? b.y : edge === 'bottom' ? b.y + b.height : edge === 'left' ? b.x : b.x + b.width, mid = side ? b.y + b.height * 0.55 : b.x + b.width * 0.62
    const pts = Array.from({ length: 9 }, (_, n) => (side ? [at + sign * (n * 2 - 8), mid + n * 7] : [mid + n * 7, at + sign * (n * 2 - 8)])) as [number, number][]
    await stroke(p, pts)
    const seen = () => f.evaluate(() => { const w = window.reader.w as any, i = [...w.doc.items].at(-1), o = document.querySelector('#beside')!; void o; for (const l of w.layers.values()) if (l.items.includes(i)) { l.measure(); const q = l.origin(), b = l.box(i); return { x: b.x + q.x + b.w / 2, y: b.y + q.y + b.h / 2 } } return null })
    const off = (await p.locator('iframe.on').boundingBox())!, want = { x: (pts[0][0] + pts[8][0]) / 2 - off.x, y: (pts[0][1] + pts[8][1]) / 2 - off.y }
    for (const wait of [60, 900]) { await pause(wait); const s = (await seen())!; assert.ok(s, `${edge}: there is ink`); assert.ok(Math.abs(s.x - want.x) < 1.5 && Math.abs(s.y - want.y) < 1.5, `${edge}: it is where the pen was: ${JSON.stringify([s, want])}`) }
    const [w2, h2] = await size(); assert.ok(side ? w2 > w + 100 && w2 < w + 260 && h2 === h : h2 > h + 100 && h2 < h + 260 && w2 === w, `${edge}: it has grown there, and once: ${[w, h, w2, h2]}`)
    await p.keyboard.press('ControlOrMeta+z'); await pause(200)
    // A small mark right on the edge, inside it or just outside, is this slide's too, and not that of the PDF slide next to it.
    for (const by of edge === 'bottom' ? [4, -2] : [4, 1, -2]) {
      await f.evaluate(right => document.querySelector('#beside')!.scrollTo({ left: right ? 9e3 : 0, top: 0, behavior: 'instant' }), edge === 'right'); await pause(80)
      const c = await box('#beside .sheet.noted'), e = edge === 'top' ? c.y + by : edge === 'bottom' ? c.y + c.height - by : edge === 'left' ? c.x + by : c.x + c.width - by, m = side ? c.y + c.height * 0.4 : c.x + c.width * 0.5
      await stroke(p, Array.from({ length: 6 }, (_, n) => (side ? [e, m + n * 8] : [m + n * 8, e])) as [number, number][]); await pause(200)
      assert.equal(await f.evaluate(() => [...window.reader.w.doc.items].at(-1)!.anchor?.path), `[data-sheet="${key}"]`, `${edge}, ${by} inside it`); await p.keyboard.press('ControlOrMeta+z'); await pause(120)
    }
  }
})

test('ink all over a PDF slide is painted where the pen was, whatever is opened or shut beside it', async () => {
  // Every stroke is kept as parts of its slide, and looked for in the picture of the window. Those under something else are left out.
  const all: { k: string; u: [number, number][] }[] = [], at = async () => (await p.locator('iframe.on').boundingBox())!
  const slides = () => f.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('#stage .sheet[data-sheet]')].filter(s => s.offsetWidth).map(s => [s.dataset.sheet!, s.getBoundingClientRect()] as const).filter(([, r]) => r.bottom > 0 && r.top < innerHeight).map(([k, r]) => [k, [r.x, r.y, r.width, r.height]]))) as Promise<Record<string, number[]>>
  const clear = (sets: [number, number][][]) => f.evaluate(sets => sets.map(pts => pts.every(([x, y]) => {
    if (x < 3 || y < 58 || x > document.documentElement.clientWidth - 3 || y > innerHeight - 3) return false
    const top = document.elementsFromPoint(x, y).find(q => q.closest('body > :not(div:not([id]))') || /^(BODY|HTML)$/.test(q.tagName)), t = (window.reader.w as any).bar.el.getBoundingClientRect()
    return !!top && (/^(BODY|HTML)$/.test(top.tagName) || !!top.closest('#stage')) && !(x > t.x - 8 && x < t.right + 8 && y > t.y - 8 && y < t.bottom + 8)
  })), sets)
  const whole = async (when: string): Promise<number> => {
    for (let tries = 0; ; tries++) {
      const o = await at(), now = await slides(), sets = all.map(d => { const q = now[d.k]; return q ? d.u.map(([x, y]) => [q[0] + x * q[2], q[1] + y * q[3]] as [number, number]) : [] }), ok = await clear(sets), use = sets.flatMap((s, i) => (s.length && ok[i] ? [{ i, s: s.map(([x, y]) => [x + o.x, y + o.y]) }] : []))
      const share = await f.evaluate(async ([shot, use, ink]) => {
        const i = new Image(); i.src = shot; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0); const d = c.getImageData(0, 0, i.width, i.height).data, [r, g, b] = [1, 3, 5].map(n => parseInt(ink.slice(n, n + 2), 16))
        const hit = (x: number, y: number) => { for (let a = -2; a <= 2; a++) for (let e = -2; e <= 2; e++) { const k = ((y + e) * i.width + x + a) * 4; if (Math.abs(d[k] - r) + Math.abs(d[k + 1] - g) + Math.abs(d[k + 2] - b) < 150) return true } return false }
        return use.map(u => u.s.filter(([x, y]) => hit(Math.round(x), Math.round(y))).length / u.s.length)
      }, [`data:image/png;base64,${(await p.screenshot({ scale: 'css' })).toString('base64')}`, use, INK] as const)
      // While something is still sliding open, the picture and the places were not taken at one time.
      if (tries < 12 && JSON.stringify([await at(), await slides()]) !== JSON.stringify([o, now])) { await pause(80); continue }
      const lost = use.flatMap((u, n) => (share[n] < 0.85 ? [`${Math.round(all[u.i].u[0][0] * 100)} % across slide ${all[u.i].k}: ${Math.round(share[n] * 100)} % seen`] : []))
      if (lost.length) await p.screenshot({ path: 'test/output/ink-lost.png' })
      assert.deepEqual(lost, [], when); return use.length
    }
  }
  const write = async (when: string) => {
    await pen(true); const o = await at(), now = await slides()
    for (const [k, r] of Object.entries(now)) for (const [n, a] of [-0.012, 0.004, 0.1, 0.6].entries()) {
      if (Math.min(r[1] + r[3], o.height) - Math.max(r[1], 62) < 120) continue
      const y = Math.max(r[1], 62) + 16 + ((all.length * 37 + n * 23) % Math.max(20, Math.min(r[1] + r[3], o.height) - Math.max(r[1], 62) - 30)), pts = Array.from({ length: 8 }, (_, t) => [r[0] + a * r[2] + t * 3, y + Math.sin(t) * 6] as [number, number])
      if (!(await clear([pts]))[0]) continue
      await stroke(p, pts.map(([x, y]) => [x + o.x, y + o.y])); all.push({ k, u: pts.map(([x, y]) => [(x - r[0]) / r[2], (y - r[1]) / r[3]]) })
    }
    await whole(`${when}, just written`)
  }
  const press = (name: string) => f.getByRole('button', { name, exact: true }).click(), zoom = (id: string, n: number) => f.evaluate(([id, n]) => { for (let i = 0; i < n; i++) document.querySelector<HTMLElement>(`#${id}`)!.click() }, [id, n] as const), side = async () => { await p.locator('#fold').click(); await pause(700) } // Drawn like a curtain, over a page that has its new width already.
  let looked = 0
  for (const view of ['Scroll view', 'Slide view']) {
    const other = f.getByRole('button', { name: view, exact: true }); if (await other.count()) { await other.click(); await pause(500) }
    await go('9', false); await write(view)
    for (const [what, act] of [['Notes open', () => press('Notes')], ['the side folded', side], ['larger', () => zoom('in', 3)], ['sideways', async () => { const o = await at(); await p.mouse.move(o.x + 300, o.y + 300); await p.mouse.wheel(150, 0) }], ['Pages open', () => press('Pages')], ['Pages shut', () => press('Pages')], ['Notes shut', () => press('Notes')], ['the side open', side], ['smaller', () => zoom('out', 3)]] as [string, () => Promise<unknown>][]) {
      await act(); await pause(60); await whole(`${view}: ${what}, at once`); await pause(700); await write(`${view}: ${what}`); await pause(500); looked += await whole(`${view}: ${what}, later`)
    }
  }
  await pen(false); assert.ok(looked > 150, `there was something to look at: ${looked}`)
})

test('the slide being read keeps its place while things beside it open and shut', async () => {
  const other = f.getByRole('button', { name: 'Scroll view', exact: true }); if (await other.count()) { await other.click(); await pause(500) }
  await go('7', false)
  const top = () => f.evaluate(() => Math.round(document.querySelector('#stage .sheet[data-sheet="7"]')!.getBoundingClientRect().top)), press = (name: string) => f.getByRole('button', { name, exact: true }).click()
  const at = await top(); assert.ok(at > 50 && at < 90, `it begins under the bar: ${at}`)
  for (const [what, act] of [['Notes open', () => press('Notes')], ['the side folded', () => p.locator('#fold').click()], ['the side open', () => p.locator('#fold').click()], ['Pages open', () => press('Pages')], ['Pages shut', () => press('Pages')], ['Notes shut', () => press('Notes')], ['the side folded again', () => p.locator('#fold').click()], ['and open', () => p.locator('#fold').click()]] as const) {
    await act(); await pause(800); assert.ok(Math.abs((await top()) - at) <= 1, `${what}: ${await top()}, not ${at}`)
  }
  // Made larger, and scrolled to the middle of it: what is there stays there.
  await f.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector<HTMLElement>('#in')!.click(); scrollBy({ top: 140, behavior: 'instant' }) }); await pause(500)
  const in7 = await top(); assert.ok(in7 < 0)
  for (const [what, act] of [['Notes open', () => press('Notes')], ['Notes shut', () => press('Notes')], ['the side folded', () => p.locator('#fold').click()], ['and open', () => p.locator('#fold').click()]] as const) { await act(); await pause(800); assert.ok(Math.abs((await top()) - in7) <= 1, `larger, ${what}: ${await top()}, not ${in7}`) }
  await f.evaluate(() => document.querySelector<HTMLElement>('#zoom')!.click()); await f.getByRole('button', { name: 'Slide view', exact: true }).click(); await pause(500)
})
