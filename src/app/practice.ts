import { petals } from './flourish'
import { h } from './ui'

/**
 * Practice that comes back just before you would forget. Each fact sits in a
 * box; answer it rightly and it moves up to a box that is opened later.
 */
export interface Memory { box: Record<string, [level: number, due: number]>; done?: string[] }
export interface Question { fact: string; ask: (Node | string)[]; options: { label: Node | string; /** Said if this wrong one is chosen. */ why?: string }[]; right: number; after: string }
const GAPS = [0, 1, 3, 7, 16, 35, 75], day = () => Math.floor(Date.now() / 864e5)
export const known = (m: Memory, f: string) => m.box[f]?.[0] ?? -1

/** Due ones first, then a few new, then whatever is weakest. */
export function choose(all: string[], m: Memory, count = 10, fresh = 5): string[] {
  const t = day(), seen = all.filter(f => m.box[f]), due = seen.filter(f => m.box[f][1] <= t).sort((a, b) => m.box[a][0] - m.box[b][0] || m.box[a][1] - m.box[b][1]), young = all.filter(f => !m.box[f])
  const out = [...due.slice(0, count), ...young.slice(0, Math.max(fresh, count - due.length - seen.length))].slice(0, count)
  for (const f of seen.sort((a, b) => m.box[a][0] - m.box[b][0])) { if (out.length >= count) break; if (!out.includes(f)) out.push(f) }
  return shuffle(out)
}
export function shuffle<T>(l: T[]): T[] { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
/** Three others that are near enough to be tempting. */
export const near = (i: number, count: number, want = 3) => shuffle([...new Set([i - 1, i + 1, i - 2, i + 2, i + 3, i - 3].map(v => (v + count) % count))].filter(v => v !== i)).slice(0, want)

export const lampSvg = (size = 26) => `<svg class="lamp" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true"><path class="flame" d="M16 3c4 5.4 5 8 5 10.4A5 5 0 0 1 16 18.600a5 5 0 0 1-5-5.200C11 11 12 8.400 16 3z"/><path class="bowl" d="M3 18.500c3.500 2 8 3 13 3s9.500-1 13-3c-1 6-6.500 9.500-13 9.500S4 24.500 3 18.500z"/></svg>`

/** Ask a round of questions in a box on the page. Resolves with how many were right the first time. */
export function round(box: HTMLElement, facts: string[], make: (f: string) => Question, m: Memory, save: () => void): Promise<number> {
  return new Promise(done => {
    let i = 0, good = 0
    const lamps = h('div', { class: 'lamps', role: 'img', 'aria-label': 'Progress' }, ...facts.map(() => h('span', { html: lampSvg(24) }))), body = h('div', { class: 'ask' })
    box.replaceChildren(lamps, body)
    const next = () => {
      if (i >= facts.length) return done(good)
      const q = make(facts[i]), tell = h('div', { class: 'tell', 'aria-live': 'polite' })
      let over = false
      const opts = q.options.map((o, k) => h('button', { type: 'button', class: 'opt', onclick: () => pick(k) }, h('kbd', {}, String(k + 1)), h('span', {}, o.label)))
      const pick = (k: number) => {
        if (over) return
        over = true
        const ok = k === q.right, was = m.box[q.fact]?.[0] ?? 0, level = ok ? Math.min(GAPS.length - 1, was + 1) : 0
        m.box[q.fact] = [level, day() + GAPS[level]]; save()
        opts.forEach((b, n) => { b.disabled = true; b.classList.toggle('right', n === q.right); b.classList.toggle('wrong', n === k && !ok) })
        lamps.children[i].classList.add(ok ? 'lit' : 'out')
        if (ok) good++
        const go = h('button', { type: 'button', class: 'act', onclick: () => { i++; removeEventListener('keydown', keys, true); next() } }, i === facts.length - 1 ? 'Finish' : 'Next')
        tell.replaceChildren(h('p', {}, ok ? h('b', {}, 'Yes. ') : h('b', {}, 'Not quite. '), !ok && q.options[k].why ? `${q.options[k].why} ` : '', q.after), go); go.focus()
      }
      const keys = (e: KeyboardEvent) => { if (!body.isConnected) return removeEventListener('keydown', keys, true); const k = +e.key - 1; if (!e.metaKey && !e.ctrlKey && k >= 0 && k < q.options.length && !(e.target as HTMLElement).matches('input, textarea')) { e.preventDefault(); pick(k) } }
      addEventListener('keydown', keys, true)
      body.replaceChildren(h('p', { class: 'q' }, ...q.ask), h('div', { class: 'opts' }, ...opts), tell)
    }
    next()
  })
}
/** What to say at the end of a round. */
export function ending(box: HTMLElement, good: number, of: number, again: () => void) {
  const r = box.getBoundingClientRect()
  if (good === of) petals(r.left + r.width / 2, r.top + 60, 26); else if (good >= of * 0.7) petals(r.left + r.width / 2, r.top + 60, 12)
  box.replaceChildren(h('div', { class: 'lamps big' }, ...Array.from({ length: of }, (_, k) => h('span', { class: k < good ? 'lit' : 'out', html: lampSvg(30) }))), h('h3', {}, `You lit ${good} of ${of} lamps`), h('p', {}, good === of ? 'Each of these will come back later, just before you would forget it.' : 'The ones that went out will come back first.'), h('button', { type: 'button', class: 'act', onclick: again }, 'Another ten'))
}
