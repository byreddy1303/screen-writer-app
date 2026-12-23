import { cardOf, MARKS, treeOf, type Board, type Card, type MarkKind } from '../notes/graph'
import { loadOf, type Load } from '../notes/due'
import { wordsOf } from '../notes/keep'
import { clothTile, tileSvg, WAYS } from '../core/cloth'
import { fileName, list, type Meta } from '../platform/library'
import { kv } from '../platform/kv'
import { native } from './native'
import { coverOf } from './store'
import { give, h, pageFor, toast } from './ui'

interface Noted { meta: Meta; slides: string[]; boards: Map<string, Board>; load: Load }
interface One { of: Noted; slide: string; key: string; card: Card }
const wordFor = (m: Meta) => (m.view === 'slides' ? 'slide' : 'page')
const many = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
/** The boards of a page: what is typed on it, and its white slides. */
const boardsOf = (m: Meta, slide: string) => [...(m.typed?.includes(slide) ? [slide] : []), ...(m.notes?.[slide] ?? [])]

/** Every document with notes on its slides, and what there is to go over in each. */
async function gather(): Promise<Noted[]> {
  const metas = (await list()).filter(m => (m.notes || m.typed) && m.kind !== 'web'), boards = await kv.getMany<Board>((await Promise.all(metas.map(m => kv.keys(`board:${m.id}|`)))).flat())
  return metas.map(meta => {
    const mine = new Map(Object.entries(boards).filter(([k]) => k.startsWith(`board:${meta.id}|`)).map(([k, b]) => [k.slice(`board:${meta.id}|`.length), b]))
    const slides = (meta.order ?? Array.from({ length: meta.pages ?? 1 }, (_, i) => String(i + 1))).filter(k => !k.startsWith('+notes-'))
    return { meta, slides, boards: mine, load: loadOf(meta, slides, s => boardsOf(meta, s).some(k => mine.get(k)?.cards.length)) }
  }).filter(n => [...n.boards.values()].some(b => b.cards.length) || n.load.due.length)
}

/**
 * Everything there is to revise, whichever PDF it is in: the slides whose turn
 * has come round again, and every doubt, formula, trap and earlier question
 * that was marked, side by side.
 */
export async function revise(o: { view: HTMLElement; open(href: string): void; stay(): boolean; shelves: string[]; /** Change a note in a document that is open in a tab. False if it isn't. */ amend(id: string, key: string, card: string, c: Partial<Card>): Promise<boolean> }) {
  const all = await gather(), { view } = o
  if (!o.stay()) return
  const head = h('header', { class: 'head' }, h('h1', {}, 'Revise', h('small', { lang: 'te' }, 'పునశ్చరణ')))
  if (!all.length) return view.replaceChildren(head, h('div', { class: 'none' }, h('p', {}, 'Slides you have made notes on come here to be gone over.'), h('p', {}, 'Open a PDF, press Notes, and write beside any slide. Then press the bulb to test yourself. What you miss comes back here the next day; what you know comes back after three days, then a week, then two, for as long as you keep knowing it.')))
  let mark: MarkKind | null = null, shelf = '', query = '', still: import('../notes/still').Still | null = null
  const near = (n: Noted) => !shelf || n.meta.shelf === shelf

  /* ---------- whose turn it is ---------- */

  const swatch = (m: Meta) => { const c = coverOf(m), t = clothTile(c.cloth), w = WAYS[c.way % WAYS.length].c, id = `v${Math.random().toString(36).slice(2, 8)}`; return `<svg class="swatch" aria-hidden="true"><defs><pattern id="${id}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="scale(.36)">${tileSvg(t, w)}</pattern></defs><rect width="100%" height="100%" fill="${w[0]}"/><rect width="100%" height="100%" fill="url(#${id})"/></svg>` }
  const turns = h('section', { class: 'turns' })
  const drawTurns = () => {
    const here = all.filter(near), due = here.filter(n => n.load.due.length).sort((a, b) => b.load.due.length - a.load.due.length), fresh = here.filter(n => n.load.fresh.length && !n.load.due.length), n = due.reduce((t, x) => t + x.load.due.length, 0), soon = here.reduce((t, x) => t.map((v, i) => v + x.load.soon[i]), Array<number>(7).fill(0)), week = soon.reduce((a, b) => a + b, 0)
    const row = (x: Noted, how: 'due' | 'fresh') => {
      const w = wordFor(x.meta), k = x.load[how].length, miss = x.load.due.filter(s => x.meta.knows?.[s]?.how === 'missed').length
      return h('li', {}, h('span', { class: 'cloth', html: swatch(x.meta) }), h('div', {}, h('b', {}, x.meta.title), h('small', {}, how === 'due' ? `${many(k, w)}${miss ? `, ${miss} missed last time` : ''}${x.load.fresh.length ? `. ${x.load.fresh.length} more not tried yet` : ''}` : `${many(k, w)} with notes you haven’t tried yet`)),
        h('button', { type: 'button', class: how === 'due' ? 'act' : 'plain', 'aria-label': `Go over ${x.meta.title}`, onclick: () => o.open(`${pageFor(x.meta.id)}&recall=${how}`) }, how === 'due' ? 'Go over them' : 'Try them'))
    }
    turns.replaceChildren(h('h2', {}, n ? `${n} to go over today` : 'Nothing is due today'), ...(due.length ? [h('ul', { class: 'rounds' }, ...due.map(x => row(x, 'due')))] : []),
      h('p', { class: 'ahead' }, week ? [soon[0] ? `${soon[0]} tomorrow` : '', week - soon[0] ? `${week - soon[0]} later this week` : ''].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()) + '.' : n ? '' : 'Each time you know something it waits longer before it comes back.'),
      ...(fresh.length ? [h('details', { open: !due.length }, h('summary', {}, `Not tried yet, ${fresh.reduce((t, x) => t + x.load.fresh.length, 0)}`), h('ul', { class: 'rounds' }, ...fresh.map(x => row(x, 'fresh'))))] : []))
  }

  /* ---------- everything marked ---------- */

  const ones = (): One[] => all.filter(near).flatMap(of => of.slides.flatMap(slide => boardsOf(of.meta, slide).flatMap(key => { const b = of.boards.get(key); return b ? treeOf(b).order.map(x => ({ of, slide, key, card: cardOf(b, x.id)! })) : [] })))
  const chips = h('div', { class: 'kinds marks', role: 'tablist', 'aria-label': 'Marked as' }), find = h('input', { type: 'search', placeholder: 'Find in all your notes', 'aria-label': 'Find in all your notes' }), does = h('div', { class: 'does3' }), grid = h('div', { class: 'slips' })
  const where = o.shelves.length ? h('select', { 'aria-label': 'Shelf', onchange: (e: Event) => { shelf = (e.target as HTMLSelectElement).value; drawTurns(); void show() } }, h('option', { value: '' }, 'Every shelf'), ...o.shelves.map(s => h('option', { value: s }, s))) : null
  const left = (c: Card) => c.mark !== 'doubt' || !c.done
  let asked = 0
  async function show() {
    const mine = ++asked, every = ones(), q = query.trim().toLowerCase(), count = (m: MarkKind) => every.filter(x => x.card.mark === m && left(x.card)).length, has = MARKS.filter(m => every.some(x => x.card.mark === m.id))
    if (mark && !has.some(m => m.id === mark)) mark = null
    mark ??= has.find(m => m.id === 'doubt' && count('doubt'))?.id ?? has.find(m => count(m.id))?.id ?? null
    chips.replaceChildren(...has.map(m => h('button', { type: 'button', role: 'tab', 'aria-selected': !q && mark === m.id, style: `--m:${m.c}`, onclick: () => { mark = m.id; find.value = query = ''; void show() } }, m.many, h('i', {}, String(count(m.id))))))
    // Doubts still open come first; those cleared up stay below, to be seen again if wanted.
    const got = every.filter(x => (q ? wordsOf(x.card.doc).toLowerCase().includes(q) : x.card.mark === mark)).sort((a, b) => +!left(a.card) - +!left(b.card)), m = MARKS.find(x => x.id === mark), what = q ? `Notes about ${query.trim()}` : m?.many ?? 'Notes'
    does.replaceChildren(...(got.length ? [h('button', { type: 'button', class: 'plain', onclick: () => void copy(got) }, 'Copy as text'), ...(native.canPrint ? [h('button', { type: 'button', class: 'plain', onclick: (e: Event) => void print(got, what, e.currentTarget as HTMLButtonElement) }, 'Save as a PDF')] : [])] : []))
    grid.replaceChildren(...(got.length ? [] : [h('p', { class: 'none' }, q ? `No note has “${query.trim()}” in it.` : has.length ? 'Nothing here now.' : 'Mark a note as a doubt, a formula or a trap, and it is gathered here with all the others.')]))
    if (!got.length) return
    still ??= new (await import('../notes/still')).Still()
    let group: HTMLElement | null = null, last: Noted | null = null, n = 0
    for (const x of got.slice(0, 400)) {
      if (last !== x.of) { last = x.of; group = h('div', { class: 'slipset' }); grid.append(h('h3', {}, h('span', { class: 'cloth', html: swatch(x.of.meta) }), x.of.meta.title), group) }
      const el = await still.of(x.card.doc)
      if (mine !== asked || !o.stay()) return
      group!.append(slip(x, el))
      if (++n % 8 === 0) await new Promise(r => requestAnimationFrame(r))
    }
    if (got.length > 400) grid.append(h('p', { class: 'none' }, `The first 400 of ${got.length} are shown. Search to narrow it down.`))
  }
  const slip = (x: One, el: HTMLElement) => {
    const c = x.card, m = MARKS.find(k => k.id === c.mark), box = h('article', { class: `slip${c.done ? ' done' : ''}`, style: `--m:${m?.c ?? 'var(--dim)'};${c.font ? `font-family:${c.font}` : ''}` }, el), go = () => o.open(`${pageFor(x.of.meta.id)}&card=${encodeURIComponent(`${x.key}|${c.id}`)}`)
    const at = x.of.slides.indexOf(x.slide) + 1, w = wordFor(x.of.meta)
    box.append(h('footer', {}, h('button', { type: 'button', class: 'to', onclick: go }, `${w[0].toUpperCase()}${w.slice(1)} ${at}`), ...(c.mark === 'doubt' ? [h('label', {}, h('input', { type: 'checkbox', checked: !!c.done, onchange: async (e: Event) => { const done = (e.target as HTMLInputElement).checked; await clear(x, done); box.classList.toggle('done', done); setTimeout(() => void show(), 500) } }), 'Cleared up')] : []), ...(x.card.mark && query.trim() ? [h('small', {}, m!.name)] : [])))
    el.addEventListener('click', e => { if ((e.target as Element).closest('a')) { e.preventDefault() } if (getSelection()?.isCollapsed !== false) go() })
    return box
  }
  /** Settle a doubt from here. If the document is open in a tab, its own page does it, so that neither undoes the other's work. */
  async function clear(x: One, done: boolean) {
    const b = x.of.boards.get(x.key)!, next = { ...b, cards: b.cards.map(c => (c.id === x.card.id ? { ...c, done: done || undefined } : c)) }
x.of.boards.set(x.key, next)
    if (!(await o.amend(x.of.meta.id, x.key, x.card.id, { done: done || undefined }))) await kv.set({ [`board:${x.of.meta.id}|${x.key}`]: next })
  }
  async function copy(l: One[]) { const out: string[] = []; for (const x of l) out.push(`${(await still!.words(x.card.doc)).trim()}\n(${x.of.meta.title}, ${wordFor(x.of.meta)} ${x.of.slides.indexOf(x.slide) + 1})`); await navigator.clipboard.writeText(out.join('\n\n')); toast('Copied as text.') }
  async function print(l: One[], what: string, b: HTMLButtonElement) {
    const said = b.textContent; b.disabled = true; b.textContent = 'Making it…'
    try {
      const parts: string[] = [], { sheetOf } = await import('../notes/face'), { clothsIn } = await import('./cloths'); let of: Noted | null = null
      for (const x of l) {
        if (of !== x.of) { of = x.of; parts.push(`<h2 class="from">${of.meta.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</h2>`) }
        const el = await still!.of(x.card.doc, true), m = MARKS.find(k => k.id === x.card.mark)
        parts.push(`<div class="one"><article class="card" style="--c:${m?.c ?? '#2b3fa0'}"><div class="text">${el.outerHTML}</div></article><small>${wordFor(x.of.meta)} ${x.of.slides.indexOf(x.slide) + 1}</small></div>`)
      }
      give(await native.printPdf(sheetOf(what, parts, await clothsIn(parts.join('')))), fileName(what, 'pdf')); toast('Saved in Downloads.')
    } catch (e) { toast((e as Error).message) } finally { b.disabled = false; b.textContent = said }
  }

  let wait = 0
  find.addEventListener('input', () => { clearTimeout(wait); wait = window.setTimeout(() => { query = find.value; void show() }, 200) })
  view.replaceChildren(head, turns, h('section', { class: 'marked' }, h('div', { class: 'bar3' }, chips, h('span', { class: 'gap' }), where, find, does), grid))
  drawTurns(); await show()
}
