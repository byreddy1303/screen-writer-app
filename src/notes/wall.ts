import { iconButton, give, h, toast } from '../app/ui'
import { native } from '../app/native'
import { fileName } from '../platform/library'
import type { DeskBar } from './bar'
import type { Desk } from './desk'
import { cardOf, MARKS, treeOf, type Card, type MarkKind } from './graph'
import { countMarks, titleOf, wordsOf } from './keep'

interface One { key: string; slide: string; card: Card }

/**
 * All the notes in a document at once: every white slide as a small picture, or
 * every formula, trap or doubt gathered in one list, whichever slide it is on.
 */
export function wall(d: Desk, bar: DeskBar) {
  const { r } = d, { doc, meta } = r
  if (document.getElementById('wall')) return
  d.done(); void d.flush()
  let mark: MarkKind | '' = '', query = ''
  const grid = h('div', { class: 'grid' }), find = h('input', { type: 'search', placeholder: 'Find in your notes', 'aria-label': 'Find in your notes' }), chips = h('div', { class: 'chips', role: 'tablist' }), does = h('div', { class: 'does2' })
  const shut = () => { box.remove(); removeEventListener('keydown', esc, true) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu, dialog[open]')) { e.preventDefault(); e.stopPropagation(); shut() } }
  const box = h('div', { id: 'wall', role: 'dialog', 'aria-label': 'All notes' }, h('header', {}, h('h2', {}, 'All notes'), chips, h('span', { class: 'gap' }), find, does, iconButton('close', 'Close', shut, 'Esc')), grid)
  document.body.append(box); addEventListener('keydown', esc, true)

  // What is typed on a page itself counts too, with the page in the place of its white slide.
  const keys = () => doc.slides().flatMap(s => doc.boardsOf(s).map(key => ({ key, slide: s }))), word = d.word
  const all = (): One[] => keys().flatMap(({ key, slide }) => treeOf(doc.boardOf(key)).order.map(o => ({ key, slide, card: cardOf(doc.boardOf(key), o.id)! })))
  const seen = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); void draw(e.target as HTMLCanvasElement) } }, { root: grid, rootMargin: '400px' })
  const draw = async (c: HTMLCanvasElement) => { const key = c.dataset.of!, p = doc.page(key), k = Math.min(c.width / p.w, c.height / p.h), pic = await doc.picture(r.items(), key, k, true); const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(pic, (c.width - pic.width) / 2, 0) }
  const canvas = (key: string, w: number, tall: number) => { const c = h('canvas', { width: w * 2, height: tall * 2, 'data-of': key }); seen.observe(c); return c }
  const hits = (c: Card) => { const q = query.toLowerCase().trim(); return !q || wordsOf(c.doc).toLowerCase().includes(q) }

  async function show() {
    const list = all(), n = countMarks(keys().map(k => doc.boardOf(k.key))), tab = (id: MarkKind | '', label: string, count: number, c?: string) => h('button', { type: 'button', role: 'tab', 'aria-selected': mark === id, style: c ? `--m:${c}` : undefined, onclick: () => { mark = id; void show() } }, label, h('span', {}, String(count)))
    chips.replaceChildren(tab('', keys().every(k => k.key === k.slide) ? 'Pages' : keys().some(k => k.key === k.slide) ? 'Pages and slides' : 'White slides', keys().length), ...MARKS.filter(m => list.some(o => o.card.mark === m.id)).map(m => tab(m.id, m.many, m.id === 'doubt' ? n.get('doubt') ?? 0 : list.filter(o => o.card.mark === m.id).length, m.c)))
    const mine = list.filter(o => (!mark || o.card.mark === mark) && hits(o.card)), m = MARKS.find(x => x.id === mark)
    does.replaceChildren(...(mark && mine.length ? [h('button', { type: 'button', class: 'plain', onclick: () => void copyThem(mine) }, 'Copy as text'), ...(native.canPrint ? [h('button', { type: 'button', class: 'plain', onclick: (e: Event) => void print(mine, m!.many, e.currentTarget as HTMLButtonElement) }, `Save the ${m!.many.toLowerCase()} as a PDF`)] : [])] : []))
    seen.disconnect()
    if (!list.length) return grid.replaceChildren(h('p', { class: 'none' }, 'Nothing here yet. Notes you write beside your slides are gathered here.'))
    if (!mark && !query.trim()) {
      grid.className = 'grid slides'
      return grid.replaceChildren(...keys().map(({ key, slide }) => { const p = doc.page(slide), n2 = doc.boardOf(key).cards.length, w = 236, t = Math.round((w * p.h) / p.w); return h('button', { type: 'button', class: 'tile', onclick: () => { shut(); void go(key) } }, h('span', { class: 'duo' }, ...(key === slide ? [] : [canvas(slide, w, t)]), canvas(key, w, t)), h('span', { class: 'cap' }, `${word} ${doc.nameOf(key).replace(' notes', '')}`, h('small', {}, `${n2} note${n2 === 1 ? '' : 's'}`))) }))
    }
    grid.className = 'grid ones'
    grid.replaceChildren(...(mine.length ? [] : [h('p', { class: 'none' }, 'No note says that.')]))
    // Shown as they look on their own slide, in the order they come.
    const made = new Map<string, Document>()
    for (const o of mine) {
      if (!made.has(o.key)) made.set(o.key, new DOMParser().parseFromString((await (await doc.press()).html(o.key)), 'text/html'))
      if (!box.isConnected) return
      const el = made.get(o.key)!.querySelector(`[data-card="${o.card.id}"]`)
      const shown = el ? (document.importNode(el, true) as HTMLElement) : h('p', {}, titleOf(o.card))
      shown.classList.remove('min'); shown.style.cssText = `--c:${shown.style.getPropertyValue('--c')};${o.card.font ? `font-family:${o.card.font}` : ''}`; shown.querySelector(':scope > .pin')?.remove(); shown.querySelector(':scope > .fold')?.remove()
      const doubt = o.card.mark === 'doubt' ? h('label', { class: 'tick', onclick: (e: Event) => e.stopPropagation() }, h('input', { type: 'checkbox', checked: !!o.card.done, onchange: (e: Event) => { const done = (e.target as HTMLInputElement).checked; d.change(o.key, { ...doc.boardOf(o.key), cards: doc.boardOf(o.key).cards.map(c => (c.id === o.card.id ? { ...c, done: done || undefined } : c)) }); shown.classList.toggle('done', done) } }), 'Cleared up') : null
      grid.append(h('div', { class: 'one noted' }, shown, h('div', { class: 'cap' }, h('button', { type: 'button', onclick: () => { shut(); void d.show(o.key, o.card.id) } }, `${word} ${doc.numberOf(o.slide)}`), doubt)))
    }
  }
  const go = async (key: string) => { await r.go(doc.slideOf(key)); if (!r.paired() && doc.slideOf(key) !== key) r.pair(true) }
  const copyThem = async (l: One[]) => { await navigator.clipboard.writeText(l.map(o => `${d.markdown(o.card.doc!).trim()}\n(${word} ${doc.numberOf(o.slide)})`).join('\n\n')); toast('Copied as text.') }
  /** A sheet of only these, such as every formula in the lecture, to print or revise from. */
  async function print(l: One[], what: string, b: HTMLButtonElement) {
    const said = b.textContent; b.disabled = true; b.textContent = 'Making it…'
    try {
      const press = await doc.press(), parts: string[] = []
      for (const key of new Set(l.map(o => o.key))) { const page = new DOMParser().parseFromString(await press.html(key), 'text/html'); for (const o of l.filter(x => x.key === key)) { const el = page.querySelector<HTMLElement>(`[data-card="${o.card.id}"]`); if (!el) continue; el.classList.remove('min'); el.style.cssText = `--c:${el.style.getPropertyValue('--c')};${o.card.font ? `font-family:${o.card.font.replaceAll('"', "'")}` : ''}`; el.querySelectorAll(':scope > :is(.mark, .pin, .fold)').forEach(x => x.remove()); parts.push(`<div class="one">${el.outerHTML}<small>${word} ${doc.numberOf(o.slide)}</small></div>`) } }
      give(new Uint8Array(await native.printPdf(await press.sheet(`${what}, ${meta.title}`, parts))), fileName(`${meta.title} ${what.toLowerCase()}`, 'pdf')); toast('Saved in Downloads.')
    } catch (e) { toast((e as Error).message) } finally { b.disabled = false; b.textContent = said }
  }
  let wait = 0
  find.addEventListener('input', () => { query = find.value; clearTimeout(wait); wait = window.setTimeout(() => void show(), 160) })
  void show().then(() => find.focus()); void bar
}
