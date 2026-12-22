import { Body, e_tilt, EclipticGeoMoon, Equator, Horizon, MakeTime, NextLocalSolarEclipse, NextLunarEclipse, Observer, SearchLocalSolarEclipse, SearchLunarEclipse, SearchRiseSet, SunPosition, type AstroTime } from 'astronomy-engine'

/**
 * Where the Sun and Moon are, and the panchangam that follows from it.
 *
 * Nothing here is looked up in a table of dates. A tithi is the Moon moving
 * 12° further ahead of the Sun; a nakshatram is the Moon crossing 13°20′ of
 * the star circle; a month is named by the rasi the Sun is in at the new moon.
 * Longitudes along the star circle use the Lahiri ayanamsa, as the Indian
 * national calendar does.
 */

export interface Place { id: string; name: string; te: string; lat: number; lon: number }
export const PLACES: Place[] = [
  { id: 'hyderabad', name: 'Hyderabad', te: 'హైదరాబాద్', lat: 17.385, lon: 78.4867 }, { id: 'vijayawada', name: 'Vijayawada', te: 'విజయవాడ', lat: 16.5062, lon: 80.648 },
  { id: 'visakhapatnam', name: 'Visakhapatnam', te: 'విశాఖపట్నం', lat: 17.6868, lon: 83.2185 }, { id: 'tirupati', name: 'Tirupati', te: 'తిరుపతి', lat: 13.6288, lon: 79.4192 },
  { id: 'warangal', name: 'Warangal', te: 'వరంగల్', lat: 17.9689, lon: 79.5941 }, { id: 'rajahmundry', name: 'Rajahmundry', te: 'రాజమహేంద్రవరం', lat: 17.0005, lon: 81.804 },
  { id: 'guntur', name: 'Guntur', te: 'గుంటూరు', lat: 16.3067, lon: 80.4365 }, { id: 'nellore', name: 'Nellore', te: 'నెల్లూరు', lat: 14.4426, lon: 79.9865 },
  { id: 'kurnool', name: 'Kurnool', te: 'కర్నూలు', lat: 15.8281, lon: 78.0373 }, { id: 'anantapur', name: 'Anantapur', te: 'అనంతపురం', lat: 14.6819, lon: 77.6006 },
  { id: 'karimnagar', name: 'Karimnagar', te: 'కరీంనగర్', lat: 18.4386, lon: 79.1288 }, { id: 'bengaluru', name: 'Bengaluru', te: 'బెంగళూరు', lat: 12.9716, lon: 77.5946 },
  { id: 'chennai', name: 'Chennai', te: 'చెన్నై', lat: 13.0827, lon: 80.2707 }, { id: 'mumbai', name: 'Mumbai', te: 'ముంబై', lat: 19.076, lon: 72.8777 }, { id: 'delhi', name: 'New Delhi', te: 'న్యూఢిల్లీ', lat: 28.6139, lon: 77.209 },
]

export const DAY = 864e5, IST = 5.5 * 36e5
const mod = (a: number, n: number) => ((a % n) + n) % n
const time = (ms: number) => MakeTime(new Date(ms))

/** The slow drift between the seasons' zero point and the stars' (Lahiri), in degrees. */
const ayanamsa = (t: AstroTime) => { const c = t.tt / 36525; return 23.857092317 + (5028.796195 * c + 1.1054348 * c * c) / 3600 }
const drift = (t: AstroTime) => ayanamsa(t) + e_tilt(t).dpsi / 3600

/** How far the Moon is ahead of the Sun, 0 to 360. */
export const lead = (ms: number) => { const t = time(ms); return mod(EclipticGeoMoon(t).lon - SunPosition(t).elon, 360) }
/** Places on the star circle, 0 to 360 from the start of Aswini. */
export const sunAt = (ms: number) => { const t = time(ms); return mod(SunPosition(t).elon - drift(t), 360) }
export const moonAt = (ms: number) => { const t = time(ms); return mod(EclipticGeoMoon(t).lon - drift(t), 360) }
const bothAt = (ms: number) => { const t = time(ms), d = 2 * drift(t); return mod(EclipticGeoMoon(t).lon + SunPosition(t).elon - d, 360) }

/** When a steadily growing angle next reaches `to`, starting from `from`. `rate` is its usual speed in degrees a day. */
function reach(f: (ms: number) => number, to: number, from: number, rate: number): number {
  let t = from + (mod(to - f(from), 360) / rate) * DAY
  for (let i = 0; i < 12; i++) {
    const off = mod(f(t) - to + 180, 360) - 180, step = (off / rate) * DAY
    t -= step
    if (Math.abs(step) < 300) break
  }
  return t
}

/** One tithi, star, yoga or karana: which, and from when to when. */
export interface Span { n: number; from: number; to: number }
const limb = (f: (ms: number) => number, wide: number, rate: number, count: number) => {
  const known: Span[] = []
  /** All of them that touch a stretch of time, in order. */
  return (a: number, b: number): Span[] => {
    const out: Span[] = []
    for (let t = a; t < b;) {
      let s = known.find(k => k.from <= t && t < k.to)
      if (!s) {
        const prev = known.find(k => Math.abs(k.to - t) < 1500), n = prev ? (prev.n + 1) % count : Math.floor(f(t) / wide) % count
        // A little before `t`, step back to where this one began.
        const from = prev?.to ?? reach(f, n * wide, t - (1.4 * wide / rate) * DAY, rate), to = reach(f, ((n + 1) * wide) % 360, t, rate)
        s = { n, from: from > t ? t : from, to }
        known.push(s); if (known.length > 4000) known.splice(0, 1000)
      }
      out.push(s)
      t = s.to + 1
    }
    return out
  }
}
export const tithis = limb(lead, 12, 12.19, 30)
export const stars = limb(moonAt, 40 / 3, 13.176, 27)
export const yogas = limb(bothAt, 40 / 3, 14.16, 27)
export const karanas = limb(lead, 6, 12.19, 60)
/** The Sun's stay in each rasi, and in each star, which farmers call a karte. */
export const rasis = limb(sunAt, 30, 0.9856, 12)
export const kartes = limb(sunAt, 40 / 3, 0.9856, 27)

/* ---------- days ---------- */

/** Midnight, Indian time, at the start of a day written 2026-12-22. */
export const startOf = (day: string) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d) - IST }
export const dayAt = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10)
export const plus = (day: string, n: number) => dayAt(startOf(day) + n * DAY + 36e5)
export const weekday = (day: string) => new Date(startOf(day) + IST).getUTCDay()

const suns = new Map<string, [number, number]>()
/** Sunrise and sunset: the Sun's upper edge on the horizon, as newspapers give it. */
export function sun(day: string, p: Place): [rise: number, set: number] {
  const k = `${p.id}|${day}`
  let s = suns.get(k)
  if (!s) {
    const o = new Observer(p.lat, p.lon, 0), from = time(startOf(day) + 3 * 36e5)
    const rise = SearchRiseSet(Body.Sun, o, 1, from, 1)!.date.getTime(), set = SearchRiseSet(Body.Sun, o, -1, time(rise), 1)!.date.getTime()
    suns.set(k, (s = [rise, set]))
  }
  return s
}
/** When the Moon comes up between two moments, if it does. */
export const moonrise = (a: number, b: number, p: Place) => SearchRiseSet(Body.Moon, new Observer(p.lat, p.lon, 0), 1, time(a), (b - a) / DAY)?.date.getTime() ?? null
export const moonset = (a: number, b: number, p: Place) => SearchRiseSet(Body.Moon, new Observer(p.lat, p.lon, 0), -1, time(a), (b - a) / DAY)?.date.getTime() ?? null

/* ---------- months and years ---------- */

/** A lunar month, new moon to new moon. `n` counts from Chaitram, 0 to 11; `extra` marks an adhika month. */
export interface Month { n: number; extra: boolean; from: number; to: number }
const months: Month[] = []
/**
 * Named by the rasi the Sun is in at the opening new moon. If it is still in
 * the same rasi at the next one, no sankranti fell in the month: it is an
 * extra month, and lends its name to the true one that follows.
 */
export function monthAt(ms: number): Month {
  const had = months.find(m => m.from <= ms && ms < m.to)
  if (had) return had
  const from = reach(lead, 0, ms - 30.4 * DAY, 12.19)
  let a = from
  for (let b = reach(lead, 0, a + 20 * DAY, 12.19); b <= ms; b = reach(lead, 0, a + 20 * DAY, 12.19)) a = b
  const b = reach(lead, 0, a + 20 * DAY, 12.19), r = Math.floor(sunAt(a) / 30), next = Math.floor(sunAt(b) / 30)
  const m = { n: (r + 1) % 12, extra: r === next, from: a, to: b }
  months.push(m)
  return m
}

/** Everything about one day, from its sunrise to the next. */
export interface Day {
  day: string; rise: number; set: number; next: number
  tithis: Span[]; stars: Span[]; yogas: Span[]; karanas: Span[]
  month: Month
  /** Place of the Telugu year in the round of sixty, 0 to 59. */
  year: number
  /** The rasi the Sun is in at sunrise. */
  rasi: number
}
const days = new Map<string, Day>()
export function dayOf(day: string, p: Place): Day {
  const k = `${p.id}|${day}`
  let d = days.get(k)
  if (!d) {
    const [rise, set] = sun(day, p), next = sun(plus(day, 1), p)[0], month = monthAt(rise), y = +day.slice(0, 4), before = +day.slice(5, 7) < 7 && month.n > 6
    // Margasiram to Phalgunam run on past the New Year, but still belong to the year that began at the last Ugadi.
    d = { day, rise, set, next, tithis: tithis(rise, next), stars: stars(rise, next), yogas: yogas(rise, next), karanas: karanas(rise, next), month, year: mod(y - (before ? 1 : 0) - 1987, 60), rasi: Math.floor(sunAt(rise) / 30) }
    days.set(k, d)
  }
  return d
}

/* ---------- the day's good and bad hours ---------- */

/** Where varjyam begins in each star, in sixtieths of its length. It lasts four of them. */
const VARJYAM = [[50], [24], [30], [40], [14], [21], [30], [20], [32], [30], [20], [18], [21], [20], [14], [14], [10], [14], [56], [24], [20], [10], [10], [18], [16], [24], [30]]
/** Which of the day's eight parts each takes, from Sunday. */
const RAHU = [8, 2, 7, 5, 6, 4, 3], YAMA = [5, 4, 3, 2, 1, 7, 6], GULIKA = [7, 6, 5, 4, 3, 2, 1]
/** Which of the day's fifteen muhurtams are durmuhurtam. Tuesday's second is the seventh of the night. */
const DUR = [[14], [9, 12], [4], [8], [6, 12], [4, 9], [1, 2]]
export interface Hours { rahu: [number, number]; yama: [number, number]; gulika: [number, number]; abhijit: [number, number]; dur: [number, number][]; varjyam: [number, number][] }
export function hours(d: Day): Hours {
  const w = weekday(d.day), light = d.set - d.rise, dark = d.next - d.set
  const part = (n: number, of: number): [number, number] => [d.rise + (light * (n - 1)) / of, d.rise + (light * n) / of]
  const dur = DUR[w].map(n => part(n, 15))
  if (w === 2) dur.push([d.set + (dark * 6) / 15, d.set + (dark * 7) / 15])
  const varjyam = d.stars.flatMap(s => VARJYAM[s.n].map((g): [number, number] => { const long = s.to - s.from; return [s.from + (long * g) / 60, s.from + (long * (g + 4)) / 60] })).filter(([a]) => a >= d.rise && a < d.next)
  return { rahu: part(RAHU[w], 8), yama: part(YAMA[w], 8), gulika: part(GULIKA[w], 8), abhijit: part(8, 15), dur, varjyam }
}

/* ---------- eclipses, as seen from a place ---------- */

const up = (body: Body, ms: number, p: Place) => { const o = new Observer(p.lat, p.lon, 0), t = time(ms), e = Equator(body, t, o, true, true); return Horizon(t, o, e.ra, e.dec, 'normal').altitude > -0.3 }
/** Eclipses of the Moon with some of the dark part visible. `seen` and `gone` allow for the Moon being below the horizon. */
export function moonEclipse(a: number, b: number, p: Place) {
  const out: { from: number; to: number; seen: number; gone: number; full: boolean }[] = []
  for (let e = SearchLunarEclipse(time(a)); e.peak.date.getTime() < b; e = NextLunarEclipse(e.peak)) {
    if (e.sd_partial <= 0) continue
    const mid = e.peak.date.getTime(), from = mid - e.sd_partial * 6e4, to = mid + e.sd_partial * 6e4
    let seen = 0, gone = 0
    for (let t = from; t <= to; t += 6e4) if (up(Body.Moon, t, p)) { seen ||= t; gone = t }
    if (seen) out.push({ from, to, seen, gone, full: e.sd_total > 0 })
  }
  return out
}
export function sunEclipse(a: number, b: number, p: Place) {
  const out: { from: number; to: number; most: number }[] = [], o = new Observer(p.lat, p.lon, 0)
  for (let e = SearchLocalSolarEclipse(time(a), o); e.peak.time.date.getTime() < b; e = NextLocalSolarEclipse(e.peak.time, o)) {
    const from = e.partial_begin.time.date.getTime(), to = e.partial_end.time.date.getTime()
    if (e.partial_begin.altitude > 0 || e.partial_end.altitude > 0) out.push({ from, to, most: e.obscuration })
  }
  return out
}
