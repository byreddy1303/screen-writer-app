import { trace, type State } from './mirror'
import { dice, H, knob, note, press, row, table, W, write } from './kit'

type P = [number, number]
/** A muggu to play with. What makes one line or many is in mirror.ts. */
export function oneline(): HTMLElement {
  const t = table('A muggu drawn round dots', '#6a4632'), { x } = t; let nx = 4, ny = 3, across: State[] = [], down: State[] = [], shown = 1, clock = 0
  const S = () => Math.min(92, 372 / Math.max(ny, 1), 470 / nx), ox = () => W / 2 - ((nx - 1) * S()) / 2, oy = () => 208 - ((ny - 1) * S()) / 2
  const grit = (() => { const r = dice(17); return Array.from({ length: 1300 }, () => [r() * W, r() * H, r()] as const) })(), CHALK = ['#fffaf0', '#ffd166', '#ff8fa3', '#8ecae6', '#b5e48c', '#f4a261', '#cdb4db', '#80ed99']
  const reset = () => { across = Array(nx * ny).fill(0); down = Array(nx * ny).fill(0) }
  const stateOf = (cell: number, side: number): State => { const i = cell % nx, j = Math.floor(cell / nx); return side === 1 ? (i < nx - 1 ? across[cell] : 1) : side === 3 ? (i ? across[cell - 1] : 1) : side === 2 ? (j < ny - 1 ? down[cell] : 1) : j ? down[cell - nx] : 1 }
  /** One arc as points, leaning to suit what happens at each of its ends. */
  const arcOf = (cell: number, arc: number): P[] => {
    const s = S(), cx = ox() + (cell % nx) * s, cy = oy() + Math.floor(cell / nx) * s, DIR: P[] = [[0, -1], [1, 0], [0, 1], [-1, 0]], g = s * 0.115
    const end = (side: number, other: number): [P, P] => { const d = DIR[side], o = DIR[other], st = stateOf(cell, side), m: P = [cx + (d[0] * s) / 2, cy + (d[1] * s) / 2]; return st === 0 ? [m, [(o[0] - d[0]) * 0.7071, (o[1] - d[1]) * 0.7071]] : st === 1 ? [[m[0] - d[0] * g, m[1] - d[1] * g], o] : [[m[0] + o[0] * g, m[1] + o[1] * g], [-d[0], -d[1]]] }
    const [a, ta] = end(arc, (arc + 1) % 4), [b, tb] = end((arc + 1) % 4, arc), k = s * 0.3, c1: P = [a[0] + ta[0] * k, a[1] + ta[1] * k], c2: P = [b[0] + tb[0] * k, b[1] + tb[1] * k]
    return Array.from({ length: 13 }, (_, i) => { const u = i / 12, v = 1 - u; return [v ** 3 * a[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u ** 3 * b[0], v ** 3 * a[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u ** 3 * b[1]] })
  }
  const all = () => trace(nx, ny, across, down)
  function draw() {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#74503a'); g.addColorStop(1, '#5c3b29'); x.fillStyle = g; x.fillRect(0, 0, W, H); for (const [a, b, s] of grit) { x.fillStyle = s > 0.5 ? 'rgb(255 230 190 / .07)' : 'rgb(20 8 0 / .13)'; x.fillRect(a, b, 1 + s * 2, 1 + s) }
    const ls = all(), s = S(); ls.forEach((l, i) => { const pts = l.flatMap(q => { const p = arcOf(q.cell, q.arc); return q.back ? [...p].reverse() : p }), n = Math.ceil(pts.length * shown); x.beginPath(); pts.slice(0, n).forEach(p => x.lineTo(...p)); if (shown === 1) x.closePath(); x.strokeStyle = ls.length === 1 ? CHALK[0] : CHALK[i % 8]; x.globalAlpha = 0.28; x.lineWidth = 8; x.stroke(); x.globalAlpha = 1; x.lineWidth = 3.6; x.stroke(); if (shown < 1 && n) { const p = pts[n - 1]; for (let k = 0; k < 7; k++) { x.fillStyle = 'rgb(255 250 240 / .7)'; x.fillRect(p[0] + (Math.random() - 0.5) * 9, p[1] + (Math.random() - 0.5) * 9, 1.8, 1.8) } } })
    x.fillStyle = '#fffaf0'; for (let c = 0; c < nx * ny; c++) { x.beginPath(); x.arc(ox() + (c % nx) * s, oy() + Math.floor(c / nx) * s, 4.2, 0, 7); x.fill() }
    write(x, ls.length === 1 ? 'One line' : `${ls.length} lines`, 24, 424, { size: 23, bold: true, color: ls.length === 1 ? '#ffd166' : '#f3e2c7' }); write(x, `${nx} dots across, ${ny} down`, 596, 424, { size: 15, mid: 'right', color: '#d9bd9a' })
  }
  const plain = () => across.every(v => !v) && down.every(v => !v)
  const tell = () => { const n = all().length; t.say(n === 1 ? (plain() ? `${nx} and ${ny} have no common divisor, so a single line goes round every dot and comes home.` : 'One line round every dot. You could draw it without lifting your hand, and grandmothers do.') : plain() ? `${n} separate lines, because ${n} is the largest number that divides both ${nx} and ${ny}. Click where two lines cross, and see what happens.` : `${n} lines. Change a crossing where two different colours meet, and they become one.`) }
  const change = () => { shown = 1; t.loop(() => false); draw(); tell() }
  t.canvas.style.cursor = 'pointer'; t.drag({ down([px, py]) { const s = S(); let best = 18, hit: (() => void) | null = null; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = j * nx + i, cx = ox() + i * s, cy = oy() + j * s; if (i < nx - 1) { const d = Math.hypot(px - cx - s / 2, py - cy); if (d < best) { best = d; hit = () => { across[c] = ((across[c] + 1) % 3) as State } } } if (j < ny - 1) { const d = Math.hypot(px - cx, py - cy - s / 2); if (d < best) { best = d; hit = () => { down[c] = ((down[c] + 1) % 3) as State } } } } if (hit) { (hit as () => void)(); change() } return false } })
  /** Join lines until only one is left, keeping the pattern the same on both sides where that works. */
  const solve = () => { for (let go = 0; go < 400 && all().length > 1; go++) { const i = Math.floor(Math.random() * nx), j = Math.floor(Math.random() * ny), c = j * nx + i, wide = Math.random() < 0.5, set = wide ? across : down; if (wide ? i >= nx - 1 : j >= ny - 1) continue; const was = set[c], n = all().length; set[c] = (Math.random() < 0.5 ? 1 : 2) as State; if (all().length >= n) set[c] = was } change() }
  const play = () => { shown = 0; clock = 0; const n = all().reduce((q, l) => Math.max(q, l.length), 0), secs = Math.min(9, 1.6 + n * 0.13); t.say('White powder between thumb and finger, and the hand never stops.'); t.loop(dt => { clock += dt; shown = Math.min(1, clock / secs); draw(); if (shown === 1) { tell(); return false } return true }) }
  reset(); draw(); tell()
  return t.done(knob('Dots across', { min: 1, max: 7, value: nx, on: v => { nx = v; reset(); change() } }), knob('Dots down', { min: 1, max: 5, value: ny, on: v => { ny = v; reset(); change() } }), row(press('Draw it', play, true), press('Make it one line', solve)), row(press('Clear the changes', () => { reset(); change() })), note('Click a place where two lines cross. The first click parts them, the second joins them the other way, the third lets them cross again.'), note('Before you press anything: can you find two numbers of dots that give one line, and two that give three?'))
}
