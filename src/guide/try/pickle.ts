import { box, dice, H, hold, knob, mix, note, press, row, table, W, write } from './kit'

/**
 * A jar of avakaya through a year. Salt draws water out of the mango and
 * leaves too little for anything to live in; oil on top keeps out the air
 * that mould needs; a wet spoon undoes both. The numbers are rough ones, set
 * so that a household recipe comes out right.
 */
const L = 176, R = 444, TOP = 92, BOT = 410
export function pickle(): HTMLElement {
  const t = table('A jar of mango pickle, cut open', '#efe2c4'), { x } = t
  let salt = 15, oil = 1, wet = 0, day = 0, target = 0, spoil = 0
  const bits = (() => { const r = dice(14); return Array.from({ length: 58 }, (_, i) => [L + 26 + r() * (R - L - 52), BOT - 14 - Math.floor(i / 7) * 27 - r() * 12, r() * 6, 15 + r() * 10, r()] as const) })(), seeds = (() => { const r = dice(33); return Array.from({ length: 420 }, () => [L + 8 + r() * (R - L - 16), r(), r()] as const) })(), mould = (() => { const r = dice(52); return Array.from({ length: 26 }, () => [L + 22 + r() * (R - L - 44), r(), 10 + r() * 20] as const) })()
  /** 0 is safe, 1 is a jar to throw away, for this day. */
  const bad = () => { const live = hold((11 - salt) / 7) * 0.75 + hold((13 - salt) / 6) * 0.35, air = hold(1 - oil), damp = wet; return hold((live * 1.5 + air * 0.85 * hold((22 - salt) / 14) + damp * 0.75) * hold((day - 6) / 70) * 1.5) }
  const brine = () => hold(day / 6) * hold(salt / 12)
  function draw() {
    spoil = bad(); const soft = hold(day / 40), lid = TOP + 44 + brine() * 6 - oil * 4
    x.fillStyle = '#efe2c4'; x.fillRect(0, 0, W, H); x.fillStyle = '#c9a574'; x.fillRect(0, BOT + 8, W, H); x.fillStyle = '#b48e5e'; x.fillRect(0, BOT + 8, W, 5)
    x.fillStyle = '#f7f1e2'; x.beginPath(); x.moveTo(L + 34, 40); x.lineTo(R - 34, 40); x.lineTo(R - 30, 66); x.bezierCurveTo(R + 26, 92, R + 22, 150, R + 18, 250); x.bezierCurveTo(R + 16, 340, R + 6, BOT, R - 20, BOT + 10); x.lineTo(L + 20, BOT + 10); x.bezierCurveTo(L - 6, BOT, L - 16, 340, L - 18, 250); x.bezierCurveTo(L - 22, 150, L - 26, 92, L + 30, 66); x.closePath(); x.fill(); x.strokeStyle = '#b9a884'; x.lineWidth = 2; x.stroke()
    x.save(); x.beginPath(); x.moveTo(L + 48, 52); x.lineTo(R - 48, 52); x.lineTo(R - 44, 74); x.bezierCurveTo(R + 8, 98, R + 4, 150, R, 250); x.bezierCurveTo(R - 2, 336, R - 10, BOT - 14, R - 28, BOT - 6); x.lineTo(L + 28, BOT - 6); x.bezierCurveTo(L + 10, BOT - 14, L + 2, 336, L, 250); x.bezierCurveTo(L - 4, 150, L - 8, 98, L + 44, 74); x.closePath(); x.clip(); x.fillStyle = '#5a3a22'; x.fillRect(0, 0, W, H)
    const paste = x.createLinearGradient(0, lid, 0, BOT); paste.addColorStop(0, '#b1331a'); paste.addColorStop(1, '#8d2411'); x.fillStyle = paste; x.fillRect(L - 20, lid, R - L + 40, H)
    for (const [a, b, s] of seeds) { const y = mix(lid + 6, BOT - 8, b); x.fillStyle = s > 0.7 ? '#e8b63a' : s > 0.35 ? '#d5522a' : '#6d1a0c'; x.fillRect(a, y, 2.4, 2) }
    for (const [a, b, rot, s, v] of bits) { const y = b + (day ? soft * 4 : 0); if (y < lid + 12) continue; x.save(); x.translate(a, y); x.rotate(rot); const flesh = spoil > 0.75 ? '#7c6a2f' : `rgb(${mix(226, 176, soft)} ${mix(214, 116, soft)} ${mix(120, 44, soft)})`; x.fillStyle = flesh; box(x, -s, -s * 0.62, s * 2 * (1 - soft * 0.08), s * 1.24 * (1 - soft * 0.1), 4); x.fill(); x.fillStyle = v > 0.5 ? '#3d6a2c' : '#5b7f34'; x.fillRect(-s, -s * 0.62, s * 2 * (1 - soft * 0.08), 3.6); x.restore() }
    // Brine rising between the pieces, then oil above it.
    x.fillStyle = `rgb(222 96 30 / ${0.24 * brine()})`; x.fillRect(L - 20, lid, R - L + 40, H); if (oil > 0.04) { const th = 26 * oil; x.fillStyle = 'rgb(214 128 28 / .9)'; x.fillRect(L - 20, lid - th, R - L + 40, th + 3); x.fillStyle = 'rgb(255 214 120 / .55)'; x.fillRect(L - 20, lid - th, R - L + 40, 3) }
    if (spoil > 0.08) { const y = lid - 26 * oil; if (oil < 0.5 || wet) for (const [a, v, r] of mould) if (v < spoil * 1.1) { const q = r * hold(spoil * 1.2 - v * 0.5); const g = x.createRadialGradient(a, y, 1, a, y, Math.max(2, q)); g.addColorStop(0, v > 0.5 ? '#6f8f6a' : '#dfe6da'); g.addColorStop(0.7, 'rgb(230 236 226 / .85)'); g.addColorStop(1, 'rgb(230 236 226 / 0)'); x.fillStyle = g; x.beginPath(); x.ellipse(a, y, Math.max(2, q), Math.max(1, q * 0.42), 0, 0, 7); x.fill() } if (salt < 10) for (let i = 0; i < 26 * spoil; i++) { x.strokeStyle = 'rgb(255 240 210 / .6)'; x.lineWidth = 1; x.beginPath(); x.arc(L + 20 + ((i * 53) % (R - L - 40)), lid + 14 + ((i * 37) % 200), 2 + (i % 3), 0, 7); x.stroke() } }
    x.restore(); x.fillStyle = '#e9dcbc'; x.beginPath(); x.ellipse(310, 40, 102, 9, 0, 0, 7); x.fill(); x.strokeStyle = '#b9a884'; x.stroke()
    write(x, day ? (day < 60 ? `Day ${Math.round(day)}` : `Month ${Math.round(day / 30)}`) : 'Just filled', 470, 74, { size: 20, bold: true, color: '#3a2d22' }); const rows: [string, number, string][] = [['Water drawn out', brine(), '#c9762d'], ['Air shut out', oil, '#d8a02c'], ['Going bad', spoil, '#6f8f6a']]; rows.forEach(([n, v, c], i) => { const y = 122 + i * 52; write(x, n, 470, y, { size: 14.5 }); x.fillStyle = 'rgb(90 60 30 / .15)'; box(x, 470, y + 8, 130, 10, 5); x.fill(); if (v > 0.02) { x.fillStyle = c; box(x, 470, y + 8, Math.max(10, 130 * v), 10, 5); x.fill() } })
  }
  const verdict = () => (spoil > 0.7 ? (wet ? 'One wet spoon was enough. Water let the mould back in.' : salt < 9 ? 'Too little salt. The mango kept its water, and so did everything that wanted to live in it. It is fizzing.' : 'No oil on top, so the air could reach it, and with the air came mould.') : spoil > 0.25 ? 'It is beginning to turn. You could still save it: more salt, more oil, and eat it soon.' : salt > 21 ? 'It will never go bad, and nobody will want to eat it.' : day > 200 ? 'A year old, dark and soft, and as good as the day it was opened. No factory, no fridge.' : 'The pieces are giving up their water, and the brine rises. Wait a little longer.')
  const wait = (d: number) => { target = Math.min(360, day + d); t.say('Close the lid.'); t.loop(dt => { day = Math.min(target, day + dt * (d > 60 ? 130 : 24)); draw(); if (day >= target) { t.say(verdict()); return false } return true }) }
  const fresh = () => { t.loop(() => false); day = target = wet = 0; draw(); t.say('Raw mango with the stone left in, mustard powder, chilli, salt and sesame oil. Close it and wait.') }
  fresh()
  return t.done(knob('Salt', { min: 2, max: 26, value: salt, show: v => `${v} in every 100 parts`, on: v => { salt = v; fresh() } }), knob('Oil on top', { min: 0, max: 1, step: 0.05, value: oil, show: v => (v < 0.15 ? 'none' : v < 0.6 ? 'a thin film' : 'two fingers deep'), on: v => { oil = v; fresh() } }), row(press('Wait three weeks', () => wait(21), true), press('Wait a year', () => wait(360 - day))), row(press('Dip in a wet spoon', () => { if (day < 3) { t.say('Let it stand for a while first.'); return } wet = 1; draw(); t.say('Now close it again and wait.') }), press('Fill it afresh', fresh)), note('Rough numbers, to show what each thing is for. Don’t use them to judge a real jar. If it smells wrong, throw it away.'))
}
