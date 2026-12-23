import { petalPath, ringPath } from '../../core/cloth'
import { dice, H, note, pick, press, row, table, W, type Ctx } from './kit'

/**
 * A strip of painted ceiling, built up from bare granite. The layers may be
 * laid in any order or left out, and three hundred years of lamps then show
 * what each of them was for.
 */
type Step = 'plaster' | 'sweet' | 'sketch' | 'colour' | 'line'
interface Bit { d: string; c?: string; w?: number }
const goose = (cx: number, cy: number, s: number): Bit[] => {
  const p = (d: string) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a: string, b: string) => `${(cx + +a * s).toFixed(1)} ${(cy + +b * Math.abs(s)).toFixed(1)}`)
  return [
    { d: p('M-50 6C-72 -6 -86 -28 -76 -50C-68 -34 -58 -24 -42 -16Z'), c: '#d9a233' }, { d: p('M-46 14C-78 12 -98 -4 -100 -26C-84 -8 -64 -2 -46 0Z'), c: '#efe0b8' },
    { d: p('M-54 8C-42 -26 -6 -34 20 -18C32 -11 38 -2 35 11C30 31 -6 37 -28 29C-42 24 -51 18 -54 8Z'), c: '#efe0b8' },
    { d: p('M12 -20C34 -30 34 -50 24 -60C14 -72 22 -90 40 -88C54 -86 58 -72 52 -64C46 -56 53 -38 47 -20C43 -8 36 2 30 6Z'), c: '#efe0b8' }, { d: p('M53 -82L75 -72L54 -67Z'), c: '#c96a2b' },
    { d: p('M-34 -8C-12 -25 12 -19 22 -2C8 13 -18 17 -36 9Z'), c: '#6f8f88' }, { d: p('M-28 -4C-10 -8 4 -6 17 0'), w: 1.2 }, { d: p('M-30 2C-12 0 2 2 14 5'), w: 1.2 }, { d: p('M16 -26C26 -24 36 -22 47 -26'), w: 2.4 }, { d: p('M15 -20C26 -17 36 -16 46 -19'), w: 1.4 },
    { d: p('M38 -78C40 -81 45 -80 45 -77C45 -74 39 -74 38 -78Z'), c: '#1d1713' }, { d: p('M-6 31C-8 37 -7 42 -10 48C-15 50 -19 50 -22 52M12 30C13 37 12 42 14 48C10 50 5 51 2 53'), w: 2.6 },
  ]
}
const lotus = (cx: number, cy: number, s: number): Bit[] => [...[-1.1, 1.1, -0.72, 0.72, -0.36, 0.36, 0].map(a => ({ d: petalPath(cx, cy, 52 * s, 13 * s, a - Math.PI / 2, 0.55, 0.12), c: Math.abs(a) > 1 ? '#d98c74' : Math.abs(a) > 0.5 ? '#e8b7a0' : '#f1dcc4' })), { d: `M${cx} ${cy}C${cx - 4} ${cy + 20 * s} ${cx + 5} ${cy + 34 * s} ${cx} ${cy + 50 * s}`, w: 2.4 }, { d: petalPath(cx - 2, cy + 30 * s, 34 * s, 10 * s, Math.PI * 0.87, 0.5, 0.2), c: '#6f8f88' }, { d: petalPath(cx + 2, cy + 30 * s, 34 * s, 10 * s, Math.PI * 0.13, 0.5, -0.2), c: '#6f8f88' }]
const vine = (y: number): Bit[] => { const out: Bit[] = []; for (let i = 0; i < 9; i++) { const cx = 35 + i * 69, s = i % 2 ? 1 : -1; out.push({ d: `M${cx - 34} ${y}C${cx - 18} ${y - 18 * s} ${cx + 18} ${y - 18 * s} ${cx + 34} ${y}`, w: 2 }, { d: ringPath(cx, y + 2 * s, 7, 3, 9, 3.4, i, 0.55, 0), c: i % 2 ? '#d9a233' : '#f1dcc4' }, { d: petalPath(cx - 26, y - 5 * s, 17, 5, s * -0.9, 0.5, 0.2), c: '#8c9a6a' }) } return out }
const ART: Bit[] = [...vine(42), ...vine(398), ...goose(140, 238, 1.12), ...lotus(310, 238, 1.5), ...goose(480, 238, -1.12)]
export function ceiling(): HTMLElement {
  const t = table('A stone ceiling to paint', '#8d8378'), { x } = t
  let done: Step[] = [], old = false, far = false
  const art = new OffscreenCanvas(W * 2, H * 2), a = art.getContext('2d')! as unknown as Ctx; a.scale(2, 2); a.lineCap = a.lineJoin = 'round'
  const stone = (() => { const r = dice(21); return Array.from({ length: 2600 }, () => [r() * W, r() * H, r(), r()] as const) })()
  const lay = () => {
    a.clearRect(0, 0, W, H); const has = (s: Step) => done.includes(s), plaster = has('plaster') || has('sweet'), firm = has('sketch'), r = dice(31)
    const off = ART.map(() => (firm ? [0, 0, 0] : [(r() - 0.5) * 30, (r() - 0.5) * 26, (r() - 0.5) * 0.22])), nudge = (i: number, k: number, run: () => void) => { const [dx, dy, rot] = off[i], g = Math.floor(i / 6); const [gx, gy] = off[g]; a.save(); a.translate(W / 2, H / 2); a.rotate(rot * 0.35 * k); a.translate(-W / 2 + (dx * 0.4 + gx) * k, -H / 2 + (dy * 0.4 + gy) * k); run(); a.restore() }
    for (const s of done) {
      if (s === 'plaster' || s === 'sweet') { a.fillStyle = '#d9b48d'; a.fillRect(0, 0, W, H); for (const [px, py, u, v] of stone) if (u > 0.6) { a.fillStyle = v > 0.5 ? 'rgb(255 240 215 / .3)' : 'rgb(140 80 40 / .16)'; a.fillRect(px, py, 2.4, 2) } }
      if (s === 'sketch') { a.strokeStyle = '#a8402a'; a.lineWidth = 1.5; for (const b of ART) a.stroke(new Path2D(b.d)) }
      if (s === 'colour') { a.fillStyle = '#a63a26'; a.fillRect(0, 0, W, H); a.fillStyle = '#4c4a44'; for (const y of [18, 374]) a.fillRect(0, y, W, 48); a.fillStyle = '#e9d6ab'; for (const y of [12, 68, 368, 424]) a.fillRect(0, y, W, 5); ART.forEach((b, i) => { if (b.c) nudge(i, 1, () => { a.fillStyle = b.c!; a.fill(new Path2D(b.d)) }) }) }
      if (s === 'line') { a.strokeStyle = '#1d1713'; ART.forEach((b, i) => nudge(i, -1, () => { a.lineWidth = b.w ?? 2.3; a.stroke(new Path2D(b.d)) })); a.lineWidth = 1.6; for (const y of [12, 17, 68, 73, 368, 373, 424, 429]) { a.beginPath(); a.moveTo(0, y); a.lineTo(W, y); a.stroke() } }
    }
    if (old && done.length) {
      const q = dice(77), lose = !plaster ? 0.62 : has('sweet') ? 0.016 : 0.27; a.globalCompositeOperation = 'destination-out'
      for (let i = 0; i < 240 * lose; i++) { const cx = q() * W, cy = q() * H, s = 9 + q() * 40; a.beginPath(); for (let k = 0; k < 9; k++) { const an = (k / 9) * 7, rr = s * (0.5 + q() * 0.6); a.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr * 0.8) } a.fill() }
      if (plaster && !has('sweet')) { a.lineWidth = 1.4; for (let i = 0; i < 60; i++) { let px = q() * W, py = q() * H; a.beginPath(); a.moveTo(px, py); for (let k = 0; k < 6; k++) { px += (q() - 0.5) * 60; py += (q() - 0.5) * 60; a.lineTo(px, py) } a.stroke() } }
      a.globalCompositeOperation = 'source-atop'; const g = a.createRadialGradient(310, 240, 40, 310, 240, 380); g.addColorStop(0, 'rgb(30 22 14 / .5)'); g.addColorStop(1, 'rgb(40 28 16 / .22)'); a.fillStyle = g; a.fillRect(0, 0, W, H); a.globalCompositeOperation = 'source-over'
    }
  }
  function draw() {
    lay(); x.fillStyle = far ? '#3b342d' : '#8d8378'; x.fillRect(0, 0, W, H)
    const rock = () => { x.fillStyle = '#8d8378'; x.fillRect(0, 0, W, H); for (const [px, py, u, v] of stone) { x.fillStyle = u > 0.5 ? `rgb(255 250 240 / ${v * 0.25})` : `rgb(40 34 30 / ${v * 0.3})`; x.fillRect(px, py, 1 + v * 2.4, 1 + v * 2) } x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(art, 0, 0); x.restore() }
    if (!far) { rock(); return }
    x.save(); x.translate(W / 2, 150); x.scale(0.29, 0.29); x.translate(-W / 2, -H / 2); for (const k of [-1, 0, 1]) { x.save(); x.translate(k * W, 0); x.beginPath(); x.rect(0, 0, W, H); x.clip(); x.fillStyle = '#8d8378'; x.fillRect(0, 0, W, H); x.drawImage(art, 0, 0, W, H); x.restore() } x.restore()
    x.fillStyle = 'rgb(30 24 18 / .34)'; x.fillRect(0, 0, W, H); x.fillStyle = '#5d5248'; for (const k of [0, 1, 2, 3]) { const px = 56 + k * 169; x.fillRect(px - 14, 196, 28, 214); x.fillStyle = '#6d6156'; x.fillRect(px - 20, 188, 40, 14); x.fillStyle = '#5d5248' } x.fillStyle = '#4a4038'; x.fillRect(0, 404, W, 40)
    x.fillStyle = '#1f1914'; x.beginPath(); x.arc(310, 332, 9, 0, 7); x.fill(); x.beginPath(); x.moveTo(296, 404); x.bezierCurveTo(294, 352, 300, 344, 310, 344); x.bezierCurveTo(320, 344, 326, 352, 324, 404); x.fill()
  }
  const SAY: Record<Step, () => string> = {
    plaster: () => (done.length > 1 ? 'Plaster over everything. Whatever was there before is gone.' : 'Clay, red ochre and lime, rubbed into the stone. The hollows are filled, and the wall can drink.'), sweet: () => (done.length > 1 ? 'Plaster over everything. Whatever was there before is gone.' : 'The same plaster with molasses in it. It dries slowly, and evenly.'),
    sketch: () => (done.includes('plaster') || done.includes('sweet') ? 'A red line, quick and sure. Every goose knows its place now.' : 'Drawn straight on the granite. It takes the line, for now.'), colour: () => (done.includes('line') ? 'The colours have gone over the black line. Look how the geese have lost their faces.' : done.includes('sketch') ? 'Flat colours, with red behind them. A little blue-green, where it counts.' : 'Colour with no drawing to follow. Everyone on the scaffold had his own idea of where the goose was.'), line: () => (!done.includes('colour') ? 'A black line with nothing in it yet.' : done.includes('sketch') ? 'Now the black line goes round everything once more, and the geese are awake.' : 'The line and the colours have never met.'),
  }
  const step = (s: Step) => { if (done.includes(s)) { t.say('That has been done already. Start again if you want it in another order.'); return } old = false; if (s === 'plaster' || s === 'sweet') done = [s]; else done.push(s); draw(); t.say(SAY[s]()); marks() }
  const LIST: [Step, string][] = [['plaster', 'Clay and lime'], ['sweet', 'The same, with molasses'], ['sketch', 'Sketch in red'], ['colour', 'Fill with colour'], ['line', 'Outline in black']]
  const all = LIST.map(([id, n]) => press(n, () => step(id))), marks = () => all.forEach((b, i) => b.setAttribute('aria-pressed', String(done.includes(LIST[i][0]))))
  const see = pick('Look at it', [['near', 'From the scaffold'], ['far', 'From the floor']], 'near', v => { far = v === 'far'; draw(); t.say(far ? (done.includes('line') ? 'From down here the colours run together, but the black line still tells you what is a goose and what is a lotus.' : 'From down here it is only patches. Something is missing.') : 'An arm’s length away.') })
  draw(); marks(); t.say('Bare granite, four metres above the floor. What goes on first?')
  return t.done(h2('Lay it on'), row(...all), see, row(press('Three hundred years of lamps', () => { if (!done.length) { t.say('There is nothing up there yet.'); return } old = true; draw(); t.say(done.includes('sweet') ? 'Dark with soot, but whole. Clean it, and it is all still there.' : done.includes('plaster') ? 'The plaster dried too fast, and cracked. Water got in behind it, and pieces came down.' : 'Granite doesn’t drink. With nothing to hold on to, most of the paint has let go.') }, true), press('Bare stone', () => { done = []; old = false; draw(); marks(); t.say('Bare granite again.') })), note('Try it once in the right order, then leave one thing out.'))
}
const h2 = (s: string) => { const p = document.createElement('b'); p.textContent = s; p.style.fontWeight = '550'; return p }
