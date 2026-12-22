// Ordinary notes: what is brought in from elsewhere, typefaces, and what a saved copy takes with it.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { Frame, Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause } from './helpers.ts'

let a: App, p: Page, f: Frame
before(async () => {
  await mkdir(OUT, { recursive: true }); a = await app({ print: true }); p = a.page
  // What a website would have answered.
  await p.evaluate(`(async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#2f7d43'; x.fillRect(0, 0, 300, 160)
    const bytes = new Uint8Array(await (await new Promise(r => c.toBlob(r))).arrayBuffer())
    window.kalam.peek = async url => ({ title: 'Ring counters, explained', site: 'Example', about: 'Why a ring of n flip-flops has only n states.', picture: { type: 'image/png', bytes } }); window.kalam.pageTitle = async () => 'Ring counters, explained' })()`)
})
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })
const note = async (title: string) => { await p.keyboard.press('Control+n'); await pause(700); f = await inner(p); await f.locator('#title').fill(title); await p.keyboard.press('Enter'); await pause(150); return f }
const copy = (html: string, text: string) => f.evaluate(async ([h, t]) => navigator.clipboard.write([new ClipboardItem({ ...(h && { 'text/html': new Blob([h], { type: 'text/html' }) }), 'text/plain': new Blob([t], { type: 'text/plain' }) })]), [html, text])
const got = async (act: () => Promise<unknown>) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), act()]); return readFile((await d.path())!) }
const save = async (what: RegExp) => { await f.getByRole('button', { name: 'More', exact: true }).first().click(); return got(() => f.getByRole('menuitem', { name: what }).click()) }

test('an answer from ChatGPT keeps its headings, table, formula, code and diagram', async () => {
  await note('From ChatGPT')
  const flow = 'graph LR\n  A[000] --> B[100]\n  B --> C[111]'
  await copy(`<h3>State table</h3><table><thead><tr><th>Now</th><th>Next</th></tr></thead><tbody><tr><td>000</td><td>100</td></tr><tr><td>100</td><td>111</td></tr></tbody></table>
    <p>Unused: <span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><msup><mn>2</mn><mi>n</mi></msup></mrow><annotation encoding="application/x-tex">2^n - M</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">2n−M</span></span> of them.</p>
    <pre><div><span>python</span><button>Copy code</button></div><code class="hljs language-python">def next(q):\n    return q &lt;&lt; 1</code></pre>
    <pre><div><span>mermaid</span><button>Copy code</button></div><code class="hljs language-mermaid">${flow.replace(/>/g, '&gt;')}</code></pre>`, 'x')
  await p.keyboard.press('Control+v'); await f.locator('.diagram svg').waitFor({ timeout: 20000 }); await pause(300)
  assert.equal(await f.locator('.tiptap h3').textContent(), 'State table'); assert.equal(await f.locator('.tiptap td').count(), 4); assert.equal(await f.locator('.tiptap th').count(), 2)
  assert.equal(await f.locator('.tiptap .katex').count(), 1); assert.equal((await f.locator('.tiptap pre code').first().textContent())?.trim(), 'def next(q):\n    return q << 1')
  const words = await f.locator('.tiptap').innerText(); assert.ok(!/Copy code|2n−M|mermaid/.test(words), 'nothing left over from the page it came from')
})

test('typefaces for the words picked, and for what is typed next', async () => {
  await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await p.keyboard.type('Written by hand'); await p.keyboard.press('Shift+Home')
  await f.locator('#bar, #tools, .tools').first().getByRole('button', { name: 'Typeface', exact: true }).click(); await pause(150)
  await f.getByRole('menuitem', { name: /Caveat/ }).or(f.getByRole('button', { name: /^Caveat/ })).first().click(); await pause(400)
  assert.match(await f.evaluate(() => getComputedStyle([...document.querySelectorAll('.tiptap span')].find(s => s.textContent === 'Written by hand')!).fontFamily), /Caveat/)
  assert.ok(await f.evaluate(() => [...document.fonts].some(x => /Caveat/.test(x.family) && x.status === 'loaded')), 'and it is there to be drawn with')
  await p.keyboard.press('End'); await p.keyboard.press('Enter')
})

test('a pasted address becomes a link, or a card with its picture', async () => {
  await p.keyboard.press('Enter'); await copy('', 'https://example.com/ring'); await p.keyboard.press('Control+v'); await pause(300)
  assert.equal(await f.locator('.tiptap a[href="https://example.com/ring"]').first().textContent(), 'Ring counters, explained')
  await f.getByRole('button', { name: 'Show it as a card' }).click(); await f.locator('.webcard.pictured').waitFor({ timeout: 5000 })
  assert.match(await f.locator('.webcard').innerText(), /Ring counters, explained[\s\S]*only n states[\s\S]*Example/); assert.equal(await f.locator('.tiptap p a[href="https://example.com/ring"]').count(), 0, 'in place of the link')
  await pause(1200); await writeFile(`${OUT}/write.png`, await p.screenshot())
})

test('a saved web page takes the typeface, the drawing and the card’s picture with it', async () => {
  const page = (await save(/Save as a web page/)).toString()
  assert.ok(!/src="blob:|src="http|url\(fonts\//.test(page), 'nothing left pointing back at the app')
  assert.match(page, /@font-face[^}]*Caveat[^}]*base64/); assert.ok(!/@font-face[^}]*Pacifico/.test(page), 'and none it doesn’t use')
  const v = await p.context().newPage(); await v.setContent(page); await pause(500)
  assert.equal(await v.locator('.diagram svg').count(), 1); assert.equal(await v.locator('.webcard img').evaluate(i => (i as HTMLImageElement).naturalWidth), 300); assert.equal(await v.locator('.does, .grip').count(), 0)
  assert.ok(await v.evaluate(() => [...document.fonts].some(x => /Caveat/.test(x.family) && x.status === 'loaded'))); await v.screenshot({ path: `${OUT}/write.html.png`, fullPage: true }); await v.close()
})

test('so does a PDF, as real words', async () => {
  const pdf = await save(/Save as PDF/); await writeFile(`${OUT}/write.pdf`, pdf)
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-'); assert.match(pdf.toString('latin1'), /\/BaseFont\s*\/[A-Z]+\+Caveat/)
})

test('drawn words and sticky notes can be in any typeface, on a slide as well', async () => {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('Control+o')])
  await c.setFiles([{ name: 'Counters.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['Ring', 'Johnson'])) }]); await pause(1500)
  f = await inner(p); await f.waitForSelector('#controls:not([hidden])')
  await f.getByRole('button', { name: 'Text', exact: true }).click(); await pause(120); await f.getByRole('button', { name: 'Text', exact: true }).click(); await pause(150)
  await f.locator('.pop .faces').getByRole('button', { name: 'Pacifico' }).click(); await pause(400); await f.getByRole('button', { name: 'Text', exact: true }).click()
  const s = (await f.locator('.sheet').first().boundingBox())!
  await p.mouse.click(s.x + 80, s.y + 260); await pause(150); await p.keyboard.type('One goes round'); await p.keyboard.press('Control+Enter'); await pause(300)
  const items = await f.evaluate(() => (window as unknown as { reader: { w: { doc: { items: { type: string; face?: string; text?: string }[] } } } }).reader.w.doc.items)
  assert.deepEqual(items.map(i => [i.type, i.face, i.text]), [['text', 'pacifico', 'One goes round']])
  // Then another for words already there.
  await p.keyboard.press('s'); await p.mouse.click(s.x + 100, s.y + 262); await pause(200); await f.getByRole('button', { name: 'Typeface', exact: true }).click(); await pause(150)
  await f.locator('.pop .faces').getByRole('button', { name: 'Cinzel' }).click(); await pause(500)
  assert.equal(await f.evaluate(() => (window as unknown as { reader: { w: { doc: { items: { face?: string }[] } } } }).reader.w.doc.items[0].face), 'cinzel'); await writeFile(`${OUT}/write-slide.png`, await p.screenshot())
})
