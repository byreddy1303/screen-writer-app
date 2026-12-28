/**
 * Finishes: what words and pen strokes can be made of besides one flat colour.
 *
 * Each is a piece of cloth, metal or paint, worked out once and laid under the
 * letters. A piece is WIDE by HIGH letters large and joins up with itself on
 * every side, so it can be as long as the writing is. Its grain grows with the
 * writing, because what looks like gold in a heading would be dust in a note.
 */

/** How large a piece is, in heights of a letter, and how finely it is worked out. */
export const WIDE = 8, HIGH = 4
const FINE = 80, W = WIDE * FINE, H = HIGH * FINE

export interface Finish {
  id: string
  name: string
  /** The colour that stands in for it wherever it can't be shown, and the one that does so for a highlighter, which has to let words be read. */
  base: string
  bright?: string
  /** It takes the colour of the ink, and is only a way of laying it on. */
  tinted?: true
  /** A line round the letters: its colour, or how much darker than the ink, how strong, and how wide. It lies under them and not on dark paper, unless it is all that `holds` them together. */
  edge?: { color?: string; dark?: number; alpha: number; w: number; holds?: true }
  /** How much fuller it makes the letters, so that there is something to see it on. */
  body?: number
}

export const FINISHES: readonly Finish[] = [
  { id: 'wash', name: 'Watercolour', base: '', tinted: true, body: 0.016, edge: { dark: 0.42, alpha: 0.42, w: 0.026 } },
  { id: 'crayon', name: 'Crayon', base: '', tinted: true, body: 0.05 },
  { id: 'chalk', name: 'Chalk', base: '', tinted: true, body: 0.045 },
  { id: 'block', name: 'Block print', base: '', tinted: true, body: 0.03, edge: { dark: 0.3, alpha: 0.5, w: 0.014 } },
  { id: 'stitch', name: 'Embroidery', base: '', tinted: true, body: 0.05, edge: { dark: 0.45, alpha: 0.5, w: 0.014 } },
  { id: 'glitter', name: 'Glitter', base: '', tinted: true, body: 0.045, edge: { dark: 0.3, alpha: 0.4, w: 0.012 } },
  { id: 'sketch', name: 'Sketch', base: '', tinted: true, body: 0.03, edge: { dark: 0.2, alpha: 0.92, w: 0.034, holds: true } },
  { id: 'zari', name: 'Zari gold', base: '#9a6a12', bright: '#e8cc57', body: 0.034, edge: { color: '#5a3804', alpha: 0.62, w: 0.017 } },
  { id: 'silver', name: 'Silver', base: '#66717d', bright: '#c2cedc', body: 0.034, edge: { color: '#2f3a46', alpha: 0.62, w: 0.017 } },
  { id: 'copper', name: 'Copper', base: '#a04a24', bright: '#f7bda6', body: 0.034, edge: { color: '#4e1c08', alpha: 0.6, w: 0.017 } },
  { id: 'rose', name: 'Rose gold', base: '#a4574c', bright: '#f9bfb6', body: 0.034, edge: { color: '#5c211c', alpha: 0.56, w: 0.017 } },
  { id: 'neel', name: 'Indigo vat', base: '#23419a', bright: '#aec7fb', body: 0.02, edge: { color: '#0c1a52', alpha: 0.4, w: 0.018 } },
  { id: 'kumkum', name: 'Haldi kumkum', base: '#cf3a16', bright: '#fcba94', body: 0.024, edge: { color: '#7c0f1c', alpha: 0.34, w: 0.018 } },
  { id: 'peacock', name: 'Peacock', base: '#0a6c7f', bright: '#98dbf0', body: 0.026, edge: { color: '#062c46', alpha: 0.45, w: 0.018 } },
  { id: 'dusk', name: 'Dusk', base: '#a8327e', bright: '#ecb1d8', body: 0.024, edge: { color: '#3b1759', alpha: 0.32, w: 0.018 } },
  { id: 'holi', name: 'Holi', base: '#c2247a', bright: '#ffb3cf', body: 0.034, edge: { color: '#3a1540', alpha: 0.26, w: 0.014 } },
  { id: 'deepavali', name: 'Deepavali', base: '#2f1c5c', bright: '#c6b3f0', body: 0.034 },
  { id: 'marbling', name: 'Marbling', base: '#14506a', bright: '#a9d6dd', body: 0.036, edge: { color: '#0a2233', alpha: 0.5, w: 0.014 } },
  { id: 'teak', name: 'Teak', base: '#7a451e', bright: '#f7cdaf', body: 0.036, edge: { color: '#2f1606', alpha: 0.6, w: 0.017 } },
  { id: 'ikat', name: 'Pochampally', base: '#8f1c33', bright: '#f0b7c4', body: 0.036, edge: { color: '#2a0b16', alpha: 0.4, w: 0.014 } },
  { id: 'bandhani', name: 'Bandhani', base: '#a5123f', bright: '#fba1a9', body: 0.04, edge: { color: '#5c0826', alpha: 0.5, w: 0.014 } },
  { id: 'kalamkari', name: 'Kalamkari', base: '#8a3a1b', bright: '#e8c6b4', body: 0.036, edge: { color: '#32160a', alpha: 0.6, w: 0.017 } },
  { id: 'leheriya', name: 'Leheriya', base: '#b8285a', bright: '#f2c1d0', body: 0.034, edge: { color: '#3a1540', alpha: 0.32, w: 0.014 } },
]
const BY = new Map(FINISHES.map(f => [f.id, f]))
export const finishOf = (id: string | undefined): Finish | undefined => (id ? BY.get(id) : undefined)
/** The plain colour near something that brings its own. */
export const standIn = (f: Finish, bright: boolean) => (bright && f.bright) || f.base
/** It brings colours of its own, whatever the ink. */
export const ownColours = (id: string | undefined) => { const f = finishOf(id); return !!f && !f.tinted }

/* ---------- working one out ---------- */

type RGB = readonly [number, number, number]
const rgb = (hex: string): RGB => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] }
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const rise = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const wrap = (v: number, n: number) => ((v % n) + n) % n
/** A row of colours to slide along, from 0 to 1. */
function ramp(...stops: [number, string][]) {
  const s = stops.map(([t, c]) => [t, rgb(c)] as const), table = Array.from({ length: 512 }, (_, i): RGB => {
    const t = i / 511; let k = 1; while (k < s.length - 1 && t > s[k][0]) k++
    return mix(s[k - 1][1], s[k][1], clamp((t - s[k - 1][0]) / (s[k][0] - s[k - 1][0])))
  })
  return (t: number) => table[Math.round(clamp(t) * 511)]
}
/** Numbers that look like chance and are the same every time. */
function dice(seed: number) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

/** Soft hills over the whole piece, `cx` by `cy` of them, from 0 to 1. */
function hills(cx: number, cy: number, seed: number): Float32Array {
  const r = dice(seed), at = Float32Array.from({ length: cx * cy }, r), out = new Float32Array(W * H), ease = (t: number) => t * t * (3 - 2 * t)
  const xs = Array.from({ length: W }, (_, x) => { const f = (x / W) * cx, i = Math.floor(f); return [i % cx, (i + 1) % cx, ease(f - i)] as const })
  for (let y = 0, o = 0; y < H; y++) {
    const f = (y / H) * cy, j = Math.floor(f), t = ease(f - j), a = (j % cy) * cx, b = ((j + 1) % cy) * cx
    for (let x = 0; x < W; x++, o++) { const [l, m, u] = xs[x], p = at[a + l] + (at[a + m] - at[a + l]) * u, q = at[b + l] + (at[b + m] - at[b + l]) * u; out[o] = p + (q - p) * t }
  }
  return out
}
/** Hills on hills, each half as large as the last, stretched to run from 0 to 1. */
function clouds(cx: number, cy: number, steps: number, seed: number): Float32Array {
  const out = new Float32Array(W * H)
  for (let s = 0, k = 1; s < steps; s++, k /= 2) { const h = hills(cx << s, cy << s, seed + s * 101); for (let i = 0; i < out.length; i++) out[i] += h[i] * k }
  let lo = Infinity, hi = -Infinity
  for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo)
  return out
}
/** Look a value up at a place that may lie beyond the piece. */
const at = (f: Float32Array, x: number, y: number) => f[wrap(Math.round(y), H) * W + wrap(Math.round(x), W)]
/** Dots strewn over the piece: calls back for each point near one, with how far it is as a share of the dot. */
function strew(n: number, size: () => number, seed: number, f: (i: number, d: number, which: number, dx: number, dy: number) => void) {
  const r = dice(seed)
  for (let k = 0; k < n; k++) {
    const x = r() * W, y = r() * H, s = size() * FINE, reach = Math.ceil(s)
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { const d = Math.hypot(i, j) / s; if (d <= 1) f(wrap(Math.round(y) + j, H) * W + wrap(Math.round(x) + i, W), d, k, i / s, j / s) }
  }
}

type Dot = (i: number, x: number, y: number) => RGB | readonly [number, number, number, number]
type Work = (ink: RGB) => Dot | { dot: Dot; after?(put: (i: number, c: RGB, a: number) => void): void }

/** Foil: bands of light that sweep across it, and the threads it was beaten over. */
const metal = (seed: number, colours: ReturnType<typeof ramp>, shine: string): Work => () => {
  const bend = clouds(3, 2, 3, seed), thread = hills(10, 96, seed + 1), grain = hills(220, 110, seed + 2), light = rgb(shine)
  return {
    dot: (i, x, y) => { const s = 0.5 + 0.5 * Math.sin(Math.PI * 2 * ((x / W) * 5 + (y / H) * 2 + bend[i] * 1.5)); return colours(clamp(0.12 + 0.62 * s * s + (thread[i] - 0.5) * 0.3 + (grain[i] - 0.5) * 0.16)) },
    after: put => { const r = dice(seed + 5); strew(150, () => 0.018 + r() * 0.035, seed + 9, (i, d) => put(i, light, (1 - d) * (1 - d) * 0.95)) },
  }
}
/** Dye that has run: one colour into the next, darker where it stopped, with the grain of the pigment. */
const dye = (seed: number, colours: ReturnType<typeof ramp>, o: { across: number; tide?: number; grain?: number }): Work => () => {
  const big = clouds(o.across, 2, 4, seed), fine = hills(260, 130, seed + 3), soft = clouds(12, 6, 3, seed + 4)
  return (i) => { const v = big[i], line = Math.abs(wrap(v * 5, 1) - 0.5) * 2, c = colours(clamp((v - 0.5) * 1.25 + 0.5)), k = 1 - rise(0.6, 1, line) * (o.tide ?? 0.2) + (fine[i] - 0.5) * (o.grain ?? 0.16) + (soft[i] - 0.5) * 0.16; return [c[0] * k, c[1] * k, c[2] * k] }
}

const WORK: Record<string, Work> = {
  wash: ink => {
    // Thin in some places and pooled in others, with a few drops that pushed the paint outward.
    const pool = clouds(5, 3, 4, 11), fine = hills(300, 150, 12), rag = clouds(26, 13, 3, 13), pale = mix(ink, [255, 255, 255], 0.4), deep = mix(ink, [18, 14, 40], 0.3), bloom = new Float32Array(W * H), r = dice(77)
    strew(16, () => 0.4 + r() * 0.6, 78, (i, far) => { const d = far * 1.05 + (rag[i] - 0.5) * 0.62, v = d < 0.78 ? -0.3 * (0.3 + d * 0.7) : 0.5 * rise(0.94, 0.78, d); if (d < 0.94 && Math.abs(v) > Math.abs(bloom[i])) bloom[i] = v })
    return i => { const d = clamp(0.54 + (pool[i] - 0.5) * 1.3 + bloom[i] * 0.6 + (fine[i] - 0.5) * 0.24), c = d < 0.5 ? mix(pale, ink, d * 2) : mix(ink, deep, (d - 0.5) * 2); return [c[0], c[1], c[2], 0.9 + d * 0.1] }
  },
  crayon: ink => {
    // Wax catches on the high places of the paper and misses the low ones. It is rubbed on at a slant.
    const tooth = hills(230, 115, 21), tooth2 = hills(130, 65, 22), rub = clouds(9, 5, 2, 23), pale = mix(ink, [255, 255, 255], 0.22), deep = mix(ink, [20, 10, 30], 0.18)
    return (i, x, y) => { const s = 0.5 + 0.5 * Math.sin(((x + y * 1.6) / FINE) * 34 + at(rub, x, y) * 9), h = tooth[i] * 0.55 + tooth2[i] * 0.45 + (s - 0.5) * 0.2 + (rub[i] - 0.5) * 0.3, c = mix(pale, deep, clamp(h * 1.3 - 0.1)); return [c[0], c[1], c[2], 0.12 + 0.88 * rise(0.2, 0.37, h)] }
  },
  chalk: ink => {
    const tooth = hills(290, 145, 31), tooth2 = hills(160, 80, 32), dust = clouds(14, 7, 3, 33), pale = mix(ink, [255, 255, 255], 0.1)
    return i => { const h = tooth[i] * 0.5 + tooth2[i] * 0.5 + (dust[i] - 0.5) * 0.3; return [pale[0], pale[1], pale[2], 0.34 + 0.62 * rise(0.26, 0.5, h)] }
  },
  block: ink => {
    // Ink from a carved block: dense, but thin in patches, and missing where the wood was dry.
    const thin = clouds(7, 4, 3, 41), salt = hills(170, 85, 42), pale = mix(ink, [255, 255, 255], 0.22), holes = new Float32Array(W * H), r = dice(43)
    strew(900, () => 0.012 + r() * r() * 0.045, 44, (i, d) => { holes[i] = Math.max(holes[i], 1 - d * d) })
    return i => { const c = mix(ink, pale, clamp(thin[i] * 1.1 - 0.35 + (salt[i] - 0.5) * 0.5)); return [c[0], c[1], c[2], 1 - clamp(holes[i] * (0.5 + thin[i]))] }
  },
  stitch: ink => {
    // Satin stitch: threads laid side by side at a slant. Each is round, so its middle catches the light.
    const LAP = 32, r = dice(51), own = Array.from({ length: LAP }, () => r() - 0.5), lie = clouds(9, 5, 3, 52), pale = mix(ink, [255, 255, 255], 0.5), deep = mix(ink, [12, 8, 28], 0.42)
    return (i, x, y) => {
      const u = (x / W) * LAP * 5 + (y / H) * LAP + (lie[i] - 0.5) * 1.4, n = Math.floor(u), f = u - n, round = Math.sin(Math.PI * f), v = 0.12 + round * 0.5 + own[wrap(n, LAP)] * 0.34 + (lie[i] - 0.5) * 0.75
      return v < 0.5 ? mix(deep, ink, clamp(v * 2)) : mix(ink, pale, clamp((v - 0.5) * 2))
    }
  },
  glitter: ink => {
    // Flakes lying every way. Most are in shadow, and a few send the light straight back.
    const C = 3.2, nx = W / C, ny = H / C, r = dice(61), at = Array.from({ length: nx * ny }, () => [r(), r(), r()] as const), pale = mix(ink, [255, 255, 255], 0.55), deep = mix(ink, [16, 8, 34], 0.5), glint = mix(ink, [255, 255, 255], 0.86)
    return (_i, x, y) => {
      const a = Math.floor(x / C), b = Math.floor(y / C); let d = 1e9, v = 0
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const g = at[wrap(b + j, ny) * nx + wrap(a + k, nx)], q = (a + k + g[0] - x / C) ** 2 + (b + j + g[1] - y / C) ** 2; if (q < d) { d = q; v = g[2] } }
      return v > 0.93 ? glint : v < 0.55 ? mix(deep, ink, v / 0.55) : mix(ink, pale, (v - 0.55) / 0.38)
    }
  },
  sketch: ink => {
    // Shaded with a sharp pencil, once each way.
    const shake = clouds(10, 5, 3, 71), tooth = hills(300, 150, 72), press = clouds(6, 3, 3, 73)
    const lines = (u: number, w: number) => rise(w, w * 0.45, Math.abs(wrap(u, 1) - 0.5))
    return (i, x, y) => {
      const s = (shake[i] - 0.5) * 1.5, one = lines((x / W) * 72 + (y / H) * 44 + s, 0.3), two = lines((x / W) * 58 - (y / H) * 30 - s, 0.2) * rise(0.45, 0.62, press[i]), a = Math.max(one, two * 0.85)
      return [ink[0], ink[1], ink[2], clamp(0.13 + a * (0.62 + press[i] * 0.35) * (0.7 + tooth[i] * 0.45))]
    }
  },
  zari: metal(101, ramp([0, '#5e3c06'], [0.22, '#8f610f'], [0.5, '#c08b25'], [0.74, '#e6bd55'], [0.9, '#fbe7a4'], [1, '#fffbe6']), '#fffdf0'),
  silver: metal(131, ramp([0, '#2f3944'], [0.25, '#56616d'], [0.52, '#828e9b'], [0.76, '#aeb9c3'], [1, '#eef2f5']), '#ffffff'),
  copper: metal(161, ramp([0, '#451705'], [0.24, '#7d3212'], [0.5, '#b55a2d'], [0.75, '#e49a68'], [1, '#ffe6d3']), '#fff2e8'),
  rose: metal(191, ramp([0, '#5e2622'], [0.24, '#96493f'], [0.5, '#c67b6c'], [0.75, '#ecb3a4'], [1, '#fff0ea']), '#fff8f5'),
  neel: dye(201, ramp([0, '#0e1c59'], [0.3, '#1a3486'], [0.55, '#2b54b4'], [0.78, '#4a7fd6'], [1, '#7aa8ea']), { across: 5, tide: 0.34, grain: 0.22 }),
  kumkum: dye(233, ramp([0, '#7d0c26'], [0.24, '#b8152a'], [0.46, '#dc3a12'], [0.68, '#ee7a08'], [1, '#eba50c']), { across: 4, tide: 0.16 }),
  dusk: dye(263, ramp([0, '#2a2470'], [0.24, '#64299a'], [0.46, '#b02a86'], [0.66, '#e2405f'], [0.86, '#f4793f'], [1, '#f6a23c']), { across: 4, tide: 0.1 }),
  peacock: () => {
    const flow = clouds(5, 3, 4, 301), fine = hills(240, 120, 302), run = ramp([0, '#0a2a5e'], [0.28, '#0a4f92'], [0.5, '#067a90'], [0.72, '#0a8f73'], [1, '#2aa552']), gold = rgb('#f2c84b'), dark = rgb('#0a1f52')
    return {
      dot: i => { const c = run(clamp((flow[i] - 0.5) * 1.3 + 0.5)), k = 1 + (fine[i] - 0.5) * 0.2; return [c[0] * k, c[1] * k, c[2] * k] },
      // The eyes of the feather.
      after: put => { const r = dice(303); strew(38, () => 0.13 + r() * 0.05, 304, (i, d) => { if (d < 0.36) put(i, dark, 0.92); else if (d < 0.66) put(i, gold, 0.9 * rise(0.36, 0.44, d) * rise(0.66, 0.58, d)); else put(i, run(0.95), 0.5 * (1 - d)) }) },
    }
  },
  holi: () => {
    const POWDER = ['#d3146c', '#ef6a08', '#dd9b00', '#17934a', '#1c6fd2', '#7a33b2'].map(rgb), r = dice(331), seeds = Array.from({ length: 34 }, (_, k) => ({ x: r() * W, y: r() * H, c: POWDER[k % POWDER.length], s: 0.8 + r() * 0.5 })), warp = clouds(14, 7, 3, 332), warp2 = clouds(14, 7, 3, 333), puff = hills(200, 100, 334)
    return (i, x, y) => {
      // The two nearest throws of powder run into each other, and grains of one land on the other.
      const px = x + (warp[i] - 0.5) * 70, py = y + (warp2[i] - 0.5) * 70; let a = 1e9, b = 1e9, ca = POWDER[0], cb = ca
      for (let k = 0; k < seeds.length; k++) { const s = seeds[k]; let dx = Math.abs(px - s.x), dy = Math.abs(py - s.y); if (dx > W / 2) dx = Math.abs(W - dx); if (dy > H / 2) dy = Math.abs(H - dy); const d = (dx * dx + dy * dy) * s.s; if (d < a) { b = a; cb = ca; a = d; ca = s.c } else if (d < b) { b = d; cb = s.c } }
      const t = clamp(0.5 - (Math.sqrt(b) - Math.sqrt(a)) / 34 + (puff[i] - 0.5) * 1.1), c = mix(ca, cb, t > 0.5 ? 0.86 : t * 0.5), k = 1 + (puff[i] - 0.5) * 0.24
      return [c[0] * k, c[1] * k, c[2] * k]
    }
  },
  deepavali: () => {
    const sky = clouds(4, 3, 4, 361), run = ramp([0, '#120c33'], [0.4, '#26154f'], [0.7, '#43206d'], [1, '#6a2b7c']), warm = rgb('#ffb84d'), hot = rgb('#fff4cf')
    return {
      dot: i => run(clamp((sky[i] - 0.5) * 1.2 + 0.45)),
      after: put => {
        const r = dice(362)
        // Lamps with their glow, and sparks between them.
        strew(95, () => 0.1 + r() * 0.13, 363, (i, d) => { put(i, warm, 0.62 * (1 - d) ** 2); if (d < 0.2) put(i, hot, 1 - d * 2) })
        strew(420, () => 0.014 + r() * 0.022, 364, (i, d) => put(i, hot, (1 - d) * 0.95))
      },
    }
  },
  marbling: () => {
    // Colours floated on water and combed, as inside the covers of old books.
    const a = clouds(4, 2, 3, 511), b = clouds(5, 3, 3, 512), fine = hills(240, 120, 513), C = ['#0d3b5c', '#0d3b5c', '#1a7f86', '#0d3b5c', '#b3344a', '#0a2742'].map(rgb), vein = rgb('#f3dfb0')
    return (i, x, y) => {
      const u = wrap(((y / H) * 2 + (x / W) * 1 + (a[i] - 0.5) * 2.1 + 0.16 * Math.sin((x / W) * Math.PI * 2 * 9 + (b[i] - 0.5) * 9)) * 6, 6), n = Math.floor(u), f = u - n, k = 0.9 + (fine[i] - 0.5) * 0.14 + (b[i] - 0.5) * 0.36, c = C[n], e = Math.min(f, 1 - f)
      return mix([c[0] * k, c[1] * k, c[2] * k], vein, rise(0.1, 0.05, e) * (n % 2 ? 0.95 : 0.7))
    }
  },
  teak: () => {
    // Long grain, with the rings pulled out to bands and small dark pores along them.
    const bend = clouds(3, 3, 3, 531), run = ramp([0, '#3f1f0b'], [0.3, '#6d3c18'], [0.62, '#955a2a'], [1, '#c08848']), pore = hills(46, 260, 532), hair = hills(24, 300, 533)
    return (i, _x, y) => { const v = wrap((y / H) * 9 + (bend[i] - 0.5) * 5.5, 1), ring = v < 0.82 ? v / 0.82 : (1 - v) / 0.18, c = run(clamp(0.95 - ring * 0.72 + (hair[i] - 0.5) * 0.5)), k = 1 - rise(0.74, 0.9, pore[i]) * 0.45; return [c[0] * k, c[1] * k, c[2] * k] }
  },
  ikat: () => {
    // The threads are dyed before they are woven, so every edge is a little out of step with the next thread.
    const r = dice(391), rows = Math.round(HIGH * 26), slip = Array.from({ length: rows }, () => (r() - 0.5) * 0.17), nap = hills(300, rows, 392), C = ['#8f1230', '#c98412', '#1b2a72', '#c98412'].map(rgb), dark = rgb('#170a1c')
    return (i, x, y) => {
      const row = Math.floor((y / H) * rows) % rows, u = x / FINE + slip[row], v = y / FINE, tri = Math.abs(wrap(u, 1) - 0.5) * 2, band = wrap(v * 1 + tri * 0.72, 1)
      const c = band < 0.4 ? C[0] : band < 0.5 ? C[1] : band < 0.9 ? C[2] : C[3], k = 0.86 + 0.24 * nap[i], thread = Math.abs(wrap((y / H) * rows, 1) - 0.5) > 0.4 ? 0.22 : 0
      return mix([c[0] * k, c[1] * k, c[2] * k], dark, thread)
    }
  },
  bandhani: () => {
    const cloth = clouds(6, 3, 4, 421), run = ramp([0, '#6e0730'], [0.5, '#a40f3f'], [1, '#c9203f']), knot = rgb('#ffbf3d'), heart = rgb('#8e0c36')
    return {
      dot: i => run(cloth[i]),
      // Each knot leaves a small ring that the dye didn't reach. They stand in rows, as they were tied.
      after: put => {
        const r = dice(422), step = 1 / 3, nx = WIDE / step, ny = HIGH / step
        for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
          const cx = (a + (b % 2) * 0.5 + (r() - 0.5) * 0.2) * step * FINE, cy = (b + (r() - 0.5) * 0.2) * step * FINE, s = (0.05 + r() * 0.014) * FINE, q = Math.ceil(s) + 1
          for (let j = -q; j <= q; j++) for (let i = -q; i <= q; i++) { const d = Math.max(Math.hypot(i, j), (Math.abs(i) + Math.abs(j)) * 0.8) / s, n = wrap(Math.round(cy) + j, H) * W + wrap(Math.round(cx) + i, W); if (d < 1.1) put(n, knot, rise(1.1, 0.8, d)); if (d < 0.36) put(n, heart, 0.9) }
        }
      },
    }
  },
  kalamkari: () => {
    // Overlapping petals drawn with a pen, filled with madder, ochre and indigo.
    const fine = hills(220, 110, 451), wear = clouds(8, 4, 3, 452), line = rgb('#2c1309'), F = ['#9a3a1a', '#9a3a1a', '#1f3f6e', '#b9791a'].map(rgb), s = 0.5
    return (i, x, y) => {
      const u = x / FINE, v = y / FINE; let c = F[0], ink = 0
      for (let row = Math.ceil(v / (s / 2)) + 1, k = 0; k < 4; row--, k++) {
        const off = wrap(row, 2) * 0.5, col = Math.round(u / s - off), cx = (col + off) * s, cy = row * (s / 2), d = Math.hypot(u - cx, v - cy) / (s / 2)
        if (d > 1.03) continue
        const n = wrap(col, WIDE / s) * 7 + wrap(row, HIGH / (s / 2)) * 3; c = F[wrap(n, 4)]
        ink = Math.max(rise(0.86, 0.93, d), rise(0.1, 0.04, Math.abs(d - 0.56)) * 0.85, rise(0.24, 0.16, d))
        if (v < cy + 0.001 || k === 3) break
      }
      const k = 0.92 + (fine[i] - 0.5) * 0.24 + (wear[i] - 0.5) * 0.3
      return mix([c[0] * k, c[1] * k, c[2] * k], line, ink)
    }
  },
  leheriya: () => {
    const C = ['#c0165c', '#e2560c', '#d08c00', '#0f7f55', '#1a55b0', '#6d2f9c'].map(rgb), run = clouds(18, 9, 3, 481), fine = hills(220, 110, 482), dark = rgb('#2b0f33')
    return (i, x, y) => { const u = x / FINE, v = y / FINE, t = wrap((u + v + 0.1 * Math.sin((v / HIGH) * Math.PI * 2 * 6) + (run[i] - 0.5) * 0.12) * 3, 6), n = Math.floor(t), f = t - n, c = C[n % 6], k = 0.9 + (fine[i] - 0.5) * 0.26 + f * 0.14; return mix([c[0] * k, c[1] * k, c[2] * k], dark, 0.55 * rise(0.12, 0, Math.min(f, 1 - f))) }
  },
}

/** The same for every ink where it brings its own colours. */
const keyOf = (id: string, ink: string, night: boolean) => `${id}|${BY.get(id)?.tinted ? ink : ''}|${night ? 1 : 0}`
type Piece = OffscreenCanvas
const made = new Map<string, Piece>()
/** On dark paper everything is paler, so that it can still be read. */
const pale = (c: number) => { const v = 255 * (c / 255) ** 0.55; return v + (255 - v) * 0.16 }

/** A piece of a finish, worked out the first time it is asked for. `ink` matters only to those that take one. */
export function pieceOf(id: string, ink: string, night = false): Piece | null {
  const f = BY.get(id), work = WORK[id]
  if (!f || !work) return null
  const key = keyOf(id, ink, night), had = made.get(key)
  if (had) return had
  const c = new OffscreenCanvas(W, H), x = c.getContext('2d')!, img = x.createImageData(W, H), d = img.data, how = work(f.tinted ? rgb(/^#[0-9a-f]{6}$/i.test(ink) ? ink : '#1d2f8f') : [0, 0, 0]), dot = typeof how === 'function' ? how : how.dot
  for (let py = 0, i = 0; py < H; py++) for (let px = 0; px < W; px++, i++) { const v = dot(i, px, py), o = i * 4; d[o] = v[0]; d[o + 1] = v[1]; d[o + 2] = v[2]; d[o + 3] = v.length > 3 ? (v as readonly number[])[3] * 255 : 255 }
  if (typeof how !== 'function') how.after?.((i, col, a) => { const o = i * 4; for (let k = 0; k < 3; k++) d[o + k] += (col[k] - d[o + k]) * a })
  if (night && !f.tinted) for (let o = 0; o < d.length; o += 4) for (let k = 0; k < 3; k++) d[o + k] = pale(d[o + k])
  x.putImageData(img, 0, 0)
  // A few dozen colours of crayon are enough to keep.
  if (made.size > 48) made.delete(made.keys().next().value!)
  made.set(key, c)
  return c
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
const laid = new WeakMap<Piece, CanvasPattern>()
/** In large letters the grain grows more slowly than they do, or it would turn soft. */
const LARGE = 64, grown = (size: number) => (size > LARGE ? LARGE * (size / LARGE) ** 0.55 : size)
/** The finish as something to fill with, for letters `size` high, beginning at x, y. Good until the next one is asked for. */
export function clothFor(ctx: Ctx, id: string, ink: string, size: number, x: number, y: number, night = false): CanvasPattern | null {
  const p = pieceOf(id, ink, night)
  return p && lay(ctx, p, size, x, y)
}
function lay(ctx: Ctx, p: Piece, size: number, x: number, y: number): CanvasPattern | null {
  const k = grown(size) / FINE
  let cloth = laid.get(p)
  if (!cloth) { const c = ctx.createPattern(p, 'repeat'); if (!c) return null; laid.set(p, (cloth = c)) }
  cloth.setTransform(new DOMMatrix([k, 0, 0, k, x, y]))
  return cloth
}
/* ---------- for highlighters ---------- */

const lin = Float32Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
const out = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
/** How light a colour is to the eye, and how far it is from grey, in OKLab. */
function lab(r: number, g: number, b: number): RGB {
  const R = lin[r], G = lin[g], B = lin[b], l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
/** And back. What a screen can't show is made greyer until it can. */
function shown(L: number, a: number, b: number): RGB {
  for (let k = 1; ; k *= 0.86) {
    const x = a * k, y = b * k, l = (L + 0.3963377774 * x + 0.2158037573 * y) ** 3, m = (L - 0.1055613458 * x - 0.0638541728 * y) ** 3, s = (L - 0.0894841775 * x - 1.291485548 * y) ** 3
    const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
    if (k < 0.05 || (Math.min(R, G, B) > -0.002 && Math.max(R, G, B) < 1.002)) return [out(clamp(R)), out(clamp(G)), out(clamp(B))]
  }
}
/** How dark and how light the light twin of a finish gets. Black words can be read on all of it. */
const DEEP = 0.76, LIGHT = 0.975
/** Where simply making it lighter would lose what it is: gold turns to tan, and turmeric to cream. `light` leaves room for colour in the pale parts, `more` is how much stronger the colour gets, and `turn` how far it goes round towards green, in degrees. */
const TWIN: Record<string, { light?: number; more?: number; turn?: number }> = {
  zari: { more: 1.25, turn: 17, light: 0.96 }, kumkum: { light: 0.9, more: 1.3, turn: 7 }, dusk: { light: 0.91, more: 1.15 }, holi: { light: 0.9, more: 1.15 }, leheriya: { light: 0.9, more: 1.1 }, ikat: { light: 0.92 }, neel: { more: 1.1, light: 0.95 }, deepavali: { light: 0.95 }, bandhani: { light: 0.94 },
}
/**
 * What a highlighter is made of. It has to let words through, so every finish
 * has a light twin: the same pattern in the same hues, but no darker than a
 * highlighter is. It is solid, and lies still under the whole page, so strokes
 * that cross leave no seam. It is multiplied with the page, where white changes
 * nothing. `strength` is how much of it there is, from 0 to 1.
 */
export function brightOf(id: string, ink: string, strength: number): Piece | null {
  const f = BY.get(id), of = f && pieceOf(id, ink)
  if (!of) return null
  const a = Math.round(clamp(strength) * 100) / 100, key = `${keyOf(id, ink, false)}|${a}`, had = made.get(key)
  if (had) return had
  // Read from a copy, or the browser would keep the piece itself where reading is quick and painting is slow.
  const copy = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!
  copy.drawImage(of, 0, 0)
  const img = copy.getImageData(0, 0, W, H), d = img.data, L = new Float32Array(W * H), A = new Float32Array(W * H), B = new Float32Array(W * H)
  for (let i = 0, o = 0; i < L.length; i++, o += 4) {
    const t = d[o + 3] / 255, on = (v: number) => Math.round(255 + (v - 255) * t), c = lab(on(d[o]), on(d[o + 1]), on(d[o + 2]))
    L[i] = c[0]; A[i] = c[1]; B[i] = c[2]
  }
  if (f.tinted) {
    // It has the ink's own colour already. Only its shadows are held back.
    const at = lab(...rgb(/^#[0-9a-f]{6}$/i.test(ink) ? ink : '#ffe03d'))[0]
    for (let i = 0; i < L.length; i++) if (L[i] < at) L[i] = at - (at - L[i]) * 0.5
  } else {
    // Stretched from its own darkest and lightest to those a highlighter may have, leaving out the odd speck.
    const by = Float32Array.from({ length: 4096 }, (_, k) => L[(k * 50 + (k >> 5)) % L.length]).sort(), lo = by[60], hi = by[4035], { light = LIGHT, more = 1, turn = 0 } = TWIN[id] ?? {}, cos = Math.cos((turn * Math.PI) / 180) * more, sin = Math.sin((turn * Math.PI) / 180) * more
    for (let i = 0; i < L.length; i++) { const x = A[i], y = B[i]; L[i] = DEEP + (light - DEEP) * clamp((L[i] - lo) / (hi - lo)); A[i] = x * cos - y * sin; B[i] = x * sin + y * cos }
  }
  for (let i = 0, o = 0; i < L.length; i++, o += 4) { const c = shown(L[i], A[i], B[i]); for (let k = 0; k < 3; k++) d[o + k] = 255 + (c[k] - 255) * a; d[o + 3] = 255 }
  const c = new OffscreenCanvas(W, H)
  c.getContext('2d')!.putImageData(img, 0, 0)
  if (made.size > 48) made.delete(made.keys().next().value!)
  made.set(key, c)
  return c
}
/** The same as something to fill with, begun at the corner of the page. Good until the next one is asked for. */
export function brightFor(ctx: Ctx, id: string, ink: string, strength: number, size: number): CanvasPattern | null { const p = brightOf(id, ink, strength); return p && lay(ctx, p, size, 0, 0) }

/** The line round the letters, as a colour, or null where there is none. */
export function edgeOf(f: Finish, ink: string, night = false): string | null {
  if (!f.edge || (night && !f.edge.holds)) return null
  const c = f.edge.color ? rgb(f.edge.color) : mix(rgb(/^#[0-9a-f]{6}$/i.test(ink) ? ink : '#1d2f8f'), [14, 8, 26], f.edge.dark ?? 0.3)
  return `rgb(${c.map(Math.round).join(' ')} / ${f.edge.alpha})`
}

/* ---------- for words that the browser sets itself ---------- */

const files = new Map<string, Promise<Blob | null>>(), pictures = new Map<string, Promise<string>>()
const once = <T>(m: Map<string, Promise<T>>, id: string, ink: string, night: boolean, make: () => Promise<T>) => { const key = keyOf(id, ink, night); let p = m.get(key); if (!p) m.set(key, (p = make())); return p }
/** A piece as a picture file, and the same with an address of its own, for a style sheet. */
export const fileOf = (id: string, ink: string, night = false) => once(files, id, ink, night, async () => (await pieceOf(id, ink, night)?.convertToBlob({ type: 'image/webp', quality: 0.92 })) ?? null)
export const pictureOf = (id: string, ink: string, night = false) => once(pictures, id, ink, night, async () => { const b = await fileOf(id, ink, night); return b ? URL.createObjectURL(b) : '' })
/** How wide and high a piece lies under letters of this size. */
export const spread = (size: number) => [WIDE * grown(size), HIGH * grown(size)] as const
/** What makes the browser's own words look like the ones that are painted. `lie` is where the piece begins and how large it is. The plain colour lies underneath, should the picture be missing. */
export function styleOf(f: Finish, ink: string, picture: string, night = false, lie = `0 0 / ${WIDE}em ${HIGH}em`): Record<string, string> {
  // The browser can't put a line under letters it only lets a picture shine through. So the picture is made a little deeper instead.
  const line = f.edge?.holds ? edgeOf(f, ink, night) : null, deep = !line && !night && f.edge ? edgeOf({ ...f, edge: { ...f.edge, alpha: f.edge.alpha * 0.22 } }, ink) : null
  return {
    background: `${deep ? `linear-gradient(${deep}, ${deep}), ` : ''}${picture ? `url("${picture}") ${lie} ` : ''}${night && !f.tinted ? paler(f.base) : f.base || ink}`,
    '-webkit-background-clip': 'text', 'background-clip': 'text', '-webkit-text-fill-color': 'transparent',
    '-webkit-text-stroke': line ? `${f.edge!.w}em ${line}` : f.body ? `${f.body}em transparent` : '0', 'paint-order': 'normal',
  }
}
const paler = (hex: string) => `rgb(${rgb(hex).map(c => Math.round(pale(c))).join(' ')})`
