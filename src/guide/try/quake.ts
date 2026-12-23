import { box, dice, H, knob, note, pick, press, row, table, W, write } from './kit'

/**
 * A Kakatiya temple on its ground. The earth shakes; sand lets it slide a
 * little, and light bricks give the shaking less to hold on to. Simple sums,
 * chosen to agree with what was found: they show which way each thing works,
 * not what a real earthquake would do.
 */
const GROUND = 330, SAND = 0.4, LIGHT = 0.41
interface Brick { x: number; y: number; w: number; h: number; r: number; vx: number; vy: number; vr: number; wait: number; floor: number }
export function quake(): HTMLElement {
  const t = table('A temple on sand, and an earthquake'), { x } = t
  let ground: 'sand' | 'hard' = 'hard', brick: 'plain' | 'float' = 'plain', power = 6, shaking = 0, trace: [number, number][] = [], most = 0, fallen = 0, sway = 0, swayV = 0, base = 0, u = 0
  let bricks: Brick[] = [], posts: number[] = []
  const grains = (() => { const r = dice(5); return Array.from({ length: 900 }, () => [132 + r() * 356, GROUND + 3 + r() * 64, r()] as const) })()
  const build = () => {
    const r = dice(9); bricks = []; posts = [0, 0, 0, 0, 0]; fallen = most = sway = swayV = base = u = shaking = 0; trace = []
    ;[212, 188, 162, 136, 110, 84, 56].forEach((w, c) => { const n = Math.round(w / 27), bw = w / n; for (let i = 0; i < n; i++) bricks.push({ x: 310 - w / 2 + bw * (i + 0.5), y: 181 - c * 17, w: bw - 1.5, h: 15.5, r: 0, vx: 0, vy: 0, vr: 0, wait: (6 - c) * 0.09 + r() * 0.16, floor: GROUND - 6 - r() * 44 }) })
  }
  const holdUp = () => (power / 10) * 2.6 * (ground === 'sand' ? SAND : 1) * (brick === 'float' ? LIGHT : 1)
  function draw() {
    const sky = x.createLinearGradient(0, 0, 0, GROUND); sky.addColorStop(0, '#dfe5dc'); sky.addColorStop(1, '#f4ead2'); x.fillStyle = sky; x.fillRect(0, 0, W, GROUND)
    // The ground, in beds that follow the shaking.
    x.save(); x.translate(u, 0); x.fillStyle = '#b48a62'; x.fillRect(-30, GROUND, W + 60, H); x.fillStyle = '#9d7350'; x.fillRect(-30, GROUND + 44, W + 60, H); x.fillStyle = '#7f5a3f'; x.fillRect(-30, GROUND + 84, W + 60, H)
    x.strokeStyle = 'rgb(60 30 10 / .18)'; x.lineWidth = 1; const r = dice(3); for (let i = 0; i < 70; i++) { const px = r() * W, py = GROUND + 8 + r() * 96; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 6 + r() * 14, py + r() * 3); x.stroke() }
    if (ground === 'sand') { x.fillStyle = '#e8d3a0'; x.beginPath(); x.moveTo(122, GROUND); x.lineTo(498, GROUND); x.lineTo(478, GROUND + 70); x.lineTo(142, GROUND + 70); x.fill() }
    x.restore()
    if (ground === 'sand') for (const [gx, gy, s] of grains) { const deep = (gy - GROUND) / 70, sx = gx + base * (1 - deep) + u * deep + (shaking ? (Math.random() - 0.5) * 1.6 : 0); if (gx > 126 + deep * 18 && gx < 494 - deep * 18) { x.fillStyle = s > 0.6 ? '#c39f62' : s > 0.3 ? '#d7ba7e' : '#a98549'; x.fillRect(sx, gy, 1.7, 1.7) } }
    x.save(); x.translate(base, 0)
    x.fillStyle = '#8d8176'; box(x, 164, GROUND - 12, 292, 12, 1); x.fill(); x.fillStyle = '#a0948a'; box(x, 176, GROUND - 24, 268, 13, 1); x.fill()
    // Pillars, the beam across them, and the tower.
    posts.forEach((lean, i) => { const px = 202 + i * 54; x.save(); x.translate(px, GROUND - 24); x.rotate(lean + (lean ? 0 : (sway / 105) * 0.9)); x.fillStyle = i % 2 ? '#6f655d' : '#7a7067'; x.fillRect(-8, -100, 16, 100); x.fillStyle = '#5f564f'; x.fillRect(-12, -104, 24, 8); x.fillRect(-11, -8, 22, 8); x.fillRect(-10, -60, 20, 5); x.restore() })
    if (!posts[0]) { x.fillStyle = '#655c55'; box(x, 184 + sway * 0.9, 191, 252, 13, 1); x.fill(); x.fillStyle = '#7d736a'; box(x, 176 + sway * 0.9, 186, 268, 7, 2); x.fill() }
    for (const b of bricks) { const c = (190 - b.y) / 120; x.save(); x.translate(b.x + (fallen ? 0 : sway * (0.95 + c * 0.9)), b.y); x.rotate(b.r); x.fillStyle = brick === 'float' ? '#d99a72' : '#b0563a'; box(x, -b.w / 2, -b.h / 2, b.w, b.h, 1.5); x.fill(); if (brick === 'float') { x.fillStyle = 'rgb(255 240 220 / .75)'; for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(-b.w / 2 + ((i * 7.3 + b.w * 0.2) % (b.w - 4)) + 2, ((i * 5.1) % 11) - 5, 1.1, 0, 7); x.fill() } } x.restore() }
    if (!fallen) { x.strokeStyle = '#a5803a'; x.lineWidth = 3; const tx = 310 + sway * 2; x.beginPath(); x.moveTo(tx, 70); x.lineTo(tx, 56); x.stroke(); x.fillStyle = '#c79b45'; x.beginPath(); x.arc(tx, 62, 6, 0, 7); x.fill() }
    x.restore()
    // What the pillars feel.
    write(x, 'What the pillars feel', 20, 30, { size: 14.5, bold: true }); x.fillStyle = 'rgb(90 60 30 / .14)'; box(x, 20, 38, 190, 13, 7); x.fill()
    const now = Math.min(1.45, most) / 1.45; if (now) { x.fillStyle = most > 1 ? '#b3372a' : '#6d8f4e'; box(x, 20, 38, Math.max(13, 190 * now), 13, 7); x.fill() }
    x.strokeStyle = '#3a2d22'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(20 + 190 / 1.45, 34); x.lineTo(20 + 190 / 1.45, 56); x.stroke(); write(x, 'what they can take', 20 + 190 / 1.45, 69, { size: 13, mid: true })
    // Two lines: how the earth moves, how the temple moves.
    write(x, 'The earth', 448, 30, { size: 13.5, color: '#8a5a34' }); write(x, 'The temple', 528, 30, { size: 13.5, color: '#22303c' })
    ;(['#8a5a34', '#22303c'] as const).forEach((c, k) => { x.strokeStyle = c; x.lineWidth = 1.5; x.beginPath(); trace.forEach((p, i) => x.lineTo(448 + i * 0.62, 54 + p[k] * 1.25)); x.stroke() })
  }
  const run = () => {
    if (fallen) build(); most = 0; trace = []; shaking = 0.001; const force = holdUp(); t.say('The earth is moving.')
    t.loop(dt => {
      shaking += dt; const s = shaking, env = Math.min(1, s / 0.8) * Math.min(1, Math.max(0, (5.4 - s) / 1.4)), a = env * power * 1.35
      u = a * (Math.sin(s * 12.1) + 0.6 * Math.sin(s * 19.7 + 1) + 0.35 * Math.sin(s * 34 + 2)) * 0.62
      const to = u * (ground === 'sand' ? SAND : 1); base += (to - base) * Math.min(1, dt * 40)
      if (!fallen) { const w = brick === 'float' ? 21 : 13; swayV += (-w * w * sway - 1.6 * swayV + (base - (trace.at(-1)?.[1] ?? 0)) * (brick === 'float' ? 220 : 330)) * dt; sway = Math.max(-16, Math.min(16, sway + swayV * dt)) }
      if (trace.length < 260) trace.push([u, base]); most = Math.max(most, force * env)
      if (!fallen && force > 1 && s > 1.3) { fallen = 0.001; const r = dice(2); for (const b of bricks) { b.x += sway * 1.4; b.vx = (r() - 0.5) * 120 + sway * 5; b.vy = -r() * 40; b.vr = (r() - 0.5) * 9 } }
      if (fallen) { fallen += dt; for (const b of bricks) if (fallen > b.wait) { const down = b.y < b.floor; if (down) { b.vy += 900 * dt; b.x += b.vx * dt; b.y = Math.min(b.floor, b.y + b.vy * dt); b.r += b.vr * dt } } if (force > 1.5 && fallen > 0.5) posts = posts.map((p, i) => Math.max(-1.5, Math.min(1.5, p + dt * (0.7 + Math.abs(p) * 3.4) * (i < 2 ? -1 : 1)))) }
      draw()
      if (s < (fallen ? 7.2 : 6.2)) return
      shaking = u = base = 0; if (!fallen) sway = swayV = 0; draw()
      t.say(fallen
        ? ground === 'hard' && brick === 'plain' ? 'Down it comes. The earth passed on every jolt, and the heavy tower wanted to stay where it was while its pillars were pulled away underneath.' : ground === 'hard' ? 'Too much even for light bricks. On hard ground every jolt arrives.' : 'The sand took most of the shaking, but the tower is heavy, and what was left was enough.'
        : ground === 'sand' && brick === 'float' ? 'Still standing, with a lot in hand. Look at the two lines: the earth jumps, the temple only shuffles. That is the combination the builders chose.' : force > 0.75 ? 'It holds, but only just. Try a stronger one.' : 'It holds easily. Give it more.')
      return false
    })
  }
  const change = (s: string) => { build(); draw(); t.say(s) }
  build(); draw(); t.say('A temple with a heavy brick tower, on hard ground. Shake it.')
  return t.done(
    pick('What is under it?', [['hard', 'Hard ground'], ['sand', 'A pit of sand']], ground, v => { ground = v; change(v === 'sand' ? 'A pit has been dug and filled with sand, and the temple stands in the middle of it.' : 'The stones stand straight on hard ground.') }),
    pick('What is the tower made of?', [['plain', 'Ordinary bricks'], ['float', 'Bricks that float']], brick, v => { brick = v; change(v === 'float' ? 'These are full of tiny holes, where rice husk burned away. The tower weighs less than half as much.' : 'Ordinary bricks, more than twice as heavy as water.') }),
    knob('Strength of the earthquake', { min: 1, max: 10, value: power, show: v => (v < 4 ? 'plates rattle' : v < 7 ? 'walls crack' : v < 9 ? 'houses fall' : 'the worst') , on: v => { power = v } }),
    row(press('Shake it', run, true)), note('This is a sketch with simple sums, to show which way things pull. An engineer would want far more numbers.'))
}
