/**
 * Melika muggu, the looped kind: a line that winds round a grid of dots and
 * comes back to where it began. Between two neighbouring dots the line crosses
 * itself; where a dot has no neighbour it turns back round it. That one rule
 * makes every pattern here.
 */
export type Dot = readonly [number, number]
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const

/** A diamond of dots, like the ones women lay out as 1, 3, 5 … 5, 3, 1. */
export function diamondOf(rows: number): Dot[] {
  const half = (rows - 1) / 2, out: Dot[] = []
  for (let y = -half; y <= half; y++) for (let x = -(half - Math.abs(y)); x <= half - Math.abs(y); x++) out.push([x, y])
  return out
}
export const blockOf = (w: number, h: number): Dot[] => Array.from({ length: w * h }, (_, i) => [(i % w) - (w - 1) / 2, Math.floor(i / w) - (h - 1) / 2])

/** The closed lines round a set of dots, as SVG paths, with dots `gap` apart. */
export function loops(dots: Dot[], gap = 40): string[] {
  const at = new Map(dots.map((d, i) => [`${d[0]},${d[1]}`, i])), beside = (i: number, s: number) => at.get(`${dots[i][0] + SIDES[s][0]},${dots[i][1] + SIDES[s][1]}`)
  const seen = new Set<string>(), out: string[] = [], h = gap / 2, n = (v: number) => Math.round(v * 10) / 10
  // One quarter-turn round a dot: from the middle of one side to the middle of the next, clockwise or not.
  for (let i = 0; i < dots.length; i++) for (let s = 0; s < 4; s++) for (const spin of [1, -1]) {
    if (seen.has(`${i}|${s}|${spin}`)) continue
    let d = '', dot = i, side = s, turn = spin
    while (!seen.has(`${dot}|${side}|${turn}`)) {
      const next = (side + turn + 4) % 4
      // The same quarter walked the other way is the same line.
      seen.add(`${dot}|${side}|${turn}`); seen.add(`${dot}|${next}|${-turn}`)
      const [cx, cy] = [dots[dot][0] * gap, dots[dot][1] * gap], [ax, ay] = SIDES[side], [bx, by] = SIDES[next]
      // Through a crossing the line runs slantwise; at an open side it runs along the edge.
      const slant = [bx - ax, by - ay], k = 0.42
      const go = beside(dot, side) === undefined ? [bx, by] : [slant[0] * 0.72, slant[1] * 0.72], come = beside(dot, next) === undefined ? [-ax, -ay] : [slant[0] * 0.72, slant[1] * 0.72]
      const r = (o: number | undefined) => (o === undefined ? 0.94 : 1), ra = r(beside(dot, side)), rb = r(beside(dot, next))
      const p = (x: number, y: number) => `${n(cx + x * h)} ${n(cy + y * h)}`
      if (!d) d = `M${p(ax * ra, ay * ra)}`
      d += `C${p(ax * ra + go[0] * k * 1.25, ay * ra + go[1] * k * 1.25)} ${p(bx * rb - come[0] * k * 1.25, by * rb - come[1] * k * 1.25)} ${p(bx * rb, by * rb)}`
      const over = beside(dot, next)
      if (over === undefined) side = next
      else { dot = over; side = (next + 2) % 4; turn = -turn }
    }
    if (d) out.push(d + 'Z')
  }
  return out
}
