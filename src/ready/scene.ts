// What ready-made drawings are made of: a few plain parts that become a picture in a note, or ink on the rough sheet.
import { sameLaw } from './work/law'

export type XY = [number, number]
/** What a colour is for. What it looks like depends on the paper. `hue` picks things out from one another, `wash` is its pale inside. */
export type Tone = 'ink' | 'rule' | 'faint' | 'hair' | 'tint' | 'key' | 'answer' | 'mine' | 'wrong' | 'good' | 'bad' | 'paper' | `hue${number}` | `wash${number}`

const HUES = ['#b0135a', '#1f6fd1', '#0f8a5f', '#d9730d', '#7a4cc2', '#0d8a9e', '#a07a00', '#c2253b'], PALE = ['#ff8cc0', '#86b8ff', '#5fd6a4', '#ffb36b', '#c3a2ff', '#66d5e6', '#e6c65a', '#ff8f9b']
const DAY: Record<string, string> = { ink: '#1b2142', rule: '#56628a', faint: '#8390b0', hair: '#c3cbe0', tint: '#edf0f8', key: '#b0135a', answer: '#0b7a55', mine: '#1d2f8f', wrong: '#c2253b', good: '#d9f3e6', bad: '#fde2e4', paper: '#ffffff' }
const NIGHT: Record<string, string> = { ink: '#eceff8', rule: '#93a0c8', faint: '#7c88ab', hair: '#434d70', tint: '#2b3355', key: '#ff8cc0', answer: '#5fd6a4', mine: '#a9c0ff', wrong: '#ff8f9b', good: '#1c4a3b', bad: '#55262f', paper: '#1a2038' }
export function colourOf(t: Tone, night: boolean): string {
  const n = t.match(/^(hue|wash)(\d+)$/)
  if (!n) return (night ? NIGHT : DAY)[t]
  const c = (night ? PALE : HUES)[+n[2] % HUES.length]
  return n[1] === 'hue' ? c : `${c}${night ? '33' : '1f'}`
}

/** `ans`: part of the answer, so it waits until that is asked for. */
interface Any { ans?: boolean }
export interface Path extends Any { t: 'path'; p: XY[]; w: number; c: Tone; shut?: boolean; fill?: Tone; dash?: boolean; head?: 'end' | 'both' }
export interface Rect extends Any { t: 'rect'; x: number; y: number; w: number; h: number; r: number; lw: number; c: Tone; fill?: Tone; dash?: boolean }
export interface Oval extends Any { t: 'oval'; x: number; y: number; rx: number; ry: number; lw: number; c: Tone; fill?: Tone; dash?: boolean }
export interface Word extends Any { t: 'word'; s: string; x: number; y: number; size: number; c: Tone; at: 'start' | 'middle' | 'end'; bold?: boolean; turn?: number; /** Paper behind it, where lines run past. */ halo?: boolean }
/** Lines of a table, all in one. */
export interface Grid extends Any { t: 'grid'; x: number; y: number; cols: number[]; rows: number[]; lw: number }
/** A place to fill in: by typing, or with the pen on top. */
export interface Slot extends Any {
  t: 'slot'; id: string; x: number; y: number; w: number; h: number; round?: boolean; size: number
  /** Stands there from the start. */
  given?: string
  /** What belongs there. */
  answer?: string
  /** That is a formula, so it may be written in other ways. */
  law?: boolean
  /** What is right as well. */
  or?: string[]
  /** Pressing goes from one of these to the next. */
  cycle?: string[]
  at?: 'start' | 'end'; bold?: boolean
  /** It can be dragged about under this name, as a node of a graph. `own` is where it stands as its own drawing counts, before that is laid beside others. */
  move?: string; own?: XY
  c?: Tone
  /** With a line to write on. */
  line?: boolean
}
export type Part = Path | Rect | Oval | Word | Grid | Slot

/** Something said under a drawing. An answer has its label there from the start, and room to fill it in. */
export interface Say { k: string; v: string; ans?: boolean; id?: string; /** It is a formula. */ law?: boolean }
export interface Scene { parts: Part[]; says: Say[]; /** Why what was typed can't be used, in plain words. */ wrong?: string }

/** Thrown when what was typed can't be used. The message is shown as it is. */
export class Oops extends Error {}

/* ---------- how wide words are ---------- */

// Digits are all as wide as each other, as they are drawn that way.
const THIN = '45?SM`V1::BL2D2EPPPPPPPPPP33MMMGhRRLSNLSV6DQK`VTQTRMNURfQPM<E<EH:KOFOLAMN45K4fNMOOAGCNK`KKH>6>O', FULL = '37BSNbY3<<CL4B4GRRRRRRRRRR55MMMHiUTMUOMUW8ESLcWVRVTNPWThSRN<G<GG=MPGPMBNP67N6hPOPPBHCPMbMMI?7?P'
const OTHERS: Record<string, number> = { '′': 0.18, '→': 1, '⇒': 1, '␣': 0.6, '≡': 0.6, '∞': 0.71, '·': 0.19, '×': 0.48, '⊕': 1, '∪': 0.73, '∩': 0.73, '⋈': 1, '⟕': 0.76, '⟖': 0.76, '⟗': 0.96, '−': 0.44, '½': 0.73, '∧': 0.73, '∨': 0.73, ε: 0.42, '…': 0.6, '–': 0.5 }
const RAISED = /([_^])\{([^}]*)\}/g
/** How wide some words will be. Reckoned, not measured, so that a drawing comes out the same everywhere and needs no page to be laid out. */
export function wide(s: string, size: number, bold = false): number {
  let w = 0
  const t = bold ? FULL : THIN, add = (x: string, k: number) => { for (const c of x) { const n = c.charCodeAt(0); w += k * (n >= 32 && n < 127 ? ((t.charCodeAt(n - 32) - 34) * 12) / 1000 : OTHERS[c] ?? (/[₀-ₜ⁰-ⁿ²³¹]/.test(c) ? 0.35 : 0.58)) } }
  add(s.replace(RAISED, (_, _k, x: string) => { add(x, 0.7); return '' }), 1)
  return w * size
}
/** The same words with small letters that every typeface has, for where there is no way to raise or lower them. What has none stands on the line, as it would be typed. */
const SUBS = '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ', SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ', LOW = '0123456789+-=()aehijklmnoprstuvx', HIGH = '0123456789+-=()abcdefghijklmnoprstuvwxyz'
export const plainly = (s: string) => s.replace(RAISED, (_, k: string, x: string) => { const [to, from] = k === '_' ? [SUBS, LOW] : [SUPS, HIGH], y = x.replace(/[−–]/g, '-'); return k === '^' && [...y].some(c => !from.includes(c)) ? `^(${x})` : [...y].map(c => [...to][from.indexOf(c)] ?? c).join('') })
export const sub = (s: string, n: string | number) => `${s}_{${n}}`
export const sup = (s: string, n: string | number) => `${s}^{${n}}`

/* ---------- drawing ---------- */

/** What goes into one cell of a table. A bare string stands there from the start. */
export type Cell = string | null | { given?: string; answer?: string; cycle?: string[]; law?: boolean; or?: string[]; fill?: Tone; bold?: boolean; c?: Tone; id?: string; at?: 'start'; ans?: boolean }
export const A = (v: string | number, more: Partial<Exclude<Cell, string | null>> = {}): Cell => ({ answer: String(v), ...more })
export interface TableOf {
  x?: number; y?: number; id?: string
  /** The row on top, and the first column. Both are tinted. */
  head?: Cell[]; side?: Cell[]; corner?: string
  cells: Cell[][]
  /** Widths of columns, or the least for all of them. They grow with what is in them. */
  w?: number | number[]; h?: number; size?: number; /** All columns as wide as the widest. */ even?: boolean
}
export interface Laid { x: number; y: number; w: number; h: number; /** Where columns and rows of the body begin, and one more for where the last ends. */ cx: number[]; cy: number[] }
type Look = { w?: number; c?: Tone; dash?: boolean; fill?: Tone; ans?: boolean; head?: 'end' | 'both'; shut?: boolean }
type Letters = { size?: number; c?: Tone; at?: 'start' | 'middle' | 'end'; bold?: boolean; turn?: number; halo?: boolean; ans?: boolean }

export class Draw {
  parts: Part[] = []
  says: Say[] = []
  path(p: XY[], o: Look = {}) { this.parts.push({ t: 'path', p, w: o.w ?? 1.5, c: o.c ?? 'rule', ...(o.shut && { shut: true }), ...(o.fill && { fill: o.fill }), ...(o.dash && { dash: true }), ...(o.head && { head: o.head }), ...(o.ans && { ans: true }) }); return this }
  line(a: XY, b: XY, o: Look = {}) { return this.path([a, b], o) }
  arrow(a: XY, b: XY, o: Look = {}) { return this.path([a, b], { head: 'end', ...o }) }
  /** Bowed out to one side by a share of its length. Its middle is given back, for a label. */
  curve(a: XY, b: XY, bend: number, o: Look = {}): XY {
    const p = bowed(a, b, bend)
    this.path(p, { head: 'end', ...o })
    return p[12]
  }
  rect(x: number, y: number, w: number, h: number, o: Look & { r?: number } = {}) { this.parts.push({ t: 'rect', x, y, w, h, r: o.r ?? 3, lw: o.w ?? 1.5, c: o.c ?? 'rule', ...(o.fill && { fill: o.fill }), ...(o.dash && { dash: true }), ...(o.ans && { ans: true }) }); return this }
  oval(x: number, y: number, rx: number, ry = rx, o: Look = {}) { this.parts.push({ t: 'oval', x, y, rx, ry, lw: o.w ?? 1.5, c: o.c ?? 'rule', ...(o.fill && { fill: o.fill }), ...(o.dash && { dash: true }), ...(o.ans && { ans: true }) }); return this }
  dot(x: number, y: number, o: Look & { r?: number } = {}) { return this.oval(x, y, o.r ?? 3, o.r ?? 3, { w: 0, fill: o.c ?? 'rule', ...o }) }
  word(s: string, x: number, y: number, o: Letters = {}) { if (s) this.parts.push({ t: 'word', s, x, y, size: o.size ?? 15, c: o.c ?? 'ink', at: o.at ?? 'middle', ...(o.bold && { bold: true }), ...(o.turn && { turn: o.turn }), ...(o.halo && { halo: true }), ...(o.ans && { ans: true }) }); return this }
  slot(id: string, x: number, y: number, w: number, h: number, o: Partial<Omit<Slot, 't' | 'id' | 'x' | 'y' | 'w' | 'h'>> = {}) { this.parts.push({ t: 'slot', id, x, y, w, h, size: 15, ...o }); return this }
  grid(x: number, y: number, cols: number[], rows: number[], o: { lw?: number; ans?: boolean } = {}) { this.parts.push({ t: 'grid', x, y, cols, rows, lw: o.lw ?? 1.5, ...(o.ans && { ans: true }) }); return this }
  say(k: string, v: string | number, ans = true, id?: string, law = false) { this.says.push({ k, v: String(v), ...(ans && { ans }), ...(id && { id }), ...(law && { law }) }); return this }
  /** Something said that there is no point in filling in. It comes with the answer. */
  tell(v: string) { this.says.push({ k: '', v, ans: true }); return this }

  /** Put another drawing into this one. `as` goes before the names of its places, where others here have the same. */
  add(d: Draw, dx = 0, dy = 0, ans = false, as = '') {
    const go = (p: XY): XY => [p[0] + dx, p[1] + dy]
    for (const q of d.parts) { const n = q.t === 'path' ? { ...q, p: q.p.map(go) } : { ...q, x: q.x + dx, y: q.y + dy }; if (ans) n.ans = true; if (as && n.t === 'slot') n.id = as + n.id; this.parts.push(n as Part) }
    this.says.push(...d.says)
    return this
  }
  /** How much room it takes up so far. */
  get box() { return boxOf(this.parts, true) }

  /** A table. Columns are as wide as what is in them, answers included, so nothing moves when those are shown. */
  table(o: TableOf): Laid {
    const { x = 0, y = 0, id = 'c', head, side, cells } = o, h = o.h ?? 32, size = o.size ?? 15, n = Math.max(head?.length ?? 0, ...cells.map(r => r.length)), pad = 18
    const need = (c: Cell | undefined, bold = false) => { const v = typeof c === 'string' ? c : c ? [c.given, c.answer, ...(c.cycle ?? [])].reduce<string>((a, b) => ((b ?? '').length > a.length ? b! : a), '') : ''; return v ? wide(v, bold ? size - 1 : size, bold) + pad : 0 }
    let w = Array.from({ length: n }, (_, i) => Math.ceil(Math.max(Array.isArray(o.w) ? o.w[i] ?? 40 : o.w ?? 40, need(head?.[i], true), ...cells.map(r => need(r[i])))))
    if (o.even) w = w.map(() => Math.max(...w))
    const first = side ? Math.ceil(Math.max(34, ...[o.corner ?? '', ...side].map(s => need(s, true)))) : 0, top = head ? h : 0, cols = side ? [first, ...w] : w, rows = head ? [h, ...cells.map(() => h)] : cells.map(() => h), W = cols.reduce((a, b) => a + b, 0), H = rows.reduce((a, b) => a + b, 0)
    if (head) this.parts.push({ t: 'rect', x, y, w: W, h, r: 3, lw: 0, c: 'hair', fill: 'tint' })
    if (side) this.parts.push({ t: 'rect', x, y: y + top, w: first, h: H - top, r: 0, lw: 0, c: 'hair', fill: 'tint' })
    const cx = [x + first], cy = [y + top]
    for (const c of w) cx.push(cx[cx.length - 1] + c)
    for (let r = 0; r < cells.length; r++) cy.push(cy[r] + h)
    const put = (c: Cell | undefined, key: string, X: number, Y: number, W2: number, headed: boolean) => {
      const v = typeof c === 'string' ? { given: c } : c ?? {}
      if (v.fill) this.parts.push({ t: 'rect', x: X + 0.75, y: Y + 0.75, w: W2 - 1.5, h: h - 1.5, r: 0, lw: 0, c: 'hair', fill: v.fill, ...(v.ans && { ans: true }) })
      if (headed && v.given !== undefined && v.answer === undefined) return this.word(v.given, X + W2 / 2, Y + h / 2, { size: size - 1, bold: true, c: v.c ?? 'ink' })
      this.slot(v.id ?? key, X, Y, W2, h, { size: headed ? size - 1 : size, ...(v.given !== undefined && { given: v.given }), ...(v.answer !== undefined && { answer: v.answer }), ...(v.law && { law: true }), ...(v.or && { or: v.or }), ...(v.cycle && { cycle: v.cycle }), ...(v.at && { at: v.at }), ...((v.bold || headed) && { bold: true }), ...(v.c && { c: v.c }) })
      return this
    }
    if (side && head && o.corner) this.word(o.corner, x + first / 2, y + h / 2, { size: size - 1, bold: true })
    head?.forEach((c, i) => put(c, `${id}h${i}`, cx[i], y, w[i], true))
    side?.forEach((c, r) => put(c, `${id}s${r}`, x, cy[r], first, true))
    cells.forEach((row, r) => { for (let i = 0; i < n; i++) put(row[i], `${id}${r}-${i}`, cx[i], cy[r], w[i], false) })
    this.grid(x, y, cols, rows)
    return { x, y, w: W, h: H, cx, cy }
  }

  done(): Scene { return { parts: this.parts, says: this.says } }
}
/** The points of a bow from one place to another. */
export function bowed(a: XY, b: XY, bend: number, n = 24): XY[] {
  const dx = b[0] - a[0], dy = b[1] - a[1], c: XY = [(a[0] + b[0]) / 2 + dy * bend * 2, (a[1] + b[1]) / 2 - dx * bend * 2]
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]] })
}

/* ---------- how much room it takes ---------- */

export interface Box { x: number; y: number; w: number; h: number }
export function boxOf(parts: Part[], show: boolean): Box {
  let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity
  const at = (a: number, b: number) => { x = Math.min(x, a); X = Math.max(X, a); y = Math.min(y, b); Y = Math.max(Y, b) }
  for (const p of parts) {
    if (p.ans && !show) continue
    if (p.t === 'path') for (const q of p.p) at(q[0], q[1])
    else if (p.t === 'oval') { at(p.x - p.rx, p.y - p.ry); at(p.x + p.rx, p.y + p.ry) }
    else if (p.t === 'word') { const w = wide(p.s, p.size, p.bold), l = p.at === 'middle' ? w / 2 : p.at === 'end' ? w : 0, r = w - l, u = p.size * 0.6; if (p.turn) { const t = (p.turn * Math.PI) / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t)), X = (w / 2) * c + u * s, Y = (w / 2) * s + u * c; at(p.x - X, p.y - Y); at(p.x + X, p.y + Y) } else { at(p.x - l, p.y - u); at(p.x + r, p.y + u) } }
    else if (p.t === 'grid') { at(p.x, p.y); at(p.x + p.cols.reduce((a, b) => a + b, 0), p.y + p.rows.reduce((a, b) => a + b, 0)) }
    else { at(p.x, p.y); at(p.x + p.w, p.y + p.h) }
  }
  return x > X ? { x: 0, y: 0, w: 0, h: 0 } : { x, y, w: X - x, h: Y - y }
}

/** Break words into lines no wider than this. */
export function lines(s: string, size: number, most: number, bold = false): string[] {
  const out: string[] = []
  for (const part of s.split('\n')) {
    let now = ''
    for (const w of part.split(' ')) { const next = now ? `${now} ${w}` : w; if (now && wide(next, size, bold) > most) { out.push(now); now = w } else now = next }
    out.push(now)
  }
  return out
}
const SAID = 14.5
/** The drawing with what is said about it underneath. */
export function whole(s: Scene, show: boolean): Part[] {
  if (!s.says.length) return s.parts
  // The room is the same with and without the answer, so that nothing jumps when it is shown.
  const b = boxOf(s.parts, true), out = [...s.parts], most = Math.max(b.w, 400), x = b.x
  let y = b.y + b.h + 24, at = x, any = false
  s.says.forEach((q, n) => {
    if (!q.k) {
      if (!show && q.ans) return
      if (at > x) { at = x; y += 27 }
      for (const l of lines(q.v, SAID, most * 0.97)) { out.push({ t: 'word', s: l, x, y, size: SAID, c: q.ans ? 'answer' : 'ink', at: 'start' }); y += 20 }
      y += 5; any = true; return
    }
    const lw = wide(`${q.k} `, SAID) + 6, vw = Math.max(64, wide(q.v, SAID, true) + 18), long = vw > most - lw
    if (at > x && at + lw + vw > x + most) { at = x; y += 27 }
    out.push({ t: 'word', s: q.k, x: at, y, size: SAID, c: 'ink', at: 'start' })
    if (!q.ans) out.push({ t: 'word', s: q.v, x: at + lw, y, size: SAID, c: 'ink', at: 'start', bold: true })
    else if (long) {
      // Too long for a gap to fill in, so there are only lines to write on until it is shown.
      for (const l of lines(q.v, SAID, (most - 14) * 0.95, true)) { y += 20; out.push({ t: 'path', p: [[x + 14, y + 9], [x + most, y + 9]], w: 1, c: 'hair' }); if (show) out.push({ t: 'word', s: l, x: x + 14, y, size: SAID, c: 'answer', at: 'start', bold: true }) }
      at = x; y += 27; any = true; return
    } else out.push({ t: 'slot', id: q.id ?? `say${n}`, x: at + lw - 4, y: y - 12, w: vw, h: 24, size: SAID, answer: q.v, bold: true, line: true, ...(q.law && { law: true }) })
    at += lw + vw + 22; any = true
  })
  return any ? out : s.parts
}

/* ---------- as a picture ---------- */

const flat = (s: string) => s.replace(RAISED, (_, k: string, x: string) => (k === '^' ? `^${x}` : x)).replace(new RegExp(`[${SUPS}]+`, 'g'), m => `^${[...m].map(c => HIGH[[...SUPS].indexOf(c)]).join('')}`).replace(new RegExp(`[${SUBS}]`, 'g'), c => LOW[[...SUBS].indexOf(c)])
const tidy = (s: string) => flat(s).trim().toLowerCase().replace(/[−–]/g, '-').replace(/′|’/g, "'").replace(/∞/g, 'inf').replace(/^infinity$/, 'inf').replace(/·|\*/g, '.').replace(/φ|∅|\{\}/g, '∅').replace(/\s*([,;:=<>+\-/{}()|→])\s*/g, '$1').replace(/^\{(.*)\}$/, '$1').replace(/\s+/g, ' ').replace(/(\d)\s*%$/, '$1%')
/** Whether what was typed belongs in this place. */
export const fits = (typed: string, s: Slot) => [s.answer ?? s.given ?? '', ...(s.or ?? [])].some(x => same(typed, x) || (!!s.law && !!sameLaw(typed, x)))
/** Whether what was typed says the same as the answer. Order doesn't matter within a set. */
export function same(a: string, b: string): boolean {
  const p = tidy(a), q = tidy(b), worth = (s: string) => { const m = s.match(/^(-?\d*\.?\d+)\^(-?\d+)$/) ?? s.match(/^(-?\d+)\/(\d+)$/); return m ? (s.includes('^') ? (+m[1]) ** +m[2] : +m[1] / +m[2]) : Number(s) }
  if (p === q || p.replace(/ /g, '') === q.replace(/ /g, '')) return true
  const n = worth(p), m = worth(q)
  if (p && q && !Number.isNaN(n) && !Number.isNaN(m)) return Math.abs(n - m) <= Math.max(0.005, Math.abs(m) * 0.0005)
  const set = (s: string) => s.split(/[, ]/).filter(Boolean).sort().join()
  return /[, ]/.test(q) && set(p) === set(q)
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const r1 = (n: number) => Math.round(n * 10) / 10
const FACE = '&quot;Anek Latin Variable&quot;, &quot;Anek Telugu Variable&quot;, &quot;Avenir Next&quot;, sans-serif'
export interface Showing { night?: boolean; /** With the answer. */ show?: boolean; /** What has been typed into it. */ mine?: Record<string, string>; /** Only a small picture of it: nothing to press. */ small?: boolean; /** What it lies on, where that is another colour than usual. */ paper?: string }

function lettersOf(s: string): string {
  let out = '', last = 0
  for (const m of s.matchAll(RAISED)) { out += esc(s.slice(last, m.index)); const up = m[1] === '^'; out += `<tspan dy="${up ? '-.38em' : '.22em'}" font-size="70%">${esc(m[2])}</tspan><tspan dy="${up ? '.266em' : '-.154em'}">\u200b</tspan>`; last = m.index! + m[0].length }
  return out + esc(s.slice(last))
}
function textAt(s: string, x: number, y: number, size: number, fill: string, o: { at?: string; bold?: boolean; turn?: number; halo?: string; strike?: boolean } = {}) {
  return `<text x="${r1(x)}" y="${r1(y + size * 0.33)}" font-size="${r1(size)}" fill="${fill}"${o.at && o.at !== 'start' ? ` text-anchor="${o.at}"` : ''}${o.bold ? ' font-weight="600"' : ''}${o.turn ? ` transform="rotate(${o.turn} ${r1(x)} ${r1(y)})"` : ''}${o.halo ? ` stroke="${o.halo}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"` : ''}${o.strike ? ' text-decoration="line-through"' : ''}>${lettersOf(s)}</text>`
}
/** The pointed end of an arrow. */
function headOf(p: XY[], w: number): XY[] {
  const b = p[p.length - 1], d = 7 + w * 1.5
  let i = p.length - 2
  while (i > 0 && Math.hypot(p[i][0] - b[0], p[i][1] - b[1]) < d * 0.8) i--
  const t = Math.atan2(b[1] - p[i][1], b[0] - p[i][0])
  return [[b[0] - d * Math.cos(t + 0.42), b[1] - d * Math.sin(t + 0.42)], b, [b[0] - d * Math.cos(t - 0.42), b[1] - d * Math.sin(t - 0.42)]]
}

export interface Picture { svg: string; w: number; h: number; box: Box; slots: Slot[] }
export function toSvg(s: Scene, o: Showing = {}): Picture {
  const { night = false, show = false, mine = {}, small = false } = o, all = small ? s.parts : whole(s, show), parts = all.filter(p => show || !p.ans), m = small ? 2 : 6, b = boxOf(all, true), other = small ? b : boxOf(whole(s, !show), true), left = Math.min(b.x, other.x), box = { x: left - m, y: b.y - m, w: Math.max(b.x + b.w, other.x + other.w) - left + 2 * m, h: b.h + 2 * m }, c = (t: Tone) => (t === 'paper' && o.paper) || colourOf(t, night), slots: Slot[] = []
  let out = ''
  const ink = (w: number, col: Tone, dash?: boolean, fill?: Tone) => `fill="${fill ? c(fill) : 'none'}"${w ? ` stroke="${c(col)}" stroke-width="${w}"${dash ? ` stroke-dasharray="${r1(w * 3.4)} ${r1(w * 2.8)}"` : ''}` : ''}`
  for (const p of parts) {
    // Marked, so that the answer can be uncovered bit by bit.
    if (p.ans && !small) out += '<g class="an">'
    if (p.t === 'path') {
      const q = p.p, tip = p.head ? headOf(q, p.w) : null, tail = p.head === 'both' ? headOf([...q].reverse(), p.w) : null, d = q.map(v => `${r1(v[0])} ${r1(v[1])}`).join('L')
      out += `<path d="M${d}${p.shut ? 'Z' : ''}" ${ink(p.w, p.c, p.dash, p.fill)} stroke-linejoin="round" stroke-linecap="round"/>`
      for (const e of [tip, tail]) if (e) out += `<path d="M${e.map(v => `${r1(v[0])} ${r1(v[1])}`).join('L')}Z" fill="${c(p.c)}"/>`
    } else if (p.t === 'rect') out += `<rect x="${r1(p.x)}" y="${r1(p.y)}" width="${r1(p.w)}" height="${r1(p.h)}"${p.r ? ` rx="${p.r}"` : ''} ${ink(p.lw, p.c, p.dash, p.fill)}/>`
    else if (p.t === 'oval') out += `<ellipse cx="${r1(p.x)}" cy="${r1(p.y)}" rx="${r1(p.rx)}" ry="${r1(p.ry)}" ${ink(p.lw, p.c, p.dash, p.fill)}/>`
    else if (p.t === 'word') out += textAt(p.s, p.x, p.y, p.size, c(p.c), { at: p.at, bold: p.bold, turn: p.turn, halo: p.halo ? c('paper') : undefined })
    else if (p.t === 'grid') {
      const W = p.cols.reduce((a, n) => a + n, 0), H = p.rows.reduce((a, n) => a + n, 0)
      let d = '', x = p.x, y = p.y
      for (const w of p.cols.slice(0, -1)) { x += w; d += `M${r1(x)} ${r1(p.y)}v${r1(H)}` }
      for (const h of p.rows.slice(0, -1)) { y += h; d += `M${r1(p.x)} ${r1(y)}h${r1(W)}` }
      out += `${d ? `<path d="${d}" ${ink(1, 'faint')} stroke-opacity=".8"/>` : ''}<rect x="${r1(p.x)}" y="${r1(p.y)}" width="${r1(W)}" height="${r1(H)}" rx="3" ${ink(p.lw, 'rule')}/>`
    } else {
      slots.push(p)
      const typed = mine[p.id]?.trim() ?? '', right = p.answer ?? p.given, judged = show && !!typed && right !== undefined, ok = judged && fits(typed, p), tx = p.at === 'start' ? p.x + 8 : p.at === 'end' ? p.x + p.w - 8 : p.x + p.w / 2, ty = p.y + p.h / 2, at = p.at === 'start' ? 'start' : p.at === 'end' ? 'end' : 'middle'
      const fitted = (t: string, size: number, room = p.w - (p.round ? 8 : 6)) => Math.min(size, Math.max(7, (size * room) / Math.max(1, wide(t, size, p.bold))))
      let g = ''
      if (p.line) g += `<path d="M${r1(p.x)} ${r1(p.y + p.h - 1)}h${r1(p.w)}" ${ink(1, 'faint', true)}/>`
      if (judged) g += p.round ? `<ellipse cx="${r1(p.x + p.w / 2)}" cy="${r1(ty)}" rx="${r1(p.w / 2 - 1)}" ry="${r1(p.h / 2 - 1)}" fill="${c(ok ? 'good' : 'bad')}"/>` : `<rect x="${r1(p.x + 1)}" y="${r1(p.y + 1)}" width="${r1(p.w - 2)}" height="${r1(p.h - 2)}" fill="${c(ok ? 'good' : 'bad')}"/>`
      if (!small) g += p.round ? `<ellipse class="hit" cx="${r1(p.x + p.w / 2)}" cy="${r1(ty)}" rx="${r1(p.w / 2)}" ry="${r1(p.h / 2)}" fill="transparent"/>` : `<rect class="hit" x="${r1(p.x)}" y="${r1(p.y)}" width="${r1(p.w)}" height="${r1(p.h)}" fill="transparent"/>`
      if (judged && !ok && right) {
        // What was typed is struck out, with what belongs there beside or beneath it.
        const k = fitted(typed, p.size * 0.82, p.h >= 28 ? undefined : p.w / 2 - 4), n = fitted(right, p.size * 0.82, p.h >= 28 ? undefined : p.w / 2 - 4), side = p.h < 28, mid = p.x + p.w / 2
        g += textAt(typed, side ? mid - p.w / 4 : mid, side ? ty : ty - p.h * 0.21, k, c('wrong'), { at: 'middle', strike: true }) + textAt(right, side ? mid + p.w / 4 : mid, side ? ty : ty + p.h * 0.23, n, c('answer'), { at: 'middle', bold: true })
      } else {
        // Something that stood there and was taken out leaves the place empty.
        const t = typed || (mine[p.id] === '' ? '' : p.given ?? (show ? p.answer ?? '' : ''))
        if (t) g += textAt(t, tx, ty, fitted(t, p.size), c(typed ? (judged ? 'answer' : 'mine') : p.c ?? (p.given !== undefined ? 'ink' : 'answer')), { at, bold: p.bold })
      }
      out += small ? g : `<g data-slot="${esc(p.id)}"${p.move ? ` data-move="${esc(p.move)}"` : ''}${p.cycle ? ' data-press=""' : ''}${show && p.answer ? ' data-ans=""' : ''}>${g}</g>`
    }
    if (p.ans && !small) out += '</g>'
  }
  const w = Math.ceil(box.w), h = Math.ceil(box.h)
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r1(box.x)} ${r1(box.y)} ${w} ${h}" width="${w}" height="${h}" class="drawn" font-family="${FACE}" style="font-variant-numeric:tabular-nums lining-nums">${out}</svg>`, w, h, box, slots }
}
/** Everything it says, for the search. */
export const wordsIn = (s: Scene, mine: Record<string, string> = {}) => [...s.parts.map(p => (p.t === 'word' && p.size > 12 ? plainly(p.s) : p.t === 'slot' ? mine[p.id] ?? p.given ?? '' : '')), ...s.says.map(q => q.k)].filter(x => x.length > 1).join(' ')
