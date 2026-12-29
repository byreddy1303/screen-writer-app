// Reading what is typed into a drawing's settings, however it is written.
import { Oops } from './scene'

export type Subject = 'blank' | 'maths' | 'logic' | 'coa' | 'ds' | 'algo' | 'toc' | 'cd' | 'os' | 'db' | 'cn' | 'ga' | 'da'
interface Base { k: string; label: string; /** Asked only while this holds. */ when?(v: V): boolean; /** What it is at first, where that depends on what else was chosen. */ first?(v: V): string | number | undefined }
export type Ask = Base & (
  | { t: 'num'; min: number; max: number; was: number }
  | { t: 'pick'; of: readonly (readonly [string, string])[]; was: string }
  | { t: 'text' | 'long'; was: string; /** How to write it, shown underneath. */ eg?: string }
  | { t: 'tick'; was: boolean })
export type Vals = Record<string, string | number | boolean>
export interface Kept { v?: Vals; /** Typed into its places. */ t?: Record<string, string>; /** Where its nodes were dragged to. */ at?: Record<string, [number, number]> }

/** What a drawing goes by: its settings, or what they were at first. */
export class V {
  readonly t: Record<string, string>; readonly at: Record<string, [number, number]>
  constructor(private asks: readonly Ask[], private kept: Kept = {}) { this.t = kept.t ?? {}; this.at = kept.at ?? {} }
  get(k: string) { const a = this.asks.find(x => x.k === k); return this.kept.v?.[k] ?? a?.first?.(this) ?? a?.was }
  n(k: string) { const a = this.asks.find(x => x.k === k), n = Number(this.get(k) ?? 0); return a?.t === 'num' ? Math.max(a.min, Math.min(a.max, Math.round(n) || 0)) : n }
  s(k: string) { return String(this.get(k) ?? '').trim() }
  b(k: string) { return !!this.get(k) }
}
export const num = (k: string, label: string, was: number, min: number, max: number, when?: Base['when']): Ask => ({ k, t: 'num', label, was, min, max, when })
export const pick = (k: string, label: string, was: string, of: readonly (readonly [string, string])[], when?: Base['when']): Ask => ({ k, t: 'pick', label, was, of, when })
export const text = (k: string, label: string, was: string, eg?: string, when?: Base['when']): Ask => ({ k, t: 'text', label, was, eg, when })
export const long = (k: string, label: string, was: string, eg?: string, when?: Base['when']): Ask => ({ k, t: 'long', label, was, eg, when })
export const tick = (k: string, label: string, was: boolean, when?: Base['when']): Ask => ({ k, t: 'tick', label, was, when })
/** The same, but it is something else at first while another choice is as told. */
export const at1st = (a: Ask, first: (v: V) => string | number | undefined): Ask => ({ ...a, first })

/* ---------- lists ---------- */

export const upTo = (n: number) => Array.from({ length: Math.max(0, n) }, (_, i) => i)
export const letters = (n: number, from = 'A') => upTo(n).map(i => String.fromCharCode(from.charCodeAt(0) + i))
export const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0)
/** Rows, one to a line or parted by semicolons. */
export const rowsOf = (s: string) => s.split(/[\n;]+/).map(x => x.trim()).filter(Boolean)
/** Names or values, parted by commas or spaces. */
export const wordsOf = (s: string) => s.split(/[\s,]+/).filter(Boolean)
/** Every number in it. Fractions such as 1/3 count as one. */
export function numsOf(s: string): number[] {
  return [...s.replace(/[−–]/g, '-').matchAll(/(?<![\w.])-?\d*\.?\d+(?:e[+-]?\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?/gi)].map(m => { const [a, b] = m[0].split('/').map(Number); return b ? a / b : a })
}
export function need(s: string, what: string, least = 1, most = 40): number[] {
  const n = numsOf(s)
  if (n.length < least) throw new Oops(`Type ${what}.`)
  if (n.length > most) throw new Oops(`That is more than fits. Up to ${most} will do.`)
  return n
}
/** Rounded for reading, with no zeros left hanging. */
export const neat = (n: number, d = 2) => { if (!Number.isFinite(n)) return n > 0 ? '∞' : n < 0 ? '-∞' : '–'; const r = Math.round(n * 10 ** d) / 10 ** d; return String(Object.is(r, -0) ? 0 : r) }
/** As a fraction where it is a simple one. */
export function frac(n: number, most = 400): string {
  if (Number.isInteger(n)) return String(n)
  for (let q = 2; q <= most; q++) { const p = Math.round(n * q); if (Math.abs(n - p / q) < 1e-9) return `${p}/${q}` }
  return neat(n, 4)
}
export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a))
/** A whole power of two, or null. */
export const log2 = (n: number) => { const k = Math.round(Math.log2(n)); return n > 0 && 2 ** k === n ? k : null }

const UNITS: Record<string, number> = { '': 1, k: 2 ** 10, m: 2 ** 20, g: 2 ** 30, t: 2 ** 40, p: 2 ** 50 }
/** A size such as 32 KB, 4 GB, 64 B, 1K words or 2^20, in whatever it is counted in. */
export function sizeOf(s: string, what: string): number {
  const m = s.replace(/,/g, '').match(/^\s*(?:(\d+)\s*\^\s*(\d+)|(\d*\.?\d+))\s*([kmgtp]?)i?(b|bytes?|bits?|w|words?)?\s*$/i)
  if (!m) throw new Oops(`Write ${what} as in 32 KB, 64 B or 2^20.`)
  const n = (m[1] ? (+m[1]) ** +m[2] : +m[3]) * UNITS[m[4].toLowerCase()]; if (!(n > 0 && n < 2 ** 70)) throw new Oops(`${what[0].toUpperCase()}${what.slice(1)} can’t be ${n > 0 ? 'that large' : '0'}.`)
  return n
}
/** The other way round: 32768 is 32 KB. */
export function sized(n: number, unit = 'B'): string {
  const U = [['T', 2 ** 40], ['G', 2 ** 30], ['M', 2 ** 20], ['K', 2 ** 10]] as const
  for (const [k, u] of U) if (n >= u && (n / u) % 0.125 === 0 && n / u < 1e5) return `${n / u} ${k}${unit}`
  const big = n >= 1e5 ? U.find(([, u]) => n >= u) : undefined
  return big ? `${neat(n / big[1], 3)} ${big[0]}${unit}` : `${neat(n)} ${unit}`.trim()
}
export const power = (n: number) => { const k = log2(n); return k === null ? neat(n) : `2^{${k}}` }

/* ---------- graphs ---------- */

export interface Edge { a: string; b: string; w?: number; s?: string; to: boolean }
/** Edges such as A-B 4, B→C 2 or “A B 7”, one after another. */
export function edgesOf(s: string, directed = false): { nodes: string[]; edges: Edge[] } {
  const nodes: string[] = [], edges: Edge[] = [], see = (n: string) => { if (!nodes.includes(n)) nodes.push(n); return n }
  for (const one of s.split(/[\n;,]+/).map(x => x.trim()).filter(Boolean)) {
    const m = one.match(/^([\w']+)\s*(?:(->|→|=>|>)|(<->|--|—|–|-|~)|\s)\s*([\w']+)(?:\s*[:( ]\s*(-?[\d.]+|∞|[^\s()]+)\s*\)?)?$/)
    if (!m) { if (/^[\w']+$/.test(one)) { see(one); continue } throw new Oops(`“${one}” isn’t an edge. Write A-B, or A-B 4 with its weight.`) }
    const w = m[5] === undefined ? undefined : Number(m[5])
    edges.push({ a: see(m[1]), b: see(m[4]), to: !!m[2] || (directed && !m[3]) || directed, ...(w !== undefined && (Number.isNaN(w) ? { s: m[5] } : { w })) })
  }
  if (!nodes.length) throw new Oops('Type the edges, such as A-B 4, B-C 2.')
  if (nodes.length > 16) throw new Oops('Up to 16 nodes fit.')
  // Named in order, they stand in order, whatever order the edges came in.
  return { nodes: nodes.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), edges }
}
