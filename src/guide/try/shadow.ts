import { petalPath, ringPath } from '../../core/cloth'
import { box, H, hold, knob, mix, note, pick, press, row, table, W, write, type Ctx } from './kit'

/**
 * A leather puppet between a lamp and a cloth. The nearer it comes to the
 * lamp, the larger and softer its shadow. Scraped goatskin lets the light
 * through, so the shadow is coloured; the holes let it through altogether.
 */
type Skin = 'goat' | 'board'; type Lamp = 'oil' | 'led'
const HX = 300, HY = 214
/** The peacock, drawn once at its own size around (0, 0). */
function peacock(x: Ctx, skin: Skin, neck: number) {
  const c = (h: string) => (skin === 'goat' ? h : '#17110d'), T = Math.PI
  const hole = (d: string) => { x.save(); x.globalCompositeOperation = 'destination-out'; x.fill(new Path2D(d)); x.restore() }, dot = (px: number, py: number, r: number) => `M${px - r} ${py}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 13 - ring * 2; i++) {
    const n = 13 - ring * 2, a = T * (0.98 + (1.04 * i) / (n - 1)), r = ring ? 62 : 92, px = Math.cos(a) * r, py = Math.sin(a) * r * 0.98
    x.fillStyle = c(ring ? '#1f7a5c' : '#2d6d3f'); x.fill(new Path2D(petalPath(px, py, 34, 11, a, 0.68, 0))); x.lineWidth = 3.4; x.strokeStyle = c('#2d6d3f'); x.beginPath(); x.moveTo(Math.cos(a) * 14, Math.sin(a) * 14); x.lineTo(px, py); x.stroke()
    const ex = px + Math.cos(a) * 19, ey = py + Math.sin(a) * 19; x.fillStyle = c('#d8931f'); x.fill(new Path2D(dot(ex, ey, 8.4))); x.fillStyle = c('#27408f'); x.fill(new Path2D(dot(ex, ey, 5.4))); hole(dot(ex, ey, 1.9)); for (let k = -1; k < 2; k++) hole(dot(px + Math.cos(a + k * 0.09) * 2, py + Math.sin(a + k * 0.09) * 2, 1.2)); hole(dot(px * 0.72, py * 0.72, 1.4))
  }
  x.fillStyle = c('#b3261f'); x.fill(new Path2D('M-26 6C-30 -16 -14 -30 4 -28C24 -26 32 -8 26 10C20 28 -20 28 -26 6Z')); hole(ringPath(0, -2, 8, 6, 9, 2.7, 0, 0.5, 0)); hole(dot(0, -2, 2)); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; hole(dot(Math.cos(a) * 20, -1 + Math.sin(a) * 19, 1.3)) }
  x.strokeStyle = c('#a8601c'); x.lineWidth = 3.6; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(s * 9, 22); x.lineTo(s * 11, 52); x.lineTo(s * 11 + 10, 56); x.moveTo(s * 11, 52); x.lineTo(s * 11 - 7, 56); x.stroke() }
  // The neck is a piece of its own, tied on at the shoulder.
  x.save(); x.translate(12, -18); x.rotate(neck); x.fillStyle = c('#24468f'); x.fill(new Path2D('M-12 4C-8 -16 -14 -32 -2 -48C4 -58 20 -56 20 -45C20 -37 12 -34 11 -26C10 -14 16 -4 10 6Z')); x.fillStyle = c('#d8931f'); x.fill(new Path2D('M18 -50L36 -44L17 -39Z')); x.lineWidth = 2; x.strokeStyle = c('#24468f'); for (const k of [-1, 0, 1]) { x.beginPath(); x.moveTo(6, -54); x.lineTo(5 + k * 8, -72); x.stroke(); x.fillStyle = c('#d8931f'); x.fill(new Path2D(dot(5 + k * 8, -73, 3.2))) } hole(dot(10, -46, 2)); for (let i = 0; i < 5; i++) hole(dot(-1 + Math.sin(i) * 2, -30 + i * 7, 1.3)); x.fillStyle = c('#5b2b12'); x.fill(new Path2D(dot(0, 0, 3))); x.restore()
}
export function shadow(): HTMLElement {
  const t = table('The cloth of a shadow theatre, seen from the front', '#120c08'), { x } = t
  let skin: Skin = 'goat', lamp: Lamp = 'oil', far = 0.24, px = HX, py = HY + 26, neck = 0, grab: [number, number] | null = null, was = 0, dirty = true
  const art = new OffscreenCanvas(480, 480), a = art.getContext('2d')! as unknown as Ctx, soft = new OffscreenCanvas(W, H), sx = soft.getContext('2d')!
  const paint = () => { a.setTransform(1, 0, 0, 1, 0, 0); a.clearRect(0, 0, 480, 480); a.setTransform(1.62, 0, 0, 1.62, 236, 268); a.lineCap = 'round'; peacock(a, skin, neck); a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'destination-over'; a.globalCompositeOperation = 'source-over' }
  /** How much bigger the shadow is than the puppet, and how soft its edge. The flame is as wide as a thumb. */
  const grow = () => 1 / (1 - far * 0.62), blur = () => (lamp === 'oil' ? 9 : 0.8) * (grow() - 1)
  function draw(time = 0) {
    const f = lamp === 'oil' ? 0.93 + 0.05 * Math.sin(time * 9.1) + 0.035 * Math.sin(time * 23.7 + 1) + 0.02 * Math.sin(time * 41) : 1, wob = lamp === 'oil' ? Math.sin(time * 5.3) * 1.6 * (grow() - 0.8) : 0
    x.fillStyle = '#120c08'; x.fillRect(0, 0, W, H); x.save(); box(x, 22, 26, 576, 330, 3); x.clip()
    const g = x.createRadialGradient(HX, HY - 6, 20, HX, HY, 370); const [c0, c1, c2] = lamp === 'oil' ? ['255 226 160', '236 160 74', '92 44 16'] : ['250 252 255', '206 218 232', '92 104 122']; g.addColorStop(0, `rgb(${c0} / ${f})`); g.addColorStop(0.45, `rgb(${c1} / ${f})`); g.addColorStop(1, `rgb(${c2} / ${f})`); x.fillStyle = '#241509'; x.fillRect(0, 0, W, H); x.fillStyle = g; x.fillRect(0, 0, W, H)
    if (dirty) { paint(); dirty = false }
    const s = grow() * 0.66, b = blur(), sxp = HX + (px - HX) * grow() + wob, syp = HY + (py - HY) * grow(); sx.clearRect(0, 0, W, H); sx.filter = b > 0.4 ? `blur(${b}px)` : 'none'; sx.drawImage(art, sxp - 236 * s, syp - 268 * s, 480 * s, 480 * s); sx.filter = 'none'
    x.globalCompositeOperation = 'multiply'; x.globalAlpha = skin === 'goat' ? hold(1.02 - (grow() - 1) * 0.12) : 0.96; x.drawImage(soft, 0, 0, W, H); x.globalAlpha = 1
    x.strokeStyle = skin === 'goat' ? 'rgb(60 30 10 / .55)' : 'rgb(0 0 0 / .8)'; x.lineWidth = 2.2 + (grow() - 1) * 2; x.filter = b > 0.6 ? `blur(${b * 0.8}px)` : 'none'; x.beginPath(); x.moveTo(sxp + 6, syp + 20 * s); x.lineTo(sxp + 10, H); x.stroke(); x.filter = 'none'
    x.globalCompositeOperation = 'source-over'; x.fillStyle = 'rgb(255 255 255 / .035)'; for (let i = 0; i < 116; i++) x.fillRect(22 + i * 5, 26, 1, 330); x.restore(); x.strokeStyle = '#5a3a1f'; x.lineWidth = 7; box(x, 20, 24, 580, 334, 4); x.stroke()
    /* From the side: lamp, puppet and cloth. */
    const y0 = 402, lx = 64, cx = 462, qx = mix(cx - 14, lx + 60, far), up = 20 * 0.8; x.fillStyle = lamp === 'oil' ? 'rgb(255 190 90 / .12)' : 'rgb(220 230 255 / .12)'; x.beginPath(); x.moveTo(lx, y0); const k = (cx - lx) / (qx - lx); x.lineTo(cx, y0 - up * k); x.lineTo(cx, y0 + up * k); x.fill(); x.fillStyle = 'rgb(0 0 0 / .4)'; x.beginPath(); x.moveTo(qx, y0 - up); x.lineTo(cx, y0 - up * k); x.lineTo(cx, y0 + up * k); x.lineTo(qx, y0 + up); x.fill()
    x.fillStyle = lamp === 'oil' ? '#ffc861' : '#eef3ff'; x.beginPath(); if (lamp === 'oil') x.ellipse(lx, y0 - 2, 5, 11 * f, 0, 0, 7); else x.arc(lx, y0, 3.5, 0, 7); x.fill(); x.fillStyle = skin === 'goat' ? '#c5562f' : '#6b5a4c'; box(x, qx - 2, y0 - up, 4, up * 2, 2); x.fill(); x.fillStyle = '#d9c9ac'; x.fillRect(cx, 366, 4, 70)
    write(x, 'lamp', lx, 434, { size: 13, mid: true, color: '#a58d70' }); write(x, 'puppet', qx, 434, { size: 13, mid: true, color: '#a58d70' }); write(x, 'cloth', cx + 14, 434, { size: 13, color: '#a58d70' }); write(x, `${grow().toFixed(1)} times as big`, 604, 402, { size: 13, mid: 'right', color: '#cdb491' })
  }
  const go = () => t.loop((_, time) => { if (lamp === 'led' && !grab && !dirty && time - was > 0.3) { draw(time); return false } draw(time); return true })
  const tell = () => t.say(skin === 'board' ? 'Cardboard only blocks the light. The shadow is black, and you can’t see what the puppet looks like.' : far > 0.72 ? 'Close to the lamp the shadow is huge and has no edges, like something in a dream. Good for a demon who is just arriving.' : far > 0.36 ? 'Halfway: larger than the puppet, and a little soft.' : lamp === 'oil' ? 'Pressed close to the cloth it is sharp, and every hole and every colour can be seen. The flame trembles, and the peacock breathes.' : 'Sharp and bright, and dead still. Many troupes use bulbs now. The old men miss the flame.')
  t.canvas.style.cursor = 'grab'; t.drag({ down(p) { if (p[1] > 356) return false; grab = p; was = performance.now() / 1000; go() }, move(p) { if (!grab) return; const dx = p[0] - grab[0], dy = p[1] - grab[1]; px = hold(px + dx / grow(), 90, 510); py = hold(py + dy / grow(), 110, 330); neck = hold(neck * 0.9 - dx * 0.02, -0.5, 0.5); dirty = true; grab = p }, up() { grab = null; neck *= 0.5; dirty = true } })
  go(); tell()
  return t.done(knob('Where is the puppet?', { min: 0, max: 1, step: 0.01, value: far, show: v => (v < 0.36 ? 'against the cloth' : v < 0.72 ? 'halfway' : 'near the lamp'), on: v => { far = v; go(); tell() } }), pick('What is it made of?', [['goat', 'Scraped goatskin'], ['board', 'Cardboard']], skin, v => { skin = v; dirty = true; go(); tell() }), pick('What gives the light?', [['oil', 'An oil lamp'], ['led', 'An electric bulb']], lamp, v => { lamp = v; go(); tell() }), row(press('Let it look round', () => { let n = 0; t.loop((dt, time) => { n += dt; neck = Math.sin(n * 3.2) * 0.42; dirty = true; draw(time); if (n > 4) { neck = 0; dirty = true; go(); return false } return true }) })), note('Drag the peacock. Its neck is tied on with string, so it swings.'))
}
