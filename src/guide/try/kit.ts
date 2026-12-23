import { h } from '../../app/ui'

/** The size every experiment is drawn at. The page scales it to fit. */
export const W = 620, H = 440, TAU = Math.PI * 2
export type Ctx = CanvasRenderingContext2D
export const mix = (a: number, b: number, t: number) => a + (b - a) * t, hold = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
/** Chance that comes out the same every time, so a drawing doesn't jump about. */
export const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }

export interface Table {
  x: Ctx; canvas: HTMLCanvasElement
  /** What has just happened, in words under the picture. */
  say(s: string): void
  at(e: PointerEvent): [number, number]
  /** Move the picture until `step` answers false. A new movement ends the one before. */
  loop(step: (dt: number, t: number) => boolean | void): void
  drag(o: { down(p: [number, number], e: PointerEvent): boolean | void; move?(p: [number, number], e: PointerEvent): void; up?(): void }): void
  done(...tools: (Node | null)[]): HTMLElement
}
export function table(label: string, ground = '#f3ecdc'): Table {
  const canvas = h('canvas', { width: W * 2, height: H * 2, 'aria-label': label, role: 'img', style: `background:${ground};cursor:default` }), x = canvas.getContext('2d')!
  x.scale(2, 2); x.lineCap = x.lineJoin = 'round'
  const says = h('p', { class: 'says', 'aria-live': 'polite' })
  let turn = 0, shown = true
  new IntersectionObserver(l => { shown = l[l.length - 1].isIntersecting }).observe(canvas)
  const at = (e: PointerEvent): [number, number] => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H] }
  return {
    x, canvas, at, say: s => { says.textContent = s },
    loop(step) {
      const mine = ++turn; let was = 0, wait = 0, seen = false
      const next = (t: number) => {
        if (mine !== turn) return
        if (!canvas.isConnected) { if (!seen && wait++ < 600) requestAnimationFrame(next); return }
        seen = true; const dt = was ? Math.min(0.05, (t - was) / 1000) : 0; was = t
        if (!shown || step(dt, t / 1000) !== false) requestAnimationFrame(next)
      }
      requestAnimationFrame(next)
    },
    drag(o) {
      let on = false
      canvas.onpointerdown = e => { if (o.down(at(e), e) === false) return; on = true; canvas.setPointerCapture(e.pointerId) }
      canvas.onpointermove = e => { if (on) for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) o.move?.(at(c), c) }
      canvas.onpointerup = canvas.onpointercancel = () => { if (on) { on = false; o.up?.() } }
    },
    done: (...tools) => h('div', { class: 'bench' }, h('div', { class: 'cloth-frame' }, canvas, says), h('div', { class: 'tools' }, ...tools)),
  }
}

/** A slider with its name and what it stands at. */
export function knob(name: string, o: { min: number; max: number; step?: number; value: number; show?: (v: number) => string; on(v: number): void }) {
  const out = h('output', {}), show = (v: number) => { out.textContent = o.show?.(v) ?? String(v) }
  const bar = h('input', { type: 'range', min: String(o.min), max: String(o.max), step: String(o.step ?? 1), value: String(o.value), 'aria-label': name, oninput: () => { show(+bar.value); o.on(+bar.value) } }) as HTMLInputElement
  bar.value = String(o.value); show(o.value)
  return Object.assign(h('label', { class: 'knob' }, h('span', {}, name), out, bar), { set(v: number) { bar.value = String(v); show(v) } })
}
/** One of a few. */
export function pick<T extends string>(name: string, ways: [T, string][], now: T, on: (v: T) => void) {
  const all = ways.map(([id, text]) => h('button', { type: 'button', 'data-v': id, onclick: () => { set(id); on(id) } }, text)), set = (v: T) => all.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)))
  set(now); return Object.assign(h('fieldset', { class: 'pick' }, h('legend', {}, name), ...all), { set })
}
export const press = (name: string, run: () => void, main = false) => h('button', { type: 'button', class: main ? 'act' : 'plain', onclick: run }, name)
export const row = (...k: Node[]) => h('div', { class: 'row' }, ...k)
export const note = (s: string) => h('p', { class: 'small' }, s)

/* ---------- sound ---------- */

let ac: AudioContext | null = null
export const ears = () => { ac ??= new AudioContext(); if (ac.state === 'suspended') void ac.resume(); return ac }
let hiss: AudioBuffer | null = null
const noise = (a: AudioContext) => { if (!hiss) { hiss = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 } return hiss }
/** One stroke: a body that rings at `f`, falling a little as it dies, and a skin that snaps. */
export function strike(o: { f: number; len?: number; loud?: number; snap?: number; at?: number; bend?: number; bright?: number }) {
  const a = ears(), t = a.currentTime + 0.01 + (o.at ?? 0), len = o.len ?? 0.35, loud = o.loud ?? 0.5
  const body = a.createOscillator(), g = a.createGain(); body.frequency.setValueAtTime(o.f * (o.bend ?? 1.25), t); body.frequency.exponentialRampToValueAtTime(o.f, t + 0.05)
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len); body.connect(g).connect(a.destination); body.start(t); body.stop(t + len + 0.05)
  if (o.snap) { const n = a.createBufferSource(), f = a.createBiquadFilter(), s = a.createGain(); n.buffer = noise(a); f.type = 'bandpass'; f.frequency.value = o.bright ?? 2600; f.Q.value = 0.7; s.gain.setValueAtTime(o.snap, t); s.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); n.connect(f).connect(s).connect(a.destination); n.start(t, Math.random() * 0.5, 0.12) }
}

/* ---------- drawing ---------- */

/** Write on the picture. `y` is the line the letters stand on. */
export function write(x: Ctx, s: string, px: number, py: number, o: { size?: number; color?: string; mid?: boolean | 'right'; bold?: boolean; te?: boolean; wide?: number } = {}) {
  x.font = `${o.bold ? 600 : 400} ${o.size ?? 14}px ${o.te ? '"Anek Telugu Variable",' : ''}"Anek Latin Variable",sans-serif`; x.fillStyle = o.color ?? '#4a4038'; x.textAlign = o.mid === 'right' ? 'right' : o.mid ? 'center' : 'left'; x.fillText(s, px, py, o.wide)
}
export const box = (x: Ctx, l: number, t: number, w: number, hh: number, r = 0) => { x.beginPath(); x.roundRect(l, t, w, hh, r) }
/** An arrow from one point to another. */
export function arrow(x: Ctx, x1: number, y1: number, x2: number, y2: number, color: string, wide = 3) {
  const a = Math.atan2(y2 - y1, x2 - x1), n = wide * 3.2; if (Math.hypot(x2 - x1, y2 - y1) < n) return
  x.strokeStyle = x.fillStyle = color; x.lineWidth = wide; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2 - Math.cos(a) * n * 0.8, y2 - Math.sin(a) * n * 0.8); x.stroke()
  x.beginPath(); x.moveTo(x2, y2); x.lineTo(x2 - Math.cos(a - 0.45) * n, y2 - Math.sin(a - 0.45) * n); x.lineTo(x2 - Math.cos(a + 0.45) * n, y2 - Math.sin(a + 0.45) * n); x.fill()
}
