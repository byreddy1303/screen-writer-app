// The parts of the app that carry its culture: woven pages, the Telugu calendar, the journal's dates, and the guide.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir, readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { Page } from 'playwright'
import { app, inner, type App } from './apprig.ts'
import { deck } from './deck.ts'
import { OUT, pause, stroke, wave } from './helpers.ts'

let a: App, p: Page
// Ugadi of 2027: a great festival, and the day the year's name changes.
before(async () => { await mkdir(OUT, { recursive: true }); a = await app({ print: true, now: '2027-04-07T10:00:00+05:30', height: 900 }); p = a.page })
after(async () => { await a.close(); assert.deepEqual(a.errors, [], 'nothing went wrong unseen') })
const go = async (name: string | RegExp) => { await p.locator('#side').getByRole('button', { name }).first().click(); await pause(700) }
const PARA = 'A ripple counter passes the clock from one flip-flop to the next, so each stage waits for the one before it. The delays add up, and for a moment the count is wrong.'

test('a long note is laid out as pages, and the PDF breaks where the screen does', async () => {
  await p.keyboard.press('ControlOrMeta+n'); await pause(800)
  const f = await inner(p); await f.locator('#title').fill('Counters')
  await f.evaluate(t => (window as any).note.e.commands.setContent(Array.from({ length: 12 }, (_, i) => `<h2>Part ${i + 1}</h2><p>${t}</p><p>${t}</p>`).join('')), PARA); await pause(500)
  const seams = await f.locator('.seam').count(); assert.ok(seams >= 1, 'more than one page')
  assert.equal(await f.locator('.seam span').first().textContent(), '2౨')
  // No heading is left at the foot of a page without its text.
  assert.equal(await f.evaluate(() => [...document.querySelectorAll('.seam')].filter(s => /^H\d/.test(s.previousElementSibling!.tagName)).length), 0)
  // The borders are for looking at. They are not part of the note.
  assert.equal(await f.evaluate(() => JSON.stringify((window as any).note.e.getJSON()).includes('seam')), false)
  await f.locator('#top').getByRole('button', { name: 'More', exact: true }).click(); await pause(200)
  const [d] = await Promise.all([p.waitForEvent('download'), f.getByRole('menuitem', { name: 'Save as PDF' }).click()])
  const pdf = await PDFDocument.load(await readFile((await d.path())!))
  assert.equal(pdf.getPageCount(), seams + 1, 'as many pages as on screen'); assert.equal(Math.round(pdf.getPage(0).getWidth()), 595, 'on A4')
  // Text taken out closes the pages up again.
  await f.evaluate(() => (window as any).note.e.commands.setContent('<p>Short.</p>')); await pause(400); assert.equal(await f.locator('.seam').count(), 0)
})

test('typing carries on across a border as if it were not there', async () => {
  const f = await inner(p)
  await f.evaluate(t => { const { e } = (window as any).note; e.commands.setContent(Array.from({ length: 14 }, () => `<p>${t}</p>`).join('')); e.commands.focus('end') }, PARA); await pause(400)
  for (let i = 0; i < 12; i++) { await p.keyboard.press('Enter'); await p.keyboard.type(`Line ${i}`) }
  await pause(400); assert.ok(await f.locator('.seam').count() >= 1)
  const at = () => f.evaluate(() => { const { e } = (window as any).note, c = e.view.coordsAtPos(e.state.selection.from), s = document.querySelector('.seam')!.getBoundingClientRect(); return c.top < s.top })
  assert.equal(await at(), false); for (let i = 0; i < 40 && !(await at()); i++) await p.keyboard.press('ArrowUp'); assert.equal(await at(), true, 'the caret climbs over it')
  for (let i = 0; i < 6 && (await at()); i++) await p.keyboard.press('ArrowDown'); assert.equal(await at(), false, 'and back down')
})

test('the lamp burns low until what was typed is on the disk', async () => {
  const f = await inner(p); await f.locator('.tiptap').click(); await pause(900)
  assert.equal(await p.locator('#lamp').getAttribute('aria-label'), 'Everything is saved')
  await p.keyboard.type('x'); await pause(60); assert.equal(await p.locator('#lamp').getAttribute('aria-label'), 'Saving…')
  await pause(1100); assert.equal(await p.locator('#lamp').getAttribute('aria-label'), 'Everything is saved')
})

test('the bar above a note stays within reach while the pen is out', async () => {
  const f = await inner(p); await f.locator('#pen').click(); await pause(300)
  assert.equal(await f.locator('#pen').getAttribute('aria-pressed'), 'true')
  await f.locator('#pen').click({ timeout: 2000 }); await pause(200); assert.equal(await f.locator('#pen').getAttribute('aria-pressed'), 'false')
})

test('slides that turn, fold away and unroll are all left lying flat', async () => {
  const [c] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('ControlOrMeta+o')])
  await c.setFiles([{ name: 'Counters.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await deck('Digital Logic', ['One', 'Two', 'Three', 'Four'])) }]); await pause(1500)
  const f = await inner(p), flat = async (what: string) => { await pause(700); assert.deepEqual(await f.evaluate(() => { const s = document.querySelector<HTMLElement>('.sheet.now')!, c = getComputedStyle(s); return { n: s.dataset.n, moving: s.getAnimations().filter(x => x.playState === 'running').length, clip: c.clipPath, scale: c.scale, opacity: c.opacity, left: document.querySelectorAll('#flourish > *').length } }), { n: what, moving: 0, clip: 'none', scale: 'none', opacity: '1', left: 0 }) }
  await f.locator('#next').click(); await flat('2')
  await p.keyboard.press('x'); await pause(150); await p.keyboard.press('x'); await flat('2'); assert.equal(await f.locator('#total').textContent(), '/ 3')
  await f.getByRole('button', { name: 'Undo', exact: true }).last().click(); await flat('2'); assert.equal(await f.locator('#total').textContent(), '/ 4')
  await f.locator('#rail').getByRole('button', { name: /Add a page/ }).click(); await f.locator('.papers').getByRole('button', { name: 'Muggu' }).click(); await flat('3')
  // In one long scroll, a border with the page's number lies between each pair.
  await f.getByRole('button', { name: 'Scroll view' }).click(); await pause(500)
  assert.deepEqual(await f.evaluate(() => [...document.querySelectorAll('.sheet')].map(s => getComputedStyle(s, '::after').content)), ['none', '"2"', '"3"', '"4"', '"5"'])
})

test('on a great festival the doorway is hung with mango leaves', async () => {
  await go(/^Library/); assert.equal(await p.locator('#thoranam').isVisible(), true)
  assert.match((await p.locator('.tonight').textContent())!, /ఉగాది.*Ugadi today/)
})

test('the calendar knows the day, and what the year is called on each side of it', async () => {
  await go(/^Calendar/)
  const leaf = p.locator('.leaf')
  assert.equal(await p.locator('.cell.today .num').textContent(), '7'); assert.match((await leaf.textContent())!, /ఉగాది/); assert.match((await p.locator('.mtitle').textContent())!, /ఫాల్గుణం.*చైత్రం/)
  assert.match((await leaf.locator('.whole').textContent())!, /ప్లవంగ/)
  await p.locator('.cell[data-day="2027-04-06"]').click(); await pause(300); assert.match((await leaf.locator('.whole').textContent())!, /పరాభవ/)
  await p.keyboard.press('ArrowDown'); await pause(300); assert.equal(await p.locator('.cell.picked').getAttribute('data-day'), '2027-04-13')
  assert.equal(await leaf.locator('.act').isDisabled(), true, 'the journal of a day still to come stays shut')
  // English letters, and another city's sunrise.
  await p.locator('.script').click(); await pause(300); assert.match((await p.locator('.cell[data-day="2027-04-15"]').textContent())!, /Navami.*Sri Rama Navami/)
  const rise = () => leaf.locator('.ends span').first().textContent(), before = await rise()
  await p.locator('.city').click(); await p.getByRole('menuitemradio', { name: 'Visakhapatnam' }).click(); await pause(300); assert.notEqual(await rise(), before)
  await p.locator('.city').click(); await p.getByRole('menuitemradio', { name: 'Hyderabad' }).click(); await p.locator('.script').click(); await pause(200)
})

test('every great festival is listed, and leads to its day', async () => {
  await p.getByRole('button', { name: 'Festivals', exact: true }).click(); await pause(400)
  const rows = p.locator('.fest'); assert.ok(await rows.count() > 25)
  await rows.filter({ hasText: 'దీపావళి' }).first().click(); await pause(400)
  assert.equal(await p.locator('.cell.picked').getAttribute('data-day'), '2027-10-29'); assert.match((await p.locator('.leaf').textContent())!, /దీపావళి/)
})

test('a lesson explains a wrong answer and waits, then opens the next on a right one', async () => {
  await p.getByRole('button', { name: 'Learn it' }).click(); await pause(700)
  const steps = p.locator('.steps'), answer = (t: string) => steps.locator('.opt', { hasText: t }).click()
  assert.equal(await steps.locator('.stephead').nth(1).isDisabled(), true)
  await answer('The 8th'); await pause(200); assert.match((await steps.locator('.tell').textContent())!, /Not quite.*Eight tithis are already complete/)
  await steps.getByRole('button', { name: 'Finish' }).click(); await pause(300); assert.equal(await steps.locator('.stephead').nth(1).isDisabled(), true, 'still the first')
  await answer('The 9th'); await steps.getByRole('button', { name: 'Finish' }).click(); await pause(500)
  assert.equal(await steps.locator('.stephead').nth(1).isDisabled(), false); assert.match((await steps.locator('.step').first().textContent())!, /Learned/)
})

test('the calendar can be printed with room to write, and lands in the library', async () => {
  await p.locator('#view').getByRole('button', { name: 'More', exact: true }).click(); await p.getByRole('menuitem', { name: /Make a 2027/ }).click()
  await p.locator('.tab.on', { hasText: 'Telugu calendar 2027' }).waitFor({ timeout: 40000 }); await pause(1500)
  assert.equal(await (await inner(p)).locator('#total').textContent(), '/ 12')
})

test('a day in the journal has its Telugu date, its festival, and the colour of its feeling', async () => {
  await p.keyboard.press('ControlOrMeta+j'); await pause(1000)
  const f = await inner(p); assert.match((await f.locator('#when').textContent())!, /Wednesday7 April 2027.*చైత్ర శుక్ల పాడ్యమి.*ఉగాది/)
  assert.equal(await f.locator('#wash').isHidden(), true); await f.getByRole('radio', { name: 'Adbhuta' }).click(); await pause(300)
  assert.equal(await f.evaluate(() => getComputedStyle(document.querySelector('#wash')!).backgroundColor), 'rgb(242, 194, 48)')
  await f.locator('.tiptap').click(); await p.keyboard.type('A new year.'); await pause(1000)
  // The date is also a way back to the calendar.
  await f.locator('.tdate').click(); await pause(600); assert.equal(await p.locator('.cell.picked').getAttribute('data-day'), '2027-04-07'); assert.equal(await p.locator('.cell[data-day="2027-04-07"].wrote').count(), 1)
  await go(/^Journal/); assert.equal(await p.locator('.garland [data-day="2027-04-07"]').count(), 1); assert.match((await p.locator('.day.today').getAttribute('title'))!, /ఉగాది, Ugadi. Adbhuta. A new year/)
  assert.equal(await p.locator('.dow').first().textContent(), 'Sun')
})

test('the guide opens an art, remembers it was read, and makes a notebook in its cloth', async () => {
  await go(/^Culture/); assert.equal(await p.locator('.craft').count(), 44)
  await p.locator('.craft', { hasText: 'Gadwal sari' }).click(); await pause(600)
  assert.match((await p.locator('.tale-hero').textContent())!, /గద్వాల్ చీర.*Gadwal sari/); assert.equal(await p.locator('.mini .pin').count(), 1)
  await p.getByRole('button', { name: 'Back to all' }).click(); await pause(300); assert.equal(await p.locator('.craft.seen').count(), 1)
  await p.locator('.craft', { hasText: 'Gadwal sari' }).click(); await p.getByRole('button', { name: 'Make a notebook in this cloth' }).click(); await pause(1200)
  assert.match((await p.locator('.tab.on').textContent())!, /Gadwal sari/); await go(/^Library/); assert.equal(await p.locator('.card', { hasText: 'Gadwal sari' }).count(), 1)
})

test('a story is woven as it is read, and carries on where it was left', async () => {
  await go(/^Culture/); assert.match((await p.locator('.tale h1').textContent())!, /Gadwal/, 'a notebook was in front, and the page behind it is as it was')
  await go(/^Culture/); assert.equal(await p.locator('.tale').count(), 0, 'choosing Culture once more leads out of the story')
  await p.locator('.craft', { hasText: 'Srikalahasti kalamkari' }).first().click(); await pause(700)
  const woven = () => p.locator('.tale-loom .cell.on').count(); assert.equal(await woven(), 0)
  assert.equal(await p.locator('.tale-hero .act').textContent(), 'Begin'); const scenes = await p.locator('.scene').count(); assert.ok(scenes >= 14, `${scenes} scenes`)
  // Read the first two parts to their ends.
  for (const i of [0, 1]) { await p.locator('.scene .end').nth(i).evaluate(x => x.scrollIntoView({ block: 'center' })); await pause(1100) }
  const read = await woven(); assert.ok(read >= 2, `${read}`)
  // Off to another room and back, to the same line.
  const y = await p.locator('#view').evaluate(x => x.scrollTop); await go(/^Library/); await go(/^Culture/); assert.ok(Math.abs(await p.locator('#view').evaluate(x => x.scrollTop) - y) < 4, 'back where it was left'); assert.ok(await woven() >= read)
  await p.getByRole('button', { name: 'Back to all' }).click(); await pause(400)
  assert.ok(await p.locator('.walk', { hasText: 'On the loom' }).locator('.craft', { hasText: 'kalamkari' }).count(), 'it waits on the loom')
  assert.ok(+(await p.locator('.craft', { hasText: 'Srikalahasti kalamkari' }).last().locator('.strip').evaluate(x => x.style.getPropertyValue('--p'))) > 0)
  await p.locator('.craft', { hasText: 'Srikalahasti kalamkari' }).first().click(); await pause(700); assert.equal(await p.locator('.tale-hero .act').textContent(), 'Carry on')
})

test('a wrong answer in a story is explained, and a right one is remembered for practice', async () => {
  const q = p.locator('.thread .asked').first(); await q.scrollIntoViewIfNeeded(); await pause(300)
  const n = await q.locator('.opt').count(); assert.ok(n >= 3)
  for (let i = 0; i < n; i++) { await q.locator('.opt').nth(i).click(); await pause(150); const wrong = await q.locator('.opt.wrong').count(); assert.match((await q.locator('.tell').textContent())!, wrong ? /^Not quite\. \S/ : /^Yes\. \S/); if (!wrong) break; await p.evaluate(() => (document.querySelector('.tale-bar .kinds button:nth-child(2)') as HTMLElement).click()); await pause(500); await p.evaluate(() => (document.querySelector('.tale-bar .kinds button:nth-child(1)') as HTMLElement).click()); await pause(500) }
  assert.equal(await q.locator('.opt.right').count(), 1)
})

test('the same story can be read one age at a time, and small numbers lead to where it comes from', async () => {
  await p.locator('.tale-bar').getByRole('button', { name: 'By age' }).click(); await pause(500)
  assert.equal(await p.locator('.tale-body .era').count(), 3); assert.equal(await p.locator('.tale-tabs button').count(), 3)
  const c = p.locator('.tale-body .cite').first(); await c.scrollIntoViewIfNeeded(); await c.click(); await pause(200)
  assert.match((await p.locator('.tale-tip a').getAttribute('href'))!, /^https:\/\//); await p.locator('.tale-body .idea').first().click(); await pause(100); assert.equal(await p.locator('.tale-tip').count(), 0)
  await p.locator('.tale-bar').getByRole('button', { name: 'By subject' }).click(); await pause(500); assert.ok(await p.locator('.tale-tabs button').count() >= 6)
})

test('a picture opens large, with who took it, and the arrow keys go on to the next', async () => {
  const f = p.locator('.easel .stand.on .photo').first(); await f.scrollIntoViewIfNeeded(); await pause(300); await f.click(); await pause(400)
  const g = p.locator('#gallery'), src = () => g.locator('.hall img').getAttribute('src'); assert.equal(await g.count(), 1); assert.match((await g.locator('.credit').getAttribute('href'))!, /commons\.wikimedia\.org/)
  const one = await src(); await p.keyboard.press('ArrowRight'); await pause(300); assert.notEqual(await src(), one); await p.keyboard.press('ArrowLeft'); await pause(300); assert.equal(await src(), one)
  await p.keyboard.press('Escape'); await pause(400); assert.equal(await g.count(), 0); assert.equal(await p.locator('.tale').count(), 1, 'the story is still open behind it')
})

test('a film plays inside the page from the moment that matters, and only once it is asked for', async () => {
  assert.equal(await p.locator('.tale iframe').count(), 0); const f = p.locator('.tale .film').first(); await f.scrollIntoViewIfNeeded(); await f.locator('.poster').click(); await pause(300)
  assert.ok(await f.locator('iframe').isVisible(), 'and the picture can be seen, not only heard'); const src = new URL((await f.locator('iframe').getAttribute('src'))!); assert.equal(src.host, 'www.youtube-nocookie.com'); assert.match(src.searchParams.get('start')!, /^\d+$/)
  // Another one started, and the first goes back to its still.
  const two = p.locator('.tale .film').nth(1); await two.scrollIntoViewIfNeeded(); await two.locator('.poster').click(); await pause(300); assert.equal(await p.locator('.tale iframe').count(), 1); assert.equal(await f.locator('.poster').count(), 1)
  await p.getByRole('button', { name: 'Back to all' }).click(); await pause(400); assert.equal(await p.locator('iframe[src*=youtube]').count(), 0)
})

test('where nobody has shared a photograph, a still from a film stands in and leads to the film', async () => {
  await p.locator('.craft', { hasText: 'Siddipet gollabhama' }).first().click(); await pause(600)
  assert.match((await p.locator('.tale-hero .photo img').getAttribute('src'))!, /^\/__poster\/[\w-]{11}\/[123]$/)
  const c = p.locator('.tale-hero .credit'); assert.match((await c.textContent())!, /^Still from “.+”, .+/); assert.match((await c.getAttribute('href'))!, /youtube\.com\/watch\?v=[\w-]{11}$/)
  await p.getByRole('button', { name: 'Back to all' }).click(); await pause(300)
})

test('every picture can be brought in for reading away from the internet', async () => {
  assert.equal(await p.locator('.keeper').count(), 0, 'only where the Mac can keep them')
  await p.evaluate(() => { const k = (window as any).kalam; k.home = 'x'; k.allPictures = async (l: [string, number][]) => { k.asked = l; return 0 } })
  await go(/^Library/); await go(/^Culture/); await p.locator('.keeper button').click(); await pause(1500)
  assert.match((await p.locator('.keeper').textContent())!, /Every picture is on this Mac now/)
  const asked = await p.evaluate(() => (window as any).kalam.asked as [string, number][]); assert.ok(asked.length > 250, `${asked.length}`); assert.equal(new Set(asked.map(x => x[0])).size, asked.length); assert.ok(asked.every(([f, w]) => f && [0, 1280].includes(w))); assert.ok(asked.some(([f]) => /^film:[\w-]{11}$/.test(f)))
  await p.evaluate(() => { const k = (window as any).kalam; delete k.home })
})

test('on the map, towns that crowd together can each be reached', async () => {
  await go(/^Culture/); await p.locator('.kinds').getByRole('button', { name: 'Map' }).click(); await pause(400)
  for (const [id, name] of [['kondapalli', 'Kondapalli toys'], ['amaravati', 'Amaravati stupa'], ['mangalagiri', 'Mangalagiri sari']]) {
    const b = (await p.locator(`.dot[data-id="${id}"] .pin`).boundingBox())!
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await pause(120); assert.match((await p.locator('.beside').textContent())!, new RegExp(name))
  }
})

test('a muggu of any size is drawn in unbroken lines', async () => {
  await p.locator('.kinds').getByRole('button', { name: 'Explore' }).click(); await p.locator('.craft', { hasText: 'Muggu' }).first().click(); await pause(400)
  assert.equal(await p.locator('.tryit .says').textContent(), '13 dots, and 3 closed lines.')
  await p.locator('.tryit').getByRole('button', { name: '7' }).click(); assert.match((await p.locator('.tryit .says').textContent())!, /^25 dots/)
  assert.ok((await p.locator('.floor path').evaluateAll(all => all.every(x => /Z$/i.test(x.getAttribute('d')!.trim())))), 'each line ends where it began')
})

test('what is missed in practice is kept for later', async () => {
  await p.getByRole('button', { name: 'Back to all' }).click(); await pause(300); await p.locator('.kinds').getByRole('button', { name: 'Practise' }).click(); await p.locator('.drill .act').click()
  for (let i = 0; i < 10; i++) { await p.locator('.opt').first().click(); await pause(40); await p.locator('.tell .act').click(); await pause(60) }
  assert.match((await p.locator('.drill h3').textContent())!, /You lit \d+ of 10 lamps/)
  await go(/^Library/); await go(/^Culture/); await p.locator('.kinds').getByRole('button', { name: 'Practise' }).click(); assert.match((await p.locator('.drill .act').textContent())!, /Practise(, \d+ due)?/)
})

test('small animations can be switched off', async () => {
  await go(/^Settings/); const print = async () => { const b = (await p.locator('.plain').first().boundingBox())!; await p.mouse.move(b.x + 9, b.y + 9); await p.mouse.down(); await pause(80); const n = await p.locator('#flourish > *').count(); await p.mouse.move(5, 300); await p.mouse.up(); return n }
  assert.equal(await print(), 1, 'a print where it was pressed'); await pause(800); assert.equal(await p.locator('#flourish > *').count(), 0, 'and gone again')
  await p.getByLabel(/^Small animations/).click(); await pause(600); assert.equal(await print(), 0)
  await p.getByLabel(/^Telugu beside English/).click(); await pause(600); assert.equal(await p.locator('#side small[lang=te]').first().isVisible(), false)
  await p.getByLabel(/^Small animations/).click(); await pause(500); await p.getByLabel(/^Telugu beside English/).click(); await pause(500)
})

test('Tijori’s door opens on a password, and the room behind it is private', async () => {
  await go(/^Tijori/); await p.getByLabel('Choose a password').fill('ink under lock'); await p.getByLabel('Type it again').fill('ink under lock'); await p.getByRole('button', { name: 'Make my Tijori' }).click()
  await p.locator('.door.opening').waitFor(); await p.locator('.none').waitFor(); assert.match((await p.locator('.none').textContent())!, /encrypted/)
  await p.keyboard.press('ControlOrMeta+l'); await pause(400); assert.equal(await p.locator('.door').count(), 1)
})
void stroke; void wave

test('the block that is chosen is the one that prints, and it is remembered', async () => {
  await p.keyboard.press('ControlOrMeta+n'); await pause(900); await p.keyboard.press('ControlOrMeta+e'); await pause(500)
  const f = await inner(p), stamps = f.getByRole('button', { name: 'Block prints and borders' })
  await stamps.click(); await pause(150); if (!(await f.locator('.blocks').count())) { await stamps.click(); await pause(250) }
  assert.equal(await f.locator('.blocks button').count(), 18)
  await f.locator('.blocks button[aria-label="Bathukamma"]').click(); await pause(500)
  assert.equal(await f.locator('.blocks button[aria-pressed=true]').getAttribute('aria-label'), 'Bathukamma', 'still chosen once it has been saved')
  await p.keyboard.press('Escape'); await pause(200); await stroke(p, [[620, 560], [690, 560]])
  const items = () => f.evaluate(() => (window as any).note.w.doc.items.map((i: any) => i.motif ?? i.border))
  assert.deepEqual(await items(), ['bathukamma'])
  // Another note, and later on, it is still in hand. So is a border, with its colours.
  await p.keyboard.press('ControlOrMeta+n'); await pause(900); await p.keyboard.press('ControlOrMeta+e'); await pause(500)
  const g = await inner(p); assert.equal(await g.evaluate(() => (window as any).note.w.prefs.stamp.motif), 'bathukamma')
  await g.getByRole('button', { name: 'Block prints and borders' }).click(); await pause(150); if (!(await g.locator('.strips').count())) { await g.getByRole('button', { name: 'Block prints and borders' }).click(); await pause(250) }
  await g.getByRole('button', { name: 'Swans border' }).click(); await pause(500); await g.getByRole('button', { name: 'Peacock and rust' }).click(); await pause(500)
  assert.deepEqual(await g.evaluate(() => { const { what, border, way } = (window as any).note.w.prefs.stamp; return [what, border, way] }), ['border', 'hamsa', 1])
})

test('every festival has a block print, and one that runs for days is one entry', async () => {
  await go(/^Calendar/); await p.locator('.kinds button', { hasText: 'Festivals' }).first().click(); await pause(400); await p.getByRole('button', { name: 'Folk festivals' }).click(); await pause(400)
  assert.equal(await p.locator('.fest').count(), await p.locator('.fest .print path').count())
  const jatara = p.locator('.fest', { hasText: 'Medaram small jatara' }); assert.equal(await jatara.count(), 1); assert.match((await jatara.textContent())!, /to 20 Feb/); assert.equal(await jatara.locator('.does').count(), 4)
  assert.equal(await p.locator('.fest', { hasText: 'Bathukamma' }).count(), 9)
  // Bonalu comes round every Sunday, and is explained the first time.
  const bonalu = p.locator('.fest', { hasText: 'Bonalu' }); assert.ok(await bonalu.count() >= 4); assert.equal(await bonalu.nth(1).locator('.what p').count(), 0)
})
