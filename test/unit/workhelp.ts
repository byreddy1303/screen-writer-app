// For checking worked answers against slower ways of getting them.

/** Chance that comes out the same every time. */
export function chance(seed: number) {
  let s = seed >>> 0
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return { next, int: (n: number) => Math.floor(next() * n), of: <T>(a: readonly T[]): T => a[Math.floor(next() * a.length)], list: (n: number, most: number) => Array.from({ length: n }, () => Math.floor(next() * most)) }
}
export const upTo = (n: number) => Array.from({ length: Math.max(0, n) }, (_, i) => i)
export const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0)
export const perms = <T>(l: T[]): T[][] => (l.length < 2 ? [l] : l.flatMap((x, i) => perms([...l.slice(0, i), ...l.slice(i + 1)]).map(p => [x, ...p])))
export const subsets = <T>(l: T[]): T[][] => upTo(2 ** l.length).map(m => l.filter((_, i) => m >> i & 1))
/** Every word over these signs up to a length. */
export const words = (abc: string[], most: number): string[] => { const out = ['']; let now = ['']; for (let k = 0; k < most; k++) { now = now.flatMap(w => abc.map(c => w + c)); out.push(...now) } return out }
export const near = (a: number, b: number, by = 1e-9) => Math.abs(a - b) <= by * Math.max(1, Math.abs(b))
