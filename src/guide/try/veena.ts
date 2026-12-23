import { box, ears, H, hold, knob, note, press, row, table, TAU, W, write } from './kit'

/**
 * The neck of a veena with its twenty-four frets. Where a finger stops the
 * string decides how much of it is left to swing, and so the note. Pulling it
 * sideways stretches it and bends the note upwards, which frets alone can't do.
 */
const NUT = 96, BRIDGE = 566, LEN = BRIDGE - NUT, FRETS = 24, TOP = 150, STR = [168, 182, 196, 210]
const SWARA: [string, string][] = [['స', 'Sa'], ['రి₁', 'Ri 1'], ['రి₂', 'Ri 2'], ['గ₂', 'Ga 2'], ['గ₃', 'Ga 3'], ['మ₁', 'Ma 1'], ['మ₂', 'Ma 2'], ['ప', 'Pa'], ['ద₁', 'Da 1'], ['ద₂', 'Da 2'], ['ని₂', 'Ni 2'], ['ని₃', 'Ni 3']]
const fretX = (n: number) => NUT + LEN * (1 - 2 ** (-n / 12))
/** A plucked string worked out sample by sample: a burst of noise going round a loop that dulls it a little each time. */
function pluck(f: number, bend: (t: number) => number, len = 3) {
  const a = ears(), sr = a.sampleRate, n = Math.floor(sr * len), buf = a.createBuffer(1, n, sr), d = buf.getChannelData(0), line = new Float32Array(4096); let w = 0, low = 0, dc = 0; const P0 = sr / f
  for (let i = 0; i < P0; i++) line[i] = (Math.random() * 2 - 1) * Math.min(1, i / 20); w = Math.ceil(P0)
  for (let i = 0; i < n; i++) { const p = sr / (f * bend(i / sr)), at = w - p, i0 = Math.floor(at), fr = at - i0, s = line[i0 & 4095] * (1 - fr) + line[(i0 + 1) & 4095] * fr; low = low * 0.42 + s * 0.58; const v = low * 0.9972; line[w & 4095] = v; w++; dc = dc * 0.995 + v * 0.005; const e = 1 - i / n; d[i] = Math.tanh((v - dc) * 2.6) * 0.6 * e } // the slight buzz of a curved bridge
  const s = a.createBufferSource(), g = a.createGain(), body = a.createBiquadFilter(); s.buffer = buf; body.type = 'peaking'; body.frequency.value = 260; body.gain.value = 7; g.gain.value = 0.7; s.connect(body).connect(g).connect(a.destination); s.start()
}
export function veena(): HTMLElement {
  const t = table('The neck of a veena', '#2b1a12'), { x } = t
  let fret = 0, down: number | null = null, pull = 0, ring = 0, peak = 0, clock = 0, base = 130.8, busy = false
  const f = (n: number, up = 0) => base * 2 ** ((n + up) / 12)
  function draw() {
    x.fillStyle = '#2b1a12'; x.fillRect(0, 0, W, H); const g = x.createLinearGradient(0, TOP, 0, TOP + 80); g.addColorStop(0, '#8a4b24'); g.addColorStop(0.5, '#6d3718'); g.addColorStop(1, '#43200d'); x.fillStyle = g
    x.beginPath(); x.arc(BRIDGE + 14, 190, 128, 0, 7); x.fill(); x.strokeStyle = 'rgb(255 220 160 / .3)'; x.lineWidth = 1.5; for (const r of [120, 112]) { x.beginPath(); x.arc(BRIDGE + 14, 190, r, 0, 7); x.stroke() } for (let i = 0; i < 30; i++) { const a = (i / 30) * TAU; x.fillStyle = '#f0dcb0'; x.beginPath(); x.arc(BRIDGE + 14 + Math.cos(a) * 116, 190 + Math.sin(a) * 116, 1.6, 0, 7); x.fill() }
    x.fillStyle = g; box(x, 34, TOP, 470, 80, 6); x.fill(); x.fillStyle = '#1d110b'; box(x, NUT - 6, TOP + 7, 376, 66, 3); x.fill()
    // The curled head at the far end.
    x.fillStyle = '#8a4b24'; x.beginPath(); x.moveTo(40, TOP + 4); x.bezierCurveTo(-4, TOP - 14, 0, TOP + 96, 44, TOP + 78); x.fill(); x.fillStyle = '#f0dcb0'; x.beginPath(); x.arc(22, TOP + 28, 4, 0, 7); x.fill(); x.fillStyle = '#17110d'; x.beginPath(); x.arc(22, TOP + 28, 2, 0, 7); x.fill()
    for (let n = 1; n <= FRETS; n++) { const px = fretX(n); x.fillStyle = '#d9a63c'; x.fillRect(px - 1.6, TOP + 9, 3.2, 62); x.fillStyle = 'rgb(255 245 200 / .7)'; x.fillRect(px - 1.6, TOP + 9, 1, 62); if (n % 12 === 0 || n === 7) { x.fillStyle = '#f0dcb0'; x.beginPath(); x.arc(px - (px - fretX(n - 1)) / 2, TOP + 40, 3, 0, 7); x.fill() } }
    x.fillStyle = '#e8d6ae'; x.fillRect(BRIDGE - 4, TOP + 6, 8, 68); x.fillStyle = '#e8d6ae'; x.fillRect(NUT - 7, TOP + 7, 5, 66)
    STR.forEach((y, i) => { x.strokeStyle = i ? '#cdbd97' : '#fff0c8'; x.lineWidth = i ? 0.9 + i * 0.35 : 1.6; const px = fretX(fret), dy = i ? 0 : pull; x.beginPath(); x.moveTo(NUT - 6, y); if (i || !fret) { const amp = i ? 0 : ring; for (let k = 0; k <= 60; k++) { const u = k / 60; x.lineTo(NUT + LEN * u, y + Math.sin(u * Math.PI) * Math.sin(clock * 47) * amp) } } else { x.lineTo(px, y + dy); for (let k = 0; k <= 60; k++) { const u = k / 60; x.lineTo(px + (BRIDGE - px) * u, y + dy * (1 - u) + Math.sin(u * Math.PI) * Math.sin(clock * 47) * ring) } } x.stroke() })
    if (fret) { const px = fretX(fret) - 8; x.fillStyle = '#a56b43'; x.beginPath(); x.ellipse(px, STR[0] + pull - 3, 11, 14, 0.2, 0, 7); x.fill(); x.fillStyle = '#e4bfa0'; x.beginPath(); x.ellipse(px, STR[0] + pull - 8, 6, 7, 0.2, 0, 7); x.fill() }
    const bend = pull / 11, [te, en] = SWARA[fret % 12]; write(x, te, 40, 72, { size: 46, te: true, bold: true, color: '#ffe9bd' }); write(x, `${en}${fret >= 12 ? ', one octave up' : ''}`, 40, 98, { size: 16, color: '#cdb491' }); if (bend > 0.15) write(x, `pulled up by ${bend.toFixed(1)} half-steps`, 40, 120, { size: 15, color: '#ffb35c' })
    /* How much of the string is free to swing. */
    const y = 330, px = fretX(fret); x.fillStyle = 'rgb(255 255 255 / .1)'; box(x, NUT, y, LEN, 14, 7); x.fill(); x.fillStyle = '#d9a63c'; box(x, px, y, BRIDGE - px, 14, 7); x.fill(); write(x, `${Math.round(100 * 2 ** (-fret / 12))} parts in 100 of the string can swing`, NUT, y + 36, { size: 15, color: '#ffe9bd' }); write(x, `${f(fret, bend).toFixed(0)} times a second`, BRIDGE, y + 36, { size: 15, mid: 'right', color: '#ffe9bd' })
    write(x, fret === 12 ? 'Exactly half: the same note, an octave higher' : fret === 7 ? 'Two thirds: Pa, the note that goes with Sa best' : fret === 5 ? 'Three quarters: Ma' : fret === 24 ? 'A quarter: two octaves up' : '', NUT, y + 62, { size: 15, color: '#ffb35c' })
  }
  const swing = () => t.loop(dt => { clock += dt; ring *= Math.exp(-dt * 1.5); if (down === null && !busy) pull *= Math.exp(-dt * 5); draw(); return ring > 0.15 || pull > 0.3 || down !== null || busy })
  const play = (n: number, bend: (t: number) => number = () => 1) => { fret = n; ring = 7; pluck(f(n), bend); swing() }
  const at = (px: number) => { if (px < NUT) return 0; for (let n = 1; n <= FRETS; n++) if (px < fretX(n) + 1) return n; return 0 }
  t.canvas.style.cursor = 'pointer'; t.drag({ down(p) { if (p[1] < TOP - 6 || p[1] > TOP + 90) return false; down = p[1]; pull = peak = 0; const n = at(p[0]); play(n); t.say(n ? `Stopped at fret ${n}. Now hold it and pull downwards.` : 'The open string. This is Sa.') }, move(p) { if (down === null) return; pull = hold(p[1] - down, 0, 44); peak = Math.max(peak, pull) }, up() { down = null; if (peak > 6 && fret) { const deep = peak / 11; busy = true; let c = 0; const shape = (s: number) => (s < 0.12 ? 0 : s < 0.42 ? (s - 0.12) / 0.3 : s < 1 ? 1 : s < 1.35 ? 1 - (s - 1) / 0.35 : 0); pluck(f(fret), s => 2 ** ((shape(s) * deep) / 12), 3); ring = 7; t.say(`That is a gamakam. The finger stayed on fret ${fret}, and the note went up ${deep.toFixed(1)} half-steps and came back. A piano has no way to do this.`); t.loop(dt => { c += dt; clock += dt; ring *= Math.exp(-dt * 1.4); pull = shape(c) * peak; draw(); if (c > 2.6) { busy = false; pull = 0; draw(); return false } return true }) } } })
  const scale = (notes: number[], say: string) => { t.say(say); busy = true; let i = 0, c = 9; t.loop(dt => { clock += dt; c += dt; ring *= Math.exp(-dt * 1.5); if (c > 0.48) { if (i >= notes.length) { if (c > 1.6) { busy = false; return false } } else { fret = notes[i]; ring = 7; pluck(f(fret), () => 1, 1.8); i++; c = 0 } } draw(); return true }) }
  draw(); t.say('Click anywhere on the neck. The string sounds from that fret to the bridge.')
  return t.done(row(press('Sa ri ga ma pa da ni sa', () => scale([0, 1, 4, 5, 7, 8, 11, 12, 11, 8, 7, 5, 4, 1, 0], 'Mayamalavagaula, the scale every student begins with, up and down.'), true)), row(press('Halve the string', () => { play(12); t.say('Half the string, twice the speed. Your ear says that it is the same note.') }), press('How to bend a note', () => { t.say('Press on a fret, hold the button down, pull towards the bottom of the picture, and let go.') }), press('Two thirds', () => { play(7); t.say('Two thirds of the string gives Pa. Pythagoras noticed the same thing in Greece.') })), knob('Tuning', { min: 98, max: 175, value: 131, show: v => (v < 118 ? 'deep' : v < 145 ? 'usual' : 'high'), on: v => { base = v; if (!busy) play(0) } }), note('The frets stand in a bed of black wax. A maker sets each of the twenty-four by ear, and does it again when the wax sinks.'))
}
