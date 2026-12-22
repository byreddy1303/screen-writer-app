// Things that take time to rule by hand in an exam, ready to be filled in.
import { LINE, textFont, textWidth } from '../core/geometry'
import { drawn, type Way, type XY } from '../core/shapes'
import type { ShapeKind, Stroke, TextItem } from '../core/types'

export type Bare = Omit<Stroke, 'id' | 'z' | 'layer'> | Omit<TextItem, 'id' | 'z' | 'layer'>
export interface Ask { cols: number; rows: number }
export interface Frame { id: string; name: string; make(ask: Ask): Bare[] }

const INK = '#5a6687', WORDS = '#2b3658', FAINT = '#8f9bb8'

const form = (kind: ShapeKind, a: XY, b: XY, size = 1.5, color = INK, way: Way = {}): Bare => ({ type: 'stroke', pen: 'ball', color, size, alpha: 1, sim: false, smooth: 0, kind, cut: true, from: [...a, ...b], ...way, pts: drawn(kind, a, b, size, way) })
const line = (a: XY, b: XY, size?: number, color?: string) => form('line', a, b, size, color)
const table = (x: number, y: number, cols: number, rows: number, w: number, h: number) => form('table', [x, y], [x + cols * w, y + rows * h], 1.5, INK, { cells: [cols, rows] })
/** Words with their middle at a point. */
const word = (text: string, x: number, y: number, size = 15, color = WORDS): Bare => {
  const w = textWidth(text, textFont({ size, font: 'sans' }))
  return { type: 'text', at: { x: Math.round((x - w / 2) * 10) / 10, y: Math.round((y - (size * LINE) / 2) * 10) / 10 }, text, size, font: 'sans', color }
}
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

/** Neighbouring cells differ in one variable only, which is why 11 comes before 10. The small number is the minterm. */
const GRAY = ['00', '01', '11', '10']
const VARS: Record<number, [string, string]> = { 2: ['A', 'B'], 3: ['A', 'BC'], 4: ['AB', 'CD'] }
function kmap(vars: 2 | 3 | 4): Bare[] {
  const across = vars === 2 ? ['0', '1'] : GRAY, down = vars === 4 ? GRAY : ['0', '1'], w = 48, h = 44, x = 44, y = 40, [side, top] = VARS[vars]
  return [
    table(x, y, across.length, down.length, w, h), line([x - 30, y - 30], [x, y], 1.2),
    word(top, x - 7, y - 25, 14), word(side, x - 29, y - 8, 14),
    ...across.map((t, i) => word(t, x + (i + 0.5) * w, y - 12)), ...down.map((t, i) => word(t, x - 16, y + (i + 0.5) * h)),
    ...down.flatMap((r, j) => across.map((c, i) => word(String(parseInt(r + c, 2)), x + (i + 1) * w - 9, y + (j + 1) * h - 8, 10, FAINT))),
  ]
}
function truth(vars: 2 | 3 | 4): Bare[] {
  const n = 2 ** vars, cols = vars + 2, w = 38, h = 25
  return [
    table(0, 0, cols, n + 1, w, h), line([0, h], [cols * w, h], 2.6), line([vars * w, 0], [vars * w, (n + 1) * h], 2.6),
    ...upTo(vars).map(i => word('ABCD'[i], (i + 0.5) * w, h / 2)),
    ...upTo(n).flatMap(r => upTo(vars).map(i => word(String((r >> (vars - 1 - i)) & 1), (i + 0.5) * w, (r + 1.5) * h, 14))),
  ]
}
function tree(levels: number): Bare[] {
  const leaves = 2 ** (levels - 1), wide = 46, tall = 58, r = 16, at = (l: number, i: number): XY => [((i + 0.5) * leaves * wide) / 2 ** l, r + l * tall]
  return upTo(levels).flatMap(l => upTo(2 ** l).flatMap(i => {
    const [x, y] = at(l, i), up = l ? at(l - 1, i >> 1) : null
    if (!up) return [form('ellipse', [x - r, y - r], [x + r, y + r])]
    const d = Math.hypot(x - up[0], y - up[1]), u = [(x - up[0]) / d, (y - up[1]) / d]
    return [line([up[0] + u[0] * r, up[1] + u[1] * r], [x - u[0] * r, y - u[1] * r]), form('ellipse', [x - r, y - r], [x + r, y + r])]
  }))
}
function timing(): Bare[] {
  const x = 46, step = 42, n = 8, far = x + n * step
  return [
    ...upTo(n).map(i => line([x + (i + 0.5) * step, 4], [x + (i + 0.5) * step, 150], 0.8, FAINT)),
    form('clock', [x, 22], [far, 22], 1.8, WORDS, { wave: [step, 11] }),
    ...['CLK', 'D', 'Q'].map((t, i) => word(t, 20, 22 + i * 52, 14)),
    ...[1, 2].map(i => line([x, 33 + i * 52], [far, 33 + i * 52], 1, FAINT)),
  ]
}

export const FRAMES: Frame[] = [
  { id: 'k2', name: 'K-map, 2 variables', make: () => kmap(2) },
  { id: 'k3', name: 'K-map, 3 variables', make: () => kmap(3) },
  { id: 'k4', name: 'K-map, 4 variables', make: () => kmap(4) },
  { id: 't2', name: 'Truth table, 2 inputs', make: () => truth(2) },
  { id: 't3', name: 'Truth table, 3 inputs', make: () => truth(3) },
  { id: 't4', name: 'Truth table, 4 inputs', make: () => truth(4) },
  { id: 'array', name: 'Array', make: () => [table(0, 0, 10, 1, 40, 38), ...upTo(10).map(i => word(String(i), i * 40 + 20, 50, 12, FAINT))] },
  { id: 'time', name: 'Timeline, for scheduling', make: () => [form('rect', [0, 0], [480, 38]), ...upTo(21).flatMap(i => [line([i * 24, 38], [i * 24, i % 5 ? 43 : 47], 1.2), word(String(i), i * 24, 56, 11, i % 5 ? FAINT : WORDS)])] },
  { id: 'clock', name: 'Timing diagram', make: timing },
  { id: 'tree3', name: 'Tree, 7 nodes', make: () => tree(3) },
  { id: 'tree4', name: 'Tree, 15 nodes', make: () => tree(4) },
  { id: 'matrix', name: 'Matrix', make: () => [form('bracket', [0, 0], [11, 120], 2, WORDS), form('bracket', [170, 0], [159, 120], 2, WORDS)] },
  { id: 'axes', name: 'Axes', make: () => [form('axes', [10, 0], [240, 170], 1.8, WORDS)] },
  { id: 'plane', name: 'Plane, with four quarters', make: () => [form('darrow', [0, 100], [240, 100], 1.8, WORDS), form('darrow', [120, 200], [120, 0], 1.8, WORDS)] },
  { id: 'table', name: 'Table', make: ({ cols, rows }) => [table(0, 0, cols, rows, 42, 34)] },
]
