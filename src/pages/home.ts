import { fullCopy, takeIn } from '../app/copies'
import { enliven } from '../app/flourish'
import { dressPlainly } from '../app/ui'
import { paint } from '../core/paint'
import type { PenKind } from '../core/types'
import { files, inExtension, kv } from '../platform/kv'
import { dated, fileName, inkKey, list, pageOf, putMeta, remove, restore, type Meta } from '../platform/library'
import { combine, keepPdf } from './document'
import { drawPaper, PAPERS } from './paper'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

let toastTimer = 0
function toast(msg: string, action?: { label: string; run(): void }) {
  const t = $('toast'), b = document.createElement('button')
  t.replaceChildren(msg)
  if (action) { b.textContent = action.label; b.onclick = () => { action.run(); t.classList.remove('on') }; t.append(b) }
  t.classList.add('on'); clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => t.classList.remove('on'), action ? 7000 : 3500)
}

/* ---------- list ---------- */

const link = (m: Meta) => (m.kind === 'web' ? pageOf(m.id) : `sheet.html?id=${encodeURIComponent(m.id)}`)
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`
const place = (m: Meta) => {
  const kept = m.order?.length ?? m.pages ?? 1
  if (m.kind === 'book') return `Notebook, ${count(kept, 'page')}`
  if (m.kind === 'pdf') return `PDF, ${count(kept, 'page')}${m.within ? `, ${m.within}` : ''}`
  try { const host = new URL(m.id).host.replace(/^www\./, '') || 'File on this Mac'; return m.within ? `${m.within}, ${host}` : host } catch { return '' }
}
const when = (t: number) => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5)
  if (days <= 0) return new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return days === 1 ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: days > 300 ? 'numeric' : undefined })
}
const DOT = { book: '#c2580e', pdf: '#22306b', web: '#2f7d43', note: '#b0135a' }

let all: Meta[] = [], kind: Meta['kind'] | 'all' = 'all', last: string | null = null
const picked = new Set<string>()

function render() {
  const q = $<HTMLInputElement>('find').value.trim().toLowerCase()
  const show = all.filter(m => (kind === 'all' || m.kind === kind) && (!q || `${m.title} ${m.within ?? ''} ${m.id}`.toLowerCase().includes(q)))
  for (const id of picked) if (!all.some(m => m.id === id)) picked.delete(id)
  $('list').replaceChildren(...show.map(m => {
    const li = document.createElement('li'), a = document.createElement('a'), small = document.createElement('small'), tick = document.createElement('input')
    tick.type = 'checkbox'; tick.checked = picked.has(m.id); tick.setAttribute('aria-label', `Pick ${m.title}`); tick.style.setProperty('--dot', DOT[m.kind])
    tick.onclick = e => {
      const ids = show.map(x => x.id), from = last ? ids.indexOf(last) : -1, to = ids.indexOf(m.id)
      const run = e.shiftKey && from >= 0 ? ids.slice(Math.min(from, to), Math.max(from, to) + 1) : [m.id]
      for (const id of run) if (tick.checked) picked.add(id); else picked.delete(id)
      last = m.id; render()
      $('list').querySelectorAll('input')[to]?.focus()
    }
    a.href = link(m); a.textContent = m.title; a.title = m.title; small.textContent = place(m)
    const n = document.createElement('span'), d = document.createElement('span'), del = document.createElement('button')
    n.textContent = m.count ? count(m.count, 'mark') : m.typed || m.notes ? 'Typed' : 'Blank'
    d.textContent = when(m.updated)
    del.textContent = 'Delete'; del.setAttribute('aria-label', `Delete ${m.title}`)
    del.onclick = () => void drop([m])
    li.classList.toggle('picked', picked.has(m.id))
    li.append(tick, a, small, n, d, del)
    return li
  }))
  const e = $('empty')
  e.hidden = show.length > 0
  e.textContent = q ? 'Nothing matches that.' : kind !== 'all' && all.length ? 'Nothing of this kind yet.' : 'Pages you write on will be listed here, ready to open again.'
  $('export').toggleAttribute('disabled', !all.length)
  const mine = all.filter(m => picked.has(m.id)), papers = mine.filter(m => m.kind !== 'web')
  $('bulk').hidden = !mine.length
  $('kinds').hidden = !!mine.length || all.length < 4
  $('picked').textContent = `${mine.length} picked`
  const c = $<HTMLButtonElement>('combine')
  c.disabled = papers.length < 1
  c.textContent = papers.length === mine.length || !papers.length ? 'Combine written pages into one PDF' : `Combine ${papers.length} of them into one PDF`
  c.title = papers.length ? '' : 'Web pages can’t be combined. Open the slides as a PDF first.'
  for (const b of $('kinds').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.kind === kind))
}
async function refresh() { all = await list(); render() }

async function together() {
  const mine = all.filter(m => picked.has(m.id) && m.kind !== 'web').sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }))
  const b = $<HTMLButtonElement>('combine')
  b.disabled = true
  try {
    const { bytes, pages, skipped } = await combine(mine, 'Revision notes', i => { b.textContent = `Adding ${i + 1} of ${mine.length}…` })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
    a.download = fileName('Revision notes', 'pdf'); a.click()
    toast(`Saved ${count(pages, 'written page')} in Downloads.${skipped ? ` ${skipped} without ink ${skipped === 1 ? 'was' : 'were'} left out.` : ''}`)
    picked.clear()
  } catch (e) { toast((e as Error).message) }
  render()
}

async function drop(list: Meta[]) {
  const kept = await Promise.all(list.map(async m => ({ m, ink: await kv.get(inkKey(m.id)), file: m.kind === 'pdf' ? await files.get(m.id) : undefined })))
  for (const { m, file } of kept) { await remove(m.id); if (file) await files.del(m.id) }
  await refresh()
  toast(list.length > 1 ? `Deleted ${list.length}.` : `Deleted “${list[0].title.slice(0, 40)}”.`, {
    label: 'Undo',
    async run() {
      for (const { m, ink, file } of kept) {
        if (ink) await kv.set({ [inkKey(m.id)]: ink })
        if (file) await files.put(m.id, file)
        await putMeta(m)
      }
      await refresh()
    },
  })
}

/* ---------- opening and importing ---------- */

async function openPdf(f: File) {
  try {
    const m = await keepPdf(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.pdf$/i, ''))
    location.href = `sheet.html?id=${encodeURIComponent(m.id)}`
  } catch (e) {
    toast(/Password/i.test((e as Error).name) ? 'That PDF needs a password. Save a copy without one, then open the copy.' : 'That file is damaged or isn’t really a PDF.')
  }
}
/** Several at once go into the library without opening. */
async function keepAll(list: File[]) {
  let n = 0
  for (const f of list) { toast(`Adding ${n + 1} of ${list.length}…`); await keepPdf(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.pdf$/i, '')).then(() => n++, () => {}) }
  await refresh(); toast(`Added ${count(n, 'PDF')}.${n < list.length ? ` ${list.length - n} couldn’t be read.` : ''}`)
}
async function bringIn(f: File) {
  try {
    if (/\.json$/i.test(f.name)) { const n = await restore(await f.text()); await refresh(); return toast(`Brought in ${count(n, 'page')} of ink.`) }
    toast('Bringing it in…')
    const { docs } = await takeIn(new Uint8Array(await f.arrayBuffer())); await refresh(); toast(docs ? `Brought in ${count(docs, 'document')}.` : 'You already had everything in that copy.')
  } catch (e) { toast((e as Error).message) }
}
function take(list: File[]) {
  const pdfs = list.filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf'), ink = list.find(f => /\.(json|kalam|zip)$/i.test(f.name))
  if (ink) void bringIn(ink)
  else if (pdfs.length === 1) void openPdf(pdfs[0])
  else if (pdfs.length) void keepAll(pdfs)
  else if (list.length) toast('Drop a PDF to write on, or a saved copy to bring in.')
}

$('drop').onclick = () => $('pdf').click()
$('import').onclick = () => $('backup').click()
$('combine').onclick = () => void together()
$('discard').onclick = () => void drop(all.filter(m => picked.has(m.id)))
$('unpick').onclick = () => { picked.clear(); render() }
$('kinds').onclick = e => { const k = (e.target as HTMLElement).dataset.kind; if (k) { kind = k as typeof kind; render() } }
for (const id of ['pdf', 'backup']) $<HTMLInputElement>(id).onchange = e => { const i = e.target as HTMLInputElement; take([...(i.files ?? [])]); i.value = '' }
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over') })
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over') })
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('over'); take([...(e.dataTransfer?.files ?? [])]) })
$('find').oninput = render
$('export').onclick = async () => {
  toast('Gathering everything…')
  try {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([(await fullCopy()) as BlobPart], { type: 'application/zip' }))
    a.download = fileName(dated('Screen Writer'), 'kalam'); a.click(); toast('Saved in Downloads, with your PDFs inside.')
  } catch (e) { toast((e as Error).message) }
}

/* ---------- decoration that is also a demonstration ---------- */

$('papers').replaceChildren(...PAPERS.map(p => {
  const b = document.createElement('button'), c = document.createElement('canvas')
  b.type = 'button'; c.width = 138; c.height = 186
  // Drawn larger than life: at true scale the rules would blur into grey.
  drawPaper(c.getContext('2d')!, p.id, 0.42)
  b.append(c, p.label)
  b.onclick = () => { location.href = `sheet.html?new=${p.id}` }
  return b
}))

/** Every pen in the tray, one stroke each, under the title. */
function pens() {
  const c = $<HTMLCanvasElement>('pens').getContext('2d')!
  const all: [PenKind, string, number][] = [['fountain', '#1d2f8f', 7], ['ball', '#14181f', 3.5], ['pencil', '#4a4f58', 6], ['brush', '#d3233b', 17], ['nib', '#0f8a5f', 11], ['chalk', '#ef7d1a', 12], ['marker', '#ffe03d', 24]]
  const dark = matchMedia('(prefers-color-scheme: dark)').matches
  c.scale(2, 2)
  all.forEach(([pen, color, size], i) => {
    const pts: number[] = [], x0 = 12 + i * 95
    for (let k = 0; k <= 44; k++) {
      const t = k / 44, wave = pen === 'marker' ? 0 : Math.sin(t * Math.PI * 3 + i) * 11 * (1 - t * 0.4)
      pts.push(x0 + t * 72, 30 + wave, 0.3 + 0.55 * Math.abs(Math.sin(t * 5 + i)))
    }
    paint(c, { id: '', z: 0, layer: 'page', type: 'stroke', pen, color: dark && (pen === 'ball' || pen === 'pencil') ? '#dde4ee' : dark && pen === 'fountain' ? '#8fb0ff' : color, size, alpha: 1, pts, sim: false, smooth: 0.4 })
  })
}
pens(); dressPlainly(); enliven()

if (!inExtension) $('anypage').innerHTML = '<h2>Write over any app</h2><p>Press <kbd>⌃⌥W</kbd> anywhere, or use the pen in the menu bar. Press <kbd>Esc</kbd> to use the app underneath.</p>'
else void chrome.commands.getAll().then(cs => {
  const k = cs.find(c => c.name === '_execute_action')?.shortcut
  if (k) $('key').textContent = k; else $('key').outerHTML = 'the shortcut you set in Chrome’s extension settings'
})
const notes: Record<string, string> = {
  '#blocked': 'Chrome doesn’t let any extension write on that page. That covers its own settings, new tabs and the Chrome Web Store. Use Kalam’s “Write on screen” there, or open another page.',
  '#welcome': 'Pin the pen so it’s always in reach: click the puzzle piece beside the address bar, then the pin next to Screen Writer. Pages that were already open work too.',
}
if (notes[location.hash]) { $('note').hidden = false; $('note').firstElementChild!.textContent = notes[location.hash] }
if (location.hash === '#pdf') $('drop').focus()
addEventListener('focus', () => void refresh())
void refresh()
