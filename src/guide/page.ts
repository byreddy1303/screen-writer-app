import { blockOf, diamondOf, loops, type Cloth } from '../core/cloth'
import { lively, unroll } from '../app/flourish'
import { choose, ending, known, round, shuffle, type Memory, type Question } from '../app/practice'
import { h, iconButton } from '../app/ui'
import { kv } from '../platform/kv'
import { art } from './art'
import { ENTRIES, WALKS, type Entry } from './entries'
import { ANDHRA, spot, TELANGANA, VIEW } from './map'

export interface Host { view: HTMLElement; /** Make a notebook in a cloth, or on a paper. */ book(o: { cloth?: { cloth: Cloth; way: number }; paper?: 'muggu'; title: string }): void }
type Tab = 'walks' | 'map' | 'practise'
let host: Host, tab: Tab = 'walks', here: string | null = null, mem: Memory & { seen?: string[] } = { box: {} }
const save = () => void kv.set({ 'learn:guide': mem })
const STATE = { AP: 'Andhra Pradesh', TG: 'Telangana', both: 'Both states' }
const of = (id: string) => ENTRIES.find(e => e.id === id)!
const te = (s: string, tag: 'span' | 'b' = 'span') => h(tag, { lang: 'te' }, s)

export async function guide(o: Host, open?: string) {
  host = o; mem = { box: {}, ...(await kv.get<Memory>('learn:guide')) }
  if (open) here = open
  draw()
}
/** One a day, the same all day. */
const today = () => ENTRIES[Math.floor((Date.now() + 5.5 * 36e5) / 864e5) % ENTRIES.length]

function draw() {
  const tabs = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Culture' }, ...([['walks', 'Explore'], ['map', 'Map'], ['practise', 'Practise']] as const).map(([t, l]) => h('button', { type: 'button', 'aria-pressed': tab === t && !here, onclick: () => { tab = t; here = null; draw(); host.view.scrollTop = 0 } }, l)))
  host.view.replaceChildren(h('header', { class: 'head' }, h('h1', {}, 'Culture', h('small', { lang: 'te' }, 'సంస్కృతి')), h('span', { class: 'fill' }), tabs))
  if (here) host.view.append(page(of(here))); else if (tab === 'walks') host.view.append(walks()); else if (tab === 'map') host.view.append(map()); else practise()
}
const go = (id: string) => { here = id; draw(); host.view.scrollTop = 0 }
const saw = (id: string) => mem.seen?.includes(id)

function tile(e: Entry) {
  return h('button', { type: 'button', class: `craft${saw(e.id) ? ' seen' : ''}`, onclick: () => go(e.id) }, h('span', { class: 'pic', html: art(e.id) }), h('span', { class: 'cap' }, h('b', { lang: 'te' }, e.te), h('strong', {}, e.en), h('small', {}, e.place ?? STATE[e.state], e.place && e.state !== 'both' ? `, ${STATE[e.state]}` : '')))
}
function walks() {
  const t = today(), n = ENTRIES.filter(e => saw(e.id)).length
  return h('div', {}, h('button', { type: 'button', class: 'feature', onclick: () => go(t.id) }, h('span', { class: 'pic', html: art(t.id) }), h('span', { class: 'say' }, h('small', {}, 'For today'), h('b', { lang: 'te' }, t.te), h('strong', {}, t.en), h('span', {}, t.what), h('em', {}, 'Read on'))),
    ...WALKS.map(w => { const list = ENTRIES.filter(e => e.walk === w.id), k = list.filter(e => saw(e.id)).length; return h('section', { class: 'walk' }, h('h2', {}, w.en, ' ', h('span', { lang: 'te' }, w.te), k ? h('small', {}, `${k} of ${list.length} read`) : null), h('p', {}, w.about), h('div', { class: 'crafts' }, ...list.map(tile))) }),
    h('p', { class: 'aside' }, `${n ? `You have read ${n} of ${ENTRIES.length}. ` : ''}Places and protected names follow the Geographical Indications registry and the Ministry of Textiles. Kalamkari’s steps follow Sahapedia, and Cheriyal’s follow Telangana Tourism and Dastkari Haat Samiti. The drawings were made for this app. The map outline is from svg-maps, CC BY 4.0.`))
}

function page(e: Entry) {
  mem.seen = [...new Set([...(mem.seen ?? []), e.id])]; save()
  const list = ENTRIES.filter(x => x.walk === e.walk), i = list.indexOf(e), w = WALKS.find(x => x.id === e.walk)!, prev = list[i - 1], next = list[i + 1] ?? ENTRIES[ENTRIES.indexOf(e) + 1]
  const part = (title: string, ...k: (Node | string)[]) => h('section', {}, h('h3', {}, title), ...k)
  const el = h('article', { class: 'entry1' },
    h('div', { class: 'crumbs' }, iconButton('back', 'Back to all', () => { here = null; draw() }), h('span', {}, w.en), h('span', { class: 'fill' }), prev ? h('button', { type: 'button', class: 'plain', onclick: () => go(prev.id) }, prev.en) : null, next ? h('button', { type: 'button', class: 'plain', onclick: () => go(next.id) }, `Next: ${next.en}`) : null),
    h('div', { class: 'spread' }, h('figure', { html: art(e.id) }), h('div', {}, h('h2', {}, h('span', { lang: 'te' }, e.te), e.en), h('p', { class: 'where' }, [e.place, STATE[e.state]].filter(Boolean).join(', ')), h('p', { class: 'lead' }, e.what), e.line ? h('blockquote', {}, h('p', { lang: 'te' }, e.line.te), h('p', {}, h('i', {}, e.line.say)), h('p', {}, e.line.means)) : null)),
    h('div', { class: 'cols' }, h('div', {}, part(e.walk === 'words' ? 'What to notice' : e.walk === 'table' ? 'What it tastes of' : 'How to recognise it', h('p', {}, e.tell)), e.how ? part('How it is made', h('ol', {}, ...e.how.map(s => h('li', {}, s)))) : '', e.story ? part('Its story', h('p', {}, e.story)) : ''),
      h('div', {}, e.at ? part('Where it comes from', mini(e)) : '', e.here ? part('Where it is in this app', h('p', {}, e.here)) : '', e.cloth && e.id !== 'muggu' ? h('button', { type: 'button', class: 'act', onclick: () => host.book({ cloth: e.cloth, title: e.en }) }, 'Make a notebook in this cloth') : null, e.id === 'muggu' ? muggulu() : null)))
  requestAnimationFrame(() => { const f = el.querySelector('figure'); if (f) unroll(f, 420) })
  return el
}

/** Try it: choose the dots, and watch the line find its way round them. */
function muggulu() {
  let rows = 5, square = false
  const box = h('div', { class: 'floor' }), says = h('p', { class: 'says' })
  const show = () => {
    const dots = square ? blockOf(rows, rows) : diamondOf(rows), gap = 300 / (rows + 0.6), ls = loops(dots, gap)
    box.innerHTML = `<svg viewBox="-160 -160 320 320" aria-hidden="true">${dots.map(([x, y]) => `<circle cx="${x * gap}" cy="${y * gap}" r="${gap * 0.075}"/>`).join('')}${ls.map(d => `<path d="${d}" pathLength="1" stroke-dasharray="1 1" stroke-width="${gap * 0.075}"/>`).join('')}</svg>`
    says.textContent = `${dots.length} dots, and ${ls.length === 1 ? 'one line that never breaks' : `${ls.length} closed lines`}.`
    if (lively()) box.querySelectorAll('path').forEach((p, i) => p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: Math.min(3600, 900 + dots.length * 60), delay: 200 + i * 260, easing: 'cubic-bezier(.4,0,.4,1)', fill: 'both' }))
  }
  const size = h('div', { class: 'kinds' }), shape = h('div', { class: 'kinds' })
  const bar = () => { size.replaceChildren(...[3, 5, 7, 9].map(n => h('button', { type: 'button', 'aria-pressed': n === rows, onclick: () => { rows = n; bar(); show() } }, String(n)))); shape.replaceChildren(...([[false, 'Diamond'], [true, 'Square']] as const).map(([v, l]) => h('button', { type: 'button', 'aria-pressed': v === square, onclick: () => { square = v; bar(); show() } }, l))) }
  bar(); requestAnimationFrame(show)
  return h('section', { class: 'tryit' }, h('h3', {}, 'Watch one being drawn'), h('div', { class: 'row' }, size, shape, h('button', { type: 'button', class: 'plain', onclick: show }, 'Again')), box, says, h('button', { type: 'button', class: 'act', onclick: () => host.book({ paper: 'muggu', title: 'Muggulu' }) }, 'Draw your own on dotted paper'))
}

/* ---------- map ---------- */

const land = `<path class="ap" d="${ANDHRA}"/><path class="tg" d="${TELANGANA}"/>`
function mini(e: Entry) { const [x, y] = spot(...e.at!); return h('div', { class: 'land mini', html: `<svg viewBox="${VIEW}" role="img" aria-label="${e.place} on the map of Andhra Pradesh and Telangana">${land}<circle class="halo" cx="${x}" cy="${y}" r="26"/><circle class="pin" cx="${x}" cy="${y}" r="9"/><text x="${x + (x > 420 ? -16 : 16)}" y="${y + 6}" text-anchor="${x > 420 ? 'end' : 'start'}">${e.place!.split(',')[0]}</text></svg>` }) }
function map() {
  const box = h('div', { class: 'land', html: `<svg viewBox="${VIEW}" role="img" aria-label="Map of Andhra Pradesh and Telangana">${land}<text class="big" x="118" y="118">తెలంగాణ</text><text class="big" x="110" y="430">ఆంధ్రప్రదేశ్</text>${ENTRIES.filter(e => e.at).map(e => { const [x, y] = spot(...e.at!); return `<g class="dot w-${e.walk}" data-id="${e.id}" tabindex="0" role="button" aria-label="${e.en}, ${e.place}"><circle cx="${x}" cy="${y}" r="15" fill="transparent"/><circle class="pin" cx="${x}" cy="${y}" r="6.500"/></g>` }).join('')}</svg>` })
  const side = h('div', { class: 'beside' }), hint = () => h('div', { class: 'hint' }, h('h2', {}, 'Where things come from'), h('p', {}, 'Point at a dot to see what is made or sung there. Click to read about it.'), h('ul', {}, ...WALKS.filter(w => ENTRIES.some(e => e.walk === w.id && e.at)).map(w => h('li', { class: `w-${w.id}` }, h('i'), w.en))))
  side.append(hint())
  const at = (t: EventTarget | null) => (t as Element).closest?.<SVGGElement>('[data-id]')
  // Towns sit close together, so the nearest dot answers, not whichever was drawn last.
  const near = (e: MouseEvent) => {
    const svg = box.querySelector('svg')!, m = svg.getScreenCTM(); if (!m) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); let best: SVGGElement | null = null, d = 22
    for (const g of box.querySelectorAll<SVGGElement>('.dot')) { const c = g.querySelector('.pin')!, k = Math.hypot(+c.getAttribute('cx')! - p.x, +c.getAttribute('cy')! - p.y); if (k < d) { d = k; best = g } }
    return best
  }
  const look = (g?: SVGGElement | null) => { if (!g) return; box.querySelectorAll('.up').forEach(x => x.classList.remove('up')); g.classList.add('up'); g.parentNode!.append(g); side.replaceChildren(tile(of(g.dataset.id!)), h('p', {}, of(g.dataset.id!).what)) }
  box.addEventListener('pointermove', e => { const g = near(e); box.style.cursor = g ? 'pointer' : ''; if (g && !g.classList.contains('up')) look(g) }); box.addEventListener('focusin', e => { const g = at(e.target); if (g && !g.classList.contains('up')) { g.classList.add('up'); side.replaceChildren(tile(of(g.dataset.id!)), h('p', {}, of(g.dataset.id!).what)) } })
  box.addEventListener('click', e => { const g = near(e) ?? at(e.target); if (g) go(g.dataset.id!) }); box.addEventListener('keydown', e => { const g = at(e.target); if (g && e.key === 'Enter') go(g.dataset.id!) })
  return h('div', { class: 'atlas' }, box, side)
}

/* ---------- practice ---------- */

const FACTS = [...ENTRIES.filter(e => e.walk !== 'words').map(e => `see:${e.id}`), ...ENTRIES.map(e => `tell:${e.id}`), ...ENTRIES.filter(e => e.place && e.walk !== 'words').map(e => `from:${e.id}`), ...ENTRIES.filter(e => e.line).map(e => `line:${e.id}`), ...ENTRIES.filter(e => e.state !== 'both').map(e => `state:${e.id}`)]
function question(fact: string): Question {
  const [kind, id] = fact.split(':'), e = of(id), near = shuffle(ENTRIES.filter(x => x.id !== id && x.walk === e.walk)), rest = shuffle(ENTRIES.filter(x => x.id !== id && x.walk !== e.walk && x.walk !== 'words')), others = [...near, ...rest].slice(0, 3)
  const mix = (right: Node | string, wrong: { label: Node | string; why?: string }[], ask: (Node | string)[], after: string): Question => { const all = shuffle([{ label: right, ok: true, why: undefined as string | undefined }, ...wrong.map(w => ({ ...w, ok: false }))]); return { fact, ask, options: all, right: all.findIndex(o => o.ok), after } }
  const name = (x: Entry) => h('span', {}, te(x.te, 'b'), ' ', x.en)
  const low = (s: string) => /^(The|A|An|Every|Look|Hold|Light|Soft|Small|Plain|Figures|Tall|Round|Four|Three|Two|Sheet|Follow|Pick|You|Listen|Each|Shadows|No|Only|Checks|Crisp|It|All|Rings|Along|In)\b/.test(s) ? s[0].toLowerCase() + s.slice(1) : s
  const wrong = others.map(o => ({ label: name(o), why: `You would know ${o.en} like this: ${low(o.tell.split('. ')[0].replace(/\.$/, ''))}.` }))
  // A clue that names the thing gives the answer away.
  const clue = (s: string) => e.en.split(/\s+/).concat(e.te.split(' ')).filter(x => x.length > 4).reduce((t, x) => t.replace(new RegExp(x, 'gi'), '…'), s)
  if (kind === 'see') return mix(name(e), wrong, [h('span', { class: 'pic', html: art(id) }), 'What is this?'], `This is ${e.en}. ${e.what}`)
  if (kind === 'line') return mix(name(e), ENTRIES.filter(x => x.line && x.id !== id).sort(() => Math.random() - 0.5).slice(0, 3).map(o => ({ label: name(o), why: `${o.en}’s line is ${o.line!.te}.` })), ['Whose words are these? ', te(e.line!.te, 'b')], `${e.line!.say}. ${e.line!.means}`)
  if (kind === 'from') { const places = shuffle([...new Set(ENTRIES.filter(x => x.place && x.place !== e.place).map(x => x.place!))]).slice(0, 3); return mix(e.place!, places.map(p => ({ label: p, why: `${p} is known for ${ENTRIES.find(x => x.place === p)!.en}.` })), ['Where does ', te(e.te, 'b'), ` (${e.en.replace(new RegExp(e.place!.split(/[ ,]/)[0], 'i'), '…')}) come from?`], `${e.place}, ${STATE[e.state]}. ${e.what.split('. ')[0]}.`) }
  if (kind === 'state') return mix(STATE[e.state], [{ label: STATE[e.state === 'AP' ? 'TG' : 'AP'] }], ['Which state is ', te(e.te, 'b'), ` (${e.en}) from?`], `${e.place ? `${e.place}, ` : ''}${STATE[e.state]}. ${e.what.split('. ')[0]}.`)
  return mix(name(e), wrong, ['Which is it? ', h('b', {}, clue(e.tell))], `This is ${e.en}. ${e.what}`)
}
function practise() {
  const box = h('section', { class: 'drill wide' })
  const start = () => { const f = choose(FACTS.filter(x => !mem.seen?.length || known(mem, x) >= 0 || mem.seen.includes(x.split(':')[1]) || Math.random() < 0.35), mem); void round(box, f, question, mem, save).then(g => ending(box, g, f.length, start)) }
  const n = FACTS.filter(f => known(mem, f) >= 3).length, due = FACTS.filter(f => mem.box[f] && mem.box[f][1] <= Math.floor(Date.now() / 864e5)).length
  box.append(h('h2', {}, 'Can you tell them apart?'), h('p', {}, 'Ten questions from the drawings, the places and the clues. What you’ve read about comes first, and what you miss comes back.'), h('div', { class: 'row' }, h('button', { type: 'button', class: 'act', onclick: start }, due ? `Practise, ${due} due` : 'Practise'), h('span', {}, n ? `You know ${n} of ${FACTS.length}.` : '')))
  host.view.append(box)
}
