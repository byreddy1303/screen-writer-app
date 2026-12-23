import { petals } from '../app/flourish'
import { coverOf } from '../app/store'
import { h, tell } from '../app/ui'
import { clothTile, tileSvg, WAYS } from '../core/cloth'
import type { Knows } from '../platform/library'
import type { DeskBar } from './bar'
import type { Desk } from './desk'
import { after, loadOf } from './due'

const HOW: { id: Knows; name: string; c: string; key: string }[] = [{ id: 'missed', name: 'Missed it', c: '#c0282d', key: '1' }, { id: 'shaky', name: 'Shaky', c: '#d9930d', key: '2' }, { id: 'known', name: 'Knew it', c: '#2f7d43', key: '3' }]
export type Which = 'due' | 'fresh' | 'notes' | 'weak' | 'starred' | 'all'

/**
 * Look at a slide, say to yourself what you noted about it, and only then lift
 * the cloth off your notes. How it went is kept with the slide, so the next
 * round, or a PDF, can be made of only what didn't stick.
 */
export function recall(d: Desk, bar: DeskBar, start?: Which) {
  const { r } = d, { doc, meta } = r
  if (document.getElementById('recall')) return
  const beside = (s: string) => doc.notesOf(s).some(k => d.boardOf(k).cards.length || r.items().some(i => i.anchor?.path === `[data-sheet="${k}"]`)), noted = doc.slides().filter(s => doc.typedOn(s) || beside(s))
  const weak = doc.slides().filter(s => /missed|shaky/.test(meta.knows?.[s]?.how ?? '')), load = loadOf(meta, doc.slides(), s => noted.includes(s)), sets: Record<Which, string[]> = { due: load.due, fresh: load.fresh, notes: noted, weak, starred: doc.slides().filter(s => meta.stars?.includes(s)), all: doc.slides() }
  const word = d.word.toLowerCase(), many = (n: number) => `${n} ${word}${n === 1 ? '' : 's'}`
  if (!noted.length) return r.w.toast('Write a note or two first. Then you can test yourself on them here.')
  // Asked for from outside, there is nothing left to choose.
  if (start && sets[start].length) return void run([...sets[start]])
  let which: Which = load.due.length ? 'due' : weak.length ? 'weak' : 'notes', shuffled = false
  const list = h('div', { class: 'choices', role: 'radiogroup' }), say: [Which, string, string][] = [['due', 'What is due today', 'Missed ones come back the next day, known ones after longer and longer'], ['weak', 'What didn’t stick last time', 'Missed or shaky'], ...(load.fresh.length < noted.length ? [['fresh', 'What you haven’t tried yet', ''] as [Which, string, string]] : []), ['notes', 'Everything with notes', ''], ['starred', 'Only what is starred', ''], ['all', `Every ${word}`, '']]
  const draw = () => list.replaceChildren(...say.filter(([w]) => sets[w].length).map(([w, label, hint]) => h('button', { type: 'button', role: 'radio', 'aria-checked': which === w, onclick: () => { which = w; draw() } }, h('b', {}, label), h('span', {}, hint ? `${hint}, ${many(sets[w].length)}` : many(sets[w].length)))))
  draw()
  const mix = h('label', { class: 'tick' }, h('input', { type: 'checkbox', onchange: (e: Event) => { shuffled = (e.target as HTMLInputElement).checked } }), 'Mix up the order')
  const box = h('dialog', { class: 'recalls' }, h('h2', {}, 'Recall'), h('p', {}, 'You see each slide with your notes under a cloth. Say what you remember, lift the cloth, and mark how it went.'), list, mix,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'plain', onclick: () => box.close() }, 'Cancel'), h('button', { type: 'button', class: 'act', onclick: () => { box.close(); const l = [...sets[which]]; if (shuffled) for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]] } void run(l) } }, 'Begin')))
  box.addEventListener('close', () => box.remove()); document.body.append(box); box.showModal(); box.querySelector<HTMLElement>('.act')!.focus()

  async function run(all: string[]) {
    const was = { mode: r.w.mode, paired: r.paired() }, how = new Map<string, Knows>()
    let i = 0, open = false
    d.done(); d.pick(null); if (r.w.mode === 'draw') r.w.setMode('browse'); r.w.showBar(false)
    // What is typed on a page is covered where it stands, all but how it begins, so nothing has to be opened beside it.
    if (!r.paired() && all.some(beside)) r.pair(true)
    const c = coverOf(meta), t = clothTile(c.cloth), way = WAYS[c.way % WAYS.length].c, svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${t.w * 0.7}" height="${t.h * 0.7}" viewBox="0 0 ${t.w} ${t.h}"><rect width="${t.w}" height="${t.h}" fill="${way[0]}"/>${tileSvg(t, way)}</svg>`
    document.body.style.setProperty('--cloth', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`); document.body.classList.add('recalling')
    const beads = h('div', { class: 'beads' }), count = h('span', { class: 'count' }), lift = h('button', { type: 'button', class: 'act', onclick: () => show(true) }, 'Lift the cloth')
    const marks = HOW.map(m => h('button', { type: 'button', class: 'how', style: `--m:${m.c}`, title: `${m.name}  ${m.key}`, onclick: (e: Event) => mark(m.id, e.currentTarget as HTMLElement) }, m.name, h('kbd', {}, m.key)))
    const el = h('div', { id: 'recall', class: 'float', role: 'toolbar', 'aria-label': 'Recall' }, count, beads, lift, ...marks, h('button', { type: 'button', class: 'plain', onclick: () => stop() }, 'Stop'))
    document.body.append(el)
    const look = () => {
      const s = all[i]
      count.textContent = `${i + 1} of ${all.length}`; lift.hidden = open; marks.forEach(b => (b.hidden = !open)); document.body.classList.toggle('lifted', open)
      beads.replaceChildren(...all.slice(Math.max(0, i - 14), i + 15).map(k => h('i', { class: k === s ? 'now' : undefined, style: how.has(k) ? `--b:${HOW.find(m => m.id === how.get(k))!.c}` : undefined })))
    }
    let rising = 0
    const show = (o: boolean) => { open = o; look(); clearTimeout(rising); if (o) rising = window.setTimeout(() => d.veil(false), 380); else d.veil(true); (o ? marks[2] : lift).focus({ preventScroll: true }) }
    const go = async (n: number) => {
      if (n < 0) return
      if (n >= all.length) return finish()
      i = n; open = false; look(); clearTimeout(rising); d.veil(true); await r.go(all[i]); show(false)
    }
    const mark = (m: Knows, at: HTMLElement) => {
      how.set(all[i], m); meta.knows = { ...meta.knows, [all[i]]: after(meta.knows?.[all[i]], m) }; r.keep(); r.stale(); tell('changed')
      if (m === 'known') { const b = at.getBoundingClientRect(); petals(b.left + b.width / 2, b.top, 7, ['#f2c230', '#e9a21b', '#ffd76a']) }
      void go(i + 1)
    }
    const keys = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open], .menu')) return
      const k = e.key, m = HOW.find(x => x.key === k), use = (f: () => void) => { e.preventDefault(); e.stopImmediatePropagation(); f() }
      if (k === 'Escape') use(() => stop()); else if ((k === ' ' || k === 'Enter') && !open) use(() => show(true)); else if (m && open) use(() => mark(m.id, marks[HOW.indexOf(m)])); else if (k === 'ArrowRight') use(() => void go(i + 1)); else if (k === 'ArrowLeft') use(() => void go(i - 1))
      else if (/^[a-z0-9]$/i.test(k) && !e.metaKey && !e.ctrlKey) use(() => {})
    }
    addEventListener('keydown', keys, true)
    const stop = () => { clearTimeout(rising); d.veil(false); removeEventListener('keydown', keys, true); el.remove(); document.body.classList.remove('recalling', 'lifted'); r.w.showBar(true); r.w.setMode(was.mode); if (!was.paired) r.pair(false); bar.look() }
    const finish = () => {
      stop()
      const n = (m: Knows) => all.filter(s => how.get(s) === m).length, left = all.filter(s => how.has(s) && how.get(s) !== 'known')
      const end = h('dialog', { class: 'recalls' }, h('h2', {}, left.length ? 'That’s the round done' : 'You knew all of it'), h('div', { class: 'tally' }, ...HOW.map(m => h('p', { style: `--m:${m.c}` }, h('b', {}, String(n(m.id))), m.name))), left.length ? h('p', {}, `${many(left.length)} to look at again. They’re marked at the side, and “Make a PDF” can take only those.`) : h('p', {}, 'Come back to it in a few days, before it has time to fade.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'plain', onclick: () => end.close() }, 'Done'), ...(left.length ? [h('button', { type: 'button', class: 'act', onclick: () => { end.close(); void run(left) } }, 'Go over those again')] : [])))
      end.addEventListener('close', () => end.remove()); document.body.append(end); end.showModal()
    }
    await go(0)
  }
}
