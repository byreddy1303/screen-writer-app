import { edgeTile, tileSvg, WAYS } from '../core/cloth'
import { I } from '../app/icons'
import { native } from '../app/native'
import { h, iconButton, menu, toast, type Choice } from '../app/ui'
import { petals, unroll } from '../app/flourish'
import { kv } from '../platform/kv'
import { type Occasion, occasions, type Found } from './festivals'
import { printOf, printSvg } from './prints'
import { learn } from './learn'
import { moonSvg } from './moon'
import { AYANAS, karana, MONTHS, PAKSHAS, RASIS, SEASONS, SHORT_DAYS, STARS, tithi, WEEKDAYS, YEARS, YOGAS, type Name } from './names'
import { DAY, dayAt, dayOf, hours, IST, kartes, lead, monthAt, moonrise, PLACES, plus, startOf, weekday, type Day, type Place, type Span } from './sky'

export interface Host { view: HTMLElement; /** Open this day in the journal. */ openDay(day: string): void; /** Days already written in the journal. */ written(): Promise<Set<string>>; /** Put a PDF in the library and open it. */ keep(bytes: Uint8Array, title: string): Promise<void> }
export type Tab = 'month' | 'festivals' | 'learn'
interface Kept { place: string; script: 'te' | 'en' }

const today = () => dayAt(Date.now())
let tab: Tab = 'month', picked = today(), year = +picked.slice(0, 4), month = +picked.slice(5, 7), kept: Kept = { place: 'hyderabad', script: 'te' }, show: 'great' | 'all' | 'fasts' | 'folk' = 'great', host: Host, wrote = new Set<string>()
export const placeNow = (): Place => PLACES.find(p => p.id === kept.place) ?? PLACES[0]
export async function loadKept() { kept = { ...kept, ...(await kv.get<Kept>('calendar')) }; return kept }

/* ---------- words ---------- */

export const clock = (ms: number, day?: string) => { const t = new Date(ms + IST).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).toUpperCase(); return day && dayAt(ms) !== day ? `${t} tomorrow` : t }
const long = (day: string, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) => new Date(startOf(day) + IST).toLocaleDateString('en-IN', { ...o, timeZone: 'UTC' })
/** A name in the script being used, with the other on hover, so reading can be checked. */
const say = (n: Name, tag: 'span' | 'b' = 'span', cls?: string) => { const te = kept.script === 'te'; return h(tag, { lang: te ? 'te' : undefined, class: cls, title: te ? n.en : n.te }, te ? n.te : n.en) }

/** Which half of the Moon's month, and which year, a day belongs to. On Ugadi the new year counts, even when padyami comes after sunrise. */
export function facts(d: Day) {
  const t = d.tithis[0].n, ugadi = d.tithis.find(s => s.n === 0 && s.from > d.rise && s.to < d.next && monthAt(s.from + 1000).n === 0 && !monthAt(s.from + 1000).extra)
  return { t, bright: t < 15, month: MONTHS[d.month.n], extra: d.month.extra, year: YEARS[ugadi ? (d.year + 1) % 60 : d.year], season: SEASONS[Math.floor(d.month.n / 2)], ayana: AYANAS[d.rasi >= 9 || d.rasi < 3 ? 0 : 1], day: WEEKDAYS[weekday(d.day)] }
}
/** "Margasira": the form a month takes before another word. */
const stem = (n: Name): Name => ({ te: n.te.replace(/ం$/, ''), en: n.en.replace(/m$/, '') })
export function dateIn(d: Day): Name {
  const f = facts(d), m = stem(f.month), x = tithi(f.t)
  const half = f.t === 14 || f.t === 29 ? { te: '', en: '' } : f.bright ? { te: 'శుక్ల ', en: 'sukla ' } : { te: 'బహుళ ', en: 'bahula ' }
  return { te: `${f.extra ? 'అధిక ' : ''}${m.te} ${half.te}${x.te}`, en: `${f.extra ? 'Adhika ' : ''}${m.en} ${half.en}${x.en.toLowerCase()}` }
}
/** The date as a priest or an invitation would give it in full. */
export function fullDate(d: Day): Name {
  const f = facts(d)
  return { te: `శ్రీ ${f.year.te} నామ సంవత్సరం, ${f.ayana.te}, ${f.season.te}, ${f.extra ? 'అధిక ' : ''}${stem(f.month).te} మాసం, ${PAKSHAS[f.bright ? 0 : 1].te}, ${tithi(f.t).te}, ${f.day.te}`, en: `Sri ${f.year.en} nama samvatsaram, ${f.ayana.en}, ${f.season.en} ritu, ${f.extra ? 'Adhika ' : ''}${stem(f.month).en} masam, ${PAKSHAS[f.bright ? 0 : 1].en}, ${tithi(f.t).en}, ${f.day.en}` }
}
/** What the Telugu date means, in plain English. */
function meaning(d: Day) {
  const f = facts(d), n = (f.t % 15) + 1, th = (v: number) => `${v}${['th', 'st', 'nd', 'rd'][v % 10 > 3 || Math.floor((v % 100) / 10) === 1 ? 0 : v % 10]}`
  const what = f.t === 14 ? 'The full moon' : f.t === 29 ? 'The new moon' : `The ${th(n)} day of the ${f.bright ? 'growing' : 'shrinking'} Moon`
  return `${what} of ${f.extra ? 'the extra month of ' : ''}${f.month.en}, in the year ${f.year.en}.`
}

/* ---------- the page ---------- */

export async function calendar(o: Host, to?: { tab?: Tab; day?: string }) {
  host = o
  await loadKept(); wrote = await host.written()
  if (to?.tab) tab = to.tab
  if (to?.day) { picked = to.day; year = +picked.slice(0, 4); month = +picked.slice(5, 7) }
  draw()
}
const redraw = () => { const y = host.view.scrollTop; draw(); host.view.scrollTop = y }
const store = (k: Partial<Kept>) => { kept = { ...kept, ...k }; void kv.set({ calendar: kept }); redraw() }
const move = (n: number) => { const d = new Date(Date.UTC(year, month - 1 + n, 1)); year = d.getUTCFullYear(); month = d.getUTCMonth() + 1; picked = today().startsWith(`${year}-${String(month).padStart(2, '0')}`) ? today() : `${year}-${String(month).padStart(2, '0')}-01`; redraw() }

function draw() {
  const tabs = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Calendar' }, ...([['month', 'Month'], ['festivals', 'Festivals'], ['learn', 'Learn it']] as const).map(([t, l]) => h('button', { type: 'button', 'aria-pressed': tab === t, onclick: () => { tab = t; draw(); host.view.scrollTop = 0 } }, l)))
  const city = h('button', { type: 'button', class: 'plain city', title: 'Sunrise and the times that follow from it are for this city', onclick: () => menu(city, [{ title: 'Times for' }, ...PLACES.map((p): Choice => ({ label: p.name, checked: p.id === kept.place, run: () => store({ place: p.id }) }))]) }, placeNow().name)
  const script = h('button', { type: 'button', class: 'plain script', title: 'Switch between Telugu and English letters', 'aria-label': kept.script === 'te' ? 'Show names in English letters' : 'Show names in Telugu letters', onclick: () => store({ script: kept.script === 'te' ? 'en' : 'te' }) }, h('span', { lang: 'te', class: kept.script === 'te' ? 'on' : '' }, 'అ'), h('span', { class: kept.script === 'en' ? 'on' : '' }, 'A'))
  const head = h('header', { class: 'head' }, h('h1', {}, 'Calendar', h('small', { lang: 'te' }, 'పంచాంగం')), h('span', { class: 'fill' }), tabs, city, script, iconButton('more', 'More', e => menu(e.currentTarget as HTMLElement, [2026, 2027].map((y): Choice => ({ label: `Make a ${y} calendar to write on`, hint: 'A PDF in your library, a page for each month', icon: 'pen', run: () => void make(y) })))))
  host.view.replaceChildren(head)
  if (tab === 'month') host.view.append(monthView()); else if (tab === 'festivals') host.view.append(festivals()); else void learn(host.view, { place: placeNow(), openDay: d => { picked = d; year = +d.slice(0, 4); month = +d.slice(5, 7); tab = 'month'; draw() } })
}

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
/** The Telugu months a stretch of days runs through, with the day each begins. */
export function monthsIn(first: string, count: number) {
  const out: { name: Name; from: string; extra: boolean }[] = []
  for (let i = 0; i < count; i++) { const d = dayOf(plus(first, i), placeNow()), last = out[out.length - 1]; if (!last || last.name !== MONTHS[d.month.n] || last.extra !== d.month.extra) out.push({ name: MONTHS[d.month.n], from: d.day, extra: d.month.extra }) }
  return out
}
const CHECKED = [2026, 2027]
const unchecked = (y: number) => CHECKED.includes(y) ? null : h('p', { class: 'aside' }, `${y} is worked out in the same way, but only 2026 and 2027 have been checked against published lists.`)

function monthView() {
  const p = placeNow(), first = `${year}-${String(month).padStart(2, '0')}-01`, count = daysIn(year, month), found = occasions(year, p), by = new Map<string, Found[]>()
  for (const f of found) if (f.what.rank < 3) by.set(f.day, [...(by.get(f.day) ?? []), f])
  const inside = monthsIn(first, count), f0 = facts(dayOf(first, p)), f1 = facts(dayOf(plus(first, count - 1), p)), grid = h('div', { class: 'wall', role: 'grid', 'aria-label': long(first, { month: 'long', year: 'numeric' }) })
  grid.append(...WEEKDAYS.map((w, i) => h('span', { class: `dow${i ? '' : ' sun'}`, title: `${w.en}, the day of ${w.means}` }, kept.script === 'te' ? h('b', { lang: 'te' }, SHORT_DAYS[i]) : null, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i])))
  for (let i = 0; i < weekday(first); i++) grid.append(h('span', { class: 'gap' }))
  for (let i = 0; i < count; i++) {
    const day = plus(first, i), d = dayOf(day, p), all = by.get(day) ?? [], great = all.some(f => f.what.rank === 1 && f.what.kind !== 'civil')
    const cell = h('button', { type: 'button', class: `cell${weekday(day) ? '' : ' sun'}${great ? ' great' : ''}${day === today() ? ' today' : ''}${day === picked ? ' picked' : ''}${wrote.has(day) ? ' wrote' : ''}`, 'data-day': day, 'aria-pressed': day === picked, 'aria-label': `${long(day)}. ${dateIn(d).en}${all.length ? `. ${all.map(f => f.what.en).join(', ')}` : ''}`, onclick: () => pick(day), ondblclick: () => host.openDay(day) },
      h('span', { class: 'num' }, String(i + 1)), h('span', { class: 'phase', html: moonSvg(lead(d.rise), 17) }), say(tithi(d.tithis[0].n), 'span', 't'), say(STARS[d.stars[0].n], 'span', 's'),
      ...all.slice(0, 2).map(f => say({ te: f.what.te, en: f.what.en }, 'span', `f r${f.what.rank}${all.length === 1 ? ' alone' : ''}`)), all.length > 2 ? h('span', { class: 'more' }, `and ${all.length - 2} more`) : null)
    grid.append(cell)
  }
  grid.addEventListener('keydown', e => { const go = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key]; if (!go) return; e.preventDefault(); const to = plus(picked, go); if (+to.slice(5, 7) !== month || +to.slice(0, 4) !== year) { year = +to.slice(0, 4); month = +to.slice(5, 7); picked = to; redraw() } else pick(to); host.view.querySelector<HTMLElement>('.cell.picked')?.focus() })
  const title = h('div', { class: 'mtitle' }, h('div', {}, h('h2', {}, long(first, { month: 'long' }), ' ', h('span', {}, String(year))), h('p', {}, ...inside.flatMap((m, i) => [i ? ', then ' : '', m.extra ? (kept.script === 'te' ? 'అధిక ' : 'Adhika ') : '', say(m.name, 'b'), i ? ` from the ${+m.from.slice(8)}${['th', 'st', 'nd', 'rd'][+m.from.slice(8) % 10 > 3 || Math.floor(+m.from.slice(8) / 10) === 1 ? 0 : +m.from.slice(8) % 10]}` : '']), f0.year === f1.year ? '. Year ' : '. The year turns from ', say(f0.year, 'b'), ...(f0.year === f1.year ? [] : [' to ', say(f1.year, 'b')]), '.')),
    h('span', { class: 'fill' }), h('button', { type: 'button', class: 'plain', onclick: () => { picked = today(); year = +picked.slice(0, 4); month = +picked.slice(5, 7); redraw() } }, 'Today'), iconButton('back', 'Previous month', () => move(-1)), iconButton('forth', 'Next month', () => move(1)))
  return h('div', { class: 'almanac' }, h('section', {}, title, grid, unchecked(year)), h('aside', { class: 'leaf' }, ...leaf(picked)))
}
function pick(day: string) {
  picked = day
  host.view.querySelectorAll<HTMLElement>('.cell').forEach(c => { const on = c.dataset.day === day; c.classList.toggle('picked', on); c.setAttribute('aria-pressed', String(on)) })
  const l = host.view.querySelector('.leaf')!
  l.replaceChildren(...leaf(day)); unroll(l, 240)
}

const until = (list: Span[], name: (n: number) => Name, d: Day) => h('dd', {}, ...list.flatMap((s, i) => i > 1 ? [] : [i ? ', then ' : '', say(name(s.n), 'b'), i || s.to >= d.next ? (i && list.length > 2 ? ` until ${clock(s.to, d.day)}` : i ? '' : ' all day') : ` until ${clock(s.to, d.day)}`]), ...(list.length > 2 ? [', then ', say(name(list[2].n), 'b')] : []))

/** A leaf of the calendar: everything about one day. */
function leaf(day: string): Node[] {
  const p = placeNow(), d = dayOf(day, p), f = facts(d), l = lead(d.rise), here = occasions(year, p).filter(x => x.day === day), hr = hours(d), date = dateIn(d), full = fullDate(d), rise = moonrise(d.rise, d.next, p)
  const parts: [string, string, [number, number][], string][] = [['రాహుకాలం', 'Rahukalam', [hr.rahu], 'rahu'], ['యమగండం', 'Yamagandam', [hr.yama], 'yama'], ['గుళిక కాలం', 'Gulika kalam', [hr.gulika], 'guli'], ['దుర్ముహూర్తం', 'Durmuhurtam', hr.dur, 'dur'], ['వర్జ్యం', 'Varjyam', hr.varjyam, 'var'], ['అభిజిత్', 'Abhijit, the good hour at midday', [hr.abhijit], 'abhi']]
  const at = (ms: number) => ((ms - d.rise) / (d.set - d.rise)) * 100, now = Date.now()
  const line = h('div', { class: 'sunline', 'aria-hidden': 'true' }, ...parts.flatMap(([, , list, c]) => list.filter(([a]) => a < d.set).map(([a, b]) => h('i', { class: c, style: `left:${at(a)}%;width:${at(Math.min(b, d.set)) - at(a)}%` }))), now > d.rise && now < d.set ? h('i', { class: 'now', style: `left:${at(now)}%` }) : null)
  const karte = kartes(d.rise, d.next)[0]
  return [
    h('div', { class: 'top' }, h('div', {}, h('p', {}, say(f.day, 'b'), ' ', long(day, { weekday: 'long' })), h('strong', {}, String(+day.slice(8))), h('p', {}, long(day, { month: 'long', year: 'numeric' }))), h('div', { class: 'face', html: moonSvg(l, 104, true), title: `The Moon is ${Math.round(l)}° ahead of the Sun` })),
    h('div', { class: 'tdate' }, h('b', { lang: 'te' }, date.te), h('span', {}, date.en), h('p', {}, meaning(d))),
    ...here.filter(x => x.what.rank < 3 || !here.some(y => y.what.rank < 3)).map(x => festival(x)),
    h('dl', { class: 'limbs' }, h('dt', {}, h('span', { lang: 'te' }, 'తిథి'), 'Tithi'), until(d.tithis, tithi, d), h('dt', {}, h('span', { lang: 'te' }, 'నక్షత్రం'), 'Star'), until(d.stars, n => STARS[n], d), h('dt', {}, h('span', { lang: 'te' }, 'యోగం'), 'Yoga'), until(d.yogas, n => YOGAS[n], d), h('dt', {}, h('span', { lang: 'te' }, 'కరణం'), 'Karana'), until(d.karanas, karana, d), h('dt', {}, h('span', { lang: 'te' }, 'రాశి'), 'Sun in'), h('dd', {}, say(RASIS[d.rasi], 'b'), ', ', say(STARS[karte.n], 'b'), kept.script === 'te' ? h('span', { lang: 'te' }, ' కార్తె') : ' karte')),
    h('div', { class: 'daylight' }, h('div', { class: 'ends' }, h('span', {}, `Sunrise ${clock(d.rise)}`), h('span', {}, `Sunset ${clock(d.set)}`)), line, h('ul', {}, ...parts.filter(x => x[2].length).map(([te, en, list, c]) => h('li', { class: c }, h('i'), h('span', {}, h('b', { lang: 'te' }, te), ' ', en), h('span', {}, list.map(([a, b]) => `${clock(a, day)} to ${clock(b, day)}`).join(', '))))), rise ? h('p', {}, `The Moon rises at ${clock(rise, day)}.`) : null),
    h('details', { class: 'whole' }, h('summary', {}, 'The whole date, as it is said'), h('p', { lang: 'te' }, full.te), h('p', {}, full.en), h('button', { type: 'button', class: 'plain', onclick: () => { void navigator.clipboard.writeText(full.te); toast('Copied, in Telugu.') } }, 'Copy it')),
    h('button', { type: 'button', class: 'act', 'data-print': 'marigold', onclick: () => host.openDay(day), disabled: day > today() }, day > today() ? 'The journal opens on the day' : wrote.has(day) ? 'Read this day in the journal' : 'Write this day in the journal'),
  ]
}
const print = (o: Occasion) => h('span', { class: 'print', 'aria-hidden': 'true', html: printSvg(printOf(o)) })
const festival = (x: Found) => { const note = x.what.note?.[x.day.slice(0, 4)]; return h('article', { class: `feast r${x.what.rank}` }, print(x.what), h('h3', {}, h('span', { lang: 'te' }, x.what.te), h('small', {}, x.what.en)), x.does ? h('p', { class: 'does' }, `Today: ${x.does}`) : null, h('p', {}, x.what.about), x.why || note ? h('details', {}, h('summary', {}, 'Why this day?'), x.why ? h('p', {}, x.why) : null, note ? h('p', { class: 'differs' }, note) : null) : null) }

/* ---------- festivals ---------- */

function festivals() {
  const p = placeNow(), all = occasions(year, p), t = today(), next = [...occasions(+t.slice(0, 4), p), ...occasions(+t.slice(0, 4) + 1, p)].find(f => f.day >= t && f.what.rank === 1)
  const want = (f: Found) => show === 'all' ? f.what.rank < 3 : show === 'great' ? f.what.rank === 1 : show === 'folk' ? f.what.kind === 'folk' || /muggulu/.test(f.what.about) : f.what.kind === 'vow'
  const away = (d: string) => { const n = Math.round((startOf(d) - startOf(t)) / DAY); return n < 0 ? '' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `in ${n} days` }
  const box = h('div', { class: 'feasts' })
  let last = ''
  // A festival that runs for days on end is one entry, and one that comes round every week is explained once.
  const runs: Found[][] = [], told = new Set<string>()
  for (const f of all.filter(want)) { const run = runs.find(r => r[0].what === f.what && plus(r[r.length - 1].day, 1) === f.day); if (run) run.push(f); else runs.push([f]) }
  for (const run of runs) {
    const [f] = run, z = run[run.length - 1], first = !told.has(f.what.id); told.add(f.what.id)
    const d = dayOf(f.day, p), m = `${d.month.extra ? 'x' : ''}${d.month.n}|${d.year}`
    if (m !== last) { last = m; const name = MONTHS[d.month.n]; box.append(h('h2', {}, h('span', { lang: 'te' }, `${d.month.extra ? 'అధిక ' : ''}${name.te}`), h('small', {}, `${d.month.extra ? 'Adhika ' : ''}${name.en}, from ${long(dayAt(d.month.from + DAY / 2), { day: 'numeric', month: 'short' })} to ${long(dayAt(d.month.to), { day: 'numeric', month: 'short' })}`))) }
    const note = f.what.note?.[String(year)]
    box.append(h('button', { type: 'button', class: `fest r${f.what.rank}${z.day < t ? ' gone' : ''}`, onclick: () => { picked = f.day; month = +f.day.slice(5, 7); tab = 'month'; draw(); host.view.scrollTop = 0 } }, h('span', { class: 'on' }, h('b', {}, String(+f.day.slice(8))), long(f.day, { month: 'short' }), h('small', {}, run.length > 1 ? `to ${long(z.day, { day: 'numeric', month: 'short' })}` : long(f.day, { weekday: 'short' }))), h('span', { class: 'what' }, h('strong', { lang: 'te' }, f.what.te), h('span', {}, f.what.en), first ? h('p', {}, f.what.about) : null, ...(run.length > 1 ? run.filter(x => x.does).map(x => h('p', { class: 'does' }, h('b', {}, long(x.day, { weekday: 'long' })), ` ${x.does}`)) : []), note ? h('p', { class: 'differs' }, note) : null), h('span', { class: 'away' }, away(f.day)), print(f.what)))
  }
  const years = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Year' }, ...[...new Set([2026, 2027, year])].sort().map(y => h('button', { type: 'button', 'aria-pressed': y === year, onclick: () => { year = y; redraw() } }, String(y))))
  const which = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Show' }, ...([['great', 'Great festivals'], ['all', 'Everything'], ['fasts', 'Fasts and vows'], ['folk', 'Folk festivals']] as const).map(([k, l]) => h('button', { type: 'button', 'aria-pressed': show === k, onclick: () => { show = k; redraw() } }, l)))
  return h('div', {}, next ? h('div', { class: 'next' }, h('div', { class: 'face', html: moonSvg(lead(dayOf(next.day, p).rise), 74, true) }), h('div', {}, h('p', {}, 'Next'), h('h2', {}, h('span', { lang: 'te' }, next.what.te), ` ${next.what.en}`), h('p', {}, `${long(next.day)}${away(next.day).startsWith('in') ? `, ${away(next.day)}` : `. ${away(next.day)}`}`)), print(next.what)) : null, h('div', { class: 'bar' }, years, which), unchecked(year), box)
}

/* ---------- a calendar to write on ---------- */

/** Twelve pages, one for each month, with room in every box for a pen. */
async function make(y: number) {
  toast('Making it…')
  const p = placeNow(), found = occasions(y, p), c = WAYS[2].c, e = edgeTile('kumbam'), pages: string[] = []
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  for (let m = 1; m <= 12; m++) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`, n = daysIn(y, m), cells: string[] = Array.from({ length: weekday(first) }, () => '<div class="gap"></div>'), inside = monthsIn(first, n), yr = facts(dayOf(first, p)).year
    for (let i = 0; i < n; i++) { const day = plus(first, i), d = dayOf(day, p), fs = found.filter(f => f.day === day && f.what.rank < 3); cells.push(`<div class="${weekday(day) ? '' : 'sun '}${fs.some(f => f.what.rank === 1 && f.what.kind !== 'civil') ? 'great' : ''}"><b>${i + 1}</b><span class="m">${moonSvg(lead(d.rise), 13)}</span><i lang="te">${tithi(d.tithis[0].n).te}, ${STARS[d.stars[0].n].te}</i>${fs.slice(0, 2).map(f => `<em lang="te">${esc(f.what.te)}</em><small>${esc(f.what.en)}</small>`).join('')}</div>`) }
    pages.push(`<section><svg class="edge" width="100%" height="26"><defs><pattern id="e${m}" width="${e.w * 0.65}" height="26" patternUnits="userSpaceOnUse"><g transform="scale(.65)">${tileSvg(e, c)}</g></pattern></defs><rect width="100%" height="26" fill="${c[0]}"/><rect width="100%" height="26" fill="url(#e${m})"/></svg><header><h1>${long(first, { month: 'long' })} <span>${y}</span></h1><p><b lang="te">${inside.map(x => (x.extra ? 'అధిక ' : '') + x.name.te).join(', ')}</b> ${inside.map(x => (x.extra ? 'Adhika ' : '') + x.name.en).join(', ')}<br><span lang="te">శ్రీ ${yr.te} నామ సంవత్సరం</span></p></header><div class="dow">${WEEKDAYS.map((w, i) => `<span><b lang="te">${w.te}</b> ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i]}</span>`).join('')}</div><div class="grid" style="grid-template-rows:repeat(${Math.ceil(cells.length / 7)},1fr)">${cells.join('')}</div></section>`)
  }
  const css = `@font-face{font-family:B;src:url(app://screen-writer/fonts/eczar.woff2);font-weight:400 800}@font-face{font-family:U;src:url(app://screen-writer/fonts/anek-latin.woff2);font-weight:100 800}@font-face{font-family:T;src:url(app://screen-writer/fonts/anek-telugu.woff2);font-weight:100 800}@page{size:A4 landscape;margin:0}*{box-sizing:border-box;margin:0}:root{--lit:#f6eccb;--unlit:#39415f;--limb:#39415f}body{font:9pt/1.3 U,T,sans-serif;color:#1b2142;-webkit-print-color-adjust:exact}[lang=te]{font-family:T,U}section{width:297mm;height:209.5mm;display:flex;flex-direction:column;break-after:page;overflow:hidden}.edge{display:block;flex:none}header{display:flex;justify-content:space-between;align-items:end;padding:5mm 9mm 3mm}h1{font:600 26pt/1 B}h1 span{font-weight:400}header p{text-align:right;font-size:10pt}.dow,.grid{display:grid;grid-template-columns:repeat(7,1fr);margin:0 9mm}.dow span{padding:1.2mm 1.6mm;font-size:8.5pt}.dow b{font-size:9.5pt}.dow span:first-child{color:#b3261e}.grid{flex:1;margin-bottom:8mm;border-left:.3mm solid #cbd6ce;border-top:.3mm solid #cbd6ce}.grid>div{border-right:.3mm solid #cbd6ce;border-bottom:.3mm solid #cbd6ce;padding:1.2mm 1.6mm;position:relative;overflow:hidden}.grid b{font:600 15pt/1 B}.sun b,.great b{color:#b3261e}.m{position:absolute;right:1.6mm;top:1.4mm}.grid i{display:block;font-style:normal;font-size:7.4pt;color:#59617d;margin-top:.4mm}.grid em{display:block;font-style:normal;font-weight:600;font-size:8pt;line-height:1.2;color:#b0135a}.grid small{display:block;font-size:6.6pt;line-height:1.1;color:#59617d}`
  try { await host.keep(await native.printPdf(`<!doctype html><meta charset="utf-8"><title>Telugu calendar ${y}</title><style>${css}</style>${pages.join('')}`), `Telugu calendar ${y}`); petals(innerWidth / 2, innerHeight / 3) } catch (x) { toast((x as Error).message) }
}
export { I }
