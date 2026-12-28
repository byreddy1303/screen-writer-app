import { CLOTHS, clothTile, coverFor, coverSvg, EDGE_OF, edgeTile, groundSvg, tileSvg, WAYS, type Border, type Cloth, type Cover, type Ground } from '../core/cloth'
import { files, kv } from '../platform/kv'
import type { Around } from '../rough/around'
import { dated, fileName, getMeta, putMeta, restore, type Meta, type Paper } from '../platform/library'
import { drawPaper, PAGE, PAPERS } from '../pages/paper'
import { fullCopy, takeIn } from './copies'
import { enliven, fold, inRoom, lively, openBook } from './flourish'
import { I, type Icon } from './icons'
import { native } from './native'
import { lampSvg } from './practice'
import { index, search, type Found, reread } from './search'
import { boxFor, coverOf, dateOf, dayId, dayOf, entries, everything, isSafe, newNote, rasa, RASAS, removeAll, safeNotes } from './store'
import { ask, dress, give, h, $, iconButton, LOOK, menu, pageFor, sure, toast, wear, type Choice, type Look } from './ui'
import { Vault } from './vault'
import { dressIn, edge, ROOMS } from '../core/woven'
import type { Pad } from '../rough/pad'

export const NAME = 'Kalam'
/** Set when the app is built. */
declare const VERSION: string
const vault = new Vault()
Object.assign(window, { vault })
const view = $('view'), stage = $('stage')

/* ---------- tabs ---------- */

interface Tab { id: string; href: string; frame: HTMLIFrameElement; title: string; used: number; hem?: { image: string; size: string }; cloth?: { border: Border; way: number } }
let tabs: Tab[] = [], on: Tab | null = null
/** Tabs with something not yet on the disk. */
const unsaved = new Set<string>()
type Room = 'library' | 'revise' | 'calendar' | 'journal' | 'tijori' | 'guide' | 'settings'
type Place = { at: Room; shelf?: string; kind?: Meta['kind'] }
let place: Place = { at: 'library' }
const idOf = (href: string) => new URL(href, location.href).searchParams.get('id') ?? href
type Inner = Window & { flush?(): Promise<void>; goto?(page: string): void; absorb?(c: Partial<Meta>): Promise<void>; /** Go to a page, a note or a round of recall, as asked for in an address. */ arrive?(q: string): void; amendNote?(key: string, card: string, c: object): Promise<boolean>; /** Take up a new size at once. */ settle?(): void; /** Where a rough sheet can be kept here. */ takeSheet?(): ReturnType<NonNullable<Around['keep']>> }

async function openTab(href: string) {
  const id = idOf(href), had = tabs.find(t => t.id === id), page = new URL(href, location.href).searchParams.get('page')
  if (had) { show(had); const w = had.frame.contentWindow as Inner | null, q = new URL(href, location.href).searchParams; if (w?.arrive) w.arrive(q.toString()); else if (page) w?.goto?.(page); return }
  const frame = h('iframe', { title: 'Document', allow: 'fullscreen; clipboard-write; clipboard-read' }), t: Tab = { id, href, frame, title: '', used: 0 }
  frame.addEventListener('load', () => listen(frame.contentWindow!))
  tabs.push(t)
  // Noted before the page reads its own details, so that it can't put the old ones back.
  if (!isSafe(id)) await getMeta(id).then(m => { if (m) { t.title = m.title; return putMeta({ ...m, opened: Date.now() }) } })
  frame.src = href; stage.append(frame); show(t); loom(true); setTimeout(() => loom(false), 5000)
}
/* ---------- the rough sheet ---------- */

let sheet: Pad | undefined, bringing = false, flipped = 0
/** What had the keyboard inside the page before the sheet took it. The page itself forgets. */
let held: HTMLElement | null = null
/** Give the page its keyboard back, with the caret where it was. */
function back() {
  on?.frame.contentWindow?.focus()
  if (held?.isConnected && held !== held.ownerDocument.body && held.ownerDocument === on?.frame.contentDocument) held.focus({ preventScroll: true })
  held = null
}
/** Where a sheet can stay for good: in the notes that are open, or in a note of its own. */
const keep = () => (on?.frame.contentWindow as Inner | null | undefined)?.takeSheet?.() ?? { label: 'Keep this sheet in a new note', why: 'As a picture', run: async (p: Blob) => { await noteOf(p, `Rough work, ${moment()}`); return 'It has a note of its own now.' } }
/** Out over everything in this window, or away again. It is only loaded when it is first asked for. */
async function rough() {
  // Its key can reach us twice: from the page, and from the menu.
  if (bringing || performance.now() - flipped < 150) return
  flipped = performance.now()
  if (sheet?.alive) return sheet.flip()
  bringing = true
  try {
    const { bringOut } = await import('./rough')
    sheet = await bringOut({ title: () => on?.title || `Rough work, ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`, save: give, keep, taking: () => { const d = on?.frame.contentDocument; held = d?.hasFocus() ? (d.activeElement as HTMLElement) : null }, shut: back,
      async view() {
        if (vault.open && (on ? isSafe(on.id) : place.at === 'tijori')) throw new Error('Pages in Tijori can’t be copied onto a rough sheet, because rough sheets aren’t locked.')
        return native.view()
      },
      how: '⌥R opens and closes it anywhere in Kalam. ⌃⌥R does so over any other app.' })
  } catch (e) { console.warn(e); toast('The rough sheet couldn’t be opened. Try again.') } finally { bringing = false }
}

/** A border weaves itself across the top while something opens. */
function loom(on: boolean) { const l = $('loom'); l.classList.toggle('done', !on && l.classList.contains('on')); l.classList.toggle('on', on); if (!on) setTimeout(() => l.classList.remove('done'), 500) }
/** Change a document's details. If it's open, its own page does it, so that neither undoes the other's work. */
async function change(id: string, c: Partial<Meta>) {
  const page = tabs.find(t => t.id === id)?.frame.contentWindow as Inner | undefined
  if (page?.absorb) await page.absorb(c)
  else { const m = isSafe(id) ? await vault.get<Meta>(`meta:${id}`) : await getMeta(id); if (m) await (isSafe(id) ? vault.put(`meta:${id}`, { ...m, ...c }) : putMeta({ ...m, ...c })) }
  void refresh()
}
/** Have every open page write down what it is still holding. */
const flushAll = () => Promise.allSettled(tabs.map(t => (t.frame.contentWindow as Inner)?.flush?.()))
function show(t: Tab | null) {
  on = t
  if (t) t.used = Date.now()
  view.hidden = !!t
  for (const x of tabs) x.frame.classList.toggle('on', x === t)
  document.body.classList.toggle('reading', !!t); document.body.classList.remove('focus'); void weave()
  if (t) setTimeout(() => t.frame.contentWindow?.focus(), 50)
  drawTabs(); drawSide(); shield()
}
async function closeTab(t: Tab, quietly = false) {
  if (!quietly) await (t.frame.contentWindow as Inner)?.flush?.()
  const i = tabs.indexOf(t)
  if (i < 0) return
  tabs.splice(i, 1); t.frame.remove(); if (unsaved.delete(t.id)) native.unsaved(unsaved.size > 0)
  if (on === t) { const next = tabs[Math.min(i, tabs.length - 1)] ?? null; show(next); if (!next) void go(place) } else drawTabs()
}
function drawTabs() {
  $('tabs').replaceChildren(...tabs.map(t => {
    const name = t.title || 'Untitled', hem = t === on && t.hem, x = h('div', { class: `tab${t === on ? ' on' : ''}`, style: hem ? `--hem:${hem.image};--hem-size:${hem.size}` : undefined, role: 'tab', 'aria-selected': t === on, tabindex: t === on ? '0' : '-1', title: name, onclick: () => show(t), onauxclick: (e: MouseEvent) => { if (e.button === 1) void closeTab(t) }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') show(t) } },
      h('span', {}, name), iconButton('close', `Close ${name}`, e => { e.stopPropagation(); void closeTab(t) }))
    x.draggable = true
    x.addEventListener('dragstart', e => { e.dataTransfer!.setData('application/x-tab', t.id); e.dataTransfer!.effectAllowed = 'move' })
    x.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('application/x-tab')) e.preventDefault() })
    x.addEventListener('drop', e => { const from = tabs.find(y => y.id === e.dataTransfer!.getData('application/x-tab')); if (!from || from === t) return; e.preventDefault(); e.stopPropagation(); tabs = tabs.filter(y => y !== from); tabs.splice(tabs.indexOf(t) + (e.offsetX > x.offsetWidth / 2 ? 1 : 0), 0, from); drawTabs() })
    return x
  }), h('div', { class: 'drag' }), ...(on ? [lamp] : []), iconButton('plus', 'New', e => newMenu(e.currentTarget as HTMLElement), '⌘N'))
  glow()
}
/** A lamp that burns full while everything is on the disk, and low while something is still on its way there. */
const lamp = h('span', { id: 'lamp', class: 'lit', role: 'img', html: lampSvg(23) })
function glow() { const low = !!on && unsaved.has(on.id), says = low ? 'Saving…' : 'Everything is saved'; lamp.classList.toggle('low', low); lamp.title = says; lamp.setAttribute('aria-label', says) }

/* ---------- the side ---------- */

let shelves: string[] = []
/** The side folded down to a strip of icons. */
let slim = false
/** Fold the side, or spread it out again. The cloth is gathered over the words while the icons stay where they are. */
async function foldSide(to = !slim) {
  if (to === slim) return
  void kv.set({ side: to ? 'slim' : 'wide' })
  const root = document.documentElement, set = () => {
    slim = to; document.body.classList.toggle('slim', slim); sideTip(null); drawSide()
    // The page inside takes its new size at once, so that it moves together with the cloth.
    void $('stage').offsetWidth; (on?.frame.contentWindow as Inner | null | undefined)?.settle?.()
  }
  if (!lively() || document.hidden) return set()
  root.classList.add('folding')
  const t = document.startViewTransition(set)
  // Folded again before it is done, the first is cut short, which is nothing to complain of.
  t.ready.catch(() => {})
  await t.finished.catch(() => {}).finally(() => root.classList.remove('folding'))
}
/** What an icon is for, beside the strip. */
function sideTip(b: HTMLElement | null) {
  document.getElementById('sidetip')?.remove()
  if (!b || !slim) return
  const r = b.getBoundingClientRect(), t = h('div', { id: 'sidetip', role: 'tooltip', style: `top:${r.top + r.height / 2}px` }, h('b', {}, b.dataset.tip!), ...(b.dataset.te && look.telugu ? [h('i', { lang: 'te' }, b.dataset.te)] : []), ...(b.dataset.key ? [h('kbd', {}, b.dataset.key)] : []))
  document.body.append(t)
}
/** Folded, its buttons have no words of their own, so each says what it is when pointed at. */
function telling<T extends HTMLElement>(b: T, tip: string, key = '', te = ''): T {
  Object.assign(b.dataset, { tip, key, te })
  b.addEventListener('pointerenter', () => sideTip(b)); b.addEventListener('pointerleave', () => sideTip(null)); b.addEventListener('click', () => sideTip(null))
  b.addEventListener('focus', () => { if (b.matches(':focus-visible')) sideTip(b) }); b.addEventListener('blur', () => sideTip(null))
  if (slim) { b.removeAttribute('title'); b.setAttribute('aria-label', tip) }
  return b
}
/** Two letters for a shelf, from its first two words or from its only one. One is enough in Telugu, where a letter can carry several signs. */
function short(s: string) {
  const w = s.match(/[\p{L}\p{N}\p{M}]+/gu) ?? ['•'], letters = (x: string) => [...new Intl.Segmenter().segment(x)].map(g => g.segment)
  return /^[\x20-\x7f]+$/.test(w[0]) ? (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase() : letters(w[0])[0]
}
function drawSide() {
  const item = (icon: Icon, label: string, to: Place, key?: string, te = '') => {
    const now = !on && place.at === to.at && place.shelf === to.shelf && place.kind === to.kind
    return telling(h('button', { type: 'button', class: `go${now ? ' on' : ''}`, 'aria-current': now ? 'page' : undefined, title: key, onclick: () => { if (now && query) query = ''; void go(to) }, html: `${I[icon]}<span>${label}</span>${te ? `<small lang="te">${te}</small>` : ''}` }), label, key, te)
  }
  const shelf = (s: string) => {
    const b = item('shelf', '', { at: 'library', shelf: s }); b.lastElementChild!.textContent = b.dataset.tip = s; b.prepend(h('i', { class: 'ab', 'aria-hidden': 'true' }, short(s))); if (slim) b.setAttribute('aria-label', s)
    b.addEventListener('contextmenu', e => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, shelfMenu(s)) })
    b.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('application/x-doc')) { e.preventDefault(); b.classList.add('over') } })
    b.addEventListener('dragleave', () => b.classList.remove('over'))
    b.addEventListener('drop', async e => { const id = e.dataTransfer!.getData('application/x-doc'); b.classList.remove('over'); if (id) { e.preventDefault(); e.stopPropagation(); await change(id, { shelf: s }); toast(`Moved to ${s}.`) } })
    return b
  }
  const says = slim ? 'Open the side' : 'Fold the side away', knob = h('button', { type: 'button', id: 'fold', 'aria-label': says, 'aria-expanded': !slim, title: `${says}  ⌃⌘S`, html: I.side, onclick: () => void foldSide() })
  $('side').replaceChildren(
    knob, h('div', { id: 'pleats', 'aria-hidden': 'true' }), h('div', { class: 'mark' }, h('b', {}, NAME), h('i', { lang: 'te' }, 'కలం')),
    item('library', 'Library', { at: 'library' }, '⌘1', 'గ్రంథాలయం'), item('recall', 'Revise', { at: 'revise' }, '⌘2', 'పునశ్చరణ'), item('calendar', 'Calendar', { at: 'calendar' }, '⌘3', 'పంచాంగం'), item('journal', 'Journal', { at: 'journal' }, '⌘4', 'దినచర్య'), item('tijori', vault.open ? 'Tijori, open' : 'Tijori', { at: 'tijori' }, '⌘5', 'తిజోరీ'), item('guide', 'Culture', { at: 'guide' }, '⌘6', 'సంస్కృతి'),
    h('div', { class: 'heading' }, h('span', {}, 'Shelves '), telling(iconButton('plus', 'New shelf', () => void newShelf()), 'New shelf')),
    h('div', { class: 'shelves' }, ...shelves.map(shelf), ...(shelves.length ? [] : [h('p', {}, 'Make a shelf for each subject, then drag things onto it.')])),
    h('div', { class: 'foot' }, moonToday, telling(h('button', { type: 'button', class: 'go', title: 'For sums, floating over whatever is open  ⌥R', onmousedown: (e: Event) => e.preventDefault(), onclick: () => void rough(), html: `${I.rough}<span>Rough sheet</span>` }), 'Rough sheet', '⌥R'),
      telling(h('button', { type: 'button', class: 'go', title: 'Write on top of any app  ⌃⌥W', onclick: () => native.overlay(), html: `${I.screen}<span>Write on screen</span>` }), 'Write on top of any app', '⌃⌥W'), item('gear', 'Settings', { at: 'settings' }, '⌘,', 'అమరికలు')))
}
/** Tonight's Moon and today's Telugu date, always in sight. */
const moonToday = h('button', { type: 'button', class: 'go tonight', title: 'Open the calendar at today', onclick: () => void go({ at: 'calendar' }, false, dayOf()), onpointerenter: () => sideTip(moonToday), onpointerleave: () => sideTip(null) })
async function drawMoon() {
  const [{ dateIn, loadKept, placeNow }, { dayAt, dayOf: skyDay, lead }, { moonSvg }, { occasions }] = await Promise.all([import('../calendar/page'), import('../calendar/sky'), import('../calendar/moon'), import('../calendar/festivals')])
  await loadKept()
  const now = Date.now(), today = dayAt(now), d = skyDay(today, placeNow()), t = dateIn(d), feast = occasions(+today.slice(0, 4), placeNow()).find(f => f.day === today && f.what.rank === 1 && f.what.kind !== 'civil')
  moonToday.innerHTML = `${moonSvg(lead(now), 26)}<span><b lang="te">${feast?.what.te ?? t.te}</b><small>${feast ? `${feast.what.en} today` : t.en}</small></span>`
  Object.assign(moonToday.dataset, { tip: feast ? `${feast.what.en} today` : t.en, te: feast?.what.te ?? t.te })
  // On a great day the doorway is hung with mango leaves.
  $('thoranam').hidden = !feast
}
async function newShelf() {
  const r = await ask({ title: 'New shelf', text: 'A shelf holds everything on one subject.', fields: [{ name: 'name', label: 'Name', place: 'Digital Logic' }], go: 'Make shelf' }), n = r?.name.trim()
  if (!n) return
  shelves = [...new Set([...shelves, n])]; await kv.set({ shelves }); void go({ at: 'library', shelf: n })
}
const shelfMenu = (s: string): Choice[] => [
  { label: 'Rename shelf', icon: 'pen', run: async () => {
    const r = await ask({ title: 'Rename shelf', fields: [{ name: 'name', label: 'Name', value: s }], go: 'Rename' }), n = r?.name.trim()
    if (!n || n === s) return
    for (const m of await everything()) if (m.shelf === s) await change(m.id, { shelf: n })
    shelves = [...new Set(shelves.map(x => (x === s ? n : x)))]; await kv.set({ shelves }); void go({ at: 'library', shelf: n })
  } },
  { label: 'Remove shelf', hint: 'What’s on it stays in the library', icon: 'trash', danger: true, run: async () => { for (const m of await everything()) if (m.shelf === s) await change(m.id, { shelf: undefined }); shelves = shelves.filter(x => x !== s); await kv.set({ shelves }); void go({ at: 'library' }) } },
]

/* ---------- making things ---------- */

async function newMenu(at: HTMLElement | { x: number; y: number }) {
  const { TEMPLATES } = await import('./templates')
  menu(at, [
    { label: 'Note', hint: 'Type, write by hand, add pictures', icon: 'notes', key: '⌘N', run: () => void addNote() }, { label: 'Notebook', hint: 'Pages to write and type on', icon: 'library', key: '⇧⌘N', run: () => bookDialog() },
    { label: 'Open a PDF', hint: 'Write on it, add your own pages', icon: 'import', key: '⌘O', run: () => void choosePdf() }, { label: 'Today’s journal', icon: 'journal', key: '⌘J', run: () => openTab(pageFor(dayId(dayOf()))) }, { label: 'Private note', hint: 'Locked in Tijori', icon: 'lock', run: () => void addSafe() },
    '-', { title: 'Start a note from' }, ...TEMPLATES.map((t): Choice => ({ label: t.name, hint: t.hint, run: () => void addNote(t.id, t.name) })),
  ])
}
async function addNote(template?: string, title = '') { const m = await newNote({ title, shelf: place.at === 'library' ? place.shelf : undefined }); openTab(pageFor(m.id) + (template ? `&from=${template}` : '')) }
async function addSafe() { if (!vault.open) { await go({ at: 'tijori' }); return } const m = await newNote({}, true); openTab(pageFor(m.id)) }

function bookDialog() {
  const pick = { cloth: CLOTHS[Math.floor(Math.random() * CLOTHS.length)].id as Cloth, way: Math.floor(Math.random() * WAYS.length) }
  let paper: Paper = 'ruled'
  const cover = h('div', { class: 'book' }), name = h('input', { type: 'text', placeholder: 'Untitled notebook', 'aria-label': 'Title', maxlength: '80' }), cloths = h('div', { class: 'cloths' }), ways = h('div', { class: 'ways' }), papers = h('div', { class: 'papers' }), says = h('p', { class: 'says' })
  const draw = () => {
    cover.innerHTML = coverSvg(pick); cover.append(plate(name.value || 'Untitled notebook'))
    const c = CLOTHS.find(x => x.id === pick.cloth)!; says.textContent = `${c.name}. ${c.from}.`
    const w = WAYS[pick.way].c
    cloths.replaceChildren(...CLOTHS.map(x => { const t = clothTile(x.id); return h('button', { type: 'button', title: x.name, 'aria-label': x.name, 'aria-pressed': x.id === pick.cloth, onclick: () => { pick.cloth = x.id; draw() }, html: `<svg viewBox="0 0 90 60" preserveAspectRatio="xMidYMid slice"><defs><pattern id="n${x.id}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="scale(.55)">${tileSvg(t, w)}</pattern></defs><rect width="90" height="60" fill="${w[0]}"/><rect width="90" height="60" fill="url(#n${x.id})"/></svg>` }) }))
    ways.replaceChildren(...WAYS.map((y, i) => h('button', { type: 'button', title: y.name, 'aria-label': y.name, 'aria-pressed': i === pick.way, style: `background:linear-gradient(135deg, ${y.c[0]} 50%, ${y.c[1]} 50%)`, onclick: () => { pick.way = i; draw() } })))
  }
  papers.append(...PAPERS.map(p => { const c = h('canvas', { width: '132', height: '172' }); drawPaper(c.getContext('2d')!, p.id, 0.34, { w: PAGE.w * 0.5, h: PAGE.h * 0.46 }); return h('button', { type: 'button', 'aria-pressed': p.id === paper, onclick: (e: Event) => { paper = p.id; papers.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))) } }, c, p.label) }))
  name.addEventListener('input', () => { cover.querySelector('.plate')!.textContent = name.value || 'Untitled notebook' })
  const d = h('dialog', { class: 'newbook' }, h('form', { method: 'dialog' }, h('div', { class: 'left' }, cover, says), h('div', { class: 'right' }, h('h2', {}, 'New notebook'), h('label', { class: 'field' }, 'Title', name), h('h3', {}, 'Cloth'), cloths, ways, h('h3', {}, 'Paper'), papers,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'act', value: 'go' }, 'Make notebook')))))
  d.addEventListener('close', async () => {
    d.remove()
    if (d.returnValue !== 'go') return
    const m: Meta = { id: `book:${crypto.randomUUID().slice(0, 13)}`, kind: 'book', title: name.value.trim() || 'Untitled notebook', count: 0, updated: Date.now(), paper, pages: 1, cover: { ...pick }, shelf: place.at === 'library' ? place.shelf : undefined }
    await putMeta(m); openTab(pageFor(m.id))
  })
  draw(); document.body.append(d); d.showModal(); name.focus()
}
const plate = (t: string) => h('span', { class: 'plate' }, t)

async function choosePdf() {
  const got = await native.pick()
  if (got) return got.length ? bringIn(got.map(f => new File([f.bytes as BlobPart], f.name))) : undefined
  const i = h('input', { type: 'file', accept: '.pdf,application/pdf,.kalam,.zip,.json', multiple: true }); i.onchange = () => void bringIn([...(i.files ?? [])]); i.click()
}
async function bringIn(list: File[]) {
  let last: Meta | null = null, n = 0
  for (const f of list) {
    try {
      if (/\.(zip|kalam)$/i.test(f.name)) { const got = await takeIn(new Uint8Array(await f.arrayBuffer())); toast(`Brought in ${got.docs} document${got.docs === 1 ? '' : 's'}${got.locked ? '. Your private notes are in Tijori, under the password they were saved with.' : '.'}`); shelves = (await kv.get<string[]>('shelves')) ?? []; continue }
      if (/\.json$/i.test(f.name)) { toast(`Brought in ${many(await restore(await f.text()), 'page')} of ink.`); continue }
      const { keepPdf } = await import('../pages/document')
      last = await keepPdf(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.pdf$/i, ''), { shelf: place.at === 'library' ? place.shelf : undefined }); n++
    } catch (e) { const why = e as Error; toast(/Password/i.test(why.name) ? `“${f.name}” needs a password. Open it in Preview, save a copy without one, and bring that in.` : /Invalid|Format/i.test(why.name) ? `“${f.name}” is damaged, or isn’t really a PDF.` : why.message) }
  }
  await refresh()
  if (last && n === 1) openTab(pageFor(last.id)); else if (n) toast(`Added ${n} PDFs to your library.`)
}

/* ---------- the library ---------- */

let all: Meta[] = [], query = '', picked = new Set<string>(), asked = 0
const ago = (t: number) => { const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 7 ? new Date(t).toLocaleDateString('en-IN', { weekday: 'long' }) : new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d > 300 ? 'numeric' : undefined }) }
const many = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`
const nameOf = (m: Meta) => m.title || m.peek?.split('\n')[0].slice(0, 60) || (m.kind === 'note' ? 'Empty note' : 'Untitled')

const faces = new Map<string, Promise<string | null>>()
/** A small picture of a PDF's first page, made once and kept. */
function face(m: Meta): Promise<string | null> {
  const key = `${m.id}|${m.order?.[0] ?? 1}`
  let p = faces.get(key)
  if (!p) faces.set(key, (p = (async () => {
    let b = await files.get(`face:${key}`)
    if (!b) { const { firstPage } = await import('../pages/document'); b = await firstPage(m); await files.put(`face:${key}`, b) }
    return URL.createObjectURL(b)
  })().catch(() => null)))
  return p
}

function card(m: Meta): HTMLElement {
  const front = h('div', { class: `front ${m.kind}` }), c = coverOf(m)
  if (m.kind === 'book') { front.innerHTML = coverSvg(c); front.append(plate(nameOf(m))) } else if (m.kind === 'pdf') {
    const t = clothTile(c.cloth), w = WAYS[c.way % WAYS.length].c, id = `s${Math.random().toString(36).slice(2, 8)}`
    front.innerHTML = `<svg class="spine" preserveAspectRatio="none" aria-hidden="true"><defs><pattern id="${id}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="scale(.42)">${tileSvg(t, w)}</pattern></defs><rect width="100%" height="100%" fill="${w[0]}"/><rect width="100%" height="100%" fill="url(#${id})"/></svg>`
    const img = h('img', { alt: '', loading: 'lazy' }); front.append(img)
    void face(m).then(u => { if (u) { img.src = u; img.onload = () => front.classList.toggle('wide', img.naturalWidth > img.naturalHeight) } else front.classList.add('blank') })
  } else {
    const t = edgeTile('temple'), w = WAYS[c.way % WAYS.length].c, id = `e${Math.random().toString(36).slice(2, 8)}`
    front.innerHTML = `<svg class="hem" aria-hidden="true"><defs><pattern id="${id}" width="${t.w * 0.35}" height="14" patternUnits="userSpaceOnUse"><g transform="scale(.35)">${tileSvg(t, w)}</g></pattern></defs><rect width="100%" height="14" fill="${w[0]}"/><rect width="100%" height="14" fill="url(#${id})"/></svg>`
    front.append(h('p', {}, m.peek ?? (m.count ? 'Handwritten' : '')))
  }
  const pages = m.order?.length ?? m.pages ?? 1
  const small = m.kind === 'note' ? ago(m.updated) : m.kind === 'web' ? 'Web page, in Chrome' : `${many(pages, 'page')}, ${ago(m.updated)}`
  const el = h('article', { class: `card${picked.has(m.id) ? ' picked' : ''}`, 'data-id': m.id, draggable: 'true' }, h('button', { type: 'button', class: 'open', 'aria-label': `Open ${nameOf(m)}` }, front), h('div', { class: 'about' }, h('strong', { title: nameOf(m) }, nameOf(m)), h('small', {}, m.pinned ? h('span', { class: 'pin', html: I.pin }) : null, small)), iconButton('more', `More for ${nameOf(m)}`, e => menu(e.currentTarget as HTMLElement, cardMenu(m))))
  el.querySelector('.open')!.addEventListener('click', e => { const k = e as MouseEvent; if (k.metaKey || k.ctrlKey || k.shiftKey || picked.size) { if (!picked.delete(m.id)) picked.add(m.id); void go(place, true) } else { if (!tabs.some(t => t.id === m.id)) openBook(front, stage.getBoundingClientRect()); void openTab(pageFor(m.id)) } })
  el.addEventListener('contextmenu', e => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, cardMenu(m)) })
  el.addEventListener('dragstart', e => { e.dataTransfer!.setData('application/x-doc', m.id); e.dataTransfer!.effectAllowed = 'move' })
  return el
}

function cardMenu(m: Meta): (Choice | '-')[] {
  const safe = isSafe(m.id), set = (c: Partial<Meta>) => void change(m.id, c)
  return [
    { label: 'Open', icon: 'page', run: () => openTab(pageFor(m.id)) },
    { label: 'Rename', icon: 'pen', run: async () => { const r = await ask({ title: 'Rename', fields: [{ name: 'name', label: 'Title', value: m.title }], go: 'Rename' }); if (r?.name.trim()) set({ title: r.name.trim() }) } },
    { label: m.pinned ? 'Unpin' : 'Pin to the top', icon: 'pin', run: () => set({ pinned: !m.pinned || undefined }) },
    ...(safe ? [] : [{ label: 'Change the cloth', icon: 'border', run: () => clothDialog(m) } as Choice, { label: 'Move to a shelf', icon: 'shelf', run: () => { const at = document.querySelector<HTMLElement>(`[data-id="${CSS.escape(m.id)}"]`)!.getBoundingClientRect(); menu({ x: at.left + 20, y: at.top + 60 }, [...shelves.map((s): Choice => ({ label: s, checked: s === m.shelf, run: () => set({ shelf: s }) })), ...(m.shelf ? [{ label: 'Take it off the shelf', run: () => set({ shelf: undefined }) } as Choice] : []), { label: 'New shelf', icon: 'plus', run: async () => { const r = await ask({ title: 'New shelf', fields: [{ name: 'name', label: 'Name' }], go: 'Make shelf' }), n = r?.name.trim(); if (n) { shelves = [...new Set([...shelves, n])]; await kv.set({ shelves }); set({ shelf: n }) } } }]) } } as Choice,
      { label: 'Pick several', hint: 'Or hold ⌘ and click', icon: 'check', run: () => { picked.add(m.id); void go(place, true) } } as Choice]), '-',
    { label: 'Delete', icon: 'trash', danger: true, run: () => void drop([m]) },
  ]
}
function clothDialog(m: Meta) {
  const now = { ...coverOf(m) }, look = h('div', { class: 'book' }), cloths = h('div', { class: 'cloths' }), ways = h('div', { class: 'ways' })
  const draw = () => {
    look.innerHTML = coverSvg(now); look.append(plate(nameOf(m)))
    cloths.replaceChildren(...CLOTHS.map(x => { const t = clothTile(x.id), w = WAYS[now.way].c; return h('button', { type: 'button', title: x.name, 'aria-label': x.name, 'aria-pressed': x.id === now.cloth, onclick: () => { now.cloth = x.id; draw() }, html: `<svg viewBox="0 0 90 60" preserveAspectRatio="xMidYMid slice"><defs><pattern id="d${x.id}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="scale(.55)">${tileSvg(t, w)}</pattern></defs><rect width="90" height="60" fill="${w[0]}"/><rect width="90" height="60" fill="url(#d${x.id})"/></svg>` }) }))
    ways.replaceChildren(...WAYS.map((y, i) => h('button', { type: 'button', title: y.name, 'aria-label': y.name, 'aria-pressed': i === now.way, style: `background:linear-gradient(135deg, ${y.c[0]} 50%, ${y.c[1]} 50%)`, onclick: () => { now.way = i; draw() } })))
  }
  const d = h('dialog', { class: 'newbook' }, h('form', { method: 'dialog' }, h('div', { class: 'left' }, look), h('div', { class: 'right' }, h('h2', {}, 'Change the cloth'), cloths, ways, h('div', { class: 'row' }, h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'act', value: 'go' }, 'Use this cloth')))))
  d.addEventListener('close', () => { d.remove(); if (d.returnValue === 'go') void change(m.id, { cover: now }) })
  draw(); document.body.append(d); d.showModal()
}
async function drop(list: Meta[]) {
  const what = list.length === 1 ? `“${nameOf(list[0])}”` : many(list.length, 'document')
  if (!(await sure(`Delete ${what}?`, list.some(m => m.kind === 'pdf') ? 'Your ink and added pages go too. The PDF you brought in stays wherever it came from.' : 'This can’t be undone.', 'Delete'))) return
  for (const m of list) { const t = tabs.find(x => x.id === m.id); if (t) await closeTab(t, true); const c = view.querySelector(`.card[data-id="${CSS.escape(m.id)}"]`); if (c) await fold(c); await removeAll(m.id) }
  picked.clear(); void refresh()
}
async function combineThem() {
  const mine = all.filter(m => picked.has(m.id) && (m.kind === 'pdf' || m.kind === 'book')).sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }))
  const r = await ask({ title: 'Combine into one PDF', text: 'Only pages you’ve written on are used, each document behind its own title page.', fields: [{ name: 'name', label: 'Name', value: mine[0]?.shelf ? `${mine[0].shelf}, my notes` : 'My notes' }], go: 'Make PDF' })
  if (!r) return
  toast('Putting it together…')
  try { const { combine } = await import('../pages/document'), out = await combine(mine, r.name.trim() || 'My notes', () => {}); give(out.bytes, fileName(r.name.trim() || 'My notes', 'pdf')); toast(`Saved ${many(out.pages, 'page')} in Downloads.${out.skipped ? ` ${out.skipped} had no ink, so they were left out.` : ''}`); picked.clear(); void go(place) } catch (e) { toast((e as Error).message) }
}

async function library(keep: boolean) {
  all = (await everything()).filter(m => m.kind !== 'web')
  const { shelf, kind } = place, here = all.filter(m => (!shelf || m.shelf === shelf) && (!kind || m.kind === kind)).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || Math.max(b.updated, b.opened ?? 0) - Math.max(a.updated, a.opened ?? 0))
  const find = h('input', { type: 'search', id: 'search', placeholder: 'Search titles, notes and every PDF page', 'aria-label': 'Search', value: query })
  const kinds = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Show' }, ...([[undefined, 'Everything'], ['note', 'Notes'], ['book', 'Notebooks'], ['pdf', 'PDFs']] as const).map(([k, label]) => h('button', { type: 'button', 'aria-pressed': kind === k, onclick: () => void go({ ...place, kind: k }) }, label)))
  const grid = h('div', { class: 'grid' }), inside = h('div', { class: 'inside' })
  const fill = async () => {
    const q = query.trim().toLowerCase(), mine = ++asked, by = here.filter(m => !q || `${m.title} ${m.within ?? ''} ${(m.tags ?? []).map(t => `#${t}`).join(' ')} ${m.kind === 'note' ? m.peek ?? '' : ''}`.toLowerCase().includes(q))
    grid.replaceChildren(...by.map(card)); grid.hidden = !by.length; inside.replaceChildren()
    if (!q) return
    const found = await search(shelf ? here : all, q)
    if (mine !== asked) return
    inside.replaceChildren(...(found.length ? [h('h2', {}, 'Inside'), ...found.map(hit)] : by.length ? [] : [h('p', { class: 'none' }, `Nothing has “${query.trim()}” in it.`)]))
  }
  let wait = 0
  find.addEventListener('input', () => { query = find.value; clearTimeout(wait); wait = window.setTimeout(() => void fill(), 140) })
  find.addEventListener('keydown', e => { if (e.key === 'Escape') { query = find.value = ''; void fill(); find.blur() } })
  const title = h('h1', {}, shelf ?? 'Library', shelf ? null : h('small', { lang: 'te' }, 'గ్రంథాలయం')), head = h('header', { class: 'head' }, title, ...(shelf ? [iconButton('more', 'More for this shelf', e => menu(e.currentTarget as HTMLElement, shelfMenu(shelf)))] : []), h('div', { class: 'find', html: I.search }, find), h('button', { type: 'button', class: 'act', onclick: (e: Event) => void newMenu(e.currentTarget as HTMLElement) }, 'New'))
  const bulk = picked.size ? h('div', { class: 'bulk' }, h('b', {}, `${picked.size} picked`), h('button', { type: 'button', class: 'plain', disabled: !all.some(m => picked.has(m.id) && m.kind !== 'note'), onclick: () => void combineThem() }, 'Combine written pages into one PDF'), h('button', { type: 'button', class: 'plain', onclick: () => void drop(all.filter(m => picked.has(m.id))) }, 'Delete'), h('button', { type: 'button', class: 'plain', onclick: () => { picked.clear(); void go(place) } }, 'Done')) : kinds
  view.replaceChildren(head, ...(all.length ? [bulk, grid, inside] : [welcome()]))
  if (all.length && !here.length) grid.replaceWith(h('p', { class: 'none' }, shelf ? 'This shelf is empty. Drag something onto it from the library, or press New.' : 'Nothing of this kind yet. Press New to make one.'))
  await fill()
  if (keep) return
  view.scrollTop = 0
  // Read new PDFs while nothing else is going on, so search is ready before it is wanted.
  for (const m of all) { if (m.kind === 'pdf') await index(m).catch(() => {}); if (place.at !== 'library') break }
}
const hit = (f: Found) => h('button', { type: 'button', class: 'hit', onclick: () => openTab(pageFor(f.meta.id, f.meta.kind === 'pdf' || f.meta.typed || f.notes ? f.page : undefined)) }, h('strong', {}, nameOf(f.meta), f.meta.kind === 'pdf' || f.meta.typed || f.notes ? h('span', {}, `${f.notes ? 'your notes on ' : ''}${/^\d/.test(f.page) ? `page ${f.page}` : 'an added page'}${f.more ? `, and ${f.more} more` : ''}`) : null), h('small', {}, f.before, h('mark', {}, f.hit), f.after))

function welcome() {
  const big = (icon: Icon, label: string, text: string, run: () => void) => h('button', { type: 'button', class: 'start', onclick: run, html: I[icon] }, h('span', {}, h('b', {}, label), text))
  const books = h('div', { class: 'pile', 'aria-hidden': 'true' }, ...([['kalamkari', 2], ['ikat', 1], ['temple', 0]] as const).map(([cloth, way]) => h('div', { class: 'book', html: coverSvg({ cloth, way }) })))
  return h('div', { class: 'welcome' }, books, h('div', {}, h('h2', {}, 'What would you like to write in?'), big('import', 'Open a PDF', 'Write on your slides and add pages of your own.', () => void choosePdf()), big('library', 'Make a notebook', 'Choose its cloth and its paper.', bookDialog), big('notes', 'Start a note', 'Type, draw, and add pictures, links and formulas.', () => void addNote()), big('journal', 'Write today’s journal', 'A page for each day.', () => openTab(pageFor(dayId(dayOf()))))))
}

/* ---------- the journal ---------- */

let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
async function journal() {
  const [{ loadKept, monthsIn, placeNow }, { occasions }] = await Promise.all([import('../calendar/page'), import('../calendar/festivals')])
  await loadKept()
  const list = await entries(), by = new Map(list.map(m => [m.day!, m])), today = dayOf(), y = month.getFullYear(), feasts = new Map(occasions(y, placeNow()).filter(f => f.what.rank === 1).reverse().map(f => [f.day, f.what]))
  const move = (n: number) => { month = new Date(y, month.getMonth() + n, 1); void go(place, true) }
  const cal = h('div', { class: 'cal' }), first = month.getDay(), days = new Date(y, month.getMonth() + 1, 0).getDate()
  cal.append(...['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => h('span', { class: `dow${i ? '' : ' sun'}` }, d)))
  for (let i = 0; i < first; i++) cal.append(h('span'))
  for (let d = 1; d <= days; d++) {
    const day = dayOf(new Date(y, month.getMonth(), d)), m = by.get(day), r = rasa(m?.rasa), feast = feasts.get(day)
    cal.append(h('button', { type: 'button', class: `day${m ? ' has' : ''}${day === today ? ' today' : ''}${feast ? ' fete' : ''}`, disabled: day > today, style: r ? `--c:${r.c}` : undefined, title: [feast && `${feast.te}, ${feast.en}.`, r && `${r.name}.`, m?.peek?.slice(0, 90)].filter(Boolean).join(' ') || undefined, 'aria-label': `${dateOf(day).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}${m ? ', written' : ''}`, onclick: () => openTab(pageFor(dayId(day))) }, String(d)))
  }
  const recent = [...list].sort((a, b) => b.day!.localeCompare(a.day!)).slice(0, 12)
  let run = 0
  for (const d = new Date(); ; d.setDate(d.getDate() - 1)) { const k = dayOf(d); if (by.has(k)) run++; else if (k !== today) break }
  view.replaceChildren(h('header', { class: 'head' }, h('h1', {}, 'Journal', h('small', { lang: 'te' }, 'దినచర్య')), h('span', { class: 'fill' }), run > 1 ? h('p', { class: 'run' }, `${run} days in a row`) : null, h('button', { type: 'button', class: 'act', onclick: () => openTab(pageFor(dayId(today))) }, by.has(today) ? 'Carry on with today' : 'Write today')),
    garland(y, by, today),
    h('div', { class: 'two' }, h('section', {}, h('div', { class: 'month' }, h('h2', {}, month.toLocaleDateString('en-IN', { month: 'long' }), ' ', String(y), h('small', { lang: 'te' }, monthsIn(dayOf(month), days).map(m => `${m.extra ? 'అధిక ' : ''}${m.name.te}`).join(', '))), iconButton('back', 'Previous month', () => move(-1)), iconButton('forth', 'Next month', () => move(1))), cal,
      h('div', { class: 'key' }, ...RASAS.map(r => h('span', { title: r.means, style: `--c:${r.c}` }, h('i'), r.name)))),
      h('section', { class: 'days' }, ...(recent.length ? recent.map(m => h('button', { type: 'button', class: 'entry', style: `--c:${rasa(m.rasa)?.c ?? 'transparent'}`, onclick: () => openTab(pageFor(m.id)) }, h('b', {}, dateOf(m.day!).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })), h('p', {}, m.peek ?? (m.count ? 'Written by hand' : rasa(m.rasa)?.means ?? '')))) : [h('p', { class: 'none' }, 'Your days will be listed here. Write a line today, and choose the feeling it had.')]))))
}
let strung: Set<string> | null = null
/** The year as a garland: a marigold for each day written, a bud for each that wasn't. */
function garland(y: number, by: Map<string, Meta>, today: string) {
  const W = 1000, n = new Date(y, 1, 29).getMonth() === 1 ? 366 : 365, swags = 6, out: string[] = []
  const at = (i: number) => { const t = (i + 0.5) / n, s = t * swags, u = s - Math.floor(s); return { x: 14 + t * (W - 28), y: 16 + 74 * (1 - (2 * u - 1) ** 2) } }
  out.push(`<path d="M${Array.from({ length: n }, (_, i) => { const p = at(i); return `${p.x.toFixed(1)} ${p.y.toFixed(1)}` }).join('L')}" fill="none" stroke="var(--rule)" stroke-width="1.4"/>`)
  for (let i = 0; i < n; i++) {
    const day = dayOf(new Date(y, 0, i + 1)), m = by.get(day), p = at(i), c = rasa(m?.rasa)?.c ?? '#f0a01e'
    if (!m) { if (day <= today) out.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="1.1" fill="var(--dim)" opacity=".55"/>`); continue }
    const petals = Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * 6.283; return `<circle cx="${(p.x + Math.cos(a) * 4.1).toFixed(1)}" cy="${(p.y + Math.sin(a) * 4.1).toFixed(1)}" r="2.1"/>` }).join('')
    out.push(`<g data-day="${day}" fill="${c}" stroke="rgb(27 33 66 / .35)" stroke-width=".35" style="cursor:pointer"><title>${dateOf(day).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}</title>${petals}<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4"/></g>`)
  }
  for (let s = 0; s <= swags; s++) { const x = 14 + (s / swags) * (W - 28); out.push(`<path d="M${x} 14c-5 7-5 17 0 26c5-9 5-19 0-26z" fill="#2f7d43"/><path d="M${x} 16v20" stroke="#fff" stroke-width=".6" opacity=".5"/>`) }
  const el = h('div', { class: 'garland', role: 'img', 'aria-label': `${[...by.keys()].filter(k => k.startsWith(String(y))).length} days written in ${y}`, html: `<svg viewBox="0 0 ${W} 104">${out.join('')}</svg>` })
  el.addEventListener('click', e => { const g = (e.target as Element).closest<SVGElement>('[data-day]'); if (g) openTab(pageFor(dayId(g.dataset.day!))) })
  // The garland is strung once; after that, only a day just written opens.
  if (lively()) {
    if (!strung) el.animate([{ clipPath: 'inset(-20px 100% -20px 0)' }, { clipPath: 'inset(-20px 0 -20px 0)' }], { duration: 1000, easing: 'cubic-bezier(.3,.5,.2,1)' })
    else for (const g of el.querySelectorAll<SVGElement>('[data-day]')) if (!strung.has(g.dataset.day!)) { g.style.transformBox = 'fill-box'; g.style.transformOrigin = 'center'; g.animate([{ transform: 'scale(0) rotate(-90deg)' }, { transform: 'scale(2.6) rotate(20deg)', offset: 0.55 }, { transform: 'none' }], { duration: 1100, delay: 250, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }) }
  }
  strung = new Set([...(strung ?? []), ...by.keys()])
  return el
}

/* ---------- tijori ---------- */

const door = `<svg viewBox="0 0 260 280" class="door" aria-hidden="true"><defs><linearGradient id="iron" x2="0" y2="1"><stop stop-color="#3c4a63"/><stop offset="1" stop-color="#232c40"/></linearGradient><radialGradient id="brass"><stop stop-color="#ffe9ae"/><stop offset=".55" stop-color="#d9a441"/><stop offset="1" stop-color="#93641b"/></radialGradient><radialGradient id="glow"><stop stop-color="#ffb94a" stop-opacity=".75"/><stop offset="1" stop-color="#ffb94a" stop-opacity="0"/></radialGradient></defs><rect x="26" y="254" width="34" height="18" rx="3" fill="#1b2233"/><rect x="200" y="254" width="34" height="18" rx="3" fill="#1b2233"/><rect x="8" y="8" width="244" height="250" rx="9" fill="#1b2233"/><rect x="18" y="18" width="224" height="230" rx="5" fill="#2a1420"/><ellipse cx="130" cy="120" rx="104" ry="100" fill="url(#glow)"/><path d="M26 128h208M26 214h208" stroke="#8a5a2b" stroke-width="7"/>${[[52, '#b0135a', 52], [68, '#22306b', 60], [84, '#2f7d43', 46], [180, '#c2580e', 56], [196, '#6b3590', 48]].map(([x, c, t]) => `<rect x="${x}" y="${210 - +t}" width="14" height="${t}" rx="1.5" fill="${c}"/><path d="M${x} ${216 - +t}h14" stroke="#ffd98a" stroke-width="2"/>`).join('')}<path d="M112 206c5 3 11 4 18 4s13-1 18-4c-1 8-9 12-18 12s-17-4-18-12z" fill="#d9a441" transform="translate(0 -6)"/><path d="M130 172c6 8 7.500 12 7.500 16a7.500 7.500 0 0 1-15 0c0-4 1.500-8 7.500-16z" fill="#ffd27a" transform="translate(0 6)"/><g class="leafdoor"><rect x="18" y="18" width="224" height="230" rx="5" fill="url(#iron)"/><rect x="30" y="30" width="200" height="206" rx="3" fill="none" stroke="#d9a441" stroke-width="2.5"/>${[[24, 24], [236, 24], [24, 242], [236, 242], [130, 24], [130, 242], [24, 133], [236, 133]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.6" fill="url(#brass)"/>`).join('')}<g class="wheel"><circle cx="130" cy="140" r="43" fill="none" stroke="url(#brass)" stroke-width="7"/>${Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * 6.283, x = Math.cos(a), y = Math.sin(a); return `<path d="M${130 + x * 12} ${140 + y * 12}L${130 + x * 58} ${140 + y * 58}" stroke="#d9a441" stroke-width="5" stroke-linecap="round"/><circle cx="${130 + x * 59}" cy="${140 + y * 59}" r="6.5" fill="url(#brass)"/>` }).join('')}<circle cx="130" cy="140" r="17" fill="url(#brass)"/></g><path d="M100 58c10-15 50-15 60 0c-8 13-52 13-60 0z" fill="none" stroke="#d9a441" stroke-width="2.2"/><path d="M130 47v22M116 51c-1 6-1 9 0 14M144 51c1 6 1 9 0 14" stroke="#d9a441" stroke-width="1.6"/></g></svg>`
async function tijori() {
  if (vault.open) {
    const list = await safeNotes()
    view.replaceChildren(h('header', { class: 'head' }, h('h1', {}, 'Tijori', h('small', { lang: 'te' }, 'తిజోరీ')), h('span', { class: 'fill' }), h('button', { type: 'button', class: 'plain', onclick: () => void lock() }, 'Lock'), h('button', { type: 'button', class: 'act', onclick: () => void addSafe() }, 'New private note')),
      ...(list.length ? [h('div', { class: 'grid' }, ...list.map(card))] : [h('p', { class: 'none' }, 'Nothing here yet. What you write in Tijori is encrypted, and never shows up in search.')]))
    return
  }
  const made = await vault.made(), touch = made && (await vault.touch()), hint = await vault.hint(), bad = h('p', { class: 'bad', role: 'alert' })
  const pass = h('input', { type: 'password', name: 'password', autocomplete: made ? 'current-password' : 'new-password', 'aria-label': made ? 'Password' : undefined, placeholder: made ? 'Password' : '' })
  const busy = async (f: () => Promise<void>) => { bad.textContent = ''; view.classList.add('busy'); try { await f(); view.querySelector('.door')?.classList.add('opening'); if (lively()) await new Promise(r => setTimeout(r, 900)); await go({ at: 'tijori' }) } catch (e) { bad.textContent = (e as Error).message; pass.select() } finally { view.classList.remove('busy') } }
  const useTouch = () => void busy(() => vault.unlockTouch())
  if (made) {
    const form = h('form', {}, h('h1', {}, 'Tijori is locked'), h('div', { class: 'enter' }, pass, h('button', { class: 'act' }, 'Open')), touch ? h('button', { type: 'button', class: 'plain touch', onclick: useTouch, html: `${I.finger}<span>Use Touch ID</span>` }) : null, hint ? h('p', { class: 'says' }, `Hint: ${hint}`) : null, bad)
    form.addEventListener('submit', e => { e.preventDefault(); void busy(() => vault.unlock(pass.value)) })
    view.replaceChildren(h('div', { class: 'safe' }, h('div', { html: door }), form)); pass.focus()
    if (touch) useTouch()
    return
  }
  const can = await native.touchReady(), again = h('input', { type: 'password', autocomplete: 'new-password' }), clue = h('input', { type: 'text', placeholder: 'Only something you would understand' }), finger = h('input', { type: 'checkbox', checked: can, disabled: !can })
  const form = h('form', {}, h('h1', {}, 'Set up Tijori'), h('p', {}, 'A place for thoughts that are only yours. Everything in it is encrypted on this Mac.'), h('label', { class: 'field' }, 'Choose a password', pass), h('label', { class: 'field' }, 'Type it again', again), h('label', { class: 'field' }, 'Hint, if you want one', clue),
    h('label', { class: 'tick' }, finger, h('span', {}, 'Open with Touch ID as well', can ? null : h('small', {}, 'This Mac doesn’t offer it right now.'))), h('p', { class: 'warn' }, 'If you forget this password and can’t use Touch ID, nobody can open Tijori, not even the app. Keep it somewhere safe.'), bad, h('button', { class: 'act' }, 'Make my Tijori'))
  form.addEventListener('submit', e => {
    e.preventDefault()
    if (pass.value.length < 6) { bad.textContent = 'Use at least 6 characters. A short sentence is easy to remember and hard to guess.'; return pass.focus() }
    if (pass.value !== again.value) { bad.textContent = 'Those two don’t match.'; return again.select() }
    if (clue.value && clue.value.toLowerCase().includes(pass.value.toLowerCase())) { bad.textContent = 'The hint gives the password away.'; return clue.select() }
    void busy(() => vault.create(pass.value, finger.checked, clue.value.trim() || undefined))
  })
  view.replaceChildren(h('div', { class: 'safe' }, h('div', { html: door }), form)); pass.focus()
}
/** Save and close every private note, then forget the key. */
async function lock() {
  if (!vault.open) return
  const mine = tabs.filter(t => isSafe(t.id)), was = on && isSafe(on.id)
  for (const t of mine) await closeTab(t)
  vault.lock()
  if (was || (!on && place.at === 'tijori')) { show(null); void go({ at: 'tijori' }) } else drawSide()
}
const shield = () => native.shield(vault.open && (on ? isSafe(on.id) : place.at === 'tijori'))

/* ---------- settings ---------- */

let look: Look = LOOK, away = 5
async function settings() {
  const set = async (l: Partial<Look>) => { look = { ...look, ...l }; wear(look); void weave(); await kv.set({ look }); void go(place, true) }
  const group = (title: string, ...k: (Node | null)[]) => h('section', { class: 'group' }, h('h2', {}, title), ...k), made = await vault.made(), can = await native.touchReady(), touch = made && (await vault.touch())
  const seg = <T extends string | number>(label: string, opts: [T, string][], now: T, f: (v: T) => void) => h('div', { class: 'line' }, h('span', {}, label), h('div', { class: 'kinds', role: 'group', 'aria-label': label }, ...opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': v === now, onclick: () => f(v) }, t))))
  const lotus = (label: string, hint: string, now: boolean, f: (v: boolean) => void) => h('label', { class: 'line' }, h('span', {}, label, h('small', {}, hint)), h('input', { type: 'checkbox', class: 'lotus', checked: now, onchange: (e: Event) => { const v = (e.target as HTMLInputElement).checked; setTimeout(() => f(v), 260) } }))
  const act = (label: string, hint: string, button: string, run: () => void) => h('div', { class: 'line' }, h('span', {}, label, h('small', {}, hint)), h('button', { type: 'button', class: 'plain', onclick: run }, button))
  view.replaceChildren(h('header', { class: 'head' }, h('h1', {}, 'Settings', h('small', { lang: 'te' }, 'అమరికలు'))),
    group('Look', seg('Day or night', [['auto', 'Match the Mac'], ['light', 'Day'], ['dark', 'Night']], look.night, v => void set({ night: v })), h('div', { class: 'line' }, h('span', {}, 'Drape', h('small', {}, WAYS[look.way].name)), h('div', { class: 'ways' }, ...WAYS.map((w, i) => h('button', { type: 'button', title: w.name, 'aria-label': w.name, 'aria-pressed': i === look.way, style: `background:linear-gradient(135deg, ${w.c[0]} 50%, ${w.c[1]} 50%)`, onclick: () => void set({ way: i }) })))),
      lotus('Small animations', 'A block print when you press, borders that weave themselves', look.lively, v => void set({ lively: v })), lotus('Telugu beside English', 'Names of places in the app, in both', look.telugu, v => void set({ telugu: v }))),
    native.canRead ? group('Slides that are pictures', lotus('Read the words in them', 'So you can find and copy what they say. The Mac does it by itself, and nothing leaves it.', (await kv.get('eyes')) !== false, v => void kv.set({ eyes: v }))) : '',
    group('Tijori', ...(made ? [
      seg('Lock itself after', [[1, '1 minute'], [5, '5 minutes'], [15, '15 minutes'], [60, '1 hour']], away, v => { away = v; void kv.set({ away }); void go(place, true) }),
      act('Password', 'Your notes stay as they are. Only the lock changes.', 'Change password', async () => { const r = await ask({ title: 'Change password', fields: [{ name: 'old', label: 'Current password', type: 'password' }, { name: 'next', label: 'New password', type: 'password' }, { name: 'again', label: 'New password again', type: 'password' }, { name: 'hint', label: 'New hint, if you want one' }], go: 'Change password' }); if (!r) return; if (r.next.length < 6) return toast('Use at least 6 characters.'); if (r.next !== r.again) return toast('The new passwords don’t match.'); try { await vault.change(r.old, r.next, r.hint.trim() || undefined); toast('Password changed.') } catch (e) { toast((e as Error).message) } }),
      ...(can ? [act('Touch ID', touch ? 'On' : 'Off', touch ? 'Turn off' : 'Turn on', async () => { const r = await ask({ title: touch ? 'Turn off Touch ID' : 'Turn on Touch ID', fields: [{ name: 'p', label: 'Password', type: 'password' }], go: touch ? 'Turn off' : 'Turn on' }); if (!r) return; try { await vault.setTouch(r.p, !touch); void go(place, true) } catch (e) { toast((e as Error).message) } })] : [])]
      : [act('Private notes', 'A locked place for your own thoughts.', 'Set up', () => void go({ at: 'tijori' }))])),
    group('Copies', act('Save a full copy', 'Everything in one file: notes, PDFs, pictures and ink. Tijori stays locked inside it.', 'Save a copy', async () => { toast('Gathering everything…'); try { await flushAll(); give(await fullCopy(), fileName(dated(NAME), 'kalam'), 'application/zip'); toast('Saved in Downloads. Keep it on another disk.') } catch (e) { toast((e as Error).message) } }),
      act('Safety copies', 'Kalam also keeps the last three full copies by itself.', 'Show them', () => native.showCopies()),
      act('Bring a copy in', 'From another Mac, or from Screen Writer in Chrome. Nothing you have is replaced.', 'Choose a file', () => void choosePdf())),
    group('Chrome', h('p', {}, 'Screen Writer in Chrome writes on any web page. To bring its notebooks and PDFs here, open its library, choose “Save a full copy”, then bring that file in above.')),
    group('Keys', h('dl', { class: 'keys' }, ...([['⌘N', 'New note'], ['⇧⌘N', 'New notebook'], ['⌘O', 'Open a PDF'], ['⌘J', 'Today’s journal'], ['⌘2', 'Revise'], ['⌘3', 'Calendar'], ['⌘6', 'Culture'], ['⌘F', 'Search'], ['⌘L', 'Lock Tijori'], ['⌘W', 'Close this tab'], ['⌃⇥', 'Next tab'], ['⌃⌘S', 'Fold the side, or open it'], ['⌘E', 'Pen in a note'], ['⌃⌥W', 'Write on the screen, from any app'], ['⌥R', 'Rough sheet'], ['⌃⌥R', 'Rough sheet over any app']]).flatMap(([k, v]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, v)]))),
    group('About', act(`${NAME} ${VERSION}`, 'Everything stays on this Mac. No account, no server, no tracking.', 'Show licences', async () => {
      const text = await (await fetch('licences.txt')).text(), d = h('dialog', { class: 'licences' }, h('h2', {}, 'Built with'), h('p', {}, 'The fonts, libraries and map in this app, and the terms their makers share them on.'), h('pre', { tabindex: '0' }, text), h('div', { class: 'row' }, h('button', { type: 'button', class: 'act', onclick: () => d.close() }, 'Close')))
      d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal()
    })))
}

/* ---------- moving about ---------- */

let read = 0
async function go(to: Place, keep = false, day?: string) {
  const moved = to.at !== place.at, behind = !!on
  if (moved && place.at === 'guide') read = view.scrollTop
  place = to; inRoom(to.at)
  if (!keep) { picked.clear(); if (on) show(null) }
  if (to.at !== 'library') query = ''
  const y = view.scrollTop
  // A story that is being read stays as it is while something else is saved, or a notebook is in front. Choosing Culture once more leads out of it.
  const stay = to.at === 'guide' && !moved && (keep || behind) && !!view.querySelector('.tale, .walks')
  if (!stay) await { library: () => library(keep), revise: revision, calendar: () => almanac(day), journal, tijori, guide: () => culture(!moved && !keep), settings }[to.at]()
  if (moved || !$('ground').firstChild) { $('ground').innerHTML = groundSvg(GROUNDS[to.at]); void weave() }
  view.scrollTop = keep || stay ? y : moved && view.querySelector('.tale') ? read : 0
  drawSide(); shield()
}
const GROUNDS: Record<Room, Ground> = { library: 'vine', revise: 'thread', calendar: 'muggu', journal: 'bathukamma', tijori: 'thread', guide: 'vine', settings: 'river' }
async function revision() {
  const { revise } = await import('./revise')
  await revise({ view, shelves, stay: () => place.at === 'revise', open: href => void openTab(href), async amend(id, key, card, c) { const t = tabs.find(x => x.id === id); return !!(await (t?.frame.contentWindow as Inner | null)?.amendNote?.(key, card, c)) } })
}
async function almanac(day?: string) {
  const { calendar } = await import('../calendar/page')
  await calendar({ view, openDay: d => void openTab(pageFor(dayId(d))), written: async () => new Set((await entries()).map(m => m.day!)), async keep(bytes, title) { const { keepPdf } = await import('../pages/document'), m = await keepPdf(bytes, title, { cover: { cloth: 'gadwal', way: 2 } }); void openTab(pageFor(m.id)) } }, day ? { tab: 'month', day } : undefined)
}
async function culture(out: boolean) {
  const { guide } = await import('../guide/page')
  await guide({ view, async book(o) { const m: Meta = { id: `book:${crypto.randomUUID().slice(0, 13)}`, kind: 'book', title: o.title, count: 0, updated: Date.now(), paper: o.paper ?? 'ruled', pages: 1, cover: o.cloth ?? { cloth: 'muggu', way: 5 } }; await putMeta(m); void openTab(pageFor(m.id)) } }, out ? '' : undefined)
}
let again = 0
async function refresh() { clearTimeout(again); again = window.setTimeout(async () => { shelves = (await kv.get<string[]>('shelves')) ?? []; if (!on) await go(place, true); drawSide() }, 60) }

/** Weave the border between the side and the page. A new pattern comes in from the top, a row at a time. */
async function weave() {
  // In a document the edge takes that document's own cloth; elsewhere, the room's.
  if (on && !on.cloth) { const m = isSafe(on.id) ? undefined : await getMeta(on.id), c = m ? coverOf(m) : coverFor(on.id); on.cloth = { border: EDGE_OF[c.cloth], way: c.way }; on.hem = edge(on.cloth.border, WAYS[c.way % WAYS.length].c, 6); drawTabs() }
  const border = on?.cloth?.border ?? ROOMS[place.at], w = WAYS[(on?.cloth?.way ?? look.way) % WAYS.length].c, e = edge(border, [w[1], w[3], w[2], w[0]], 16, true), key = `${border}|${on?.cloth?.way ?? look.way}`, box = $('weave')
  dressIn({ border: ROOMS[place.at] })
  if (box.dataset.key === key) return
  box.dataset.key = key
  const next = h('div', { style: `background-image:${e.image};background-size:${e.size}` }), was = [...box.children]
  box.append(next)
  const clear = () => was.forEach(x => x.remove())
  if (was.length && lively()) void next.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 520, easing: 'steps(60)' }).finished.then(clear); else clear()
}

function keys(e: KeyboardEvent) {
  const k = e.key.toLowerCase(), mod = e.metaKey || (e.ctrlKey && !/mac/i.test(navigator.platform))
  if (e.ctrlKey && k === 'tab') { e.preventDefault(); if (tabs.length) { const i = on ? tabs.indexOf(on) : -1; show(tabs[(i + (e.shiftKey ? tabs.length - 1 : 1) + tabs.length) % tabs.length]) } return }
  // By its place on the keyboard, because with Option held the letter is another one.
  if (e.altKey && !mod && !e.ctrlKey && !e.shiftKey && e.code === 'KeyR') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) void rough(); return }
  if (e.ctrlKey && e.metaKey && k === 's') { e.preventDefault(); return void foldSide() }
  // With a PDF or a notebook open this key belongs to its notes. It used to fold the side as well.
  if (k === '\\' && on && !/^(safe-)?(note|day):/.test(on.id)) return
  if (!mod || e.altKey) return
  const does: Record<string, () => void> = {
    n: () => (e.shiftKey ? bookDialog() : void addNote()), o: () => void choosePdf(), j: () => openTab(pageFor(dayId(dayOf()))), w: () => { if (on) void closeTab(on); else window.close() }, ',': () => void go({ at: 'settings' }), '1': () => void go({ at: 'library' }), '2': () => void go({ at: 'revise' }), '3': () => void go({ at: 'calendar' }), '4': () => void go({ at: 'journal' }), '5': () => void go({ at: 'tijori' }), '6': () => void go({ at: 'guide' }), '\\': () => void foldSide(),
    ...(vault.open && { l: () => void lock() }), ...(!on && { f: async () => { if (place.at !== 'library') await go({ at: 'library' }); $('search').focus() } }),
  }
  if (does[k]) { e.preventDefault(); e.stopPropagation(); does[k]() }
}
let stirred = Date.now()
/** Pages in tabs are windows of their own, so each has to be told to pass these on. */
function listen(w: Window) {
  w.addEventListener('keydown', keys)
  if (w !== window) {
    // The rough sheet floats over the tabs, and has the keys while the pointer is on it.
    for (const t of ['keydown', 'keyup'] as const) w.addEventListener(t, e => sheet?.hear(e), true)
    const mine = (e: Event) => !(e.target as Element).closest?.('[data-screen-writer=rough]')
    w.addEventListener('pointerdown', e => { if (mine(e)) sheet?.left() }, true)
    w.addEventListener('pointermove', e => { if (mine(e) && sheet?.release()) back() }, { capture: true, passive: true })
  }
  for (const t of ['pointerdown', 'pointermove', 'keydown', 'wheel']) w.addEventListener(t, () => { stirred = Date.now() }, { passive: true, capture: true })
  w.addEventListener('dragover', dragging); w.addEventListener('drop', dropped)
  // Writing on a page holds back the browser's own answer to a press, so after the rough sheet the page has to be given the keyboard here.
  if (w !== window) w.addEventListener('pointerdown', () => { if (document.activeElement?.localName !== 'iframe') w.focus() }, { passive: true, capture: true })
}
const dragging = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files') && !(e.target as Element).closest?.('.tiptap, #stage.reader')) { e.preventDefault(); $('dropping').hidden = false } }
const dropped = (e: DragEvent) => { $('dropping').hidden = true; const f = [...(e.dataTransfer?.files ?? [])]; if (f.length && !e.defaultPrevented) { e.preventDefault(); void bringIn(f) } }

addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data?.kalam) return
  const { kalam: what, arg } = e.data as { kalam: string; arg: never }, t = tabs.find(x => x.frame.contentWindow === e.source)
  if (what === 'open') openTab(arg)
  else if (what === 'title' && t) { t.title = (arg as { title: string }).title; if (t === on) loom(false); drawTabs() }
  else if (what === 'changed') void refresh()
  else if (what === 'read') reread(arg)
  else if (what === 'cloth' && t) { const c = arg as Cover; t.cloth = { border: EDGE_OF[c.cloth], way: c.way }; t.hem = edge(t.cloth.border, WAYS[c.way % WAYS.length].c, 6); if (t === on) { drawTabs(); void weave() } }
  else if (what === 'calendar') void go({ at: 'calendar' }, false, arg)
  else if (what === 'unsaved' && t) { if (arg) unsaved.add(t.id); else unsaved.delete(t.id); native.unsaved(unsaved.size > 0); glow() }
  else if (what === 'gone' && t) void closeTab(t, true).then(refresh)
  else if (what === 'rough') void rough()
  else if (what === 'home') void go(place.at === 'library' ? place : { at: 'library' })
  else if (what === 'lock') void lock()
  else if (what === 'focus') document.body.classList.toggle('focus', !!arg)
  else if (what === 'new') void (arg === 'book' ? bookDialog() : addNote())
})

/** A picture becomes a note of its own. */
async function noteOf(picture: Blob, title: string) {
  const m = await newNote({ title }), box = boxFor(m.id), src = await box.addFile(picture)
  await box.save(m, { doc: { type: 'doc', content: [{ type: 'picture', attrs: { src } }, { type: 'paragraph' }] }, items: [] }, m.title)
  openTab(pageFor(m.id))
}
const moment = () => new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** Every few days, if anything has changed, set a full copy aside. */
async function safety() {
  const last = (await kv.get<number>('copied')) ?? 0, newest = Math.max(0, ...(await everything()).map(m => m.updated), ...(await entries()).map(m => m.updated))
  if (Date.now() - last < 3 * 864e5 || newest <= last) return
  let size = 0
  for (const f of await files.keys()) size += (await files.get(f))?.size ?? 0
  // Past this it would take more memory than it is worth; the person can still save one by hand.
  if (size > 600e6) return
  await native.keepCopy(await fullCopy()); await kv.set({ copied: Date.now() })
}

async function main() {
  slim = (await kv.get<string>('side')) === 'slim'; document.body.classList.toggle('slim', slim)
  $('weave').addEventListener('click', () => void foldSide())
  shelves = (await kv.get<string[]>('shelves')) ?? []; away = (await kv.get<number>('away')) ?? 5
  look = await dress(); void weave(); enliven()
  listen(window); addEventListener('dragleave', e => { if (!e.relatedTarget) $('dropping').hidden = true })
  drawTabs(); await go({ at: 'library' })
  setInterval(() => { if (vault.open && Date.now() - stirred > away * 60e3) void lock() }, 5000)
  native.on(async (what, arg) => {
    if (what === 'sleep') void lock()
    else if (what === 'tales' || what === 'pictures') void import('../guide/page').then(g => g.news(what, arg))
    // The Mac asks before closing the window on something unsaved.
    else if (what === 'closing') { await flushAll(); native.settled() }
    else if (what === 'file') { const f = arg as { name: string; bytes: Uint8Array }; void bringIn([new File([f.bytes as BlobPart], f.name)]) }
    else if (what === 'picture') {
      await noteOf(new Blob([arg as BlobPart], { type: 'image/png' }), `Screen, ${moment()}`)
    } else if (what === 'do') ({ note: () => void addNote(), book: bookDialog, open: () => void choosePdf(), today: () => openTab(pageFor(dayId(dayOf()))), close: () => { if (on) void closeTab(on) }, library: () => void go({ at: 'library' }), revise: () => void go({ at: 'revise' }), calendar: () => void go({ at: 'calendar' }), journal: () => void go({ at: 'journal' }), tijori: () => void go({ at: 'tijori' }), guide: () => void go({ at: 'guide' }), settings: () => void go({ at: 'settings' }), lock: () => void lock(), rough: () => void rough(), side: () => void foldSide() } as Record<string, () => void>)[arg as string]?.()
  })
  const start = new URLSearchParams(location.search).get('open')
  if (start) openTab(start)
  setTimeout(() => void safety().catch(() => {}), 90e3)
  // Keep what we store from being cleared if the disk runs low.
  void navigator.storage?.persist?.()
  document.body.classList.add('ready')
  void drawMoon(); setInterval(() => void drawMoon(), 30 * 60e3)
}
void main()
export { coverFor }
