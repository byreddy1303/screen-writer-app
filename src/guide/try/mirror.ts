/**
 * A muggu whose lines wind round a field of dots. With nothing changed, the
 * number of separate lines is the largest number that divides both rows and
 * columns. Each meeting point between two dots can also be parted or joined,
 * and one such change turns two lines into one, or one into two.
 */
export type State = 0 | 1 | 2 // crossing, parted, joined
/** A quarter of the way round one dot: arc 0 runs from its top to its right, then on clockwise. `back` says that it is drawn the other way. */
export interface Arc { cell: number; arc: number; back: boolean }
/** The closed lines round nx by ny dots. `across` says what happens between a dot and the one to its right, `down` between it and the one below. */
export function trace(nx: number, ny: number, across: State[], down: State[]): Arc[][] {
  const seen = new Set<number>(), out: Arc[][] = [], STEP = [-nx, 1, nx, -1]
  const at = (cell: number, side: number): State => { const i = cell % nx, j = Math.floor(cell / nx); return side === 1 ? (i < nx - 1 ? across[cell] : 1) : side === 3 ? (i ? across[cell - 1] : 1) : side === 2 ? (j < ny - 1 ? down[cell] : 1) : j ? down[cell - nx] : 1 }
  const as = (cell: number, from: number, to: number): Arc => (to === (from + 1) % 4 ? { cell, arc: from, back: false } : { cell, arc: to, back: true })
  for (let c = 0; c < nx * ny; c++) for (let a = 0; a < 4; a++) {
    if (seen.has(c * 4 + a)) continue
    const line: Arc[] = []; let cell = c, from = a, to = (a + 1) % 4
    for (;;) {
      const q = as(cell, from, to), k = q.cell * 4 + q.arc; if (seen.has(k)) break
      seen.add(k); line.push(q); const s = at(cell, to), over = (from + 2) % 4
      if (s === 1) [from, to] = [to, over]
      else { cell += STEP[to]; [from, to] = [(to + 2) % 4, s === 0 ? over : from] }
    }
    out.push(line)
  }
  return out
}
