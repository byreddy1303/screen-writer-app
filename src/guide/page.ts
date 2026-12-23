import { blockOf, diamondOf, loops, type Cloth } from '../core/cloth'
import { lively } from '../app/flourish'
import { native } from '../app/native'
import { choose, ending, known, round, shuffle, type Question } from '../app/practice'
import { h } from '../app/ui'
import { kv } from '../platform/kv'
import { art } from './art'
import { ENTRIES, WALKS, type Entry } from './entries'
import { film, hush } from './film'
import { ANDHRA, spot, TELANGANA, VIEW } from './map'
import { isStill, photo } from './pictures'
import { progress, read, type Mind } from './read'
import { clipsOf, parse, type Pic, type Story } from './story'

export interface Host { view: HTMLElement; /** Make a notebook in a cloth, or on a paper. */ book(o: { cloth?: { cloth: Cloth; way: number }; paper?: 'muggu'; title: string }): void }
type Tab = 'walks' | 'map' | 'watch' | 'practise'
let host: Host, tab: Tab = 'walks', here: string | null = null, mem: Mind = { box: {} }
const save = () => void kv.set({ 'learn:guide': mem })
const STATE = { AP: 'Andhra Pradesh', TG: 'Telangana', both: 'Both states' }
const of = (id: string) => ENTRIES.find(e => e.id === id)!
const te = (s: string, tag: 'span' | 'b' = 'span') => h(tag, { lang: 'te' }, s)

/* ---------- the stories ---------- */

/** What is known of a story without opening it: its cover, and how much there is. */
export interface Brief { h: string; c?: Omit<Pic, 'key'>; /** Another picture, for the wall. */ w?: Omit<Pic, 'key'>; hook?: string; n: number; r: number; f: number; k: number }
let briefs: Record<string, Brief> = {}
const stories = new Map<string, Story>()
/** A newer version of a story may have come since the app was built. */
const text = async (name: string) => (await native.tale(name).catch(() => null)) ?? (await fetch(`culture/${name}`).then(r => (r.ok ? r.text() : '')).catch(() => ''))
async function story(id: string): Promise<Story> { let s = stories.get(id); if (!s) stories.set(id, (s = parse(id, briefs[id] ? await text(`stories/${id}.md`) : ''))); return s }
const cover = (id: string, css: number) => { const b = briefs[id], c = (css < 600 && b?.w) || b?.c; return c ? photo({ ...c, key: 'cover' }, { css, under: art(id) }) : h('span', { class: 'pic', html: art(id) }) }

export async function guide(o: Host, open?: string) {
  host = o; mem = { box: {}, ...(await kv.get<Mind>('learn:guide')) }
  briefs = (JSON.parse((await text('index.json')) || '{}') as { stories?: Record<string, Brief> }).stories ?? {}; stories.clear(); native.refreshTales()
  if (open !== undefined) here = open || null
  await draw()
}
/** What the Mac says while this is open: how many pictures are still to come, and that newer stories have arrived. */
export async function news(what: string, arg?: unknown) {
  if (what === 'pictures') left?.(arg as number)
  if (what === 'tales' && host?.view.querySelector('.walks')) { const y = host.view.scrollTop; await guide(host); host.view.scrollTop = y }
}
let left: ((n: number) => void) | null = null
/** Bring in every picture at once, for reading where there is no internet. */
function keeper(): HTMLElement | null {
  if (!native.home) return null
  const say = h('span', { 'aria-live': 'polite' }, 'What you have looked at once stays on this Mac. All of it together is about 100 MB.'), b = h('button', { type: 'button', class: 'plain', onclick: () => void all() }, 'Keep every picture')
  const all = async () => {
    b.disabled = true; say.textContent = 'Seeing what is missing…'; const want = new Map<string, number>()
    for (const e of ENTRIES) { const s = await story(e.id); for (const p of Object.values(s.pics)) want.set(p.file, isStill(p.file) || p.w > 1280 ? 1280 : 0); for (const c of clipsOf(s)) want.set(`film:${c.id}`, 0) }
    left = n => { say.textContent = n ? `${n} still to come. You can go on reading.` : 'All of them are here.' }
    const lost = await native.allPictures([...want]).catch(() => want.size); left = null; b.disabled = false; b.hidden = !lost
    say.textContent = lost ? `${lost} couldn’t be fetched. Try again when the internet is back.` : 'Every picture is on this Mac now. Only the films need the internet.'
  }
  return h('p', { class: 'keeper' }, b, say)
}
/** One a day, the same all day. */
const today = () => ENTRIES[Math.floor((Date.now() + 5.5 * 36e5) / 864e5) % ENTRIES.length]

let turn = 0
async function draw() {
  host.view.querySelector('.tale')?.dispatchEvent(new Event('leave')); hush()
  const mine = ++turn
  if (here) { const s = await story(here); if (mine === turn && here === s.id) host.view.replaceChildren(page(of(here), s)); return }
  const tabs = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Culture' }, ...([['walks', 'Explore'], ['map', 'Map'], ['watch', 'Watch'], ['practise', 'Practise']] as const).map(([t, l]) => h('button', { type: 'button', 'aria-pressed': tab === t && !here, onclick: () => { tab = t; here = null; void draw(); host.view.scrollTop = 0 } }, l)))
  host.view.replaceChildren(h('header', { class: 'head' }, h('h1', {}, 'Culture', h('small', { lang: 'te' }, 'సంస్కృతి')), h('span', { class: 'fill' }), tabs))
  if (tab === 'walks') host.view.append(walks()); else if (tab === 'map') host.view.append(map()); else if (tab === 'watch') await watch(mine); else await practise(mine)
}
const go = (id: string) => { here = id; void draw().then(() => { host.view.scrollTop = 0 }) }
const saw = (id: string) => mem.seen?.includes(id)

/** A strip of cloth along the foot of a picture, woven as far as its story has been read. */
const strip = (id: string) => { const b = briefs[id]; return b?.n ? h('i', { class: 'strip', style: `--p:${progress(mem, id, b.n)}` }) : null }
function tile(e: Entry) {
  const b = briefs[e.id]
  return h('button', { type: 'button', class: `craft${saw(e.id) ? ' seen' : ''}`, onclick: () => go(e.id) }, h('span', { class: 'shot' }, cover(e.id, 330), strip(e.id)), h('span', { class: 'cap' }, h('b', { lang: 'te' }, e.te), h('strong', {}, e.en), h('small', {}, e.place ?? STATE[e.state], e.place && e.state !== 'both' ? `, ${STATE[e.state]}` : ''), b?.n ? h('small', { class: 'full' }, `The whole story, ${b.r} min`) : null))
}
function walks() {
  // The one for today has a story to tell, if any of them do.
  const deep = ENTRIES.filter(e => briefs[e.id]?.n), t = deep.length ? deep[Math.floor((Date.now() + 5.5 * 36e5) / 864e5) % deep.length] : today(), n = ENTRIES.filter(e => saw(e.id)).length
  const under = Object.entries(mem.tales ?? {}).filter(([id, x]) => briefs[id]?.n && x.read.length && x.read.length < briefs[id].n).map(([id]) => of(id)).filter(Boolean).slice(0, 4)
  return h('div', { class: 'walks' }, h('button', { type: 'button', class: 'feature', onclick: () => go(t.id) }, cover(t.id, 1100), h('span', { class: 'say' }, h('small', {}, 'For today'), h('b', { lang: 'te' }, t.te), h('strong', {}, t.en), h('span', {}, briefs[t.id]?.hook || t.what), h('em', {}, 'Read on'))),
    under.length ? h('section', { class: 'walk' }, h('h2', {}, 'On the loom'), h('p', {}, 'Stories you have begun.'), h('div', { class: 'crafts' }, ...under.map(tile))) : null,
    ...WALKS.map(w => { const list = ENTRIES.filter(e => e.walk === w.id), k = list.filter(e => saw(e.id)).length; return h('section', { class: 'walk' }, h('h2', {}, w.en, ' ', h('span', { lang: 'te' }, w.te), k ? h('small', {}, `${k} of ${list.length} read`) : null), h('p', {}, w.about), h('div', { class: 'crafts' }, ...list.map(tile))) }),
    h('p', { class: 'aside' }, `${n ? `You have read ${n} of ${ENTRIES.length}. ` : ''}The photographs are from Wikimedia Commons and from museums that share their pictures there. Each one names whoever took it, and links to its page. Where nobody has shared one, a still from a film stands in, and leads to the film. Every story lists where it comes from. The drawings were made for this app, and the map outline is from svg-maps, CC BY 4.0.`), keeper())
}

function page(e: Entry, s: Story) {
  mem.seen = [...new Set([...(mem.seen ?? []), e.id])]; save()
  const next = ENTRIES[(ENTRIES.indexOf(e) + 1) % ENTRIES.length], c = briefs[next.id]?.c
  return read({ view: host.view, entry: e, story: s, mind: mem, save, back: () => { here = null; void draw() }, go, place: [e.place, STATE[e.state]].filter(Boolean).join(', '), map: e.at ? mini(e) : null, under: art(e.id), cloth: e.cloth ?? LOOMS[e.walk],
    next: { entry: next, ...(c && { pic: { ...c, key: 'cover' } }) }, ...(e.cloth && e.id !== 'muggu' && { book: () => host.book({ cloth: e.cloth, title: e.en }) }), extra: e.id === 'muggu' ? muggulu() : null })
}
/** The cloth a story is woven in, where the thing itself isn't one. */
const LOOMS: Record<Entry['walk'], { cloth: Cloth; way: number }> = { weave: { cloth: 'ikat', way: 0 }, paint: { cloth: 'kalamkari', way: 0 }, make: { cloth: 'banjara', way: 1 }, stage: { cloth: 'bandhani', way: 5 }, stone: { cloth: 'temple', way: 9 }, words: { cloth: 'bahi', way: 0 }, table: { cloth: 'buti', way: 4 } }

/** Every film, hall by hall. */
async function watch(mine: number) {
  const box = h('div', { class: 'watch' }), have = ENTRIES.filter(e => briefs[e.id]?.f); host.view.append(box)
  const all = await Promise.all(have.map(async e => ({ e, clips: clipsOf(await story(e.id)) }))); if (mine !== turn) return
  box.append(h('p', { class: 'lead' }, have.length ? 'Films from YouTube, each starting where it matters, with what to look for. They play here, and need the internet.' : 'There are no films yet.'),
    ...WALKS.flatMap(w => { const l = all.filter(x => x.e.walk === w.id && x.clips.length); return l.length ? [ h('section', { class: 'walk' }, h('h2', {}, w.en, ' ', h('span', { lang: 'te' }, w.te)), h('div', { class: 'reels' }, ...l.flatMap(x => x.clips.map(c => h('div', { class: 'reel' }, film(c, { small: true }), h('button', { type: 'button', class: 'plain', onclick: () => go(x.e.id) }, `Read about ${x.e.en}`))))))] : [] }))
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

const FIXED = [...ENTRIES.filter(e => e.walk !== 'words').map(e => `see:${e.id}`), ...ENTRIES.map(e => `tell:${e.id}`), ...ENTRIES.filter(e => e.place && e.walk !== 'words').map(e => `from:${e.id}`), ...ENTRIES.filter(e => e.line).map(e => `line:${e.id}`), ...ENTRIES.filter(e => e.state !== 'both').map(e => `state:${e.id}`)]
function question(fact: string): Question {
  const [kind, id, part] = fact.split(':')
  if (kind === 'q') { const t = stories.get(id)!.threads.find(x => x.lens === part)!.quiz!, all = shuffle(t.options); return { fact, ask: [h('small', { class: 'from' }, of(id).en), plain(t.ask)], options: all.map(o => ({ label: plain(o.label), ...(o.why && { why: plain(o.why) }) })), right: all.findIndex(o => o.ok), after: plain(t.after) } }
  const e = of(id), near = shuffle(ENTRIES.filter(x => x.id !== id && x.walk === e.walk)), rest = shuffle(ENTRIES.filter(x => x.id !== id && x.walk !== e.walk && x.walk !== 'words')), others = [...near, ...rest].slice(0, 3)
  const mix = (right: Node | string, wrong: { label: Node | string; why?: string }[], ask: (Node | string)[], after: string): Question => { const all = shuffle([{ label: right, ok: true, why: undefined as string | undefined }, ...wrong.map(w => ({ ...w, ok: false }))]); return { fact, ask, options: all, right: all.findIndex(o => o.ok), after } }
  const name = (x: Entry) => h('span', {}, te(x.te, 'b'), ' ', x.en)
  const low = (s: string) => /^(The|A|An|Every|Look|Hold|Light|Soft|Small|Plain|Figures|Tall|Round|Four|Three|Two|Sheet|Follow|Pick|You|Listen|Each|Shadows|No|Only|Checks|Crisp|It|All|Rings|Along|In)\b/.test(s) ? s[0].toLowerCase() + s.slice(1) : s
  const wrong = others.map(o => ({ label: name(o), why: `You would know ${o.en} like this: ${low(o.tell.split('. ')[0].replace(/\.$/, ''))}.` }))
  // A clue that names the thing gives the answer away.
  const clue = (s: string) => e.en.split(/\s+/).concat(e.te.split(' ')).filter(x => x.length > 4).reduce((t, x) => t.replace(new RegExp(x, 'gi'), '…'), s)
  if (kind === 'see') return mix(name(e), wrong, [cover(id, 420), 'What is this?'], `This is ${e.en}. ${e.what}`)
  if (kind === 'line') return mix(name(e), ENTRIES.filter(x => x.line && x.id !== id).sort(() => Math.random() - 0.5).slice(0, 3).map(o => ({ label: name(o), why: `${o.en}’s line is ${o.line!.te}.` })), ['Whose words are these? ', te(e.line!.te, 'b')], `${e.line!.say}. ${e.line!.means}`)
  if (kind === 'from') { const places = shuffle([...new Set(ENTRIES.filter(x => x.place && x.place !== e.place).map(x => x.place!))]).slice(0, 3); return mix(e.place!, places.map(p => ({ label: p, why: `${p} is known for ${ENTRIES.find(x => x.place === p)!.en}.` })), ['Where does ', te(e.te, 'b'), ` (${e.en.replace(new RegExp(e.place!.split(/[ ,]/)[0], 'i'), '…')}) come from?`], `${e.place}, ${STATE[e.state]}. ${e.what.split('. ')[0]}.`) }
  if (kind === 'state') return mix(STATE[e.state], [{ label: STATE[e.state === 'AP' ? 'TG' : 'AP'] }], ['Which state is ', te(e.te, 'b'), ` (${e.en}) from?`], `${e.place ? `${e.place}, ` : ''}${STATE[e.state]}. ${e.what.split('. ')[0]}.`)
  return mix(name(e), wrong, ['Which is it? ', h('b', {}, clue(e.tell))], `This is ${e.en}. ${e.what}`)
}
const plain = (t: string) => t.replace(/\[\d+\]|[{}*]/g, '')
async function practise(mine: number) {
  const box = h('section', { class: 'drill wide' }); host.view.append(box)
  // Questions from a story come once some of it has been read.
  const open = Object.entries(mem.tales ?? {}).filter(([id, x]) => briefs[id]?.n && x.read.length), told: string[] = []
  for (const [id, x] of open) { const s = await story(id); for (const t of s.threads) if (t.quiz && t.scenes.some(c => x.read.includes(`${t.lens}${c.age}`))) told.push(`q:${id}:${t.lens}`) }
  if (mine !== turn) return
  const FACTS = [...told, ...FIXED]
  const start = () => { const f = choose(FACTS.filter(x => !mem.seen?.length || known(mem, x) >= 0 || x.startsWith('q:') || mem.seen.includes(x.split(':')[1]) || Math.random() < 0.35), mem); void round(box, f, question, mem, save).then(g => ending(box, g, f.length, start)) }
  const n = FACTS.filter(f => known(mem, f) >= 3).length, due = FACTS.filter(f => mem.box[f] && mem.box[f][1] <= Math.floor(Date.now() / 864e5)).length
  box.append(h('h2', {}, 'Can you tell them apart?'), h('p', {}, 'Ten questions, from the stories you have read, the pictures, the places and the clues. What you miss comes back.'), h('div', { class: 'row' }, h('button', { type: 'button', class: 'act', onclick: start }, due ? `Practise, ${due} due` : 'Practise'), h('span', {}, n ? `You know ${n} of ${FACTS.length}.` : '')))
}
