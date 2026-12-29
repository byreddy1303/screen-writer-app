// Revising across every PDF: what is due, and everything that was marked.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause } from './helpers.ts'

let a: App, p: Page
const day = 864e5
const room = async () => { await p.keyboard.press('ControlOrMeta+2'); await p.locator('.head h1', { hasText: 'Revise' }).waitFor(); await pause(900) }
const got = async (act: () => Promise<unknown>) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), act()]); return readFile((await d.path())!) }
/** A PDF with notes put straight on its slides, and how earlier rounds went. */
async function bring(name: string, topics: string[], notes: Record<string, { html: string; mark?: string }[]>, knows: object) {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: `${name}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await deck(name, topics)) }]); await pause(1600)
  const f = await inner(p); await f.evaluate('window.__name = f => f'); await f.waitForSelector('#controls:not([hidden])'); await f.getByRole('button', { name: 'Notes', exact: true }).click(); await pause(600)
  for (const [slide, list] of Object.entries(notes)) { await f.evaluate(k => window.goto(k), slide); await pause(400); await f.evaluate(async list => { const d = window.reader.desk, k = d.target(); for (const x of list) await d.put_([d.parse(x.html)], k, { mark: x.mark }); d.done(); d.pick(null) }, list); await pause(250) }
  await f.evaluate(async k => { const r = window.reader; r.doc.meta.knows = k; r.desk.r.keep(); await (window as unknown as { flush(): Promise<void> }).flush() }, knows); return f
}

before(async () => { await mkdir(OUT, { recursive: true }); a = await app({ print: true }); p = a.page; await p.context().addInitScript('window.__name = f => f') })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })

test('before there are any notes, it says how to begin', async () => { await room(); assert.match(await p.locator('#view, main').first().innerText(), /press Notes[\s\S]*bulb/) })

test('slides whose turn has come round are counted, document by document', async () => {
  const now = Date.now()
  await bring('Counters', ['Mod-6', 'Ring', 'Johnson', 'Unused'], { 1: [{ html: '<p>Why three flip-flops?</p>', mark: 'doubt' }, { html: '<p>States used are at most two to the n.</p>', mark: 'formula' }], 2: [{ html: '<p>All zeros stays all zeros.</p>', mark: 'trap' }], 4: [{ html: '<p>Does one bad state spoil it?</p>', mark: 'doubt' }] }, { 1: { how: 'missed', at: now - 2 * day, n: 0 }, 2: { how: 'known', at: now - 4 * day, n: 1 } })
  await bring('Scheduling', ['FCFS', 'SJF'], { 2: [{ html: '<p>Least average waiting time.</p>', mark: 'key' }, { html: '<p>What if they arrive later?</p>', mark: 'doubt' }] }, { 2: { how: 'shaky', at: now, n: 0 } })
  await room(); assert.equal(await p.locator('.turns h2').textContent(), '2 to go over today'); assert.match(await p.locator('.rounds').first().innerText(), /Counters\s*2 slides, 1 missed last time\. 1 more not tried yet/); assert.match(await p.locator('.ahead').innerText(), /1 later this week/)
  await writeFile(`${OUT}/revise.png`, await p.screenshot())
})

test('a round starts from here, and how it goes decides when each comes back', async () => {
  await p.getByRole('button', { name: 'Go over Counters' }).click(); await pause(1500); const f = await inner(p)
  assert.equal(await f.locator('#recall .count').textContent(), '1 of 2'); await p.keyboard.press('Space'); await pause(200); await p.keyboard.press('3'); await pause(600); await p.keyboard.press('Space'); await pause(200); await p.keyboard.press('3'); await pause(600)
  await f.getByRole('button', { name: 'Done' }).click(); await pause(500); await room()
  assert.equal(await p.locator('.turns h2').textContent(), 'Nothing is due today'); const k = await p.evaluate(async () => { const { reader } = (document.querySelector('iframe') as HTMLIFrameElement).contentWindow as unknown as Window; return Object.fromEntries(Object.entries(reader.doc.meta.knows).map(([s, v]) => [s, (v as { n: number }).n])) }); assert.deepEqual(k, { 1: 1, 2: 2 }, 'the one known twice waits longer')
})

test('every doubt, formula and trap from every PDF, side by side', async () => {
  assert.deepEqual((await p.locator('.marks').getByRole('tab').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')), ['Key points 1', 'Formulas 1', 'Traps 1', 'Doubts 3'])
  assert.deepEqual((await p.locator('.slip .tiptap').allInnerTexts()).map(t => t.trim()).sort(), ['Does one bad state spoil it?', 'What if they arrive later?', 'Why three flip-flops?'])
  await p.getByRole('searchbox', { name: /all your notes/ }).fill('zeros'); await pause(700); assert.deepEqual((await p.locator('.slip .tiptap').allInnerTexts()).map(t => t.trim()), ['All zeros stays all zeros.']); await p.getByRole('searchbox', { name: /all your notes/ }).fill(''); await pause(600)
  const pdf = await got(() => p.getByRole('button', { name: 'Save as a PDF' }).click()), pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), d = await pdfjs.getDocument({ data: new Uint8Array(pdf), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' }).promise
  const words = (await (await d.getPage(1)).getTextContent()).items.map(i => ('str' in i ? i.str : '')).join(' ').replace(/\s+/g, ' '); for (const w of ['Doubts', 'Scheduling', 'Counters', 'slide 4', 'What if they arrive later?', 'Why three flip-flops?']) assert.ok(words.includes(w), `${w} in ${words}`); await writeFile(`${OUT}/doubts.pdf`, pdf)
})

test('a doubt cleared up here is cleared in its PDF, open or not', async () => {
  const left = async () => (await p.locator('.marks').getByRole('tab', { name: /Doubts/ }).innerText()).replace(/\D/g, ''), tick = async (words: string) => { await p.locator('.slip', { hasText: words }).getByRole('checkbox').click(); await pause(1100) }
  await tick('Why three'); assert.equal(await left(), '2')
  await p.locator('.tab', { hasText: 'Scheduling' }).click(); await p.keyboard.press('ControlOrMeta+w'); await pause(500); await room(); await tick('arrive later'); assert.equal(await left(), '1')
  // Pressing one goes to it, in a PDF that has to be opened first.
  await p.getByRole('tab', { name: /Key points/ }).click(); await pause(600); await p.locator('.slip .tiptap').click(); await pause(2200)
  const f = await inner(p); assert.equal(await f.locator('.card.on').innerText().then(t => /Least average/.test(t)), true); assert.equal(await f.evaluate(() => window.reader.doc.boardOf(window.reader.desk.at).cards.find((c: { mark: string }) => c.mark === 'doubt').done), true)
  await p.locator('.tab', { hasText: 'Counters' }).click(); await pause(500); const g = await inner(p); assert.equal(await g.evaluate(() => window.reader.doc.boardOf(window.reader.doc.notesOf('1')[0]).cards.find((c: { mark: string }) => c.mark === 'doubt').done), true)
})
