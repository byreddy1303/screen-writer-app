import { dice, H, knob, note, pick, press, row, table, W } from './kit'

/**
 * Pochampally and Telia: the pattern is dyed into the thread before there is
 * any cloth. A drawing on squared paper decides which part of which thread is
 * tied against the dye. Then thread meets thread, and where they have slipped
 * a little the edges go feathery.
 */
const C = 20, NX = W / C, NY = H / C, INK = [[247, 238, 218], [168, 40, 30], [30, 24, 24]] as const, HEX = ['#f7eeda', '#a8281e', '#1e1818']
type Who = 'warp' | 'weft' | 'both'
const PLANS: Record<string, (i: number, j: number) => number> = {
  diamond: (i, j) => { const a = Math.abs(((i + 5) % 10) - 5) + Math.abs(((j + 6) % 10) - 5); return a === 5 ? 0 : a === 4 ? 2 : a < 2 ? 0 : 1 },
  telia: (i, j) => { const e = Math.min(i, j, NX - 1 - i, NY - 1 - j); if (e < 2) return 1; if (e === 2) return 0; if (e === 3) return 2; const u = (i - 4) % 8, v = (j - 4) % 7, m = Math.max(Math.abs(u - 3), Math.abs(v - 3)); return m === 3 ? 2 : m === 2 ? 0 : m === 1 ? 1 : 0 },
  fire: (i, j) => { const v = (j + Math.abs(((i + 4) % 8) - 4)) % 9; return v < 1 ? 0 : v < 4 ? 1 : v < 5 ? 0 : 2 },
}
export function ikat(double = false): HTMLElement {
  const t = table('A pattern dyed into threads and then woven', '#efe6d2'), { x } = t
  let plan = double ? 'telia' : 'diamond', who: Who = double ? 'both' : 'warp', slip = 2, ink = 0, stage = 0, grown = 0
  let cell: number[] = []
  const load = () => { cell = Array.from({ length: NX * NY }, (_, k) => PLANS[plan](k % NX, Math.floor(k / NX))) }
  const seeds = (() => { const r = dice(4), run = (n: number) => { const out: number[] = []; let drift = 0, bundle = 0; for (let i = 0; i < n; i++) { if (i % 5 === 0) { bundle = (r() - 0.5) * 2; drift = drift * 0.86 + (r() - 0.5) * 0.7 } out.push(bundle * 0.75 + drift + (r() - 0.5) * 0.45) } return out }; return [run(W / 2), run(H / 2)] })()
  const get = (px: number, py: number) => cell[Math.min(NY - 1, Math.max(0, Math.floor(py / C))) * NX + Math.min(NX - 1, Math.max(0, Math.floor(px / C)))]
  const SHINE = [0.86, 1.05, 1.04, 0.88]
  let cloth: OffscreenCanvas | null = null
  /** Every crossing of two threads, coloured by the one that lies on top. */
  const weave = () => {
    const c = new OffscreenCanvas(W * 2, H * 2), g = c.getContext('2d')!, img = g.createImageData(W * 2, H * 2), d = img.data, warps = W / 2, wefts = H / 2, plain = who === 'warp' ? 1 : 0
    for (let j = 0; j < wefts; j++) for (let i = 0; i < warps; i++) {
      const up = (i + j) % 2 === 0, k = up ? (who === 'weft' ? plain : get(i * 2 + 1, j * 2 + 1 + seeds[0][i] * slip * 2.2)) : who === 'warp' ? plain : get(i * 2 + 1 + seeds[1][j] * slip * 2.2, j * 2 + 1), col = INK[k]
      for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const o = ((j * 4 + b) * W * 2 + i * 4 + a) * 4, s = up ? SHINE[a] * (b === 0 || b === 3 ? 0.93 : 1) : SHINE[b] * (a === 0 || a === 3 ? 0.93 : 1); d[o] = col[0] * s; d[o + 1] = col[1] * s; d[o + 2] = col[2] * s; d[o + 3] = 255 }
    }
    g.putImageData(img, 0, 0); cloth = c
  }
  /** The threads stretched out, before weaving: which parts are tied, and what the dye has reached. */
  const threads = (step: number) => {
    x.fillStyle = '#cbb994'; x.fillRect(0, 0, W, H); const upright = who !== 'weft', n = upright ? W / 4 : H / 4
    for (let i = 0; i < n; i++) for (let k = 0; k < (upright ? NY : NX); k++) {
      const c = upright ? cell[k * NX + Math.min(NX - 1, Math.floor((i * 4) / C))] : cell[Math.min(NY - 1, Math.floor((i * 4) / C)) * NX + k], tied = step === 1 || step === 2 ? c === 0 : step === 3 || step === 4 ? c < 2 : false
      x.fillStyle = tied ? '#2b2b2b' : step <= 1 ? HEX[0] : step === 2 || step === 3 ? HEX[1] : step === 4 ? HEX[2] : HEX[c]
      if (upright) x.fillRect(i * 4 + 0.6, k * C + (tied ? 1.5 : 0), 2.8, tied ? C - 3 : C + 0.5); else x.fillRect(k * C + (tied ? 1.5 : 0), i * 4 + 0.6, tied ? C - 3 : C + 0.5, 2.8)
    }
    if (step === 2 || step === 4) { x.globalCompositeOperation = 'multiply'; x.fillStyle = step === 2 ? 'rgb(190 60 40 / .16)' : 'rgb(40 30 30 / .22)'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over' }
  }
  function draw() {
    if (stage === 0) { for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { x.fillStyle = HEX[cell[j * NX + i]]; x.fillRect(i * C, j * C, C, C) } x.strokeStyle = 'rgb(70 110 150 / .4)'; x.lineWidth = 0.7; for (let i = 0; i <= NX; i++) { x.beginPath(); x.moveTo(i * C, 0); x.lineTo(i * C, H); x.stroke() } for (let j = 0; j <= NY; j++) { x.beginPath(); x.moveTo(0, j * C); x.lineTo(W, j * C); x.stroke() } return }
    if (stage < 6) { threads(stage); return }
    if (!cloth) weave(); threads(5); const y = H - H * grown; x.save(); x.beginPath(); x.rect(0, y, W, H); x.clip(); x.drawImage(cloth!, 0, 0, W, H); x.restore()
    if (grown < 1) { x.fillStyle = '#7a4d2a'; x.fillRect(0, y - 13, W, 13); x.fillStyle = 'rgb(255 255 255 / .22)'; for (let i = 0; i < W; i += 4) x.fillRect(i, y - 11, 1.4, 9) }
  }
  const back = () => { t.loop(() => false); stage = 0; cloth = null; grown = 0; draw(); t.canvas.style.cursor = 'crosshair' }
  const FINE = () => (slip < 0.6 ? 'Every thread is exactly where it should be. It could almost be printed, and nobody would believe you.' : slip < 3.4 ? 'Look at the edges. Each thread has slipped by a hair, and the pattern seems to breathe. That is how you know that it isn’t printed.' : 'The threads have slipped too far, and the pattern swims.')
  const said = () => `${FINE()} ${who === 'both' ? 'Where a dyed thread crosses one dyed the same, the colour is deep. That is double ikat, and it takes both to meet at the right spot.' : 'Only one set of threads carries the pattern, so the other one softens it.'}`
  const loom = () => { cloth = null; weave(); stage = 6; grown = 0; t.canvas.style.cursor = 'default'; t.say('Now the threads go on the loom.'); t.loop(dt => { grown = Math.min(1, grown + dt * 0.55); draw(); if (grown === 1) { t.say(said()); return false } return true }) }
  const whole = () => {
    const LINES = ['', 'The threads are stretched. Everything that must stay white is tied up tightly, with strips of rubber.', 'Into the red dye. It gets everywhere except under the ties.', 'Dried, and tied again: now what must stay red is covered as well.', 'Into the black.', 'Untie them all. The pattern is there, and there is no cloth yet.']; let k = 0, clock = 9
    t.canvas.style.cursor = 'default'; t.loop(dt => { clock += dt; if (clock > 2.7) { clock = 0; k++; if (k > 5) { loom(); return false } stage = k; draw(); t.say(LINES[k]) } return true })
  }
  let brush = 0
  t.drag({ down(p) { if (stage) { back(); t.say('Back to the squared paper.'); return false } const k = Math.floor(p[1] / C) * NX + Math.floor(p[0] / C); brush = cell[k] === ink ? 1 : ink; cell[k] = brush; draw() }, move(p) { const i = Math.floor(p[0] / C), j = Math.floor(p[1] / C); if (i >= 0 && j >= 0 && i < NX && j < NY) { cell[j * NX + i] = brush; draw() } } })
  const redo = () => { if (stage === 6) { cloth = null; weave(); grown = 1; draw(); t.say(said()) } }
  load(); draw(); t.canvas.style.cursor = 'crosshair'; t.say('The design on squared paper. Draw on it with the mouse, or take it as it is, and weave.')
  return t.done(
    pick('Start from', [['diamond', 'Diamonds'], ['telia', 'A telia rumal'], ['fire', 'Flames']], plan as 'diamond' | 'telia' | 'fire', v => { plan = v; load(); back(); t.say('A new sheet.') }), pick('Draw with', [['0', 'White'], ['1', 'Red'], ['2', 'Black']], '0', v => { ink = +v; if (stage) back() }),
    pick('Which threads are dyed?', [['warp', 'Lengthwise'], ['weft', 'Crosswise'], ['both', 'Both']], who, v => { who = v; cloth = null; if (stage === 6) redo(); else if (stage) back() }),
    knob('How far the threads slip', { min: 0, max: 6, step: 0.2, value: slip, show: v => (v < 0.6 ? 'not at all' : v < 3.4 ? 'by a hair' : 'too far'), on: v => { slip = v; redo() } }),
    row(press('Weave it', loom, true), press('Show me the dyeing', whole)), note('Click the cloth to go back to the paper.'))
}
