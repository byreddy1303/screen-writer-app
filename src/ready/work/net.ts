// Addresses, routes, checks and windows of networks.
import { Oops } from '../scene'
import { log2, neat, sum, upTo } from '../read'

/* ---------- how much, how fast, how long ---------- */

const TEN: Record<string, number> = { '': 1, k: 1e3, m: 1e6, g: 1e9, t: 1e12 }, TWO: Record<string, number> = { '': 1, k: 2 ** 10, m: 2 ** 20, g: 2 ** 30, t: 2 ** 40 }
const base = (s: string) => { const p = s.match(/^\s*(\d*\.?\d+)\s*(?:[x×*]\s*10\s*\^?\s*(-?\d+))?\s*(.*)$/) ?? null, q = s.match(/^\s*(\d+)\s*\^\s*(-?\d+)\s*(.*)$/); if (q) return { n: (+q[1]) ** +q[2], u: q[3].trim() }; return p && { n: +p[1] * 10 ** +(p[2] ?? 0), u: p[3].trim() } }
/** In bits. Bytes unless it says bits, and K counts 1024. */
/** Neither a size nor a speed can be nothing. */
const some = (n: number, what: string) => { if (!(n > 0 && n < 1e30)) throw new Oops(`${what[0].toUpperCase()}${what.slice(1)} has to be more than 0.`); return n }
export function bitsOf(s: string, what: string): number { const b = base(s.replace(/,/g, '')), m = b?.u.match(/^([kmgt]?)i?\s*(b|B|bits?|bytes?|Bytes?|Bits?)?$/i); if (!b || !m) throw new Oops(`Write ${what} as in 1000 B, 1 KB or 8000 bits.`); const bits = m[2] === 'b' || /^bits?$/i.test(m[2] ?? ''); return some(b.n * (bits ? TEN[m[1].toLowerCase()] : TWO[m[1].toLowerCase()] * 8), what) }
export function rateOf(s: string): number { const b = base(s.replace(/,/g, '')), m = b?.u.match(/^([kmgt]?)\s*(bps|b\/s|bits?\s*(?:\/|per)\s*s(?:ec(?:ond)?)?|Bps|B\/s|bytes?\s*(?:\/|per)\s*s(?:ec(?:ond)?)?)$/i); if (!b || !m) throw new Oops('Write a speed as in 10 Mbps, 1 Gbps or 1 MB/s.'); return some(b.n * TEN[m[1].toLowerCase()] * (/^(Bps|B\/s|byte)/.test(m[2]) ? 8 : 1), 'the speed') }
/** In seconds. */
export function timeOf(s: string, what = 'a time'): number { const b = base(s.replace(/,/g, '')), k = b && ({ s: 1, sec: 1, seconds: 1, second: 1, ms: 1e-3, us: 1e-6, 'µs': 1e-6, 'μs': 1e-6, ns: 1e-9 } as Record<string, number>)[b.u.toLowerCase()]; if (!b || (!k && b.n !== 0)) throw new Oops(`Write ${what} as in 20 ms, 5 µs or 2 s.`); return b.n * (k ?? 0) }
export function metresOf(s: string): number { const b = base(s.replace(/,/g, '')), k = b && ({ m: 1, km: 1000 } as Record<string, number>)[b.u.toLowerCase()]; if (!b || !k) throw new Oops('Write a length as in 200 m or 2 km.'); return b.n * k }
export const sayTime = (t: number) => { const [u, k] = t >= 1 ? ['s', 1] : t >= 1e-3 ? ['ms', 1e3] : t >= 1e-6 ? ['µs', 1e6] : ['ns', 1e9]; return `${neat(t * (k as number), 4)} ${u}` }
export const sayRate = (r: number) => { const [u, k] = r >= 1e9 ? ['Gbps', 1e9] : r >= 1e6 ? ['Mbps', 1e6] : r >= 1e3 ? ['kbps', 1e3] : ['bps', 1]; return `${neat(r / (k as number), 4)} ${u}` }

/* ---------- addresses ---------- */

export function ip(s: string): number { const p = s.trim().split('.').map(Number); if (p.length !== 4 || p.some(x => !Number.isInteger(x) || x < 0 || x > 255)) throw new Oops(`${s.trim() || 'That'} isn’t an address. It has four numbers up to 255.`); return p.reduce((a, x) => a * 256 + x, 0) }
export const dots = (n: number) => [24, 16, 8, 0].map(k => Math.floor(n / 2 ** k) % 256).join('.')
export const bits32 = (n: number) => n.toString(2).padStart(32, '0')
/** 10.0.0.0/8, or an address with its mask. */
export function cidr(s: string): { at: number; len: number } { const m = s.trim().match(/^([\d.]+)\s*(?:\/\s*(\d+)|(?:\/|mask)?\s*(\d+\.\d+\.\d+\.\d+))$/i); if (!m) throw new Oops(`“${s.trim()}” isn’t clear. Write 192.168.1.0/24.`); let len = Number(m[2]); if (m[3]) { const b = bits32(ip(m[3])); if (!/^1*0*$/.test(b)) throw new Oops(`${m[3]} isn’t a mask, as its ones aren’t together.`); len = b.replace(/0/g, '').length } if (len > 32) throw new Oops('A prefix has up to 32 bits.'); return { at: ip(m[1]), len } }
export const mask = (len: number) => 2 ** 32 - 2 ** (32 - len)
export const network = (at: number, len: number) => Math.floor(at / 2 ** (32 - len)) * 2 ** (32 - len)
export const inside = (at: number, p: { at: number; len: number }) => network(at, p.len) === network(p.at, p.len)
/** Room for each number of hosts, the largest first, so that nothing is wasted between them. */
export function carve(p: { at: number; len: number }, hosts: number[]): { host: number; at: number; len: number }[] { let next = network(p.at, p.len); const end = next + 2 ** (32 - p.len); return [...hosts].sort((a, b) => b - a).map(h => { const len = 32 - Math.ceil(Math.log2(h + 2)), at = Math.ceil(next / 2 ** (32 - len)) * 2 ** (32 - len); next = at + 2 ** (32 - len); if (next > end) throw new Oops('There is no room for all of them.'); return { host: h, at, len } }) }
/** The shortest prefix that holds them all, and whether it holds nothing else. */
export function together(l: { at: number; len: number }[]): { at: number; len: number; exact: boolean } { let len = Math.min(...l.map(p => p.len)); while (len && l.some(p => network(p.at, len) !== network(l[0].at, len))) len--; const all = new Set<string>(), size = sum(l.filter(p => { const k = `${network(p.at, p.len)}/${p.len}`; if (all.has(k)) return false; all.add(k); return true }).map(p => 2 ** (32 - p.len))); return { at: network(l[0].at, len), len, exact: size === 2 ** (32 - len) } }

export interface Piece { len: number; off: number; more: boolean; from: number; to: number }
/** Cuts datagrams to fit a link. Every piece but the last carries a multiple of eight bytes. */
export function cut(list: Piece[], mtu: number, head: number): Piece[] { const most = Math.floor((mtu - head) / 8) * 8; if (most < 8) throw new Oops('That link is too narrow for any data.'); return list.flatMap(p => { if (p.len <= mtu) return [p]; const data = p.len - head, n = Math.ceil((data - (mtu - head)) / most) + 1; return upTo(n).map((i): Piece => { const d = i < n - 1 ? most : data - most * (n - 1); return { len: d + head, off: p.off + (most * i) / 8, more: i < n - 1 || p.more, from: p.from + most * i, to: p.from + most * i + d - 1 } }) }) }

/* ---------- checks ---------- */

/** Long division without carries. Each step gives what the divisor was laid under. */
export function crc(data: string, gen: string): { rest: string; steps: { at: number; line: string; by: string }[]; quot: string } { const n = gen.length, a = [...data], steps: { at: number; line: string; by: string }[] = []; let quot = ''; for (let i = 0; i + n <= a.length; i++) { const one = a[i] === '1'; quot += one ? 1 : 0; if (!one) continue; steps.push({ at: i, line: a.slice(i, i + n).join(''), by: gen }); for (let k = 0; k < n; k++) a[i + k] = a[i + k] === gen[k] ? '0' : '1' } return { rest: a.slice(-(n - 1)).join(''), steps, quot } }
/** x^4 + x + 1 as 10011, or bits as they are. */
export function poly(s: string): string { const t = s.replace(/\s+/g, ''); if (/^[01]+$/.test(t)) { if (t[0] !== '1' || t.length < 2) throw new Oops('A divisor begins with 1.'); return t } const sup = '⁰¹²³⁴⁵⁶⁷⁸⁹', p = t.replace(/[⁰¹²³⁴-⁹]+/g, m => `^${[...m].map(c => sup.indexOf(c)).join('')}`).split('+').map(x => (x === '1' ? 0 : /^x$/i.test(x) ? 1 : Number(x.match(/^x\^\{?(\d+)\}?$/i)?.[1] ?? NaN))); if (p.some(Number.isNaN)) throw new Oops('Write the divisor as 1101 or x^3 + x^2 + 1.'); return upTo(Math.max(...p) + 1).map(i => (p.filter(q => q === Math.max(...p) - i).length % 2 ? '1' : '0')).join('') }
export const bitsIn = (s: string, what: string) => { const t = s.replace(/[\s,]+/g, ''); if (!/^[01]+$/.test(t)) throw new Oops(`Type ${what} as 0s and 1s.`); return t }
/** Parity at the powers of two. Position 1 stands first. */
export function hamming(data: string, even: boolean): { code: string; r: number } { let r = 0; while (2 ** r < data.length + r + 1) r++; const n = data.length + r, c = new Array<number>(n + 1).fill(0); let k = 0; for (let i = 1; i <= n; i++) if (log2(i) === null) c[i] = +data[k++]; for (let p = 1; p <= n; p *= 2) { let x = even ? 0 : 1; for (let i = 1; i <= n; i++) if (i & p && i !== p) x ^= c[i]; c[p] = x } return { code: c.slice(1).join(''), r } }
export function syndrome(code: string, even: boolean): { checks: { p: number; over: number[]; ok: boolean }[]; at: number } { const n = code.length, checks = []; let at = 0; for (let p = 1; p <= n; p *= 2) { const over = upTo(n).map(i => i + 1).filter(i => i & p), ok = sum(over.map(i => +code[i - 1])) % 2 === (even ? 0 : 1); if (!ok) at += p; checks.push({ p, over, ok }) } return { checks, at } }
export const dataOf = (code: string) => [...code].filter((_, i) => log2(i + 1) === null).join('')
export function checksum(words: number[], w: number): { sums: number[]; sum: number; sent: number } { const m = 2 ** w, sums: number[] = []; let s = 0; for (const x of words) { s += x; while (s >= m) s = (s % m) + Math.floor(s / m); sums.push(s) } return { sums, sum: s, sent: m - 1 - s } }

/* ---------- windows ---------- */

export interface Shot { no: number; lost: boolean; taken: boolean; again: boolean; round: number }
/** Sends packets with a window. `lost` says which transmissions, counted from 1, never arrive. */
export function windowed(n: number, w: number, how: 'gbn' | 'sr', lost: (t: number) => boolean): Shot[] {
  const out: Shot[] = [], sent = new Set<number>(), got = new Set<number>(); let t = 0, round = 0; const shoot = (no: number, taken: (l: boolean) => boolean) => { const l = lost(++t); out.push({ no, lost: l, taken: taken(l), again: sent.has(no), round }); sent.add(no); return l }
  if (how === 'gbn') { let from = 1, next = 1; while (from <= n) { while (next <= Math.min(n, from + w - 1)) { const no = next++; shoot(no, l => { const ok = !l && no === from; if (ok) { got.add(no); from++ } return ok }); if (t > 600) throw new Oops('With that many losses it never gets through.') } if (from <= n) { next = from; round++ } } }
  else { let next = 1; const wait: number[] = [], first = () => { for (let i = 1; i <= n; i++) if (!got.has(i)) return i; return n + 1 }; while (got.size < n) { while (next <= Math.min(n, first() + w - 1)) { const no = next++; if (shoot(no, l => { if (!l) got.add(no); return !l })) wait.push(no) } if (wait.length) { round++; const no = wait.shift()!; if (shoot(no, l => { if (!l) got.add(no); return !l })) wait.push(no) } if (t > 600) throw new Oops('With that many losses it never gets through.') } } return out
}
export interface Round { n: number; cwnd: number; ss: number; phase: 'slow start' | 'avoidance'; event?: 'timeout' | 'dup' }
export function congestion(start: number, ss0: number, rounds: number, events: Map<number, 'timeout' | 'dup'>, reno: boolean, most = Infinity): Round[] { const out: Round[] = []; let c = start, ss = ss0; for (let n = 1; n <= rounds; n++) { const event = events.get(n); out.push({ n, cwnd: Math.min(c, most), ss, phase: c < ss ? 'slow start' : 'avoidance', ...(event && { event }) }); if (event) { ss = Math.max(2, Math.floor(Math.min(c, most) / 2)); c = event === 'dup' && reno ? ss : start } else c = c < ss ? Math.min(ss, c * 2) : c + 1; c = Math.min(c, most) } return out }

/* ---------- routes ---------- */

export interface Vec { cost: number; via: number }
/** Everyone tells its neighbours what it knows, all at the same moment, until nothing changes. */
export function vectors(n: number, edges: { a: number; b: number; w: number }[], from?: Vec[][], most = 16, inf = Infinity, poison = false): Vec[][][] {
  const near = upTo(n).map(i => edges.flatMap(e => (e.a === i ? [{ to: e.b, w: e.w }] : e.b === i ? [{ to: e.a, w: e.w }] : []))), first = from ?? upTo(n).map(i => upTo(n).map((j): Vec => { if (i === j) return { cost: 0, via: i }; const e = near[i].filter(x => x.to === j).sort((a, b) => a.w - b.w)[0]; return e ? { cost: e.w, via: j } : { cost: Infinity, via: -1 } })), out = [first]
  for (let k = 0; k < most; k++) { const now = out[out.length - 1], next = upTo(n).map(i => upTo(n).map((j): Vec => { if (i === j) return { cost: 0, via: i }; let b: Vec = { cost: Infinity, via: -1 }; const try2 = (via: number, w: number) => { const c = poison && now[via][j].via === i && via !== j ? Infinity : now[via][j].cost, t = w + c >= inf ? Infinity : w + c; if (t < b.cost) b = { cost: t, via } }; const cur = now[i][j].via; for (const e of near[i].filter(x => x.to === cur)) try2(e.to, e.w); for (const e of near[i]) try2(e.to, e.w); return b.cost === Infinity ? { cost: Infinity, via: -1 } : b })); if (JSON.stringify(next) === JSON.stringify(now)) break; out.push(next) } return out
}
