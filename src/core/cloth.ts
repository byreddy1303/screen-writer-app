/**
 * Handloom and block-print patterns, drawn from plain geometry so they stay
 * sharp at any size. The same drawing serves notebook covers (as SVG) and the
 * border tapes and stamps used on pages (on canvas).
 */
export type Ways = readonly [string, string, string, string]
/** One shape. `f` and `s` pick a colour from the four in use: ground, contrast, deep, light. */
interface Part { d: string; f?: number; s?: number; w?: number; o?: number }
export interface Tile { w: number; h: number; parts: Part[] }

const n = (v: number) => Math.round(v * 100) / 100
const TAU = Math.PI * 2
const polar = (cx: number, cy: number, r: number, a: number) => `${n(cx + Math.cos(a) * r)} ${n(cy + Math.sin(a) * r)}`
const dot = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`
const box = (x: number, y: number, w: number, h: number) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`
const poly = (...p: [number, number][]) => 'M' + p.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + 'Z'
const diamond = (x: number, y: number, rx: number, ry = rx) => poly([x, y - ry], [x + rx, y], [x, y + ry], [x - rx, y])
/** A leaf-shaped petal growing from a point. `belly` is where it is widest. */
function petal(x: number, y: number, len: number, wide: number, a: number, belly = 0.55, blunt = 0): string {
  const at = (l: number, s: number) => `${n(x + Math.cos(a) * l - Math.sin(a) * s)} ${n(y + Math.sin(a) * l + Math.cos(a) * s)}`
  const b = len * belly, tip = blunt * wide
  return `M${at(0, 0)}C${at(b * 0.5, wide * 0.7)} ${at(b * 1.1, wide)} ${at(len, tip * 0.5)}C${at(len * (1 + blunt * 0.12), tip * 0.2)} ${at(len * (1 + blunt * 0.12), -tip * 0.2)} ${at(len, -tip * 0.5)}C${at(b * 1.1, -wide)} ${at(b * 0.5, -wide * 0.7)} ${at(0, 0)}Z`
}
const ring = (x: number, y: number, count: number, r0: number, len: number, wide: number, turn = 0, belly = 0.6, blunt = 0.8) =>
  Array.from({ length: count }, (_, i) => { const a = turn + (i / count) * TAU; return petal(x + Math.cos(a) * r0, y + Math.sin(a) * r0, len, wide, a, belly, blunt) }).join('')
const star = (x: number, y: number, points: number, R: number, r: number, turn = 0) =>
  'M' + Array.from({ length: points * 2 }, (_, i) => polar(x, y, i % 2 ? r : R, turn + (i / points) * Math.PI)).join('L') + 'Z'
const beads = (x: number, y: number, count: number, R: number, r: number, turn = 0) =>
  Array.from({ length: count }, (_, i) => { const a = turn + (i / count) * TAU; return dot(x + Math.cos(a) * R, y + Math.sin(a) * R, r) }).join('')

/** A mango, the paisley of Indian cloth. Fits a box about 100 tall around the origin. */
const MANGO = 'M-2 48C30 50 44 18 28-8C18-24 14-40 30-48C4-52-20-38-32-8C-44 22-28 46-2 48Z'
const shift = (d: string, x: number, y: number, k = 1, turn = 0): string => {
  // Only absolute M, C, L, Z are used in the shapes that get moved.
  const c = Math.cos(turn) * k, s = Math.sin(turn) * k
  let i = 0, px = 0
  return d.replace(/-?\d*\.?\d+/g, v => { if (i++ % 2 === 0) { px = +v; return '\u0000' } return ` ${n(x + px * c - +v * s)} ${n(y + px * s + +v * c)}` }).replaceAll('\u0000', '')
}
const mango = (x: number, y: number, k: number, turn = 0) => shift(MANGO, x, y, k, turn)

/* ---------- cloth ---------- */

export type Cloth = 'ikat' | 'temple' | 'kalamkari' | 'ajrakh' | 'bandhani' | 'leheriya' | 'bahi' | 'buti' | 'muggu'
export const CLOTHS: { id: Cloth; name: string; from: string }[] = [
  { id: 'kalamkari', name: 'Kalamkari', from: 'Pen-drawn vines, Srikalahasti' },
  { id: 'ikat', name: 'Ikat', from: 'Tie-dyed diamonds, Pochampally' },
  { id: 'temple', name: 'Kanchipuram', from: 'Silk with a temple border' },
  { id: 'ajrakh', name: 'Ajrakh', from: 'Block-printed stars, Kutch' },
  { id: 'bandhani', name: 'Bandhani', from: 'Thousands of tied dots, Gujarat' },
  { id: 'leheriya', name: 'Leheriya', from: 'Waves for the monsoon, Rajasthan' },
  { id: 'buti', name: 'Mango buti', from: 'Block-printed mangoes, Sanganer' },
  { id: 'muggu', name: 'Muggu', from: 'Threshold lines in rice flour' },
  { id: 'bahi', name: 'Bahi khata', from: 'The red book every shop keeps' },
]

/** The feathered edge of ikat comes from threads dyed before weaving, so no two line up. */
function feather(cx: number, cy: number, R: number, step: number, seed: number): string {
  let s = seed, d = ''
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let y = -R; y < R; y += step) {
    const half = R - Math.abs(y + step / 2), a = half + rnd() * step * 1.6 - step * 0.8, b = half + rnd() * step * 1.6 - step * 0.8
    if (half > 0) d += box(cx - Math.max(1, a), cy + y, Math.max(1, a) + Math.max(1, b), step + 0.3)
  }
  return d
}

const TILES: Record<Cloth, () => Tile> = {
  ikat: () => {
    const w = 72, h = 96, parts: Part[] = []
    for (const [x, y, s] of [[36, 48, 7], [0, 0, 91], [72, 0, 91], [0, 96, 91], [72, 96, 91]]) parts.push(
      { d: feather(x, y, 33, 3, s), f: 3 }, { d: feather(x, y, 27, 3, s + 5), f: 1 }, { d: feather(x, y, 17, 3, s + 9), f: 2 }, { d: feather(x, y, 8, 3, s + 13), f: 3 })
    for (const [x, y, s] of [[0, 48, 31], [72, 48, 31], [36, 0, 57], [36, 96, 57]]) parts.push({ d: feather(x, y, 9, 3, s), f: 3 }, { d: feather(x, y, 5, 2.5, s + 3), f: 2 })
    return { w, h, parts }
  },
  temple: () => ({ w: 44, h: 44, parts: [
    { d: diamond(11, 11, 4.5) + diamond(33, 33, 4.5), f: 1 },
    { d: beads(11, 11, 4, 7.6, 1.1) + beads(33, 33, 4, 7.6, 1.1), f: 1 },
    { d: dot(11, 11, 1.5) + dot(33, 33, 1.5), f: 0 },
  ] }),
  kalamkari: () => {
    const w = 120, h = 160, parts: Part[] = []
    const vine = (x: number, flip: number) => `M${x} -10C${x + 34 * flip} 20 ${x + 34 * flip} 50 ${x} 80C${x - 34 * flip} 110 ${x - 34 * flip} 140 ${x} 170`
    parts.push({ d: vine(60, 1), s: 2, w: 4 }, { d: vine(60, 1), s: 3, w: 1.6 })
    const flower = (x: number, y: number, k: number, t: number) => parts.push(
      { d: ring(x, y, 8, 5 * k, 17 * k, 7 * k, t), f: 1, s: 2, w: 1.3 }, { d: ring(x, y, 8, 4 * k, 9 * k, 3 * k, t), f: 3, o: 0.85 },
      { d: dot(x, y, 5.6 * k), f: 2 }, { d: beads(x, y, 6, 3.2 * k, 0.9 * k) + dot(x, y, 1 * k), f: 3 })
    const leaf = (x: number, y: number, l: number, a: number, f = 1) => parts.push({ d: petal(x, y, l, l * 0.34, a, 0.5), f, s: 2, w: 1.2 },
      { d: `M${n(x)} ${n(y)}L${polar(x, y, l * 0.8, a)}`, s: 2, w: 0.8 })
    // Stalks first, so the flowers sit on them.
    parts.push({ d: 'M84 34C98 38 104 26 100 14M36 118C22 122 16 110 20 96M60 80C74 78 84 84 90 96M60 80C46 82 36 76 30 64', s: 3, w: 1.3 })
    leaf(82, 26, 20, -2.5, 3); leaf(84, 44, 22, 0.5, 3); leaf(38, 106, 20, 0.7, 3); leaf(36, 126, 22, 2.7, 3)
    leaf(72, 62, 17, 2.3); leaf(48, 98, 17, -0.8); leaf(70, 4, 16, 3.6, 3); leaf(50, 164, 16, 0.4, 3); leaf(70, 164, 16, 3.6, 3); leaf(50, 4, 16, 0.4, 3)
    flower(98, 100, 0.92, 0.2); flower(22, 60, 0.92, 0.4); flower(101, 12, 0.55, 0); flower(19, 94, 0.55, 0.3)
    parts.push({ d: beads(60, 38, 6, 5, 1.1) + dot(60, 38, 1.8) + beads(62, 124, 6, 5, 1.1) + dot(62, 124, 1.8) + dot(116, 56, 1.6) + dot(4, 134, 1.6) + dot(112, 136, 2) + dot(6, 24, 2), f: 2 })
    return { w, h, parts }
  },
  ajrakh: () => {
    const w = 84, h = 84, c = 42, parts: Part[] = []
    parts.push({ d: dot(c, c, 39), s: 3, w: 1.6 }, { d: beads(c, c, 28, 34.6, 1.25), f: 3 }, { d: star(c, c, 8, 31, 23, Math.PI / 8), f: 1, s: 3, w: 1.5 },
      { d: ring(c, c, 8, 7, 14, 4.6, 0, 0.6, 0.4), f: 2, s: 3, w: 0.9 }, { d: dot(c, c, 5.6), f: 1, s: 3, w: 1.2 }, { d: dot(c, c, 1.8), f: 3 })
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) parts.push({ d: star(x, y, 4, 19, 7, 0), f: 1, s: 3, w: 1.4 }, { d: dot(x, y, 4), f: 2, s: 3, w: 1 }, { d: dot(x, y, 1.2), f: 3 })
    return { w, h, parts }
  },
  bandhani: () => {
    const w = 90, h = 90, parts: Part[] = []
    // Each knot leaves a small square of undyed cloth with a speck of dye where the thread gripped.
    const knot = (x: number, y: number, r = 2.3) => ({ o: `M${n(x - r)} ${n(y)}Q${n(x - r)} ${n(y - r)} ${n(x)} ${n(y - r)}T${n(x + r)} ${n(y)}T${n(x)} ${n(y + r)}T${n(x - r)} ${n(y)}Z`, i: dot(x, y, r * 0.36) })
    let o = '', o2 = '', i = ''
    const lay = (x: number, y: number, hot = false) => { const k = knot(x, y); if (hot) o2 += k.o; else o += k.o; i += k.i }
    for (const [cx, cy] of [[45, 45], [0, 0], [90, 0], [0, 90], [90, 90]]) {
      lay(cx, cy, true)
      for (const [R, c, hot] of [[7, 6, false], [14, 12, true], [21, 18, false]] as const) for (let k = 0; k < c; k++) lay(cx + Math.cos((k / c) * TAU) * R, cy + Math.sin((k / c) * TAU) * R, hot)
    }
    for (const [cx, cy] of [[45, 0], [45, 90], [0, 45], [90, 45]]) { lay(cx, cy); for (let k = 0; k < 4; k++) lay(cx + Math.cos((k / 4) * TAU) * 7, cy + Math.sin((k / 4) * TAU) * 7, true) }
    parts.push({ d: o, f: 3 }, { d: o2, f: 1 }, { d: i, f: 0 })
    return { w, h, parts }
  },
  leheriya: () => {
    const w = 60, h = 60, parts: Part[] = []
    const wave = (y: number, t: number) => `M-1 ${y}L15 ${y - 15}L30 ${y}L45 ${y - 15}L61 ${y + 1}V${y + t + 1}L45 ${y - 15 + t}L30 ${y + t}L15 ${y - 15 + t}L-1 ${y + t}Z`
    for (let y = -30; y < 90; y += 30) parts.push({ d: wave(y, 9), f: 1 }, { d: wave(y + 12, 2.4), f: 3 }, { d: wave(y + 18, 5), f: 2 }, { d: wave(y + 26, 1.4), f: 3, o: 0.8 })
    return { w, h, parts }
  },
  buti: () => {
    const w = 80, h = 96, parts: Part[] = []
    const one = (x: number, y: number, turn: number) => parts.push(
      { d: mango(x, y, 0.36, turn), f: 1, s: 3, w: 1.2 }, { d: mango(x, y + 2, 0.22, turn), f: 2 }, { d: mango(x, y + 3, 0.1, turn), f: 3 },
      { d: Array.from({ length: 9 }, (_, i) => { const a = 0.5 + i * 0.36; return dot(x + Math.cos(a) * 17.5, y + 3 + Math.sin(a) * 18.5, 1.15) }).join(''), f: 3 },
      { d: petal(x - 1, y + 27, 7, 2.6, 2.6, 0.5) + petal(x - 1, y + 27, 7, 2.6, 0.5, 0.5), f: 3 })
    one(21, 25, 0.12); one(61, 73, 0.12)
    parts.push({ d: beads(61, 24, 5, 3.6, 1.3) + beads(21, 74, 5, 3.6, 1.3), f: 1 }, { d: dot(61, 24, 1.4) + dot(21, 74, 1.4), f: 3 })
    return { w, h, parts }
  },
  muggu: () => {
    const w = 52, h = 52, parts: Part[] = []
    // Two waves cross between every pair of dots, so each dot sits in an eye and no line ever touches one.
    let across = '', down = ''
    for (const at of [13, 39]) for (const s of [1, -1]) {
      const wave = (f: (u: number, v: number) => string) => 'M' + Array.from({ length: 27 }, (_, i) => { const u = i * 2; return f(u, at + s * 9.5 * Math.sin((u / 26) * Math.PI)) }).join('L')
      across += wave((u, v) => `${n(u)} ${n(v)}`); down += wave((u, v) => `${n(v)} ${n(u)}`)
    }
    parts.push({ d: across, s: 3, w: 1.7 }, { d: down, s: 3, w: 1.7 }, { d: [[13, 13], [39, 13], [13, 39], [39, 39]].map(([x, y]) => dot(x, y, 2.1)).join(''), f: 1 })
    return { w, h, parts }
  },
  bahi: () => ({ w: 40, h: 40, parts: [
    { d: 'M0 0L40 40M40 0L0 40', s: 2, w: 3.2, o: 0.35 },
    { d: [4, 14, 24, 34].map(v => `M${v} ${v}l5 5M${40 - v} ${v}l-5 5`).join(''), s: 3, w: 1.5 },
  ] }),
}
/* ---------- borders ---------- */

export type Border = 'temple' | 'toran' | 'ikat' | 'leheriya' | 'rudraksha' | 'mango'
export const BORDERS: { id: Border; name: string }[] = [
  { id: 'temple', name: 'Temple' }, { id: 'toran', name: 'Mango-leaf toran' }, { id: 'mango', name: 'Mangoes' },
  { id: 'rudraksha', name: 'Rudraksha' }, { id: 'ikat', name: 'Ikat' }, { id: 'leheriya', name: 'Leheriya' },
]
/** Each runs left to right and is 40 deep. */
const EDGES: Record<Border, () => Tile> = {
  temple: () => ({ w: 24, h: 40, parts: [
    { d: box(0, 0, 24, 3) + box(0, 5, 24, 1.4), f: 1 }, { d: poly([0, 36], [0, 34], [12, 11], [24, 34], [24, 36]), f: 1 }, { d: poly([5, 34], [12, 20.5], [19, 34]), f: 2 },
    { d: diamond(12, 29, 2.6, 3.6), f: 3 }, { d: box(0, 36, 24, 4), f: 1 }, { d: [3, 9, 15, 21].map(x => dot(x, 38, 0.9)).join(''), f: 0 },
  ] }),
  toran: () => ({ w: 32, h: 40, parts: [
    { d: petal(8, 5, 30, 6.4, Math.PI / 2, 0.45) + petal(24, 5, 30, 6.4, Math.PI / 2, 0.45), f: 2 }, { d: 'M8 8V31M24 8V31', s: 3, w: 0.8, o: 0.8 },
    { d: petal(0, 5, 20, 4.2, Math.PI / 2, 0.45) + petal(16, 5, 20, 4.2, Math.PI / 2, 0.45) + petal(32, 5, 20, 4.2, Math.PI / 2, 0.45), f: 3, o: 0.9 },
    { d: box(0, 3.4, 32, 1.6), f: 2 }, { d: [0, 8, 16, 24, 32].map(x => star(x, 5, 9, 4.6, 3.5)).join(''), f: 1 }, { d: [0, 8, 16, 24, 32].map(x => dot(x, 5, 1.5)).join(''), f: 3 },
  ] }),
  ikat: () => ({ w: 36, h: 40, parts: [
    { d: box(0, 1, 36, 2) + box(0, 37, 36, 2), f: 3 }, { d: feather(18, 20, 15, 2, 7), f: 3 }, { d: feather(18, 20, 11, 2, 11), f: 1 }, { d: feather(18, 20, 5, 2, 17), f: 2 },
    { d: feather(0, 20, 7, 2, 23) + feather(36, 20, 7, 2, 23), f: 2 }, { d: feather(0, 20, 3, 1.5, 29) + feather(36, 20, 3, 1.5, 29), f: 3 },
  ] }),
  leheriya: () => ({ w: 24, h: 40, parts: [0, 12, 24, 36, -12].map((y, i) => ({ d: `M-1 ${y}L12 ${y + 9}L25 ${y}V${y + 6}L12 ${y + 15}L-1 ${y + 6}Z`, f: i % 2 ? 3 : 1 })) }),
  rudraksha: () => ({ w: 20, h: 40, parts: [
    { d: box(0, 2, 20, 2.4) + box(0, 35.6, 20, 2.4), f: 1 }, { d: box(0, 7, 20, 0.9) + box(0, 32, 20, 0.9), f: 3 },
    { d: diamond(10, 20, 9.4, 9.4), f: 1 }, { d: diamond(10, 20, 6, 6), f: 2 }, { d: dot(10, 20, 2), f: 3 }, { d: dot(0, 13, 1.4) + dot(20, 13, 1.4) + dot(0, 27, 1.4) + dot(20, 27, 1.4), f: 3 },
  ] }),
  mango: () => ({ w: 34, h: 40, parts: [
    { d: box(0, 1.5, 34, 1.6) + box(0, 36.9, 34, 1.6), f: 3 }, { d: mango(17, 20, 0.29, 0.2), f: 1, s: 3, w: 1 }, { d: mango(17, 21.5, 0.16, 0.2), f: 2 }, { d: dot(16.4, 24, 1.6), f: 3 },
    { d: beads(0, 20, 5, 3, 1) + beads(34, 20, 5, 3, 1), f: 3 },
  ] }),
}

export const WAYS: { name: string; c: Ways }[] = [
  { name: 'Rani and mango', c: ['#b0135a', '#f4a621', '#5c0b33', '#ffe7b0'] },
  { name: 'Peacock and rust', c: ['#0b6672', '#e0641f', '#063c48', '#f8dc93'] },
  { name: 'Indigo and madder', c: ['#22306b', '#c23a34', '#111a44', '#f4ead6'] },
  { name: 'Turmeric and maroon', c: ['#eda81c', '#8a1538', '#5a0c26', '#fff4d2'] },
  { name: 'Leaf and rani', c: ['#2f7d43', '#e0397f', '#15452a', '#fbe6a6'] },
  { name: 'Jamun and gold', c: ['#54246b', '#e9b32f', '#2d0f3d', '#f6dcec'] },
  { name: 'Lotus and moss', c: ['#f0a3b6', '#2f6a55', '#8e2650', '#fff3ea'] },
  { name: 'Madder and salt', c: ['#c0282d', '#f3b53a', '#6f1016', '#fdf3e4'] },
  { name: 'Neel and marigold', c: ['#78b4d6', '#f0871f', '#1d4a7a', '#fbf7e6'] },
  { name: 'Kohl and brass', c: ['#23242c', '#d9a441', '#4a4d5c', '#f2ead9'] },
]

const tiles = new Map<string, Tile>()
const made = (key: string, f: () => Tile) => { let t = tiles.get(key); if (!t) tiles.set(key, (t = f())); return t }
export const clothTile = (c: Cloth) => made('c' + c, TILES[c] ?? TILES.buti)
export const edgeTile = (b: Border) => made('b' + b, EDGES[b] ?? EDGES.temple)

export const tileSvg = (t: Tile, c: Ways) => t.parts.map(p =>
  `<path d="${p.d}" fill="${p.f === undefined ? 'none' : c[p.f]}"${p.s === undefined ? '' : ` stroke="${c[p.s]}" stroke-width="${p.w}" stroke-linecap="round" stroke-linejoin="round"`}${p.o ? ` opacity="${p.o}"` : ''}/>`).join('')

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export function paintTile(x: Ctx, t: Tile, c: Ways) {
  x.save(); x.lineCap = x.lineJoin = 'round'
  for (const p of t.parts) {
    const path = new Path2D(p.d)
    x.globalAlpha = p.o ?? 1
    if (p.f !== undefined) { x.fillStyle = c[p.f]; x.fill(path) }
    if (p.s !== undefined) { x.strokeStyle = c[p.s]; x.lineWidth = p.w!; x.stroke(path) }
  }
  x.restore()
}

/* ---------- block-print stamps ---------- */

export type Motif = 'mango' | 'lotus' | 'marigold' | 'feather' | 'sprig' | 'sun' | 'diya' | 'star' | 'jasmine' | 'gopuram' | 'moon' | 'muggu'
export const MOTIFS: { id: Motif; name: string }[] = [
  { id: 'mango', name: 'Mango' }, { id: 'lotus', name: 'Lotus' }, { id: 'marigold', name: 'Marigold' }, { id: 'feather', name: 'Peacock feather' },
  { id: 'jasmine', name: 'Jasmine' }, { id: 'sprig', name: 'Sprig' }, { id: 'diya', name: 'Lamp' }, { id: 'sun', name: 'Sun' }, { id: 'moon', name: 'Moon' },
  { id: 'star', name: 'Star' }, { id: 'gopuram', name: 'Gopuram' }, { id: 'muggu', name: 'Muggu' },
]
/** Filled with the even-odd rule inside a 100 by 100 box around the origin, like a carved wooden block. */
const CUT: Record<Motif, () => string> = {
  mango: () => mango(0, 0, 0.8) + mango(-1, 3, 0.6) + mango(-1, 4, 0.5) + mango(-1, 6, 0.3) + ring(-4, 13, 6, 1.5, 6, 2.4) +
    Array.from({ length: 13 }, (_, i) => { const a = -0.35 + i * 0.32; return dot(Math.cos(a) * (37 + 6 * Math.sin(a)) - 2, 4 + Math.sin(a) * 41, 2) }).join(''),
  lotus: () => [[0, 44, 10], [0.42, 42, 8], [-0.42, 42, 8], [0.84, 40, 7.4], [-0.84, 40, 7.4], [1.24, 38, 6.4], [-1.24, 38, 6.4]].map(([a, l, w]) => petal(Math.sin(a) * 7, 16 - Math.cos(a) * 7, l, w, a - Math.PI / 2, 0.55) + petal(Math.sin(a) * 13, 16 - Math.cos(a) * 13, l * 0.5, w * 0.42, a - Math.PI / 2, 0.5)).join('') +
    'M-34 24C-20 32 20 32 34 24C22 40-22 40-34 24Z' + dot(-12, 43, 1.8) + dot(0, 45, 2.2) + dot(12, 43, 1.8),
  marigold: () => ring(0, 0, 20, 31, 13, 4.9, 0, 0.75, 1.3) + ring(0, 0, 16, 20.5, 10, 4, 0.2, 0.75, 1.3) + ring(0, 0, 11, 11.5, 8.4, 3.2, 0, 0.75, 1.3) + ring(0, 0, 7, 5.6, 5.4, 2.2, 0, 0.7, 1.2) + dot(0, 0, 3.8),
  feather: () => {
    let d = 'M-0.9 49L-0.7 4L0.7 4L0.9 49Z'
    const eye = 'M0 24C18 14 20 -8 0 -20C-20 -8 -18 14 0 24Z'
    for (let i = 0; i < 9; i++) { const y = 46 - i * 5, l = 15 + i * 1.7; d += petal(1.7, y, l, 1.7, -0.95, 0.5) + petal(-1.7, y, l, 1.7, Math.PI + 0.95, 0.5) }
    for (let i = 0; i < 15; i++) { const a = -Math.PI / 2 + (i - 7) * 0.27; d += petal(Math.cos(a) * 21.5, -19 + Math.sin(a) * 21.5, 9.5, 1.8, a, 0.5) }
    return d + shift(eye, 0, -20, 0.86) + shift(eye, 0, -20, 0.7) + shift(eye, 0, -18, 0.54) + shift(eye, 0, -17, 0.3)
  },
  sprig: () => {
    let d = ''
    for (let i = 0; i < 6; i++) { const y = 34 - i * 12, l = 25 - i * 2.4; d += petal(1.6, y, l, l * 0.24, -0.72, 0.5) + petal(-1.6, y - 5, l, l * 0.24, Math.PI + 0.72, 0.5) }
    return d + petal(0, -30, 18, 4.6, -Math.PI / 2, 0.5) + 'M-0.9 48L-0.7-28L0.7-28L0.9 48Z'
  },
  sun: () => dot(0, 0, 22) + dot(0, 0, 18.6) + ring(0, 0, 8, 4, 11, 3.6, 0, 0.6, 0.5) + dot(0, 0, 2.6) + Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * TAU; return i % 2 ? dot(Math.cos(a) * 33, Math.sin(a) * 33, 2.3) : petal(Math.cos(a) * 25, Math.sin(a) * 25, 21, 4.4, a, 0.35) }).join(''),
  diya: () => 'M-42 8C-30 40 30 40 42 8C24 18-24 18-42 8Z' + Array.from({ length: 7 }, (_, i) => dot((i - 3) * 8, 24 - Math.abs(i - 3) ** 2 * 0.55, 1.7)).join('') +
    'M-16 38C-6 42 6 42 16 38L20 45C8 49-8 49-20 45Z' + 'M0 11C-15 3-9-14 0-34C9-14 15 3 0 11Z' + 'M0 7C-8 2-5-6 0-17C5-6 8 2 0 7Z' + [-1, 1].flatMap(s => [0.45, 0.95].map(a => petal(s * Math.sin(a) * 25, -12 - Math.cos(a) * 25, 9, 1.9, -Math.PI / 2 + s * a, 0.5))).join(''),
  star: () => star(0, 0, 8, 46, 35, 0) + star(0, 0, 8, 41, 31, 0) + star(0, 0, 8, 35, 25.5, Math.PI / 8) + ring(0, 0, 8, 8, 14, 4.4, Math.PI / 8, 0.6, 0.4) + dot(0, 0, 5) + dot(0, 0, 2.2),
  jasmine: () => ring(0, 0, 6, 8, 34, 11, -Math.PI / 2, 0.62, 0.35) + ring(0, 0, 6, 15, 15, 2.2, -Math.PI / 2, 0.5, 0) + dot(0, 0, 5.6) + beads(0, 0, 6, 29, 2, 0),
  gopuram: () => {
    let d = ''
    for (let i = 0; i < 5; i++) { const w = 35 - i * 5.6, y = 30 - i * 13; d += poly([-w, y], [w, y], [w - 3.4, y - 10.6], [-w + 3.4, y - 10.6]); for (let k = -(3 - (i >> 1)); k <= 3 - (i >> 1); k++) d += petal(k * (w / (4.6 - i * 0.45)), y - 2, 7, 1.9, -Math.PI / 2, 0.4) }
    return d + 'M-12-35.5C-12-44 12-44 12-35.5Z' + [-7, 0, 7].map(x => petal(x, -41, 8, 1.7, -Math.PI / 2, 0.35)).join('') + box(-39, 32, 78, 4) + box(-43, 38.5, 86, 5)
  },
  moon: () => 'M14-42C-26-42-46-12-34 14C-22 42 14 48 36 22C12 32-10 20-12-4C-14-22 0-36 14-42Z' + star(20, -10, 5, 9, 3.8, -Math.PI / 2) + star(35, -31, 4, 6, 1.9) + star(6, 12, 4, 5, 1.6) + dot(34, 4, 1.8) + dot(9, -26, 1.6),
  muggu: () => {
    // One line that loops round its dots and comes home. Even-odd filling opens a gap at each crossing, like a weave.
    const at = (t: number) => [24 * Math.cos(t) + 19 * Math.cos(3 * t), 24 * Math.sin(t) - 19 * Math.sin(3 * t)]
    const line = (e: number) => poly(...Array.from({ length: 220 }, (_, i) => {
      const t = (i / 220) * TAU, [x, y] = at(t), [x2, y2] = at(t + 0.01), l = Math.hypot(x2 - x, y2 - y)
      return [x - ((y2 - y) / l) * e, y + ((x2 - x) / l) * e] as [number, number]
    }))
    return line(1.25) + line(-1.25) + beads(0, 0, 4, 31, 2.8) + beads(0, 0, 4, 14, 2.4, Math.PI / 4) + dot(0, 0, 3) + beads(0, 0, 4, 40, 2.2, Math.PI / 4)
  },
}
const cuts = new Map<Motif, string>()
export const motifPath = (m: Motif) => { let d = cuts.get(m); if (d === undefined) cuts.set(m, (d = (CUT[m] ?? CUT.mango)())); return d }

/* ---------- covers ---------- */

export interface Cover { cloth: Cloth; way: number }
/** The same title always gets the same cloth, until another is chosen. */
export function coverFor(seed: string): Cover {
  let v = 7
  for (const c of seed) v = (v * 31 + c.codePointAt(0)!) >>> 0
  return { cloth: CLOTHS[v % CLOTHS.length].id, way: (v >>> 8) % WAYS.length }
}
const EDGE_OF: Record<Cloth, Border> = { ikat: 'ikat', temple: 'temple', kalamkari: 'temple', ajrakh: 'rudraksha', bandhani: 'rudraksha', leheriya: 'leheriya', bahi: 'rudraksha', buti: 'mango', muggu: 'temple' }

let uid = 0
/** A bound book: cloth, a woven border down the open side, and a stitched spine. */
export function coverSvg({ cloth, way }: Cover, w = 300, h = 400): string {
  const c = WAYS[way % WAYS.length].c, t = clothTile(cloth), e = edgeTile(EDGE_OF[cloth]), id = `k${++uid}`, spine = 20, edge = cloth === 'bahi' ? 0 : 40
  // The border is woven in the contrast colour, as on a sari.
  const flip: Ways = [c[1], c[0], c[2], c[3]], ground = cloth === 'temple' ? c[0] : c[0]
  let stitch = ''
  for (let y = 9; y < h; y += 15) stitch += `M${spine * 0.5} ${y}v8`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>
<pattern id="${id}a" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="translate(${spine + 6} 0)">${tileSvg(t, c)}</pattern>
<pattern id="${id}b" width="${e.w}" height="${e.h}" patternUnits="userSpaceOnUse" patternTransform="translate(${w - edge} 0) rotate(90) scale(1 -1)">${tileSvg(e, flip)}</pattern>
<pattern id="${id}w" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 .75H1.5M1.5 2.25H3" stroke="#fff" stroke-width=".5" opacity=".16"/><path d="M.75 1.5V3M2.25 0V1.5" stroke="#000" stroke-width=".5" opacity=".16"/></pattern>
<linearGradient id="${id}s"><stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset=".045" stop-color="#fff" stop-opacity=".12"/><stop offset=".07" stop-color="#000" stop-opacity=".28"/><stop offset=".1" stop-color="#000" stop-opacity="0"/><stop offset=".97" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="${ground}"/><rect width="${w}" height="${h}" fill="url(#${id}a)"/>
${edge ? `<rect x="${w - edge}" width="${edge}" height="${h}" fill="${flip[0]}"/><rect x="${w - edge}" width="${edge}" height="${h}" fill="url(#${id}b)"/><path d="M${w - edge - 3} 0V${h}" stroke="${c[3]}" stroke-width="1.5"/>` : `<path d="M0 ${h / 2 - 5}H${w}M0 ${h / 2 + 5}H${w}" stroke="${c[3]}" stroke-width="3.4"/>`}
<rect width="${spine}" height="${h}" fill="${c[2]}"/><path d="${stitch}" stroke="${c[3]}" stroke-width="1.6" stroke-linecap="round"/>
<rect width="${w}" height="${h}" fill="url(#${id}w)"/><rect width="${w}" height="${h}" fill="url(#${id}s)"/></svg>`
}
