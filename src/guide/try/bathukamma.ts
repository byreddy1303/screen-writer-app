import { petalPath, ringPath } from '../../core/cloth'
import { dice, H, hold, knob, note, press, row, strike, table, W, type Ctx } from './kit'
import { h } from '../../app/ui'

/**
 * A bathukamma, ring upon ring on a brass plate. Every ring has to be a
 * little smaller than the one below, and the leaves pressed inside are what
 * holds it up. At the end it goes on the water.
 */
interface Flower { te: string; en: string; c: string; mid: string; n: number; size: number }
const BED: Flower[] = [{ te: 'తంగేడు', en: 'Tangedu', c: '#f4c21b', mid: '#b98a12', n: 5, size: 15 }, { te: 'గునుగు', en: 'Gunugu, dyed', c: '#c9287a', mid: '#8f1a55', n: 14, size: 14 }, { te: 'బంతి', en: 'Marigold', c: '#ee7a1a', mid: '#b84f0c', n: 16, size: 15 }, { te: 'చామంతి', en: 'Chrysanthemum', c: '#fbf6e4', mid: '#e6b325', n: 15, size: 14 }, { te: 'కట్ల', en: 'Katla', c: '#4a62c8', mid: '#f0e6b0', n: 5, size: 13 }, { te: 'గుమ్మడి', en: 'Pumpkin', c: '#f0a01c', mid: '#8b9a2b', n: 5, size: 18 }, { te: 'తామర', en: 'Lotus', c: '#ef9db8', mid: '#e8c84a', n: 9, size: 18 }, { te: 'మందారం', en: 'Hibiscus', c: '#cf2026', mid: '#f4d24a', n: 5, size: 17 }]
const CX = 310, BASE = 344, RISE = 21
const bloom = (x: Ctx, f: Flower, px: number, py: number, s: number, squash: number, turn: number, shade: number) => { x.save(); x.translate(px, py); x.scale(1, squash); x.fillStyle = f.c; x.fill(new Path2D(ringPath(0, 0, f.n, s * 0.22, s * 0.86, (s * 2.1) / f.n + s * 0.13, turn, 0.62, 0.1))); if (f.n > 12) x.fill(new Path2D(ringPath(0, 0, f.n - 5, s * 0.1, s * 0.6, s * 0.2, turn + 0.2, 0.62, 0.1))); x.lineWidth = 0.6; x.strokeStyle = 'rgb(60 20 0 / .28)'; x.stroke(new Path2D(ringPath(0, 0, f.n, s * 0.22, s * 0.86, (s * 2.1) / f.n + s * 0.13, turn, 0.62, 0.1))); x.fillStyle = f.mid; x.beginPath(); x.arc(0, 0, s * 0.25, 0, 7); x.fill(); if (shade) { x.fillStyle = `rgb(40 10 20 / ${shade})`; x.beginPath(); x.arc(0, 0, s, 0, 7); x.fill() } x.restore() }
export function bathukamma(): HTMLElement {
  const t = table('A bathukamma being built', '#1d2b45'), { x } = t
  let rings: { f: Flower; r: number; born: number }[] = [], next = 118, lean = 0, tipped = 0, gauri = false, afloat = 0, clock = 0
  const stars = (() => { const r = dice(6); return Array.from({ length: 70 }, () => [r() * W, r() * 210, r()] as const) })()
  const under = () => (rings.length ? rings[rings.length - 1].r : 132)
  function pile(bob: number) {
    const roll = tipped ? hold(tipped) : 0
    x.save(); x.translate(CX, BASE + bob); x.rotate(lean + roll * roll * 0.07); x.translate(-CX, -(BASE))
    x.fillStyle = '#8a5f1c'; x.beginPath(); x.ellipse(CX, BASE + 8, 150, 31, 0, 0, 7); x.fill(); x.fillStyle = '#e2b34c'; x.beginPath(); x.ellipse(CX, BASE + 3, 150, 30, 0, 0, 7); x.fill(); x.fillStyle = '#c08f31'; x.beginPath(); x.ellipse(CX, BASE + 3, 138, 26, 0, 0, 7); x.fill()
    x.fillStyle = '#3f7a35'; for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; x.fill(new Path2D(petalPath(CX + Math.cos(a) * 122, BASE + 2 + Math.sin(a) * 23, 34, 11, Math.atan2(Math.sin(a) * 0.2, Math.cos(a)), 0.5, 0.1))) }
    rings.forEach((g, i) => {
      const y = BASE - 6 - i * RISE, k = hold((clock - g.born) * 3), drop = (1 - k) * -26, fall = roll * roll; x.save(); if (fall) { x.translate(CX + fall * (50 + i * 38), BASE - 4 + (y - BASE) * (1 - fall)); x.rotate(fall * (0.12 + i * 0.03)); x.translate(-CX, -y) } x.globalAlpha = k; x.fillStyle = '#35642c'; x.beginPath(); x.ellipse(CX, y + drop, g.r * 0.97, g.r * 0.2, 0, 0, 7); x.fill(); x.fillRect(CX - g.r * 0.97, y + drop, g.r * 1.94, RISE * 0.7); x.beginPath(); x.ellipse(CX, y + drop + RISE * 0.7, g.r * 0.97, g.r * 0.2, 0, 0, 7); x.fill()
      const n = Math.max(6, Math.round((6.283 * g.r) / (g.f.size * 1.72))), at = Array.from({ length: n }, (_, q) => ((q + (i % 2) * 0.5) / n) * 6.283).sort((a, b) => Math.sin(a) - Math.sin(b)); for (const a of at) { const front = Math.sin(a); bloom(x, g.f, CX + Math.cos(a) * g.r, y + drop + front * g.r * 0.2, g.f.size, 0.62 + 0.3 * Math.max(0, front), a * 3, front < 0 ? 0.3 : (1 - front) * 0.16) } x.globalAlpha = 1; x.restore()
    })
    if (gauri && rings.length) { const y = BASE - 6 - rings.length * RISE + 4; x.fillStyle = '#4b8a3e'; x.fill(new Path2D(petalPath(CX, y + 4, 60, 19, 0, 0.5, 0))); x.fill(new Path2D(petalPath(CX, y + 4, 60, 19, Math.PI, 0.5, 0))); x.fillStyle = '#eebb1d'; x.beginPath(); x.moveTo(CX - 17, y + 5); x.quadraticCurveTo(CX - 6, y - 14, CX, y - 32); x.quadraticCurveTo(CX + 6, y - 14, CX + 17, y + 5); x.fill(); x.fillStyle = '#c4201f'; x.beginPath(); x.arc(CX, y - 10, 3, 0, 7); x.fill() }
    x.restore()
  }
  function draw() {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1b2747'); g.addColorStop(0.6, '#5b3a62'); g.addColorStop(0.78, '#c46a4a'); g.addColorStop(1, '#3a2536'); x.fillStyle = g; x.fillRect(0, 0, W, H); for (const [a, b, s] of stars) { x.fillStyle = `rgb(255 250 230 / ${0.25 + s * 0.6})`; x.fillRect(a, b, 1.2 + s, 1.2 + s) }
    const water = hold(afloat); x.fillStyle = '#20314a'; x.fillRect(0, BASE + 20 - water * 8, W, H); if (water) { for (let i = 0; i < 46; i++) { const y = BASE + 18 + i * 2.6, p = Math.sin(clock * 1.7 + i * 0.9); x.fillStyle = `rgb(${i % 3 ? '230 150 100' : '120 150 190'} / ${0.2 * water})`; x.fillRect(CX - 170 - i * 5 + p * 13, y, 340 + i * 10, 1.4) } for (let i = 0; i < 4; i++) { const r = ((clock * 0.35 + i / 4) % 1) * 230; x.strokeStyle = `rgb(255 220 180 / ${0.34 * water * (1 - r / 230)})`; x.lineWidth = 1.6; x.beginPath(); x.ellipse(CX, BASE + 18, 140 + r, 26 + r * 0.2, 0, 0, 7); x.stroke() } } else { x.fillStyle = '#6a4431'; x.fillRect(0, BASE + 14, W, H); x.fillStyle = 'rgb(255 255 255 / .55)'; for (let i = 0; i < 40; i++) { x.beginPath(); x.arc(CX + Math.cos((i / 40) * 6.283) * 215, BASE + 32 + Math.sin((i / 40) * 6.283) * 42, 1.7, 0, 7); x.fill() } }
    if (water) { x.save(); x.globalAlpha = 0.2 * water; x.translate(0, 2 * BASE + 34); x.scale(1, -1); pile(0); x.restore(); x.globalAlpha = 1 }
    pile(water ? Math.sin(clock * 1.9) * 3 + 3 : 0)
    if (!tipped && !gauri && rings.length < 12) { const y = BASE - 6 - rings.length * RISE; x.setLineDash([5, 6]); x.strokeStyle = 'rgb(255 240 210 / .75)'; x.lineWidth = 1.5; x.beginPath(); x.ellipse(CX, y, next, next * 0.2, 0, 0, 7); x.stroke(); x.setLineDash([]) }
  }
  const run = () => { let calm = 0; t.loop(dt => { clock += dt; if (tipped) tipped += dt * 0.9; if (afloat) afloat += dt * 0.8; lean *= 0.94; if (!tipped) lean += Math.sin(clock * 7) * 0.0006 * rings.filter((g, i) => i && g.r > rings[i - 1].r - 3).length; draw(); calm += dt; return afloat > 0 || calm < 1.6 || (tipped > 0 && tipped < 1.3) }) }
  const add = (f: Flower) => {
    if (gauri) { t.say('It is finished. Begin another, or let it go on the water.'); return } if (tipped) { start(); }
    const below = under(), r = next; rings.push({ f, r, born: clock }); strike({ f: 260 + rings.length * 24, len: 0.12, loud: 0.12, snap: 0.05 })
    if (r > below + 4) { tipped = 0.001; t.say('That ring is wider than the one below, and the whole thing goes over. Begin again, and let each ring be a little smaller.'); run(); return }
    if (r > below - 3) { lean += 0.05; t.say('Straight up and down. It stands, but it is shaking. Make the next ring smaller.') } else t.say(rings.length === 1 ? `${f.en} first, stalks inwards. The leaves in the middle hold it up.` : `${rings.length} rings. ${rings.length > 6 ? 'Tall enough to be proud of. When you are ready, put Gauramma on top.' : 'Now another colour, a little smaller.'}`)
    next = Math.max(20, r - 12); size.set(next); run()
  }
  const start = () => { rings = []; next = 118; size.set(next); tipped = lean = afloat = 0; gauri = false; draw() }
  const size = knob('Size of the next ring', { min: 20, max: 135, value: next, show: v => `${Math.round(v / 2.6)} cm across`, on: v => { next = v; if (!gauri) { t.loop(() => false); draw() } } })
  const beds = h('div', { class: 'beds' }, ...BED.map(f => h('button', { type: 'button', onclick: () => add(f) }, h('i', { style: `--c:${f.c};--m:${f.mid}` }), h('b', { lang: 'te' }, f.te), h('small', {}, f.en))))
  draw(); t.say('A brass plate and a bed of leaves. Choose the flowers for the first ring.')
  return t.done(beds, size, row(press('Gauramma on top', () => { if (!rings.length || tipped) { t.say('First the flowers.'); return } gauri = true; t.say('A little cone of turmeric on a pumpkin leaf. Now it isn’t a heap of flowers any more, it is the goddess.'); run() }, true), press('Let it go on the water', () => { if (!gauri) { t.say('She isn’t ready yet.'); return } afloat = 0.001; t.say('The women sing the last song, and the lake has it. The flowers come from the banks, and go back there.'); run() }), press('Begin again', () => { start(); t.say('An empty plate.') })), note('The dotted line shows how wide the next ring will be.'))
}
