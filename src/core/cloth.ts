/**
 * Handloom and block-print patterns, drawn from plain geometry so they stay
 * sharp at any size. The same drawing serves notebook covers (as SVG) and the
 * border tapes and stamps used on pages (on canvas).
 */
import { blockOf, diamondOf, loops } from './muggu'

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

export type Cloth = 'ikat' | 'temple' | 'kalamkari' | 'ajrakh' | 'bandhani' | 'leheriya' | 'bahi' | 'buti' | 'muggu' | 'pedana' | 'gadwal' | 'narayanpet' | 'mangalagiri' | 'uppada' | 'telia' | 'banjara'
/** The cloths of the two Telugu states come first. */
export const CLOTHS: { id: Cloth; name: string; from: string }[] = [
  { id: 'kalamkari', name: 'Srikalahasti kalamkari', from: 'Vines drawn with a bamboo pen, Andhra' },
  { id: 'pedana', name: 'Pedana kalamkari', from: 'A lattice of carved blocks, near Machilipatnam' },
  { id: 'ikat', name: 'Pochampally ikat', from: 'Threads tied and dyed before weaving, Telangana' },
  { id: 'telia', name: 'Telia rumal', from: 'Oil-treated double ikat, Puttapaka' },
  { id: 'gadwal', name: 'Gadwal', from: 'A cotton body joined to a silk border, Telangana' },
  { id: 'narayanpet', name: 'Narayanpet', from: 'Checks with a small motif in each, Telangana' },
  { id: 'mangalagiri', name: 'Mangalagiri', from: 'Crisp cotton with missing checks, Andhra' },
  { id: 'uppada', name: 'Uppada jamdani', from: 'Flowers woven in by hand, near Kakinada' },
  { id: 'banjara', name: 'Banjara', from: 'Mirrors and bold stitches of the Lambadi people' },
  { id: 'temple', name: 'Kanchipuram', from: 'Silk with a temple border' },
  { id: 'ajrakh', name: 'Ajrakh', from: 'Block-printed stars, Kutch' },
  { id: 'bandhani', name: 'Bandhani', from: 'Thousands of tied dots, Gujarat' },
  { id: 'leheriya', name: 'Leheriya', from: 'Waves for the monsoon, Rajasthan' },
  { id: 'buti', name: 'Mango buti', from: 'Block-printed mangoes, Sanganer' },
  { id: 'muggu', name: 'Muggu', from: 'One unbroken line round the dots at the doorstep' },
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
  pedana: () => {
    const w = 96, h = 112, parts: Part[] = []
    // An ogee net of leaves, with a flower in every opening, as printed for the Persian trade.
    const net = (x: number, y: number) => `M${x} ${y - 56}C${x + 6} ${y - 34} ${x + 48} ${y - 26} ${x + 48} ${y}C${x + 48} ${y + 26} ${x + 6} ${y + 34} ${x} ${y + 56}C${x - 6} ${y + 34} ${x - 48} ${y + 26} ${x - 48} ${y}C${x - 48} ${y - 26} ${x - 6} ${y - 34} ${x} ${y - 56}`
    parts.push({ d: net(48, 56), s: 2, w: 5 }, { d: net(48, 56), s: 3, w: 1.4 })
    for (const [x, y] of [[48, 56], [0, 0], [96, 0], [0, 112], [96, 112]]) parts.push({ d: ring(x, y, 12, 9, 15, 5, 0, 0.6, 0.7), f: 1, s: 2, w: 1.2 }, { d: ring(x, y, 12, 9, 7, 2.2, 0, 0.6, 0.4), f: 3 }, { d: dot(x, y, 8), f: 2, s: 3, w: 1 }, { d: ring(x, y, 6, 1.5, 5, 1.7), f: 3 })
    for (const [x, y, a] of [[48, 22, -1.57], [48, 90, 1.57], [0, 56, 3.14], [96, 56, 0], [22, 38, 3.9], [74, 38, -0.76], [22, 74, 2.36], [74, 74, 0.78]]) parts.push({ d: petal(x, y, 12, 4.4, a, 0.5) + petal(x, y, 10, 3, a + 0.9, 0.5) + petal(x, y, 10, 3, a - 0.9, 0.5), f: 3, s: 2, w: 0.8 })
    return { w, h, parts }
  },
  gadwal: () => ({ w: 56, h: 56, parts: [
    { d: 'M0 .8H56M0 28.8H56M.8 0V56M28.8 0V56', s: 3, w: 0.9, o: 0.5 }, { d: 'M0 3H56M0 31H56M3 0V56M31 0V56', s: 1, w: 0.7, o: 0.5 },
    { d: diamond(16, 16, 6, 7) + diamond(44, 44, 6, 7), f: 1 }, { d: diamond(16, 16, 3, 3.6) + diamond(44, 44, 3, 3.6), f: 2 }, { d: petal(16, 9, 5, 1.6, -Math.PI / 2) + petal(44, 37, 5, 1.6, -Math.PI / 2) + beads(16, 16, 2, 8.6, 1.1) + beads(44, 44, 2, 8.6, 1.1), f: 1 },
  ] }),
  narayanpet: () => ({ w: 48, h: 48, parts: [
    { d: box(0, 0, 10, 48) + box(0, 0, 48, 10), f: 2, o: 0.55 }, { d: box(0, 0, 10, 10), f: 1, o: 0.8 }, { d: 'M12.5 0V48M45.5 0V48M0 12.5H48M0 45.5H48', s: 1, w: 1, o: 0.85 },
    { d: ring(29, 29, 4, 1.6, 6.4, 2.4, Math.PI / 4), f: 1 }, { d: dot(29, 29, 1.7), f: 3 }, { d: 'M2 2l6 6M8 2l-6 6', s: 3, w: 0.9, o: 0.7 },
  ] }),
  mangalagiri: () => ({ w: 60, h: 60, parts: [
    { d: 'M6 0V60M10 0V60M36 0V60M40 0V60', s: 3, w: 1, o: 0.6 }, { d: 'M0 6H23M0 10H23M46 6H60M46 10H60M16 36H53M16 40H53', s: 3, w: 1, o: 0.6 }, { d: box(6, 6, 4, 4) + box(36, 36, 4, 4), f: 1 }, { d: box(36, 6, 4, 4) + box(6, 36, 4, 4), f: 1, o: 0.35 },
  ] }),
  uppada: () => {
    const w = 84, h = 96, parts: Part[] = []
    for (const [x, y, k] of [[22, 26, 1], [64, 74, -1]]) parts.push({ d: `M${x} ${y + 24}C${x - 4 * k} ${y + 14} ${x + 3 * k} ${y + 8} ${x} ${y}`, s: 1, w: 1.5 }, { d: petal(x - k, y + 16, 13, 3.6, k > 0 ? 3.7 : -0.56, 0.5) + petal(x + k, y + 12, 13, 3.6, k > 0 ? -0.56 : 3.7, 0.5), f: 1 },
      { d: ring(x, y - 4, 7, 2.4, 10.5, 4, -1.57, 0.62, 0.7), f: 3 }, { d: dot(x, y - 4, 2.6), f: 1 })
    parts.push({ d: ring(64, 24, 5, 1.2, 4.6, 1.9) + ring(22, 74, 5, 1.2, 4.6, 1.9), f: 1, o: 0.9 })
    return { w, h, parts }
  },
  telia: () => {
    const w = 80, h = 80, parts: Part[] = [{ d: box(0, 0, 80, 5) + box(0, 0, 5, 80), f: 2 }, { d: box(0, 5, 80, 1.6) + box(5, 0, 1.6, 80), f: 3 }]
    // Tied in the warp and the weft both, so every edge is stepped.
    const steps = (cx: number, cy: number, R: number, s: number) => { let d = ''; for (let y = -R; y < R; y += s) { const r = Math.floor((R - Math.abs(y + s / 2)) / s) * s + s; d += box(cx - r, cy + y, r * 2, s + 0.2) } return d }
    parts.push({ d: steps(43, 43, 28, 4), f: 3 }, { d: steps(43, 43, 22, 4), f: 2 }, { d: steps(43, 43, 14, 3.5), f: 1 }, { d: steps(43, 43, 6, 3), f: 3 })
    for (const [x, y] of [[15, 15], [71, 15], [15, 71], [71, 71]]) parts.push({ d: steps(x, y, 6, 3), f: 1 }, { d: steps(x, y, 3, 1.5), f: 3 })
    return { w, h, parts }
  },
  banjara: () => {
    const w = 72, h = 72, parts: Part[] = []
    parts.push({ d: box(2, 2, 68, 68), s: 1, w: 2.4 }, { d: box(6, 6, 60, 60), s: 3, w: 1.2 })
    for (let i = 0; i < 6; i++) parts.push({ d: poly([8 + i * 9.4, 8], [17.4 + i * 9.4, 8], [12.7 + i * 9.4, 16]) + poly([8 + i * 9.4, 64], [17.4 + i * 9.4, 64], [12.7 + i * 9.4, 56]), f: i % 2 ? 1 : 3 })
    parts.push({ d: diamond(36, 36, 17), f: 2, s: 3, w: 1.4 }, { d: diamond(36, 36, 11.5), f: 1 }, { d: dot(36, 36, 6), f: 3, s: 2, w: 1.6 }, { d: 'M32.6 38L38 32.6', s: 0, w: 1.4, o: 0.5 },
      { d: [[14, 36], [58, 36]].map(([x, y]) => dot(x, y, 4.4)).join(''), f: 3, s: 1, w: 2 }, { d: beads(36, 36, 4, 21, 1.6, Math.PI / 4), f: 3 })
    return { w, h, parts }
  },
  bahi: () => ({ w: 40, h: 40, parts: [
    { d: 'M0 0L40 40M40 0L0 40', s: 2, w: 3.2, o: 0.35 },
    { d: [4, 14, 24, 34].map(v => `M${v} ${v}l5 5M${40 - v} ${v}l-5 5`).join(''), s: 3, w: 1.5 },
  ] }),
}
/* ---------- borders ---------- */

export type Border = 'temple' | 'toran' | 'ikat' | 'leheriya' | 'rudraksha' | 'mango' | 'kumbam' | 'nizam' | 'muggu' | 'banti' | 'hamsa' | 'jalari'
export const BORDERS: { id: Border; name: string }[] = [
  { id: 'kumbam', name: 'Gadwal kumbam' }, { id: 'nizam', name: 'Mangalagiri nizam' }, { id: 'muggu', name: 'Muggu' }, { id: 'banti', name: 'Marigolds' }, { id: 'hamsa', name: 'Swans' }, { id: 'jalari', name: 'Bells' },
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
  // The tall spires woven where a Gadwal's silk border meets its cotton body, with a small one between.
  kumbam: () => ({ w: 32, h: 40, parts: [
    { d: box(0, 33, 32, 7), f: 1 }, { d: poly([2, 33], [16, 3], [30, 33]), f: 1 }, { d: [28, 23, 18, 13].map((y, i) => `M${n(16 - 11.2 + i * 2.35)} ${y}H${n(16 + 11.2 - i * 2.35)}`).join(''), s: 2, w: 1.2 }, { d: poly([-7, 33], [0, 20], [7, 33]) + poly([25, 33], [32, 20], [39, 33]), f: 1 },
    { d: diamond(16, 29.6, 2, 2.6) + diamond(0, 28.6, 1.7, 2.6) + diamond(32, 28.6, 1.7, 2.6), f: 3 }, { d: 'M0 35.2H32', s: 3, w: 0.9 }, { d: [4, 12, 20, 28].map(x => dot(x, 37.8, 1)).join(''), f: 2 }, { d: box(0, 0, 32, 1.4), f: 1, o: 0.7 },
  ] }),
  // A plain zari band with the tiniest of temples along both edges.
  nizam: () => ({ w: 10, h: 40, parts: [
    { d: box(0, 13, 10, 14), f: 1 }, { d: poly([0, 13], [5, 6], [10, 13]) + poly([0, 27], [5, 34], [10, 27]), f: 1 }, { d: box(0, 15.4, 10, 1.1) + box(0, 23.5, 10, 1.1), f: 3 }, { d: diamond(5, 20, 2.2, 2.6), f: 2 }, { d: box(0, 1.5, 10, 1.2) + box(0, 37.3, 10, 1.2), f: 3, o: 0.8 },
  ] }),
  muggu: () => ({ w: 20, h: 40, parts: [
    { d: 'M0 10C7 10 13 30 20 30M0 30C7 30 13 10 20 10', s: 3, w: 1.7 }, { d: dot(0, 20, 2.3) + dot(20, 20, 2.3), f: 1 }, { d: dot(10, 6, 1.4) + dot(10, 34, 1.4), f: 1 }, { d: box(0, 0.8, 20, 1.2) + box(0, 38, 20, 1.2), f: 3, o: 0.75 },
  ] }),
  banti: () => ({ w: 40, h: 40, parts: [
    { d: petal(10, 20, 13, 4.6, -2.3, 0.5) + petal(10, 20, 13, 4.6, 2.3, 0.5) + petal(30, 20, 13, 4.6, -0.84, 0.5) + petal(30, 20, 13, 4.6, 0.84, 0.5), f: 2 }, { d: 'M0 20H40', s: 2, w: 1.8 },
    { d: ring(20, 20, 14, 8.6, 5.6, 2.9, 0, 0.7, 1.2), f: 1 }, { d: ring(20, 20, 10, 4.4, 5.2, 2.4, 0.2, 0.7, 1.2), f: 3 }, { d: ring(20, 20, 6, 1.4, 3.6, 1.6, 0, 0.7, 1.2) + dot(20, 20, 1.6), f: 1 },
    { d: ring(0, 20, 8, 2, 4.2, 1.8) + ring(40, 20, 8, 2, 4.2, 1.8), f: 1 }, { d: box(0, 1, 40, 1.4) + box(0, 37.6, 40, 1.4), f: 1 },
  ] }),
  hamsa: () => ({ w: 40, h: 40, parts: [
    { d: box(0, 1, 40, 1.8) + box(0, 37, 40, 1.8), f: 1 }, { d: 'M8 24C8 31 16 33 24 32C32 31 37 26 38 19C33 22 28 22 24 21C20 20 17 20 16 17C15 13 19 11 18 8C17 5 12 5 11 8L6 9.5L11 11C10 15 8 19 8 24Z', f: 1 },
    { d: petal(20, 26, 15, 3.6, -0.5, 0.45), f: 3 }, { d: petal(20, 27.5, 10, 1.8, -0.35, 0.45), f: 2 }, { d: dot(13.6, 8.6, 1), f: 2 }, { d: 'M17 33V36M23 33V36', s: 3, w: 1.1 }, { d: beads(2, 20, 4, 2.6, 0.9), f: 3 },
  ] }),
  // Small bells on a cord, for the foot of a cloth.
  jalari: () => ({ w: 16, h: 40, parts: [
    { d: box(0, 0, 16, 5), f: 1 }, { d: [4, 12].map(x => dot(x, 2.5, 1)).join(''), f: 3 }, { d: 'M8 5V12', s: 3, w: 1.1 }, { d: 'M8 11C4 13 4 20 2.6 23H13.4C12 20 12 13 8 11Z', f: 1 }, { d: box(2.4, 21.4, 11.2, 1.2), f: 3 }, { d: dot(8, 25.4, 1.9), f: 3 }, { d: 'M0 5C2 9 -1 11 0 14M16 5C14 9 17 11 16 14', s: 3, w: 0.9, o: 0.7 }, { d: dot(0, 15.6, 1.5) + dot(16, 15.6, 1.5), f: 1 },
  ] }),
}

/* ---------- drawings for open spaces ---------- */

export type Ground = 'vine' | 'muggu' | 'bathukamma' | 'river' | 'thread'
const grounds = new Map<Ground, string>()
/** A large line drawing in one colour, for the quiet parts of a page. It takes the colour of the text around it. */
export function groundSvg(g: Ground): string {
  let s = grounds.get(g)
  if (s) return s
  const line = (d: string, w = 1.5) => `<path d="${d}" stroke-width="${w}"/>`, full = (d: string) => `<path d="${d}" fill="currentColor" stroke="none"/>`
  let body = ''
  if (g === 'muggu') { body = loops(diamondOf(9), 64).map(d => line(d, 2)).join('') + full(diamondOf(9).map(([x, y]) => dot(x * 64, y * 64, 4)).join('')); body = `<g transform="translate(300 300)">${body}</g>` }
  else if (g === 'bathukamma') {
    // Seen from above, as the singers circle it: ring on ring of flowers.
    for (const [r, c, l, w] of [[34, 10, 26, 11], [74, 18, 26, 11], [114, 27, 26, 11], [154, 36, 26, 11], [194, 45, 26, 11], [234, 54, 26, 11]]) body += line(ring(300, 300, c, r, l, w, r / 50, 0.65, 0.8), 1.4) + full(beads(300, 300, c, r - 5, 1.7, r / 50 + Math.PI / c))
    body += line(ring(300, 300, 8, 6, 20, 8), 1.5) + full(dot(300, 300, 4))
  } else if (g === 'river') for (let y = 0; y < 13; y++) { let d = `M-20 ${y * 48 + 20}`; for (let x = 0; x < 11; x++) d += `q15 ${-18 - (y % 3) * 4} 30 0t30 0`; body += line(d, 1.4) + (y % 2 ? line(`M${80 + ((y * 137) % 380)} ${y * 48 - 6}c14-10 34-10 46 0c-12 10-32 10-46 0zm46 0l12-8v16z`, 1.4) : '') }
  else if (g === 'thread') { const t = clothTile('telia'); body = `<defs><pattern id="gth" width="80" height="80" patternUnits="userSpaceOnUse">${t.parts.map(p => line(p.d, 0.8)).join('')}</pattern></defs><rect width="600" height="600" fill="url(#gth)" stroke="none"/>` }
  else {
    // A creeper, as kalamkari artists fill the ground behind a figure: one long stem that keeps curling back.
    const stem = 'M600 600C560 470 470 470 420 520C360 580 440 640 470 580C500 520 400 420 300 430C190 440 170 560 260 570C330 575 320 480 260 490M300 430C360 330 480 360 500 260C515 170 400 140 370 215C350 280 440 300 440 240M500 260C560 180 520 60 420 40C340 26 300 100 350 130C390 150 410 100 380 90M300 430C200 400 210 280 130 270C50 262 40 370 110 370C160 368 150 310 115 320'
    body = line(stem, 3)
    const bloom = (x: number, y: number, k: number, t: number) => line(ring(x, y, 9, 9 * k, 27 * k, 11 * k, t, 0.62, 0.8), 1.6) + line(ring(x, y, 9, 8 * k, 13 * k, 4 * k, t), 1) + line(dot(x, y, 8 * k), 1.5) + full(beads(x, y, 6, 4 * k, 1.3 * k))
    const leaf = (x: number, y: number, l: number, a: number) => line(petal(x, y, l, l * 0.3, a, 0.5), 1.5) + line(`M${n(x)} ${n(y)}L${polar(x, y, l * 0.86, a)}`, 0.9)
    body += bloom(262, 492, 1.15, 0) + bloom(440, 238, 1.1, 0.3) + bloom(382, 92, 0.95, 0.1) + bloom(116, 322, 1.05, 0.2) + bloom(470, 578, 0.9, 0)
    for (const [x, y, l, a] of [[592, 566, 54, -2.4], [560, 506, 46, -0.5], [520, 480, 50, -2.2], [372, 462, 48, -1.1], [340, 438, 46, 1.2], [235, 452, 50, 3.6], [186, 510, 44, 2.7], [214, 560, 42, 1.8], [340, 370, 50, -2.6], [420, 336, 46, 0.7], [478, 312, 44, 0.2], [506, 214, 50, -0.4], [420, 158, 40, -2.2], [536, 120, 48, 0.1], [488, 62, 46, -0.9], [330, 66, 42, 3.5], [252, 372, 48, 0.3], [212, 330, 44, 2.8], [168, 284, 42, -1.3], [72, 292, 44, 3.7], [60, 350, 42, 2.5]]) body += leaf(x, y, l, a)
  }
  s = `<svg viewBox="0 0 600 600" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
  grounds.set(g, s)
  return s
}
export { blockOf, diamondOf, dot as dotPath, loops, petal as petalPath, ring as ringPath, star as starPath, beads as beadsPath }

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

export type Motif = 'mango' | 'lotus' | 'marigold' | 'feather' | 'sprig' | 'sun' | 'diya' | 'star' | 'jasmine' | 'gopuram' | 'moon' | 'muggu' | 'bathukamma' | 'thoranam' | 'bonam' | 'veena' | 'palapitta' | 'gajjelu'
export const MOTIFS: { id: Motif; name: string }[] = [
  { id: 'mango', name: 'Mango' }, { id: 'lotus', name: 'Lotus' }, { id: 'marigold', name: 'Marigold' }, { id: 'feather', name: 'Peacock feather' },
  { id: 'jasmine', name: 'Jasmine' }, { id: 'sprig', name: 'Sprig' }, { id: 'diya', name: 'Lamp' }, { id: 'sun', name: 'Sun' }, { id: 'moon', name: 'Moon' },
  { id: 'star', name: 'Star' }, { id: 'gopuram', name: 'Gopuram' }, { id: 'muggu', name: 'Muggu' },
  { id: 'bathukamma', name: 'Bathukamma' }, { id: 'thoranam', name: 'Kakatiya thoranam' }, { id: 'bonam', name: 'Bonam' }, { id: 'veena', name: 'Bobbili veena' },
  { id: 'palapitta', name: 'Palapitta, the bird of Dasara' }, { id: 'gajjelu', name: 'Dancer’s bells' },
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
  // Flowers stacked in rings, one kind to a ring, on a brass plate, with a pumpkin flower on top.
  bathukamma: () => {
    let d = 'M-46 37C-28 47 28 47 46 37L43 33.5H-43Z' + 'M-14 44.5C-8 46.5 8 46.5 14 44.5L17 49H-17Z'
    const rings: [number, number, number][] = [[27, 6, 7], [14.5, 5.4, 6], [3.5, 4.9, 5], [-6.5, 4.4, 4], [-15.5, 3.9, 3]]
    rings.forEach(([y, r, count], k) => { for (let i = 0; i < count; i++) { const x = (i - (count - 1) / 2) * r * 2.12; d += k % 2 ? ring(x, y, 6, r * 0.34, r * 0.72, r * 0.3, Math.PI / 6, 0.6, 0.9) + dot(x, y, r * 0.24) : dot(x, y, r) + ring(x, y, 6, r * 0.3, r * 0.5, r * 0.17, 0, 0.55, 0.6) } })
    return d + [[0, 17, 5], [0.62, 14, 4], [-0.62, 14, 4], [1.2, 11, 3.2], [-1.2, 11, 3.2]].map(([a, l, w]) => petal(Math.sin(a) * 3, -21.5 - Math.cos(a) * 3, l, w, a - Math.PI / 2, 0.5)).join('')
  },
  // The stone gateway of Warangal: paired pillars, brackets that curl, a carved band, and buds along the top.
  thoranam: () => {
    let d = box(-47, 43, 94, 4.4)
    for (const s of [-1, 1]) {
      const post = (x: number, w: number, top: number) => { const foot = poly([s * (x - w * 0.85), 41], [s * (x + w * 0.85), 41], [s * (x + w * 0.6), 34], [s * (x - w * 0.6), 34]), cap = box(s * x - w * 0.8, top, w * 1.6, 3.4); return foot + box(s * x - w / 2, top + 5, w, 27 - top) + cap }
      d += post(22, 8, -14) + post(38, 6, 2) + diamond(s * 22, 8, 1.7, 5) + diamond(s * 22, 22, 1.7, 5) + diamond(s * 38, 18, 1.3, 4.4)
      d += `M${s * 44} 0L${s * 31} 0L${s * 31}-4L${s * 41}-4C${s * 45}-4 ${s * 47}-7 ${s * 46}-11C${s * 50}-6 ${s * 49} 0 ${s * 44} 0Z` + `M${s * 17}-14C${s * 15}-5 ${s * 9} 0 ${s * 2.5} 2C${s * 6}-3 ${s * 8}-8 ${s * 8}-14Z`
      d += `M${s * 40}-17C${s * 47}-17 ${s * 50}-22 ${s * 49}-28C${s * 46}-24 ${s * 44}-23 ${s * 40}-23Z` + petal(s * 33, -39, 10, 3, -Math.PI / 2 + s * 0.5, 0.5)
    }
    d += box(-39.4, -23, 78.8, 6) + box(-33, -34, 66, 9) + box(-37, -38, 74, 2.8)
    for (let i = -3; i <= 3; i++) d += petal(i * 8.6, -25.8, 7.4, 2.3, -Math.PI / 2, 0.45)
    return d + petal(0, -39, 12, 3.8, -Math.PI / 2, 0.5) + petal(-16.5, -39, 9.5, 3, -Math.PI / 2, 0.5) + petal(16.5, -39, 9.5, 3, -Math.PI / 2, 0.5)
  },
  // Rice in a painted pot, neem leaves round its neck, and a lamp burning on top.
  bonam: () => {
    let d = 'M-31 15C-34 52 34 52 31 15C28-1-28-1-31 15Z' + 'M-15-1.5C-8 1 8 1 15-1.5L17-6.5C8-4.5-8-4.5-17-6.5Z'
    for (let i = -3; i <= 3; i++) d += diamond(i * 7.6, 16 + Math.abs(i) * -0.5, 2.7, 4.6)
    for (let i = -3; i <= 3; i++) d += dot(i * 8.2, 27 - Math.abs(i) ** 2 * 0.25, 1.9)
    for (let i = -2; i <= 2; i++) d += petal(i * 7.4, 39 - Math.abs(i) ** 2 * 0.9, 7.4, 2, -Math.PI / 2, 0.45)
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) d += petal(s * (17 + i * 1.6), -4.5 + i * 0.4, 21 - i * 1.4, 3, s > 0 ? -0.62 + i * 0.42 : Math.PI + 0.62 - i * 0.42, 0.42)
    return d + 'M-15-17C-12-8 12-8 15-17C8-14-8-14-15-17Z' + 'M0-17C-8-23-5-33 0-46C5-33 8-23 0-17Z' + 'M0-20C-3.6-24-2.2-29 0-35C2.2-29 3.6-24 0-20Z'
  },
  // Laid as it is played, bowl to the right, with the beast's head curling back at the far end.
  veena: () => {
    const k = 1.17, c = Math.cos(0.46), s = Math.sin(0.46), at = (x: number, y: number): [number, number] => [(x * c - y * s) * k + 1, (x * s + y * c) * k + 1]
    const slab = (x0: number, x1: number, h0: number, h1: number) => poly(at(x0, -h0), at(x1, -h1), at(x1, h1), at(x0, h0))
    const far = (x: number, y: number) => { const [a, b] = at(-37, 0); return `${n(a + x * k)} ${n(b + y * k)}` }, [bx, by] = at(27, 0), [gx, gy] = at(-19, 15)
    let d = slab(-33, 11.5, 2.9, 4.4)
    for (let i = 0; i < 9; i++) d += slab(-29 + i * 4.4, -28 + i * 4.4, 1.9 + i * 0.12, 1.9 + i * 0.12)
    for (let i = 0; i < 4; i++) d += dot(...at(-29 + i * 4.8, -8.2), 2.1)
    d += dot(bx, by, 20.2) + dot(bx, by, 17.8) + dot(bx, by, 15.7) + ring(bx, by, 10, 5.8, 8.5, 2.5, 0, 0.55, 0.6) + dot(bx, by, 3.4)
    d += dot(gx, gy, 12.2) + dot(gx, gy, 10.2) + ring(gx, gy, 8, 2.5, 6.3, 1.7, 0, 0.55, 0.5)
    return d + `M${far(3, 4)}C${far(-9, 6)} ${far(-13, -9)} ${far(-2, -12)}C${far(7, -14)} ${far(10, -4)} ${far(3, -3)}C${far(5, -7)} ${far(-2, -9)} ${far(-4, -4)}C${far(-5, 0)} ${far(1, 1)} ${far(4, -1)}Z`
  },
  // The Indian roller, with its banded wing lifted. Seeing one on Dasara brings luck.
  palapitta: () => {
    let d = 'M-38-13C-34-22-24-27-15-24C-5-21 1-10 8-1C17 10 30 20 46 30C34 31 23 29 14 25C12 27 9 28 6 28C-12 27-26 14-27-6C-30-10-34-12-38-13Z' + dot(-19.5, -15.5, 2.3)
    for (let i = 0; i < 7; i++) d += petal(-2 + i * 2.1, -9 + i * 2.6, 39 - i * 3.2, 4.1 - i * 0.24, -1.46 + i * 0.235, 0.62, 0.5)
    for (let i = 0; i < 6; i++) d += petal(-1 + i * 2, -21 + i * 4.1 - 5, 9 - i * 0.6, 1.5, -1.46 + i * 0.235, 0.5)
    for (let i = 0; i < 4; i++) d += petal(-17 + i * 5.4, 1 + i * 4.8, 7, 2, 0.9, 0.5)
    return d + 'M2 30L1 39L-6 42L-5 43.6L2.6 41.4L8 44.4L8.8 42.8L4 39.4L5 30Z' + 'M-34 45.5C-12 43 14 45 40 42.5C16 48.5-12 48.5-34 45.5Z' + petal(-24, 44.5, 11, 3, -2.3, 0.5) + petal(26, 43, 11, 3, -0.7, 0.5)
  },
  // Rows of brass bells sewn to a band and tied round the ankle, for Kuchipudi and Perini alike.
  gajjelu: () => {
    const bell = (x: number, y: number, r: number, a: number) => dot(x, y, r) + petal(x - Math.cos(a) * r * 0.12, y - Math.sin(a) * r * 0.12, r * 0.98, r * 0.24, a, 0.62, 0.9)
    const arc = (R: number, w: number) => { const p: [number, number][] = [], q: [number, number][] = []; for (let i = 0; i <= 40; i++) { const a = -0.12 + (i / 40) * (Math.PI + 0.24); p.push([Math.cos(a) * R, -18 + Math.sin(a) * R]); q.unshift([Math.cos(a) * (R + w), -18 + Math.sin(a) * (R + w)]) } return poly(...p, ...q) }
    let d = arc(17, 4.4)
    for (const [R, count, r] of [[26, 8, 4.9], [35.6, 11, 4.9], [45.2, 14, 4.9]] as const) for (let i = 0; i < count; i++) { const a = (Math.PI * (i + 0.5)) / count; d += bell(Math.cos(a) * R, -18 + Math.sin(a) * R, r, a) }
    for (const s of [-1, 1]) d += `M${s * 17}-20C${s * 16}-32 ${s * 26}-34 ${s * 25}-42C${s * 24}-48 ${s * 16}-47 ${s * 17}-41C${s * 19}-44 ${s * 22}-42 ${s * 21}-39C${s * 19}-33 ${s * 11}-31 ${s * 13}-20Z`
    return d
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
export const EDGE_OF: Record<Cloth, Border> = { ikat: 'ikat', temple: 'temple', kalamkari: 'temple', ajrakh: 'rudraksha', bandhani: 'rudraksha', leheriya: 'leheriya', bahi: 'rudraksha', buti: 'mango', muggu: 'muggu', pedana: 'mango', gadwal: 'kumbam', narayanpet: 'temple', mangalagiri: 'nizam', uppada: 'hamsa', telia: 'ikat', banjara: 'rudraksha' }

let uid = 0
/** A bound book: cloth, a woven border down the open side, and a stitched spine. */
export function coverSvg({ cloth, way }: Cover, w = 300, h = 400): string {
  const c = WAYS[way % WAYS.length].c, t = clothTile(cloth), e = edgeTile(EDGE_OF[cloth] ?? 'temple'), id = `k${++uid}`, spine = 20, edge = cloth === 'bahi' ? 0 : 40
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
