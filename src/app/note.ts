import { Editor, type JSONContent } from '@tiptap/core'
import { closeHistory, undoDepth } from '@tiptap/pm/history'
import type { Node as Doc } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'
import { CLOTHS, clothTile, EDGE_OF, groundSvg, tileSvg, WAYS } from '../core/cloth'
import { setPrint } from '../core/anchor'
import { setPictures } from '../core/paint'
import type { Item } from '../core/types'
import { Writer, type Env } from '../core/writer'
import { kv } from '../platform/kv'
import { fileName, loadPrefs, savePrefs, watchPrefs, type Meta } from '../platform/library'
import { borderMenu, editMath, putIn } from './asks'
import { blocks, coverAll, freshId, type Host } from './blocks'
import { Find, findBar } from './find'
import { enliven, inRoom, lively, petals } from './flourish'
import { I } from './icons'
import { hand } from './hand'
import { follow, INK, land, lettersOf, lift, swap, type Typed } from './letters'
import { native } from './native'
import { noteHtml } from './noteout'
import { Seams, TALL } from './seams'
import { boxFor, coverOf, dateOf, dayId, dayOf, entries, entry, everything, isSafe, plain, rasa, RASAS, removeAll, safeNotes, type Body, type Box } from './store'
import { suggest } from './suggest'
import { openFor, Typing } from './typing'
import { fetchPicture } from './web'
import { ask, dress, give, h, $, iconButton, menu, open, pageFor, sure, tell, toast, type Choice } from './ui'
import { keepTo } from '../core/woven'

const id = new URLSearchParams(location.search).get('id') ?? '', safe = isSafe(id)
const box: Box = boxFor(id)
let meta: Meta, e: Editor, w: Writer, ink: Item[] = [], inked = false, stored = false
const title = $<HTMLTextAreaElement>('title')

/* ---------- saving ---------- */

let dirty = false, timer = 0, chain: Promise<void> = Promise.resolve(), lastPast = 0
/** Something was written. */
const touch = () => { if (!dirty) tell('unsaved', true); dirty = true; meta.updated = Date.now(); clearTimeout(timer); timer = window.setTimeout(() => void save(), 600) }
/** The ink as it is this moment: its places in the text have to be those in this very text. */
const body = (): Body => ({ doc: e.getJSON(), items: w && inked ? (ink = [...w.doc.items]) : ink })
const walk = (n: JSONContent, f: (n: JSONContent) => void) => { f(n); n.content?.forEach(c => walk(c, f)) }
function save(): Promise<void> {
  clearTimeout(timer)
  if (!dirty) return chain
  dirty = false
  const now = body(), words = plain(now.doc), links: string[] = []
  let solid = !!words || ink.length > 0
  walk(now.doc!, n => { if (n.type === 'docLink') links.push(n.attrs!.id as string); if (/picture|hand|border|Math|table|diagram|ready/.test(n.type ?? '')) solid = true })
  Object.assign(meta, { count: ink.length, peek: words.slice(0, 260) || undefined, links: links.length ? [...new Set(links)] : undefined })
  chain = chain.then(async () => {
    // A journal day that was opened and left blank shouldn't count as written.
    if (meta.day && !solid && !meta.rasa) { if (stored) { await removeAll(id); stored = false; tell('changed') } if (!dirty) tell('unsaved', false); return }
    await box.save({ ...meta }, now, `${meta.title}\n${words}`); stored = true
    tell('changed', { id, title: name() }); if (!dirty) tell('unsaved', false)
  }).catch((why: Error) => { dirty = true; toast(`This hasn’t been saved. ${why.message}`, { label: 'Try again', run: () => void save() }) })
  return chain
}
/** Set a copy aside now and then, before it is changed further. */
async function remember() {
  if (Date.now() - lastPast < 8 * 60e3) return
  lastPast = Date.now()
  const b = await box.body()
  if (b?.doc) await box.remember({ ...b, t: meta.updated, words: plain(b.doc).split(/\s+/).filter(Boolean).length })
}
Object.assign(window, { flush: async () => { await w?.flush(); await save() }, absorb: async (c: Partial<Meta>) => {
  Object.assign(meta, c)
  if (c.title !== undefined) { title.value = c.title; grow(); tell('title', { id, title: name() }) }
  if (c.cover) dressBand()
  under(); dirty = true; await save()
} })
const atOnce = () => { void w?.flush(); void save() }
addEventListener('pagehide', atOnce)
document.addEventListener('visibilitychange', () => { if (document.hidden) atOnce() })

const name = () => meta.title || meta.peek?.split('\n')[0].slice(0, 60) || 'Untitled'

/* ---------- pictures and links ---------- */

const urls = new Map<string, Promise<string | null>>()
const pictureUrl = (src: string) => { let u = urls.get(src); if (!u) urls.set(src, (u = box.getFile(src).then(b => (b ? URL.createObjectURL(b) : null)).catch(() => null))); return u }
setPictures(src => box.getFile(src))
const typing = new Typing({ own: id, safe, addFile: b => box.addFile(b), way: () => coverOf(meta).way, hand: true, busy: () => penning(), undo: forth => undo(forth) })

/** A picture pasted from a website is fetched and kept. Private notes ask no one, so theirs must come with the text. */
const adopt = async (src: string) => { const b = safe && !src.startsWith('data:') ? null : await fetchPicture(src); return b ? box.addFile(b) : null }

const host: Host = {
  settled: () => settled,
  picture: pictureUrl, openDoc: (to, page) => open(pageFor(to, page)), editMath, takePen: () => pen(true),
  borderMenu, adopt, ready: {},
}

/* ---------- undo ---------- */

/**
 * Typing and writing by hand are undone in the order they were done, whichever
 * of the two it was. So every stretch of typing that the editor would take back
 * in one go is remembered among the strokes.
 */
let deep = 0, turning = false, latest: Typed | null = null, coming = ''
const turn = (f: () => unknown) => { turning = true; try { f() } finally { turning = false; deep = undoDepth(e.state) } }
function typed(): Typed {
  const moved: Typed['moved'] = new Map(), go = (f: () => unknown) => () => { turn(f); swap(w, moved) }
  return { moved, undo: go(() => e.commands.undo()), redo: go(() => e.commands.redo()), here: () => true }
}
/** The text has changed: `steps` is how. */
function changed(steps: readonly Transaction[]) {
  const now = undoDepth(e.state), more = now > deep
  deep = now
  if (!inked || turning) return
  if (more) latest = typed()
  follow(w, e.state.doc, steps, latest?.moved)
  const brought = coming ? land(coming, w, e.state.doc, steps) : []
  coming = ''
  if (!more) w.doc.change([], brought); else if (making) w.doc.along(latest!); else w.doc.alongside(latest!, [], brought)
}
function undo(forth = false) {
  if (forth) w.redo(); else if (w.doc.canUndo) w.undo(); else if (undoDepth(e.state)) e.commands.undo()
  if (!penning()) e.view.focus()
}

/**
 * Handwriting goes along with the words it is on when they are copied or
 * moved, in this note or to another. Pasted as plain text they come without.
 */
function carryInk(text: HTMLElement) {
  let had = '', bare = false
  for (const k of ['copy', 'cut'] as const) {
    text.addEventListener(k, () => { had = inked ? lift(e, w) : '' }, true)
    text.addEventListener(k, c => { if (had && c.defaultPrevented) c.clipboardData?.setData(INK, had) })
  }
  addEventListener('keydown', k => { if (k.metaKey || k.ctrlKey) bare = k.shiftKey }, true)
  text.addEventListener('paste', c => { coming = bare ? '' : (c.clipboardData?.getData(INK) ?? ''); if (coming) e.view.dispatch(closeHistory(e.state.tr)) }, true)
  text.addEventListener('paste', () => { coming = '' })
  // The same for words dragged to another place.
  text.addEventListener('dragstart', () => { had = inked ? lift(e, w) : '' }, true)
  text.addEventListener('drop', () => { if (had && e.view.dragging) coming = had }, true)
  text.addEventListener('drop', () => { coming = '' })
}

/* ---------- pen ---------- */

const penning = () => document.body.classList.contains('penning')
function pen(on: boolean) {
  if (on === penning()) return
  document.body.classList.toggle('penning', on)
  typing.rest()
  // The bar above the page has to stay within reach while the pen is out.
  if (on) { e.view.dispatch(closeHistory(e.state.tr)); latest = null; (document.activeElement as HTMLElement | null)?.blur(); w.inset($('top').offsetHeight, 0); w.showBar(true); w.setMode('draw') }
  // What is typed next goes on where it was left off. The page stays where it is until then.
  else { w.setMode('browse'); w.showBar(false); if (e.isEditable) e.view.focus() }
  bar()
}
const blockAt = (i: Item) => { const k = i.anchor?.path.match(/^\[data-id="(.+)"\]$/)?.[1]; return k ? document.querySelector<HTMLElement>(`[data-id="${k}"]`) : null }
/** Where a block sits in the text, by its id. */
const placeOf = (blockId: string) => { let at = -1; e.state.doc.descendants((n, pos) => { if (n.attrs.id === blockId) at = pos; return at < 0 }); return at }

/**
 * Ink written past the end of the text needs paper of its own, or the next
 * sentence typed would run into it. A writing space is slipped in underneath,
 * exactly where the ink already is, and grows ahead of the pen.
 */
let making = false
function makeRoom() {
  const last = w.doc.items[w.doc.items.length - 1], el = last && blockAt(last)
  if (making || !last || !el) return
  const l = w.layers.get(last.layer)
  if (!l) return
  l.measure()
  const o = l.origin(), b = l.box(last), r = el.getBoundingClientRect(), foot = o.y + b.y + b.h - r.top, bid = el.dataset.id!
  if (el.classList.contains('hand')) {
    const at = placeOf(bid), node = at < 0 ? null : e.state.doc.nodeAt(at)
    if (node && foot > node.attrs.h - 72) e.view.dispatch(e.state.tr.setNodeMarkup(at, undefined, { ...node.attrs, h: Math.ceil((foot + 200) / 32) * 32 }).setMeta('addToHistory', false))
    return
  }
  const top = el.closest('#text .tiptap > *'), end = top && !top.nextElementSibling
  if (!end || foot < r.height + 14) return
  const blank = el.localName === 'p' && !el.textContent!.trim(), at = placeOf(bid)
  if (at < 0) return
  const made = freshId(), start = blank ? r.top : r.bottom + 12
  const node = e.schema.nodes.hand.create({ id: made, h: Math.ceil((o.y + b.y + b.h - start + 200) / 32) * 32, paper: 'ruled' }), size = e.state.doc.nodeAt(at)!.nodeSize
  // Where the ink sits now, before the text around it shifts.
  const move = w.doc.items.filter(i => i.anchor?.path === last.anchor!.path && w.layers.get(i.layer) === l && o.y + l.box(i).y > start - 8).map(i => ({ i, t: l.tf(i) }))
  making = true
  e.view.dispatch(e.state.tr.insert(blank ? at : at + size, node))
  // Ink that was hanging below the text now belongs to the new space, without moving on screen.
  requestAnimationFrame(() => {
    const h2 = document.querySelector(`[data-id="${made}"]`)?.getBoundingClientRect(), o2 = l.origin()
    making = false
    if (!h2) return
    w.doc.amend(move.map(({ i, t }) => ({ ...i, anchor: { path: `[data-id="${made}"]`, x: h2.left - o2.x - t.dx, y: h2.top - o2.y - t.dy } })))
    w.startAfresh(); w.refresh()
  })
}

const env: Env = {
  kind: 'note', loadInk: async () => ({ v: 1, title: '', updated: 0, items: ink }), saveInk: async list => { ink = [...list]; void remember(); touch() },
  watchInk: () => () => {}, loadPrefs, savePrefs, watchPrefs, picture: () => void typing.pickPicture(),
  line(x, y) {
    const el = document.elementsFromPoint(x, Math.min(innerHeight - 1, Math.max(0, y))).find(n => n.classList.contains('hand'))
    if (!el?.classList.contains('ruled')) return null
    const t = el.getBoundingClientRect().top
    return t + Math.round((y - t) / 32) * 32
  },
  exports: [{ id: 'pdf', label: 'PDF' }, { id: 'html', label: 'Web page' }], export: async k => { await out(k); return 'Saved in Downloads.' }, menu: [], run: () => {},
  night: () => document.documentElement.classList.contains('night'), ...hand(safe),
  onMode: m => { if (m === 'browse') pen(false) }, onClose: () => pen(false),
  rough: () => tell('rough'), roughNearby: true, elsewhere: () => !!(parent as { __rough?: { listening: boolean } }).__rough?.listening || !!document.activeElement?.closest('.rfloat, dialog'),
  ready: () => void ready(),
}
/** A ready-made drawing for the pen: under the paragraph it points to, or at the end. */
let nib = { x: 0, y: 0 }
addEventListener('pointermove', x => { nib = { x: x.clientX, y: x.clientY } }, { capture: true, passive: true })
async function ready() {
  const at = { ...nib }, { choose } = await import('../ready/shelf'), f = await choose({ pen: true })
  if (!f) return
  const top = [...e.view.dom.children].findLast(k => k.getBoundingClientRect().top <= at.y && !k.classList.contains('seam')), over = document.elementsFromPoint(at.x, at.y).includes($('page')), size = e.state.doc.content.size
  const r = over && top ? e.state.doc.resolve(Math.min(size, e.view.posAtDOM(top, 0))) : null, pos = !r ? size : r.depth ? r.after(1) : r.pos + (r.nodeAfter?.nodeSize ?? 0), id2 = freshId()
  e.view.dispatch(e.state.tr.insert(pos, e.schema.nodes.ready.create({ id: id2, fig: f.id, name: f.name }))); void openFor(id2)
}

/* ---------- the top bar ---------- */

const tool = (i: keyof typeof I, label: string, on: () => boolean, run: (at: HTMLElement) => void, key?: string) => typing.tool(i, label, on, run, key)
function buildTop() {
  $('top').append(...typing.row(),
    h('div', { class: 'group end' }, h('button', { type: 'button', id: 'pen', class: 'plain', html: `${I.pen}<span>Write by hand</span>`, title: 'Write by hand  ⌘E', onclick: () => pen(!penning()) }),
      tool('eye', 'Test yourself', testing, () => test(!testing())), tool('focus', 'Just the page', () => document.body.classList.contains('focus'), () => focus(!document.body.classList.contains('focus')), '⇧⌘F'),
      ...(safe ? [iconButton('lock', 'Lock Tijori', () => tell('lock'), '⌘L')] : []), iconButton('more', 'More', x => more(x.currentTarget as HTMLElement))))
}
function bar() {
  typing.bar()
  const p = $('pen')
  if (p) { p.setAttribute('aria-pressed', String(penning())); p.lastElementChild!.textContent = penning() ? 'Back to typing' : 'Write by hand' }
}

/* ---------- testing, focus, versions, saving a copy ---------- */

const testing = () => document.body.classList.contains('testing')
function test(on: boolean) {
  let any = false
  e.state.doc.descendants(n => { if (n.marks.some(m => m.type.name === 'hide') || n.type.name === 'details') any = true })
  if (on && !any) return toast('Cover some words first: select them, then press the striped button.')
  if (on) { pen(false); e.commands.setTextSelection(e.state.selection.to); e.commands.blur() }
  document.body.classList.toggle('testing', on); e.setEditable(!on); coverAll(e); bar(); typing.around()
  document.getElementById('quiz')?.remove()
  if (on) document.body.append(h('div', { id: 'quiz', class: 'float' }, h('span', {}, 'Tap a covered word to see it.'), h('button', { type: 'button', onclick: () => coverAll(e) }, 'Cover all again'), h('button', { type: 'button', onclick: () => test(false) }, 'Done')))
}
function focus(on: boolean) { document.body.classList.toggle('focus', on); tell('focus', on); bar() }

function contents(at: HTMLElement) {
  const heads: { text: string; level: number; id: string }[] = []
  e.state.doc.descendants(n => { if (n.type.name === 'heading' && n.textContent) heads.push({ text: n.textContent, level: n.attrs.level, id: n.attrs.id }) })
  if (!heads.length) return toast('Headings you add will be listed here.')
  menu(at, [{ title: 'Contents' }, ...heads.map((x): Choice => ({ label: '\u2003'.repeat(x.level - 1) + x.text, run: () => document.querySelector(`[data-id="${x.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }))])
}

async function versions() {
  await save()
  const all = await box.past()
  if (!all.length) return toast('Earlier versions appear here after you’ve worked on this for a while.')
  const list = h('div', { class: 'list', role: 'listbox' }), view = h('div', { class: 'view' }), d = h('dialog', { class: 'past' })
  let now = all[0], look: Editor | null = null
  const show = (p: typeof now) => {
    now = p; look?.destroy(); view.replaceChildren()
    look = new Editor({ element: view, extensions: blocks({ ...host, borderMenu() {}, ready: undefined }, () => ''), content: p.doc ?? undefined, editable: false })
    list.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', all[i] === p))
  }
  list.append(...all.map(p => h('button', { type: 'button', onclick: () => show(p) }, new Date(p.t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), h('small', {}, `${p.words} words`))))
  d.append(h('h2', {}, 'Earlier versions'), h('div', { class: 'cols' }, list, view), h('div', { class: 'row' }, h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, 'Cancel'), h('button', { type: 'button', class: 'act', onclick: async () => {
    lastPast = 0; await remember()
    e.commands.setContent(now.doc ?? ''); ink = now.items; w.doc.load(ink); w.refresh(); dirty = true; await save(); d.close(); toast('This version is back. The one it replaced is in the list too.')
  } }, 'Bring back this version')))
  d.addEventListener('close', () => { look?.destroy(); d.remove() })
  document.body.append(d); d.showModal(); show(now)
}

async function out(kind: string) {
  const t = name()
  if (kind === 'md') return give(new Blob([`# ${t}\n\n${e.getMarkdown()}`], { type: 'text/markdown' }), fileName(t, 'md'))
  const page = await noteHtml({ dom: e.view.dom, title: meta.day ? meta.title : t, meta, items: w.doc.items, writer: w, picture: src => box.getFile(src), forPrint: kind === 'pdf' })
  if (kind === 'html') return give(new Blob([page], { type: 'text/html' }), fileName(t, 'html'))
  give(await native.printPdf(page), fileName(t, 'pdf'))
}
const save_ = (kind: string) => () => { toast('Saving…'); void out(kind).then(() => toast('Saved in Downloads.'), (why: Error) => toast(why.message)) }

function more(at: HTMLElement) {
  menu(at, [
    { label: 'Contents', icon: 'bullet', run: () => contents(at) }, { label: 'Find and replace', icon: 'search', key: '⌘F', run: () => finder.open() },
    { label: 'Earlier versions', icon: 'clock', run: () => void versions() }, '-',
    { label: 'Save as PDF', icon: 'save', run: save_('pdf') }, { label: 'Save as a web page', hint: 'Opens in any browser', icon: 'save', run: save_('html') }, { label: 'Save as Markdown', hint: 'Plain text, without handwriting', icon: 'save', run: save_('md') }, '-',
    ...(meta.day ? [] : [{ label: meta.pinned ? 'Unpin' : 'Pin to the top', icon: 'pin', run: () => { meta.pinned = !meta.pinned || undefined; dirty = true; void save() } } as Choice]),
    { label: 'Delete', icon: 'trash', danger: true, run: async () => {
      if (!(await sure(`Delete “${name()}”?`, 'This also deletes its pictures, handwriting and earlier versions.', 'Delete'))) return
      dirty = false; clearTimeout(timer); await chain; await removeAll(id); tell('gone', id)
    } },
  ])
}

/** The last box of a checklist has just been ticked: let a few petals fall. */
function finished(was: Doc, now: Doc) {
  if (was.content.size !== now.content.size || was.eq(now)) return
  now.descendants((n, pos) => {
    if (n.type.name !== 'taskList') return true
    const old = was.nodeAt(pos), all = (l: Doc | null) => { let yes = !!l?.childCount && l.childCount > 1; l?.forEach(c => { if (!c.attrs.checked) yes = false }); return yes }
    if (!all(n) || all(old)) return true
    const r = (e.view.nodeDOM(pos) as HTMLElement | null)?.getBoundingClientRect()
    if (r) petals(r.left + 10, r.bottom - 10)
    return false
  })
}

/* ---------- the head of the page ---------- */

function dressBand() {
  const c = coverOf(meta), t = clothTile(c.cloth), way = WAYS[c.way % WAYS.length].c
  keepTo(EDGE_OF[c.cloth], c.way); tell('cloth', { cloth: c.cloth, way: c.way })
  $('band').innerHTML = `<svg width="100%" height="100%" aria-hidden="true"><defs><pattern id="cloth" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="scale(.62)">${tileSvg(t, way)}</pattern></defs><rect width="100%" height="100%" fill="${way[0]}"/><rect width="100%" height="100%" fill="url(#cloth)"/></svg>`
}
export function clothMenu(at: HTMLElement, m: Meta, done: () => void) {
  const now = { ...coverOf(m) }, cloths = h('div', { class: 'cloths' }), ways = h('div', { class: 'ways' })
  const set = () => { m.cover = { ...now }; done(); draw() }
  const draw = () => {
    cloths.replaceChildren(...CLOTHS.map(c => { const t = clothTile(c.id), w2 = WAYS[now.way].c; return h('button', { type: 'button', title: `${c.name}. ${c.from}`, 'aria-label': c.name, 'aria-pressed': c.id === now.cloth, onclick: () => { now.cloth = c.id; set() }, html: `<svg viewBox="0 0 90 66" preserveAspectRatio="xMidYMid slice"><defs><pattern id="c${c.id}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="scale(.6)">${tileSvg(t, w2)}</pattern></defs><rect width="90" height="66" fill="${w2[0]}"/><rect width="90" height="66" fill="url(#c${c.id})"/></svg>` }) }))
    ways.replaceChildren(...WAYS.map((y, i) => h('button', { type: 'button', title: y.name, 'aria-label': y.name, 'aria-pressed': i === now.way, style: `background:linear-gradient(135deg, ${y.c[0]} 50%, ${y.c[1]} 50%)`, onclick: () => { now.way = i; set() } })))
  }
  draw(); menu(at, [cloths, ways])
}

const PROMPTS = ['What are you glad happened today?', 'What did you understand today that you didn’t yesterday?', 'What took more energy than it should have?', 'Who made today a little easier?', 'What would you tell yourself this morning, now?', 'What are you avoiding, and what is its smallest first step?', 'What did you notice on the way somewhere?', 'What made you laugh?', 'What do you want to remember about today in ten years?', 'Where did your attention go today? Was it worth it?', 'What was hard, and how did you meet it?', 'What are you looking forward to?', 'What did you eat today that was worth writing down?', 'What would make tomorrow feel well spent?']

function under() {
  const u = $('under')
  u.replaceChildren()
  if (meta.day) return
  const tags = (meta.tags ?? []).map(t => h('button', { type: 'button', class: 'tag', title: 'Remove this tag', onclick: () => { meta.tags = meta.tags!.filter(x => x !== t); if (!meta.tags.length) meta.tags = undefined; dirty = true; void save(); under() } }, `#${t}`))
  const add = h('input', { class: 'addtag', placeholder: '# Add a tag', 'aria-label': 'Add a tag', list: 'tags' })
  add.addEventListener('keydown', k => {
    if (k.key !== 'Enter' && k.key !== ',') return
    k.preventDefault()
    const t = add.value.replace(/^#/, '').trim().replace(/\s+/g, '-').toLowerCase()
    if (t && !meta.tags?.includes(t)) { meta.tags = [...(meta.tags ?? []), t]; dirty = true; void save(); under(); u.querySelector<HTMLInputElement>('.addtag')!.focus() }
  })
  const shelf = h('button', { type: 'button', class: 'shelf', html: I.shelf, title: 'Choose a shelf' })
  shelf.append(meta.shelf ?? 'No shelf')
  shelf.onclick = async () => { const all = (await kv.get<string[]>('shelves')) ?? []; menu(shelf, [...(all.length ? all : []).map((s): Choice => ({ label: s, checked: s === meta.shelf, run: () => setShelf(s) })), ...(meta.shelf ? [{ label: 'Take it off the shelf', icon: 'close', run: () => setShelf(undefined) } as Choice] : []), ...(all.length ? ['-' as const] : []), { label: 'New shelf', icon: 'plus', run: async () => { const r = await ask({ title: 'New shelf', text: 'A shelf holds everything on one subject.', fields: [{ name: 'name', label: 'Name', place: 'Digital Logic' }], go: 'Make shelf' }); const n = r?.name.trim(); if (n) { await kv.set({ shelves: [...new Set([...all, n])] }); setShelf(n) } } }]) }
  u.append(...(safe ? [] : [shelf]), ...tags, add)
}
const setShelf = (s: string | undefined) => { meta.shelf = s; dirty = true; void save(); under() }

async function journalHead() {
  const day = meta.day!, d = dateOf(day), step = (n: number) => { const x = dateOf(day); x.setDate(x.getDate() + n); open(pageFor(dayId(dayOf(x)))) }
  title.hidden = true
  const next = iconButton('forth', 'Next day', () => step(1)); next.disabled = day >= dayOf()
  const [{ dateIn, loadKept, placeNow }, sky, { occasions }, { moonSvg }, { printOf, printSvg }] = await Promise.all([import('../calendar/page'), import('../calendar/sky'), import('../calendar/festivals'), import('../calendar/moon'), import('../calendar/prints')])
  await loadKept()
  const sd = sky.dayOf(day, placeNow()), td = dateIn(sd), feasts = occasions(+day.slice(0, 4), placeNow()).filter(f => f.day === day && f.what.rank < 3)
  const wash = h('div', { id: 'wash', 'aria-hidden': 'true', hidden: true }); $('band').after(wash)
  /** The colour spreads from the button that was pressed. */
  const dye = (from?: HTMLElement) => {
    const r = rasa(meta.rasa); wash.hidden = !r
    if (!r) return
    wash.style.setProperty('--c', r.c)
    if (!from || !lively()) return
    const a = from.getBoundingClientRect(), b = wash.getBoundingClientRect(), at = `${a.left + 14 - b.left}px ${a.top + 14 - b.top}px`
    wash.animate([{ clipPath: `circle(0 at ${at})` }, { clipPath: `circle(900px at ${at})` }], { duration: 1100, easing: 'cubic-bezier(.2,.6,.3,1)' })
  }
  const feel = h('div', { class: 'rasas', role: 'radiogroup', 'aria-label': 'The feeling of the day' })
  const draw = () => {
    feel.replaceChildren(...RASAS.map(r => h('button', { type: 'button', role: 'radio', 'aria-checked': meta.rasa === r.id, style: `--c:${r.c}`, title: r.means, onclick: (x: Event) => { meta.rasa = meta.rasa === r.id ? undefined : r.id; dirty = true; void save(); dye(x.currentTarget as HTMLElement); draw() } }, h('i'), r.name)))
    feel.dataset.any = String(!!meta.rasa)
  }
  const says = h('p', { class: 'means' }), tellMeans = (r2?: string) => { const r = rasa(r2 ?? meta.rasa); says.textContent = r ? `${r.name}: ${r.means.toLowerCase()}` : 'How did today feel?' }
  feel.addEventListener('pointerover', x => { const b = (x.target as HTMLElement).closest('button'); if (b) tellMeans(RASAS[[...feel.children].indexOf(b)].id) })
  feel.addEventListener('pointerleave', () => tellMeans()); feel.addEventListener('click', () => tellMeans())
  draw(); tellMeans(); dye()
  $('when').hidden = false
  $('when').replaceChildren(h('div', { class: 'date' }, iconButton('back', 'Previous day', () => step(-1)), h('h1', {}, d.toLocaleDateString('en-IN', { weekday: 'long' }), h('span', {}, d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }))), next),
    h('button', { type: 'button', class: 'tdate', title: 'Open this day in the calendar', onclick: () => tell('calendar', day) }, h('span', { html: moonSvg(sky.lead(sd.rise), 22) }), h('b', { lang: 'te' }, td.te), h('span', {}, td.en)),
    ...(feasts.length ? [h('div', { class: 'fetes' }, ...feasts.map(f => h('p', { title: f.does ?? f.what.about }, h('span', { class: 'print', 'aria-hidden': 'true', html: printSvg(printOf(f.what)) }), h('b', { lang: 'te' }, f.what.te), f.what.en)))] : []), feel, says)
  const same = (await entries()).filter(m => m.day !== day && m.day!.slice(5) === day.slice(5) && m.peek).sort((a, b) => b.day!.localeCompare(a.day!))
  if (same.length) $('after').prepend(h('section', {}, h('h2', {}, 'On this day'), ...same.map(m => h('button', { type: 'button', class: 'back', style: `--c:${rasa(m.rasa)?.c ?? 'var(--rule)'}`, onclick: () => open(pageFor(m.id)) }, h('b', {}, m.day!.slice(0, 4)), m.peek!.split('\n')[0]))))
}

/** Notes that mention this one. */
async function mentions() {
  const all = [...(safe ? await safeNotes() : []), ...(await everything()), ...(safe ? [] : await entries())].filter(m => m.links?.includes(id))
  if (all.length) $('after').append(h('section', {}, h('h2', {}, 'Mentioned in'), ...all.map(m => h('button', { type: 'button', class: 'back', onclick: () => open(pageFor(m.id)) }, h('b', {}, m.title || m.peek?.slice(0, 50) || 'Untitled'), m.title ? m.peek?.split('\n')[0] : null))))
}

/* ---------- start ---------- */

const grow = () => { title.style.height = 'auto'; title.style.height = `${title.scrollHeight}px` }
let sheets = 1
const count = () => { const n = e.state.doc.textContent.trim() ? plain(e.getJSON()).split(/\s+/).filter(Boolean).length : 0; $('count').textContent = `${n ? `${n.toLocaleString('en-IN')} word${n === 1 ? '' : 's'}` : ''}${sheets > 1 ? `, ${sheets} pages` : ''}` }
let finder: { open(): void }, settled = false

async function main() {
  void dress(); enliven(); inRoom(id.startsWith('day:') ? 'journal' : safe ? 'tijori' : 'library')
  const day = id.match(/^day:(\d{4}-\d\d-\d\d)$/)?.[1], had = await box.meta().catch(() => undefined)
  stored = !!had
  if (!had && !day) { document.body.replaceChildren(h('p', { class: 'lost' }, safe ? 'Unlock Tijori to read this note.' : 'This note was deleted.')); return }
  meta = had ?? (await entry(day!))
  const saved = await box.body(), first = new URLSearchParams(location.search).get('from')
  ink = (saved?.items ?? []).filter(i => !i.anchor?.lost)
  const start = saved?.doc ?? (first ? (await import('./templates')).TEMPLATES.find(t => t.id === first)?.html : undefined) ?? ''
  title.value = meta.title; document.title = name()
  const asks = PROMPTS[Math.floor(dateOf(meta.day ?? dayOf()).getTime() / 864e5) % PROMPTS.length]
  e = new Editor({
    element: $('text'), content: start, autofocus: !had?.peek && !meta.day && meta.title ? 'end' : false,
    extensions: [...blocks(host, n => (n.type.name === 'heading' ? 'Heading' : n.type.name === 'detailsSummary' ? 'What it’s about' : meta.day && !e?.state.doc.textContent ? asks : 'Write, or press / to insert')), Find, suggest('insert', '/', typing.findInsert, { spaces: true, quiet: true }), suggest('docs', '[[', typing.findDocs, { spaces: true, empty: 'No note or PDF by that name.' }),
      Seams.configure({ first: () => $('head').offsetHeight, laid(n, used) {
        $('page').style.setProperty('--rest', n > 1 ? `${Math.max(90, TALL - used + 60)}px` : '90px')
        if (n !== sheets) { sheets = n; count() }
        requestAnimationFrame(() => w?.relayout())
      } })],
    editorProps: {
      attributes: { 'aria-label': 'Note', spellcheck: 'true' },
      handlePaste: (_v, ev) => !!ev.clipboardData && putIn(e, ev.clipboardData, { link: url => void typing.putLink(url), pictures: files => void typing.putPictures(files) }),
      handleDrop: (v, ev, _s, moved) => {
        const files = [...(ev.dataTransfer?.files ?? [])]
        if (moved || !files.length) return false
        void typing.putPictures(files, v.posAtCoords({ left: ev.clientX, top: ev.clientY })?.pos); return true
      },
      handleClickOn: (_v, _p, _n, _np, ev) => {
        const a = (ev.target as HTMLElement).closest('a[href]')
        if (a && !a.classList.contains('doclink') && (ev.metaKey || ev.ctrlKey || !e.isEditable || !e.state.selection.empty === false)) { window.open((a as HTMLAnchorElement).href, '_blank'); return true }
        return false
      },
    },
    onUpdate: () => { void remember(); touch(); count(); requestAnimationFrame(() => w?.relayout()) },
    onTransaction: ({ transaction: t, appendedTransactions: more }) => { if (e) { if (t.docChanged || more.some(x => x.docChanged)) changed([t, ...more]); bar(); typing.around(); if (t.docChanged) finished(t.before, t.doc) } }, onBlur: () => setTimeout(() => { if (!e.isFocused) typing.float.hidden = true }, 150),
  })
  typing.e = e; buildTop(); finder = findBar(e); setTimeout(() => (settled = true), 1200)
  setPrint(lettersOf(e)); w = new Writer(env); await w.start(); inked = true; deep = undoDepth(e.state); w.inset(0, 0); w.showBar(false)
  let dusk = env.night!()
  new MutationObserver(() => { if (dusk !== env.night!()) { dusk = !dusk; w.relight() } }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  w.onChange(() => { if (penning()) makeRoom() })
  document.body.prepend(h('div', { id: 'ground', 'aria-hidden': 'true', html: groundSvg(meta.day ? 'bathukamma' : safe ? 'thread' : 'vine') }))
  dressBand(); $('band').onclick = () => clothMenu($('band'), meta, () => { dressBand(); dirty = true; void save() })
  if (meta.day) await journalHead(); else under()
  void mentions()
  title.addEventListener('input', () => { meta.title = title.value.replace(/\n/g, ' ').trim(); grow(); touch(); tell('title', { id, title: name() }) })
  title.addEventListener('keydown', k => { if (k.key === 'Enter' || (k.key === 'ArrowDown' && title.selectionStart === title.value.length)) { k.preventDefault(); e.commands.setTextSelection(1); e.view.focus() } })
  grow(); count(); bar(); tell('title', { id, title: name() })
  if (!meta.title && !meta.day && !meta.peek) title.focus()
  addEventListener('resize', () => { grow(); w.inset($('top').offsetHeight, 0) }); void document.fonts.ready.then(() => { grow(); w.relayout() })
  carryInk($('text'))
  // From the Edit menu.
  $('text').addEventListener('beforeinput', b => { if (/^history/.test(b.inputType)) { b.preventDefault(); b.stopPropagation(); undo(b.inputType === 'historyRedo') } }, true)
  $('page').addEventListener('click', c => { if (c.target === $('page') && !testing()) e.commands.focus('end') })
  addEventListener('scroll', () => { if (!typing.float.hidden) typing.around(); document.body.classList.toggle('scrolled', scrollY > 120) }, { passive: true })
  addEventListener('keydown', k => {
    const mod = k.metaKey || k.ctrlKey, c = k.key.toLowerCase()
    if (k.key === 'Escape' && document.body.classList.contains('focus') && !penning() && !document.querySelector('.menu, dialog')) return focus(false)
    if (!mod) return
    const does: Record<string, () => void> = { e: () => pen(!penning()), f: () => (k.shiftKey ? focus(!document.body.classList.contains('focus')) : finder.open()), k: () => void typing.editLink(), s: () => void save().then(() => toast('Saved. Everything saves by itself, too.')) }
    if (safe) does.l = () => tell('lock')
    // With the pen out its own keys see to it, and in a box such as the title so does the box.
    if (!penning() && !document.querySelector('dialog[open]') && !/^(?:INPUT|TEXTAREA|SELECT)$/.test((k.target as Element).tagName ?? '')) does.z = () => undo(k.shiftKey)
    if (does[c] && !k.altKey) { k.preventDefault(); k.stopPropagation(); does[c]() }
  }, true)
  Object.assign(window, { note: { e, w, meta }, takeSheet: () => ({ label: 'Put this sheet in the note', why: 'As a picture, where you were typing', async run(p: Blob) { await typing.putPictures([p]); return 'It’s in the note now.' } }) })
}
void main()
