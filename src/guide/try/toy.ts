import { box, dice, H, mix, note, press, row, strike, table, W, write } from './kit'

/**
 * An elephant from ten pieces of wood. Each piece has its grain, and wood is
 * many times stronger along it than across. Turn the grain, let the elephant
 * fall off the shelf, and see which pieces hold.
 */
interface Part { n: string; ax: number; need: number; c: [number, number]; p: Path2D; paint: string; leg?: number }
const D = Math.PI / 180, STRONG = 12, SHELF = 262, FLOOR = 398, MX = 304
const way = (d: string) => new Path2D(d)
const leg = (x: number) => way(`M${x - 18} -112 L${x + 18} -112 L${x + 15} -14 Q${x + 20} -2 ${x + 19} 0 L${x - 19} 0 Q${x - 20} -2 ${x - 15} -14 Z`)
/** From the back to the front. `ax` is the way a piece is long, and `need` is how much it has to bear, being thin. */
const PARTS = (): Part[] => [
  { n: 'a far leg', ax: 90, need: 1.5, c: [-46, -56], p: leg(-46), paint: '#162022', leg: -1 }, { n: 'a far leg', ax: 90, need: 1.5, c: [88, -56], p: leg(88), paint: '#162022', leg: 1 },
  { n: 'the tail', ax: 78, need: 2.9, c: [112, -108], p: way('M100 -150 Q122 -128 112 -72 L120 -58 L104 -60 Q108 -120 94 -140 Z'), paint: '#1f2c2e' },
  { n: 'the body', ax: 0, need: 0.8, c: [6, -138], p: way('M-100 -134 Q-104 -196 -30 -200 Q60 -206 98 -172 Q116 -142 100 -104 Q40 -82 -40 -86 Q-98 -90 -100 -134 Z'), paint: '#1f2c2e' },
  { n: 'a near leg', ax: 90, need: 1.5, c: [-76, -56], p: leg(-76), paint: '#1f2c2e', leg: -1 }, { n: 'a near leg', ax: 90, need: 1.5, c: [58, -56], p: leg(58), paint: '#1f2c2e', leg: 1 },
  { n: 'the trunk', ax: 88, need: 2.1, c: [-160, -98], p: way('M-172 -168 Q-184 -96 -172 -44 Q-166 -26 -144 -32 L-146 -44 Q-156 -42 -156 -56 Q-158 -104 -134 -146 Z'), paint: '#1f2c2e' },
  { n: 'the tusk', ax: 157, need: 2, c: [-172, -126], p: way('M-146 -146 Q-172 -118 -204 -118 Q-176 -106 -142 -126 Z'), paint: '#f5efe0' },
  { n: 'the head', ax: 90, need: 0.55, c: [-134, -174], p: way('M-88 -180 Q-92 -222 -134 -222 Q-178 -218 -178 -172 Q-174 -136 -138 -130 Q-92 -136 -88 -180 Z'), paint: '#1f2c2e' },
  { n: 'the ear', ax: 88, need: 1.3, c: [-104, -166], p: way('M-128 -200 Q-84 -216 -78 -176 Q-76 -140 -104 -122 Q-124 -140 -124 -164 Z'), paint: '#2f4042' },
]
/** Hankinson's sum: how strong wood is when the grain lies at an angle to the pull. */
export const strength = (grain: number, axis: number) => { const s = Math.sin((grain - axis) * D) ** 2; return STRONG / (STRONG * s + 1 - s) }
export function toy(): HTMLElement {
  const t = table('An elephant of ten pieces, on a shelf', '#dfe5dc'), { x } = t, parts = PARTS(); let grain = parts.map(() => 0), y = SHELF, state: 'shelf' | 'fall' | 'down' = 'shelf', broken: number[] = [], painted = 0, clock = 0, vy = 0
  const loose = parts.map(() => ({ x: 0, y: 0, r: 0 })); let sink = 0
  const holds = (i: number) => strength(grain[i], parts[i].ax) >= parts[i].need
  function one(i: number) {
    const p = parts[i], o = loose[i]; x.save(); x.translate(MX + o.x, y + o.y + (broken.includes(i) ? 0 : sink))
    const splay = p.leg && sink && !broken.includes(i) ? p.leg * (sink / 86) * 1.15 : 0, hub: [number, number] = splay ? [p.c[0], -108] : p.c
    x.translate(...hub); x.rotate(o.r + splay); x.translate(-hub[0], -hub[1])
    x.fillStyle = '#efe2c4'; x.fill(p.p); x.save(); x.clip(p.p); x.translate(...p.c); x.rotate(grain[i] * D); x.strokeStyle = 'rgb(150 104 52 / .55)'; x.lineWidth = 1.1; const r = dice(i * 31 + 5)
    for (let k = -120; k <= 120; k += 6) { const w = (r() - 0.5) * 5; x.beginPath(); x.moveTo(-130, k); x.bezierCurveTo(-40, k + w, 40, k - w, 130, k); x.stroke() } x.restore()
    if (painted > 0) { x.save(); x.globalAlpha = painted; x.fillStyle = p.paint; x.fill(p.p); if (p.n === 'the body') cloth(); if (p.n === 'the head') { x.fillStyle = '#fff'; x.beginPath(); x.ellipse(-146, -178, 7, 5, 0, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(-147, -178, 2.6, 0, 7); x.fill(); x.strokeStyle = '#e8b53c'; x.lineWidth = 2; x.beginPath(); x.arc(-140, -200, 9, 0.2, 5.6); x.stroke() } x.restore() }
    x.strokeStyle = 'rgb(70 44 20 / .75)'; x.lineWidth = 1.3; x.stroke(p.p); x.restore()
  }
  function cloth() { x.save(); x.clip(parts[3].p); x.fillStyle = '#c12f2a'; x.fillRect(-48, -204, 96, 104); x.strokeStyle = '#e8b53c'; x.lineWidth = 4; x.strokeRect(-46, -206, 92, 104); x.fillStyle = '#f0cf6a'; for (let a = -36; a < 44; a += 18) for (let b = -188; b < -108; b += 18) { x.save(); x.translate(a, b); x.rotate(Math.PI / 4); x.fillRect(-3, -3, 6, 6); x.restore() } x.restore() }
  function draw() {
    x.fillStyle = '#dfe5dc'; x.fillRect(0, 0, W, H); x.fillStyle = '#c4ccbd'; x.fillRect(0, FLOOR, W, H - FLOOR); x.fillStyle = 'rgb(40 50 30 / .14)'; x.beginPath(); x.ellipse(MX, FLOOR + 6, 150, 9, 0, 0, 7); x.fill()
    if (state === 'shelf') { x.fillStyle = '#7b5230'; box(x, 104, SHELF, 344, 13, 2); x.fill(); x.fillStyle = 'rgb(0 0 0 / .18)'; x.fillRect(104, SHELF + 13, 344, 4) }
    parts.forEach((_, i) => one(i))
    write(x, 'How strong it is', 482, 34, { size: 14, bold: true }); const seen: [string, number[]][] = [['trunk', [6]], ['tusk', [7]], ['ear', [9]], ['tail', [2]], ['legs', [0, 1, 4, 5]], ['body', [3]], ['head', [8]]]
    seen.forEach(([n, l], k) => { const s = Math.min(...l.map(i => strength(grain[i], parts[i].ax))) / STRONG, ok = l.every(holds), yy = 60 + k * 27; write(x, n, 482, yy, { size: 13.5 }); x.fillStyle = 'rgb(60 50 30 / .13)'; x.fillRect(522, yy - 10, 60, 11); x.fillStyle = ok ? '#2f7d4a' : '#b4432c'; x.fillRect(522, yy - 10, 60 * s, 11); write(x, `${Math.round(s * 100)}`, 612, yy, { size: 13, mid: 'right' }) })
    write(x, '100 is along the grain', 482, 254, { size: 12.5, color: '#6b6250' })
  }
  const names = (l: number[]) => { const legs = l.filter(i => parts[i].leg).length, rest = l.filter(i => !parts[i].leg).map(i => parts[i].n), all = [...rest, ...(legs ? [legs === 1 ? 'a leg' : `${['', '', 'two', 'three', 'four'][legs]} legs`] : [])]; return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` }
  const reset = (say?: string) => { state = 'shelf'; y = SHELF; broken = []; painted = 0; sink = 0; vy = 0; for (const o of loose) o.x = o.y = o.r = 0; draw(); if (say) t.say(say) }
  const fall = () => {
    if (state !== 'shelf') reset(); state = 'fall'; vy = 0; clock = 0; const lost = parts.map((_, i) => i).filter(i => !holds(i)), speed = lost.map((_, k) => ({ x: (parts[lost[k]].c[0] < -20 ? -1 : 1) * mix(40, 120, dice(k * 13 + 3)()), y: -mix(60, 150, dice(k * 17 + 9)()), r: mix(-5, 5, dice(k * 23 + 1)()) }))
    t.loop(dt => {
      clock += dt
      if (y < FLOOR) { vy += 1500 * dt; y = Math.min(FLOOR, y + vy * dt); if (y >= FLOOR) { broken = lost; clock = 0; strike({ f: 170, len: 0.16, loud: 0.45, snap: lost.length ? 0.35 : 0.12, bright: 1700 }); lost.slice(0, 5).forEach((_, k) => strike({ f: 520 + k * 70, len: 0.05, loud: 0.12, snap: 0.3, bright: 3400, at: 0.03 + k * 0.05 })) } draw(); return true }
      let moving = false; const legs = lost.filter(i => parts[i].leg).length; if (legs && sink < 86) { sink = Math.min(86, sink + 420 * dt); moving = true }
      lost.forEach((i, k) => { const v = speed[k], o = loose[i], low = 12 - parts[i].c[1] - 26; if (o.y < low || v.y < 0) { v.y += 900 * dt; o.x += v.x * dt; o.y = Math.min(low, o.y + v.y * dt); o.r += v.r * dt; moving = true } })
      if (!lost.length) { painted = Math.min(1, Math.max(0, (clock - 0.5) / 1.4)); if (painted < 1) moving = true }
      draw(); if (moving) return true; state = 'down'
      t.say(lost.length ? `Snapped: ${names(lost)}. There the grain ran across, or nearly.` : 'It holds. Every thin piece has its grain running along it, so it may be painted now.'); return false
    })
  }
  t.canvas.style.cursor = 'pointer'
  t.canvas.addEventListener('click', e => {
    if (state === 'fall') return; if (state === 'down') { reset('Back on the shelf. Tap a piece to turn its grain.'); return }
    const [px, py] = t.at(e as PointerEvent); x.save(); x.translate(MX, y); let hit = -1; parts.forEach((p, i) => { if (x.isPointInPath(p.p, px * 2, py * 2)) hit = i }); x.restore(); if (hit < 0) return
    grain[hit] = (grain[hit] + 45) % 180; strike({ f: 640, len: 0.04, loud: 0.12, snap: 0.05 }); draw(); const s = strength(grain[hit], parts[hit].ax) / STRONG
    t.say(`${parts[hit].n[0].toUpperCase()}${parts[hit].n.slice(1)}: ${Math.round(s * 100)} out of 100. ${s > 0.6 ? 'The grain runs along it.' : s > 0.14 ? 'The grain lies aslant.' : 'The grain runs across it, and there it splits.'}`)
  })
  const all = (g: number, say: string) => { grain = parts.map(() => g); reset(say) }
  draw(); t.say('Now all the grain lies flat, as in one lying block. Let it fall, and see what happens.')
  return t.done(row(press('Let it fall', fall, true), press('Back on the shelf', () => { if (state !== 'fall') reset('Tap a piece to turn its grain by an eighth of a circle.') })), row(press('One lying block', () => { if (state !== 'fall') all(0, 'One block, lying down. The back is strong, and everything that hangs down is weak.') }), press('One standing block', () => { if (state !== 'fall') all(90, 'One block, standing. That helps the legs. But it has to be as wide as the elephant is long, and most of it ends up as chips.') })), note('Tap a piece to turn its grain. How strong it is comes from Hankinson’s formula of 1921. That wood is twelve times as strong along the grain as across is our own round figure.'))
}
