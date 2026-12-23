import { h } from '../../app/ui'
import { lively } from '../../app/flourish'
import { petalPath, ringPath } from '../../core/cloth'

/**
 * A piece of cotton and the pots of a kalamkari workshop. Anything may be done
 * in any order, and the cloth answers as real cloth would: iron needs tannin
 * to go black, dye needs alum to stay, wax keeps blue out, and yellow is the
 * first to leave.
 */
const W = 620, H = 440
type Brush = 'iron' | 'alum' | 'wax' | 'yellow'
export function dyebench(): HTMLElement {
  const cloth = h('canvas', { width: W * 2, height: H * 2, 'aria-label': 'A piece of cloth to dye' }), x = cloth.getContext('2d')!, k = 2
  const layer = () => { const c = new OffscreenCanvas(W * k, H * k), t = c.getContext('2d')!; t.scale(k, k); t.lineCap = t.lineJoin = 'round'; return t }
  let black = layer(), rust = layer(), alum = layer(), red = layer(), wax = layer(), blue = layer(), yellow = layer()
  let milk = false, stained = 0, sun = 0, brush: Brush | null = null, busy = false, poor = false
  const says = h('p', { class: 'says', 'aria-live': 'polite' })
  const tint = (m: typeof black, color: string, blur = 0) => { const c = new OffscreenCanvas(W * k, H * k), t = c.getContext('2d')!; if (blur) t.filter = `blur(${blur * k}px)`; t.drawImage(m.canvas, 0, 0); t.filter = 'none'; t.globalCompositeOperation = 'source-in'; t.fillStyle = color; t.fillRect(0, 0, W * k, H * k); return c }
  // The threads of the cloth itself, over everything.
  const weave = (() => { const c = new OffscreenCanvas(6, 6), t = c.getContext('2d')!; t.fillStyle = 'rgb(90 70 40 / .06)'; t.fillRect(0, 0, 3, 3); t.fillRect(3, 3, 3, 3); t.fillStyle = 'rgb(255 255 255 / .16)'; t.fillRect(3, 0, 3, 3); t.fillRect(0, 3, 3, 3); return x.createPattern(c, 'repeat')! })()
  function paint() {
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.fillStyle = milk ? '#ecdfb9' : '#f5f1e6'; x.fillRect(0, 0, W * k, H * k)
    if (stained) { x.globalAlpha = stained; x.fillStyle = '#d98f77'; x.fillRect(0, 0, W * k, H * k); x.globalAlpha = 1 }
    x.globalCompositeOperation = 'multiply'
    x.globalAlpha = 0.5; x.drawImage(tint(alum, '#e8c3b0', milk ? 0 : 3), 0, 0); x.globalAlpha = 1
    x.drawImage(tint(red, poor ? '#cd8069' : '#a5281d', milk ? 0 : 3), 0, 0)
    x.drawImage(tint(blue, '#3f5f9e'), 0, 0)
    x.globalAlpha = 0.92 * (1 - sun); x.drawImage(tint(yellow, '#e8b526'), 0, 0); x.globalAlpha = 1
    x.drawImage(tint(rust, '#b27a3c', milk ? 0.4 : 2.2), 0, 0); x.drawImage(tint(black, '#1e1815'), 0, 0)
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 0.5; x.drawImage(tint(wax, '#f3e6b8'), 0, 0); x.globalAlpha = 1
    x.fillStyle = weave; x.fillRect(0, 0, W * k, H * k)
  }
  /* The drawing done for you: a lotus among leaves. */
  const cx = W / 2, cy = H / 2, T = Math.PI * 2, big = ringPath(cx, cy, 8, 34, 74, 24, 0, 0.55, 0.2), small = ringPath(cx, cy, 8, 24, 40, 13, T / 16, 0.55, 0.2)
  const leaves = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * T + 0.13, r = 128, lx = cx + Math.cos(a) * r * 1.34, ly = cy + Math.sin(a) * r; return petalPath(lx, ly, 62, 15, a + 0.75, 0.45, 0) }).join('')
  const disc = `M${cx - 22} ${cy}a22 22 0 1 0 44 0a22 22 0 1 0 -44 0Z`, vine = `M${cx - 172} ${cy}a172 128 0 1 0 344 0a172 128 0 1 0 -344 0Z`, frame = `M16 16H${W - 16}V${H - 16}H16ZM26 26H${W - 26}V${H - 26}H26Z`, dots = Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * T, r = i ? 12 : 0; return `M${cx + Math.cos(a) * r - 1.6} ${cy + Math.sin(a) * r}a1.600 1.600 0 1 0 3.200 0a1.600 1.600 0 1 0 -3.200 0Z` }).join('')
  const line = (t: typeof black) => { t.strokeStyle = '#000'; t.lineWidth = 2.5; for (const d of [frame, vine, big, small, disc, leaves]) t.stroke(new Path2D(d)); t.lineWidth = 1.1; for (const d of [big, leaves]) { t.save(); t.setLineDash([1, 5]); t.stroke(new Path2D(d)); t.restore() } t.fillStyle = '#000'; t.fill(new Path2D(dots)) }
  const fill = (t: typeof black, ...d: string[]) => { t.fillStyle = '#000'; for (const p of d) t.fill(new Path2D(p)) }
  const any = (t: typeof black) => t.getImageData(0, 0, W * k, H * k).data.some((v, i) => i % 4 === 3 && v > 20)
  const say = (s: string) => { says.textContent = s; paint(); states() }

  const act: Record<string, () => void> = {
    milk: () => { milk = true; say(any(rust) ? 'Now the cloth holds tannin, but the rusty lines you drew earlier have already set. Draw again beside them and compare.' : 'The cloth drinks tannin from the fruit and fat from the milk, and dries to the colour of cream. It is ready for iron.') },
    iron: () => { brush = 'iron'; say(milk ? 'Draw. The ink leaves the pen nearly clear and goes black where it meets the tannin.' : 'Draw, and look at the colour. There is no tannin in this cloth, and no fat to stop the ink running.') },
    alum: () => { brush = 'alum'; say('Paint wherever you want red. Alum has no colour, so it is tinted a little, or you would lose your place.') },
    red: () => { const had = any(alum); red.globalCompositeOperation = 'source-over'; red.save(); red.setTransform(1, 0, 0, 1, 0, 0); red.drawImage(alum.canvas, 0, 0); red.restore(); alum = layer(); poor = !milk; stained = 0.5; brush = null; say(had ? 'Everything comes out of the pot pink, and the parts with alum are red. Now find out what stays: wash it.' : 'The whole cloth is pink. It looks dyed. Wash it and see.') },
    wash: () => { const was = stained; stained = was ? 0.06 : 0; brush = null; say(!was ? 'Clean, and nothing has moved. What was fixed stays fixed.' : any(red) ? 'The loose dye runs away down the river. Only the alum held on to any.' : 'It is all gone. Without alum the dye had nothing to hold.') },
    wax: () => { brush = 'wax'; say('Cover everything that must not turn blue. This is the slow part: in the workshop it is done on both sides.') },
    blue: () => { const m = new OffscreenCanvas(W * k, H * k), t = m.getContext('2d')!; t.fillRect(0, 0, W * k, H * k); t.globalCompositeOperation = 'destination-out'; t.drawImage(wax.canvas, 0, 0); const waxed = any(wax); blue.save(); blue.setTransform(1, 0, 0, 1, 0, 0); blue.drawImage(m, 0, 0); blue.restore(); wax = layer(); brush = null; say(waxed ? 'It comes out of the vat yellow-green and turns blue in the air. Then the wax is boiled off, and what it covered is untouched.' : 'Indigo asks for no salt and spares nothing. With no wax, the whole cloth is blue.') },
    yellow: () => { brush = 'yellow'; say('Yellow goes on by hand. Over blue it makes green.') },
    sun: () => { sun = Math.min(0.94, sun + 0.94); brush = null; say(any(yellow) ? 'Yellow is the first to go, so green leaves turn blue. Look for that on an old chintz in a museum.' : 'Black, red and blue have hardly changed. That is what the traders paid for.') },
  }
  const POTS: [string, string, string, string][] = [['milk', 'Milk and myrobalan', 'soak', '#ecdfb9'], ['iron', 'Iron pen', 'draw', '#2a211c'], ['alum', 'Alum brush', 'paint', '#efd9cd'], ['red', 'Red pot', 'boil', '#a5281d'], ['wash', 'The river', 'wash', '#8fb7c4'], ['wax', 'Wax brush', 'paint', '#e9d48a'], ['blue', 'Blue vat', 'dip', '#3f5f9e'], ['yellow', 'Yellow brush', 'paint', '#e8b526'], ['sun', 'Two hundred years', 'fade', '#f3c969']]
  const pots = POTS.map(([id, name, how, c]) => h('button', { type: 'button', 'data-pot': id, onclick: () => { if (!busy) act[id]() } }, h('i', { style: `--c:${c}` }), h('b', {}, name), h('small', {}, how)))
  const states = () => pots.forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.pot === brush)); b.classList.toggle('done', b.dataset.pot === 'milk' && milk) })
  const mine: Record<Brush, () => void> = { iron: () => line(milk ? black : rust), alum: () => fill(alum, big, small), wax: () => { wax.fillRect(0, 0, W, H); wax.globalCompositeOperation = 'destination-out'; fill(wax, leaves); wax.globalCompositeOperation = 'source-over' }, yellow: () => fill(yellow, disc, leaves) }
  const forMe = h('button', { type: 'button', class: 'plain', onclick: () => { if (busy) return; if (brush) { mine[brush](); paint(); states() } else say('Pick up the iron pen, the alum, the wax or the yellow first.') } }, 'Draw this part for me')
  const reset = () => { black = layer(); rust = layer(); alum = layer(); red = layer(); wax = layer(); blue = layer(); yellow = layer(); milk = poor = false; stained = sun = 0; brush = null }
  const whole = async () => { if (busy) return; busy = true; reset(); paint(); const wait = (n: number) => new Promise(r => setTimeout(r, lively() ? n : 60)); for (const [id, own] of [['milk'], ['iron', 1], ['alum', 1], ['red'], ['wash'], ['wax', 1], ['blue'], ['yellow', 1]] as [string, number?][]) { if (!cloth.isConnected) break; act[id](); await wait(own ? 1500 : 2700); if (own) { mine[brush!](); paint(); await wait(1700) } } brush = null; busy = false; say('Eight steps, and every one was there to help another. Now start again and leave one out.') }

  let last: [number, number] | null = null
  const at = (e: PointerEvent): [number, number] => { const r = cloth.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H] }
  const stroke = (a: [number, number], b: [number, number], press: number) => { const t = brush === 'iron' ? (milk ? black : rust) : brush === 'alum' ? alum : brush === 'wax' ? wax : yellow; t.strokeStyle = '#000'; t.lineWidth = brush === 'iron' ? 1.6 + 3 * press : brush === 'wax' ? 30 : 17; t.beginPath(); t.moveTo(...a); t.lineTo(b[0] + 0.01, b[1]); t.stroke() }
  cloth.onpointerdown = e => { if (!brush || busy) { if (!busy) say('Choose the iron pen or a brush, then draw here.'); return } cloth.setPointerCapture(e.pointerId); last = at(e); stroke(last, last, e.pressure || 0.5); paint() }
  let due = false
  cloth.onpointermove = e => { if (!last) return; for (const c of e.getCoalescedEvents?.() ?? [e]) { const p = at(c); stroke(last, p, c.pressure || 0.5); last = p } if (!due) { due = true; requestAnimationFrame(() => { due = false; paint() }) } }
  cloth.onpointerup = cloth.onpointercancel = () => { last = null }

  const el = h('div', { class: 'bench' }, h('div', { class: 'cloth-frame' }, cloth, says), h('div', { class: 'pots' }, ...pots, h('div', { class: 'row' }, forMe, h('button', { type: 'button', class: 'plain', onclick: () => { if (!busy) { reset(); say('A fresh piece of cotton. Which pot first?') } } }, 'New cloth'), h('button', { type: 'button', class: 'act', onclick: () => void whole() }, 'Show me the whole thing'))))
  says.textContent = 'A fresh piece of cotton. Which pot first?'; paint(); states()
  return el
}
