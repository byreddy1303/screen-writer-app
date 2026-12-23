import { h } from '../../app/ui'
import { lively } from '../../app/flourish'
import { petalPath, ringPath } from '../../core/cloth'
import { box, dice, H, note, pick, press, row, strike, table, W } from './kit'

/**
 * A donor's label as it would have been cut at Amaravati: Prakrit in Brahmi
 * letters. Names may be typed in English or Telugu letters. The endings are
 * those on the stones themselves: -sa for a man, -ya for a woman.
 */
const at = (n: number) => String.fromCodePoint(0x11000 + n), KILL = at(0x46), DOT = at(1)
const CONS: [string, number, string][] = [['ksh', 0, 'kṣ'], ['chh', 0x19, 'ch'], ['kh', 0x14, 'kh'], ['gh', 0x16, 'gh'], ['ch', 0x18, 'c'], ['jh', 0x1b, 'jh'], ['th', 0x22, 't'], ['dh', 0x25, 'dh'], ['ph', 0x28, 'ph'], ['bh', 0x2a, 'bh'], ['sh', 0x30, 'ś'], ['gn', 0x1c, 'ñ'], ['jn', 0x1c, 'ñ'], ['ny', 0x1c, 'ñ'], ['k', 0x13, 'k'], ['c', 0x13, 'k'], ['q', 0x13, 'k'], ['g', 0x15, 'g'], ['j', 0x1a, 'j'], ['z', 0x1a, 'j'], ['t', 0x22, 't'], ['d', 0x24, 'd'], ['n', 0x26, 'n'], ['p', 0x27, 'p'], ['f', 0x28, 'ph'], ['b', 0x29, 'b'], ['m', 0x2b, 'm'], ['y', 0x2c, 'y'], ['r', 0x2d, 'r'], ['l', 0x2e, 'l'], ['v', 0x2f, 'v'], ['w', 0x2f, 'v'], ['s', 0x32, 's'], ['h', 0x33, 'h']]
const VOW: [string, number, number, string][] = [['aa', 0x06, 0x38, 'ā'], ['ee', 0x08, 0x3b, 'ī'], ['ii', 0x08, 0x3b, 'ī'], ['oo', 0x0a, 0x3d, 'ū'], ['uu', 0x0a, 0x3d, 'ū'], ['ai', 0x10, 0x43, 'ai'], ['au', 0x12, 0x45, 'au'], ['ou', 0x12, 0x45, 'au'], ['a', 0x05, 0, 'a'], ['i', 0x07, 0x3a, 'i'], ['u', 0x09, 0x3c, 'u'], ['e', 0x0f, 0x42, 'e'], ['o', 0x11, 0x44, 'o']]
const TE: Record<string, number> = Object.fromEntries([...'కఖగఘఙచఛజఝఞటఠడఢణతథదధనపఫబభమయరలవశషసహళ'].map((c, i) => [c, 0x13 + i])), TEV: Record<string, number> = { 'ా': 0x38, 'ి': 0x3a, 'ీ': 0x3b, 'ు': 0x3c, 'ూ': 0x3d, 'ృ': 0x3e, 'ె': 0x42, 'ే': 0x42, 'ై': 0x43, 'ొ': 0x44, 'ో': 0x44, 'ౌ': 0x45, 'ఱ': 0x2d }, TEI: Record<string, number> = { 'అ': 5, 'ఆ': 6, 'ఇ': 7, 'ఈ': 8, 'ఉ': 9, 'ఊ': 10, 'ఋ': 11, 'ఎ': 15, 'ఏ': 15, 'ఐ': 16, 'ఒ': 17, 'ఓ': 17, 'ఔ': 18 }
/** The letters of a name, one syllable to a piece, with how they are read. */
export function syllables(name: string): { b: string; r: string }[] {
  const out: { b: string; r: string }[] = [], read = new Map(CONS.map(c => [c[1], c[2]])), rv = new Map(VOW.map(v => [v[2], v[3]])); read.set(0x1d, 'ṭ').set(0x1e, 'ṭh').set(0x1f, 'ḍ').set(0x20, 'ḍh').set(0x21, 'ṇ').set(0x23, 'th').set(0x31, 'ṣ').set(0x34, 'ḷ').set(0x17, 'ṅ'); rv.set(0x3e, 'ṛ')
  if (/[ఀ-౿]/.test(name)) {
    let bare = false
    for (const c of name.replace(/\s+/g, '')) {
      const last = out.at(-1)
      if (TE[c]) { if (bare && last) { const same = last.b.endsWith(at(TE[c]) + KILL); last.b = same ? last.b.slice(0, -KILL.length) : last.b + at(TE[c]); last.r = same ? last.r : last.r + read.get(TE[c]); last.r += 'a' } else out.push({ b: at(TE[c]), r: read.get(TE[c]) + 'a' }); bare = false }
      else if (TEI[c]) out.push({ b: at(TEI[c]), r: VOW.find(v => v[1] === TEI[c])?.[3] ?? 'ṛ' })
      else if (TEV[c] && last) { last.b += at(TEV[c]); last.r = last.r.replace(/a$/, '') + (rv.get(TEV[c]) ?? '') }
      else if (c === '్' && last) { last.b += KILL; last.r = last.r.replace(/a$/, ''); bare = true }
      else if (c === 'ం' && last) { last.b += DOT; last.r += 'ṃ' }
    }
    if (bare && out.length) { const l = out.at(-1)!; l.b = l.b.slice(0, -KILL.length); l.r += 'a' }
    return out
  }
  // One of each: the masons did not write doubled letters.
  let s = name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').replace(/([bcdfghjklmnpqrstvwz])\1+/g, '$1').replace(/y$/, 'i').replace(/x/g, 'ks'), b = '', r = ''
  while (s) {
    const v = VOW.find(o => s.startsWith(o[0]))
    if (v) { out.push(b ? { b: b.slice(0, -KILL.length) + (v[2] ? at(v[2]) : ''), r: r + v[3] } : { b: at(v[1]), r: v[3] }); b = r = ''; s = s.slice(v[0].length); continue }
    const c = CONS.find(o => s.startsWith(o[0])); if (!c) { s = s.slice(1); continue }
    if ((c[0] === 'n' || c[0] === 'm') && s.length > 1 && !/^[aeiouymn]/.test(s.slice(1)) && !b && out.length) { out.at(-1)!.b += DOT; out.at(-1)!.r += 'ṃ' } else { b += (c[1] ? at(c[1]) : at(0x13) + KILL + at(0x31)) + KILL; r += c[2] }
    s = s.slice(c[0].length)
  }
  if (b) out.push({ b: b.slice(0, -KILL.length), r: r + 'a' })
  return out
}
const raw = (r: string, ...b: (number | string)[]) => ({ b: b.map(n => (typeof n === 'number' ? at(n) : n)).join(''), r })
const A = 0x38, I = 0x3a, U = 0x3c, O = 0x44
type Kin = 'none' | 'mother' | 'sisters' | 'children'; type Gift = 'slab' | 'pillar' | 'bar'
const KIN: Record<Exclude<Kin, 'none'>, { b: string; r: string }[]> = { mother: [raw('sa', 0x32), raw('mā', 0x2b, A), raw('tu', 0x22, U), raw('kā', 0x13)], sisters: [raw('sa', 0x32), raw('bha', 0x2a), raw('gi', 0x15, I), raw('ni', 0x26, I), raw('kā', 0x13)], children: [raw('sa', 0x32), raw('pu', 0x27, U), raw('ta', 0x22), raw('kā', 0x13)] }
const GIFT: Record<Gift, { b: string; r: string }[]> = { slab: [raw('pa', 0x27), raw('ṭo', 0x1d, O)], pillar: [raw('tha', 0x23), raw('bho', 0x2a, O)], bar: [raw('su', 0x32, U), raw('ci', 0x18, I)] }, GAVE = [raw('dā', 0x24, A), raw('naṃ', 0x26, DOT)]
/** The whole label, word by word. */
export function label(name: string, woman: boolean, kin: Kin, gift: Gift): { b: string; r: string }[][] {
  const n = syllables(name); if (!n.length) return []
  const last = { ...n[n.length - 1] }, end = woman ? raw('ya', 0x2c) : raw('sa', 0x32)
  if (woman && /a$/.test(last.r)) { last.b += at(A); last.r = last.r.replace(/a$/, 'ā') }
  const words = [[...n.slice(0, -1), last, end]]
  if (kin !== 'none') { const k = KIN[kin].map(o => ({ ...o })), l = k[k.length - 1]; if (woman) l.b += at(A); else l.r = 'ka'; words.push([...k, end]) }
  return [...words, GIFT[gift], GAVE]
}
const GIFTS: Record<Gift, string> = { slab: 'slab', pillar: 'pillar', bar: 'crossbar' }
let face: Promise<unknown> | null = null
const ready = () => (face ??= new FontFace('Old Brahmi', 'url(fonts/brahmi.woff2)').load().then(f => document.fonts.add(f)).catch(() => null))

export function brahmi(): HTMLElement {
  const t = table('A stone slab with a label cut into it', '#cfc4ae'), { x } = t
  let woman = false, kin: Kin = 'mother', gift: Gift = 'slab', cut = 0, sheet: { b: string; r: string }[][] = [], chips: { x: number; y: number; vx: number; vy: number }[] = []
  const specks = (() => { const r = dice(12); return Array.from({ length: 1500 }, () => [r() * W, r() * H, r()] as const) })()
  const carve = (d: string) => { const p = new Path2D(d); x.lineWidth = 1.5; x.save(); x.translate(0.9, 0.9); x.strokeStyle = 'rgb(255 255 250 / .7)'; x.stroke(p); x.restore(); x.strokeStyle = 'rgb(88 68 44 / .75)'; x.stroke(p) }
  function draw() {
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#e6dfcd'); g.addColorStop(0.5, '#d8cfba'); g.addColorStop(1, '#c6bba3'); x.fillStyle = g; x.fillRect(0, 0, W, H)
    for (const [a, b, s] of specks) { x.fillStyle = s > 0.5 ? 'rgb(255 255 250 / .32)' : 'rgb(110 90 60 / .13)'; x.fillRect(a, b, 1 + s, 1 + s) }
    /* Half a lotus above, as on the crossbars, and a border of beads. */
    x.save(); x.beginPath(); x.rect(0, 0, W, 158); x.clip(); carve(ringPath(W / 2, 0, 24, 98, 46, 11, 0, 0.5, 0)); carve(ringPath(W / 2, 0, 24, 98, 46, 11, Math.PI / 24, 0.5, 0)); carve(ringPath(W / 2, 0, 16, 46, 44, 13, 0, 0.5, 0)); for (const r of [148, 154, 96, 42]) carve(`M${W / 2 - r} 0a${r} ${r} 0 0 0 ${2 * r} 0`); x.restore()
    for (let i = 0; i < 28; i++) for (const y of [174, 424]) carve(`M${36 + i * 20.3 - 4} ${y}a4 4 0 1 0 8 0a4 4 0 1 0 -8 0`)
    for (const s of [0, 1]) for (let i = 0; i < 3; i++) carve(petalPath(s ? W - 48 - i * 34 : 48 + i * 34, 44 + i * 6, 34 - i * 5, 11, s ? 2.5 : 0.64, 0.5, 0.1))
    const size = 41; x.font = `${size}px "Old Brahmi"`; x.textAlign = 'left'; const all = sheet.flat(); let px = 0, ln = 0; const spots = all.map(s => { const w = x.measureText(s.b).width + 7; if (px + w > 500) { px = 0; ln++ } const p = [px, ln, w] as const; px += w; return p }), tall = Math.min(62, 210 / (ln + 1)), top = 300 - ((ln + 1) * tall) / 2 + tall * 0.72
    spots.forEach(([sx, sl], i) => { if (i >= cut) return; const X = 62 + sx, Y = top + sl * tall; x.fillStyle = 'rgb(255 255 250 / .85)'; x.fillText(all[i].b, X + 1.4, Y + 1.4); x.fillStyle = 'rgb(70 50 28 / .92)'; x.fillText(all[i].b, X, Y); x.fillStyle = 'rgb(120 92 60 / .55)'; x.fillText(all[i].b, X + 0.5, Y + 0.5) })
    for (const c of chips) { x.fillStyle = '#f7f2e6'; box(x, c.x, c.y, 3, 2.4, 0.6); x.fill() }
    return (i: number) => (spots[i] ? [62 + spots[i][0] + spots[i][2] / 2, top + spots[i][1] * tall - 10] : [0, 0]) as [number, number]
  }
  const read = () => { const who = name.value.trim(), kinSay = { none: '', mother: 'mother', sisters: 'sisters', children: 'children' }[kin]; t.say(sheet.length ? `${sheet.map(w => w.map(s => s.r).join('')).join(' ')}. “${gift === 'bar' ? 'A' : 'A'} ${GIFTS[gift]}, the gift of ${who}${kinSay ? `, together with ${woman ? 'her' : 'his'} ${kinSay}` : ''}.”` : 'Whose gift is it? Write a name.') }
  const make = (slowly: boolean) => {
    sheet = label(name.value, woman, kin, gift); const n = sheet.flat().length; chips = []
    void ready().then(() => {
      if (!slowly || !lively()) { cut = n; t.loop(() => false); draw(); read(); return }
      cut = 0; let clock = 0; t.say('The mason cuts from left to right, with no spaces between the words.')
      t.loop(dt => { clock += dt; const want = Math.min(n, Math.floor(clock / 0.2)); while (cut < want) { cut++; const [cx, cy] = draw()(cut - 1); for (let i = 0; i < 7; i++) chips.push({ x: cx, y: cy, vx: (Math.random() - 0.5) * 150, vy: -Math.random() * 130 }); strike({ f: 2100 + Math.random() * 700, len: 0.05, loud: 0.1, snap: 0.22, bend: 1.05, bright: 4200 }) } for (const c of chips) { c.vy += 620 * dt; c.x += c.vx * dt; c.y += c.vy * dt } chips = chips.filter(c => c.y < H + 10); draw(); if (cut === n && !chips.length) { read(); return false } return true })
    })
  }
  const name = h('input', { type: 'text', value: 'Kalyan', maxlength: 24, 'aria-label': 'The giver’s name, in English or Telugu letters', placeholder: 'A name', spellcheck: false, oninput: () => make(false), onkeydown: (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Enter') make(true) } }) as HTMLInputElement
  name.value = 'Kalyan'; make(false)
  return t.done(name, pick('Who gives?', [['m', 'A man'], ['f', 'A woman']], 'm', v => { woman = v === 'f'; make(false) }), pick('Together with', [['none', 'Nobody'], ['mother', 'Mother'], ['sisters', 'Sisters'], ['children', 'Children']], kin, v => { kin = v; make(false) }), pick('What is given?', [['slab', 'A slab'], ['pillar', 'A pillar'], ['bar', 'A crossbar']], gift, v => { gift = v; make(false) }), row(press('Cut it in stone', () => make(true), true)), note('The letters are the plain ones of Asoka’s time. The words are Prakrit, put together the way real labels are.'))
}
