import { box, dice, H, hold, mix, note, pick, press, row, table, W, write, type Ctx } from './kit'

/**
 * A brass bell made by the lost-wax way, cut in half so that the inside can
 * be seen. Clay, wax, clay: then fire empties the middle layer and metal
 * takes its place.
 */
type P = readonly [number, number]
const MID = 236
/** Half the outline of the bell, from the top down, as [out from the middle, height]. */
const BELL: P[] = [[0, 96], [20, 98], [40, 106], [54, 122], [62, 146], [67, 176], [72, 208], [80, 238], [96, 262], [104, 276]]
const path = (x: Ctx, off: number, foot = 0) => { const pts = BELL.map(([r, y], i) => { const a = BELL[Math.max(0, i - 1)], b = BELL[Math.min(BELL.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [Math.max(0, i ? r + (dy / l) * off : 0), y - (dx / l) * off] as P }); x.beginPath(); x.moveTo(MID, pts[0][1]); for (const [r, y] of pts) x.lineTo(MID + r, y); const e = pts[pts.length - 1]; x.lineTo(MID + e[0], 276 + foot); x.lineTo(MID - e[0], 276 + foot); for (const [r, y] of [...pts].reverse()) x.lineTo(MID - r, y); x.closePath() }
export function lostwax(): HTMLElement {
  const t = table('A clay mould, cut open', '#e7dcc6'), { x } = t
  let step = 0, vent = true, hot = true, melt = 0, fill = 0, flip = 0, open = 0
  const LAST = 6, specks = (() => { const r = dice(8); return Array.from({ length: 700 }, () => [r() * W, r() * H, r()] as const) })()
  const clay = (c: string, d: string) => { x.fillStyle = c; x.fill(); x.save(); x.clip(); for (const [a, b, s] of specks) { x.fillStyle = s > 0.5 ? d : 'rgb(255 240 220 / .22)'; x.fillRect(a, b, 1.6 + s, 1.6) } x.restore() }
  /** What the metal can't reach: a trapped bubble, or everything past the point where it froze. */
  const short = () => (!hot ? 0.56 : 1), bubble = () => !vent
  function bell(shown: number) {
    // The bell itself, seen from outside, with the wax threads turned to brass.
    x.save(); path(x, 11); x.clip(); const g = x.createLinearGradient(MID - 110, 0, MID + 110, 0); g.addColorStop(0, '#6e4a17'); g.addColorStop(0.3, '#e9bd56'); g.addColorStop(0.45, '#fbe3a0'); g.addColorStop(0.7, '#b9832f'); g.addColorStop(1, '#5a3a11'); x.fillStyle = g; x.fillRect(0, 60, W, 260)
    for (let y = 86; y < 292; y += 7) { x.strokeStyle = 'rgb(70 40 5 / .5)'; x.lineWidth = 1.6; x.beginPath(); x.ellipse(MID, y, 130, 9, 0, 0, Math.PI); x.stroke(); x.strokeStyle = 'rgb(255 236 170 / .4)'; x.lineWidth = 1.1; x.beginPath(); x.ellipse(MID, y + 2.4, 130, 9, 0, 0, Math.PI); x.stroke() }
    for (let i = -4; i < 5; i++) { x.strokeStyle = 'rgb(70 40 5 / .6)'; x.lineWidth = 2.6; x.beginPath(); x.arc(MID + i * 21, 226 + Math.abs(i) * -1.5, 7, 0.6, 5.6); x.stroke(); x.strokeStyle = 'rgb(255 236 170 / .55)'; x.lineWidth = 1.1; x.beginPath(); x.arc(MID + i * 21, 227 + Math.abs(i) * -1.5, 7, 0.6, 5.6); x.stroke() }
    x.restore(); x.strokeStyle = '#8a5c1c'; x.lineWidth = 9; x.beginPath(); x.arc(MID, 72, 15, 0, 7); x.stroke(); x.strokeStyle = '#f1cf7c'; x.lineWidth = 2.5; x.beginPath(); x.arc(MID, 72, 16, 3.4, 5.4); x.stroke()
    x.globalCompositeOperation = 'source-over'; x.fillStyle = '#e7dcc6'
    if (bubble()) { x.beginPath(); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.3; x.lineTo(MID + 46 + Math.cos(a) * (15 + (i % 3) * 5), 150 + Math.sin(a) * (12 + (i % 4) * 4)) } x.fill(); x.beginPath(); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.3; x.lineTo(MID - 34 + Math.cos(a) * (8 + (i % 3) * 3), 124 + Math.sin(a) * 8) } x.fill() }
    if (short() < 1) { x.beginPath(); x.moveTo(0, 40); x.lineTo(W, 40); const y0 = 190; for (let i = 0; i <= 16; i++) x.lineTo(W - (i / 16) * W, y0 + Math.sin(i * 2.4) * 12); x.fill() }
    x.globalAlpha = 1 - shown; x.fillStyle = '#e7dcc6'; if (shown < 1) x.fillRect(0, 40, 470, 280); x.globalAlpha = 1
  }
  function draw() {
    x.fillStyle = '#e7dcc6'; x.fillRect(0, 0, W, H); const g = x.createRadialGradient(MID, 200, 30, MID, 200, 300); g.addColorStop(0, 'rgb(255 250 235 / .7)'); g.addColorStop(1, 'rgb(255 250 235 / 0)'); x.fillStyle = g; x.fillRect(0, 0, W, H)
    const fire = step === 5 && melt > 0 && fill < 1
    x.save(); if (flip) { x.translate(MID, 210); x.rotate(Math.PI * flip); x.translate(-MID, -210) }
    if (step < LAST || open < 1) {
      x.globalAlpha = step === LAST ? 1 - open : 1
      if (step >= 4) { // coarse clay, with a cup of brass at the open end
        path(x, 44, 34); clay('#a2683f', 'rgb(70 35 10 / .35)'); x.strokeStyle = 'rgb(60 30 10 / .5)'; x.lineWidth = 1.5; x.stroke()
        x.fillStyle = fire || melt >= 1 ? '#5a2a12' : '#6b4527'; box(x, MID - 52, 318, 104, 62, 26); x.save(); x.beginPath(); x.roundRect(MID - 70, 300, 140, 96, 34); clay('#a2683f', 'rgb(70 35 10 / .35)'); x.stroke(); x.restore(); box(x, MID - 48, 310, 96, 66, 22); x.fillStyle = '#4a2a16'; x.fill()
        if (fill < 1) { const lump = melt > 0.55; if (lump) { x.fillStyle = '#ffb638'; x.shadowColor = '#ff8a1e'; x.shadowBlur = 24; const lv = 1 - fill; box(x, MID - 44, 372 - 44 * lv, 88, 44 * lv, Math.min(18, 22 * lv)); x.fill(); x.shadowBlur = 0 } else for (let i = 0; i < 9; i++) { x.fillStyle = i % 2 ? '#c4963f' : '#dcb45a'; x.save(); x.translate(MID - 30 + (i % 5) * 15, 334 + Math.floor(i / 5) * 18 + (i % 2) * 5); x.rotate(i); box(x, -8, -5, 16, 10, 2); x.fill(); x.restore() } }
      }
      if (step >= 3) { path(x, 19, 6); clay('#c08a58', 'rgb(110 60 20 / .25)') }
      if (step >= 2) { path(x, 11); x.fillStyle = step >= 5 && melt > 0.3 ? '#3a1d0d' : '#3a1d0d'; x.fill() }
      if (step >= 2 && melt < 1) { // wax thread, melting away from the top
        x.save(); path(x, 11); x.clip(); x.fillStyle = '#d8a93a'; const gone = melt * 200; x.fillRect(0, 60 + gone, W, 260); x.strokeStyle = 'rgb(120 80 10 / .55)'; x.lineWidth = 1.2; for (let y = 84 + gone; y < 292; y += 7) { x.beginPath(); x.moveTo(MID - 130, y); x.lineTo(MID + 130, y); x.stroke() } x.restore()
      }
      if (fill > 0) { // metal rising from the mouth, which is now at the top
        x.save(); path(x, 11); x.clip(); const reach = fill * short(); x.fillStyle = step === LAST ? '#d9a63c' : '#ff9d2b'; const top = 300, low = 84, yy = mix(low, top, reach); x.fillRect(0, short() < 1 ? top - (top - low) * reach : low, W, short() < 1 ? (top - low) * reach : yy - low)
        if (bubble()) { x.fillStyle = '#3a1d0d'; x.beginPath(); x.ellipse(MID + 60, 150, 16, 22, 0, 0, 7); x.ellipse(MID - 46, 118, 10, 9, 0, 0, 7); x.fill() } x.restore()
      }
      if (step >= 1) { path(x, 0, 6); clay('#8d5d3c', 'rgb(50 25 8 / .3)'); if (step === 1) { x.strokeStyle = 'rgb(60 30 10 / .4)'; x.lineWidth = 1.2; x.stroke() } }
      if (step >= 3 && vent) { x.strokeStyle = melt >= 1 ? '#3a1d0d' : '#d8a93a'; x.lineWidth = 5; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(MID + s * 70, 150); x.lineTo(MID + s * (step >= 4 ? 122 : 92), 126); x.stroke() } }
      x.globalAlpha = 1
    }
    x.restore()
    if (fire) for (let i = 0; i < 26; i++) { const a = performance.now() / 260 + i * 1.7, px = MID - 170 + i * 13.4, hh = 34 + Math.sin(a) * 16 + (i % 3) * 12; x.fillStyle = i % 3 ? 'rgb(240 120 30 / .5)' : 'rgb(255 200 70 / .6)'; x.beginPath(); x.moveTo(px - 13, 440); x.quadraticCurveTo(px - 10, 440 - hh * 0.6, px + Math.sin(a * 1.3) * 5, 440 - hh * 1.5); x.quadraticCurveTo(px + 10, 440 - hh * 0.6, px + 13, 440); x.fill() }
    if (step === 5 && melt > 0.1 && melt < 1) { x.strokeStyle = 'rgb(120 100 80 / .4)'; x.lineWidth = 5; for (const s of vent ? [-1, 1] : []) { x.beginPath(); const px = MID + s * 124; x.moveTo(px, 122); x.bezierCurveTo(px + 12 * s, 96, px - 8 * s, 74, px + 10 * s, 44); x.stroke() } }
    if (step === LAST && open > 0) bell(open)
    /* Names for what is there now. */
    const names: [number, string, string, number][] = [[1, 'Clay core', '#8d5d3c', 262], [2, 'Wax thread', '#d8a93a', 226], [3, 'Fine clay', '#c08a58', 190], [4, 'Coarse clay', '#a2683f', 154]]; if (step < LAST) for (const [n, s, c, y] of names) if (step >= n) { const gone = n === 2 && melt >= 1; x.fillStyle = gone ? (fill >= 1 ? '#ff9d2b' : '#3a1d0d') : c; box(x, 432, y - 12, 18, 18, 4); x.fill(); write(x, gone ? (fill >= 1 ? 'Brass' : 'Nothing at all') : s, 460, y + 2, { size: 16 }) }
  }
  const SAY = ['', 'A core of clay and sand, the shape of the inside. It has dried for days.', 'Wax, rolled into threads as thin as string and wound round and round. Every pattern is made now, in wax.', '', 'Coarse clay with rice husk, a cup at the bottom with lumps of old brass in it, and everything closed up.', '', '']
  const next = () => {
    if (step >= LAST) { begin(); return } step++
    if (step === 3) { t.say(`River clay as fine as cream, painted on. It takes every line of the wax. ${vent ? 'Two threads of wax lead outside, so that air can get out later.' : 'There is no way out for the air.'}`); draw() }
    else if (step === 5) { t.say('Into the fire. The wax melts, soaks away and burns, and leaves a space exactly its own shape. The brass melts too.'); t.loop(dt => { if (melt < 1) melt = hold(melt + dt * 0.36); else if (flip < 1) { if (!flip) t.say('Now quickly: out of the fire and upside down.'); flip = hold(flip + dt * 0.8) } else { if (!fill) t.say('The brass runs into the space where the wax was.'); fill = hold(fill + dt * 0.55) } draw(); if (fill === 1) { t.say(hot ? 'Full. Let it cool, and then break it open.' : 'The mould had cooled, and the metal froze on its way. Break it open and see.'); return false } return true }) }
    else if (step === LAST) { t.loop(dt => { open = hold(open + dt * 0.9); draw(); if (open === 1) { t.say(!hot ? 'Half a bell. The metal set before it got to the end. Everything has to be done again, from the clay up.' : bubble() ? 'Holes. The air had no way out, and brass can’t go where air is.' : 'A bell, with every thread of wax turned to brass. The mould is in pieces, so there will never be another one quite like it.'); return false } return true }) }
    else { t.say(SAY[step]); draw() }
    go.textContent = NAMES[step]
  }
  const NAMES = ['Make the core', 'Wind the wax', 'Paint on fine clay', 'Pack it in coarse clay', 'Fire it', 'Break the mould', 'Begin again'], go = press(NAMES[0], next, true)
  const begin = () => { step = melt = fill = flip = open = 0; t.loop(() => false); draw(); t.say('Nothing yet. Everything starts from the inside.'); go.textContent = NAMES[0] }
  begin()
  return t.done(row(go), pick('Leave a way out for the air?', [['yes', 'Yes'], ['no', 'No']], 'yes', v => { vent = v === 'yes'; begin() }), pick('When the brass goes in, the mould is', [['hot', 'Red hot'], ['cold', 'Already cooling']], 'hot', v => { hot = v === 'hot'; begin() }), note('Cut open so that you can see inside. The first time leave everything as it is, then change one thing.'))
}
