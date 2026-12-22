import type { PenKind } from './types'

/**
 * Turns the raw trail of a pen into handwriting.
 *
 * A pad reports where the pen is, not what the hand meant: positions are
 * rounded to whole pixels, shake a little, and stumble as the tip lands. Here
 * the trail is resampled evenly, its corners are found and kept sharp, and the
 * rest is smoothed with no lag. Then the line is given a width from pressure,
 * speed and direction, the way ink leaves a real nib.
 */
export interface Sample { x: number; y: number; p: number; t: number }

/** Distance between points while working, in pixels. */
const STEP = 1
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/* ---------- smoothing ---------- */

/**
 * Whittaker's smoother: the curve that stays closest to the points while its
 * third differences stay small. It looks both ways along the line, so it adds
 * no delay and doesn't shrink loops, and `ease` lets it bend freely at corners.
 * Solved as a banded system, so the time grows only with length.
 */
export function smooth(series: Float64Array[], hold: Float64Array, ease: Float64Array, wave: number, ends = 0): Float64Array[] {
  const n = hold.length
  if (n < 5 || wave <= 0) return series.map(s => s.slice())
  const lambda = Math.pow(wave / (2 * Math.PI * STEP), 6), c = [-1, 3, -3, 1]
  const a = [0, 1, 2, 3].map(() => new Float64Array(n))
  a[0].set(hold)
  for (let j = 0; j + 3 < n; j++) {
    const l = lambda * ease[j]
    for (let p = 0; p < 4; p++) for (let q = p; q < 4; q++) a[q - p][j + p] += l * c[p] * c[q]
  }
  // With nothing beyond them to lean on, the ends would curl after every wobble. A little stiffness there keeps them straight.
  if (ends) {
    const mu = ends * Math.pow(wave / (2 * Math.PI * STEP), 4), e = [1, -2, 1], far = Math.max(4, wave)
    for (let j = 0; j + 2 < n; j++) {
      const near = Math.min(j, n - 3 - j)
      if (near > far) continue
      const l = mu * (1 - near / far) * Math.min(ease[j], ease[Math.max(0, j - 1)])
      for (let p = 0; p < 3; p++) for (let q = p; q < 3; q++) a[q - p][j + p] += l * e[p] * e[q]
    }
  }
  // LDL' factorisation of the band, then forward and back substitution.
  const d = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n), l3 = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const u1 = i > 0 ? l1[i - 1] : 0, u2 = i > 1 ? l2[i - 2] : 0, u3 = i > 2 ? l3[i - 3] : 0
    const d1 = i > 0 ? d[i - 1] : 0, d2 = i > 1 ? d[i - 2] : 0, d3 = i > 2 ? d[i - 3] : 0
    d[i] = a[0][i] - u1 * u1 * d1 - u2 * u2 * d2 - u3 * u3 * d3
    const v2 = i > 0 ? l2[i - 1] : 0, w2 = i > 1 ? l3[i - 2] : 0, v3 = i > 0 ? l3[i - 1] : 0
    l1[i] = (a[1][i] - u1 * v2 * d1 - u2 * w2 * d2) / d[i]
    l2[i] = (a[2][i] - u1 * v3 * d1) / d[i]
    l3[i] = a[3][i] / d[i]
  }
  return series.map(y => {
    const z = new Float64Array(n)
    for (let i = 0; i < n; i++) z[i] = hold[i] * y[i] - (i > 0 ? l1[i - 1] * z[i - 1] : 0) - (i > 1 ? l2[i - 2] * z[i - 2] : 0) - (i > 2 ? l3[i - 3] * z[i - 3] : 0)
    for (let i = 0; i < n; i++) z[i] /= d[i]
    for (let i = n - 1; i >= 0; i--) z[i] -= (i + 1 < n ? l1[i] * z[i + 1] : 0) + (i + 2 < n ? l2[i] * z[i + 2] : 0) + (i + 3 < n ? l3[i] * z[i + 3] : 0)
    return z
  })
}

/* ---------- the trail ---------- */

interface Trail { x: Float64Array; y: Float64Array; p: Float64Array; v: Float64Array; /** How far apart the pad's own points were here. */ gap: Float64Array }

/** The same path with a point every pixel, and how fast the pen was going there. */
function even(raw: Sample[]): Trail {
  const far = [0]
  for (let i = 1; i < raw.length; i++) far.push(far[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y))
  const total = far[far.length - 1], n = Math.max(2, Math.round(total / STEP) + 1), gap = total / (n - 1)
  const x = new Float64Array(n), y = new Float64Array(n), p = new Float64Array(n), t = new Float64Array(n), v = new Float64Array(n), wide = new Float64Array(n)
  for (let i = 0, k = 0; i < n; i++) {
    const at = Math.min(total, i * gap)
    while (k < raw.length - 2 && far[k + 1] < at) k++
    const a = raw[k], b = raw[k + 1], f = far[k + 1] > far[k] ? (at - far[k]) / (far[k + 1] - far[k]) : 0
    x[i] = a.x + (b.x - a.x) * f; y[i] = a.y + (b.y - a.y) * f; p[i] = a.p + (b.p - a.p) * f; t[i] = a.t + (b.t - a.t) * f
    wide[i] = far[k + 1] - far[k]
  }
  // Pads send points in bursts, so speed is only meaningful over a little distance.
  const reach = 9
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - reach), b = Math.min(n - 1, i + reach); v[i] = ((b - a) * gap) / Math.max(3, t[b] - t[a]) }
  return { x, y, p, v, gap: wide }
}

/** Direction of the straight line that best fits these points, and a point on it. */
function fit(x: Float64Array, y: Float64Array, from: number, to: number) {
  let mx = 0, my = 0
  const n = to - from + 1
  for (let i = from; i <= to; i++) { mx += x[i]; my += y[i] }
  mx /= n; my /= n
  let xx = 0, xy = 0, yy = 0
  for (let i = from; i <= to; i++) { const a = x[i] - mx, b = y[i] - my; xx += a * a; xy += a * b; yy += b * b }
  const t = 0.5 * Math.atan2(2 * xy, xx - yy)
  let ux = Math.cos(t), uy = Math.sin(t)
  if (ux * (x[to] - x[from]) + uy * (y[to] - y[from]) < 0) { ux = -ux; uy = -uy }
  return { mx, my, ux, uy }
}

/**
 * Where the pen changed direction on purpose. At a true corner both sides are
 * straight and meet at the line itself; round a small loop they'd meet well
 * outside it, so loops are left to be smoothed. A fast pen's points can
 * straddle the tip of a corner, so where it should have been is worked out too.
 */
interface Corner { i: number; x: number; y: number }
function corners({ x, y, gap }: Trail): Corner[] {
  const n = x.length, arm = 7, found: (Corner & { turn: number })[] = []
  // Too near an end there isn't enough line to tell a corner from a wobble.
  for (let i = 5; i < n - 5; i++) {
    const a = fit(x, y, Math.max(0, i - arm), i - 1), b = fit(x, y, i + 1, Math.min(n - 1, i + arm))
    const dot = a.ux * b.ux + a.uy * b.uy, cross = a.ux * b.uy - a.uy * b.ux, turn = Math.abs(Math.atan2(cross, dot))
    if (turn < 0.95) continue
    let miss: number, px = x[i], py = y[i]
    if (Math.abs(cross) < 0.25) miss = Math.abs((b.mx - a.mx) * -a.uy + (b.my - a.my) * a.ux) * 0.5 // doubled back along itself
    else {
      const k = ((b.mx - a.mx) * b.uy - (b.my - a.my) * b.ux) / cross
      px = a.mx + a.ux * k; py = a.my + a.uy * k
      miss = Math.hypot(px - x[i], py - y[i])
    }
    // How far off they'd meet if the same turn were spread round an even curve.
    const half = Math.min(turn / 2, 1.3), round = (8 / turn) * (1 / Math.cos(half) - 1) - 0.26 * turn
    let far = 0
    for (let j = Math.max(0, i - 4); j <= Math.min(n - 1, i + 4); j++) far = Math.max(far, gap[j])
    const sparse = turn > 1.5 && far > 2.6, near = Math.min(0.8 * round, 0.45 * round + (sparse ? 0.3 * Math.min(5, far) : 0))
    if (miss < near) found.push({ i, x: sparse ? px : x[i], y: sparse ? py : y[i], turn: turn - miss * 0.4 })
  }
  // Neighbours all notice the same corner; keep the sharpest of each cluster.
  found.sort((a, b) => b.turn - a.turn)
  const keep: Corner[] = []
  for (const f of found) if (keep.every(k => Math.abs(k.i - f.i) > 4)) keep.push(f)
  return keep.sort((a, b) => a.i - b.i)
}

/** The tick a pad draws as the tip lands or lifts, before the real stroke gets going. */
function unhook(raw: Sample[]): Sample[] {
  const trim = (s: Sample[]): Sample[] => {
    let far = 0, i = 1
    for (; i < s.length && far < 1.5; i++) far += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y)
    let j = i, on = 0
    for (; j < s.length && on < 7; j++) on += Math.hypot(s[j].x - s[j - 1].x, s[j].y - s[j - 1].y)
    if (on < 7) return s
    const ax = s[i - 1].x - s[0].x, ay = s[i - 1].y - s[0].y, bx = s[j - 1].x - s[i - 1].x, by = s[j - 1].y - s[i - 1].y
    const cos = (ax * bx + ay * by) / ((Math.hypot(ax, ay) || 1) * (Math.hypot(bx, by) || 1))
    return cos < -0.2 && far < 3 ? s.slice(i - 1) : s
  }
  return trim(trim(raw).slice().reverse()).reverse()
}

/* ---------- width ---------- */

interface Nib {
  /** How much pressure, speed and direction each change the width. */
  press: number; speed: number; lean: number
  /** Tapering as the pen lands, and as it is flicked away. */
  land: number; flick: number
}
const NIB: Record<Exclude<PenKind, 'marker' | 'nib'>, Nib> = {
  fountain: { press: 1.05, speed: 0.4, lean: 0.42, land: 0.5, flick: 1 },
  ball: { press: 0.26, speed: 0.12, lean: 0, land: 0.12, flick: 0.35 },
  pencil: { press: 0.55, speed: 0.16, lean: 0.06, land: 0.1, flick: 0.6 },
  brush: { press: 1.35, speed: 0.5, lean: 0.12, land: 0.75, flick: 1.7 },
  chalk: { press: 0.24, speed: 0.1, lean: 0, land: 0, flick: 0 },
}
/** Broad-edged nibs are held at about this angle, which makes downstrokes firm and upstrokes fine. */
const HELD = (-40 * Math.PI) / 180

export interface Style { pen: PenKind; size: number; smooth: number; sim: boolean; /** This hand's usual speed, in pixels a millisecond. */ pace: number }

/**
 * The finished stroke as x, y, weight triples, where a weight of 0.5 is the
 * pen's own size. `live` leaves the end untapered while the pen is still down.
 */
export function shape(raw: Sample[], s: Style, live = false): number[] {
  if (raw.length < 2) return raw.length ? [raw[0].x, raw[0].y, 0.56] : []
  // A tap, or a tap that trembled, is a dot: over an i, at the end of a sentence.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const r of raw) { x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x); y0 = Math.min(y0, r.y); y1 = Math.max(y1, r.y) }
  const reach = Math.hypot(x1 - x0, y1 - y0)
  if (reach < s.size * 0.75 + 0.6) return [Math.round((x0 + x1) * 50) / 100, Math.round((y0 + y1) * 50) / 100, 0.56]
  const trail = even(live ? raw : unhook(raw)), n = trail.x.length
  const bends = corners(trail), hold = new Float64Array(n).fill(1), ease = new Float64Array(n).fill(1)
  // Ends stay where they were put, or crossbars and dots would drift.
  hold[0] = hold[n - 1] = 3
  for (const b of bends) {
    for (let j = Math.max(0, b.i - 2); j < b.i; j++) ease[j] = 1e-4
    if (Math.hypot(b.x - trail.x[b.i], b.y - trail.y[b.i]) > 0.75) for (const j of [b.i - 2, b.i - 1, b.i + 1, b.i + 2]) hold[j] = 0.05
    hold[b.i] = 6; trail.x[b.i] = b.x; trail.y[b.i] = b.y
  }
  const wave = Math.min(3 + 17 * Math.pow(s.smooth, 1.2), 2 + reach * 0.6)
  const [x, y] = smooth([trail.x, trail.y], hold, ease, wave, 1)
  const flat = new Float64Array(n).fill(1), [p, v] = smooth([trail.p, trail.v], flat, flat, 26)

  const w = new Float64Array(n)
  if (s.pen === 'marker') w.fill(0.5)
  else if (s.pen === 'nib') for (let i = 0; i < n; i++) w[i] = s.sim ? 0.5 : clamp(p[i], 0.05, 1)
  else {
    const f = NIB[s.pen]
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), q = Math.max(0, v[i]) / s.pace, run = q / (q + 1)
      const across = f.lean ? Math.abs(Math.sin(Math.atan2(y[b] - y[a], x[b] - x[a]) - HELD)) : 0.55
      const fast = s.sim ? f.speed * 1.75 : f.speed
      w[i] = 0.5 * (s.sim ? 1 : 1 + f.press * (clamp(p[i], 0, 1) - 0.5)) * (1 + fast * (0.5 - run)) * (1 + f.lean * (across - 0.62))
    }
    w.set(smooth([w], flat, flat, 12)[0])
    // A pen lands quickly, so the start narrows only briefly. It may leave slowly, or be flicked off the page.
    const ramp = (t: number) => t * t * (3 - 2 * t), land = Math.min(n * 0.28, s.size * 3.4 * f.land + 0.01)
    for (let i = 0; i < land; i++) w[i] *= 0.56 + 0.44 * ramp((i + 1) / (land + 1))
    if (!live) {
      const out = clamp(v[n - 1] / s.pace - 0.55, 0, 1.6), tail = Math.min(n * (0.28 + 0.2 * Math.min(1, out)), s.size * f.flick * (1.7 + 2.6 * out)), tip = clamp(0.66 - 0.5 * out * Math.min(1, f.flick), 0.14, 1)
      for (let i = 0; i < tail; i++) w[n - 1 - i] *= tip + (1 - tip) * ramp((i + 1) / (tail + 1))
    }
  }
  return thin(x, y, w, new Set(bends.map(b => b.i)))
}

/** Keep only the points the curve needs. Drawing fills in the rest. */
function thin(x: Float64Array, y: Float64Array, w: Float64Array, bends: Set<number>): number[] {
  const n = x.length, out: number[] = []
  const put = (i: number) => out.push(Math.round(x[i] * 100) / 100, Math.round(y[i] * 100) / 100, Math.round(clamp(w[i], 0.02, 1) * 1000) / 1000)
  put(0)
  let last = 0, turn = 0
  for (let i = 1; i < n - 1; i++) {
    const a = Math.atan2(y[i] - y[i - 1], x[i] - x[i - 1]), b = Math.atan2(y[i + 1] - y[i], x[i + 1] - x[i])
    turn += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))
    if (bends.has(i) || turn > 0.24 || i - last >= 7 || Math.abs(w[i] - w[last]) > 0.035) { put(i); last = i; turn = 0 }
  }
  if (n > 1) put(n - 1)
  return out
}

/* ---------- drawing ---------- */

/** The curve through stored points, filled in finely enough to look round. */
export function trace(pts: number[], gap = 1.7): number[] {
  const n = pts.length / 3
  if (n < 3) return pts.slice()
  const out: number[] = [], P = (i: number, c: number) => pts[clamp(i, 0, n - 1) * 3 + c]
  // Sharp turns are corners; the curve must not swing wide round them.
  const sharp = (i: number) => {
    if (i <= 0 || i >= n - 1) return true
    const ax = P(i, 0) - P(i - 1, 0), ay = P(i, 1) - P(i - 1, 1), bx = P(i + 1, 0) - P(i, 0), by = P(i + 1, 1) - P(i, 1)
    return ax * bx + ay * by < 0.62 * Math.hypot(ax, ay) * Math.hypot(bx, by)
  }
  for (let i = 0; i < n - 1; i++) {
    const x1 = P(i, 0), y1 = P(i, 1), x2 = P(i + 1, 0), y2 = P(i + 1, 1), len = Math.hypot(x2 - x1, y2 - y1), k = Math.max(1, Math.ceil(len / gap))
    // Tangents weighted by distance, so uneven spacing can't cause overshoot.
    const tan = (j: number, far: number) => {
      if (sharp(j)) return null
      const da = Math.hypot(P(j, 0) - P(j - 1, 0), P(j, 1) - P(j - 1, 1)) || 1, db = Math.hypot(P(j + 1, 0) - P(j, 0), P(j + 1, 1) - P(j, 1)) || 1
      return [0, 1].map(c => (((P(j, c) - P(j - 1, c)) / da) * db + ((P(j + 1, c) - P(j, c)) / db) * da) / (da + db) * far)
    }
    const line = [x2 - x1, y2 - y1], t1 = tan(i, len), t2 = tan(i + 1, len)
    // Beside a corner, lean so the curve leaves it in the direction it is heading.
    const m1 = t1 ?? (t2 ? [1.5 * line[0] - 0.5 * t2[0], 1.5 * line[1] - 0.5 * t2[1]] : line), m2 = t2 ?? (t1 ? [1.5 * line[0] - 0.5 * t1[0], 1.5 * line[1] - 0.5 * t1[1]] : line)
    for (let j = 0; j < k; j++) {
      const t = j / k, tt = t * t, ttt = tt * t, a = 2 * ttt - 3 * tt + 1, b = ttt - 2 * tt + t, c = -2 * ttt + 3 * tt, d = ttt - tt
      out.push(a * x1 + b * m1[0] + c * x2 + d * m2[0], a * y1 + b * m1[1] + c * y2 + d * m2[1], P(i, 2) + (P(i + 1, 2) - P(i, 2)) * t)
    }
  }
  out.push(P(n - 1, 0), P(n - 1, 1), P(n - 1, 2))
  return out
}

export interface Pencil { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; quadraticCurveTo(cx: number, cy: number, x: number, y: number): void; closePath(): void }

/** The edge of the ink, as one closed curve. */
export function outline(pts: number[], size: number, to: Pencil, flatEnds = false) {
  const p = trace(pts), n = p.length / 3
  if (!n) return
  if (n === 1) {
    const r = size * p[2]
    for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI * 2, x = p[0] + Math.cos(a) * r, y = p[1] + Math.sin(a) * r; if (i) to.lineTo(x, y); else to.moveTo(x, y) }
    return to.closePath()
  }
  const left: number[] = [], right: number[] = []
  const dir = (i: number) => { const x = p[i * 3 + 3] - p[i * 3], y = p[i * 3 + 4] - p[i * 3 + 1], l = Math.hypot(x, y) || 1; return [x / l, y / l, l] as const }
  let [ux, uy, ul] = dir(0)
  const arc = (side: number[], x: number, y: number, r: number, from: number, turn: number) => {
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.42))
    for (let k = 0; k <= steps; k++) { const a = from + (turn * k) / steps; side.push(x + Math.cos(a) * r, y + Math.sin(a) * r) }
  }
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], r = size * p[i * 3 + 2]
    const [vx, vy, vl] = i < n - 1 ? dir(i) : [ux, uy, ul] as const
    const turn = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    if (Math.abs(turn) > 0.6) {
      // Round the outside. The inside needs no point: its two sides simply cross.
      arc(turn > 0 ? right : left, x, y, r, Math.atan2(uy, ux) + (turn > 0 ? -Math.PI / 2 : Math.PI / 2), turn)
    } else {
      let tx = ux + vx, ty = uy + vy
      const l = Math.hypot(tx, ty) || 1
      tx /= l; ty /= l
      // Where the line curls tighter than its own width, the inner edge would fold back and leave a hole, so it is skipped.
      const tight = Math.abs(turn) * r > 0.92 * 0.5 * (ul + vl)
      if (!(tight && turn > 0)) left.push(x - ty * r, y + tx * r)
      if (!(tight && turn < 0)) right.push(x + ty * r, y - tx * r)
    }
    ;[ux, uy, ul] = [vx, vy, vl]
  }
  const edge: number[] = left
  if (!flatEnds) { const [x, y, w] = p.slice(-3); arc(edge, x, y, size * w, Math.atan2(uy, ux) + Math.PI / 2, -Math.PI) }
  for (let i = right.length - 2; i >= 0; i -= 2) edge.push(right[i], right[i + 1])
  if (!flatEnds) { const [vx, vy] = dir(0); arc(edge, p[0], p[1], size * p[2], Math.atan2(vy, vx) - Math.PI / 2, -Math.PI) }
  const m = edge.length / 2, mid = (i: number, c: number) => (edge[(i % m) * 2 + c] + edge[((i + 1) % m) * 2 + c]) / 2
  to.moveTo(mid(m - 1, 0), mid(m - 1, 1))
  for (let i = 0; i < m; i++) to.quadraticCurveTo(edge[i * 2], edge[i * 2 + 1], mid(i, 0), mid(i, 1))
  to.closePath()
}
