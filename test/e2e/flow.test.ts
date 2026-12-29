import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { Frame, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { END, HOME, LAST, OUT, pause, stroke } from './helpers.ts'

// What is typed and pasted straight on a white note slide, as in any note.
let a: App, p: Page, f: Frame, answer: string
before(async () => {
  await mkdir(OUT, { recursive: true }); a = await app({ print: true, width: 1280, height: 803, dpr: 2 }); p = a.page; answer = await readFile('test/fixtures/answer.md', 'utf8')
  await p.context().addInitScript('window.__name = f => f')
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: 'Rice.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Theory of Computation', ['Rice', 'Post', 'Turing', 'Kleene'])) }]); await pause(1500)
  await open(); await f.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(900)
})
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })
const open = async () => { f = await inner(p); await f.evaluate('window.__name = f => f'); await f.waitForSelector('#controls:not([hidden])'); await pause(500) }

interface Now { key: string; text: string; y: number; h: number; deep: number; nodes: { id: string; x: number; y: number; h: number; t: string; size?: number }[]; ink: { id: string; x: number; y: number }[]; on: string | null; focus: boolean; more: unknown }
const now = (): Promise<Now> => f.evaluate(() => {
  const r = (window as any).reader, k = r.desk.target(), b = r.doc.boardOf(k), words = (d: any): string => (d ? (d.text ?? '') + (d.content ?? []).map(words).join(d.type === 'doc' ? '\n' : '') : ''), t = b.cards.find((c: any) => c.id === 'text'), pg = r.doc.page(k), u = pg.own.w / 800, s = pg.shift ?? { x: 0, y: 0 }
  return {
    key: k, text: words(t?.doc), y: t?.y ?? 0, h: t?.h ?? 0, deep: pg.h / u, more: b.more, nodes: b.cards.filter((c: any) => c.id !== 'text').map((c: any) => ({ id: c.id, x: c.x, y: c.y, h: c.h, t: words(c.doc), size: c.size })),
    ink: r.doc.inkFor(r.w.doc.items, k).map(({ item: i, tf }: any) => ({ id: i.id, x: (i.pts[0] * tf.s + tf.dx - s.x) / u, y: (i.pts[1] * tf.s + tf.dy - s.y) / u })), on: r.desk.editing?.id ?? null, focus: !!document.activeElement?.closest('.flow'),
  }
})
/** A place on the board, in the window. */
const at = async (x: number, y: number) => { const [l, t] = await f.evaluate(([x, y]) => { const d = (window as any).reader.desk, q = d.slides.get(d.target()).inWindow({ x, y, w: 1, h: 1 }); return [q.left, q.top] }, [x, y]), o = (await p.locator('iframe.on').boundingBox())!; return [o.x + l, o.y + t] as const }
const press = async (x: number, y: number, clickCount = 1) => { const [l, t] = await at(x, y); await p.mouse.click(l, t, { clickCount }); await pause(250) }
const pen = async (...pts: [number, number][]) => { await f.evaluate(`reader.w.setMode('draw'); reader.w.setTool('fountain')`); await pause(200); const l: number[][] = []; for (const q of pts) l.push([...(await at(...q))]); await stroke(p, l as [number, number][]); await pause(250); await f.evaluate(`reader.w.setMode('browse')`); await pause(200) }
const word = async (t: string) => { const q = await f.evaluate(t => { const d = (window as any).reader.desk, s = d.slides.get(d.target()), w = document.createTreeWalker(s.el.querySelector('.flow .tiptap'), 4); for (let q; (q = w.nextNode()); ) { const i = (q as Text).data.indexOf(t); if (i >= 0) { const r = document.createRange(); r.setStart(q, i); r.setEnd(q, i + t.length); const b = r.getBoundingClientRect(), a = s.at({ clientX: b.left, clientY: b.top }), z = s.at({ clientX: b.right, clientY: b.bottom }); return { x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y } } } return null }, t); assert.ok(q, `the word ${t}`); return q }
const copy = (text: string, html?: string) => f.evaluate(async ([t, h]) => navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([t!], { type: 'text/plain' }), ...(h && { 'text/html': new Blob([h], { type: 'text/html' }) }) })]), [text, html])
const paste = async (text: string, html?: string) => { await copy(text, html); await p.keyboard.press('ControlOrMeta+v'); await pause(700) }
const undo = async (n = 1) => { for (let i = 0; i < n; i++) { await p.keyboard.press('ControlOrMeta+z'); await pause(250) } }, redo = async (n = 1) => { for (let i = 0; i < n; i++) { await p.keyboard.press('ControlOrMeta+Shift+z'); await pause(250) } }
const near = (x: number, y: number, by: number, what: string) => assert.ok(Math.abs(x - y) <= by, `${what}: ${x} vs ${y}`)
const goto = async (s: string) => { await p.keyboard.press('Escape'); await f.evaluate(s => (window as any).goto(s), s); await pause(900) }

test('what is pasted goes on the page as it would in any note, and makes no node', async () => {
  assert.equal(await f.evaluate(() => (window as any).reader.doc.meta.notes), undefined, 'a blank slide is not part of the document yet')
  await paste(answer); await pause(600); const b = await now(), flow = f.locator('.flow')
  assert.equal(b.nodes.length, 0); assert.match(b.text, /^How Many Functions Can Be Built\n/); assert.ok(b.h > 1500, `${b.h}`); assert.ok(b.focus, 'and the cursor is in it')
  assert.equal(await flow.locator('td').count(), 15); assert.equal(await flow.locator('h2').count(), 5); assert.equal(await flow.locator('pre').count(), 1); assert.ok(await flow.locator('.katex').count() > 12); assert.equal(await flow.locator('.border').count(), 2)
  const r = (await flow.boundingBox())!, s = (await f.locator('#beside .sheet').first().boundingBox())!; near(r.width, s.width, 2, 'from side to side'); assert.ok(b.deep >= b.y + b.h, 'and the slide is as long as it is')
  // Nothing can be scrolled that is all to be seen, so no bar shows beside a formula, or along the foot.
  assert.deepEqual(await f.evaluate(() => [...document.querySelectorAll('.flow *, #beside')].filter(e => { const s = getComputedStyle(e); return (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth) || (e.id !== 'beside' && /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight) }).map(e => e.className || e.id)), [])
  await writeFile(`${OUT}/flow-answer.png`, await p.screenshot())
  await undo(); assert.equal((await now()).text, '', 'one undo takes all of it back'); await redo(); assert.equal((await now()).text, b.text)
})

test('with the cursor nowhere, the next thing pasted goes on below, on a line of its own', async () => {
  await p.keyboard.press('Escape'); await pause(200); assert.equal((await now()).on, null); await paste('And one more thing'); const b = await now()
  assert.ok(b.text.endsWith('\nAnd one more thing'), b.text.slice(-60)); assert.equal(b.nodes.length, 0)
  await undo(); assert.ok(!(await now()).text.includes('And one more'), 'undone with its line'); await undo(); assert.equal((await now()).text, '')
})

test('a press puts the cursor in the text, and typing has everything a note has', async () => {
  await p.keyboard.press('Escape'); await press(420, 300); let b = await now(); assert.ok(b.focus && b.on === 'text')
  await p.keyboard.type('# Rice’s theorem'); await p.keyboard.press('Enter'); await p.keyboard.type('Every non-trivial property is **undecidable** here.'); await p.keyboard.press('Enter'); await p.keyboard.type('- one'); await p.keyboard.press('Enter'); await p.keyboard.type('two'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await pause(300)
  const flow = f.locator('.flow'); assert.equal(await flow.locator('h1').textContent(), 'Rice’s theorem'); assert.equal(await flow.locator('strong').textContent(), 'undecidable'); assert.equal(await flow.locator('li').count(), 2)
  await p.keyboard.type('/hand'); await pause(300); assert.equal(await f.getByRole('option', { name: /Space to write by hand/ }).count(), 1, 'a space for the pen can be put in too'); await p.keyboard.press('Escape'); await pause(150); for (let i = 0; i < 5; i++) await p.keyboard.press('Backspace')
  await p.keyboard.type('The last line'); await pause(200)
  for (const n of ['Bold', 'Table', 'Formula', 'Undo'] as const) assert.ok(await f.locator('#notebar .write').getByRole('button', { name: new RegExp(`^${n}`) }).count() > 0, `${n} is in the bar`)
  // A press in the middle of a word puts the cursor there, and two take the word. Neither makes a node.
  const q = await word('trivial'); await press(q.x + q.w / 2, q.y + q.h / 2); await p.keyboard.type('|'); await pause(150); assert.match((await now()).text, /tri\|vial|triv\|ial|trivi\|al/); await p.keyboard.press('Backspace')
  await press(q.x + q.w / 2, q.y + q.h / 2, 2); assert.equal(await f.evaluate(() => getSelection()!.toString().trim()), 'trivial'); b = await now(); assert.equal(b.nodes.length, 0)
  // Pulled along, it selects words, and marks out no nodes.
  await press(q.x + 420, q.y + q.h / 2); const [x0, y0] = await at(q.x, q.y + q.h / 2), [x1] = await at(q.x + 200, 0); await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x1, y0, { steps: 6 }); await p.mouse.up(); await pause(200)
  assert.ok((await f.evaluate(() => getSelection()!.toString())).length > 8); assert.equal(await f.locator('.marquee').count(), 0); await p.keyboard.press('ControlOrMeta+b'); await pause(200); assert.match((await flow.locator('strong').first().textContent())!, /^trivial property/, 'and what is selected can be made bold'); await undo()
})

test('typing, pasting and handwriting are undone one at a time, in the order they were done', async () => {
  await p.keyboard.press('Escape'); await press(400, 400); await p.keyboard.press(LAST); const t0 = (await now()).text
  await p.keyboard.type(' first'); await pause(700); const t1 = (await now()).text; await pen([60, 420], [120, 430], [180, 420]); await press(400, 400); await p.keyboard.press(LAST); await p.keyboard.type(' second'); await pause(700); const t2 = (await now()).text
  assert.ok(t1.endsWith(' first') && t2.includes(' second')); assert.equal((await now()).ink.length, 1)
  await undo(); assert.equal((await now()).text, t1); assert.equal((await now()).ink.length, 1); await undo(); assert.equal((await now()).ink.length, 0, 'then the ink'); assert.equal((await now()).text, t1); await undo(); assert.equal((await now()).text, t0, 'then what was typed before it')
  await redo(3); const b = await now(); assert.equal(b.text, t2); assert.equal(b.ink.length, 1)
  // From the Edit menu it is the same.
  await f.evaluate(() => document.querySelector('.flow .tiptap')!.dispatchEvent(new InputEvent('beforeinput', { inputType: 'historyUndo', bubbles: true, cancelable: true }))); await pause(250); assert.equal((await now()).text, t1); await undo(2); assert.equal((await now()).text, t0)
})

test('a line under a word goes where the word goes, to the point', async () => {
  let q = await word('undecidable'); await pen([q.x, q.y + q.h + 1], [q.x + q.w / 2, q.y + q.h + 2], [q.x + q.w, q.y + q.h + 1]); const was = (await now()).ink[0]
  await press(60, 40); await p.keyboard.press(HOME); await p.keyboard.type('A heading that is now so long that it needs a second line for the rest of itself: '); await pause(500); let r = await word('undecidable'), b = await now(); assert.ok(r.y > q.y + 20); near(b.ink[0].y - was.y, r.y - q.y, 1, 'down with it')
  await undo(); near((await now()).ink[0].y, was.y, 0.2, 'and back')
  await press(q.x - 30, q.y + 8); await p.keyboard.press(HOME); await p.keyboard.type('So '); await pause(400); r = await word('undecidable'); b = await now(); near(b.ink[0].x - was.x, r.x - q.x, 1, 'along the line with it'); assert.ok(r.x > q.x + 10); await undo(); near((await now()).ink[0].x, was.x, 0.2, 'and back')
  // Taken out, the word takes it along; undone, both are there.
  await press(q.x + q.w / 2, q.y + q.h / 2, 2); await p.keyboard.press('Backspace'); await pause(300); assert.equal((await now()).ink.length, 0); await undo(); b = await now(); assert.equal(b.ink.length, 1); near(b.ink[0].x, was.x, 0.2, 'where it was'); await p.keyboard.press('Escape')
})

test('what lies under the text makes way for it, and typing under handwriting stays under it', async () => {
  await goto('2'); await paste('A first paragraph.'); await p.keyboard.press('Escape'); let b = await now(); const end = b.y + b.h
  await pen([60, end + 40], [120, end + 70], [180, end + 44], [260, end + 74]); const was = (await now()).ink[0]
  await press(100, b.y + 10); await p.keyboard.press(LAST); await p.keyboard.press('Enter'); await paste(answer); await pause(500); b = await now(); assert.ok(b.ink[0].y > b.y + b.h, `${b.ink[0].y} is under ${b.y + b.h}`); const long = b.deep; assert.ok(long > 1500)
  await undo(2); b = await now(); near(b.ink[0].y, was.y, 0.3, 'undone, it is back'); assert.ok(b.deep < long - 900, `and the slide is as short as it was: ${b.deep}`); await redo(2); b = await now(); assert.ok(b.ink[0].y > b.y + b.h); await undo(2)
  // Pressed under it and thought better of, nothing has changed.
  await p.keyboard.press('Escape'); const t = (await now()).text, h = (await now()).h; await press(400, was.y + 110); await p.keyboard.press('Escape'); b = await now(); assert.equal(b.text, t); near(b.h, h, 1.5, 'as tall as before')
  await press(400, was.y + 110); await p.keyboard.type('Below it'); await pause(500); let q = await word('Below'); b = await now(); assert.ok(q.y > was.y + 28); near(b.ink[0].y, was.y, 0.3, 'the ink has not moved')
  await press(60, b.y + 8); await p.keyboard.press(HOME); await p.keyboard.type('More on top of it all, and long enough to go over the end of the line to the next one. '); await pause(500); const r = await word('Below'); b = await now(); near(b.ink[0].y - was.y, r.y - q.y, 1, 'now they move together'); assert.ok(r.y > q.y + 10)
  await p.keyboard.press('Escape')
})

test('a node is there only when it is made, and can be put on the page or taken from it', async () => {
  await goto('3'); await paste('Alpha beta gamma.\n\nDelta epsilon.'); await p.keyboard.press('Escape')
  await f.locator('#notebar').getByRole('button', { name: 'Note', exact: true }).click(); await pause(300); await p.keyboard.type('A node I made'); await p.keyboard.press('Enter'); await paste('and pasted into'); await p.keyboard.press('Escape'); let b = await now()
  assert.equal(b.nodes.length, 1); assert.equal(b.nodes[0].t, 'A node I made\nand pasted into'); assert.ok(b.nodes[0].y >= b.y + b.h, 'under the text')
  await paste('With it picked, this goes into it too'); b = await now(); assert.equal(b.nodes.length, 1); assert.match(b.nodes[0].t, /\nWith it picked/); await p.keyboard.press('Escape'); await pause(150)
  const was = b.nodes[0].y; await press(720, b.y + 8); await p.keyboard.press(LAST); await p.keyboard.press('Enter'); await paste('One\n\nTwo\n\nThree\n\nFour'); await pause(300); b = await now(); assert.ok(b.nodes[0].y >= b.y + b.h && b.nodes[0].y > was, `a longer text pushes it down: ${JSON.stringify([was, b.nodes[0], b.y, b.h, b.text])}`); await undo(2); near((await now()).nodes[0].y, was, 1.5, 'and undo lets it back up'); await p.keyboard.press('Escape')
  // To the page, handwriting and all.
  b = await now(); await pen([b.nodes[0].x + 20, b.nodes[0].y + 32], [b.nodes[0].x + 90, b.nodes[0].y + 33]); await press(b.nodes[0].x + 60, b.nodes[0].y + 12); await f.getByRole('button', { name: 'Put it on the page, as text' }).click(); await pause(600); b = await now()
  assert.equal(b.nodes.length, 0); assert.match(b.text, /Delta epsilon\.\nA node I made\nand pasted into\nWith it picked/); let q = await word('A node'); assert.ok(b.ink[0].y > q.y && b.ink[0].y < q.y + q.h + 14, `the line under its first words is still there: ${b.ink[0].y}, ${q.y}`)
  await undo(); b = await now(); assert.equal(b.nodes.length, 1); assert.ok(!b.text.includes('A node')); await p.keyboard.press('Escape')
  // And from it. A line under the words goes with them.
  q = await word('beta'); await pen([q.x, q.y + q.h + 1], [q.x + q.w, q.y + q.h + 1]); const line = (await now()).ink.at(-1)!; await press(q.x + 5, q.y + 8, 3); await pause(300); await f.locator('.float').getByRole('button', { name: /^Make a note of this/ }).click(); await pause(700); b = await now()
  const made = b.nodes.find(n => n.t.includes('beta'))!, moved = b.ink.find(i => i.id === line.id)!; assert.ok(made); assert.ok(!b.text.includes('beta')); assert.ok(moved.y > made.y + 10 && moved.y < made.y + made.h && moved.x > made.x + 40, `its line is under the word: ${JSON.stringify([moved, made])}`)
  await undo(); b = await now(); assert.equal(b.nodes.length, 1); assert.match(b.text, /^Alpha beta gamma\./); near(b.ink.find(i => i.id === line.id)!.y, line.y, 0.3, 'and the line is back too')
  // A double press where nothing is still makes one, for those who are used to it.
  await p.keyboard.press('Escape'); await press(520, 420, 2); await p.keyboard.type('There'); await p.keyboard.press('Escape'); b = await now(); assert.equal(b.nodes.length, 2); near(b.nodes.find(n => n.t === 'There')!.y, 420, 30, 'where it was pressed')
})

test('it is all there when the PDF is opened again, and in the PDF that is saved', async () => {
  await goto('1'); await pause(300); const b = await now(); await goto('2'); const c = await now(); await goto('3'); const d = await now(); await pause(400)
  await p.keyboard.press('ControlOrMeta+w'); await pause(900); await p.locator('.card').filter({ has: p.getByRole('button', { name: /^Open Rice/ }) }).locator('.open').first().click(); await pause(2000); await open(); assert.ok(await f.locator('#beside .sheet').count(), 'the notes are open, as they were left')
  const same = (x: Now, y: Now, what: string) => { assert.equal(x.text, y.text, what); assert.deepEqual(x.nodes, y.nodes, what); near(x.h, y.h, 1, `${what}, as tall`); y.ink.forEach((i, n) => { near(x.ink[n].x, i.x, 0.2, `${what}, ink`); near(x.ink[n].y, i.y, 0.2, `${what}, ink`) }) }
  await goto('1'); same(await now(), b, 'the first'); await goto('2'); same(await now(), c, 'the second'); await goto('3'); await pause(3000); same(await now(), d, 'the third, a while later')
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), f.evaluate(() => (window as any).reader.w.bar.saveAs('inked'))]), bytes = await readFile((await dl.path())!); await writeFile(`${OUT}/flow.pdf`, bytes)
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise, said: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) said.push((await (await pdf.getPage(i)).getTextContent()).items.map(x => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' '))
  assert.ok(said.some(t => /Rice’s theorem/.test(t) && /The last line/.test(t)), said.join('\n---\n').slice(0, 900)); assert.ok(said.some(t => /More on top of it all/.test(t) && /Below it/.test(t))); assert.ok(said.some(t => /Alpha beta gamma/.test(t) && /There/.test(t)))
})

test('pictures that come in late move nothing that was written on the text', async () => {
  await goto('4'); const png = await f.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 420; const x = c.getContext('2d')!; x.fillStyle = '#0f8a5f'; x.fillRect(0, 0, 600, 420); return c.toDataURL() })
  await paste('With a picture', `<p>With a picture</p><p><img src="${png}"></p><p>Words under the picture</p>`); await pause(900); await p.keyboard.press('Escape'); const q = await word('under the'); assert.ok(q.y > 300, 'it takes up room'); await pen([q.x, q.y + q.h + 1], [q.x + q.w, q.y + q.h + 1]); await pause(400); const was = await now()
  assert.match(await f.evaluate(() => (window as any).reader.doc.boardOf((window as any).reader.desk.target()).cards[0].doc.content.find((n: any) => n.type === 'picture').attrs.src), /^(?!data:)/, 'a copy of it is kept')
  for (let i = 0; i < 2; i++) { await goto('1'); await goto('4'); await pause(i ? 3200 : 200); const b = await now(); near(b.ink[0].y, was.ink[0].y, 0.2, 'the line is where it was'); near(b.h, was.h, 1, 'and the text as tall') }
  // Undone and done again, the picture is the same one.
  await undo(2); assert.equal((await now()).text, ''); await redo(2); await pause(500); assert.equal(await f.locator('.flow .picture img').evaluate(i => (i as HTMLImageElement).naturalWidth), 600); assert.equal((await now()).ink.length, 1)
})

test('search goes to the words themselves, one place after another, in a long note as well', async () => {
  // Slide 2 has the long answer once more, slide 3 says some of it, and slide 4 has the word printed on it.
  await goto('2'); await p.keyboard.press('Escape'); await paste(answer); await pause(500); await p.keyboard.press('Escape'); await goto('1')
  const look = () => f.evaluate(() => { const [r] = [...((CSS as any).highlights.get('found-now') ?? [])] as Range[], q = r?.getBoundingClientRect(); return { page: (document.querySelector('#page') as HTMLInputElement).value, on: (e => e?.dataset.own ?? e?.dataset.sheet ?? null)(r?.startContainer.parentElement!.closest<HTMLElement>('[data-own], [data-sheet]')), says: r?.toString().toLowerCase() ?? '', y: q?.y ?? 0, seen: !!q && q.top > 80 && q.bottom < innerHeight - 90, others: (CSS as any).highlights.get('found')?.size ?? 0, nth: r ? r.startContainer.textContent!.slice(0, 30) + r.startOffset : '' } })
  const say = () => f.locator('#panel output').textContent()
  await p.keyboard.press('ControlOrMeta+f'); await pause(300); await p.keyboard.type('the rows'); await f.waitForFunction(() => /^On \d+ page/.test(document.querySelector('#panel output')!.textContent!)); assert.equal((await look()).on, null, 'nothing moves while it is typed')
  const stops: Awaited<ReturnType<typeof look>>[] = []
  for (let i = 0; i < 4; i++) { await p.keyboard.press('Enter'); await pause(900); stops.push(await look()) }
  assert.ok(stops.every(x => x.says === 'the rows' && x.page === '2' && x.on?.startsWith('+notes') && x.seen), `each of them is brought into view: ${JSON.stringify(stops)}`)
  assert.equal(stops[0].others, 2); assert.equal(new Set(stops.slice(0, 3).map(x => x.nth)).size, 3, 'one after another'); assert.equal(stops[3].nth, stops[0].nth, 'and after the last comes the first')
  // Printed words are found on the slide itself.
  await p.keyboard.press('ControlOrMeta+f'); await p.keyboard.type('Kleene'); await pause(700); await p.keyboard.press('Enter'); await pause(900); const last = await look(); assert.equal(last.page, '4'); assert.equal(last.says, 'kleene'); assert.equal(last.on, '4', 'on the slide'); assert.match((await say())!, /^On 1 page/)
  await p.keyboard.press('Escape'); await pause(200); assert.equal(await f.evaluate(() => (CSS as any).highlights.size), 0, 'and no mark is left behind')
  await f.getByRole('button', { name: 'Pages', exact: true }).click(); await pause(400); await goto('2'); await undo(); assert.doesNotMatch((await now()).text, /truth/i)
})

test('on A4 a long note goes on from page to page, large enough to read, and nothing of it is cut through', async () => {
  await goto('2'); await p.keyboard.press('Escape'); await paste(answer); await pause(600); await p.keyboard.press('Escape')
  const bar = f.locator('#notebar').getByRole('button', { name: 'More', exact: true }); await bar.click(); await f.getByRole('menuitem', { name: /Make a PDF/ }).click(); await f.locator('#maker canvas[data-i]').first().waitFor({ timeout: 30000 })
  const m = f.locator('#maker'), pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  for (const [per, most] of [['As many as fit', 14], ['2', 14], ['1', 24]] as const) {
    await m.getByRole('radio', { name: 'After each slide' }).click(); await m.getByRole('radio', { name: 'A4, to print' }).click(); await m.getByRole('radio', { name: per, exact: true }).click(); await pause(1500)
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), m.getByRole('button', { name: /^Save the PDF/ }).click()]), pdf = await pdfjs.getDocument({ data: new Uint8Array(await readFile((await dl.path())!)), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise
    assert.ok(pdf.numPages <= most, `${per}: ${pdf.numPages} pages`)
    const said: string[] = [], tall: number[] = []
    for (let i = 1; i <= pdf.numPages; i++) { const { items } = await (await pdf.getPage(i)).getTextContent(); said.push(items.map(x => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' ')); for (const x of items) if ('str' in x && /choices for all|Two circuits/.test(x.str)) tall.push(Math.hypot(x.transform[2], x.transform[3])) }
    const all = said.join('\n'); for (const t of ['Two circuits count', 'the choices for all of them', 'One more input squares', 'In the end']) assert.ok(all.includes(t), `${per}: “${t}” is in it`)
    assert.ok(tall.length && Math.min(...tall) > 8, `${per}: its letters are ${Math.min(...tall).toFixed(1)} points tall`)
  }
  await p.keyboard.press('Escape'); await pause(300); assert.equal(await f.locator('#maker').count(), 0); await undo()
})

test('an answer folded away under its question is open in a PDF, with room for it, and what lies below goes down with it', async () => {
  await goto('3'); await p.keyboard.press('Escape'); const had = await now(); await paste(`Asked and answered\n\n@@\n\n${Array.from({ length: 6 }, (_, i) => `Line ${i + 1} below it.`).join('\n\n')}\n\nThe end of the page.`); await pause(400)
  await f.evaluate(() => {
    const d = (window as any).reader.desk, e = d.flow.editorOf(d.target()); let at = -1; e.state.doc.descendants((n: any, pos: number) => { if (n.isText && n.text === '@@') at = pos }); const $ = e.state.doc.resolve(at)
    e.chain().insertContentAt({ from: $.before(), to: $.after() }, { type: 'details', attrs: { open: false }, content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'How many are there?' }] }, { type: 'detailsContent', content: Array.from({ length: 8 }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: `Reason ${i + 1} for it.` }] })) }] }).run()
  }); await pause(900)
  await p.keyboard.press('Escape'); const q = await word('Line 4'); await pen([q.x, q.y + q.h + 1], [q.x + q.w, q.y + q.h + 1]); await pause(500); const b = await now()
  const open = await f.evaluate(async () => { const r = (window as any).reader, k = r.desk.target(), s = await r.doc.spread(r.w.doc.items, [k]), u = r.doc.page(k).own.w / 800, ys = (d: any, l: any) => d.inkFor(l, k).map(({ item, tf }: any) => (item.pts[1] * tf.s + tf.dy) / u); return { h: s.doc.boardOf(k).cards.find((c: any) => c.id === 'text').h, was: ys(r.doc, r.w.doc.items), now: ys(s.doc, s.items), same: r.doc.boardOf(k).cards.find((c: any) => c.id === 'text').h } })
  const by = open.h - b.h; assert.ok(by > 200, `room is made for the answer: ${by}`); assert.equal(open.same, b.h, 'and on the slide itself it stays folded away')
  const moved = open.now.map((y: number, i: number) => y - open.was[i]); near(moved[moved.length - 1], by, 1.5, 'the line under a word below it goes down as far')
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), f.evaluate(() => (window as any).reader.w.bar.saveAs('inked'))]), pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), pdf = await pdfjs.getDocument({ data: new Uint8Array(await readFile((await dl.path())!)), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise, said: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) said.push((await (await pdf.getPage(i)).getTextContent()).items.map(x => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' '))
  const page = said.find(t => /How many are there/.test(t))!; assert.ok(page); assert.match(page, /Reason 8 for it/); assert.match(page, /The end of the page/, 'to its last line')
  await undo(3); assert.equal((await now()).text, had.text)
})

test('a node with ink on it that makes way for another goes back with its ink when that comes to nothing, or is undone', async () => {
  await goto('4'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); const had = await now(); await f.evaluate(() => { const d = (window as any).reader.desk; d.pick(d.target(), []) })
  await p.keyboard.press('n'); await pause(250); await p.keyboard.type('Written first'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); let b = await now(); const id = b.nodes.find(n => n.t === 'Written first')!.id
  const node = (b: Awaited<ReturnType<typeof now>>) => b.nodes.find(n => n.id === id)!, c = node(b); await pen([c.x + 24, c.y + 34], [c.x + 90, c.y + 34]); b = await now(); const line = b.ink.at(-1)!, ink = (b: Awaited<ReturnType<typeof now>>) => b.ink.find(i => i.id === line.id)!
  // Another is begun over it, by dragging from its dot, and pushes it down.
  const begin = () => f.evaluate(([id, x, y]) => { const d = (window as any).reader.desk; d.pick(d.target(), []); d.add('free', d.target(), null, { x, y }); void id }, [id, c.x + 30, c.y - 20] as const)
  await begin(); await pause(500); let q = await now(); const by = node(q).y - c.y; assert.ok(by > 8, `it makes way: ${by}`); near(ink(q).y - line.y, by, 0.6, 'with its ink')
  await p.keyboard.press('Escape'); await pause(400); q = await now(); assert.equal(q.nodes.length, b.nodes.length); near(node(q).y, c.y, 0.6, 'back when nothing was written'); near(ink(q).y, line.y, 0.6, 'and its ink too')
  await begin(); await p.keyboard.type('A longer note, of so many words that it needs more than one line to say them all, and pushes on'); await pause(900); await p.keyboard.press('Escape'); await pause(300); q = await now(); const far = node(q).y - c.y; assert.ok(far > by, `further, for a taller one: ${far}`); near(ink(q).y - line.y, far, 0.6, 'with its ink')
  await undo(); q = await now(); assert.equal(q.nodes.length, b.nodes.length); near(node(q).y, c.y, 0.6, 'undone, it is back'); near(ink(q).y, line.y, 0.6, 'and so is its ink')
  await redo(); q = await now(); near(node(q).y - c.y, far, 1, 'and done again'); near(ink(q).y - line.y, far, 1, 'with its ink'); await undo(3); void had
})

test('words that are cut or copied take the ink on them along, on the same slide and to another', async () => {
  await goto('3'); await p.keyboard.press('Escape'); const had = await now(); await paste('Moving words about\n\nThis line stays here.\n\nThe last of them.'); await p.keyboard.press('Escape')
  const line = async (t: string) => { const q = await word(t); await pen([q.x, q.y + q.h + 1], [q.x + q.w, q.y + q.h + 1]) }, off = async (t: string) => { const q = await word(t), all = (await now()).ink.map(i => ({ x: i.x - q.x, y: i.y - q.y - q.h })); return all.filter(o => Math.abs(o.x) < 4 && o.y > -4 && o.y < 8).length }
  await line('Moving words'); assert.equal(await off('Moving words'), 1); const n = (await now()).ink.length
  // Cut, and pasted at the end.
  const q = await word('Moving words'); await press(q.x + 4, q.y + q.h / 2, 3); await p.keyboard.press('ControlOrMeta+x'); await pause(1000); assert.equal((await now()).ink.length, n - 1, 'it goes with its words'); assert.ok(!(await now()).text.includes('Moving words'))
  await p.keyboard.press(LAST); await p.keyboard.press('Enter'); await p.keyboard.press('ControlOrMeta+v'); await pause(500); assert.equal(await off('Moving words'), 1, 'and comes with them'); assert.equal((await now()).ink.length, n)
  await undo(3); assert.equal(await off('Moving words'), 1, 'undone, it is where it was'); assert.equal((await now()).ink.length, n); assert.match((await now()).text, /Moving words about\nThis line stays/)
  // Copied to another slide: both have it.
  const r = await word('Moving words'); await press(r.x + 4, r.y + r.h / 2, 3); await p.keyboard.press('ControlOrMeta+c'); await pause(200); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); assert.equal(await off('Moving words'), 1)
  await goto('4'); const m = (await now()).ink.length; await p.keyboard.press('Escape'); await p.keyboard.press('ControlOrMeta+v'); await pause(700); assert.equal((await now()).ink.length, m + 1); assert.equal(await off('Moving words'), 1, 'on the other slide too')
  await p.keyboard.press('Escape'); await undo(); assert.equal((await now()).ink.length, m); await goto('3'); await undo(3); void had
})

test('another white slide has the cursor in it at once, stays the one that things go to, and comes back with its words', async () => {
  await goto('2'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); const first = (await now()).key, count = () => f.locator('#beside .leaf').count(), had = await count()
  await f.getByRole('button', { name: 'Another note slide' }).click(); await pause(600); const key = (await now()).key; assert.notEqual(key, first); assert.equal(await count(), had + 1)
  await p.keyboard.type('Typed at once'); for (let i = 0; i < 3; i++) await p.keyboard.press('Escape'); await pause(200); assert.equal((await now()).text, 'Typed at once')
  assert.equal((await now()).key, key, 'let go of, it is still the one'); await p.locator('iframe.on').hover({ position: { x: 200, y: 200 } }); await paste('Pasted with nothing picked'); assert.equal((await now()).key, key); assert.equal((await now()).text, 'Typed at once\nPasted with nothing picked')
  // Undone to before there was such a slide, and all of it done again.
  await p.keyboard.press('Escape'); await undo(3); assert.equal(await count(), had); assert.equal((await now()).key, first); await redo(3); assert.equal(await count(), had + 1); assert.equal((await now()).text, 'Typed at once\nPasted with nothing picked')
  await undo(3); assert.equal(await count(), had)
})

test('a line drawn low is still under the words above it: under a heading, and between two lines', async () => {
  await goto('2'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await f.getByRole('button', { name: 'Another note slide' }).click(); await pause(600); const had = await now(); assert.equal(had.text + had.ink.length, '0', 'a white slide with nothing on it')
  const long = 'Each state remembers a little, and the tape remembers the rest of what the machine has been given to read so far, however long that may have become.'
  await paste(`## What a machine keeps\n\nThe paragraph right under it.\n\n${long}`); await p.keyboard.press('Escape'); await p.keyboard.press('Escape')
  const lone = async (x: number, y: number, w: number) => { const old = new Set((await now()).ink.map(i => i.id)); await pen([x, y], [x + w * 0.3, y + 1.5], [x + w * 0.7, y - 1], [x + w, y + 1]); return (await now()).ink.find(i => !old.has(i.id))!.id }, at = async (id: string) => (await now()).ink.find(i => i.id === id)
  // Under a word of the heading, nearer to the paragraph below than to the letters it is meant for.
  const m = await word('machine'), below = await word('paragraph'), h = await lone(m.x, below.y + 2, m.w)
  // And between the two lines of the last paragraph, just over the small letters of the second.
  const a = await word('remembers'), rows = await f.evaluate(() => { const e = [...document.querySelectorAll('.flow p')].find(q => /^Each state/.test(q.textContent!))!, r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size }), deep = (await word('Each state')).h; assert.ok(rows > 1, `it takes two lines: ${rows}`)
  const u = await lone(a.x, a.y + a.h + deep * 0.12, a.w)
  // Words before them on the same line push them along to the right.
  const to = async (t: string) => { const q = await word(t); await press(q.x + 2, q.y + q.h / 2); await p.keyboard.press(HOME) }
  let was = (await at(h))!, w0 = await word('machine'); await to('What a'); await p.keyboard.type('So, '); await pause(300); let w1 = await word('machine'), is = (await at(h))!
  assert.ok(w1.x - w0.x > 8); near(is.x - was.x, w1.x - w0.x, 0.8, 'under the heading'); near(is.y, was.y, 0.8, 'no higher or lower')
  was = (await at(u))!; w0 = await word('remembers'); await to('Each state'); await p.keyboard.type('Now '); await pause(300); w1 = await word('remembers'); is = (await at(u))!
  assert.ok(w1.x - w0.x > 8); near(is.x - was.x, w1.x - w0.x, 0.8, 'between the lines'); near(is.y, was.y, 0.8, 'no higher or lower')
  // The first line of the heading, by now two, is cut: what is under it goes with it.
  await to('What a'); await p.keyboard.press(END); await p.keyboard.type(' in mind while it reads, and what it had better leave alone'); await pause(300); await to('What a'); await p.keyboard.press(`Shift+${END}`); await p.keyboard.press('ControlOrMeta+x'); await pause(900); assert.equal(await at(h), undefined, 'it goes with its words, not with those that come to lie there'); assert.ok(await at(u), 'and the other stays')
  await p.keyboard.press('Escape'); for (let i = 0; i < 14 && (await now()).text !== had.text; i++) await undo(); assert.equal((await now()).text, had.text); assert.equal((await now()).ink.length, had.ink.length)
})

test('a line just above a node in the text goes as far as its own words, and no further', async () => {
  await goto('3'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); const count = () => f.locator('#beside .leaf').count(), had = await count()
  await f.getByRole('button', { name: 'Another note slide' }).click(); await pause(600); assert.equal((await now()).text, '')
  await p.keyboard.type('The first line, which gets longer'); await p.keyboard.press('Enter'); await p.keyboard.type('The one above the node'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(200); let b = await now()
  await f.evaluate(y => { const d = (window as any).reader.desk; d.add('free', d.target(), null, { x: 24, y }) }, b.y + b.h + 16); await p.keyboard.type('A node'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(300); b = await now(); assert.equal(b.nodes.length, 1)
  // What is typed below it goes on in the same text, so the node lies on that now.
  await press(200, b.nodes[0].y + b.nodes[0].h + 60); await p.keyboard.type('And on below it'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(300)
  const q = await word('above'); await pen([q.x, q.y + q.h + 1], [q.x + q.w, q.y + q.h + 1]); b = await now(); const line = b.ink.at(-1)!, node = b.nodes[0], first = await word('first'); assert.ok(b.y + b.h > node.y + node.h, 'the node is on the text')
  await press(first.x + 4, first.y + first.h / 2); await p.keyboard.press(END); await p.keyboard.type(', by so many words that it takes two lines, and a little more than that, to say all of it'); await p.keyboard.press('Escape'); await pause(400)
  const by = (await word('above')).y - q.y, c = await now(); assert.ok(by > 15, `the line above is longer by a line: ${by}`); near(c.ink.find(i => i.id === line.id)!.y - line.y, by, 0.8, 'the line goes with its word'); near(c.nodes[0].y - node.y, by, 1, 'and the node as far')
  await p.keyboard.press('Escape'); for (let i = 0; i < 12 && (await count()) > had; i++) await undo(); assert.equal(await count(), had)
})

test('words made a node and put back on the page keep their ink, though the line they came from is still there', async () => {
  await goto('4'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); const count = () => f.locator('#beside .leaf').count(), had = await count()
  await f.getByRole('button', { name: 'Another note slide' }).click(); await pause(600); assert.equal((await now()).text, '')
  await p.keyboard.type('- The first of them'); await p.keyboard.press('Enter'); await p.keyboard.type('The movable one'); await p.keyboard.press('Enter'); await p.keyboard.type('The last of them'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(200)
  const m = await word('movable'); await press(m.x + 5, m.y + m.h / 2, 3); await f.evaluate(() => (window as any).reader.desk.flow.out()); await pause(700); let b = await now(); assert.equal(b.nodes.length, 1); assert.match(b.nodes[0].t, /movable/)
  // Written on while it is a node, and then put back at the end of the text.
  const n = await f.evaluate(() => { const d = (window as any).reader.desk, s = d.slides.get(d.target()), w = document.createTreeWalker(s.el.querySelector('.card:not(.flow)'), 4); for (let q; (q = w.nextNode()); ) { const i = (q as Text).data.indexOf('movable'); if (i >= 0) { const r = document.createRange(); r.setStart(q, i); r.setEnd(q, i + 7); const b = r.getBoundingClientRect(), a = s.at({ clientX: b.left, clientY: b.top }), z = s.at({ clientX: b.right, clientY: b.bottom }); return { x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y } } } return null }) as { x: number; y: number; w: number; h: number }
  await pen([n.x, n.y + n.h + 1], [n.x + n.w, n.y + n.h + 1]); await f.evaluate(id => { const d = (window as any).reader.desk; return d.flow.take(d.target(), new Set([id])) }, b.nodes[0].id); await pause(700); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await pause(200)
  b = await now(); assert.equal(b.nodes.length, 0); assert.match(b.text, /The movable one/); const names = await f.evaluate(() => { const d = (window as any).reader.desk; return [...d.slides.get(d.target()).el.querySelectorAll('.flow [data-id]')].map(e => (e as HTMLElement).dataset.id) }); assert.equal(new Set(names).size, names.length, 'no two lines have one name')
  const was = await word('movable'), line = b.ink.at(-1)!; near(line.y - was.y, was.h + 1, 3, 'under its word'); const first = await word('first')
  await press(first.x + 4, first.y + first.h / 2); await p.keyboard.press(END); await p.keyboard.press('Enter'); await p.keyboard.type('One more in between'); await p.keyboard.press('Escape'); await pause(300)
  const is = await word('movable'), by = is.y - was.y; assert.ok(by > 15, `it went down by a line: ${by}`); near((await now()).ink.find(i => i.id === line.id)!.y - line.y, by, 0.8, 'and its ink with it')
  await p.keyboard.press('Escape'); for (let i = 0; i < 12 && (await count()) > had; i++) await undo(); assert.equal(await count(), had)
})
