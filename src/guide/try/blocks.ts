import { box, dice, H, mix, note, pick, press, row, strike, table, W, write, type Ctx } from './kit'

/**
 * Printing with carved blocks. One block for the lines, one for the red and
 * one for the blue, and each has to meet the one before. The block follows
 * the hand while the button is down, and prints where it is let go.
 */
type Block = 'line' | 'red' | 'blue'
interface Print { of: Block; x: number; y: number; turn: number; seed: number }
const NAMES: Record<Block, string> = { line: 'the outline', red: 'the red', blue: 'the blue' }, INK: Record<Block, string> = { line: '#231a18', red: '#a5321f', blue: '#2d4a7a' }
/** One block is ten centimetres wide, so this turns points of the drawing into millimetres. */
const SIDE = 112, MM = 100 / SIDE, X0 = 30, Y0 = 44, MID = Y0 + 94, WANT = 5
/** A flower that leans to the right, so that you can see which way round a block is carved. */
function motif(x: Ctx, of: Block) {
  const petals = (r: number, go: (a: number) => void) => { for (let k = 0; k < 7; k++) go((k / 7) * 6.283 + 0.2); void r }
  const petal = (a: number, r: number) => { const cx = 14 + Math.cos(a) * r, cy = -20 + Math.sin(a) * r; x.beginPath(); x.ellipse(cx, cy, 12, 7.4, a, 0, 7) }
  const leaf = (px: number, py: number, a: number, l: number) => { x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a - 0.6) * l * 0.7, py + Math.sin(a - 0.6) * l * 0.7, px + Math.cos(a) * l, py + Math.sin(a) * l); x.quadraticCurveTo(px + Math.cos(a + 0.6) * l * 0.7, py + Math.sin(a + 0.6) * l * 0.7, px, py) }
  const leaves: [number, number, number, number][] = [[-6, 34, 3.7, 34], [-2, 26, 5.9, 38], [-10, 44, 0.5, 30]]
  if (of === 'red') { petals(17, a => { petal(a, 17); x.fill() }); for (let k = -5; k <= 5; k++) for (const y of [-71, 71]) { x.beginPath(); x.arc(k * 11 + (k % 2 ? 0 : 0), y, 2.6, 0, 7); x.fill() } }
  else if (of === 'blue') { for (const l of leaves) { leaf(...l); x.fill() } x.fillRect(-SIDE / 2, -84, SIDE, 6); x.fillRect(-SIDE / 2, 78, SIDE, 6) }
  else {
    x.lineWidth = 1.7; petals(17, a => { petal(a, 17); x.stroke() }); x.beginPath(); x.arc(14, -20, 6.5, 0, 7); x.stroke(); x.beginPath(); x.arc(14, -20, 2, 0, 7); x.fill()
    x.lineWidth = 2.2; x.beginPath(); x.moveTo(-16, 58); x.quadraticCurveTo(-14, 26, 8, -2); x.stroke(); x.lineWidth = 1.5
    for (const [px, py, a, l] of leaves) { leaf(px, py, a, l); x.stroke(); x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l * 0.8, py + Math.sin(a) * l * 0.8); x.stroke() }
    x.lineWidth = 1.8; for (const y of [-86, -76, -65, 65, 76, 86]) { x.beginPath(); x.moveTo(-SIDE / 2, y); x.lineTo(SIDE / 2, y); x.stroke() }
  }
}
export function blocks(): HTMLElement {
  const t = table('A strip of cotton, and the block in your hand', '#d9d2c2'), { x } = t; let hand: Block = 'line', prints: Print[] = [], over: [number, number] | null = null, n = 7, busy = false
  const one = (p: Print, ghost = false) => {
    x.save(); x.translate(p.x, p.y); x.rotate(p.turn); x.globalAlpha = ghost ? 0.35 : p.of === 'line' ? 0.92 : 0.86; x.fillStyle = x.strokeStyle = INK[p.of]; motif(x, p.of); x.restore()
    if (ghost) return; const r = dice(p.seed); x.fillStyle = '#f2ead6'; x.globalAlpha = 0.55; for (let i = 0; i < 70; i++) { const a = p.x + (r() - 0.5) * SIDE, b = p.y + (r() - 0.5) * 176; x.fillRect(a, b, 1 + r() * 1.4, 1 + r() * 1.2) } x.globalAlpha = 1
  }
  const lines = () => prints.filter(p => p.of === 'line')
  /** How far a colour lies from the nearest outline, in millimetres. */
  const off = (p: Print) => { const l = lines(); return l.length ? Math.min(...l.map(q => Math.hypot(q.x - p.x, q.y - p.y))) * MM : NaN }
  function draw() {
    x.fillStyle = '#d9d2c2'; x.fillRect(0, 0, W, H); x.fillStyle = 'rgb(60 40 20 / .16)'; x.fillRect(X0 - 4, Y0 + 4, WANT * SIDE + 10, 190); x.fillStyle = '#f2ead6'; x.fillRect(X0 - 6, Y0, WANT * SIDE + 12, 188)
    x.strokeStyle = 'rgb(120 100 70 / .09)'; x.lineWidth = 1; for (let i = 0; i < WANT * SIDE + 12; i += 3) { x.beginPath(); x.moveTo(X0 - 6 + i, Y0); x.lineTo(X0 - 6 + i, Y0 + 188); x.stroke() } for (let j = 0; j < 188; j += 3) { x.beginPath(); x.moveTo(X0 - 6, Y0 + j); x.lineTo(X0 + WANT * SIDE + 6, Y0 + j); x.stroke() }
    x.save(); x.beginPath(); x.rect(X0 - 6, Y0, WANT * SIDE + 12, 188); x.clip(); for (const p of [...prints].sort((a, b) => +(a.of === 'line') - +(b.of === 'line'))) one(p); if (over) one({ of: hand, x: over[0], y: over[1], turn: 0, seed: 1 }, true); x.restore()
    if (over) { x.strokeStyle = 'rgb(90 60 30 / .5)'; x.lineWidth = 1.5; x.strokeRect(over[0] - SIDE / 2, over[1] - 88, SIDE, 176) }
    write(x, 'The cloth', X0 - 6, 30, { size: 14, bold: true })
    /* The face of the block, carved the wrong way round. */
    const bx = 88, by = 338; x.save(); x.translate(bx, by); x.scale(0.94, 0.94); x.fillStyle = '#6b4224'; box(x, -SIDE / 2 - 5, -93, SIDE + 10, 186, 4); x.fill(); x.fillStyle = '#8a5a32'; box(x, -SIDE / 2, -88, SIDE, 176, 3); x.fill(); x.strokeStyle = 'rgb(60 30 10 / .25)'; x.lineWidth = 1; for (let k = -5; k < 6; k++) { x.beginPath(); x.moveTo(k * 10, -88); x.quadraticCurveTo(k * 10 + 6, 0, k * 10 - 2, 88); x.stroke() }
    x.scale(-1, 1); x.fillStyle = x.strokeStyle = hand === 'line' ? '#2a1710' : INK[hand]; motif(x, hand); x.restore()
    write(x, 'The block in your hand,', 160, 270, { size: 14, bold: true }); write(x, 'seen from below. It is carved', 160, 290, { size: 13.5 }); write(x, 'the wrong way round.', 160, 308, { size: 13.5 })
    const c = prints.filter(p => p.of !== 'line').map(off).filter(v => !Number.isNaN(v)), mean = c.length ? c.reduce((a, b) => a + b, 0) / c.length : null
    ;(['line', 'red', 'blue'] as Block[]).forEach((b, i) => { const k = prints.filter(p => p.of === b).length; x.fillStyle = INK[b]; x.beginPath(); x.arc(366, 268 + i * 24, 6, 0, 7); x.fill(); write(x, `${NAMES[b]}: ${k} of ${WANT}`, 380, 273 + i * 24, { size: 14 }) })
    if (mean !== null) { write(x, `${mean.toFixed(1)} mm`, 360, 376, { size: 34, bold: true, color: mean < 1.5 ? '#2f6d4f' : mean < 4 ? '#8a5a1e' : '#a5321f' }); write(x, 'from line to colour, on average', 360, 398, { size: 13.5 }) }
  }
  const thump = () => { strike({ f: 92, len: 0.12, loud: 0.3, snap: 0.05, bright: 900 }); strike({ f: 80, len: 0.14, loud: 0.22, snap: 0.04, bright: 700, at: 0.16 }) }
  const add = (of: Block, px: number, py: number, turn = 0) => { prints.push({ of, x: px, y: py, turn, seed: 11 + n++ * 7 }) }
  const verdict = (p: Print) => {
    if (p.of === 'line') { const k = lines().length; return k === 1 ? 'The first one. Put the next close beside it, so that the lines at the top and bottom run on.' : k < WANT ? 'Look at the edges. Do the lines run on, or is there a gap?' : 'That is the whole strip. Now take the block with the red.' }
    const d = off(p); if (Number.isNaN(d)) return 'A colour without a line. In Pedana the outline comes first, because everything else is measured by it.'
    return d < 1 ? `Within a millimetre. That is what a good printer does, all day long.` : d < 2.5 ? `About ${d.toFixed(1)} millimetres off. You see it only from close by.` : d < 6 ? `${d.toFixed(0)} millimetres off. The petal has slipped out of its line.` : 'That one has gone astray. It can’t be taken back: cloth has no eraser.'
  }
  t.drag({
    down(p) { if (busy || p[1] > Y0 + 200) return false; over = p; draw() }, move(p) { over = p; draw() },
    up() { if (!over) return; const [px, py] = over; over = null; if (px < X0 - 20 || px > X0 + WANT * SIDE + 20 || py > Y0 + 210) { draw(); return } add(hand, px, py, (dice(n)() - 0.5) * 0.012); thump(); draw(); t.say(verdict(prints[prints.length - 1])) },
  })
  t.canvas.style.cursor = 'grab'; t.canvas.style.touchAction = 'none'
  /** Somebody who has done it for years: steady, quick, and never quite exact. */
  const master = () => { if (busy) return; busy = true; prints = []; const r = dice(23), order = (['line', 'red', 'blue'] as Block[]).flatMap(b => Array.from({ length: WANT }, (_, i) => [b, i] as const)); let clock = 0, k = 0; t.say('Set down, two knocks with the fist, lift. Set down, two knocks, lift.')
    t.loop(dt => { clock += dt; while (k < order.length && clock > k * 0.42) { const [b, i] = order[k++]; hand = b; which.set(b); add(b, X0 + SIDE * (i + 0.5) + mix(-1, 1, r()) * 0.7, MID + mix(-1, 1, r()) * 0.7, (r() - 0.5) * 0.008); thump() } draw(); if (k < order.length) return true; busy = false; t.say('Fifteen prints. Look closely at the joins: they are never quite exact, and that is how you know that a hand has done it.'); return false }) }
  const which = pick('The block', [['line', 'Outline'], ['red', 'Red'], ['blue', 'Blue']], hand, v => { hand = v; draw() })
  draw(); t.say('Hold the block over the cloth, and let go where it is to print. Begin at the left.')
  return t.done(which, row(press('Watch a printer', master, true), press('Take a new cloth', () => { if (busy) return; prints = []; hand = 'line'; which.set('line'); draw(); t.say('A clean strip. Begin with the outline, at the left.') })), row(press('Lift the last one', () => { if (busy || !prints.length) return; prints.pop(); draw(); t.say('Only here. On cloth it would have stayed.') })), note('One block is ten centimetres wide. In the real order the red shows only after the cloth has been boiled.'))
}
