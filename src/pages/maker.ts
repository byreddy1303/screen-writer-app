import { degrees, PDFDocument, rgb, StandardFonts, type PDFImage } from 'pdf-lib'
import { h, iconButton, menu, open, pageFor, tell, toast } from '../app/ui'
import { native } from '../app/native'
import { coverOf } from '../app/store'
import { clothTile, tileSvg, WAYS } from '../core/cloth'
import type { Item } from '../core/types'
import { blobOf } from '../export/compose'
import { carried, unfolded, type Carried } from '../notes/carry'
import { arrange, copyOut, EMPTY, freshSize, HUES, MARKS, pinsOf, sizeIn, treeOf, wideOf, type Board, type MarkKind } from '../notes/graph'
import { titleOf } from '../notes/keep'
import { files, kv } from '../platform/kv'
import { fileName, saveInk, type Meta } from '../platform/library'
import { Doc, inLight, isDark, isNotes, keyOf, pathOf } from './document'
import { linksOnto } from './links'
import { cutter, portion, type Gap } from './parting'
import { brief, LONGEST, plan, range, type Box, type Leaf, type Options, type Where } from './plan'

export interface Making { doc: Doc; meta: Meta; items(): readonly Item[]; now(): string; picked(): string[]; give(b: Blob | Uint8Array, name: string): void; slides: boolean }
interface Extra { ink: boolean; hand: boolean; open: boolean; pins: boolean; light: boolean; /** Only notes with these marks; null for all of them. */ kinds: (MarkKind | 'plain')[] | null }
type Wish = Options & Extra
const USUAL: Wish = { where: 'after', paper: 'same', per: 'fit', lines: false, numbers: false, title: false, front: false, ink: true, hand: true, open: true, pins: true, light: false, kinds: null }
const WHERE: [Where, string, string][] = [['after', 'After each slide', 'M3 4h7v5H3zM3 11h7v5H3z|M3 11h7v5H3z'], ['beside', 'Beside it', 'M2 6h8v7H2zM11 6h8v7h-8z|M11 6h8v7h-8z'], ['below', 'Below it', 'M5 3h11v7H5zM5 11h11v7H5z|M5 11h11v7H5z'], ['end', 'All at the end', 'M2 5h5v4H2zM8 5h5v4H8zM14 5h5v4h-5zM2 11h5v4H2z|M2 11h5v4H2zM8 11h5v4H8z'], ['only', 'Only the notes', 'M4 5h13v10H4z|M4 5h13v10H4z'], ['none', 'No notes', 'M4 5h13v10H4z|']]

/**
 * Make a PDF of exactly the slides you want. Which of them, where their notes
 * go, how many to a page and what is left out are all shown on the real pages
 * before anything is saved.
 */
export function maker(m: Making) {
  const { doc, meta } = m, word = m.slides ? 'slide' : 'page', all = doc.slides()
  if (document.getElementById('maker')) return
  const inked = new Set(m.items().map(keyOf)), noted = (s: string) => doc.notesOf(s).some(k => doc.boardOf(k).cards.length || inked.has(k)), marked = (s: string, k: MarkKind) => doc.boardsOf(s).some(n => doc.boardOf(n).cards.some(c => c.mark === k && !(k === 'doubt' && c.done)))
  const first = m.picked().filter(k => !isNotes(k)), on = new Set(first.length > 1 ? first : all)
  let wish: Wish = { ...USUAL }, shut = false, name = meta.title, mine: Doc | null = null, leaves: Leaf[] = [], turn = 0, last = ''

  /* ---------- which slides ---------- */

  const list = h('div', { class: 'cells' }), box = h('input', { type: 'text', 'aria-label': `Which ${word}s, by number`, spellcheck: 'false' }), tally = h('p', { class: 'tally2' })
  const cells = new Map(all.map((k, i) => {
    const p = doc.page(k), c = h('canvas', { width: 260, height: Math.round((260 * p.h) / p.w) }), mark = meta.knows?.[k]?.how, b = h('button', { type: 'button', class: 'cell', 'data-k': k, 'aria-label': `${word} ${i + 1}`, onclick: (e: MouseEvent) => {
      const add = !on.has(k), a = last && e.shiftKey ? all.indexOf(last) : i
      for (const x of all.slice(Math.min(a, i), Math.max(a, i) + 1)) if (add) on.add(x); else on.delete(x)
      last = k; picked()
    } }, c, h('span', {}, String(i + 1), noted(k) ? h('i', { class: 'has', title: 'Has notes' }) : null, meta.stars?.includes(k) ? h('i', { class: 'star', title: 'Starred' }) : null, mark ? h('i', { class: `know ${mark}`, title: mark }) : null))
    return [k, b] as const
  }))
  list.append(...cells.values())
  const see = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { see.unobserve(e.target); const k = (e.target as HTMLElement).dataset.k!, c = e.target.querySelector('canvas')!; void doc.picture(m.items(), k, c.width / doc.page(k).w, true).then(x => c.getContext('2d')!.drawImage(x, 0, 0)) } }, { root: list, rootMargin: '300px' })
  for (const b of cells.values()) see.observe(b)
  const rules: [string, (k: string) => boolean][] = [['All', () => true], ['With notes', noted], ['Written on', k => inked.has(k) || doc.typedOn(k) || noted(k)], ['Starred', k => !!meta.stars?.includes(k)], ['Didn’t stick', k => /missed|shaky/.test(meta.knows?.[k]?.how ?? '')], ['With a doubt', k => marked(k, 'doubt')], ['With a formula', k => marked(k, 'formula')], ['With a PYQ', k => marked(k, 'pyq')]]
  const chips = h('div', { class: 'chips' }, ...rules.filter(([, f]) => all.some(f)).map(([label, f]) => h('button', { type: 'button', class: 'chip', onclick: (e: MouseEvent) => { if (!(e.metaKey || e.ctrlKey || e.shiftKey)) on.clear(); for (const k of all) if (f(k)) on.add(k); picked() }, title: 'Hold ⇧ to add to what is chosen' }, label)), h('button', { type: 'button', class: 'chip', onclick: () => { on.clear(); picked() } }, 'None'))
  box.addEventListener('change', () => { const r = range(box.value, all.length); if (r) { on.clear(); for (const n of r) on.add(all[n - 1]); picked() } else box.classList.add('wrong') }); box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') box.blur() })
  const picked = () => { for (const [k, b] of cells) b.setAttribute('aria-pressed', String(on.has(k))); box.classList.remove('wrong'); box.value = brief(all.map((k, i) => (on.has(k) ? i + 1 : 0)).filter(Boolean)); again() }

  /* ---------- how it is laid out ---------- */

  const panel = h('div', { class: 'wishes' }), icon = (d: string) => { const [a, b] = d.split('|'); return `<svg viewBox="0 0 21 20" width="34" height="32" aria-hidden="true"><path d="${a}" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="${b}" fill="currentColor" opacity=".34"/></svg>` }
  const set = (p: Partial<Wish>) => { wish = { ...wish, ...p }; void kv.set({ maker: wish }); options(); again() }
  const tick = (k: keyof Wish, label: string, hint = '', show = true) => (show ? h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: !!wish[k], onchange: (e: Event) => set({ [k]: (e.target as HTMLInputElement).checked }) }), h('span', {}, label, hint ? h('small', {}, hint) : null)) : null)
  const pick = <T extends string | number>(label: string, now: T, l: [T, string][], f: (v: T) => void) => h('div', { class: 'pickone', role: 'radiogroup', 'aria-label': label }, ...l.map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': now === v, onclick: () => f(v) }, t)))
  function options() {
    const any = all.some(noted), kinds = [...new Set(all.flatMap(s => doc.notesOf(s).flatMap(k => doc.boardOf(k).cards.map(c => c.mark ?? 'plain'))))] as (MarkKind | 'plain')[], notes = wish.where !== 'none', only = wish.kinds
    panel.replaceChildren(
      h('h3', {}, 'Notes'), h('div', { class: 'where', role: 'radiogroup', 'aria-label': 'Where the notes go' }, ...WHERE.map(([w, label, d]) => h('button', { type: 'button', role: 'radio', 'aria-checked': wish.where === w, disabled: !any && w === 'only', onclick: () => set({ where: w }), html: icon(d) }, h('span', {}, label)))),
      ...(notes && kinds.length > 1 ? [h('div', { class: 'chips kinds' }, h('button', { type: 'button', class: 'chip', 'aria-pressed': !only, onclick: () => set({ kinds: null }) }, 'Every note'), ...kinds.map(k => { const t = MARKS.find(x => x.id === k); return h('button', { type: 'button', class: 'chip', 'aria-pressed': !!only?.includes(k), style: t ? `--m:${t.c}` : undefined, onclick: () => { const n = new Set(only ?? []); if (!n.delete(k)) n.add(k); set({ kinds: n.size ? [...n] : null }) } }, t?.many ?? 'Unmarked') }))] : []),
      h('h3', {}, 'Paper'), pick('Paper', wish.paper, [['same', m.slides ? 'Slide size' : 'As it is'], ['a4', 'A4, to print']], v => set({ paper: v })), ...(wish.paper === 'a4' ? [pick('How many to a page', wish.per, [['fit', 'As many as fit'], [1, '1'], [2, '2'], [4, '4'], [6, '6']], v => set({ per: v }))] : []),
      h('h3', {}, 'What goes in'), h('div', { class: 'ticks' }, tick('ink', `Your ink on the ${word}s`), tick('hand', 'Your handwriting on the white slides', '', notes), tick('open', 'Notes that are shrunk or folded, opened', '', notes), tick('pins', 'Numbers showing where notes belong', '', notes), tick('light', 'Dark slides turned light', 'Saves ink when printing'), tick('lines', 'Lines to write on', 'Where there are no notes', /after|beside|below/.test(wish.where)), tick('numbers', 'Page numbers'), tick('title', 'The name at the top of each page'), tick('front', 'A front page with contents')))
  }

  /* ---------- a copy to work on ---------- */

  /** The notes as this PDF should show them, which needn't be how they are on the desk. */
  const shown = new Map<string, { of: Board; how: string; made: Promise<Carried> }>(), lie = new Map<string, Carried>()
  async function boardFor(key: string): Promise<Carried> {
    const of = doc.boardOf(key), how = `${wish.open}|${wish.kinds?.join() ?? ''}`, had = shown.get(key)
    if (had?.of === of && had.how === how) return had.made
    const made = (async () => {
      let b = wish.open ? unfolded(of) : of
      const ok = wish.kinds && ((c: { mark?: MarkKind }) => wish.kinds!.includes(c.mark ?? 'plain'))
      if (ok && b.cards.some(c => !ok(c))) { const left = new Set(b.cards.filter(ok).map(c => c.id)); b = { ...EMPTY, cards: b.cards.filter(c => left.has(c.id)), links: b.links.filter(l => left.has(l.b) && (left.has(l.a) || l.a === 'slide')) }; if (b.cards.length) { b = await (await mine!.press()).settle(key, b); b = arrange(b, sizeIn(b), freshSize(doc.page(key).own), 'columns') } }
      if (b !== of && b.cards.length) b = await (await mine!.press()).settle(key, b)
      // The handwriting on a note goes wherever that note has gone, and comes back with one that was shut.
      return b === of ? { board: b, del: [], add: [] } : carried(doc, m.items(), key, of, b, id => { const c = of.cards.find(x => x.id === id); return { w: wideOf(c), h: c?.h ?? 44 } })
    })()
    shown.set(key, { of, how, made }); return made
  }
  const items = () => { const l = [...lie.values()], out = new Set(l.flatMap(c => c.del)); return [...m.items().filter(i => !out.has(i)), ...l.flatMap(c => c.add)].filter(i => { const k = keyOf(i); return !!k && (isNotes(k) ? wish.hand && !wish.kinds : wish.ink) }) }
  const partings = new Map<string, Promise<{ gaps: Gap[]; tall: number }>>()
  /** Work out the pages again for what is chosen now. */
  async function replan(): Promise<Leaf[]> {
    if (!mine) return []
    const want = all.filter(k => on.has(k)), keys = wish.where === 'none' ? [] : want.flatMap(s => doc.notesOf(s))
    for (const k of keys) { const c = await boardFor(k); mine.boards.set(k, c.board); lie.set(k, c) }
    const ink = new Set(items().map(keyOf))
    // What is typed on the pages themselves is part of them, as it is now rather than when it was last saved.
    for (const k of want) if (mine.typable(k)) mine.boards.set(k, doc.boardOf(k))
    const marks = items(), parts = want.map(slide => { const p = mine!.whole(marks, slide); return { slide, w: p.w, h: p.h, notes: wish.where === 'none' ? [] : doc.notesOf(slide).filter(k => mine!.boardOf(k).cards.length || ink.has(k)).map(key => { const n = mine!.whole(marks, key); return { key, w: n.w, h: n.h } }) } })
    // A long note goes on from page to page. Where it can be parted is seen from the note itself.
    return plan(parts, wish, await cutter(mine, marks, parts.flatMap(p => [{ key: p.slide, w: p.w, h: p.h }, ...p.notes]).filter(n => n.h > n.w * 0.75 && (wish.paper === 'a4' ? n.h > n.w * 1.05 || +wish.per > 1 : n.h > LONGEST / 2)).map(n => n.key), partings, k => `${k}|${wish.hand} ${wish.open} ${wish.kinds} ${wish.ink}`))
  }

  /* ---------- looking at it ---------- */

  const view = h('div', { class: 'pages' }), save = h('button', { type: 'button', class: 'act' }, 'Save the PDF'), keep = h('button', { type: 'button', class: 'plain', title: 'A new PDF in your library, where the notes and ink can still be changed' }, 'Add to the library'), title = h('input', { type: 'text', value: name, 'aria-label': 'Name', spellcheck: 'false' })
  title.addEventListener('input', () => { name = title.value.trim() || meta.title; if (wish.title || wish.front) again() }); title.addEventListener('keydown', e => e.stopPropagation())
  const dark = new Map<string, Promise<boolean>>(), isBlack = (k: string) => { let d = dark.get(k); if (!d) dark.set(k, (d = isNotes(k) ? Promise.resolve(false) : isDark(mine!, k))); return d }
  const pictures = new Map<string, Promise<OffscreenCanvas>>()
  const pictureOf = async (k: string, scale: number) => { const light = wish.light && (await isBlack(k)), id = [k, scale.toFixed(3), light, isNotes(k) ? `${wish.hand} ${wish.open} ${wish.kinds}` : wish.ink].join('|'); let p = pictures.get(id); if (!p) pictures.set(id, (p = inLight(mine!, items(), k, scale, light))); return p }
  const pinned = (slide: string) => (wish.pins && wish.where !== 'none' ? pinsOf(doc.notesOf(slide).map(k => mine!.boardOf(k))).map(p => { const k = doc.notesOf(slide).find(n => mine!.boardOf(n).cards.some(c => c.id === p.cards[0]))!; return { ...p, c: HUES[(treeOf(mine!.boardOf(k)).hue.get(p.cards[0]) ?? 0) % HUES.length] } }) : [])
  const drawer = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { drawer.unobserve(e.target); void draw(e.target as HTMLCanvasElement) } }, { root: view, rootMargin: '500px' })
  /** One page, as it will be saved. */
  async function draw(c: HTMLCanvasElement) {
    const t = turn, i = +c.dataset.i!, front = wish.front && i < 0, l = front ? null : leaves[i], g = c.getContext('2d')!, z = c.width / (l?.w ?? frontSize().w)
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
    if (!l) { const p = await (await mine!.press()).picture_(frontHtml(), frontSize().w, frontSize().h, z); if (p && t === turn) g.drawImage(p, 0, 0); return }
    for (const b of l.boxes) {
      if (!b.key) { ruled(b, (x1, y1, x2, y2) => { g.strokeStyle = '#b9cfe9'; g.lineWidth = 0.8 * z; g.beginPath(); g.moveTo(x1 * z, y1 * z); g.lineTo(x2 * z, y2 * z); g.stroke() }); continue }
      const all = mine!.whole(items(), b.key), p = await pictureOf(b.key, Math.min(4, (b.w * z) / all.w, 30000 / all.h)), { from, to } = b.part ?? { from: 0, to: 1 }; if (t !== turn) return
      g.drawImage(p, 0, from * p.height, p.width, (to - from) * p.height, b.x * z, b.y * z, b.w * z, b.h * z)
      if (l.boxes.length > 1 || wish.paper === 'a4') { g.strokeStyle = '#c3ccd9'; g.lineWidth = 0.6 * z; g.strokeRect(b.x * z, b.y * z, b.w * z, b.h * z) }
      if (!isNotes(b.key)) { const own = mine!.page(b.key), k = b.w / all.w; for (const q of pinned(b.key)) { const x = (b.x + (all.x + q.spot.x * own.own.w) * k) * z, y = (b.y + (all.y + q.spot.y * own.own.h) * k) * z, r = 8.5 * k * z * (own.w / 842); g.beginPath(); g.arc(x, y, r + 1.4 * k * z, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = q.c; g.fill(); g.fillStyle = '#fff'; g.font = `700 ${r * 1.25}px "Anek Latin Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(q.n), x, y + r * 0.08) } }
    }
    g.fillStyle = '#59617d'; g.textBaseline = 'alphabetic'
    if (wish.title) { g.textAlign = 'left'; g.font = `600 ${11 * z}px "Eczar Variable", "Tiro Telugu", serif`; g.fillText(name, headX(l) * z, headY() * z) }
    if (wish.numbers) { g.textAlign = 'center'; g.font = `500 ${10 * z}px "Anek Latin Variable", sans-serif`; g.fillText(String(i + 1 + (wish.front ? 1 : 0)), (l.w / 2) * z, (l.h - footY()) * z) }
  }
  const headX = (_l: Leaf) => (wish.paper === 'a4' ? 26 : 10), headY = () => (wish.paper === 'a4' ? 32 : 16), footY = () => (wish.paper === 'a4' ? 20 : 7)
  const ruled = (b: Box, line: (x1: number, y1: number, x2: number, y2: number) => void) => { const gap = Math.max(16, Math.min(28, b.h / 14)); for (let y = b.y + gap * 1.4; y < b.y + b.h - 4; y += gap) line(b.x, y, b.x + b.w, y) }
  /** On screen, a page is never drawn wider than it needs to be to read. */
  function again() {
    const t = ++turn, n = on.size
    tally.textContent = n ? `${n} of ${all.length} ${word}s` : `No ${word}s chosen yet`
    clearTimeout(waiting); waiting = window.setTimeout(async () => {
      if (!mine) return
      const l = await replan(); if (t !== turn || shut) return
      leaves = l; const total = l.length + (wish.front && l.length ? 1 : 0), room = Math.min(620, view.clientWidth - 56)
      save.disabled = keep.disabled = !l.length; save.textContent = l.length ? `Save the PDF, ${total} page${total === 1 ? '' : 's'}` : 'Save the PDF'
      const wide = Math.max(...l.map(x => x.w), 1), one = (i: number, w: number, tall: number) => { const show = Math.max(140, room * Math.min(1, w / wide)), c = h('canvas', { width: Math.round(show * Math.min(2, devicePixelRatio)), 'data-i': i }); c.height = Math.round((c.width * tall) / w); c.style.width = `${show}px`; return h('figure', {}, c, h('figcaption', {}, i < 0 ? 'Front page' : String(i + 1 + (wish.front ? 1 : 0)))) }
      drawer.disconnect(); const at = view.scrollTop
      view.replaceChildren(...(l.length ? [...(wish.front ? [one(-1, frontSize().w, frontSize().h)] : []), ...l.map((x, i) => one(i, x.w, x.h))] : [h('p', { class: 'none' }, on.size ? 'None of these have notes on them.' : `Choose some ${word}s on the left.`)]))
      view.scrollTop = at; view.querySelectorAll('canvas').forEach(c => drawer.observe(c))
    }, 160)
  }
  let waiting = 0

  /* ---------- the front page ---------- */

  const frontSize = () => (wish.paper === 'a4' || !leaves.length ? { w: 595, h: 842 } : { w: Math.round(leaves[0].w), h: Math.round(leaves[0].h) })
  function frontHtml() {
    const { w, h: tall } = frontSize(), c = coverOf(meta), t = clothTile(c.cloth), way = WAYS[c.way % WAYS.length].c, k = w / 842, esc = (s: string) => s.replace(/[&<>"]/g, x => `&#${x.charCodeAt(0)};`)
    const lines = all.filter(s => leaves.some(l => l.slides.includes(s))).map(s => { const at = leaves.findIndex(l => l.slides.includes(s)) + 2, said = doc.boardsOf(s).flatMap(n => treeOf(doc.boardOf(n)).order.filter(o => !o.deep).map(o => titleOf(doc.boardOf(n).cards.find(x => x.id === o.id)!))).filter(x => !/^(Picture|Note|Diagram|Table)$/.test(x)).slice(0, 2).join('. '); return { n: doc.numberOf(s), said, at } }), fits = Math.floor((tall - 250 * k) / (21 * k)), cols = w > tall ? 3 : 2, shownLines = lines.slice(0, fits * cols)
    return `<div class="frontis" style="width:${w}px;height:${tall}px;zoom:1;--k:${k}"><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${54 * k}"><defs><pattern id="fc" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="scale(${0.62 * k})">${tileSvg(t, way)}</pattern></defs><rect width="100%" height="100%" fill="${way[0]}"/><rect width="100%" height="100%" fill="url(#fc)"/></svg><h1>${esc(name)}</h1><p>${on.size} ${word}${on.size === 1 ? '' : 's'}${wish.where === 'none' ? '' : ` with notes`}, ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p><div class="toc" style="columns:${cols}">${shownLines.map(l => `<div><b>${word === 'slide' ? 'Slide' : 'Page'} ${l.n}</b><span>${esc(l.said)}</span><i>${l.at}</i></div>`).join('')}</div></div>`
  }

  /* ---------- saving it ---------- */

  async function bytes(): Promise<Uint8Array> {
    const l = await replan(), d = mine!, ink = items(), keys = [...new Set(l.flatMap(x => x.boxes.map(b => b.key)).filter((k): k is string => !!k))], light = new Set<string>()
    if (wish.light) for (const k of keys) if (await isBlack(k)) light.add(k)
    const part = await PDFDocument.load(await d.toPdf(ink, keys, false)), at = new Map(keys.map((k, i) => [k, i])), out = await PDFDocument.create()
    out.setTitle(name); out.setCreator('Kalam')
    const bold = await out.embedFont(StandardFonts.HelveticaBold), plain = await out.embedFont(StandardFonts.Helvetica), stamps = new Map<string, PDFImage>()
    const hex = (c: string) => { const v = parseInt(c.slice(1), 16); return rgb((v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255) }
    /** Words in any script, drawn with the app's own typefaces. */
    const words = async (s: string, size: number) => { const id = `${s}|${size}`; let i = stamps.get(id); if (!i) { const k = 4, c = new OffscreenCanvas(4, 4), g = c.getContext('2d')!, f = `600 ${size * k}px "Eczar Variable", "Tiro Telugu", serif`; g.font = f; c.width = Math.ceil(g.measureText(s).width) + 8; c.height = Math.ceil(size * k * 1.5); g.font = f; g.fillStyle = '#59617d'; g.textBaseline = 'alphabetic'; g.fillText(s, 0, size * k * 1.1); stamps.set(id, (i = await out.embedPng(await (await blobOf(c)).arrayBuffer()))) } return i }
    if (wish.front) await addFront(out)
    // Slides just as they are keep their links, so those pages are taken whole.
    const whole = (x: Leaf) => { const [b] = x.boxes; return x.boxes.length === 1 && !!b.key && !b.part && !light.has(b.key) && Math.abs(x.w - b.w) < 0.01 && Math.abs(x.h - b.h) < 0.01 }, taken = l.filter(whole), copies = new Map((await out.copyPages(part, taken.map(x => at.get(x.boxes[0].key!)!))).map((p, i) => [taken[i], p]))
    // The rest are drawn, all brought over at once, so that what several share is in the file only once.
    const nameOf = (b: Box) => `${b.key}|${b.part?.from ?? 0}`, drawn = [...new Map(l.filter(x => !copies.has(x)).flatMap(x => x.boxes).filter(b => b.key && !light.has(b.key)).map(b => [nameOf(b), b])).values()]
    const shapes = await out.embedPages(drawn.map(b => part.getPage(at.get(b.key!)!)), drawn.map(b => { const c = part.getPage(at.get(b.key!)!).getCropBox(), { from, to } = b.part ?? { from: 0, to: 1 }; return { left: c.x, right: c.x + c.width, bottom: c.y + c.height * (1 - to), top: c.y + c.height * (1 - from) } })), forms = new Map(drawn.map((b, i) => [nameOf(b), shapes[i]]))
    for (const [i, x] of l.entries()) {
      const taken = copies.get(x), page = taken ? out.addPage(taken) : out.addPage([x.w, x.h])
      for (const b of x.boxes) {
        const y = x.h - b.y - b.h
        if (!b.key) { ruled(b, (x1, y1, x2, y2) => page.drawLine({ start: { x: x1, y: x.h - y1 }, end: { x: x2, y: x.h - y2 }, thickness: 0.7, color: rgb(0.73, 0.81, 0.91) })); continue }
        if (!taken) {
          if (light.has(b.key)) page.drawImage(await out.embedJpg(await (await blobOf(portion(await inLight(d, ink, b.key, Math.min(4, 2000 / d.whole(ink, b.key).w), true), b.part), 'image/jpeg', 0.9)).arrayBuffer()), { x: b.x, y, width: b.w, height: b.h })
          else {
            const r = ((part.getPage(at.get(b.key)!).getRotation().angle % 360) + 360) % 360, f = forms.get(nameOf(b))!
            // A page that was turned is drawn lying down, so it is stood up as it goes in.
            page.drawPage(f, r === 90 ? { x: b.x, y: y + b.h, width: b.h, height: b.w, rotate: degrees(-90) } : r === 180 ? { x: b.x + b.w, y: y + b.h, width: b.w, height: b.h, rotate: degrees(180) } : r === 270 ? { x: b.x + b.w, y, width: b.h, height: b.w, rotate: degrees(90) } : { x: b.x, y, width: b.w, height: b.h })
          }
          if (x.boxes.length > 1 || wish.paper === 'a4') page.drawRectangle({ x: b.x, y, width: b.w, height: b.h, borderColor: rgb(0.76, 0.8, 0.85), borderWidth: 0.6 })
          linksOnto(page, part.getPage(at.get(b.key)!), { x: b.x, y, w: b.w }, b.part)
        }
        if (!isNotes(b.key)) { const own = d.page(b.key), all = d.whole(ink, b.key), k = b.w / all.w, r = 8.5 * k * (own.w / 842), turned = !!taken && page.getRotation().angle % 360, box = page.getCropBox(), o = taken ? box : { x: 0, y: 0 }; if (!turned) for (const q of pinned(b.key)) { const cx = o.x + b.x + (all.x + q.spot.x * own.own.w) * k, cy = o.y + x.h - (b.y + (all.y + q.spot.y * own.own.h) * k), s = String(q.n), size = r * 1.3; page.drawCircle({ x: cx, y: cy, size: r + 1.4 * k, color: rgb(1, 1, 1) }); page.drawCircle({ x: cx, y: cy, size: r, color: hex(q.c) }); page.drawText(s, { x: cx - bold.widthOfTextAtSize(s, size) / 2, y: cy - size * 0.35, size, font: bold, color: rgb(1, 1, 1) }) } }
      }
      if (wish.title) { const s = await words(name, 11); page.drawImage(s, { x: headX(x), y: x.h - headY() - 4.4, width: s.width / 4, height: s.height / 4 }) }
      if (wish.numbers) { const s = String(i + 1 + (wish.front ? 1 : 0)); page.drawText(s, { x: x.w / 2 - plain.widthOfTextAtSize(s, 9.5) / 2, y: footY(), size: 9.5, font: plain, color: rgb(0.35, 0.38, 0.49) }) }
    }
    return out.save()
  }
  async function addFront(out: PDFDocument) {
    const { w, h: tall } = frontSize(), press = await mine!.press(), pdf = native.canPrint ? await native.printPdf(`<!doctype html><html class="plainly"><meta charset="utf-8"><base href="${new URL('.', location.href).href}"><link rel="stylesheet" href="faces.css"><link rel="stylesheet" href="sheet.css"><style>@page{size:${w}pt ${tall}pt;margin:0} html,body{margin:0;background:#fff!important;min-height:0} .frontis{zoom:1.33333!important}</style><body>${frontHtml()}</body></html>`).then(b => PDFDocument.load(new Uint8Array(b))).catch(() => null) : null
    if (pdf) { const [p] = await out.copyPages(pdf, [0]); out.addPage(p); return }
    const pic = await press.picture_(frontHtml(), w, tall, 2.6); if (pic) out.addPage([w, tall]).drawImage(await out.embedPng(await (await blobOf(pic)).arrayBuffer()), { x: 0, y: 0, width: w, height: tall })
  }
  const busy = async (b: HTMLButtonElement, saying: string, f: () => Promise<void>) => { const was = b.textContent; save.disabled = keep.disabled = true; b.textContent = saying; try { await f() } catch (e) { toast((e as Error).message) } finally { save.disabled = keep.disabled = false; b.textContent = was } }
  save.onclick = () => void busy(save, 'Making the PDF…', async () => { m.give(await bytes(), fileName(name, 'pdf')); toast('Saved in Downloads.') })
  keep.onclick = () => void busy(keep, 'Adding it…', async () => { const id = await asDocument(); tell('changed'); toast(`“${name}” is in your library, with its notes and ink.`, { label: 'Open it', run: () => { close(); open(pageFor(id)) } }) })

  /** A new document of the chosen slides. Notes and ink are copied into it as they are, so all of it can still be changed. */
  async function asDocument(): Promise<string> {
    const want = all.filter(k => on.has(k)), id = `pdf:made-${crypto.randomUUID().slice(0, 13)}`, bare = await mine!.toPdf([], want), fresh: Item[] = [], boards: Record<string, Board> = {}, notes: Record<string, string[]> = {}, moved = new Map<string, string>()
    // Pictures belong to the document they are in, so each gets a copy of its own.
    const adopt = async (src: string) => { let to = moved.get(src); if (!to) { const b = await files.get(src); if (!b) return src; to = `${id}:pic-${crypto.randomUUID().slice(0, 13)}`; moved.set(src, to); await files.put(to, b) } return to }
    const deep = async (x: unknown): Promise<unknown> => { if (Array.isArray(x)) return Promise.all(x.map(deep)); if (!x || typeof x !== 'object') return x; const o: Record<string, unknown> = {}; for (const [k, v] of Object.entries(x)) o[k] = k === 'src' && typeof v === 'string' && v.includes(':pic-') ? await adopt(v) : await deep(v); return o }
    for (const [i, s] of want.entries()) {
      const key = String(i + 1), p = doc.page(s), over = (from: string, to: string) => async (x: Item) => fresh.push({ ...((await deep(structuredClone(x))) as Item), id: crypto.randomUUID().slice(0, 13), anchor: { ...x.anchor!, path: pathOf(to) }, ...(from ? {} : {}) } as Item)
      if (wish.ink) for (const x of m.items()) if (keyOf(x) === s) await over(s, key)(x)
      if (wish.where !== 'none') for (const n of doc.notesOf(s)) {
        const b = doc.boardOf(n), to = `+notes-${Math.round(p.own.w)}x${Math.round(p.own.h)}-${crypto.randomUUID().slice(0, 8)}`, c = copyOut(b, b.cards.map(x => x.id), true)
        // Room added beside a slide is part of the slide now, so places on it are a smaller share of the whole.
        boards[to] = (await deep({ ...c, more: b.more, links: c.links.map(l => (l.spot ? { ...l, spot: { x: (l.spot.x * p.own.w) / p.w, y: (l.spot.y * p.own.h) / p.h, ...(l.spot.w && { w: (l.spot.w * p.own.w) / p.w, h: (l.spot.h! * p.own.h) / p.h }) } } : l)) })) as Board
        ;(notes[key] ??= []).push(to)
        if (wish.hand) for (const x of m.items()) if (keyOf(x) === n) await over(n, to)(x)
      }
    }
    await files.put(id, new Blob([bare as BlobPart], { type: 'application/pdf' }))
    const at = (k: string) => String(want.indexOf(k) + 1), stars = meta.stars?.filter(k => on.has(k)).map(at), knows = Object.fromEntries(Object.entries(meta.knows ?? {}).filter(([k]) => on.has(k)).map(([k, v]) => [at(k), v]))
    const made: Meta = { id, kind: 'pdf', title: name === meta.title ? `${name}, chosen ${word}s` : name, count: fresh.length, updated: Date.now(), pages: want.length, view: meta.view, within: meta.within, shelf: meta.shelf, cover: meta.cover, tags: meta.tags, ...(Object.keys(notes).length && { notes, beside: true }), ...(stars?.length && { stars }), ...(Object.keys(knows).length && { knows }) }
    await kv.set(Object.fromEntries(Object.entries(boards).map(([k, b]) => [`board:${id}|${k}`, b])))
    await saveInk(made, fresh)
    return id
  }

  /* ---------- the window ---------- */

  const close = () => { if (shut) return; shut = true; el.remove(); removeEventListener('keydown', keys, true); see.disconnect(); drawer.disconnect(); mine?.close() }
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu, dialog[open]')) { e.preventDefault(); e.stopPropagation(); close() } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); e.stopPropagation(); for (const k of all) on.add(k); picked() } else if (!(e.target instanceof HTMLInputElement) && /^[a-z]$/i.test(e.key) && !e.metaKey && !e.ctrlKey) e.stopPropagation() }
  const el = h('div', { id: 'maker', role: 'dialog', 'aria-label': 'Make a PDF' }, h('header', {}, h('h2', {}, 'Make a PDF'), title, h('span', { class: 'gap' }), keep, save, iconButton('close', 'Close', close, 'Esc')),
    h('section', { class: 'which' }, h('h3', {}, `Which ${word}s`), chips, box, tally, list), h('section', { class: 'look' }, view), h('section', { class: 'how2' }, panel))
  document.body.append(el); addEventListener('keydown', keys, true)
  view.replaceChildren(h('p', { class: 'none' }, 'Laying out the pages…')); void menu
  void (async () => {
    const saved = await kv.get<Partial<Wish>>('maker').catch(() => undefined)
    wish = { ...USUAL, ...saved, kinds: null }; options()
    mine = await Doc.open(structuredClone({ ...meta })); if (shut) return mine.close()
    picked()
  })()
}
