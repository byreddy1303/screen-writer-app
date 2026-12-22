import { muggu } from '../app/flourish'
import { choose, ending, known, near, round, shuffle, type Memory, type Question } from '../app/practice'
import { h } from '../app/ui'
import { kv } from '../platform/kv'
import { occasions, when, OCCASIONS } from './festivals'
import { moonSvg } from './moon'
import { MONTHS, MONTH_STAR, RASIS, SEASONS, STARS, tithi, TITHIS, WEEKDAYS, YEARS, type Name } from './names'
import { DAY, dayAt, IST, lead, monthAt, moonAt, startOf, sunAt, tithis, type Place } from './sky'

const te = (s: string, tag: 'span' | 'b' = 'b') => h(tag, { lang: 'te' }, s)
const both = (n: Name) => h('span', {}, te(n.te), ' ', n.en)
const deg = (v: number) => `${v.toFixed(1)}°`
const half = (n: number): Name => ({ te: n === 14 || n === 29 ? tithi(n).te : `${n < 15 ? 'శుక్ల' : 'బహుళ'} ${tithi(n).te}`, en: n === 14 || n === 29 ? tithi(n).en : `${n < 15 ? 'Sukla' : 'Bahula'} ${tithi(n).en.toLowerCase()}` })

/* ---------- the sky ---------- */

let ms = Date.now()
/** The star circle with the Sun and Moon on it, as they really are at the moment shown. Drag the Moon to move time. */
function dial(): HTMLElement {
  const at = (l: number, r: number) => { const a = (l * Math.PI) / 180; return [-Math.sin(a) * r, -Math.cos(a) * r] as const }, P = (l: number, r: number) => at(l, r).map(v => v.toFixed(1)).join(' ')
  const seg = (a: number, b: number, r0: number, r1: number) => `M${P(a, r1)}A${r1} ${r1} 0 0 0 ${P(b, r1)}L${P(b, r0)}A${r0} ${r0} 0 0 1 ${P(a, r0)}Z`
  const label = (l: number, r: number, s: string, cls: string) => { const low = l > 90 && l < 270, [x, y] = at(l, r); return `<text class="${cls}" lang="te" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(low ? 180 - l : -l).toFixed(1)})" text-anchor="middle" dominant-baseline="central">${s}</text>` }
  const W = 40 / 3, fixed = STARS.map((s, i) => `<path class="star${i % 2 ? ' odd' : ''}" data-star="${i}" d="${seg(i * W, (i + 1) * W, 214, 244)}"/>${label((i + 0.5) * W, 229, s.te, 'sn')}`).join('') + RASIS.map((r, i) => `<path class="rasi${i % 2 ? ' odd' : ''}" data-rasi="${i}" d="${seg(i * 30, (i + 1) * 30, 188, 213)}"/>${label((i + 0.5) * 30, 200.5, r.te, 'rn')}`).join('')
  const box = h('div', { class: 'dial', html: `<svg viewBox="-250 -250 500 500" role="img" aria-label="The Sun and Moon on the circle of stars"><g>${fixed}</g><path class="wedge"/><g class="ticks"></g><line class="arm s"/><line class="arm m"/><g class="sun"><circle r="15"/>${Array.from({ length: 12 }, (_, i) => `<path d="M0-18.500L2.600-15.500H-2.600Z" transform="rotate(${i * 30})"/>`).join('')}</g><g class="mo" tabindex="0" role="slider" aria-label="The Moon. Drag it, or use the arrow keys, to move through the month"><circle class="grab" r="26"/><circle class="ringed" r="17"/><g class="mface"></g></g><g class="mid"></g></svg>` })
  const q = <T extends Element>(s: string) => box.querySelector<T>(s)!, read = h('div', { class: 'dialsays' }), day = h('input', { type: 'date', 'aria-label': 'Date', value: dayAt(ms) })
  const show = () => {
    const s = sunAt(ms), m = moonAt(ms), l = lead(ms), n = Math.floor(l / 12) % 30, R = 158, end = s + l
    q('.sun').setAttribute('transform', `translate(${P(s, R)})`); q('.mo').setAttribute('transform', `translate(${P(m, R)})`); q('.mface').innerHTML = moonSvg(l, 30).replace('<svg ', '<svg x="-15" y="-15" ')
    q('.wedge').setAttribute('d', l < 0.5 ? '' : `M0 0L${P(s, R)}A${R} ${R} 0 ${l > 180 ? 1 : 0} 0 ${P(end, R)}Z`)
    q('.ticks').innerHTML = Array.from({ length: 30 }, (_, i) => `<path class="${i * 12 <= l ? 'past' : ''}${i === 15 ? ' full' : ''}" d="M${P(s + i * 12, R - 9)}L${P(s + i * 12, R - (i % 15 ? 17 : 24))}"/>`).join('')
    for (const [c, a] of [['.arm.s', s], ['.arm.m', m]] as const) { const [x, y] = at(a, R - 19), e = q(c); e.setAttribute('x2', x.toFixed(1)); e.setAttribute('y2', y.toFixed(1)) }
    q('.mid').innerHTML = `<circle r="66"/>${moonSvg(l, 84, true).replace('<svg ', '<svg x="-42" y="-58" ')}<text y="44" text-anchor="middle" lang="te">${tithi(n).te}</text>`
    box.querySelectorAll('[data-star]').forEach((e, i) => e.classList.toggle('now', i === Math.floor(m / W))); box.querySelectorAll('[data-rasi]').forEach((e, i) => e.classList.toggle('now', i === Math.floor(s / 30)))
    const done = Math.floor(l / 12), mo = monthAt(ms)
    q('.mo').setAttribute('aria-valuetext', `${half(n).en}, ${deg(l)} ahead of the Sun`)
    read.replaceChildren(h('p', { class: 'sum' }, h('span', { class: 'cm' }, 'Moon ', deg(m)), ' − ', h('span', { class: 'cs' }, 'Sun ', deg(s)), m < s ? ' + 360°' : '', ' = ', h('b', {}, deg(l))), h('p', { class: 'sum' }, deg(l), ' ÷ 12° = ', h('b', {}, (l / 12).toFixed(2))), h('p', {}, `So ${done} tithi${done === 1 ? ' is' : 's are'} complete and number ${done + 1} is running: `, both(half(n)), '.'), h('p', {}, 'The Moon is in ', both(STARS[Math.floor(m / W)]), ' and the Sun in ', both(RASIS[Math.floor(s / 30)]), '. The month is ', mo.extra ? te('అధిక ') : '', both(MONTHS[mo.n]), '.'), h('p', { class: 'dimmed' }, new Date(ms + IST).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })))
    if (document.activeElement !== day) day.value = dayAt(ms)
  }
  const goTo = (l: number) => { const mo = monthAt(ms), s = tithis(mo.from + 1000, mo.to - 1000).find(x => x.n === Math.floor(l / 12) % 30); if (s) { ms = s.from + ((l % 12) / 12) * (s.to - s.from); show() } }
  const svg = q<SVGSVGElement>('svg')
  let playing = 0
  const stop = () => { cancelAnimationFrame(playing); playing = 0; run.textContent = 'Play one month' }
  svg.addEventListener('pointerdown', e => {
    if (!(e.target as Element).closest('.mo')) return
    e.preventDefault(); stop(); svg.setPointerCapture(e.pointerId); svg.classList.add('held')
    const move = (m: PointerEvent) => { const r = svg.getBoundingClientRect(), x = m.clientX - r.left - r.width / 2, y = m.clientY - r.top - r.height / 2; goTo(((Math.atan2(-x, -y) * 180) / Math.PI - sunAt(ms) + 720) % 360) }
    svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', () => { svg.removeEventListener('pointermove', move); svg.classList.remove('held') }, { once: true })
  })
  q<HTMLElement>('.mo').addEventListener('keydown', e => { const d = ({ ArrowRight: 0.25, ArrowUp: 1, ArrowLeft: -0.25, ArrowDown: -1 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); stop(); ms += d * DAY; show() } })
  day.addEventListener('input', () => { if (day.value) { stop(); ms = startOf(day.value) + 6 * 36e5; show() } })
  const run = h('button', { type: 'button', class: 'plain', onclick: () => {
    if (playing) return stop()
    run.textContent = 'Stop'
    let last = performance.now(), gone = 0
    const step = (t: number) => { if (!box.isConnected) return stop(); const dt = (t - last) / 1000; last = t; ms += dt * 2.6 * DAY; gone += dt * 2.6; show(); if (gone < 29.6) playing = requestAnimationFrame(step); else stop() }
    playing = requestAnimationFrame(step)
  } }, 'Play one month')
  show()
  return h('div', { class: 'sky' }, box, h('div', {}, h('h2', {}, 'The calendar is a clock in the sky'), h('p', {}, 'Drag the Moon round. Every name on the calendar is read off this circle.'), read, h('div', { class: 'row' }, day, h('button', { type: 'button', class: 'plain', onclick: () => { stop(); ms = Date.now(); show() } }, 'Now'), run)))
}

/* ---------- lessons ---------- */

interface Lesson { id: string; title: string; body: () => (Node | string)[]; ask: () => Omit<Question, 'fact'> }
const p = (...k: (Node | string)[]) => h('p', {}, ...k)
const table = (rows: (Node | string)[][], cls = '') => h('div', { class: `pairs ${cls}` }, ...rows.map(r => h('span', {}, ...r)))
const opts = (right: number, ...o: [Node | string, string?][]) => ({ right, options: o.map(([label, why]) => ({ label, why })) })

const LESSONS: Lesson[] = [
  { id: 'tithi', title: 'A tithi is an angle', body: () => [p('Against the stars, the Moon moves about 13° a day and the Sun about 1°. So each day the Moon gains roughly 12° on the Sun. Every 12° it gains is one ', te('తిథి'), ', tithi. Thirty of them make the full 360°, and the Moon has caught the Sun again.')],
    ask: () => ({ ask: ['The Moon is 100° ahead of the Sun. Which tithi is running?'], ...opts(1, ['The 8th', 'Eight tithis are already complete at 96°, so the next is under way.'], ['The 9th'], ['The 10th', 'The tenth doesn’t begin until 108°.']), after: '100 ÷ 12 = 8.33. Eight are complete, and the ninth runs from 96° to 108°.' }) },
  { id: 'halves', title: 'Two halves of fifteen', body: () => [p('From new moon to full the Moon grows. That is ', te('శుక్ల పక్షం'), ', sukla paksham, the bright half. From full to new it shrinks: ', te('బహుళ పక్షం'), ', bahula paksham, the dark half.'), p('Both halves use the same fourteen names, so you learn them once. Only the fifteenth differs: ', te('పౌర్ణమి'), ' ends the bright half and ', te('అమావాస్య'), ' ends the dark one.')],
    ask: () => ({ ask: ['The Moon is 200° ahead of the Sun. Which tithi is it?'], ...opts(2, [both(half(1)), 'Past 180° the Moon is shrinking, so this is in the dark half.'], [both(half(15)), 'That one runs from 180° to 192°.'], [both(half(16))]), after: '200 ÷ 12 = 16.67, so the 17th is running. Take away 15 and it is the second of the dark half.' }) },
  { id: 'names', title: 'The names are numbers', body: () => [p('You already know half of these. They are Sanskrit numbers, cousins of the Greek and Latin ones in pentagon, octagon and decimal.'), table(TITHIS.slice(0, 14).map((t, i) => [h('i', {}, String(i + 1)), te(t.te), ' ', t.en])), p('From eleven on, each name is a sum. ', te('ఏకాదశి'), ' is eka, one, and dasa, ten.')],
    ask: () => ({ ask: ['Tra is three and dasa is ten. Which tithi is ', te('త్రయోదశి'), '?'], ...opts(1, ['The 3rd', 'That is తదియ. This name also has dasa, ten, in it.'], ['The 13th'], ['The 30th', 'It is three and ten, not three times ten. No name goes past fifteen.']), after: 'Three and ten: the thirteenth.' }) },
  { id: 'sunrise', title: 'The day takes the tithi at sunrise', body: () => [p('Here a day runs from sunrise to sunrise, and is named after whichever tithi is running as the Sun comes up.'), p('Tithis are not equal. The Moon speeds up and slows down along its orbit, so one can last from about 20 hours to nearly 27. A short tithi can begin after one sunrise and end before the next, and then no day carries its name. A long one can cover two sunrises, and two days share it.')],
    ask: () => ({ ask: ['On 19 March 2026 the Sun rose in Hyderabad at 6:21 AM. Padyami began at 6:53 AM, and was over by 4:52 the next morning. Which day was named padyami?'], ...opts(2, ['19 March', 'At sunrise on the 19th amavasya still had half an hour to run.'], ['20 March', 'By sunrise on the 20th, vidiya had begun.'], ['Neither day']), after: 'No sunrise fell in it, so it was skipped. A festival tied to it still needs a day, so Ugadi was kept on the 19th, the day it came and went in.' }) },
  { id: 'stars', title: 'Twenty-seven stars', body: () => [p('The Moon goes once round the stars in about 27.3 days. Divide the circle into 27 equal parts of 13°20′ and it spends about a day in each. That part is the day’s ', te('నక్షత్రం'), ', nakshatram.'), table(STARS.map((s, i) => [h('i', {}, String(i + 1)), te(s.te), ' ', s.en]), 'three')],
    ask: () => ({ ask: ['The Moon is 50° from the start of ', te('అశ్విని'), '. Which star is it in?'], ...opts(1, [both(STARS[2]), 'Three stars are complete at 40°, and krittika is the third.'], [both(STARS[3])], [both(STARS[4]), 'The fifth star begins at 53°20′.']), after: '50 ÷ 13.33 = 3.75. Three are complete, so the Moon is in the fourth, రోహిణి.' }) },
  { id: 'months', title: 'A month is named by its full moon', body: () => [p('On the full moon of ', te('చైత్రం'), ' the Moon stands in or beside the star ', te('చిత్త'), '. The next full moon is near ', te('విశాఖ'), ', and that month is ', te('వైశాఖం'), '. If you know the stars, you know the months.'), table(MONTHS.map((m, i) => [te(STARS[MONTH_STAR[i]].te), ' → ', te(m.te), ' ', m.en]), 'two')],
    ask: () => ({ ask: ['The full moon rises in ', te('కృత్తిక'), '. Which month is it?'], ...opts(0, [both(MONTHS[7])], [both(MONTHS[8]), 'That month takes its name from మృగశిర, two stars further on.'], [both(MONTHS[6]), 'That month takes its name from అశ్విని, two stars earlier.']), after: 'కృత్తిక gives కార్తీకం.' }) },
  { id: 'seasons', title: 'Two months make a season', body: () => [p('There are six seasons, not four, and each takes two months. Sravanam and Bhadrapadam are the rains. Say them in order from Ugadi:'), table(SEASONS.map((s, i) => [te(s.te), ' ', s.means!, h('small', {}, `${MONTHS[i * 2].en}, ${MONTHS[i * 2 + 1].en}`)]), 'two')],
    ask: () => ({ ask: ['Deepavali is at the end of ', te('ఆశ్వయుజం'), ', the seventh month. Which season is that?'], ...opts(1, [both(SEASONS[2]), 'The rains are the fifth and sixth months.'], [both(SEASONS[3])], [both(SEASONS[4]), 'Hemantha is the ninth and tenth months.']), after: 'The seventh and eighth months are శరదృతువు, autumn.' }) },
  { id: 'extra', title: 'Why there is sometimes an extra month', body: () => [p('Twelve lunar months make about 354 days, eleven short of the Sun’s year. Left alone, Ugadi would drift through the seasons. So each lunar month is meant to contain one ', te('సంక్రాంతి'), ', the Sun stepping into the next rasi.'), p('Now and then a month slips between two of these steps. It is repeated as an ', te('అధిక మాసం'), ', and the calendar is back in time with the Sun. It happens about every 32 months. In 2026 the Sun was in ', te('వృషభం'), ' at both ends of the month from 17 May to 15 June, so there were two Jyeshtams.')],
    ask: () => ({ ask: ['The Sun is in ', te('మిథునం'), ' at one new moon, and still in ', te('మిథునం'), ' at the next. The month between them is:'], ...opts(0, ['An extra month'], ['An ordinary month', 'An ordinary month has the Sun entering a new rasi during it.'], ['Skipped', 'A month is skipped only when the Sun changes rasi twice in it, which is very rare.']), after: 'No sankranti fell inside it, so it is extra.' }) },
  { id: 'years', title: 'Sixty years with names', body: () => [p('Years are not numbered but named, from ', te('ప్రభవ'), ' to ', te('అక్షయ'), ', sixty in all, and then round again. Prabhava last began at Ugadi in 1987. So take the year, subtract 1987, and count that many on from Prabhava.'), p('2026 − 1987 = 39, and thirty-nine on from the first is the fortieth, ', both(YEARS[39]), '.')],
    ask: () => ({ ask: ['Ugadi in 2027 is on 7 April. What is the year’s name on 15 January 2027?'], ...opts(0, [both(YEARS[39])], [both(YEARS[40]), 'That name begins at Ugadi, in April.']), after: 'The year turns at Ugadi, not on 1 January. Until 7 April it is still పరాభవ.' }) },
  { id: 'week', title: 'Why Monday follows Sunday', body: () => [p('Order the seven by how slowly they cross the sky: Saturn, Jupiter, Mars, Sun, Venus, Mercury, Moon. Give each hour of the day to one of them in turn. The planet that rules the first hour after sunrise names the day.'), p('Twenty-four hours is three rounds of seven and three over. So the next day begins three further on: after the Sun comes the Moon.'), table(WEEKDAYS.map(w => [te(w.te), ' ', w.en, h('small', {}, w.means!)]), 'two')],
    ask: () => ({ ask: ['Mars rules the first hour of ', te('మంగళవారం'), '. Three on from Mars in that list is:'], ...opts(2, ['Venus, so శుక్రవారం', 'Venus is only two on: Sun, Venus.'], ['The Sun, so ఆదివారం', 'That is one on.'], ['Mercury, so బుధవారం']), after: 'Sun, Venus, Mercury. Tuesday is followed by బుధవారం, Mercury’s day.' }) },
  { id: 'feasts', title: 'A festival is a tithi at an hour', body: () => [p('Each festival belongs to a tithi, and to a part of the day. Deepavali needs ', te('అమావాస్య'), ' at dusk. Maha Sivaratri needs ', te('చతుర్దశి'), ' at midnight. Vinayaka Chavithi needs ', te('చవితి'), ' at midday. That hour decides between two days.')],
    ask: () => ({ ask: ['In 2026 amavasya ran from 11:27 AM on 8 November to 12:31 PM on 9 November. Which evening was Deepavali?'], ...opts(0, ['8 November'], ['9 November', 'At dusk on the 9th amavasya had been over for five hours.']), after: 'Only the evening of the 8th had amavasya at dusk.' }) },
  { id: 'whole', title: 'Read a whole date', body: () => [p('Now put it together. A Telugu date says the year, the month, the half, the tithi and the weekday, from the largest to the smallest: ', te('పరాభవ నామ సంవత్సరం, కార్తీక శుక్ల ఏకాదశి, శనివారం'), '.')],
    ask: () => ({ ask: ['On that day, what would you see in the evening sky?'], ...opts(1, ['A thin crescent, just after sunset', 'A thin crescent belongs to the first few tithis of the bright half.'], ['A bright Moon, nearly full'], ['No Moon until late at night', 'That is the dark half. శుక్ల is the bright one.']), after: 'Sukla ekadasi is the eleventh of the growing Moon, four days before full.' }) },
]

/* ---------- practice ---------- */

const FEASTS = ['ugadi', 'ramanavami', 'akshaya', 'toliekadasi', 'vinayaka', 'dasara', 'deepavali', 'nagula', 'karthikapournami', 'sripanchami', 'rathasaptami', 'sivaratri', 'krishna', 'subrahmanya', 'atlataddi', 'gurupournami']
export const FACTS = [...TITHIS.map((_, i) => `tithi:${i}`), ...WEEKDAYS.map((_, i) => `day:${i}`), ...MONTHS.map((_, i) => `month:${i}`), 'calc:tithi', 'calc:tithi2', ...MONTHS.map((_, i) => `monthstar:${i}`), ...SEASONS.map((_, i) => `season:${i}`), ...STARS.map((_, i) => `star:${i}`), 'calc:star', 'calc:year', ...FEASTS.map(f => `feast:${f}`)]
const GROUPS: [string, string, (i: number) => Name, number][] = [['tithi', 'Tithis', i => TITHIS[i], 16], ['day', 'Days', i => WEEKDAYS[i], 7], ['month', 'Months', i => MONTHS[i], 12], ['season', 'Seasons', i => SEASONS[i], 6], ['star', 'Stars', i => STARS[i], 27]]
const LISTS: Record<string, Name[]> = { tithi: TITHIS, day: WEEKDAYS, month: MONTHS, season: SEASONS, star: STARS }

export function question(fact: string): Question {
  const [kind, id] = fact.split(':'), i = +id, mixed = (right: Node | string, wrong: { label: Node | string; why?: string }[], ask: (Node | string)[], after: string): Question => { const all = shuffle([{ label: right, why: undefined as string | undefined, ok: true }, ...wrong.map(w => ({ ...w, ok: false }))]); return { fact, ask, options: all, right: all.findIndex(o => o.ok), after } }
  const list = LISTS[kind]
  if (list) {
    const n = list[i], others = near(i, list.length), way = Math.random()
    if (way < 0.45) return mixed(n.en, others.map(o => ({ label: list[o].en, why: `That is ${list[o].te}.` })), ['How is ', te(n.te), ' said?'], `${n.te} is ${n.en}${n.means ? `, ${kind === 'day' ? 'the day of ' : ''}${n.means}` : ''}.`)
    if (way < 0.75 || (kind === 'tithi' && i > 13)) return mixed(te(n.te), others.map(o => ({ label: te(list[o].te), why: `That says ${list[o].en}.` })), ['Which of these is ', h('b', {}, n.en), '?'], `${n.en} is written ${n.te}.`)
    const next = (i + 1) % list.length
    return mixed(te(list[next].te), near(next, list.length).filter(o => o !== i).map(o => ({ label: te(list[o].te) })), [`What comes after `, te(n.te), ` (${n.en})?`], `${n.te} is followed by ${list[next].te}, ${list[next].en}.`)
  }
  if (kind === 'monthstar') { const s = STARS[MONTH_STAR[i]], m = MONTHS[i]; return mixed(te(m.te), near(i, 12).map(o => ({ label: te(MONTHS[o].te), why: `That month is named after ${STARS[MONTH_STAR[o]].te}.` })), ['The full moon is near ', te(s.te), `. Which month is it?`], `${s.te} gives ${m.te}, ${m.en}.`) }
  if (kind === 'feast') { const o = OCCASIONS.find(x => x.id === id)!, r = o.rule as { m: number; t: number }, say = (m: number, t: number) => te(`${MONTHS[m].te.replace(/ం$/, '')} ${half(t).te}`); const wrong: [number, number][] = [[r.m, (r.t + 15) % 30], [(r.m + 1) % 12, r.t], [r.m, (r.t + 28) % 30]]; return mixed(say(r.m, r.t), wrong.map(([m, t]) => ({ label: say(m, t) })), ['When is ', te(o.te), ` (${o.en})?`], `${MONTHS[r.m].en} ${half(r.t).en.toLowerCase()}. ${o.about.split('. ')[0]}.`) }
  if (id === 'star') { const d = Math.floor(Math.random() * 355) + 2, n = Math.floor(d / (40 / 3)); return mixed(both(STARS[n]), near(n, 27, 2).map(o => ({ label: both(STARS[o]) })), [`The Moon is ${d}° from the start of Aswini. Which star is it in? Each is 13°20′.`], `${d} ÷ 13.33 = ${(d / (40 / 3)).toFixed(2)}, so ${n} are complete and the Moon is in number ${n + 1}, ${STARS[n].te}.`) }
  if (id === 'year') { const y = 2015 + Math.floor(Math.random() * 25), n = (y - 1987) % 60; return mixed(both(YEARS[n]), [n - 1, n + 1].map(o => ({ label: both(YEARS[o]), why: `That is the name from Ugadi ${1987 + o}.` })), [`Which year name began at Ugadi in ${y}? Prabhava began in 1987.`], `${y} − 1987 = ${n}, and ${n} on from Prabhava is ${YEARS[n].te}, ${YEARS[n].en}.`) }
  const l = id === 'tithi2' ? 184 + Math.floor(Math.random() * 160) : 4 + Math.floor(Math.random() * 170), n = Math.floor(l / 12)
  return mixed(both(half(n)), [{ label: both(half((n + 15) % 30)), why: n < 15 ? 'Below 180° the Moon is still growing.' : 'Past 180° the Moon is shrinking.' }, { label: both(half(Math.max(0, n - 1))), why: 'That one is already complete.' }, { label: both(half((n + 1) % 30)), why: 'That one hasn’t begun.' }], [`The Moon is ${l}° ahead of the Sun. Which tithi is running?`], `${l} ÷ 12 = ${(l / 12).toFixed(2)}, so ${n} ${n === 1 ? 'is' : 'are'} complete and number ${n + 1} is running${n >= 15 ? `, which is ${n - 14} in the dark half` : ''}.`)
}

let mem: Memory = { box: {}, done: [] }
const save = () => void kv.set({ 'learn:calendar': mem })

export async function learn(view: HTMLElement, o: { place: Place; openDay(day: string): void }) {
  mem = { box: {}, done: [], ...(await kv.get<Memory>('learn:calendar')) }
  if (!view.isConnected) return
  const drill = h('section', { class: 'drill' }), steps = h('section', { class: 'steps' })
  const map = () => h('div', { class: 'map' }, ...GROUPS.map(([k, title, name, n]) => h('div', {}, h('h4', {}, title), h('p', {}, ...Array.from({ length: n }, (_, i) => h('span', { lang: 'te', title: name(i).en, class: `l${Math.max(-1, known(mem, `${k}:${i}`))}` }, name(i).te))))))
  const start = () => { const facts = choose(FACTS, mem); void round(drill, facts, question, mem, save).then(good => { ending(drill, good, facts.length, start); drill.append(map()) }) }
  const rest = () => { const n = FACTS.filter(f => known(mem, f) >= 3).length, due = FACTS.filter(f => mem.box[f] && mem.box[f][1] <= Math.floor(Date.now() / 864e5)).length; drill.replaceChildren(h('h2', {}, 'Practise for two minutes'), h('p', {}, 'Ten questions. What you get right comes back after a day, then three, then a week. What you miss comes back at once.'), h('div', { class: 'row' }, h('button', { type: 'button', class: 'act', onclick: start }, due ? `Practise, ${due} due` : 'Practise'), h('span', {}, n ? `You know ${n} of ${FACTS.length}.` : '')), map()) }
  const lessons = (open?: string) => {
    const first = open ?? LESSONS.find(l => !mem.done!.includes(l.id))?.id
    steps.replaceChildren(h('h2', {}, 'Twelve small steps'), h('p', {}, 'One idea at a time. Each ends with a question, and the next opens when you’ve answered it.'), ...LESSONS.map((l, i) => {
      const done = mem.done!.includes(l.id), ready = done || i === 0 || mem.done!.includes(LESSONS[i - 1].id), here = l.id === first
      const el = h('article', { class: `step${done ? ' done' : ''}${here ? ' here' : ''}` }, h('button', { type: 'button', class: 'stephead', 'aria-expanded': here, disabled: !ready, onclick: () => lessons(here ? '' : l.id) }, h('i', {}, String(i + 1)), h('b', {}, l.title), done ? h('span', {}, 'Learned') : ready ? null : h('span', {}, 'Later')))
      if (here) {
        const box = h('div', { class: 'check' })
        el.append(h('div', { class: 'stepbody' }, ...l.body(), box))
        void round(box, [`lesson:${l.id}`], f => ({ ...l.ask(), fact: f }), { box: {} }, () => {}).then(good => {
          if (!good) return lessons(l.id)
          mem.done = [...new Set([...mem.done!, l.id])]; save()
          const r = el.getBoundingClientRect(); muggu(r.right - 90, r.top + 60, 130)
          const next = LESSONS[i + 1]; lessons(next?.id ?? ''); if (next) steps.querySelector('.here')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        })
      }
      return el
    }))
  }
  rest(); lessons()
  const soon = occasions(+dayAt(Date.now()).slice(0, 4), o.place).find(f => f.day >= dayAt(Date.now()) && f.what.rank === 1 && 't' in (f.what.rule as object))
  view.append(dial(), h('div', { class: 'both' }, steps, h('div', {}, drill, soon ? h('section', { class: 'soon' }, h('h2', {}, 'Try it on a real one'), h('p', {}, `The next great festival set by a tithi is `, te(soon.what.te), ` (${soon.what.en}). ${soon.why}`), h('button', { type: 'button', class: 'plain', onclick: () => { ms = startOf(soon.day) + 18.5 * 36e5; view.querySelector('.sky')?.replaceWith(dial()); view.scrollTo({ top: 0, behavior: 'smooth' }) } }, 'See the sky that evening')) : null)))
}
export { when }
