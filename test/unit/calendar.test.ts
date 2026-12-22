import assert from 'node:assert/strict'
import { test } from 'node:test'
import { occasions } from '../../src/calendar/festivals.ts'
import { karana, STARS, tithi, YEARS, YOGAS } from '../../src/calendar/names.ts'
import { dayOf, hours, IST, monthAt, PLACES, plus, startOf, type Span } from '../../src/calendar/sky.ts'

const HYD = PLACES[0]
const on = (year: number, id: string) => occasions(year, HYD).filter(f => f.what.id === id).map(f => f.day.slice(5))

// Tithi and star at sunrise in Hyderabad, day by day, from a published panchangam (ishvaram.com). K8 and K2 are skipped, S7 comes twice.
test('October 2026 matches a published panchangam on every day', () => {
  const TITHIS = 'K5 K6 K7 K9 K10 K11 K12 K13 K14 K15 S1 S2 S3 S4 S5 S6 S7 S7 S8 S9 S10 S11 S12 S13 S14 S15 K1 K3 K4 K5 K6'.split(' ')
  const FROM = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 0, 1, 2, 3, 4, 5]
  for (let i = 0; i < 31; i++) {
    const d = dayOf(plus('2026-10-01', i), HYD), t = d.tithis[0].n
    assert.equal(`${t < 15 ? 'S' : 'K'}${(t % 15) + 1}`, TITHIS[i], d.day); assert.equal(d.stars[0].n, FROM[i], `${d.day}: ${STARS[d.stars[0].n].en}`)
  }
})

// G.O.Rt.No.2276 (AP, 2026), Telangana's 2026 order, G.O.Rt.No.2231 (AP, 2027) and G.O.Rt.No.1743 (Telangana, 2027).
const STATES: Record<number, Record<string, string>> = {
  2026: { bhogi: '01-14', sankranti: '01-15', kanuma: '01-16', sripanchami: '01-23', sivaratri: '02-15', holi: '03-03', ugadi: '03-19', ramanavami: '03-27', akshaya: '04-20', buddha: '05-01', rathayatra: '07-16', varalakshmi: '08-21', sravanapournami: '08-28', krishna: '09-04', vinayaka: '09-14', petramasa: '10-10', durgashtami: '10-18', mahanavami: '10-19', dasara: '10-20', naraka: '11-08', deepavali: '11-08', karthikapournami: '11-24' },
  2027: { bhogi: '01-14', sankranti: '01-15', kanuma: '01-16', sripanchami: '02-11', rathasaptami: '02-13', bhishmaekadasi: '02-17', sivaratri: '03-06', holi: '03-22', ugadi: '04-07', ramanavami: '04-15', akshaya: '05-09', narasimha: '05-18', buddha: '05-20', rathayatra: '07-05', toliekadasi: '07-14', varalakshmi: '08-13', sravanapournami: '08-17', krishna: '08-24', vinayaka: '09-04', petramasa: '09-29', durgashtami: '10-07', mahanavami: '10-08', dasara: '10-09', naraka: '10-28', deepavali: '10-29', nagula: '11-02', subrahmanya: '12-04', karthikapournami: '11-14' },
}
test('festivals fall on the days both states have declared', () => {
  for (const y of [2026, 2027]) for (const [id, day] of Object.entries(STATES[y])) assert.deepEqual(on(y, id), [day], `${id} ${y}`)
  // The last Monday off is the day after the last Sunday of Ashadham.
  assert.equal(on(2026, 'bonalu').at(-1), '08-09'); assert.equal(on(2027, 'bonalu').at(-1), '08-01')
})
test('and where the lists disagree, the calendar says so', () => {
  const said = (y: number, id: string) => occasions(y, HYD).find(f => f.what.id === id)!.what.note?.[y] ?? ''
  assert.match(said(2027, 'krishna'), /24 August.*25 August.*26 August/); assert.match(said(2027, 'karthikapournami'), /14 November.*13 November/); assert.match(said(2027, 'hanuman'), /30 May/); assert.match(said(2027, 'sankara'), /11 May/)
  assert.match(occasions(2027, HYD).find(f => f.what.id === 'mukkoti')!.why!, /8 January 2028/); assert.deepEqual(on(2028, 'mukkoti').slice(0, 1), ['01-08'])
})

// Drik Panchang, set to Hyderabad.
test('every ekadasi of both years matches Drik Panchang', () => {
  assert.equal(on(2026, 'ekadasi').join(' '), '01-14 01-29 02-13 02-27 03-15 03-29 04-13 04-27 05-13 05-27 06-11 06-25 07-10 07-25 08-09 08-23 09-07 09-22 10-06 10-22 11-05 11-20 12-04 12-20')
  assert.equal(on(2027, 'ekadasi').join(' '), '01-03 01-18 02-02 02-17 03-04 03-18 04-02 04-17 05-02 05-16 06-01 06-14 06-30 07-14 07-29 08-12 08-28 09-11 09-26 10-11 10-25 11-10 11-24 12-09 12-23')
  for (const [y, id, day] of [[2026, 'hanuman', '05-12'], [2027, 'hanuman', '05-31'], [2026, 'atlataddi', '10-28'], [2027, 'atlataddi', '10-18'], [2026, 'ananta', '09-25'], [2027, 'ananta', '09-14'], [2026, 'nagula', '11-13'], [2026, 'navaratri', '10-11'], [2027, 'navaratri', '09-30']] as const) assert.deepEqual(on(y, id), [day], `${id} ${y}`)
})
test('a full day’s timings match Drik Panchang to within two minutes', () => {
  const d = dayOf('2026-12-22', HYD), h = hours(d), at = (clock: string, next = 0) => { const [hh, mm] = clock.split(':').map(Number); return startOf('2026-12-22') + ((next * 24 + hh) * 60 + mm) * 6e4 }
  const near = (ms: number, clock: string, what: string, next = 0) => assert.ok(Math.abs(ms - at(clock, next)) < 125e3, `${what}: ${new Date(ms + IST).toISOString()} should be ${clock}`)
  const names = (l: Span[], f: (n: number) => { en: string }) => l.map(s => f(s.n).en)
  near(d.rise, '6:42', 'sunrise'); near(d.set, '17:48', 'sunset')
  assert.deepEqual(names(d.tithis, tithi), ['Trayodasi', 'Chaturdasi']); near(d.tithis[0].to, '14:23', 'tithi')
  assert.deepEqual(names(d.stars, n => STARS[n]), ['Krittika', 'Rohini']); near(d.stars[0].to, '10:45', 'star')
  assert.deepEqual(names(d.yogas, n => YOGAS[n]), ['Sadhyam', 'Subham']); near(d.yogas[0].to, '21:32', 'yoga')
  assert.deepEqual(names(d.karanas, karana), ['Taitila', 'Garaji', 'Vanija']); near(d.karanas[1].to, '0:37', 'karana', 1)
  near(h.rahu[0], '15:01', 'rahukalam'); near(h.rahu[1], '16:24', 'rahukalam ends'); near(h.yama[0], '9:28', 'yamagandam'); near(h.gulika[0], '12:15', 'gulika'); near(h.abhijit[0], '11:53', 'abhijit')
  near(h.dur[0][0], '8:55', 'durmuhurtam'); near(h.dur[1][0], '22:57', 'the night’s durmuhurtam'); assert.equal(h.varjyam.length, 1); near(h.varjyam[0][0], '0:52', 'varjyam', 1); near(h.varjyam[0][1], '2:17', 'varjyam ends', 1)
})

test('2026 has an extra Jyeshtam, and each year its own name', () => {
  const m = (day: string) => monthAt(startOf(day) + 12 * 36e5)
  assert.deepEqual([m('2026-06-01').n, m('2026-06-01').extra], [2, true]); assert.deepEqual([m('2026-07-01').n, m('2026-07-01').extra], [2, false]); assert.equal(m('2027-06-20').extra, false)
  assert.equal(YEARS[dayOf('2026-03-10', HYD).year].en, 'Viswavasu'); assert.equal(YEARS[dayOf('2026-12-22', HYD).year].en, 'Parabhava'); assert.equal(YEARS[dayOf('2027-01-14', HYD).year].en, 'Parabhava'); assert.equal(YEARS[dayOf('2027-05-01', HYD).year].en, 'Plavanga')
})
test('tithis follow one another without a gap, and the same dates hold across both states', () => {
  let last: Span | null = null
  for (let i = 0; i < 730; i++) for (const s of dayOf(plus('2026-01-01', i), HYD).tithis) { if (last && s.from !== last.from) { assert.equal(s.n, (last.n + 1) % 30); assert.ok(Math.abs(s.from - last.to) < 1000) } last = s }
  const big = (p: typeof HYD) => occasions(2027, p).filter(f => f.what.rank === 1).map(f => f.day + f.what.id).join()
  for (const id of ['vijayawada', 'visakhapatnam', 'tirupati', 'warangal']) assert.equal(big(PLACES.find(p => p.id === id)!), big(HYD), id)
})

// Dates announced by the jatara's own priests (28 to 31 January 2026, 17 to 20 February 2027), Telangana's holiday
// orders for both years (Saddula Bathukamma on 18 October 2026 and 7 October 2027), and newspapers for the rest.
test('Telangana’s own great days, and Vizianagaram’s', () => {
  assert.deepEqual(on(2026, 'medaram'), ['01-28', '01-29', '01-30', '01-31']); assert.deepEqual(on(2027, 'medaram'), [])
  assert.deepEqual(on(2027, 'medaramchinna'), ['02-17', '02-18', '02-19', '02-20']); assert.deepEqual(on(2026, 'medaramchinna'), [])
  assert.deepEqual([2020, 2022, 2024].map(y => on(y, 'medaram')[0]), ['02-05', '02-16', '02-21'], 'and in years gone by')
  assert.deepEqual(on(2026, 'nagoba'), ['01-18']); assert.deepEqual(on(2026, 'sirimanu'), ['10-27']); assert.deepEqual([2023, 2024, 2025].map(y => on(y, 'sirimanu')[0]), ['10-31', '10-15', '10-07'])
})

test('Bathukamma has nine evenings, one after another, each with its own name', () => {
  for (const [y, first, last] of [[2026, '10-10', '10-18'], [2027, '09-29', '10-07']] as const) {
    const days = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => { const d = on(y, `bathukamma${i}`); assert.equal(d.length, 1); return `${y}-${d[0]}` })
    assert.equal(days[0], `${y}-${first}`); assert.equal(days[8], `${y}-${last}`)
    days.forEach((d, i) => assert.equal(d, plus(days[0], i)))
  }
  // In a year when the moon takes ten days over it, the last evening is still the last.
  for (const y of [2022, 2023, 2024, 2025, 2028]) { const d = [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(i => on(y, `bathukamma${i}`)); assert.deepEqual(d, [...new Set(d)].sort(), String(y)) }
})
