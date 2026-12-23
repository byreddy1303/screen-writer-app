import { box, ears, H, hold, note, pick, press, row, table, W, write } from './kit'

/**
 * A clap under the great gate. Sound is drawn as a ring of points that travel
 * in straight lines and bounce as light does from a mirror. Under a dome they
 * come back together; under a flat roof they scatter.
 */
const MID = 196, L = 48, R = 344, FLOOR = 372, CY = 268, RAD = 216, SPRING = CY - Math.sqrt(RAD * RAD - (MID - L) ** 2)
interface Ray { px: number; py: number; vx: number; vy: number; n: number; heard: boolean; gone: boolean }
export function echo(): HTMLElement {
  const t = table('Standing under the great gate of Golconda', '#efe3c9'), { x } = t
  let roof: 'dome' | 'flat' = 'dome', man = MID, rays: Ray[] = [], heard = 0, age = 0, hill = -1
  const ear = (): [number, number] => [man, FLOOR - 108], RAYS = 96
  function draw() {
    x.fillStyle = '#efe3c9'; x.fillRect(0, 0, W, H); x.fillStyle = '#8f8172'; x.fillRect(0, 0, R + 48, FLOOR)
    const r = 26; x.strokeStyle = 'rgb(40 25 10 / .22)'; x.lineWidth = 1; for (let i = 0; i * r < FLOOR; i++) { x.beginPath(); x.moveTo(0, i * r); x.lineTo(R + 48, i * r); x.stroke(); for (let j = 0; j < 9; j++) { const px = j * 56 + (i % 2) * 28; if (px < R + 48) { x.beginPath(); x.moveTo(px, i * r); x.lineTo(px, i * r + r); x.stroke() } } }
    x.fillStyle = '#fbf3df'; x.beginPath(); x.moveTo(L, FLOOR); x.lineTo(L, SPRING); if (roof === 'dome') x.arc(MID, CY, RAD, Math.atan2(SPRING - CY, L - MID), Math.atan2(SPRING - CY, R - MID)); else x.lineTo(R, SPRING); x.lineTo(R, FLOOR); x.closePath(); x.fill(); x.strokeStyle = '#5b4a3a'; x.lineWidth = 3; x.stroke()
    x.fillStyle = '#c4a57c'; x.fillRect(0, FLOOR, W, H)
    /* The hill, a kilometre off. */
    x.fillStyle = '#d6d8c6'; x.fillRect(R + 48, 0, W, FLOOR); x.fillStyle = '#a59b7c'; x.beginPath(); x.moveTo(R + 48, FLOOR); x.lineTo(410, 330); x.bezierCurveTo(470, 260, 500, 130, 540, 112); x.lineTo(590, 112); x.bezierCurveTo(604, 160, 612, 260, W, 300); x.lineTo(W, FLOOR); x.fill(); x.fillStyle = '#6f6047'; box(x, 545, 82, 38, 30, 1); x.fill(); x.fillStyle = '#efe3c9'; for (let i = 0; i < 3; i++) { box(x, 549 + i * 11, 92, 7, 20, 3.5); x.fill() } x.fillStyle = '#6f6047'; x.fillRect(541, 78, 46, 5); write(x, 'The summit pavilion', 604, 66, { size: 13.5, mid: 'right' }); write(x, 'one kilometre away', 604, 50, { size: 13.5, mid: 'right', color: '#7d6f5a' })
    if (hill >= 0) { const k = hold(hill / 2.9), sx = R + 6 + (552 - R) * k, sy = FLOOR - 70 - (FLOOR - 172) * k ** 1.5; for (let i = 0; i < 3; i++) { x.strokeStyle = `rgb(179 69 42 / ${0.7 - i * 0.2})`; x.lineWidth = 2; x.beginPath(); x.arc(sx - 10, sy + 8, 10 + i * 7, -1.25, 0.35); x.stroke() } write(x, `${Math.min(hill, 2.9).toFixed(1)} s`, sx - 34, sy - 12, { size: 15, bold: true, mid: 'right' }) }
    /* Somebody to clap. */
    const [ex, ey] = ear(), clap = age && age < 0.18 ? 1 : 0; x.fillStyle = '#5f8078'; box(x, ex - 15, ey + 19, 30, 62, 9); x.fill(); x.fillStyle = '#c9b48f'; box(x, ex - 13, ey + 72, 11, 36, 3); x.fill(); box(x, ex + 2, ey + 72, 11, 36, 3); x.fill(); x.fillStyle = '#7a4a2c'; x.beginPath(); x.arc(ex, ey, 14, 0, 7); x.fill(); x.fillStyle = '#b3452a'; x.beginPath(); x.ellipse(ex, ey - 10, 17, 9, 0, 0, 7); x.fill(); x.strokeStyle = '#7a4a2c'; x.lineWidth = 7; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(ex + s * 14, ey + 27); x.quadraticCurveTo(ex + s * 27, ey + 36, ex + s * (clap ? 2 : 12), ey + 27 - (clap ? 0 : 6)); x.stroke() }
    if (age) { x.strokeStyle = 'rgb(179 69 42 / .5)'; x.lineWidth = 1.5; x.beginPath(); x.arc(ex, ey, 24, 0, 7); x.stroke() }
    for (const p of rays) if (!p.gone) { x.fillStyle = p.n ? (p.heard ? '#c98a1f' : '#2f6d86') : '#b3452a'; x.globalAlpha = p.n ? 0.95 : 0.8; x.beginPath(); x.arc(p.px, p.py, p.heard ? 3.6 : 2.5, 0, 7); x.fill() } x.globalAlpha = 1
    write(x, `Came back to the ears: ${heard} of ${RAYS}`, 20, FLOOR + 34, { size: 16, bold: true, color: '#3a2d22' }); for (let i = 0; i < 24; i++) { x.fillStyle = i < heard / 4 ? '#c98a1f' : 'rgb(60 30 10 / .16)'; box(x, 268 + i * 13, FLOOR + 22, 9, 14, 2); x.fill() }
  }
  const sound = (share: number) => { const a = ears(), n = a.createBuffer(1, a.sampleRate * 1.6, a.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) { const s = i / a.sampleRate; d[i] = (Math.random() * 2 - 1) * (Math.exp(-s * 90) + (s > 0.055 ? share * 0.9 * Math.exp(-(s - 0.055) * 26) : 0) + (s > 0.11 ? share * 0.5 * Math.exp(-(s - 0.11) * 16) : 0)) } const b = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); b.buffer = n; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.5; g.gain.value = 0.9; b.connect(f).connect(g).connect(a.destination); b.start() }
  /** Send every ray on its way without drawing, to know beforehand how much returns. */
  const go = (p: Ray, d: number) => {
    if (p.gone) return
    p.px += p.vx * d; p.py += p.vy * d; const [ex, ey] = ear()
    if (p.n && !p.heard && Math.hypot(p.px - ex, p.py - ey) < 24) { p.heard = true; heard++ }
    if (p.py > FLOOR) { p.gone = true; return }
    const over = roof === 'dome' ? p.py < SPRING + 40 && Math.hypot(p.px - MID, p.py - CY) > RAD : p.py < SPRING
    if (over && p.vy < 0) { p.n++; if (roof === 'flat') { p.vy *= -1; p.py = SPRING } else { const nx = (MID - p.px) / RAD, ny = (CY - p.py) / RAD, k = 2 * (p.vx * nx + p.vy * ny); p.vx -= k * nx; p.vy -= k * ny; p.px = MID - nx * (RAD - 0.5); p.py = CY - ny * (RAD - 0.5) } } else if ((p.px < L && p.vx < 0) || (p.px > R && p.vx > 0)) { p.gone = true }
    if (p.n > 1) p.gone = true
  }
  const cast = () => { const [ex, ey] = ear(); heard = 0; rays = Array.from({ length: RAYS }, (_, i) => { const a = -Math.PI * (0.13 + (0.74 * i) / (RAYS - 1)); return { px: ex, py: ey + 26, vx: Math.cos(a), vy: Math.sin(a), n: 0, heard: false, gone: false } }) }
  const clap = () => {
    cast(); for (let i = 0; i < 900; i++) for (const p of rays) go(p, 1); const share = heard / RAYS; cast(); age = 0.001; hill = -1; sound(share); t.say('Clap.')
    t.loop(dt => {
      age += dt; for (const p of rays) { const d = dt * 230; for (let i = 0; i < 4; i++) go(p, d / 4) }
      if (hill < 0 && rays.every(p => p.gone)) { hill = 0; t.say(roof === 'dome' ? (share > 0.35 ? 'The dome gathers the sound and hands it back in one piece, so you hear your own clap again, sharp and loud.' : 'Same dome, wrong place. The sound comes together somewhere else, and you hear much less of it. A guide knows the spot.') : 'A flat roof throws the sound down again in every direction. Only a little of it finds your ears.') }
      if (hill >= 0) hill += dt; draw(); if (hill > 3.4) { age = 0; draw(); return false } return true
    })
  }
  const still = () => { age = heard = 0; hill = -1; rays = []; t.loop(() => false); draw() }
  t.canvas.style.cursor = 'ew-resize'
  t.drag({ down([px, py]) { if (px > R || py > FLOOR) return false; man = hold(px, L + 22, R - 22); still(); t.say(Math.abs(man - MID) < 14 ? 'You are standing right in the middle.' : 'Now clap here.') }, move([px]) { man = hold(px, L + 22, R - 22); still() } })
  still(); t.say('You are under the middle of the gate. Clap, and watch where the sound goes.')
  return t.done(pick('The roof over the gate', [['dome', 'A dome'], ['flat', 'A flat roof']], roof, v => { roof = v; still(); t.say(v === 'dome' ? 'The dome that is really there.' : 'The same gate with a flat ceiling.') }), row(press('Clap', clap, true), press('Stand in the middle', () => { man = MID; still(); t.say('Back in the middle.') })), note('Drag the person to stand somewhere else. Red: straight from the hands. Blue: back from the roof. Gold: reached the ears.'), note('A flat drawing of one bounce. How the sound finds its way up the hill has not been measured by anyone we could find, only the three seconds it needs.'))
}
