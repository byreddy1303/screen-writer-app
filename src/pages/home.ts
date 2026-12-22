import * as pdfjs from 'pdfjs-dist'
import { paint } from '../core/paint'
import type { PenKind } from '../core/types'
import { uid } from '../core/writer'
import { files, inExtension, kv } from '../platform/kv'
import { backup, fileName, getMeta, inkKey, list, putMeta, remove, restore, type Meta } from '../platform/library'
import { drawPaper, PAPERS } from './paper'

pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs'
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

const link = (m: Meta) => (m.kind === 'web' ? m.id : `sheet.html?id=${encodeURIComponent(m.id)}`)
const place = (m: Meta) => {
  if (m.kind === 'book') return `Notebook, ${m.pages ?? 1} page${m.pages === 1 || !m.pages ? '' : 's'}`
  if (m.kind === 'pdf') return `PDF, ${m.pages ?? 1} page${m.pages === 1 || !m.pages ? '' : 's'}`
  try { return new URL(m.id).host || 'File on this Mac' } catch { return '' }
}
const when = (t: number) => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5)
  if (days <= 0) return new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return days === 1 ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: days > 300 ? 'numeric' : undefined })
}
const DOT = { book: '#e0445a', pdf: '#3c66d6', web: '#0f8a5f' }

let all: Meta[] = []
function render() {
  const q = $<HTMLInputElement>('find').value.trim().toLowerCase()
  const show = all.filter(m => !q || `${m.title} ${m.id}`.toLowerCase().includes(q))
  $('list').replaceChildren(...show.map(m => {
    const li = document.createElement('li'), a = document.createElement('a'), small = document.createElement('small')
    a.href = link(m); a.textContent = m.title; a.style.setProperty('--dot', DOT[m.kind]); small.textContent = place(m); a.append(small)
    const n = document.createElement('span'), d = document.createElement('span'), del = document.createElement('button')
    n.textContent = m.count ? `${m.count} mark${m.count === 1 ? '' : 's'}` : 'Blank'
    d.textContent = when(m.updated)
    del.textContent = 'Delete'; del.setAttribute('aria-label', `Delete ${m.title}`)
    del.onclick = () => void drop(m)
    li.append(a, n, d, del)
    return li
  }))
  const e = $('empty')
  e.hidden = show.length > 0
  e.textContent = q ? 'Nothing matches that.' : 'Pages you write on will be listed here, ready to open again.'
  $('export').toggleAttribute('disabled', !all.length)
}
async function refresh() { all = await list(); render() }

async function drop(m: Meta) {
  const ink = await kv.get(inkKey(m.id)), file = m.kind === 'pdf' ? await files.get(m.id) : undefined
  await remove(m.id)
  if (file) await files.del(m.id)
  await refresh()
  toast(`Deleted “${m.title.slice(0, 40)}”.`, {
    label: 'Undo',
    async run() {
      if (ink) await kv.set({ [inkKey(m.id)]: ink })
      if (file) await files.put(m.id, file)
      await putMeta(m); await refresh()
    },
  })
}

/* ---------- opening and importing ---------- */

async function openPdf(f: File) {
  const bytes = new Uint8Array(await f.arrayBuffer())
  let doc
  try { doc = await pdfjs.getDocument({ data: bytes.slice(), cMapUrl: 'pdf/cmaps/', cMapPacked: true }).promise }
  catch (e) {
    return toast(/Password/i.test((e as Error).name) ? 'That PDF needs a password. Save a copy without one, then open the copy.' : 'That file is damaged or isn’t really a PDF.')
  }
  const id = `pdf:${doc.fingerprints[0] ?? uid()}`
  await files.put(id, new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  if (!(await getMeta(id))) await putMeta({ id, kind: 'pdf', title: f.name.replace(/\.pdf$/i, ''), count: 0, updated: Date.now(), pages: doc.numPages })
  location.href = `sheet.html?id=${encodeURIComponent(id)}`
}
async function bringIn(f: File) {
  try { const n = await restore(await f.text()); await refresh(); toast(`Imported ${n} page${n === 1 ? '' : 's'}.`) }
  catch (e) { toast((e as Error).message) }
}
function take(f: File | undefined | null) {
  if (!f) return
  if (/\.json$/i.test(f.name)) void bringIn(f)
  else if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') void openPdf(f)
  else toast('Drop a PDF to write on, or an ink file to import.')
}

$('drop').onclick = () => $('pdf').click()
$('import').onclick = () => $('backup').click()
for (const id of ['pdf', 'backup']) $<HTMLInputElement>(id).onchange = e => { const i = e.target as HTMLInputElement; take(i.files?.[0]); i.value = '' }
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over') })
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over') })
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('over'); take(e.dataTransfer?.files[0]) })
$('find').oninput = render
$('export').onclick = async () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(await backup())], { type: 'application/json' }))
  a.download = fileName('Screen Writer backup', 'ink.json'); a.click()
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
function flourish() {
  const c = $<HTMLCanvasElement>('flourish').getContext('2d')!
  const pens: [PenKind, string, number][] = [['fountain', '#1d2f8f', 7], ['ball', '#14181f', 3.5], ['pencil', '#4a4f58', 6], ['brush', '#d3233b', 17], ['nib', '#0f8a5f', 11], ['chalk', '#ef7d1a', 12], ['marker', '#ffe03d', 24]]
  const dark = matchMedia('(prefers-color-scheme: dark)').matches
  c.scale(2, 2)
  pens.forEach(([pen, color, size], i) => {
    const pts: number[] = [], x0 = 12 + i * 95
    for (let k = 0; k <= 44; k++) {
      const t = k / 44, wave = pen === 'marker' ? 0 : Math.sin(t * Math.PI * 3 + i) * 11 * (1 - t * 0.4)
      pts.push(x0 + t * 72, 30 + wave, 0.3 + 0.55 * Math.abs(Math.sin(t * 5 + i)))
    }
    paint(c, { id: '', z: 0, layer: 'page', type: 'stroke', pen, color: dark && (pen === 'ball' || pen === 'pencil') ? '#dde4ee' : dark && pen === 'fountain' ? '#8fb0ff' : color, size, alpha: 1, pts, sim: false, smooth: 0.4 })
  })
}
flourish()

if (!inExtension) $('anypage').innerHTML = '<h2>Write over any app</h2><p>Press <kbd>⌃⌥W</kbd> anywhere, or use the pen in the menu bar. Press <kbd>Esc</kbd> to use the app underneath.</p>'
else void chrome.commands.getAll().then(cs => {
  const k = cs.find(c => c.name === '_execute_action')?.shortcut
  if (k) $('key').textContent = k; else $('key').outerHTML = 'the shortcut you set in Chrome’s extension settings'
})
const notes: Record<string, string> = {
  '#blocked': 'Chrome doesn’t let any extension write on that page. That covers its own settings, new tabs and the Chrome Web Store. Use the Screen Writer Mac app there, or open another page.',
  '#welcome': 'Pin the pen so it’s always in reach: click the puzzle piece beside the address bar, then the pin next to Screen Writer. Pages that were already open work too.',
}
if (notes[location.hash]) { $('note').hidden = false; $('note').firstElementChild!.textContent = notes[location.hash] }
if (location.hash === '#pdf') $('drop').focus()
addEventListener('focus', () => void refresh())
void refresh()
