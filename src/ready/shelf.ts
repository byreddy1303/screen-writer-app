// Where a ready-made drawing is chosen: by name, or by looking through a subject.
import { I } from '../app/icons'
import { h } from '../app/ui'
import { kv } from '../platform/kv'
import { compose, FIGURES, figureOf, SUBJECTS, type Figure } from './catalogue'
import type { Subject } from './read'
import { toSvg } from './scene'

/* ---------- finding ---------- */

const flat = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[-–/,()]/g, ' ')
const NAMES = new Map<Subject, string>(SUBJECTS.map(([id, name]) => [id, name]))
const known = new Map(FIGURES.map(f => [f, { name: ` ${flat(f.name)}`, words: ` ${flat(f.words ?? '')} ${flat(NAMES.get(f.in)!)} ${f.id}` }]))
/** How well one answers to what was typed. Every word of it has to be found somewhere. */
function worth(f: Figure, q: string[]): number {
  const k = known.get(f)!
  let n = 0
  for (const w of q) {
    const one = k.name.startsWith(` ${w}`) ? 12 : k.name.includes(` ${w}`) ? 8 : k.words.includes(` ${w}`) ? 4 : k.name.includes(w) ? 2 : k.words.includes(w) && w.length > 2 ? 1 : 0
    if (!one) return 0
    n += one + (` ${k.name} `.includes(` ${w} `) ? 2 : 0)
  }
  return n + (q.join(' ') === k.name.trim() ? 20 : 0)
}
/** Words that say little about which one is meant. Where nothing answers to all that was typed, they are left out. */
const LITTLE = /^(algorithms?|diagrams?|charts?|tables?|methods?|problems?|questions?|examples?|drawings?|formulas?|of|the|an?|and|or|in|on|to|for|from|with|by|s)$/
const asked = (s: string) => { const q = flat(s).split(/\s+/).filter(Boolean), some = q.filter(w => !LITTLE.test(w)); return some.length && some.length < q.length && !FIGURES.some(f => worth(f, q)) ? some : q }
/** Drawings by name, by what else they are called, or by subject. The best come first. */
export function find(s: string, most = 60, late: readonly string[] = []): Figure[] {
  const q = asked(s)
  if (!q.length) return late.map(figureOf).filter((f): f is Figure => !!f).slice(0, most)
  return FIGURES.map(f => ({ f, n: worth(f, q) + (late.includes(f.id) ? 0.5 : 0) })).filter(x => x.n >= 1).sort((a, b) => b.n - a.n || a.f.name.length - b.f.name.length).slice(0, most).map(x => x.f)
}

/** For several words typed in the middle of a text: each of them has to begin a word of its name, or of what else it is called. */
export const named = (s: string) => { const q = asked(s); return find(s).filter(f => { const k = known.get(f)!; return q.every(w => k.name.includes(` ${w}`) || k.words.includes(` ${w}`)) }).slice(0, 9) }
/** What was used lately, latest first. */
export const lately = async () => (await kv.get<{ late?: string[] }>('ready'))?.late ?? []
export const used = async (id: string) => { await kv.set({ ready: { late: [id, ...(await lately()).filter(x => x !== id)].slice(0, 12) } }) }

/* ---------- the window ---------- */

export function choose(o: { /** Empty ones first, for someone with a pen in hand. */ pen?: boolean } = {}): Promise<Figure | null> {
  return new Promise(done => {
    let out: Figure | null = null, late: string[] = []
    const night = document.documentElement.classList.contains('night'), pics = new Map<Element, Figure>()
    const field = h('input', { type: 'search', placeholder: 'Find one: K-map, paging, CRC, Dijkstra…', 'aria-label': 'Find a drawing', autocomplete: 'off', spellcheck: 'false' })
    const list = h('div', { class: 'shelves' }), side = h('nav', { 'aria-label': 'Subjects' }), none = h('p', { class: 'none', hidden: true })
    // Pictures are drawn as they come into sight, since there are so many of them.
    const eye = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { eye.unobserve(e.target); const f = pics.get(e.target); if (f) { const s = compose(f.id), p = toSvg(s, { night, small: true, paper: 'var(--paper)' }); e.target.innerHTML = p.svg } } }, { root: list, rootMargin: '300px' })
    const tile = (f: Figure) => {
      const pic = h('span', { class: 'pic', 'aria-hidden': 'true' }); pics.set(pic, f); eye.observe(pic)
      return h('button', { type: 'button', class: 'one', 'data-id': f.id, onclick: () => take(f) }, pic, h('span', { class: 'name' }, f.name, f.answers ? h('i', { title: 'It can work out the answer', html: I.eye }) : null))
    }
    const part = (id: string, name: string, l: Figure[]) => h('section', { 'data-part': id }, h('h3', {}, name), h('div', { class: 'tiles' }, ...l.map(tile)))
    const all = () => {
      const lately = late.map(figureOf).filter((f): f is Figure => !!f), subjects = o.pen ? SUBJECTS : [...SUBJECTS.slice(1), SUBJECTS[0]]
      eye.disconnect(); pics.clear()
      const parts = subjects.map(([id, name]) => part(id, name, FIGURES.filter(f => f.in === id || f.also?.includes(id)).sort((a, b) => Number(b.in === id) - Number(a.in === id))))
      list.replaceChildren(...(lately.length ? [part('late', 'Used lately', lately.slice(0, 6))] : []), ...parts)
      side.replaceChildren(...[...list.children].map(s => h('button', { type: 'button', 'data-to': (s as HTMLElement).dataset.part, onclick: () => s.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, s.querySelector('h3')!.textContent)))
      none.hidden = true; side.hidden = false; mark()
    }
    const look = () => {
      const q = field.value.trim()
      if (!q) return all()
      const l = find(q, 60, late)
      eye.disconnect(); pics.clear(); side.hidden = true; none.hidden = !!l.length; none.textContent = `Nothing called “${q}”. Try the subject, or a word from the question.`
      list.replaceChildren(...(l.length ? [part('found', `${l.length} found`, l)] : [])); list.scrollTop = 0
      list.querySelector('.one')?.classList.add('first')
    }
    /** The subject in sight is lit at the side. */
    const mark = () => { const y = list.getBoundingClientRect().top + 60, now = [...list.children].findLast(s => s.getBoundingClientRect().top <= y) as HTMLElement | undefined; side.querySelectorAll<HTMLElement>('button').forEach(b => { b.classList.toggle('on', b.dataset.to === now?.dataset.part) }) }
    list.addEventListener('scroll', mark, { passive: true })
    const take = (f: Figure) => { out = f; void used(f.id); d.close() }
    const tiles = () => [...list.querySelectorAll<HTMLElement>('.one')]
    const move = (e: KeyboardEvent) => {
      const l = tiles(), now = document.activeElement as HTMLElement, i = l.indexOf(now), dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key]
      if (!dir || !l.length) return
      if (i < 0) { if (e.key === 'ArrowDown') { e.preventDefault(); l[0].focus() } return }
      e.preventDefault()
      if (dir[0]) return l[i + dir[0]]?.focus()
      const r = now.getBoundingClientRect(), next = l.filter(x => { const b = x.getBoundingClientRect(); return dir[1] > 0 ? b.top > r.top + 8 : b.top < r.top - 8 }).sort((a, b) => { const A = a.getBoundingClientRect(), B = b.getBoundingClientRect(); return Math.abs(A.top - r.top) - Math.abs(B.top - r.top) || Math.abs(A.left - r.left) - Math.abs(B.left - r.left) })[0]
      if (next) next.focus(); else if (dir[1] < 0) field.focus()
    }
    const d = h('dialog', { class: 'ready-shelf', 'aria-label': 'Ready-made drawings' }, h('div', { class: 'top' }, h('h2', {}, 'Ready-made drawings'), field), h('div', { class: 'both' }, side, h('div', { class: 'right' }, none, list)))
    field.addEventListener('input', look)
    // Keys belong to this window while it is open, whatever is in hand behind it.
    d.addEventListener('keydown', e => {
      e.stopPropagation(); move(e)
      if (e.key === 'Enter' && document.activeElement === field) { e.preventDefault(); const f = figureOf(tiles()[0]?.dataset.id ?? ''); if (f && field.value.trim()) take(f) }
      // A letter typed among the pictures goes on with the search.
      else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && e.key !== ' ' && document.activeElement !== field) field.focus()
    })
    d.addEventListener('pointerdown', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close() } })
    d.addEventListener('close', () => { eye.disconnect(); d.remove(); done(out) })
    document.body.append(d); d.showModal(); all(); field.focus()
    void lately().then(l => { late = l; if (!field.value.trim() && list.scrollTop < 4) all() })
  })
}
