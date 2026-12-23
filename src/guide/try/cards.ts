import { box, H, note, pick, press, row, table, W, write } from './kit'

/**
 * A figure woven in with an extra thread. Each row of the squared paper
 * becomes one card, and a hole in the card lifts one warp thread. The extra
 * thread may run right across the back and be cut away afterwards, or go
 * back and forth under its own figure from a small bobbin, as in jamdani.
 */
const MAID = ['......xxxx......', '.....xxxxxx.....', '......xxxx......', '.....xxxxxx.....', '......xxxx......', '.......xx.......', '......xxxx......', '.....xxoxxx.....', '......xxxxx.....', '......xxxx......', '.......xx.......', '...xxxxxxxxxx...', '..xx.xxxxxx.xx..', '..xx.xxxxxx..xx.', '..xx.xxxxxx.xx..', '...xxxxxxxxxx...', '....xxxxxxxx....', '....xx.xx.xx....', '...xxx.xx.xxx...', '...xxxxxxxxxx...', '..xxx.xxxx.xxx..', '..xxxxxxxxxxxx..', '.xxx.xx..xx.xxx.', '.xxxxxxxxxxxxxx.', '.....xx..xx.....', '....xxx..xxx....']
const MANGO = ['................', '...........xx...', '............xx..', '.............xx.', '........xxxx..x.', '......xxxxxxx.x.', '.....xxx...xxxx.', '....xxx.....xxx.', '...xxx..x....xx.', '...xx..xxx...xx.', '..xxx.xx.xx.xxx.', '..xx..x.x.x..xx.', '..xx.xx.x.xx.xx.', '..xx..x.x.x..xx.', '..xxx.xx.xx.xxx.', '...xx..xxx..xx..', '...xxx..x..xxx..', '....xxx...xxx...', '.....xxxxxxx....', '.......xxx......', '........x.......', '......x.x.x.....', '.....xxxxxxx....', '......xxxxx.....', '................', '................']
const N = 16, ROWS = 26, C = 14.6, PX = 26, PY = 30, CX0 = 306, S = 7
export function cards(first: 'maid' | 'mango' = 'maid'): HTMLElement {
  const t = table('Squared paper on the left, the cloth on the right', '#e9e1cf'), { x } = t
  const read = (m: string[]) => m.map(r => [...r].map(c => c === 'x')); let cell = read(first === 'maid' ? MAID : MANGO), way: 'float' | 'bobbin' = first === 'maid' ? 'float' : 'bobbin', side: 'front' | 'back' = 'front', at = ROWS, cut = false
  const GROUND = first === 'maid' ? '#1f5a4c' : '#f0e8d6', DARK = first === 'maid' ? '#184639' : '#dccfb4', GOLD = first === 'maid' ? '#dba53a' : '#b3392d'
  /** Two figures side by side, to show what the thread does between them. */
  function draw() {
    x.fillStyle = '#e9e1cf'; x.fillRect(0, 0, W, H); x.fillStyle = '#fbf8ee'; box(x, PX - 8, PY - 8, N * C + 16, ROWS * C + 16, 3); x.fill()
    const now = at < ROWS ? ROWS - 1 - at : -1
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < N; i++) if (cell[j][i]) { x.fillStyle = j === now ? '#d4611f' : '#b3452a'; x.fillRect(PX + i * C, PY + j * C, C, C) }
    x.strokeStyle = 'rgb(70 110 150 / .38)'; x.lineWidth = 0.7; for (let i = 0; i <= N; i++) { x.beginPath(); x.moveTo(PX + i * C, PY); x.lineTo(PX + i * C, PY + ROWS * C); x.stroke() } for (let j = 0; j <= ROWS; j++) { x.beginPath(); x.moveTo(PX, PY + j * C); x.lineTo(PX + N * C, PY + j * C); x.stroke() }
    if (now >= 0) { x.strokeStyle = '#d4611f'; x.lineWidth = 2; x.strokeRect(PX, PY + now * C, N * C, C) }
    /* The cloth. */
    const cw = 41, ch = ROWS + 8, top = 30; x.save(); x.beginPath(); x.rect(CX0, top, cw * S, ch * S); x.clip()
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const pick2 = ch - 5 - j, fj = ROWS - 1 - pick2, row0 = fj >= 0 && fj < ROWS ? cell[fj] : null, k = i - 3, a = k >= 0 && k < N, b = k - 19 >= 0 && k - 19 < N, on = row0 && ((a && row0[k]) || (b && row0[k - 19])), woven = pick2 <= at || pick2 < 0
      const X = CX0 + i * S, Y = top + j * S; if (!woven) { x.fillStyle = i % 2 ? GROUND : DARK; x.fillRect(X, Y, S - 0.8, S + 0.2); continue }
      x.fillStyle = (i + j) % 2 ? GROUND : DARK; x.fillRect(X, Y, S, S); if (!row0) continue
      const xs = row0.flatMap((v, q) => (v ? [q] : [])), lo = xs[0], hi = xs[xs.length - 1], mirror = side === 'back' ? cw - 1 - i : i, mk = mirror - 3, ma = mk >= 0 && mk < N, mb = mk - 19 >= 0 && mk - 19 < N, mo = (ma && row0[mk]) || (mb && row0[mk - 19])
      if (side === 'front') { if (on) { x.fillStyle = GOLD; x.fillRect(X, Y + 0.4, S, S - 0.9); x.fillStyle = 'rgb(255 255 255 / .2)'; x.fillRect(X, Y + 0.9, S, 1) } }
      else if (xs.length) { const inFig = (ma && mk >= lo && mk <= hi) || (mb && mk - 19 >= lo && mk - 19 <= hi), between = way === 'float' && !cut; if (mo) { x.fillStyle = GOLD; x.globalAlpha = 0.34; x.fillRect(X, Y + 1, S, S - 2); x.globalAlpha = 1 } else if (between || (inFig && !(cut && way === 'float'))) { x.strokeStyle = GOLD; x.lineWidth = 2.1; x.beginPath(); x.moveTo(X - 0.5, Y + S / 2 + Math.sin(i * 0.7 + j) * 0.8); x.lineTo(X + S + 0.5, Y + S / 2 + Math.sin(i * 0.7 + 0.7 + j) * 0.8); x.stroke() } else if (cut && way === 'float' && ((ma || mb) && (row0[(mk % 19) - 1] || row0[(mk % 19) + 1]))) { x.strokeStyle = GOLD; x.lineWidth = 1.4; x.beginPath(); x.moveTo(X + 1, Y + 1); x.lineTo(X + 3, Y + 4); x.stroke() } }
    }
    if (at < ROWS) { const y = top + (ch - 5 - at) * S; x.fillStyle = '#8a5a30'; x.fillRect(CX0, y - 9, cw * S, 7); const r0 = now >= 0 ? cell[now] : []; const xs = r0.flatMap((v, q) => (v ? [q] : [])); if (xs.length) for (const o of way === 'float' ? [(at * 13) % 38] : [3 + (at % 2 ? xs[0] : xs[xs.length - 1]), 22 + (at % 2 ? xs[0] : xs[xs.length - 1])]) { x.fillStyle = GOLD; box(x, CX0 + o * S - 9, y - 3, 22, 7, 3.5); x.fill(); x.strokeStyle = '#5b3a1c'; x.lineWidth = 1; x.stroke() } }
    x.restore()
    /* The card for this row. */
    const show = now >= 0 ? cell[now] : cell[12]; if (now >= 0) { x.fillStyle = '#c9a671'; box(x, CX0, 332 + 4, 285, 34, 3); x.fill(); for (let i = 0; i < N; i++) { x.fillStyle = show[i] ? '#4a2f16' : 'rgb(74 47 22 / .16)'; x.beginPath(); x.arc(CX0 + 16 + i * 16.8, 353, show[i] ? 5 : 2, 0, 7); x.fill() } write(x, `Card ${ROWS - now} of ${ROWS}. Every hole lifts one thread.`, CX0, 388, { size: 13.5 }) }
    else { const used = cell.reduce((n, r) => { const q = r.flatMap((v, k) => (v ? [k] : [])); return n + (q.length ? (way === 'float' ? 41 : (q[q.length - 1] - q[0] + 1) * 2) : 0) }, 0), seen = cell.flat().filter(Boolean).length * 2; write(x, 'Extra thread used', CX0, 352, { size: 14, bold: true }); x.fillStyle = 'rgb(60 30 10 / .13)'; box(x, CX0, 360, 285, 12, 6); x.fill(); x.fillStyle = '#c9a671'; box(x, CX0, 360, Math.max(12, (285 * used) / 1066), 12, 6); x.fill(); x.fillStyle = '#b3452a'; box(x, CX0, 360, Math.max(12, (285 * seen) / 1066), 12, 6); x.fill(); write(x, `${Math.round((100 * seen) / Math.max(1, used))} of every 100 parts can be seen from the front`, CX0, 390, { size: 13.5 }) }
    write(x, side === 'front' ? 'The right side' : 'The back', CX0 + cw * S, 22, { size: 13.5, mid: 'right' }); write(x, 'The drawing', PX - 8, 16, { size: 13.5 })
  }
  const told = () => t.say(way === 'float' ? (side === 'front' ? 'One shuttle carried the extra thread from edge to edge. Turn it over and see where it went.' : cut ? 'Cut away by hand with scissors. It is light now, but the ends are loose, and what was cut is wasted.' : 'Between the figures the thread hangs loose in long floats. They would catch on every ring and every button, so they are cut away.') : side === 'front' ? 'Each figure had a small bobbin of its own. Turn it over.' : 'Almost as neat as the front. The thread turns round at the edge of the figure, so nothing hangs loose and nothing is wasted. It takes far longer.')
  const run = () => { at = 0; cut = false; side = 'front'; faces.set('front'); let clock = 0; t.say('Row by row. A hole in the card, a raised thread, and the coloured one slips under.'); t.loop(dt => { clock += dt * 4.6; at = Math.min(ROWS, Math.floor(clock)); draw(); if (at >= ROWS) { told(); return false } return true }) }
  const faces = pick('Look at', [['front', 'The right side'], ['back', 'The back']], 'front', v => { side = v; at = ROWS; t.loop(() => false); draw(); told() })
  let put = true; const where = (p: [number, number]): [number, number] | null => { const i = Math.floor((p[0] - PX) / C), j = Math.floor((p[1] - PY) / C); return i >= 0 && j >= 0 && i < N && j < ROWS ? [i, j] : null }
  t.drag({ down(p) { const w = where(p); if (!w) return false; put = !cell[w[1]][w[0]]; cell[w[1]][w[0]] = put; at = ROWS; draw() }, move(p) { const w = where(p); if (w) { cell[w[1]][w[0]] = put; draw() } } })
  draw(); t.canvas.style.cursor = 'crosshair'; t.say(first === 'maid' ? 'The milkmaid of Siddipet on squared paper. Change her if you like, and weave.' : 'A mango on squared paper. Change it if you like, and weave.')
  return t.done(pick('The extra thread goes', [['float', 'From edge to edge'], ['bobbin', 'Back and forth under each figure']], way, v => { way = v; cut = false; at = ROWS; t.loop(() => false); draw(); told() }), faces, row(press('Weave it', run, true), press('Cut the floats', () => { if (way === 'bobbin') { t.say('There is nothing to cut here.'); return } cut = true; side = 'back'; faces.set('back'); at = ROWS; draw(); told() })), row(press('Milkmaid', () => { cell = read(MAID); at = ROWS; draw() }), press('Mango', () => { cell = read(MANGO); at = ROWS; draw() }), press('Empty paper', () => { cell = read(MAID.map(r => r.replace(/x/g, '.'))); at = ROWS; draw(); t.say('Draw something of your own.') })), note('Click a square to fill it or clear it.'))
}
