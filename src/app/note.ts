import { Editor, type JSONContent, type Range } from '@tiptap/core'
import type { Node as Doc } from '@tiptap/pm/model'
import katex from 'katex'
import { BORDERS, CLOTHS, clothTile, EDGE_OF, groundSvg, tileSvg, WAYS, type Border } from '../core/cloth'
import { setPictures } from '../core/paint'
import type { Item } from '../core/types'
import { Writer, type Env } from '../core/writer'
import { kv } from '../platform/kv'
import { fileName, loadPrefs, savePrefs, watchPrefs, type Meta } from '../platform/library'
import { blocks, borderStrip, coverAll, freshId, type Host } from './blocks'
import { Find, findBar } from './find'
import { enliven, inRoom, lively, petals } from './flourish'
import { I } from './icons'
import { native } from './native'
import { noteHtml } from './noteout'
import { Seams, TALL } from './seams'
import { boxFor, coverOf, dateOf, dayId, dayOf, entries, entry, everything, isSafe, plain, rasa, RASAS, removeAll, safeNotes, type Body, type Box } from './store'
import { suggest, type Pick } from './suggest'
import { ask, dress, give, h, $, iconButton, menu, open, pageFor, sure, tell, toast, type Choice } from './ui'
import { keepTo } from '../core/woven'

const id = new URLSearchParams(location.search).get('id') ?? '', safe = isSafe(id)
const box: Box = boxFor(id)
let meta: Meta, e: Editor, w: Writer, ink: Item[] = [], stored = false
const title = $<HTMLTextAreaElement>('title')
const PIGMENTS = [['Haldi', '#ffd84d'], ['Leaf', '#9fdc8a'], ['Rani', '#ff9cc8'], ['Neel', '#8fcbf5'], ['Kesari', '#ffb86b'], ['Jamun', '#cdb4f5']] as const
const INKS = [['Indigo', '#2b3fa0'], ['Madder', '#c0282d'], ['Leaf', '#2f7d43'], ['Rani', '#b0135a'], ['Kesari', '#c96a12'], ['Jamun', '#6b3590']] as const

/* ---------- saving ---------- */

let dirty = false, timer = 0, chain: Promise<void> = Promise.resolve(), lastPast = 0
/** Something was written. */
const touch = () => { if (!dirty) tell('unsaved', true); dirty = true; meta.updated = Date.now(); clearTimeout(timer); timer = window.setTimeout(() => void save(), 600) }
const body = (): Body => ({ doc: e.getJSON(), items: ink })
const walk = (n: JSONContent, f: (n: JSONContent) => void) => { f(n); n.content?.forEach(c => walk(c, f)) }
function save(): Promise<void> {
  clearTimeout(timer)
  if (!dirty) return chain
  dirty = false
  const now = body(), words = plain(now.doc), links: string[] = []
  let solid = !!words || ink.length > 0
  walk(now.doc!, n => { if (n.type === 'docLink') links.push(n.attrs!.id as string); if (/picture|hand|border|Math|table/.test(n.type ?? '')) solid = true })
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
Object.assign(window, { flush: save, absorb: async (c: Partial<Meta>) => {
  Object.assign(meta, c)
  if (c.title !== undefined) { title.value = c.title; grow(); tell('title', { id, title: name() }) }
  if (c.cover) dressBand()
  under(); dirty = true; await save()
} })
addEventListener('pagehide', () => void save())
document.addEventListener('visibilitychange', () => { if (document.hidden) void save() })

const name = () => meta.title || meta.peek?.split('\n')[0].slice(0, 60) || 'Untitled'

/* ---------- pictures and links ---------- */

const urls = new Map<string, Promise<string | null>>()
const pictureUrl = (src: string) => { let u = urls.get(src); if (!u) urls.set(src, (u = box.getFile(src).then(b => (b ? URL.createObjectURL(b) : null)).catch(() => null))); return u }
setPictures(src => box.getFile(src))
async function putPictures(list: Iterable<File | Blob>, at?: number) {
  for (const f of list) {
    if (f.type === 'application/pdf') { await putPdf(f as File); continue }
    if (!f.type.startsWith('image/')) { toast('Pictures and PDFs can be added here.'); continue }
    const src = await box.addFile(f), c = e.chain().focus()
    if (at !== undefined) c.setTextSelection(at)
    c.addPicture({ src }).run()
  }
}
async function putPdf(f: File) {
  const { keepPdf } = await import('../pages/document')
  const m = await keepPdf(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.pdf$/i, ''))
  e.chain().focus().addDocLink({ id: m.id, label: m.title, kind: 'pdf' }).run(); tell('changed')
}
function choose(accept: string, many = true): Promise<File[]> {
  return new Promise(ok => { const i = h('input', { type: 'file', accept, multiple: many }); i.onchange = () => ok([...(i.files ?? [])]); i.click() })
}
const pickPicture = async () => putPictures(await choose('image/*'))

const web = (s: string) => /^(https?:\/\/|www\.)\S+$/i.test(s.trim()) ? (s.trim().startsWith('http') ? s.trim() : `https://${s.trim()}`) : null
/** A pasted address becomes the page's own title, once the page has been asked for it. Private notes never ask. */
async function putLink(url: string) {
  const { from } = e.state.selection
  e.chain().focus().insertContent([{ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }, { type: 'text', text: ' ' }]).run()
  const called = safe ? null : await native.pageTitle(url)
  if (called && e.state.doc.textBetween(from, Math.min(e.state.doc.content.size, from + url.length)) === url)
    e.view.dispatch(e.state.tr.insertText(called, from, from + url.length))
}
async function editLink() {
  const had = e.getAttributes('link').href as string | undefined, r = await ask({ title: had ? 'Change the link' : 'Add a link', fields: [{ name: 'url', label: 'Web address', value: had ?? '', place: 'https://' }], go: 'Save link', also: had ? 'Remove link' : undefined })
  if (!r) return
  const c = e.chain().focus().extendMarkRange('link')
  if (r.button === 'also' || !r.url.trim()) return void c.unsetLink().run()
  const href = web(r.url) ?? `https://${r.url.trim()}`
  if (e.state.selection.empty && !had) return void putLink(href)
  c.setLink({ href }).run()
}
async function editMath(latex: string, block: boolean, done: (next: string | null) => void) {
  const show = h('div', { class: 'formula' }), field = h('textarea', { rows: '3', value: latex, spellcheck: 'false', placeholder: '\\frac{a}{b}', 'aria-label': 'Formula' })
  const draw = () => { try { katex.render(field.value || '\\text{ }', show, { displayMode: block, throwOnError: true }); show.classList.remove('off') } catch { show.classList.add('off') } }
  const chip = (text: string, tex: string, back = 0) => h('button', { type: 'button', class: 'chip', onclick: () => { field.setRangeText(tex, field.selectionStart, field.selectionEnd, 'end'); const at = field.selectionStart - back; field.setSelectionRange(at, at); field.focus(); draw() }, title: tex }, text)
  const d = h('dialog', { class: 'math' }, h('form', { method: 'dialog' }, h('h2', {}, latex ? 'Change the formula' : 'Add a formula'), show, field,
    h('div', { class: 'chips' }, chip('a⁄b', '\\frac{}{}', 3), chip('√', '\\sqrt{}', 1), chip('xⁿ', '^{}', 1), chip('xₙ', '_{}', 1), chip('x̄', '\\overline{}', 1), chip('⊕', '\\oplus '), chip('·', '\\cdot '), chip('Σ', '\\sum_{i=1}^{n} '), chip('∫', '\\int_{a}^{b} '), chip('lim', '\\lim_{n \\to \\infty} '), chip('→', '\\rightarrow '), chip('⇔', '\\iff '), chip('≤', '\\le '), chip('≥', '\\ge '), chip('≠', '\\ne '), chip('∈', '\\in '), chip('∀', '\\forall '), chip('∃', '\\exists '), chip('λ', '\\lambda '), chip('θ', '\\theta '), chip('Θ', '\\Theta()', 1), chip('matrix', '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}'), chip('cases', '\\begin{cases} x & y \\\\ z & w \\end{cases}')),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'act', value: 'go' }, latex ? 'Save formula' : 'Add formula'))))
  field.addEventListener('input', draw)
  field.addEventListener('keydown', k => { if (k.key === 'Enter' && (k.metaKey || k.ctrlKey)) d.close('go') })
  d.addEventListener('close', () => { d.remove(); done(d.returnValue === 'go' ? field.value.trim() : null) })
  document.body.append(d); d.showModal(); draw(); field.focus()
}
const addMath = (block: boolean) => void editMath('', block, next => { if (next) { if (block) e.chain().focus().insertBlockMath({ latex: next }).run(); else e.chain().focus().insertInlineMath({ latex: next }).run() } })

const host: Host = {
  settled: () => settled,
  picture: pictureUrl, openDoc: (to, page) => open(pageFor(to, page)), editMath: (l, b, d) => void editMath(l, b, d), takePen: () => pen(true),
  borderMenu(at, set) {
    let now: Border = 'temple', way = 0
    const strips = h('div', { class: 'strips' }), ways = h('div', { class: 'ways' })
    const draw = () => {
      strips.replaceChildren(...BORDERS.map(b => h('button', { type: 'button', title: b.name, 'aria-label': b.name, 'aria-pressed': b.id === now, html: borderStrip(b.id, way), onclick: () => { now = b.id; set(now, way); draw() } })))
      ways.replaceChildren(...WAYS.map((y, i) => h('button', { type: 'button', title: y.name, 'aria-label': y.name, 'aria-pressed': i === way, style: `background:linear-gradient(135deg, ${y.c[0]} 50%, ${y.c[1]} 50%)`, onclick: () => { way = i; set(now, way); draw() } })))
    }
    draw(); menu(at, [strips, ways])
  },
}

/* ---------- things to insert ---------- */

const put = (f: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => (ed: Editor, r: Range) => void f(ed.chain().focus().deleteRange(r)).run()
const INSERT: Pick[] = [
  { label: 'Heading', hint: 'Large. Shows in Contents', icon: 'head', words: 'h1 title', run: put(c => c.setHeading({ level: 1 })) },
  { label: 'Smaller heading', icon: 'head', words: 'h2 subheading', run: put(c => c.setHeading({ level: 2 })) },
  { label: 'Checklist', hint: 'Boxes to tick', icon: 'check', words: 'todo task', run: put(c => c.toggleTaskList()) },
  { label: 'Bullets', icon: 'bullet', words: 'list unordered', run: put(c => c.toggleBulletList()) },
  { label: 'Numbered list', icon: 'number', words: 'ordered steps', run: put(c => c.toggleOrderedList()) },
  { label: 'Space to write by hand', hint: 'For your pen. Grows as you fill it', icon: 'hand', words: 'handwriting draw sketch pen ink', run: put(c => c.addHand()) },
  { label: 'Picture', hint: 'You can write on top of it', icon: 'picture', words: 'image photo', run: (ed, r) => { ed.chain().focus().deleteRange(r).run(); void pickPicture() } },
  { label: 'Formula', hint: 'Maths on its own line', icon: 'sum', words: 'math equation latex', run: (ed, r) => { ed.chain().focus().deleteRange(r).run(); addMath(true) } },
  { label: 'Formula in the sentence', icon: 'sum', words: 'math inline equation latex', run: (ed, r) => { ed.chain().focus().deleteRange(r).run(); addMath(false) } },
  { label: 'Table', icon: 'table', words: 'grid rows columns', run: put(c => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true })) },
  { label: 'Code', icon: 'code', words: 'program snippet', run: put(c => c.toggleCodeBlock()) },
  { label: 'Fold-away section', hint: 'Hides an answer or a long proof', icon: 'fold', words: 'toggle details collapse', run: put(c => c.setDetails()) },
  { label: 'Quote', icon: 'quote', words: 'blockquote', run: put(c => c.toggleBlockquote()) },
  { label: 'Woven border', hint: 'Divides one part from the next', icon: 'border', words: 'divider line rule hr', run: put(c => c.addBorder({ border: 'temple', way: coverOf(meta).way })) },
  { label: 'Link to a note or slide', hint: 'Or type [[', icon: 'notes', words: 'reference page pdf', run: put(c => c.insertContent('[[')) },
  { label: 'Web link', icon: 'link', words: 'url address', run: (ed, r) => { ed.chain().focus().deleteRange(r).run(); void editLink() } },
  { label: 'Today’s date', icon: 'date', words: 'time now', run: put(c => c.insertContent(new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' ')) },
]
const findInsert = (q: string) => { const s = q.toLowerCase(); return INSERT.filter(p => !s || `${p.label} ${p.words ?? ''}`.toLowerCase().split(/\s+/).some(x => x.startsWith(s)) || p.label.toLowerCase().includes(s)) }

/** "[[flip 16" finds "Flipflop Conversion" and links to its slide 16. */
async function findDocs(q: string): Promise<Pick[]> {
  const page = q.match(/\s(\d{1,4})$/)?.[1], want = (page ? q.slice(0, -page.length - 1) : q).trim().toLowerCase()
  const all = [...(safe ? await safeNotes() : []), ...(await everything())].filter(m => m.id !== id && m.kind !== 'web' && (m.title || m.peek))
  const hit = (list: Meta[], s: string) => list.filter(m => (m.title || m.peek || '').toLowerCase().includes(s))
  const found = hit(all, want).slice(0, 8), exact = page ? hit(all, q.trim().toLowerCase()).slice(0, 4) : []
  const one = (m: Meta, p?: string): Pick => {
    const label = (m.title || m.peek!.split('\n')[0].slice(0, 50)) + (p ? `, ${m.view === 'slides' ? 'slide' : 'page'} ${p}` : '')
    return { label, hint: m.kind === 'pdf' ? (p ? undefined : 'PDF. Add a number for one page') : m.kind === 'book' ? 'Notebook' : 'Note', icon: m.kind === 'pdf' ? 'page' : m.kind === 'book' ? 'library' : 'notes', run: (ed, r) => void ed.chain().focus().deleteRange(r).addDocLink({ id: m.id, page: p, label, kind: m.kind }).run() }
  }
  return [...exact.map(m => one(m)), ...found.map(m => one(m, page && m.kind !== 'note' && +page <= (m.pages ?? 0) ? page : undefined))]
}

/* ---------- pen ---------- */

const penning = () => document.body.classList.contains('penning')
function pen(on: boolean) {
  if (on === penning()) return
  document.body.classList.toggle('penning', on)
  $('float').hidden = $('context').hidden = true
  // The bar above the page has to stay within reach while the pen is out.
  if (on) { (document.activeElement as HTMLElement | null)?.blur(); w.inset($('top').offsetHeight, 0); w.showBar(true); w.setMode('draw') } else { w.setMode('browse'); w.showBar(false) }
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
  watchInk: () => () => {}, loadPrefs, savePrefs, watchPrefs, picture: () => void pickPicture(),
  line(x, y) {
    const el = document.elementsFromPoint(x, Math.min(innerHeight - 1, Math.max(0, y))).find(n => n.classList.contains('hand'))
    if (!el?.classList.contains('ruled')) return null
    const t = el.getBoundingClientRect().top
    return t + Math.round((y - t) / 32) * 32
  },
  exports: [{ id: 'pdf', label: 'PDF' }, { id: 'html', label: 'Web page' }], export: async k => { await out(k); return 'Saved in Downloads.' }, menu: [], run: () => {},
  night: () => document.documentElement.classList.contains('night'),
  onMode: m => { if (m === 'browse' && penning()) { pen(false); e.commands.focus() } }, onClose: () => pen(false),
}

/* ---------- the top bar ---------- */

const buttons: { el: HTMLButtonElement; on(): boolean }[] = []
const tool = (i: keyof typeof I, label: string, on: () => boolean, run: (at: HTMLElement) => void, key?: string) => {
  const b = iconButton(i, label, () => run(b), key)
  b.addEventListener('pointerdown', x => x.preventDefault())
  buttons.push({ el: b, on }); return b
}
const colours = (at: HTMLElement, list: readonly (readonly [string, string])[], now: string | undefined, set: (c: string | null) => void, none: string) => {
  const row = h('div', { class: 'dots' }, h('button', { type: 'button', class: 'none', title: none, 'aria-label': none, onclick: () => { set(null); m.close() } }), ...list.map(([n, c]) => h('button', { type: 'button', title: n, 'aria-label': n, 'aria-pressed': now === c, style: `--c:${c}`, onclick: () => { set(c); m.close() } })))
  const m = menu(at, [row])
}
const mark = (at: HTMLElement) => colours(at, PIGMENTS, e.getAttributes('highlight').color, c => { if (c) e.chain().focus().setHighlight({ color: c }).run(); else e.chain().focus().unsetHighlight().run() }, 'No highlight')
const tint = (at: HTMLElement) => colours(at, INKS, e.getAttributes('textStyle').color, c => { if (c) e.chain().focus().setColor(c).run(); else e.chain().focus().unsetColor().run() }, 'Ordinary ink')
const styles = (at: HTMLElement) => menu(at, ([['Text', 0], ['Heading', 1], ['Smaller heading', 2], ['Smallest heading', 3]] as const).map(([label, l]): Choice => ({ label, checked: l ? e.isActive('heading', { level: l }) : e.isActive('paragraph'), run: () => { if (l) e.chain().focus().toggleHeading({ level: l }).run(); else e.chain().focus().setParagraph().run() } })))
const insertMenu = (at: HTMLElement) => { const s = e.state.selection; menu(at, INSERT.map(p => ({ label: p.label, hint: p.hint, icon: p.icon, run: () => p.run(e, { from: s.from, to: s.from }, '') }))) }

function buildTop() {
  const g = (...k: Node[]) => h('div', { class: 'group' }, ...k)
  $('top').append(
    g(tool('head', 'Text style', () => e.isActive('heading'), styles), tool('bold', 'Bold', () => e.isActive('bold'), () => e.chain().focus().toggleBold().run(), '⌘B'), tool('italic', 'Italic', () => e.isActive('italic'), () => e.chain().focus().toggleItalic().run(), '⌘I'), tool('under', 'Underline', () => e.isActive('underline'), () => e.chain().focus().toggleUnderline().run(), '⌘U'), tool('mark', 'Highlight', () => e.isActive('highlight'), mark)),
    g(tool('bullet', 'Bullets', () => e.isActive('bulletList'), () => e.chain().focus().toggleBulletList().run()), tool('number', 'Numbered list', () => e.isActive('orderedList'), () => e.chain().focus().toggleOrderedList().run()), tool('check', 'Checklist', () => e.isActive('taskList'), () => e.chain().focus().toggleTaskList().run())),
    g(tool('link', 'Link', () => e.isActive('link'), () => void editLink(), '⌘K'), tool('picture', 'Picture', () => false, () => void pickPicture()), tool('sum', 'Formula', () => false, () => addMath(true)), tool('table', 'Table', () => e.isActive('table'), () => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()), tool('hide', 'Cover these words, to test yourself', () => e.isActive('hide'), () => { if (e.state.selection.empty) toast('Select the words to cover first.'); else e.chain().focus().toggleHide().run() }, '⇧⌘H'), tool('plus', 'Insert anything', () => false, insertMenu, '/')),
    h('div', { class: 'group end' }, h('button', { type: 'button', id: 'pen', class: 'plain', html: `${I.pen}<span>Write by hand</span>`, title: 'Write by hand  ⌘E', onclick: () => pen(!penning()) }),
      tool('eye', 'Test yourself', testing, () => test(!testing())), tool('focus', 'Just the page', () => document.body.classList.contains('focus'), () => focus(!document.body.classList.contains('focus')), '⇧⌘F'),
      ...(safe ? [iconButton('lock', 'Lock Tijori', () => tell('lock'), '⌘L')] : []), iconButton('more', 'More', x => more(x.currentTarget as HTMLElement))))
}
function bar() {
  for (const b of buttons) b.el.setAttribute('aria-pressed', String(!!e && b.on()))
  const p = $('pen')
  if (p) { p.setAttribute('aria-pressed', String(penning())); p.lastElementChild!.textContent = penning() ? 'Back to typing' : 'Write by hand' }
}

/* ---------- beside the selection, and in tables ---------- */

function around() {
  const f = $('float'), c = $('context'), s = e.state.selection, words = !s.empty && s.$from.parent.isTextblock && !e.isActive('codeBlock') && e.isEditable && !penning() && document.hasFocus() && e.isFocused
  f.hidden = !words || dragging
  if (!f.hidden) {
    const a = e.view.coordsAtPos(s.from), b = e.view.coordsAtPos(s.to), r = f.getBoundingClientRect(), y = Math.min(a.top, b.top) - r.height - 10
    f.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, (a.left + (b.top > a.bottom ? innerWidth / 2 : b.right)) / 2 - r.width / 2))}px`
    f.style.top = `${y > 60 ? y : Math.max(a.bottom, b.bottom) + 10}px`
  }
  const kind = e.isEditable && !penning() ? (e.isActive('table') ? 'table' : e.isActive('codeBlock') ? 'code' : '') : ''
  if (c.dataset.kind !== kind) {
    c.dataset.kind = kind; c.hidden = !kind
    const b = (label: string, run: () => void) => h('button', { type: 'button', onpointerdown: (x: Event) => x.preventDefault(), onclick: run }, label)
    if (kind === 'table') c.replaceChildren(b('Add row', () => e.chain().focus().addRowAfter().run()), b('Add column', () => e.chain().focus().addColumnAfter().run()), b('Heading row', () => e.chain().focus().toggleHeaderRow().run()), b('Merge or split', () => e.chain().focus().mergeOrSplit().run()), b('Delete row', () => e.chain().focus().deleteRow().run()), b('Delete column', () => e.chain().focus().deleteColumn().run()), b('Delete table', () => e.chain().focus().deleteTable().run()))
    if (kind === 'code') {
      const pick = h('select', { 'aria-label': 'Language' }, ...[['', 'Guess the language'], ['c', 'C'], ['cpp', 'C++'], ['java', 'Java'], ['python', 'Python'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['sql', 'SQL'], ['bash', 'Shell'], ['xml', 'HTML'], ['css', 'CSS'], ['json', 'JSON'], ['go', 'Go'], ['rust', 'Rust'], ['plaintext', 'Plain']].map(([v, t]) => new Option(t, v)))
      pick.onchange = () => e.chain().focus().updateAttributes('codeBlock', { language: pick.value || null }).run()
      c.replaceChildren(pick, b('Copy', () => { void navigator.clipboard.writeText(e.state.selection.$from.parent.textContent); toast('Copied.') }), b('Leave the box', () => e.chain().focus().exitCode().run()))
    }
  }
  if (kind === 'code') (c.firstElementChild as HTMLSelectElement).value = e.getAttributes('codeBlock').language ?? ''
}
let dragging = false
function buildFloat() {
  const b = (i: keyof typeof I, label: string, run: (at: HTMLElement) => void) => { const x = iconButton(i, label, () => run(x)); x.addEventListener('pointerdown', y => y.preventDefault()); return x }
  $('float').append(b('bold', 'Bold', () => e.chain().focus().toggleBold().run()), b('italic', 'Italic', () => e.chain().focus().toggleItalic().run()), b('strike', 'Strike through', () => e.chain().focus().toggleStrike().run()), b('code', 'Code', () => e.chain().focus().toggleCode().run()), b('mark', 'Highlight', mark), b('pen', 'Ink colour', tint), b('link', 'Link', () => void editLink()), b('hide', 'Cover, to test yourself', () => e.chain().focus().toggleHide().run()))
  addEventListener('pointerdown', x => { if ((x.target as HTMLElement).closest?.('.tiptap')) dragging = true }, true)
  addEventListener('pointerup', () => { if (dragging) { dragging = false; setTimeout(around) } }, true)
}

/* ---------- testing, focus, versions, saving a copy ---------- */

const testing = () => document.body.classList.contains('testing')
function test(on: boolean) {
  let any = false
  e.state.doc.descendants(n => { if (n.marks.some(m => m.type.name === 'hide') || n.type.name === 'details') any = true })
  if (on && !any) return toast('Cover some words first: select them, then press the striped button.')
  if (on) { pen(false); e.commands.setTextSelection(e.state.selection.to); e.commands.blur() }
  document.body.classList.toggle('testing', on); e.setEditable(!on); coverAll(e); bar(); around()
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
    look = new Editor({ element: view, extensions: blocks({ ...host, borderMenu() {} }, () => ''), content: p.doc ?? undefined, editable: false })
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
  ink = saved?.items ?? []
  const start = saved?.doc ?? (first ? (await import('./templates')).TEMPLATES.find(t => t.id === first)?.html : undefined) ?? ''
  title.value = meta.title; document.title = name()
  const asks = PROMPTS[Math.floor(dateOf(meta.day ?? dayOf()).getTime() / 864e5) % PROMPTS.length]
  e = new Editor({
    element: $('text'), content: start, autofocus: !had?.peek && !meta.day && meta.title ? 'end' : false,
    extensions: [...blocks(host, n => (n.type.name === 'heading' ? 'Heading' : n.type.name === 'detailsSummary' ? 'What it’s about' : meta.day && !e?.state.doc.textContent ? asks : 'Write, or press / to insert')), Find, suggest('insert', '/', findInsert), suggest('docs', '[[', findDocs, { spaces: true, empty: 'No note or PDF by that name.' }),
      Seams.configure({ first: () => $('head').offsetHeight, laid(n, used) {
        $('page').style.setProperty('--rest', n > 1 ? `${Math.max(90, TALL - used + 60)}px` : '90px')
        if (n !== sheets) { sheets = n; count() }
        requestAnimationFrame(() => w?.relayout())
      } })],
    editorProps: {
      attributes: { 'aria-label': 'Note', spellcheck: 'true' },
      handlePaste: (_v, ev) => {
        const files = [...(ev.clipboardData?.files ?? [])], text = ev.clipboardData?.getData('text/plain') ?? '', rich = ev.clipboardData?.getData('text/html')
        if (files.length && !rich) { void putPictures(files); return true }
        const url = web(text)
        if (url && !e.isActive('codeBlock')) { if (e.state.selection.empty) void putLink(url); else e.chain().focus().setLink({ href: url }).run(); return true }
        if (!rich && !e.isActive('codeBlock') && /^(#{1,4} |[-*] |\d+\. |> |```|\|.+\|)|\*\*\S|\$\$/m.test(text) && text.includes('\n')) { e.chain().focus().insertContent(text, { contentType: 'markdown' }).run(); return true }
        return false
      },
      handleDrop: (v, ev, _s, moved) => {
        const files = [...(ev.dataTransfer?.files ?? [])]
        if (moved || !files.length) return false
        void putPictures(files, v.posAtCoords({ left: ev.clientX, top: ev.clientY })?.pos); return true
      },
      handleClickOn: (_v, _p, _n, _np, ev) => {
        const a = (ev.target as HTMLElement).closest('a[href]')
        if (a && !a.classList.contains('doclink') && (ev.metaKey || ev.ctrlKey || !e.isEditable || !e.state.selection.empty === false)) { window.open((a as HTMLAnchorElement).href, '_blank'); return true }
        return false
      },
    },
    onUpdate: () => { void remember(); touch(); count(); requestAnimationFrame(() => w?.relayout()) },
    onTransaction: ({ transaction: t }) => { if (e) { bar(); around(); if (t.docChanged) finished(t.before, t.doc) } }, onBlur: () => setTimeout(() => { if (!e.isFocused) $('float').hidden = true }, 150),
  })
  buildTop(); buildFloat(); finder = findBar(e); setTimeout(() => (settled = true), 1200)
  w = new Writer(env); await w.start(); w.inset(0, 0); w.showBar(false)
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
  $('page').addEventListener('click', c => { if (c.target === $('page') && !testing()) e.commands.focus('end') })
  addEventListener('scroll', () => { if (!$('float').hidden) around(); document.body.classList.toggle('scrolled', scrollY > 120) }, { passive: true })
  addEventListener('keydown', k => {
    const mod = k.metaKey || k.ctrlKey, c = k.key.toLowerCase()
    if (k.key === 'Escape' && document.body.classList.contains('focus') && !penning() && !document.querySelector('.menu, dialog')) return focus(false)
    if (!mod) return
    const does: Record<string, () => void> = { e: () => pen(!penning()), f: () => (k.shiftKey ? focus(!document.body.classList.contains('focus')) : finder.open()), k: () => void editLink(), s: () => void save().then(() => toast('Saved. Everything saves by itself, too.')) }
    if (safe) does.l = () => tell('lock')
    if (does[c] && !k.altKey) { k.preventDefault(); k.stopPropagation(); does[c]() }
  }, true)
  Object.assign(window, { note: { e, w, meta } })
}
void main()
