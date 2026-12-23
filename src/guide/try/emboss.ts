import { petalPath, ringPath } from '../../core/cloth'
import { H, knob, note, pick, press, row, strike, table, W } from './kit'

/**
 * Brass sheet on a bed of lac, hammered from the back. The metal keeps every
 * blow as a height, and light falling across those heights is all there is to
 * see. Without the bed the sheet gives way in dents, or tears.
 */
const G = 2, GW = W / G, GH = H / G
export function emboss(): HTMLElement {
  const t = table('A sheet of brass', '#3a2c1c'), { x } = t, z = new Float32Array(GW * GH), img = new ImageData(GW, GH), small = new OffscreenCanvas(GW, GH), sx = small.getContext('2d')!
  let side: 'back' | 'front' = 'back', bed: 'lac' | 'none' = 'lac', tool = 9, torn: [number, number][] = [], dim = 0
  function draw() {
    const f = side === 'back' ? -1 : 1, d = img.data
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const k = j * GW + i, m = side === 'back' ? k : j * GW + (GW - 1 - i), l = z[i && i < GW - 1 ? m - 1 : m], r = z[i && i < GW - 1 ? m + 1 : m], u = z[j ? m - GW : m], b = z[j < GH - 1 ? m + GW : m]
      const nx = (l - r) * f * (side === 'back' ? 1 : -1), ny = (u - b) * f, inv = 1 / Math.sqrt(nx * nx + ny * ny + 1), dif = Math.max(0, (nx * -0.5 + ny * -0.62 + 0.6) * inv), spec = Math.pow(Math.max(0, (nx * -0.3 + ny * -0.42 + 0.86) * inv), 26), grain = ((i * 7 + j * 13) % 5) * 0.8, amb = 0.24 + Math.max(-0.16, Math.min(0.22, z[m] * f * 0.024)), s = amb + dif * 0.92, o = k * 4
      d[o] = Math.min(255, 226 * s + 120 * spec + grain); d[o + 1] = Math.min(255, 170 * s + 104 * spec + grain); d[o + 2] = Math.min(255, 74 * s + 74 * spec); d[o + 3] = 255
    }
    sx.putImageData(img, 0, 0); x.imageSmoothingEnabled = true; x.drawImage(small, 0, 0, W, H); if (dim) { x.fillStyle = `rgb(40 26 10 / ${dim})`; x.fillRect(0, 0, W, H) }
    for (const [a, b] of torn) { const px = side === 'back' ? a : W - a; x.fillStyle = '#140d06'; x.beginPath(); x.ellipse(px, b, 7, 3, 0.6, 0, 7); x.fill(); x.strokeStyle = '#ffe9ae'; x.lineWidth = 1; x.stroke() }
  }
  const blow = (px: number, py: number, r: number, deep: number) => {
    const a = side === 'back' ? px : W - px, s = side === 'back' ? 1 : -1, wide = bed === 'lac' ? r : r * 3.4, hgt = bed === 'lac' ? deep : deep * 0.55, ci = a / G, cj = py / G, R = (wide / G) * 2.2
    for (let j = Math.max(1, Math.floor(cj - R)); j < Math.min(GH - 1, cj + R); j++) for (let i = Math.max(1, Math.floor(ci - R)); i < Math.min(GW - 1, ci + R); i++) { const q = ((i - ci) ** 2 + (j - cj) ** 2) / (wide / G) ** 2, k = j * GW + i, was = z[k]; z[k] += s * hgt * Math.exp(-q * 1.6) * Math.max(0, 1 - Math.abs(was) / 9) }
    if (bed === 'none' && Math.random() < 0.035 && torn.length < 9) { torn.push([a, py]); t.say('It tore. With nothing behind it, thin metal stretches until it gives.') }
  }
  let last: [number, number] | null = null
  const along = (a: [number, number], b: [number, number]) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let i = 1; i <= n; i++) blow(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, tool, 1.05) }
  t.canvas.style.cursor = 'crosshair'; t.drag({ down(p) { last = p; blow(...p, tool, 2.6); strike({ f: 1500 + Math.random() * 300, len: 0.09, loud: 0.14, snap: 0.2, bright: 3800 }); draw() }, move(p) { if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) > 2.5) { along(last, p); if (Math.random() < 0.22) strike({ f: 1500 + Math.random() * 500, len: 0.06, loud: 0.07, snap: 0.12, bright: 4000 }); last = p; draw() } }, up() { last = null } })
  /** Walk along a drawing, hammering. */
  const trace = (d: string, r: number, deep: number, gap = 3) => { const el = document.createElementNS('http://www.w3.org/2000/svg', 'path'); el.setAttribute('d', d); const l = el.getTotalLength(); const was = tool; tool = r; for (let k = 0; k < l; k += gap) { const p = el.getPointAtLength(k); blow(p.x, p.y, r, deep) } tool = was }
  const peacock = () => {
    const keep = [side, bed] as const; side = 'back'; bed = 'lac'; const cx = 310, cy = 268
    for (let i = 0; i < 11; i++) { const a = Math.PI * (1.08 + (0.84 * i) / 10), px = cx + Math.cos(a) * 176, py = cy + Math.sin(a) * 176; trace(`M${cx + Math.cos(a) * 60} ${cy + Math.sin(a) * 60}L${cx + Math.cos(a) * 140} ${cy + Math.sin(a) * 140}`, 4, 1.1); trace(petalPath(px - Math.cos(a) * 30, py - Math.sin(a) * 30, 58, 19, a, 0.62, 0), 4, 1.5); blow(px, py, 11, 5.4) }
    for (let i = 0; i < 26; i++) { blow(cx + Math.sin(i * 0.9) * 13, cy + 6 + i * 2.3, 20 - Math.abs(i - 12) * 0.6, 1.1) } trace(`M${cx} ${cy + 4}C${cx - 24} ${cy - 30} ${cx + 22} ${cy - 50} ${cx - 2} ${cy - 86}`, 11, 1.3); blow(cx - 8, cy - 94, 14, 6); trace(`M${cx - 18} ${cy - 94}L${cx - 38} ${cy - 84}`, 4, 1.8); for (const k of [-1, 0, 1]) { trace(`M${cx - 4} ${cy - 104}L${cx - 4 + k * 13} ${cy - 128}`, 2.4, 1.2); blow(cx - 4 + k * 13, cy - 130, 5, 3.2) } trace(`M${cx - 12} ${cy + 66}L${cx - 14} ${cy + 104}M${cx + 12} ${cy + 66}L${cx + 14} ${cy + 104}`, 4, 1.4)
    trace(ringPath(cx, cy + 128, 14, 10, 20, 7, 0, 0.5, 0), 2.6, 0.9); trace('M34 34H586V406H34Z', 5, 1.1); trace('M50 50H570V390H50Z', 2.6, 0.9); for (let i = 0; i < 27; i++) for (const y of [42, 398]) blow(58 + i * 19.4, y, 4, 2.6); [side, bed] = keep
  }
  const clean = () => { z.fill(0); torn = []; dim = 0 }
  const turn = pick('You are looking at', [['back', 'The back'], ['front', 'The front']], side, v => { side = v; draw(); t.say(v === 'front' ? 'Every hollow has become a hill. From this side a pointed tool now sharpens the lines.' : 'From behind, where most of the work is done.') })
  draw(); t.say('You are looking at the back of a thin sheet of brass. Hammer it: press and draw.')
  return t.done(turn, pick('What is behind the sheet?', [['lac', 'A bed of warm lac'], ['none', 'Nothing']], bed, v => { bed = v; t.say(v === 'lac' ? 'Lac mixed with brick dust and a little oil: soft enough to give way, firm enough to push back.' : 'Now try the same strokes with nothing behind the metal.') }), knob('Tip of the tool', { min: 3, max: 20, value: tool, show: v => (v < 7 ? 'fine' : v < 13 ? 'round' : 'broad'), on: v => { tool = v } }), row(press('Hammer a peacock for me', () => { clean(); peacock(); side = 'back'; turn.set('back'); draw(); t.say('Done from behind. Now turn it over.') }, true), press('Black the hollows', () => { dim = dim ? 0 : 0.16; draw(); t.say(dim ? 'Old brass is dark because dirt stays in the hollows. Tamarind takes it off again.' : 'Rubbed bright with tamarind.') }), press('A new sheet', () => { clean(); draw(); t.say('A new sheet.') })), note('The sheet is thinner than a fingernail. It is hammered cold.'))
}
