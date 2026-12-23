import { arrow, ears, H, knob, note, pick, press, row, strike, table, TAU, W, write } from './kit'

/**
 * Building an ending over Adi tala: eight beats of four pulses. A phrase is
 * danced three times or five, with a gap between, and its very last stroke has
 * to fall on the first beat of a cycle.
 */
const SAYS: Record<number, [string, string]> = { 3: ['త కి ట', 'ta ki ṭa'], 4: ['త క ది మి', 'ta ka di mi'], 5: ['త ది గి న తోం', 'ta di gi na tom'], 7: ['త క ది మి త కి ట', 'ta ka di mi ta ki ṭa'], 9: ['త క ది మి త ది గి న తోం', 'ta ka di mi ta di gi na tom'] }
const CX = 232, CY = 226, HUES = ['#b3452a', '#c98a1f', '#4d7a4a', '#2f6d86', '#7c4a86'], CYCLE = 32
export function tala(): HTMLElement {
  const t = table('Adi tala as a ring of thirty-two pulses', '#241913'), { x } = t
  let len = 5, times = 3, gap = 2, start = 16, at = -1, from = 0
  const total = () => len * times + gap * (times - 1), last = () => start + total() - 1, right = () => (((1 - total()) % CYCLE) + CYCLE) % CYCLE
  /** Which phrase and which stroke of it sounds at pulse n, or null in a gap. */
  const stroke = (n: number): [number, number] | null => { const k = n - start; if (k < 0 || k >= total()) return null; const p = Math.floor(k / (len + gap)), i = k - p * (len + gap); return i < len ? [p, i] : null }
  const place = (n: number, r: number): [number, number] => { const a = ((n % CYCLE) / CYCLE) * TAU - TAU / 4; return [CX + Math.cos(a) * r, CY + Math.sin(a) * r] }
  function draw() {
    x.fillStyle = '#241913'; x.fillRect(0, 0, W, H); const g = x.createRadialGradient(CX, CY, 20, CX, CY, 230); g.addColorStop(0, 'rgb(230 140 50 / .2)'); g.addColorStop(1, 'rgb(230 140 50 / 0)'); x.fillStyle = g; x.fillRect(0, 0, W, H)
    const rounds = Math.floor(last() / CYCLE) + 1, r0 = 164 - (rounds - 1) * 22
    for (let n = 0; n < CYCLE; n++) { const [px, py] = place(n, 190), beat = n % 4 === 0; x.fillStyle = n === 0 ? '#ffd277' : beat ? '#cdb491' : 'rgb(205 180 145 / .4)'; x.beginPath(); x.arc(px, py, n === 0 ? 7 : beat ? 4.5 : 2, 0, 7); x.fill(); if (beat && n) { const [tx, ty] = place(n, 206); write(x, String(n / 4 + 1), tx, ty + 5, { size: 14, mid: true, color: '#a58d70' }) } }
    write(x, '1', CX, 22, { size: 16, mid: true, bold: true, color: '#ffd277' })
    for (let c = 0; c < rounds; c++) { x.strokeStyle = 'rgb(205 180 145 / .16)'; x.lineWidth = 1; x.beginPath(); x.arc(CX, CY, r0 + c * 22, 0, TAU); x.stroke() }
    for (let n = start; n <= last(); n++) {
      const c = Math.floor(n / CYCLE), [px, py] = place(n, r0 + c * 22), s = stroke(n), on = at >= 0 && n <= at
      if (!s) { x.fillStyle = 'rgb(205 180 145 / .5)'; x.fillRect(px - 1.5, py - 1.5, 3, 3); continue }
      x.fillStyle = HUES[s[0]]; x.globalAlpha = at < 0 || on ? 1 : 0.45; x.beginPath(); x.arc(px, py, (s[1] === 0 ? 9 : 7) + (n === at ? 4 : 0), 0, 7); x.fill(); x.globalAlpha = 1
      if (n === last()) { x.strokeStyle = n % CYCLE === 0 ? '#ffd277' : '#ff8d6b'; x.lineWidth = 2.5; x.beginPath(); x.arc(px, py, 14, 0, 7); x.stroke() }
    }
    if (at >= 0) { const [px, py] = place(at, 190); x.strokeStyle = 'rgb(255 210 119 / .55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(CX, CY); x.lineTo(px, py); x.stroke() }
    const s = at >= 0 ? stroke(at) : null, [te, en] = SAYS[len]
    x.fillStyle = '#241913'; x.beginPath(); x.arc(CX, CY, 50, 0, 7); x.fill()
    if (s) { write(x, te.split(' ')[s[1]], CX, CY + 6, { size: 38, mid: true, te: true, bold: true, color: '#ffe9bd' }); write(x, en.split(' ')[s[1]], CX, CY + 30, { size: 16, mid: true, color: '#cdb491' }) } else write(x, at < 0 ? 'Press Play' : '·', CX, CY + 5, { size: 16, mid: true, color: '#a58d70' })
    /* The sum, written out. */
    const lx = 462; write(x, 'The phrase', lx, 60, { size: 13.5, color: '#a58d70' }); write(x, te, lx, 84, { size: len > 5 ? 15 : 18, te: true, color: '#ffe9bd', wide: 150 }); write(x, en, lx, 103, { size: 13.5, color: '#cdb491', wide: 150 })
    const lines: [string, string][] = [[`${times} × ${len}`, `${times * len} strokes`], [`${times - 1} × ${gap}`, `${(times - 1) * gap} of silence`], ['together', `${total()} pulses`], ['starts at', `${start + 1}`], ['ends at', `${last() + 1}`]]
    lines.forEach(([a, b], i) => { const y = 150 + i * 25; write(x, a, lx, y, { size: 15, color: '#cdb491' }); write(x, b, 604, y, { size: 15, mid: 'right', color: '#ffe9bd', bold: i > 1 }) })
    const off = last() % CYCLE; write(x, off ? 'misses' : 'lands on one', lx, 296, { size: 19, bold: true, color: off ? '#ff8d6b' : '#ffd277' }); if (off) write(x, `by ${Math.min(off, CYCLE - off)} pulse${Math.min(off, CYCLE - off) > 1 ? 's' : ''}, too ${off <= 16 ? 'late' : 'early'}`, lx, 316, { size: 14, color: '#cdb491' }); else arrow(x, lx - 10, 290, CX + 22, 40, 'rgb(255 210 119 / .45)', 2)
  }
  const tell = () => { const off = last() % CYCLE; t.say(off ? `The last stroke falls ${off <= 16 ? `${off} pulses after` : `${CYCLE - off} pulses before`} the first beat. Click the ring to start somewhere else, or change the gap.` : `${times} times ${len}, ${times - 1} times ${gap}: ${total()} pulses, and the last one is one. Play it, and wait for that stroke.`) }
  const change = () => { at = -1; t.loop(() => false); draw(); tell() }
  const play = () => {
    const a = ears(), step = 0.17, zero = a.currentTime + 0.25, end = last() + (last() % CYCLE ? 9 : 5); from = zero
    for (let n = 0; n <= end; n++) { const s = stroke(n), when = zero - a.currentTime + n * step; if (n % 4 === 0) strike({ f: n % CYCLE === 0 ? 1250 : 1750, len: 0.07, loud: n % CYCLE === 0 ? 0.3 : 0.12, at: when, bend: 1 }); if (s) strike({ f: s[1] === 0 ? 92 : [205, 172, 238, 190][s[1] % 4], len: s[1] === 0 || n === last() ? 0.5 : 0.2, loud: n === last() ? 0.8 : s[1] === 0 ? 0.6 : 0.34, snap: s[1] === 0 ? 0.12 : 0.24, at: when }) }
    t.loop(() => { at = Math.floor((a.currentTime - from) / step); if (at > end) { at = -1; draw(); tell(); return false } draw(); return true })
  }
  t.canvas.style.cursor = 'pointer'
  t.drag({ down([px, py]) { const a = (Math.atan2(py - CY, px - CX) + TAU / 4 + TAU) % TAU; if (Math.hypot(px - CX, py - CY) > 230) return false; start = Math.round((a / TAU) * CYCLE) % CYCLE; change(); return false } })
  draw(); tell()
  return t.done(
    pick('How long is the phrase?', [['3', '3'], ['4', '4'], ['5', '5'], ['7', '7'], ['9', '9']], '5', v => { len = +v; change() }), pick('How often is it danced?', [['3', 'Three times'], ['5', 'Five times']], '3', v => { times = +v; change() }),
    knob('Gap between them', { min: 0, max: 6, value: gap, show: v => (v ? `${v} pulse${v > 1 ? 's' : ''}` : 'none'), on: v => { gap = v; change() } }),
    row(press('Play', play, true), press('Where must it start?', () => { start = right(); change() })), note('Click anywhere on the ring to choose the pulse the first stroke falls on.'))
}
