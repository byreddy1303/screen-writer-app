import { H, hold, knob, note, pick, press, row, table, W, write } from './kit'

/**
 * Lengthwise threads and crosswise threads, each with a colour of its own.
 * What is laid lengthwise is decided once, for everything that is woven on
 * that warp. What goes across can be decided again for every sari. In a cloth
 * of two colours the light picks out now the one and now the other.
 */
type RGB = [number, number, number]
const DYES: [string, string, RGB][] = [['red', 'Red', [176, 38, 52]], ['gold', 'Mustard', [214, 158, 42]], ['green', 'Parrot green', [70, 138, 62]], ['blue', 'Indigo', [38, 58, 120]], ['pink', 'Pink', [206, 66, 124]], ['white', 'White', [240, 232, 214]]]
const dye = (id: string) => DYES.find(d => d[0] === id)![2], css = ([r, g, b]: RGB, k = 1) => `rgb(${Math.round(hold(r * k, 0, 255))} ${Math.round(hold(g * k, 0, 255))} ${Math.round(hold(b * k, 0, 255))})`
const blend = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const EIGHT = 8, S = 9
export function checks(first: 'checks' | 'shot' = 'checks'): HTMLElement {
  const t = table('A cloth on the loom, and the warp it is woven on', '#e7e3d6'), { x } = t, loom = first === 'checks'
  let warp = loom ? 'red' : 'green', line = loom ? 'gold' : 'green', weft = loom ? 'red' : 'pink', gap = loom ? 8 : 0, across = loom ? 8 : 0, tilt = 0.5, turning = false
  /** The saris already woven on this warp, by what was sent across in each. */
  let done: { weft: string; across: number }[] = [], at = 1
  const lengthwise = (i: number) => dye(gap && i % gap < 2 ? line : warp), crosswise = (j: number, w = weft, a = across) => dye(a && j % a < 2 ? line : w), edge = (i: number, n: number) => i < 3 || i >= n - 3
  /** How much of the crosswise thread is seen. Two threads lie across each other, and the light falls along one of them. */
  const lit = () => 0.5 + (tilt - 0.5) * 0.86
  function draw() {
    x.fillStyle = '#e7e3d6'; x.fillRect(0, 0, W, H); const w = loom ? 34 : 63, h2 = 34, left = 26, top = 40, rows = Math.round(h2 * at)
    write(x, loom ? 'On the loom now' : 'The cloth, much enlarged', left, 26, { size: 14, bold: true })
    for (let i = 0; i < w; i++) { x.fillStyle = css(edge(i, w) && loom ? dye('gold') : lengthwise(i), 0.92); x.fillRect(left + i * S + 1.4, top, S - 2.8, h2 * S) }
    for (let j = 0; j < rows; j++) for (let i = 0; i < w; i++) {
      const a = edge(i, w) && loom ? dye('gold') : lengthwise(i), b = crosswise(j), over = (i + j) % 2 === 0, X = left + i * S, Y = top + (h2 - 1 - j) * S, c = over ? a : b, k = lit()
      // Far away the eye mixes both. Up close each crossing shows one thread, and the light favours one kind.
      x.fillStyle = css(blend(c, over ? b : a, over ? k * 0.55 : (1 - k) * 0.55), over ? 1.18 - k * 0.42 : 0.76 + k * 0.42); x.fillRect(X, Y, S, S)
      x.fillStyle = 'rgb(0 0 0 / .13)'; if (over) x.fillRect(X, Y, 1, S); else x.fillRect(X, Y + S - 1, S, 1)
    }
    if (loom) {
      if (rows < h2) { const y = top + (h2 - rows) * S; x.fillStyle = '#8a5a30'; x.fillRect(left - 6, y - 8, w * S + 12, 7) }
      // The whole warp from end to end, with a place for eight saris.
      const L = 372, wide = 104, each = 41; write(x, 'The whole warp: fifty-six yards', L, 26, { size: 14, bold: true })
      for (let n = 0; n < EIGHT; n++) { const y = 40 + n * (each + 1.6), it = done[n]
        for (let i = 0; i < 26; i++) { x.fillStyle = css(i < 2 || i > 23 ? dye('gold') : lengthwise(i)); x.fillRect(L + i * 4, y, it ? 4 : 2.2, each) }
        if (it) for (let j = 0; j < each / 2; j++) { x.globalAlpha = 0.52; x.fillStyle = css(crosswise(j, it.weft, it.across)); x.fillRect(L + 8, y + j * 2, wide - 16, 2); x.globalAlpha = 1 }
        write(x, it ? `${n + 1}. ${DYES.find(d => d[0] === it.weft)![1].toLowerCase()} across` : n === done.length ? `${n + 1}. to be woven` : `${n + 1}.`, L + wide + 12, y + 26, { size: 13, color: it ? '#4a4038' : '#8c8272' }) }
    } else {
      // The same cloth from further off, hanging in folds.
      const Y = top + h2 * S + 34; for (let q = 0; q < 568; q++) { const f = Math.sin(q * 0.052 + tilt * 5) * 0.5 + 0.5, k = hold(lit() + (f - 0.5) * 0.7), c = blend(dye(warp), dye(weft), k); x.fillStyle = css(c, 0.74 + f * 0.42); x.fillRect(26 + q, Y - 20, 1.2, 60) }
    }
  }
  const same = () => warp === weft, telling = () => t.say(loom ? (done.length >= EIGHT ? 'Eight saris from one warp. Every one of them has the same lengthwise lines and the same border.' : done.length ? 'The lengthwise lines stay as they are. Only what goes across can still be changed.' : 'Choose the lengthwise threads first. Once the first sari is woven, they are fixed.') : same() ? 'Lengthwise and crosswise the same: one plain colour, from wherever you look.' : tilt < 0.32 ? `From here you see mostly the lengthwise thread, ${name(warp)}.` : tilt > 0.68 ? `And from here mostly the crosswise one, ${name(weft)}. The cloth hasn’t changed. You have.` : 'In between, your eye mixes the two into a colour that is on neither thread.')
  const name = (id: string) => DYES.find(d => d[0] === id)![1].toLowerCase(), ways = DYES.map(d => [d[0], d[1]] as [string, string]), fresh = () => { at = 1; draw(); telling() }
  const fixed = () => { const on = done.length > 0; for (const e of [one, two, stripes]) e.toggleAttribute('inert', on), e.style.opacity = on ? '.45' : '' }
  const one = pick('Lengthwise', ways, warp, v => { warp = v; fresh() }), two = pick('Its lines', ways, line, v => { line = v; fresh() }), three = pick('Crosswise', ways, weft, v => { weft = v; fresh() })
  const stripes = knob('Lines along the cloth', { min: 0, max: 14, step: 2, value: gap, show: n => (n ? `every ${n} threads` : 'none'), on: n => { gap = n; fresh() } }), bars = knob('Lines across', { min: 0, max: 14, step: 2, value: across, show: n => (n ? `every ${n} threads` : 'none'), on: n => { across = n; fresh() } })
  const weave = () => { if (done.length >= EIGHT) { t.say('The warp is used up. Cut the eight saris apart, and lay a new one.'); return } at = 0; const w = weft, a = across; t.loop(dt => { at = Math.min(1, at + dt * 0.9); draw(); if (at < 1) return true; done.push({ weft: w, across: a }); fixed(); draw(); telling(); return false }) }
  const lean = knob('Tilt the cloth', { min: 0, max: 1, step: 0.01, value: tilt, show: n => (n < 0.34 ? 'towards you' : n > 0.66 ? 'away from you' : 'flat'), on: n => { turning = false; tilt = n; draw(); telling() } })
  const sway = () => { turning = !turning; if (!turning) return; t.loop((_d, s) => { if (!turning) return false; tilt = 0.5 + Math.sin(s * 1.5) * 0.46; lean.set(tilt); draw(); telling(); return true }) }
  draw(); telling()
  return loom ? t.done(one, two, stripes, three, bars, row(press('Weave this sari', weave, true), press('Lay a new warp', () => { done = []; at = 1; fixed(); draw(); telling() })), note('The border is part of the warp as well. That is why all eight have the same one.')) : t.done(one, three, lean, row(press('Let it sway', sway, true), press('Swap the two', () => { [warp, weft] = [weft, warp]; one.set(warp); three.set(weft); fresh() })), note('People call such a cloth “shot”, or say that it has two shades.'))
}
