import { ears, H, hold, knob, note, pick, press, row, table, W } from './kit'

/**
 * A stick of soft wood on the lathe. A chisel takes wood away, a stick of
 * lac pressed to the spinning wood melts by friction and stays, and a dry leaf
 * gives the shine. Too slow, and the lac never gets warm enough to stick.
 */
const L = 60, R = 560, CY = 214, N = R - L, FAT = 92
const LAC: [string, string][] = [['red', '#c0281f'], ['yellow', '#eab221'], ['green', '#3f7d3a'], ['blue', '#2f5aa0'], ['black', '#1f1b1a']]
const SHAPES: Record<string, (u: number) => number> = {
  stick: () => 74, doll: u => (u < 0.06 ? 30 + u * 500 : u < 0.44 ? 74 - 18 * Math.sin((u - 0.06) * 8.2) ** 2 - (u - 0.06) * 40 : u < 0.52 ? 30 : u < 0.78 ? 30 + Math.sqrt(Math.max(0, 1 - ((u - 0.65) / 0.135) ** 2)) * 34 : u < 0.92 ? 40 - (u - 0.78) * 190 : 10),
  top: u => (u < 0.1 ? 10 : u < 0.2 ? 16 : u < 0.3 ? 20 + (u - 0.2) * 640 : u < 0.44 ? 84 + Math.sin((u - 0.3) * 22) * 6 : u < 0.9 ? 84 * (1 - ((u - 0.44) / 0.47) ** 1.5) + 4 : 5), box: u => (u < 0.03 ? 60 : u < 0.6 ? 70 : u < 0.63 ? 62 : u < 0.8 ? 74 - (u - 0.63) * 150 : u < 0.87 ? 20 : u < 0.97 ? 20 + Math.sqrt(Math.max(0, 1 - ((u - 0.92) / 0.05) ** 2)) * 14 : 8),
}
export function lathe(): HTMLElement {
  const t = table('Wood turning on a lathe', '#3b2b20'), { x } = t
  let r = new Float32Array(N), paint: (string | null)[] = [], cover = new Float32Array(N), shine = new Float32Array(N), tool: 'chisel' | 'lac' | 'leaf' = 'chisel', col = LAC[0][1], speed = 6, turnBy = 0, touch: [number, number] | null = null, chips: { x: number; y: number; vx: number; vy: number; c: string }[] = [], hum: { g: GainNode; o: OscillatorNode; f: BiquadFilterNode } | null = null, idle = 0
  const load = (k: string) => { r = Float32Array.from({ length: N }, (_, i) => hold(SHAPES[k](i / N), 4, FAT)); paint = Array(N).fill(null); cover = new Float32Array(N); shine = new Float32Array(N) }
  const tints = new Map(LAC.map(([, c]) => [c, [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))])), img = new ImageData(N, FAT * 4), layer = new OffscreenCanvas(N, FAT * 4), lx = layer.getContext('2d')!
  function draw() {
    x.fillStyle = '#3b2b20'; x.fillRect(0, 0, W, H); x.fillStyle = '#5b4030'; x.fillRect(0, 350, W, 90); x.fillStyle = '#4c3527'; x.fillRect(0, 350, W, 6)
    for (const [a, b] of [[14, 46], [R, 46]] as const) { x.fillStyle = '#7b5538'; x.fillRect(a, CY - 86, b, 236); x.fillStyle = '#92694a'; x.fillRect(a, CY - 86, b, 8) } x.fillStyle = '#a9a49c'; x.fillRect(L - 8, CY - 12, 12, 24); x.fillRect(R - 4, CY - 7, 10, 14)
    /* Every point is lit by itself: bright a third of the way down, dark at both edges. */
    const d = img.data, WOOD = [226, 190, 140]; d.fill(0)
    for (let i = 0; i < N; i++) {
      const q = r[i], p = paint[i], c0 = p ? tints.get(p)! : WOOD, k = p ? cover[i] : 0, R0 = c0[0] * k + WOOD[0] * (1 - k), G0 = c0[1] * k + WOOD[1] * (1 - k), B0 = c0[2] * k + WOOD[2] * (1 - k), sl = i ? r[i] - r[i - 1] : 0, lit = hold(1 - sl * 0.16, 0.72, 1.24), s = shine[i]
      for (let y = Math.ceil((FAT - q) * 2); y < (FAT + q) * 2; y++) {
        const v = (y / 2 - FAT) / q, n = Math.sqrt(Math.max(0, 1 - v * v)), m = (0.34 + 0.74 * Math.max(0, n * 0.86 - v * 0.5)) * lit, h = Math.pow(Math.max(0, n * 0.9 - v * 0.44), 60) * (22 + s * 170) + s * 16 * Math.pow(Math.max(0, n * 0.4 + v * 0.9), 24), o = (y * N + i) * 4
        d[o] = Math.min(255, R0 * m + h); d[o + 1] = Math.min(255, G0 * m + h); d[o + 2] = Math.min(255, B0 * m + h); d[o + 3] = 255
      }
    }
    lx.putImageData(img, 0, 0); x.drawImage(layer, L, CY - FAT, N, FAT * 2)
    /* The grain goes round, so you can see how fast it turns. */
    x.lineWidth = 1; for (let k = 0; k < 9; k++) { const a = turnBy + (k / 9) * Math.PI * 2, y = Math.sin(a), z = Math.cos(a); if (z < 0) continue; for (let i = 2; i < N; i += 6) { const v = (1 - cover[i]) * 0.3 * z; if (v < 0.03) continue; x.strokeStyle = `rgb(120 78 40 / ${v})`; x.beginPath(); x.moveTo(L + i, CY + y * r[i]); x.lineTo(L + i + 6, CY + y * r[Math.min(N - 1, i + 6)]); x.stroke() } }
    for (const c of chips) { x.fillStyle = c.c; x.fillRect(c.x, c.y, 5, 2) }
    if (touch) { const [px, py] = touch; x.save(); x.translate(px, py); if (tool === 'chisel') { x.fillStyle = '#c9ccd0'; x.beginPath(); x.moveTo(0, 0); x.lineTo(9, 16); x.lineTo(9, 58); x.lineTo(-9, 58); x.lineTo(-9, 16); x.fill(); x.fillStyle = '#8b5a33'; x.fillRect(-11, 58, 22, 90) } else if (tool === 'lac') { x.fillStyle = col; x.beginPath(); x.roundRect(-13, 0, 26, 150, 6); x.fill(); x.fillStyle = 'rgb(255 255 255 / .22)'; x.fillRect(-8, 4, 5, 140) } else { x.fillStyle = '#8c9a58'; x.beginPath(); x.moveTo(-30, 0); x.quadraticCurveTo(0, 14, 30, 0); x.lineTo(20, 150); x.lineTo(-20, 150); x.fill(); x.strokeStyle = '#6c7a3f'; x.beginPath(); x.moveTo(0, 6); x.lineTo(0, 150); x.stroke() } x.restore() }
  }
  const work = (dt: number) => {
    if (!touch) return; const [px, py] = touch, i0 = Math.round(px - L), wide = tool === 'chisel' ? 7 : tool === 'lac' ? 13 : 24, near = i0 >= 0 && i0 < N, gap = near ? py - (CY + r[i0]) : 99
    if (!near || gap > 6) return
    for (let i = Math.max(1, i0 - wide); i < Math.min(N - 1, i0 + wide); i++) {
      const k = 1 - Math.abs(i - i0) / wide
      if (tool === 'chisel') { const to = Math.max(4, py - CY + Math.abs(i - i0) * 0.9); if (r[i] > to) { r[i] = Math.max(to, r[i] - dt * speed * 14 * (0.4 + k)); cover[i] = 0; paint[i] = null; shine[i] = 0; if (Math.random() < 0.08) chips.push({ x: L + i, y: CY + r[i], vx: (Math.random() - 0.5) * 160, vy: 60 + Math.random() * 120, c: '#e7c99b' }) } }
      else if (tool === 'lac') { const warm = hold((speed - 2.2) / 4); if (warm <= 0) continue; if (paint[i] !== col) { if (cover[i] > 0.35) cover[i] -= dt * 2.6; else { paint[i] = col; cover[i] = 0.02 } } else cover[i] = Math.min(0.55 + warm * 0.45, cover[i] + dt * 2.4 * warm * (0.35 + k)); shine[i] = Math.min(shine[i], 0.25) }
      else if (cover[i] > 0.2) { shine[i] = Math.min(1, shine[i] + dt * 0.24 * speed * k); cover[i] = Math.min(1, cover[i] + dt * 0.25) }
    }
  }
  const sing = (on: boolean) => { if (!on) { if (hum) { hum.g.gain.setTargetAtTime(0, ears().currentTime, 0.04); const h = hum; hum = null; setTimeout(() => h.o.stop(), 300) } return } const a = ears(), o = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain(); o.type = 'sawtooth'; o.frequency.value = 46 + speed * 13; f.type = 'bandpass'; f.frequency.value = tool === 'chisel' ? 1500 : 620; f.Q.value = 0.8; g.gain.value = 0; g.gain.setTargetAtTime(tool === 'leaf' ? 0.03 : 0.07, a.currentTime, 0.05); o.connect(f).connect(g).connect(a.destination); o.start(); hum = { g, o, f } }
  const spin = () => t.loop(dt => { turnBy += dt * speed * 2.4; work(dt); for (const c of chips) { c.vy += 700 * dt; c.x += c.vx * dt; c.y += c.vy * dt } chips = chips.filter(c => c.y < 352); draw(); idle = touch ? 0 : idle + dt; return idle < 6 || chips.length > 0 })
  const words = () => t.say(tool === 'chisel' ? 'Press the chisel up against the wood from below and move it along.' : tool === 'lac' ? (speed < 3 ? 'The lathe is too slow. The lac stays cold and slides off.' : speed < 5 ? 'It sticks, but thinly. Faster, and it will melt properly.' : 'Rubbing makes it hot, the lac melts, and the colour stays on the wood. There is no brush and no water.') : 'A dry leaf spreads the lac while it is still warm, and makes it shine.')
  t.canvas.style.cursor = 'crosshair'; t.drag({ down(p) { touch = p; idle = 0; sing(true); spin(); words() }, move(p) { touch = p }, up() { touch = null; sing(false) } })
  const tools = pick('In your hand', [['chisel', 'Chisel'], ['lac', 'Stick of lac'], ['leaf', 'Dry leaf']], tool, v => { tool = v; words() })
  const dyes = LAC.map(([n, c]) => { const b = press('', () => { col = c; tool = 'lac'; tools.set('lac'); mark(); words() }); b.setAttribute('aria-label', n); b.style.cssText = `background:${c};width:38px;height:30px;padding:0`; return b }), mark = () => dyes.forEach((b, i) => { b.style.outline = LAC[i][1] === col ? '2.5px solid var(--go)' : ''; b.style.outlineOffset = '2px' })
  load('stick'); mark(); spin(); t.say('A stick of ankudu wood, turning. Shape it first.')
  return t.done(tools, row(...dyes), knob('Speed of the lathe', { min: 1, max: 10, value: speed, show: v => (v < 3 ? 'slow' : v < 7 ? 'steady' : 'fast'), on: v => { speed = v; idle = 0; spin(); words() } }), pick('Start from', [['stick', 'A stick'], ['doll', 'A doll'], ['top', 'A top'], ['box', 'A box']], 'stick', v => { load(v); idle = 0; spin(); t.say(v === 'stick' ? 'A fresh stick.' : 'Turned for you. Now give it colour.') }), note('Colours: lac from an insect, with turmeric, lac dye, indigo, leaves and bark.'))
}
