import { arrow, box, H, hold, knob, note, pick, press, row, table, W, write } from './kit'

/**
 * Three ways of bridging a gap in stone. A beam bends, so its underside is
 * pulled apart, which stone hates; brackets shorten the gap; an arch is only
 * ever squeezed, but pushes its feet outwards. Worked out for a granite beam
 * 60 cm wide and 42 cm deep that breaks at a pull of 7 N/mm².
 */
type Kind = 'beam' | 'bracket' | 'arch'
const M = 60, FLOOR = 392, TOP = 200, MID = 310, B = 0.6, D = 0.42, WEIGHT = B * D * 26, BREAK = 7000
export function span(): HTMLElement {
  const t = table('Stone laid across a gap', '#ece6d6'), { x } = t
  let kind: Kind = 'beam', wide = 2.4, herd = 1, wall = false, broke = 0, why: 'crack' | 'push' | null = null
  const load = () => herd * 40
  /** The most the middle has to bear, in kNm, and how near to breaking that is. */
  const bend = () => { const l = Math.max(0.6, wide - (kind === 'bracket' ? 1.1 : 0)); return (WEIGHT * l * l) / 8 + (load() * l) / 6 }
  const pull = () => bend() / ((B * D * D) / 6) / BREAK, rise = () => Math.min(1.9, wide * 0.42)
  const push = () => ((WEIGHT * wide * wide) / 8 + (load() * wide) / 6) / rise(), steady = () => { const v = load() / 2 + 40; return wall ? 900 : (v * 0.32) / 2.6 }
  const near = () => (kind === 'arch' ? (push() * 1) / steady() : pull())
  const elephant = (cx: number, y: number, s: number, tilt = 0) => {
    x.save(); x.translate(cx, y); x.rotate(tilt); x.scale(s, s); x.fillStyle = '#7b7772'
    x.beginPath(); x.moveTo(-26, -8); x.bezierCurveTo(-29, -34, -12, -40, 4, -38); x.bezierCurveTo(10, -46, 27, -46, 30, -33); x.bezierCurveTo(34, -24, 33, -12, 38, -5); x.bezierCurveTo(39, -1, 34, 0, 33, -4); x.bezierCurveTo(29, -10, 27, -16, 22, -18); x.bezierCurveTo(20, -13, 17, -10, 14, -10); x.lineTo(14, 0); x.lineTo(4, 0); x.lineTo(4, -11); x.lineTo(-9, -11); x.lineTo(-9, 0); x.lineTo(-19, 0); x.lineTo(-20, -12); x.closePath(); x.fill()
    x.strokeStyle = '#7b7772'; x.lineWidth = 2; x.beginPath(); x.moveTo(-26, -22); x.quadraticCurveTo(-32, -16, -30, -8); x.stroke()
    x.fillStyle = '#6a6661'; x.beginPath(); x.moveTo(9, -39); x.bezierCurveTo(0, -36, 1, -20, 10, -17); x.bezierCurveTo(18, -20, 20, -34, 9, -39); x.fill(); x.fillStyle = '#2b2723'; x.beginPath(); x.arc(25, -32, 1.5, 0, 7); x.fill(); x.strokeStyle = '#f3ead8'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(25, -21); x.quadraticCurveTo(33, -17, 36, -22); x.stroke()
    x.fillStyle = '#b1452d'; box(x, -14, -42, 20, 9, 2); x.fill(); x.fillStyle = '#d9a441'; x.fillRect(-14, -36, 20, 2.4); x.restore()
  }
  const stone = (c = '#a3988b') => { x.fillStyle = c; x.strokeStyle = 'rgb(50 35 20 / .45)'; x.lineWidth = 1 }
  function draw() {
    const half = (wide * M) / 2, fall = hold(broke), dead = why !== null, n = hold(near())
    x.fillStyle = '#ece6d6'; x.fillRect(0, 0, W, H); x.fillStyle = '#c9ae85'; x.fillRect(0, FLOOR, W, H); x.fillStyle = '#b89a6f'; x.fillRect(0, FLOOR + 14, W, H)
    const lean = why === 'push' ? fall * fall * 1.2 : 0
    for (const s of [-1, 1]) {
      if (kind === 'arch' && wall) { stone('#b7a893'); box(x, MID + s * (half + 34) - (s < 0 ? 70 : 0), TOP + 22, 70, FLOOR - TOP - 22, 1); x.fill(); x.stroke() }
      x.save(); x.translate(MID + s * (half + 17 + (s > 0 ? 17 : 17)), FLOOR); x.rotate(s * lean); x.translate(-s * 17, 0); stone('#9a8f83'); box(x, -17, TOP - FLOOR, 34, FLOOR - TOP, 1); x.fill(); x.stroke(); stone('#8b8075'); box(x, -22, -12, 44, 12, 1); x.fill()
      if (kind !== 'arch') { box(x, -23, TOP - FLOOR, 46, 10, 1); x.fill() } x.restore()
    }
    if (kind === 'arch') {
      const n2 = 11, r = rise() * M, cy = TOP
      for (let i = 0; i < n2; i++) {
        const a0 = Math.PI * (1 + i / n2), a1 = Math.PI * (1 + (i + 1) / n2), am = (a0 + a1) / 2, pt = (a: number, o: number) => [MID + Math.cos(a) * (half + o), cy + Math.sin(a) * (r + o)] as const
        const p = [pt(a0, 0), pt(a1, 0), pt(a1, 30), pt(a0, 30)], drop = why === 'push' ? Math.max(0, fall - Math.abs(i - 5) * 0.05) : 0
        x.save(); if (drop) { const cx2 = MID + Math.cos(am) * half, cy2 = cy + Math.sin(am) * r; x.translate(cx2, Math.min(FLOOR - 14 - (i % 3) * 9, cy2 + drop * drop * 560)); x.rotate(drop * (i - 5) * 0.35); x.translate(-cx2, -cy2) }
        stone(`rgb(${163 + n * 3} ${152 - n * 7} ${139 - n * 14})`); x.beginPath(); p.forEach(q => x.lineTo(...q)); x.closePath(); x.fill(); x.stroke(); x.restore()
      }
      if (!dead) for (const s of [-1, 1]) { const l = 16 + hold(push() / 160) * 52; arrow(x, MID + s * (half + 17), TOP + 34, MID + s * (half + 17 + l), TOP + 34, '#b3372a', 4) }
    } else {
      const th = D * M, over = half + 34, br = kind === 'bracket' ? 0.55 * M : 0
      if (br) for (const s of [-1, 1]) { stone('#94897c'); x.save(); x.translate(MID + s * (half + 17), 0); x.scale(s, 1); x.beginPath(); x.moveTo(17, TOP); x.lineTo(-17, TOP); x.lineTo(-17 - br, TOP); x.lineTo(-17 - br, TOP + 7); x.bezierCurveTo(-17 - br * 0.55, TOP + 10, -17 - br * 0.2, TOP + 22, -17, TOP + 34); x.lineTo(17, TOP + 34); x.closePath(); x.fill(); x.stroke(); x.restore() }
      const dip = Math.min(9, n * 7), y = TOP - th
      const part = (s: number) => { x.save(); if (why === 'crack') { x.translate(MID + s * over, TOP); x.rotate(-s * Math.min(1, fall * 1.15) * Math.min(1.15, Math.asin(Math.min(0.99, (FLOOR - TOP - 6) / over)))); x.translate(-(MID + s * over), -TOP) } x.beginPath(); x.moveTo(MID + s * over, y); x.quadraticCurveTo(MID + s * over * 0.45, y + dip, MID, y + dip); if (why === 'crack') { x.lineTo(MID + s * 3, y + dip + 9); x.lineTo(MID - s * 2, y + dip + 17) } x.lineTo(MID, TOP + dip); x.quadraticCurveTo(MID + s * over * 0.45, TOP + dip, MID + s * over, TOP); x.closePath(); stone('#a99d90'); x.fill(); const g = x.createRadialGradient(MID, TOP + dip, 2, MID, TOP + dip, 30 + over * 0.62); g.addColorStop(0, `rgb(200 40 20 / ${0.9 * n})`); g.addColorStop(1, 'rgb(200 40 20 / 0)'); x.fillStyle = g; x.fill(); const q = x.createRadialGradient(MID, y, 2, MID, y, 20 + over * 0.42); q.addColorStop(0, `rgb(40 80 140 / ${0.62 * n})`); q.addColorStop(1, 'rgb(40 80 140 / 0)'); x.fillStyle = q; x.fill(); x.strokeStyle = 'rgb(50 35 20 / .45)'; x.stroke(); x.restore() }
      part(-1); part(1)
      if (!dead && n > 0.7) { x.strokeStyle = '#3a1710'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(MID, TOP + dip); x.lineTo(MID + 2, TOP + dip - 9 * (n - 0.6) * 2.4); x.stroke() }
      if (!dead) { arrow(x, MID - 8, TOP + dip + 13, MID - 14 - n * 26, TOP + dip + 13, '#b3372a', 2.4); arrow(x, MID + 8, TOP + dip + 13, MID + 14 + n * 26, TOP + dip + 13, '#b3372a', 2.4) }
    }
    const crown = kind === 'arch' ? TOP - rise() * M - 30 : TOP - D * M
    if (kind === 'arch' && herd && !dead) { stone('#b8ad9f'); box(x, MID - herd * 25 - 6, crown - 8, herd * 50 + 12, 8, 1); x.fill() }
    for (let i = 0; i < herd; i++) { const cx = MID + (i - (herd - 1) / 2) * Math.min(50, (wide * M) / Math.max(2, herd - 0.6) + 14); const y = crown + (kind === 'arch' ? -8 : Math.min(9, n * 7)); elephant(cx + (dead ? (i - (herd - 1) / 2) * 16 * fall : 0), dead ? Math.min(FLOOR - (i % 2) * 5, y + fall * fall * 460) : y, 0.86, dead ? (i - (herd - 1) / 2) * 0.05 * fall : 0) }
    // How near it is to giving way.
    const [one, two] = kind === 'arch' ? ['How near the feet', 'are to sliding apart'] : ['How near the underside', 'is to cracking']; write(x, one, 14, 24, { size: 14, bold: true }); write(x, two, 14, 41, { size: 14, bold: true })
    x.fillStyle = 'rgb(90 60 30 / .14)'; box(x, 14, 54, 12, 300, 6); x.fill(); x.fillStyle = n > 0.99 ? '#b3372a' : n > 0.7 ? '#cf8a2d' : '#6d8f4e'; const tall = Math.max(12, 300 * n); box(x, 14, 354 - tall, 12, tall, 6); x.fill()
    x.strokeStyle = '#6b5a45'; x.lineWidth = 1; x.beginPath(); x.moveTo(MID - half, FLOOR + 24); x.lineTo(MID + half, FLOOR + 24); x.moveTo(MID - half, FLOOR + 19); x.lineTo(MID - half, FLOOR + 29); x.moveTo(MID + half, FLOOR + 19); x.lineTo(MID + half, FLOOR + 29); x.stroke(); x.fillStyle = '#b89a6f'; x.fillRect(MID - 27, FLOOR + 16, 54, 16); write(x, `${wide.toFixed(1)} m`, MID, FLOOR + 29, { size: 14, mid: true, color: '#3a2d22' })
  }
  const tell = () => { const n = near(); return kind === 'arch' ? (wall ? 'Every stone is squeezed between its neighbours, and stone loves that. The push goes sideways into the walls, and they don’t mind.' : n < 0.99 ? 'Squeezed all the way round. But see how it pushes the pillars outwards.' : '') : n < 0.35 ? 'The underside is being pulled apart, but only gently.' : n < 0.7 ? 'It bends, though you would never see it. Red is pulled, blue is squeezed.' : 'A hair crack has opened, at the bottom and in the middle. It always starts there.' }
  const settle = () => {
    if (why) { why = null; broke = 0 }
    if (near() < 0.99) { t.loop(() => false); draw(); t.say(tell()); return }
    why = kind === 'arch' ? 'push' : 'crack'; broke = 0; draw()
    t.say(why === 'push' ? 'The arch didn’t crack. It pushed its own legs apart. An arch needs something to lean against.' : `Cracked in the middle, from below. ${kind === 'beam' ? 'The elephants are fine. Bring the supports closer, or put brackets under it.' : 'Brackets shorten the gap, but the beam is still a beam.'}`)
    t.loop(dt => { broke += dt * 1.5; draw(); return broke < 1.1 })
  }
  const gap = knob('Distance between the supports', { min: 1.4, max: 6, step: 0.1, value: wide, show: v => `${v.toFixed(1)} m`, on: v => { wide = v; settle() } }), beasts = knob('Weight on top', { min: 0, max: 6, value: herd, show: v => (v ? `${v} elephant${v > 1 ? 's' : ''}, ${v * 4} tonnes` : 'nothing'), on: v => { herd = v; settle() } })
  const lean = pick('Beside the feet of the arch', [['no', 'Nothing'], ['yes', 'Thick walls']], 'no', v => { wall = v === 'yes'; settle() }); lean.hidden = true
  settle()
  return t.done(pick('How is the gap crossed?', [['beam', 'A beam'], ['bracket', 'A beam on brackets'], ['arch', 'An arch']], kind, v => { kind = v; lean.hidden = v !== 'arch'; settle() }), gap, beasts, lean, row(press('Set it up again', () => { wide = 2.4; herd = 1; gap.set(wide); beasts.set(herd); settle() })), note('Worked out for a granite beam 60 centimetres wide and 42 deep. Real stone hides flaws, so builders stayed well below the limit.'))
}
