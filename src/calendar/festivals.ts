import { DAY, dayAt, dayOf, IST, kartes, monthAt, moonEclipse, moonrise, plus, rasis, startOf, sun, sunEclipse, tithis, stars, weekday, type Place, type Span } from './sky'

/**
 * When each festival falls, worked out rather than listed.
 *
 * Most are "this tithi of this month", with the part of the day that matters:
 * Deepavali wants amavasya at dusk, Sivaratri wants chaturdasi at midnight.
 * Tithis begin and end at any hour, so that is what decides between two days.
 */

/** The part of the day a tithi has to be present in. */
export type Part = 'sunrise' | 'morning' | 'midday' | 'afternoon' | 'dusk' | 'midnight' | 'dawn' | 'moonrise'
interface Lunar { m: number; t: number; at?: Part | 'fast'; /** Which day to take when two would do. */ of?: 'first' | 'last'; /** Kept in the extra month as well. */ extra?: boolean }
type Rule = Lunar | { enters: number } | { from: string; plus: number } | { date: string } | ((year: number, p: Place, get: (id: string) => string[]) => (string | { day: string; why: string; does?: string })[])
export type Kind = 'feast' | 'vow' | 'sun' | 'birth' | 'folk' | 'civil' | 'moon'
export interface Occasion {
  id: string; te: string; en: string; about: string
  /** 1 for the great festivals, 2 for those many homes keep, 3 for monthly fasts and the like. */
  rank: 1 | 2 | 3
  kind: Kind; rule: Rule
  /** Said beside the date in a particular year, where calendars disagree. */
  note?: Record<string, string>
  /** A date some calendars give in a particular year, though the rule doesn't. */
  also?: Record<string, { day: string; why: string }[]>
}
const S = (n: number) => n - 1, B = (n: number) => n + 14, FULL = 14, NEW = 29

const clock = (ms: number) => new Date(ms + IST).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).toUpperCase()
const dated = (ms: number) => new Date(ms + IST).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const when = (ms: number) => `${clock(ms)} on ${dated(ms)}`

/** The stretch of a day that a part covers. */
function window(day: string, p: Place, at: Part): [number, number] {
  const [rise, set] = sun(day, p), next = sun(plus(day, 1), p)[0], light = set - rise, dark = next - set
  switch (at) {
    case 'sunrise': return [rise, rise + 1000]
    case 'morning': return [rise, rise + light / 2]
    case 'midday': return [rise + light * 0.4, rise + light * 0.6]
    case 'afternoon': return [rise + light * 0.6, rise + light * 0.8]
    case 'dusk': return [set, set + dark / 5]
    case 'midnight': return [set + (dark * 7) / 15, set + (dark * 8) / 15]
    case 'dawn': return [rise - 96 * 6e4, rise]
    case 'moonrise': { const m = moonrise(rise + light / 2, next + 6 * 36e5, p) ?? set; return [m, m + 1000] }
  }
}
export const PART: Record<Part, string> = { sunrise: 'at sunrise', morning: 'in the morning', midday: 'around midday', afternoon: 'in the afternoon', dusk: 'just after sunset', midnight: 'around midnight', dawn: 'before sunrise', moonrise: 'when the Moon rises' }

/** The day to keep a tithi on. */
export function dayFor(s: Span, p: Place, at: Part, of: 'first' | 'last' = 'first'): string {
  const from = dayAt(s.from - 12 * 36e5), all = [0, 1, 2, 3].map(n => plus(from, n))
  const held = all.map(day => { const [a, b] = window(day, p, at); return { day, share: Math.max(0, Math.min(b, s.to) - Math.max(a, s.from)) / (b - a) } }).filter(x => x.share > 0)
  // Where two days would do, the one it fills more of. Where both are as good, `of` decides.
  if (held.length) { const most = Math.max(...held.map(x => x.share)), good = held.filter(x => x.share > most - 0.02); return (of === 'first' ? good[0] : good[good.length - 1]).day }
  // It misses that part of every day. Take the day it is there at sunrise, or failing that the day it comes and goes in.
  const risen = all.find(day => { const r = sun(day, p)[0]; return s.from <= r && r < s.to })
  return risen ?? all.find(day => sun(day, p)[0] <= s.from && s.from < sun(plus(day, 1), p)[0])!
}

/** Every time a tithi of a month comes round between two moments. */
export function spansOf(m: number, t: number, a: number, b: number, extra = false): Span[] {
  const out: Span[] = []
  for (let ms = a - 31 * DAY; ms < b + DAY;) {
    const mo = monthAt(ms)
    if (mo.n === m && (extra || !mo.extra)) { const s = tithis(mo.from + 1000, mo.to - 1000).find(x => x.n === t); if (s) out.push(s) }
    ms = mo.to + 36e5
  }
  return out
}
const yearSpan = (year: number): [number, number] => [startOf(`${year}-01-01`), startOf(`${year + 1}-01-01`)]
const NAMES = ['padyami', 'vidiya', 'tadiya', 'chavithi', 'panchami', 'shashti', 'saptami', 'ashtami', 'navami', 'dasami', 'ekadasi', 'dwadasi', 'trayodasi', 'chaturdasi']
const nameOf = (t: number) => (t === 14 ? 'pournami' : t === 29 ? 'amavasya' : NAMES[t % 15])
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/**
 * The day to fast on an ekadasi. It is the one whose sunrise falls in it,
 * except when dwadasi would then be over before the next sunrise: the fast has
 * to be broken during dwadasi, so householders begin a day earlier.
 */
function fastFor(s: Span, p: Place): string {
  const day = dayFor(s, p, 'sunrise', 'last'), next = tithis(s.to + 2000, s.to + 3000)[0], r = sun(day, p)[0]
  return s.from <= r && r < s.to && next.to < sun(plus(day, 1), p)[0] ? plus(day, -1) : day
}
const fast = (s: Span, p: Place) => { const day = fastFor(s, p), r = sun(day, p)[0]; return { day, why: `Ekadasi runs from ${when(s.from)} to ${when(s.to)}${s.from > r ? '. Dwadasi is over before the next sunrise and the fast has to end within it, so households fast on the day ekadasi begins. Vaishnavas keep the day after' : ', and the day is the one whose sunrise it covers'}.` } }
const everySpan = (year: number, ts: number[]): Span[] => { const [a, b] = yearSpan(year); return tithis(a - 2 * DAY, b + 2 * DAY).filter(s => ts.includes(s.n)) }
const each = (ts: number[], at: Part, of: 'first' | 'last' = 'first'): Rule => (year, p) => everySpan(year, ts).map(s => ({ day: dayFor(s, p, at, of), why: because(s, at) }))
const because = (s: Span, at: Part) => `${cap(nameOf(s.n))} runs from ${when(s.from)} to ${when(s.to)}${at === 'sunrise' ? ', and the day is the one whose sunrise it covers' : `, and it needs to be there ${PART[at]}`}.`
const daysOf = (m: number, year: number, p: Place) => { const [a, b] = yearSpan(year), out: string[] = []; for (let ms = a; ms < b; ms += DAY) { const d = dayOf(dayAt(ms + 6 * 36e5), p); if (d.month.n === m && !d.month.extra) out.push(d.day) } return out }

const moonEclipses = (y: number, p: Place) => moonEclipse(...yearSpan(y), p).map(e => ({ day: dayAt(e.from), why: `The shadow is on the Moon from ${when(e.from)} to ${when(e.to)}${e.seen > e.from + 6e4 ? `. In ${p.name} the Moon rises already eclipsed, at ${clock(e.seen)}` : ''}${e.gone < e.to - 6e4 ? `. It sets in ${p.name} at ${clock(e.gone)}, before the end` : ''}. ${e.full ? 'The whole Moon is covered at the deepest.' : 'Only part of the Moon is covered.'}` }))
const sunEclipses = (y: number, p: Place) => sunEclipse(...yearSpan(y), p).map(e => ({ day: dayAt(e.from), why: `Seen from ${p.name}, from ${when(e.from)} to ${clock(e.to)}, with ${Math.round(e.most * 100)}% of the Sun covered at most.` }))
/** Bathukamma's nine evenings. Each has a name of its own, and something of its own to eat. */
const EVENINGS: [te: string, en: string, food: string][] = [
  ['ఎంగిలి పూల బతుకమ్మ', 'Engili Pula', 'sesame with rice flour'], ['అటుకుల బతుకమ్మ', 'Atukula', 'flattened rice with jaggery and lentils'], ['ముద్దపప్పు బతుకమ్మ', 'Muddapappu', 'soft dal, with milk and jaggery'],
  ['నానబియ్యం బతుకమ్మ', 'Nanabiyyam', 'soaked rice, with milk and jaggery'], ['అట్ల బతుకమ్మ', 'Atla', 'atlu, thin pancakes'], ['అలిగిన బతుకమ్మ', 'Aligina', ''],
  ['వేపకాయల బతుకమ్మ', 'Vepakayala', 'bites of rice flour fried in the shape of neem fruit'], ['వెన్నముద్దల బతుకమ్మ', 'Vennamuddala', 'sesame, butter and jaggery'], ['సద్దుల బతుకమ్మ', 'Saddula', 'saddulu, rice mixed five ways'],
]
const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth']
const evenings: Occasion[] = EVENINGS.map(([te, en, food], i) => ({
  id: `bathukamma${i + 1}`, te, en: `${en} Bathukamma`, rank: i === 8 ? 1 : 2, kind: 'folk',
  // It opens on Mahalaya Amavasya and closes on Durgashtami. Now and then the moon makes that a day longer, and then an evening goes without a name.
  rule: (_y, _p, get) => get('petramasa').flatMap((a, k) => { const z = get('durgashtami')[k], day = i === 8 ? z : plus(a, i); return z && (i === 8 || day < z) ? [{ day, why: i === 8 ? 'It is the evening of Durgashtami, the last of the nine.' : i ? `It is the ${NTH[i]} evening, counting from Mahalaya Amavasya.` : 'It opens on the evening of Mahalaya Amavasya.' }] : [] }),
  about: i === 0 ? `Bathukamma opens: nine evenings of flowers across Telangana. Women stack wild flowers into a small tower, then sing and clap as they go round it. The offering is ${food}.`
    : i === 5 ? 'The sixth evening of Bathukamma. The goddess is said to be sulking, so nothing is offered to her.'
    : i === 8 ? `The last and largest evening of Bathukamma. Tall stacks of tangedu, gunugu and marigold are carried to the lake and floated away. The offering is ${food}.` : `The ${NTH[i]} evening of Bathukamma. The offering is ${food}.`,
}))

/** The four days of the jatara at Medaram, from a Wednesday to a Saturday, in the week of Magha pournami. */
const medaram = (even: boolean): Rule => (y, _p, get) => ((y % 2 === 0) !== even ? [] : get('maghapournami').flatMap(full => {
  let d = full; while (weekday(d) !== 3) d = plus(d, -1)
  const said = y === 2026 || y === 2027 ? 'The priests of the jatara announced these dates.' : 'Worked out from Magha pournami. The priests of the jatara announce the dates.'
  return ['Saralamma is brought from Kannepalli to her platform, the gadde.', 'Sammakka is brought down from her hill, Chilakalagutta.', 'Both are on their platforms, and the crowds make their offerings.', 'The two go back to the forest.'].map((does, i) => ({ day: plus(d, i), does, why: said }))
}))

export const OCCASIONS: Occasion[] = [
  // Pushyam and the turn of the Sun
  { id: 'bhogi', te: 'భోగి', en: 'Bhogi', rank: 1, kind: 'feast', rule: { from: 'sankranti', plus: -1 }, about: 'The eve of Sankranti. Before dawn, families burn worn-out things in a bonfire, the bhogi mantalu, and in the evening small children are showered with regi pallu, coins and flowers.' },
  { id: 'sankranti', te: 'మకర సంక్రాంతి', en: 'Makara Sankranti', rank: 1, kind: 'sun', rule: (y, p) => { const s = rasis(startOf(`${y}-01-10`), startOf(`${y}-01-20`)).find(x => x.n === 9)!, d = dayAt(s.from), [r, e] = sun(d, p); const late = s.from > r + (e - r) / 2; return [{ day: late ? plus(d, 1) : d, why: `The Sun enters Makaram at ${when(s.from)}. ${late ? 'That is after midday, so Telugu panchangams keep the festival on the next day.' : 'That is before midday, so the festival is the same day.'}` }] }, about: 'Pedda Panduga, the big festival, when the harvest comes home. Courtyards fill with muggulu and gobbemmalu, Haridasus and Gangireddulu go from door to door, and families remember their elders.', note: { '2026': 'Calendars that go by the moment the Sun changes rasi mark 14 January. Both states keep 15 January.' } },
  { id: 'kanuma', te: 'కనుమ', en: 'Kanuma', rank: 1, kind: 'feast', rule: { from: 'sankranti', plus: 1 }, about: 'A day of thanks to cattle, who are bathed, decorated and worshipped for their share in the harvest. In Konaseema, tall frames of bamboo and cloth, the prabhalu, are carried through the fields to Jagganna Thota.' },
  { id: 'mukkanuma', te: 'ముక్కనుమ', en: 'Mukkanuma', rank: 2, kind: 'feast', rule: { from: 'sankranti', plus: 2 }, about: 'The fourth day of the festival. Newly married women begin the Savitri Gauri vratam, with nine days of small clay figures.' },
  { id: 'chollangi', te: 'చొల్లంగి అమావాస్య', en: 'Chollangi Amavasya', rank: 2, kind: 'moon', rule: { m: 9, t: NEW }, about: 'Pushya amavasya. People bathe where the Godavari meets the sea at Chollangi, near Kakinada. In the north it is Mauni Amavasya.' },
  { id: 'nagoba', te: 'నాగోబా జాతర', en: 'Nagoba jatara', rank: 2, kind: 'folk', rule: { m: 9, t: NEW, at: 'midnight' }, about: 'The Mesram clan of the Raj Gonds open the festival of their serpent god at Keslapur, in Adilabad district, at midnight on the new moon of Pushyam, with water carried from the Godavari. New daughters-in-law are presented to him. It lasts five days.' },
  // Magham
  { id: 'medaram', te: 'మేడారం సమ్మక్క సారలమ్మ జాతర', en: 'Medaram jatara', rank: 1, kind: 'folk', rule: medaram(true), about: 'Every second year millions walk into the forest at Medaram, in Mulugu district, for Sammakka and Saralamma. As the Koyas tell it, mother and daughter stood up to the Kakatiya army when tribute was asked in a year of drought. They have no images. The offering is jaggery, and here it is called bangaram, gold.' },
  { id: 'medaramchinna', te: 'మేడారం చిన్న జాతర', en: 'Medaram small jatara', rank: 2, kind: 'folk', rule: medaram(false), about: 'In the years between, a smaller jatara for Sammakka and Saralamma is held at Medaram, in the forest of Mulugu district.' },
  { id: 'sripanchami', te: 'శ్రీ పంచమి', en: 'Sri Panchami', rank: 1, kind: 'feast', rule: { m: 10, t: S(5), at: 'morning' }, about: 'Saraswati’s day, also called Vasanta Panchami. Children write their first letters, and thousands come to Basara in Telangana for aksharabhyasam.' },
  { id: 'rathasaptami', te: 'రథ సప్తమి', en: 'Ratha Saptami', rank: 1, kind: 'feast', rule: { m: 10, t: S(7), at: 'dawn' }, about: 'The birthday of the Sun, who turns his chariot north. People bathe at dawn with seven jilledu leaves on the head and shoulders. Arasavalli and Tirumala hold great processions.' },
  { id: 'bhishmashtami', te: 'భీష్మాష్టమి', en: 'Bhishmashtami', rank: 2, kind: 'vow', rule: { m: 10, t: S(8), at: 'midday' }, about: 'The day Bhishma chose to leave his body, having waited for the Sun to turn north. Water is offered to him, even by those whose own fathers are living.' },
  { id: 'bhishmaekadasi', te: 'భీష్మ ఏకాదశి', en: 'Bhishma Ekadasi', rank: 2, kind: 'vow', rule: { m: 10, t: S(11), at: 'fast' }, about: 'The day linked with the Vishnu Sahasranamam, which Bhishma taught to Yudhishthira. The wedding of Lakshmi Narasimha is held at Antarvedi around this time.' },
  { id: 'maghapournami', te: 'మాఘ పౌర్ణమి', en: 'Magha Pournami', rank: 2, kind: 'moon', rule: { m: 10, t: FULL }, about: 'The close of a month of dawn baths in rivers and the sea.' },
  { id: 'sivaratri', te: 'మహా శివరాత్రి', en: 'Maha Sivaratri', rank: 1, kind: 'feast', rule: { m: 10, t: B(14), at: 'midnight' }, about: 'The great night of Siva: a day’s fast and a night awake, with worship in each of its four watches. Srisailam, Srikalahasti, Vemulawada and Keesaragutta are full until morning.' },
  // Phalgunam
  { id: 'holi', te: 'హోలీ', en: 'Holi', rank: 1, kind: 'feast', rule: { m: 11, t: FULL }, about: 'Kamuni Punnami in Telangana, when an effigy of Kama is burned, and colours are thrown the morning after.', note: { '2027': 'Andhra Pradesh’s holiday is 22 March, and Telangana’s is 23 March.' } },
  { id: 'kottaamavasya', te: 'కొత్త అమావాస్య', en: 'Kotta Amavasya', rank: 2, kind: 'moon', rule: { m: 11, t: NEW, at: 'afternoon' }, about: 'The last new moon of the Telugu year. The new year begins as soon as it passes.' },
  // Chaitram
  { id: 'ugadi', te: 'ఉగాది', en: 'Ugadi', rank: 1, kind: 'feast', rule: { m: 0, t: S(1), of: 'first' }, about: 'The Telugu New Year. The day begins with an oil bath and Ugadi pachadi, whose six tastes stand for all that the year will bring, and in the evening the new panchangam is read aloud.' },
  { id: 'ramanavami', te: 'శ్రీరామ నవమి', en: 'Sri Rama Navami', rank: 1, kind: 'feast', rule: { m: 0, t: S(9) }, about: 'Rama’s birth and, in Telugu country, his wedding to Sita. The kalyanam at Bhadrachalam is watched across both states, and panakam and vadapappu are shared.', note: { '2026': 'Navami is present at midday on 26 March, so some keep that day. Both states keep 27 March.' } },
  { id: 'kamada', te: 'కామద ఏకాదశి', en: 'Kamada Ekadasi', rank: 3, kind: 'vow', rule: { m: 0, t: S(11), at: 'fast' }, about: 'The first ekadasi of the Telugu year.' },
  { id: 'hanumanvijaya', te: 'హనుమాన్ విజయోత్సవం', en: 'Hanuman Vijayotsavam', rank: 2, kind: 'birth', rule: { m: 0, t: FULL }, about: 'Chaitra pournami. Hyderabad holds its great Hanuman procession on this day. Andhra keeps his birth forty-one days later, on Vaisakha bahula dasami.' },
  // Vaisakham
  { id: 'akshaya', te: 'అక్షయ తృతీయ', en: 'Akshaya Tritiya', rank: 1, kind: 'feast', rule: { m: 1, t: S(3), of: 'last' }, about: 'Whatever is begun or given on this day is said never to run out. At Simhachalam it is Chandanotsavam, the one day in the year the god is seen without his covering of sandal paste.', note: { '2026': 'Tadiya is present at midday on 19 April, and many calendars mark that day. Simhachalam held Chandanotsavam on 20 April.' } },
  { id: 'sankara', te: 'శంకర జయంతి', en: 'Sankara Jayanti', rank: 2, kind: 'birth', rule: { m: 1, t: S(5) }, about: 'The birthday of Adi Sankara, who taught that the self and the absolute are one.', note: { '2027': 'Andhra Pradesh’s holiday list has 11 May.' } },
  { id: 'annavaram', te: 'అన్నవరం సత్యదేవుని కల్యాణం', en: 'Annavaram Kalyanam', rank: 2, kind: 'feast', rule: { m: 1, t: S(11) }, about: 'The wedding of Satyanarayana Swamy at Annavaram, on Vaisakha suddha ekadasi.' },
  { id: 'narasimha', te: 'నృసింహ జయంతి', en: 'Narasimha Jayanti', rank: 2, kind: 'birth', rule: { m: 1, t: S(14), at: 'dusk' }, about: 'Vishnu came as Narasimha at dusk, neither day nor night. Kept at Yadagirigutta, Ahobilam, Dharmapuri and Simhachalam.' },
  { id: 'buddha', te: 'బుద్ధ పౌర్ణమి', en: 'Buddha Pournami', rank: 2, kind: 'birth', rule: { m: 1, t: FULL }, about: 'The Buddha’s birth, awakening and passing. Also the birthday of Annamacharya, who wrote thousands of songs to Venkateswara. Amaravati and Nagarjunakonda were great Buddhist centres of Andhra.' },
  { id: 'hanuman', te: 'హనుమజ్జయంతి', en: 'Hanuman Jayanti', rank: 1, kind: 'birth', rule: { m: 1, t: B(10) }, about: 'Hanuman’s birthday in the Telugu tradition, at the end of a forty-one day diksha that begins on Chaitra pournami. Kondagattu in Telangana is the great centre.', note: { '2027': 'Andhra Pradesh’s holiday list has 30 May, when dasami is present at midday.' } },
  // Jyeshtam and Ashadham
  { id: 'eruvaka', te: 'ఏరువాక పౌర్ణమి', en: 'Eruvaka Pournami', rank: 1, kind: 'folk', rule: { m: 2, t: FULL }, about: 'The farmers’ festival. As the rains arrive, ploughs and bullocks are worshipped and the first furrow is cut.' },
  { id: 'rathayatra', te: 'జగన్నాథ రథయాత్ర', en: 'Ratha Yatra', rank: 2, kind: 'feast', rule: { m: 3, t: S(2) }, about: 'Jagannath of Puri rides out in his chariot. Srikakulam, Visakhapatnam and Hyderabad hold processions of their own.' },
  { id: 'bonalu', te: 'బోనాలు', en: 'Bonalu', rank: 1, kind: 'folk', rule: (y, p) => daysOf(3, y, p).filter(d => weekday(d) === 0).map(day => ({ day, why: 'Bonalu is kept on the Sundays of Ashadham. It opens at Golconda, then moves to Ujjaini Mahankali in Secunderabad and Lal Darwaza in the old city. Each temple announces its own day.' })), about: 'Telangana’s festival for the goddess in her many village forms. Women carry bonam, rice cooked with milk and jaggery in a decorated pot, on their heads to her temple, with Potharajus dancing ahead.' },
  { id: 'toliekadasi', te: 'తొలి ఏకాదశి', en: 'Toli Ekadasi', rank: 1, kind: 'vow', rule: { m: 3, t: S(11), at: 'fast' }, about: 'The first of the festival season. Vishnu goes to sleep for four months, the Chaturmasyam, and pelala pindi, popped sorghum with jaggery, is made.' },
  { id: 'gurupournami', te: 'గురు పౌర్ణమి', en: 'Guru Pournami', rank: 1, kind: 'feast', rule: { m: 3, t: FULL }, about: 'Vyasa’s birthday, and a day to honour one’s teachers.' },
  { id: 'chukkala', te: 'చుక్కల అమావాస్య', en: 'Chukkala Amavasya', rank: 2, kind: 'moon', rule: { m: 3, t: NEW }, about: 'Ashadha amavasya, when lamps are lit and worshipped, and some new brides keep a vow to Gauri.' },
  // Sravanam
  { id: 'mangalagauri', te: 'మంగళ గౌరీ వ్రతం', en: 'Mangala Gauri Vratam', rank: 2, kind: 'vow', rule: (y, p) => daysOf(4, y, p).filter(d => weekday(d) === 2), about: 'Kept by newly married women on every Tuesday of Sravanam, for five years.' },
  { id: 'nagapanchami', te: 'నాగ పంచమి', en: 'Naga Panchami', rank: 2, kind: 'feast', rule: { m: 4, t: S(5) }, about: 'Milk is offered at snake mounds. In coastal Andhra the greater day for this is Nagula Chavithi, after Deepavali.' },
  { id: 'varalakshmi', te: 'వరలక్ష్మీ వ్రతం', en: 'Varalakshmi Vratam', rank: 1, kind: 'vow', rule: (_y, _p, get) => get('sravanapournami').map(f => { let d = plus(f, -1); while (weekday(d) !== 5) d = plus(d, -1); return { day: d, why: `It is the Friday before Sravana pournami, which is on ${dated(startOf(f) + 6 * 36e5)}.` } }), about: 'Married women worship Lakshmi in a decorated kalasam for the wellbeing of the home, and share vayanam with one another.', note: { '2026': 'Pournami itself is a Friday this year, 28 August, and some calendars mark that day. Both states keep 21 August.' } },
  { id: 'sravanapournami', te: 'రాఖీ పౌర్ణమి', en: 'Rakhi and Jandhyala Pournami', rank: 1, kind: 'feast', rule: { m: 4, t: FULL }, about: 'Sisters tie rakhi. It is also Jandhyala Pournami, when the sacred thread is changed, and the birthday of Hayagriva, the god of learning.', note: { '2026': 'Drik Panchang puts the changing of the thread on 27 August, the day pournami begins.', '2027': 'The Sun changes rasi on this pournami. Drik Panchang puts the changing of the thread on 6 August instead.' } },
  { id: 'krishna', te: 'శ్రీకృష్ణాష్టమి', en: 'Sri Krishnashtami', rank: 1, kind: 'birth', rule: { m: 4, t: B(8), at: 'midnight' }, about: 'Krishna was born at midnight. Small footprints are drawn in rice flour from the door inwards, and utti kottadam, breaking the hanging pot, follows.', note: { '2027': 'Three dates are in use. Ashtami is there at midnight on 24 August, Andhra Pradesh’s holiday. Drik Panchang gives 25 August, and Telangana’s holiday is 26 August.' } },
  { id: 'polala', te: 'పోలాల అమావాస్య', en: 'Polala Amavasya', rank: 2, kind: 'moon', rule: { m: 4, t: NEW }, about: 'Mothers worship Poleramma, with a kanda plant as her form, for their children’s health. Farmers rest and honour their bullocks.' },
  // Bhadrapadam
  { id: 'vinayaka', te: 'వినాయక చవితి', en: 'Vinayaka Chavithi', rank: 1, kind: 'feast', rule: { m: 5, t: S(4), at: 'midday' }, about: 'Ganesha’s day. A clay image is worshipped with twenty-one kinds of leaves, and undrallu and kudumulu are offered. His story is heard before looking at the Moon.' },
  { id: 'rishi', te: 'ఋషి పంచమి', en: 'Rishi Panchami', rank: 2, kind: 'vow', rule: { m: 5, t: S(5), at: 'midday' }, about: 'A fast in honour of the seven sages.' },
  { id: 'vamana', te: 'వామన జయంతి', en: 'Vamana Jayanti', rank: 2, kind: 'birth', rule: { m: 5, t: S(12) }, about: 'Vishnu’s birth as Vamana, who asked Bali for three steps of land.' },
  { id: 'ananta', te: 'అనంత పద్మనాభ వ్రతం', en: 'Ananta Padmanabha Vratam', rank: 1, kind: 'vow', rule: { m: 5, t: S(14) }, about: 'The vratam of Vishnu on the endless serpent, with a thread of fourteen knots. In Hyderabad it is the day of the great Ganesh immersion, the nimajjanam.' },
  { id: 'mahalaya', te: 'మహాలయ పక్షం', en: 'Mahalaya Paksham begins', rank: 2, kind: 'moon', rule: { m: 5, t: B(1) }, about: 'A fortnight for one’s ancestors, each remembered on the tithi of their passing.' },
  { id: 'undralla', te: 'ఉండ్రాళ్ళ తద్ది', en: 'Undralla Taddi', rank: 2, kind: 'vow', rule: { m: 5, t: B(3), of: 'last' }, about: 'Girls and women worship Gauri and share undrallu, steamed balls of rice.' },
  { id: 'petramasa', te: 'మహాలయ అమావాస్య', en: 'Mahalaya Amavasya', rank: 1, kind: 'moon', rule: { m: 5, t: NEW, at: 'afternoon' }, about: 'Petramasa in Telangana: the day to remember every ancestor.' },
  ...evenings,
  // Aswayujam
  { id: 'navaratri', te: 'దేవీ నవరాత్రులు', en: 'Devi Navaratri begins', rank: 1, kind: 'feast', rule: { m: 6, t: S(1), of: 'first' }, about: 'Nine nights of the goddess. Kanaka Durga of Vijayawada is dressed in a different form each day.' },
  { id: 'moola', te: 'మూలా నక్షత్రం, సరస్వతీ పూజ', en: 'Moola Nakshatram', rank: 2, kind: 'feast', rule: (y, p) => daysOf(6, y, p).slice(0, 10).filter(d => { const [r] = sun(d, p); return stars(r, r + 1000)[0].n === 18 }).slice(0, 1).map(day => { const s = stars(sun(day, p)[0], sun(day, p)[0] + 1000)[0]; return { day, why: `The Moon is in Moola from ${when(s.from)} to ${when(s.to)}.` } }), about: 'Saraswati’s birth star, during Navaratri. Kanaka Durga is dressed as Saraswati, and books are placed before her.' },
  { id: 'durgashtami', te: 'దుర్గాష్టమి', en: 'Durgashtami', rank: 1, kind: 'feast', rule: { m: 6, t: S(8), at: 'midnight', of: 'first' }, about: 'The eighth night of the goddess, and in Telangana the evening Bathukamma comes to its close.', note: { '2026': 'Ashtami is there at sunrise on 19 October, so some calendars mark that day. Both states keep 18 October.' } },
  { id: 'mahanavami', te: 'మహర్నవమి', en: 'Maharnavami', rank: 1, kind: 'feast', rule: { from: 'dasara', plus: -1 }, about: 'The ninth night. Tools, vehicles, instruments and books are worshipped in Ayudha Puja.' },
  { id: 'dasara', te: 'విజయ దశమి', en: 'Vijaya Dasami', rank: 1, kind: 'feast', rule: { m: 6, t: S(10), at: 'afternoon', of: 'first' }, about: 'Dasara. Rama’s victory over Ravana, and Durga’s over Mahishasura. People bow to the jammi tree, exchange its leaves as gold, and look out for the palapitta, the Indian roller.' },
  { id: 'sirimanu', te: 'పైడితల్లి సిరిమానోత్సవం', en: 'Sirimanotsavam', rank: 2, kind: 'folk', rule: (_y, _p, get) => get('dasara').map(f => { let d = plus(f, 1); while (weekday(d) !== 2) d = plus(d, 1); return { day: d, why: 'It is the first Tuesday after Vijaya Dasami.' } }), about: 'Vizianagaram’s festival of the goddess Pydithalli. Her priest is carried through the streets high on the tip of a long tree trunk, the sirimanu.' },
  { id: 'kojagari', te: 'కోజాగరీ పౌర్ణమి', en: 'Kojagari Pournami', rank: 2, kind: 'moon', rule: { m: 6, t: FULL, at: 'midnight' }, about: 'Lakshmi asks who is awake, ko jagarti. Also the birthday of Valmiki.' },
  { id: 'atlataddi', te: 'అట్ల తద్ది', en: 'Atla Taddi', rank: 1, kind: 'vow', rule: { m: 6, t: B(3), of: 'last' }, about: 'Women fast until moonrise and offer atlu, small dosas, to Gauri. Girls wake before dawn to eat, play and swing.' },
  { id: 'dhanteras', te: 'ధన త్రయోదశి', en: 'Dhana Trayodasi', rank: 2, kind: 'feast', rule: { m: 6, t: B(13), at: 'dusk' }, about: 'Dhanvantari, physician of the gods, rose from the ocean of milk. Lakshmi is worshipped, and gold or metal is bought.' },
  { id: 'naraka', te: 'నరక చతుర్దశి', en: 'Naraka Chaturdasi', rank: 1, kind: 'feast', rule: { m: 6, t: B(14), at: 'dawn' }, about: 'Krishna and Satyabhama end the demon Naraka. People take an oil bath before sunrise.' },
  { id: 'deepavali', te: 'దీపావళి', en: 'Deepavali', rank: 1, kind: 'feast', rule: { m: 6, t: NEW, at: 'dusk' }, about: 'Rows of lamps on the darkest night of the month, with worship of Lakshmi at dusk.' },
  // Karthikam
  { id: 'karthikam', te: 'కార్తీక మాసం ప్రారంభం', en: 'Karthika Masam begins', rank: 2, kind: 'moon', rule: { m: 7, t: S(1) }, about: 'Siva and Vishnu’s month: dawn baths, a lamp every evening, and meals under the usiri tree, the vana bhojanalu.' },
  { id: 'bhagini', te: 'భగినీ హస్త భోజనం', en: 'Bhagini Hasta Bhojanam', rank: 2, kind: 'feast', rule: { m: 7, t: S(2), at: 'afternoon' }, about: 'Brothers eat a meal cooked by their sister, as Yama did at Yamuna’s house.' },
  { id: 'nagula', te: 'నాగుల చవితి', en: 'Nagula Chavithi', rank: 1, kind: 'feast', rule: { m: 7, t: S(4), of: 'last' }, about: 'Milk is poured into snake mounds, and chimmili and chalimidi are offered, for the health of children.' },
  { id: 'somavaram', te: 'కార్తీక సోమవారం', en: 'Karthika Somavaram', rank: 2, kind: 'vow', rule: (y, p) => daysOf(7, y, p).filter(d => weekday(d) === 1), about: 'A Monday of Karthikam. A fast until the stars appear, then a lamp in Siva’s temple.' },
  { id: 'utthana', te: 'ఉత్థాన ఏకాదశి', en: 'Utthana Ekadasi', rank: 2, kind: 'vow', rule: { m: 7, t: S(11), at: 'fast' }, about: 'Vishnu wakes after four months. The fast that began on Toli Ekadasi ends.' },
  { id: 'chiluku', te: 'క్షీరాబ్ది ద్వాదశి', en: 'Ksheerabdi Dwadasi', rank: 1, kind: 'vow', rule: { m: 7, t: S(12) }, about: 'Chiluku Dwadasi, for the churning of the ocean of milk. In the evening tulasi is married to an usiri branch, with lamps all around.' },
  { id: 'karthikapournami', te: 'కార్తీక పౌర్ణమి', en: 'Karthika Pournami', rank: 1, kind: 'feast', rule: { m: 7, t: FULL }, about: 'Three hundred and sixty-five wicks are lit, one for each day of the year, and lamps on banana stems are floated on rivers. Jwala toranam, an arch of fire, is lit at Siva’s temples.', note: { '2027': 'Telangana’s holiday is 14 November. Andhra Pradesh’s is 13 November, the evening when pournami is there at lamp-lighting.' } },
  { id: 'poli', te: 'పోలి పాడ్యమి', en: 'Poli Padyami', rank: 2, kind: 'moon', rule: { m: 8, t: S(1) }, about: 'The morning after Karthikam ends. Thirty wicks are floated on the water for Poli, the youngest daughter-in-law of a washerman’s house, whose plain devotion took her to heaven.' },
  // Margasiram
  { id: 'subrahmanya', te: 'సుబ్రహ్మణ్య షష్ఠి', en: 'Subrahmanya Shashti', rank: 1, kind: 'feast', rule: { m: 8, t: S(6), of: 'last' }, about: 'The day of Subrahmanya, also called Subba Rayudu Shashti, with fairs at Mopidevi, Biccavolu and Skandagiri.' },
  { id: 'gita', te: 'గీతా జయంతి', en: 'Gita Jayanti', rank: 2, kind: 'birth', rule: { m: 8, t: S(11), at: 'fast' }, about: 'The day Krishna spoke the Bhagavad Gita to Arjuna. Also Mokshada Ekadasi.' },
  { id: 'hanumad', te: 'హనుమద్వ్రతం', en: 'Hanumad Vratam', rank: 2, kind: 'vow', rule: { m: 8, t: S(13) }, about: 'A vow to Hanuman, kept with a thread of thirteen knots.' },
  { id: 'datta', te: 'దత్త జయంతి', en: 'Datta Jayanti', rank: 2, kind: 'birth', rule: { m: 8, t: FULL, at: 'dusk' }, about: 'The birthday of Dattatreya. Pithapuram, birthplace of Sripada Srivallabha, is the Telugu centre.' },
  { id: 'dhanurmasam', te: 'ధనుర్మాసం ప్రారంభం', en: 'Dhanurmasam begins', rank: 2, kind: 'sun', rule: y => { const s = rasis(startOf(`${y}-12-12`), startOf(`${y}-12-20`)).find(x => x.n === 8)!; return [{ day: dayAt(s.from), why: `The Sun enters Dhanussu at ${when(s.from)}.` }] }, about: 'The Sun is in Dhanussu for the month before Sankranti. Tiruppavai is sung before dawn, and muggulu are drawn every morning.' },
  { id: 'mukkoti', te: 'ముక్కోటి ఏకాదశి', en: 'Vaikuntha Ekadasi', rank: 1, kind: 'vow', rule: (y, p) => everySpan(y, [S(11)]).filter(s => { const r = sun(fastFor(s, p), p)[0]; return rasis(r, r + 1000)[0].n === 8 }).map(s => { const f = fast(s, p); return { ...f, why: `The bright ekadasi that comes while the Sun is in Dhanussu. ${f.why}` } }), about: 'The northern door of heaven stands open. At Tirumala and Srirangam people pass through the Vaikuntha Dwaram before dawn.', also: { '2027': [{ day: '2027-12-09', why: 'Andhra Pradesh’s holiday list has it on this day. The Sun doesn’t enter Dhanussu until 16 December, though, and by the rule that this ekadasi must fall in Dhanurmasam it comes on 8 January 2028 instead.' }] } },
  // Every month
  { id: 'ekadasi', te: 'ఏకాదశి', en: 'Ekadasi', rank: 3, kind: 'vow', rule: (y, p) => everySpan(y, [S(11), B(11)]).map(s => fast(s, p)), about: 'The eleventh tithi of each fortnight is Vishnu’s, and a day to fast.' },
  { id: 'sankatahara', te: 'సంకటహర చవితి', en: 'Sankatahara Chavithi', rank: 3, kind: 'vow', rule: each([B(4)], 'moonrise'), about: 'A fast for Ganesha, broken after seeing the Moon rise.' },
  { id: 'pradosham', te: 'ప్రదోషం', en: 'Pradosham', rank: 3, kind: 'vow', rule: each([S(13), B(13)], 'dusk'), about: 'The hours around sunset on trayodasi belong to Siva.' },
  { id: 'masasivaratri', te: 'మాస శివరాత్రి', en: 'Masa Sivaratri', rank: 3, kind: 'vow', rule: each([B(14)], 'midnight'), about: 'The night of Siva that comes every month.' },
  { id: 'pournami', te: 'పౌర్ణమి', en: 'Pournami', rank: 3, kind: 'moon', rule: each([FULL], 'sunrise'), about: 'Full moon. Many homes keep the Satyanarayana vratam.' },
  { id: 'amavasya', te: 'అమావాస్య', en: 'Amavasya', rank: 3, kind: 'moon', rule: each([NEW], 'sunrise'), about: 'New moon, when the Moon passes the Sun. A day for one’s ancestors.' },
  // Once in twelve years, and eclipses
  { id: 'pushkaralu', te: 'గోదావరి పుష్కరాలు', en: 'Godavari Pushkaralu', rank: 1, kind: 'feast', rule: y => (y === 2027 ? [{ day: '2027-06-26', why: 'Jupiter enters Simham, the rasi that belongs to the Godavari. Each of twelve rivers has its turn as Jupiter goes round the sky in twelve years. Both states have announced 26 June to 7 July 2027.' }] : []), about: 'Twelve days of bathing in the Godavari, once in twelve years. It was last held in 2015.' },
  { id: 'chandragrahanam', te: 'చంద్ర గ్రహణం', en: 'Lunar eclipse', rank: 2, kind: 'moon', rule: (y, p) => moonEclipses(y, p), about: 'The Earth’s shadow falls on the full Moon.' },
  { id: 'suryagrahanam', te: 'సూర్య గ్రహణం', en: 'Solar eclipse', rank: 2, kind: 'moon', rule: (y, p) => sunEclipses(y, p), about: 'The new Moon passes in front of the Sun. Never look at it without a proper solar filter.' },
  // The two states and the country
  { id: 'republic', te: 'గణతంత్ర దినోత్సవం', en: 'Republic Day', rank: 2, kind: 'civil', rule: { date: '01-26' }, about: 'The Constitution of India came into force in 1950.' },
  { id: 'telangana', te: 'తెలంగాణ ఆవిర్భావ దినోత్సవం', en: 'Telangana Formation Day', rank: 2, kind: 'civil', rule: { date: '06-02' }, about: 'Telangana became a state on this day in 2014.' },
  { id: 'independence', te: 'స్వాతంత్ర్య దినోత్సవం', en: 'Independence Day', rank: 2, kind: 'civil', rule: { date: '08-15' }, about: 'India became independent in 1947. The flag was designed by Pingali Venkayya, from near Machilipatnam.' },
  { id: 'telugu', te: 'తెలుగు భాషా దినోత్సవం', en: 'Telugu Language Day', rank: 2, kind: 'civil', rule: { date: '08-29' }, about: 'The birthday of Gidugu Venkata Ramamurthy, who argued that Telugu should be written as it is spoken.' },
  { id: 'telanganabhasha', te: 'తెలంగాణ భాషా దినోత్సవం', en: 'Telangana Language Day', rank: 2, kind: 'civil', rule: { date: '09-09' }, about: 'The birthday of the poet Kaloji Narayana Rao, who wrote in the Telugu that Telangana speaks.' },
  { id: 'gandhi', te: 'గాంధీ జయంతి', en: 'Gandhi Jayanti', rank: 2, kind: 'civil', rule: { date: '10-02' }, about: 'Mahatma Gandhi was born on this day in 1869.' },
  { id: 'andhra', te: 'ఆంధ్రప్రదేశ్ అవతరణ దినోత్సవం', en: 'Andhra Pradesh Formation Day', rank: 2, kind: 'civil', rule: { date: '11-01' }, about: 'Andhra Pradesh was formed on this day in 1956, the first state drawn around a language having come three years before.' },
]

/** `does` is what happens on this day, for festivals that run over several. */
export interface Found { day: string; what: Occasion; why?: string; does?: string }
const years = new Map<string, Found[]>()
/** Every occasion in a year of the English calendar, in order. */
export function occasions(year: number, p: Place): Found[] {
  const k = `${year}|${p.id}`, had = years.get(k)
  if (had) return had
  const [a, b] = yearSpan(year), done = new Map<string, Found[]>(), at = (id: string) => OCCASIONS.find(o => o.id === id)!
  const work = (o: Occasion): Found[] => {
    const ready = done.get(o.id)
    if (ready) return ready
    const r = o.rule
    let out: Found[]
    if (typeof r === 'function') out = r(year, p, id => work(at(id)).map(f => f.day)).map(x => (typeof x === 'string' ? { day: x, what: o } : { ...x, what: o }))
    else if ('date' in r) out = [{ day: `${year}-${r.date}`, what: o }]
    else if ('from' in r) out = work(at(r.from)).map(f => ({ day: plus(f.day, r.plus), what: o, why: `It is ${Math.abs(r.plus) === 1 ? 'the day' : `${Math.abs(r.plus)} days`} ${r.plus < 0 ? 'before' : 'after'} ${at(r.from).en}. ${f.why ?? ''}`.trim() }))
    else if ('enters' in r) out = rasis(a, b).filter(s => s.n === r.enters).map(s => ({ day: dayAt(s.from), what: o }))
    else out = spansOf(r.m, r.t, a, b, r.extra).map(s => (r.at === 'fast' ? { ...fast(s, p), what: o } : { day: dayFor(s, p, r.at ?? 'sunrise', r.of), what: o, why: because(s, r.at ?? 'sunrise') }))
    out.push(...(o.also?.[year] ?? []).map(x => ({ ...x, what: o })))
    done.set(o.id, out)
    return out
  }
  const all = OCCASIONS.flatMap(work).filter(f => f.day.startsWith(String(year))).sort((x, y) => x.day.localeCompare(y.day) || x.what.rank - y.what.rank)
  years.set(k, all)
  return all
}
export { kartes }
